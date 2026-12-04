package com.example.sysmlmodelchecker.controller;

import com.example.sysmlmodelchecker.model.ParseJob;
import com.example.sysmlmodelchecker.model.Result;
import com.example.sysmlmodelchecker.service.ParseJobService;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import tools.jackson.databind.JsonNode;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 解析任务接口：提交文件 → 立即拿 jobId → 轮询进度 → 取解析结果。
 *
 * <p>和 {@code POST /api/models/parse}（同步一次性返回）的区别：
 * 任务形态把长耗时解析放后台线程，前端能按任务看到阶段与进度，
 * 且多个任务可以并行跑（解析端多实例 + 本服务线程池）。
 */
@RestController
@RequestMapping("/api/parse-jobs")
public class ParseJobController {

    private final ParseJobService parseJobService;

    public ParseJobController(ParseJobService parseJobService) {
        this.parseJobService = parseJobService;
    }

    /** 提交解析任务。立即返回任务句柄（通常是 QUEUED/PREPROCESSING），不等解析完成。 */
    @PostMapping
    public Result<Map<String, Object>> submit(@RequestParam("file") MultipartFile file) {
        try {
            byte[] raw;
            try {
                raw = file.getBytes();
            } catch (Exception e) {
                return Result.error("读取上传文件失败：" + e.getMessage());
            }
            ParseJob job = parseJobService.submit(file.getOriginalFilename(), raw);
            return Result.success(view(job), "解析任务已提交");
        } catch (Exception e) {
            return Result.error("提交解析任务失败：" + e.getMessage());
        }
    }

    /** 查询任务进度（前端轮询）。 */
    @GetMapping("/{id}")
    public Result<Map<String, Object>> status(@PathVariable String id) {
        ParseJob job = parseJobService.get(id);
        if (job == null) {
            return Result.error("解析任务不存在：" + id);
        }
        return Result.success(view(job), null);
    }

    /** 取解析结果（ParsedModel JSON 原样透传）。任务未完成时返回错误。 */
    @GetMapping("/{id}/result")
    public Result<JsonNode> result(@PathVariable String id) {
        ParseJob job = parseJobService.get(id);
        if (job == null) {
            return Result.error("解析任务不存在：" + id);
        }
        if (job.getState() == ParseJob.State.ERROR) {
            return Result.error(job.getError() == null ? "解析失败" : job.getError());
        }
        if (job.getState() == ParseJob.State.CANCELLED) {
            return Result.error("任务已取消");
        }
        if (job.getState() != ParseJob.State.DONE || job.getResult() == null) {
            return Result.error("任务尚未完成");
        }
        return Result.success(job.getResult(), "解析完成");
    }

    /** 最近的任务一览（新→旧），供「解析任务」面板展示。 */
    @GetMapping
    public Result<List<Map<String, Object>>> list() {
        List<Map<String, Object>> out = new ArrayList<>();
        for (ParseJob job : parseJobService.listRecent()) {
            out.add(view(job));
        }
        return Result.success(out, null);
    }

    /** 取消任务：排队中的不执行；运行中的打断请求并丢弃结果。 */
    @DeleteMapping("/{id}")
    public Result<Void> cancel(@PathVariable String id) {
        if (!parseJobService.cancel(id)) {
            return Result.error("解析任务不存在：" + id);
        }
        return Result.success(null, "已请求取消");
    }

    /** 任务视图：进度、阶段、预估标记，全部平铺成前端好消费的形态。 */
    private static Map<String, Object> view(ParseJob job) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", job.getId());
        m.put("fileName", job.getFileName());
        m.put("fileSize", job.getFileSize());
        m.put("state", job.getState().name());
        m.put("stage", job.getStage());
        m.put("message", job.getMessage());
        m.put("percent", job.getPercent());
        // 预估阶段要如实标注，免得把估时当实测糊弄用户
        m.put("estimated", job.isEstimated());
        m.put("elapsedMs", job.getElapsedMs());
        m.put("createdAt", job.getCreatedAt());
        m.put("startedAt", job.getStartedAt());
        m.put("finishedAt", job.getFinishedAt());
        if (job.getError() != null) {
            m.put("error", job.getError());
        }
        JsonNode model = job.getResult();
        if (model != null) {
            JsonNode stats = model.path("statistics");
            Map<String, Object> s = new LinkedHashMap<>();
            s.put("elements", stats.path("elements").asInt(0));
            s.put("relations", stats.path("relations").asInt(0));
            s.put("diagrams", stats.path("diagrams").asInt(0));
            s.put("views", stats.path("views").asInt(0));
            m.put("statistics", s);
        }
        return m;
    }
}
