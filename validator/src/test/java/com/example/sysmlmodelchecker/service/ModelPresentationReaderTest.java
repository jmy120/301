package com.example.sysmlmodelchecker.service;

import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

class ModelPresentationReaderTest {
    private final ObjectMapper mapper = new ObjectMapper();

    @Test
    void realDesignPresentationWhenSupplied() throws Exception {
        String fixture = System.getProperty("presentation.design.fixture"), source = System.getProperty("presentation.design.source");
        assumeTrue(fixture != null && source != null);
        JsonNode input = mapper.readTree(Files.readString(Path.of(fixture)));
        JsonNode model = input.has("data") ? input.path("data") : input;
        String semantics = model.path("elements").toString() + model.path("relations") + model.path("diagrams");
        var originalViews = model.path("views").deepCopy();
        byte[] payload = ModelSourceConverter.toParserPayload(Files.readAllBytes(Path.of(source)), Path.of(source).getFileName().toString());
        ModelPresentationReader.enrich(model, payload, mapper);
        assertEquals(semantics, model.path("elements").toString() + model.path("relations") + model.path("diagrams"));
        assertEquals(54, model.path("diagrams").size());
        int redefined = 0, associationModes = 0, parameters = 0;
        for (int i = 0; i < model.path("views").size(); i++) {
            JsonNode view = model.path("views").get(i);
            assertEquals(originalViews.get(i).path("bounds"), view.path("bounds"));
            assertEquals(originalViews.get(i).path("waypoints"), view.path("waypoints"));
            JsonNode style = view.path("style"), flags = mapper.readTree(style.path("mdDisplayProperties").asText("{}"));
            if (flags.has("SHOW_ASSOCIATION_ENDS_MODE")) associationModes++;
            if ("true".equals(flags.path("SHOW_PARAMETERS").asText())) parameters++;
            for (var field : mapper.readTree(style.path("mdAttributeNotations").asText("{}")).properties())
                if (field.getValue().has("redefines")) redefined++;
        }
        assertTrue(associationModes > 0); assertTrue(parameters > 0); assertEquals(21, redefined);
        Files.writeString(Path.of(fixture + ".design-enriched.json"), mapper.writeValueAsString(model));
        System.out.printf("Design source: diagrams=54 redefined=%d associationModes=%d parameterSwitches=%d%n", redefined, associationModes, parameters);
    }

