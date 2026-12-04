package com.example.sysmlmodelchecker.model;

import tools.jackson.databind.JsonNode;

import java.util.UUID;

/**
 * 一次解析任务的运行时状态（内存态，不落库）。
 *
 * <p>解析是重 IO/CPU 活儿（大模型可达数十秒），同步接口会让用户全程无感知。
 * 任务化之后：提交立即返回 jobId，前端按任务轮询进度，多个任务并行跑。
 *
 * <p>进度分两种来源，页面上要如实区分：
 * <ul>
 *   <li><b>实测进度</b>——预处理（解压/转码）结束、请求发出、结果收回，这些边界是真实事件；</li>
 *   <li><b>预估进度</b>——解析端拿到 XML 后一次性算完整个模型，中间没有任何回调
 *       （解析端是独立维护的黑盒，不在本仓库），只能按文件大小估算耗时再折算百分比。
 *       界面上标注「预估」，避免伪装成实测。</li>
 * </ul>
 */
public class ParseJob {

    public enum State {
        /** 已入队，等空闲解析通道 */
        QUEUED,
        /** 预处理中（解压工程包 / 编码归一） */
        PREPROCESSING,
        /** 解析端解析中 */
        PARSING,
        /** 解析完成 */
        DONE,
        /** 解析失败 */
        ERROR,
        /** 已取消（排队中取消=不执行；运行中取消=丢弃结果） */
        CANCELLED
    }

    private final String id = UUID.randomUUID().toString().replace("-", "").substring(0, 12);
    private final String fileName;
    private final long fileSize;
    private final long createdAt = System.currentTimeMillis();

    /** 原始上传字节，任务结束后立刻置空，避免大文件长期占堆 */
    private byte[] raw;

    private volatile State state = State.QUEUED;
    private volatile String stage = "排队中";
    private volatile String message = "等待空闲解析通道…";
    private volatile String error;

    /** 当前阶段起始时刻与预计耗时，用于把「解析中」折算成预估百分比 */
    private volatile long stageStartMs = createdAt;
    private volatile long stageEstimateMs = 0;
    /** 当前阶段开始时已经走到的百分比，和阶段跨度一起算插值 */
    private volatile int stageBasePercent = 0;
    private volatile int stageSpanPercent = 100;

    private volatile long startedAt;
    private volatile long finishedAt;
    private volatile JsonNode result;

    /** 运行中的异步 HTTP 请求，取消时靠它打断 */
    private volatile java.util.concurrent.Future<?> inFlight;
    private volatile boolean cancelRequested;

    public ParseJob(String fileName, long fileSize, byte[] raw) {
        this.fileName = fileName;
        this.fileSize = fileSize;
        this.raw = raw;
    }

    public String getId() {
        return id;
    }

    public String getFileName() {
        return fileName;
    }

    public long getFileSize() {
        return fileSize;
    }

    public long getCreatedAt() {
        return createdAt;
    }

    public byte[] getRaw() {
        return raw;
    }

    public void clearRaw() {
        this.raw = null;
    }

    public State getState() {
        return state;
    }

    public void setState(State state) {
        this.state = state;
    }

    public String getStage() {
        return stage;
    }

    public String getMessage() {
        return message;
    }

    public String getError() {
        return error;
    }

    public void setError(String error) {
        this.error = error;
    }

    public long getStartedAt() {
        return startedAt;
    }

    public void markStarted() {
        this.startedAt = System.currentTimeMillis();
    }

    public long getFinishedAt() {
        return finishedAt;
    }

    public void markFinished() {
        this.finishedAt = System.currentTimeMillis();
    }

    public JsonNode getResult() {
        return result;
    }

    public void setResult(JsonNode result) {
        this.result = result;
    }

    public void setInFlight(java.util.concurrent.Future<?> inFlight) {
        this.inFlight = inFlight;
    }

    public boolean isCancelRequested() {
        return cancelRequested;
    }

    /** 取消：排队中的直接作废；运行中的打断请求并丢弃结果。 */
    public void cancel() {
        this.cancelRequested = true;
        java.util.concurrent.Future<?> f = inFlight;
        if (f != null) {
            f.cancel(true);
        }
    }

    /**
     * 进入一个新阶段。
     *
     * @param label        阶段名（界面显示）
     * @param message      该阶段的补充说明
     * @param basePercent  阶段开始时的百分比
     * @param spanPercent  该阶段占的百分比跨度
     * @param estimateMs   该阶段预计耗时；&lt;=0 表示瞬时完成、不做时间插值
     */
    public void enterStage(String label, String message, int basePercent, int spanPercent, long estimateMs) {
        this.stage = label;
        this.message = message;
        this.stageBasePercent = basePercent;
        this.stageSpanPercent = spanPercent;
        this.stageStartMs = System.currentTimeMillis();
        this.stageEstimateMs = estimateMs;
    }

    /** 补充阶段内的说明文字（不重置计时） */
    public void updateMessage(String message) {
        this.message = message;
    }

    /**
     * 当前百分比。解析阶段按「预计耗时」做平滑插值，封顶 92%——
     * 剩下 8% 等真实完成事件再跳，避免「预估」跑满后卡在 100% 干等。
     */
    public int getPercent() {
        if (state == State.DONE) {
            return 100;
        }
        if (state == State.QUEUED) {
            return 0;
        }
        if (stageEstimateMs <= 0) {
            return stageBasePercent + stageSpanPercent;
        }
        long elapsed = System.currentTimeMillis() - stageStartMs;
        double fraction = Math.min(0.92, (double) elapsed / stageEstimateMs);
        return stageBasePercent + (int) Math.round(stageSpanPercent * fraction);
    }

    /** 该阶段是否按时间预估（界面要标注「预估」字样） */
    public boolean isEstimated() {
        return stageEstimateMs > 0 && state == State.PARSING;
    }

    public long getElapsedMs() {
        long end = finishedAt > 0 ? finishedAt : System.currentTimeMillis();
        long start = startedAt > 0 ? startedAt : createdAt;
        return Math.max(0, end - start);
    }
}
