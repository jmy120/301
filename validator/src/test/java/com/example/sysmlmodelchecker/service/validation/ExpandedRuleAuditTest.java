package com.example.sysmlmodelchecker.service.validation;

import com.example.sysmlmodelchecker.model.ValidationRule;
import com.example.sysmlmodelchecker.model.dto.*;
import com.example.sysmlmodelchecker.service.RuleService;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.junit.jupiter.api.Test;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;

/** 同一批语义正反例经过真实绑定、索引和候选选择，在self与Graal两引擎执行。 */
class ExpandedRuleAuditTest {
    private final List<ValidationRule> rules = new RuleService(null).defaultRules();
    private ModelValidationService service;
    private void engine(String name) {
        service = new ModelValidationService(null, name.equals("self")
                ? new SelfRuleScriptExecutor() : new GraalRuleScriptExecutor(100_000));
    }
    private long count(String code, ParsedModel m) {
        var result = service.validate(m, rules.stream().filter(r -> r.getRuleCode().equals(code)).toList());
        assertTrue(result.getRulesExecuted() > 0, code + " must have candidates");
        assertTrue(result.getIssues().stream().noneMatch(i -> "RULE_SCRIPT_ERROR".equals(i.getCode())),
                () -> result.getIssues().stream().map(i -> i.getCode()+":"+i.getMessage()).toList().toString());
        return result.getIssues().stream().filter(i -> code.equals(i.getRuleCode())).count();
    }
    @Test void keepsOriginalCodesAndPreviousTwelveRulesWithinNinetyUniqueRules() {
        assertEquals(90, rules.size());
        assertEquals(90, rules.stream().map(ValidationRule::getRuleCode).distinct().count());
        assertEquals(12, rules.stream().filter(r -> Set.of("USE-007","USE-008","ACT-008","ACT-009",
                "ACT-010","ACT-011","ACT-012","STM-008","STM-009","STM-010","SEQ-007","SEQ-008")
                .contains(r.getRuleCode())).count());
    }
    @ParameterizedTest @ValueSource(strings={"self","graal"})
    void duplicateTypedPropertyAndStereotypeOrder(String name) {
        engine(name);
        var a=e("a","uml:Property"); var b=e("b","uml:Property");
        a.setName("same"); b.setName("same"); a.setOwnerId("p"); b.setOwnerId("p");
        a.getAttributes().put("type","T"); b.getAttributes().put("type","T");
        a.setStereotypes(List.of("One","Two")); b.setStereotypes(List.of("Two","One"));
        var m=m(List.of(a,b),List.of(),List.of(),List.of());
        assertEquals(2,count("GEN-002",m)); b.setName("other"); assertEquals(0,count("GEN-002",m));
    }
    @ParameterizedTest @ValueSource(strings={"self","graal"})
    void wrongRelationCannotSatisfyDiagramPresence(String name) {
        engine(name);
        for (String[] item:List.of(new String[]{"ACT-002","Activity Diagram","ControlFlow"},
                new String[]{"SEQ-002","Sequence Diagram","Message"},
                new String[]{"USE-003","Use Case Diagram","Association"},
                new String[]{"IBD-002","Internal Block Diagram","Connector"})) {
            var r=r("r","Dependency","a","b"); var m=m(List.of(),List.of(r),List.of(d(item[1])),List.of(v("r","Dependency","0,0;50,0;")));
            assertEquals(1,count(item[0],m)); r.setKind(item[2]);r.setMetaClass("uml:"+item[2]);assertEquals(0,count(item[0],m));
        }
    }
    @ParameterizedTest @ValueSource(strings={"self","graal"})
    void diagonalStraightLineIsAllowedButDiagonalBendIsNot(String name) {
        engine(name); var m=m(List.of(),List.of(),List.of(d("Activity Diagram")),List.of(v("r","ControlFlow","0,0;50,50;100,100;")));
        assertEquals(0,count("GEN-008",m));m.setViews(List.of(v("r","ControlFlow","0,0;50,50;100,0;")));
        assertEquals(1,count("GEN-008",m));m.setViews(List.of(v("r","ControlFlow","0,0;50,0;50,50;")));
        assertEquals(0,count("GEN-008",m));
        var waypointOnly=v("r","ControlFlow",null);waypointOnly.setWaypoints("0,0;50,50;100,0;");m.setViews(List.of(waypointOnly));
        assertEquals(1,count("GEN-008",m));
        waypointOnly.setWaypoints("0,0;50,50;100,100;");
        assertEquals(0,count("GEN-008",m));
    }
    @ParameterizedTest @ValueSource(strings={"self","graal"})
    void longGraphCyclesDoNotDisappearAtDepthLimit(String name) {
        engine(name);var es=new ArrayList<ModelElement>();var rs=new ArrayList<ModelRelation>();
        for(int i=0;i<12;i++){es.add(e("n"+i,"uml:Class"));rs.add(r("r"+i,"Generalization","n"+i,"n"+((i+1)%12)));}
        var m=m(es,rs,List.of(),List.of());assertEquals(12,count("STR-006",m));
        for(var rel:rs){rel.setKind(null);} assertEquals(12,count("STR-006",m));
        rs.remove(11);assertEquals(0,count("STR-006",m));
        for(var rel:rs){rel.setKind("Dependency");rel.setMetaClass("uml:Dependency");}
        rs.add(r("closing","Dependency","n11","n0"));assertEquals(12,count("STR-004",m));
    }
    @ParameterizedTest @ValueSource(strings={"self","graal"})
    void connectorNeedsRolesAndSelfMessageIsLegal(String name) {
        engine(name);var c=e("c","uml:Connector");c.setChildrenIds(List.of("a","b"));
        var a=e("a","uml:Comment");var b=e("b","uml:Comment");var m=m(List.of(c,a,b),List.of(),List.of(),List.of());
        assertEquals(1,count("STR-002",m));a.setMetaClass("uml:ConnectorEnd");b.setMetaClass("uml:ConnectorEnd");
        a.getAttributes().put("role","p");b.getAttributes().put("role","q");assertEquals(0,count("STR-002",m));
        var self=r("msg","Message","L","L");m=m(List.of(),List.of(self),List.of(d("Sequence Diagram")),List.of(v("msg","Message","0,0;50,0;50,40;0,40;")));
        assertEquals(0,count("STR-001",m));assertEquals(0,count("SEQ-006",m));
        self.setTargetId("L2");assertEquals(1,count("SEQ-006",m));
    }
    @ParameterizedTest @ValueSource(strings={"self","graal"})
    void strictPrefixAndShortEventName(String name) {
        engine(name);var dd=d("Block Definition Diagram");dd.setName("块图");var m=m(List.of(),List.of(),List.of(dd),List.of());
        assertEquals(1,count("BDD-005",m));dd.setName("bdd_System");assertEquals(1,count("BDD-005",m));
        dd.setName("BDD_系统");assertEquals(0,count("BDD-005",m));
        var msg=r("msg","Message","L","L2");msg.setName("evX");m=m(List.of(),List.of(msg),List.of(),List.of());
        assertEquals(0,count("SEQ-003",m));msg.setName("ev");assertEquals(1,count("SEQ-003",m));
    }
    @ParameterizedTest @ValueSource(strings={"self","graal"})
    void stateInitialMeansInitialAndFinalNeedNotBeNamed(String name) {
        engine(name);var ps=e("ps","uml:Pseudostate");ps.getAttributes().put("kind","choice");
        var m=m(List.of(ps),List.of(),List.of(d("State Machine Diagram")),List.of(v("ps","Pseudostate","0,0,10,10")));
        assertEquals(1,count("STM-003",m));ps.getAttributes().put("kind","initial");assertEquals(0,count("STM-003",m));
        ps.setName(null);
        var skipped = service.validate(m, rules.stream().filter(r -> r.getRuleCode().equals("STM-005")).toList());
        assertEquals(0, skipped.getRulesExecuted(), "Pseudostate is a Vertex, not a specialization of State");
        assertTrue(skipped.getIssues().stream().noneMatch(i -> "STM-005".equals(i.getRuleCode())));
        var terminal=e("f","uml:FinalState");terminal.setName(null);m.setElements(List.of(terminal));assertEquals(0,count("STM-005",m));
        var flow=e("f","uml:FlowFinalNode");m=m(List.of(flow),List.of(),List.of(d("Activity Diagram")),List.of(v("f","FlowFinalNode","0,0,10,10")));
        assertEquals(1,count("ACT-004",m));flow.setMetaClass("uml:ActivityFinalNode");m.setViews(List.of(v("f","ActivityFinalNode","0,0,10,10")));assertEquals(0,count("ACT-004",m));
    }
    @ParameterizedTest @ValueSource(strings={"self","graal"})
    void useCaseAndActorBoundaryPosition(String name) {
        engine(name);var use=e("u","uml:UseCase");var actor=e("a","uml:Actor");
        var boundary=v(null,"SystemBoundary","0,0,300,300");boundary.setId("boundary");
        var m=m(List.of(use,actor),List.of(),List.of(d("Use Case Diagram")),List.of(boundary,
                v("u","UseCase","50,50,80,40"),v("a","Actor","350,50,30,60")));
        assertEquals(0,count("USE-007",m));assertEquals(0,count("USE-008",m));
        m.setViews(List.of(boundary,v("u","UseCase","350,50,80,40"),v("a","Actor","50,50,30,60")));
        assertEquals(1,count("USE-007",m));assertEquals(1,count("USE-008",m));
        m.setViews(List.of(v("u","UseCase","350,50,80,40"),v("a","Actor","50,50,30,60")));
        assertEquals(0,count("USE-007",m));assertEquals(0,count("USE-008",m));
    }
    @ParameterizedTest @ValueSource(strings={"self","graal"})
    void activityInitialAndTerminalDegree(String name) {
        engine(name);var initial=e("i","uml:InitialNode");var terminal=e("f","uml:ActivityFinalNode");var action=e("a","uml:OpaqueAction");
        var rs=new ArrayList<ModelRelation>();rs.add(r("r1","ControlFlow","i","a"));rs.add(r("r2","ControlFlow","a","f"));
        var m=m(List.of(initial,action,terminal),rs,List.of(d("Activity Diagram")),List.of(v("i","InitialNode","0,0,10,10"),v("f","ActivityFinalNode","0,100,10,10")));
        assertEquals(0,count("ACT-008",m));assertEquals(0,count("ACT-009",m));
        rs.add(r("extra","ControlFlow","i","f"));assertEquals(0,count("ACT-008",m));
        rs.add(r("r3","ControlFlow","f","i"));assertEquals(1,count("ACT-008",m));assertEquals(1,count("ACT-009",m));
    }
    @ParameterizedTest @ValueSource(strings={"self","graal"})
    void stateInitialAndTerminalDegree(String name) {
        engine(name);var initial=e("i","uml:Pseudostate");initial.getAttributes().put("kind","initial");var terminal=e("f","uml:FinalState");
        var rs=new ArrayList<ModelRelation>();rs.add(r("r1","Transition","i","f"));
        var m=m(List.of(initial,terminal),rs,List.of(d("State Machine Diagram")),List.of(v("i","Pseudostate","0,0,10,10"),v("f","FinalState","0,100,10,10")));
        assertEquals(0,count("STM-008",m));assertEquals(0,count("STM-009",m));
        rs.add(r("r2","Transition","f","i"));assertEquals(1,count("STM-008",m));assertEquals(1,count("STM-009",m));
        initial.getAttributes().put("kind","choice");assertEquals(0,count("STM-008",m));
    }
    @ParameterizedTest @ValueSource(strings={"self","graal"})
    void calledActivityMustExistAndGuardIsNotTrigger(String name) {
        engine(name);var call=e("call","uml:CallBehaviorAction");var activity=e("activity","uml:Activity");var m=m(List.of(call,activity),List.of(),List.of(),List.of());
        assertEquals(1,count("ACT-010",m));call.getAttributes().put("behavior","activity");assertEquals(0,count("ACT-010",m));
        activity.setMetaClass("uml:Class");assertEquals(1,count("ACT-010",m));
        var flow=r("flow","ControlFlow","a","b");flow.getAttributes().put("guard","x > 0");m=m(List.of(),List.of(flow),List.of(),List.of());
        assertEquals(0,count("ACT-011",m));flow.getAttributes().put("trigger","event");assertEquals(1,count("ACT-011",m));
    }
    @ParameterizedTest @ValueSource(strings={"self","graal"})
    void verticalLayoutForActivitiesAndStateMachines(String name) {
        engine(name);
        for(boolean state:List.of(false,true)) {
            var initial=e("i",state?"uml:Pseudostate":"uml:InitialNode");initial.getAttributes().put("kind","initial");
            var middle=e("a",state?"uml:State":"uml:OpaqueAction");var terminal=e("f",state?"uml:FinalState":"uml:ActivityFinalNode");
            String code=state?"STM-010":"ACT-012";
            var m=m(List.of(initial,middle,terminal),List.of(),List.of(d(state?"State Machine Diagram":"Activity Diagram")),
                    List.of(v("i","InitialNode","0,0,10,10"),v("a",state?"State":"Action","0,100,80,40"),v("f","FinalState","0,200,10,10")));
            assertEquals(0,count(code,m));m.setViews(List.of(v("i","InitialNode","0,200,10,10"),v("a",state?"State":"Action","0,100,80,40"),v("f","FinalState","0,0,10,10")));
            assertEquals(1,count(code,m));
        }
    }
    @ParameterizedTest @ValueSource(strings={"self","graal"})
    void sequenceLifelineAndMessageName(String name) {
        engine(name);var m=m(List.of(),List.of(),List.of(d("Sequence Diagram")),List.of(v("L","Lifeline","0,0;0,100;")));
        assertEquals(0,count("SEQ-007",m));m.setViews(List.of(v("L","Lifeline","0,0;10,100;")));assertEquals(1,count("SEQ-007",m));
        var msg=r("msg","Message","L","L2");msg.setName(" ");m=m(List.of(),List.of(msg),List.of(),List.of());
        assertEquals(1,count("SEQ-008",m));var operation=e("op","uml:Operation");operation.setName("loadRoute");msg.getAttributes().put("signature","op");m.setElements(List.of(operation));assertEquals(0,count("SEQ-008",m));
    }

