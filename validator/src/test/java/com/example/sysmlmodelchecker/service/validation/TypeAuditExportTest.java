package com.example.sysmlmodelchecker.service.validation;

import com.example.sysmlmodelchecker.service.RuleService;
import com.example.sysmlmodelchecker.service.report.RuleCatalogRenderer;
import com.example.sysmlmodelchecker.model.dto.*;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import tools.jackson.databind.json.JsonMapper;
import java.nio.file.*;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;

/** Audit evidence is kept separately; never silently re-records regression expectations. */
@EnabledIfSystemProperty(named="type.audit.export", matches="true")
class TypeAuditExportTest {
    @Test void export() throws Exception {
        var dir=Path.of("_work/type-audit-20261110");Files.createDirectories(dir);
        var mapper=JsonMapper.builder().build();var rules=new RuleService(null).defaultRules();
        var definitions=new ArrayList<Map<String,Object>>();
        for(var r:rules) {
            var row=new LinkedHashMap<String,Object>();row.put("code",r.getRuleCode());row.put("name",r.getRuleName());
            row.put("target",r.getTargetType());row.put("version",r.getRuleVersion());
            row.put("description",r.getDescription());row.put("script",r.getScript());definitions.add(row);
            row.put("condition",r.getCondition());row.put("message",r.getMessage());row.put("fix",r.getFixSuggestion());
            row.put("severity",r.getSeverity().name());
        }
        mapper.writerWithDefaultPrettyPrinter().writeValue(dir.resolve("after-rules.json").toFile(),definitions);
        Files.writeString(dir.resolve("RULES.md"),RuleCatalogRenderer.renderMarkdown(rules));
        for(String name:List.of("sample","complex-k3")) {
            ParsedModel model;try(var in=getClass().getResourceAsStream("/golden/model-"+name+".json")){model=mapper.readValue(in,ParsedModel.class);}
            var service=new ModelValidationService(null);var result=service.validate(model,rules);
            assertTrue(result.getIssues().stream().noneMatch(i->"RULE_SCRIPT_ERROR".equals(i.getCode())));
            mapper.writerWithDefaultPrettyPrinter().writeValue(dir.resolve("result-"+name+".json").toFile(),result);
            var lines=new ArrayList<String>();
            for(var i:result.getIssues())lines.add(String.join(" | ",nz(i.getCode()),nz(i.getElementId()),nz(i.getReferenceId()),nz(i.getSeverity()),nz(i.getMessage()).replace("\r"," ").replace("\n"," ").trim()));
            Collections.sort(lines);lines.add(0,"issues.total="+lines.size());lines.add("rulesMatched="+result.getRulesMatched());lines.add("rulesExecuted="+result.getRulesExecuted());
            var st=result.getStatistics();lines.add("statistics="+st.getElements()+"/"+st.getRelations()+"/"+st.getDiagrams()+"/"+st.getViews()+"/dangling="+st.getDanglingReferences()+"/dupId="+st.getDuplicateIds());
            Files.write(dir.resolve("actual-"+name+".txt"),lines);
            var coverage=new ArrayList<Map<String,Object>>();
            for(var rule:rules){var one=service.validate(model,List.of(rule));coverage.add(Map.of("code",rule.getRuleCode(),"candidates",one.getRulesExecuted(),"issues",one.getIssues().stream().filter(i->rule.getRuleCode().equals(i.getRuleCode())).count()));}
            mapper.writerWithDefaultPrettyPrinter().writeValue(dir.resolve("coverage-"+name+".json").toFile(),coverage);
        }
        assertEquals(90,definitions.size());
    }
    private static String nz(String s){return s==null?"":s;}
}
