package com.example.sysmlmodelchecker.service.validation;

import com.example.sysmlmodelchecker.service.RuleService;
import com.example.sysmlmodelchecker.service.report.RuleCatalogRenderer;
import com.example.sysmlmodelchecker.model.dto.ParsedModel;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import tools.jackson.databind.json.JsonMapper;
import java.nio.file.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;

/** 显式运行时，从真实种子生成交付文档和逐规则夹具执行记录。 */
@EnabledIfSystemProperty(named="rules.export", matches="true")
class RuleDocumentationExportTest {
    @Test void exportActualSeedSnapshotAndCoverage() throws Exception {
        var rules = new RuleService(null).defaultRules();
        var mapper = JsonMapper.builder().build();
        Path docs = Path.of("docs");
        var definitions = new ArrayList<Map<String,Object>>();
        for (var r:rules) {
            var row = new LinkedHashMap<String,Object>();
            row.put("code",r.getRuleCode()); row.put("name",r.getRuleName()); row.put("target",r.getTargetType());
            row.put("scope",r.getScope()); row.put("severity",r.getSeverity().name());
            row.put("condition",r.getCondition()); row.put("description",r.getDescription());
            row.put("message",r.getMessage()); row.put("fix",r.getFixSuggestion()); row.put("version",r.getRuleVersion());
            definitions.add(row);
        }
        Files.writeString(Path.of("_work/rule-audit-20261108/after-rules.json"),mapper.writeValueAsString(definitions),StandardCharsets.UTF_8);
        Files.writeString(docs.resolve("RULES.md"),RuleCatalogRenderer.renderMarkdown(rules),StandardCharsets.UTF_8);
        var coverage = new ArrayList<Map<String,Object>>();
        var service = new ModelValidationService(null);
        for (String fixture:List.of("sample","complex-k3")) {
            ParsedModel model;
            try(var input=getClass().getResourceAsStream("/golden/model-"+fixture+".json")) { model=mapper.readValue(input,ParsedModel.class); }
            for (var rule:rules) {
                var result=service.validate(model,List.of(rule));
                var row=new LinkedHashMap<String,Object>();row.put("fixture",fixture);row.put("code",rule.getRuleCode());
                row.put("candidates",result.getRulesExecuted());row.put("violations",result.getIssues().stream().filter(i->rule.getRuleCode().equals(i.getRuleCode())).count());
                long errors=result.getIssues().stream().filter(i->"RULE_SCRIPT_ERROR".equals(i.getCode())).count();
                row.put("scriptErrors",errors);assertEquals(0,errors,rule.getRuleCode());coverage.add(row);
            }
        }
        Files.writeString(Path.of("_work/rule-audit-20261108/coverage.json"),mapper.writeValueAsString(coverage),StandardCharsets.UTF_8);
        assertEquals(90,definitions.size());
    }
}