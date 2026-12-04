package com.example.sysmlmodelchecker.service.validation;

import com.example.sysmlmodelchecker.service.RuleService;
import org.junit.jupiter.api.Test;
import java.util.List;
import java.util.Map;
import static org.junit.jupiter.api.Assertions.*;

class RuleScriptLibraryTest {
    @Test
    void seedsStorePredicatesWithoutSharedDefinitions() {
        var rules = new RuleService(null).defaultRules();
        assertEquals(90, rules.size());
        for (var rule : rules) {
            assertFalse(rule.getScript().contains("function ruleIsType("), rule.getRuleCode());
            assertFalse(rule.getScript().contains("function ruleViewIsType("), rule.getRuleCode());
        }
    }

    @Test
    void standaloneExportIncludesOnlyMissingDependenciesOnce() {
        String script = "function main(element, context) { return ruleViewIsType(element, context, 'Block'); }";
        String exported = RuleScriptLibrary.standalone(script);
        assertTrue(exported.contains("function ruleIsType("));
        assertTrue(exported.contains("function ruleViewIsType("));
        assertEquals(exported, RuleScriptLibrary.standalone(exported));
        String custom = "function ruleIsType(o, t) { return true; }\nfunction main(element) { return ruleIsType(element, 'Block'); }";
        assertEquals(custom, RuleScriptLibrary.standalone(custom));
        assertEquals("element.name !== ''", RuleScriptLibrary.standalone("element.name !== ''"));
    }

    @Test
    void helpersRecognizeSpecializationsAndSurviveLimitsWithoutCrossRuleOverrides() {
        Map<String, Object> block = Map.of("metaClass", "uml:Class", "_validationTypes", Map.of("block", true));
        try (var session = new GraalRuleScriptExecutor(2_000).openSession(
                Map.of("elementsById", Map.of("b", List.of(block))))) {
            assertEquals(true, session.executeBatch("view", "function main(element, context) { return ruleViewIsType(element, context, 'Block'); }",
                    List.of(Map.of("modelElementId", "b"))).get(0).get("result"));
            assertEquals(false, session.executeBatch("custom", "function ruleIsType(o,t) { return false; } function main(element) { return ruleIsType(element, 'Block'); }",
                    List.of(block)).get(0).get("result"));
            session.executeBatch("override", "function main(element) { globalThis.ruleIsType = () => false; return true; }", List.of(block));
            assertEquals(true, session.executeBatch("normal", "function main(element) { return ruleIsType(element, 'Block'); }", List.of(block)).get(0).get("result"));
            assertTrue(session.executeBatch("loop", "function main(element) { while (true) {} }", List.of(block)).get(0).containsKey("error"));
            assertEquals(true, session.executeBatch("recovered", "function main(element) { return ruleIsType(element, 'Block'); }", List.of(block)).get(0).get("result"));
        }
    }
}
