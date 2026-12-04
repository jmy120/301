package com.example.sysmlmodelchecker.service.validation;

import com.example.sysmlmodelchecker.controller.RuleController;
import com.example.sysmlmodelchecker.model.Result;
import com.example.sysmlmodelchecker.service.RuleService;
import com.example.sysmlmodelchecker.model.ValidationRule;
import com.example.sysmlmodelchecker.model.dto.ParsedModel;
import com.example.sysmlmodelchecker.model.dto.ValidationResult;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class RuleDryRunControllerTest {
    private final ObjectMapper mapper = JsonMapper.builder().build();
    private final RuleController controller = new RuleController(new RuleService(null), mapper, new ModelValidationService(null));

    @Test
    void runsUnsavedRuleAndReturnsSummaryAndSamples() throws Exception {
        Result<Map<String, Object>> result = run(request("function main(element) { return element.name !== 'bad'; }", ""));
        assertTrue(result.isSuccess());
        assertEquals(2, result.getData().get("candidates"));
        assertEquals(1, result.getData().get("hits"));
        assertEquals(1, result.getData().get("passes"));
        assertEquals(0, result.getData().get("scriptErrors"));
        assertEquals("bad", ((Map<?, ?>) ((java.util.List<?>) result.getData().get("samples")).get(0)).get("elementId"));
    }

    @Test
    void includeScopeUsesSameCandidateFilterAsValidation() throws Exception {
        Result<Map<String, Object>> result = run(request("function main(element) { return false; }",
                ",\"elementScope\":{\"mode\":\"include\",\"ids\":[\"good\"]}"));
        assertTrue(result.isSuccess());
        assertEquals(1, result.getData().get("candidates"));
        assertEquals(1, result.getData().get("hits"));
    }

    @Test
    void scriptErrorsAreSeparatedFromHitsAndInvalidInputsAreReadable() throws Exception {
        Result<Map<String, Object>> result = run(request("function main(element) { throw new Error('bad script'); }", ""));
        assertEquals(2, result.getData().get("scriptErrors"));
        assertEquals(0, result.getData().get("hits"));
        assertEquals(2, ((java.util.List<?>) result.getData().get("errorSamples")).size());
        assertEquals("模型数据不能为空", run("{\"rule\":{\"targetType\":\"Class\",\"script\":\"x\"}}").getMessage());
        assertEquals("求解脚本不能为空", run("{\"rule\":{\"targetType\":\"Class\",\"script\":\" \"},\"model\":{}}").getMessage());
        assertEquals("检测对象不能为空", run("{\"rule\":{\"script\":\"x\"},\"model\":{}}").getMessage());
    }

    @Test
    void eachDefaultRuleTrialMatchesItsFullValidationIssues() throws Exception {
        ParsedModel model;
        try (var input = getClass().getResourceAsStream("/golden/model-complex-k3.json")) {
            model = mapper.readValue(input, ParsedModel.class);
        }
        var rules = new RuleService(null).defaultRules();
        var service = new ModelValidationService(null);
        ValidationResult complete = service.validate(model, rules);
        for (ValidationRule rule : rules) {
            ValidationResult trial = service.validateRules(model, java.util.List.of(rule), null, true);
            long expectedHits = complete.getIssues().stream().filter(issue -> "rule".equals(issue.getSource())
                    && rule.getRuleCode().equals(issue.getRuleCode()) && rule.getRuleCode().equals(issue.getCode())).count();
            long expectedErrors = complete.getIssues().stream().filter(issue -> "rule".equals(issue.getSource())
                    && rule.getRuleCode().equals(issue.getRuleCode())
                    && ModelValidationService.CODE_RULE_SCRIPT_ERROR.equals(issue.getCode())).count();
            assertEquals(expectedHits, trial.getIssues().stream().filter(issue -> rule.getRuleCode().equals(issue.getCode())).count(), rule.getRuleCode());
            assertEquals(expectedErrors, trial.getIssues().stream().filter(issue -> ModelValidationService.CODE_RULE_SCRIPT_ERROR.equals(issue.getCode())).count(), rule.getRuleCode());
        }
    }

    private Result<Map<String, Object>> run(String json) throws Exception {
        return controller.dryRun(mapper.readTree(json));
    }

    private String request(String script, String scope) {
        return """
                {"rule":{"ruleCode":"TST-DRY","ruleName":"试跑","targetType":"Class","severity":"WARNING","message":"命中","script":%s},"model":{"id":"sample","elements":[{"id":"bad","metaClass":"uml:Class","name":"bad"},{"id":"good","metaClass":"uml:Class","name":"good"}]}%s}
                """.formatted(quote(script), scope);
    }

    private String quote(String value) { return mapper.valueToTree(value).toString(); }
}
