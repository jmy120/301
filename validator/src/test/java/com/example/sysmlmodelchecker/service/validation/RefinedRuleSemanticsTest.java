package com.example.sysmlmodelchecker.service.validation;

import com.example.sysmlmodelchecker.model.ValidationRule;
import com.example.sysmlmodelchecker.model.dto.ModelDiagram;
import com.example.sysmlmodelchecker.model.dto.ModelElement;
import com.example.sysmlmodelchecker.model.dto.ModelRelation;
import com.example.sysmlmodelchecker.model.dto.ModelView;
import com.example.sysmlmodelchecker.model.dto.ParsedModel;
import com.example.sysmlmodelchecker.model.dto.ValidationResult;
import com.example.sysmlmodelchecker.service.RuleService;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.assertFalse;

/** 规则语义修订的正反例：合法表达不误报，真正的问题仍然命中。 */
class RefinedRuleSemanticsTest {

    private final ModelValidationService service = new ModelValidationService(null);
    private final List<ValidationRule> rules = new RuleService(null).defaultRules();

    @Test
    void duplicateViewRequiresSameElementKindAndBounds() {
        ModelDiagram d = diagram("d", "Block Definition Diagram");
        ModelView a = view("v1", "d", "b", "Block", "0,0,100,80");
        ModelView b = view("v2", "d", "b", "Block", "150,0,100,80");
        ParsedModel model = model(List.of(element("b", "uml:Class")), List.of(), List.of(d), List.of(a, b));
        assertEquals(0, violations("GEN-005", model));
        model.setViews(List.of(a, view("v2", "d", "b", "Block", "0,0,100,80")));
        assertEquals(1, violations("GEN-005", model));
    }

    @Test
    void nestedPartIsNotOverlapButOverlappingSiblingsAre() {
        ModelElement whole = element("whole", "uml:Class");
        ModelElement part = element("part", "uml:Property");
        whole.setChildrenIds(List.of("part"));
        ModelDiagram d = diagram("d", "Internal Block Diagram");
        List<ModelView> nested = List.of(
                view("v1", "d", "whole", "Part", "0,0,300,200"),
                view("v2", "d", "part", "Part", "20,40,100,80"));
        ParsedModel model = model(List.of(whole, part), List.of(), List.of(d), nested);
        assertEquals(0, violations("GEN-007", model));
        ModelElement sibling = element("sibling", "uml:Property");
        model.setElements(List.of(whole, part, sibling));
        model.setViews(List.of(nested.get(0), nested.get(1),
                view("v3", "d", "sibling", "Part", "50,60,100,80")));
        assertEquals(1, violations("GEN-007", model));
    }

    @Test
    void edgeMustTouchItsSemanticTargetNotAnUnrelatedNode() {
        ModelRelation relation = relation("r", "Connector", "a", "b");
        ModelDiagram d = diagram("d", "Internal Block Diagram");
        List<ModelElement> elements = List.of(element("a", "uml:Class"),
                element("b", "uml:Class"), element("c", "uml:Class"));
        List<ModelView> views = List.of(
                view("va", "d", "a", "Part", "0,0,100,100"),
                view("vb", "d", "b", "Part", "200,0,100,100"),
                view("vc", "d", "c", "Part", "140,0,50,100"),
                view("vr", "d", "r", "Connector", "100,50;150,50;"));
        ParsedModel model = model(elements, List.of(relation), List.of(d), views);
        assertEquals(1, violations("GEN-010", model));
        model.setViews(List.of(views.get(0), views.get(1), views.get(2),
                view("vr", "d", "r", "Connector", "100,50;200,50;")));
        assertEquals(0, violations("GEN-010", model));
    }

    @Test
    void sizeCheckOnlyComparesFixedSizeShapesWithTolerance() {
        ModelDiagram d = diagram("d", "Block Definition Diagram");
        ParsedModel model = model(List.of(element("a", "uml:Class"), element("b", "uml:Class")),
                List.of(), List.of(d), List.of(view("va", "d", "a", "Block", "0,0,100,80"),
                        view("vb", "d", "b", "Block", "150,0,180,100")));
        assertEquals(0, violations("GEN-009", model));
        model.setViews(List.of(view("va", "d", "a", "DecisionNode", "0,0,20,20"),
                view("vb", "d", "b", "DecisionNode", "50,0,22,22")));
        assertEquals(0, violations("GEN-009", model));
        model.setViews(List.of(view("va", "d", "a", "DecisionNode", "0,0,20,20"),
                view("vb", "d", "b", "DecisionNode", "50,0,30,30")));
        assertEquals(1, violations("GEN-009", model));
    }

