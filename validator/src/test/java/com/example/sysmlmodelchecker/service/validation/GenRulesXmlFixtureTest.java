package com.example.sysmlmodelchecker.service.validation;

import com.example.sysmlmodelchecker.model.dto.*;
import com.example.sysmlmodelchecker.service.RuleService;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;
import java.nio.file.*;
import java.util.*;
import java.util.stream.Collectors;
import static org.junit.jupiter.api.Assertions.*;

/** Executes the delivered XML through the real parser and current GraalJS GEN definitions. */
class GenRulesXmlFixtureTest {
    @Test void invalidExamplesCoverEveryGenRuleAndRepairsPass() throws Exception {
        var base=Path.of("../examples/gen-rules");
        var mapper=JsonMapper.builder().build();
        var rules=new RuleService(null).defaultRules().stream()
            .filter(r->r.getRuleCode().startsWith("GEN-")).sorted(Comparator.comparing(r->r.getRuleCode())).toList();
        assertEquals(15,rules.size());
        var service=new ModelValidationService(null,new GraalRuleScriptExecutor(100_000));
        var invalid=parse("gen-all-invalid",base,mapper);
        var fixed=parse("gen-fixed-and-boundaries",base,mapper);
        var bad=service.validate(invalid,rules);
        var good=service.validate(fixed,rules);
        for(var result:List.of(bad,good)){
            assertEquals(15,result.getRulesMatched(),"All GEN rules must have candidates");
            assertTrue(result.getIssues().stream().noneMatch(i->"RULE_SCRIPT_ERROR".equals(i.getCode())),
                ()->result.getIssues().stream().map(i->i.getCode()+":"+i.getMessage()).toList().toString());
            assertTrue(result.getIssues().stream().noneMatch(i->"builtin".equals(i.getSource())),
                "Fixture must not contain duplicate IDs, unresolved references or inconsistent ownership");
        }
        assertTrue(good.getIssues().isEmpty(),()->"Repaired model must pass all GEN checks: "+
            good.getIssues().stream().map(i->i.getRuleCode()+":"+i.getElementId()+":"+i.getMessage()).toList());
        assertEquals(15,invalid.getDiagrams().size());
        assertEquals(27,fixed.getDiagrams().size());
        var rows=new ArrayList<Map<String,Object>>();
        for(var rule:rules){
            String code=rule.getRuleCode();
            var hits=bad.getIssues().stream().filter(i->code.equals(i.getRuleCode())).toList();
            assertFalse(hits.isEmpty(),"Uncovered GEN rule: "+code);
            String key=code.replace("-","").toLowerCase(Locale.ROOT);
            Set<String> intended= switch(code){
                case "GEN-001" -> Set.of("gen001-block","gen001-specialized");
                case "GEN-002" -> Set.of("gen002-a","gen002-b");
                case "GEN-004" -> Set.of("gen004-requirement");
                case "GEN-011" -> Set.of("gen011-a");
                default -> Set.of("diagram-"+key);
            };
            var actual=hits.stream().map(ModelIssue::getElementId).collect(Collectors.toSet());
            assertTrue(actual.containsAll(intended),"Wrong object for "+code+": "+actual);
            assertEquals(code.equals("GEN-007")?2:intended.size(),hits.size(),"Unexpected extra hit for "+code);
            var row=new LinkedHashMap<String,Object>();
            row.put("ruleCode",code);row.put("ruleName",rule.getRuleName());row.put("severity",rule.getSeverity());
            row.put("invalidHits",hits.size());row.put("hitIds",hits.stream().map(ModelIssue::getElementId).toList());
            row.put("fixedHits",0);rows.add(row);
        }
        // Prove the counting rule's actual threshold rather than assuming a node count.
        var gen3bad=invalid.getViews().stream().filter(v->"diagram-gen003".equals(v.getDiagramId())).count();
        var gen3good=fixed.getViews().stream().filter(v->"diagram-gen003".equals(v.getDiagramId())).count();
        assertEquals(31,gen3bad);assertEquals(30,gen3good);
        assertEquals(18,bad.getIssues().stream().filter(i->i.getRuleCode()!=null).count());
        assertEquals(2,invalid.getIssues().size());
        assertTrue(invalid.getIssues().stream().allMatch(i->"MISSING_NAME".equals(i.getCode())));
        // Keep delivered parsed snapshots and evidence tied to the same parsed model IDs.
        for(var entry:Map.of("gen-all-invalid",invalid,"gen-fixed-and-boundaries",fixed).entrySet()){
            String json=mapper.writerWithDefaultPrettyPrinter().writeValueAsString(entry.getValue());
            Files.writeString(base.resolve(entry.getKey()+".parsed.json"),json);
            Files.writeString(base.resolve(entry.getKey()+".parsed.js"),
                "// GEN example parsed and validated by the regression check.\nexport const parsedModel = "+json+";\nexport default parsedModel;\n");
        }
        mapper.writerWithDefaultPrettyPrinter().writeValue(base.resolve("validation-invalid.json").toFile(),bad);
        mapper.writerWithDefaultPrettyPrinter().writeValue(base.resolve("validation-fixed.json").toFile(),good);
        var report=new LinkedHashMap<String,Object>();
        report.put("engine","graal");report.put("ruleSeedVersion","1.15");report.put("genRules",15);
        report.put("coveredRules",rows.size());report.put("invalidGenIssues",bad.getIssues().stream().filter(i->i.getRuleCode()!=null).count());
        report.put("invalidParserIssues",invalid.getIssues().size());report.put("fixedAllIssues",good.getIssues().size());
        report.put("invalidDiagrams",invalid.getDiagrams().size());report.put("fixedDiagrams",fixed.getDiagrams().size());
        report.put("boundaryDiagrams",12);report.put("gen3InvalidGraphicViews",gen3bad);report.put("gen3FixedGraphicViews",gen3good);
        report.put("coverage",rows);
        mapper.writerWithDefaultPrettyPrinter().writeValue(base.resolve("coverage.json").toFile(),report);
        System.out.println("GEN_FIXTURE "+mapper.writeValueAsString(report));
    }

    private static ParsedModel parse(String stem,Path base,JsonMapper mapper) throws Exception {
        String script="import fs from 'node:fs';import {parseSysmlXml} from './src/parser.ts';"
            +"process.stdout.write(JSON.stringify(parseSysmlXml(fs.readFileSync(process.argv[1],'utf8'),process.argv[2])));";
        var process=new ProcessBuilder(System.getProperty("fixture.node","node"),"--import","tsx","--input-type=module",
            "-e",script,base.resolve(stem+".xml").toAbsolutePath().toString(),stem+".xml")
            .directory(Path.of("..").toFile()).redirectError(ProcessBuilder.Redirect.INHERIT).start();
        byte[] json=process.getInputStream().readAllBytes();assertEquals(0,process.waitFor(),"XML parse failed: "+stem);
        return mapper.readValue(json,ParsedModel.class);
    }
}
