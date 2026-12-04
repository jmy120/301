package com.example.sysmlmodelchecker.service.validation;

import com.example.sysmlmodelchecker.model.dto.*;
import com.example.sysmlmodelchecker.service.RuleService;
import com.example.sysmlmodelchecker.service.report.RuleCatalogRenderer;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import tools.jackson.databind.json.JsonMapper;
import java.nio.file.*;
import java.util.*;
import java.util.stream.Collectors;
import static org.junit.jupiter.api.Assertions.*;

/** Explicit opt-in: compares existing rules and writes review evidence, never records golden expectations. */
@EnabledIfSystemProperty(named="direct.audit", matches="true")
class DirectRequirementsAuditTest {
    private static final Set<String> ADDED=Set.of("GEN-013","GEN-014","GEN-015","ACT-013","ACT-014","ACT-015","SEQ-009","SEQ-010");
    @Test void exportAndCompare() throws Exception {
        var out=Path.of("../_work/reference-review-20261112");Files.createDirectories(out);
        var rules=new RuleService(null).defaultRules();assertEquals(90,rules.size());
        var mapper=JsonMapper.builder().build();var evidence=new ArrayList<Map<String,Object>>();
        Files.writeString(Path.of("docs/RULES.md"),RuleCatalogRenderer.renderMarkdown(rules));
        var defs=new ArrayList<Map<String,Object>>();
        for(var r:rules){var row=new LinkedHashMap<String,Object>();row.put("code",r.getRuleCode());row.put("name",r.getRuleName());row.put("scope",r.getScope());row.put("target",r.getTargetType());row.put("severity",r.getSeverity());row.put("condition",r.getCondition());row.put("description",r.getDescription());row.put("message",r.getMessage());row.put("fix",r.getFixSuggestion());row.put("version",r.getRuleVersion());defs.add(row);}
        mapper.writerWithDefaultPrettyPrinter().writeValue(out.resolve("rules.json").toFile(),defs);
        var models=new LinkedHashMap<String,ParsedModel>();
        for(String fixture:List.of("sample","complex-k3"))try(var stream=getClass().getResourceAsStream("/golden/model-"+fixture+".json")){models.put(fixture,mapper.readValue(stream,ParsedModel.class));}
        for(String filename:List.of("model.json","navigation-spacecraft.json")){
            var file=Path.of("../_work",filename);if(Files.exists(file))models.put(filename,mapper.readValue(file.toFile(),ParsedModel.class));
        }
        for(var entry:models.entrySet()){
            var service=new ModelValidationService(null);long start=System.nanoTime();
            var before=service.validate(entry.getValue(),rules.stream().filter(r->!ADDED.contains(r.getRuleCode())).toList());
            var after=service.validate(entry.getValue(),rules);
            assertTrue(after.getIssues().stream().noneMatch(i->"RULE_SCRIPT_ERROR".equals(i.getCode())));
            var old=before.getIssues().stream().map(DirectRequirementsAuditTest::fingerprint).sorted().toList();
            var retained=after.getIssues().stream().filter(i->!ADDED.contains(String.valueOf(i.getRuleCode()))).map(DirectRequirementsAuditTest::fingerprint).sorted().toList();
            assertEquals(old,retained,"Existing rule results must not change: "+entry.getKey());
            var added=after.getIssues().stream().filter(i->ADDED.contains(String.valueOf(i.getRuleCode()))).toList();
            var counts=added.stream().collect(Collectors.groupingBy(ModelIssue::getRuleCode,TreeMap::new,Collectors.counting()));
            var row=new LinkedHashMap<String,Object>();row.put("model",entry.getKey());row.put("existingIssues",old.size());row.put("newIssues",added.size());row.put("byRule",counts);row.put("secondsForBothRuns",(System.nanoTime()-start)/1e9);row.put("addedIssues",added);evidence.add(row);
            System.out.println(entry.getKey()+" old="+old.size()+" added="+counts);
        }
        mapper.writerWithDefaultPrettyPrinter().writeValue(out.resolve("regression.json").toFile(),evidence);
    }
    private static String fingerprint(ModelIssue i){return i.getCode()+"|"+i.getRuleCode()+"|"+i.getElementId()+"|"+i.getReferenceId()+"|"+i.getMessage();}
}
