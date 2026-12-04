package com.example.sysmlmodelchecker.service;

import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.net.ServerSocket;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.TimeUnit;

/**
 * 解析模块（Node 进程）生命周期托管。
 *
 * <p>开发期解析端由 {@code start-parser.cmd} 手工拉起；单机交付包里没有 cmd 可点，
 * 所以这里在 Spring 就绪后自动拉起随包携带的 {@code node.exe + parser-server.mjs}，
 * 并在应用关闭时把它一起收掉，避免留下孤儿进程占着端口。
 *
 * <p><b>多实例：</b>解析端 {@code parseSysmlXml} 是同步 CPU 活儿，单进程一次只能
 * 解析一个模型。要多个解析任务并行，就得跑多份解析端（各自端口），本类按
 * {@code parser.workers}（默认 2）拉起 N 份并把地址登记进 {@link ParserPool}，
 * 由解析转发层轮询分发。解析端源码不改，只多起进程。
 *
 * <p>三种模式（按 parser.autostart 判定）：
 * <ul>
 *   <li>{@code off}：完全不托管，解析端由人手工起（开发期默认）</li>
 *   <li>{@code if-absent}：先探 {@code parser.base-url}，通着就不动它，不通才拉起（单机包默认）</li>
 *   <li>{@code always}：无条件拉起自己的一份，端口冲突则启动失败</li>
 * </ul>
 *
 * <p>Node 可执行文件与脚本位置由 {@code parser.node-exe} / {@code parser.script} 指定；
 * 留空则尝试 {@code <程序目录>/parser/node.exe} 这类随包布局。
 */
@Component
public class ParserLifecycle {

    private static final Logger log = LoggerFactory.getLogger(ParserLifecycle.class);

    /** 探测解析端健康状态的超时。单文件解析端起来很快，5 秒足够。 */
    private static final Duration PROBE_TIMEOUT = Duration.ofSeconds(5);

    /** 拉起后等待就绪的上限。首次冷启动要给 Node 留 JIT 时间。 */
    private static final Duration READY_TIMEOUT = Duration.ofSeconds(30);

