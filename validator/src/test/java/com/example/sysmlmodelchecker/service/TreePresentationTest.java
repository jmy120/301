package com.example.sysmlmodelchecker.service;

import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashSet;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

class TreePresentationTest {
    private final ObjectMapper mapper = new ObjectMapper();

    @Test void containmentAndGeneralizationUseTheSameSourceTreeWithoutAddingViews() {
        for (String kind : new String[]{"Generalization", "ContainmentLink"}) {
            String xml = """
                <xmi:XMI xmlns:xmi="http://www.omg.org/XMI"><filePart><mdOwnedViews>
                  <mdElement xmi:id="parent" elementClass="Class"><elementID xmi:idref="base"/><geometry>100,20,100,40</geometry></mdElement>
                  <mdElement xmi:id="tree" elementClass="Tree"><geometry>80,100,160,0</geometry>
                    <baseShape xmi:idref="parent"/><visible xmi:value="false"/>
                    <verticalBarX xmi:value="50"/><verticalBarY xmi:value="60"/>
                    <horizontalBarLeft xmi:value="80"/><horizontalBarRight xmi:value="240"/><horizontalBarY xmi:value="100"/>
                    <properties><mdElement elementClass="ColorProperty"><propertyID>PEN_COLOR</propertyID><value>1,2,3</value></mdElement></properties>
                  </mdElement>
                  <mdElement xmi:id="edge" elementClass="%s"><geometry>80,100;80,140;</geometry><treeID xmi:idref="tree"/></mdElement>
                </mdOwnedViews></filePart></xmi:XMI>
                """.formatted(kind);
            JsonNode model = mapper.readTree("""
                {"elements":[{"id":"base"}],"relations":[],"views":[
                  {"id":"parent","modelElementId":"base","bounds":"100,20,100,40"},
                  {"id":"edge","modelElementId":"diagram-link:edge","bounds":"80,100;80,140;"}]}
                """);
            String original = withoutStyles(model);
            ModelPresentationReader.enrich(model, xml.getBytes(StandardCharsets.UTF_8), mapper);
            var tree = mapper.readTree(model.path("views").get(1).path("style").path("mdConnectorTree").asText());
            assertEquals(kind, tree.path("kind").asText());
            assertEquals("parent", tree.path("baseViewId").asText());
            assertEquals("100,20,100,40", tree.path("baseBounds").asText());
            assertEquals("50", tree.path("verticalBarX").asText());
            assertEquals("false", tree.path("visible").asText());
            assertEquals(original, withoutStyles(model));
        }
    }

    @Test void realProjectTreesWhenSupplied() throws Exception {
        String cases = System.getProperty("presentation.tree.cases");
        assumeTrue(cases != null);
        for (JsonNode row : mapper.readTree(Files.readAllBytes(Path.of(cases)))) {
            Path fixture = Path.of(row.path("fixture").asText()), source = Path.of(row.path("source").asText());
            JsonNode model = mapper.readTree(Files.readAllBytes(fixture));
            String original = withoutStyles(model);
            ModelPresentationReader.enrich(model,
                ModelSourceConverter.toParserPayload(Files.readAllBytes(source), source.getFileName().toString()), mapper);
            var trees = new HashSet<String>();
            int branches = 0;
            for (JsonNode view : model.path("views")) if (view.path("style").has("mdConnectorTree")) {
                var tree = mapper.readTree(view.path("style").path("mdConnectorTree").asText());
                trees.add(tree.path("id").asText());
                assertFalse(tree.path("baseBounds").asText().isBlank());
                assertTrue(view.path("bounds").asText().contains(";"));
                branches++;
            }
            assertEquals(row.path("trees").asInt(), trees.size(), source.toString());
            assertEquals(row.path("branches").asInt(), branches, source.toString());
            assertEquals(original, withoutStyles(model), "Only view styles may change");
            Files.writeString(Path.of(row.path("output").asText()), mapper.writeValueAsString(model), StandardCharsets.UTF_8);
        }
    }

    private String withoutStyles(JsonNode model) {
        JsonNode copy = mapper.readTree(model.toString());
        for (JsonNode view : copy.path("views")) ((ObjectNode) view).remove("style");
        return copy.toString();
    }
}
