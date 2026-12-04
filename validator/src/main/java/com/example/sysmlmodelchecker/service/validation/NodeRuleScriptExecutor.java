package com.example.sysmlmodelchecker.service.validation;

import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

import java.io.BufferedReader;
import java.io.BufferedWriter;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.OutputStreamWriter;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeoutException;

/** Executes CommonJS-capable rules in a short-lived, allowlist-only Node process. */
public final class NodeRuleScriptExecutor implements RuleScriptExecutor {

    private static final ObjectMapper JSON = JsonMapper.builder().build();
    private final Path nodeExe;
    private final Path worker;
    private final Path modules;
    private final List<String> allowedPackages;
    private final long timeoutMs;
    private final int memoryMb;

    public NodeRuleScriptExecutor(String nodeExe, String worker, String modules,
                                  List<String> allowedPackages, long timeoutMs, int memoryMb) {
        this.nodeExe = Path.of(nodeExe);
        this.worker = Path.of(worker);
        this.modules = Path.of(modules);
        this.allowedPackages = List.copyOf(allowedPackages);
        this.timeoutMs = timeoutMs;
        this.memoryMb = memoryMb;
        if (timeoutMs < 100 || memoryMb < 32) {
            throw new IllegalArgumentException("Node 规则超时至少 100ms，内存至少 32MB");
        }
    }

    @Override
    public Session openSession(Map<String, Object> context) {
        try {
            if (!isExecutable(nodeExe) || !Files.isRegularFile(worker)) {
                throw new IOException("Node 规则运行时不完整: node=" + nodeExe + ", worker=" + worker);
            }
            ProcessBuilder builder = new ProcessBuilder(nodeExe.toString(),
                    "--max-old-space-size=" + memoryMb, worker.toString());
            builder.directory(worker.getParent().toFile());
            builder.environment().put("RULE_MODULES", modules.toString());
            builder.environment().put("RULE_PACKAGES", JSON.writeValueAsString(allowedPackages));
            builder.environment().remove("NODE_OPTIONS");
            builder.environment().remove("NODE_PATH");
            builder.redirectErrorStream(false);
            Process process = builder.start();
            process.getOutputStream(); // Fail early if the process cannot be opened.
            return new NodeSession(process, context);
        } catch (IOException ex) {
            throw new IllegalStateException("无法启动受限 Node 规则引擎: " + ex.getMessage(), ex);
        }
    }

    private static boolean isExecutable(Path executable) {
        return executable.getParent() == null || Files.isRegularFile(executable);
    }

    private final class NodeSession implements Session {
        private final Process process;
        private final Map<String, Object> context;
        private final BufferedWriter input;
        private final BufferedReader output;
        private final Thread stderrDrainer;
        private final ExecutorService responseReader;
        private boolean closed;
        private boolean stopped;

        private NodeSession(Process process, Map<String, Object> context) throws IOException {
            this.process = process;
            this.context = context;
            this.input = new BufferedWriter(new OutputStreamWriter(process.getOutputStream(), StandardCharsets.UTF_8));
            this.output = new BufferedReader(new InputStreamReader(process.getInputStream(), StandardCharsets.UTF_8));
            Thread drainer = new Thread(() -> {
                try {
                    process.getErrorStream().transferTo(java.io.OutputStream.nullOutputStream());
                } catch (IOException ignored) {
                    // Process shutdown closes the stream.
                }
            }, "rule-node-stderr");
            drainer.setDaemon(true);
            this.stderrDrainer = drainer;
            this.responseReader = Executors.newSingleThreadExecutor(runnable -> {
                Thread thread = new Thread(runnable, "rule-node-stdout");
                thread.setDaemon(true);
                return thread;
            });
            drainer.start();
        }

        @Override
        public List<Map<String, Object>> executeBatch(String ruleId, String script,
                                                      List<Map<String, Object>> elements) {
            List<Map<String, Object>> results = new ArrayList<>(elements.size());
            for (Map<String, Object> element : elements) {
                if (closed || stopped || !process.isAlive()) {
                    results.add(Map.of("error", "受限 Node 规则进程已退出"));
                    continue;
                }
                try {
                    input.write(JSON.writeValueAsString(Map.of(
                            "ruleId", ruleId, "script", script, "library", RuleScriptLibrary.source(),
                            "element", element, "context", context,
                            "timeoutMs", Math.min(timeoutMs, 60_000))));
                    input.newLine();
                    input.flush();
                    String line;
                    try {
                        Future<String> response = responseReader.submit(this::readLine);
                        line = response.get(timeoutMs + 1_000, TimeUnit.MILLISECONDS);
                    } catch (TimeoutException ex) {
                        throw new IOException("Node 规则超过 " + timeoutMs + " ms，已终止进程", ex);
                    } catch (ExecutionException ex) {
                        throw new IOException("Node 响应读取失败", ex.getCause());
                    } catch (InterruptedException ex) {
                        Thread.currentThread().interrupt();
                        throw new IOException("Node 响应读取被中断", ex);
                    }
                    if (line == null) {
                        throw new IOException("Node 未返回结果，进程可能因超时或内存限制退出");
                    }
                    @SuppressWarnings("unchecked")
                    Map<String, Object> result = JSON.readValue(line, Map.class);
                    results.add(result);
                } catch (IOException | RuntimeException ex) {
                    results.add(Map.of("error", "Node 规则执行失败: " + ex.getMessage()));
                    stopProcess();
                }
            }
            return results;
        }

        private String readLine() {
            try {
                return output.readLine();
            } catch (IOException ex) {
                throw new java.io.UncheckedIOException(ex);
            }
        }

        @Override
        public void close() {
            if (closed) return;
            closed = true;
            stopProcess();
        }

        private void stopProcess() {
            stopped = true;
            responseReader.shutdownNow();
            process.destroy();
            try {
                if (!process.waitFor(500, TimeUnit.MILLISECONDS)) {
                    process.destroyForcibly();
                }
            } catch (InterruptedException ex) {
                Thread.currentThread().interrupt();
                process.destroyForcibly();
            }
        }
    }
}
