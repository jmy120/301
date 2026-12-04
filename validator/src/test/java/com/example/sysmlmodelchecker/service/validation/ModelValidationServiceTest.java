package com.example.sysmlmodelchecker.service.validation;

import com.example.sysmlmodelchecker.model.dto.ModelDiagram;
import com.example.sysmlmodelchecker.model.dto.ModelElement;
import com.example.sysmlmodelchecker.model.dto.ModelIssue;
import com.example.sysmlmodelchecker.model.dto.ModelRelation;
import com.example.sysmlmodelchecker.model.dto.ModelView;
import com.example.sysmlmodelchecker.model.dto.ParsedModel;
import com.example.sysmlmodelchecker.model.dto.ValidationResult;
import com.example.sysmlmodelchecker.model.Severity;
import com.example.sysmlmodelchecker.model.ValidationRule;
import com.example.sysmlmodelchecker.repository.RuleRepository;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/**
 * 内置结构校验测试：覆盖重复ID、悬空引用、关系端点缺失、父子引用一致性、
 * 解析器问题合并与严重程度规范化。
 */
class ModelValidationServiceTest {

    /** 不触碰数据库，只走 validateBuiltin 路径 */
    private final ModelValidationService service = new ModelValidationService(null);

    @Test
    void structuralChecksDetectProblems() {
        ParsedModel model = sampleModel();

        ValidationResult result = service.validateBuiltin(model);

        // 重复ID：e1 出现两次
        long duplicates = count(result, "DUPLICATE_ID");
        assertEquals(1, duplicates);

        // 悬空引用：r1->ghost、d1->ghost-view、v1->ghost-element
        long dangling = count(result, "DANGLING_REFERENCE");
        assertEquals(3, dangling);

        // 关系端点缺失：r2
        assertEquals(1, count(result, "RELATION_ENDPOINT_MISSING"));

        // 统计
        assertEquals(4, result.getStatistics().getElements());
        assertEquals(2, result.getStatistics().getRelations());
        assertEquals(1, result.getStatistics().getDiagrams());
        assertEquals(1, result.getStatistics().getViews());
        assertEquals(3, result.getStatistics().getDanglingReferences());
        assertEquals(1, result.getStatistics().getDuplicateIds());

        // 解析器问题合并与严重程度规范化
        assertTrue(result.getIssues().stream().anyMatch(i ->
                "PARSE_WARNING".equals(i.getCode()) && "WARNING".equals(i.getSeverity())
                        && "parser".equals(i.getSource())));
        assertTrue(result.getIssues().stream().anyMatch(i ->
                "PARSE_INFO".equals(i.getCode()) && "INFO".equals(i.getSeverity())));

        // 与内置重复的解析器问题被去重（r1->ghost 只保留一条）
        long r1Ghost = result.getIssues().stream()
                .filter(i -> "r1".equals(i.getElementId()) && "ghost".equals(i.getReferenceId()))
                .count();
        assertEquals(1, r1Ghost);

        // 严重程度计数：ERROR 5（重复1 + 悬空3 + 端点缺失1），WARNING 1，INFO 1
        assertEquals(5L, result.getSeverityCounts().get("ERROR"));
        assertEquals(1L, result.getSeverityCounts().get("WARNING"));
        assertEquals(1L, result.getSeverityCounts().get("INFO"));
    }

    @Test
    void cleanModelProducesNoErrors() {
        ParsedModel model = new ParsedModel();
        model.setId("clean");

        ModelElement block = new ModelElement();
        block.setId("b1");
        block.setName("BlockA");
        block.setMetaClass("uml:Class");
        block.setStereotypes(List.of("Block"));
        block.setChildrenIds(List.of("p1"));

        ModelElement part = new ModelElement();
        part.setId("p1");
        part.setName("part1");
        part.setMetaClass("uml:Property");
        part.setOwnerId("b1");

        model.setElements(List.of(block, part));

        ValidationResult result = service.validateBuiltin(model);
        assertEquals(0, result.getIssues().size());
        assertEquals(0, result.getStatistics().getDanglingReferences());
        assertEquals(0, result.getStatistics().getDuplicateIds());
    }

