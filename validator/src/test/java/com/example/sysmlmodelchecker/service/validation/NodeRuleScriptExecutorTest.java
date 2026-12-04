package com.example.sysmlmodelchecker.service.validation;

import org.junit.jupiter.api.Test;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class NodeRuleScriptExecutorTest {

    private static final Path ROOT = Path.of("..").toAbsolutePath().normalize();
    private static final Path WORKER = ROOT.resolve("packaging/rule-runtime/worker.cjs");
    private static final Path MODULES = ROOT.resolve("packaging/rule-runtime/node_modules");

    @Test
    void executesOfflineAllowlistedPackagesAndSnippets() {
        try (RuleScriptExecutor.Session session = executor(2_000).openSession(Map.of("prefix", "B"))) {
            String script = """
                    const _ = require('lodash');
                    const dayjs = require('dayjs');
                    module.exports = element => _.startCase(element.name) === 'Block'
                      && dayjs('2026-01-01').year() === 2026;
                    """;
            assertEquals(Boolean.TRUE, result(session, "LODASH", script, Map.of("name", "block")));
            assertEquals(Boolean.TRUE, result(session, "EXPRESSION",
                    "element.name.trim().length > 0", Map.of("name", "Block")));
        }
    }

    @Test
    void deniesNodeSystemModulesAndUnlistedPackages() {
        try (RuleScriptExecutor.Session session = executor(2_000).openSession(Map.of())) {
            Map<String, Object> fs = outcome(session, "FS", """
                    const fs = require('fs');
                    module.exports = () => true;
                    """, Map.of());
            assertTrue(String.valueOf(fs.get("error")).contains("不允许加载模块"));

            Map<String, Object> child = outcome(session, "CHILD", """
                    module.exports = () => { require('child_process').execSync('whoami'); return true; };
                    """, Map.of());
            assertTrue(String.valueOf(child.get("error")).contains("不允许加载模块"));

            Map<String, Object> other = outcome(session, "OTHER", """
                    module.exports = () => { require('fast-xml-parser'); return true; };
                    """, Map.of());
            assertTrue(String.valueOf(other.get("error")).contains("不允许加载模块"));

            Map<String, Object> globals = outcome(session, "GLOBALS", """
                    module.exports = () => typeof process === 'undefined'
                      && typeof global === 'undefined' && typeof Buffer === 'undefined'
                      && typeof setTimeout === 'undefined' && typeof fetch === 'undefined';
                    """, Map.of());
            assertEquals(Boolean.TRUE, globals.get("result"));
        }
    }

    @Test
    void isolatesRuntimeErrorsAndReportsLocation() {
        try (RuleScriptExecutor.Session session = executor(2_000).openSession(Map.of())) {
            List<Map<String, Object>> results = session.executeBatch("ERRORS", """
                    module.exports = element => {
                      if (element.fail) { element.missing.call(); }
                      return true;
                    };
                    """, List.of(Map.of("fail", true), Map.of("fail", false)));
            assertTrue(String.valueOf(results.get(0).get("error")).contains("module.exports (rule-ERRORS.js:2:"));
            assertEquals(Boolean.TRUE, results.get(1).get("result"));
        }
    }

    @Test
    void stopsRunawayScriptAndReportsFollowingCandidates() {
        try (RuleScriptExecutor.Session session = executor(500).openSession(Map.of())) {
            List<Map<String, Object>> results = session.executeBatch("TIMEOUT", """
                    module.exports = element => {
                      if (element.loop) { while (true) {} }
                      return true;
                    };
                    """, List.of(Map.of("loop", true), Map.of("loop", false)));
            assertTrue(results.get(0).containsKey("error"));
            assertEquals(Boolean.TRUE, results.get(1).get("result"), results.toString());
        }
    }

    @Test
    void limitsRequireTimeAndSerializesConsole() {
        try (RuleScriptExecutor.Session session = executor(100).openSession(Map.of())) {
            Map<String, Object> timeout = outcome(session, "REQUIRE_TIMEOUT", """
                    while (true) {}
                    module.exports = () => true;
                    """, Map.of());
            assertTrue(timeout.containsKey("error"));
        }
        try (RuleScriptExecutor.Session session = executor(2_000).openSession(Map.of())) {
            Map<String, Object> first = outcome(session, "LOG", """
                    console.log('first', element.name);
                    module.exports = () => true;
                    """, Map.of("name", "one"));
            @SuppressWarnings("unchecked")
            List<Map<String, Object>> logs = (List<Map<String, Object>>) first.get("log");
            assertEquals("first one", logs.get(0).get("message"));
            Map<String, Object> second = outcome(session, "LOG", "module.exports = () => true;", Map.of());
            assertEquals(List.of(), second.get("log"));
        }
    }

    @Test
    void missingWorkerFailsClearly() {
        NodeRuleScriptExecutor executor = new NodeRuleScriptExecutor(
                processNode(), "missing-worker.cjs", MODULES.toString(), List.of(), 2_000, 128);
        org.junit.jupiter.api.Assertions.assertThrows(IllegalStateException.class,
                () -> executor.openSession(Map.of()));
    }

    private Object result(RuleScriptExecutor.Session session, String id, String script,
                          Map<String, Object> element) {
        Map<String, Object> outcome = outcome(session, id, script, element);
        assertFalse(outcome.containsKey("error"), String.valueOf(outcome.get("error")));
        return outcome.get("result");
    }

    private Map<String, Object> outcome(RuleScriptExecutor.Session session, String id,
                                        String script, Map<String, Object> element) {
        return session.executeBatch(id, script, List.of(element)).get(0);
    }

    private NodeRuleScriptExecutor executor(long timeoutMs) {
        assertTrue(Files.isRegularFile(WORKER), WORKER.toString());
        return new NodeRuleScriptExecutor(processNode(), WORKER.toString(), MODULES.toString(),
                List.of("lodash", "dayjs"), timeoutMs, 128);
    }

    private String processNode() {
        String configured = System.getProperty("rule.test.node");
        return configured == null || configured.isBlank() ? "node" : configured;
    }
}
