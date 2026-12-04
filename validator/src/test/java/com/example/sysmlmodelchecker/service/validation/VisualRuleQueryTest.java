package com.example.sysmlmodelchecker.service.validation;

import com.example.sysmlmodelchecker.model.Severity;
import com.example.sysmlmodelchecker.model.ValidationRule;
import com.example.sysmlmodelchecker.model.dto.*;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;
import java.util.*;
import java.nio.file.Path;
import static org.junit.jupiter.api.Assertions.*;

class VisualRuleQueryTest {
    private Map<String, String> scripts() throws Exception {
        try (var input = getClass().getResourceAsStream("/visual-rules-v3.json")) {
            var rows = JsonMapper.builder().build().readValue(input, Map[].class);
            var scripts = new LinkedHashMap<String, String>();
            for (var row : rows) scripts.put((String) row.get("id"), (String) row.get("script"));
            return scripts;
        }
    }
    @Test
    void generatedTemplatesExecuteOnBothStandardEnginesAndExportsAreComplete() throws Exception {
        var root = Path.of("..").toAbsolutePath().normalize();
        var node = new NodeRuleScriptExecutor(System.getProperty("rule.test.node", "node"),
                root.resolve("packaging/rule-runtime/worker.cjs").toString(),
                root.resolve("packaging/rule-runtime/node_modules").toString(), List.of(), 2_000, 128);
        for (var executor : List.of(new GraalRuleScriptExecutor(100_000), node)) {
            try (var session = executor.openSession(Map.of("elementsById", Map.of()))) {
                for (var entry : scripts().entrySet()) {
                    var result = session.executeBatch(entry.getKey(), entry.getValue(), List.of(Map.of("id", "empty"))).get(0);
                    assertFalse(result.containsKey("error"), entry.getKey() + ": " + result);
                    assertInstanceOf(Boolean.class, result.get("result"));
                    String standalone = RuleScriptLibrary.standalone(entry.getValue());
                    assertEquals(standalone, RuleScriptLibrary.standalone(standalone));
                    var exported = session.executeBatch("export-" + entry.getKey(), standalone, List.of(Map.of("id", "empty"))).get(0);
                    assertEquals(result, exported, entry.getKey());
                }
            }
        }
    }

    @Test
    void validationBuildsNewIndexesWithoutChangingOriginalRelationBuckets() throws Exception {
        var model = new ParsedModel();
        var block = new ModelElement(); block.setId("b"); block.setMetaClass("uml:Class"); block.setStereotypes(List.of("InterfaceBlock"));
        var port = new ModelElement(); port.setId("p"); port.setMetaClass("uml:Port"); port.setOwnerId("b");
        model.setElements(new ArrayList<>(List.of(block, port)));
        var diagram = new ModelDiagram(); diagram.setId("d"); diagram.setType("Block Definition Diagram"); diagram.setViewIds(List.of("v"));
        model.setDiagrams(List.of(diagram));
        var view = new ModelView(); view.setId("v"); view.setDiagramId("d"); view.setModelElementId("b"); view.setKind("Class"); view.setBounds("0,0,100,100");
        model.setViews(List.of(view));
        var relation = new ModelRelation(); relation.setId("r"); relation.setMetaClass("uml:ControlFlow"); relation.setSourceIds(List.of("b", "p")); relation.setTargetIds(List.of("b"));
        model.setRelations(List.of(relation));
        var rule = new ValidationRule(); rule.setRuleCode("VISUAL-TEST"); rule.setRuleName("索引验证"); rule.setTargetType("Block"); rule.setEnabled(true); rule.setSeverity(Severity.ERROR);
        rule.setScript("""
                function main(element, context) {
                    return ruleQuery([element], context, {kind:'children', targetType:'Port'}).length === 1
                        && ruleQuery([element], context, {kind:'diagrams'}).length === 1
                        && ruleQuery([element], context, {kind:'relations', direction:'out'}).length === 1
                        && (context.relationsByElement[element.id] || []).length === 0;
                }
                """);
        var service = new ModelValidationService(null, new GraalRuleScriptExecutor(100_000));
        var result = service.validate(model, List.of(rule));
        assertEquals(1, result.getRulesExecuted());
        assertFalse(result.getIssues().stream().anyMatch(i -> "VISUAL-TEST".equals(i.getRuleCode())), result.getIssues().toString());
        port.getAttributes().put("type", "missing");
        rule.setTargetType("Port"); rule.setScript(scripts().get("validType"));
        assertTrue(service.validate(model, List.of(rule)).getIssues().stream().anyMatch(i -> "VISUAL-TEST".equals(i.getRuleCode())));
    }
}
