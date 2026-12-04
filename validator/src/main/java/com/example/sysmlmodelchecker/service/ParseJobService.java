package com.example.sysmlmodelchecker.service;

import com.example.sysmlmodelchecker.model.ParseJob;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

/**
 * 解析任务编排：接受上传 → 入队 → 线程池并行执行 → 按任务查询进度。
 *
 * <p>拆成任务形态的动机有两条：
 * <ol>
 *   <li><b>可感知</b>——大模型解析是长时间活儿，同步接口期间用户什么都看不到。
 *       任务化后前端按 jobId 轮询，拿到真实阶段（预处理/解析/收尾）与百分比。</li>
 *   <li><b>可并发</b>——解析端单进程一次只能解析一个模型，所以并发靠两层一起做：
 *       本服务用线程池并行跑多个任务，每个任务经 {@link ParserPool} 轮询分发到不同解析端实例。</li>
 * </ol>
 *
 * <p>任务是内存态：单机软件一次会话内的解析记录，不落库（落库的是「校验任务」，
 * 在 {@code TaskService}，两者别混——解析任务只负责把文件变成 ParsedModel）。
 */
@Service
public class ParseJobService {

    private static final Logger log = LoggerFactory.getLogger(ParseJobService.class);

    /** 保留最近多少条任务记录，超出淘汰最旧的已完结任务 */
    private static final int MAX_JOBS = 50;

    private final ParseService parseService;
    private final ExecutorService executor;
    private final Map<String, ParseJob> jobs = new ConcurrentHashMap<>();

    public ParseJobService(ParseService parseService,
                           @Value("${parser.workers:2}") int workers) {
        this.parseService = parseService;
        int pool = Math.max(1, Math.min(8, workers));
        this.executor = Executors.newFixedThreadPool(pool, r -> {
            Thread t = new Thread(r, "parse-job");
            t.setDaemon(true);
            return t;
        });
        log.info("解析任务线程池就绪，并发度 {}", pool);
    }

    /**
     * 提交解析任务，立即返回任务句柄（状态 QUEUED），解析在后台线程执行。
     * 调用方拿到 id 后轮询 {@link #get(String)} 看进度。
     */
    public ParseJob submit(String fileName, byte[] raw) {
        prune();
        ParseJob job = new ParseJob(fileName, raw == null ? 0 : raw.length, raw);
        jobs.put(job.getId(), job);
        // 句柄要落在 job 上：取消时靠它 interrupt 掉在跑的解析请求，
        // 否则 cancel 只是个空标记，后台线程还得把整个模型算完才丢结果。
        job.setInFlight(executor.submit(() -> run(job)));
        log.info("解析任务 {} 入队：{}（{} bytes）", job.getId(), fileName, job.getFileSize());
        return job;
    }

    public ParseJob get(String id) {
        return id == null ? null : jobs.get(id);
    }

    /** 最近的任务（新→旧），供「解析任务」面板一览 */
    public List<ParseJob> listRecent() {
        List<ParseJob> all = new ArrayList<>(jobs.values());
        all.sort(Comparator.comparingLong(ParseJob::getCreatedAt).reversed());
        return all;
    }

    /** 取消任务：立刻标记取消态；排队中的不执行，运行中的打断请求并丢弃结果 */
    public boolean cancel(String id) {
        ParseJob job = get(id);
        if (job == null) {
            return false;
        }
        job.cancel();
        // 立刻落终态：轮询方不必等后台线程把解析跑完才知道被取消了。
        // 已完结的不动（DONE/ERROR 是真实结果，不能被取消覆盖）。
        if (job.getState() != ParseJob.State.DONE && job.getState() != ParseJob.State.ERROR) {
            boolean started = job.getStartedAt() > 0;
            job.setState(ParseJob.State.CANCELLED);
            job.enterStage("已取消", started ? "任务已取消，结果已丢弃" : "任务在开始前被取消", 0, 0, 0);
            job.markFinished();
            job.clearRaw();
        }
        return true;
    }

    private void run(ParseJob job) {
        // 先把原始字节抓到本地：取消路径会 clearRaw()，避免和这里抢引用
        byte[] raw = job.getRaw();
        if (job.isCancelRequested()) {
            job.setState(ParseJob.State.CANCELLED);
            job.markFinished();
            job.clearRaw();
            return;
        }
        job.markStarted();
        try {
            JsonNode model = parseService.parse(raw, job.getFileName(), job);
            job.clearRaw();
            if (job.isCancelRequested() || job.getState() == ParseJob.State.CANCELLED) {
                job.setState(ParseJob.State.CANCELLED);
                job.enterStage("已取消", "任务在完成前被取消，结果已丢弃", 0, 0, 0);
            } else {
                job.setResult(model);
                job.setState(ParseJob.State.DONE);
                job.enterStage("完成", "解析完成", 100, 0, 0);
            }
        } catch (Exception e) {
            job.clearRaw();
            String msg = e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage();
            if (job.isCancelRequested() || job.getState() == ParseJob.State.CANCELLED) {
                job.setState(ParseJob.State.CANCELLED);
                job.enterStage("已取消", "任务已取消", 0, 0, 0);
            } else {
                job.setState(ParseJob.State.ERROR);
                job.setError(msg);
                job.enterStage("失败", msg, 0, 0, 0);
                log.warn("解析任务 {} 失败：{}", job.getId(), msg);
            }
        } finally {
            job.markFinished();
        }
    }

    /** 淘汰过期任务记录，只留最近 {@link #MAX_JOBS} 条已完结的 */
    private void prune() {
        if (jobs.size() < MAX_JOBS) {
            return;
        }
        List<ParseJob> finished = new ArrayList<>();
        for (ParseJob job : jobs.values()) {
            switch (job.getState()) {
                case DONE, ERROR, CANCELLED -> finished.add(job);
                default -> { /* 运行中的不淘汰 */ }
            }
        }
        finished.sort(Comparator.comparingLong(ParseJob::getCreatedAt));
        int toRemove = jobs.size() - MAX_JOBS + 1;
        for (int i = 0; i < finished.size() && toRemove > 0; i++, toRemove--) {
            jobs.remove(finished.get(i).getId());
        }
    }

    @PreDestroy
    public void shutdown() {
        executor.shutdownNow();
        try {
            executor.awaitTermination(3, TimeUnit.SECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }
}