    @Test
    void sequenceMessageEventReferencesSatisfyAndValidateMessageEndpoints() {
        ParsedModel model = new ParsedModel();
        ModelElement send = new ModelElement();
        send.setId("send-event");
        send.setMetaClass("uml:MessageOccurrenceSpecification");
        ModelElement receive = new ModelElement();
        receive.setId("receive-event");
        receive.setMetaClass("uml:MessageOccurrenceSpecification");

        ModelRelation message = new ModelRelation();
        message.setId("message-1");
        message.setMetaClass("uml:Message");
        message.setKind("uml:Message");
        message.setAttributes(java.util.Map.of("sendEvent", "send-event", "receiveEvent", "receive-event"));
        model.setElements(List.of(send, receive));
        model.setRelations(List.of(message));

        ValidationResult result = service.validateBuiltin(model);

        assertEquals(0, count(result, "RELATION_ENDPOINT_MISSING"));
        assertEquals(0, count(result, "DANGLING_REFERENCE"));
        assertTrue(result.getIssues().stream().noneMatch(i -> "builtin".equals(i.getSource())
                && "message-1".equals(i.getElementId())));
    }

    @Test
    void sequenceMessageWithUnknownEventReferenceReportsDanglingReference() {
        ParsedModel model = new ParsedModel();
        ModelElement send = new ModelElement();
        send.setId("send-event");
        ModelRelation message = new ModelRelation();
        message.setId("message-1");
        message.setMetaClass("uml:Message");
        message.setAttributes(java.util.Map.of("sendEvent", "send-event", "receiveEvent", "missing-event"));
        model.setElements(List.of(send));
        model.setRelations(List.of(message));

        ValidationResult result = service.validateBuiltin(model);

        assertEquals(0, count(result, "RELATION_ENDPOINT_MISSING"));
        assertEquals(1, count(result, "DANGLING_REFERENCE"));
    }

    @Test
    void parentChildMismatchReported() {
        ParsedModel model = new ParsedModel();

        ModelElement parent = new ModelElement();
        parent.setId("p");
        parent.setName("Parent");
        parent.setChildrenIds(List.of("c"));

        ModelElement child = new ModelElement();
        child.setId("c");
        child.setName("Child");
        child.setOwnerId("other"); // 不一致

        model.setElements(List.of(parent, child));

        ValidationResult result = service.validateBuiltin(model);
        assertEquals(1, count(result, "PARENT_CHILD_MISMATCH"));
    }

    /** 停用规则不应执行（后端 enabled 过滤验证） */
    @Test
    void disabledRuleIsNotExecuted() {
        RuleRepository repo = mock(RuleRepository.class);

        ValidationRule enabled = buildTestRule("ENB-001", "启用规则", "Block", Severity.ERROR,
                "function main(element) { return false; }", true);
        ValidationRule disabled = buildTestRule("DIS-001", "停用规则", "Block", Severity.WARNING,
                "function main(element) { return false; }", false);
        when(repo.findAll()).thenReturn(List.of(enabled, disabled));

        ModelValidationService svc = new ModelValidationService(repo);
        ValidationResult result = svc.validate(sampleModel());

        assertTrue(result.getIssues().stream().anyMatch(i -> "ENB-001".equals(i.getRuleCode())),
                "启用规则应执行并产生问题");
        assertTrue(result.getIssues().stream().noneMatch(i -> "DIS-001".equals(i.getRuleCode())),
                "停用规则不应执行");
    }

    @Test
    void selectionScopeFiltersEveryRuleCandidateButKeepsFullModelDiagnostics() {
        RuleRepository repo = mock(RuleRepository.class);
        ValidationRule rule = buildTestRule("TST-001", "元素范围测试", "Block", Severity.ERROR,
                "function main(element) { return false; }", true);
        when(repo.findAll()).thenReturn(List.of(rule));
        ModelValidationService svc = new ModelValidationService(repo);
        ParsedModel model = sampleModel();

        ValidationResult selected = svc.validate(model, List.of("TST"), java.util.Set.of("e1"), true);
        assertEquals(2, selected.getRulesExecuted(), "仅执行 ID 在所选范围内的模型元素候选");
        assertEquals(2, selected.getIssues().stream().filter(i -> "TST-001".equals(i.getRuleCode())).count());
        assertTrue(selected.getIssues().stream().anyMatch(i -> "DANGLING_REFERENCE".equals(i.getCode())),
                "结构完整性检查仍针对完整模型执行");

        ValidationResult none = svc.validate(model, List.of("TST"), java.util.Set.of(), true);
        assertEquals(0, none.getRulesExecuted(), "空范围不执行规则候选；完整模型诊断仍保留");
        assertTrue(none.getIssues().stream().anyMatch(i -> "DANGLING_REFERENCE".equals(i.getCode())));
    }

