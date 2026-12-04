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
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class NodeGoldenRegressionTest {

    @Test
    void matchesSelfEngineGolden() throws Exception {
        Path root = Path.of("..").toAbsolutePath().normalize();
        String node = System.getProperty("rule.test.node", "node");
        NodeRuleScriptExecutor executor = new NodeRuleScriptExecutor(node,
                root.resolve("packaging/rule-runtime/worker.cjs").toString(),
                root.resolve("packaging/rule-runtime/node_modules").toString(),
                List.of("lodash", "dayjs"), 2_000, 128);
        ModelValidationService service = new ModelValidationService(null, executor);
        List<ValidationRule> rules = new RuleService(null).defaultRules();
        var mapper = JsonMapper.builder().build();
        for (String name : List.of("sample", "complex-k3")) {
            ParsedModel model;
            try (InputStream input = getClass().getResourceAsStream("/golden/model-" + name + ".json")) {
                model = mapper.readValue(input, ParsedModel.class);
            }
            ValidationResult result = service.validate(model, rules);
            List<String> actual = new ArrayList<>();
            for (ModelIssue issue : result.getIssues()) {
                actual.add(String.join(" | ", text(issue.getCode()), text(issue.getElementId()),
                        text(issue.getReferenceId()), text(issue.getSeverity()),
                        text(issue.getMessage()).replace("\r", " ").replace("\n", " ").trim()));
            }
            java.util.Collections.sort(actual);
            actual.add(0, "issues.total=" + actual.size());
            actual.add("rulesMatched=" + result.getRulesMatched());
            actual.add("rulesExecuted=" + result.getRulesExecuted());
            var stats = result.getStatistics();
            actual.add("statistics=" + stats.getElements() + "/" + stats.getRelations() + "/"
                    + stats.getDiagrams() + "/" + stats.getViews() + "/dangling="
                    + stats.getDanglingReferences() + "/dupId=" + stats.getDuplicateIds());
            List<String> expected = Files.readAllLines(Path.of("src/test/resources/golden/expected-"
                    + name + ".txt"), StandardCharsets.UTF_8);
            assertEquals(expected, actual, name);
            assertTrue(result.getIssues().stream().noneMatch(issue ->
                    ModelValidationService.CODE_RULE_SCRIPT_ERROR.equals(issue.getCode())));
        }
    }

    private static String text(String value) {
        return value == null ? "" : value;
    }
}
