package com.example.sysmlmodelchecker.service.validation;

import org.graalvm.polyglot.Context;
import org.graalvm.polyglot.Engine;
import org.graalvm.polyglot.EnvironmentAccess;
import org.graalvm.polyglot.HostAccess;
import org.graalvm.polyglot.PolyglotException;
import org.graalvm.polyglot.ResourceLimits;
import org.graalvm.polyglot.Source;
import org.graalvm.polyglot.SourceSection;
import org.graalvm.polyglot.Value;
import org.graalvm.polyglot.io.IOAccess;
import org.graalvm.polyglot.proxy.ProxyExecutable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Executes standard JavaScript without Java, filesystem, process, or environment access.
 * The model context is converted once per validation; each rule is compiled once.
 * Candidates reset the statement budget individually. A limit exception cancels the
 * context, so only that exceptional path rebuilds it and recompiles the current rule.
 */
public final class GraalRuleScriptExecutor implements RuleScriptExecutor {

    private static final Logger log = LoggerFactory.getLogger(GraalRuleScriptExecutor.class);
    private static final ObjectMapper JSON = JsonMapper.builder().build();
    private static final Pattern MAIN_FUNCTION = Pattern.compile(
            "\\bfunction\\s+main\\s*\\(");
    private static final Pattern NAMED_FUNCTION = Pattern.compile(
            "\\bfunction\\s+([A-Za-z_$][\\w$]*)\\s*\\(\\s*([A-Za-z_$][\\w$]*)?");
    private static final Pattern PROGRAM_RETURN = Pattern.compile("\\breturn\\b");
    private static final Pattern MODULE_EXPORTS = Pattern.compile(
            "\\bmodule\\s*\\.\\s*exports\\b|\\bexports\\s*\\.");
    private final long maxStatementsPerCandidate;

    public GraalRuleScriptExecutor(long maxStatementsPerCandidate) {
        if (maxStatementsPerCandidate < 1) {
            throw new IllegalArgumentException("脚本语句上限必须大于 0");
        }
        this.maxStatementsPerCandidate = maxStatementsPerCandidate;
    }

    @Override
    public Session openSession(Map<String, Object> context) {
        final String contextJson = toJson(context);
        final Engine engine = Engine.newBuilder("js").build();
        return new Session() {
            private Context ruleContext;
            private Value guestContext;
            private Value jsonParse;
            private Value runCandidate;
            private Value invoke;
            private Value loadModule;
            private int activeLineOffset;
            private final Map<String, Value> mainByRule = new HashMap<>();

            {
                openContext();
            }

            @Override
            public List<Map<String, Object>> executeBatch(String ruleId, String script,
                                                          List<Map<String, Object>> elements) {
                if (script == null || script.isBlank()) {
                    throw new IllegalArgumentException("规则脚本为空");
                }
                Value activeMain;
                try {
                    RuleScriptSource source = new RuleScriptSource(script);
                    activeLineOffset = source.lineOffset();
                    activeMain = mainByRule.computeIfAbsent(ruleId,
                            key -> compileMain(ruleId, source));
                } catch (PolyglotException ex) {
                    return scriptErrors(ex, elements.size());
                }
                List<Map<String, Object>> decoded = new ArrayList<>(elements.size());
                for (Map<String, Object> element : elements) {
                    try {
                        ruleContext.resetLimits();
                        Value guestElement = jsonParse.execute(toJson(element));
                        Value item = isModuleScript(script)
                                ? loadModule.execute(activeMain, guestElement, guestContext)
                                : invoke.execute(activeMain, guestElement, guestContext);
                        if (item.getMember("ok").asBoolean()) {
                            decoded.add(Collections.singletonMap("result",
                                    javaResult(item.getMember("result"))));
                        } else {
                            decoded.add(Map.of("error", item.getMember("error").asString()));
                        }
                    } catch (PolyglotException ex) {
                        decoded.add(Map.of("error", scriptError(ex, activeLineOffset)));
                        if (ex.isCancelled()) {
                            recoverAfterLimit();
                            activeMain = compileMain(ruleId, new RuleScriptSource(script));
                        }
                    }
                }
                return decoded;
            }

            private Object javaResult(Value result) {
                if (result == null || result.isNull()) {
                    return null;
                }
                if (result.isBoolean()) {
                    return result.asBoolean();
                }
                if (result.isString()) {
                    return result.asString();
                }
                if (result.isNumber()) {
                    return result.asDouble();
                }
                return result.toString();
            }

            private Value compileMain(String ruleId, RuleScriptSource script) {
                Source source = Source.newBuilder("js", script.wrapped(),
                                "rule-" + ruleId + ".js").buildLiteral();
                return ruleContext.eval(source);
            }

            private List<Map<String, Object>> scriptErrors(PolyglotException error, int size) {
                List<Map<String, Object>> results = new ArrayList<>(Collections.nCopies(size, null));
                Map<String, Object> outcome = new LinkedHashMap<>();
                outcome.put("error", error.getMessage());
                Collections.fill(results, outcome);
                return results;
            }

            private void openContext() {
                if (ruleContext != null) {
                    ruleContext.close(true);
                }
                ResourceLimits limits = ResourceLimits.newBuilder()
                        .statementLimit(maxStatementsPerCandidate, source -> true)
                        .build();
                ruleContext = Context.newBuilder("js")
                        .engine(engine)
                        .allowAllAccess(false)
                        .allowIO(IOAccess.NONE)
                        .allowHostAccess(HostAccess.NONE)
                        .allowHostClassLookup(name -> false)
                        .allowCreateThread(false)
                        .allowCreateProcess(false)
                        .allowEnvironmentAccess(EnvironmentAccess.NONE)
                        .resourceLimits(limits)
                        .build();
                ruleContext.eval("js", RuleScriptLibrary.source());
                ruleContext.eval("js", """
                        for (const name of ['ruleIsType', 'ruleViewIsType', 'ruleQuery', 'ruleReferenceIds', 'ruleReferencesValid']) {
                          Object.defineProperty(globalThis, name, { writable: false, configurable: false });
                        }
                        """);
                jsonParse = ruleContext.eval("js", "JSON.parse");
                guestContext = jsonParse.execute(contextJson);
                Value console = ruleContext.eval("js", "({})");
                console.putMember("log", logger("INFO"));
                console.putMember("info", logger("INFO"));
                console.putMember("warn", logger("WARN"));
                console.putMember("error", logger("ERROR"));
                ruleContext.getBindings("js").putMember("console", console);
                runCandidate = ruleContext.eval("js", """
                        function runCandidate(main, element, context) {
                          const result = typeof main === "function"
                            ? main(element, context) : main;
                          return { ok: true, result: result };
                        }
                        """);
                invoke = ruleContext.eval("js", "runCandidate");
                loadModule = ruleContext.eval("js", """
                        function loadModule(loader, element, context) {
                          const exported = loader(element, context);
                          const main = typeof exported === "function" ? exported : exported.check;
                          return runCandidate(main, element, context);
                        }
                        loadModule
                        """);
            }

            private ProxyExecutable logger(String level) {
                return arguments -> {
                    StringBuilder message = new StringBuilder("规则脚本 console.").append(level.toLowerCase());
                    for (Value argument : arguments) {
                        message.append(' ').append(argument.toString());
                    }
                    switch (level) {
                        case "ERROR" -> log.error("{}", message);
                        case "WARN" -> log.warn("{}", message);
                        default -> log.info("{}", message);
                    }
                    return null;
                };
            }

            private void recoverAfterLimit() {
                mainByRule.clear();
                openContext();
            }

            @Override
            public void close() {
                try {
                    if (ruleContext != null) {
                        ruleContext.close(true);
                    }
                } finally {
                    engine.close();
                }
            }
        };
    }