    @Test
    void selectionScopeCanTargetDiagramsAndRelations() {
        RuleRepository repo = mock(RuleRepository.class);
        ValidationRule all = buildTestRule("TST-002", "全部对象范围测试", "*", Severity.ERROR,
                "function main(element) { return false; }", true);
        ValidationRule relations = buildTestRule("TST-003", "关系范围测试", "Relation", Severity.ERROR,
                "function main(element) { return false; }", true);
        when(repo.findAll()).thenReturn(List.of(all, relations));
        ModelValidationService svc = new ModelValidationService(repo);
        ParsedModel model = sampleModel();

        ValidationResult diagram = svc.validate(model, List.of("TST"), java.util.Set.of("d1"), true);
        assertTrue(diagram.getIssues().stream().anyMatch(i -> "TST-002".equals(i.getRuleCode()) && "d1".equals(i.getElementId())));
        assertTrue(diagram.getIssues().stream().noneMatch(i -> "TST-003".equals(i.getRuleCode())));

        ValidationResult relation = svc.validate(model, List.of("TST"), java.util.Set.of("r2"), true);
        assertTrue(relation.getIssues().stream().anyMatch(i -> "TST-003".equals(i.getRuleCode()) && "r2".equals(i.getElementId())));
        assertTrue(relation.getIssues().stream().noneMatch(i -> "TST-002".equals(i.getRuleCode())));
    }

    @Test
    void packageScopeIncludesDescendantsAndTheirOwningDiagrams() {
        RuleRepository repo = mock(RuleRepository.class);
        ValidationRule portRule = buildTestRule("TST-PORT", "端口规则", "Port", Severity.ERROR,
                "function main(element) { return true; }", true);
        ValidationRule diagramRule = buildTestRule("TST-DIAGRAM", "图规则", "Block Definition Diagram", Severity.ERROR,
                "function main(element) { return true; }", true);
        when(repo.findAll()).thenReturn(List.of(portRule, diagramRule));
        ModelValidationService svc = new ModelValidationService(repo);
        ParsedModel model = sampleModel();
        ModelElement pkg = model.getElements().get(0);
        pkg.setMetaClass("uml:Package");
        pkg.setChildrenIds(List.of("e2"));
        model.getElements().get(1).setStereotypes(List.of("Port"));
        model.getDiagrams().get(0).setType("Block Definition Diagram");
        model.getViews().get(0).setModelElementId("e2");
        model.getViews().get(0).setKind("Block Definition Diagram");

        java.util.Map<String, Object> available = svc.applicableRules(model, java.util.Set.of("e1"));
        @SuppressWarnings("unchecked")
        List<java.util.Map<String, Object>> rules = (List<java.util.Map<String, Object>>) available.get("rules");

        assertEquals(3, available.get("scopeObjectCount"), "范围应包含包本身、包内端口及关联图");
        assertEquals(2, rules.size(), "包范围应显示后代元素规则和关联图规则");
        assertTrue(rules.stream().anyMatch(rule -> "TST-PORT".equals(rule.get("ruleCode"))
                && Integer.valueOf(1).equals(rule.get("candidateCount"))));
        assertTrue(rules.stream().anyMatch(rule -> "TST-DIAGRAM".equals(rule.get("ruleCode"))
                && Integer.valueOf(1).equals(rule.get("candidateCount"))));
    }