    @Test
    void indexOnlyChoicesAndRedefinedPropertiesRemainPresentationOnly() throws Exception {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/XMI">
              <ownedMember xmi:type="uml:Class" xmi:id="owner">
                <ownedAttribute xmi:type="uml:Property" xmi:id="p"><redefinedProperty xmi:idref="base"/></ownedAttribute>
              </ownedMember>
              <ownedAttribute xmi:type="uml:Property" xmi:id="base" name="arbitrary&amp;base"/>
              <filePart><mdOwnedViews><mdElement xmi:id="v" elementClass="Class">
                <elementID xmi:idref="owner"/><geometry>0,0,200,160</geometry><symbolStyleID>style</symbolStyleID>
                <properties><mdElement elementClass="ChoiceProperty"><propertyID>SHOW_ASSOCIATION_ENDS_MODE</propertyID><index xmi:value="2"/></mdElement></properties>
              </mdElement></mdOwnedViews><symbolStyles><mdElement elementClass="PropertyManager"><propertyManagerID>style</propertyManagerID>
                <mdElement elementClass="ChoiceProperty"><propertyID>SHOW_ASSOCIATION_ENDS_MODE</propertyID><index xmi:value="1"/></mdElement>
                <mdElement elementClass="ChoiceProperty"><propertyID>STEREOTYPES_DISPLAY_MODE</propertyID><index xmi:value="1"/><choice xmi:value="custom-a^custom-b"/></mdElement>
                <mdElement elementClass="BooleanProperty"><propertyID>SHOW_PARAMETERS</propertyID><value xmi:value="true"/></mdElement>
              </mdElement></symbolStyles></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[],"relations":[],"diagrams":[],"views":[{"id":"v","kind":"Class","modelElementId":"owner","bounds":"0,0,200,160"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        JsonNode style = model.path("views").get(0).path("style");
        JsonNode display = mapper.readTree(style.path("mdDisplayProperties").asText());
        assertEquals("DO_NOT_DISPLAY", display.path("SHOW_ASSOCIATION_ENDS_MODE").asText());
        assertEquals("custom-b", display.path("STEREOTYPES_DISPLAY_MODE").asText());
        assertEquals("true", display.path("SHOW_PARAMETERS").asText());
        assertEquals("arbitrary&base", mapper.readTree(style.path("mdAttributeNotations").asText()).path("p").path("redefines").asText());
        assertTrue(model.path("elements").isEmpty());
        assertEquals("0,0,200,160", model.path("views").get(0).path("bounds").asText());
    }

    @Test
    void instanceNotationReadsExternalClassifiersAppliedStereotypesAndTypedSlotValues() throws Exception {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/XMI" xmlns:custom="urn:custom">
              <packagedElement xmi:type="uml:InstanceSpecification" xmi:id="inst" name="customMeter">
                <classifier href="library#type"><xmi:Extension><referenceExtension referentPath="Library::CustomType"/></xmi:Extension></classifier>
                <slot xmi:id="s2"><definingFeature href="library#label"><xmi:Extension><referenceExtension referentPath="Library::Type::label"/></xmi:Extension></definingFeature><value xmi:type="uml:LiteralString" value="a&amp;b"/></slot>
                <slot xmi:id="s1" definingFeature="factor"><value xmi:type="uml:InstanceValue"><instance href="lib#external"><xmi:Extension><referenceExtension referentPath="External::tick^-1"/></xmi:Extension></instance></value></slot>
                <slot xmi:id="s3" definingFeature="zero"><value xmi:type="uml:LiteralInteger" value="0"/><value xmi:type="uml:LiteralBoolean" value="false"/></slot>
                <slot xmi:id="s4" definingFeature="unknown"><value xmi:type="uml:InstanceValue" instance="missing"/></slot>
              </packagedElement>
              <ownedAttribute xmi:type="uml:Property" xmi:id="factor" name="factor"/>
              <ownedAttribute xmi:type="uml:Property" xmi:id="zero" name="zero"/>
              <custom:Measurement base_InstanceSpecification="inst"/>
              <filePart><mdOwnedViews><mdElement xmi:id="v" elementClass="InstanceSpecification"><elementID xmi:idref="inst"/><geometry>1,2,240,120</geometry></mdElement></mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[],"relations":[],"diagrams":[],"views":[{"id":"v","kind":"InstanceSpecification","modelElementId":"inst","bounds":"1,2,240,120"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        JsonNode spec = mapper.readTree(model.path("views").get(0).path("style").path("mdInstanceSpecification").asText());
        assertEquals("CustomType", spec.path("classifiers").get(0).asText());
        assertEquals("Measurement", spec.path("stereotypes").get(0).asText());
        assertEquals(3, spec.path("slots").size());
        assertEquals("factor", spec.path("slots").get(0).path("name").asText());
        assertEquals("tick^-1", spec.path("slots").get(0).path("value").asText());
        assertEquals("\"a&b\"", spec.path("slots").get(1).path("value").asText());
        assertEquals("0, false", spec.path("slots").get(2).path("value").asText());
        assertTrue(model.path("elements").isEmpty());
        assertEquals("1,2,240,120", model.path("views").get(0).path("bounds").asText());
    }

    @Test
    void attributeNotationUsesSourceTargetsIncludingUnnamedEndsWithoutSemanticWrites() throws Exception {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/XMI" xmlns:sysml="urn:sysml">
              <ownedMember xmi:type="uml:Class" xmi:id="owner">
                <ownedAttribute xmi:type="uml:Property" xmi:id="p"/>
                <ownedAttribute xmi:type="uml:Property" xmi:id="q"/>
                <ownedAttribute xmi:type="uml:Property" xmi:id="r"/>
              </ownedMember>
              <ownedConnector xmi:id="target" name="drive&amp;link"/>
              <ownedEnd xmi:id="unnamed"/>
              <sysml:ConnectorProperty base_Property="p" connector="target"/>
              <sysml:ParticipantProperty base_Property="q" end="unnamed"/>
              <sysml:ParticipantProperty base_Property="r" end="missing"/>
              <filePart><mdOwnedViews><mdElement xmi:id="v" elementClass="Class"><elementID xmi:idref="owner"/><geometry>0,0,240,180</geometry></mdElement></mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[],"relations":[],"diagrams":[],"views":[{"id":"v","kind":"Class","modelElementId":"owner","bounds":"0,0,240,180"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        JsonNode notation = mapper.readTree(model.path("views").get(0).path("style").path("mdAttributeNotations").asText());
        assertEquals("connector", notation.path("p").path("keyword").asText());
        assertEquals("drive&link", notation.path("p").path("value").asText());
        assertEquals("end", notation.path("q").path("tag").asText());
        assertEquals("", notation.path("q").path("value").asText());
        assertFalse(notation.path("r").has("value"));
        assertTrue(model.path("elements").isEmpty());
        assertEquals("0,0,240,180", model.path("views").get(0).path("bounds").asText());
    }

    @Test
    void actionNotationAndStandaloneTextAreSourceOnlyAndKeepExplicitNames() throws Exception {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/XMI">
              <ownedAttribute xmi:type="uml:Property" xmi:id="feature" name="sensor&amp;value"/>
              <node xmi:type="uml:ReadStructuralFeatureAction" xmi:id="read" structuralFeature="feature"/>
              <node xmi:type="uml:AddStructuralFeatureValueAction" xmi:id="write" structuralFeature="feature" name="custom"/>
              <node xmi:type="uml:OpaqueAction" xmi:id="calc"><body>output = input + bias</body></node>
              <filePart><mdOwnedViews>
                <mdElement xmi:id="frame" elementClass="DiagramFrame"><elementID xmi:idref="diagram"/><geometry>0,0,500,300</geometry></mdElement>
                <mdElement xmi:id="r" elementClass="Action"><elementID xmi:idref="read"/><geometry>10,10,150,40</geometry></mdElement>
                <mdElement xmi:id="w" elementClass="Action"><elementID xmi:idref="write"/><geometry>10,80,150,40</geometry></mdElement>
                <mdElement xmi:id="c" elementClass="OpaqueAction"><elementID xmi:idref="calc"/><geometry>10,150,150,50</geometry></mdElement>
                <mdElement xmi:id="text" elementClass="TextBox"><geometry>200,10,200,40</geometry><text>&lt;html&gt;&lt;p&gt;Independent explanation&lt;/p&gt;&lt;/html&gt;</text></mdElement>
                <mdElement xmi:id="hidden" elementClass="TextBox"><visible xmi:value="false"/><geometry>200,70,200,40</geometry><text>hidden text</text></mdElement>
                <mdElement xmi:id="existing" elementClass="TextBox"><geometry>200,130,200,40</geometry><text>no duplicate</text></mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[],"relations":[],"diagrams":[],"views":[
              {"id":"frame","modelElementId":"diagram","kind":"DiagramFrame","bounds":"0,0,500,300"},
              {"id":"r","modelElementId":"read","kind":"Action","bounds":"10,10,150,40"},
              {"id":"w","modelElementId":"write","kind":"Action","bounds":"10,80,150,40"},
              {"id":"c","modelElementId":"calc","kind":"OpaqueAction","bounds":"10,150,150,50"},
              {"id":"existing","modelElementId":"","kind":"TextBox","bounds":"200,130,200,40"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        JsonNode views = model.path("views");
        assertEquals("readStructuralFeature", views.get(1).path("style").path("mdActionKeyword").asText());
        assertEquals("sensor&value", views.get(1).path("style").path("mdActionName").asText());
        assertFalse(views.get(2).path("style").has("mdActionName"));
        assertEquals("output = input + bias", views.get(3).path("style").path("mdActionName").asText());
        JsonNode notes = mapper.readTree(views.get(0).path("style").path("mdSourceNotes").asText());
        assertEquals(2, notes.size());
        assertEquals("TextBox", notes.get(0).path("kind").asText());
        assertEquals("false", notes.get(1).path("style").path("mdVisible").asText());
        assertEquals(5, views.size());
        assertTrue(model.path("elements").isEmpty());
    }

    @Test
    void realPendulumNotationWhenSupplied() throws Exception {
        String fixture = System.getProperty("presentation.pendulum.fixture"), source = System.getProperty("presentation.pendulum.source");
        assumeTrue(fixture != null && source != null);
        JsonNode model = mapper.readTree(Files.readString(Path.of(fixture)));
        String semantics = model.path("elements").toString(), relations = model.path("relations").toString();
        ModelPresentationReader.enrich(model, ModelSourceConverter.toParserPayload(Files.readAllBytes(Path.of(source)), source), mapper);
        JsonNode read = null, calc = null, frame = null;
        for (JsonNode view : model.path("views")) {
            switch(view.path("id").asText()) {
                case "_17_0_4_17530432_1367912860336_182405_25931" -> read = view;
                case "_17_0_4_17530432_1367912982959_274839_26066" -> calc = view;
                case "_17_0_4_17530432_1367551903402_589507_11603" -> frame = view;
            }
        }
        assertNotNull(read); assertNotNull(calc); assertNotNull(frame);
        assertEquals("readStructuralFeature", read.path("style").path("mdActionKeyword").asText());
        assertEquals("revoluteJoint", read.path("style").path("mdActionName").asText());
        assertEquals("resultAngle = currentAngle + disturbAngle", calc.path("style").path("mdActionName").asText());
        assertTrue(frame.path("style").path("mdSourceNotes").asText().contains("This SysML Block Definition Diagram shows the value types"));
        assertEquals(semantics, model.path("elements").toString());
        assertEquals(relations, model.path("relations").toString());
        assertEquals(1501, model.path("views").size());
        int annotated = 0;
        for (JsonNode view : model.path("views")) {
            if (!view.path("style").has("mdAttributeNotations")) continue;
            JsonNode notation = mapper.readTree(view.path("style").path("mdAttributeNotations").asText());
            if (notation.has("_17_0_4_17530432_1367564661765_710249_23316")) {
                assertEquals("c1", notation.path("_17_0_4_17530432_1367564661765_710249_23316").path("value").asText());
                annotated++;
            }
            if (notation.has("_17_0_4_17530432_1367564206377_385916_23071")) {
                assertEquals("", notation.path("_17_0_4_17530432_1367564206377_385916_23071").path("value").asText());
                annotated++;
            }
        }
        assertTrue(annotated >= 2);
        int instances = 0, slots = 0;
        for (JsonNode view : model.path("views")) {
            if (!"InstanceSpecification".equals(view.path("kind").asText())) continue;
            JsonNode spec = mapper.readTree(view.path("style").path("mdInstanceSpecification").asText());
            assertFalse(spec.path("classifiers").isEmpty());
            assertFalse(spec.path("stereotypes").isEmpty());
            if ("radianPerSecond".equals(spec.path("name").asText())) {
                assertEquals("DerivedUnit", spec.path("classifiers").get(0).asText());
                assertEquals("Unit", spec.path("stereotypes").get(0).asText());
                assertEquals("factor", spec.path("slots").get(0).path("name").asText());
                assertEquals("second^-1", spec.path("slots").get(0).path("value").asText());
                assertEquals("planeAngle", spec.path("slots").get(2).path("value").asText());
            }
            instances++; slots += spec.path("slots").size();
        }
        assertEquals(6, instances); assertEquals(14, slots);
        Files.writeString(Path.of(fixture + ".enriched.json"), mapper.writeValueAsString(model));
    }

    @Test
    void partInitialValuesAndInlineQueriesFollowSourceInstanceAndViewSettings() throws Exception {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/XMI" xmlns:p="urn:custom">
              <ownedAttribute xmi:type="uml:Property" xmi:id="part" name="unit">
                <defaultValue xmi:type="uml:InstanceValue" instance="instance"/>
              </ownedAttribute>
              <ownedAttribute xmi:type="uml:Property" xmi:id="serial" name="serial" type="idType"/>
              <ownedAttribute xmi:type="uml:Property" xmi:id="hidden" name="hidden"/>
              <packagedElement xmi:type="uml:DataType" xmi:id="idType" name="Identifier"/>
              <packagedElement xmi:type="uml:InstanceSpecification" xmi:id="instance">
                <slot definingFeature="serial"><value xmi:type="uml:LiteralString" value="A&amp;B"/></slot>
                <slot definingFeature="hidden"><value xmi:type="uml:LiteralInteger" value="42"/></slot>
              </packagedElement>
              <packagedElement xmi:type="uml:Class" xmi:id="requirement" name="Safety"/>
              <packagedElement xmi:type="uml:Abstraction" xmi:id="relation" client="part" supplier="requirement"/>
              <p:Satisfy base_Abstraction="relation"/>
              <filePart><mdOwnedViews><mdElement xmi:id="view" elementClass="Part">
                <elementID xmi:idref="part"/><geometry>0,0,200,100</geometry>
                <compartment compartmentID="IBD_INITIALVALUES_COMPARTMENT_ID" xmi:value="hidden"/>
                <elementProperties xmi:value="QPROP:Element:satisfies"/>
                <properties><mdElement elementClass="BooleanProperty"><propertyID>SUPPRESS_IBD_INITIALVALUES_COMPARTMENT</propertyID></mdElement>
                <mdElement elementClass="BooleanProperty"><propertyID>SHOW_ELEMENT_PROPERTIES</propertyID><value xmi:value="true"/></mdElement></properties>
              </mdElement></mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[],"relations":[],"diagrams":[],"views":[{"id":"view","kind":"Part","modelElementId":"part","bounds":"0,0,200,100"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        JsonNode style = model.path("views").get(0).path("style");
        JsonNode rows = mapper.readTree(style.path("mdInitialValues").asText());
        assertEquals(1, rows.size());
        assertEquals("serial", rows.get(0).path("name").asText());
        assertEquals("Identifier", rows.get(0).path("type").asText());
        assertEquals("\"A&B\"", rows.get(0).path("value").asText());
        assertEquals("[\"Satisfies = Safety\"]", style.path("mdElementPropertyRows").asText());
        // The view lists the switch without a value: it is not set here, so the native default (off) applies.
        assertEquals("false", mapper.readTree(style.path("mdDisplayProperties").asText()).path("SUPPRESS_IBD_INITIALVALUES_COMPARTMENT").asText());
        assertEquals("0,0,200,100", model.path("views").get(0).path("bounds").asText());
        assertTrue(model.path("elements").isEmpty());
    }

    @Test
    void customCommentStereotypeTagsAreSourceMetadataIncludingBaseElementApplications() throws Exception {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/XMI" xmlns:p="urn:custom">
              <ownedComment xmi:type="uml:Comment" xmi:id="comment" body="&lt;html&gt;&lt;p&gt;&lt;/p&gt;&lt;/html&gt;"/>
              <packagedElement xmi:type="uml:Stereotype" xmi:id="st" name="reviewSummary">
                <ownedAttribute xmi:id="detail-tag" name="detail"/><ownedAttribute xmi:id="version-tag" name="version"/>
                <ownedAttribute xmi:id="internal-tag" name="internalLink" visibility="private"/>
              </packagedElement>
              <p:reviewSummary xmi:id="application" base_Element="comment" detail="Power &amp; &lt;drive&gt;" version="0.1" internalLink="internal-id"/>
              <filePart><mdOwnedViews><mdElement xmi:id="view" elementClass="Comment">
                <elementID xmi:idref="comment"/><geometry>5,10,300,130</geometry>
                <compartment compartmentID="TAGGED_VALUES" xmi:value="version-tag"/>
              </mdElement></mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[{"id":"comment","metaClass":"uml:Comment"}],"relations":[],"diagrams":[],
             "views":[{"id":"view","modelElementId":"comment","kind":"Comment","bounds":"5,10,300,130"}]}
            """);
        String semantics = model.path("elements").toString();
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        JsonNode style = model.path("views").get(0).path("style");
        assertEquals("[\"reviewSummary\"]", style.path("mdSourceStereotypes").asText());
        JsonNode tags = mapper.readTree(style.path("mdCommentTags").asText());
        assertEquals(2, tags.size());
        assertEquals("detail", tags.get(0).path("name").asText());
        assertEquals("Power & <drive>", tags.get(0).path("value").asText());
        assertEquals("[\"version-tag\"]", style.path("mdHiddenTagIds").asText());
        assertEquals(semantics, model.path("elements").toString());
        assertEquals("5,10,300,130", model.path("views").get(0).path("bounds").asText());
        String direct = xml.replace("base_Element=", "base_Comment=");
        ModelPresentationReader.enrich(model, direct.getBytes(StandardCharsets.UTF_8), mapper);
        assertEquals(2, mapper.readTree(model.path("views").get(0).path("style").path("mdCommentTags").asText()).size());
    }

    @Test
    void realHybridCommentTagsWhenSupplied() throws Exception {
        String fixture = System.getProperty("presentation.hybrid.fixture"), source = System.getProperty("presentation.hybrid.source");
        assumeTrue(fixture != null && source != null);
        JsonNode input = mapper.readTree(Files.readString(Path.of(fixture)));
        JsonNode model = input.has("data") ? input.path("data") : input;
        String semantics = model.path("elements").toString(), relations = model.path("relations").toString();
        java.util.Map<String, String> bounds = new java.util.HashMap<>();
        for (JsonNode view : model.path("views")) bounds.put(view.path("id").asText(), view.path("bounds").asText());
        ModelPresentationReader.enrich(model, ModelSourceConverter.toParserPayload(Files.readAllBytes(Path.of(source)), source), mapper);
        int count = 0;
        java.util.Set<String> visibleValues = new java.util.HashSet<>();
        for (JsonNode view : model.path("views")) {
            JsonNode style = view.path("style");
            assertEquals(bounds.get(view.path("id").asText()), view.path("bounds").asText());
            if (style.has("mdInitialValues") && !"true".equals(mapper.readTree(style.path("mdDisplayProperties").asText())
                    .path("SUPPRESS_IBD_INITIALVALUES_COMPARTMENT").asText()))
                for (JsonNode row : mapper.readTree(style.path("mdInitialValues").asText())) visibleValues.add(row.path("value").asText());
            if (!style.has("mdCommentTags")) continue;
            assertFalse(mapper.readTree(style.path("mdCommentTags").asText()).isEmpty());
            count++;
        }
        assertTrue(count > 1, "Expected multiple real comment views, got " + count);
        assertEquals(java.util.Set.of("\"G12345\"", "\"b12345\"", "\"i23456\"", "\"c34567\"", "\"bk45678\"",
            "\"lt56789\"", "\"p67890\"", "\"sn90123\"", "\"eid78901\"", "\"sn89012\""), visibleValues);
        assertEquals(semantics, model.path("elements").toString());
        assertEquals(relations, model.path("relations").toString());
        Files.writeString(Path.of(fixture + ".comment-enriched.json"), mapper.writeValueAsString(model));
        System.out.println("Hybrid source comment tag views: " + count);
    }

    @Test
    void sourceQueryNotesKeepDirectionEmptyHeadingsAndUnnamedTargets() throws Exception {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/XMI" xmlns:s="urn:sysml">
              <packagedElement xmi:id="domain" xmi:type="uml:Class" name="Domain">
                <ownedBehavior xmi:id="behavior" xmi:type="uml:Interaction" name="Drive"/>
                <ownedConnector xmi:id="connector" xmi:type="uml:Connector"/>
              </packagedElement>
              <node xmi:id="flow" xmi:type="uml:CentralBufferNode" name="driveCurrent"/>
              <packagedElement xmi:id="requirement" xmi:type="uml:Class" name="Power"/>
              <s:Continuous base_CentralBufferNode="flow"/><s:Requirement base_Class="requirement"/>
              <packagedElement xmi:id="allocate" xmi:type="uml:Abstraction" client="flow" supplier="connector"/>
              <s:Allocate base_Abstraction="allocate"/>
              <packagedElement xmi:id="refine" xmi:type="uml:Abstraction" client="behavior" supplier="requirement"/>
              <s:Refine base_Abstraction="refine"/>
              <packagedElement xmi:id="satisfy" xmi:type="uml:Abstraction" client="domain" supplier="requirement"/>
              <s:Satisfy base_Abstraction="satisfy"/>
              <filePart><mdOwnedViews>
                <mdElement xmi:id="to" elementClass="Note"><elementID xmi:idref="flow"/><geometry>0,0,240,60</geometry><elementProperties xmi:value="QPROP:Element:allocatedTo"/></mdElement>
                <mdElement xmi:id="from" elementClass="Note"><elementID xmi:idref="connector"/><geometry>0,0,240,60</geometry><elementProperties xmi:value="QPROP:Element:allocatedFrom"/></mdElement>
                <mdElement xmi:id="empty" elementClass="Note"><elementID xmi:idref="domain"/><geometry>0,0,240,60</geometry><elementProperties xmi:value="QPROP:Element:allocatedFrom"/></mdElement>
                <mdElement xmi:id="refined" elementClass="Note"><elementID xmi:idref="requirement"/><geometry>0,0,240,60</geometry><elementProperties xmi:value="QPROP:Element:RefinedBy"/></mdElement>
                <mdElement xmi:id="owned" elementClass="Note"><elementID xmi:idref="domain"/><geometry>0,0,240,60</geometry><elementProperties xmi:value="QPROP:Element:ownedBehavior"/></mdElement>
                <mdElement xmi:id="satisfied" elementClass="Note"><elementID xmi:idref="domain"/><geometry>0,0,240,60</geometry><elementProperties xmi:value="QPROP:Element:satisfies"/></mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[{"id":"domain"}],"relations":[],"views":[
              {"id":"to","modelElementId":"flow"},{"id":"from","modelElementId":"connector"},{"id":"empty","modelElementId":"domain"},{"id":"refined","modelElementId":"requirement"},{"id":"owned","modelElementId":"domain"},{"id":"satisfied","modelElementId":"domain"}]}
            """);
        String before = model.path("elements").toString();
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        JsonNode views = model.path("views");
        assertEquals("connector", mapper.readTree(views.get(0).path("style").path("mdPropertyCallout").asText()).get(0).path("kind").asText());
        assertEquals("", mapper.readTree(views.get(0).path("style").path("mdPropertyCallout").asText()).get(0).path("name").asText());
        assertEquals("continuous", mapper.readTree(views.get(1).path("style").path("mdPropertyCallout").asText()).get(0).path("kind").asText());
        assertEquals("allocatedFrom", views.get(2).path("style").path("mdPropertyCalloutLabel").asText());
        assertEquals("[]", views.get(2).path("style").path("mdPropertyCallout").asText());
        assertEquals("behavior", mapper.readTree(views.get(3).path("style").path("mdPropertyCallout").asText()).get(0).path("id").asText());
        assertEquals("Owned Behavior", views.get(4).path("style").path("mdPropertyCalloutLabel").asText());
        assertEquals("Drive", mapper.readTree(views.get(4).path("style").path("mdPropertyCallout").asText()).get(0).path("name").asText());
        assertEquals("Power", mapper.readTree(views.get(5).path("style").path("mdPropertyCallout").asText()).get(0).path("name").asText());
        assertEquals(before, model.path("elements").toString());
    }

    @Test
    void interfaceOperationsKeepSourceParameterAndReturnTypesForDisplay() throws Exception {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/XMI">
              <uml:Interface xmlns:uml="urn:uml" xmi:id="iface" name="IExample">
                <ownedAttribute xmi:id="flow" name="supply" type="real" isReadOnly="true"/>
                <ownedOperation xmi:id="op" name="setValue">
                  <ownedParameter xmi:id="arg" name="value" type="real"/>
                  <ownedParameter xmi:id="ret" type="bool" direction="return"/>
                </ownedOperation>
              </uml:Interface>
              <sysml:FlowProperty xmlns:sysml="urn:sysml" base_Property="flow" direction="out"/>
              <uml:PrimitiveType xmlns:uml="urn:uml" xmi:id="real" name="Real"/>
              <uml:PrimitiveType xmlns:uml="urn:uml" xmi:id="bool" name="Boolean"/>
              <filePart><mdOwnedViews><mdElement xmi:id="v" elementClass="Interface">
                <elementID xmi:idref="iface"/><geometry>0,0,160,70</geometry>
              </mdElement></mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[{"id":"iface","metaClass":"uml:Interface"}],"relations":[],
             "views":[{"id":"v","diagramId":"d","modelElementId":"iface","kind":"Interface","bounds":"0,0,160,70"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        JsonNode operations = mapper.readTree(model.path("views").get(0).path("style").path("mdSourceOperations").asText());
        assertEquals("setValue( value : Real ) : Boolean", operations.get(0).asText());
        JsonNode flows = mapper.readTree(model.path("views").get(0).path("style").path("mdFlowProperties").asText());
        assertEquals("supply", flows.get(0).path("name").asText());
        assertEquals("out", flows.get(0).path("direction").asText());
        assertEquals("Real", flows.get(0).path("type").asText());
        assertEquals("true", flows.get(0).path("readOnly").asText());
    }

    @Test
    void inlineImagesStayInFrameStyleAndSkipMalformedOrUntrustedData() throws Exception {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/XMI"><filePart><mdOwnedViews>
              <mdElement xmi:id="frame" elementClass="DiagramFrame"><elementID xmi:idref="d"/><geometry>0,0,400,400</geometry></mdElement>
              <mdElement xmi:id="png" elementClass="ImageShape"><geometry>25,40,80,60</geometry><image>89 50 4e 47 d a 1a a</image></mdElement>
              <mdElement xmi:id="hidden" elementClass="ImageShape"><geometry>1,2,3,4</geometry><visible xmi:value="false"/><image>47 49 46 38 39 61</image></mdElement>
              <mdElement xmi:id="invalid" elementClass="ImageShape"><geometry>1,2,3,4</geometry><image>89 invalid</image></mdElement>
              <mdElement xmi:id="external" elementClass="ImageShape"><geometry>1,2,3,4</geometry><image>file:///secret.png</image></mdElement>
              <mdElement xmi:id="svg" elementClass="ImageShape"><geometry>1,2,3,4</geometry><image>3c 73 76 67 3e</image></mdElement>
              <mdElement xmi:id="badbox" elementClass="ImageShape"><geometry>1,2,-3,4</geometry><image>ff d8 ff</image></mdElement>
            </mdOwnedViews><mdOwnedViews><mdElement xmi:id="other" elementClass="ImageShape"><geometry>1,2,3,4</geometry><image>ff d8 ff</image></mdElement></mdOwnedViews></filePart></xmi:XMI>
            """;
        var model=mapper.readTree("""
            {"elements":[{"id":"keep"}],"relations":[],"views":[{"id":"frame","modelElementId":"d","bounds":"0,0,400,400"}]}
            """);
        String before=model.toString();
        ModelPresentationReader.enrich(model,xml.getBytes(StandardCharsets.UTF_8),mapper);
        var images=mapper.readTree(model.path("views").get(0).path("style").path("mdSourceImages").asText());
        assertEquals(2,images.size());
        assertEquals("25,40,80,60",images.get(0).path("bounds").asText());
        assertEquals("data:image/png;base64,iVBORw0KGgo=",images.get(0).path("style").path("mdImageData").asText());
        assertEquals("false",images.get(1).path("style").path("mdVisible").asText());
        ((tools.jackson.databind.node.ObjectNode) model.path("views").get(0)).remove("style");
        assertEquals(before,model.toString());
    }

    @Test
    void rectangleSelfTransitionReadsOwnedHostAttachmentAndSourceLabelOnly() throws Exception {
        for (String[] shape : new String[][]{{"322,76,18,36","0"},{"371,120,30,18","1"},{"250,156,18,36","2"},{"194,120,30,18","3"}}) {
            String xml="""
                <xmi:XMI xmlns:xmi="http://www.omg.org/XMI"><filePart>
                <mdElement xmi:id="stateView" elementClass="State"><geometry>224,112,147,44</geometry><mdOwnedViews>
                  <mdElement xmi:id="loop" elementClass="TransitionToSelf"><elementID xmi:idref="transition"/><geometry>%s</geometry><edge xmi:value="0"/>
                    <mdOwnedViews><mdElement elementClass="TextBox"><geometry>312,61,39,12</geometry><text>at (dt s)</text></mdElement></mdOwnedViews>
                  </mdElement></mdOwnedViews></mdElement></filePart></xmi:XMI>
                """.formatted(shape[0]);
            var model=mapper.readTree("""
                {"elements":[],"relations":[],"views":[{"id":"loop","modelElementId":"transition","bounds":"%s"}]}
                """.formatted(shape[0]));
            ModelPresentationReader.enrich(model,xml.getBytes(StandardCharsets.UTF_8),mapper);
            var style=model.path("views").get(0).path("style");
            assertEquals(shape[1],style.path("mdSelfTransitionSide").asText());
            assertEquals("at (dt s)",mapper.readTree(style.path("mdSourceLabels").asText()).get(0).path("text").asText());
            assertEquals(shape[0],model.path("views").get(0).path("bounds").asText());
            assertEquals(1,model.path("views").size());
        }
    }

    @Test
    void labelShadowAndFrameTitleOptionsInheritAndAllowLocalFalse() throws Exception {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/XMI"><filePart>
              <mdElement elementClass="PropertyManager"><propertyManagerID>base</propertyManagerID>
                <mdElement elementClass="BooleanProperty"><propertyID>USE_SHADOW_FOR_SHAPES</propertyID><value xmi:value="true"/></mdElement>
                <mdElement elementClass="BooleanProperty"><propertyID>SHOW_CONTEXT_NAME</propertyID><value xmi:value="true"/></mdElement>
                <mdElement elementClass="BooleanProperty"><propertyID>SHOW_CONTEXT_TYPE</propertyID><value xmi:value="true"/></mdElement>
                <mdElement elementClass="BooleanProperty"><propertyID>SHOW_DIAGRAM_TYPE</propertyID><value xmi:value="true"/></mdElement>
              </mdElement>
              <mdOwnedViews><mdElement xmi:id="frame" elementClass="DiagramFrame"><geometry>0,0,300,200</geometry><symbolStyleID>base</symbolStyleID>
                <properties><mdElement elementClass="BooleanProperty"><propertyID>SHOW_CONTEXT_NAME</propertyID></mdElement></properties>
              </mdElement><mdElement xmi:id="flow" elementClass="ObjectFlow"><geometry>0,20;100,20;</geometry><symbolStyleID>base</symbolStyleID>
                <properties><mdElement elementClass="BooleanProperty"><propertyID>USE_SHADOW_FOR_SHAPES</propertyID><value xmi:value="false"/></mdElement></properties>
              </mdElement></mdOwnedViews>
            </filePart></xmi:XMI>
            """;
        JsonNode model=mapper.readTree("{\"elements\":[],\"relations\":[],\"views\":[{\"id\":\"frame\"},{\"id\":\"flow\"}]}");
        ModelPresentationReader.enrich(model,xml.getBytes(StandardCharsets.UTF_8),mapper);
        JsonNode frame=mapper.readTree(model.path("views").get(0).path("style").path("mdDisplayProperties").asText());
        assertEquals("true",frame.path("USE_SHADOW_FOR_SHAPES").asText());
        assertEquals("true",frame.path("SHOW_CONTEXT_TYPE").asText());
        assertEquals("true",frame.path("SHOW_DIAGRAM_TYPE").asText());
        // The frame lists the switch without a value: on a symbol that means this symbol turns it off.
        assertEquals("false",frame.path("SHOW_CONTEXT_NAME").asText());
        JsonNode flow=mapper.readTree(model.path("views").get(1).path("style").path("mdDisplayProperties").asText());
        assertEquals("false",flow.path("USE_SHADOW_FOR_SHAPES").asText());
        for(JsonNode view:model.path("views")) assertEquals(2,view.size());
    }

    @Test
    void activityStateAndAllocationNotationStaysInStyle() {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/XMI" xmlns:s="urn:sysml">
              <node xmi:id="object" xmi:type="uml:CentralBufferNode" type="type"><inState xmi:idref="liquid"/></node>
              <packagedElement xmi:id="type" xmi:type="uml:Class" name="Fluid"/>
              <s:Block base_Class="type"/><subvertex xmi:id="liquid" xmi:type="uml:State" name="Liquid"/>
              <subvertex xmi:id="state" xmi:type="uml:State"><entry name="start"/><doActivity name="run"/><exit><body>stop()</body></exit></subvertex>
              <packagedElement xmi:id="block" xmi:type="uml:Class" name="Plant"><ownedAttribute xmi:id="part" xmi:type="uml:Property" name="pump" aggregation="composite" type="type"/></packagedElement>
              <packagedElement xmi:id="alloc" xmi:type="uml:Abstraction"><client xmi:idref="flow"/><supplier xmi:idref="part"/></packagedElement><s:Allocate base_Abstraction="alloc"/>
              <filePart><mdOwnedViews>
                <mdElement xmi:id="ov" elementClass="ObjectNode"><elementID xmi:idref="object"/><geometry>0,0,100,55</geometry></mdElement>
                <mdElement xmi:id="fc" elementClass="FlowConnector"><elementID xmi:idref="object"/><geometry>110,0,20,20</geometry><text>B</text></mdElement>
                <mdElement xmi:id="sv" elementClass="State"><elementID xmi:idref="state"/><geometry>0,70,200,100</geometry><properties>
                  <mdElement elementClass="ChoiceProperty"><propertyID>OPAQUE_BEHAVIOR_DISPLAY_MODE</propertyID><value>OPAQUE_BEHAVIOR_DISPLAY_MODE_NAME</value></mdElement>
                  <mdElement elementClass="BooleanProperty"><propertyID>SHOW_REGION_NAME</propertyID></mdElement></properties>
                  <regions><mdElement xmi:id="r1" elementClass="Region"><geometry>3,120,194,20</geometry></mdElement>
                    <mdElement xmi:id="r2" elementClass="Region"><geometry>3,146,194,21</geometry></mdElement></regions></mdElement>
                <mdElement xmi:id="note" elementClass="Note"><elementID xmi:idref="flow"/><geometry>220,0,120,48</geometry><text>&lt;html&gt;&lt;body&gt;&lt;p&gt;&lt;/p&gt;&lt;/body&gt;&lt;/html&gt;</text><elementProperties xmi:value="QPROP:Element:allocatedTo"/></mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[{"id":"object"}],"relations":[],"views":[
              {"id":"ov","modelElementId":"object","bounds":"0,0,100,55"},
              {"id":"fc","modelElementId":"object","bounds":"110,0,20,20"},
              {"id":"sv","modelElementId":"state","bounds":"0,70,200,100"},
              {"id":"r1","modelElementId":"","bounds":"3,120,194,20"},
              {"id":"r2","modelElementId":"","bounds":"3,146,194,21"},
              {"id":"note","modelElementId":"flow","bounds":"220,0,120,48"}]}
            """);
        String elements = model.path("elements").toString(), relations = model.path("relations").toString();
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        JsonNode views=model.path("views");
        assertEquals("Fluid",views.get(0).path("style").path("mdObjectTypeName").asText());
        assertEquals("[\"Liquid\"]",views.get(0).path("style").path("mdObjectStates").asText());
        assertEquals("[\"Block\"]",views.get(0).path("style").path("mdObjectTypeStereotypes").asText());
        assertEquals("B",views.get(1).path("style").path("mdSourceText").asText());
        assertEquals("[\"entry / start\",\"do / run\"]",views.get(2).path("style").path("mdStateActions").asText());
        assertEquals("false",views.get(3).path("style").path("mdRegionShowName").asText());
        assertFalse(views.get(3).path("style").has("mdRegionSeparatorY"));
        assertEquals("143.0",views.get(4).path("style").path("mdRegionSeparatorY").asText());
        JsonNode callout=mapper.readTree(views.get(5).path("style").path("mdPropertyCallout").asText()).get(0);
        assertEquals("part",callout.path("kind").asText()); assertEquals("Plant",callout.path("owner").asText());
        assertEquals("pump",callout.path("name").asText());
        assertEquals(elements,model.path("elements").toString()); assertEquals(relations,model.path("relations").toString());
        assertEquals("0,0,100,55",views.get(0).path("bounds").asText());
    }

    @Test
    void sourcePseudoStateKindAndOwnedClassifierOperationsStayInViewStyle() throws Exception {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/XMI">
              <packagedElement xmi:type="uml:Class" xmi:id="classifier" name="Tire">
                <ownedOperation xmi:type="uml:Operation" xmi:id="op" name="mountTire"/>
              </packagedElement>
              <subvertex xmi:type="uml:Pseudostate" xmi:id="initial"/>
              <subvertex xmi:type="uml:FinalState" xmi:id="end"/>
              <filePart><mdOwnedViews>
                <mdElement xmi:id="pseudo" elementClass="PseudoState"><elementID xmi:idref="initial"/><geometry>0,0,18,18</geometry></mdElement>
                <mdElement xmi:id="classView" elementClass="Class"><elementID xmi:idref="classifier"/><geometry>0,30,100,60</geometry></mdElement>
                <mdElement xmi:id="final" elementClass="PseudoState"><elementID xmi:idref="end"/><geometry>0,60,18,18</geometry></mdElement>
              </mdOwnedViews></filePart></xmi:XMI>
            """;
        var model = mapper.readTree("""
            {"elements":[{"id":"initial","metaClass":"uml:Pseudostate"},{"id":"end","metaClass":"uml:FinalState"},{"id":"classifier","metaClass":"uml:Class"}],
             "relations":[],"views":[{"id":"pseudo","modelElementId":"initial"},{"id":"classView","modelElementId":"classifier"},{"id":"final","modelElementId":"end"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        assertEquals("PseudoState", model.path("views").get(0).path("style").path("mdPresentationKind").asText());
        assertEquals("[\"mountTire()\"]", model.path("views").get(1).path("style").path("mdSourceOperations").asText());
        assertEquals("uml:FinalState", model.path("views").get(2).path("style").path("mdSourceMetaClass").asText());
        assertEquals(3, model.path("views").size());
    }

    @Test
    void connectorArrowsRequireExactInformationFlowAndVisibleConveyedCompartment() {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/XMI"><packagedElement xmi:type="uml:InformationFlow" xmi:id="flow">
              <informationSource xmi:idref="from"/><informationTarget xmi:idref="to"/><conveyed xmi:idref="fluid"/><realizingConnector xmi:idref="connector"/></packagedElement>
              <filePart><mdOwnedViews>
                <mdElement xmi:id="end1" elementClass="Port"><elementID xmi:idref="to"/><geometry>200,0,10,10</geometry></mdElement>
                <mdElement xmi:id="end2" elementClass="Port"><elementID xmi:idref="from"/><geometry>0,0,10,10</geometry></mdElement>
                <mdElement xmi:id="cv" elementClass="Connector"><elementID xmi:idref="connector"/><geometry>200,5;10,5;</geometry>
                  <linkFirstEndID xmi:idref="end1"/><linkSecondEndID xmi:idref="end2"/><linkConveyedAID xmi:idref="label"/>
                  <compartment compartmentID="CONVEYED_INFORMATION_A" xmi:value="fluid"/>
                  <mdOwnedViews><mdElement xmi:id="label" elementClass="TextBox"><geometry>80,-17,40,24</geometry><text>Water</text></mdElement></mdOwnedViews>
                </mdElement></mdOwnedViews></filePart></xmi:XMI>
            """;
        for (int variant=0;variant<4;variant++) {
            String source=xml;
            if(variant==1) source=source.replace("informationSource xmi:idref=\"from\"", "informationSource xmi:idref=\"to\"").replace("informationTarget xmi:idref=\"to\"", "informationTarget xmi:idref=\"from\"");
            if(variant==2) source=source.replace("informationTarget xmi:idref=\"to\"", "informationTarget xmi:idref=\"unknown\"");
            if(variant==3) source=source.replace("<geometry>80,-17,40,24</geometry>","<visible xmi:value=\"false\"/><geometry>80,-17,40,24</geometry>");
            JsonNode model=mapper.readTree("""
                {"views":[{"id":"cv","modelElementId":"diagram-link:cv","bounds":"200,5;10,5;"}],"elements":[],"relations":[]}
                """);
            ModelPresentationReader.enrich(model,source.getBytes(StandardCharsets.UTF_8),mapper);
            JsonNode arrows=mapper.readTree(model.path("views").get(0).path("style").path("mdItemFlowArrows").asText());
            assertEquals(variant<2 ? 1 : 0,arrows.size());
            if(variant<2) assertEquals(variant==0,arrows.get(0).path("towardFirst").asBoolean());
            assertEquals("200,5;10,5;",model.path("views").get(0).path("bounds").asText());
        }
        String duplex=xml.replace("<filePart>","""
            <end xmi:id="end-to" xmi:type="uml:ConnectorEnd" role="to"/><end xmi:id="end-from" xmi:type="uml:ConnectorEnd" role="from"/>
            <packagedElement xmi:type="uml:InformationFlow" xmi:id="return"><informationSource xmi:idref="to"/>
              <informationTarget xmi:idref="from"/><conveyed xmi:idref="fluid"/><realizingConnector xmi:idref="connector"/></packagedElement><filePart>
            """).replace("<linkConveyedAID xmi:idref=\"label\"/>","""
            <linkConveyedAID xmi:idref="label"/><linkConveyedBID xmi:idref="return-label"/>
            <connectorEndAID xmi:idref="cea"/><connectorEndBID xmi:idref="ceb"/>
            <compartment compartmentID="CONVEYED_INFORMATION_B" xmi:value="fluid"/>
            """).replace("<mdOwnedViews><mdElement xmi:id=\"label\"", """
            <mdOwnedViews><mdElement xmi:id="cea" elementClass="ConnectorEnd"><elementID xmi:idref="end-to"/></mdElement>
            <mdElement xmi:id="ceb" elementClass="ConnectorEnd"><elementID xmi:idref="end-from"/></mdElement>
            <mdElement xmi:id="return-label" elementClass="TextBox"><geometry>80,20,40,24</geometry><text>Return Water</text></mdElement><mdElement xmi:id="label"
            """);
        JsonNode twoWay=mapper.readTree("{\"views\":[{\"id\":\"cv\",\"modelElementId\":\"diagram-link:cv\"}],\"elements\":[],\"relations\":[]}");
        ModelPresentationReader.enrich(twoWay,duplex.getBytes(StandardCharsets.UTF_8),mapper);
        JsonNode arrows=mapper.readTree(twoWay.path("views").get(0).path("style").path("mdItemFlowArrows").asText());
        assertEquals(2,arrows.size());
        for(JsonNode arrow:arrows) assertEquals(arrow.path("bounds").asText().contains("-17"),arrow.path("towardFirst").asBoolean());
    }

    @Test
    void noteAnchorEndsKeepExactShapeViewsInScopeAndNeverTouchSemantics() throws Exception {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/XMI"><filePart><mdOwnedViews>
              <mdElement xmi:id="shapeA" elementClass="DiagramShape"><elementID xmi:idref="diagRef"/>
                <geometry>10,10,100,45</geometry><diagramOverviewScale xmi:value="1.0"/></mdElement>
              <mdElement xmi:id="shapeB" elementClass="DiagramShape"><elementID xmi:idref="diagRef"/>
                <geometry>200,10,100,45</geometry></mdElement>
              <mdElement xmi:id="overview" elementClass="DiagramShape"><elementID xmi:idref="diagRef"/>
                <geometry>400,10,100,45</geometry><compartment compartmentID="DIAGRAM_OVERVIEW" xmi:value="innerView"/>
                <properties><mdElement elementClass="BooleanProperty"><propertyID>SHOW_DIAGRAM_OVERVIEW_CONTENT</propertyID>
                  <value xmi:value="true"/></mdElement></properties></mdElement>
              <mdElement xmi:id="weird-01" elementClass="DiagramShape"><elementID xmi:idref="diagRef"/>
                <geometry>600,10,100,45</geometry></mdElement>
              <mdElement xmi:id="noteView" elementClass="Note"><elementID xmi:idref="commentSem"/>
                <geometry>0,100,50,30</geometry><text>note text</text></mdElement>
              <mdElement xmi:id="otherView" elementClass="Class"><elementID xmi:idref="classSem"/>
                <geometry>500,100,80,40</geometry></mdElement>
              <mdElement xmi:id="anchorFull" elementClass="NoteAnchor"><geometry>110,30;60,30;</geometry>
                <linkFirstEndID xmi:idref="shapeA"/><linkSecondEndID xmi:idref="noteView"/></mdElement>
              <mdElement xmi:id="anchorArbitrary" elementClass="NoteAnchor"><geometry>110,60;60,60;</geometry>
                <linkFirstEndID xmi:idref="shapeB"/><linkSecondEndID xmi:idref="noSuchView"/></mdElement>
              <mdElement xmi:id="anchorSameSem" elementClass="NoteAnchor"><geometry>210,30;260,30;</geometry>
                <linkFirstEndID xmi:idref="shapeB"/><linkSecondEndID xmi:idref="shapeA"/></mdElement>
              <mdElement xmi:id="anchorOverview" elementClass="NoteAnchor"><geometry>410,30;460,30;</geometry>
                <linkFirstEndID xmi:idref="overview"/><linkSecondEndID xmi:idref="otherView"/></mdElement>
              <mdElement xmi:id="anchorWeird" elementClass="NoteAnchor"><geometry>610,30;660,30;</geometry>
                <linkFirstEndID xmi:idref="weird-01"/><linkSecondEndID xmi:idref="no.such#id"/></mdElement>
              <mdElement xmi:id="anchorMissing" elementClass="NoteAnchor"><geometry>510,30;560,30;</geometry>
                <linkFirstEndID xmi:idref="shapeA"/></mdElement>
              <mdElement xmi:id="anchorNone" elementClass="NoteAnchor"><geometry>510,60;560,60;</geometry>
                <linkFirstEndID xmi:idref="bogus1"/><linkSecondEndID xmi:idref="bogus2"/></mdElement>
              <mdElement xmi:id="anchorCross" elementClass="NoteAnchor"><geometry>510,90;560,90;</geometry>
                <linkFirstEndID xmi:idref="crossShape"/><linkSecondEndID xmi:idref="shapeA"/></mdElement>
            </mdOwnedViews></filePart>
            <filePart><mdOwnedViews>
              <mdElement xmi:id="crossShape" elementClass="DiagramShape"><elementID xmi:idref="diagRef"/>
                <geometry>900,10,100,45</geometry></mdElement>
              <mdElement xmi:id="crossAnchor" elementClass="NoteAnchor"><geometry>910,30;960,30;</geometry>
                <linkFirstEndID xmi:idref="crossShape"/><linkSecondEndID xmi:idref="shapeA"/></mdElement>
            </mdOwnedViews></filePart></xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[{"id":"diagRef"},{"id":"commentSem"},{"id":"classSem"}],"relations":[],"diagrams":[{"id":"d1"}],"views":[
              {"id":"shapeA","modelElementId":"diagRef","diagramId":"d1","kind":"DiagramShape","bounds":"10,10,100,45","style":{"keep":"yes"}},
              {"id":"shapeB","modelElementId":"diagRef","diagramId":"d1","kind":"DiagramShape","bounds":"200,10,100,45"},
              {"id":"overview","modelElementId":"diagRef","diagramId":"d1","kind":"DiagramShape","bounds":"400,10,100,45"},
              {"id":"weird-01","modelElementId":"diagRef","diagramId":"d1","kind":"DiagramShape","bounds":"600,10,100,45"},
              {"id":"noteView","modelElementId":"commentSem","diagramId":"d1","kind":"Note","bounds":"0,100,50,30"},
              {"id":"otherView","modelElementId":"classSem","diagramId":"d1","kind":"Class","bounds":"500,100,80,40"},
              {"id":"anchorFull","modelElementId":"diagram-link:anchorFull","diagramId":"d1","kind":"NoteAnchor","bounds":"110,30;60,30;","style":{"keepAnchor":"yes"}},
              {"id":"anchorArbitrary","modelElementId":"diagram-link:anchorArbitrary","diagramId":"d1","kind":"NoteAnchor","bounds":"110,60;60,60;"},
              {"id":"anchorSameSem","modelElementId":"diagram-link:anchorSameSem","diagramId":"d1","kind":"NoteAnchor","bounds":"210,30;260,30;"},
              {"id":"anchorOverview","modelElementId":"diagram-link:anchorOverview","diagramId":"d1","kind":"NoteAnchor","bounds":"410,30;460,30;"},
              {"id":"anchorWeird","modelElementId":"diagram-link:anchorWeird","diagramId":"d1","kind":"NoteAnchor","bounds":"610,30;660,30;"},
              {"id":"anchorMissing","modelElementId":"diagram-link:anchorMissing","diagramId":"d1","kind":"NoteAnchor","bounds":"510,30;560,30;"},
              {"id":"anchorNone","modelElementId":"diagram-link:anchorNone","diagramId":"d1","kind":"NoteAnchor","bounds":"510,60;560,60;"},
              {"id":"anchorCross","modelElementId":"diagram-link:anchorCross","diagramId":"d1","kind":"NoteAnchor","bounds":"510,90;560,90;"},
              {"id":"crossShape","modelElementId":"diagRef","diagramId":"d2","kind":"DiagramShape","bounds":"900,10,100,45"},
              {"id":"crossAnchor","modelElementId":"diagram-link:crossAnchor","diagramId":"d2","kind":"NoteAnchor","bounds":"910,30;960,30;"}
            ]}
            """);
        String elements = model.path("elements").toString(), relations = model.path("relations").toString(), diagrams = model.path("diagrams").toString();
        var bounds = new java.util.LinkedHashMap<String, String>();
        for (JsonNode view : model.path("views")) bounds.put(view.path("id").asText(), view.path("bounds").asText());
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        java.util.function.Function<String, JsonNode> view = id -> {
            for (JsonNode candidate : model.path("views")) if (id.equals(candidate.path("id").asText())) return candidate;
            throw new AssertionError("missing view " + id);
        };
        assertEquals("[\"shapeA\",\"\"]", view.apply("anchorFull").path("style").path("mdNoteAnchorEnds").asText());
        assertEquals("[\"shapeB\",\"\"]", view.apply("anchorArbitrary").path("style").path("mdNoteAnchorEnds").asText());
        assertEquals("[\"shapeB\",\"shapeA\"]", view.apply("anchorSameSem").path("style").path("mdNoteAnchorEnds").asText());
        assertEquals("[\"overview\",\"\"]", view.apply("anchorOverview").path("style").path("mdNoteAnchorEnds").asText());
        assertEquals("[\"weird-01\",\"\"]", view.apply("anchorWeird").path("style").path("mdNoteAnchorEnds").asText());
        assertEquals("[\"shapeA\",\"\"]", view.apply("anchorMissing").path("style").path("mdNoteAnchorEnds").asText());
        assertEquals("[\"\",\"shapeA\"]", view.apply("anchorCross").path("style").path("mdNoteAnchorEnds").asText());
        assertEquals("[\"crossShape\",\"\"]", view.apply("crossAnchor").path("style").path("mdNoteAnchorEnds").asText());
        assertFalse(view.apply("anchorNone").path("style").has("mdNoteAnchorEnds"));
        assertTrue(view.apply("overview").path("style").has("mdDiagramOverview"));
        assertEquals(elements, model.path("elements").toString());
        assertEquals(relations, model.path("relations").toString());
        assertEquals(diagrams, model.path("diagrams").toString());
        for (var entry : bounds.entrySet()) assertEquals(entry.getValue(), view.apply(entry.getKey()).path("bounds").asText());
        assertEquals("yes", view.apply("shapeA").path("style").path("keep").asText());
        assertEquals("yes", view.apply("anchorFull").path("style").path("keepAnchor").asText());
        assertEquals("note text", view.apply("noteView").path("style").path("mdSourceText").asText());
    }

    @Test
    void borderMarginInheritsWithLocalOverrideAndUsesExactOwnedPortViewIds() {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/XMI"><filePart>
              <mdElement elementClass="PropertyManager"><propertyManagerID>base</propertyManagerID>
                <mdElement elementClass="ChoiceProperty"><propertyID>BORDER_ELEMENT_MARGIN</propertyID>
                  <value>BORDER_ELEMENT_MARGIN_ALL</value></mdElement>
              </mdElement>
              <mdElement xmi:id="local" elementClass="Part"><elementID xmi:idref="p"/>
                <geometry>100,100,200,100</geometry><symbolStyleID>base</symbolStyleID><properties>
                  <mdElement elementClass="ChoiceProperty"><propertyID>BORDER_ELEMENT_MARGIN</propertyID>
                    <value>BORDER_ELEMENT_MARGIN_TOP</value></mdElement></properties>
                <mdOwnedViews><mdElement xmi:id="port-view" elementClass="Port"><elementID xmi:idref="port"/>
                  <geometry>180,100,12,12</geometry></mdElement>
                  <mdElement xmi:id="label" elementClass="TextBox"><geometry>180,80,50,12</geometry></mdElement>
                </mdOwnedViews>
              </mdElement>
              <mdElement xmi:id="inherited" elementClass="Part"><elementID xmi:idref="p"/>
                <geometry>400,100,200,100</geometry><symbolStyleID>base</symbolStyleID></mdElement>
            </filePart></xmi:XMI>
            """;
        JsonNode model=mapper.readTree("""
            {"elements":[{"id":"p"}],"relations":[],"views":[
              {"id":"local","modelElementId":"p","bounds":"100,100,200,100"},
              {"id":"inherited","modelElementId":"p","bounds":"400,100,200,100"}]}
            """);
        String elements=model.path("elements").toString(), relations=model.path("relations").toString();
        ModelPresentationReader.enrich(model,xml.getBytes(StandardCharsets.UTF_8),mapper);
        JsonNode local=model.path("views").get(0).path("style"), inherited=model.path("views").get(1).path("style");
        assertEquals("BORDER_ELEMENT_MARGIN_TOP",mapper.readTree(local.path("mdDisplayProperties").asText()).path("BORDER_ELEMENT_MARGIN").asText());
        assertEquals("BORDER_ELEMENT_MARGIN_ALL",mapper.readTree(inherited.path("mdDisplayProperties").asText()).path("BORDER_ELEMENT_MARGIN").asText());
        assertEquals("[\"port-view\"]",local.path("mdBorderPortIds").asText());
        assertEquals("[]",inherited.path("mdBorderPortIds").asText());
        assertEquals("100,100,200,100",model.path("views").get(0).path("bounds").asText());
        assertEquals(elements,model.path("elements").toString());
        assertEquals(relations,model.path("relations").toString());
    }

    @Test
    void externalLibraryDisplayNamesAreScopedToTheExactViewIncludingLegacySpaceTokens() {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/XMI"><filePart><mdOwnedViews>
              <mdElement xmi:id="celsius" elementClass="DataType"><elementID href="SI ValueType Library.mdzip#c">
                <xmi:Extension><referenceExtension referentPath="SI ValueType Library::˚C"/></xmi:Extension>
              </elementID><geometry>0,0,100,50</geometry></mdElement>
              <mdElement xmi:id="pressure" elementClass="DataType"><elementID href="SI ValueType Library.mdzip#p">
                <xmi:Extension><referenceExtension referentPath="SI ValueType Library::Pa"/></xmi:Extension>
              </elementID><geometry>110,0,100,50</geometry></mdElement>
            </mdOwnedViews></filePart></xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[],"relations":[],"views":[
              {"id":"celsius","modelElementId":"SI","modelElementScope":"external","bounds":"0,0,100,50"},
              {"id":"pressure","modelElementId":"SI","modelElementScope":"external","bounds":"110,0,100,50"},
              {"id":"pressure","modelElementId":"unrelated","modelElementScope":"external","bounds":"110,0,100,50"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        assertEquals("˚C", model.path("views").get(0).path("style").path("mdReferenceName").asText());
        assertEquals("Pa", model.path("views").get(1).path("style").path("mdReferenceName").asText());
        assertFalse(model.path("views").get(2).has("style"));
        assertEquals("SI", model.path("views").get(0).path("modelElementId").asText());
        assertEquals(0, model.path("elements").size());
    }

    @Test
    void portLabelsKeepSourceTextAndBoundsAndExcludeHiddenDirectionLabels() {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/XMI" xmlns:sysml="http://www.omg.org/spec/SysML/20181001/SysML"><filePart><mdOwnedViews>
              <mdElement xmi:id="port-view" elementClass="Port"><elementID xmi:idref="port"/>
                <geometry>255,274,15,15</geometry><mdOwnedViews>
                  <mdElement elementClass="TextBox"><geometry>266,309,99,12</geometry><text>high pressure : Fluid</text></mdElement>
                  <mdElement elementClass="TextBox"><visible xmi:value="false"/><geometry>0,0,70,13</geometry><text>{direction = out}</text></mdElement>
                  <mdElement elementClass="TextBoxWithIcon"><geometry>266,296,56,12</geometry><text>«FlowPort»</text></mdElement>
                </mdOwnedViews></mdElement>
              <mdElement xmi:id="hidden-view" elementClass="Port"><elementID xmi:idref="hidden"/>
                <geometry>0,0,15,15</geometry><mdOwnedViews>
                  <mdElement elementClass="TextBox"><visible xmi:value="false"/><geometry>0,20,40,12</geometry><text>hidden name</text></mdElement>
                </mdOwnedViews></mdElement>
            </mdOwnedViews></filePart>
            <sysml:FlowPort xmi:id="fp-port" base_Port="port" direction="out"/>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[],"views":[{"id":"port-view","modelElementId":"port"},{"id":"hidden-view","modelElementId":"hidden"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        JsonNode style = model.path("views").get(0).path("style");
        JsonNode labels = mapper.readTree(style.path("mdSourceLabels").asText());
        assertEquals(2, labels.size());
        assertEquals("high pressure : Fluid", labels.get(0).path("text").asText());
        assertEquals("266,309,99,12", labels.get(0).path("bounds").asText());
        assertEquals("«FlowPort»", labels.get(1).path("text").asText());
        assertEquals("out", style.path("mdFlowPortDirection").asText());
        assertEquals("true", style.path("mdFlowPortDirectionVisible").asText());
        assertEquals("255,274,15,15", style.path("mdSourceBounds").asText());
        assertEquals("[]", model.path("views").get(1).path("style").path("mdSourceLabels").asText());
    }

    @Test
    void realDistillerPresentationWhenSupplied() throws Exception {
        String fixture = System.getProperty("presentation.distiller.fixture");
        String source = System.getProperty("presentation.distiller.source");
        assumeTrue(fixture != null && source != null);
        JsonNode model = mapper.readTree(Files.readAllBytes(Path.of(fixture)));
        String semantics = model.path("elements").toString() + model.path("relations");
        var originalViews = new java.util.LinkedHashMap<String, String>();
        for (JsonNode view : model.path("views")) {
            var copy = view.deepCopy(); ((tools.jackson.databind.node.ObjectNode) copy).remove("style");
            originalViews.put(view.path("id").asText(), copy.toString());
        }
        ModelPresentationReader.enrich(model, Files.readAllBytes(Path.of(source)), mapper);
        int names = 0, ports = 0;
        for (JsonNode view : model.path("views")) {
            var copy = view.deepCopy(); ((tools.jackson.databind.node.ObjectNode) copy).remove("style");
            assertEquals(originalViews.get(view.path("id").asText()), copy.toString());
            if ("_12_1_32d0110_1176297301484_19136_1743".equals(view.path("diagramId").asText()) &&
                view.path("style").has("mdReferenceName")) names++;
            if ("_15_1_32d0110_1215913933531_806890_24426".equals(view.path("diagramId").asText()) &&
                "Port".equals(view.path("kind").asText())) {
                assertTrue(view.path("style").has("mdSourceLabels"));
                assertFalse(view.path("style").path("mdSourceLabels").asText().contains("direction"));
                ports++;
            }
        }
        assertEquals(3, names); assertEquals(22, ports);
        assertEquals(semantics, model.path("elements").toString() + model.path("relations"));
        String output = System.getProperty("presentation.distiller.output");
        if (output != null) Files.writeString(Path.of(output), mapper.writeValueAsString(model));
    }

    @Test
    void profileNotationUsesSourceReferencesWithoutAddingExternalSemanticElements() throws Exception {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/XMI" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
              <packagedElement xmi:id="custom" xmi:type="uml:Stereotype" name="Custom">
                <ownedAttribute name="base_Property" association="extension"/>
              </packagedElement>
              <filePart name="library"><packagedElement xmi:id="external" xsi:type="uml:Stereotype" name="ExternalBase">
                <ownedAttribute name="base_Class" association="external-extension"/>
              </packagedElement></filePart>
              <filePart name="diagram"><mdOwnedViews>
                <mdElement xmi:id="custom-view" elementClass="Stereotype"><elementID xmi:idref="custom"/><geometry>0,100,80,48</geometry></mdElement>
                <mdElement xmi:id="base-view" elementClass="Stereotype"><elementID href="library#external"><xmi:Extension><referenceExtension referentPath="Library::ExternalBase" referentType="Stereotype"/></xmi:Extension></elementID><geometry>100,0,100,48</geometry></mdElement>
                <mdElement xmi:id="tree" elementClass="Tree"><baseShape xmi:idref="base-view"/>
                  <verticalBarX xmi:value="50"/><verticalBarY xmi:value="48"/>
                  <horizontalBarLeft xmi:value="40"/><horizontalBarRight xmi:value="240"/><horizontalBarY xmi:value="80"/>
                </mdElement>
                <mdElement xmi:id="edge-view" elementClass="Generalization"><elementID xmi:idref="edge"/><geometry>40,80;40,100;</geometry><treeID xmi:idref="tree"/></mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[{"id":"custom","metaClass":"uml:Stereotype","name":"Custom"}],"relations":[{"id":"edge"}],"views":[
              {"id":"custom-view","modelElementId":"custom","bounds":"0,100,80,48"},
              {"id":"base-view","modelElementId":"external","bounds":"100,0,100,48"},
              {"id":"edge-view","modelElementId":"diagram-link:edge-view","bounds":"40,80;40,100;"}]}
            """);
        String elements = model.path("elements").toString(), relations = model.path("relations").toString();
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        assertEquals("Property", model.path("views").get(0).path("style").path("mdStereotypeBases").asText());
        assertEquals("ExternalBase", model.path("views").get(1).path("style").path("mdStereotypeName").asText());
        assertEquals("Class", model.path("views").get(1).path("style").path("mdStereotypeBases").asText());
        JsonNode tree = mapper.readTree(model.path("views").get(2).path("style").path("mdGeneralizationTree").asText());
        assertEquals("base-view", tree.path("baseViewId").asText());
        assertEquals("80", tree.path("horizontalBarY").asText());
        assertEquals("40,80;40,100;", model.path("views").get(2).path("bounds").asText());
        assertEquals(elements, model.path("elements").toString());
        assertEquals(relations, model.path("relations").toString());
    }

    @Test
    void realProfileNotationWhenSupplied() throws Exception {
        String fixture = System.getProperty("presentation.profile.fixture");
        String source = System.getProperty("presentation.profile.source");
        assumeTrue(fixture != null && source != null);
        JsonNode model = mapper.readTree(Files.readAllBytes(Path.of(fixture)));
        String semantics = model.path("elements").toString() + model.path("relations");
        var bounds = new java.util.LinkedHashMap<String, String>();
        for (JsonNode view : model.path("views")) bounds.put(view.path("id").asText(), view.path("bounds").asText());
        ModelPresentationReader.enrich(model, ModelSourceConverter.toParserPayload(Files.readAllBytes(Path.of(source)), source), mapper);
        int stereotypes = 0, trees = 0;
        for (JsonNode view : model.path("views")) {
            assertEquals(bounds.get(view.path("id").asText()), view.path("bounds").asText());
            if ("_2026x_4680178_1784721193932_824095_2903".equals(view.path("diagramId").asText())) {
                if ("Stereotype".equals(view.path("kind").asText())) {
                    assertFalse(view.path("style").path("mdStereotypeName").asText().isEmpty());
                    assertEquals("Property", view.path("style").path("mdStereotypeBases").asText());
                    stereotypes++;
                }
                if (view.path("style").has("mdGeneralizationTree")) trees++;
            }
        }
        assertEquals(4, stereotypes);
        assertEquals(3, trees);
        assertEquals(semantics, model.path("elements").toString() + model.path("relations"));
        String output = System.getProperty("presentation.profile.output");
        if (output != null) Files.writeString(Path.of(output), mapper.writeValueAsString(model));
    }

    @Test
    void hiddenSubtreesAndExactAssociationRolesRemainPresentationOnly() {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001">
              <packagedElement xmi:id="association" xmi:type="uml:Association">
                <memberEnd xmi:idref="part"/><memberEnd xmi:idref="whole"/>
                <navigableOwnedEnd xmi:idref="part"/><navigableOwnedEnd xmi:idref="whole"/>
                <ownedEnd xmi:id="part" type="child" name="a6" aggregation="composite" visibility="private"/>
                <ownedEnd xmi:id="whole" type="parent" visibility="private"/>
              </packagedElement>
              <filePart><mdOwnedViews>
                <mdElement xmi:id="hidden" elementClass="Part"><elementID xmi:idref="part"/>
                  <visible xmi:value="false"/><geometry>1,2,30,40</geometry>
                  <mdOwnedViews><mdElement xmi:id="label" elementClass="TextBox"><elementID xmi:idref="part"/>
                    <visible xmi:value="true"/><text>-a6</text><geometry>2,3,20,10</geometry>
                  </mdElement></mdOwnedViews>
                </mdElement>
                <mdElement xmi:id="shown" elementClass="Part"><elementID xmi:idref="part"/>
                  <visible xmi:value="true"/><geometry>50,2,30,40</geometry></mdElement>
                <mdElement xmi:id="edge" elementClass="Association"><elementID xmi:idref="association"/>
                  <geometry>100,100;100,20;</geometry><mdOwnedViews>
                    <mdElement elementClass="Role"><elementID xmi:idref="part"/><geometry>95,90,10,10</geometry></mdElement>
                    <mdElement elementClass="Role"><elementID xmi:idref="whole"/><geometry>95,20,10,10</geometry></mdElement>
                  </mdOwnedViews>
                </mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[{"id":"part","attributes":{"type":"child"}}],"relations":[{"id":"diagram-link:edge"}],"views":[
              {"id":"hidden","modelElementId":"part","bounds":"1,2,30,40"},
              {"id":"label","modelElementId":"part","bounds":"2,3,20,10"},
              {"id":"shown","modelElementId":"part","bounds":"50,2,30,40"},
              {"id":"edge","modelElementId":"diagram-link:edge","bounds":"100,100;100,20;"},
              {"id":"edge","modelElementId":"unrelated","bounds":"100,100;100,20;"}]}
            """);
        String elements = model.path("elements").toString(), relations = model.path("relations").toString();
        ModelPresentationReader.enrich(model,xml.getBytes(StandardCharsets.UTF_8),mapper);
        assertEquals("false",model.path("views").get(0).path("style").path("mdVisible").asText());
        assertEquals("false",model.path("views").get(1).path("style").path("mdVisible").asText());
        assertEquals("-a6",model.path("views").get(1).path("style").path("mdSourceText").asText());
        assertEquals("true",model.path("views").get(2).path("style").path("mdVisible").asText());
        JsonNode style = model.path("views").get(3).path("style");
        assertEquals("association",style.path("mdSemanticId").asText());
        JsonNode ends = mapper.readTree(style.path("mdAssociationEnds").asText());
        assertEquals(2,ends.size());
        assertEquals("child",ends.get(0).path("type").asText());
        assertEquals("start",ends.get(0).path("at").asText());
        assertEquals("composite",ends.get(0).path("aggregation").asText());
        assertEquals("end",ends.get(1).path("at").asText());
        assertEquals("true",ends.get(1).path("navigable").asText());
        assertTrue(model.path("views").get(4).path("style").isMissingNode());
        assertEquals(elements,model.path("elements").toString());
        assertEquals(relations,model.path("relations").toString());
    }

    @Test
    void sourceInheritanceLocalOverridesAndConstraintBodiesArePresentationOnly() {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001">
              <packagedElement xmi:id="block"><ownedRule xmi:id="rule"><specification>
                <body>c in.temp&lt;=60</body></specification></ownedRule></packagedElement>
              <filePart name="first"><mdOwnedViews>
                <mdElement xmi:id="v1" elementClass="Class"><elementID xmi:idref="block"/>
                  <geometry>10,20,250,108</geometry><symbolStyleID>block-style</symbolStyleID></mdElement>
                <mdElement xmi:id="v2" elementClass="Class"><elementID xmi:idref="block"/>
                  <geometry>300,20,250,108</geometry><symbolStyleID>block-style</symbolStyleID><properties>
                    <mdElement elementClass="BooleanProperty"><propertyID>SUPPRESS_CLASS_PORTS</propertyID></mdElement>
                  </properties></mdElement>
                <mdElement><propertyManagerID>base</propertyManagerID>
                  <mdElement elementClass="BooleanProperty"><propertyID>SUPPRESS_CLASS_PORTS</propertyID><value xmi:value="true"/></mdElement>
                </mdElement>
                <mdElement><propertyManagerID>block-style</propertyManagerID><parentPropertyManager>base</parentPropertyManager>
                  <mdElement elementClass="BooleanProperty"><propertyID>SUPPRESS_CONSTRAINTS_COMPARTMENT</propertyID></mdElement>
                </mdElement>
              </mdOwnedViews></filePart>
              <filePart name="second"><mdOwnedViews>
                <mdElement xmi:id="v3" elementClass="Class"><elementID xmi:idref="block"/>
                  <geometry>10,20,250,108</geometry><symbolStyleID>block-style</symbolStyleID></mdElement>
                <mdElement><propertyManagerID>block-style</propertyManagerID>
                  <mdElement elementClass="BooleanProperty"><propertyID>SUPPRESS_CLASS_PORTS</propertyID></mdElement>
                </mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[{"id":"block"}],"relations":[],"diagrams":[],"views":[
            {"id":"v1","modelElementId":"block","bounds":"10,20,250,108","style":{"original":"yes"}},
            {"id":"v2","modelElementId":"block","bounds":"300,20,250,108","style":{}},
            {"id":"v3","modelElementId":"block","bounds":"10,20,250,108","style":{}}]}
            """);
        String semantics = model.path("elements").toString();
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        JsonNode first = model.path("views").get(0);
        assertEquals("true", properties(first).path("SUPPRESS_CLASS_PORTS").asText());
        assertEquals("false", properties(first).path("SUPPRESS_CONSTRAINTS_COMPARTMENT").asText());
        // v2 lists the switch without a value: on a symbol that turns the switch off for this symbol.
        assertEquals("false", properties(model.path("views").get(1)).path("SUPPRESS_CLASS_PORTS").asText());
        // v3 resolves the same style id from the second file part, where nothing above sets the switch.
        assertEquals("false", properties(model.path("views").get(2)).path("SUPPRESS_CLASS_PORTS").asText());
        assertEquals("{c in.temp<=60}", mapper.readTree(first.path("style").path("mdConstraintRows").asText()).get(0).asText());
        assertEquals("yes", first.path("style").path("original").asText());
        assertEquals("10,20,250,108", first.path("bounds").asText());
        assertEquals(semantics, model.path("elements").toString());
    }

    @Test
    void requirementAndNavigationLabelsAreAttachedOnlyToTheirSourceViews() throws Exception {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001"
                     xmlns:sysml="http://www.omg.org/spec/SysML/20181001/SysML"
                     xmlns:Navigation="http://www.magicdraw.com/schemas/Navigation.xmi"
                     xmlns:MagicDraw_Profile="http://www.omg.org/spec/UML/20131001/MagicDrawProfile">
              <sysml:Requirement xmi:id="req-tag" base_Class="req" Id="R1.0" Text="The system shall retain the full source requirement text."/>
              <Navigation:Next xmi:id="next-tag" base_Element="next"/>
              <MagicDraw_Profile:HyperlinkOwner base_Element="next" hyperlinkModelActive="target-diagram"/>
              <filePart><mdOwnedViews>
                <mdElement xmi:id="req-view" elementClass="Class"><elementID xmi:idref="req"/><geometry>1,2,100,60</geometry></mdElement>
                <mdElement xmi:id="next-view" elementClass="Comment"><elementID xmi:idref="next"/><geometry>110,2,40,50</geometry></mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[{"id":"req","metaClass":"uml:Class","stereotypes":["Requirement"],"attributes":{"name":"Req"}},
             {"id":"next","metaClass":"uml:Comment","attributes":{"xmi:id":"next"}}],
             "relations":[],"diagrams":[{"id":"target-diagram","type":"Requirement Diagram"}],"views":[
             {"id":"req-view","diagramId":"d","modelElementId":"req","bounds":"1,2,100,60"},
             {"id":"next-view","diagramId":"d","modelElementId":"next","bounds":"110,2,40,50"}]}
            """
        );
        String semantics = model.path("elements").toString();
        var bounds = model.path("views").get(0).path("bounds").asText();

        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);

        JsonNode requirementStyle = model.path("views").get(0).path("style");
        assertEquals("R1.0", requirementStyle.path("mdRequirementId").asText());
        assertEquals("The system shall retain the full source requirement text.", requirementStyle.path("mdRequirementText").asText());
        JsonNode navigationStyle = model.path("views").get(1).path("style");
        assertEquals("Next", navigationStyle.path("mdNavigationDirection").asText());
        assertEquals("target-diagram", navigationStyle.path("mdHyperlinkDiagramId").asText());
        assertEquals(semantics, model.path("elements").toString());
        assertEquals(bounds, model.path("views").get(0).path("bounds").asText());
    }

    @Test
    void valueCompartmentClassificationIncludesExternalTypesWithoutChangingSemantics() {
        JsonNode model = mapper.readTree("""
            {"elements":[{"id":"block","stereotypes":["Block"]},
             {"id":"datatype","metaClass":"uml:DataType"},
             {"id":"class","metaClass":"uml:Class"}],"views":[
             {"id":"view","modelElementId":"block","bounds":"1,2,300,200","style":{}}]}
            """);
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001">
              <packagedElement xmi:id="block">
                <ownedAttribute xmi:id="local" type="datatype"/>
                <ownedAttribute xmi:id="external"><type href="SI.mdzip#temperature">
                  <xmi:Extension><referenceExtension referentType="DataType" referentPath="SI::C"/></xmi:Extension>
                </type></ownedAttribute>
                <ownedAttribute xmi:id="ordinary" type="class"/>
                <ownedAttribute xmi:id="unknown"/>
                <ownedAttribute xmi:id="composite-part" aggregation="composite"/>
                <ownedAttribute xmi:id="tagged-part"/>
                <ownedAttribute xmi:id="tagged-reference" type="datatype"/>
              </packagedElement>
              <profile:PartProperty xmlns:profile="urn:sysml" base_Property="tagged-part"/>
              <profile:ReferenceProperty xmlns:profile="urn:sysml" base_Property="tagged-reference"/>
              <filePart><mdOwnedViews><mdElement xmi:id="view" elementClass="Class">
                <elementID xmi:idref="block"/><geometry>1,2,300,200</geometry><properties>
                  <mdElement elementClass="BooleanProperty"><propertyID>SUPPRESS_VALUES_COMPARTMENT</propertyID><value xmi:value="true"/></mdElement>
                  <mdElement elementClass="BooleanProperty"><propertyID>SUPPRESS_REFERENCES_COMPARTMENT</propertyID><value xmi:value="false"/></mdElement>
                </properties>
              </mdElement></mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        String semantics = model.path("elements").toString();
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        JsonNode view = model.path("views").get(0);
        assertEquals("[\"local\",\"external\"]", view.path("style").path("mdValuePropertyIds").asText());
        assertEquals("[\"composite-part\",\"tagged-part\"]", view.path("style").path("mdPartPropertyIds").asText());
        assertEquals("[\"tagged-reference\"]", view.path("style").path("mdReferencePropertyIds").asText());
        assertEquals("true", properties(view).path("SUPPRESS_VALUES_COMPARTMENT").asText());
        assertEquals("false", properties(view).path("SUPPRESS_REFERENCES_COMPARTMENT").asText());
        assertEquals(semantics, model.path("elements").toString());
        assertEquals("1,2,300,200", view.path("bounds").asText());
    }

    @Test
    void rejectsExternalEntitiesWithoutFailingTheImport() {
        JsonNode model = mapper.readTree("{\"views\":[{\"id\":\"v\",\"style\":{}}]}");
        String before = model.toString();
        assertDoesNotThrow(() -> ModelPresentationReader.enrich(model,
            "<!DOCTYPE x [<!ENTITY ext SYSTEM 'file:///not-readable'>]><x>&ext;</x>".getBytes(StandardCharsets.UTF_8), mapper));
        assertEquals(before, model.toString());
    }

    @Test
    void readsFlowPortDirectionFromHiddenSourceLabelAsPresentationMetadata() throws Exception {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001" xmlns:sysml="http://www.omg.org/spec/SysML/20181001/SysML">
              <filePart><mdOwnedViews>
                <mdElement xmi:id="in-view" elementClass="Port"><elementID xmi:idref="in-port"/>
                  <geometry>0,0,15,15</geometry><symbolStyleID>port-style</symbolStyleID>
                  <mdOwnedViews><mdElement elementClass="TextBox"><visible xmi:value="false"/>
                    <text>&lt;html&gt;&lt;body&gt;{direction&amp;nbsp;=&amp;nbsp;in}&lt;/body&gt;&lt;/html&gt;</text>
                    <geometry>0,0,70,13</geometry></mdElement></mdOwnedViews></mdElement>
                <mdElement xmi:id="out-view" elementClass="Port"><elementID xmi:idref="out-port"/>
                  <geometry>20,0,15,15</geometry><symbolStyleID>port-style</symbolStyleID>
                  <mdOwnedViews><mdElement elementClass="TextBox"><visible xmi:value="false"/>
                    <text>{direction = out}</text><geometry>20,0,70,13</geometry></mdElement></mdOwnedViews></mdElement>
                <mdElement><propertyManagerID>port-style</propertyManagerID>
                  <mdElement elementClass="BooleanProperty"><propertyID>SHOW_PORT_DIRECTION</propertyID><value xmi:value="true"/></mdElement>
                </mdElement>
              </mdOwnedViews></filePart>
              <sysml:FlowPort xmi:id="fp-in" base_Port="in-port" direction="in"/>
              <sysml:FlowPort xmi:id="fp-out" base_Port="out-port" direction="out"/>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[],"relations":[],"diagrams":[],"views":[
              {"id":"in-view","diagramId":"d","modelElementId":"in-port","bounds":"0,0,15,15","style":{}},
              {"id":"out-view","diagramId":"d","modelElementId":"out-port","bounds":"20,0,15,15","style":{}}]}
            """);
        String semanticBefore = model.path("elements").toString();
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        assertEquals("in", model.path("views").get(0).path("style").path("mdFlowPortDirection").asText());
        assertEquals("out", model.path("views").get(1).path("style").path("mdFlowPortDirection").asText());
        assertEquals("true", model.path("views").get(0).path("style").path("mdFlowPortDirectionVisible").asText());
        assertEquals("true", model.path("views").get(1).path("style").path("mdFlowPortDirectionVisible").asText());
        assertEquals("true", properties(model.path("views").get(0)).path("SHOW_PORT_DIRECTION").asText());
        assertEquals(semanticBefore, model.path("elements").toString());
        assertEquals("0,0,15,15", model.path("views").get(0).path("bounds").asText());
    }

    @Test
    void onlySysmlFlowPortsGetADirectionChevronWhenTheSameTagComesFromAnotherProfile() throws Exception {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001"
                     xmlns:sysml="http://www.omg.org/spec/SysML/20181001/SysML"
                     xmlns:gcm="http://www.magicdraw.com/schemas/GCM.xmi">
              <filePart><mdOwnedViews>
                <mdElement xmi:id="gcm-view" elementClass="Port"><elementID xmi:idref="gcm-port"/>
                  <geometry>0,0,15,15</geometry><symbolStyleID>port-style</symbolStyleID>
                  <mdOwnedViews><mdElement elementClass="TextBox"><visible xmi:value="false"/>
                    <text>{direction = in}</text><geometry>0,0,70,13</geometry></mdElement></mdOwnedViews></mdElement>
                <mdElement xmi:id="plain-view" elementClass="Port"><elementID xmi:idref="plain-port"/>
                  <geometry>20,0,15,15</geometry><symbolStyleID>port-style</symbolStyleID>
                  <mdOwnedViews><mdElement elementClass="TextBox"><visible xmi:value="false"/>
                    <text>{direction = out}</text><geometry>20,0,70,13</geometry></mdElement></mdOwnedViews></mdElement>
                <mdElement xmi:id="sysml-view" elementClass="Port"><elementID xmi:idref="sysml-port"/>
                  <geometry>40,0,15,15</geometry><symbolStyleID>port-style</symbolStyleID>
                  <mdOwnedViews><mdElement elementClass="TextBox"><visible xmi:value="false"/>
                    <text>{direction = out}</text><geometry>40,0,70,13</geometry></mdElement></mdOwnedViews></mdElement>
                <mdElement><propertyManagerID>port-style</propertyManagerID>
                  <mdElement elementClass="BooleanProperty"><propertyID>SHOW_PORT_DIRECTION</propertyID><value xmi:value="true"/></mdElement>
                </mdElement>
              </mdOwnedViews></filePart>
              <gcm:FlowPort xmi:id="fp-gcm" base_Port="gcm-port" direction="in"/>
              <sysml:FlowPort xmi:id="fp-sysml" base_Port="sysml-port" direction="out"/>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[],"relations":[],"diagrams":[],"views":[
              {"id":"gcm-view","diagramId":"d","modelElementId":"gcm-port","bounds":"0,0,15,15","style":{}},
              {"id":"plain-view","diagramId":"d","modelElementId":"plain-port","bounds":"20,0,15,15","style":{}},
              {"id":"sysml-view","diagramId":"d","modelElementId":"sysml-port","bounds":"40,0,15,15","style":{}}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        // The direction value is source data on every profile; only eligibility changes.
        assertEquals("in", model.path("views").get(0).path("style").path("mdFlowPortDirection").asText());
        assertEquals("false", model.path("views").get(0).path("style").path("mdFlowPortDirectionVisible").asText(),
            "a MARTE GCM FlowPort direction tag is not the SysML chevron");
        assertEquals("out", model.path("views").get(1).path("style").path("mdFlowPortDirection").asText());
        assertEquals("false", model.path("views").get(1).path("style").path("mdFlowPortDirectionVisible").asText(),
            "an unapplied direction label is not a FlowPort");
        assertEquals("out", model.path("views").get(2).path("style").path("mdFlowPortDirection").asText());
        assertEquals("true", model.path("views").get(2).path("style").path("mdFlowPortDirectionVisible").asText());
        // The Boolean is on for every port here: eligibility must come from the stereotype, not it.
        assertEquals("true", properties(model.path("views").get(0)).path("SHOW_PORT_DIRECTION").asText());
        assertEquals(0, model.path("elements").size());
        assertEquals("20,0,15,15", model.path("views").get(1).path("bounds").asText());
    }

    @Test
    void flowPortEligibilityFollowsProfileNamespaceInASeparateModelFilePart() throws Exception {
        // An .mdzip keeps stereotype applications in its model snapshot part, away from the symbols.
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001"
                     xmlns:custom="http://www.omg.org/spec/SysML/20181001/SysML"
                     xmlns:other="http://example.com/schemas/Other.xmi">
              <filePart name="symbols"><mdOwnedViews>
                <mdElement xmi:id="sysml-view" elementClass="Port"><elementID xmi:idref="sysml-port"/>
                  <geometry>0,0,15,15</geometry><symbolStyleID>port-style</symbolStyleID>
                  <mdOwnedViews><mdElement elementClass="TextBox"><visible xmi:value="false"/>
                    <text>{direction = out}</text><geometry>0,0,70,13</geometry></mdElement></mdOwnedViews></mdElement>
                <mdElement xmi:id="other-view" elementClass="Port"><elementID xmi:idref="other-port"/>
                  <geometry>20,0,15,15</geometry><symbolStyleID>port-style</symbolStyleID>
                  <mdOwnedViews><mdElement elementClass="TextBox"><visible xmi:value="false"/>
                    <text>{direction = in}</text><geometry>20,0,70,13</geometry></mdElement></mdOwnedViews></mdElement>
                <mdElement><propertyManagerID>port-style</propertyManagerID>
                  <mdElement elementClass="BooleanProperty"><propertyID>SHOW_PORT_DIRECTION</propertyID><value xmi:value="false"/></mdElement>
                </mdElement>
              </mdOwnedViews></filePart>
              <filePart name="model"><xmi:XMI>
                <custom:FlowPort xmi:id="applied-sysml" base_Port="sysml-port" direction="out"/>
                <other:FlowPort xmi:id="applied-other" base_Port="other-port" direction="in"/>
              </xmi:XMI></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[],"relations":[],"diagrams":[],"views":[
              {"id":"sysml-view","diagramId":"d","modelElementId":"sysml-port","bounds":"0,0,15,15","style":{}},
              {"id":"other-view","diagramId":"d","modelElementId":"other-port","bounds":"20,0,15,15","style":{}}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        JsonNode sysml = model.path("views").get(0).path("style"), other = model.path("views").get(1).path("style");
        // A custom prefix on the SysML namespace still means the SysML stereotype.
        assertEquals("true", sysml.path("mdFlowPortDirectionVisible").asText());
        assertEquals("out", sysml.path("mdFlowPortDirection").asText());
        // A same-named stereotype in another namespace must not gain the SysML chevron.
        assertEquals("false", other.path("mdFlowPortDirectionVisible").asText());
        assertEquals("in", other.path("mdFlowPortDirection").asText());
        // The display Boolean is off here: eligibility and the raw value stay independent of it.
        assertEquals("false", properties(model.path("views").get(0)).path("SHOW_PORT_DIRECTION").asText());
        assertEquals("0,0,15,15", model.path("views").get(0).path("bounds").asText());
        assertEquals(0, model.path("elements").size());
    }

    @Test
    void realNonSysmlFlowPortsStayPlainWhenSupplied() throws Exception {
        String fixture = System.getProperty("presentation.marteflowport.fixture");
        String source = System.getProperty("presentation.marteflowport.source");
        assumeTrue(fixture != null && source != null);
        JsonNode model = mapper.readTree(Files.readString(Path.of(fixture)));
        String semantics = model.path("elements").toString(), relations = model.path("relations").toString();
        byte[] payload = ModelSourceConverter.toParserPayload(Files.readAllBytes(Path.of(source)), source);
        ModelPresentationReader.enrich(model, payload, mapper);
        int ports = 0, directions = 0, eligible = 0, directionBooleans = 0;
        for (JsonNode view : model.path("views")) {
            if (!"Port".equals(view.path("kind").asText())) continue;
            ports++;
            JsonNode style = view.path("style");
            if (style.has("mdFlowPortDirection")) {
                directions++;
                // Every non-SysML direction tag is still read, but never qualifies for the chevron.
                assertEquals("false", style.path("mdFlowPortDirectionVisible").asText(),
                    "non-SysML port gained a direction chevron: " + view.path("id").asText());
            }
            if ("true".equals(style.path("mdFlowPortDirectionVisible").asText())) eligible++;
            if ("true".equals(properties(view).path("SHOW_PORT_DIRECTION").asText())) directionBooleans++;
        }
        assertTrue(ports > 0);
        assertTrue(directionBooleans > 0, "the source keeps SHOW_PORT_DIRECTION on");
        assertTrue(directions > 0, "the source still stores direction labels on its ports");
        assertEquals(0, eligible, "non-SysML FlowPort direction labels must not become chevrons");
        assertEquals(semantics, model.path("elements").toString());
        assertEquals(relations, model.path("relations").toString());
        System.out.println("Non-SysML FlowPorts: ports=" + ports + " directionLabels=" + directions
            + " eligible=" + eligible + " showPortDirection=" + directionBooleans);
    }

    @Test
    void realPowerStationFixtureWhenSupplied() throws Exception {
        String fixture = System.getProperty("presentation.fixture"), source = System.getProperty("presentation.source");
        assumeTrue(fixture != null && source != null);
        JsonNode model = mapper.readTree(Files.readString(Path.of(fixture)));
        String semantics = model.path("elements").toString();
        String relations = model.path("relations").toString(), diagrams = model.path("diagrams").toString();
        var geometry = new java.util.LinkedHashMap<String, String>();
        for (JsonNode view : model.path("views")) geometry.put(view.path("id").asText(), view.path("bounds") + "|" + view.path("waypoints"));
        ModelPresentationReader.enrich(model, ModelSourceConverter.toParserPayload(Files.readAllBytes(Path.of(source)), source), mapper);
        JsonNode heat = null;
        for (JsonNode view : model.path("views")) {
            if ("_12_1_32d0110_1177786591421_985124_3385".equals(view.path("id").asText())) heat = view;
        }
        assertNotNull(heat);
        assertEquals("true", properties(heat).path("SUPPRESS_CLASS_PORTS").asText());
        JsonNode rows = mapper.readTree(heat.path("style").path("mdConstraintRows").asText());
        assertEquals(4, rows.size());
        assertEquals("{c in.temp<=60}", rows.get(0).asText());
        assertEquals("{h out.temp<=120}", rows.get(3).asText());
        assertEquals(semantics, model.path("elements").toString());
        assertEquals(relations, model.path("relations").toString());
        assertEquals(diagrams, model.path("diagrams").toString());
        int laneCount = 0, pinCount = 0;
        for (JsonNode view : model.path("views")) {
            assertEquals(geometry.get(view.path("id").asText()), view.path("bounds") + "|" + view.path("waypoints"));
            if (!"_12_1_32d0110_1177731125812_289210_3517".equals(view.path("diagramId").asText())) continue;
            JsonNode style = view.path("style");
            if (style.has("mdSwimlaneCells")) {
                assertEquals(1, mapper.readTree(style.path("mdSwimlaneCells").asText()).size());
                laneCount++;
            }
            if (style.has("mdSourceLabels")) {
                JsonNode label = mapper.readTree(style.path("mdSourceLabels").asText()).get(0);
                assertTrue(label.path("text").asText().contains("{stream}"));
                assertFalse(label.path("bounds").asText().isEmpty());
                pinCount++;
            }
        }
        assertEquals(4, laneCount);
        assertEquals(15, pinCount);
        var expectedValues = java.util.Map.of(
            "_14_0_32d0110_1198523648593_713165_16966", 5,
            "_14_0_32d0110_1198523648593_868808_16968", 1,
            "_14_0_32d0110_1198523648593_151861_16969", 2);
        int checked = 0;
        for (JsonNode view : model.path("views")) {
            Integer count = expectedValues.get(view.path("id").asText());
            if (count == null) continue;
            assertEquals(count.intValue(), mapper.readTree(view.path("style").path("mdValuePropertyIds").asText()).size());
            checked++;
        }
        assertEquals(3, checked);
        Files.writeString(Path.of(fixture + ".enriched.json"), mapper.writeValueAsString(model));
    }

    @Test
    void realRequirementDiagramLabelsRemainPresentationOnlyWhenSupplied() throws Exception {
        String fixture = System.getProperty("presentation.requirement.fixture");
        String source = System.getProperty("presentation.requirement.source");
        assumeTrue(fixture != null && source != null);
        JsonNode model = mapper.readTree(Files.readString(Path.of(fixture)));
        String semantics = model.path("elements").toString();
        String relations = model.path("relations").toString(), diagrams = model.path("diagrams").toString();
        var geometry = new java.util.LinkedHashMap<String, String>();
        for (JsonNode view : model.path("views")) geometry.put(view.path("id").asText(), view.path("bounds").asText());

        byte[] payload = ModelSourceConverter.toParserPayload(Files.readAllBytes(Path.of(source)), source);
        ModelPresentationReader.enrich(model, payload, mapper);

        int requirements = 0, noteAnchors = 0, navigation = 0;
        for (JsonNode view : model.path("views")) {
            if (!"_12_1_32d0110_1176298881656_143640_2253".equals(view.path("diagramId").asText())) continue;
            JsonNode element = null;
            String ref = view.path("modelElementId").asText();
            for (JsonNode candidate : model.path("elements")) if (ref.equals(candidate.path("id").asText())) { element = candidate; break; }
            if (element != null && element.path("stereotypes").toString().contains("Requirement")) {
                assertFalse(view.path("style").path("mdRequirementId").asText().isBlank(), view.path("id").asText());
                assertFalse(view.path("style").path("mdRequirementText").asText().isBlank(), view.path("id").asText());
                requirements++;
            }
            if ("NoteAnchor".equals(view.path("kind").asText())) noteAnchors++;
            if (view.path("style").has("mdNavigationDirection")) navigation++;
            assertEquals(geometry.get(view.path("id").asText()), view.path("bounds").asText());
        }
        assertEquals(8, requirements);
        assertEquals(2, noteAnchors);
        assertEquals(2, navigation);
        assertEquals(semantics, model.path("elements").toString());
        assertEquals(relations, model.path("relations").toString());
        assertEquals(diagrams, model.path("diagrams").toString());
        Files.writeString(Path.of(fixture + ".requirement-enriched.json"), mapper.writeValueAsString(model));
    }

    @Test
    void realFlowPortDirectionsRemainPresentationOnlyWhenSupplied() throws Exception {
        String fixture = System.getProperty("presentation.flowport.fixture"), source = System.getProperty("presentation.flowport.source");
        assumeTrue(fixture != null && source != null);
        JsonNode model = mapper.readTree(Files.readString(Path.of(fixture)));
        String semantics = model.path("elements").toString();
        byte[] payload = ModelSourceConverter.toParserPayload(Files.readAllBytes(Path.of(source)), source);
        ModelPresentationReader.enrich(model, payload, mapper);
        JsonNode diagram = null;
        for (JsonNode candidate : model.path("diagrams"))
            if ("Distiller".equals(candidate.path("name").asText()) && "Internal Block Diagram".equals(candidate.path("type").asText())) diagram = candidate;
        assertNotNull(diagram);
        int in = 0, out = 0, eligible = 0;
        for (JsonNode view : model.path("views")) {
            if (!diagram.path("id").asText().equals(view.path("diagramId").asText()) || !"Port".equals(view.path("kind").asText())) continue;
            String direction = view.path("style").path("mdFlowPortDirection").asText();
            if ("in".equals(direction)) in++;
            if ("out".equals(direction)) out++;
            if (!direction.isEmpty()) {
                // The Distiller ports carry the SysML FlowPort stereotype, so they stay eligible.
                assertEquals("true", view.path("style").path("mdFlowPortDirectionVisible").asText(),
                    "SysML FlowPort lost its direction eligibility: " + view.path("id").asText());
                eligible++;
            }
        }
        assertTrue(in > 0, "source FlowPort input directions are present");
        assertTrue(out > 0, "source FlowPort output directions are present");
        assertEquals(in + out, eligible);
        assertEquals(semantics, model.path("elements").toString());
        Files.writeString(Path.of(fixture + ".flowport-enriched.json"), mapper.writeValueAsString(model));
    }

    @Test
    void preservesMagicDrawControlFlowLineStyleFromInheritedDiagramProperties() throws Exception {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001">
              <filePart><mdOwnedViews>
                <mdElement xmi:id="frame" elementClass="DiagramFrame"><elementID xmi:idref="d1"/>
                  <symbolStyleID>diagram-style</symbolStyleID><geometry>0,0,100,100</geometry><mdOwnedViews /></mdElement>
                <mdElement xmi:id="edge" elementClass="ControlFlow"><elementID xmi:idref="flow"/>
                  <geometry>0,0;10,10;</geometry><symbolStyleID>flow-style</symbolStyleID>
                  <nameVisible xmi:value="true"/><mdOwnedViews><mdElement elementClass="TextBoxWithIcon"><geometry>4,5,40,12</geometry><text>flow</text></mdElement></mdOwnedViews></mdElement>
                <mdElement><propertyManagerID>diagram-style</propertyManagerID>
                  <mdElement elementClass="BooleanProperty"><propertyID>SYSML_CONTROLFLOW_STYLE</propertyID><value xmi:value="true"/></mdElement>
                </mdElement>
                <mdElement><propertyManagerID>flow-style</propertyManagerID><parentPropertyManager>diagram-style</parentPropertyManager></mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[],"relations":[],"views":[
              {"id":"edge","diagramId":"d1","modelElementId":"flow","bounds":"0,0;10,10;","style":{}}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        assertEquals("true", model.path("views").get(0).path("style").path("mdControlFlowStyle").asText());
        JsonNode sourceLabels = mapper.readTree(model.path("views").get(0).path("style").path("mdSourceLabels").asText());
        assertEquals("flow", sourceLabels.get(0).path("text").asText());
        assertEquals("TextBoxWithIcon", sourceLabels.get(0).path("kind").asText());
        assertEquals("4,5,40,12", sourceLabels.get(0).path("bounds").asText());
        assertEquals("true", sourceLabels.get(0).path("nameVisible").asText());
    }

    @Test
    void undeclaredControlFlowStyleDefaultsToDashedOnlyForControlFlow() throws Exception {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001"><filePart><mdOwnedViews>
              <mdElement xmi:id="frame" elementClass="DiagramFrame"><elementID xmi:idref="d1"/>
                <geometry>0,0,300,200</geometry><mdOwnedViews/></mdElement>
              <mdElement xmi:id="cf-default" elementClass="ControlFlow"><elementID xmi:idref="flow1"/>
                <geometry>0,0;10,10;</geometry></mdElement>
              <mdElement xmi:id="cf-off" elementClass="ControlFlow"><elementID xmi:idref="flow2"/>
                <geometry>0,20;10,20;</geometry>
                <properties><mdElement elementClass="BooleanProperty"><propertyID>SYSML_CONTROLFLOW_STYLE</propertyID>
                  <value xmi:value="false"/></mdElement></properties></mdElement>
              <mdElement xmi:id="of-default" elementClass="ObjectFlow"><elementID xmi:idref="flow3"/>
                <geometry>0,40;10,40;</geometry></mdElement>
            </mdOwnedViews></filePart></xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[],"relations":[],"views":[
              {"id":"cf-default","diagramId":"d1","modelElementId":"flow1","bounds":"0,0;10,10;"},
              {"id":"cf-off","diagramId":"d1","modelElementId":"flow2","bounds":"0,20;10,20;"},
              {"id":"of-default","diagramId":"d1","modelElementId":"flow3","bounds":"0,40;10,40;"}]}
            """);
        var before = model.deepCopy();
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        var views = model.path("views");
        assertEquals("true", views.get(0).path("style").path("mdControlFlowStyle").asText());
        assertEquals("false", views.get(1).path("style").path("mdControlFlowStyle").asText());
        assertFalse(views.get(2).path("style").has("mdControlFlowStyle"));
        assertEquals("0,0;10,10;", views.get(0).path("bounds").asText());
        for (JsonNode view : model.path("views")) ((tools.jackson.databind.node.ObjectNode) view).remove("style");
        assertEquals(before, model, "only view.style may change");
    }

    @Test
    void diagramGridAndTextColorRemainSourcePresentationOnly() throws Exception {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/XMI"><filePart>
            <mdElement xmi:id="frame" elementClass="DiagramFrame"><elementID xmi:idref="d"/>
            <geometry>0,0,300,200</geometry><symbolStyleID>base</symbolStyleID></mdElement>
            <mdElement><propertyManagerID>base</propertyManagerID>
            <mdElement elementClass="BooleanProperty"><propertyID>SHOW_GRID</propertyID><value xmi:value="true"/></mdElement>
            <mdElement elementClass="NumberProperty"><propertyID>GRID_SIZE</propertyID><value xmi:value="7.0"/></mdElement>
            <mdElement elementClass="ColorProperty"><propertyID>TEXT_COLOR</propertyID><value xmi:value="-16777216"/></mdElement>
            </mdElement></filePart></xmi:XMI>
            """;
        JsonNode model=mapper.readTree("""
            {"elements":[],"relations":[],"views":[{"id":"frame","diagramId":"d","modelElementId":"d","bounds":"0,0,300,200"}]}
            """);
        ModelPresentationReader.enrich(model,xml.getBytes(StandardCharsets.UTF_8),mapper);
        JsonNode view=model.path("views").get(0), values=properties(view);
        assertEquals("true",values.path("SHOW_GRID").asText());
        assertEquals("7.0",values.path("GRID_SIZE").asText());
        assertEquals("-16777216",values.path("TEXT_COLOR").asText());
        assertEquals("0,0,300,200",view.path("bounds").asText());
        assertTrue(model.path("elements").isEmpty());
    }

    private JsonNode properties(JsonNode view) {
        return mapper.readTree(view.path("style").path("mdDisplayProperties").asText("{}"));
    }

    @Test
    void partNotationReadsTypeFormulaAndSourceDisplayOptionsWithoutChangingSemantics() throws Exception {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/XMI"><packagedElement xmi:id="type">
            <ownedRule><specification><body>q=m*l</body></specification></ownedRule></packagedElement>
            <ownedAttribute xmi:id="p" type="type"/><ownedAttribute xmi:id="ext"><type href="lib#c">
            <xmi:Extension><referenceExtension referentPath="Lib::C" referentType="DataType"/></xmi:Extension></type></ownedAttribute>
            <filePart><mdElement xmi:id="v" elementClass="Part"><elementID xmi:idref="p"/><geometry>0,0,196,91</geometry>
            <properties><mdElement elementClass="BooleanProperty"><propertyID>SHOW_CONSTRAINTS</propertyID><value xmi:value="false"/></mdElement>
            <mdElement elementClass="BooleanProperty"><propertyID>WRAP_WORDS</propertyID><value xmi:value="true"/></mdElement></properties></mdElement>
            <mdElement xmi:id="ev" elementClass="Part"><elementID xmi:idref="ext"/><geometry>0,100,98,41</geometry></mdElement></filePart></xmi:XMI>
            """;
        JsonNode model=mapper.readTree("""
            {"elements":[{"id":"p"}],"relations":[],"views":[{"id":"v","modelElementId":"p","bounds":"0,0,196,91"},
            {"id":"ev","modelElementId":"ext","bounds":"0,100,98,41"}]}
            """);
        String semantic=model.path("elements").toString();
        ModelPresentationReader.enrich(model,xml.getBytes(StandardCharsets.UTF_8),mapper);
        JsonNode style=model.path("views").get(0).path("style");
        assertEquals("{q=m*l}",mapper.readTree(style.path("mdPartConstraintRows").asText()).get(0).asText());
        assertEquals("false",properties(model.path("views").get(0)).path("SHOW_CONSTRAINTS").asText());
        assertEquals("true",properties(model.path("views").get(0)).path("WRAP_WORDS").asText());
        assertEquals("DataType",model.path("views").get(1).path("style").path("mdPartTypeMetaClass").asText());
        assertEquals(semantic,model.path("elements").toString());
        assertEquals("0,0,196,91",model.path("views").get(0).path("bounds").asText());
    }
    @Test
    void valueTypeSourceTagsAndExternalSnapshotsRemainPresentationOnly() throws Exception {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/XMI" xmlns:sysml="urn:sysml">
            <packagedElement xmi:id="unit" name="grams per second"/>
            <packagedElement xmi:id="q" name="mass flow"/>
            <sysml:ValueType base_DataType="flow" unit="unit" quantityKind="q"/>
            <filePart><mdElement xmi:id="local" elementClass="DataType"><elementID xmi:idref="flow"/>
            <geometry>0,0,200,87</geometry><compartment compartmentID="TAGGED_VALUES2" xmi:value="quantity-tag"/></mdElement>
            <mdElement xmi:id="external" elementClass="DataType"><elementID href="SI Library.mdzip#temperature">
            <xmi:Extension><referenceExtension referentPath="SI Library::Temperature" referentType="DataType"/></xmi:Extension></elementID>
            <geometry>210,0,160,87</geometry></mdElement>
            <mdElement xmi:id="external-real" elementClass="DataType"><elementID href="standard#new-real-id">
            <xmi:Extension><referenceExtension referentPath="SysML::Libraries::Real" referentType="DataType"/></xmi:Extension></elementID>
            <geometry>0,100,100,45</geometry></mdElement></filePart>
            <filePart><packagedElement xmi:type="uml:Stereotype" xmi:id="st" name="ValueType">
            <ownedAttribute xmi:id="unit-tag" name="unit"/><ownedAttribute xmi:id="quantity-tag" name="quantityKind"/></packagedElement>
            <packagedElement xmi:type="uml:DataType" xmi:id="temperature" name="Temperature"><appliedStereotype href="#st"/></packagedElement>
            <packagedElement xmi:type="uml:Profile" name="SysML"><packagedElement xmi:type="uml:Package" name="Libraries">
            <packagedElement xmi:type="uml:DataType" xmi:id="old-real-id" name="Real" appliedStereotype="st"/>
            </packagedElement></packagedElement></filePart></xmi:XMI>
            """;
        JsonNode model=mapper.readTree("""
            {"elements":[{"id":"flow"}],"relations":[],"views":[
            {"id":"local","modelElementId":"flow","bounds":"0,0,200,87"},
            {"id":"external","modelElementId":"SI","modelElementScope":"external","bounds":"210,0,160,87"},
            {"id":"external-real","modelElementId":"new-real-id","modelElementScope":"external","bounds":"0,100,100,45"}]}
            """);
        String semantics=model.path("elements").toString();
        ModelPresentationReader.enrich(model,xml.getBytes(StandardCharsets.UTF_8),mapper);
        JsonNode local=model.path("views").get(0).path("style");
        JsonNode tags=mapper.readTree(local.path("mdValueTypeTags").asText());
        assertEquals(2,tags.size());assertEquals("grams per second",tags.get(0).path("value").asText());
        assertEquals("unit-tag",tags.get(0).path("propertyId").asText());
        assertEquals("[\"quantity-tag\"]",local.path("mdHiddenTagIds").asText());
        assertEquals("[\"ValueType\"]",model.path("views").get(1).path("style").path("mdSourceStereotypes").asText());
        assertEquals("SI Library.mdzip#temperature",model.path("views").get(1).path("style").path("mdReferenceHref").asText());
        assertEquals("[\"ValueType\"]",model.path("views").get(2).path("style").path("mdSourceStereotypes").asText());
        assertEquals(semantics,model.path("elements").toString());
        assertEquals("SI",model.path("views").get(1).path("modelElementId").asText());
    }


    @Test
    void sourceOnlyNotesRemainFrameMetadataWithVisibilityAndNoSemanticChanges() throws Exception {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/XMI"><filePart><mdOwnedViews>
            <mdElement xmi:id="frame" elementClass="DiagramFrame"><elementID xmi:idref="diagram"/><geometry>5,5,500,600</geometry></mdElement>
            <mdElement xmi:id="note" elementClass="Note"><geometry>251,177,128,95</geometry><text>ALT SELECT</text></mdElement>
            <mdElement xmi:id="hidden" elementClass="Note"><geometry>0,0,50,50</geometry><visible xmi:value="false"/><text>Hidden</text></mdElement>
            <mdElement xmi:id="existing" elementClass="Note"><geometry>1,1,50,50</geometry><text>Already parsed</text></mdElement>
            </mdOwnedViews></filePart></xmi:XMI>
            """;
        var model = mapper.readTree("""
            {"elements":[],"relations":[],"views":[{"id":"frame","modelElementId":"diagram","bounds":"5,5,500,600"},{"id":"existing"}]}
            """);
        String original = model.path("elements").toString() + model.path("relations");
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        var notes = mapper.readTree(model.path("views").get(0).path("style").path("mdSourceNotes").asText());
        assertEquals(2, notes.size());
        assertEquals("251,177,128,95", notes.get(0).path("bounds").asText());
        assertEquals("ALT SELECT", notes.get(0).path("style").path("mdSourceText").asText());
        assertEquals("false", notes.get(1).path("style").path("mdVisible").asText());
        assertEquals(2, model.path("views").size());
        assertEquals(original, model.path("elements").toString() + model.path("relations"));
    }

    @Test
    void sourceRectanglesPreserveLocalStyleGeometryVisibilityAndDoNotAddViews() throws Exception {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/XMI"><filePart><mdOwnedViews>
            <mdElement xmi:id="frame" elementClass="DiagramFrame"><elementID xmi:idref="diagram"/><geometry>5,5,500,600</geometry></mdElement>
            <mdElement xmi:id="box" elementClass="RectangularShape"><geometry>21,35,147,175</geometry><text>Arbitrary heading</text>
            <symbolStyleID>rect-style</symbolStyleID><properties>
            <mdElement elementClass="ColorProperty"><propertyID>FILL_COLOR</propertyID><value xmi:value="-3342337"/></mdElement>
            <mdElement elementClass="BooleanProperty"><propertyID>IS_ROUNDED</propertyID><value xmi:value="true"/></mdElement>
            </properties></mdElement>
            <mdElement xmi:id="hidden" elementClass="RectangularShape"><geometry>0,0,50,50</geometry><visible xmi:value="false"/></mdElement>
            <mdElement xmi:id="invalid" elementClass="RectangularShape"><geometry>NaN,0,50,50</geometry></mdElement>
            <mdElement xmi:id="existing" elementClass="RectangularShape"><geometry>0,0,50,50</geometry></mdElement>
            </mdOwnedViews><mdElement><propertyManagerID>rect-style</propertyManagerID>
            <mdElement elementClass="ColorProperty"><propertyID>PEN_COLOR</propertyID><value xmi:value="-10053121"/></mdElement>
            <mdElement elementClass="ColorProperty"><propertyID>FILL_COLOR</propertyID><value xmi:value="-1"/></mdElement>
            </mdElement></filePart></xmi:XMI>
            """;
        var model = mapper.readTree("""
            {"elements":[],"relations":[],"views":[{"id":"frame","modelElementId":"diagram","bounds":"5,5,500,600"},{"id":"existing"}]}
            """);
        String original = model.path("elements").toString() + model.path("relations");
        ModelPresentationReader.enrich(model,xml.getBytes(StandardCharsets.UTF_8),mapper);
        var shapes = mapper.readTree(model.path("views").get(0).path("style").path("mdSourceRectangles").asText());
        assertEquals(2,shapes.size());
        assertEquals("21,35,147,175",shapes.get(0).path("bounds").asText());
        assertEquals("Arbitrary heading",shapes.get(0).path("style").path("mdSourceText").asText());
        var flags = mapper.readTree(shapes.get(0).path("style").path("mdDisplayProperties").asText());
        assertEquals("-3342337",flags.path("FILL_COLOR").asText());
        assertEquals("-10053121",flags.path("PEN_COLOR").asText());
        assertEquals("true",flags.path("IS_ROUNDED").asText());
        assertEquals("false",shapes.get(1).path("style").path("mdVisible").asText());
        assertEquals(2,model.path("views").size());
        assertEquals(original,model.path("elements").toString()+model.path("relations"));
    }

    @Test
    void nativeInterfaceKeywordDefaultsDoNotOverrideExplicitFalse() throws Exception {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/XMI"><filePart>
            <mdElement elementClass="Class" xmi:id="a"><elementID xmi:idref="e"/><geometry>0,0,100,100</geometry><properties>
            <mdElement elementClass="BooleanProperty"><propertyID>SHOW_REQUIRED_INTERFACES</propertyID></mdElement>
            <mdElement elementClass="BooleanProperty"><propertyID>SHOW_PROVIDED_INTERFACES</propertyID></mdElement>
            </properties></mdElement>
            <mdElement elementClass="Class" xmi:id="b"><elementID xmi:idref="e"/><geometry>0,0,100,100</geometry><properties>
            <mdElement elementClass="BooleanProperty"><propertyID>SHOW_REQUIRED_INTERFACES</propertyID><value xmi:value="false"/></mdElement>
            <mdElement elementClass="BooleanProperty"><propertyID>SHOW_PROVIDED_INTERFACES</propertyID><value xmi:value="false"/></mdElement>
            </properties></mdElement></filePart></xmi:XMI>
            """;
        var model=mapper.readTree("""
            {"elements":[{"id":"e"}],"views":[{"id":"a","modelElementId":"e"},{"id":"b","modelElementId":"e"}]}
            """);
        ModelPresentationReader.enrich(model,xml.getBytes(StandardCharsets.UTF_8),mapper);
        assertEquals("true",properties(model.path("views").get(0)).path("SHOW_REQUIRED_INTERFACES").asText());
        assertEquals("true",properties(model.path("views").get(0)).path("SHOW_PROVIDED_INTERFACES").asText());
        assertEquals("false",properties(model.path("views").get(1)).path("SHOW_REQUIRED_INTERFACES").asText());
        assertEquals("false",properties(model.path("views").get(1)).path("SHOW_PROVIDED_INTERFACES").asText());
    }

    @Test
    void diagramReferenceOverviewSettingsInheritAndUnsetUsesTheNativeDefault() throws Exception {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/XMI"><filePart>
            <mdElement xmi:id="a" elementClass="DiagramShape"><elementID xmi:idref="target"/><geometry>0,0,150,46</geometry><symbolStyleID>style</symbolStyleID></mdElement>
            <mdElement xmi:id="b" elementClass="DiagramShape"><elementID xmi:idref="target"/><geometry>0,100,150,46</geometry><symbolStyleID>style</symbolStyleID><properties>
            <mdElement elementClass="BooleanProperty"><propertyID>SHOW_DIAGRAM_OVERVIEW_CONTENT</propertyID><value xmi:value="true"/></mdElement></properties></mdElement>
            <mdElement xmi:id="c" elementClass="DiagramShape"><elementID xmi:idref="target"/><geometry>0,200,150,46</geometry><symbolStyleID>style</symbolStyleID><properties>
            <mdElement elementClass="BooleanProperty"><propertyID>SHOW_DIAGRAM_OVERVIEW_CONTENT</propertyID><value xmi:value="false"/></mdElement></properties></mdElement>
            <mdElement><propertyManagerID>style</propertyManagerID>
            <mdElement elementClass="BooleanProperty"><propertyID>SHOW_DIAGRAM_OVERVIEW_CONTENT</propertyID></mdElement>
            <mdElement elementClass="BooleanProperty"><propertyID>SHOW_DIAGRAM_NAME</propertyID><value xmi:value="true"/></mdElement>
            <mdElement elementClass="BooleanProperty"><propertyID>SHOW_DIAGRAM_HEADER</propertyID><value xmi:value="true"/></mdElement>
            </mdElement></filePart></xmi:XMI>
            """;
        var model = mapper.readTree("""
            {"views":[{"id":"a","modelElementId":"target"},{"id":"b","modelElementId":"target"},{"id":"c","modelElementId":"target"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        var a = mapper.readTree(model.path("views").get(0).path("style").path("mdDisplayProperties").asText());
        var b = mapper.readTree(model.path("views").get(1).path("style").path("mdDisplayProperties").asText());
        var c = mapper.readTree(model.path("views").get(2).path("style").path("mdDisplayProperties").asText());
        // The manager lists the overview switch without a value: not asserted, so the native default
        // (content off, name on) applies instead of the value being read as an explicit false.
        assertEquals("false", a.path("SHOW_DIAGRAM_OVERVIEW_CONTENT").asText());
        assertEquals("true", a.path("SHOW_DIAGRAM_NAME").asText());
        assertEquals("true", a.path("SHOW_DIAGRAM_HEADER").asText());
        assertEquals("true", b.path("SHOW_DIAGRAM_OVERVIEW_CONTENT").asText());
        assertEquals("false", c.path("SHOW_DIAGRAM_OVERVIEW_CONTENT").asText());
    }

    @Test
    void symbolLevelUnsetBooleanTurnsTheSwitchOffWhileStyleManagersInherit() throws Exception {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/XMI"><filePart>
            <mdElement xmi:id="off" elementClass="Part"><elementID xmi:idref="owner"/><geometry>0,0,200,100</geometry>
              <symbolStyleID>part-style</symbolStyleID><properties>
              <mdElement elementClass="BooleanProperty"><propertyID>SHOW_OBJECT_CLASS</propertyID></mdElement>
              <mdElement elementClass="BooleanProperty"><propertyID>SHOW_TAGGED_VALUES</propertyID><value xmi:value="false"/></mdElement>
            </properties></mdElement>
            <mdElement xmi:id="inherit" elementClass="Part"><elementID xmi:idref="owner"/><geometry>0,150,200,100</geometry>
              <symbolStyleID>part-style</symbolStyleID></mdElement>
            <mdElement><propertyManagerID>part-style</propertyManagerID>
              <mdElement elementClass="BooleanProperty"><propertyID>SHOW_OBJECT_CLASS</propertyID><value xmi:value="true"/></mdElement>
              <mdElement elementClass="BooleanProperty"><propertyID>SHOW_TAGGED_VALUES</propertyID><value xmi:value="true"/></mdElement>
              <mdElement elementClass="BooleanProperty"><propertyID>SHOW_ATTRIBUTES_COMPARTMENT_NAME</propertyID></mdElement>
              <mdElement elementClass="BooleanProperty"><propertyID>SHOW_ATTRIBUTES_VISIBILITY</propertyID></mdElement>
            </mdElement></filePart></xmi:XMI>
            """;
        var model = mapper.readTree("""
            {"views":[{"id":"off","kind":"Part","modelElementId":"owner","bounds":"0,0,200,100"},
                      {"id":"inherit","kind":"Part","modelElementId":"owner","bounds":"0,150,200,100"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        var off = mapper.readTree(model.path("views").get(0).path("style").path("mdDisplayProperties").asText());
        var inherit = mapper.readTree(model.path("views").get(1).path("style").path("mdDisplayProperties").asText());
        // A symbol that lists a switch with no value turns it off; native hides that symbol's tag panel.
        assertEquals("false", off.path("SHOW_OBJECT_CLASS").asText());
        // An explicit local false still wins over the inherited true.
        assertEquals("false", off.path("SHOW_TAGGED_VALUES").asText());
        // A symbol that says nothing inherits the manager, which states the switch.
        assertEquals("true", inherit.path("SHOW_OBJECT_CLASS").asText());
        assertEquals("true", inherit.path("SHOW_TAGGED_VALUES").asText());
        // A style manager entry with no value defines nothing: the native default applies instead.
        assertEquals("false", inherit.path("SHOW_ATTRIBUTES_VISIBILITY").asText());
        assertEquals("false", inherit.path("SHOW_ATTRIBUTES_COMPARTMENT_NAME").asText());
    }

    @Test
    void classifierAndActionStereotypesKeepSourceOrderCaseAndDeclaredTags() throws Exception {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/XMI" xmlns:prof="urn:profile">
              <packagedElement xmi:type="uml:Stereotype" xmi:id="hw" name="HwProcessor">
                <ownedAttribute xmi:id="res-tag" name="resMult"/>
              </packagedElement>
              <packagedElement xmi:type="uml:Stereotype" xmi:id="timed" name="TimedProcessing">
                <ownedAttribute xmi:id="duration-tag" name="duration"/>
              </packagedElement>
              <packagedElement xmi:type="uml:Class" xmi:id="cpu" name="CPU"/>
              <packagedElement xmi:type="uml:OpaqueAction" xmi:id="act" name="Filtering"/>
              <ownedAttribute xmi:type="uml:Property" xmi:id="holder" name="Filtering_d">
                <defaultValue xmi:type="uml:LiteralString" xmi:id="_16_0_1_duration" value="10 us"/>
              </ownedAttribute>
              <prof:HwProcessor xmi:id="a1" base_Classifier="cpu" resMult="2"/>
              <prof:Block xmi:id="a2" base_Class="cpu"/>
              <prof:TimedProcessing xmi:id="a3" base_Action="act" duration="_16_0_1_duration"/>
              <filePart><mdOwnedViews>
                <mdElement xmi:id="v-class" elementClass="Class"><elementID xmi:idref="cpu"/><geometry>0,0,150,80</geometry></mdElement>
                <mdElement xmi:id="v-action" elementClass="OpaqueAction"><elementID xmi:idref="act"/><geometry>0,100,150,50</geometry></mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        var model = mapper.readTree("""
            {"elements":[{"id":"cpu","metaClass":"uml:Class"},{"id":"act","metaClass":"uml:OpaqueAction"}],
             "views":[{"id":"v-class","kind":"Class","modelElementId":"cpu"},{"id":"v-action","kind":"OpaqueAction","modelElementId":"act"}]}
            """);
        String semantics = model.path("elements").toString();
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        var classStyle = model.path("views").get(0).path("style");
        // A classifier-based profile stereotype joins the SysML one, in source order and original case.
        assertEquals("[\"HwProcessor\",\"Block\"]", classStyle.path("mdSourceStereotypes").asText());
        var classTags = mapper.readTree(classStyle.path("mdElementTags").asText());
        assertEquals(1, classTags.size());
        assertEquals("resMult", classTags.get(0).path("name").asText());
        assertEquals("2", classTags.get(0).path("value").asText());
        var actionStyle = model.path("views").get(1).path("style");
        assertEquals("[\"TimedProcessing\"]", actionStyle.path("mdSourceStereotypes").asText());
        var actionTags = mapper.readTree(actionStyle.path("mdElementTags").asText());
        assertEquals(1, actionTags.size());
        assertEquals("duration", actionTags.get(0).path("name").asText());
        // The tag value is a literal element, not an id: native prints the literal itself.
        assertEquals("10 us", actionTags.get(0).path("value").asText());
        assertEquals(semantics, model.path("elements").toString());
    }

    @Test
    void elementValuedCommentTagsResolveNamesAndDropUnresolvedReferences() throws Exception {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/XMI" xmlns:prof="urn:profile">
              <ownedComment xmi:type="uml:Comment" xmi:id="comment"/>
              <packagedElement xmi:type="uml:Stereotype" xmi:id="assign" name="Assign">
                <ownedAttribute xmi:id="from-tag" name="from"/><ownedAttribute xmi:id="to-tag" name="to"/>
                <ownedAttribute xmi:id="gone-tag" name="gone"/>
              </packagedElement>
              <packagedElement xmi:type="uml:Property" xmi:id="_16_0_1_p1" name="videoFilter"/>
              <packagedElement xmi:type="uml:Property" xmi:id="_16_0_1_p2" name="coProcessor"/>
              <prof:Assign xmi:id="a1" base_Comment="comment" from="_16_0_1_p1" to="_16_0_1_p2" gone="_16_0_1_missing"/>
              <filePart><mdOwnedViews><mdElement xmi:id="view" elementClass="Comment">
                <elementID xmi:idref="comment"/><geometry>5,5,160,100</geometry>
              </mdElement></mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        var model = mapper.readTree("""
            {"elements":[{"id":"comment","metaClass":"uml:Comment"}],
             "views":[{"id":"view","kind":"Comment","modelElementId":"comment","bounds":"5,5,160,100"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        var tags = mapper.readTree(model.path("views").get(0).path("style").path("mdCommentTags").asText());
        assertEquals(2, tags.size());
        assertEquals("from", tags.get(0).path("name").asText());
        assertEquals("videoFilter", tags.get(0).path("value").asText());
        assertEquals("reference", tags.get(0).path("kind").asText());
        assertEquals("to", tags.get(1).path("name").asText());
        assertEquals("coProcessor", tags.get(1).path("value").asText());
        for (JsonNode tag : tags) assertFalse(tag.path("value").asText().startsWith("_"), "tag value is an id, not display text");
    }

    @Test
    void commentKeywordFallsBackToCommentAndSkipsInternalProfile() throws Exception {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/XMI" xmlns:prof="urn:profile">
              <ownedComment xmi:type="uml:Comment" xmi:id="plain"/>
              <ownedComment xmi:type="uml:Comment" xmi:id="linked"/>
              <ownedComment xmi:type="uml:Comment" xmi:id="paged"/>
              <prof:HyperlinkOwner xmi:id="a1" base_Element="linked" hyperlinkModel="d1"/>
              <prof:HyperlinkOwner xmi:id="a2" base_Element="paged" hyperlinkModel="d2"/>
              <prof:Next xmi:id="a3" base_Element="paged"/>
              <filePart><mdOwnedViews>
                <mdElement xmi:id="v1" elementClass="Comment"><elementID xmi:idref="plain"/><geometry>0,0,100,40</geometry></mdElement>
                <mdElement xmi:id="v2" elementClass="Comment"><elementID xmi:idref="linked"/><geometry>0,60,100,40</geometry></mdElement>
                <mdElement xmi:id="v3" elementClass="Comment"><elementID xmi:idref="paged"/><geometry>0,120,100,40</geometry></mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        var model = mapper.readTree("""
            {"elements":[{"id":"plain","metaClass":"uml:Comment"},{"id":"linked","metaClass":"uml:Comment"},
                         {"id":"paged","metaClass":"uml:Comment"}],
             "views":[{"id":"v1","kind":"Comment","modelElementId":"plain"},
                      {"id":"v2","kind":"Comment","modelElementId":"linked"},
                      {"id":"v3","kind":"Comment","modelElementId":"paged"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        // Native prints «comment» on a plain comment and never prints the internal link profile.
        assertEquals("[\"comment\"]", model.path("views").get(0).path("style").path("mdSourceStereotypes").asText());
        assertEquals("[\"comment\"]", model.path("views").get(1).path("style").path("mdSourceStereotypes").asText());
        assertEquals("[\"Next\"]", model.path("views").get(2).path("style").path("mdSourceStereotypes").asText());
        assertEquals("d2", model.path("views").get(2).path("style").path("mdHyperlinkDiagramId").asText());
    }

    @Test
    void pinWithoutVisibleSourceLabelKeepsAnEmptyLabelSet() throws Exception {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/XMI"><filePart>
            <mdElement xmi:id="shown" elementClass="Pin"><elementID xmi:idref="pin"/><geometry>0,0,12,12</geometry>
              <properties><mdElement elementClass="BooleanProperty"><propertyID>SHOW_NAME</propertyID><value xmi:value="true"/></mdElement></properties>
              <mdOwnedViews><mdElement xmi:id="t1" elementClass="TextBox"><geometry>2,2,40,12</geometry><text>flow</text></mdElement></mdOwnedViews>
            </mdElement>
            <mdElement xmi:id="silent" elementClass="Pin"><elementID xmi:idref="pin2"/><geometry>20,0,12,12</geometry>
              <properties><mdElement elementClass="BooleanProperty"><propertyID>SHOW_NAME</propertyID><value xmi:value="false"/></mdElement></properties>
              <mdOwnedViews/>
            </mdElement>
            <mdElement xmi:id="unset" elementClass="Pin"><elementID xmi:idref="pin3"/><geometry>40,0,12,12</geometry>
              <properties><mdElement elementClass="BooleanProperty"><propertyID>SHOW_NAME</propertyID></mdElement></properties>
              <mdOwnedViews/>
            </mdElement>
            </filePart></xmi:XMI>
            """;
        var model = mapper.readTree("""
            {"elements":[{"id":"pin","metaClass":"uml:InputPin","name":"inputValue"},
                         {"id":"pin2","metaClass":"uml:OutputPin","name":"outputValue"},
                         {"id":"pin3","metaClass":"uml:OutputPin","name":"otherValue"}],
             "views":[{"id":"shown","kind":"Pin","modelElementId":"pin"},
                      {"id":"silent","kind":"Pin","modelElementId":"pin2"},
                      {"id":"unset","kind":"Pin","modelElementId":"pin3"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        var shown = model.path("views").get(0).path("style");
        assertEquals("flow", mapper.readTree(shown.path("mdSourceLabels").asText()).get(0).path("text").asText());
        // Explicitly off and unset both mean the symbol shows no name; the empty set stays empty so the
        // viewer cannot fall back to the semantic pin name.
        for (int i = 1; i < 3; i++) {
            var style = model.path("views").get(i).path("style");
            assertEquals("[]", style.path("mdSourceLabels").asText());
            assertEquals("false", mapper.readTree(style.path("mdDisplayProperties").asText()).path("SHOW_NAME").asText());
        }
    }

    @Test
    void diagramShapeOverviewKeepsSourceScaleAndEmbeddedViewIds() throws Exception {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/XMI"><filePart>
            <mdElement xmi:id="shape" elementClass="DiagramShape"><elementID xmi:idref="target"/><geometry>20,40,48,45</geometry>
              <compartment xmi:value="v1^v1^v2" compartmentID="DIAGRAM_OVERVIEW"/>
              <diagramOverviewScale xmi:value="1.0"/>
            </mdElement>
            <mdElement xmi:id="plain" elementClass="DiagramShape"><elementID xmi:idref="target"/><geometry>20,120,48,45</geometry>
              <diagramOverviewScale xmi:value="0.5"/>
            </mdElement>
            <mdElement xmi:id="silent" elementClass="DiagramShape"><elementID xmi:idref="target"/><geometry>20,200,48,45</geometry>
              <properties><mdElement elementClass="BooleanProperty"><propertyID>SHOW_DIAGRAM_NAME</propertyID><value xmi:value="false"/></mdElement></properties>
            </mdElement></filePart></xmi:XMI>
            """;
        var model = mapper.readTree("""
            {"views":[{"id":"shape","kind":"DiagramShape","modelElementId":"target","bounds":"20,40,48,45"},
                      {"id":"plain","kind":"DiagramShape","modelElementId":"target","bounds":"20,120,48,45"},
                      {"id":"silent","kind":"DiagramShape","modelElementId":"target","bounds":"20,200,48,45"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        var overview = mapper.readTree(model.path("views").get(0).path("style").path("mdDiagramOverview").asText());
        assertEquals(1.0, overview.path("scale").asDouble(), 0.0001);
        assertEquals(2, overview.path("viewIds").size());
        assertEquals("v1", overview.path("viewIds").get(0).asText());
        assertEquals("v2", overview.path("viewIds").get(1).asText());
        var plain = mapper.readTree(model.path("views").get(1).path("style").path("mdDiagramOverview").asText());
        // Without a source overview compartment the shape carries a scale only; no ids are invented.
        assertEquals(0.5, plain.path("scale").asDouble(), 0.0001);
        assertFalse(plain.has("viewIds"));
        // A reference draws its own name unless this symbol switches it off itself.
        assertEquals("true", model.path("views").get(0).path("style").path("mdDiagramNameVisible").asText());
        assertEquals("true", model.path("views").get(1).path("style").path("mdDiagramNameVisible").asText());
        assertEquals("false", model.path("views").get(2).path("style").path("mdDiagramNameVisible").asText());
    }

    @Test
    void objectNodeTypeStereotypesAreOmittedWhenTheSourceHasNone() throws Exception {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/XMI">
              <parameter xmi:id="param" xmi:type="uml:ActivityParameterNode" type="type"/>
              <packagedElement xmi:id="type" xmi:type="uml:Class" name="DefSrcImage"/>
              <filePart><mdOwnedViews>
              <mdElement xmi:id="node" elementClass="ObjectNode"><elementID xmi:idref="param"/><geometry>0,0,120,40</geometry></mdElement>
              </mdOwnedViews></filePart></xmi:XMI>
            """;
        var model = mapper.readTree("""
            {"elements":[{"id":"param","metaClass":"uml:ActivityParameterNode","attributes":{"type":"type"}},
                         {"id":"type","metaClass":"uml:Class","name":"DefSrcImage","stereotypes":["Block"]}],
             "views":[{"id":"node","kind":"ObjectNode","modelElementId":"param"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        var style = model.path("views").get(0).path("style");
        assertEquals("DefSrcImage", style.path("mdObjectTypeName").asText());
        // An empty list would hide the classifier's own stereotypes; the viewer must keep its fallback.
        assertFalse(style.has("mdObjectTypeStereotypes"));
        assertEquals("[\"Block\"]", model.path("elements").get(1).path("stereotypes").toString());
    }

    @Test
    void compositeDataTypePropertyIsAValueRatherThanAPart() throws Exception {
        var model=mapper.readTree("""
            {"elements":[{"id":"wheel","metaClass":"uml:Class","stereotypes":["Block"]},
            {"id":"length","metaClass":"uml:DataType"}],"views":[{"id":"v","modelElementId":"wheel"}]}
            """);
        String semantic=model.path("elements").toString();
        String xml="""
            <xmi:XMI xmlns:xmi="http://www.omg.org/XMI"><packagedElement xmi:id="wheel" xmi:type="uml:Class">
            <ownedAttribute xmi:id="diameter" xmi:type="uml:Property" aggregation="composite" type="length"/>
            </packagedElement><filePart><mdElement elementClass="Class" xmi:id="v"><elementID xmi:idref="wheel"/>
            <geometry>0,0,180,90</geometry></mdElement></filePart></xmi:XMI>
            """;
        ModelPresentationReader.enrich(model,xml.getBytes(StandardCharsets.UTF_8),mapper);
        var style=model.path("views").get(0).path("style");
        assertEquals("[\"diameter\"]",style.path("mdValuePropertyIds").asText());
        assertTrue(style.path("mdPartPropertyIds").isMissingNode());
        assertEquals(semantic,model.path("elements").toString());
    }

    @Test
    void qualifiedNameDisplayModeIsReadPerSymbolWithLocalOverridingInheritedWithoutSemanticChanges() throws Exception {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/XMI"><filePart>
            <mdElement xmi:id="a" elementClass="Class"><elementID xmi:idref="x"/><geometry>0,0,99,54</geometry><symbolStyleID>style</symbolStyleID></mdElement>
            <mdElement xmi:id="b" elementClass="Class"><elementID xmi:idref="y"/><geometry>0,100,99,54</geometry><symbolStyleID>style</symbolStyleID><properties>
            <mdElement elementClass="ChoiceProperty"><propertyID>QNAME_DISPLAY_MODE</propertyID><value>QNAME_DISPLAY_MODE_BELOW_NAME</value>
            <choice xmi:value="QNAME_DISPLAY_MODE_DO_NOT_DISPLAY^QNAME_DISPLAY_MODE_BELOW_NAME"/></mdElement></properties></mdElement>
            <mdElement elementClass="Class" xmi:id="c"><elementID xmi:idref="z"/><geometry>0,200,99,54</geometry></mdElement>
            <mdElement><propertyManagerID>style</propertyManagerID>
            <mdElement elementClass="ChoiceProperty"><propertyID>QNAME_DISPLAY_MODE</propertyID><value>QNAME_DISPLAY_MODE_DO_NOT_DISPLAY</value></mdElement>
            </mdElement></filePart></xmi:XMI>
            """;
        var model = mapper.readTree("""
            {"elements":[{"id":"x"},{"id":"y"},{"id":"z"}],"relations":[],"views":[
            {"id":"a","modelElementId":"x"},{"id":"b","modelElementId":"y"},{"id":"c","modelElementId":"z"}]}
            """);
        String semantic = model.path("elements").toString() + model.path("relations");
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        assertEquals("QNAME_DISPLAY_MODE_DO_NOT_DISPLAY", properties(model.path("views").get(0)).path("QNAME_DISPLAY_MODE").asText());
        assertEquals("QNAME_DISPLAY_MODE_BELOW_NAME", properties(model.path("views").get(1)).path("QNAME_DISPLAY_MODE").asText());
        assertTrue(properties(model.path("views").get(2)).path("QNAME_DISPLAY_MODE").isMissingNode());
        assertEquals(semantic, model.path("elements").toString() + model.path("relations"));
    }

    @Test
    void requirementRelationRowsFollowDependencyDirectionAndStayHiddenPerView() throws Exception {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/XMI" xmlns:s="urn:sysml">
              <packagedElement xmi:type="uml:Class" xmi:id="source" name="Source Requirement"/>
              <packagedElement xmi:type="uml:Class" xmi:id="derived" name="Derived Requirement"/>
              <packagedElement xmi:type="uml:Class" xmi:id="satisfier" name="Controller"/>
              <packagedElement xmi:type="uml:Class" xmi:id="refiner" name="Design"/>
              <packagedElement xmi:type="uml:Abstraction" xmi:id="derive" client="derived" supplier="source"/>
              <s:DeriveReqt base_Abstraction="derive"/>
              <packagedElement xmi:type="uml:Abstraction" xmi:id="satisfy" client="satisfier" supplier="source"/>
              <s:Satisfy base_Abstraction="satisfy"/>
              <packagedElement xmi:type="uml:Abstraction" xmi:id="refine" client="refiner" supplier="source"/>
              <s:Refine base_Abstraction="refine"/>
              <s:Requirement base_Class="source" Id="1" Text="Keep the cart upright"/>
              <s:Requirement base_Class="derived" Id="1.1"/>
              <tag name="sysml:Requirement:Derived" tagID="tag-derived"/>
              <tag name="sysml:Requirement:SatisfiedBy" tagID="tag-satisfied"/>
              <tag name="sysml:Requirement:RefinedBy" tagID="tag-refined"/>
              <tag name="sysml:Requirement:DerivedFrom" tagID="tag-from"/>
              <filePart><mdOwnedViews>
                <mdElement xmi:id="shown" elementClass="Class"><elementID xmi:idref="source"/><geometry>0,0,200,80</geometry></mdElement>
                <mdElement xmi:id="hidden" elementClass="Class"><elementID xmi:idref="source"/><geometry>0,100,200,80</geometry>
                  <compartment xmi:value="tag-derived^tag-satisfied^tag-refined" compartmentID="TAGGED_VALUES2"/></mdElement>
                <mdElement xmi:id="child" elementClass="Class"><elementID xmi:idref="derived"/><geometry>0,200,200,80</geometry></mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        var model = mapper.readTree("""
            {"elements":[{"id":"source","metaClass":"uml:Class"},{"id":"derived","metaClass":"uml:Class"}],"relations":[],
             "views":[{"id":"shown","modelElementId":"source","bounds":"0,0,200,80"},
                      {"id":"hidden","modelElementId":"source","bounds":"0,100,200,80"},
                      {"id":"child","modelElementId":"derived","bounds":"0,200,200,80"}]}
            """);
        String semantics = model.path("elements").toString();
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        JsonNode shown = mapper.readTree(model.path("views").get(0).path("style").path("mdRequirementRelations").asText());
        assertEquals(3, shown.size());
        assertEquals("Derived", shown.get(0).path("name").asText());
        assertEquals("Derived Requirement", shown.get(0).path("value").asText());
        assertEquals("tag-derived", shown.get(0).path("propertyId").asText());
        assertEquals("RefinedBy", shown.get(1).path("name").asText());
        assertEquals("Design", shown.get(1).path("value").asText());
        assertEquals("SatisfiedBy", shown.get(2).path("name").asText());
        assertEquals("Controller", shown.get(2).path("value").asText());
        // The view that hides those tags must not receive the panel at all.
        assertFalse(model.path("views").get(1).path("style").has("mdRequirementRelations"));
        JsonNode child = mapper.readTree(model.path("views").get(2).path("style").path("mdRequirementRelations").asText());
        assertEquals("DerivedFrom", child.get(0).path("name").asText());
        assertEquals("Source Requirement", child.get(0).path("value").asText());
        assertEquals("1", model.path("views").get(0).path("style").path("mdRequirementId").asText());
        assertEquals("[\"Requirement\"]", model.path("views").get(0).path("style").path("mdSourceStereotypes").asText());
        assertEquals(semantics, model.path("elements").toString());
        assertEquals("0,100,200,80", model.path("views").get(1).path("bounds").asText());
    }

    @Test
    void appliedClassStereotypeTagsKeepSourceLiteralsAndDeclaredVisibility() throws Exception {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/XMI" xmlns:p="urn:custom">
              <packagedElement xmi:type="uml:Class" xmi:id="widget" name="Widget"/>
              <packagedElement xmi:type="uml:Component" xmi:id="dialog" name="Dialog"/>
              <packagedElement xmi:type="uml:Stereotype" xmi:id="labelStereo" name="Label">
                <ownedAttribute xmi:id="tag-text" name="Text" type="str"/>
                <ownedAttribute xmi:id="tag-inactive" name="Inactive" type="bool"/>
                <ownedAttribute xmi:id="tag-count" name="count" type="int"/>
                <ownedAttribute xmi:id="tag-secret" name="secret" type="str" visibility="private"/>
              </packagedElement>
              <packagedElement xmi:type="uml:PrimitiveType" xmi:id="str" name="String"/>
              <packagedElement xmi:type="uml:PrimitiveType" xmi:id="bool" name="Boolean"/>
              <packagedElement xmi:type="uml:PrimitiveType" xmi:id="int" name="Integer"/>
              <p:Label base_Class="widget" Text="k1:" Inactive="false" count="2" secret="hidden"/>
              <p:Frame base_Component="dialog" minimize="true" Title="Dialog"/>
              <tag name="p:Frame:minimize" tagID="tag-min"/>
              <tag name="p:Frame:Title" tagID="tag-title"/>
              <filePart><mdOwnedViews>
                <mdElement xmi:id="widgetView" elementClass="Class"><elementID xmi:idref="widget"/><geometry>0,0,120,60</geometry></mdElement>
                <mdElement xmi:id="dialogView" elementClass="Class"><elementID xmi:idref="dialog"/><geometry>0,80,120,60</geometry></mdElement>
                <mdElement xmi:id="offView" elementClass="Class"><elementID xmi:idref="dialog"/><geometry>0,160,120,60</geometry>
                  <properties><mdElement elementClass="ChoiceProperty"><propertyID>TAGGED_VALUES_DISPLAY_MODE</propertyID>
                    <value xmi:value="DO_NOT_DISPLAY"/></mdElement></properties></mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        var model = mapper.readTree("""
            {"elements":[],"relations":[],"views":[
              {"id":"widgetView","modelElementId":"widget","bounds":"0,0,120,60"},
              {"id":"dialogView","modelElementId":"dialog","bounds":"0,80,120,60"},
              {"id":"offView","modelElementId":"dialog","bounds":"0,160,120,60"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        JsonNode widgetStyle = model.path("views").get(0).path("style");
        assertEquals("[\"Label\"]", widgetStyle.path("mdSourceStereotypes").asText());
        JsonNode tags = mapper.readTree(widgetStyle.path("mdElementTags").asText());
        assertEquals(3, tags.size());
        assertEquals("count", tags.get(0).path("name").asText());
        assertEquals("2", tags.get(0).path("value").asText());
        assertEquals("Inactive", tags.get(1).path("name").asText());
        assertEquals("false", tags.get(1).path("value").asText());
        assertEquals("Text", tags.get(2).path("name").asText());
        assertEquals("\"k1:\"", tags.get(2).path("value").asText());
        assertEquals("tag-text", tags.get(2).path("propertyId").asText());
        assertEquals("Label", tags.get(2).path("stereotype").asText());
        JsonNode frameTags = mapper.readTree(model.path("views").get(1).path("style").path("mdElementTags").asText());
        assertEquals("minimize", frameTags.get(0).path("name").asText());
        assertEquals("", frameTags.get(0).path("value").asText());
        assertEquals("\"Dialog\"", frameTags.get(1).path("value").asText());
        // DO_NOT_DISPLAY means MagicDraw draws no tag panel, so the field must be absent rather than empty.
        assertFalse(model.path("views").get(2).path("style").has("mdElementTags"));
        assertTrue(model.path("elements").isEmpty());
    }

    @Test
    void directedFeatureDirectionFeedsAttributeRowsAndQueryCalloutWithoutConnectorGuessing() throws Exception {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/XMI" xmlns:s="urn:sysml">
              <packagedElement xmi:type="uml:Class" xmi:id="iface" name="IDrive">
                <ownedAttribute xmi:type="uml:Property" xmi:id="torque" name="torque"/>
                <ownedAttribute xmi:type="uml:Property" xmi:id="angle" name="angle"/>
                <ownedAttribute xmi:type="uml:Property" xmi:id="plain" name="plain"/>
              </packagedElement>
              <s:DirectedFeature base_Feature="torque" featureDirection="provided"/>
              <s:DirectedFeature base_Feature="angle" featureDirection="required"/>
              <filePart><mdOwnedViews>
                <mdElement xmi:id="ifaceView" elementClass="Class"><elementID xmi:idref="iface"/><geometry>0,0,200,80</geometry></mdElement>
                <mdElement xmi:id="callout" elementClass="Note"><elementID xmi:idref="angle"/><geometry>0,100,120,44</geometry>
                  <elementProperties xmi:value="QPROP:Element:featureDirection"/></mdElement>
                <mdElement xmi:id="plainNote" elementClass="Note"><elementID xmi:idref="plain"/><geometry>0,160,120,44</geometry>
                  <elementProperties xmi:value="QPROP:Element:featureDirection"/></mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        var model = mapper.readTree("""
            {"elements":[{"id":"iface","metaClass":"uml:Class"}],"relations":[],"views":[
              {"id":"ifaceView","modelElementId":"iface","bounds":"0,0,200,80"},
              {"id":"callout","modelElementId":"angle","bounds":"0,100,120,44"},
              {"id":"plainNote","modelElementId":"plain","bounds":"0,160,120,44"}]}
            """);
        String semantics = model.path("elements").toString();
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        JsonNode notations = mapper.readTree(model.path("views").get(0).path("style").path("mdAttributeNotations").asText());
        assertEquals("provided", notations.path("torque").path("direction").asText());
        assertEquals("required", notations.path("angle").path("direction").asText());
        assertFalse(notations.has("plain"));
        JsonNode callout = model.path("views").get(1).path("style");
        assertEquals("Feature Direction", callout.path("mdPropertyCalloutLabel").asText());
        JsonNode rows = mapper.readTree(callout.path("mdPropertyCallout").asText());
        assertEquals(1, rows.size());
        assertEquals("\"required\"", rows.get(0).path("name").asText());
        assertEquals("angle", rows.get(0).path("id").asText());
        // A feature without a DirectedFeature application stays without a callout.
        assertFalse(model.path("views").get(2).path("style").has("mdPropertyCallout"));
        assertEquals("[{\"id\":\"iface\",\"metaClass\":\"uml:Class\"}]", semantics);
    }

    @Test
    void realPendulumTagPanelsStayHiddenWhereTheSourceHidesThem() throws Exception {
        String fixture = System.getProperty("presentation.pendulum.fixture"), source = System.getProperty("presentation.pendulum.source");
        assumeTrue(fixture != null && source != null);
        JsonNode model = mapper.readTree(Files.readString(Path.of(fixture)));
        String semantics = model.path("elements").toString(), relations = model.path("relations").toString();
        java.util.Map<String, String> bounds = new java.util.HashMap<>();
        for (JsonNode view : model.path("views")) bounds.put(view.path("id").asText(), view.path("bounds").asText());
        ModelPresentationReader.enrich(model, ModelSourceConverter.toParserPayload(Files.readAllBytes(Path.of(source)), source), mapper);
        int requirementViews = 0, widgetViews = 0, callouts = 0, directionRows = 0;
        for (JsonNode view : model.path("views")) {
            JsonNode style = view.path("style");
            String id = view.path("id").asText();
            assertEquals(bounds.get(id), view.path("bounds").asText());
            // MagicDraw reports every Requirement relation row as hidden for this package; do not force them out.
            assertFalse(style.has("mdRequirementRelations"), "unexpected visible relation rows on " + id);
            if (!style.path("mdRequirementId").isMissingNode()) {
                requirementViews++;
                assertEquals("[\"Requirement\"]", style.path("mdSourceStereotypes").asText());
            }
            if ("_17_0_4_17530432_1367766183197_563137_23017".equals(view.path("diagramId").asText())) {
                widgetViews++;
                assertFalse(style.has("mdElementTags"), "DO_NOT_DISPLAY view still carried a tag panel: " + id);
            }
            if ("Feature Direction".equals(style.path("mdPropertyCalloutLabel").asText())) {
                callouts++;
                String value = mapper.readTree(style.path("mdPropertyCallout").asText()).get(0).path("name").asText();
                assertTrue(java.util.Set.of("\"required\"", "\"provided\"").contains(value));
            }
            if (!style.path("mdAttributeNotations").isMissingNode())
                for (JsonNode row : mapper.readTree(style.path("mdAttributeNotations").asText()))
                    if (row.has("direction")) {
                        directionRows++;
                        assertTrue(java.util.Set.of("provided", "required").contains(row.path("direction").asText()));
                    }
        }
        assertEquals(6, requirementViews);
        assertEquals(19, widgetViews);
        assertEquals(12, callouts);
        assertEquals(16, directionRows);
        assertEquals(semantics, model.path("elements").toString());
        assertEquals(relations, model.path("relations").toString());
        Files.writeString(Path.of(fixture + ".tag-panels.json"), mapper.writeValueAsString(model));
        System.out.println("Pendulum tag panels: requirementViews=" + requirementViews + " widgetViews=" + widgetViews
            + " featureDirectionCallouts=" + callouts + " directionRows=" + directionRows);
    }

    @Test
    void realMultiMediaPresentationWhenSupplied() throws Exception {
        String fixture = System.getProperty("presentation.multimedia.fixture"), source = System.getProperty("presentation.multimedia.source");
        assumeTrue(fixture != null && source != null);
        JsonNode model = mapper.readTree(Files.readString(Path.of(fixture)));
        String semantics = model.path("elements").toString(), relations = model.path("relations").toString();
        java.util.Map<String, String> bounds = new java.util.HashMap<>();
        for (JsonNode view : model.path("views")) bounds.put(view.path("id").asText(), view.path("bounds").asText());
        ModelPresentationReader.enrich(model, ModelSourceConverter.toParserPayload(Files.readAllBytes(Path.of(source)), source), mapper);
        int shapes = 0, multiStereotypeClasses = 0, timedActions = 0, durationRows = 0, assignComments = 0, referenceRows = 0;
        int pins = 0, silentPins = 0;
        String cpuStereotypes = "";
        for (JsonNode view : model.path("views")) {
            JsonNode style = view.path("style");
            assertEquals(bounds.get(view.path("id").asText()), view.path("bounds").asText());
            String kind = view.path("kind").asText();
            if ("DiagramShape".equals(kind)) {
                shapes++;
                JsonNode overview = mapper.readTree(style.path("mdDiagramOverview").asText());
                assertEquals(1.0, overview.path("scale").asDouble(), 0.0001);
                JsonNode properties = mapper.readTree(style.path("mdDisplayProperties").asText());
                // The source style enables the header and never values the name switch, so the native
                // default (name on, overview content off) applies: native prints the target diagram
                // name under the icon and no miniature of the target.
                assertEquals("true", properties.path("SHOW_DIAGRAM_HEADER").asText());
                assertEquals("true", properties.path("SHOW_DIAGRAM_NAME").asText());
                assertEquals("false", properties.path("SHOW_DIAGRAM_OVERVIEW_CONTENT").asText());
                // Native prints all 16 reference names even though the referenced diagram's own
                // overview switches stay off; the shape's own name visibility is separate.
                assertEquals("true", style.path("mdDiagramNameVisible").asText());
            }
            if ("Class".equals(kind) && style.has("mdSourceStereotypes")) {
                JsonNode stereotypes = mapper.readTree(style.path("mdSourceStereotypes").asText());
                if (stereotypes.size() > 1) multiStereotypeClasses++;
                String name = "";
                for (JsonNode element : model.path("elements"))
                    if (element.path("id").asText().equals(view.path("modelElementId").asText())) name = element.path("name").asText();
                if ("CPU".equals(name)) cpuStereotypes = style.path("mdSourceStereotypes").asText();
            }
            if ("Pin".equals(kind)) {
                pins++;
                JsonNode properties = mapper.readTree(style.path("mdDisplayProperties").asText());
                assertEquals("false", properties.path("SHOW_NAME").asText());
                // The pin carries its own (empty) label set, so the viewer must not print a name.
                assertEquals("[]", style.path("mdSourceLabels").asText());
                silentPins++;
            }
            if ("OpaqueAction".equals(kind) && "[\"TimedProcessing\"]".equals(style.path("mdSourceStereotypes").asText())) {
                timedActions++;
                for (JsonNode tag : mapper.readTree(style.path("mdElementTags").asText())) {
                    assertEquals("duration", tag.path("name").asText());
                    durationRows++;
                }
            }
            if ("Comment".equals(kind)) {
                JsonNode commentStereotypes = mapper.readTree(style.path("mdSourceStereotypes").asText());
                assertFalse(commentStereotypes.isEmpty(), "comment view carried no keyword");
                for (JsonNode stereotype : commentStereotypes)
                    assertFalse("HyperlinkOwner".equals(stereotype.asText()), "internal link profile printed as a keyword");
            }
            if ("Comment".equals(kind) && style.has("mdCommentTags")) {
                assignComments++;
                for (JsonNode tag : mapper.readTree(style.path("mdCommentTags").asText())) {
                    referenceRows++;
                    assertEquals("Assign", tag.path("stereotype").asText());
                    assertEquals("reference", tag.path("kind").asText());
                    // Native prints {from = videoFilter, to = coProcessor}: names, never element ids.
                    for (String token : tag.path("value").asText().split("[,\\s]+"))
                        assertFalse(token.startsWith("_"), "comment tag value is an element id: " + token);
                }
            }
        }
        assertEquals(16, shapes);
        assertEquals(23, multiStereotypeClasses);
        assertEquals("[\"HwProcessor\",\"Block\"]", cpuStereotypes);
        assertEquals(15, timedActions);
        // Native shows exactly ten duration rows: the other TimedProcessing symbols hide the panel.
        assertEquals(10, durationRows);
        assertEquals(15, pins);
        assertEquals(15, silentPins);
        assertEquals(10, assignComments);
        assertEquals(20, referenceRows);
        assertEquals(semantics, model.path("elements").toString());
        assertEquals(relations, model.path("relations").toString());
        Files.writeString(Path.of(fixture + ".enriched.json"), mapper.writeValueAsString(model));
        System.out.println("MultiMedia: shapes=" + shapes + " multiStereotypeClasses=" + multiStereotypeClasses
            + " timedActions=" + timedActions + " durationRows=" + durationRows
            + " assignComments=" + assignComments + " referenceTagRows=" + referenceRows);
    }

    @Test
    void declaredStereotypeBasesKeepSourceOrderAndPrintDeclaredNames() {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001" xmlns:prof="http://example.com/prof">
              <packagedElement xmi:type="uml:Class" xmi:id="c" name="Spacecraft">
                <ownedAttribute xmi:type="uml:Property" xmi:id="mass" name="mass"/>
                <ownedAttribute xmi:type="uml:Property" xmi:id="cnt" name="count">
                  <lowerValue xmi:type="uml:LiteralInteger" xmi:value="1"/>
                  <upperValue xmi:type="uml:LiteralUnlimitedNatural" xmi:value="*"/>
                </ownedAttribute>
              </packagedElement>
              <packagedElement xmi:type="uml:Stereotype" xmi:id="so" name="system of interest"/>
              <packagedElement xmi:type="uml:Stereotype" xmi:id="val" name="ValueProperty"/>
              <prof:Block xmi:id="a1" base_Class="c"/>
              <prof:system_of_interest xmi:id="a2" base_Element="c"/>
              <prof:tpm xmi:id="a3" base_Element="mass"/>
              <prof:ValueProperty xmi:id="a4" base_Property="mass"/>
              <filePart><mdOwnedViews>
                <mdElement xmi:id="v" elementClass="Class"><elementID xmi:idref="c"/>
                  <geometry>0,0,200,80</geometry></mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[{"id":"c"}],"views":[{"id":"v","kind":"Class","modelElementId":"c","bounds":"0,0,200,80"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        JsonNode style = model.path("views").get(0).path("style");
        // base_Element applications join the same source order as base_Class ones, and the printed
        // keyword uses the declared stereotype name (system_of_interest -> system of interest).
        assertEquals("[\"Block\",\"system of interest\"]", style.path("mdSourceStereotypes").asText());
        JsonNode notations = mapper.readTree(style.path("mdAttributeNotations").asText());
        assertEquals("tpm", notations.path("mass").path("keyword").asText());
        // ValueProperty only classifies the values compartment and must not print as a keyword.
        assertEquals("", notations.path("mass").path("tag").asText());
        assertEquals("1..*", notations.path("cnt").path("multiplicity").asText());
    }

    @Test
    void multiplicityAndInheritedSignFollowTheSourceSymbol() {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001" xmlns:prof="http://example.com/prof">
              <packagedElement xmi:type="uml:Class" xmi:id="base">
                <ownedAttribute xmi:type="uml:Property" xmi:id="size" name="size">
                  <upperValue xmi:type="uml:LiteralUnlimitedNatural" xmi:value="*"/>
                </ownedAttribute>
              </packagedElement>
              <packagedElement xmi:type="uml:Class" xmi:id="sub"/>
              <packagedElement xmi:type="uml:Association" xmi:id="assoc">
                <ownedEnd xmi:id="role" type="base">
                  <lowerValue xmi:type="uml:LiteralInteger" xmi:value="0"/>
                  <upperValue xmi:type="uml:LiteralInteger" xmi:value="1"/>
                </ownedEnd>
                <ownedEnd xmi:id="role2" type="sub"/>
              </packagedElement>
              <packagedElement xmi:type="uml:Property" xmi:id="partp" name="tank">
                <lowerValue xmi:type="uml:LiteralInteger" xmi:value="1"/>
                <upperValue xmi:type="uml:LiteralInteger" xmi:value="2"/>
              </packagedElement>
              <prof:tpm xmi:id="t" base_Element="size"/>
              <filePart><mdOwnedViews>
                <mdElement xmi:id="cv" elementClass="Class"><elementID xmi:idref="sub"/><geometry>0,0,200,100</geometry>
                  <mdOwnedViews><mdElement elementClass="COMPARTMENT_ID_VALUES_compartmentChildren">
                    <mdElement xmi:id="av" elementClass="Attribute"><elementID xmi:idref="size"/>
                      <geometry>6,60,80,12</geometry></mdElement>
                  </mdElement></mdOwnedViews>
                </mdElement>
                <mdElement xmi:id="ev" elementClass="Association"><elementID xmi:idref="assoc"/>
                  <geometry>100,100;100,20;</geometry><mdOwnedViews>
                    <mdElement elementClass="Role"><elementID xmi:idref="role"/><geometry>95,90,10,10</geometry></mdElement>
                    <mdElement elementClass="Role"><elementID xmi:idref="role2"/><geometry>95,20,10,10</geometry></mdElement>
                  </mdOwnedViews></mdElement>
                <mdElement xmi:id="pv" elementClass="Part"><elementID xmi:idref="partp"/>
                  <geometry>0,120,80,40</geometry></mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[{"id":"sub"},{"id":"size"},{"id":"partp"}],"views":[
              {"id":"cv","kind":"Class","modelElementId":"sub","bounds":"0,0,200,100"},
              {"id":"av","kind":"Attribute","modelElementId":"size","bounds":"6,60,80,12"},
              {"id":"ev","kind":"Association","modelElementId":"assoc","bounds":"100,100;100,20;"},
              {"id":"pv","kind":"Part","modelElementId":"partp","bounds":"0,120,80,40"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        JsonNode attribute = model.path("views").get(1).path("style");
        // The property is owned by the supertype, so its symbol prints MagicDraw's "^" sign.
        assertEquals("true", attribute.path("mdInheritedSign").asText());
        assertEquals("[\"tpm\"]", attribute.path("mdSourceStereotypes").asText());
        assertEquals("1..*", attribute.path("mdMultiplicity").asText());
        JsonNode ends = mapper.readTree(model.path("views").get(2).path("style").path("mdAssociationEnds").asText());
        String start = "start".equals(ends.get(0).path("at").asText()) ? ends.get(0).path("multiplicity").asText() : ends.get(1).path("multiplicity").asText();
        String end = "start".equals(ends.get(0).path("at").asText()) ? ends.get(1).path("multiplicity").asText() : ends.get(0).path("multiplicity").asText();
        assertEquals("0..1", start);
        assertEquals("", end);
        assertEquals("1..2", model.path("views").get(3).path("style").path("mdMultiplicity").asText());
    }

    @Test
    void messageNumbersDefaultOnAndSelfMessagesJoinTheSourceOrder() {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001">
              <filePart><mdOwnedViews>
                <mdElement xmi:id="f1" elementClass="DiagramFrame"><elementID xmi:idref="d1"/>
                  <geometry>0,0,400,300</geometry></mdElement>
                <mdElement xmi:id="m1" elementClass="SeqMessage"><elementID xmi:idref="msg1"/>
                  <geometry>10,50;200,50;</geometry><mdOwnedViews>
                    <mdElement elementClass="MessageSignature"><geometry>20,40,60,12</geometry><text>first()</text></mdElement>
                  </mdOwnedViews></mdElement>
                <mdElement xmi:id="m2" elementClass="SeqMessage"><elementID xmi:idref="msg2"/>
                  <geometry>10,90;200,90;</geometry><mdOwnedViews>
                    <mdElement elementClass="MessageSignature"><geometry>20,80,60,12</geometry><text>second()</text></mdElement>
                  </mdOwnedViews></mdElement>
                <mdElement xmi:id="s1" elementClass="SeqSelfMessage"><elementID xmi:idref="msg3"/>
                  <geometry>10,130;40,130;40,110;10,110;</geometry><mdOwnedViews>
                    <mdElement elementClass="MessageSignature"><geometry>20,120,60,12</geometry><text>self()</text></mdElement>
                  </mdOwnedViews></mdElement>
              </mdOwnedViews></filePart>
              <filePart><mdOwnedViews>
                <mdElement xmi:id="f2" elementClass="DiagramFrame"><elementID xmi:idref="d2"/>
                  <geometry>0,0,300,200</geometry><properties>
                    <mdElement elementClass="BooleanProperty"><propertyID>SHOW_MESSAGE_NUMBERS</propertyID><value xmi:value="false"/></mdElement>
                  </properties></mdElement>
                <mdElement xmi:id="m3" elementClass="SeqMessage"><elementID xmi:idref="msg4"/>
                  <geometry>10,50;150,50;</geometry><mdOwnedViews>
                    <mdElement elementClass="MessageSignature"><geometry>20,40,60,12</geometry><text>plain()</text></mdElement>
                  </mdOwnedViews></mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[],"views":[
              {"id":"m1","kind":"SeqMessage","modelElementId":"msg1","diagramId":"d1","bounds":"10,50;200,50;"},
              {"id":"m2","kind":"SeqMessage","modelElementId":"msg2","diagramId":"d1","bounds":"10,90;200,90;"},
              {"id":"s1","kind":"SeqSelfMessage","modelElementId":"msg3","diagramId":"d1","bounds":"10,130;40,130;40,110;10,110;"},
              {"id":"m3","kind":"SeqMessage","modelElementId":"msg4","diagramId":"d2","bounds":"10,50;150,50;"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        JsonNode first = mapper.readTree(model.path("views").get(0).path("style").path("mdSourceLabels").asText());
        JsonNode self = mapper.readTree(model.path("views").get(2).path("style").path("mdSourceLabels").asText());
        JsonNode hidden = mapper.readTree(model.path("views").get(3).path("style").path("mdSourceLabels").asText());
        // Numbering is a native default: an absent switch still numbers.
        assertEquals("1: first()", first.get(0).path("text").asText());
        assertEquals("3: self()", self.get(0).path("text").asText());
        // An explicit false on the diagram turns it off.
        assertEquals("plain()", hidden.get(0).path("text").asText());
    }

    @Test
    void signalActionsAndStateInvariantsReadTheirSourceText() {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001">
              <packagedElement xmi:type="uml:Signal" xmi:id="sig" name="On Orbit"/>
              <packagedElement xmi:type="uml:SignalEvent" xmi:id="evt" signal="sig"/>
              <packagedElement xmi:type="uml:AcceptEventAction" xmi:id="acc">
                <trigger xmi:type="uml:Trigger" xmi:id="tr" event="evt"/></packagedElement>
              <packagedElement xmi:type="uml:SendSignalAction" xmi:id="send" signal="sig"/>
              <subvertex xmi:type="uml:State" xmi:id="st" name="on"/>
              <packagedElement xmi:type="uml:StateInvariant" xmi:id="si">
                <invariant xmi:type="uml:Constraint" xmi:id="con">
                  <xmi:Extension><modelExtension>
                    <specification xmi:type="uml:ElementValue" element="st"/>
                  </modelExtension></xmi:Extension>
                </invariant></packagedElement>
              <filePart><mdOwnedViews>
                <mdElement xmi:id="va" elementClass="SignalAction"><elementID xmi:idref="acc"/><geometry>0,0,100,40</geometry></mdElement>
                <mdElement xmi:id="vs" elementClass="SignalAction"><elementID xmi:idref="send"/><geometry>0,60,100,40</geometry></mdElement>
                <mdElement xmi:id="vi" elementClass="StateInvariant"><elementID xmi:idref="si"/><geometry>0,120,100,20</geometry></mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[{"id":"acc","metaClass":"uml:AcceptEventAction"},{"id":"send","metaClass":"uml:SendSignalAction"}],"views":[
              {"id":"va","kind":"SignalAction","modelElementId":"acc","bounds":"0,0,100,40"},
              {"id":"vs","kind":"SignalAction","modelElementId":"send","bounds":"0,60,100,40"},
              {"id":"vi","kind":"StateInvariant","modelElementId":"si","bounds":"0,120,100,20"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        // A receive action names the signal carried by its trigger event.
        assertEquals("On Orbit", model.path("views").get(0).path("style").path("mdActionName").asText());
        assertEquals("On Orbit", model.path("views").get(1).path("style").path("mdActionName").asText());
        // The invariant text is the referenced element's displayed name.
        assertEquals("on", model.path("views").get(2).path("style").path("mdSourceText").asText());
    }

    @Test
    void partMultiplicityReadsEmptyLowerAndNestedUpperBounds() {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001">
              <packagedElement xmi:type="uml:Class" xmi:id="owner">
                <ownedAttribute xmi:type="uml:Property" xmi:id="g" name="g" aggregation="shared">
                  <lowerValue xmi:type="uml:LiteralInteger" xmi:id="lo"/>
                  <xmi:Extension><modelExtension>
                    <upperValue xmi:type="uml:LiteralUnlimitedNatural" xmi:id="up" value="1"/>
                  </modelExtension></xmi:Extension>
                </ownedAttribute>
              </packagedElement>
              <filePart><mdOwnedViews>
                <mdElement xmi:id="pv" elementClass="Part"><elementID xmi:idref="g"/><geometry>10,10,100,20</geometry></mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[],"relations":[],"diagrams":[],"views":[
              {"id":"pv","kind":"Part","modelElementId":"g","bounds":"10,10,100,20"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        // An explicit empty lowerValue is 0; the migrated upperValue is still 1.
        assertEquals("0..1", model.path("views").get(0).path("style").path("mdMultiplicity").asText());
        assertTrue(model.path("elements").isEmpty());
    }

    @Test
    void adjunctPropertyKeepsAdjunctKeywordAndEmptyPrincipalTag() {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001" xmlns:sysml="urn:sysml">
              <packagedElement xmi:type="uml:Class" xmi:id="owner">
                <ownedAttribute xmi:type="uml:Property" xmi:id="adj"/>
              </packagedElement>
              <packagedElement xmi:type="uml:Activity" xmi:id="act">
                <node xmi:type="uml:CallBehaviorAction" xmi:id="principal"/>
              </packagedElement>
              <sysml:AdjunctProperty xmi:id="app" base_Property="adj" principal="principal"/>
              <filePart><mdOwnedViews>
                <mdElement xmi:id="cv" elementClass="Class"><elementID xmi:idref="owner"/><geometry>0,0,200,120</geometry></mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[],"relations":[],"diagrams":[],"views":[
              {"id":"cv","kind":"Class","modelElementId":"owner","bounds":"0,0,200,120"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        JsonNode row = mapper.readTree(model.path("views").get(0).path("style").path("mdAttributeNotations").asText()).path("adj");
        assertEquals("adjunct", row.path("keyword").asText());
        assertEquals("principal", row.path("tag").asText());
        // The principal action is unnamed, so the source row still prints "{principal = }".
        assertEquals("", row.path("value").asText());
        assertTrue(row.has("value"));
        assertTrue(model.path("elements").isEmpty());
    }

    @Test
    void classifierCompartmentMembersKeepSourceOrderInheritanceAndVisibility() {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001">
              <packagedElement xmi:type="uml:Class" xmi:id="base">
                <ownedAttribute xmi:type="uml:Property" xmi:id="a" name="a"/>
                <ownedAttribute xmi:type="uml:Property" xmi:id="b" name="b"/>
              </packagedElement>
              <packagedElement xmi:type="uml:Class" xmi:id="sub">
                <ownedAttribute xmi:type="uml:Property" xmi:id="c" name="c"/>
              </packagedElement>
              <filePart><mdOwnedViews>
                <mdElement xmi:id="cv" elementClass="Class"><elementID xmi:idref="sub"/><geometry>0,0,200,160</geometry>
                  <mdOwnedViews><mdElement elementClass="COMPARTMENT_ID_VALUES_compartmentChildren">
                    <mdElement xmi:id="va" elementClass="Attribute"><elementID xmi:idref="a"/><geometry>4,40,100,12</geometry></mdElement>
                    <mdElement xmi:id="vb" elementClass="Attribute"><elementID xmi:idref="b"/><geometry>4,52,100,12</geometry><visible xmi:value="false"/></mdElement>
                    <mdElement xmi:id="vc" elementClass="Attribute"><elementID xmi:idref="c"/><geometry>4,64,100,12</geometry></mdElement>
                  </mdElement></mdOwnedViews>
                </mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[],"relations":[],"diagrams":[],"views":[
              {"id":"cv","kind":"Class","modelElementId":"sub","bounds":"0,0,200,160"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        JsonNode values = mapper.readTree(model.path("views").get(0).path("style").path("mdCompartmentMembers").asText()).path("values");
        assertEquals(3, values.size());
        assertEquals("va", values.get(0).path("id").asText());
        assertEquals("a", values.get(0).path("elementId").asText());
        assertEquals("true", values.get(0).path("inherited").asText());
        assertEquals("true", values.get(0).path("visible").asText());
        assertEquals("true", values.get(1).path("inherited").asText());
        assertEquals("false", values.get(1).path("visible").asText());
        assertEquals("false", values.get(2).path("inherited").asText());
        assertEquals("4,40,100,12", values.get(0).path("bounds").asText());
        assertTrue(model.path("elements").isEmpty());
    }

    @Test
    void externalInstanceResolvesFilePartSemanticsAndAppliedStereotype() {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001">
              <packagedElement xmi:type="uml:Stereotype" xmi:id="Unit" name="Unit"/>
              <!-- Library snapshot lives in a separate file part, as in an .mdzip. -->
              <filePart><packagedElement xmi:type="uml:InstanceSpecification" xmi:id="rad" name="radian">
                <appliedStereotypeInstance><classifier href="#Unit"/></appliedStereotypeInstance>
              </packagedElement></filePart>
              <filePart><mdOwnedViews>
                <mdElement xmi:id="iv" elementClass="InstanceSpecification">
                  <elementID href="ISO-80000.mdzip#rad"/><geometry>441,518,237,120</geometry>
                </mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[],"relations":[],"diagrams":[],"views":[
              {"id":"iv","kind":"InstanceSpecification","modelElementId":"rad","bounds":"441,518,237,120"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        JsonNode spec = mapper.readTree(model.path("views").get(0).path("style").path("mdInstanceSpecification").asText());
        assertEquals("radian", spec.path("name").asText());
        assertEquals("Unit", spec.path("stereotypes").get(0).asText());
        assertTrue(spec.path("classifiers").isEmpty());
        // The package does not carry the external classifier or slots; no name is invented.
        assertTrue(spec.path("slots").isEmpty());
        assertTrue(model.path("elements").isEmpty());
    }

    @Test
    void standaloneNotesNestedUnderSwimlaneCellsJoinTheDiagramFrame() {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001">
              <filePart><mdOwnedViews>
                <mdElement xmi:id="frame" elementClass="DiagramFrame"><elementID xmi:idref="d1"/>
                  <geometry>0,0,600,400</geometry></mdElement>
                <mdElement xmi:id="lane" elementClass="Swimlane"><geometry>0,20,600,380</geometry>
                  <mdOwnedViews><mdElement xmi:id="cell" elementClass="SwimlaneCell"><geometry>0,20,200,380</geometry>
                    <mdOwnedViews><mdElement xmi:id="note" elementClass="Note"><geometry>20,80,120,40</geometry>
                      <text>Add communicate with LV</text></mdElement></mdOwnedViews>
                  </mdElement></mdOwnedViews>
                </mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[],"relations":[],"diagrams":[],"views":[
              {"id":"frame","kind":"DiagramFrame","modelElementId":"d1","bounds":"0,0,600,400"},
              {"id":"lane","kind":"Swimlane","bounds":"0,20,600,380"},
              {"id":"cell","kind":"SwimlaneCell","bounds":"0,20,200,380"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        JsonNode notes = mapper.readTree(model.path("views").get(0).path("style").path("mdSourceNotes").asText());
        assertEquals(1, notes.size());
        assertEquals("note", notes.get(0).path("id").asText());
        assertEquals("Add communicate with LV", notes.get(0).path("style").path("mdSourceText").asText());
        assertTrue(model.path("elements").isEmpty());
    }

    @Test
    void legendShapeReadsNamedItemsAndSourceAdornmentColors() {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001">
              <packagedElement xmi:type="uml:Class" xmi:id="legend" name="Interconnection">
                <ownedRule xmi:id="r1" name="Data"/>
                <ownedRule xmi:id="r2" name="Power"/>
              </packagedElement>
              <LegendItem xmi:id="li1" base_Constraint="r1" adornment="&lt;adornment fillColor=&quot;-bdbdbe&quot; penColor=&quot;-1000000&quot; useFill=&quot;YES&quot;/&gt;"/>
              <LegendItem xmi:id="li2" base_Constraint="r2" adornment="&lt;adornment fillColor=&quot;-ff01&quot; penColor=&quot;-1000000&quot; useFill=&quot;YES&quot;/&gt;"/>
              <filePart><mdOwnedViews>
                <mdElement xmi:id="lv" elementClass="DiagramLegendShape"><elementID xmi:idref="legend"/><geometry>1841,21,100,96</geometry></mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[],"relations":[],"diagrams":[],"views":[
              {"id":"lv","kind":"DiagramLegendShape","modelElementId":"legend","bounds":"1841,21,100,96"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        JsonNode items = mapper.readTree(model.path("views").get(0).path("style").path("mdDiagramLegend").asText()).path("items");
        assertEquals(2, items.size());
        assertEquals("Data", items.get(0).path("name").asText());
        assertEquals("-bdbdbe", items.get(0).path("fillColor").asText());
        assertEquals("Power", items.get(1).path("name").asText());
        assertEquals("-ff01", items.get(1).path("fillColor").asText());
        assertTrue(model.path("elements").isEmpty());
    }

    @Test
    void implicitCompartmentsReadGeneralizationMembersRedefinesAndInheritedSign() {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001">
              <packagedElement xmi:type="uml:DataType" xmi:id="vt" name="ValueType"/>
              <packagedElement xmi:type="uml:Class" xmi:id="base">
                <ownedAttribute xmi:type="uml:Property" xmi:id="a" name="a" type="vt"/>
                <ownedAttribute xmi:type="uml:Property" xmi:id="b" name="b" type="vt"/>
              </packagedElement>
              <packagedElement xmi:type="uml:Class" xmi:id="sub">
                <generalization xmi:type="uml:Generalization" xmi:id="g" general="base"/>
                <ownedAttribute xmi:type="uml:Property" xmi:id="c" name="c" type="vt"/>
                <ownedAttribute xmi:type="uml:Property" xmi:id="b2" name="b2" type="vt">
                  <redefinedProperty xmi:idref="b"/><defaultValue xmi:type="uml:LiteralInteger" value="7"/>
                </ownedAttribute>
              </packagedElement>
              <filePart><mdOwnedViews>
                <mdElement xmi:id="cv" elementClass="Class"><elementID xmi:idref="sub"/><geometry>0,0,200,160</geometry>
                  <properties><mdElement elementClass="BooleanProperty"><propertyID>SHOW_INHERITED_SIGN</propertyID><value xmi:value="false"/></mdElement></properties>
                  <mdOwnedViews/></mdElement>
                <mdElement xmi:id="cv2" elementClass="Class"><elementID xmi:idref="sub"/><geometry>0,200,200,160</geometry>
                  <compartment compartmentID="TAGGED_VALUES"/>
                  <compartment compartmentID="COMPARTMENT_ID_VALUES" xmi:value="b2"/>
                  <mdOwnedViews/></mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[{"id":"base","stereotypes":["Block"]},{"id":"sub","stereotypes":["Block"]},
              {"id":"vt","metaClass":"uml:DataType"}],
             "relations":[],"diagrams":[],"views":[
              {"id":"cv","kind":"Class","modelElementId":"sub","bounds":"0,0,200,160"},
              {"id":"cv2","kind":"Class","modelElementId":"sub","bounds":"0,200,200,160"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        JsonNode values = mapper.readTree(model.path("views").get(0).path("style").path("mdCompartmentMembers").asText()).path("values");
        // b is redefined by b2, so the inherited b is replaced; order is parent a, then local c, b2.
        assertEquals(3, values.size());
        assertEquals("a", values.get(0).path("elementId").asText());
        assertEquals("true", values.get(0).path("inherited").asText());
        // SHOW_INHERITED_SIGN=false suppresses the sign but keeps the inherited row.
        assertEquals("false", values.get(0).path("inheritedSign").asText());
        assertEquals("c", values.get(1).path("elementId").asText());
        assertEquals("false", values.get(1).path("inherited").asText());
        assertEquals("b2", values.get(2).path("elementId").asText());
        assertEquals("b", values.get(2).path("notation").path("redefines").asText());
        assertEquals("7", values.get(2).path("notation").path("defaultValue").asText());
        assertTrue(values.get(2).path("notation").path("hasDefault").asBoolean());
        // A source compartment list is the hidden-member list, not the display order.
        JsonNode ordered = mapper.readTree(model.path("views").get(1).path("style").path("mdCompartmentMembers").asText()).path("values");
        assertEquals(2, ordered.size());
        assertEquals("a", ordered.get(0).path("elementId").asText());
        assertEquals("c", ordered.get(1).path("elementId").asText());
        assertTrue(model.path("elements").size() == 3);
    }

    @Test
    void emptyLiteralStringDefaultKeepsPresenceInAttributeNotation() {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001">
              <packagedElement xmi:type="uml:DataType" xmi:id="str" name="String"/>
              <packagedElement xmi:type="uml:Class" xmi:id="owner">
                <ownedAttribute xmi:type="uml:Property" xmi:id="p" name="spectral range" type="str">
                  <defaultValue xmi:type="uml:LiteralString" xmi:id="d"/>
                </ownedAttribute>
              </packagedElement>
              <filePart><mdOwnedViews>
                <mdElement xmi:id="cv" elementClass="Class"><elementID xmi:idref="owner"/><geometry>0,0,200,120</geometry>
                  <mdOwnedViews/></mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[],"relations":[],"diagrams":[],"views":[
              {"id":"cv","kind":"Class","modelElementId":"owner","bounds":"0,0,200,120"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        JsonNode row = mapper.readTree(model.path("views").get(0).path("style").path("mdAttributeNotations").asText()).path("p");
        assertTrue(row.path("hasDefault").asBoolean());
        assertTrue(row.has("defaultValue"));
        assertEquals("", row.path("defaultValue").asText());
    }

    @Test
    void operationStereotypeUsesSysmlLowerCamelKeywordOnlyWhenTheSwitchIsOn() {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001"
                     xmlns:sysml="http://www.omg.org/spec/SysML/20150709/SysML">
              <packagedElement xmi:type="uml:Stereotype" xmi:id="tc" name="TestCase"/>
              <packagedElement xmi:type="uml:Class" xmi:id="owner">
                <ownedOperation xmi:type="uml:Operation" xmi:id="op" name="verify mass"/>
              </packagedElement>
              <sysml:TestCase xmi:id="app" base_Operation="op"/>
              <filePart><mdOwnedViews>
                <mdElement xmi:id="cv" elementClass="Class"><elementID xmi:idref="owner"/><geometry>0,0,200,120</geometry>
                  <properties><mdElement elementClass="BooleanProperty"><propertyID>SHOW_OPERATIONS_STEREOTYPE</propertyID><value xmi:value="true"/></mdElement></properties>
                  <mdOwnedViews/></mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[],"relations":[],"diagrams":[],"views":[
              {"id":"cv","kind":"Class","modelElementId":"owner","bounds":"0,0,200,120"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        JsonNode operations = mapper.readTree(model.path("views").get(0).path("style").path("mdSourceOperations").asText());
        assertEquals("«testCase»verify mass()", operations.get(0).asText());
    }

    @Test
    void callBehaviorActionCarriesTheCalledBehaviorStereotypesInItsOwnField() {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001"
                     xmlns:sysml="http://www.omg.org/spec/SysML/20150709/SysML">
              <packagedElement xmi:type="uml:Activity" xmi:id="behavior" name="Verify Sensor Resolution"/>
              <packagedElement xmi:type="uml:Activity" xmi:id="activity">
                <node xmi:type="uml:CallBehaviorAction" xmi:id="action" behavior="behavior"/>
              </packagedElement>
              <sysml:TestCase xmi:id="app" base_Behavior="behavior"/>
              <filePart><mdOwnedViews>
                <mdElement xmi:id="av" elementClass="CallBehaviorAction"><elementID xmi:idref="action"/><geometry>10,10,120,60</geometry></mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[],"relations":[],"diagrams":[],"views":[
              {"id":"av","kind":"CallBehaviorAction","modelElementId":"action","bounds":"10,10,120,60"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        JsonNode style = model.path("views").get(0).path("style");
        assertEquals(": Verify Sensor Resolution", style.path("mdActionName").asText());
        assertEquals("[\"TestCase\"]", style.path("mdActionStereotypes").asText());
        assertFalse(style.has("mdSourceStereotypes"));
    }

    @Test
    void externalValueTypeUnitBecomesAttributeSuffixTags() {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001">
              <packagedElement xmi:type="uml:Class" xmi:id="owner">
                <ownedAttribute xmi:type="uml:Property" xmi:id="p" name="mass">
                  <type href="lib#massType"><xmi:Extension><referenceExtension referentPath="ISO::mass::mass[kilogram]" referentType="DataType"/></xmi:Extension></type>
                  <defaultValue xmi:type="uml:LiteralString" value="20"/>
                </ownedAttribute>
              </packagedElement>
              <filePart>
                <packagedElement xmi:type="uml:DataType" xmi:id="massType" name="mass[kilogram]">
                  <appliedStereotypeInstance xmi:id="asi" classifier="vt"/>
                </packagedElement>
                <packagedElement xmi:type="uml:Stereotype" xmi:id="vt" name="ValueType"/>
              </filePart>
              <filePart><mdOwnedViews>
                <mdElement xmi:id="cv" elementClass="Class"><elementID xmi:idref="owner"/><geometry>0,0,200,120</geometry><mdOwnedViews/></mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[],"relations":[],"diagrams":[],"views":[
              {"id":"cv","kind":"Class","modelElementId":"owner","bounds":"0,0,200,120"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        JsonNode row = mapper.readTree(model.path("views").get(0).path("style").path("mdAttributeNotations").asText()).path("p");
        assertEquals("20", row.path("defaultValue").asText());
        assertEquals("unit", row.path("tags").get(0).path("name").asText());
        assertEquals("kilogram", row.path("tags").get(0).path("value").asText());
    }

    @Test
    void stakeholderConcernReferenceResolvesCommentBodyIntoElementTags() {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001" xmlns:sysml="urn:sysml">
              <packagedElement xmi:type="uml:Actor" xmi:id="actor" name="Sponsor"/>
              <ownedComment xmi:type="uml:Comment" xmi:id="_concern1" body="Satisfy mission requirements"/>
              <sysml:Stakeholder xmi:id="app" base_Classifier="actor" concern="_concern1"/>
              <tag name="sysml:Stakeholder:concern" tagID="tagid"/>
              <filePart><mdOwnedViews>
                <mdElement xmi:id="av" elementClass="Actor"><elementID xmi:idref="actor"/><geometry>0,0,100,80</geometry><mdOwnedViews/></mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[],"relations":[],"diagrams":[],"views":[
              {"id":"av","kind":"Actor","modelElementId":"actor","bounds":"0,0,100,80"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        JsonNode tags = mapper.readTree(model.path("views").get(0).path("style").path("mdElementTags").asText());
        assertEquals("concern", tags.get(0).path("name").asText());
        assertEquals("Satisfy mission requirements", tags.get(0).path("value").asText());
    }

    @Test
    void enumerationLiteralsAndStereotypeBasesAreReadFromSource() {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001">
              <packagedElement xmi:type="uml:Enumeration" xmi:id="status" name="Status Kind">
                <ownedLiteral xmi:type="uml:EnumerationLiteral" xmi:id="l1" name="COTS"/>
                <ownedLiteral xmi:type="uml:EnumerationLiteral" xmi:id="l2" name="Develoed Item"/>
              </packagedElement>
              <packagedElement xmi:type="uml:Stereotype" xmi:id="allocate" name="Allocate">
                <ownedAttribute xmi:id="baseProperty" name="base_Abstraction"/>
              </packagedElement>
              <filePart><mdOwnedViews>
                <mdElement xmi:id="ev" elementClass="Enumeration"><elementID xmi:idref="status"/><geometry>0,0,140,80</geometry><mdOwnedViews/></mdElement>
                <mdElement xmi:id="sv" elementClass="Stereotype"><elementID xmi:idref="allocate"/><geometry>0,100,100,50</geometry><mdOwnedViews/></mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[],"relations":[],"diagrams":[],"views":[
              {"id":"ev","kind":"Enumeration","modelElementId":"status","bounds":"0,0,140,80"},
              {"id":"sv","kind":"Stereotype","modelElementId":"allocate","bounds":"0,100,100,50"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        JsonNode literals = mapper.readTree(model.path("views").get(0).path("style").path("mdEnumerationLiterals").asText());
        assertEquals(2, literals.size());
        assertEquals("COTS", literals.get(0).path("name").asText());
        assertEquals("Develoed Item", literals.get(1).path("name").asText());
        assertEquals("Abstraction", model.path("views").get(1).path("style").path("mdStereotypeBases").asText());
    }

    @Test
    void externalDataTypeKeywordFollowsTheReferentPathStereotype() {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001">
              <filePart>
                <packagedElement xmi:type="uml:Model" xmi:id="sysml" name="SysML">
                  <packagedElement xmi:type="uml:Package" xmi:id="libraries" name="Libraries">
                    <packagedElement xmi:type="uml:Package" xmi:id="primitive" name="PrimitiveValueTypes">
                      <packagedElement xmi:type="uml:DataType" xmi:id="real" name="Real">
                        <appliedStereotypeInstance xmi:id="asi" classifier="vt"/>
                      </packagedElement>
                    </packagedElement>
                  </packagedElement>
                </packagedElement>
                <packagedElement xmi:type="uml:Stereotype" xmi:id="vt" name="ValueType"/>
              </filePart>
              <filePart><mdOwnedViews>
                <mdElement xmi:id="dv" elementClass="DataType">
                  <elementID href="library#real"><xmi:Extension><referenceExtension referentPath="SysML::Libraries::PrimitiveValueTypes::Real" referentType="DataType"/></xmi:Extension></elementID>
                  <geometry>0,0,80,33</geometry><mdOwnedViews/>
                </mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[],"relations":[],"diagrams":[],"views":[
              {"id":"dv","kind":"DataType","modelElementId":"real","bounds":"0,0,80,33"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        assertEquals("[\"ValueType\"]", model.path("views").get(0).path("style").path("mdSourceStereotypes").asText());
    }

    @Test
    void emptySequenceMessageKeepsNumberAndSelfMessageSortsByTop() {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001">
              <filePart><mdOwnedViews>
                <mdElement xmi:id="self" elementClass="SeqSelfMessage"><elementID xmi:idref="m1"/>
                  <geometry>10,100;40,100;40,80;10,80;</geometry><nameVisible xmi:value="true"/>
                  <mdOwnedViews><mdElement elementClass="MessageSignature" xmi:id="s1"><geometry>12,70,60,12</geometry><text>process data</text></mdElement></mdOwnedViews></mdElement>
                <mdElement xmi:id="msg" elementClass="SeqMessage"><elementID xmi:idref="m2"/>
                  <geometry>10,90;100,90;</geometry><nameVisible xmi:value="true"/>
                  <mdOwnedViews><mdElement elementClass="MessageSignature" xmi:id="s2"><geometry>12,76,60,12</geometry><text>Comm</text></mdElement></mdOwnedViews></mdElement>
                <mdElement xmi:id="empty" elementClass="SeqMessage"><elementID xmi:idref="m3"/>
                  <geometry>10,110;100,110;</geometry><nameVisible xmi:value="true"/>
                  <mdOwnedViews><mdElement elementClass="MessageSignature" xmi:id="s3"><geometry>12,96,60,12</geometry></mdElement></mdOwnedViews></mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[],"relations":[],"diagrams":[],"views":[
              {"id":"self","kind":"SeqSelfMessage","modelElementId":"m1","diagramId":"d1","bounds":"10,100;40,100;40,80;10,80;"},
              {"id":"msg","kind":"SeqMessage","modelElementId":"m2","diagramId":"d1","bounds":"10,90;100,90;"},
              {"id":"empty","kind":"SeqMessage","modelElementId":"m3","diagramId":"d1","bounds":"10,110;100,110;"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        JsonNode self = mapper.readTree(model.path("views").get(0).path("style").path("mdSourceLabels").asText());
        JsonNode msg = mapper.readTree(model.path("views").get(1).path("style").path("mdSourceLabels").asText());
        JsonNode empty = mapper.readTree(model.path("views").get(2).path("style").path("mdSourceLabels").asText());
        assertEquals("1: process data", self.get(0).path("text").asText());
        assertEquals("2: Comm", msg.get(0).path("text").asText());
        assertEquals("3: ", empty.get(0).path("text").asText());
    }

    @Test
    void stateReadsOnlyClassifierRulesThatConstrainThatState() {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001">
              <packagedElement xmi:type="uml:Class" xmi:id="cls">
                <ownedRule xmi:type="uml:Constraint" xmi:id="rmass" name="mass">
                  <constrainedElement xmi:idref="cls"/>
                  <specification xmi:type="uml:OpaqueExpression"><body>mass&lt;22</body></specification>
                </ownedRule>
                <ownedRule xmi:type="uml:Constraint" xmi:id="rpower" name="power">
                  <constrainedElement xmi:idref="cls"/><constrainedElement xmi:idref="st"/>
                  <specification xmi:type="uml:OpaqueExpression"><body>power&lt;60</body></specification>
                </ownedRule>
              </packagedElement>
              <subvertex xmi:type="uml:State" xmi:id="st" name="on"/>
              <filePart><mdOwnedViews>
                <mdElement xmi:id="sv" elementClass="State"><elementID xmi:idref="st"/><geometry>0,0,120,60</geometry><mdOwnedViews/></mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[],"relations":[],"diagrams":[],"views":[
              {"id":"sv","kind":"State","modelElementId":"st","bounds":"0,0,120,60"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        JsonNode rows = mapper.readTree(model.path("views").get(0).path("style").path("mdConstraintRows").asText());
        assertEquals(1, rows.size());
        assertEquals("{power<60}", rows.get(0).asText());
    }

    @Test
    void associationClassKeepsItsSourceNameLabel() {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001">
              <filePart><mdOwnedViews>
                <mdElement xmi:id="ac" elementClass="AssociationClass"><elementID xmi:idref="assoc"/>
                  <geometry>189,189;189,103;</geometry><linkNameID xmi:idref="lbl"/><nameVisible xmi:value="true"/>
                  <mdOwnedViews>
                    <mdElement elementClass="AssociationTextBox" xmi:id="lbl"><geometry>192,131,42,12</geometry><text>Umbilical</text></mdElement>
                  </mdOwnedViews>
                </mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[],"relations":[],"diagrams":[],"views":[
              {"id":"ac","kind":"AssociationClass","modelElementId":"assoc","bounds":"189,189;189,103;"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        JsonNode labels = mapper.readTree(model.path("views").get(0).path("style").path("mdSourceLabels").asText());
        assertEquals("Umbilical", labels.get(0).path("text").asText());
    }

    @Test
    void redefiningOneKeepsExplicitOneOnlyWhenParentMultiplicityDiffers() {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001">
              <packagedElement xmi:type="uml:Class" xmi:id="owner">
                <ownedAttribute xmi:type="uml:Property" xmi:id="t" name="t">
                  <upperValue xmi:type="uml:LiteralUnlimitedNatural" value="2"/>
                </ownedAttribute>
                <ownedAttribute xmi:type="uml:Property" xmi:id="mpt" name="mpt">
                  <redefinedProperty xmi:idref="t"/>
                  <xmi:Extension><modelExtension><lowerValue xmi:type="uml:LiteralInteger" value="1"/></modelExtension></xmi:Extension>
                  <xmi:Extension><modelExtension><upperValue xmi:type="uml:LiteralUnlimitedNatural" value="1"/></modelExtension></xmi:Extension>
                </ownedAttribute>
                <ownedAttribute xmi:type="uml:Property" xmi:id="same" name="same">
                  <lowerValue xmi:type="uml:LiteralInteger" value="1"/><upperValue xmi:type="uml:LiteralUnlimitedNatural" value="1"/>
                </ownedAttribute>
                <ownedAttribute xmi:type="uml:Property" xmi:id="sameChild" name="sameChild">
                  <redefinedProperty xmi:idref="same"/>
                  <xmi:Extension><modelExtension><lowerValue xmi:type="uml:LiteralInteger" value="1"/></modelExtension></xmi:Extension>
                  <xmi:Extension><modelExtension><upperValue xmi:type="uml:LiteralUnlimitedNatural" value="1"/></modelExtension></xmi:Extension>
                </ownedAttribute>
              </packagedElement>
              <filePart><mdOwnedViews>
                <mdElement xmi:id="cv" elementClass="Class"><elementID xmi:idref="owner"/><geometry>0,0,200,160</geometry><mdOwnedViews/></mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[],"relations":[],"diagrams":[],"views":[
              {"id":"cv","kind":"Class","modelElementId":"owner","bounds":"0,0,200,160"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        JsonNode rows = mapper.readTree(model.path("views").get(0).path("style").path("mdAttributeNotations").asText());
        assertEquals("1", rows.path("mpt").path("multiplicity").asText());
        assertFalse(rows.path("sameChild").has("multiplicity"));
    }

    @Test
    void partTypeWithExplicitEmptyOwnedRuleKeepsEmptyConstraintRow() {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001">
              <packagedElement xmi:type="uml:Class" xmi:id="ctx">
                <ownedAttribute xmi:type="uml:Property" xmi:id="part" name="oa" type="analysis" aggregation="composite"/>
              </packagedElement>
              <packagedElement xmi:type="uml:Class" xmi:id="analysis" name="Orbit Analysis Model">
                <ownedRule xmi:type="uml:Constraint" xmi:id="emptyRule">
                  <constrainedElement xmi:idref="analysis"/>
                  <specification xmi:type="uml:OpaqueExpression" xmi:id="emptySpec"/>
                </ownedRule>
              </packagedElement>
              <filePart><mdOwnedViews>
                <mdElement xmi:id="pv" elementClass="Part"><elementID xmi:idref="part"/><geometry>0,0,160,100</geometry><mdOwnedViews/></mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[],"relations":[],"diagrams":[],"views":[
              {"id":"pv","kind":"Part","modelElementId":"part","bounds":"0,0,160,100"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        JsonNode rows = mapper.readTree(model.path("views").get(0).path("style").path("mdPartConstraintRows").asText());
        assertEquals(1, rows.size());
        assertEquals("{}", rows.get(0).asText());
    }

    @Test
    void uml2MetamodelClassGetsMetaclassKeywordFromReferentPath() {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001">
              <filePart><mdOwnedViews>
                <mdElement xmi:id="mv" elementClass="Class">
                  <elementID href="uml#Enumeration"><xmi:Extension><referenceExtension referentPath="UML Standard Profile::UML2 Metamodel::Enumeration" referentType="Class"/></xmi:Extension></elementID>
                  <geometry>0,0,80,33</geometry><mdOwnedViews/>
                </mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[],"relations":[],"diagrams":[],"views":[
              {"id":"mv","kind":"Class","modelElementId":"Enumeration","bounds":"0,0,80,33"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        assertEquals("[\"Metaclass\"]", model.path("views").get(0).path("style").path("mdSourceStereotypes").asText());
    }

    @Test
    void nestedPartGetsInheritedSignFromAncestorPartTypeGeneralization() {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001">
              <packagedElement xmi:type="uml:Class" xmi:id="base">
                <ownedAttribute xmi:type="uml:Property" xmi:id="p" name="deltaV"/>
              </packagedElement>
              <packagedElement xmi:type="uml:Class" xmi:id="sub">
                <generalization xmi:type="uml:Generalization" xmi:id="g" general="base"/>
              </packagedElement>
              <packagedElement xmi:type="uml:Class" xmi:id="ctx">
                <ownedAttribute xmi:type="uml:Property" xmi:id="whole" name="whole" type="sub"/>
              </packagedElement>
              <filePart><mdOwnedViews>
                <mdElement xmi:id="pv" elementClass="Part"><elementID xmi:idref="whole"/><geometry>0,0,200,150</geometry>
                  <parts><mdElement xmi:id="child" elementClass="Part"><elementID xmi:idref="p"/><geometry>10,20,100,20</geometry></mdElement></parts>
                </mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[],"relations":[],"diagrams":[],"views":[
              {"id":"pv","kind":"Part","modelElementId":"whole","bounds":"0,0,200,150"},
              {"id":"child","kind":"Part","modelElementId":"p","bounds":"10,20,100,20"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        assertEquals("true", model.path("views").get(1).path("style").path("mdInheritedSign").asText());
    }

    @Test
    void portNameLabelsAreRepaintedFromSemanticsAndShowTypeKeepsItsUnsetMeaning() throws Exception {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001">
              <packagedElement xmi:type="uml:Class" xmi:id="if1" name="Cmd&amp;Tlm I/F"/>
              <packagedElement xmi:type="uml:Class" xmi:id="block">
                <ownedAttribute xmi:type="uml:Port" xmi:id="p1" name="new name" isConjugated="true" type="if1"/>
                <ownedAttribute xmi:type="uml:Port" xmi:id="p2" name="renamed i/f"/>
                <ownedAttribute xmi:type="uml:Port" xmi:id="p3" name="hidden type" type="if1"/>
                <ownedAttribute xmi:type="uml:Port" xmi:id="p4" name="external type" type="gone"/>
              </packagedElement>
              <filePart><mdOwnedViews>
                <mdElement xmi:id="v1" elementClass="Port"><elementID xmi:idref="p1"/><geometry>1,1,15,15</geometry>
                  <mdOwnedViews><mdElement xmi:id="l1" elementClass="TextBox"><geometry>2,2,60,12</geometry><text>stale : text</text></mdElement></mdOwnedViews>
                  <nameID xmi:idref="l1"/></mdElement>
                <mdElement xmi:id="v2" elementClass="Port"><elementID xmi:idref="p2"/><geometry>3,1,15,15</geometry>
                  <mdOwnedViews><mdElement xmi:id="l2" elementClass="TextBox"><geometry>4,2,60,12</geometry><text>old name</text></mdElement></mdOwnedViews>
                  <nameID xmi:idref="l2"/></mdElement>
                <mdElement xmi:id="v3" elementClass="Port"><elementID xmi:idref="p3"/><geometry>5,1,15,15</geometry>
                  <properties><mdElement elementClass="BooleanProperty"><propertyID>SHOW_TYPE</propertyID></mdElement></properties>
                  <mdOwnedViews><mdElement xmi:id="l3" elementClass="TextBox"><geometry>6,2,60,12</geometry><text>hidden type : Cmd&amp;Tlm I/F</text></mdElement></mdOwnedViews>
                  <nameID xmi:idref="l3"/></mdElement>
                <mdElement xmi:id="v4" elementClass="Port"><elementID xmi:idref="p4"/><geometry>7,1,15,15</geometry>
                  <mdOwnedViews><mdElement xmi:id="l4" elementClass="TextBox"><geometry>8,2,60,12</geometry><text>kept as saved</text></mdElement></mdOwnedViews>
                  <nameID xmi:idref="l4"/></mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[],"relations":[],"diagrams":[],"views":[
              {"id":"v1","kind":"Port","modelElementId":"p1","bounds":"1,1,15,15"},
              {"id":"v2","kind":"Port","modelElementId":"p2","bounds":"3,1,15,15"},
              {"id":"v3","kind":"Port","modelElementId":"p3","bounds":"5,1,15,15"},
              {"id":"v4","kind":"Port","modelElementId":"p4","bounds":"7,1,15,15"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        JsonNode labels = mapper.readTree(model.path("views").get(0).path("style").path("mdSourceLabels").asText());
        // SHOW_TYPE absent: name plus the conjugated type, replacing the stale saved text.
        assertEquals("new name : ~Cmd&Tlm I/F", labels.get(0).path("text").asText());
        labels = mapper.readTree(model.path("views").get(1).path("style").path("mdSourceLabels").asText());
        assertEquals("renamed i/f", labels.get(0).path("text").asText());
        labels = mapper.readTree(model.path("views").get(2).path("style").path("mdSourceLabels").asText());
        // An unset SHOW_TYPE boolean is off, so the type is dropped from the recomputed label.
        assertEquals("hidden type", labels.get(0).path("text").asText());
        assertEquals("false", mapper.readTree(model.path("views").get(2).path("style").path("mdDisplayProperties").asText()).path("SHOW_TYPE").asText());
        labels = mapper.readTree(model.path("views").get(3).path("style").path("mdSourceLabels").asText());
        // A declared type outside the delivered project cannot be recomputed; the saved text stays.
        assertEquals("kept as saved", labels.get(0).path("text").asText());
    }

    @Test
    void roleNameLabelFollowsTheSemanticPropertyName() throws Exception {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001">
              <packagedElement xmi:type="uml:Association" xmi:id="assoc">
                <ownedEnd xmi:type="uml:Property" xmi:id="end" name="renamed-role" type="target"/>
              </packagedElement>
              <packagedElement xmi:type="uml:Class" xmi:id="target" name="Target"/>
              <filePart><mdOwnedViews>
                <mdElement xmi:id="av" elementClass="Association"><elementID xmi:idref="assoc"/><geometry>0,0;100,100;</geometry>
                  <mdOwnedViews>
                    <mdElement xmi:id="rv" elementClass="Role"><elementID xmi:idref="end"/><geometry>10,10,10,10</geometry>
                      <mdOwnedViews><mdElement xmi:id="rl" elementClass="TextBox"><geometry>20,20,60,12</geometry><text>old role</text></mdElement></mdOwnedViews>
                      <roleNameID xmi:idref="rl"/></mdElement>
                  </mdOwnedViews>
                </mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[],"relations":[],"diagrams":[],"views":[
              {"id":"av","kind":"Association","modelElementId":"assoc","bounds":"0,0;100,100;"},
              {"id":"rv","kind":"Role","modelElementId":"end","bounds":"10,10,10,10"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        JsonNode labels = mapper.readTree(model.path("views").get(1).path("style").path("mdSourceLabels").asText());
        assertEquals("renamed-role", labels.get(0).path("text").asText());
    }

    @Test
    void conveyedEndLabelsAreRepaintedFromRealizingFlowsInItemPropertyOrder() throws Exception {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001" xmlns:sysml="http://www.nomagic.com/ns/sysml">
              <packagedElement xmi:type="uml:Class" xmi:id="rf" name="RF"/>
              <packagedElement xmi:type="uml:DataType" xmi:id="plain" name="Emissions"/>
              <packagedElement xmi:type="uml:Connector" xmi:id="conn"/>
              <packagedElement xmi:type="uml:InformationFlow" xmi:id="flowB" name="second">
                <conveyed xmi:idref="rf"/><informationSource xmi:idref="a"/><informationTarget xmi:idref="b"/>
                <realizingConnector xmi:idref="conn"/>
              </packagedElement>
              <packagedElement xmi:type="uml:InformationFlow" xmi:id="flowA" name="first">
                <conveyed xmi:idref="rf"/><informationSource xmi:idref="a"/><informationTarget xmi:idref="b"/>
                <realizingConnector xmi:idref="conn"/>
              </packagedElement>
              <packagedElement xmi:type="uml:InformationFlow" xmi:id="flowC" name="other">
                <conveyed xmi:idref="plain"/><informationSource xmi:idref="b"/><informationTarget xmi:idref="a"/>
                <realizingConnector xmi:idref="conn"/>
              </packagedElement>
              <sysml:ItemFlow xmi:id="ifb" base_InformationFlow="flowB" itemProperty="obs"/>
              <sysml:ItemFlow xmi:id="ifa" base_InformationFlow="flowA" itemProperty="tlm"/>
              <packagedElement xmi:type="uml:Property" xmi:id="tlm" name="telemetry"/>
              <packagedElement xmi:type="uml:Property" xmi:id="obs" name="observation data"/>
              <filePart><mdOwnedViews>
                <mdElement xmi:id="cv" elementClass="Connector"><elementID xmi:idref="conn"/><geometry>0,0;100,0;</geometry>
                  <mdOwnedViews>
                    <mdElement xmi:id="endA" elementClass="ConnectorEnd"><elementID xmi:idref="ceA"/><geometry>0,0,10,10</geometry></mdElement>
                    <mdElement xmi:id="endB" elementClass="ConnectorEnd"><elementID xmi:idref="ceB"/><geometry>90,0,10,10</geometry></mdElement>
                    <mdElement xmi:id="labA" elementClass="TextBox"><geometry>10,10,60,12</geometry><text>stale order</text></mdElement>
                    <mdElement xmi:id="labB" elementClass="TextBox"><geometry>40,10,80,12</geometry><text>stale order</text></mdElement>
                  </mdOwnedViews>
                  <connectorEndAID xmi:idref="endA"/><connectorEndBID xmi:idref="endB"/>
                  <linkConveyedAID xmi:idref="labA"/><linkConveyedBID xmi:idref="labB"/>
                </mdElement>
              </mdOwnedViews></filePart>
              <ownedMember xmi:type="uml:ConnectorEnd" xmi:id="ceA" role="b"/>
              <ownedMember xmi:type="uml:ConnectorEnd" xmi:id="ceB" role="a"/>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[],"relations":[],"diagrams":[],"views":[
              {"id":"cv","kind":"Connector","modelElementId":"conn","bounds":"0,0;100,0;"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        JsonNode labels = mapper.readTree(model.path("views").get(0).path("style").path("mdSourceLabels").asText());
        // End B lists the flows flowing into it, ordered by the item properties' source position
        // (telemetry before observation data even though its flow is later in the file).
        assertEquals("telemetry : RF,\nobservation data : RF", labels.get(0).path("text").asText());
        // End A has a flow without an item property, so the conveyed name alone is printed.
        assertEquals("Emissions", labels.get(1).path("text").asText());
    }

    @Test
    void unresolvableItemPropertyKeepsTheSavedConveyedLabel() throws Exception {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001" xmlns:sysml="http://www.nomagic.com/ns/sysml">
              <packagedElement xmi:type="uml:Class" xmi:id="rf" name="RF"/>
              <packagedElement xmi:type="uml:Connector" xmi:id="conn"/>
              <packagedElement xmi:type="uml:InformationFlow" xmi:id="flow">
                <conveyed xmi:idref="rf"/><informationSource xmi:idref="a"/><informationTarget xmi:idref="b"/>
                <realizingConnector xmi:idref="conn"/>
              </packagedElement>
              <sysml:ItemFlow xmi:id="if" base_InformationFlow="flow" itemProperty="ghost"/>
              <filePart><mdOwnedViews>
                <mdElement xmi:id="cv" elementClass="Connector"><elementID xmi:idref="conn"/><geometry>0,0;100,0;</geometry>
                  <mdOwnedViews>
                    <mdElement xmi:id="endA" elementClass="ConnectorEnd"><elementID xmi:idref="ceA"/><geometry>0,0,10,10</geometry></mdElement>
                    <mdElement xmi:id="endB" elementClass="ConnectorEnd"><elementID xmi:idref="ceB"/><geometry>90,0,10,10</geometry></mdElement>
                    <mdElement xmi:id="labA" elementClass="TextBox"><geometry>10,10,60,12</geometry><text>saved cache</text></mdElement>
                    <mdElement xmi:id="labB" elementClass="TextBox"><geometry>40,10,80,12</geometry><text>saved cache</text></mdElement>
                  </mdOwnedViews>
                  <connectorEndAID xmi:idref="endA"/><connectorEndBID xmi:idref="endB"/>
                  <linkConveyedAID xmi:idref="labA"/><linkConveyedBID xmi:idref="labB"/>
                </mdElement>
              </mdOwnedViews></filePart>
              <ownedMember xmi:type="uml:ConnectorEnd" xmi:id="ceA" role="b"/>
              <ownedMember xmi:type="uml:ConnectorEnd" xmi:id="ceB" role="a"/>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[],"relations":[],"diagrams":[],"views":[
              {"id":"cv","kind":"Connector","modelElementId":"conn","bounds":"0,0;100,0;"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        // The flow declares an item property the delivered project cannot resolve; even though
        // the conveyed element resolves, the recomputed "RF" would hide the wider-project text,
        // so both ends keep their saved text.
        JsonNode labels = mapper.readTree(model.path("views").get(0).path("style").path("mdSourceLabels").asText());
        assertEquals("saved cache", labels.get(0).path("text").asText());
        assertEquals("saved cache", labels.get(1).path("text").asText());
    }

    @Test
    void missingConnectorEndKeepsTheSavedConveyedLabelOnThatSide() throws Exception {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001" xmlns:sysml="http://www.nomagic.com/ns/sysml">
              <packagedElement xmi:type="uml:Class" xmi:id="rf" name="RF"/>
              <packagedElement xmi:type="uml:Property" xmi:id="tlm" name="telemetry"/>
              <packagedElement xmi:type="uml:Connector" xmi:id="conn"/>
              <packagedElement xmi:type="uml:InformationFlow" xmi:id="flow">
                <conveyed xmi:idref="rf"/><informationSource xmi:idref="b"/><informationTarget xmi:idref="a"/>
                <realizingConnector xmi:idref="conn"/>
              </packagedElement>
              <sysml:ItemFlow xmi:id="if" base_InformationFlow="flow" itemProperty="tlm"/>
              <filePart><mdOwnedViews>
                <mdElement xmi:id="cv" elementClass="Connector"><elementID xmi:idref="conn"/><geometry>0,0;100,0;</geometry>
                  <mdOwnedViews>
                    <mdElement xmi:id="endA" elementClass="ConnectorEnd"><elementID xmi:idref="ceA"/><geometry>0,0,10,10</geometry></mdElement>
                    <mdElement xmi:id="labA" elementClass="TextBox"><geometry>10,10,60,12</geometry><text>end A stale</text></mdElement>
                    <mdElement xmi:id="labB" elementClass="TextBox"><geometry>40,10,80,12</geometry><text>end B stale</text></mdElement>
                  </mdOwnedViews>
                  <connectorEndAID xmi:idref="endA"/>
                  <linkConveyedAID xmi:idref="labA"/><linkConveyedBID xmi:idref="labB"/>
                </mdElement>
              </mdOwnedViews></filePart>
              <ownedMember xmi:type="uml:ConnectorEnd" xmi:id="ceA" role="a"/>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[],"relations":[],"diagrams":[],"views":[
              {"id":"cv","kind":"Connector","modelElementId":"conn","bounds":"0,0;100,0;"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        // End A resolves to role "a" and is patched from the realizing flow. End B has no
        // connector-end view, so its role is unknown: dumping the whole flow list there would
        // be a guess, and the saved text stays.
        JsonNode labels = mapper.readTree(model.path("views").get(0).path("style").path("mdSourceLabels").asText());
        assertEquals("telemetry : RF", labels.get(0).path("text").asText());
        assertEquals("end B stale", labels.get(1).path("text").asText());
    }

    @Test
    void typedStarPrintsAsStarWhileTypedZeroStarKeepsBothBounds() throws Exception {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001">
              <packagedElement xmi:type="uml:Class" xmi:id="region" name="Region"/>
              <packagedElement xmi:type="uml:Class" xmi:id="fire" name="Fire"/>
              <packagedElement xmi:type="uml:Class" xmi:id="ctxA">
                <ownedAttribute xmi:type="uml:Property" xmi:id="star" name="subject" type="region">
                  <lowerValue xmi:type="uml:LiteralUnlimitedNatural" xmi:id="sl"/>
                  <upperValue xmi:type="uml:LiteralUnlimitedNatural" xmi:id="su" value="*"/>
                </ownedAttribute>
              </packagedElement>
              <packagedElement xmi:type="uml:Class" xmi:id="ctxB">
                <ownedAttribute xmi:type="uml:Property" xmi:id="zeroStar" name="fires" type="fire">
                  <lowerValue xmi:type="uml:LiteralInteger" xmi:id="zl"/>
                  <upperValue xmi:type="uml:LiteralUnlimitedNatural" xmi:id="zu" value="*"/>
                </ownedAttribute>
              </packagedElement>
              <filePart><mdOwnedViews>
                <mdElement xmi:id="v1" elementClass="Part"><elementID xmi:idref="star"/><geometry>0,0,100,50</geometry></mdElement>
                <mdElement xmi:id="v2" elementClass="Part"><elementID xmi:idref="zeroStar"/><geometry>0,60,100,50</geometry></mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[],"relations":[],"diagrams":[],"views":[
              {"id":"v1","kind":"Part","modelElementId":"star","bounds":"0,0,100,50"},
              {"id":"v2","kind":"Part","modelElementId":"zeroStar","bounds":"0,60,100,50"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        // A valueless LiteralUnlimitedNatural lower is how MagicDraw stores a user-typed "*".
        assertEquals("*", model.path("views").get(0).path("style").path("mdMultiplicity").asText());
        // A LiteralInteger default lower is a typed 0..* and keeps both bounds.
        assertEquals("0..*", model.path("views").get(1).path("style").path("mdMultiplicity").asText());
    }

    @Test
    void hiddenCompartmentCountsDeduplicateIdsAndSkipEmptyListsPresentationOnly() {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001">
              <packagedElement xmi:type="uml:Class" xmi:id="c1" name="Scanner"/>
              <packagedElement xmi:type="uml:Class" xmi:id="c2" name="Comms"/>
              <packagedElement xmi:type="uml:Class" xmi:id="c3" name="Plain"/>
              <filePart><mdOwnedViews>
                <mdElement xmi:id="v1" elementClass="Class"><elementID xmi:idref="c1"/><geometry>0,0,200,160</geometry>
                  <compartment compartmentID="COMPARTMENT_ID_VALUES" xmi:value="mass^power^mass^size"/>
                  <compartment compartmentID="COMPARTMENT_ID_REFERENCES" xmi:value="telemetry gnd^telemetry"/>
                  <compartment compartmentID="COMPARTMENT_ID_PARTS"/>
                </mdElement>
                <mdElement xmi:id="v2" elementClass="Class"><elementID xmi:idref="c2"/><geometry>220,0,200,160</geometry>
                  <compartment compartmentID="COMPARTMENT_ID_VALUES" xmi:value="only"/>
                </mdElement>
                <mdElement xmi:id="v3" elementClass="Class"><elementID xmi:idref="c3"/><geometry>440,0,200,160</geometry>
                </mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[{"id":"c1","metaClass":"uml:Class"},{"id":"c2","metaClass":"uml:Class"},{"id":"c3","metaClass":"uml:Class"}],
             "relations":[],"diagrams":[],"views":[
              {"id":"v1","kind":"Class","modelElementId":"c1","bounds":"0,0,200,160"},
              {"id":"v2","kind":"Class","modelElementId":"c2","bounds":"220,0,200,160"},
              {"id":"v3","kind":"Class","modelElementId":"c3","bounds":"440,0,200,160"}]}
            """);
        String semantics = model.path("elements").toString();
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        JsonNode first = model.path("views").get(0).path("style");
        // Duplicated IDs count once; the values compartment's repeated "mass" collapses, and the
        // references list mixes ^ and whitespace separators. The valueless parts compartment is
        // an empty list and must not appear.
        assertEquals("{\"values\":3,\"references\":2}", first.path("mdHiddenCompartmentCounts").asText());
        assertEquals("{\"values\":[\"mass\",\"power\",\"size\"],\"references\":[\"gnd\",\"telemetry\"]}", first.path("mdHiddenCompartmentMemberIds").asText());
        assertFalse(first.path("mdHiddenCompartmentCounts").asText().contains("parts"));
        assertEquals("{\"values\":1}", model.path("views").get(1).path("style").path("mdHiddenCompartmentCounts").asText());
        // A classifier with no hidden-member lists carries no counts at all.
        assertFalse(model.path("views").get(2).path("style").has("mdHiddenCompartmentCounts"));
        assertFalse(model.path("views").get(2).path("style").has("mdHiddenCompartmentMemberIds"));
        assertEquals(semantics, model.path("elements").toString());
        assertEquals("0,0,200,160", model.path("views").get(0).path("bounds").asText());
    }

    @Test
    void commentReferenceDisplayCapsBodyAtNativeFiftyCharsOnly() {
        String b49 = "a".repeat(49), b50 = "b".repeat(50), b51 = "c".repeat(51), b80 = "d".repeat(80);
        String longName = "N".repeat(67), literal = "v".repeat(73);
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/XMI" xmlns:p="urn:custom">
              <ownedComment xmi:type="uml:Comment" xmi:id="base" body="host"/>
              <ownedComment xmi:type="uml:Comment" xmi:id="_c49" body="%s"/>
              <ownedComment xmi:type="uml:Comment" xmi:id="_c50" body="%s"/>
              <ownedComment xmi:type="uml:Comment" xmi:id="_c51" body="%s"/>
              <ownedComment xmi:type="uml:Comment" xmi:id="_c80" body="%s"/>
              <packagedElement xmi:type="uml:Class" xmi:id="_cls" name="%s"/>
              <packagedElement xmi:type="uml:LiteralString" xmi:id="_lit" value="%s"/>
              <packagedElement xmi:type="uml:Stereotype" xmi:id="stereotype" name="concernNote">
                <ownedAttribute xmi:id="p49" name="b49"/><ownedAttribute xmi:id="p50" name="b50"/>
                <ownedAttribute xmi:id="p51" name="b51"/><ownedAttribute xmi:id="p80" name="b80"/>
                <ownedAttribute xmi:id="pname" name="refname"/><ownedAttribute xmi:id="pvalue" name="refvalue"/>
              </packagedElement>
              <p:concernNote xmi:id="application" base_Comment="base"
                b49="_c49" b50="_c50" b51="_c51" b80="_c80" refname="_cls" refvalue="_lit"/>
              <filePart><mdOwnedViews><mdElement xmi:id="view" elementClass="Comment">
                <elementID xmi:idref="base"/><geometry>0,0,300,130</geometry>
              </mdElement></mdOwnedViews></filePart>
            </xmi:XMI>
            """.formatted(b49, b50, b51, b80, longName, literal);
        JsonNode model = mapper.readTree("""
            {"elements":[{"id":"base","metaClass":"uml:Comment"}],"relations":[],"diagrams":[],
             "views":[{"id":"view","modelElementId":"base","kind":"Comment","bounds":"0,0,300,130"}]}
            """);
        String semantics = model.path("elements").toString();
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        JsonNode tags = mapper.readTree(model.path("views").get(0).path("style").path("mdCommentTags").asText());
        assertEquals(6, tags.size());
        // 49- and 50-char bodies stay complete; 51 and 80 lose the tail beyond the native cap.
        assertEquals(b49, findTag(tags, "b49"));
        assertEquals(b50, findTag(tags, "b50"));
        assertEquals(b51.substring(0, 50) + "...", findTag(tags, "b51"));
        assertEquals(b80.substring(0, 50) + "...", findTag(tags, "b80"));
        // Names and literal values are never capped, whatever their length.
        assertEquals(longName, findTag(tags, "refname"));
        assertEquals(literal, findTag(tags, "refvalue"));
        assertEquals(semantics, model.path("elements").toString());
    }

    private static String frameHex(String fragment) {
        byte[] raw = ("\u00ab" + fragment).getBytes(StandardCharsets.ISO_8859_1);
        StringBuilder hex = new StringBuilder();
        for (byte b : raw) {
            if (!hex.isEmpty()) hex.append(' ');
            hex.append(String.format("%02x", b & 0xff));
        }
        return hex.toString();
    }

    @Test
    void diagramFrameSwitchesReadDiagramFrameGroupOnlyAndLocalChainWins() throws Exception {
        String declared = frameHex("<PropertyVisitorAcceptor>"
            + "<mdElement elementClass='BooleanProperty'><propertyID>SHOW_CONTEXT_NAME</propertyID>"
            + "<propertyGroup>DIAGRAM_FRAME</propertyGroup><propertyDescriptionID>D</propertyDescriptionID></mdElement>"
            + "<mdElement elementClass='BooleanProperty'><propertyID>SHOW_CONTEXT_TYPE</propertyID>"
            + "<propertyGroup>DIAGRAM_FRAME</propertyGroup><value xmi:value='true'/></mdElement>"
            + "<mdElement elementClass='BooleanProperty'><propertyID>SHOW_ABBREVIATED_DIAGRAM_TYPE</propertyID>"
            + "<propertyGroup>OTHER</propertyGroup></mdElement>"
            + "<mdElement elementClass='BooleanProperty'><propertyID>SHOW_DIAGRAM_NAME</propertyID>"
            + "<propertyGroup>OTHER</propertyGroup><value xmi:value='false'/></mdElement></PropertyVisitorAcceptor>");
        String binary = frameHex("<PropertyVisitorAcceptor>"
            + "<mdElement elementClass='BooleanProperty'><propertyID>SHOW_CONTEXT_NAME</propertyID>"
            + "<propertyGroup>DIAGRAM_FRAME</propertyGroup></mdElement>"
            + "<mdElement elementClass='BooleanProperty'><propertyID>SHOW_CONTEXT_TYPE</propertyID>"
            + "<propertyGroup>DIAGRAM_FRAME</propertyGroup></mdElement></PropertyVisitorAcceptor>");
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/XMI"><filePart><mdOwnedViews>
              <mdElement xmi:id="f1" elementClass="DiagramFrame"><elementID xmi:idref="d"/><geometry>0,0,100,100</geometry></mdElement>
              <mdElement xmi:id="f2" elementClass="DiagramFrame"><elementID xmi:idref="d2"/><geometry>0,0,100,100</geometry>
                <properties><mdElement elementClass="BooleanProperty"><propertyID>SHOW_CONTEXT_NAME</propertyID><value xmi:value="true"/></mdElement></properties>
              </mdElement>
            </mdOwnedViews></filePart></xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[],"relations":[],"views":[
              {"id":"f1","modelElementId":"d","kind":"DiagramFrame","diagramId":"d","bounds":"0,0,100,100","style":{"diagramProperties":"%s"}},
              {"id":"f2","modelElementId":"d2","kind":"DiagramFrame","diagramId":"d2","bounds":"0,0,100,100","style":{"diagramProperties":"%s"}}]}
            """.formatted(declared, binary));
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        JsonNode first = mapper.readTree(model.path("views").get(0).path("style").path("mdFrameTitle").asText());
        assertEquals(true, first.path("showType").asBoolean());
        assertEquals(true, first.path("abbreviatedType").asBoolean());
        assertEquals(false, first.path("showContextName").asBoolean());
        assertEquals(true, first.path("showContextType").asBoolean());
        assertEquals(true, first.path("showDiagramName").asBoolean());
        JsonNode second = mapper.readTree(model.path("views").get(1).path("style").path("mdFrameTitle").asText());
        assertEquals(true, second.path("showContextName").asBoolean());
        assertEquals(false, second.path("showContextType").asBoolean());
        assertEquals(true, second.path("showDiagramName").asBoolean());
    }

    @Test
    void nestedSwimlaneHeaderUsesItsSwimlaneCellsAndRepresentsName() {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/XMI">
              <packagedElement xmi:type="uml:Class" xmi:id="cls" name="Power Subsystem"/>
              <packagedElement xmi:type="uml:Property" xmi:id="prop" name="power" type="cls"/>
              <packagedElement xmi:type="uml:ActivityPartition" xmi:id="part" represents="cls"/>
              <packagedElement xmi:type="uml:ActivityPartition" xmi:id="part2" represents="prop"/>
              <filePart><mdOwnedViews>
                <mdElement elementClass="Swimlane" xmi:id="lane"><mdOwnedViews>
                  <mdElement elementClass="SwimlaneHeader" xmi:id="top"><elementID xmi:idref="part"/><geometry>10,10,100,40</geometry><mdOwnedViews>
                    <mdElement elementClass="SwimlaneHeader" xmi:id="nested"><elementID xmi:idref="part2"/><geometry>10,50,50,40</geometry></mdElement>
                  </mdOwnedViews></mdElement>
                  <mdElement elementClass="SwimlaneCell" xmi:id="cell"><geometry>10,50,50,200</geometry></mdElement>
                  <mdElement elementClass="SwimlaneCell" xmi:id="other"><geometry>70,50,40,200</geometry></mdElement>
                </mdOwnedViews></mdElement>
                <mdElement elementClass="Swimlane" xmi:id="lane2"><mdOwnedViews>
                  <mdElement elementClass="SwimlaneCell" xmi:id="foreign"><geometry>10,50,50,200</geometry></mdElement>
                </mdOwnedViews></mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[],"relations":[],"views":[
              {"id":"top","modelElementId":"part","kind":"SwimlaneHeader","bounds":"10,10,100,40"},
              {"id":"nested","modelElementId":"part2","kind":"SwimlaneHeader","bounds":"10,50,50,40"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        JsonNode top = model.path("views").get(0).path("style"), nested = model.path("views").get(1).path("style");
        assertEquals("Power Subsystem", top.path("mdPartitionName").asText());
        assertFalse(top.has("mdSwimlaneCells"));
        assertEquals("[\"10,50,50,200\"]", nested.path("mdSwimlaneCells").asText());
        assertEquals("power : Power Subsystem", nested.path("mdPartitionName").asText());
        assertEquals("10,50,50,40", nested.path("mdSourceBounds").asText());
    }

    @Test
    void pinEdgeConnectivityAndDirectionComeFromSourceEvenWhenDtoLacksSemantics() {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/XMI">
              <node xmi:type="uml:OpaqueAction" xmi:id="a">
                <input xmi:type="uml:InputPin" xmi:id="in1"/>
                <output xmi:type="uml:OutputPin" xmi:id="out1"/>
              </node>
              <node xmi:type="uml:SendSignalAction" xmi:id="send">
                <target xmi:type="uml:InputPin" xmi:id="in2" type="payloadType"/>
              </node>
              <filePart><mdOwnedViews>
                <mdElement elementClass="Pin" xmi:id="pinIn"><elementID xmi:idref="in1"/><geometry>5,5,12,12</geometry><edge xmi:value="1"/></mdElement>
                <mdElement elementClass="Pin" xmi:id="pinOut"><elementID xmi:idref="out1"/><geometry>5,30,12,12</geometry><edge xmi:value="3"/></mdElement>
                <mdElement elementClass="Pin" xmi:id="pinTarget"><elementID xmi:idref="in2"/><geometry>5,55,12,12</geometry><edge xmi:value="0"/></mdElement>
                <mdElement elementClass="ObjectFlow" xmi:id="flow"><linkFirstEndID xmi:idref="pinIn"/><linkSecondEndID xmi:idref="pinOut"/><geometry>20,11;40,11;</geometry></mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[{"id":"in1"},{"id":"out1"}],"relations":[],"views":[
              {"id":"pinIn","modelElementId":"in1","kind":"Pin","bounds":"5,5,12,12"},
              {"id":"pinOut","modelElementId":"out1","kind":"Pin","bounds":"5,30,12,12"},
              {"id":"pinTarget","modelElementId":"in2","kind":"Pin","bounds":"5,55,12,12"}]}
            """);
        String semantics = model.path("elements").toString();
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        JsonNode in = model.path("views").get(0).path("style"), out = model.path("views").get(1).path("style"),
            target = model.path("views").get(2).path("style");
        assertEquals("1", in.path("mdPinEdge").asText());
        assertEquals("true", in.path("mdPinConnected").asText());
        assertEquals("in", in.path("mdPinDirection").asText());
        assertEquals("3", out.path("mdPinEdge").asText());
        assertEquals("true", out.path("mdPinConnected").asText());
        assertEquals("out", out.path("mdPinDirection").asText());
        assertEquals("0", target.path("mdPinEdge").asText());
        assertEquals("false", target.path("mdPinConnected").asText());
        assertEquals("in", target.path("mdPinDirection").asText());
        assertEquals(semantics, model.path("elements").toString());
    }

    @Test
    void hiddenStereotypeCompartmentRemovesOnlyThatKeywordFromTheView() throws Exception {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/XMI" xmlns:sysml="urn:sysml" xmlns:custom="urn:custom">
              <xmi:Extension><stereotypesHREFS>
                <stereotype name='sysml:Block' stereotypeHREF='local:/lib?resource=SysML.mdzip#block-def'/>
              </stereotypesHREFS></xmi:Extension>
              <packagedElement xmi:type='uml:Class' xmi:id='payload' name='Payload Sensor'/>
              <sysml:Block xmi:id='block-app' base_Class='payload'/>
              <custom:hardware xmi:id='hardware-app' base_Element='payload'/>
              <packagedElement xmi:type='uml:Class' xmi:id='kind' name='Behavioral Diagrams'/>
              <sysml:Block xmi:id='block-app2' base_Class='kind'/>
              <custom:general_category xmi:id='gc-app' base_Element='kind'/>
              <packagedElement xmi:type='uml:Stereotype' xmi:id='gc-def' name='general category'/>
              <ownedAttribute xmi:id='p' type='payload'/>
              <lifeline xmi:id='ll-hidden' represents='p'/><lifeline xmi:id='ll-shown' represents='p'/>
              <filePart><mdOwnedViews>
                <mdElement xmi:id='hidden-head' elementClass='SequenceLifeline'><elementID xmi:idref='ll-hidden'/><geometry>0,0,80,20</geometry>
                  <compartment xmi:value='block-def' compartmentID='STEREOTYPES'/></mdElement>
                <mdElement xmi:id='shown-head' elementClass='SequenceLifeline'><elementID xmi:idref='ll-shown'/><geometry>100,0,80,20</geometry></mdElement>
                <mdElement xmi:id='hidden-class' elementClass='Class'><elementID xmi:idref='kind'/><geometry>0,50,100,40</geometry>
                  <compartment xmi:value='block-def' compartmentID='STEREOTYPES'/></mdElement>
                <mdElement xmi:id='shown-class' elementClass='Class'><elementID xmi:idref='kind'/><geometry>120,50,100,40</geometry></mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        var model = mapper.readTree("""
            {"elements":[{"id":"unchanged","stereotypes":["Block"]}],"relations":[],"diagrams":[],"views":[
              {"id":"hidden-head","modelElementId":"ll-hidden","bounds":"0,0,80,20"},
              {"id":"shown-head","modelElementId":"ll-shown","bounds":"100,0,80,20"},
              {"id":"hidden-class","modelElementId":"kind","bounds":"0,50,100,40"},
              {"id":"shown-class","modelElementId":"kind","bounds":"120,50,100,40"}]}
            """);
        var before = model.deepCopy();
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        var views = model.path("views");
        assertEquals("[\"hardware\"]", views.get(0).path("style").path("mdLifelineStereotypes").asText());
        assertEquals("[\"Block\",\"hardware\"]", views.get(1).path("style").path("mdLifelineStereotypes").asText());
        assertEquals("[\"general category\"]", views.get(2).path("style").path("mdSourceStereotypes").asText());
        assertEquals("[\"Block\",\"general category\"]", views.get(3).path("style").path("mdSourceStereotypes").asText());
        assertEquals("0,0,80,20", views.get(0).path("bounds").asText());
        for (JsonNode view : model.path("views")) ((tools.jackson.databind.node.ObjectNode) view).remove("style");
        for (JsonNode view : before.path("views")) ((tools.jackson.databind.node.ObjectNode) view).remove("style");
        assertEquals(before, model, "only view.style may change");
    }

    @Test
    void namelessCallBehaviorActionGetsEmptyNameWithoutSynthesizingFromQualifiedName() throws Exception {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001">
              <node xmi:type="uml:CallBehaviorAction" xmi:id="empty" visibility="public"/>
              <node xmi:type="uml:CallBehaviorAction" xmi:id="named" name="Given Name"/>
              <node xmi:type="uml:Activity" xmi:id="behavior" name="Called Behavior"/>
              <node xmi:type="uml:CallBehaviorAction" xmi:id="withBehavior" behavior="behavior"/>
              <node xmi:type="uml:OpaqueAction" xmi:id="opaque"/>
              <filePart><mdOwnedViews>
                <mdElement xmi:id="v-empty" elementClass="CallBehaviorAction"><elementID xmi:idref="empty"/><geometry>0,0,100,40</geometry></mdElement>
                <mdElement xmi:id="v-named" elementClass="CallBehaviorAction"><elementID xmi:idref="named"/><geometry>0,50,100,40</geometry></mdElement>
                <mdElement xmi:id="v-behavior" elementClass="CallBehaviorAction"><elementID xmi:idref="withBehavior"/><geometry>0,100,100,40</geometry></mdElement>
                <mdElement xmi:id="v-opaque" elementClass="OpaqueAction"><elementID xmi:idref="opaque"/><geometry>0,150,100,40</geometry></mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[
              {"id":"empty","metaClass":"uml:CallBehaviorAction","qualifiedName":"Pkg::Ancestor::Derived Frame Name","attributes":{"xmi:id":"empty"}},
              {"id":"named","metaClass":"uml:CallBehaviorAction","name":"Given Name","attributes":{"xmi:id":"named"}},
              {"id":"behavior","metaClass":"uml:Activity","name":"Called Behavior","attributes":{"xmi:id":"behavior"}},
              {"id":"withBehavior","metaClass":"uml:CallBehaviorAction","attributes":{"xmi:id":"withBehavior","behavior":"behavior"}},
              {"id":"opaque","metaClass":"uml:OpaqueAction","attributes":{"xmi:id":"opaque"}}
            ],"relations":[],"diagrams":[],"views":[
              {"id":"v-empty","modelElementId":"empty","bounds":"0,0,100,40"},
              {"id":"v-named","modelElementId":"named","bounds":"0,50,100,40"},
              {"id":"v-behavior","modelElementId":"withBehavior","bounds":"0,100,100,40"},
              {"id":"v-opaque","modelElementId":"opaque","bounds":"0,150,100,40"}]}
            """);
        var before = model.deepCopy();
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        var views = model.path("views");
        assertTrue(views.get(0).path("style").has("mdActionName"));
        assertEquals("", views.get(0).path("style").path("mdActionName").asText());
        assertFalse(views.get(1).path("style").has("mdActionName"), "named action keeps original value");
        assertEquals(": Called Behavior", views.get(2).path("style").path("mdActionName").asText());
        assertFalse(views.get(3).path("style").has("mdActionName"), "OpaqueAction is out of scope");
        assertEquals("0,0,100,40", views.get(0).path("bounds").asText());
        for (JsonNode view : model.path("views")) ((tools.jackson.databind.node.ObjectNode) view).remove("style");
        for (JsonNode view : before.path("views")) ((tools.jackson.databind.node.ObjectNode) view).remove("style");
        assertEquals(before, model, "only view.style may change");
    }

    @Test
    void explicitTrueTagKeepsBareNameRowWhenItIsNotTheDeclaredDefault() throws Exception {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001" xmlns:custom="urn:custom">
              <packagedElement xmi:type="uml:PrimitiveType" xmi:id="boolean" name="Boolean"/>
              <packagedElement xmi:type="uml:PrimitiveType" xmi:id="string" name="String"/>
              <packagedElement xmi:type="uml:Class" xmi:id="block" name="Block"/>
              <custom:Frame xmi:id="app" base_Class="block" minimize="true" note="" flag="true" disabled="false"/>
              <xmi:Extension><stereotypesHREFS>
                <stereotype name="custom:Frame" stereotypeHREF="lib#frame-def"/>
                <tag name="custom:Frame:minimize" tagID="tb" tagURI="lib#tb"/>
                <tag name="custom:Frame:note" tagID="ts1" tagURI="lib#ts1"/>
                <tag name="custom:Frame:flag" tagID="ts2" tagURI="lib#ts2"/>
                <tag name="custom:Frame:disabled" tagID="tb2" tagURI="lib#tb2"/>
              </stereotypesHREFS></xmi:Extension>
              <ownedAttribute xmi:type="uml:Property" xmi:id="tb" name="minimize"><type xmi:idref="boolean"/></ownedAttribute>
              <ownedAttribute xmi:type="uml:Property" xmi:id="ts1" name="note"><type xmi:idref="string"/></ownedAttribute>
              <ownedAttribute xmi:type="uml:Property" xmi:id="ts2" name="flag"><type xmi:idref="string"/></ownedAttribute>
              <ownedAttribute xmi:type="uml:Property" xmi:id="tb2" name="disabled"><type xmi:idref="boolean"/></ownedAttribute>
              <filePart><mdOwnedViews>
                <mdElement xmi:id="v" elementClass="Class"><elementID xmi:idref="block"/><geometry>0,0,100,40</geometry></mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[],"relations":[],"views":[{"id":"v","modelElementId":"block","bounds":"0,0,100,40"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        var rows = mapper.readTree(model.path("views").get(0).path("style").path("mdElementTags").asText("[]"));
        assertEquals(4, rows.size());
        var byName = new java.util.HashMap<String, String>();
        for (JsonNode row : rows) byName.put(row.path("name").asText(), row.path("value").asText());
        // An explicit value that differs from the declared default still prints as a bare name.
        assertTrue(byName.containsKey("minimize"));
        assertEquals("", byName.get("minimize"));
        assertTrue(byName.containsKey("note"));
        assertEquals("", byName.get("note"), "a genuinely empty String tag keeps its row");
        assertTrue(byName.containsKey("flag"));
        assertEquals("false", byName.get("disabled"));
    }

    @Test
    void commentStereotypeUsesDeclaredNameNotMachineNameForAnyStereotype() throws Exception {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001" xmlns:custom="urn:custom">
              <packagedElement xmi:type="uml:Stereotype" xmi:id="def-vo" name="verification objective">
                <ownedAttribute xmi:type="uml:Property" xmi:id="p1" name="base_Element"/>
              </packagedElement>
              <packagedElement xmi:type="uml:Stereotype" xmi:id="def-custom" name="some custom kind">
                <ownedAttribute xmi:type="uml:Property" xmi:id="p2" name="base_Element"/>
              </packagedElement>
              <packagedElement xmi:type="uml:Comment" xmi:id="c1" body="first"/>
              <packagedElement xmi:type="uml:Comment" xmi:id="c2" body="second"/>
              <custom:verification_objective xmi:id="a1" base_Element="c1"/>
              <custom:some_custom_kind xmi:id="a2" base_Element="c2"/>
              <filePart><mdOwnedViews>
                <mdElement xmi:id="v1" elementClass="Comment"><elementID xmi:idref="c1"/><geometry>0,0,100,40</geometry></mdElement>
                <mdElement xmi:id="v2" elementClass="Comment"><elementID xmi:idref="c2"/><geometry>0,50,100,40</geometry></mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[
              {"id":"c1","metaClass":"uml:Comment","body":"first"},
              {"id":"c2","metaClass":"uml:Comment","body":"second"}
            ],"relations":[],"views":[
              {"id":"v1","modelElementId":"c1","bounds":"0,0,100,40"},
              {"id":"v2","modelElementId":"c2","bounds":"0,50,100,40"}]}
            """);
        var before = model.deepCopy();
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        var views = model.path("views");
        assertEquals("[\"verification objective\"]", views.get(0).path("style").path("mdSourceStereotypes").asText());
        assertEquals("[\"some custom kind\"]", views.get(1).path("style").path("mdSourceStereotypes").asText());
        assertEquals("0,0,100,40", views.get(0).path("bounds").asText());
        for (JsonNode view : model.path("views")) ((tools.jackson.databind.node.ObjectNode) view).remove("style");
        for (JsonNode view : before.path("views")) ((tools.jackson.databind.node.ObjectNode) view).remove("style");
        assertEquals(before, model, "only view.style may change");
    }

    /**
     * A tag whose value is a fully resolved element reference keeps the target id as display
     * metadata (so a viewer can locate e.g. an Actor's owned icon without matching by name),
     * while String/Boolean/Enumeration-literal values and unresolved tokens carry no id.
     */
    @Test
    void elementReferenceTagKeepsResolvedIdButStringBooleanEnumAndUnresolvedDoNot() throws Exception {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001" xmlns:sysml="urn:sysml" xmlns:custom="urn:custom">
              <packagedElement xmi:type="uml:PrimitiveType" xmi:id="_string" name="String"/>
              <packagedElement xmi:type="uml:PrimitiveType" xmi:id="_boolean" name="Boolean"/>
              <packagedElement xmi:type="uml:Actor" xmi:id="_actor1" name="Sponsor"/>
              <packagedElement xmi:type="uml:Actor" xmi:id="_actor2" name="Operator"/>
              <packagedElement xmi:type="uml:Enumeration" xmi:id="_kind" name="Status Kind">
                <ownedLiteral xmi:type="uml:EnumerationLiteral" xmi:id="_cots" name="COTS"/>
              </packagedElement>
              <packagedElement xmi:type="uml:Class" xmi:id="_vp" name="A Viewpoint"/>
              <packagedElement xmi:type="uml:Class" xmi:id="_hw" name="A Block"/>
              <sysml:Viewpoint xmi:id="_av" base_Class="_vp" stakeholder="_actor1"/>
              <custom:multi xmi:id="_am" base_Class="_vp" stakeholders="_actor1 _actor2"/>
              <custom:Frame xmi:id="_as" base_Class="_vp" note="plain text" enabled="true" quality="_cots"/>
              <custom:Frame xmi:id="_au" base_Class="_vp" owner="_does_not_resolve"/>
              <custom:hardware xmi:id="_ah" base_Class="_hw" development="_cots"/>
              <xmi:Extension><stereotypesHREFS>
                <tag name="sysml:Viewpoint:stakeholder" tagID="ts"/>
                <tag name="custom:multi:stakeholders" tagID="tm"/>
                <tag name="custom:Frame:note" tagID="tn"/>
                <tag name="custom:Frame:enabled" tagID="te"/>
                <tag name="custom:Frame:quality" tagID="tq"/>
                <tag name="custom:Frame:owner" tagID="to"/>
                <tag name="custom:hardware:development" tagID="td"/>
              </stereotypesHREFS></xmi:Extension>
              <ownedAttribute xmi:type="uml:Property" xmi:id="ts" name="stakeholder"><type xmi:idref="_actor1"/></ownedAttribute>
              <ownedAttribute xmi:type="uml:Property" xmi:id="tm" name="stakeholders"/>
              <ownedAttribute xmi:type="uml:Property" xmi:id="tn" name="note"><type xmi:idref="_string"/></ownedAttribute>
              <ownedAttribute xmi:type="uml:Property" xmi:id="te" name="enabled"><type xmi:idref="_boolean"/></ownedAttribute>
              <ownedAttribute xmi:type="uml:Property" xmi:id="tq" name="quality"><type xmi:idref="_kind"/></ownedAttribute>
              <ownedAttribute xmi:type="uml:Property" xmi:id="to" name="owner"/>
              <ownedAttribute xmi:type="uml:Property" xmi:id="td" name="development"><type xmi:idref="_kind"/></ownedAttribute>
              <filePart><mdOwnedViews>
                <mdElement xmi:id="v" elementClass="Class"><elementID xmi:idref="_vp"/><geometry>0,0,120,60</geometry><mdOwnedViews/></mdElement>
                <mdElement xmi:id="w" elementClass="Class"><elementID xmi:idref="_hw"/><geometry>0,80,120,60</geometry><mdOwnedViews/></mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[],"relations":[],"views":[
              {"id":"v","modelElementId":"_vp","bounds":"0,0,120,60"},
              {"id":"w","modelElementId":"_hw","bounds":"0,80,120,60"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        JsonNode tags = mapper.readTree(model.path("views").get(0).path("style").path("mdElementTags").asText("[]"));
        java.util.Map<String, JsonNode> byName = new java.util.HashMap<>();
        for (JsonNode tag : tags) byName.put(tag.path("name").asText(), tag);
        // Positive: a fully resolved element reference keeps a single referenceId.
        assertEquals("Sponsor", byName.get("stakeholder").path("value").asText());
        assertEquals("_actor1", byName.get("stakeholder").path("referenceId").asText());
        assertFalse(byName.get("stakeholder").has("referenceIds"));
        // Several resolved ids stay a list, never one pseudo-id.
        assertEquals("_actor1 _actor2", byName.get("stakeholders").path("referenceIds").asText());
        assertFalse(byName.get("stakeholders").has("referenceId"));
        // String / Boolean / Enumeration-literal values never carry an id.
        assertFalse(byName.get("note").has("referenceId"));
        assertFalse(byName.get("enabled").has("referenceId"));
        assertFalse(byName.get("quality").has("referenceId"));
        // An unresolved element token is dropped entirely (an id is never display text), so it can
        // neither fake a name nor a referenceId.
        assertNull(byName.get("owner"));
        // Enumeration-literal valued hardware tag (development = COTS) also gains no id.
        JsonNode hwTags = mapper.readTree(model.path("views").get(1).path("style").path("mdElementTags").asText("[]"));
        JsonNode dev = null;
        for (JsonNode tag : hwTags) if ("development".equals(tag.path("name").asText())) dev = tag;
        assertNotNull(dev);
        assertEquals("COTS", dev.path("value").asText());
        assertFalse(dev.has("referenceId"), "an enumeration literal is plain text, not an icon target");
    }

    private static String findTag(JsonNode tags, String name) {
        for (JsonNode tag : tags) if (name.equals(tag.path("name").asText())) return tag.path("value").asText();
        return null;
    }

    @Test
    void portInheritsFlowDirectionFromTypeAcrossMultiLevelAndRedefinition() throws Exception {
        // Type chain Grandparent <- Parent <- Child; the port's type is Child. A FlowProperty on an
        // inherited member must reach the port across two generalization hops, but a member that a
        // more derived declaration redefines must not double-count its superseded direction.
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001"
                     xmlns:sysml="http://www.omg.org/spec/SysML/20150709/SysML"
                     xmlns:other="http://example.com/schemas/Other.xmi">
              <packagedElement xmi:type="uml:Class" xmi:id="grand">
                <ownedAttribute xmi:type="uml:Property" xmi:id="g-flow" name="payload" type="rf"/>
              </packagedElement>
              <packagedElement xmi:type="uml:Class" xmi:id="parent">
                <generalization xmi:type="uml:Generalization" xmi:id="gp" general="grand"/>
              </packagedElement>
              <packagedElement xmi:type="uml:Class" xmi:id="child">
                <generalization xmi:type="uml:Generalization" xmi:id="cp" general="parent"/>
              </packagedElement>
              <packagedElement xmi:type="uml:Class" xmi:id="plain" name="No Flow"/>
              <packagedElement xmi:type="uml:Class" xmi:id="nonSysmlType">
                <ownedAttribute xmi:type="uml:Property" xmi:id="n-flow" name="payload" type="rf"/>
              </packagedElement>
              <packagedElement xmi:type="uml:Port" xmi:id="port" name="p" type="child"/>
              <packagedElement xmi:type="uml:Port" xmi:id="portPlain" name="q" type="plain"/>
              <packagedElement xmi:type="uml:Port" xmi:id="portNonSysml" name="r" type="nonSysmlType"/>
              <packagedElement xmi:type="uml:Port" xmi:id="portConj" name="s" isConjugated="true" type="child"/>
              <sysml:FlowProperty xmi:id="fp" base_Property="g-flow" direction="in"/>
              <other:FlowProperty xmi:id="nfp" base_Property="n-flow" direction="inout"/>
              <filePart><mdOwnedViews>
                <mdElement xmi:id="vp" elementClass="Port"><elementID xmi:idref="port"/><geometry>0,0,15,15</geometry></mdElement>
                <mdElement xmi:id="vq" elementClass="Port"><elementID xmi:idref="portPlain"/><geometry>20,0,15,15</geometry></mdElement>
                <mdElement xmi:id="vr" elementClass="Port"><elementID xmi:idref="portNonSysml"/><geometry>40,0,15,15</geometry></mdElement>
                <mdElement xmi:id="vs" elementClass="Port"><elementID xmi:idref="portConj"/><geometry>60,0,15,15</geometry></mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[],"relations":[],"diagrams":[],"views":[
              {"id":"vp","diagramId":"d","modelElementId":"port","bounds":"0,0,15,15","style":{}},
              {"id":"vq","diagramId":"d","modelElementId":"portPlain","bounds":"20,0,15,15","style":{}},
              {"id":"vr","diagramId":"d","modelElementId":"portNonSysml","bounds":"40,0,15,15","style":{}},
              {"id":"vs","diagramId":"d","modelElementId":"portConj","bounds":"60,0,15,15","style":{}}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        JsonNode p = model.path("views").get(0).path("style");
        // The direction lives on Grandparent's member; Child is two generalization hops below it.
        assertEquals("true", p.path("mdFlowPortDirectionVisible").asText());
        assertEquals("in", p.path("mdFlowPortDirection").asText());
        // A type with no FlowProperty direction never gains a guessed chevron.
        assertFalse(model.path("views").get(1).path("style").has("mdFlowPortDirection"));
        // A same-named FlowProperty in another namespace does not propagate onto a plain port.
        assertFalse(model.path("views").get(2).path("style").has("mdFlowPortDirection"));
        // Conjugation swaps a lone in to out.
        assertEquals("out", model.path("views").get(3).path("style").path("mdFlowPortDirection").asText());
    }

    @Test
    void portTypeDirectionSkipsRedefinedMemberToAvoidDoubleCounting() throws Exception {
        // Parent declares an "in" flow; Child redefines it with an "out" flow. After the redefinition
        // collapses to the derived declaration only "out" remains, so the merged direction is "out".
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001"
                     xmlns:sysml="http://www.omg.org/spec/SysML/20150709/SysML">
              <packagedElement xmi:type="uml:Class" xmi:id="base">
                <ownedAttribute xmi:type="uml:Property" xmi:id="base-flow" name="payload" type="rf"/>
              </packagedElement>
              <packagedElement xmi:type="uml:Class" xmi:id="derived">
                <generalization xmi:type="uml:Generalization" xmi:id="g" general="base"/>
                <ownedAttribute xmi:type="uml:Property" xmi:id="derived-flow" name="payload" type="rf">
                  <redefinedProperty xmi:idref="base-flow"/>
                </ownedAttribute>
              </packagedElement>
              <packagedElement xmi:type="uml:Port" xmi:id="port" name="p" type="derived"/>
              <sysml:FlowProperty xmi:id="fp1" base_Property="base-flow" direction="in"/>
              <sysml:FlowProperty xmi:id="fp2" base_Property="derived-flow" direction="out"/>
              <filePart><mdOwnedViews>
                <mdElement xmi:id="vp" elementClass="Port"><elementID xmi:idref="port"/><geometry>0,0,15,15</geometry></mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[],"relations":[],"diagrams":[],"views":[
              {"id":"vp","diagramId":"d","modelElementId":"port","bounds":"0,0,15,15","style":{}}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        // If the superseded "in" were still counted, in+out would wrongly merge to inout; it must not.
        assertEquals("out", model.path("views").get(0).path("style").path("mdFlowPortDirection").asText());
        // With both members retained, their real directions aggregate to inout, even when conjugated.
        String mixed = xml.replace("<redefinedProperty xmi:idref=\"base-flow\"/>", "");
        for (String source : java.util.List.of(mixed, mixed.replace("xmi:id=\"port\" name=\"p\"", "xmi:id=\"port\" name=\"p\" isConjugated=\"true\""))) {
            ModelPresentationReader.enrich(model, source.getBytes(StandardCharsets.UTF_8), mapper);
            assertEquals("inout", model.path("views").get(0).path("style").path("mdFlowPortDirection").asText());
        }
    }

    @Test
    void classLegacyTagCompartmentMarkerDoesNotDrawElementTags() throws Exception {
        // A Class shape whose tag compartment marker is the legacy TAGGED_VALUES (not the inline
        // TAGGED_VALUES2 that MagicDraw prints from) shows no tag panel natively; emitting one
        // overdraws a hardware «development = COTS» row. An inline-compartment view still shows it.
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/spec/XMI/20131001" xmlns:custom="urn:custom">
              <packagedElement xmi:type="uml:Class" xmi:id="hw" name="Scanner"/>
              <packagedElement xmi:type="uml:Actor" xmi:id="actor" name="Observer"/>
              <custom:hardware xmi:id="ah" base_Class="hw" development="COTS"/>
              <custom:hardware xmi:id="aa" base_Actor="actor" development="COTS"/>
              <xmi:Extension><stereotypesHREFS>
                <tag name="custom:hardware:development" tagID="td"/>
              </stereotypesHREFS></xmi:Extension>
              <ownedAttribute xmi:type="uml:Property" xmi:id="td" name="development"/>
              <filePart><mdOwnedViews>
                <mdElement xmi:id="legacy" elementClass="Class"><elementID xmi:idref="hw"/><geometry>0,0,120,60</geometry>
                  <compartment compartmentID="TAGGED_VALUES"/></mdElement>
                <mdElement xmi:id="inline" elementClass="Class"><elementID xmi:idref="hw"/><geometry>0,80,120,60</geometry>
                  <compartment compartmentID="TAGGED_VALUES2"/></mdElement>
                <mdElement xmi:id="actor-view" elementClass="Actor"><elementID xmi:idref="actor"/><geometry>0,160,120,60</geometry>
                  <compartment compartmentID="TAGGED_VALUES"/></mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        JsonNode model = mapper.readTree("""
            {"elements":[{"id":"hw","metaClass":"uml:Class"}],"relations":[],"diagrams":[],"views":[
              {"id":"legacy","modelElementId":"hw","bounds":"0,0,120,60"},
              {"id":"inline","modelElementId":"hw","bounds":"0,80,120,60"},
              {"id":"actor-view","modelElementId":"actor","bounds":"0,160,120,60"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        assertFalse(model.path("views").get(0).path("style").has("mdElementTags"),
            "legacy TAGGED_VALUES marker must not draw element tags on a Class");
        JsonNode inline = mapper.readTree(model.path("views").get(1).path("style").path("mdElementTags").asText("[]"));
        assertEquals(1, inline.size());
        assertEquals("development", inline.get(0).path("name").asText());
        assertEquals("\"COTS\"", inline.get(0).path("value").asText(), "raw string formatting is preserved");
        assertTrue(model.path("views").get(2).path("style").has("mdElementTags"),
            "Actor legacy tag display remains visible");
    }

}
