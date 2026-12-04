package com.example.sysmlmodelchecker.service.validation;
import com.example.sysmlmodelchecker.service.RuleService;
import com.example.sysmlmodelchecker.model.dto.ParsedModel;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;
import java.nio.file.*;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
class AllRulesXmlFixtureTest {
 @Test void auditXmlFixture() throws Exception {
  var base=Path.of("../examples/all-rules");
  var mapper=JsonMapper.builder().build();
  // Read the delivered XML through the actual parser, not a potentially stale JSON snapshot.
  String parse="import fs from 'node:fs'; import {parseSysmlXml} from './src/parser.ts'; "
      +"process.stdout.write(JSON.stringify(parseSysmlXml(fs.readFileSync(process.argv[1],'utf8'),'all-rules-invalid.xml')));";
  var process=new ProcessBuilder("node","--import","tsx","--input-type=module","-e",parse,
      base.resolve("all-rules-invalid.xml").toAbsolutePath().toString())
      .directory(Path.of("..").toFile()).redirectError(ProcessBuilder.Redirect.INHERIT).start();
  byte[] parsed=process.getInputStream().readAllBytes();
  assertEquals(0,process.waitFor(),"XML parser failed");
  var model=mapper.readValue(parsed,ParsedModel.class);
  var rules=new RuleService(null).defaultRules();
  var result=new ModelValidationService(null,new GraalRuleScriptExecutor(100000)).validate(model,rules);
  mapper.writerWithDefaultPrettyPrinter().writeValue(base.resolve("validation-result.json").toFile(),result);
  StringBuilder table=new StringBuilder("|规则|名称|命中数|问题对象 ID（前 3 个）|\n|---|---|---:|---|\n");
  var missing=new ArrayList<String>();
  for(var r:rules){var hits=result.getIssues().stream().filter(i->r.getRuleCode().equals(i.getRuleCode())).toList();if(hits.isEmpty())missing.add(r.getRuleCode());table.append("|").append(r.getRuleCode()).append("|").append(r.getRuleName()).append("|").append(hits.size()).append("|").append(hits.stream().limit(3).map(i->String.valueOf(i.getElementId())).toList()).append("|\n");}
  Files.writeString(base.resolve("coverage-table.md"),table);
  System.out.println("FIXTURE rules="+rules.size()+" matched="+result.getRulesMatched()+" issues="+result.getIssues().size()+" missing="+missing);
  assertTrue(result.getIssues().stream().noneMatch(i->"RULE_SCRIPT_ERROR".equals(i.getCode())),"script errors");
  assertTrue(missing.isEmpty(),"uncovered rules: "+missing);
 }
}