    private final String parserBaseUrl;
    private final String autostart;
    private final String nodeExe;
    private final String script;
    private final int workers;
    private final ParserPool parserPool;
    private final HttpClient http = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(3))
            .build();

    private final List<Process> processes = new ArrayList<>();

    public ParserLifecycle(
            @Value("${parser.base-url:http://localhost:3000}") String parserBaseUrl,
            @Value("${parser.autostart:off}") String autostart,
            @Value("${parser.node-exe:}") String nodeExe,
            @Value("${parser.script:}") String script,
            @Value("${parser.workers:2}") int workers,
            ParserPool parserPool) {
        this.parserBaseUrl = stripTail(parserBaseUrl);
        this.autostart = autostart == null ? "off" : autostart.trim().toLowerCase();
        this.nodeExe = nodeExe;
        this.script = script;
        this.workers = Math.max(1, Math.min(8, workers));
        this.parserPool = parserPool;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void startOnBoot() {
        if ("off".equals(autostart)) {
            // 不托管进程，但解析转发还得知道去哪儿找解析端 —— 开发期就用配置里的地址
            parserPool.replaceAll(List.of(parserBaseUrl));
            log.info("解析端托管关闭，转发地址登记为 {}", parserBaseUrl);
            return;
        }
        if (healthCheck(parserBaseUrl)) {
            // 已有解析端在跑（比如开发期手工起的），不重复拉起，只登记这一个地址
            parserPool.replaceAll(List.of(parserBaseUrl));
            log.info("解析端已在 {} 运行，跳过自动拉起（单实例，解析任务将串行）", parserBaseUrl);
            return;
        }
        if ("if-absent".equals(autostart)) {
            log.info("解析端未就绪（{}），开始自动拉起 {} 个实例", parserBaseUrl, workers);
        }
        launchAll();
    }

    /**
     * 拉起 N 个解析端实例并等它们就绪。失败只记日志不抛异常 —— 解析端挂掉不该让整个
     * 校验端起不来，用户仍能进界面、看到明确的错误提示，而不是面对一个打不开的服务。
     */
    private void launchAll() {
        List<String> urls = new ArrayList<>();
        int basePort = portOf(parserBaseUrl);
        for (int i = 0; i < workers; i++) {
            int port = findFreePort(basePort + i);
            String url = "http://127.0.0.1:" + port;
            if (launchOne(port) && waitUntilReady(url)) {
                urls.add(url);
            }
        }
        if (urls.isEmpty()) {
            log.warn("所有解析端实例都没起来，解析功能不可用");
            parserPool.replaceAll(List.of(parserBaseUrl));
        } else {
            parserPool.replaceAll(urls);
            log.info("解析端就绪，共 {} 个实例：{}", urls.size(), urls);
        }
    }

    private boolean launchOne(int port) {
        try {
            Path exe = resolveNodeExe();
            Path js = resolveScript();
            if (exe == null || js == null) {
                log.warn("找不到随包解析端（node-exe={}, script={}），解析功能不可用", exe, js);
                return false;
            }
            ProcessBuilder pb = new ProcessBuilder(exe.toString(), js.toString());
            pb.directory(js.getParent().toFile());
            // 端口必须显式传过去：解析端默认听 3000，而这里拉起的是专供本进程使用的那份，
            // 端口以分配到的空闲端口为准。漏了这行会静默去抢 3000，撞上占用就 EADDRINUSE 退出。
            pb.environment().put("SYSML_PARSER_PORT", String.valueOf(port));
            // 环境消毒：宿主机若设过 NODE_OPTIONS / NODE_PATH（各种 Node 工具链会注入
            // --require 钩子），会随 ProcessBuilder 遗传给随包的 Node，轻则启动崩溃、
            // 重则被无关模块劫持。解析端是自包含单文件，不需要也不该继承这些。
            pb.environment().remove("NODE_OPTIONS");
            pb.environment().remove("NODE_PATH");
            pb.environment().remove("NODE_NO_WARNINGS");
            // stdout/stderr 不接管：Java 侧若不读管道，缓冲区写满会把子进程卡死。
            pb.redirectOutput(ProcessBuilder.Redirect.DISCARD);
            pb.redirectError(ProcessBuilder.Redirect.DISCARD);
            Process process = pb.start();
            processes.add(process);
            log.info("已拉起解析端：{} {}（pid={}, port={}）", exe, js.getFileName(), process.pid(), port);
            return true;
        } catch (IOException e) {
            log.error("拉起解析端失败：{}", e.getMessage());
            return false;
        }
    }

    private boolean waitUntilReady(String url) {
        long deadline = System.nanoTime() + READY_TIMEOUT.toNanos();
        while (System.nanoTime() < deadline) {
            // 早夭的进程（端口占用之类）没必要干等到超时
            processes.removeIf(p -> !p.isAlive());
            if (healthCheck(url)) {
                return true;
            }
            sleep(300);
        }
        log.warn("解析端在 {} 内未就绪：{}", READY_TIMEOUT.toSeconds(), url);
        return false;
    }

    @PreDestroy
    public void stop() {
        for (Process process : processes) {
            process.destroy();
            try {
                if (!process.waitFor(5, TimeUnit.SECONDS)) {
                    process.destroyForcibly();
                }
                log.info("已停止随包解析端（pid={}）", process.pid());
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                process.destroyForcibly();
            }
        }
        processes.clear();
    }

    /** 探一次 /health。解析端不做重试、不做熔断，这里只是一次轻量探测。 */
    private boolean healthCheck(String baseUrl) {
        try {
            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(baseUrl + "/health"))
                    .timeout(PROBE_TIMEOUT)
                    .GET()
                    .build();
            return http.send(req, HttpResponse.BodyHandlers.ofString()).statusCode() == 200;
        } catch (IOException | InterruptedException e) {
            if (e instanceof InterruptedException) {
                Thread.currentThread().interrupt();
            }
            return false;
        }
    }

    /**
     * 从 preferred 起找一个空闲端口。多实例挨着分配，撞上占用就顺延
     * （桌面壳只保证基端口空闲，第二、三个实例得自己避让）。
     */
    private static int findFreePort(int preferred) {
        for (int port = preferred; port < preferred + 20; port++) {
            try (ServerSocket socket = new ServerSocket(port)) {
                socket.setReuseAddress(true);
                return port;
            } catch (IOException ignored) {
                // 被占了，试下一个
            }
        }
        // 兜底：交给系统挑一个空闲端口
        try (ServerSocket socket = new ServerSocket(0)) {
            return socket.getLocalPort();
        } catch (IOException e) {
            return preferred;
        }
    }

    private Path resolveNodeExe() {
        List<Path> candidates = new ArrayList<>();
        if (nodeExe != null && !nodeExe.isBlank()) {
            candidates.add(Paths.get(nodeExe));
        }
        candidates.add(programDir().resolve("parser").resolve("node.exe"));
        candidates.add(programDir().resolve("node.exe"));
        for (Path p : candidates) {
            if (Files.isRegularFile(p)) {
                return p.toAbsolutePath().normalize();
            }
        }
        return null;
    }

    private Path resolveScript() {
        List<Path> candidates = new ArrayList<>();
        if (script != null && !script.isBlank()) {
            candidates.add(Paths.get(script));
        }
        candidates.add(programDir().resolve("parser").resolve("parser-server.mjs"));
        candidates.add(programDir().resolve("parser-server.mjs"));
        for (Path p : candidates) {
            if (Files.isRegularFile(p)) {
                return p.toAbsolutePath().normalize();
            }
        }
        return null;
    }

    /** exe 所在目录。jpackage 拆成 app-image 后，jar 在 app/ 子目录，parser/ 与 exe 平级。 */
    private static Path programDir() {
        String home = System.getProperty("sysml.app.home");
        if (home != null && !home.isBlank()) {
            return Paths.get(home).toAbsolutePath().normalize();
        }
        return Paths.get(System.getProperty("user.dir")).toAbsolutePath().normalize();
    }

    private static String stripTail(String url) {
        return url != null && url.endsWith("/") ? url.substring(0, url.length() - 1) : url;
    }

    /** 从 base-url 里取端口。取不到就用解析端自己的默认 3000。 */
    private static int portOf(String baseUrl) {
        try {
            URI uri = URI.create(baseUrl);
            return uri.getPort() > 0 ? uri.getPort() : 3000;
        } catch (IllegalArgumentException e) {
            return 3000;
        }
    }

    private static void sleep(long ms) {
        try {
            Thread.sleep(ms);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }
}
