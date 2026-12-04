import com.google.gson.GsonBuilder;
import com.nomagic.magicdraw.commandline.ProjectCommandLine;
import com.nomagic.magicdraw.core.Project;
import com.nomagic.magicdraw.export.image.ImageExporter;
import com.nomagic.magicdraw.uml.symbols.DiagramPresentationElement;
import com.nomagic.magicdraw.uml.symbols.PresentationElement;
import com.nomagic.magicdraw.uml.symbols.paths.PathElement;
import com.nomagic.magicdraw.uml.symbols.shapes.BaseTreeShape;
import com.nomagic.magicdraw.uml.symbols.shapes.TextObject;

import java.awt.Point;
import java.awt.Rectangle;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Properties;
import java.util.Set;

/** Development oracle: load projects read-only and inspect the installed MagicDraw renderer. */
public final class MagicDrawRenderProbe extends ProjectCommandLine {
    private Path output;
    private Set<String> selected = Set.of();

    public static void main(String[] args) throws Exception {
        new MagicDrawRenderProbe().launch(args);
    }

    @Override protected void parseArguments(String[] args) throws Exception {
        for (String arg : args) {
            if (arg.startsWith("output=")) output = Path.of(arg.substring(7)).toAbsolutePath();
            if (arg.startsWith("diagrams=")) selected = Set.copyOf(Arrays.asList(arg.substring(9).split(",")));
        }
        if (output == null) throw new IllegalArgumentException("Required: project=<mdzip> output=<directory> [diagrams=<semantic IDs>]");
        Files.createDirectories(output);
    }

    @Override protected byte execute(Properties props, Project project) {
        if (project == null) return 1;
        try {
            List<Map<String, Object>> diagrams = new ArrayList<>();
            for (DiagramPresentationElement diagram : project.getDiagrams()) {
                String id = diagram.getDiagram().getID();
                if (!selected.isEmpty() && !selected.contains(id)) continue;
                diagram.ensureLoaded();
                Map<String, Object> record = new LinkedHashMap<>();
                record.put("id", id);
                record.put("representationId", diagram.getID());
                record.put("name", diagram.getDiagram().getName());
                List<Map<String, Object>> symbols = new ArrayList<>();
                collect(diagram.getPresentationElements(), symbols, diagram.getID(), diagram.isVisible());
                record.put("symbols", symbols);
                Path svg = output.resolve(id + ".svg");
                ImageExporter.export(diagram, ImageExporter.SVG, svg.toFile());
                record.put("svg", svg.getFileName().toString());
                diagrams.add(record);
                // Persist each completed diagram if a later unsupported diagram fails.
                Files.writeString(output.resolve("native-render.json"),
                    new GsonBuilder().setPrettyPrinting().disableHtmlEscaping().create().toJson(diagrams), StandardCharsets.UTF_8);
                System.out.println("PROBE " + id + " symbols=" + symbols.size());
            }
            if (!selected.isEmpty() && diagrams.size() != selected.size())
                throw new IllegalArgumentException("Some requested diagrams were absent: " + selected);
            return 0;
        } catch (Exception e) {
            e.printStackTrace();
            return 1;
        }
    }

    private static List<List<List<Integer>>> points(List<List<Point>> paths) {
        return paths.stream().map(path -> path.stream().map(p -> List.of(p.x, p.y)).toList()).toList();
    }

    private static void collect(List<PresentationElement> elements, List<Map<String, Object>> output,
                                String parentId, boolean parentVisible) throws Exception {
        for (PresentationElement element : elements) {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", element.getID());
            item.put("class", element.getClass().getName());
            item.put("visible", element.isVisible());
            item.put("parentId", parentId);
            item.put("effectiveVisible", parentVisible && element.isVisible());
            Rectangle b = element.getBounds();
            if (b != null) item.put("bounds", List.of(b.x, b.y, b.width, b.height));
            if (element instanceof PathElement path) item.put("paths", points(path.getPaths()));
            if (element instanceof BaseTreeShape tree) {
                item.put("baseViewId", tree.getBaseClass().getID());
                item.put("verticalBarX", tree.getVerticalBarX());
                item.put("verticalBarY", tree.getVerticalBarY());
                item.put("horizontalBarLeft", tree.getHorizontalBarLeft());
                item.put("horizontalBarRight", tree.getHorizontalBarRight());
                item.put("horizontalBarY", tree.getHorizontalBarY());
                item.put("paths", points(tree.getPaths()));
                item.put("connectors", tree.getTreeConnectors().stream().map(c -> c.getID()).toList());
            }
            if (element instanceof TextObject text) {
                item.put("text", text.getTextToDisplay());
                var font = text.getFont();
                item.put("font", Map.of("family", font.getFamily(), "size", font.getSize(), "style", font.getStyle()));
                item.put("alignment", text.getAlignment().toString());
            }
            output.add(item);
            collect(element.getPresentationElements(), output, element.getID(), parentVisible && element.isVisible());
        }
    }
}