    @ParameterizedTest @ValueSource(strings={"self","graal"})
    void externalTypesAreValidAndMissingLocalTypesFail(String name) {
        engine(name); var property=e("p","uml:Property");property.getAttributes().put("type","external");
        var port=e("port","uml:Port");port.getAttributes().put("type","external");
        var m=m(List.of(property,port),List.of(),List.of(),List.of());
        m.setIndexes(Map.of("externalReferences",List.of(Map.of("id","external","href","lib#external"))));
        assertEquals(0,count("STR-003",m));assertEquals(0,count("INT-003",m));
        m.setIndexes(Map.of());assertEquals(1,count("STR-003",m));assertEquals(1,count("INT-003",m));
    }
    @ParameterizedTest @ValueSource(strings={"self","graal"})
    void bindingBetweenTwoParametersIsValid(String name) {
        engine(name);var a=e("a","uml:Property");a.setStereotypes(List.of("ConstraintParameter"));
        var b=e("b","uml:Property");b.setStereotypes(List.of("ConstraintParameter"));var binding=r("r","BindingConnector","a","b");
        var m=m(List.of(a,b),List.of(binding),List.of(d("Parametric Diagram")),List.of(v("r","Connector","0,0;50,0;")));
        assertEquals(0,count("PAR-001",m));binding.setKind("Connector");binding.setMetaClass("uml:Connector");assertEquals(1,count("PAR-001",m));
        binding.setStereotypes(List.of("BindingConnector"));assertEquals(0,count("PAR-001",m));
    }
    @ParameterizedTest @ValueSource(strings={"self","graal"})
    void namespaceNestingIsNotGraphicalNesting(String name) {
        engine(name);var a=e("a","uml:Class");a.setStereotypes(List.of("Block"));var b=e("b","uml:Class");b.setStereotypes(List.of("Block"));b.setOwnerId("a");
        var m=m(List.of(a,b),List.of(),List.of(d("Block Definition Diagram")),List.of(v("a","Block","0,0,200,200"),v("b","Block","250,0,80,60")));
        assertEquals(0,count("BDD-004",m));m.setViews(List.of(v("a","Block","0,0,200,200"),v("b","Block","20,40,80,60")));
        assertEquals(1,count("BDD-004",m));
        b.setStereotypes(List.of());a.setStereotypes(List.of());assertEquals(1,count("BDD-001",m));a.setStereotypes(List.of("Block"));assertEquals(0,count("BDD-001",m));
    }
    @ParameterizedTest @ValueSource(strings={"self","graal"})
    void nestedCompositeStateBelongsToItsAncestorMachine(String name) {
        engine(name);var sm=e("sm","uml:StateMachine");var outer=e("outer","uml:Region");outer.setOwnerId("sm");
        var composite=e("composite","uml:State");composite.setOwnerId("outer");var inner=e("inner","uml:Region");inner.setOwnerId("composite");var state=e("s","uml:State");state.setOwnerId("inner");
        var diagram=d("State Machine Diagram");diagram.setOwnerId("sm");
        var m=m(List.of(sm,outer,composite,inner,state),List.of(),List.of(diagram),List.of(v("s","State","0,0,80,40")));
        assertEquals(0,count("STM-006",m));var other=e("other","uml:StateMachine");m.setElements(List.of(sm,outer,composite,inner,state,other));outer.setOwnerId("other");assertEquals(1,count("STM-006",m));
    }
    @ParameterizedTest @ValueSource(strings={"self","graal"})
    void geometryEndpointOrderMayBeReversed(String name) {
        engine(name);var rel=r("r","Association","a","b");
        var m=m(List.of(e("a","uml:Class"),e("b","uml:Class")),List.of(rel),List.of(d("Block Definition Diagram")),
                List.of(v("a","Block","0,0,100,100"),v("b","Block","200,0,100,100"),v("r","Association","200,50;100,50;")));
        assertEquals(0,count("GEN-010",m));m.setViews(List.of(v("a","Block","0,0,100,100"),v("b","Block","200,0,100,100"),v("r","Association","150,50;100,50;")));
        assertEquals(1,count("GEN-010",m));
    }
    @ParameterizedTest @ValueSource(strings={"self","graal"})
    void connectorPortRuleOnlyChecksInternalBlockDiagram(String name) {
        engine(name);var connector=r("c","Connector","a","b");
        var m=m(List.of(e("a","uml:Property"),e("b","uml:Property")),List.of(connector),List.of(d("Parametric Diagram")),List.of(v("c","Connector","0,0;50,0;")));
        assertEquals(0,count("IBD-003",m));m.setDiagrams(List.of(d("Internal Block Diagram")));assertEquals(1,count("IBD-003",m));
        m.setElements(List.of(e("a","uml:Port"),e("b","uml:Port")));assertEquals(0,count("IBD-003",m));
    }

