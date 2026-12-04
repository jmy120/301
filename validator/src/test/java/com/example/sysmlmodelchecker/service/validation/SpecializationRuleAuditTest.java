package com.example.sysmlmodelchecker.service.validation;

import com.example.sysmlmodelchecker.model.dto.*;
import com.example.sysmlmodelchecker.service.RuleService;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;

class SpecializationRuleAuditTest {
    private ModelValidationService service;
    private void engine(String name) {
        service = new ModelValidationService(null, name.equals("self") ? new SelfRuleScriptExecutor() : new GraalRuleScriptExecutor(100000));
    }
    private ValidationResult result(String code, ParsedModel model) {
        var rules = new RuleService(null).defaultRules().stream().filter(r -> code.equals(r.getRuleCode())).toList();
        var result = service.validate(model, rules);
        assertTrue(result.getIssues().stream().noneMatch(i -> "RULE_SCRIPT_ERROR".equals(i.getCode())), () -> result.getIssues().toString());
        return result;
    }
    private long count(String code, ParsedModel model) {
        var result = result(code, model);
        assertTrue(result.getRulesExecuted() > 0, code + " has candidates");
        return result.getIssues().stream().filter(i -> code.equals(i.getRuleCode())).count();
    }
    @ParameterizedTest @ValueSource(strings={"self","graal"})
    void blockSpecializationsUseOneDefinition(String name) {
        engine(name);
        for (String type : List.of("Block", "SysML::Blocks::InterfaceBlock", "ConstraintBlock")) {
            var block=e("b", "uml:Class"); block.setStereotypes(List.of(type));block.setName(null);
            var model=m(List.of(block),List.of(),"Block Definition Diagram",List.of(v("b","Class","0,0,100,100")));
            assertEquals(0,count("BDD-001",model),type);
            assertEquals(1,count("GEN-001",model),type);
            assertEquals(1,count("BDD-006",model),type);
        }
        var ordinary=e("c","uml:Class");
        var model=m(List.of(ordinary),List.of(),"Block Definition Diagram",List.of(v("c","Block","0,0,100,100")));
        assertEquals(1,count("BDD-001",model),"A Block-shaped view cannot turn an ordinary Class into Block");
        ordinary.setStereotypes(List.of("NotABlock"));assertEquals(1,count("BDD-001",model));
    }
    @ParameterizedTest @ValueSource(strings={"self","graal"})
    void qualifiedPortsAndPinsAreNotStandaloneOverlappingNodes(String name) {
        engine(name);var port=e("p","uml:Property");port.setStereotypes(List.of("SysML::PortsAndFlows::ProxyPort"));port.setName(null);
        var model=m(List.of(port),List.of(),"Internal Block Diagram",List.of(v("p","Property","5,5,15,15")));
        assertEquals(0,count("IBD-001",model));assertEquals(1,count("INT-001",model));assertEquals(1,count("INT-005",model));
        model.setDiagrams(List.of(d("Block Definition Diagram")));assertEquals(1,count("BDD-003",model));
        var block=e("b","uml:Class");var pin=e("pin","uml:ValuePin");model.setElements(List.of(block,port,pin));
        model.setViews(List.of(v("b","Class","0,0,100,100"),v("p","Property","5,5,15,15"),v("pin","ValuePin","8,8,15,15")));
        assertEquals(0,count("GEN-007",model));
        model.setViews(List.of(v("p","sysml:ProxyPort","0,0,10,10"),v("p","sysml:ProxyPort","40,0,20,20")));
        assertEquals(1,count("GEN-009",model));
    }
    @ParameterizedTest @ValueSource(strings={"self","graal"})
    void dependencySpecializationsParticipateInCyclesAndDiagramPresence(String name) {
        engine(name);var a=e("a","uml:Class");var b=e("b","uml:Class");
        for(String kind:List.of("Usage","Realization","Trace","Satisfy","Verify","Abstraction")) {
            var one=r("r1",kind,"a","b");var two=r("r2","Dependency","b","a");
            var model=m(List.of(a,b),List.of(one,two),"Block Definition Diagram",List.of(v("r1",kind,"0,0;50,0;")));
            assertEquals(2,count("STR-004",model),kind);assertEquals(0,count("BDD-002",model),kind);
            one.setSourceId("a");one.setTargetId("a");assertEquals(0,count("STR-001",model),kind);
        }
    }
    @ParameterizedTest @ValueSource(strings={"self","graal"})
    void extendedRequirementsAndPackageSpecializationsAreRecognized(String name) {
        engine(name);var req=e("r","uml:Class");req.setStereotypes(List.of("SysML::Requirements::FunctionalRequirement"));
        var model=m(List.of(req),List.of(),"Requirement Diagram",List.of(v("r","Class","0,0,100,100")));
        assertEquals(0,count("REQ-001",model));assertEquals(1,count("GEN-004",model));
        req.getAttributes().put("text","A verifiable requirement");assertEquals(0,count("GEN-004",model));
        var profile=e("profile","uml:Profile");model=m(List.of(profile),List.of(),"Package Diagram",List.of(v("profile","Profile","0,0,100,100")));
        assertEquals(0,count("PKG-001",model));assertEquals(1,count("PKG-003",model));
    }
    @ParameterizedTest @ValueSource(strings={"self","graal"})
    void inheritedPortsFollowGeneralizationButNotUnrelatedDependencies(String name) {
        engine(name);var child=e("child","uml:Class");var parent=e("parent","uml:Class");var port=e("port","uml:Port");port.setOwnerId("parent");
        var part=e("part","uml:Property");part.getAttributes().put("aggregation","composite");part.getAttributes().put("type","child");
        var gen=r("g","Generalization","child","parent");
        var model=m(List.of(child,parent,port,part),List.of(gen),"Internal Block Diagram",List.of(v("part","Property","0,0,100,100")));
        assertEquals(0,count("IBD-008",model));assertEquals(0,count("IBD-009",model));
        gen.setKind("Dependency");gen.setMetaClass("uml:Dependency");assertEquals(1,count("IBD-008",model));
        gen.setKind("Generalization");gen.setMetaClass("uml:Generalization");gen.setId("diagram-link:g");assertEquals(1,count("IBD-008",model));
    }
    @ParameterizedTest @ValueSource(strings={"self","graal"})
    void lexicalLookalikesCannotSupplySemanticTypes(String name) {
        engine(name);
        for(String type:List.of("uml:PackageImport","uml:Teleport","uml:NotAPort")) {
            var model=m(List.of(e("x",type)),List.of(),"Block Definition Diagram",List.of());
            assertEquals(0,result("INT-001",model).getRulesExecuted(),type);
        }
        assertFalse(ModelTypeHierarchy.matches("Pseudostate","State"));
        assertFalse(ModelTypeHierarchy.matches("InterfaceBlock","Interface"));
        assertFalse(ModelTypeHierarchy.matches("FlowFinalNode","ActivityFinalNode"));
        assertFalse(ModelTypeHierarchy.matches("ObjectFlow","ControlFlow"));
        assertTrue(ModelTypeHierarchy.matches("ExpansionRegion","Action"));
        assertTrue(ModelTypeHierarchy.matches("AssociationClass","Association"));
        assertTrue(ModelTypeHierarchy.matches("AssociationClass","Class"));
    }
    private static ModelElement e(String id,String type){var e=new ModelElement();e.setId(id);e.setName(id);e.setMetaClass(type);return e;}
    private static ModelRelation r(String id,String type,String source,String target){var r=new ModelRelation();r.setId(id);r.setMetaClass("uml:"+type);r.setKind(type);r.setSourceId(source);r.setTargetId(target);return r;}
    private static ModelDiagram d(String type){var d=new ModelDiagram();d.setId("d");d.setType(type);return d;}
    private static ModelView v(String id,String kind,String bounds){var v=new ModelView();v.setId("v"+id+bounds);v.setDiagramId("d");v.setModelElementId(id);v.setKind(kind);v.setBounds(bounds);return v;}
    private static ParsedModel m(List<ModelElement> es,List<ModelRelation> rs,String type,List<ModelView> vs){var m=new ParsedModel();m.setId("specialization");m.setElements(es);m.setRelations(rs);m.setDiagrams(List.of(d(type)));m.setViews(vs);return m;}
}
