package com.example.sysmlmodelchecker.service.validation;

import org.graalvm.polyglot.Context;
import org.graalvm.polyglot.HostAccess;
import org.graalvm.polyglot.Value;
import org.graalvm.polyglot.io.IOAccess;
import com.example.sysmlmodelchecker.model.ValidationRule;
import com.example.sysmlmodelchecker.model.dto.ModelIssue;
import com.example.sysmlmodelchecker.model.dto.ParsedModel;
import com.example.sysmlmodelchecker.model.dto.ValidationResult;
import com.example.sysmlmodelchecker.service.RuleService;
import tools.jackson.databind.json.JsonMapper;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

/** Standalone probe run under the packaged Win7 JRE during the GraalJS viability check. */
public final class GraalSmokeProbe {

    private GraalSmokeProbe() {
    }

    public static void main(String[] args) throws Exception {
        long started = System.nanoTime();
        try (Context context = Context.newBuilder("js")
                .allowAllAccess(false)
                .allowIO(IOAccess.NONE)
                .allowHostAccess(HostAccess.NONE)
                .allowHostClassLookup(name -> false)
                .allowCreateThread(false)
                .allowCreateProcess(false)
                .build()) {
            Value arithmetic = context.eval("js", "1 + 1");
            require(arithmetic.asInt() == 2, "basic JavaScript evaluation failed");

            Value result = context.eval("js", """
                    const main = (element, context) => {
                      const { name } = element;
                      const tags = context.tags ?? [];
                      return { valid: name?.trim().length > 0, labels: tags.map(tag => tag.toUpperCase()) };
                    };
                    main({ name: "  SysML  " }, { tags: ["block", "port"] });
                    """);
            require(result.getMember("valid").asBoolean(), "main(element, context) failed");
            require(result.getMember("labels").getArraySize() == 2, "array methods failed");

            boolean javaAccessBlocked = false;
            try {
                context.eval("js", "Java.type('java.lang.Runtime')");
            } catch (RuntimeException expected) {
                javaAccessBlocked = true;
            }
            require(javaAccessBlocked, "Java host access was not blocked");

            long elapsedMs = (System.nanoTime() - started) / 1_000_000;
            System.out.println("GraalJS smoke passed; result=" + result + "; elapsedMs=" + elapsedMs);
        }
        if (args.length > 0) {
            verifyGolden(args[0]);
        }
    }

    private static void verifyGolden(String root) throws Exception {
        Path golden = Path.of(root, "src", "test", "resources", "golden");
        var mapper = JsonMapper.builder().build();
        List<ValidationRule> rules = new RuleService(null).defaultRules();
        ModelValidationService service = new ModelValidationService(null,
                new GraalRuleScriptExecutor(100_000));
        long started = System.nanoTime();
        for (String name : List.of("model-sample.json", "model-complex-k3.json")) {
            ParsedModel model;
            try (var input = Files.newInputStream(golden.resolve(name))) {
                model = mapper.readValue(input, ParsedModel.class);
            }
            ValidationResult result = service.validate(model, rules);
            String expectedName = name.equals("model-sample.json")
                    ? "expected-sample.txt" : "expected-complex-k3.txt";
            List<String> expected = Files.readAllLines(golden.resolve(expectedName));
            List<String> actual = new java.util.ArrayList<>();
            for (ModelIssue issue : result.getIssues()) {
                actual.add(String.join(" | ", text(issue.getCode()), text(issue.getElementId()),
                        text(issue.getReferenceId()), text(issue.getSeverity()),
                        text(issue.getMessage()).replace("\r", " ").replace("\n", " ").trim()));
            }
            java.util.Collections.sort(actual);
            actual.add(0, "issues.total=" + (actual.size()));
            actual.add("rulesMatched=" + result.getRulesMatched());
            actual.add("rulesExecuted=" + result.getRulesExecuted());
            var statistics = result.getStatistics();
            actual.add("statistics=" + statistics.getElements() + "/" + statistics.getRelations() + "/"
                    + statistics.getDiagrams() + "/" + statistics.getViews()
                    + "/dangling=" + statistics.getDanglingReferences()
                    + "/dupId=" + statistics.getDuplicateIds());
            require(actual.equals(expected), name + " golden mismatch");
            require(result.getIssues().stream().noneMatch(issue ->
                    ModelValidationService.CODE_RULE_SCRIPT_ERROR.equals(issue.getCode())),
                    name + " rule script error");
            System.out.println("Graal golden passed: " + name + "; issues=" + result.getIssues().size()
                    + "; durationMs=" + result.getDurationMs());
        }
        System.out.println("Packaged-JRE golden elapsedMs=" + (System.nanoTime() - started) / 1_000_000);
    }

    private static String text(String value) {
        return value == null ? "" : value;
    }

    private static void require(boolean condition, String message) {
        if (!condition) {
            throw new IllegalStateException(message);
        }
    }
}
