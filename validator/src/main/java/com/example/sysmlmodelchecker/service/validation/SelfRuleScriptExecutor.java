package com.example.sysmlmodelchecker.service.validation;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/** Adapter retained for rollback and differential testing. */
public final class SelfRuleScriptExecutor implements RuleScriptExecutor {

    @Override
    public Session openSession(Map<String, Object> context) {
        RuleScriptEngine engine = new RuleScriptEngine();
        return new Session() {
            @Override
            public List<Map<String, Object>> executeBatch(String ruleId, String script,
                                                          List<Map<String, Object>> elements) {
                List<Map<String, Object>> results = new ArrayList<>(elements.size());
                for (Map<String, Object> element : elements) {
                    try {
                        results.add(Map.of("result", engine.execute(script, element, context)));
                    } catch (RuntimeException ex) {
                        String message = ex.getMessage() == null ? ex.getClass().getSimpleName() : ex.getMessage();
                        results.add(Map.of("error", message));
                    }
                }
                return results;
            }

            @Override
            public void close() {
            }
        };
    }
}