    @Test
    void finalStateDoesNotNeedOutgoingTransition() {
        assertEquals(0, violations("STM-004", model(
                List.of(element("s", "FinalState")), List.of(), List.of(), List.of())));
        assertEquals(1, violations("STM-004", model(
                List.of(element("s", "State")), List.of(), List.of(), List.of())));
    }

    @Test
    void parametricDiagramRequiresBindingBetweenConstraintAndValue() {
        ModelElement constraint = element("cp", "uml:Property");
        constraint.setStereotypes(List.of("ConstraintParameter"));
        ModelElement value = element("vp", "uml:Property");
        value.setStereotypes(List.of("ValueProperty"));
        ModelDiagram d = diagram("d", "Parametric Diagram");
        ModelRelation binding = relation("r", "BindingConnector", "cp", "vp");
        ParsedModel model = model(List.of(constraint, value), List.of(binding), List.of(d),
                List.of(view("vr", "d", "r", "Connector", "0,0;50,0;")));
        assertEquals(0, violations("PAR-001", model));
        binding.setKind("Connector");
        assertEquals(1, violations("PAR-001", model));
    }

    @Test
    void duplicateNamesAreScopedByTypeAndPortIsCheckedOnlyOnce() {
        ModelElement port = element("p", "uml:Port");
        port.setOwnerId("owner");
        port.setName("data");
        ModelElement duplicate = element("p2", "uml:Port");
        duplicate.setOwnerId("owner");
        duplicate.setName("data");
        ParsedModel model = model(List.of(port, duplicate), List.of(), List.of(), List.of());
        assertEquals(2, violations("GEN-002", model));
        ModelElement property = element("p2", "uml:Property");
        property.setOwnerId("owner");
        property.setName("data");
        model.setElements(List.of(port, property));
        assertEquals(0, violations("GEN-002", model));
        assertEquals(0, violations("INT-005", model));
        port.setName(" ");
        assertEquals(1, violations("INT-005", model));
    }

    @Test
    void diagramNamesUseUnifiedDuplicateRuleAndRequirementNeedsText() {
        ModelDiagram first = diagram("d1", "Block Definition Diagram");
        first.setName("Architecture");
        first.setOwnerId("pkg");
        ModelDiagram second = diagram("d2", "Block Definition Diagram");
        second.setName("Architecture");
        second.setOwnerId("pkg");
        ParsedModel model = model(List.of(), List.of(), List.of(first, second), List.of());
        assertEquals(2, violations("GEN-002", model));
        ModelElement requirement = element("req", "uml:Class");
        requirement.setStereotypes(List.of("Requirement"));
        model.setDiagrams(List.of());
        model.setElements(List.of(requirement));
        assertEquals(1, violations("GEN-004", model));
        requirement.getAttributes().put("text", "The system shall respond within one second.");
        assertEquals(0, violations("GEN-004", model));
    }

    @Test
    void requirementDiagramMustContainRequirement() {
        ModelDiagram diagram = diagram("d", "Requirement Diagram");
        ModelElement block = element("b", "uml:Class");
        ParsedModel model = model(List.of(block), List.of(), List.of(diagram),
                List.of(view("v", "d", "b", "Class", "0,0,100,80")));
        assertEquals(1, violations("REQ-001", model));
        block.setStereotypes(List.of("Requirement"));
        assertEquals(0, violations("REQ-001", model));
    }

    @Test
    void namingRulesFollowDocumentFormats() {
        ModelElement action = element("a", "uml:OpaqueAction");
        action.setName("loadLayoutRoute");
        ParsedModel model = model(List.of(action), List.of(), List.of(), List.of());
        assertEquals(0, violations("GEN-011", model));
        action.setName("Load Layout Route");
        assertEquals(1, violations("GEN-011", model));
        ModelElement iface = element("i", "uml:Interface");
        iface.setName("itsSender_itsReceiver");
        model.setElements(List.of(iface));
        assertEquals(0, violations("INT-004", model));
        iface.setName("itsSender");
        assertEquals(1, violations("INT-004", model));
    }

