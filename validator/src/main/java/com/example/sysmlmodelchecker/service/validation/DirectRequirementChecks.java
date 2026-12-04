package com.example.sysmlmodelchecker.service.validation;

import com.example.sysmlmodelchecker.model.dto.*;
import java.util.*;

/** Checks on exported source geometry and explicit semantic references, never rendered SVG. */
final class DirectRequirementChecks {
    private static final double EPS = 0.5;
    private final Map<String, Map<String, Boolean>> violations = new LinkedHashMap<>();
    private final Map<String, ModelElement> elements = new LinkedHashMap<>();
    private final Map<String, ModelRelation> relations = new LinkedHashMap<>();
    private final Map<String, List<ModelView>> views = new LinkedHashMap<>();
    private record Point(double x, double y) {}
    private record Box(ModelView view, String type, double x, double y, double w, double h) {
        double center(boolean row) { return row ? y + h / 2 : x + w / 2; }
        double start(boolean row) { return row ? x : y; }
        double size(boolean row) { return row ? w : h; }
        double crossSize(boolean row) { return row ? h : w; }
    }
    private record Edge(ModelView view, List<Point> points, boolean control) {}

    static Map<String, Map<String, Boolean>> evaluate(ParsedModel model) {
        var checks = new DirectRequirementChecks();
        for (String code : List.of("GEN-013", "GEN-014", "GEN-015", "ACT-013", "ACT-014", "ACT-015", "SEQ-009", "SEQ-010"))
            checks.violations.put(code, new LinkedHashMap<>());
        model.getElements().forEach(e -> checks.elements.putIfAbsent(e.getId(), e));
        model.getRelations().forEach(r -> checks.relations.putIfAbsent(r.getId(), r));
        model.getViews().forEach(v -> checks.views.computeIfAbsent(v.getDiagramId(), k -> new ArrayList<>()).add(v));
        for (ModelDiagram diagram : model.getDiagrams()) checks.diagram(diagram);
        checks.partitions();
        checks.interactionDepth();
        checks.messages();
        return checks.violations;
    }

