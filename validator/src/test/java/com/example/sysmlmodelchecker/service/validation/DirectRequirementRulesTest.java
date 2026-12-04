package com.example.sysmlmodelchecker.service.validation;

import com.example.sysmlmodelchecker.model.ValidationRule;
import com.example.sysmlmodelchecker.model.dto.*;
import com.example.sysmlmodelchecker.service.RuleService;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;

class DirectRequirementRulesTest {
    private final List<ValidationRule> rules = new RuleService(null).defaultRules();
    private ModelValidationService service(String engine) {
        return new ModelValidationService(null, engine.equals("self") ? new SelfRuleScriptExecutor() : new GraalRuleScriptExecutor(100_000));
    }
    private long hits(String engine, String code, ParsedModel m) {
        var result = service(engine).validate(m, rules.stream().filter(r -> r.getRuleCode().equals(code)).toList());
        assertTrue(result.getRulesExecuted() > 0, code + " should have candidates");
        assertTrue(result.getIssues().stream().noneMatch(i -> "RULE_SCRIPT_ERROR".equals(i.getCode())),
                () -> result.getIssues().stream().map(i -> i.getCode() + ":" + i.getMessage()).toList().toString());
        return result.getIssues().stream().filter(i -> code.equals(i.getRuleCode())).count();
    }
    @ParameterizedTest @ValueSource(strings={"self","graal"})
    void orthogonalControlFlowUsesWaypointsAndKnownSpecializations(String engine) {
        var m = model("Activity Diagram");
        var edge = view("edge", "ControlFlow", "0,0;100,0;");
        edge.setWaypoints("0,0;100,100;"); m.setViews(List.of(edge));
        assertEquals(1, hits(engine, "ACT-013", m));
        edge.setWaypoints("0,0;100,0;100,100;"); assertEquals(0, hits(engine, "ACT-013", m));
        edge.setWaypoints("0,0;100,0.4;"); assertEquals(0, hits(engine, "ACT-013", m));
        edge.setWaypoints("0,0;100,100;"); edge.setKind("ObjectFlow"); assertEquals(0, hits(engine, "ACT-013", m));
    }
    @ParameterizedTest @ValueSource(strings={"self","graal"})
    void crossingsUseOriginalPathsAndIgnoreJunctionsLabelsAndCollinearOverlap(String engine) {
        var m = model("Activity Diagram");
        var a = view("a", "ControlFlow", "0,50;100,50;");
        var b = view("b", "ControlFlow", "50,0;50,100;"); m.setViews(List.of(a,b));
        assertEquals(1, hits(engine, "GEN-013", m));
        b.setBounds("50,50;50,100;"); assertEquals(0, hits(engine, "GEN-013", m));
        b.setBounds("30,50;130,50;"); assertEquals(0, hits(engine, "GEN-013", m));
        b.setBounds("50,0;50,100;"); b.setKind("Lifeline"); assertEquals(0, hits(engine, "GEN-013", m));
        b.setKind("NoteAnchor"); assertEquals(0, hits(engine, "GEN-013", m));
        b.setKind("ControlFlow"); b.setModelElementId("a"); assertEquals(0, hits(engine, "GEN-013", m));
    }
    @ParameterizedTest @ValueSource(strings={"self","graal"})
    void flowCannotPassThroughAnUnrelatedActionButMayTouchBordersAndConnectPins(String engine) {
        var m=model("Activity Diagram"); m.setElements(List.of(element("action","uml:CallBehaviorAction")));
        var obstacle=view("action","CallBehaviorAction","40,30,20,40");
        var flow=view("edge","ControlFlow","0,50;100,50;");m.setViews(List.of(obstacle,flow));
        assertEquals(1,hits(engine,"ACT-014",m));
        flow.setBounds("0,30;100,30;"); assertEquals(0,hits(engine,"ACT-014",m));
        flow.setBounds("50,50;100,50;"); assertEquals(0,hits(engine,"ACT-014",m));
        flow.setBounds("0,50;100,50;"); obstacle.setKind("InputPin"); m.setElements(List.of()); assertEquals(0,hits(engine,"ACT-014",m));
    }
    @ParameterizedTest @ValueSource(strings={"self","graal"})
    void alignedRowsUseGapToleranceAndDoNotFlagUnrelatedLayouts(String engine) {
        var m=model("Block Definition Diagram");
        var a=view("a","Class","0,0,80,40"); var b=view("b","Class","100,0,80,40"); var c=view("c","Class","200,0,80,40");
        m.setViews(List.of(a,b,c));
        assertEquals(0,hits(engine,"GEN-014",m));assertEquals(0,hits(engine,"GEN-015",m));
        c.setBounds("200,7,80,40"); assertEquals(1,hits(engine,"GEN-014",m));
        c.setBounds("220,0,80,40"); assertEquals(1,hits(engine,"GEN-015",m));
        c.setBounds("200,1,80,40"); assertEquals(0,hits(engine,"GEN-014",m));
        c.setBounds("200,90,80,40"); assertEquals(0,hits(engine,"GEN-014",m));
        m.setViews(List.of(a,b));assertEquals(0,hits(engine,"GEN-015",m));
    }
    @ParameterizedTest @ValueSource(strings={"self","graal"})
    void columnsAndLegalContainmentAreHandledSeparately(String engine) {
        var m=model("Internal Block Diagram");
        m.setViews(List.of(view("a","PartProperty","10,0,80,40"),view("b","PartProperty","10,60,80,40"),view("c","PartProperty","16,120,80,40")));
        assertEquals(1,hits(engine,"GEN-014",m));
        var container=view("container","Class","-20,-20,500,500");
        m.setViews(List.of(container,view("a","Class","0,0,80,40"),view("b","Class","100,0,80,40"),view("c","Class","200,0,80,40")));
        assertEquals(0,hits(engine,"GEN-014",m));assertEquals(0,hits(engine,"GEN-015",m));
    }
    @ParameterizedTest @ValueSource(strings={"self","graal"})
    void actorPartitionNeedsAnExplicitResolvedRepresentsReference(String engine) {
        var actor=element("actor","uml:Actor");var partition=element("p","uml:ActivityPartition");
        var m=model("Activity Diagram");m.setElements(List.of(actor,partition));
        assertEquals(0,hits(engine,"ACT-015",m));
        partition.getAttributes().put("represents","actor");assertEquals(1,hits(engine,"ACT-015",m));
        actor.setMetaClass("uml:Class");assertEquals(0,hits(engine,"ACT-015",m));
        partition.getAttributes().put("represents","external");assertEquals(0,hits(engine,"ACT-015",m));
    }
    @ParameterizedTest @ValueSource(strings={"self","graal"})
    void depthCountsCallsNotFragmentNestingAndDetectsCycles(String engine) {
        var es=new ArrayList<ModelElement>();
        for(int i=0;i<6;i++)es.add(element("i"+i,"uml:Interaction"));
        for(int i=0;i<5;i++){
            var operand=element("operand"+i,"uml:InteractionOperand");operand.setOwnerId("i"+i);es.add(operand);
            var use=element("u"+i,"uml:InteractionUse");use.setOwnerId(operand.getId());use.getAttributes().put("refersTo","i"+(i+1));es.add(use);
        }
        var m=model("Sequence Diagram");m.setElements(es);
        assertEquals(1,hits(engine,"SEQ-009",m));
        es.removeIf(e->e.getId().equals("u4"));assertEquals(0,hits(engine,"SEQ-009",m));
        var loop=element("loop","uml:InteractionUse");loop.setOwnerId("i4");loop.getAttributes().put("refersTo","i0");es.add(loop);
        assertEquals(5,hits(engine,"SEQ-009",m));
        loop.getAttributes().put("refersTo","external");assertEquals(0,hits(engine,"SEQ-009",m));
    }
    @ParameterizedTest @ValueSource(strings={"self","graal"})
    void messageConventionIsNotAUniversalBanOnSynchronousCallsOrReplies(String engine) {
        var m=model("Sequence Diagram");
        var a=element("a","uml:Lifeline");var b=element("b","uml:Lifeline");
        var block=element("block","uml:Class");block.setStereotypes(List.of("Block"));
        a.getAttributes().put("represents","block");b.getAttributes().put("represents","block");m.setElements(List.of(a,b,block));
        var message=new ModelRelation();message.setId("msg");message.setMetaClass("uml:Message");message.setKind("Message");message.setSourceId("a");message.setTargetId("b");
        message.getAttributes().put("messageSort","synchCall");m.setRelations(List.of(message));
        assertEquals(1,hits(engine,"SEQ-010",m));
        block.setStereotypes(List.of());assertEquals(0,hits(engine,"SEQ-010",m));block.setStereotypes(List.of("Block"));
        message.getAttributes().put("messageSort","asynchSignal");assertEquals(0,hits(engine,"SEQ-010",m));
        message.setTargetId("a");assertEquals(1,hits(engine,"SEQ-010",m));
        message.getAttributes().put("messageSort","synchCall");assertEquals(0,hits(engine,"SEQ-010",m));
        message.getAttributes().put("messageSort","reply");assertEquals(0,hits(engine,"SEQ-010",m));
        message.setTargetId("unresolved");message.getAttributes().put("messageSort","asynchSignal");assertEquals(0,hits(engine,"SEQ-010",m));
    }
    private static ModelElement element(String id,String type){var e=new ModelElement();e.setId(id);e.setMetaClass(type);e.setName(id);return e;}
    private static ModelView view(String id,String kind,String bounds){var v=new ModelView();v.setId("v-"+id);v.setModelElementId(id);v.setDiagramId("d");v.setKind(kind);v.setBounds(bounds);return v;}
    private static ParsedModel model(String type){var m=new ParsedModel();m.setId("direct-requirements");var d=new ModelDiagram();d.setId("d");d.setName("d");d.setType(type);m.setDiagrams(List.of(d));return m;}
}