    @ParameterizedTest @ValueSource(strings={"self","graal"})
    void overloadableOperationsAndSemanticSelfLoopsAvoidDuplicateWarnings(String name) {
        engine(name); var a=e("a","uml:Operation");var b=e("b","uml:Operation");a.setName("load");b.setName("load");a.setOwnerId("owner");b.setOwnerId("owner");
        var m=m(List.of(a,b),List.of(),List.of(),List.of());assertEquals(0,count("GEN-002",m));
        var dependency=r("r","Dependency","a","a");m.setRelations(List.of(dependency));assertEquals(0,count("STR-001",m));assertEquals(1,count("STR-004",m));
        dependency.setKind("Include");dependency.setMetaClass("uml:Include");assertEquals(1,count("STR-001",m));
    }

    @ParameterizedTest @ValueSource(strings={"self","graal"})
    void packageImportIsNotAVisiblePackage(String name) {
        engine(name);var item=e("p","uml:PackageImport");
        var m=m(List.of(item),List.of(),List.of(d("Package Diagram")),List.of(v("p","PackageImport","0,0,100,60")));
        assertEquals(1,count("PKG-001",m));item.setMetaClass("uml:Package");m.setViews(List.of(v("p","Package","0,0,100,60")));assertEquals(0,count("PKG-001",m));
    }
    private static ModelElement e(String id,String mc){var x=new ModelElement();x.setId(id);x.setName(id);x.setMetaClass(mc);return x;}
    private static ModelRelation r(String id,String kind,String source,String target){var x=new ModelRelation();x.setId(id);x.setMetaClass("uml:"+kind);x.setKind(kind);x.setSourceId(source);x.setTargetId(target);return x;}
    private static ModelDiagram d(String type){var x=new ModelDiagram();x.setId("d");x.setName("d");x.setType(type);return x;}
    private static ModelView v(String element,String kind,String bounds){var x=new ModelView();x.setId("v-"+element);x.setDiagramId("d");x.setModelElementId(element);x.setKind(kind);x.setBounds(bounds);return x;}
    private static ParsedModel m(List<ModelElement> es,List<ModelRelation> rs,List<ModelDiagram> ds,List<ModelView> vs){var x=new ParsedModel();x.setId("audit");x.setElements(es);x.setRelations(rs);x.setDiagrams(ds);x.setViews(vs);return x;}
}
