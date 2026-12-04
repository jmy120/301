package com.example.sysmlmodelchecker.service;

import com.example.sysmlmodelchecker.model.ParseJob;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;

/**
 * 解析转发服务：把用户上传的 XML 转发给解析模块（Node 服务），
 * 取回 ParsedModel JSON（与 schema/parsed-model.schema.json 契约一致）。
 *
 * <p>并发说明：解析端 {@code parseSysmlXml} 是同步 CPU 活儿，单进程一次只能解析一个。
 * 要多任务并行就必须多起解析端实例，转发时经 {@link ParserPool} 轮询分发。
 *
 * <p>进度说明：预处理（解压/转码）与请求收发是本仓库代码，能报真实阶段；
 * 解析端内部一步算完整个模型、无中间回调（其源码不归本仓库维护），该阶段只能
 * 按文件大小估时折算百分比，{@link ParseJob#isEstimated()} 会如实标出来。
 */
@Service
public class ParseService {

    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;
    private final ParserPool parserPool;

    /** 每 MB 预估解析毫秒数——基线：2.3 MB 的 mdxml 实测约 3.5 s，留一点余量 */
    private static final double ESTIMATED_MS_PER_MB = 1800.0;
    private static final long MIN_PARSE_ESTIMATE_MS = 1500;

    public ParseService(ObjectMapper objectMapper, ParserPool parserPool) {
        this.objectMapper = objectMapper;
        this.parserPool = parserPool;
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(15))
                .build();
    }

    /**
     * 上传并解析（同步阻塞版，保留给旧接口 /api/models/parse）。
     * 新代码请走 {@code ParseJobService.submit}，带进度与并发。
     */
    public JsonNode parseXml(MultipartFile file) {
        String fileName = file.getOriginalFilename();
        return parse(readBytes(file), fileName, null);
    }

    /**
     * 解析原始字节，可在 {@code job} 上报阶段进度（传 null 则静默）。
     *
     * <p>阶段划分：预处理（解压工程包 / 编码归一）→ 解析端解析 → 收尾。
     * 这三段里只有中间那段是黑盒，前后都是实测事件。
     */
    public JsonNode parse(byte[] raw, String fileName, ParseJob job) {
        byte[] payload = preprocess(raw, fileName, job);
        JsonNode model = callParser(payload, fileName, job);
        ModelPresentationReader.enrich(model, payload, objectMapper);
        return model;
    }

    private byte[] preprocess(byte[] raw, String fileName, ParseJob job) {
        if (job != null) {
            job.setState(ParseJob.State.PREPROCESSING);
            job.enterStage("预处理", "解压工程包 / 编码归一…", 2, 10, 0);
        }
        byte[] payload = ModelSourceConverter.toParserPayload(raw, fileName);
        if (job != null) {
            double mb = payload.length / (1024.0 * 1024.0);
            job.setState(ParseJob.State.PARSING);
            job.enterStage("解析中",
                    String.format("已提交解析端，%.1f MB（预估约 %.0f 秒）", mb, estimateSeconds(payload.length)),
                    12, 80, estimateMs(payload.length));
        }
        return payload;
    }

    private JsonNode callParser(byte[] payload, String fileName, ParseJob job) {
        String base = nextParser();
        try {
            HttpRequest.Builder builder = HttpRequest.newBuilder()
                    .uri(URI.create(base + "/api/models/import"))
                    .timeout(Duration.ofMinutes(5))
                    .header("Content-Type", "application/xml")
                    .POST(HttpRequest.BodyPublishers.ofByteArray(payload));
            if (fileName != null && isAsciiPrintable(fileName)) {
                builder.header("X-File-Name", fileName);
            }
            HttpResponse<String> response = httpClient.send(
                    builder.build(),
                    HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            String body = response.body() == null ? "" : response.body();
            if (response.statusCode() >= 400) {
                throw new IllegalArgumentException("解析模块返回 " + response.statusCode()
                        + "：" + extractMessage(body));
            }
            if (job != null) {
                job.enterStage("收尾", "整理解析结果…", 92, 8, 0);
            }
            JsonNode model = objectMapper.readTree(body);
            restoreNonAsciiFileName(model, fileName);
            return model;
        } catch (IllegalArgumentException e) {
            throw e;
        } catch (IOException e) {
            throw new IllegalArgumentException("无法连接解析服务（" + base
                    + "）。解析端由软件自动启动，可能尚未就绪或已意外退出，"
                    + "请关闭软件后重新打开再试；若反复出现请联系技术支持");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalArgumentException("解析请求被中断：" + e.getMessage());
        }
    }

    /** 取一个解析端实例；一个都没起则报出人能看懂的错 */
    private String nextParser() {
        try {
            return parserPool.next();
        } catch (IllegalStateException e) {
            throw new IllegalArgumentException("解析服务未就绪：软件启动时没能拉起解析端，"
                    + "请关闭软件后重新打开再试；若反复出现请联系技术支持");
        }
    }

    /**
     * 解析耗时预估：按基线每 MB 约 1.8 秒折算，至少 1.5 秒。
     * 只用于「解析中」阶段的预估进度条与提示文案，不参与真实节流。
     */
    private static long estimateMs(int payloadBytes) {
        double mb = payloadBytes / (1024.0 * 1024.0);
        return Math.max(MIN_PARSE_ESTIMATE_MS, (long) (mb * ESTIMATED_MS_PER_MB));
    }

    private static double estimateSeconds(int payloadBytes) {
        return estimateMs(payloadBytes) / 1000.0;
    }

    /** 读取上传内容。单独包一层，避免「读文件失败」被误报成「连不上解析服务」。 */
    private static byte[] readBytes(MultipartFile file) {
        try {
            return file.getBytes();
        } catch (IOException e) {
            throw new IllegalArgumentException("读取上传文件失败：" + e.getMessage());
        }
    }

    /**
     * X-File-Name 只能带 ASCII，中文文件名（如「设计(1).mdxml」）传不过去，
     * 解析端会退回默认名 model.xml。这里用 multipart 的真实文件名补回，避免报告里源文件名失真。
     */
    private void restoreNonAsciiFileName(JsonNode model, String fileName) {
        if (fileName == null || isAsciiPrintable(fileName)) {
            return;
        }
        JsonNode source = model.path("source");
        if (source.isObject() && "model.xml".equals(source.path("fileName").asText(""))) {
            ((tools.jackson.databind.node.ObjectNode) source).put("fileName", fileName);
        }
    }

    private static boolean isAsciiPrintable(String value) {
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            if (c < 0x20 || c > 0x7e) {
                return false;
            }
        }
        return true;
    }

    private String extractMessage(String body) {
        try {
            JsonNode node = objectMapper.readTree(body);
            String message = node.path("message").asText(null);
            return message != null ? message : body;
        } catch (Exception e) {
            return body;
        }
    }
}
