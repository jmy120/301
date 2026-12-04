package com.example.sysmlmodelchecker.service.validation;

import java.util.List;
import java.util.Map;

/** Executes rule scripts against candidate elements inside a validation-scoped session. */
public interface RuleScriptExecutor {

    Session openSession(Map<String, Object> context);

    interface Session extends AutoCloseable {
        /** Returns one {@code result} or {@code error} entry per candidate, in input order. */
        List<Map<String, Object>> executeBatch(String ruleId, String script,
                                               List<Map<String, Object>> elements);

        @Override
        void close();
    }
}