    @Test
    void useCaseDiagramRequiresSystemBoundary() {
        ModelDiagram diagram = diagram("d", "Use Case Diagram");
        ModelElement useCase = element("u", "uml:UseCase");
        ParsedModel model = model(List.of(useCase), List.of(), List.of(diagram),
                List.of(view("v", "d", "u", "UseCase", "20,20,100,50")));
        assertEquals(1, violations("PKG-002", model));
        model.setViews(List.of(view("v", "d", "u", "UseCase", "20,20,100,50"),
                view("b", "d", "u", "SystemBoundary", "0,0,300,200")));
        assertEquals(0, violations("PKG-002", model));
    }

    @Test
    void revisedRulesKeepTheirIntendedSeverityAndVersion() {
        ValidationRule composite = rules.stream().filter(r -> r.getRuleCode().equals("STR-005")).findFirst().orElseThrow();
        assertEquals("WARNING", composite.getSeverity().name());
        assertTrue(rules.stream().allMatch(r -> "1.15".equals(r.getRuleVersion())));
    }

    @Test
    void selectedCategoriesRunOnlyTheirRulesWhileStructuralChecksRemainEnabled() {
        ParsedModel model = model(List.of(element("same", "uml:Class"), element("same", "uml:Class")),
                List.of(), List.of(), List.of());
        ValidationResult selected = service.validate(model, List.of("GEN"), rules);
        assertTrue(selected.getIssues().stream().anyMatch(i -> "DUPLICATE_ID".equals(i.getCode())));
        assertTrue(selected.getIssues().stream().anyMatch(i -> "GEN-002".equals(i.getRuleCode())));
        assertFalse(selected.getIssues().stream().anyMatch(i -> "INT-004".equals(i.getRuleCode())));

        ValidationResult none = service.validate(model, List.<String>of(), rules);
        assertTrue(none.getIssues().stream().anyMatch(i -> "DUPLICATE_ID".equals(i.getCode())));
        assertTrue(none.getIssues().stream().noneMatch(i -> i.getRuleCode() != null));
    }

    private long violations(String code, ParsedModel model) {
        ValidationRule rule = rules.stream().filter(r -> r.getRuleCode().equals(code)).findFirst().orElseThrow();
        ValidationResult result = service.validate(model, List.of(rule));
        assertTrue(result.getIssues().stream().noneMatch(i -> "RULE_SCRIPT_ERROR".equals(i.getCode())),
                () -> result.getIssues().stream()
                        .map(i -> i.getCode() + ":" + i.getMessage()).toList().toString());
        return result.getIssues().stream().filter(i -> code.equals(i.getRuleCode())).count();
    }

    private static ParsedModel model(List<ModelElement> elements, List<ModelRelation> relations,
                                     List<ModelDiagram> diagrams, List<ModelView> views) {
        ParsedModel model = new ParsedModel();
        model.setId("refined-rule-test");
        model.setElements(elements);
        model.setRelations(relations);
        model.setDiagrams(diagrams);
        model.setViews(views);
        return model;
    }

    private static ModelElement element(String id, String metaClass) {
        ModelElement element = new ModelElement();
        element.setId(id);
        element.setName(id);
        element.setMetaClass(metaClass);
        return element;
    }

    private static ModelDiagram diagram(String id, String type) {
        ModelDiagram diagram = new ModelDiagram();
        diagram.setId(id);
        diagram.setName(id);
        diagram.setType(type);
        return diagram;
    }

    private static ModelView view(String id, String diagram, String element, String kind, String bounds) {
        ModelView view = new ModelView();
        view.setId(id);
        view.setDiagramId(diagram);
        view.setModelElementId(element);
        view.setKind(kind);
        view.setBounds(bounds);
        return view;
    }

    private static ModelRelation relation(String id, String kind, String source, String target) {
        ModelRelation relation = new ModelRelation();
        relation.setId(id);
        relation.setMetaClass("uml:Connector");
        relation.setKind(kind);
        relation.setSourceId(source);
        relation.setTargetId(target);
        return relation;
    }
}