    private void flag(String code, String id) { violations.get(code).put(id, true); }
    private static String text(Object value) { return value == null ? "" : value.toString().trim(); }
    private static boolean is(ModelElement e, String type) {
        return e != null && ModelTypeHierarchy.types(e.getMetaClass(), e.getStereotypes()).containsKey(ModelTypeHierarchy.key(type));
    }
    private static boolean is(ModelRelation r, String type) {
        return r != null && ModelTypeHierarchy.types(r.getMetaClass(), r.getKind(), r.getStereotypes()).containsKey(ModelTypeHierarchy.key(type));
    }
    private static boolean diagramType(String actual, String expected) {
        return text(actual).replaceFirst("(?i)^SysML\\s+", "").equalsIgnoreCase(expected);
    }
    private boolean type(ModelView v, String type) {
        return ModelTypeHierarchy.matches(v.getKind(), type) || is(elements.get(v.getModelElementId()), type)
                || is(relations.get(v.getModelElementId()), type);
    }
    private static List<Point> parsePoints(String value) {
        if (value == null || !value.contains(";")) return List.of();
        var result = new ArrayList<Point>();
        for (String part : value.split(";")) {
            if (part.isBlank()) continue;
            String[] pair = part.trim().split(",", -1);
            if (pair.length != 2) return List.of();
            try {
                double x = Double.parseDouble(pair[0].trim()), y = Double.parseDouble(pair[1].trim());
                if (!Double.isFinite(x) || !Double.isFinite(y)) return List.of();
                Point p = new Point(x, y);
                if (result.isEmpty() || distance(p, result.get(result.size() - 1)) > 0.001) result.add(p);
            } catch (NumberFormatException e) { return List.of(); }
        }
        return result.size() >= 2 ? result : List.of();
    }
    private static List<Point> points(ModelView v) {
        var result = parsePoints(v.getWaypoints());
        return result.isEmpty() ? parsePoints(v.getBounds()) : result;
    }
    private Box box(ModelView v) {
        if (v.getBounds() == null || v.getBounds().contains(";")) return null;
        String[] values = v.getBounds().split(",", -1);
        if (values.length != 4) return null;
        double[] n = new double[4];
        try {
            for (int i = 0; i < 4; i++) {
                n[i] = Double.parseDouble(values[i].trim());
                if (!Double.isFinite(n[i])) return null;
            }
        } catch (NumberFormatException e) { return null; }
        if (n[2] <= 0 || n[3] <= 0) return null;
        String kind = text(v.getKind());
        if (kind.matches("(?i).*(Diagram|Frame|Text|Label|Note|Comment|Boundary|Port|Pin|ConnectorEnd|Compartment|Partition|Region).*")) return null;
        if (v.getModelElementId() == null || type(v, "Port") || type(v, "Pin")) return null;
        ModelElement semantic = elements.get(v.getModelElementId());
        String key = ModelTypeHierarchy.key(semantic == null ? kind : semantic.getMetaClass());
        return new Box(v, key, n[0], n[1], n[2], n[3]);
    }
    private void diagram(ModelDiagram d) {
        var vs = views.getOrDefault(d.getId(), List.of());
        boolean activity = diagramType(d.getType(), "Activity Diagram") || vs.stream().anyMatch(v -> diagramType(v.getKind(), "Activity Diagram"));
        var edges = new ArrayList<Edge>();
        var boxes = new ArrayList<Box>();
        for (ModelView v : vs) {
            if ("diagram-structure".equals(v.getStyle().get("presentationKind"))) continue;
            var ps = points(v);
            boolean edge = type(v, "ControlFlow") || type(v, "ObjectFlow") || type(v, "Connector") || type(v, "Association")
                    || type(v, "Dependency") || type(v, "Generalization") || type(v, "Transition") || type(v, "Message");
            if (edge && !ps.isEmpty()) edges.add(new Edge(v, ps, type(v, "ControlFlow")));
            Box b = box(v);
            if (b != null && ps.isEmpty()) boxes.add(b);
        }
        for (int i = 0; i < edges.size(); i++) {
            Edge a = edges.get(i);
            for (int j = i + 1; j < edges.size(); j++) {
                Edge b = edges.get(j);
                if (a.view.getModelElementId() != null && Objects.equals(a.view.getModelElementId(), b.view.getModelElementId())) continue;
                if (crosses(a, b)) flag("GEN-013", d.getId());
            }
            if (!activity || !a.control) continue;
            for (int j = 1; j < a.points.size(); j++) {
                Point p = a.points.get(j - 1), q = a.points.get(j);
                if (Math.abs(p.x - q.x) > EPS && Math.abs(p.y - q.y) > EPS) flag("ACT-013", d.getId());
            }
            for (Box b : boxes) {
                if (!type(b.view, "Action")) continue;
                // The source/target action, its pins and enclosing structured action may contain an endpoint.
                if (contains(b, a.points.get(0), EPS) || contains(b, a.points.get(a.points.size() - 1), EPS)) continue;
                for (int j = 1; j < a.points.size(); j++)
                    if (passesInside(a.points.get(j - 1), a.points.get(j), b)) flag("ACT-014", d.getId());
            }
        }
        layout(d.getId(), boxes, true);
        layout(d.getId(), boxes, false);
    }
    private static double distance(Point a, Point b) { return Math.hypot(a.x - b.x, a.y - b.y); }
    private static boolean contains(Box b, Point p, double margin) {
        return p.x >= b.x - margin && p.x <= b.x + b.w + margin && p.y >= b.y - margin && p.y <= b.y + b.h + margin;
    }
    private static boolean contains(Box outer, Box inner) {
        return inner.x >= outer.x - EPS && inner.y >= outer.y - EPS && inner.x + inner.w <= outer.x + outer.w + EPS
                && inner.y + inner.h <= outer.y + outer.h + EPS && outer.w * outer.h > inner.w * inner.h + 1;
    }
    private static double cross(Point a, Point b) { return a.x * b.y - a.y * b.x; }
    private static Point minus(Point a, Point b) { return new Point(a.x - b.x, a.y - b.y); }
    private static boolean crosses(Edge a, Edge b) {
        for (int i = 1; i < a.points.size(); i++) for (int j = 1; j < b.points.size(); j++) {
            Point p = a.points.get(i - 1), q = b.points.get(j - 1);
            Point r = minus(a.points.get(i), p), s = minus(b.points.get(j), q);
            double det = cross(r, s);
            if (Math.abs(det) < 0.000001) continue; // Collinear overlap is a separate concern.
            double t = cross(minus(q, p), s) / det, u = cross(minus(q, p), r) / det;
            if (t < 0 || t > 1 || u < 0 || u > 1) continue;
            Point hit = new Point(p.x + t * r.x, p.y + t * r.y);
            if (distance(hit, a.points.get(0)) <= EPS || distance(hit, a.points.get(a.points.size() - 1)) <= EPS
                    || distance(hit, b.points.get(0)) <= EPS || distance(hit, b.points.get(b.points.size() - 1)) <= EPS) continue;
            return true;
        }
        return false;
    }
    private static boolean passesInside(Point p, Point q, Box b) {
        double lo = 0, hi = 1;
        double[] start = {p.x, p.y}, delta = {q.x - p.x, q.y - p.y};
        double[] min = {b.x + EPS, b.y + EPS}, max = {b.x + b.w - EPS, b.y + b.h - EPS};
        if (min[0] >= max[0] || min[1] >= max[1]) return false;
        for (int k = 0; k < 2; k++) {
            if (Math.abs(delta[k]) < 0.000001) {
                if (start[k] <= min[k] || start[k] >= max[k]) return false;
            } else {
                double t = (min[k] - start[k]) / delta[k], u = (max[k] - start[k]) / delta[k];
                lo = Math.max(lo, Math.min(t, u)); hi = Math.min(hi, Math.max(t, u));
                if (hi <= lo) return false;
            }
        }
        return hi > lo;
    }
    private void layout(String diagram, List<Box> boxes, boolean row) {
        var groups = new LinkedHashMap<String, List<Box>>();
        for (Box b : boxes) {
            if (!(type(b.view, "Class") || type(b.view, "Property") || type(b.view, "Action") || type(b.view, "State") || type(b.view, "UseCase"))) continue;
            Box parent = null;
            for (Box other : boxes) if (other != b && contains(other, b) && (parent == null || other.w * other.h < parent.w * parent.h)) parent = other;
            String key = b.type + "|" + (parent == null ? "root" : parent.view.getId());
            groups.computeIfAbsent(key, k -> new ArrayList<>()).add(b);
        }
        for (List<Box> group : groups.values()) {
            group.sort(Comparator.comparingDouble(b -> b.center(row)));
            for (int i = 0; i < group.size();) {
                Box anchor = group.get(i);
                var band = new ArrayList<Box>(); band.add(anchor);
                int j = i + 1;
                while (j < group.size() && Math.abs(group.get(j).center(row) - anchor.center(row)) <= Math.min(anchor.crossSize(row), group.get(j).crossSize(row)) * 0.25 + 2)
                    band.add(group.get(j++));
                i = j;
                if (band.size() < 3) continue;
                double alignment = Double.POSITIVE_INFINITY;
                for (double fraction : new double[]{0, 0.5, 1}) {
                    double min = Double.POSITIVE_INFINITY, max = Double.NEGATIVE_INFINITY;
                    for (Box b : band) {
                        double position = (row ? b.y : b.x) + b.crossSize(row) * fraction;
                        min = Math.min(min, position); max = Math.max(max, position);
                    }
                    alignment = Math.min(alignment, max - min);
                }
                if (alignment > 2) { flag("GEN-014", diagram); continue; }
                band.sort(Comparator.comparingDouble(b -> b.start(row)));
                var gaps = new ArrayList<Double>();
                for (int k = 1; k < band.size(); k++) gaps.add(band.get(k).start(row) - band.get(k - 1).start(row) - band.get(k - 1).size(row));
                if (gaps.stream().anyMatch(g -> g < 4)) continue; // Overlap/touch is handled elsewhere.
                var sorted = new ArrayList<>(gaps); sorted.sort(Double::compare);
                double median = sorted.get(sorted.size() / 2);
                if (sorted.get(sorted.size() - 1) - sorted.get(0) > Math.max(2, median * 0.1)) flag("GEN-015", diagram);
            }
        }
    }
    private void partitions() {
        for (ModelElement e : elements.values()) {
            if (!is(e, "ActivityPartition")) continue;
            ModelElement represented = elements.get(text(e.getAttributes().get("represents")));
            if (is(represented, "Actor")) flag("ACT-015", e.getId());
        }
    }
    private String interactionOwner(ModelElement e) {
        Set<String> seen = new HashSet<>();
        for (ModelElement p = e; p != null && seen.add(p.getId()); p = elements.get(p.getOwnerId()))
            if (is(p, "Interaction")) return p.getId();
        return null;
    }
    private void interactionDepth() {
        Map<String, Set<String>> graph = new LinkedHashMap<>();
        for (ModelElement e : elements.values()) if (is(e, "InteractionUse")) {
            String owner = interactionOwner(e), target = text(e.getAttributes().get("refersTo"));
            if (owner != null && is(elements.get(target), "Interaction")) graph.computeIfAbsent(owner, k -> new LinkedHashSet<>()).add(target);
        }
        // Four call edges are allowed. A cycle or a fifth call needs review.
        for (ModelElement e : elements.values()) if (is(e, "Interaction")) {
            Set<String> frontier = Set.of(e.getId());
            // Five breadth layers suffice: cycles also permit a fifth call.
            // Deduplicate per layer so shared sub-interactions do not multiply paths.
            for (int depth = 1; depth <= 5 && !frontier.isEmpty(); depth++) {
                Set<String> next = new HashSet<>();
                for (String id : frontier) next.addAll(graph.getOrDefault(id, Set.of()));
                frontier = next;
                if (depth == 5 && !frontier.isEmpty()) flag("SEQ-009", e.getId());
            }
        }
    }
    private String lifeline(String id) {
        if (is(elements.get(id), "Lifeline")) return id;
        ModelElement occurrence = elements.get(id);
        if (occurrence == null) return null;
        String covered = text(occurrence.getAttributes().get("covered"));
        return is(elements.get(covered), "Lifeline") ? covered : null;
    }
    private void messages() {
        for (ModelRelation r : relations.values()) {
            if (text(r.getId()).startsWith("diagram-link:") || !is(r, "Message")) continue;
            String source = lifeline(r.getSourceId()), target = lifeline(r.getTargetId());
            if (source == null) source = lifeline(text(r.getAttributes().get("sendEvent")));
            if (target == null) target = lifeline(text(r.getAttributes().get("receiveEvent")));
            if (source == null || target == null) continue;
            String sort = text(r.getAttributes().get("messageSort"));
            if (sort.isEmpty() || sort.equals("reply") || sort.equals("createMessage") || sort.equals("deleteMessage")) continue;
            if (source.equals(target)) {
                if (sort.equals("asynchCall") || sort.equals("asynchSignal")) flag("SEQ-010", r.getId());
            } else if (sort.equals("synchCall") && blockLifeline(source) && blockLifeline(target)) flag("SEQ-010", r.getId());
        }
    }
    private boolean blockLifeline(String id) {
        ModelElement line = elements.get(id);
        ModelElement represented = elements.get(text(line.getAttributes().get("represents")));
        if (is(represented, "Block")) return true;
        return represented != null && is(elements.get(text(represented.getAttributes().get("type"))), "Block");
    }
}