    @Test
    void targetTypeMatchesWholeUmlNamesAndCamelCaseSegments() {
        RuleRepository repo = mock(RuleRepository.class);
        ValidationRule portRule = buildTestRule("TST-PORT", "端口规则", "Port", Severity.ERROR,
                "function main(element) { return true; }", true);
        ValidationRule actionRule = buildTestRule("TST-ACTION", "操作规则", "Action", Severity.ERROR,
                "function main(element) { return true; }", true);
        when(repo.findAll()).thenReturn(List.of(portRule, actionRule));
        ModelValidationService svc = new ModelValidationService(repo);

        ParsedModel model = new ParsedModel();
        ModelElement port = new ModelElement();
        port.setId("port");
        port.setMetaClass("uml:Port");
        ModelElement action = new ModelElement();
        action.setId("action");
        action.setMetaClass("uml:OpaqueAction");
        ModelRelation packageImport = new ModelRelation();
        packageImport.setId("package-import");
        packageImport.setMetaClass("uml:PackageImport");
        model.setElements(List.of(port, action));
        model.setRelations(List.of(packageImport));

        @SuppressWarnings("unchecked")
        List<java.util.Map<String, Object>> rules = (List<java.util.Map<String, Object>>) svc
                .applicableRules(model, null).get("rules");

        assertTrue(rules.stream().anyMatch(rule -> "TST-PORT".equals(rule.get("ruleCode"))
                && Integer.valueOf(1).equals(rule.get("candidateCount"))),
                "Port 规则只应匹配 uml:Port，不能把 uml:PackageImport 当端口");
        assertTrue(rules.stream().anyMatch(rule -> "TST-ACTION".equals(rule.get("ruleCode"))
                && Integer.valueOf(1).equals(rule.get("candidateCount"))),
                "Action 仍应匹配组合元类 uml:OpaqueAction");
    }

    private ValidationRule buildTestRule(String code, String name, String target, Severity severity,
                                         String script, boolean enabled) {
        ValidationRule rule = new ValidationRule();
        rule.setRuleCode(code);
        rule.setRuleName(name);
        rule.setTargetType(target);
        rule.setSeverity(severity);
        rule.setMessage("测试问题：" + code);
        rule.setScript(script);
        rule.setEnabled(enabled);
        return rule;
    }

    private ParsedModel sampleModel() {
        ParsedModel model = new ParsedModel();
        model.setId("sample-1");

        ModelElement e1 = new ModelElement();
        e1.setId("e1");
        e1.setName("BlockA");
        e1.setMetaClass("uml:Class");
        e1.setStereotypes(List.of("Block"));
        e1.setChildrenIds(List.of("e2"));

        ModelElement e2 = new ModelElement();
        e2.setId("e2");
        e2.setName("Port1");
        e2.setMetaClass("uml:Property");
        e2.setOwnerId("e1");

        ModelElement e3 = new ModelElement(); // 与 e1 重复ID
        e3.setId("e1");
        e3.setName("BlockB");
        e3.setMetaClass("uml:Class");
        e3.setStereotypes(List.of("Block"));

        ModelElement e4 = new ModelElement();
        e4.setId("e4");
        e4.setName("无ID元素");
        e4.setMetaClass("uml:Class");

        ModelRelation r1 = new ModelRelation();
        r1.setId("r1");
        r1.setKind("uml:Dependency");
        r1.setSourceId("e1");
        r1.setTargetId("ghost"); // 悬空

        ModelRelation r2 = new ModelRelation();
        r2.setId("r2");
        r2.setKind("uml:Association"); // 端点缺失

        ModelDiagram d1 = new ModelDiagram();
        d1.setId("d1");
        d1.setType("Block Definition Diagram");
        d1.setName("架构模型");
        d1.setViewIds(List.of("v1", "ghost-view")); // ghost-view 悬空

        ModelView v1 = new ModelView();
        v1.setId("v1");
        v1.setDiagramId("d1");
        v1.setModelElementId("ghost-element"); // 悬空
        v1.setKind("mdElement");

        model.setElements(List.of(e1, e2, e3, e4));
        model.setRelations(List.of(r1, r2));
        model.setDiagrams(List.of(d1));
        model.setViews(List.of(v1));

        // 解析器自带问题
        ModelIssue parserDup = new ModelIssue();
        parserDup.setCode("DANGLING_REFERENCE");
        parserDup.setSeverity("error");
        parserDup.setElementId("r1");
        parserDup.setReferenceId("ghost");

        ModelIssue parserWarn = new ModelIssue();
        parserWarn.setCode("PARSE_WARNING");
        parserWarn.setSeverity("warning");
        parserWarn.setElementId("x");

        ModelIssue parserInfo = new ModelIssue();
        parserInfo.setCode("PARSE_INFO");
        parserInfo.setSeverity("info");
        parserInfo.setElementId("x");
        parserInfo.setXpath("/xmi:XMI/model");

        List<ModelIssue> parserIssues = new ArrayList<>();
        parserIssues.add(parserDup);
        parserIssues.add(parserWarn);
        parserIssues.add(parserInfo);
        model.setIssues(parserIssues);
        return model;
    }

    private long count(ValidationResult result, String code) {
        return result.getIssues().stream().filter(i -> code.equals(i.getCode())).count();
    }
}
