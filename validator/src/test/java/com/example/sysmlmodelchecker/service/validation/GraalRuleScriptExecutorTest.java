package com.example.sysmlmodelchecker.service.validation;

import com.example.sysmlmodelchecker.model.ValidationRule;
import com.example.sysmlmodelchecker.model.dto.ModelIssue;
import com.example.sysmlmodelchecker.model.dto.ParsedModel;
import com.example.sysmlmodelchecker.model.dto.ValidationResult;
import com.example.sysmlmodelchecker.service.RuleService;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class GraalRuleScriptExecutorTest {

    private static final long STATEMENT_LIMIT = 100_000;
    private static final String[][] CASES = {
            {"model-sample.json", "expected-sample.txt"},
            {"model-complex-k3.json", "expected-complex-k3.txt"}
    };

    @Test
    void runsModernJavaScriptInRestrictedContext() {
        GraalRuleScriptExecutor executor = new GraalRuleScriptExecutor(STATEMENT_LIMIT);
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("name", "  Block  ");
        Map<String, Object> context = Map.of("tags", List.of("sysml", "rule"));

        try (RuleScriptExecutor.Session session = executor.openSession(context)) {
            Object result = session.executeBatch("MODERN", """
                    function main(element, context) {
                      const { name } = element;
                      const tags = context.tags?.map(tag => tag.toUpperCase()) ?? [];
                      return name.trim() === "Block" && tags.join(",") === "SYSML,RULE";
                    }
                    """, List.of(data)).get(0).get("result");
            assertEquals(Boolean.TRUE, result);
        }
    }

    @Test
    void acceptsStandardLoopsIncrementObjectLiteralsAndArrayMethods() {
        GraalRuleScriptExecutor executor = new GraalRuleScriptExecutor(STATEMENT_LIMIT);
        String script = """
                function main(element, context) {
                  let i = 0;
                  while (i < 1) { i++; }
                  const item = { valid: i === 1 };
                  return [item].some(value => value.valid);
                }
                """;
        try (RuleScriptExecutor.Session session = executor.openSession(Map.of())) {
            assertEquals(Boolean.TRUE, result(session, "STANDARD_SYNTAX", script, Map.of()));
        }
    }

    @Test
    void stopsUnboundedLoopsWithinStatementLimit() {
        GraalRuleScriptExecutor executor = new GraalRuleScriptExecutor(2_000);
        try (RuleScriptExecutor.Session session = executor.openSession(Map.of())) {
            List<Map<String, Object>> results = session.executeBatch("LOOP", """
                    function main(element, context) {
                      while (true) { }
                    }
                    """, List.of(Map.of()));
            assertTrue(results.get(0).containsKey("error"));

            Object next = session.executeBatch("AFTER_LOOP", """
                    function main(element, context) { return true; }
                    """, List.of(Map.of())).get(0).get("result");
            assertEquals(Boolean.TRUE, next, "一个候选超限后，下一候选必须获得新的语句预算");
        }
    }

    @Test
    void supportsStandardUndefinedSemantics() {
        GraalRuleScriptExecutor executor = new GraalRuleScriptExecutor(STATEMENT_LIMIT);
        try (RuleScriptExecutor.Session session = executor.openSession(Map.of())) {
            String script = """
                    let evaluations = 0;
                    function main(element, context) {
                      evaluations = evaluations + 1;
                      const present = context.missing == null;
                      return present;
                    }
                    """;
            assertEquals(Boolean.TRUE, session.executeBatch("UNDEFINED", script,
                    List.of(Map.of())).get(0).get("result"));
        }
    }

    @Test
    void isolatesCandidatesWithinOneRule() {
        GraalRuleScriptExecutor executor = new GraalRuleScriptExecutor(2_000);
        try (RuleScriptExecutor.Session session = executor.openSession(Map.of())) {
            String script = """
                    function main(element, context) {
                      if (element.loop) { while (true) { } }
                      return true;
                    }
                    """;
            List<Map<String, Object>> results = session.executeBatch("ISOLATION", script,
                    List.of(Map.of("loop", true), Map.of("loop", false)));
            assertTrue(results.get(0).containsKey("error"));
            assertEquals(Boolean.TRUE, results.get(1).get("result"));
        }
    }

    @Test
    void preservesNonBooleanAndMissingReturnValues() {
        GraalRuleScriptExecutor executor = new GraalRuleScriptExecutor(STATEMENT_LIMIT);
        try (RuleScriptExecutor.Session session = executor.openSession(Map.of())) {
            List<Map<String, Object>> results = session.executeBatch("RETURNS", """
                    function main(element, context) {
                      if (element.kind === "null") { return null; }
                      if (element.kind === "undefined") { return undefined; }
                      if (element.kind === "string") { return "not a boolean"; }
                    }
                    """, List.of(Map.of("kind", "null"), Map.of("kind", "undefined"),
                    Map.of("kind", "string")));
            assertTrue(results.get(0).containsKey("result"));
            assertEquals(null, results.get(0).get("result"));
            assertEquals(null, results.get(1).get("result"));
            assertEquals("not a boolean", results.get(2).get("result"));
        }
    }

    @Test
    void isolatesCompileAndRuntimeErrors() {
        GraalRuleScriptExecutor executor = new GraalRuleScriptExecutor(STATEMENT_LIMIT);
        try (RuleScriptExecutor.Session session = executor.openSession(Map.of())) {
            List<Map<String, Object>> syntax = session.executeBatch("SYNTAX", """
                    function main(element, context) { const = ; }
                    """, List.of(Map.of(), Map.of()));
            assertEquals(2, syntax.size());
            assertTrue(syntax.stream().allMatch(result -> result.containsKey("error")));

            List<Map<String, Object>> runtime = session.executeBatch("RUNTIME", """
                    function main(element, context) {
                      if (element.fail) { element.missing.call(); }
                      return true;
                    }
                    """, List.of(Map.of("fail", true), Map.of("fail", false)));
            assertTrue(runtime.get(0).containsKey("error"));
            assertEquals(Boolean.TRUE, runtime.get(1).get("result"));
        }
    }

    @Test
    void acceptsCommonJsNamedFunctionAndExpressionScripts() {
        GraalRuleScriptExecutor executor = new GraalRuleScriptExecutor(STATEMENT_LIMIT);
        Map<String, Object> valid = Map.of("name", "Block", "enabled", true);
        Map<String, Object> invalid = Map.of("name", "", "enabled", false);
        try (RuleScriptExecutor.Session session = executor.openSession(Map.of("prefix", "B"))) {
            String commonJs = """
                    const normalize = value => value.trim().toUpperCase();
                    module.exports = (element, context) =>
                      normalize(element.name).startsWith(context.prefix);
                    """;
            assertEquals(Boolean.TRUE, result(session, "COMMONJS", commonJs, valid));
            assertEquals(Boolean.FALSE, result(session, "COMMONJS", commonJs, invalid));
            assertEquals(Boolean.TRUE, result(session, "EXPORTS",
                    "exports.check = element => element.enabled;", valid));

            String namedFunction = """
                    function check(element) {
                      return element.enabled;
                    }
                    """;
            assertEquals(Boolean.TRUE, result(session, "NAMED", namedFunction, valid));
            assertEquals(Boolean.FALSE, result(session, "NAMED", namedFunction, invalid));

            assertEquals(Boolean.TRUE, result(session, "EXPRESSION",
                    "element.name?.trim().length > 0", valid));
            assertEquals(Boolean.FALSE, result(session, "EXPRESSION",
                    "element.name?.trim().length > 0", invalid));
            assertEquals(Boolean.TRUE, result(session, "SNIPPET", """
                    const name = element.name?.trim() ?? "";
                    return name.length > 0;
                    """, valid));

            String helpers = """
                    function normalize(value) { return value.trim(); }
                    function check(element) { return normalize(element.name).length > 0; }
                    """;
            assertEquals(Boolean.TRUE, result(session, "HELPERS", helpers, valid));
        }
    }

    @Test
    void supportsConsoleAndReportsScriptLocations() {
        GraalRuleScriptExecutor executor = new GraalRuleScriptExecutor(STATEMENT_LIMIT);
        try (RuleScriptExecutor.Session session = executor.openSession(Map.of())) {
            assertEquals(Boolean.TRUE, result(session, "CONSOLE", """
                    console.log("checking", element.name);
                    console.info({ rule: "example" });
                    console.warn("warning");
                    console.error("error");
                    module.exports = element => element.name === "Block";
                    """, Map.of("name", "Block")));

            Map<String, Object> failure = session.executeBatch("LOCATION", """
                    module.exports = element => {
                      return element.missing.call();
                    };
                    """, List.of(Map.of())).get(0);
            String message = String.valueOf(failure.get("error"));
            assertTrue(message.contains("第 2 行"), message);
            assertTrue(message.contains("第 10 列"), message);
        }
    }

    private Object result(RuleScriptExecutor.Session session, String id, String script,
                          Map<String, Object> element) {
        Map<String, Object> outcome = session.executeBatch(id, script, List.of(element)).get(0);
        assertTrue(!outcome.containsKey("error"), String.valueOf(outcome.get("error")));
        return outcome.get("result");
    }

    @Test
    void matchesFrozenGoldenResults() throws Exception {
        ModelValidationService service = new ModelValidationService(null,
                new GraalRuleScriptExecutor(STATEMENT_LIMIT));
        List<ValidationRule> rules = new RuleService(null).defaultRules();
        var mapper = JsonMapper.builder().build();

        for (String[] testCase : CASES) {
            ParsedModel model;
            try (InputStream input = getClass().getResourceAsStream("/golden/" + testCase[0])) {
                model = mapper.readValue(input, ParsedModel.class);
            }
            ValidationResult result = service.validate(model, rules);
            List<String> expected = Files.readAllLines(
                    Path.of("src/test/resources/golden", testCase[1]), StandardCharsets.UTF_8);
            assertEquals(expected, fingerprint(result), testCase[0]);
            assertTrue(result.getIssues().stream().noneMatch(issue ->
                    ModelValidationService.CODE_RULE_SCRIPT_ERROR.equals(issue.getCode())), testCase[0]);
        }
    }

    private List<String> fingerprint(ValidationResult result) {
        List<String> lines = new ArrayList<>();
        List<String> issues = new ArrayList<>();
        for (ModelIssue issue : result.getIssues()) {
            issues.add(String.join(" | ", nz(issue.getCode()), nz(issue.getElementId()),
                    nz(issue.getReferenceId()), nz(issue.getSeverity()), oneLine(issue.getMessage())));
        }
        issues.sort(String::compareTo);
        lines.add("issues.total=" + issues.size());
        lines.addAll(issues);
        lines.add("rulesMatched=" + result.getRulesMatched());
        lines.add("rulesExecuted=" + result.getRulesExecuted());
        var statistics = result.getStatistics();
        lines.add("statistics=" + (statistics == null ? "-" : statistics.getElements() + "/"
                + statistics.getRelations() + "/" + statistics.getDiagrams() + "/"
                + statistics.getViews() + "/dangling=" + statistics.getDanglingReferences()
                + "/dupId=" + statistics.getDuplicateIds()));
        return lines;
    }

    private String nz(String value) {
        return value == null ? "" : value;
    }

    private String oneLine(String value) {
        return value == null ? "" : value.replace("\r", " ").replace("\n", " ").trim();
    }
}