    private static boolean isModuleScript(String script) {
        return MODULE_EXPORTS.matcher(script).find();
    }

    private static String scriptError(PolyglotException error, int lineOffset) {
        SourceSection location = error.getSourceLocation();
        if (location == null) {
            return error.getMessage();
        }
        int line = Math.max(1, location.getStartLine() - lineOffset);
        return error.getMessage() + "\n脚本位置：第 " + line + " 行，第 "
                + location.getStartColumn() + " 列";
    }

    private record RuleScriptSource(String script, String wrapped, int lineOffset) {
        RuleScriptSource(String script) {
            this(script, wrapScript(script), lineOffset(script));
        }

        private static String wrapScript(String script) {
            String searchable = script
                    .replaceAll("(?s)/\\*.*?\\*/", " ")
                    .replaceAll("(?m)//.*$", " ");
            String entry;
            if (Pattern.compile("\\bmodule\\s*\\.\\s*exports\\b").matcher(searchable).find()) {
                return "(function() { return function __load(element, context) {\n"
                        + "const module = { exports: {} };\nconst exports = module.exports;\n"
                        + script + "\nreturn module.exports;\n}; })()";
            } else if (Pattern.compile("\\bexports\\s*\\.").matcher(searchable).find()) {
                return "(function() { return function __load(element, context) {\n"
                        + "const module = { exports: {} };\nconst exports = module.exports;\n"
                        + script + "\nreturn module.exports;\n}; })()";
            } else if (MAIN_FUNCTION.matcher(searchable).find()) {
                entry = "main";
            } else {
                Matcher matcher = NAMED_FUNCTION.matcher(searchable);
                List<String> functions = new ArrayList<>();
                while (matcher.find()) {
                    if ("element".equals(matcher.group(2))) {
                        functions.add(matcher.group(1));
                    }
                }
                if (functions.isEmpty()) {
                    matcher = NAMED_FUNCTION.matcher(searchable);
                    while (matcher.find()) {
                        if (!functions.contains(matcher.group(1))) {
                            functions.add(matcher.group(1));
                        }
                    }
                }
                entry = functions.size() == 1 ? functions.get(0) : null;
            }
            if (entry != null) {
                return "(function() {\n"
                        + "const module = { exports: {} };\n"
                        + "const exports = module.exports;\n" + script
                        + "\nif (typeof " + entry + " !== 'function') {"
                        + " throw new Error('脚本必须导出函数，或定义 main(element[, context])'); }\n"
                        + "return " + entry + ";\n})()";
            }
            // Small snippets from documentation often use either an expression or top-level return.
            if (PROGRAM_RETURN.matcher(searchable).find()) {
                return "(function() { return function main(element, context) {\n"
                        + script + "\n}; })()";
            }
            return "(function() { return function main(element, context) {\nreturn (\n"
                    + script + "\n);\n}; })()";
        }

        private static int lineOffset(String script) {
            String searchable = script
                    .replaceAll("(?s)/\\*.*?\\*/", " ")
                    .replaceAll("(?m)//.*$", " ");
            if (Pattern.compile("\\bmodule\\s*\\.\\s*exports\\b|\\bexports\\s*\\.")
                    .matcher(searchable).find()) {
                return 3;
            }
            return MAIN_FUNCTION.matcher(searchable).find()
                    || NAMED_FUNCTION.matcher(searchable).find() ? 3 : 2;
        }
    }

    private static String toJson(Object value) {
        try {
            return JSON.writeValueAsString(value);
        } catch (JacksonException e) {
            throw new IllegalArgumentException("规则数据无法转换为 JSON", e);
        }
    }
}
