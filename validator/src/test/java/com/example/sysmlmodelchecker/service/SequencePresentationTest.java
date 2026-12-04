package com.example.sysmlmodelchecker.service;

import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

class SequencePresentationTest {
    private final ObjectMapper mapper = new ObjectMapper();

    @Test
    void sequenceNotationKeepsSourceLabelsTypesGuardsAndOnlyDirectVisibleSeparators() throws Exception {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/XMI" xmlns:sysml="urn:sysml">
              <packagedElement xmi:id="person" xmi:type="uml:Actor" name="Operator"/>
              <packagedElement xmi:id="device" xmi:type="uml:Class" name="Device"/>
              <sysml:Block base_Class="device"/>
              <ownedAttribute xmi:id="p" type="person"/>
              <ownedAttribute xmi:id="q" name="unit"><type xmi:idref="device"/></ownedAttribute>
              <lifeline xmi:id="a" represents="p"/><lifeline xmi:id="b"><represents xmi:idref="q"/></lifeline>
              <fragment xmi:id="loop" interactionOperator="loop"/><fragment xmi:id="alt" interactionOperator="alt"/>
              <filePart><mdOwnedViews>
                <mdElement xmi:id="head-a" elementClass="SequenceLifeline"><elementID xmi:idref="a"/><geometry>0,0,80,20</geometry></mdElement>
                <mdElement xmi:id="head-b" elementClass="SequenceLifeline"><elementID xmi:idref="b"/><geometry>200,0,80,20</geometry></mdElement>
                <mdElement xmi:id="loop-view" elementClass="CombinedFragment"><elementID xmi:idref="loop"/><geometry>0,50,300,300</geometry>
                  <operands><mdElement xmi:id="guard-view" elementClass="InteractionOperand"><elementID xmi:idref="guard"/><geometry>0,70,300,280</geometry>
                    <text>[while ready &amp; enabled]</text><mdOwnedViews>
                      <mdElement xmi:id="alt-view" elementClass="CombinedFragment"><elementID xmi:idref="alt"/><geometry>10,100,280,200</geometry><operands>
                        <mdElement elementClass="Split"><geometry>10,180,280,6</geometry></mdElement>
                        <mdElement elementClass="Split"><visible xmi:value="false"/><geometry>10,220,280,6</geometry></mdElement>
                      </operands></mdElement>
                    </mdOwnedViews></mdElement></operands>
                </mdElement>
              </mdOwnedViews></filePart>
            </xmi:XMI>
            """;
        var model = mapper.readTree("""
            {"elements":[{"id":"unchanged"}],"relations":[],"views":[
              {"id":"head-a","modelElementId":"a","bounds":"0,0,80,20","style":{"existing":"kept"}},
              {"id":"head-b","modelElementId":"b"},{"id":"loop-view","modelElementId":"loop"},
              {"id":"guard-view","modelElementId":"guard"},{"id":"alt-view","modelElementId":"alt"},
              {"id":"head-a","modelElementId":"unrelated"}]}
            """);
        var before = model.deepCopy();
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        var styles = model.path("views");
        assertEquals(": Operator", styles.get(0).path("style").path("mdLifelineLabel").asText());
        assertEquals("true", styles.get(0).path("style").path("mdLifelineActor").asText());
        assertEquals("Operator", styles.get(0).path("style").path("mdLifelineTypeName").asText());
        assertEquals("kept", styles.get(0).path("style").path("existing").asText());
        assertEquals("unit : Device", styles.get(1).path("style").path("mdLifelineLabel").asText());
        assertEquals("false", styles.get(1).path("style").path("mdLifelineActor").asText());
        assertEquals("[\"Block\"]", styles.get(1).path("style").path("mdLifelineStereotypes").asText());
        assertEquals("loop", styles.get(2).path("style").path("mdInteractionOperator").asText());
        assertEquals("[]", styles.get(2).path("style").path("mdInteractionSeparators").asText());
        assertEquals("0,50,300,300", styles.get(2).path("style").path("mdSourceBounds").asText());
        assertEquals("[while ready & enabled]", styles.get(3).path("style").path("mdSourceText").asText());
        assertEquals("alt", styles.get(4).path("style").path("mdInteractionOperator").asText());
        assertEquals("[{\"bounds\":\"10,180,280,6\"}]", styles.get(4).path("style").path("mdInteractionSeparators").asText());
        assertFalse(styles.get(5).has("style"));
        for (JsonNode view : model.path("views")) ((tools.jackson.databind.node.ObjectNode) view).remove("style");
        for (JsonNode view : before.path("views")) ((tools.jackson.databind.node.ObjectNode) view).remove("style");
        assertEquals(before, model, "only view.style may change");
    }

    @Test
    void sequenceMessagesNumberByDiagramYRespectHiddenNamesAndKeepReplyAndOriginalPaths() throws Exception {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/XMI">
              <message xmi:id="late" messageSort="reply"/><message xmi:id="early"/>
              <filePart><mdOwnedViews>
                <mdElement xmi:id="frame" elementClass="DiagramFrame"><elementID xmi:idref="diagram"/><geometry>0,0,300,400</geometry><symbolStyleID>numbers</symbolStyleID></mdElement>
                <mdElement xmi:id="late-view" elementClass="SeqMessage"><elementID xmi:idref="late"/><geometry>20,200; 250,200;</geometry><nameVisible xmi:value="true"/><mdOwnedViews>
                  <mdElement elementClass="MessageSignature"><geometry>40,185,80,12</geometry><text>Result</text></mdElement>
                </mdOwnedViews></mdElement>
                <mdElement xmi:id="early-view" elementClass="SeqMessage"><elementID xmi:idref="early"/><geometry>250,100; 20,100;</geometry><nameVisible xmi:value="true"/><mdOwnedViews>
                  <mdElement elementClass="MessageSignature"><geometry>40,85,80,12</geometry><text>Start</text></mdElement>
                  <mdElement elementClass="MessageSignature"><visible xmi:value="false"/><geometry>0,0,10,10</geometry><text>hidden</text></mdElement>
                </mdOwnedViews></mdElement>
                <mdElement xmi:id="hidden-view" elementClass="SeqMessage"><elementID xmi:idref="early"/><geometry>250,300; 20,300;</geometry><nameVisible xmi:value="false"/><mdOwnedViews>
                  <mdElement elementClass="MessageSignature"><geometry>40,285,80,12</geometry><text>Hidden name</text></mdElement>
                </mdOwnedViews></mdElement>
                <mdElement xmi:id="other-view" elementClass="SeqMessage"><elementID xmi:idref="early"/><geometry>250,50; 20,50;</geometry><nameVisible xmi:value="true"/><properties>
                  <mdElement elementClass="BooleanProperty"><propertyID>SHOW_MESSAGE_NUMBERS</propertyID><value xmi:value="false"/></mdElement>
                </properties><mdOwnedViews><mdElement elementClass="MessageSignature"><geometry>40,35,80,12</geometry><text>Other</text></mdElement></mdOwnedViews></mdElement>
              </mdOwnedViews><mdElement><propertyManagerID>numbers</propertyManagerID>
                <mdElement elementClass="BooleanProperty"><propertyID>SHOW_MESSAGE_NUMBERS</propertyID><value xmi:value="true"/></mdElement>
                <mdElement elementClass="BooleanProperty"><propertyID>USE_ADVANCED_NUMBERING</propertyID><value xmi:value="true"/></mdElement>
              </mdElement></filePart>
            </xmi:XMI>
            """;
        var model = mapper.readTree("""
            {"elements":[],"relations":[],"views":[{"id":"frame","modelElementId":"diagram","diagramId":"diagram"},
              {"id":"late-view","modelElementId":"diagram-link:late-view","diagramId":"diagram","bounds":"20,200; 250,200;"},
              {"id":"early-view","modelElementId":"early","diagramId":"diagram"},
              {"id":"hidden-view","modelElementId":"early","diagramId":"diagram"},
              {"id":"other-view","modelElementId":"early","diagramId":"other"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        var views = model.path("views");
        var late = views.get(1).path("style");
        assertEquals("reply", late.path("mdMessageSort").asText());
        var labels = mapper.readTree(late.path("mdSourceLabels").asText());
        assertEquals("2: Result", labels.get(0).path("text").asText());
        assertEquals("40,185,80,12", labels.get(0).path("bounds").asText());
        assertEquals("MessageSignature", labels.get(0).path("kind").asText());
        assertEquals("true", labels.get(0).path("nameVisible").asText());
        labels = mapper.readTree(views.get(2).path("style").path("mdSourceLabels").asText());
        assertEquals(1, labels.size());
        assertEquals("1: Start", labels.get(0).path("text").asText());
        assertFalse(views.get(2).path("style").has("mdMessageSort"));
        assertEquals("[]", views.get(3).path("style").path("mdSourceLabels").asText());
        assertEquals("Other", mapper.readTree(views.get(4).path("style").path("mdSourceLabels").asText()).get(0).path("text").asText());
        assertEquals("20,200; 250,200;", views.get(1).path("bounds").asText());
    }

    @Test
    void sequenceSignatureWithAnExplicitNumberIsNotNumberedAgain() throws Exception {
        String xml = """
            <xmi:XMI xmlns:xmi="http://www.omg.org/XMI"><filePart><mdOwnedViews>
              <mdElement xmi:id="message" elementClass="SeqMessage"><elementID xmi:idref="semantic"/><geometry>50,100; 0,100;</geometry>
                <properties><mdElement elementClass="BooleanProperty"><propertyID>SHOW_MESSAGE_NUMBERS</propertyID><value xmi:value="true"/></mdElement></properties>
                <nameVisible xmi:value="true"/><mdOwnedViews><mdElement elementClass="MessageSignature"><geometry>5,85,40,12</geometry><text>2.1: Existing</text></mdElement></mdOwnedViews>
              </mdElement>
            </mdOwnedViews></filePart></xmi:XMI>
            """;
        var model = mapper.readTree("""
            {"views":[{"id":"message","modelElementId":"semantic"},{"id":"message","modelElementId":"wrong"}]}
            """);
        ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
        var labels = mapper.readTree(model.path("views").get(0).path("style").path("mdSourceLabels").asText());
        assertEquals("2.1: Existing", labels.get(0).path("text").asText());
        assertFalse(model.path("views").get(1).has("style"));
    }

    @Test
    void realSequencePresentationWhenSupplied() throws Exception {
        String fixture = System.getProperty("presentation.sequence.fixture"), source = System.getProperty("presentation.sequence.source");
        assumeTrue(fixture != null && source != null);
        var model = mapper.readTree(Files.readAllBytes(Path.of(fixture)));
        var before = model.deepCopy();
        ModelPresentationReader.enrich(model, Files.readAllBytes(Path.of(source)), mapper);
        int heads = 0, messages = 0, replies = 0, fragments = 0, guards = 0, separators = 0;
        for (JsonNode view : model.path("views")) {
            JsonNode style = view.path("style");
            if ("SequenceLifeline".equals(view.path("kind").asText())) {
                heads++;
                assertTrue(style.path("mdLifelineLabel").asText().startsWith(": "));
                if ("Operator".equals(style.path("mdLifelineTypeName").asText())) assertEquals("true", style.path("mdLifelineActor").asText());
                if ("Distiller".equals(style.path("mdLifelineTypeName").asText())) assertEquals("[\"Block\"]", style.path("mdLifelineStereotypes").asText());
            }
            if ("SeqMessage".equals(view.path("kind").asText())) {
                messages++;
                if ("reply".equals(style.path("mdMessageSort").asText())) replies++;
                var labels = mapper.readTree(style.path("mdSourceLabels").asText());
                assertEquals(1, labels.size());
                assertTrue(labels.get(0).path("text").asText().matches("[1-8]: .+"));
                if (labels.get(0).path("text").asText().contains("Operating Lamp On"))
                    assertEquals("3: Operating Lamp On", labels.get(0).path("text").asText());
            }
            if ("CombinedFragment".equals(view.path("kind").asText())) {
                fragments++;
                assertTrue(java.util.List.of("loop", "alt").contains(style.path("mdInteractionOperator").asText()));
                separators += mapper.readTree(style.path("mdInteractionSeparators").asText()).size();
            }
            if ("InteractionOperand".equals(view.path("kind").asText())) {
                guards++;
                assertTrue(style.path("mdSourceText").asText().startsWith("["));
            }
            ((tools.jackson.databind.node.ObjectNode) view).remove("style");
        }
        for (JsonNode view : before.path("views")) ((tools.jackson.databind.node.ObjectNode) view).remove("style");
        assertEquals(before, model);
        assertEquals(2, heads); assertEquals(8, messages); assertEquals(2, replies);
        assertEquals(2, fragments); assertEquals(4, guards); assertEquals(2, separators);
    }

}
