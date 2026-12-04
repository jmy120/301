package com.example.sysmlmodelchecker.service.validation;

import java.util.regex.Pattern;
import java.io.IOException;
import java.nio.charset.StandardCharsets;

/** Shared rule functions. Runtime injection keeps stored rule scripts focused on their predicates. */
public final class RuleScriptLibrary {
    private RuleScriptLibrary() { }

    private static final String SOURCE = """
            function ruleViewIsType(view, context, type) {
              if (ruleIsType(view, type)) { return true; }
              var es = context.elementsById[view.modelElementId] || [];
              for (var i = 0; i < es.length; i++) {
                if (ruleIsType(es[i], type)) { return true; }
              }
              return false;
            }
            function ruleIsType(o, type) {
              if (o == null) { return false; }
              var flags = o._validationTypes;
              if (flags != null) { return flags[type.toLowerCase()] === true; }
              var mc = ("" + (o.metaClass || o.kind || "")).split(":");
              if (mc[mc.length-1].toLowerCase() === type.toLowerCase()) { return true; }
              var st = o.stereotypes || [];
              for (var i = 0; i < st.length; i++) {
                var parts = ("" + st[i]).split(":");
                if (parts[parts.length-1].toLowerCase() === type.toLowerCase()) { return true; }
              }
              return false;
            }
            """;

    private static final String QUERY_SOURCE = loadQuerySource();

    private static String loadQuerySource() {
        try (var input = RuleScriptLibrary.class.getResourceAsStream("/rule-query.js")) {
            if (input == null) throw new IllegalStateException("缺少规则查询函数库");
            return new String(input.readAllBytes(), StandardCharsets.UTF_8);
        } catch (IOException ex) {
            throw new IllegalStateException("无法读取规则查询函数库", ex);
        }
    }

    public static String source() {
        return SOURCE + QUERY_SOURCE;
    }

    /** Export only missing dependencies; existing user-defined helpers always take precedence. */
    public static String standalone(String script) {
        if (script == null || script.isBlank()) return script;
        StringBuilder prefix = new StringBuilder();
        boolean needsView = mentions(script, "ruleViewIsType") && !defines(script, "ruleViewIsType");
        boolean needsQuery = (mentions(script, "ruleQuery") && !defines(script, "ruleQuery"))
                || (mentions(script, "ruleReferencesValid") && !defines(script, "ruleReferencesValid"))
                || (mentions(script, "ruleReferenceIds") && !defines(script, "ruleReferenceIds"));
        if ((needsView || needsQuery || mentions(script, "ruleIsType")) && !defines(script, "ruleIsType")) {
            prefix.append(SOURCE.substring(SOURCE.indexOf("function ruleIsType(")));
        }
        if (needsView) {
            prefix.append(SOURCE, 0, SOURCE.indexOf("function ruleIsType("));
        }
        if (needsQuery) {
            String[] names = {"ruleReferenceIds", "ruleReferencesValid", "ruleQuery"};
            for (int i = 0; i < names.length; i++) {
                if (defines(script, names[i])) continue;
                int start = QUERY_SOURCE.indexOf("function " + names[i] + "(");
                int end = i + 1 < names.length ? QUERY_SOURCE.indexOf("function " + names[i + 1] + "(") : QUERY_SOURCE.length();
                prefix.append(QUERY_SOURCE, start, end);
            }
        }
        return prefix.isEmpty() ? script : prefix + "\n" + script;
    }

    private static boolean mentions(String script, String name) {
        return Pattern.compile("\\b" + name + "\\s*\\(").matcher(script).find();
    }

    private static boolean defines(String script, String name) {
        return Pattern.compile("\\b(?:function\\s+|(?:var|let|const)\\s+)" + name + "\\b")
                .matcher(script).find();
    }
}
