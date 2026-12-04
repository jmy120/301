package com.example.sysmlmodelchecker.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.w3c.dom.Element;
import org.w3c.dom.Node;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilderFactory;
import java.io.ByteArrayInputStream;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Reads source presentation settings into view.style; never changes semantic elements or geometry. */
final class ModelPresentationReader {
    private static final Logger LOG = LoggerFactory.getLogger(ModelPresentationReader.class);
    private static final Set<String> DISPLAY_KEYS = Set.of(
        "SUPPRESS_CLASS_PORTS", "SUPPRESS_PROXYPORTS_COMPARTMENT", "SUPPRESS_FULLPORTS_COMPARTMENT",
        "FULL_PORTS_COMPARTMENT_NAME_PROPERTY_ID", "SUPPRESS_CLASS_ATTRIBUTES", "SUPPRESS_CONSTRAINTS_COMPARTMENT",
        "SUPPRESS_PARTS_COMPARTMENT", "SUPPRESS_REFERENCES_COMPARTMENT", "SUPPRESS_PROPERTIES_COMPARTMENT", "SUPPRESS_VALUES_COMPARTMENT", "SORT_SYSML_STYLE",
        "SHOW_ATTRIBUTES_PROPERTIES", "SHOW_ATTRIBUTES_STEREOTYPE", "SHOW_ATTRIBUTES_TYPE", "SUPPRESS_CLASS_OPERATIONS", "SUPPRESS_OPERATIONS_COMPARTMENT", "SUPPRESS_FLOWPROPERTIES_COMPARTMENT",
        "SHOW_ATTRIBUTES_COMPARTMENT_NAME", "SHOW_PORTS_COMPARTMENT_NAME", "SHOW_REFERENCES_COMPARTMENT_NAME", "SHOW_ATTRIBUTES_VISIBILITY",
        "SHOW_OPERATIONS_COMPARTMENT_NAME", "SHOW_RECEPTIONS_COMPARTMENT_NAME", "SHOW_OPERATIONS_STEREOTYPE",
        "SUPPRESS_BEHAVIORS", "SHOW_BEHAVIORS_SIGNATURE", "SHOW_BEHAVIORS_STEREOTYPE",
        "SUPPRESS_EXTENSION_POINTS",
        "SHOW_PORTS_VISIBILITY", "SHOW_PORT_DIRECTION", "SHOW_TYPE", "STEREOTYPES_DISPLAY_MODE", "SHOW_ASSOCIATION_ENDS_MODE", "SHOW_ROLE_NAVIGABILITY",
        "FILL_COLOR", "USE_FILL_COLOR", "USE_SHADOW_FOR_SHAPES", "PEN_COLOR", "TEXT_COLOR", "SHOW_GRID", "GRID_SIZE", "SYSML_CONTROLFLOW_STYLE",
        "SYSML_ELEMENT_TYPE", "TEXT_VERTICAL_POSITION", "BORDER_ELEMENT_MARGIN", "WRAP_WORDS", "SHOW_CONSTRAINTS",
        "SHOW_HEADER_IN_BOLD", "SHOW_OBJECT_CLASS", "SUPPRESS_STRUCTURE", "SHOW_CONSTRAINTS_COMPARTMENT_NAME",
        "SHOW_REGION_NAME", "SUPPRESS_STATE_ACTIONS", "OPAQUE_BEHAVIOR_DISPLAY_MODE", "SHOW_CONVEYED_A", "SHOW_CONVEYED_B",
        "SECONDARY_IMAGE_AND_STEREOTYPE_DISPLAY_MODE", "SHOW_DIAGRAM_OVERVIEW_CONTENT", "SHOW_DIAGRAM_NAME",
        "SHOW_CONTEXT_NAME", "SHOW_CONTEXT_TYPE", "SHOW_DIAGRAM_TYPE", "TAGGED_VALUES_DISPLAY_MODE",
        "QNAME_DISPLAY_MODE", "SHOW_MESSAGE_NUMBERS", "USE_ADVANCED_NUMBERING",
        "SHOW_REQUIRED_INTERFACES", "SHOW_PROVIDED_INTERFACES", "SHOW_TAGGED_VALUES", "IS_ROUNDED", "ROUNDED", "LINE_STYLE",
        "SHOW_DIAGRAM_HEADER", "SHOW_ABBREVIATED_DIAGRAM_TYPE", "AUTOSCALE_DIAGRAM_OVERVIEW_CONTENT",
        "SHOW_NAME", "SHOW_PARAMETERS", "SHOW_ABBREVIATED_TYPE",
        "SUPPRESS_IBD_INITIALVALUES_COMPARTMENT", "SHOW_DEFAULT_VALUE_COMPARTMENT_NAME", "SHOW_SLOT_TYPE_ON_PART",
        "SHOW_ELEMENT_PROPERTIES", "SHOW_DEFAULT_PART_VALUE", "SHOW_LINE_BETWEEN_COMPARTMENTS",
        "SUPPRESS_OBJECT_ATTRIBUTES", "SHOW_SLOT_TYPE_ON_INSTANCE");
    /** Unset booleans whose native default is on; every other unset boolean defaults to off. */
    private static final Set<String> UNVALUED_BOOLEAN_DEFAULTS = Set.of(
        "SHOW_GRID", "SHOW_REQUIRED_INTERFACES", "SHOW_PROVIDED_INTERFACES", "SHOW_DIAGRAM_NAME",
        "SHOW_MESSAGE_NUMBERS");
    /**
     * Property stereotypes that only classify a compartment row (parts/references/values/flows).
     * They are source data, but MagicDraw never prints them as a row keyword, unlike a custom
     * stereotype such as «tpm» which is printed in front of the row.
     */
    private static final Set<String> STRUCTURAL_PROPERTY_STEREOTYPES = Set.of(
        "partproperty", "referenceproperty", "valueproperty", "constraintproperty", "flowproperty",
        "connectorproperty", "participantproperty", "nestedconnectorend", "itemflow", "bindingconnector",
        "adjunctproperty");
    /** MagicDraw's own linking/navigation profile: applied for bookkeeping, never printed as a keyword. */
    private static final Set<String> INTERNAL_STEREOTYPES = Set.of("HyperlinkOwner", "DiagramInfo");
    /** Applied stereotypes that route or qualify a connector internally; MagicDraw prints no keyword. */
    private static final Set<String> BOOKKEEPING_STEREOTYPES = Set.of(
        "nestedconnectorend", "bindingconnector", "itemflow");
    /** Symbol kinds that own attribute/operation/value compartments. */
    private static final Set<String> CLASSIFIER_KINDS = Set.of(
        "Class", "Interface", "DataType", "Component", "Enumeration");
    private ModelPresentationReader() { }

    static void enrich(JsonNode model, byte[] source, ObjectMapper mapper) {
        if (!(model instanceof ObjectNode) || !model.path("views").isArray() || model.path("views").isEmpty()) return;
        try {
            var factory = DocumentBuilderFactory.newInstance();
            factory.setNamespaceAware(true);
            factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
            factory.setFeature("http://xml.org/sax/features/external-general-entities", false);
            factory.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
            factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_DTD, "");
            factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_SCHEMA, "");
            var document = factory.newDocumentBuilder().parse(new ByteArrayInputStream(source));
            Map<String, List<ObjectNode>> views = new HashMap<>();
            for (JsonNode view : model.path("views")) {
                if (view instanceof ObjectNode object) views.computeIfAbsent(view.path("id").asText(), k -> new ArrayList<>()).add(object);
            }
            Map<String, List<String>> constraints = new HashMap<>();
            // A classifier-owned constraint can name a state in constrainedElement; MagicDraw
            // prints that body inside the state symbol, not only on the classifier.
            Set<String> stateIds = new HashSet<>();
            var stateNodes = document.getElementsByTagName("*");
            for (int i = 0; i < stateNodes.getLength(); i++) {
                Element node = (Element) stateNodes.item(i);
                if ("subvertex".equals(node.getLocalName()) && "uml:State".equals(attribute(node, "type"))
                    && !attribute(node, "id").isEmpty()) stateIds.add(attribute(node, "id"));
            }
            var rules = document.getElementsByTagName("ownedRule");
            for (int i = 0; i < rules.getLength(); i++) {
                Element rule = (Element) rules.item(i);
                if (!(rule.getParentNode() instanceof Element owner) || insideFilePart(rule)) continue;
                List<String> rows = constraints.computeIfAbsent(attribute(owner, "id"), k -> new ArrayList<>());
                List<String> ruleRows = new ArrayList<>();
                for (Element specification : children(rule, "specification")) {
                    for (Element body : children(specification, "body")) {
                        String value = body.getTextContent().strip();
                        if (!value.isEmpty()) ruleRows.add("{" + value + "}");
                    }
                }
                rows.addAll(ruleRows);
                for (Element constrained : children(rule, "constrainedElement")) {
                    String id = attribute(constrained, "idref");
                    if (id.isEmpty()) id = attribute(constrained, "href");
                    if (id.contains("#")) id = id.substring(id.lastIndexOf('#') + 1);
                    if (!id.isEmpty() && stateIds.contains(id) && !id.equals(attribute(owner, "id"))) {
                        List<String> target = constraints.computeIfAbsent(id, k -> new ArrayList<>());
                        for (String row : ruleRows) if (!target.contains(row)) target.add(row);
                    }
                }
            }
            Map<String, PropertyCompartments> propertyCompartments = propertyCompartments(document.getDocumentElement(), model);
            // Diagram-wide DIAGRAM_FRAME switches live in the diagram representation's
            // diagramProperties stream (parser-provided hex); the frame's own chain only overrides them.
            Map<String, Map<String, Boolean>> diagramFrameSwitches = diagramFrameSwitches(model);
            Map<String, String> tagIds = sourceTagIds(document.getDocumentElement());
            Map<String, Map<String, String>> sourceLabels = sourceLabelMetadata(document.getDocumentElement(), tagIds, mapper);
            // Stereotype applications live in the model snapshot file part, not in the header symbols.
            Set<String> sysmlFlowPorts = sysmlFlowPortIds(document.getDocumentElement());
            Map<String, Element> semantics = new HashMap<>();
            // External library snapshots (e.g. ISO-80000) live in their own file parts. The viewer
            // still has to resolve a diagram symbol whose elementID is an href into that snapshot,
            // otherwise an external InstanceSpecification loses even the name and stereotype it
            // already carries. Keep both maps: main-model semantics stay the default, the full map
            // is only consulted for an explicitly external href.
            Map<String, Element> allSemantics = new HashMap<>();
            var nodes = document.getElementsByTagName("*");
            for (int i = 0; i < nodes.getLength(); i++) {
                Element node = (Element) nodes.item(i);
                String nodeId = attribute(node, "id");
                if (!nodeId.isEmpty()) allSemantics.putIfAbsent(nodeId, node);
                if (!insideFilePart(node) && !nodeId.isEmpty()) semantics.put(nodeId, node);
            }
            readDerivedNotation(document.getDocumentElement(), semantics, sourceLabels, tagIds, mapper);
            // These SysML keywords/tag references belong to attribute rows, not the owner header.
            // AdjunctProperty prints «adjunct» and its principal tag; an unnamed principal still
            // prints the empty label "{principal = }", so the tag must survive an empty value.
            for (int i = 0; i < nodes.getLength(); i++) {
                Element applied = (Element) nodes.item(i);
                String type = applied.getLocalName();
                String tag = switch (type) {
                    case "ConnectorProperty" -> "connector";
                    case "ParticipantProperty" -> "end";
                    case "AdjunctProperty" -> "principal";
                    default -> "";
                };
                String keyword = switch (type) {
                    case "ConnectorProperty" -> "connector";
                    case "ParticipantProperty" -> "participant";
                    case "AdjunctProperty" -> "adjunct";
                    default -> "";
                };
                String base = attribute(applied, "base_Property");
                if (tag.isEmpty() || base.isEmpty() || insideFilePart(applied)) continue;
                Map<String, String> notation = new LinkedHashMap<>();
                notation.put("keyword", keyword);
                String targetId = semanticReference(applied, tag);
                if (!targetId.isBlank()) {
                    Element target = semantics.get(targetId);
                    if (target == null) target = allSemantics.get(targetId);
                    String value = target == null ? semanticReferenceName(applied, tag) : target.getAttribute("name");
                    // An existing unnamed end is empty; an unresolved reference is not evidence of one.
                    if (target != null || !value.isEmpty()) {
                        notation.put("tag", tag);
                        notation.put("value", value);
                    }
                }
                sourceLabels.computeIfAbsent(base, ignored -> new LinkedHashMap<>())
                    .put("mdAttributeNotation", mapper.writeValueAsString(notation));
            }
            var parts = document.getElementsByTagName("filePart");
            Map<String, String> flowItemProperties = flowItemProperties(semantics);
            if (parts.getLength() == 0) readScope(document.getDocumentElement(), views, constraints, propertyCompartments, sourceLabels, semantics, allSemantics, sysmlFlowPorts, flowItemProperties, diagramFrameSwitches, mapper);
            else for (int i = 0; i < parts.getLength(); i++) readScope((Element) parts.item(i), views, constraints, propertyCompartments, sourceLabels, semantics, allSemantics, sysmlFlowPorts, flowItemProperties, diagramFrameSwitches, mapper);
        } catch (Exception e) {
            // Optional presentation data must not make an otherwise valid model impossible to import.
            LOG.warn("Unable to read source presentation settings: {}", e.getMessage());
        }
    }

    private static void readScope(Element scope, Map<String, List<ObjectNode>> views,
                                  Map<String, List<String>> constraints, Map<String, PropertyCompartments> propertyCompartments,
                                  Map<String, Map<String, String>> sourceLabels,
                                  Map<String, Element> semantics, Map<String, Element> allSemantics,
                                  Set<String> sysmlFlowPorts, Map<String, String> flowItemProperties,
                                  Map<String, Map<String, Boolean>> diagramFrameSwitches, ObjectMapper mapper) {
        var all = scope.getElementsByTagName("mdElement");
        Map<String, Element> sourceViews = new LinkedHashMap<>();
        for (int i = 0; i < all.getLength(); i++) {
            Element view = (Element) all.item(i);
            if (!attribute(view, "id").isEmpty()) sourceViews.put(attribute(view, "id"), view);
        }
        // Swimlane cells are siblings of the top-level headers in the source tree, while nested
        // headers (a composite lane's second title row) own none; matching must cover the whole
        // diagram scope or the nested columns lose the boundary cells they are drawn from.
        List<Element> swimlaneCells = new ArrayList<>();
        for (int i = 0; i < all.getLength(); i++) {
            Element e = (Element) all.item(i);
            if ("SwimlaneCell".equals(e.getAttribute("elementClass")) && !text(e, "geometry").isEmpty()) swimlaneCells.add(e);
        }
        // ObjectFlow endpoints name source view ids exactly (not semantic ids). A pin whose view id
        // appears at either end has its direction drawn by the flow, so the pin needs no chevron.
        Set<String> objectFlowEndIds = new HashSet<>();
        for (int i = 0; i < all.getLength(); i++) {
            Element flow = (Element) all.item(i);
            if (!"ObjectFlow".equals(flow.getAttribute("elementClass"))) continue;
            for (String key : List.of("linkFirstEndID", "linkSecondEndID")) {
                String id = semanticReference(flow, key);
                if (!id.isBlank()) objectFlowEndIds.add(id);
            }
        }
        Map<String, Element> managers = new HashMap<>();
        for (int i = 0; i < all.getLength(); i++) {
            Element e = (Element) all.item(i);
            String id = text(e, "propertyManagerID");
            if (!id.isEmpty()) managers.put(id, e);
        }
        // A view's STEREOTYPES compartment holds the applied stereotypes MagicDraw hides on that
        // symbol. The values are definition ids (often in an external profile), so resolve them
        // through the project's stereotype registry before filtering this view's keyword lists.
        Map<String, String> stereotypeNames = sourceStereotypeNames(scope.getOwnerDocument().getDocumentElement());
        Map<String, Set<String>> hiddenStereotypes = new HashMap<>();
        for (int i = 0; i < all.getLength(); i++) {
            Element e = (Element) all.item(i);
            Set<String> hidden = new HashSet<>();
            for (Element compartment : children(e, "compartment"))
                if ("STEREOTYPES".equals(compartment.getAttribute("compartmentID")))
                    for (String id : attribute(compartment, "value").strip().split("[\\s^]+")) {
                        String name = stereotypeNames.get(id);
                        if (name != null && !name.isBlank()) hidden.add(stereotypeKey(name));
                    }
            if (!hidden.isEmpty()) hiddenStereotypes.put(attribute(e, "id"), hidden);
        }
        Map<String, Map<String, String>> cache = new HashMap<>();
        Map<String, String> controlFlowStyleByDiagram = new HashMap<>();
        Map<String, Map<String, String>> sequenceDisplayByDiagram = new HashMap<>();
        Map<String, List<Element>> messagesByDiagram = new HashMap<>();
        for (Element sourceView : sourceViews.values()) {
            String messageKind = sourceView.getAttribute("elementClass");
            if (!"SeqMessage".equals(messageKind) && !"SeqSelfMessage".equals(messageKind)) continue;
            for (ObjectNode target : views.getOrDefault(attribute(sourceView, "id"), List.of())) {
                String targetRef = target.path("modelElementId").asText();
                if (!targetRef.equals(semanticReference(sourceView, "elementID")) &&
                    !targetRef.equals("diagram-link:" + attribute(sourceView, "id"))) continue;
                List<Element> messages = messagesByDiagram.computeIfAbsent(target.path("diagramId").asText(), k -> new ArrayList<>());
                if (!messages.contains(sourceView) && Double.isFinite(messageY(sourceView))) messages.add(sourceView);
            }
        }
        Map<String, Map<String, Integer>> messageNumbers = new HashMap<>();
        messagesByDiagram.forEach((diagram, messages) -> {
            messages.sort(java.util.Comparator.comparingDouble(ModelPresentationReader::messageY));
            Map<String, Integer> numbers = new HashMap<>();
            for (int i = 0; i < messages.size(); i++) numbers.put(attribute(messages.get(i), "id"), i + 1);
            messageNumbers.put(diagram, numbers);
        });
        for (int i = 0; i < all.getLength(); i++) {
            Element frame = (Element) all.item(i);
            if (!"DiagramFrame".equals(frame.getAttribute("elementClass"))) continue;
            String diagramId = "";
            for (Element ref : children(frame, "elementID")) {
                diagramId = attribute(ref, "idref");
                if (diagramId.isEmpty()) diagramId = attribute(ref, "href");
            }
            if (diagramId.contains("#")) diagramId = diagramId.substring(diagramId.lastIndexOf('#') + 1);
            if (diagramId.isEmpty()) continue;
            Map<String, String> values = new LinkedHashMap<>(resolve(text(frame, "symbolStyleID"), managers, cache, new HashSet<>()));
            for (Element local : children(frame, "properties")) mergeDisplay(values, local, true);
            sequenceDisplayByDiagram.put(diagramId, values);
            if (values.containsKey("SYSML_CONTROLFLOW_STYLE"))
                controlFlowStyleByDiagram.put(diagramId, values.get("SYSML_CONTROLFLOW_STYLE"));
        }
        for (int i = 0; i < all.getLength(); i++) {
            Element e = (Element) all.item(i);
            List<ObjectNode> targets = views.get(attribute(e, "id"));
            if (targets == null || children(e, "geometry").isEmpty()) continue;
            Map<String, String> properties = new LinkedHashMap<>(resolve(text(e, "symbolStyleID"), managers, cache, new HashSet<>()));
            for (Element local : children(e, "properties")) mergeDisplay(properties, local, true);
            String reference = "", sourceHref = "", referencePath = "";
            for (Element ref : children(e, "elementID")) {
                reference = attribute(ref, "idref");
                sourceHref = attribute(ref, "href");
                if (reference.isEmpty()) reference = sourceHref;
                var extensions = ref.getElementsByTagName("referenceExtension");
                if (extensions.getLength() == 1) referencePath = ((Element) extensions.item(0)).getAttribute("referentPath");
            }
            if (reference.contains("#")) reference = reference.substring(reference.lastIndexOf('#') + 1);
            for (ObjectNode target : targets) {
                // Reject a same-ID view belonging to a different semantic element.
                String targetRef = target.path("modelElementId").asText("");
                boolean diagramLink = targetRef.equals("diagram-link:" + attribute(e, "id"));
                // Some older parser results tokenize a library href at a space. Match that exact
                // legacy token only on this source view ID and an explicitly external reference.
                String legacyToken = sourceHref.strip().split("\\s+", 2)[0];
                boolean externalToken = "external".equals(target.path("modelElementScope").asText()) &&
                    sourceHref.contains("#") && !referencePath.isBlank() && legacyToken.equals(targetRef);
                if (!reference.equals(targetRef) && !diagramLink && !externalToken) continue;
                ObjectNode style = target.path("style") instanceof ObjectNode existing ? existing : mapper.createObjectNode();
                if (!properties.isEmpty()) style.put("mdDisplayProperties", mapper.writeValueAsString(properties));
                String kind = e.getAttribute("elementClass");
                if (kind.equals("PseudoState")) {
                    style.put("mdPresentationKind", kind);
                    Element pseudo = semantics.get(reference);
                    if (pseudo != null && !sourceMetaClass(pseudo).isBlank())
                        style.put("mdSourceMetaClass", sourceMetaClass(pseudo));
                }
                if (kind.equals("Class") || kind.equals("Interface")) {
                    Element classifier = semantics.get(reference);
                    if (classifier != null) {
                        List<String> operations = new ArrayList<>();
                        for (Element operation : children(classifier, "ownedOperation")) {
                            String name = operation.getAttribute("name");
                            if (name.isBlank()) continue;
                            List<String> parameters = new ArrayList<>();
                            String returnType = "";
                            for (Element parameter : children(operation, "ownedParameter")) {
                                String typeId = semanticReference(parameter, "type");
                                Element type = semantics.get(typeId);
                                String typeName = type == null ? semanticTypeName(parameter) : type.getAttribute("name");
                                if ("return".equals(attribute(parameter, "direction"))) {
                                    returnType = typeName;
                                } else {
                                    String parameterName = parameter.getAttribute("name");
                                    parameters.add((parameterName.isBlank() ? "" : parameterName + " : ") + typeName);
                                }
                            }
                            String operationKeyword = sourceLabels
                                .getOrDefault(attribute(operation, "id"), Map.of()).get("mdOperationKeyword");
                            String keywordPrefix = operationKeyword != null
                                && "true".equals(properties.get("SHOW_OPERATIONS_STEREOTYPE"))
                                ? "«" + operationKeyword + "»" : "";
                            operations.add(keywordPrefix + name + (parameters.isEmpty() ? "()" : "( " + String.join(", ", parameters) + " )") +
                                (returnType.isBlank() ? "" : " : " + returnType));
                        }
                        if (!operations.isEmpty()) style.put("mdSourceOperations", mapper.writeValueAsString(operations));
                        List<Map<String, String>> flowProperties = new ArrayList<>();
                        for (Element property : children(classifier, "ownedAttribute")) {
                            Map<String, String> notation = sourceLabels.getOrDefault(attribute(property, "id"), Map.of());
                            if (!notation.containsKey("mdFlowPropertyDirection")) continue;
                            String typeId = semanticReference(property, "type");
                            Element type = semantics.get(typeId);
                            String typeName = type == null ? semanticTypeName(property) : type.getAttribute("name");
                            Map<String, String> row = new LinkedHashMap<>();
                            row.put("name", property.getAttribute("name"));
                            row.put("direction", notation.get("mdFlowPropertyDirection"));
                            row.put("type", typeName);
                            row.put("readOnly", attribute(property, "isReadOnly"));
                            flowProperties.add(row);
                        }
                        if (!flowProperties.isEmpty()) style.put("mdFlowProperties", mapper.writeValueAsString(flowProperties));
                    }
                }
                if ("Part".equals(kind)) {
                    List<String> ports = new ArrayList<>();
                    for (Element owned : children(e, "mdOwnedViews")) {
                        for (Element child : children(owned, "mdElement")) {
                            if ("Port".equals(child.getAttribute("elementClass")) && !attribute(child, "id").isEmpty())
                                ports.add(attribute(child, "id"));
                        }
                    }
                    style.put("mdBorderPortIds", mapper.writeValueAsString(ports));
                }
                Element sequenceSemantic = semantics.get(reference);
                if (sequenceSemantic != null && sourceMetaClass(sequenceSemantic).endsWith("Action")) {
                    String meta = sourceMetaClass(sequenceSemantic).replaceFirst("^uml:", "");
                    if (Set.of("ReadSelfAction", "ReadStructuralFeatureAction", "AddStructuralFeatureValueAction",
                        "ClearStructuralFeatureAction", "CreateObjectAction", "ValueSpecificationAction").contains(meta))
                        style.put("mdActionKeyword", Character.toLowerCase(meta.charAt(0)) + meta.substring(1, meta.length() - 6));
                    if (sequenceSemantic.getAttribute("name").isBlank()) {
                        String name = "";
                        for (String key : List.of("structuralFeature", "classifier", "behavior", "operation")) {
                            Element referenced = semantics.get(semanticReference(sequenceSemantic, key));
                            if (referenced != null && !referenced.getAttribute("name").isBlank()) {
                                name = (key.equals("behavior") || key.equals("operation") ? ": " : "") + referenced.getAttribute("name");
                                break;
                            }
                        }
                        if (meta.equals("OpaqueAction") && !"OPAQUE_BEHAVIOR_DISPLAY_MODE_NAME".equals(properties.get("OPAQUE_BEHAVIOR_DISPLAY_MODE")))
                            name = text(sequenceSemantic, "body");
                        if (meta.equals("ValueSpecificationAction")) for (Element value : children(sequenceSemantic, "value")) {
                            name = attribute(value, "value");
                            if (name.isEmpty()) name = text(value, "body");
                        }
                        // A send/receive action prints its signal (or the signal carried by its
                        // trigger event) when the action itself has no name.
                        if (name.isBlank() && (meta.equals("SendSignalAction") || meta.equals("AcceptEventAction"))) {
                            String signalId = semanticReference(sequenceSemantic, "signal");
                            if (signalId.isBlank()) for (Element trigger : children(sequenceSemantic, "trigger")) {
                                Element event = semantics.get(semanticReference(trigger, "event"));
                                if (event != null) signalId = semanticReference(event, "signal");
                            }
                            Element signal = semantics.get(signalId);
                            if (signal != null && !signal.getAttribute("name").isBlank()) name = signal.getAttribute("name");
                        }
                        if (!name.isBlank()) style.put("mdActionName", name);
                        else if (meta.equals("CallBehaviorAction"))
                            // A nameless CallBehaviorAction with no resolved behavior prints an empty
                            // frame in MagicDraw. Write the empty string so the viewer keeps it empty
                            // instead of inventing a name from the element's qualified name.
                            style.put("mdActionName", "");
                    }
                    // A CallBehaviorAction can inherit the called behavior's displayed stereotype
                    // («testCase» above the action name). Keep it in its own field so the action's
                    // own semantic stereotypes stay untouched.
                    String behaviorId = semanticReference(sequenceSemantic, "behavior");
                    String behaviorStereotypes = sourceLabels.getOrDefault(behaviorId, Map.of()).getOrDefault("mdSourceStereotypes", "");
                    if (!behaviorStereotypes.isBlank() && !"[]".equals(behaviorStereotypes))
                        style.put("mdActionStereotypes", behaviorStereotypes);
                }
                if (("FlowConnector".equals(kind) || "Note".equals(kind)) && !children(e, "text").isEmpty())
                    style.put("mdSourceText", text(e, "text"));
                if ("ObjectNode".equals(kind) && sequenceSemantic != null) {
                    Element type = semantics.get(semanticReference(sequenceSemantic, "type"));
                    if (type != null) {
                        style.put("mdObjectTypeName", type.getAttribute("name"));
                        // Never write an empty list: it would replace the classifier's own stereotypes,
                        // and the viewer must be able to fall back to the semantic element.
                        String typeStereotypes = sourceLabels.getOrDefault(attribute(type, "id"), Map.of())
                            .getOrDefault("mdSourceStereotypes", "");
                        if (!typeStereotypes.isBlank() && !"[]".equals(typeStereotypes))
                            style.put("mdObjectTypeStereotypes", typeStereotypes);
                    }
                    List<String> states = new ArrayList<>();
                    String stateIds = semanticReference(sequenceSemantic, "inState");
                    if (!stateIds.isBlank()) for (String id : stateIds.strip().split("\\s+")) {
                        Element state = semantics.get(id);
                        if (state != null && !state.getAttribute("name").isBlank()) states.add(state.getAttribute("name"));
                    }
                    for (Element ref : children(sequenceSemantic, "inState")) {
                        Element state = semantics.get(attribute(ref, "idref"));
                        if (state != null && !state.getAttribute("name").isBlank() && !states.contains(state.getAttribute("name"))) states.add(state.getAttribute("name"));
                    }
                    style.put("mdObjectStates", mapper.writeValueAsString(states));
                }
                if ("StateInvariant".equals(kind) && sequenceSemantic != null) {
                    // The invariant constraint points at an ElementValue whose element (a state or
                    // value specification) supplies the text MagicDraw prints on the invariant.
                    String value = "";
                    for (Element invariant : children(sequenceSemantic, "invariant")) {
                        var specifications = invariant.getElementsByTagName("specification");
                        for (int s = 0; s < specifications.getLength() && value.isEmpty(); s++) {
                            Element specification = (Element) specifications.item(s);
                            Element referred = semantics.get(attribute(specification, "element"));
                            if (referred != null && !referred.getAttribute("name").isBlank()) value = referred.getAttribute("name");
                            if (value.isEmpty()) value = attribute(specification, "value").strip();
                        }
                        if (value.isEmpty()) for (Element body : children(invariant, "body")) {
                            String candidate = body.getTextContent().strip();
                            if (!candidate.isEmpty()) value = candidate;
                        }
                        if (!value.isEmpty()) break;
                    }
                    if (!value.isEmpty()) style.put("mdSourceText", value);
                }
                if (("Attribute".equals(kind) || "Operation".equals(kind)) && sequenceSemantic != null) {
                    // An attribute/operation symbol placed inside a subtype's compartment shows the
                    // inherited member with MagicDraw's "^" sign in front of its row.
                    Element owner = sequenceSemantic.getParentNode() instanceof Element parent ? parent : null;
                    Element classifierView = null;
                    for (Node ancestor = e.getParentNode(); ancestor instanceof Element node; ancestor = node.getParentNode()) {
                        if (List.of("Class", "Interface", "DataType", "Component").contains(node.getAttribute("elementClass"))) {
                            classifierView = node;
                            break;
                        }
                    }
                    if (owner != null && classifierView != null
                        && !attribute(owner, "id").equals(semanticReference(classifierView, "elementID")))
                        style.put("mdInheritedSign", "true");
                    if ("Attribute".equals(kind)) {
                        String multiplicity = multiplicityOf(sequenceSemantic);
                        if (!multiplicity.isEmpty()) style.put("mdMultiplicity", multiplicity);
                    }
                }
                if ("State".equals(kind) && sequenceSemantic != null) {
                    List<String> actions = new ArrayList<>();
                    for (String action : List.of("entry", "doActivity", "exit")) for (Element behavior : children(sequenceSemantic, action)) {
                        Element content = semantics.getOrDefault(attribute(behavior, "idref"), behavior);
                        String value = "OPAQUE_BEHAVIOR_DISPLAY_MODE_NAME".equals(properties.get("OPAQUE_BEHAVIOR_DISPLAY_MODE"))
                            ? content.getAttribute("name") : text(content, "body");
                        if (value.isBlank()) value = content.getAttribute("name");
                        if (!value.isBlank()) actions.add(("doActivity".equals(action) ? "do" : action) + " / " + value);
                    }
                    style.put("mdStateActions", mapper.writeValueAsString(actions));
                }
                if ("Region".equals(kind) && e.getParentNode() instanceof Element regions && regions.getParentNode() instanceof Element state
                    && "State".equals(state.getAttribute("elementClass"))) {
                    Map<String, String> stateProperties = new LinkedHashMap<>(resolve(text(state, "symbolStyleID"), managers, cache, new HashSet<>()));
                    for (Element local : children(state, "properties")) mergeDisplay(stateProperties, local, true);
                    style.put("mdStateRegion", "true");
                    style.put("mdRegionShowName", stateProperties.getOrDefault("SHOW_REGION_NAME", "true"));
                    List<Element> siblings = children(regions, "mdElement");
                    int position = siblings.indexOf(e);
                    if (position > 0) {
                        double[] previous = sourceBounds(siblings.get(position - 1)), current = sourceBounds(e);
                        if (previous.length == 4 && current.length == 4)
                            style.put("mdRegionSeparatorY", String.valueOf((previous[1] + previous[3] + current[1]) / 2));
                    }
                }
                if ("Note".equals(kind)) {
                    for (Element property : children(e, "elementProperties")) {
                        String query = attribute(property, "value").replaceFirst("^QPROP:Element:", "");
                        String key = switch (query) {
                            case "allocatedTo" -> "mdAllocatedTo";
                            case "allocatedFrom" -> "mdAllocatedFrom";
                            case "RefinedBy" -> "mdRefinedBy";
                            case "satisfies" -> "mdSatisfies";
                            case "ownedBehavior" -> "mdOwnedBehavior";
                            default -> "";
                        };
                        if (key.isEmpty()) continue;
                        style.put("mdPropertyCalloutLabel", "ownedBehavior".equals(query) ? "Owned Behavior" : "satisfies".equals(query) ? "Satisfies" : query);
                        style.put("mdPropertyCallout", sourceLabels.getOrDefault(reference, Map.of()).getOrDefault(key, "[]"));
                    }
                }
                if ("NoteAnchor".equals(kind)) {
                    // A saved anchor route's first/last point names source view ids exactly (the
                    // semantic end reference is not reliable for the route). Keep only ids that
                    // are real DiagramShape views in this scope; the viewer decides whether the
                    // referenced shape actually renders an overview icon before projecting.
                    List<String> ends = new ArrayList<>();
                    for (String key : List.of("linkFirstEndID", "linkSecondEndID")) {
                        Element end = sourceViews.get(semanticReference(e, key));
                        ends.add(end != null && "DiagramShape".equals(end.getAttribute("elementClass"))
                            ? attribute(end, "id") : "");
                    }
                    if (!ends.get(0).isEmpty() || !ends.get(1).isEmpty())
                        style.put("mdNoteAnchorEnds", mapper.writeValueAsString(ends));
                }
                if ("DiagramFrame".equals(kind)) {
                    // The frame title is composed from four switches that MagicDraw leaves unset by
                    // default and then prints anyway, so a synthesized "false" is not the answer here.
                    // Read what the symbol and its style chain actually declare, then what the owning
                    // diagram's diagramProperties stream declares, defaulting to shown.
                    Map<String, Boolean> diagramSwitches = diagramFrameSwitches
                        .getOrDefault(target.path("diagramId").asText(), Map.of());
                    Map<String, Object> title = new LinkedHashMap<>();
                    title.put("showType", frameSwitch(chainDeclared(e, "SHOW_DIAGRAM_TYPE", managers), diagramSwitches.get("SHOW_DIAGRAM_TYPE")));
                    title.put("abbreviatedType", frameSwitch(properties.get("SHOW_ABBREVIATED_DIAGRAM_TYPE"), diagramSwitches.get("SHOW_ABBREVIATED_DIAGRAM_TYPE")));
                    title.put("showContextName", frameSwitch(chainDeclared(e, "SHOW_CONTEXT_NAME", managers), diagramSwitches.get("SHOW_CONTEXT_NAME")));
                    title.put("showContextType", frameSwitch(chainDeclared(e, "SHOW_CONTEXT_TYPE", managers), diagramSwitches.get("SHOW_CONTEXT_TYPE")));
                    title.put("showDiagramName", frameSwitch(chainDeclared(e, "SHOW_DIAGRAM_NAME", managers), diagramSwitches.get("SHOW_DIAGRAM_NAME")));
                    style.put("mdFrameTitle", mapper.writeValueAsString(title));
                }
                if ("DiagramShape".equals(kind)) {
                    // A diagram reference draws the target diagram as an overview: the source records
                    // the scale and the exact view ids it embedded, which own-view enumeration cannot recover.
                    Map<String, Object> overview = new LinkedHashMap<>();
                    for (Element scale : children(e, "diagramOverviewScale"))
                        try {
                            overview.put("scale", Double.parseDouble(attribute(scale, "value")));
                        } catch (RuntimeException unsetScale) {
                            // No usable scale: the viewer fits by view bounds, so leave it out.
                        }
                    List<String> overviewViews = new ArrayList<>();
                    for (Element compartment : children(e, "compartment"))
                        if ("DIAGRAM_OVERVIEW".equals(compartment.getAttribute("compartmentID")))
                            for (String id : attribute(compartment, "value").split("[\\s^]+"))
                                if (!id.isBlank() && !overviewViews.contains(id)) overviewViews.add(id);
                    if (!overviewViews.isEmpty()) overview.put("viewIds", overviewViews);
                    if (!overview.isEmpty()) style.put("mdDiagramOverview", mapper.writeValueAsString(overview));
                    // The referenced diagram's own name switches describe that diagram, not this shape.
                    // What this symbol shows is decided by the shape's own settings and its visibility,
                    // so the name stays visible unless this very symbol turns it off.
                    boolean nameSwitchedOff = false;
                    for (Element local : children(e, "properties"))
                        if ("false".equals(declaredValue(local, "SHOW_DIAGRAM_NAME"))) nameSwitchedOff = true;
                    style.put("mdDiagramNameVisible", nameSwitchedOff ? "false" : "true");
                }
                if ("DiagramLegendShape".equals(kind)) {
                    // A legend shape points at a classifier whose named constraints are the legend
                    // items; their LegendItem stereotype carries the source adornment colors.
                    Element legend = semantics.get(reference);
                    if (legend != null) {
                        Map<String, Object> notation = legendNotation(legend, semantics);
                        if (!notation.isEmpty()) style.put("mdDiagramLegend", mapper.writeValueAsString(notation));
                    }
                }
                if ("Connector".equals(kind)) {
                    List<Map<String, Object>> arrows = new ArrayList<>();
                    Element first = sourceViews.get(semanticReference(e, "linkFirstEndID")), second = sourceViews.get(semanticReference(e, "linkSecondEndID"));
                    String firstId = first == null ? "" : semanticReference(first, "elementID"), secondId = second == null ? "" : semanticReference(second, "elementID");
                    String flows = sourceLabels.getOrDefault(reference, Map.of()).get("mdConnectorFlows");
                    if (flows != null && !firstId.equals(secondId)) for (JsonNode flow : mapper.readTree(flows)) {
                        boolean forward = flow.path("source").asText().equals(secondId) && flow.path("target").asText().equals(firstId);
                        boolean backward = flow.path("source").asText().equals(firstId) && flow.path("target").asText().equals(secondId);
                        if (!forward && !backward) continue;
                        for (String side : List.of("A", "B")) {
                            Element label = sourceViews.get(semanticReference(e, "linkConveyed" + side + "ID"));
                            if (label == null || !sourceVisible(label, scope) || "false".equals(properties.get("SHOW_CONVEYED_" + side))) continue;
                            Element endView = sourceViews.get(semanticReference(e, "connectorEnd" + side + "ID"));
                            Element end = endView == null ? null : semantics.get(semanticReference(endView, "elementID"));
                            // A/B compartments belong to explicit connector-end views; the same
                            // classifier can be conveyed in both directions on one connector.
                            String endRole = end == null ? "" : end.getAttribute("role");
                            if (!endRole.isBlank() && !endRole.equals(flow.path("target").asText())) continue;
                            Set<String> conveyed = new HashSet<>();
                            for (Element compartment : children(e, "compartment")) if (("CONVEYED_INFORMATION_" + side).equals(compartment.getAttribute("compartmentID")))
                                conveyed.addAll(List.of(attribute(compartment, "value").strip().split("\\s+")));
                            boolean matches = false;
                            for (JsonNode item : flow.path("conveyed")) if (conveyed.contains(item.asText())) matches = true;
                            if (matches && !text(label, "geometry").isBlank()) {
                                Map<String, Object> arrow = Map.of("bounds", text(label, "geometry"), "towardFirst", forward);
                                if (!arrows.contains(arrow)) arrows.add(arrow);
                            }
                        }
                    }
                    style.put("mdItemFlowArrows", mapper.writeValueAsString(arrows));
                    // MagicDraw recomputes each end's conveyed label from the item flows that
                    // realize the connector: a flow with an item property prints
                    // "itemProperty : conveyed", one without prints the conveyed name, entries
                    // ordered by the item properties' source order. Saved TextBoxes keep stale
                    // text and order after edits; patch only when every entry resolves.
                    if (flows != null) patchConveyedLabels(e, semantics.get(reference), flowItemProperties, semantics, sourceViews, scope, properties);
                }
                if ("SequenceLifeline".equals(kind) && sequenceSemantic != null) {
                    Element property = semantics.get(semanticReference(sequenceSemantic, "represents"));
                    Element type = property == null ? null : semantics.get(semanticReference(property, "type"));
                    String name = sequenceSemantic.getAttribute("name");
                    if (name.isEmpty() && property != null) name = property.getAttribute("name");
                    String typeName = type == null ? semanticTypeName(property) : type.getAttribute("name");
                    style.put("mdLifelineLabel", typeName.isEmpty() || "false".equals(properties.get("SHOW_OBJECT_CLASS")) ? name : name + (name.isEmpty() ? ": " : " : ") + typeName);
                    style.put("mdLifelineTypeName", typeName);
                    style.put("mdLifelineActor", String.valueOf(type != null && "uml:Actor".equals(attribute(type, "type"))));
                    Map<String, String> typeLabels = type == null ? Map.of() : sourceLabels.getOrDefault(attribute(type, "id"), Map.of());
                    style.put("mdLifelineStereotypes", typeLabels.getOrDefault("mdSourceStereotypes", "[]"));
                }
                if ("SeqMessage".equals(kind)) {
                    if (sequenceSemantic != null && !sequenceSemantic.getAttribute("messageSort").isEmpty())
                        style.put("mdMessageSort", sequenceSemantic.getAttribute("messageSort"));
                    Map<String, String> display = new LinkedHashMap<>(sequenceDisplayByDiagram.getOrDefault(target.path("diagramId").asText(), Map.of()));
                    display.putAll(properties);
                    if (!display.isEmpty()) style.put("mdDisplayProperties", mapper.writeValueAsString(display));
                    List<Map<String, String>> labels = sourceLabels(e);
                    for (Element flag : children(e, "nameVisible"))
                        if ("false".equals(attribute(flag, "value")) || "false".equals(flag.getTextContent().strip())) labels = List.of();
                    Integer number = messageNumbers.getOrDefault(target.path("diagramId").asText(), Map.of()).get(attribute(e, "id"));
                    // MagicDraw numbers messages unless the diagram explicitly turns numbering off;
                    // an absent switch is not "off" (native SVG shows "2: ..." for diagrams that
                    // never wrote the property).
                    if (number != null && !"false".equals(display.get("SHOW_MESSAGE_NUMBERS"))) {
                        List<Map<String, String>> numbered = new ArrayList<>();
                        for (Map<String, String> label : labels) {
                            Map<String, String> row = new LinkedHashMap<>(label);
                            // Some exports already include the displayed (possibly hierarchical) number.
                            if ("MessageSignature".equals(row.get("kind")) && !row.get("text").matches("(?s)^\\d+(?:\\.\\d+)*\\s*:.*"))
                                row.put("text", number + ": " + row.get("text"));
                            numbered.add(row);
                        }
                        labels = numbered;
                    }
                    style.put("mdSourceLabels", mapper.writeValueAsString(labels));
                }
                if ("SeqSelfMessage".equals(kind)) {
                    Map<String, String> display = new LinkedHashMap<>(sequenceDisplayByDiagram.getOrDefault(target.path("diagramId").asText(), Map.of()));
                    display.putAll(properties);
                    List<Map<String, String>> labels = sourceLabels(e);
                    for (Element flag : children(e, "nameVisible"))
                        if ("false".equals(attribute(flag, "value")) || "false".equals(flag.getTextContent().strip())) labels = List.of();
                    Integer number = messageNumbers.getOrDefault(target.path("diagramId").asText(), Map.of()).get(attribute(e, "id"));
                    if (number != null && !"false".equals(display.get("SHOW_MESSAGE_NUMBERS"))) {
                        List<Map<String, String>> numbered = new ArrayList<>();
                        for (Map<String, String> label : labels) {
                            Map<String, String> row = new LinkedHashMap<>(label);
                            if ("MessageSignature".equals(row.get("kind")) && !row.get("text").matches("(?s)^\\d+(?:\\.\\d+)*\\s*:.*"))
                                row.put("text", number + ": " + row.get("text"));
                            numbered.add(row);
                        }
                        labels = numbered;
                    }
                    style.put("mdSourceLabels", mapper.writeValueAsString(labels));
                }
                // A role's name label is the semantic property name; MagicDraw repaints it, so
                // the saved TextBox can keep the name from before the property was renamed.
                if ("Role".equals(kind)) {
                    Element end = semantics.get(reference);
                    if (end != null && !end.getAttribute("name").isEmpty())
                        patchNameLabel(e, semanticReference(e, "roleNameID"), end.getAttribute("name"));
                }
                // A symbol's own TextBox labels are the exact text MagicDraw paints next to it
                // (association multiplicity, stereotype keyword, guard, conveyed items). Ports, pins
                // and messages have their own handling above; every other kind keeps its labels.
                if (!Set.of("Port", "Pin", "SeqMessage", "SeqSelfMessage").contains(kind)) {
                    List<Map<String, String>> labels = sourceLabels(e);
                    if (!labels.isEmpty()) {
                        style.put("mdSourceLabels", mapper.writeValueAsString(labels));
                        style.put("mdSourceBounds", text(e, "geometry"));
                    }
                }
                if ("CombinedFragment".equals(kind)) {
                    if (sequenceSemantic != null && !sequenceSemantic.getAttribute("interactionOperator").isEmpty())
                        style.put("mdInteractionOperator", sequenceSemantic.getAttribute("interactionOperator"));
                    List<Map<String, String>> separators = new ArrayList<>();
                    for (Element operands : children(e, "operands")) for (Element split : children(operands, "mdElement"))
                        if ("Split".equals(split.getAttribute("elementClass")) && !text(split, "geometry").isEmpty()
                            && sourceVisible(split, scope)) separators.add(Map.of("bounds", text(split, "geometry")));
                    style.put("mdInteractionSeparators", mapper.writeValueAsString(separators));
                    style.put("mdSourceBounds", text(e, "geometry"));
                }
                if ("InteractionOperand".equals(kind) && !children(e, "text").isEmpty())
                    style.put("mdSourceText", text(e, "text"));
                if ("DiagramFrame".equals(e.getAttribute("elementClass")) && e.getParentNode() instanceof Element owned) {
                    // Standalone notes/text boxes can be absent from ParsedModel; owned labels must not be duplicated.
                    // MagicDraw nests some of them under SwimlaneCell/other containers, so the whole
                    // diagram scope is walked, not only the frame's direct siblings.
                    List<Map<String, Object>> notes = new ArrayList<>();
                    Set<String> seenNotes = new HashSet<>();
                    var noteCandidates = owned.getElementsByTagName("mdElement");
                    for (int n = 0; n < noteCandidates.getLength(); n++) {
                        Element note = (Element) noteCandidates.item(n);
                        String noteKind = note.getAttribute("elementClass");
                        String noteId = attribute(note, "id");
                        boolean directChild = note.getParentNode() == owned;
                        // Nested Note symbols are standalone annotations; nested TextBoxes are
                        // usually pin/parameter labels already owned by their parent symbol.
                        if ((!"Note".equals(noteKind) && !(directChild && "TextBox".equals(noteKind))) || noteId.isEmpty() || !seenNotes.add(noteId)
                            || views.containsKey(noteId) || text(note, "geometry").isBlank() || text(note, "text").isBlank()) continue;
                        Map<String, String> noteStyle = new LinkedHashMap<>();
                        Map<String, String> noteProperties = new LinkedHashMap<>(resolve(text(note, "symbolStyleID"), managers, cache, new HashSet<>()));
                        for (Element local : children(note, "properties")) mergeDisplay(noteProperties, local, true);
                        noteStyle.put("mdDisplayProperties", mapper.writeValueAsString(noteProperties));
                        noteStyle.put("mdSourceText", text(note, "text"));
                        if ("Note".equals(noteKind)) noteStyle.put("mdSourceStereotypes", "[\"Comment\"]");
                        for (Node ancestor = note; ancestor instanceof Element node && ancestor != scope; ancestor = ancestor.getParentNode())
                            for (Element flag : children(node, "visible"))
                                if ("false".equals(attribute(flag, "value")) || "false".equals(flag.getTextContent().strip()))
                                    noteStyle.put("mdVisible", "false");
                        notes.add(Map.of("id", attribute(note, "id"), "kind", noteKind, "bounds", text(note, "geometry"), "style", noteStyle));
                    }
                    style.put("mdSourceNotes", mapper.writeValueAsString(notes));
                    List<Map<String, Object>> rectangles = new ArrayList<>();
                    for (Element rectangle : children(owned, "mdElement")) {
                        if (!"RectangularShape".equals(rectangle.getAttribute("elementClass")) || views.containsKey(attribute(rectangle, "id"))) continue;
                        double[] bounds = sourceBounds(rectangle);
                        if (attribute(rectangle, "id").isBlank() || bounds.length != 4 ||
                            java.util.Arrays.stream(bounds).anyMatch(n -> !Double.isFinite(n)) || bounds[2] <= 0 || bounds[3] <= 0) continue;
                        Map<String, String> rectangleProperties = new LinkedHashMap<>(resolve(text(rectangle, "symbolStyleID"), managers, cache, new HashSet<>()));
                        for (Element local : children(rectangle, "properties")) mergeDisplay(rectangleProperties, local, true);
                        rectangles.add(Map.of("id", attribute(rectangle, "id"), "kind", "RectangularShape", "bounds", text(rectangle, "geometry"),
                            "style", Map.of("mdSourceText", text(rectangle, "text"), "mdVisible", String.valueOf(sourceVisible(rectangle, scope)),
                                "mdDisplayProperties", mapper.writeValueAsString(rectangleProperties))));
                    }
                    if (!rectangles.isEmpty()) style.put("mdSourceRectangles", mapper.writeValueAsString(rectangles));
                    List<Map<String, Object>> images = new ArrayList<>();
                    for (Element image : children(owned, "mdElement")) {
                        if (!"ImageShape".equals(image.getAttribute("elementClass")) || views.containsKey(attribute(image, "id"))) continue;
                        double[] bounds = sourceBounds(image);
                        String data = sourceImage(image);
                        if (attribute(image, "id").isBlank() || bounds.length != 4 ||
                            java.util.Arrays.stream(bounds).anyMatch(n -> !Double.isFinite(n)) ||
                            bounds[2] <= 0 || bounds[3] <= 0 || data.isEmpty()) continue;
                        images.add(Map.of("id", attribute(image, "id"), "kind", "ImageShape", "bounds", text(image, "geometry"),
                            "style", Map.of("mdImageData", data, "mdVisible", String.valueOf(sourceVisible(image, scope)))));
                    }
                    style.put("mdSourceImages", mapper.writeValueAsString(images));
                }
                if (!sourceHref.isBlank() && !referencePath.isBlank()) {
                    style.put("mdReferenceHref", sourceHref);
                    style.put("mdReferenceName", referencePath.contains("::") ? referencePath.substring(referencePath.lastIndexOf("::") + 2) : referencePath);
                    style.put("mdReferencePath", referencePath);
                }
                // Keep an external property type as source-only presentation metadata. The
                // semantic parser remains untouched, while the viewer can still reproduce
                // labels such as "water temp : °C" from the original MagicDraw file.
                Element semantic = semantics.get(reference);
                if (semantic == null && !sourceHref.isBlank()) semantic = allSemantics.get(reference);
                if (semantic != null) {
                    if ("false".equals(properties.get("SORT_SYSML_STYLE"))) style.put("mdPropertyGrouping", "properties");
                    if ("uml:InstanceSpecification".equals(attribute(semantic, "type")))
                        style.put("mdInstanceSpecification", mapper.writeValueAsString(instanceNotation(semantic, allSemantics, sourceLabels, mapper)));
                    String sourceTypeName = semanticTypeName(semantic);
                    if (!sourceTypeName.isBlank()) style.put("mdSourceTypeName", sourceTypeName);
                    Map<String, String> externalPropertyTypes = new LinkedHashMap<>();
                    Map<String, JsonNode> attributeNotations = new LinkedHashMap<>();
                    for (Element property : children(semantic, "ownedAttribute")) {
                        String propertyId = attribute(property, "id");
                        String propertyType = semanticTypeName(property);
                        if (!propertyId.isBlank() && !propertyType.isBlank()) externalPropertyTypes.put(propertyId, propertyType);
                        Map<String, String> propertyLabels = sourceLabels.getOrDefault(propertyId, Map.of());
                        String notation = propertyLabels.get("mdAttributeNotation");
                        // DirectedFeature direction is source data; it must never be inferred from connectors.
                        String direction = propertyLabels.get("mdFeatureDirection");
                        List<String> redefined = new ArrayList<>();
                        for (String id : attribute(property, "redefinedProperty").strip().split("\\s+")) {
                            Element redefinedElement = semantics.get(id);
                            if (redefinedElement != null && !redefinedElement.getAttribute("name").isBlank()) redefined.add(redefinedElement.getAttribute("name"));
                        }
                        for (Element pointer : children(property, "redefinedProperty")) {
                            Element redefinedElement = semantics.get(attribute(pointer, "idref"));
                            String name = redefinedElement == null ? "" : redefinedElement.getAttribute("name");
                            if (!name.isBlank() && !redefined.contains(name)) redefined.add(name);
                        }
                        // A custom stereotype on the feature prints in front of its row («tpm» mass);
                        // compartment-classifying stereotypes do not. This is display notation only.
                        String keyword = propertyKeyword(propertyLabels, mapper);
                        String tagName = null, tagValue = null;
                        if (propertyLabels.containsKey("mdElementTags"))
                            for (JsonNode tag : mapper.readTree(propertyLabels.get("mdElementTags"))) {
                                tagName = tag.path("name").asText();
                                tagValue = tag.path("value").asText();
                                break;
                            }
                        // Classifier rows print the source multiplicity after the type when the row
                        // itself is a typed feature with a non-default bound.
                        String rowMultiplicity = displayMultiplicity(property, semantics);
                        // An explicit default is source data even when it is empty: MagicDraw prints
                        // "name : Type = " for an empty LiteralString, so presence must survive.
                        String rowDefault = defaultValue(property, semantics, mapper);
                        List<Map<String, String>> typeTags = valueTypeTags(property, propertyType, sourceLabels, mapper);
                        if (notation != null || direction != null || !redefined.isEmpty() || keyword != null
                            || tagName != null || !rowMultiplicity.isEmpty() || rowDefault != null || !typeTags.isEmpty()) {
                            ObjectNode row = notation == null ? mapper.createObjectNode() : (ObjectNode) mapper.readTree(notation);
                            if (direction != null) row.put("direction", direction);
                            if (keyword != null) row.put("keyword", keyword);
                            if (tagName != null && !row.has("tag")) {
                                row.put("tag", tagName);
                                row.put("value", tagValue);
                            }
                            if (!rowMultiplicity.isEmpty()) row.put("multiplicity", rowMultiplicity);
                            if (!redefined.isEmpty()) row.put("redefines", String.join(", ", redefined));
                            if (rowDefault != null) {
                                row.put("hasDefault", true);
                                row.put("defaultValue", rowDefault);
                            }
                            if (!typeTags.isEmpty()) {
                                row.set("tags", mapper.valueToTree(typeTags));
                                if (!row.has("tag")) {
                                    row.put("tag", typeTags.get(0).get("name"));
                                    row.put("value", typeTags.get(0).get("value"));
                                }
                            }
                            attributeNotations.put(propertyId, row);
                        }
                    }
                    if (!externalPropertyTypes.isEmpty())
                        style.put("mdExternalPropertyTypes", mapper.writeValueAsString(externalPropertyTypes));
                    if (!attributeNotations.isEmpty())
                        style.put("mdAttributeNotations", mapper.writeValueAsString(attributeNotations));
                }
                if ("Enumeration".equals(kind) && semantic != null) {
                    List<Map<String, String>> literals = new ArrayList<>();
                    for (Element literal : children(semantic, "ownedLiteral")) {
                        String name = literal.getAttribute("name");
                        if (name.isBlank()) continue;
                        literals.add(Map.of("id", attribute(literal, "id"), "name", name));
                    }
                    if (!literals.isEmpty()) style.put("mdEnumerationLiterals", mapper.writeValueAsString(literals));
                }
                if ("Part".equals(e.getAttribute("elementClass")) && semantics.containsKey(reference)) {
                    Element property = semantics.get(reference);
                    if (isInheritedPart(e, property, semantics)) style.put("mdInheritedSign", "true");
                    // MagicDraw prints the source multiplicity inside the part label: "sa : Solar Array [1..*]".
                    String multiplicity = displayMultiplicity(property, semantics);
                    if (!multiplicity.isEmpty()) style.put("mdMultiplicity", multiplicity);
                    List<String> hiddenInitialValues = new ArrayList<>();
                    for (Element compartment : children(e, "compartment"))
                        if ("IBD_INITIALVALUES_COMPARTMENT_ID".equals(compartment.getAttribute("compartmentID")))
                            hiddenInitialValues.addAll(List.of(attribute(compartment, "value").split("[\\s^]+")));
                    List<Map<String, String>> initialValues = new ArrayList<>();
                    for (Element defaultValue : children(property, "defaultValue")) {
                        Element instance = semantics.get(semanticReference(defaultValue, "instance"));
                        if (instance == null) continue;
                        for (Element slot : children(instance, "slot")) {
                            String featureId = semanticReference(slot, "definingFeature");
                            if (hiddenInitialValues.contains(featureId) || hiddenInitialValues.contains(attribute(slot, "id"))) continue;
                            Element feature = semantics.get(featureId);
                            if (feature == null) continue;
                            List<String> values = new ArrayList<>();
                            for (Element value : children(slot, "value")) {
                                String literal = attribute(value, "value");
                                if ("uml:LiteralString".equals(attribute(value, "type"))) literal = mapper.writeValueAsString(literal);
                                else if ("uml:InstanceValue".equals(attribute(value, "type"))) {
                                    Element referenced = semantics.get(semanticReference(value, "instance"));
                                    literal = referenced == null ? "" : referenced.getAttribute("name");
                                } else if (literal.isEmpty()) literal = text(value, "body");
                                if (!literal.isEmpty()) values.add(literal);
                            }
                            if (values.isEmpty()) continue;
                            Element featureType = semantics.get(semanticReference(feature, "type"));
                            initialValues.add(Map.of("name", feature.getAttribute("name"), "type",
                                featureType == null ? semanticTypeName(feature) : featureType.getAttribute("name"),
                                "value", String.join(", ", values)));
                        }
                    }
                    if (!initialValues.isEmpty()) style.put("mdInitialValues", mapper.writeValueAsString(initialValues));
                    List<String> propertyRows = new ArrayList<>();
                    for (Element query : children(e, "elementProperties")) {
                        String name = attribute(query, "value").replaceFirst("^QPROP:Element:", "");
                        String key = switch (name) {
                            case "satisfies" -> "mdSatisfies";
                            case "allocatedTo" -> "mdAllocatedTo";
                            case "allocatedFrom" -> "mdAllocatedFrom";
                            case "RefinedBy" -> "mdRefinedBy";
                            case "ownedBehavior" -> "mdOwnedBehavior";
                            default -> "";
                        };
                        if (key.isEmpty()) continue;
                        List<String> names = new ArrayList<>();
                        for (JsonNode row : mapper.readTree(sourceLabels.getOrDefault(reference, Map.of()).getOrDefault(key, "[]")))
                            names.add(row.path("name").asText());
                        if (!names.isEmpty()) propertyRows.add(("satisfies".equals(name) ? "Satisfies" : name) + " = " + String.join(", ", names));
                    }
                    if (!propertyRows.isEmpty()) style.put("mdElementPropertyRows", mapper.writeValueAsString(propertyRows));
                    String typeId = property.getAttribute("type");
                    for (Element type : children(property, "type")) {
                        if (typeId.isEmpty()) typeId = attribute(type, "idref");
                        if (typeId.isEmpty()) {
                            String href = type.getAttribute("href");
                            if (!href.isEmpty()) typeId = href.substring(href.lastIndexOf('#') + 1);
                        }
                        for (Element extension : children(type, "Extension"))
                            for (Element ref : children(extension, "referenceExtension")) {
                                String meta = ref.getAttribute("referentType");
                                if (!meta.isEmpty()) style.put("mdPartTypeMetaClass", meta);
                            }
                    }
                    List<String> typeConstraints = constraints.get(typeId);
                    if ((typeConstraints == null || typeConstraints.isEmpty())
                        && hasExplicitEmptyConstraint(semantics.get(typeId)))
                        typeConstraints = List.of("{}");
                    if (typeConstraints != null && !typeConstraints.isEmpty())
                        style.put("mdPartConstraintRows", mapper.writeValueAsString(typeConstraints));
                }
                if ("Stereotype".equals(e.getAttribute("elementClass"))) {
                    for (Element ref : children(e, "elementID")) {
                        var references = ref.getElementsByTagName("referenceExtension");
                        for (int j = 0; j < references.getLength(); j++) {
                            String path = ((Element) references.item(j)).getAttribute("referentPath");
                            if (!path.isBlank()) style.put("mdStereotypeName", path.contains("::") ? path.substring(path.lastIndexOf("::") + 2) : path);
                        }
                    }
                }
                if ("Generalization".equals(kind) || "ContainmentLink".equals(kind)) {
                    String treeId = "";
                    for (Element tree : children(e, "treeID")) treeId = attribute(tree, "idref");
                    Element tree = sourceViews.get(treeId);
                    if (tree != null && "Tree".equals(tree.getAttribute("elementClass"))) {
                        Map<String, String> notation = new LinkedHashMap<>();
                        notation.put("id", treeId);
                        for (Element base : children(tree, "baseShape")) notation.put("baseViewId", attribute(base, "idref"));
                        for (String key : List.of("verticalBarX", "verticalBarY", "horizontalBarLeft", "horizontalBarRight", "horizontalBarY"))
                            for (Element value : children(tree, key)) notation.put(key, attribute(value, "value"));
                        Element baseView = sourceViews.get(notation.get("baseViewId"));
                        if (baseView != null) notation.put("baseBounds", text(baseView, "geometry"));
                        if (notation.size() == 8) {
                            if ("Generalization".equals(kind)) style.put("mdGeneralizationTree", mapper.writeValueAsString(notation));
                            notation.put("kind", kind);
                            notation.put("visible", String.valueOf(sourceVisible(tree, scope)));
                            Map<String, String> treeProperties = new LinkedHashMap<>(resolve(text(tree, "symbolStyleID"), managers, cache, new HashSet<>()));
                            for (Element local : children(tree, "properties")) mergeDisplay(treeProperties, local, true);
                            notation.put("displayProperties", mapper.writeValueAsString(treeProperties));
                            style.put("mdConnectorTree", mapper.writeValueAsString(notation));
                        }
                    }
                }
                if ("Port".equals(e.getAttribute("elementClass"))) {
                    String direction = flowPortDirection(e);
                    if (!direction.isEmpty()) {
                        // The direction tag exists on several profiles' FlowPorts; only the SysML
                        // stereotype draws the chevron, so new data states eligibility explicitly.
                        // The value survives for every profile: it is source data, not a glyph.
                        style.put("mdFlowPortDirectionVisible", sysmlFlowPorts.contains(reference) ? "true" : "false");
                        style.put("mdFlowPortDirection", direction);
                    } else {
                        // A port may carry no direction tag yet still inherit one from its type's
                        // flow properties. Cameo aggregates the type's flow directions across its
                        // generalization closure and draws the chevron for such ports (native 2/2).
                        String typeDirection = portTypeDirection(reference, semantics, sourceLabels);
                        if (typeDirection != null) {
                            style.put("mdFlowPortDirectionVisible", "true");
                            style.put("mdFlowPortDirection", typeDirection);
                        }
                    }
                    boolean ownedPort = false;
                    for (Node parent = e.getParentNode(); parent instanceof Element node && parent != scope; parent = parent.getParentNode())
                        if ("Part".equals(node.getAttribute("elementClass"))) ownedPort = true;
                    if (!ownedPort) for (Element frame : sourceViews.values()) if ("DiagramFrame".equals(frame.getAttribute("elementClass"))) {
                        style.put("mdPortFrameBounds", text(frame, "geometry"));
                        break;
                    }
                    // An empty source label set is meaningful: explicitly hidden labels stay hidden.
                    if (!children(e, "mdOwnedViews").isEmpty()) {
                        // MagicDraw repaints a port's name label from the semantic port: the name,
                        // plus " : [~]Type" unless SHOW_TYPE is off. The saved TextBox keeps the
                        // text of an earlier save, so a renamed port would show its old name.
                        Element port = semantics.get(reference);
                        if (port == null) port = allSemantics.get(reference);
                        patchNameLabel(e, semanticReference(e, "nameID"), portLabelText(port, allSemantics, properties));
                        style.put("mdSourceLabels", mapper.writeValueAsString(sourceLabels(e)));
                        style.put("mdSourceBounds", text(e, "geometry"));
                    }
                }
                Map<String, String> extraLabels = sourceLabels.get(reference);
                if (extraLabels == null && !referencePath.isBlank()) extraLabels = sourceLabels.get("path:" + referencePath);
                if (extraLabels != null) extraLabels.forEach((key, value) -> {
                    if (!"mdSysmlFlowPropertyDirection".equals(key)) style.put(key, value);
                });
                Set<String> hiddenStereo = hiddenStereotypes.get(attribute(e, "id"));
                if (hiddenStereo != null && !hiddenStereo.isEmpty()) {
                    filterHiddenStereotypes(style, "mdSourceStereotypes", hiddenStereo, mapper);
                    filterHiddenStereotypes(style, "mdLifelineStereotypes", hiddenStereo, mapper);
                }
                // UML2 Metamodel classes are rendered by MagicDraw with the «Metaclass» keyword.
                // The source stores only the referent path, so derive it from that path rather
                // than from any particular view id.
                if ("Class".equals(kind) && referencePath.startsWith("UML Standard Profile::UML2 Metamodel::")
                    && !style.has("mdSourceStereotypes"))
                    style.put("mdSourceStereotypes", "[\"Metaclass\"]");
                if ("Comment".equals(kind)) {
                    // A comment symbol always prints one keyword: its displayed applied stereotype,
                    // otherwise the «comment» metaclass keyword MagicDraw shows for a plain comment.
                    // The link/navigation profile is internal, so it is never printed as a keyword.
                    List<String> displayed = new ArrayList<>();
                    if (style.has("mdSourceStereotypes"))
                        for (JsonNode stereotype : mapper.readTree(style.path("mdSourceStereotypes").asText()))
                            if (!INTERNAL_STEREOTYPES.contains(stereotype.asText())) displayed.add(stereotype.asText());
                    style.put("mdSourceStereotypes", mapper.writeValueAsString(
                        displayed.isEmpty() ? List.of("comment") : displayed));
                }
                List<String> hiddenTags = new ArrayList<>();
                boolean hasTagCompartment = false, legacyTagCompartment = false, inlineTagCompartment = false;
                for (Element compartment : children(e, "compartment")) {
                    String compartmentId = compartment.getAttribute("compartmentID");
                    if (!compartmentId.startsWith("TAGGED_VALUES")) continue;
                    hasTagCompartment = true;
                    if ("TAGGED_VALUES".equals(compartmentId)) legacyTagCompartment = true;
                    if ("TAGGED_VALUES2".equals(compartmentId)) inlineTagCompartment = true;
                    String hidden = attribute(compartment, "value");
                    if (!hidden.isBlank()) hiddenTags.addAll(List.of(hidden.strip().split("[\\s^]+")));
                }
                if (hasTagCompartment) style.put("mdHiddenTagIds", mapper.writeValueAsString(hiddenTags));
                // Tag panels are drawn only where the symbol shows its tag compartment; hidden tags stay hidden.
                // extraLabels already copied the unfiltered lists, so an empty result must be removed again.
                boolean tagPanelsOff = "DO_NOT_DISPLAY".equals(properties.get("TAGGED_VALUES_DISPLAY_MODE")) || "false".equals(properties.get("SHOW_TAGGED_VALUES"));
                // A class shape carries a legacy TAGGED_VALUES container marker even when it prints no
                // stereotype tag panel; inline TAGGED_VALUES2 carries the visible class tag panel.
                // A source without either marker retains the existing fallback.
                boolean legacyMarkerHidesTags = "Class".equals(kind) && legacyTagCompartment && !inlineTagCompartment;
                Map<String, String> panelLabels = sourceLabels.getOrDefault(reference, Map.of());
                List<Map<String, String>> tagRows = visibleTagRows(panelLabels.get("mdElementTags"), hiddenTags, mapper);
                if (tagPanelsOff || legacyMarkerHidesTags || tagRows.isEmpty()) style.remove("mdElementTags");
                else style.put("mdElementTags", mapper.writeValueAsString(tagRows));
                List<Map<String, String>> relationRows = visibleTagRows(panelLabels.get("mdRequirementRelations"), hiddenTags, mapper);
                if (tagPanelsOff || relationRows.isEmpty()) style.remove("mdRequirementRelations");
                else style.put("mdRequirementRelations", mapper.writeValueAsString(relationRows));
                for (Element query : children(e, "elementProperties")) {
                    if (!"QPROP:Element:featureDirection".equals(attribute(query, "value"))) continue;
                    String direction = panelLabels.get("mdFeatureDirection");
                    if (direction == null) continue;
                    style.put("mdPropertyCalloutLabel", "Feature Direction");
                    style.put("mdPropertyCallout", mapper.writeValueAsString(List.of(Map.of(
                        "id", reference, "name", quotedText(direction), "kind", "", "owner", ""))));
                }
                if ("TransitionToSelf".equals(kind)) {
                    for (Element edge : children(e, "edge")) {
                        String side = attribute(edge, "value");
                        if (side.matches("[0-3]")) style.put("mdSelfTransitionEdge", side);
                    }
                    String side = selfTransitionSide(e);
                    if (!side.isEmpty()) style.put("mdSelfTransitionSide", side);
                }
                List<Map<String, String>> edgeLabels = text(e, "geometry").contains(";") || "TransitionToSelf".equals(kind) ? sourceLabels(e) : List.of();
                if (!edgeLabels.isEmpty() && !"SeqMessage".equals(kind) && !"SeqSelfMessage".equals(kind)) style.put("mdSourceLabels", mapper.writeValueAsString(edgeLabels));
                // Visibility of an ancestor applies to its entire owned-view subtree.
                boolean visible = true, explicit = false;
                for (Node parent = e; parent instanceof Element node && parent != scope; parent = parent.getParentNode()) {
                    for (Element flag : children(node, "visible")) {
                        explicit = true;
                        if ("false".equals(attribute(flag, "value")) || "false".equals(flag.getTextContent().strip())) visible = false;
                    }
                }
                if (explicit) style.put("mdVisible", String.valueOf(visible));
                if (semantics.containsKey(reference)) style.put("mdSemanticId", reference);
                if ("ControlFlow".equals(e.getAttribute("elementClass"))) {
                    String controlFlowStyle = controlFlowStyleByDiagram.get(target.path("diagramId").asText());
                    if (controlFlowStyle == null) controlFlowStyle = controlFlowStyle(e, managers, cache);
                    // MagicDraw prints a SysML control flow as dashed even when the package writes no
                    // SYSML_CONTROLFLOW_STYLE switch (all native SVG exports show it). The default is
                    // scoped to ControlFlow symbols only; an explicit diagram/edge setting still wins.
                    style.put("mdControlFlowStyle", controlFlowStyle == null ? "true" : controlFlowStyle);
                }
                if ("TextBox".equals(e.getAttribute("elementClass")) && !children(e, "text").isEmpty())
                    style.put("mdSourceText", text(e, "text"));
                if ("Comment".equals(e.getAttribute("elementClass")) && semantics.containsKey(reference)) {
                    Element comment = semantics.get(reference);
                    String body = attribute(comment, "body");
                    if (!body.isEmpty()) style.put("mdSourceText", body);
                }
                if ("Association".equals(e.getAttribute("elementClass")) && semantics.containsKey(reference)) {
                    List<Map<String, String>> ends = associationEnds(e, semantics.get(reference), semantics, managers, cache);
                    if (ends.size() == 2) style.put("mdAssociationEnds", mapper.writeValueAsString(ends));
                }
                List<String> rows = constraints.get(reference);
                if (rows != null && !rows.isEmpty()) style.put("mdConstraintRows", mapper.writeValueAsString(rows));
                PropertyCompartments classified = propertyCompartments.get(reference);
                if (classified != null) {
                    if (!classified.values().isEmpty()) style.put("mdValuePropertyIds", mapper.writeValueAsString(classified.values()));
                    if (!classified.parts().isEmpty()) style.put("mdPartPropertyIds", mapper.writeValueAsString(classified.parts()));
                    if (!classified.references().isEmpty()) style.put("mdReferencePropertyIds", mapper.writeValueAsString(classified.references()));
                }
                // A classifier's source compartment can list members that are not its semantic
                // children (inherited attributes/operations). The child symbol carries the "^"
                // sign, but the parent needs the ordered source membership to draw those rows.
                if (CLASSIFIER_KINDS.contains(kind)) {
                    Map<String, List<Map<String, Object>>> compartmentMembers = compartmentMembers(e, semantic,
                        semantics, propertyCompartments, sourceLabels, scope, properties, managers, cache, mapper);
                    if (!compartmentMembers.isEmpty())
                        style.put("mdCompartmentMembers", mapper.writeValueAsString(compartmentMembers));
                    // Hidden-member lists (COMPARTMENT_ID_VALUES/REFERENCES/...) tell the viewer which
                    // compartment rows MagicDraw suppressed, including semantic-member fallbacks.
                    // IDs are deduplicated; sorting makes the display metadata deterministic.
                    Map<String, Set<String>> hiddenMembers = sourceHiddenMembers(e);
                    if (!hiddenMembers.isEmpty()) {
                        Map<String, Integer> hiddenCounts = new LinkedHashMap<>();
                        hiddenMembers.forEach((compartment, ids) -> hiddenCounts.put(compartment, ids.size()));
                        style.put("mdHiddenCompartmentCounts", mapper.writeValueAsString(hiddenCounts));
                        Map<String, List<String>> hiddenIds = new LinkedHashMap<>();
                        hiddenMembers.forEach((compartment, ids) -> hiddenIds.put(compartment, ids.stream().sorted().toList()));
                        style.put("mdHiddenCompartmentMemberIds", mapper.writeValueAsString(hiddenIds));
                    }
                }
                // Preserve source pin label text and absolute geometry, without adding semantic views.
                if ("Pin".equals(e.getAttribute("elementClass"))) {
                    List<Map<String, String>> labels = new ArrayList<>();
                    String nameId = "";
                    for (Element name : children(e, "nameID")) nameId = attribute(name, "idref");
                    for (Element owned : children(e, "mdOwnedViews")) for (Element label : children(owned, "mdElement")) {
                        if (!nameId.isEmpty() && !nameId.equals(attribute(label, "id"))) continue;
                        String value = text(label, "text"), geometry = text(label, "geometry");
                        if (!value.isEmpty() && !geometry.isEmpty()) labels.add(Map.of("text", value, "bounds", geometry));
                    }
                    if (!labels.isEmpty()) {
                        style.put("mdSourceLabels", mapper.writeValueAsString(labels));
                        style.put("mdSourceBounds", text(e, "geometry"));
                    } else {
                        // The pin owns its label: an empty source label set stays empty, so the viewer
                        // never invents a name for a pin whose symbol does not show one.
                        Map<String, String> pinDisplay = new LinkedHashMap<>(
                            resolve(text(e, "symbolStyleID"), managers, cache, new HashSet<>()));
                        for (Element local : children(e, "properties")) mergeDisplay(pinDisplay, local, true);
                        if (!"true".equals(pinDisplay.get("SHOW_NAME"))) style.put("mdSourceLabels", "[]");
                    }
                    // Source-only pin glyph data. The edge is the host side the symbol is attached to;
                    // connectivity comes from ObjectFlow link endpoints that name this exact view id.
                    String pinId = attribute(e, "id");
                    for (Element hostEdge : children(e, "edge")) {
                        String side = attribute(hostEdge, "value");
                        if (side.matches("[0-3]")) style.put("mdPinEdge", side);
                    }
                    style.put("mdPinConnected", objectFlowEndIds.contains(pinId) ? "true" : "false");
                    // Read the semantic Pin from the source XML, not the ParsedModel DTO: some
                    // InputPins exist only in the original package (e.g. a SendSignalAction target).
                    Element pinSemantic = semantics.get(reference);
                    if (pinSemantic == null) pinSemantic = allSemantics.get(reference);
                    String pinMeta = pinSemantic == null ? "" : sourceMetaClass(pinSemantic);
                    String direction = "uml:InputPin".equals(pinMeta) ? "in" : "uml:OutputPin".equals(pinMeta) ? "out" : "";
                    style.put("mdPinDirection", direction);
                }
                if ("SwimlaneHeader".equals(e.getAttribute("elementClass"))) {
                    List<String> cells = new ArrayList<>();
                    // A header and its cell share a source X/width (vertical) or Y/height (horizontal).
                    // Nested headers own no cells: the cells are siblings of the top header under the
                    // nearest Swimlane ancestor. Searching that subtree keeps identically sized cells
                    // of other swimlanes/fileParts from being mistaken for this header's columns.
                    String[] header = text(e, "geometry").split(",\\s*");
                    for (Element cell : swimlaneCellDomain(e, scope)) {
                        if (!"SwimlaneCell".equals(cell.getAttribute("elementClass"))) continue;
                        String geometry = text(cell, "geometry");
                        String[] box = geometry.split(",\\s*");
                        if (header.length == 4 && box.length == 4 &&
                            ((header[0].strip().equals(box[0].strip()) && header[2].strip().equals(box[2].strip())) ||
                             (header[1].strip().equals(box[1].strip()) && header[3].strip().equals(box[3].strip())))) cells.add(geometry);
                    }
                    if (!cells.isEmpty()) {
                        style.put("mdSwimlaneCells", mapper.writeValueAsString(cells));
                        style.put("mdSourceBounds", text(e, "geometry"));
                    }
                    // A partition header is often unnamed; MagicDraw prints the element its
                    // represents reference points at (plus a Property's type) as the lane title.
                    Element partition = semantics.get(reference);
                    if (partition == null) partition = allSemantics.get(reference);
                    if (partition != null && sourceMetaClass(partition).endsWith("ActivityPartition")
                        && partition.getAttribute("name").isBlank()) {
                        String repId = semanticReference(partition, "represents");
                        Element represented = semantics.get(repId);
                        if (represented == null) represented = allSemantics.get(repId);
                        if (represented != null) {
                            String partitionName = represented.getAttribute("name");
                            if (sourceMetaClass(represented).endsWith("Property")) {
                                Element type = semantics.get(semanticReference(represented, "type"));
                                String typeName = type == null ? semanticTypeName(represented) : type.getAttribute("name");
                                if (!typeName.isBlank())
                                    partitionName = partitionName.isBlank() ? ": " + typeName : partitionName + " : " + typeName;
                            }
                            if (!partitionName.isBlank()) style.put("mdPartitionName", partitionName);
                        }
                    }
                }
                target.set("style", style);
            }
        }
    }

    /** Copies source-only notation labels into view metadata; semantic ParsedModel records stay untouched. */
    private static String semanticReference(Element semantic, String name) {
        String id = semantic.getAttribute(name);
        for (Element ref : children(semantic, name)) {
            if (!id.isEmpty()) break;
            id = attribute(ref, "idref");
            if (id.isEmpty()) id = attribute(ref, "href");
        }
        return id.contains("#") ? id.substring(id.lastIndexOf('#') + 1) : id;
    }

    private static double messageY(Element message) {
        try {
            String geometry = text(message, "geometry");
            double top = Double.POSITIVE_INFINITY;
            for (String point : geometry.split(";")) {
                String[] parts = point.split(",");
                if (parts.length >= 2) top = Math.min(top, Double.parseDouble(parts[1].strip()));
            }
            return Double.isFinite(top) ? top : Double.NaN;
        } catch (RuntimeException invalidGeometry) {
            return Double.NaN;
        }
    }

    private static boolean sourceVisible(Element view, Element scope) {
        for (Node parent = view; parent instanceof Element node && parent != scope; parent = parent.getParentNode())
            for (Element flag : children(node, "visible"))
                if ("false".equals(attribute(flag, "value")) || "false".equals(flag.getTextContent().strip())) return false;
        return true;
    }

    /** Copies source-only notation labels into view metadata; semantic ParsedModel records stay untouched. */
    private static String semanticTypeName(Element semantic) {
        return semanticReferenceName(semantic, "type");
    }

    /**
     * Legend items are the named constraints of the legend's classifier; the applied LegendItem
     * stereotype stores the swatch colors in an adornment XML fragment. Names and colors are
     * source data, so the viewer draws the same four rows the native legend shows.
     */
    private static Map<String, Object> legendNotation(Element legend, Map<String, Element> semantics) {
        Map<String, String> adornments = new HashMap<>();
        for (Element element : semantics.values()) {
            String nodeName = element.getLocalName() == null ? element.getNodeName() : element.getLocalName();
            if (!"LegendItem".equals(nodeName)) continue;
            String base = attribute(element, "base_Constraint");
            String adornment = element.getAttribute("adornment");
            if (!base.isBlank() && !adornment.isBlank()) adornments.putIfAbsent(base, adornment);
        }
        List<Map<String, String>> items = new ArrayList<>();
        for (Element rule : children(legend, "ownedRule")) {
            String name = rule.getAttribute("name");
            if (name.isBlank()) continue;
            Map<String, String> item = new LinkedHashMap<>();
            item.put("name", name);
            String adornment = adornments.get(attribute(rule, "id"));
            if (adornment != null) for (String key : List.of("fillColor", "textColor", "penColor", "useFill", "transparency")) {
                var matcher = java.util.regex.Pattern.compile(key + "=\"([^\"]*)\"").matcher(adornment);
                if (matcher.find()) item.put(key, matcher.group(1));
            }
            items.add(item);
        }
        return items.isEmpty() ? Map.of() : Map.of("items", items);
    }

    private static Map<String, Object> instanceNotation(Element instance, Map<String, Element> semantics,
            Map<String, Map<String, String>> labels, ObjectMapper mapper) {
        List<String> classifiers = new ArrayList<>();
        for (Element classifier : children(instance, "classifier")) {
            String ref = attribute(classifier, "idref");
            if (ref.isEmpty()) { String href = classifier.getAttribute("href"); ref = href.substring(href.lastIndexOf('#') + 1); }
            Element target = semantics.get(ref);
            String name = target == null ? referencePathName(classifier) : target.getAttribute("name");
            if (!name.isEmpty()) classifiers.add(name);
        }
        String classifierAttribute = instance.getAttribute("classifier");
        if (!classifierAttribute.isBlank()) for (String id : classifierAttribute.strip().split("\\s+")) {
            Element target = semantics.get(id);
            if (target != null && !target.getAttribute("name").isEmpty() && !classifiers.contains(target.getAttribute("name"))) classifiers.add(target.getAttribute("name"));
        }
        List<String> stereotypes = new ArrayList<>();
        for (JsonNode stereotype : mapper.readTree(labels.getOrDefault(attribute(instance, "id"), Map.of()).getOrDefault("mdSourceStereotypes", "[]")))
            stereotypes.add(stereotype.asText());
        List<Map<String, String>> slots = new ArrayList<>();
        for (Element slot : children(instance, "slot")) {
            Element feature = semantics.get(semanticReference(slot, "definingFeature"));
            String name = feature == null ? semanticReferenceName(slot, "definingFeature") : feature.getAttribute("name");
            if (name.isEmpty()) continue; // No source feature name: never substitute an opaque ID.
            List<String> values = new ArrayList<>();
            for (Element value : children(slot, "value")) {
                String type = attribute(value, "type"), literal;
                if ("uml:InstanceValue".equals(type)) {
                    Element target = semantics.get(semanticReference(value, "instance"));
                    literal = target == null ? semanticReferenceName(value, "instance") : target.getAttribute("name");
                    if (target == null && literal.isEmpty()) continue;
                } else if ("uml:LiteralString".equals(type)) literal = mapper.writeValueAsString(attribute(value, "value"));
                else if ("uml:LiteralNull".equals(type)) literal = "null";
                else if (value.hasAttribute("value")) literal = value.getAttribute("value");
                else {
                    literal = text(value, "body");
                    if (literal.isEmpty()) continue;
                }
                values.add(literal);
            }
            if (values.isEmpty()) continue;
            slots.add(Map.of("id", attribute(slot, "id"), "name", name, "value", String.join(", ", values)));
        }
        // Native instance notation sorts named slots, independently of their XML storage order.
        slots.sort(java.util.Comparator.comparing(row -> row.get("name"), String.CASE_INSENSITIVE_ORDER));
        return Map.of("name", instance.getAttribute("name"), "classifiers", classifiers, "stereotypes", stereotypes, "slots", slots);
    }

    private static String referencePathName(Element reference) {
        for (Element extension : children(reference, "Extension"))
            for (Element path : children(extension, "referenceExtension")) {
                String name = path.getAttribute("referentPath").strip();
                if (!name.isEmpty()) return name.contains("::") ? name.substring(name.lastIndexOf("::") + 2) : name;
            }
        return "";
    }

    private static String semanticReferenceName(Element semantic, String feature) {
        if (semantic == null) return "";
        for (Element type : children(semantic, feature)) {
            for (Element extension : children(type, "Extension"))
                for (Element reference : children(extension, "referenceExtension")) {
                    String path = reference.getAttribute("referentPath").strip();
                    if (!path.isEmpty()) return path.contains("::") ? path.substring(path.lastIndexOf("::") + 2) : path;
                }
        }
        return "";
    }

    /**
     * Tag property ids as the project file itself declares them: {@code <tag name="profile:Type:property"
     * tagID="…"/>}. The stereotype definition often lives in a shared library that is not part of this
     * package, so this registry is the only place that links a displayed tag to its property id.
     */
    private static Map<String, String> sourceTagIds(Element root) {
        Map<String, String> tagIds = new HashMap<>();
        var nodes = root.getElementsByTagName("*");
        for (int i = 0; i < nodes.getLength(); i++) {
            Element node = (Element) nodes.item(i);
            if (!"tag".equals(node.getNodeName()) && !"tag".equals(node.getLocalName())) continue;
            String name = node.getAttribute("name"), id = attribute(node, "tagID");
            if (name.isBlank() || id.isBlank()) continue;
            String[] parts = name.split(":");
            if (parts.length < 2) continue;
            String property = parts[parts.length - 1], type = parts[parts.length - 2];
            if (property.startsWith("base_") || property.startsWith("xmi")) continue;
            tagIds.putIfAbsent(type + ":" + property, id);
        }
        return tagIds;
    }

    /**
     * Maps a stereotype definition id to the keyword MagicDraw prints. Stereotype applications are
     * written with a profile-qualified name while a view's hidden-stereotype list stores the
     * definition id, so the project's stereotype registry bridges the two, including external
     * profiles whose definitions are not saved in this package.
     */
    private static Map<String, String> sourceStereotypeNames(Element root) {
        Map<String, String> names = new HashMap<>();
        var nodes = root.getElementsByTagName("*");
        for (int i = 0; i < nodes.getLength(); i++) {
            Element node = (Element) nodes.item(i);
            String href = node.getAttribute("stereotypeHREF");
            if (!href.isBlank()) {
                String name = node.getAttribute("name"), id = href.substring(href.lastIndexOf('#') + 1);
                if (!name.isBlank() && !id.isBlank())
                    names.putIfAbsent(id, name.contains(":") ? name.substring(name.lastIndexOf(':') + 1) : name);
            }
            if (("Stereotype".equals(node.getLocalName()) && !attribute(node, "id").isBlank())
                || "uml:Stereotype".equals(attribute(node, "type"))) {
                String id = attribute(node, "id"), name = node.getAttribute("name");
                if (!id.isBlank() && !name.isBlank()) names.putIfAbsent(id, name);
            }
        }
        return names;
    }

    /** Drops the stereotypes a view explicitly hides from that view's own keyword lists; empty stays empty. */
    private static void filterHiddenStereotypes(ObjectNode style, String key, Set<String> hidden, ObjectMapper mapper) {
        if (!style.has(key)) return;
        try {
            List<String> kept = new ArrayList<>();
            for (JsonNode stereotype : mapper.readTree(style.path(key).asText()))
                if (!hidden.contains(stereotypeKey(stereotype.asText()))) kept.add(stereotype.asText());
            style.put(key, mapper.writeValueAsString(kept));
        } catch (RuntimeException malformed) {
            // Not a source stereotype list; leave the field exactly as read.
        }
    }

    /** Copies source-only notation labels into view metadata; semantic ParsedModel records stay untouched. */
    private static Map<String, Map<String, String>> sourceLabelMetadata(Element root, Map<String, String> tagIds,
            ObjectMapper mapper) throws Exception {
        Map<String, Map<String, String>> result = new HashMap<>();
        var nodes = root.getElementsByTagName("*");
        // Library snapshots supply explicit applied stereotypes and tag references for display only.
        Map<String, Element> definitions = new HashMap<>();
        // Applied stereotype elements carry the XML-safe name (system_of_interest); the declared
        // stereotype name is the text MagicDraw prints (system of interest). Keep both.
        Map<String, String> stereotypeNames = new HashMap<>();
        for (int i = 0; i < nodes.getLength(); i++) {
            Element node = (Element) nodes.item(i);
            String id = attribute(node, "id");
            if (!id.isEmpty()) definitions.putIfAbsent(id, node);
            if ("uml:Stereotype".equals(attribute(node, "type"))) {
                if (!node.getAttribute("name").isBlank())
                    stereotypeNames.putIfAbsent(stereotypeKey(node.getAttribute("name")), node.getAttribute("name"));
                for (Element tag : children(node, "ownedAttribute"))
                    tagIds.putIfAbsent(node.getAttribute("name") + ":" + tag.getAttribute("name"), attribute(tag, "id"));
            }
        }
        for (int i = 0; i < nodes.getLength(); i++) {
            Element node = (Element) nodes.item(i);
            String id = attribute(node, "id");
            if (!id.isEmpty()) {
                List<String> stereotypes = new ArrayList<>();
                String appliedIds = node.getAttribute("appliedStereotype");
                if (!appliedIds.isBlank()) for (String appliedId : appliedIds.strip().split("\\s+")) {
                    Element definition = definitions.get(appliedId);
                    if (definition != null && "uml:Stereotype".equals(attribute(definition, "type")))
                        stereotypes.add(definition.getAttribute("name"));
                }
                for (Element applied : children(node, "appliedStereotype")) {
                    String href = applied.getAttribute("href");
                    Element definition = definitions.get(href.substring(href.lastIndexOf('#') + 1));
                    if (definition != null && "uml:Stereotype".equals(attribute(definition, "type")))
                        stereotypes.add(definition.getAttribute("name"));
                }
                if (!stereotypes.isEmpty()) {
                    Map<String, String> metadata = result.computeIfAbsent(id, ignored -> new LinkedHashMap<>());
                    metadata.put("mdSourceStereotypes", mapper.writeValueAsString(stereotypes));
                    List<String> path = new ArrayList<>();
                    if (!node.getAttribute("name").isBlank()) path.add(node.getAttribute("name"));
                    for (Node parent = node.getParentNode(); parent instanceof Element owner; parent = owner.getParentNode()) {
                        if ((List.of("Package", "Profile", "Model").contains(String.valueOf(owner.getLocalName())) ||
                            attribute(owner, "type").matches("uml:(Package|Profile|Model)")) && !owner.getAttribute("name").isBlank())
                            path.add(0, owner.getAttribute("name"));
                    }
                    if (path.size() > 1) result.putIfAbsent("path:" + String.join("::", path), metadata);
                }
            }
            if (!"ValueType".equals(node.getLocalName()) || node.getAttribute("base_DataType").isBlank()) continue;
            String base = node.getAttribute("base_DataType");
            Map<String, String> metadata = result.computeIfAbsent(base, ignored -> new LinkedHashMap<>());
            metadata.put("mdSourceStereotypes", "[\"ValueType\"]");
            List<Map<String, String>> tags = new ArrayList<>();
            for (String name : List.of("unit", "quantityKind")) {
                String reference = node.getAttribute(name);
                Element target = definitions.get(reference);
                if (target != null && !target.getAttribute("name").isBlank())
                    tags.add(Map.of("name", name, "value", target.getAttribute("name"), "id", reference,
                        "propertyId", tagIds.getOrDefault("ValueType:" + name, "")));
            }
            if (!tags.isEmpty()) metadata.put("mdValueTypeTags", mapper.writeValueAsString(tags));
        }
        for (int i = 0; i < nodes.getLength(); i++) {
            if (!(nodes.item(i) instanceof Element node)) continue;
            // External library snapshots are used for notation only, never inserted into elements.
            if ("uml:Stereotype".equals(attribute(node, "type")) && !attribute(node, "id").isEmpty()) {
                Map<String, String> values = result.computeIfAbsent(attribute(node, "id"), ignored -> new LinkedHashMap<>());
                if (!attribute(node, "name").isEmpty()) values.put("mdStereotypeName", attribute(node, "name"));
                List<String> bases = new ArrayList<>();
                for (Element property : children(node, "ownedAttribute")) {
                    String name = attribute(property, "name");
                    if (name.startsWith("base_") && name.length() > 5) {
                        String baseName = name.substring(5);
                        if (!bases.contains(baseName)) bases.add(baseName);
                    }
                }
                if (!bases.isEmpty()) values.put("mdStereotypeBases", String.join(", ", bases));
            }
            // An instance may record its applied stereotype with an appliedStereotypeInstance
            // child (external library snapshots do) instead of a base_* pointer. Both spellings
            // are the same source notation; read the child form before skipping file-part symbols.
            String instanceId = attribute(node, "id");
            if (!instanceId.isEmpty()) for (Element applied : children(node, "appliedStereotypeInstance")) {
                List<String> stereotypeIds = new ArrayList<>();
                String direct = applied.getAttribute("classifier");
                if (!direct.isBlank()) stereotypeIds.add(direct);
                for (Element classifier : children(applied, "classifier")) {
                    String id = attribute(classifier, "idref");
                    if (id.isEmpty()) {
                        String href = classifier.getAttribute("href");
                        id = href.substring(href.lastIndexOf('#') + 1);
                    }
                    if (!id.isBlank()) stereotypeIds.add(id);
                }
                for (String stereotypeId : stereotypeIds) {
                    Element definition = definitions.get(stereotypeId);
                    if (definition == null || !"uml:Stereotype".equals(attribute(definition, "type"))
                        || definition.getAttribute("name").isBlank()) continue;
                    Map<String, String> metadata = result.computeIfAbsent(instanceId, ignored -> new LinkedHashMap<>());
                    List<String> stereotypes = new ArrayList<>();
                    if (metadata.containsKey("mdSourceStereotypes"))
                        for (JsonNode stereotype : mapper.readTree(metadata.get("mdSourceStereotypes"))) stereotypes.add(stereotype.asText());
                    if (!stereotypes.contains(definition.getAttribute("name"))) {
                        stereotypes.add(definition.getAttribute("name"));
                        metadata.put("mdSourceStereotypes", mapper.writeValueAsString(stereotypes));
                    }
                    List<String> path = new ArrayList<>();
                    if (!node.getAttribute("name").isBlank()) path.add(node.getAttribute("name"));
                    for (Node parent = node.getParentNode(); parent instanceof Element owner; parent = owner.getParentNode()) {
                        if ((List.of("Package", "Profile", "Model").contains(String.valueOf(owner.getLocalName())) ||
                            attribute(owner, "type").matches("uml:(Package|Profile|Model)")) && !owner.getAttribute("name").isBlank())
                            path.add(0, owner.getAttribute("name"));
                    }
                    if (path.size() > 1) result.putIfAbsent("path:" + String.join("::", path), metadata);
                }
            }
            if (insideFilePart(node)) continue;
            String type = node.getLocalName() == null ? node.getNodeName() : node.getLocalName();
            String instanceBase = attribute(node, "base_InstanceSpecification");
            if (!instanceBase.isEmpty()) {
                Map<String, String> metadata = result.computeIfAbsent(instanceBase, ignored -> new LinkedHashMap<>());
                List<String> stereotypes = new ArrayList<>();
                for (JsonNode existing : mapper.readTree(metadata.getOrDefault("mdSourceStereotypes", "[]"))) stereotypes.add(existing.asText());
                // The application's XML local name is the machine name; print the declared name.
                String declared = stereotypeNames.getOrDefault(stereotypeKey(type), type);
                if (!stereotypes.contains(declared)) stereotypes.add(declared);
                metadata.put("mdSourceStereotypes", mapper.writeValueAsString(stereotypes));
            }
            String commentBase = attribute(node, "base_Comment");
            if (commentBase.isEmpty()) {
                String baseElement = attribute(node, "base_Element");
                Element element = definitions.get(baseElement);
                if (element != null && "uml:Comment".equals(attribute(element, "type"))) commentBase = baseElement;
            }
            if (!commentBase.isEmpty()) {
                Map<String, String> metadata = result.computeIfAbsent(commentBase, ignored -> new LinkedHashMap<>());
                List<String> stereotypes = new ArrayList<>();
                if (metadata.containsKey("mdSourceStereotypes"))
                    for (JsonNode stereotype : mapper.readTree(metadata.get("mdSourceStereotypes"))) stereotypes.add(stereotype.asText());
                // The application's XML local name is the machine name; print the declared name.
                String declared = stereotypeNames.getOrDefault(stereotypeKey(type), type);
                if (!stereotypes.contains(declared)) stereotypes.add(declared);
                metadata.put("mdSourceStereotypes", mapper.writeValueAsString(stereotypes));
                List<Map<String, String>> tags = new ArrayList<>();
                if (metadata.containsKey("mdCommentTags"))
                    for (JsonNode tag : mapper.readTree(metadata.get("mdCommentTags"))) {
                        Map<String, String> row = new LinkedHashMap<>(Map.of("stereotype", tag.path("stereotype").asText(),
                            "name", tag.path("name").asText(), "value", tag.path("value").asText(),
                            "propertyId", tag.path("propertyId").asText()));
                        if (!tag.path("kind").asText().isEmpty()) row.put("kind", tag.path("kind").asText());
                        tags.add(row);
                    }
                var attributes = node.getAttributes();
                for (int j = 0; j < attributes.getLength(); j++) {
                    Node tag = attributes.item(j);
                    String name = tag.getNodeName();
                    // Only properties declared by this stereotype are notation tags, not base/xmi references.
                    String propertyId = tagIds.get(type + ":" + name);
                    if (propertyId == null || name.startsWith("base_")) continue;
                    Element property = definitions.get(propertyId);
                    if (property != null && List.of("private", "protected").contains(property.getAttribute("visibility"))) continue;
                    // Element-valued tags serialize as ids; native prints the referenced name or literal.
                    String raw = tag.getNodeValue(), resolved = referenceDisplay(raw, definitions);
                    if (resolved == null) continue;
                    Map<String, String> row = new LinkedHashMap<>(Map.of("stereotype", type, "name", name,
                        "value", resolved, "propertyId", propertyId));
                    if (!resolved.equals(raw)) row.put("kind", "reference");
                    tags.add(row);
                }
                tags.sort(java.util.Comparator.comparing(tag -> tag.get("stereotype") + ":" + tag.get("name")));
                if (!tags.isEmpty()) metadata.put("mdCommentTags", mapper.writeValueAsString(tags));
            }
            // MagicDraw writes the applied-stereotype pointer with the stereotype's own base
            // metaclass, so the key differs per profile (base_Class, base_Action, base_Element for
            // profiles extending Element, base_ActivityPartition for «allocate» partitions, ...).
            // Every declared base pointer is notation for the base element; reading only a few
            // fixed keys silently drops whole custom profiles.
            var stereotypePointers = node.getAttributes();
            for (int j = 0; j < stereotypePointers.getLength(); j++) {
                Node pointer = stereotypePointers.item(j);
                String key = pointer.getLocalName() == null ? pointer.getNodeName() : pointer.getLocalName();
                if (!key.startsWith("base_") || "base_Diagram".equals(key)) continue;
                String base = pointer.getNodeValue();
                if (base == null || base.isBlank() || INTERNAL_STEREOTYPES.contains(type)) continue;
                addAppliedStereotype(result, base, node, type, tagIds, definitions, stereotypeNames, mapper);
                // Operations print the SysML keyword in lower camel case («testCase»), unlike the
                // declared stereotype name (TestCase). Keep the printed form next to the display
                // list so the operation row can prepend it without changing semantic records.
                if ("base_Operation".equals(key)) {
                    String keyword = type;
                    String namespace = node.getNamespaceURI();
                    if (namespace != null && namespace.contains("/spec/SysML/") && !keyword.isEmpty())
                        keyword = Character.toLowerCase(keyword.charAt(0)) + keyword.substring(1);
                    result.computeIfAbsent(base, ignored -> new LinkedHashMap<>())
                        .putIfAbsent("mdOperationKeyword", keyword);
                }
            }
            if ("Requirement".equals(type) && !attribute(node, "base_Class").isEmpty()) {
                String id = attribute(node, "Id"), text = attribute(node, "Text");
                if (!id.isEmpty() || !text.isEmpty()) {
                    Map<String, String> values = result.computeIfAbsent(attribute(node, "base_Class"), ignored -> new LinkedHashMap<>());
                    if (!id.isEmpty()) values.put("mdRequirementId", id);
                    if (!text.isEmpty()) values.put("mdRequirementText", text);
                }
            }
            String directedFeature = attribute(node, "base_Feature");
            if (directedFeature.isEmpty()) directedFeature = attribute(node, "base_Property");
            if (!directedFeature.isEmpty()) {
                String featureDirection = attribute(node, "featureDirection").strip().toLowerCase(java.util.Locale.ROOT);
                if (List.of("in", "out", "inout", "provided", "required").contains(featureDirection))
                    result.computeIfAbsent(directedFeature, ignored -> new LinkedHashMap<>()).put("mdFeatureDirection", featureDirection);
            }
            String elementId = attribute(node, "base_Element");
            if (elementId.isEmpty()) elementId = attribute(node, "base_Property");
            if (elementId.isEmpty()) elementId = attribute(node, "base_Parameter");
            if (elementId.isEmpty()) continue;
            if ("FlowProperty".equals(type)) {
                String direction = attribute(node, "direction").strip().toLowerCase(java.util.Locale.ROOT);
                if (List.of("in", "out", "inout").contains(direction)) {
                    Map<String, String> values = result.computeIfAbsent(elementId, ignored -> new LinkedHashMap<>());
                    values.put("mdFlowPropertyDirection", direction);
                    // A direction only propagates onto a port's chevron from the genuine SysML
                    // FlowProperty. A same-named stereotype from another profile is different
                    // notation and must not reach a plain port through its type.
                    String namespace = node.getNamespaceURI();
                    if (namespace != null && namespace.contains("/spec/SysML/"))
                        values.put("mdSysmlFlowPropertyDirection", direction);
                }
            }
            if ("Next".equals(type) || "Previous".equals(type)) {
                result.computeIfAbsent(elementId, ignored -> new LinkedHashMap<>())
                    .put("mdNavigationDirection", type);
            } else if ("HyperlinkOwner".equals(type)) {
                String target = attribute(node, "hyperlinkModelActive");
                if (target.isEmpty()) target = attribute(node, "hyperlinkModel");
                if (!target.isEmpty()) result.computeIfAbsent(elementId, ignored -> new LinkedHashMap<>())
                    .put("mdHyperlinkDiagramId", target);
            }
        }
        return result;
    }

    /**
     * One applied stereotype on a base element: its display name joins the element's stereotype
     * list, and the tags it declares join the tagged-value panel. Order follows the source, which
     * is also the order MagicDraw prints. Structural property stereotypes stay out of both panels
     * because they only classify compartments.
     */
    private static void addAppliedStereotype(Map<String, Map<String, String>> result, String base, Element node,
            String type, Map<String, String> tagIds, Map<String, Element> definitions,
            Map<String, String> stereotypeNames, ObjectMapper mapper) throws Exception {
        Element target = definitions.get(base);
        String key = stereotypeKey(type);
        if (BOOKKEEPING_STEREOTYPES.contains(key)) return;
        boolean property = target != null && ("uml:Property".equals(attribute(target, "type"))
            || "ownedAttribute".equals(target.getLocalName()));
        if (property && STRUCTURAL_PROPERTY_STEREOTYPES.contains(key)) return;
        String display = stereotypeNames.getOrDefault(key, type);
        Map<String, String> metadata = result.computeIfAbsent(base, ignored -> new LinkedHashMap<>());
        List<String> stereotypes = new ArrayList<>();
        if (metadata.containsKey("mdSourceStereotypes"))
            for (JsonNode stereotype : mapper.readTree(metadata.get("mdSourceStereotypes"))) stereotypes.add(stereotype.asText());
        if (!stereotypes.contains(display)) stereotypes.add(display);
        metadata.put("mdSourceStereotypes", mapper.writeValueAsString(stereotypes));
        // Requirement Id/Text already render as their own rows and relation tags are computed
        // from dependency directions, so this generic panel must not repeat them.
        if ("Requirement".equals(type)) return;
        List<Map<String, String>> tags = new ArrayList<>();
        if (metadata.containsKey("mdElementTags"))
            for (JsonNode tag : mapper.readTree(metadata.get("mdElementTags"))) {
                Map<String, String> row = new LinkedHashMap<>(Map.of("stereotype", tag.path("stereotype").asText(),
                    "name", tag.path("name").asText(), "value", tag.path("value").asText(),
                    "propertyId", tag.path("propertyId").asText()));
                // Preserve the resolved reference id(s) added when the tag was first read; dropping
                // them here would make the field silently disappear on any second pass.
                if (!tag.path("referenceId").asText().isEmpty()) row.put("referenceId", tag.path("referenceId").asText());
                if (!tag.path("referenceIds").asText().isEmpty()) row.put("referenceIds", tag.path("referenceIds").asText());
                tags.add(row);
            }
        tags.addAll(classStereotypeTags(node, type, tagIds, definitions));
        tags.sort(java.util.Comparator.comparing((Map<String, String> tag) -> tag.get("name").toLowerCase(java.util.Locale.ROOT))
            .thenComparing(tag -> tag.get("stereotype")));
        if (!tags.isEmpty()) metadata.put("mdElementTags", mapper.writeValueAsString(tags));
    }

    /**
     * Element-valued stereotype tags serialize as element ids, which are never display text.
     * Returns the referenced name (or a literal's value), the untouched raw value when it is not a
     * reference, and null when a referenced element cannot be resolved.
     */
    private static String referenceDisplay(String raw, Map<String, Element> definitions) {
        if (raw == null || raw.isBlank()) return raw;
        List<String> tokens = new ArrayList<>();
        boolean reference = false;
        for (String token : raw.strip().split("\\s+")) {
            if (token.startsWith("_") || token.matches("[0-9a-f]{8}-[0-9a-f]{4}-.*")) reference = true;
            tokens.add(token);
        }
        if (!reference) return raw;
        StringBuilder names = new StringBuilder();
        for (String id : tokens) {
            Element target = definitions.get(id);
            String name = target == null ? "" : target.getAttribute("name");
            if (name.isEmpty() && target != null) name = commentReferenceBody(target);
            if (name.isEmpty() && target != null) name = target.getAttribute("value");
            if (name.isEmpty()) return null;
            if (names.length() > 0) names.append(", ");
            names.append(name);
        }
        return names.toString();
    }

    /** Native representative-text cap for a referenced Comment's body: 50 chars plus an ellipsis. */
    private static final int COMMENT_REFERENCE_TEXT_LIMIT = 50;

    /**
     * Native builds a referenced Comment's displayed body through
     * ModelTextCreator.getRepText -> RepTextBuilder.getResult -> TextBuilder.compress(50): the
     * spacecraft model renders 52- and 57-char concern bodies both as exactly the first 50 chars
     * plus "...", regardless of pixel width. Only the body fallback is capped; element names and
     * literal values keep their full text.
     */
    private static String commentReferenceBody(Element target) {
        if (!"uml:Comment".equals(attribute(target, "type"))) return "";
        String body = target.getAttribute("body");
        return body.length() > COMMENT_REFERENCE_TEXT_LIMIT
            ? body.substring(0, COMMENT_REFERENCE_TEXT_LIMIT) + "..." : body;
    }

    private static double[] sourceBounds(Element view) {
        try { return java.util.Arrays.stream(text(view, "geometry").split(",")).map(String::strip).mapToDouble(Double::parseDouble).toArray(); }
        catch (RuntimeException invalid) { return new double[0]; }
    }

    /**
     * The cells that can belong to a header are the SwimlaneCell views inside the nearest
     * enclosing Swimlane symbol. Header symbols nested in a top header own only further headers,
     * so looking at the header's own children misses the nested columns entirely.
     */
    private static List<Element> swimlaneCellDomain(Element header, Element scope) {
        for (Node parent = header.getParentNode(); parent instanceof Element node && parent != scope; parent = parent.getParentNode())
            if ("Swimlane".equals(node.getAttribute("elementClass"))) return descendants(node, "mdElement");
        // A symbol without a Swimlane wrapper still shares its parent's owned views with its cells.
        for (Node parent = header.getParentNode(); parent instanceof Element node && parent != scope; parent = parent.getParentNode())
            if (!children(node, "mdElement").isEmpty()) return descendants(node, "mdElement");
        return List.of();
    }

    private static List<Element> descendants(Element owner, String name) {
        List<Element> result = new ArrayList<>();
        var found = owner.getElementsByTagName(name);
        for (int i = 0; i < found.getLength(); i++) result.add((Element) found.item(i));
        return result;
    }

    /** Decodes a parser-provided hex byte stream; an unusable token discards the whole stream. */
    private static byte[] hexBytes(String hex) {
        String[] tokens = hex.strip().split("\\s+");
        if (tokens.length == 0 || tokens.length > 1024 * 1024) return new byte[0];
        byte[] bytes = new byte[tokens.length];
        for (int i = 0; i < tokens.length; i++) {
            if (!tokens[i].matches("[0-9a-fA-F]{1,2}")) return new byte[0];
            bytes[i] = (byte) Integer.parseInt(tokens[i], 16);
        }
        return bytes;
    }

    private static final Set<String> FRAME_SWITCH_KEYS = Set.of(
        "SHOW_DIAGRAM_TYPE", "SHOW_ABBREVIATED_DIAGRAM_TYPE", "SHOW_CONTEXT_NAME",
        "SHOW_CONTEXT_TYPE", "SHOW_DIAGRAM_NAME");

    /**
     * Reads the DIAGRAM_FRAME BooleanProperty group out of each diagram representation's
     * diagramProperties stream. The stream mixes readable XML tags with binary serialization
     * tokens, so only declaration, group and readable value are scanned; an explicitly declared
     * switch with no readable value is off, while a switch never declared is left to the default.
     */
    private static Map<String, Map<String, Boolean>> diagramFrameSwitches(JsonNode model) {
        Map<String, Map<String, Boolean>> result = new HashMap<>();
        if (!model.path("views").isArray()) return result;
        for (JsonNode view : model.path("views")) {
            String hex = view.path("style").path("diagramProperties").asText("");
            String diagramId = view.path("diagramId").asText("");
            if (hex.isBlank() || diagramId.isBlank()) continue;
            byte[] bytes = hexBytes(hex);
            if (bytes.length == 0) continue;
            Map<String, Boolean> flags = frameFlags(new String(bytes, java.nio.charset.StandardCharsets.ISO_8859_1));
            if (!flags.isEmpty()) result.computeIfAbsent(diagramId, k -> new HashMap<>()).putAll(flags);
        }
        return result;
    }

    private static Map<String, Boolean> frameFlags(String raw) {
        Map<String, Boolean> flags = new HashMap<>();
        String id = "", group = "";
        boolean inProperty = false;
        int i = 0;
        while (i < raw.length()) {
            int open = raw.indexOf('<', i);
            if (open < 0) break;
            int close = raw.indexOf('>', open);
            if (close < 0 || close - open > 4096) break;
            String tag = raw.substring(open, close + 1);
            String lower = tag.toLowerCase(java.util.Locale.ROOT);
            if (lower.startsWith("<mdelement elementclass='booleanproperty'")
                || lower.startsWith("<mdelement elementclass=\"booleanproperty\"")) {
                id = ""; group = ""; inProperty = true;
            } else if (tag.startsWith("</mdElement")) {
                if (inProperty && "DIAGRAM_FRAME".equals(group) && FRAME_SWITCH_KEYS.contains(id))
                    flags.putIfAbsent(id, false);
                inProperty = false;
            } else if (inProperty && tag.startsWith("<propertyID")) {
                id = tagText(raw, close + 1, "propertyID");
            } else if (inProperty && tag.startsWith("<propertyGroup")) {
                group = tagText(raw, close + 1, "propertyGroup");
            } else if (inProperty && lower.startsWith("<value")) {
                String value = switchAttribute(tag, "xmi:value");
                if (value.isEmpty()) value = switchAttribute(tag, "value");
                if (!value.isEmpty() && "DIAGRAM_FRAME".equals(group) && FRAME_SWITCH_KEYS.contains(id))
                    flags.put(id, "true".equalsIgnoreCase(value.strip()));
            }
            i = close + 1;
        }
        return flags;
    }

    private static String tagText(String raw, int from, String name) {
        int end = raw.indexOf("</" + name + ">", from);
        if (end < 0 || end - from > 4096) return "";
        return raw.substring(from, end).strip();
    }

    private static String switchAttribute(String tag, String name) {
        for (String quote : List.of("'", "\"")) {
            String key = name + "=" + quote;
            int start = tag.indexOf(key);
            if (start < 0) continue;
            int from = start + key.length(), end = tag.indexOf(quote, from);
            if (end > from) return tag.substring(from, end);
        }
        return "";
    }

    /** Frame-local declaration wins; then the diagram-level DIAGRAM_FRAME switch; then native default on. */
    private static boolean frameSwitch(String local, Boolean diagram) {
        if ("true".equals(local) || "false".equals(local)) return Boolean.parseBoolean(local);
        return diagram == null || diagram;
    }

    private static String sourceImage(Element image) {
        String hex = text(image, "image").strip();
        if (hex.isEmpty() || hex.length() > 32 * 1024 * 1024) return "";
        String[] tokens = hex.split("\\s+");
        if (tokens.length > 8 * 1024 * 1024) return "";
        byte[] bytes = new byte[tokens.length];
        for (int i = 0; i < tokens.length; i++) {
            if (!tokens[i].matches("[0-9a-fA-F]{1,2}")) return "";
            bytes[i] = (byte) Integer.parseInt(tokens[i], 16);
        }
        String mime;
        if (bytes.length >= 8 && java.util.Arrays.equals(java.util.Arrays.copyOf(bytes, 8),
            new byte[]{(byte) 0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10})) mime = "image/png";
        else if (bytes.length >= 3 && bytes[0] == (byte) 0xff && bytes[1] == (byte) 0xd8 && bytes[2] == (byte) 0xff) mime = "image/jpeg";
        else if (bytes.length >= 6 && new String(bytes, 0, 6, java.nio.charset.StandardCharsets.US_ASCII).matches("GIF8[79]a")) mime = "image/gif";
        else return "";
        return "data:" + mime + ";base64," + Base64.getEncoder().encodeToString(bytes);
    }

    private static String selfTransitionSide(Element loop) {
        double[] b = sourceBounds(loop);
        if (b.length != 4 || java.util.Arrays.stream(b).anyMatch(n -> !Double.isFinite(n)) || b[2] <= 0 || b[3] <= 0) return "";
        for (Node parent = loop.getParentNode(); parent instanceof Element owner; parent = parent.getParentNode()) {
            if (!"mdElement".equals(owner.getTagName())) continue;
            double[] host = sourceBounds(owner);
            if (host.length != 4) continue;
            // The open side is fixed by the source host boundary, without guessing the enum's orientation.
            if (b[0] >= host[0] && b[0]+b[2] <= host[0]+host[2]) {
                if (Math.abs(b[1]+b[3]-host[1]) < 0.1) return "0";
                if (Math.abs(b[1]-host[1]-host[3]) < 0.1) return "2";
            }
            if (b[1] >= host[1] && b[1]+b[3] <= host[1]+host[3]) {
                if (Math.abs(b[0]-host[0]-host[2]) < 0.1) return "1";
                if (Math.abs(b[0]+b[2]-host[0]) < 0.1) return "3";
            }
        }
        return "";
    }

    private static void readDerivedNotation(Element root, Map<String, Element> semantics,
            Map<String, Map<String, String>> labels, Map<String, String> tagIds, ObjectMapper mapper) {
        Map<String, List<Map<String, String>>> allocations = new LinkedHashMap<>(), reverseAllocations = new LinkedHashMap<>(),
            refinements = new LinkedHashMap<>(), satisfactions = new LinkedHashMap<>();
        Map<String, String> kinds = new HashMap<>();
        Map<String, List<Map<String, String>>> relations = new LinkedHashMap<>();
        Set<String> requirements = new HashSet<>();
        var nodes = root.getElementsByTagName("*");
        for (int i = 0; i < nodes.getLength(); i++) {
            Element applied = (Element) nodes.item(i);
            if (insideFilePart(applied)) continue;
            for (int j = 0; j < applied.getAttributes().getLength(); j++) {
                Node base = applied.getAttributes().item(j);
                if (base.getNodeName().startsWith("base_") && applied.getLocalName() != null)
                    kinds.put(base.getNodeValue(), applied.getLocalName());
            }
            if ("Requirement".equals(applied.getLocalName()) && !attribute(applied, "base_Class").isEmpty())
                requirements.add(attribute(applied, "base_Class"));
        }
        for (int i = 0; i < nodes.getLength(); i++) {
            Element stereotype = (Element) nodes.item(i);
            String type = stereotype.getLocalName();
            if (insideFilePart(stereotype) || !List.of("Allocate", "Refine", "Satisfy", "DeriveReqt").contains(type == null ? "" : type)) continue;
            String base = stereotype.getAttribute("base_Abstraction");
            if (base.isEmpty()) base = stereotype.getAttribute("base_Dependency");
            Element allocation = semantics.get(base);
            if (allocation == null) continue;
            for (String client : semanticReferences(allocation, "client")) for (String supplier : semanticReferences(allocation, "supplier")) {
                if ("Allocate".equals(type)) {
                    addCallout(allocations, client, supplier, semantics, kinds, true);
                    addCallout(reverseAllocations, supplier, client, semantics, kinds, false);
                } else if ("Refine".equals(type)) {
                    addCallout(refinements, supplier, client, semantics, kinds, false);
                    addRequirementRelation(relations, requirements, supplier, "RefinedBy", client, semantics, tagIds);
                } else if ("Satisfy".equals(type)) {
                    addCallout(satisfactions, client, supplier, semantics, kinds, false);
                    addRequirementRelation(relations, requirements, supplier, "SatisfiedBy", client, semantics, tagIds);
                } else {
                    // DeriveReqt runs from the derived requirement (client) to its source (supplier).
                    addRequirementRelation(relations, requirements, client, "DerivedFrom", supplier, semantics, tagIds);
                    addRequirementRelation(relations, requirements, supplier, "Derived", client, semantics, tagIds);
                }
            }
        }
        relations.values().forEach(rows -> rows.sort(java.util.Comparator.comparing(row -> row.get("name"))));
        relations.forEach((id, rows) -> labels.computeIfAbsent(id, k -> new LinkedHashMap<>())
            .put("mdRequirementRelations", mapper.writeValueAsString(rows)));
        allocations.forEach((id, rows) -> labels.computeIfAbsent(id, k -> new LinkedHashMap<>()).put("mdAllocatedTo", mapper.writeValueAsString(rows)));
        reverseAllocations.forEach((id, rows) -> labels.computeIfAbsent(id, k -> new LinkedHashMap<>()).put("mdAllocatedFrom", mapper.writeValueAsString(rows)));
        refinements.forEach((id, rows) -> labels.computeIfAbsent(id, k -> new LinkedHashMap<>()).put("mdRefinedBy", mapper.writeValueAsString(rows)));
        satisfactions.forEach((id, rows) -> labels.computeIfAbsent(id, k -> new LinkedHashMap<>()).put("mdSatisfies", mapper.writeValueAsString(rows)));
        for (Map.Entry<String, Element> entry : semantics.entrySet()) {
            Map<String, List<Map<String, String>>> behaviors = new LinkedHashMap<>();
            for (Element behavior : children(entry.getValue(), "ownedBehavior"))
                addCallout(behaviors, entry.getKey(), attribute(behavior, "id"), semantics, kinds, false);
            if (behaviors.containsKey(entry.getKey())) labels.computeIfAbsent(entry.getKey(), k -> new LinkedHashMap<>())
                .put("mdOwnedBehavior", mapper.writeValueAsString(behaviors.get(entry.getKey())));
        }
        Map<String, List<Map<String, Object>>> flows = new LinkedHashMap<>();
        for (Element flow : semantics.values()) {
            if (!"uml:InformationFlow".equals(attribute(flow, "type"))) continue;
            for (String connector : semanticReferences(flow, "realizingConnector"))
                for (String source : semanticReferences(flow, "informationSource")) for (String target : semanticReferences(flow, "informationTarget"))
                    flows.computeIfAbsent(connector, k -> new ArrayList<>()).add(Map.of("source", source, "target", target, "conveyed", semanticReferences(flow, "conveyed")));
        }
        flows.forEach((id, rows) -> labels.computeIfAbsent(id, k -> new LinkedHashMap<>()).put("mdConnectorFlows", mapper.writeValueAsString(rows)));
    }

    /**
     * The SysML ItemFlow stereotype application carries each information flow's item property,
     * keyed by flow id. The property's document position is the order MagicDraw lists conveyed
     * items in when it repaints a connector end label.
     */
    private static Map<String, String> flowItemProperties(Map<String, Element> semantics) {
        Map<String, String> itemProperties = new HashMap<>();
        for (Element applied : semantics.values())
            if ("ItemFlow".equals(applied.getLocalName()) && !attribute(applied, "base_InformationFlow").isEmpty())
                itemProperties.put(attribute(applied, "base_InformationFlow"), attribute(applied, "itemProperty"));
        return itemProperties;
    }

    /**
     * One Requirement relation row, resolved by the real client/supplier direction of the dependency.
     * The property id comes from the project's own tag registry so the viewer can honour hidden tags.
     */
    private static void addRequirementRelation(Map<String, List<Map<String, String>>> result, Set<String> requirements,
            String subject, String tag, String related, Map<String, Element> semantics, Map<String, String> tagIds) {
        if (subject == null || !requirements.contains(subject)) return;
        Element target = semantics.get(related);
        if (target == null || target.getAttribute("name").isBlank()) return;
        Map<String, String> row = new LinkedHashMap<>();
        row.put("name", tag);
        row.put("value", target.getAttribute("name"));
        row.put("propertyId", tagIds.getOrDefault("Requirement:" + tag, ""));
        List<Map<String, String>> rows = result.computeIfAbsent(subject, k -> new ArrayList<>());
        if (!rows.contains(row)) rows.add(row);
    }

    private static void addCallout(Map<String, List<Map<String, String>>> result, String subject, String id,
            Map<String, Element> semantics, Map<String, String> kinds, boolean qualifyPart) {
        Element target = semantics.get(id);
        if (target == null) return;
        String meta = sourceMetaClass(target).replaceFirst("^uml:", "");
        String kind = kinds.getOrDefault(id, "Property".equals(meta) && "composite".equals(target.getAttribute("aggregation")) ? "part" : meta);
        if (!kind.isEmpty()) kind = Character.toLowerCase(kind.charAt(0)) + kind.substring(1);
        if ("stateMachine".equals(kind)) kind = "statemachine";
        String ownerName = "";
        if (qualifyPart && "part".equals(kind) && target.getParentNode() instanceof Element owner)
            ownerName = owner.getAttribute("name");
        Map<String, String> row = Map.of("id", id, "name", target.getAttribute("name"), "owner", ownerName, "kind", kind);
        List<Map<String, String>> rows = result.computeIfAbsent(subject, k -> new ArrayList<>());
        if (!rows.contains(row)) rows.add(row);
    }

    private static List<String> semanticReferences(Element element, String key) {
        List<String> refs = new ArrayList<>();
        if (!element.getAttribute(key).isBlank()) refs.addAll(List.of(element.getAttribute(key).strip().split("\\s+")));
        for (Element ref : children(element, key)) {
            String id = attribute(ref, "idref");
            if (id.isEmpty()) { String href = attribute(ref, "href"); id = href.substring(href.lastIndexOf('#') + 1); }
            if (!id.isBlank() && !refs.contains(id)) refs.add(id);
        }
        return refs;
    }

    private static String sourceMetaClass(Element element) {
        for (int i=0; i<element.getAttributes().getLength(); i++) {
            Node attribute=element.getAttributes().item(i);
            if ("type".equals(attribute.getLocalName()) && attribute.getNamespaceURI()!=null) return attribute.getNodeValue();
        }
        return "";
    }

    /**
     * Ordered source members of a classifier's compartments. A member can be inherited from a
     * supertype, so it is absent from the classifier's semantic children; the parent symbol still
     * draws it. Group keys are the source compartment names, visibility follows the source flags,
     * and inherited is true only when the semantic owner is a different classifier.
     */
    private static Map<String, List<Map<String, Object>>> compartmentMembers(Element classifierView,
            Element classifier, Map<String, Element> semantics, Map<String, PropertyCompartments> propertyCompartments,
            Map<String, Map<String, String>> sourceLabels, Element scope, Map<String, String> properties,
            Map<String, Element> managers, Map<String, Map<String, String>> cache, ObjectMapper mapper) {
        String classifierId = classifier == null ? "" : attribute(classifier, "id");
        Map<String, List<Map<String, Object>>> result = new LinkedHashMap<>();
        List<Element> groups = new ArrayList<>();
        for (Element owned : children(classifierView, "mdOwnedViews"))
            for (Element child : childElements(owned)) if (isCompartmentGroup(child)) groups.add(child);
        for (Element child : childElements(classifierView)) if (isCompartmentGroup(child)) groups.add(child);
        for (Element group : groups) {
            List<Map<String, Object>> rows = new ArrayList<>();
            for (Element member : children(group, "mdElement")) {
                String id = attribute(member, "id");
                if (id.isEmpty()) continue;
                String elementId = semanticReference(member, "elementID");
                Element feature = semantics.get(elementId);
                boolean inherited = false;
                if (feature != null && !classifierId.isBlank() && feature.getParentNode() instanceof Element owner)
                    inherited = !classifierId.equals(attribute(owner, "id"));
                Map<String, Object> row = new LinkedHashMap<>();
                row.put("id", id);
                if (!elementId.isBlank()) row.put("elementId", elementId);
                row.put("kind", member.getAttribute("elementClass"));
                row.put("inherited", inherited);
                if (inherited) row.put("inheritedSign", !"false".equals(chainDeclared(classifierView, "SHOW_INHERITED_SIGN", managers))
                    && !"false".equals(chainDeclared(classifierView, "SHOW_ATTRIBUTES_INHERITED_SIGN", managers)));
                row.put("visible", sourceVisible(member, scope));
                String bounds = text(member, "geometry");
                if (!bounds.isEmpty()) row.put("bounds", bounds);
                if (feature != null) {
                    Map<String, Object> notation = compartmentNotation(feature,
                        sourceLabels.getOrDefault(elementId, Map.of()), semantics, sourceLabels, mapper);
                    if (!notation.isEmpty()) row.put("notation", notation);
                }
                rows.add(row);
            }
            if (!rows.isEmpty()) result.put(compartmentKey(group), rows);
        }
        if (result.isEmpty() && classifier != null)
            return inheritedCompartmentMembers(classifierView, classifier, semantics, propertyCompartments,
                sourceLabels, managers, mapper);
        return result;
    }

    /**
     * Non-explicit compartments: the source class symbol has no member list, so MagicDraw derives
     * rows from the classifier's real generalization chain. Only groups with at least one inherited
     * member are returned, and the list is complete (inherited first, then local) so the viewer does
     * not have to merge two sources. Source {@code <compartment>} values list hidden members;
     * remove those ids while preserving chain order. The sign follows SHOW_INHERITED_SIGN.
     */
    private static Map<String, List<Map<String, Object>>> inheritedCompartmentMembers(Element classifierView,
            Element classifier, Map<String, Element> semantics, Map<String, PropertyCompartments> propertyCompartments,
            Map<String, Map<String, String>> sourceLabels, Map<String, Element> managers, ObjectMapper mapper) {
        if (suppressesValues(classifierView) || !showsInherited(classifierView)) return Map.of();
        boolean inheritedSign = !"false".equals(chainDeclared(classifierView, "SHOW_INHERITED_SIGN", managers))
            && !"false".equals(chainDeclared(classifierView, "SHOW_ATTRIBUTES_INHERITED_SIGN", managers));
        String classifierId = attribute(classifier, "id");
        List<Element> owners = new ArrayList<>();
        Set<String> visited = new HashSet<>();
        visited.add(classifierId);
        collectAncestors(classifier, semantics, owners, visited);
        owners.add(classifier);
        Set<String> redefined = redefinedIds(owners, semantics);
        Map<String, List<Map<String, Object>>> groups = new LinkedHashMap<>();
        for (Element owner : owners) {
            String ownerId = attribute(owner, "id");
            boolean inherited = !classifierId.equals(ownerId);
            // Only the values compartment has direct native evidence for implicit inheritance
            // (parts/references/operations use explicit source compartment lists). Adding the
            // other groups from semantics would draw compartments the diagram has hidden.
            PropertyCompartments classified = propertyCompartments.get(ownerId);
            if (classified != null)
                groupedRows(groups, "values", classified.values(), owner, inherited, inheritedSign,
                    semantics, sourceLabels, redefined, new HashSet<>(), mapper);
        }
        Map<String, Set<String>> hidden = sourceHiddenMembers(classifierView);
        Map<String, List<Map<String, Object>>> result = new LinkedHashMap<>();
        for (Map.Entry<String, List<Map<String, Object>>> entry : groups.entrySet()) {
            List<Map<String, Object>> rows = entry.getValue();
            boolean hasInherited = rows.stream().anyMatch(row -> Boolean.TRUE.equals(row.get("inherited")));
            if (!hasInherited) continue;
            Set<String> hiddenIds = hidden.get(entry.getKey());
            if (hiddenIds != null) rows.removeIf(row -> hiddenIds.contains(String.valueOf(row.get("elementId"))));
            if (!rows.isEmpty()) result.put(entry.getKey(), rows);
        }
        return result;
    }

    private static void groupedRows(Map<String, List<Map<String, Object>>> groups, String key, List<String> ids,
            Element owner, boolean inherited, boolean inheritedSign, Map<String, Element> semantics,
            Map<String, Map<String, String>> sourceLabels, Set<String> redefined, Set<String> seen, ObjectMapper mapper) {
        for (String id : ids) {
            if (id.isBlank() || redefined.contains(id) || !seen.add(id)) continue;
            Element feature = semantics.get(id);
            if (feature == null) continue;
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("elementId", id);
            row.put("kind", "Operation".equals(feature.getLocalName()) ? "Operation" : "Attribute");
            row.put("inherited", inherited);
            if (inherited) row.put("inheritedSign", inheritedSign);
            row.put("visible", true);
            Map<String, Object> notation = compartmentNotation(feature,
                sourceLabels.getOrDefault(id, Map.of()), semantics, sourceLabels, mapper);
            if (!notation.isEmpty()) row.put("notation", notation);
            groups.computeIfAbsent(key, ignored -> new ArrayList<>()).add(row);
        }
    }

    private static void collectAncestors(Element classifier, Map<String, Element> semantics, List<Element> owners, Set<String> visited) {
        for (Element generalization : children(classifier, "generalization")) {
            String parentId = attribute(generalization, "general");
            if (parentId.isBlank()) for (Element general : children(generalization, "general")) parentId = attribute(general, "idref");
            Element parent = semantics.get(parentId);
            if (parent == null || !visited.add(parentId)) continue;
            collectAncestors(parent, semantics, owners, visited);
            owners.add(parent);
        }
    }

    private static Set<String> redefinedIds(List<Element> owners, Map<String, Element> semantics) {
        Set<String> ids = new HashSet<>();
        for (Element owner : owners) for (Element feature : childElements(owner)) {
            String type = feature.getLocalName();
            if (!"ownedAttribute".equals(type) && !"ownedOperation".equals(type)) continue;
            for (String id : attribute(feature, "redefinedProperty").split("\\s+")) if (!id.isBlank()) ids.add(id);
            for (Element pointer : children(feature, "redefinedProperty")) {
                String id = attribute(pointer, "idref");
                if (!id.isBlank()) ids.add(id);
            }
        }
        return ids;
    }

    /** Source compartment hidden-member lists, keyed by display compartment name. */
    private static Map<String, Set<String>> sourceHiddenMembers(Element classifierView) {
        Map<String, Set<String>> order = new LinkedHashMap<>();
        for (Element compartment : children(classifierView, "compartment")) {
            String id = compartment.getAttribute("compartmentID");
            String value = attribute(compartment, "value");
            if (id.isBlank() || value.isBlank()) continue;
            String key = switch (id) {
                case "COMPARTMENT_ID_VALUES" -> "values";
                case "COMPARTMENT_ID_REFERENCES" -> "references";
                case "COMPARTMENT_ID_PARTS" -> "parts";
                case "COMPARTMENT_ID_CONSTRAINTS" -> "constraints";
                case "COMPARTMENT_ID_PORTS" -> "ports";
                case "COMPARTMENT_ID_PROXYPORTS" -> "proxyPorts";
                case "COMPARTMENT_ID_FULLPORTS" -> "fullPorts";
                default -> id.toLowerCase(java.util.Locale.ROOT).replace("compartment_id_", "").replace('_', ' ');
            };
            Set<String> ids = new HashSet<>();
            for (String member : value.split("[\\s^]+")) if (!member.isBlank()) ids.add(member);
            if (!ids.isEmpty()) order.put(key, ids);
        }
        return order;
    }

    private static Map<String, Object> compartmentNotation(Element feature, Map<String, String> labels,
            Map<String, Element> semantics, Map<String, Map<String, String>> sourceLabels, ObjectMapper mapper) {
        Map<String, Object> row = new LinkedHashMap<>();
        String notation = labels.get("mdAttributeNotation");
        if (notation != null) try {
            for (var field : mapper.readTree(notation).properties()) row.put(field.getKey(), field.getValue().asText());
        } catch (RuntimeException malformed) { /* Keep the other source notation. */ }
        String direction = labels.get("mdFeatureDirection");
        if (direction != null) row.put("direction", direction);
        String keyword = propertyKeyword(labels, mapper);
        if (keyword != null) row.put("keyword", keyword);
        if (labels.containsKey("mdElementTags")) for (JsonNode tag : mapper.readTree(labels.get("mdElementTags"))) {
            if (!row.containsKey("tag")) {
                row.put("tag", tag.path("name").asText());
                row.put("value", tag.path("value").asText());
            }
            break;
        }
        String multiplicity = displayMultiplicity(feature, semantics);
        if (!multiplicity.isEmpty()) row.put("multiplicity", multiplicity);
        List<Map<String, String>> typeTags = valueTypeTags(feature, semanticTypeName(feature), sourceLabels, mapper);
        if (!typeTags.isEmpty()) {
            row.put("tags", typeTags);
            if (!row.containsKey("tag")) {
                row.put("tag", typeTags.get(0).get("name"));
                row.put("value", typeTags.get(0).get("value"));
            }
        }
        List<String> redefined = redefinedNames(feature, semantics);
        if (!redefined.isEmpty()) row.put("redefines", String.join(", ", redefined));
        String defaultText = defaultValue(feature, semantics, mapper);
        if (defaultText != null) {
            row.put("hasDefault", true);
            row.put("defaultValue", defaultText);
        }
        return row;
    }

    /**
     * ValueType tags that MagicDraw prints after an attribute row. Inline ValueTypes carry
     * mdValueTypeTags in sourceLabels; an external quantity type (ISO-80000) stores the unit in
     * its displayed type name ("mass[kilogram]"), which is the same source notation.
     */
    private static List<Map<String, String>> valueTypeTags(Element property, String typeName,
            Map<String, Map<String, String>> sourceLabels, ObjectMapper mapper) {
        List<Map<String, String>> tags = new ArrayList<>();
        String typeId = semanticReference(property, "type");
        if (typeId.isBlank()) for (Element type : children(property, "type")) {
            if (!typeId.isBlank()) break;
            typeId = attribute(type, "idref");
            if (typeId.isBlank()) {
                String href = type.getAttribute("href");
                if (!href.isEmpty()) typeId = href.substring(href.lastIndexOf('#') + 1);
            }
        }
        Map<String, String> typeLabels = sourceLabels == null ? Map.of() : sourceLabels.getOrDefault(typeId, Map.of());
        String raw = typeLabels.get("mdValueTypeTags");
        if (raw != null && !raw.isBlank()) try {
            for (JsonNode tag : mapper.readTree(raw)) {
                String name = tag.path("name").asText(), value = tag.path("value").asText();
                if (!name.isBlank() && !value.isBlank()) tags.add(Map.of("name", name, "value", value));
            }
        } catch (RuntimeException malformed) { /* Fall back to the displayed type suffix. */ }
        if (tags.isEmpty() && typeName != null && typeName.matches("(?s).*\\[[^\\]]+\\]\\s*$")
            && typeLabels.getOrDefault("mdSourceStereotypes", "").contains("ValueType")) {
            String unit = typeName.substring(typeName.lastIndexOf('[') + 1, typeName.lastIndexOf(']')).strip();
            if (!unit.isEmpty()) tags.add(Map.of("name", "unit", "value", unit));
        }
        return tags;
    }

    private static List<String> redefinedNames(Element property, Map<String, Element> semantics) {
        List<String> redefined = new ArrayList<>();
        for (String id : attribute(property, "redefinedProperty").strip().split("\\s+")) {
            Element target = semantics.get(id);
            if (target != null && !target.getAttribute("name").isBlank()) redefined.add(target.getAttribute("name"));
        }
        for (Element pointer : children(property, "redefinedProperty")) {
            Element target = semantics.get(attribute(pointer, "idref"));
            String name = target == null ? "" : target.getAttribute("name");
            if (!name.isBlank() && !redefined.contains(name)) redefined.add(name);
        }
        return redefined;
    }

    private static boolean isCompartmentGroup(Element element) {
        String elementClass = element.getAttribute("elementClass");
        if (elementClass.endsWith("_compartmentChildren")) return true;
        String name = element.getLocalName() == null ? element.getNodeName() : element.getLocalName();
        return name != null && name.endsWith("_compartmentChildren");
    }

    private static String compartmentKey(Element group) {
        String name = group.getAttribute("elementClass");
        if (!name.endsWith("_compartmentChildren")) {
            String nodeName = group.getLocalName() == null ? group.getNodeName() : group.getLocalName();
            name = nodeName == null ? "" : nodeName;
        }
        String key = name;
        int suffix = key.indexOf("_compartmentChildren");
        if (suffix >= 0) key = key.substring(0, suffix);
        return switch (key) {
            case "COMPARTMENT_ID_VALUES" -> "values";
            case "COMPARTMENT_ID_REFERENCES" -> "references";
            case "COMPARTMENT_ID_PARTS" -> "parts";
            case "COMPARTMENT_ID_PORTS" -> "ports";
            case "COMPARTMENT_ID_PROXYPORTS" -> "proxyPorts";
            case "COMPARTMENT_ID_FULLPORTS" -> "fullPorts";
            case "COMPARTMENT_ID_CONSTRAINTS" -> "constraints";
            case "COMPARTMENT_ID_PARAMETERS" -> "parameters";
            case "COMPARTMENT_ID_FLOWPROPERTIES" -> "flowProperties";
            case "ATTRIBUTES" -> "attributes";
            case "OPERATIONS" -> "operations";
            case "RECEPTIONS" -> "receptions";
            default -> key.toLowerCase(java.util.Locale.ROOT).replace("compartment_id_", "").replace('_', ' ');
        };
    }

    private static boolean hasExplicitEmptyConstraint(Element type) {
        if (type == null) return false;
        for (Element rule : children(type, "ownedRule")) {
            boolean specified = false, hasBody = false;
            for (Element specification : children(rule, "specification")) {
                specified = true;
                for (Element body : children(specification, "body"))
                    if (!body.getTextContent().strip().isEmpty()) hasBody = true;
            }
            if (specified && !hasBody) return true;
        }
        return false;
    }

    private static boolean isInheritedPart(Element view, Element property, Map<String, Element> semantics) {
        if (property == null || !(property.getParentNode() instanceof Element owner)) return false;
        String ownerId = attribute(owner, "id");
        if (ownerId.isEmpty()) return false;
        for (Node ancestor = view.getParentNode(); ancestor instanceof Element node; ancestor = node.getParentNode()) {
            String nodeName = node.getLocalName() == null ? node.getNodeName() : node.getLocalName();
            if (!"mdElement".equals(nodeName)) continue;
            String kind = node.getAttribute("elementClass");
            String ref = semanticReference(node, "elementID");
            String classifierId = "";
            if (List.of("Class", "Interface", "DataType", "Component").contains(kind)) classifierId = ref;
            else if ("Part".equals(kind)) {
                Element containing = semantics.get(ref);
                if (containing != null) classifierId = semanticReference(containing, "type");
            }
            if (classifierId.isEmpty()) continue;
            if (classifierId.equals(ownerId)) return false;
            return inheritsFrom(classifierId, ownerId, semantics, new HashSet<>());
        }
        return false;
    }

    private static boolean inheritsFrom(String classifierId, String ancestorId, Map<String, Element> semantics, Set<String> seen) {
        if (classifierId.equals(ancestorId)) return true;
        if (!seen.add(classifierId)) return false;
        Element classifier = semantics.get(classifierId);
        if (classifier == null) return false;
        for (Element generalization : children(classifier, "generalization")) {
            String parentId = attribute(generalization, "general");
            if (parentId.isEmpty()) for (Element general : children(generalization, "general")) parentId = attribute(general, "idref");
            if (!parentId.isEmpty() && inheritsFrom(parentId, ancestorId, semantics, seen)) return true;
        }
        return false;
    }

    /**
     * The name label MagicDraw recomputes for a port: the port name, plus the type with the
     * conjugation mark unless SHOW_TYPE is off. Null keeps the saved text, which happens when
     * the port declares a type whose element is not in the delivered project (library hrefs).
     */
    private static String portLabelText(Element port, Map<String, Element> allSemantics, Map<String, String> properties) {
        if (port == null) return null;
        String name = port.getAttribute("name");
        if ("false".equals(properties.get("SHOW_TYPE"))) return name;
        String typeId = semanticReference(port, "type");
        if (typeId.isEmpty()) return name;
        Element type = allSemantics.get(typeId);
        if (type == null || type.getAttribute("name").isEmpty()) return null;
        return name + " : " + ("true".equals(port.getAttribute("isConjugated")) ? "~" : "") + type.getAttribute("name");
    }

    /**
     * Rewrites the text of the label TextBox referenced from the view (nameID, roleNameID,
     * linkConveyedAID/BID). Labels are geometry-plus-cache: MagicDraw repaints the recomputed
     * ones, so a missing reference or an unresolvable derivation keeps the saved text.
     */
    private static void patchNameLabel(Element view, String labelId, String value) {
        if (labelId == null || labelId.isEmpty() || value == null) return;
        for (Element owned : children(view, "mdOwnedViews")) for (Element label : children(owned, "mdElement")) {
            if (!labelId.equals(attribute(label, "id"))) continue;
            for (Element text : children(label, "text")) text.setTextContent(value);
            return;
        }
    }

    /**
     * A connector end's conveyed label is recomputed from the item flows realizing the
     * connector. Only a fully resolved end is patched: a flow whose item property or conveyed
     * element cannot be named here may still print text from the wider project, and the saved
     * TextBox is then the only honest source.
     */
    private static void patchConveyedLabels(Element view, Element connector, Map<String, String> flowItemProperties,
            Map<String, Element> semantics, Map<String, Element> sourceViews, Element scope,
            Map<String, String> properties) {
        if (connector == null) return;
        try {
            for (String side : List.of("A", "B")) {
                Element label = sourceViews.get(semanticReference(view, "linkConveyed" + side + "ID"));
                if (label == null || !sourceVisible(label, scope) || "false".equals(properties.get("SHOW_CONVEYED_" + side))) continue;
                Element endView = sourceViews.get(semanticReference(view, "connectorEnd" + side + "ID"));
                Element end = endView == null ? null : semantics.get(semanticReference(endView, "elementID"));
                // Without the per-end role the connector's whole flow list would be funneled into
                // both labels; an end that cannot be resolved keeps its saved text instead.
                String endRole = end == null ? "" : semanticReference(end, "role");
                if (endRole.isBlank()) continue;
                List<Object[]> entries = new ArrayList<>();
                boolean complete = true;
                for (Element flow : semantics.values()) {
                    if (!"uml:InformationFlow".equals(attribute(flow, "type"))) continue;
                    if (!semanticReferences(flow, "realizingConnector").contains(attribute(connector, "id"))) continue;
                    if (!semanticReferences(flow, "informationTarget").contains(endRole)) continue;
                    String itemPropertyId = flowItemProperties.getOrDefault(attribute(flow, "id"), "");
                    Element itemProperty = itemPropertyId.isEmpty() ? null : semantics.get(itemPropertyId);
                    List<String> conveyed = semanticReferences(flow, "conveyed");
                    if (itemPropertyId.isEmpty() && conveyed.isEmpty()) { complete = false; break; }
                    // A declared item property the delivered project cannot resolve, or an
                    // unnamed one, may still print text from the wider project; the saved
                    // TextBox is then the only honest source.
                    if (itemProperty == null ? !itemPropertyId.isEmpty() : itemProperty.getAttribute("name").isEmpty()) { complete = false; break; }
                    for (String id : conveyed) {
                        Element conveyedElement = semantics.get(id);
                        if (conveyedElement == null || conveyedElement.getAttribute("name").isEmpty()) { complete = false; break; }
                        String text = conveyedElement.getAttribute("name");
                        if (itemProperty != null) text = itemProperty.getAttribute("name") + " : " + text;
                        // Order key: the item property's source position, else the flow's own.
                        entries.add(new Object[]{text, itemProperty != null ? itemProperty : flow});
                    }
                    if (!complete) break;
                }
                if (!complete || entries.isEmpty()) continue;
                entries.sort((left, right) -> {
                    Element a = (Element) left[1], b = (Element) right[1];
                    if (a == null || b == null || a == b) return 0;
                    return (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) != 0 ? -1 : 1;
                });
                StringBuilder text = new StringBuilder();
                for (Object[] entry : entries) {
                    if (text.length() > 0) text.append(",\n");
                    text.append((String) entry[0]);
                }
                patchNameLabel(view, semanticReference(view, "linkConveyed" + side + "ID"), text.toString());
            }
        } catch (Exception invalidPresentation) {
            // Presentation data stays optional: an unreadable flow list keeps the saved labels.
        }
    }

    private static List<Map<String, String>> sourceLabels(Element view) {
        List<Map<String, String>> result = new ArrayList<>();
        for (Element owned : children(view, "mdOwnedViews")) for (Element label : children(owned, "mdElement")) {
            String kind = label.getAttribute("elementClass");
            if (!"TextBox".equals(kind) && !"TextBoxWithIcon".equals(kind) && !"MessageSignature".equals(kind)
                && !"AssociationTextBox".equals(kind)) continue;
            boolean hidden = children(label, "visible").stream().anyMatch(flag ->
                "false".equals(attribute(flag, "value")) || "false".equals(flag.getTextContent().strip()));
            if (hidden) continue;
            String value = text(label, "text"), bounds = text(label, "geometry");
            String nameVisible = "false";
            for (Element flag : children(view, "nameVisible")) {
                String enabled = attribute(flag, "value");
                if (enabled.isEmpty()) enabled = flag.getTextContent().strip();
                if ("true".equals(enabled)) nameVisible = "true";
            }
            if ((!value.isEmpty() || "MessageSignature".equals(kind)) && !bounds.isEmpty()) {
                Map<String, String> row = new LinkedHashMap<>(Map.of("text", value, "bounds", bounds, "kind", kind, "nameVisible", nameVisible));
                for (String icon : List.of("Required", "Provided"))
                    if (attribute(label, "id").equals(semanticReference(view, "link" + icon + "PortLollipopID"))) row.put("interface", icon.toLowerCase(java.util.Locale.ROOT));
                result.add(row);
            }
        }
        return result;
    }

    /**
     * The direction a port's hidden tag label states. MagicDraw prints this label for a FlowPort,
     * but other profiles carry the same tag (MARTE's GCM FlowPort, for one) without drawing the
     * SysML chevron, so this value alone is not enough to justify a direction symbol.
     */
    private static String flowPortDirection(Element view) {
        for (Element owned : children(view, "mdOwnedViews")) for (Element label : children(owned, "mdElement")) {
            if (!"TextBox".equals(label.getAttribute("elementClass"))) continue;
            String value = text(label, "text").replaceAll("(?is)<[^>]*>", " ").replaceAll("(?i)&nbsp;", " ");
            var direction = java.util.regex.Pattern.compile("(?i)\\bdirection\\s*=\\s*(inout|in|out)\\b").matcher(value);
            if (direction.find()) return direction.group(1).toLowerCase(java.util.Locale.ROOT);
        }
        return "";
    }

    /**
     * The direction a port inherits from the flow properties of its type. Cameo draws a port's
     * direction chevron from the aggregated {@code FlowProperty} directions of the port's type,
     * across the type's generalization closure, with redefined members collapsing to their most
     * derived declaration (Cameo {@code getMembersWithoutRedefined}) so a redefining member is not
     * counted twice. {@code inout} wins and is unaffected by conjugation; a lone {@code in}/{@code out}
     * swaps when the port is conjugated. Returns null when the type declares no flow direction, so
     * ports with no such source data never get a guessed chevron.
     *
     * Only the verified {@code FlowProperty} path is aggregated here. DirectedFeature and owned
     * ProxyPort propagation remain unsupported until their display contracts are verified.
     */
    private static String portTypeDirection(String portId, Map<String, Element> semantics,
            Map<String, Map<String, String>> sourceLabels) {
        Element port = semantics.get(portId);
        if (port == null || !"uml:Port".equals(sourceMetaClass(port))) return null;
        Element type = semantics.get(semanticReference(port, "type"));
        if (type == null || !Set.of("uml:Class", "uml:Component").contains(sourceMetaClass(type))) return null;
        List<Element> owners = new ArrayList<>();
        owners.add(type);
        collectAncestors(type, semantics, owners, new HashSet<>(Set.of(attribute(type, "id"))));
        List<Element> members = new ArrayList<>();
        for (Element owner : owners) members.addAll(children(owner, "ownedAttribute"));
        // Members redefined by a more derived declaration collapse to the redefiner.
        Set<String> redefined = new HashSet<>();
        for (Element member : members) {
            for (String id : attribute(member, "redefinedProperty").strip().split("\\s+")) if (!id.isBlank()) redefined.add(id);
            for (Element pointer : children(member, "redefinedProperty")) {
                String id = attribute(pointer, "idref");
                if (!id.isBlank()) redefined.add(id);
            }
        }
        boolean in = false, out = false, inout = false;
        for (Element member : members) {
            String id = attribute(member, "id");
            if (id.isEmpty() || redefined.contains(id)) continue;
            String direction = sourceLabels.getOrDefault(id, Map.of()).get("mdSysmlFlowPropertyDirection");
            if (direction == null) continue;
            switch (direction) {
                case "inout" -> inout = true;
                case "in" -> in = true;
                case "out" -> out = true;
                default -> { }
            }
        }
        if (inout || (in && out)) return "inout";
        boolean conjugated = "true".equals(attribute(port, "isConjugated"));
        if (in) return conjugated ? "out" : "in";
        if (out) return conjugated ? "in" : "out";
        return null;
    }

    /**
     * Semantic port ids carrying the SysML FlowPort stereotype. A same-named stereotype from
     * another profile is a different notation and must not inherit the SysML direction chevron,
     * so eligibility follows the stereotype's profile namespace rather than its prefix or name.
     * Applications are scanned across the whole file because an .mdzip keeps them in its model
     * snapshot part, which is not where the diagram symbols live.
     */
    private static Set<String> sysmlFlowPortIds(Element root) {
        Set<String> ids = new HashSet<>();
        var nodes = root.getElementsByTagName("*");
        for (int i = 0; i < nodes.getLength(); i++) {
            Element applied = (Element) nodes.item(i);
            if (!"FlowPort".equals(applied.getLocalName())) continue;
            String namespace = applied.getNamespaceURI();
            if (namespace == null || !namespace.contains("/spec/SysML/")) continue;
            String base = attribute(applied, "base_Port");
            if (!base.isEmpty()) ids.add(base);
        }
        return ids;
    }

    private static String controlFlowStyle(Element edge, Map<String, Element> managers,
            Map<String, Map<String, String>> cache) {
        Map<String, String> diagramValues = new LinkedHashMap<>();
        // MagicDraw stores diagram-owned edges under DiagramFrame; its symbol style carries diagram defaults.
        for (Node node = edge.getParentNode(); node instanceof Element; node = node.getParentNode()) {
            Element frame = (Element) node;
            if (!"DiagramFrame".equals(frame.getAttribute("elementClass"))) continue;
            diagramValues.putAll(resolve(text(frame, "symbolStyleID"), managers, cache, new HashSet<>()));
            for (Element local : children(frame, "properties")) mergeDisplay(diagramValues, local, true);
            break;
        }
        Map<String, String> edgeValues = new LinkedHashMap<>(diagramValues);
        edgeValues.putAll(resolve(text(edge, "symbolStyleID"), managers, cache, new HashSet<>()));
        for (Element local : children(edge, "properties")) mergeDisplay(edgeValues, local, true);
        return edgeValues.get("SYSML_CONTROLFLOW_STYLE");
    }

    private static List<Map<String, String>> associationEnds(Element view, Element association, Map<String, Element> semantics,
            Map<String, Element> managers, Map<String, Map<String, String>> cache) {
        List<Map<String, String>> result = new ArrayList<>();
        Set<String> navigable = new HashSet<>();
        for (Element ref : children(association, "navigableOwnedEnd")) navigable.add(attribute(ref, "idref"));
        List<Element> roles = new ArrayList<>();
        for (Element owned : children(view, "mdOwnedViews")) for (Element role : children(owned, "mdElement"))
            if ("Role".equals(role.getAttribute("elementClass"))) roles.add(role);
        String[] points = text(view, "geometry").split(";");
        if (points.length < 2) return result;
        for (Element role : roles) {
            String id = children(role, "elementID").isEmpty() ? "" : attribute(children(role, "elementID").get(0), "idref");
            Element end = semantics.get(id);
            if (end == null) continue;
            Map<String, String> row = new LinkedHashMap<>();
            for (String key : List.of("name", "type", "aggregation", "visibility")) row.put(key, end.getAttribute(key));
            for (Element type : children(end, "type")) if (row.get("type").isEmpty()) row.put("type", attribute(type, "idref"));
            row.put("id", id);
            row.put("multiplicity", multiplicityOf(end));
            row.put("navigable", String.valueOf(navigable.contains(id) || end.getParentNode() != association));
            Map<String, String> display = new LinkedHashMap<>(resolve(text(role, "symbolStyleID"), managers, cache, new HashSet<>()));
            for (Element local : children(role, "properties")) mergeDisplay(display, local, true);
            row.put("showNavigability", display.getOrDefault("SHOW_ROLE_NAVIGABILITY", "true"));
            try {
                String[] box = text(role, "geometry").split(",\\s*");
                double x = Double.parseDouble(box[0]) + Double.parseDouble(box[2]) / 2;
                double y = Double.parseDouble(box[1]) + Double.parseDouble(box[3]) / 2;
                String[] first = points[0].strip().split(",\\s*"), last = points[points.length - 1].strip().split(",\\s*");
                double d0 = Math.hypot(x - Double.parseDouble(first[0]), y - Double.parseDouble(first[1]));
                double d1 = Math.hypot(x - Double.parseDouble(last[0]), y - Double.parseDouble(last[1]));
                if (Math.abs(d0 - d1) < 0.01) continue;
                row.put("at", d0 < d1 ? "start" : "end");
            } catch (RuntimeException invalidGeometry) { continue; }
            result.add(row);
        }
        if (result.size() == 2 && result.get(0).get("at").equals(result.get(1).get("at"))) return List.of();
        return result;
    }

    /** Captures source compartment stereotypes for display only; semantic model data stays untouched. */
    private static Map<String, PropertyCompartments> propertyCompartments(Element root, JsonNode model) {
        Set<String> blocks = new HashSet<>(), valueTypes = new HashSet<>();
        for (JsonNode element : model.path("elements")) {
            String id = element.path("id").asText(), meta = element.path("metaClass").asText();
            if (isValueType(meta)) valueTypes.add(id);
            for (JsonNode stereotype : element.path("stereotypes")) {
                if ("Block".equalsIgnoreCase(stereotype.asText())) blocks.add(id);
                if ("ValueType".equalsIgnoreCase(stereotype.asText())) valueTypes.add(id);
            }
        }
        Map<String, Set<String>> sourceKinds = new HashMap<>();
        var all = root.getElementsByTagName("*");
        for (int i = 0; i < all.getLength(); i++) {
            if (!(all.item(i) instanceof Element applied)) continue;
            String propertyId = attribute(applied, "base_Property");
            if (propertyId.isEmpty()) continue;
            String local = applied.getLocalName() == null ? applied.getNodeName() : applied.getLocalName();
            String kind = local.endsWith("PartProperty") ? "part" : local.endsWith("ReferenceProperty") ? "reference" :
                local.endsWith("ValueProperty") ? "value" : "";
            if (!kind.isEmpty()) sourceKinds.computeIfAbsent(propertyId, ignored -> new HashSet<>()).add(kind);
        }
        Map<String, List<String>> values = new HashMap<>(), parts = new HashMap<>(), references = new HashMap<>();
        var properties = root.getElementsByTagName("ownedAttribute");
        for (int i = 0; i < properties.getLength(); i++) {
            Element property = (Element) properties.item(i);
            if (!(property.getParentNode() instanceof Element owner) || insideFilePart(property)) continue;
            String ownerId = attribute(owner, "id"), id = attribute(property, "id");
            if (!blocks.contains(ownerId) || id.isEmpty()) continue;
            Set<String> kinds = sourceKinds.getOrDefault(id, Set.of());
            boolean value = kinds.contains("value") || valueTypes.contains(property.getAttribute("type"));
            for (Element type : children(property, "type")) {
                value |= valueTypes.contains(attribute(type, "idref"));
                for (Element extension : children(type, "Extension"))
                    for (Element referenceType : children(extension, "referenceExtension"))
                        value |= isValueType(referenceType.getAttribute("referentType"));
            }
            if (kinds.contains("part") || kinds.contains("reference")) value = false;
            // UML value properties can use composite aggregation; their DataType still places them in values.
            boolean part = !value && (kinds.contains("part") || "composite".equals(property.getAttribute("aggregation")));
            boolean referenceProperty = !value && !part && (kinds.contains("reference") || "shared".equals(property.getAttribute("aggregation")));
            if (part) parts.computeIfAbsent(ownerId, ignored -> new ArrayList<>()).add(id);
            else if (referenceProperty) references.computeIfAbsent(ownerId, ignored -> new ArrayList<>()).add(id);
            else if (value) values.computeIfAbsent(ownerId, ignored -> new ArrayList<>()).add(id);
        }
        Map<String, PropertyCompartments> result = new HashMap<>();
        Set<String> owners = new HashSet<>();
        owners.addAll(values.keySet()); owners.addAll(parts.keySet()); owners.addAll(references.keySet());
        for (String owner : owners) result.put(owner, new PropertyCompartments(
            values.getOrDefault(owner, List.of()), parts.getOrDefault(owner, List.of()), references.getOrDefault(owner, List.of())));
        return result;
    }

    private record PropertyCompartments(List<String> values, List<String> parts, List<String> references) { }

    private static boolean isValueType(String type) {
        return type.matches("(?:.*:)?(?:DataType|PrimitiveType|Enumeration)");
    }

    private static Map<String, String> resolve(String id, Map<String, Element> managers,
            Map<String, Map<String, String>> cache, Set<String> visiting) {
        if (cache.containsKey(id)) return cache.get(id);
        Element manager = managers.get(id);
        if (manager == null || !visiting.add(id)) return Map.of();
        Map<String, String> values = new LinkedHashMap<>(resolve(text(manager, "parentPropertyManager"), managers, cache, visiting));
        mergeDisplay(values, manager, false);
        visiting.remove(id);
        cache.put(id, values);
        return values;
    }

    /**
     * Applies one owner's display settings on top of whatever it inherited. MagicDraw writes an
     * explicit {@code xmi:value="false"} for a switch that is off, but it also dumps every switch a
     * symbol overrides with no value at all: on a symbol that means the switch is off for this
     * symbol (native hides that symbol's tag panel), while in a style manager it only means "not
     * defined here" and the parent manager keeps deciding.
     */
    private static void mergeDisplay(Map<String, String> target, Element owner, boolean symbolLevel) {
        for (Element property : children(owner, "mdElement")) {
            String id = text(property, "propertyID");
            if (!DISPLAY_KEYS.contains(id)) continue;
            String value = text(property, "value");
            List<Element> nodes = children(property, "value");
            if (!nodes.isEmpty() && value.isEmpty()) value = attribute(nodes.get(0), "value");
            if (value.isEmpty() && "ChoiceProperty".equals(property.getAttribute("elementClass"))) {
                List<Element> indices = children(property, "index");
                if (!indices.isEmpty()) {
                    String raw = attribute(indices.get(0), "value");
                    String choices = children(property, "choice").isEmpty() ? "" : attribute(children(property, "choice").get(0), "value");
                    // The association-end mode also appears as index-only data without a choice list.
                    if (choices.isEmpty() && "SHOW_ASSOCIATION_ENDS_MODE".equals(id)) choices = "ALL^WITHOUT_ASSOCIATION^DO_NOT_DISPLAY";
                    try {
                        int index = Integer.parseInt(raw);
                        String[] options = choices.split("\\^", -1);
                        if (!choices.isEmpty() && index >= 0 && index < options.length) value = options[index];
                    } catch (NumberFormatException invalid) { /* Unknown choices keep their inherited value. */ }
                }
            }
            if (value.isEmpty()) {
                if (!"BooleanProperty".equals(property.getAttribute("elementClass"))) continue;
                if (!symbolLevel && target.containsKey(id)) continue;
                // An unset boolean keeps its native default: on for a few documented switches, off otherwise.
                value = UNVALUED_BOOLEAN_DEFAULTS.contains(id) ? "true" : "false";
            }
            target.put(id, value);
        }
    }


    /** The value this owner itself writes for one setting, or empty when it writes none. */
    private static String declaredValue(Element owner, String id) {
        for (Element property : children(owner, "mdElement")) {
            if (!id.equals(text(property, "propertyID"))) continue;
            String value = text(property, "value");
            List<Element> nodes = children(property, "value");
            if (!nodes.isEmpty() && value.isEmpty()) value = attribute(nodes.get(0), "value");
            return value;
        }
        return "";
    }

    /**
     * The explicitly written value of one setting for a view, searching the view's own properties
     * first and then its symbol style chain. Empty means no level states it, which is different
     * from stating false.
     */
    /**
     * A boolean switch exactly as this symbol declares it. An empty BooleanProperty is a
     * symbol-level override with the switch off (for SHOW_*) or on (for SUPPRESS_*), so presence
     * must be distinguished from absence. Returns "", "true", "false" or "unset".
     */
    private static String symbolSwitch(Element view, String id) {
        for (Element properties : children(view, "properties"))
            for (Element property : children(properties, "mdElement")) {
                if (!"BooleanProperty".equals(property.getAttribute("elementClass"))
                    || !id.equals(text(property, "propertyID"))) continue;
                String value = text(property, "value");
                for (Element node : children(property, "value")) if (value.isEmpty()) value = attribute(node, "value");
                return value.isEmpty() ? "unset" : value.strip();
            }
        return "";
    }

    private static boolean suppressesValues(Element view) {
        String value = symbolSwitch(view, "SUPPRESS_VALUES_COMPARTMENT");
        return "true".equals(value) || "unset".equals(value);
    }

    private static boolean showsInherited(Element view) {
        String value = symbolSwitch(view, "SHOW_INHERITED");
        return !"false".equals(value) && !"unset".equals(value);
    }

    private static String chainDeclared(Element view, String id, Map<String, Element> managers) {
        List<Element> owners = new ArrayList<>();
        owners.add(view);
        owners.addAll(children(view, "properties"));
        Set<String> seen = new HashSet<>();
        String style = text(view, "symbolStyleID");
        while (!style.isBlank() && seen.add(style)) {
            Element manager = managers.get(style);
            if (manager == null) break;
            owners.add(manager);
            style = text(manager, "parentPropertyManager");
        }
        for (Element owner : owners) {
            String value = declaredValue(owner, id);
            if (!value.isEmpty()) return value;
        }
        return "";
    }

    /**
     * Declared tags of one applied stereotype on a Class/Component. Only tags the profile declares are
     * notation (never base_/xmi/internal references), and the value keeps MagicDraw's literal form:
     * a true Boolean tag shows as a bare name, strings stay quoted, everything else verbatim.
     */
    private static List<Map<String, String>> classStereotypeTags(Element applied, String stereotype,
            Map<String, String> tagIds, Map<String, Element> definitions) {
        List<Map<String, String>> tags = new ArrayList<>();
        var attributes = applied.getAttributes();
        for (int i = 0; i < attributes.getLength(); i++) {
            Node attribute = attributes.item(i);
            String name = attribute.getNodeName(), value = attribute.getNodeValue();
            if (name.isEmpty() || value == null || name.startsWith("base_") || name.startsWith("xmi")
                || "id".equals(attribute.getLocalName())) continue;
            String propertyId = tagIds.get(stereotype + ":" + name);
            if (propertyId == null || propertyId.isBlank()) continue;
            Element property = definitions.get(propertyId);
            if (property != null && List.of("private", "protected").contains(property.getAttribute("visibility"))) continue;
            String formatted = tagDisplayValue(value, property, definitions);
            if (formatted == null) continue;
            Map<String, String> row = new LinkedHashMap<>();
            row.put("stereotype", stereotype);
            row.put("name", name);
            row.put("value", formatted);
            row.put("propertyId", propertyId);
            // Element-valued tags lose their ids when the display name replaces the raw value.
            // Keep the resolved id(s) as presentation metadata so a viewer can locate the target
            // (e.g. an Actor's owned icon) without matching by display name. A value that is not a
            // pure, fully-resolved element reference (String/Boolean/Enum/literal, or any token that
            // does not resolve) carries no id, and several ids stay a list, never one pseudo-id.
            List<String> referenceIds = resolvedReferenceIds(value, property, definitions);
            if (referenceIds.size() == 1) row.put("referenceId", referenceIds.get(0));
            else if (referenceIds.size() > 1) row.put("referenceIds", String.join(" ", referenceIds));
            tags.add(row);
        }
        return tags;
    }

    /**
     * The element ids behind a value that is a pure, fully-resolved element reference. Returns an
     * empty list for anything else, so String/Boolean/Enum/literal tags never gain an id and an
     * unresolved reference cannot be turned into a fake target. Mirrors {@link #tagDisplayValue}'s
     * reference branch: a type declared as String/Text/Expression is quoted, not a reference.
     */
    private static List<String> resolvedReferenceIds(String raw, Element property, Map<String, Element> definitions) {
        if (raw == null || raw.isBlank()) return List.of();
        String type = "";
        if (property != null) {
            String typeId = property.getAttribute("type");
            for (Element ref : children(property, "type")) if (typeId.isEmpty()) typeId = attribute(ref, "idref");
            Element declared = definitions.get(typeId);
            if (declared != null) type = declared.getAttribute("name");
        }
        if (type.matches("(?i).*(string|text|expression|enumeration).*")) return List.of();
        boolean referenceLike = raw.startsWith("_") || raw.matches("[0-9a-f]{8}-[0-9a-f]{4}-.*");
        if (!referenceLike) return List.of();
        // referenceDisplay only returns a name when every token resolves to an element, so a
        // non-null result proves each token is a real target id, not a string fragment.
        if (referenceDisplay(raw, definitions) == null) return List.of();
        List<String> ids = List.of(raw.strip().split("\\s+"));
        // An Enumeration literal is printed as plain text, never an icon target (e.g. hardware
        // development = COTS). Exclude enum literals so a resolved enum value is not mistaken for
        // an element whose icon should be drawn.
        for (String id : ids) if (isEnumerationLiteral(definitions.get(id))) return List.of();
        return ids;
    }

    private static boolean isEnumerationLiteral(Element target) {
        if (target == null) return false;
        if ("ownedLiteral".equals(target.getLocalName())) return true;
        String type = attribute(target, "type");
        return type != null && type.toLowerCase(java.util.Locale.ROOT).contains("enumerationliteral");
    }

    /** Returns null when the value is an unresolved element reference: an id is not display text. */
    private static String tagDisplayValue(String raw, Element property, Map<String, Element> definitions) {
        if (raw.isEmpty()) return "";
        String type = "";
        if (property != null) {
            String typeId = property.getAttribute("type");
            for (Element ref : children(property, "type")) if (typeId.isEmpty()) typeId = attribute(ref, "idref");
            Element declared = definitions.get(typeId);
            if (declared != null) type = declared.getAttribute("name");
        }
        boolean quoted = type.matches("(?i).*(string|text|expression).*");
        if ("true".equals(raw)) return quoted ? quotedText(raw) : "";
        if ("false".equals(raw)) return "false";
        if (raw.matches("-?\\d+(?:\\.\\d+)?")) return raw;
        // Element-valued tags serialize as ids; replace them with source names or literal values.
        boolean referenceLike = raw.startsWith("_") || raw.matches("[0-9a-f]{8}-[0-9a-f]{4}-.*");
        if (referenceLike && !quoted) return referenceDisplay(raw, definitions);
        return quoted || type.isEmpty() ? quotedText(raw) : raw;
    }

    /**
     * Drops tag rows the view hides. An unknown property id is only kept when the view hides nothing:
     * with an explicit hide list an unmatched row cannot be proven visible, so it stays out.
     */
    private static List<Map<String, String>> visibleTagRows(String json, List<String> hiddenTags, ObjectMapper mapper) {
        List<Map<String, String>> rows = new ArrayList<>();
        if (json == null || json.isBlank()) return rows;
        try {
            for (JsonNode row : mapper.readTree(json)) {
                Map<String, String> values = new LinkedHashMap<>();
                for (var field : row.properties()) values.put(field.getKey(), field.getValue().asText());
                String propertyId = values.getOrDefault("propertyId", "");
                if (!propertyId.isEmpty() && hiddenTags.contains(propertyId)) continue;
                if (propertyId.isEmpty() && !hiddenTags.isEmpty()) continue;
                rows.add(values);
            }
        } catch (RuntimeException malformed) {
            rows.clear();
        }
        return rows;
    }

    private static String quotedText(String value) {
        return "\"" + value.replace("\\", "\\\\").replace("\"", "\\\"") + "\"";
    }

    /**
     * XML-safe stereotype element names use underscores where the declared stereotype name has
     * spaces or punctuation (system_of_interest ↔ "system of interest"). This key joins the two
     * without changing either the source name or the printed text.
     */
    private static String stereotypeKey(String name) {
        return name.trim().toLowerCase(java.util.Locale.ROOT)
            .replaceAll("[^a-z0-9]+", "_").replaceAll("^_+|_+$", "");
    }

    /**
     * The first applied stereotype of a feature that MagicDraw prints in front of its row.
     * Compartment-classifying SysML stereotypes are source data but never printed there.
     */
    private static String propertyKeyword(Map<String, String> labels, ObjectMapper mapper) {
        String raw = labels.get("mdSourceStereotypes");
        if (raw == null || raw.isBlank()) return null;
        try {
            for (JsonNode stereotype : mapper.readTree(raw)) {
                String name = stereotype.asText();
                if (!STRUCTURAL_PROPERTY_STEREOTYPES.contains(stereotypeKey(name))) return name;
            }
        } catch (RuntimeException malformed) {
            return null;
        }
        return null;
    }

    /**
     * UML multiplicity as MagicDraw prints it ("1..*", "0..1", "1..2"). An absent bound defaults
     * to 1; a bound element that exists but has no value is its literal default 0 (MagicDraw
     * writes {@code <lowerValue/>} for an explicit zero). A plain 1:1 end prints nothing.
     */
    /**
     * A redefining property prints an explicit 1 even though 1:1 is normally suppressed, but
     * only when the redefined parent has a different multiplicity (mpt 1 overrides t 2). If the
     * parent is also 1:1 (adm-2ag/g-2ag), the native symbol still suppresses it.
     */
    private static String displayMultiplicity(Element property, Map<String, Element> semantics) {
        String value = multiplicityOf(property);
        if (!value.isEmpty()) return value;
        String lower = boundValue(property, "lowerValue"), upper = boundValue(property, "upperValue");
        if (lower == null && upper == null) return "";
        if (!(lower == null ? "1" : lower).equals("1") || !(upper == null ? "1" : upper).equals("1")) return "";
        for (Element target : redefinedTargets(property, semantics))
            if (multiValued(target)) return "1";
        return "";
    }

    private static boolean multiValued(Element property) {
        String upper = boundValue(property, "upperValue");
        if (upper == null || upper.isEmpty()) return false;
        if ("*".equals(upper)) return true;
        try { return Double.parseDouble(upper) > 1; }
        catch (NumberFormatException invalid) { return false; }
    }

    private static List<Element> redefinedTargets(Element property, Map<String, Element> semantics) {
        List<Element> targets = new ArrayList<>();
        for (String id : attribute(property, "redefinedProperty").strip().split("\\s+")) {
            Element target = semantics.get(id);
            if (target != null) targets.add(target);
        }
        for (Element pointer : children(property, "redefinedProperty")) {
            Element target = semantics.get(attribute(pointer, "idref"));
            if (target != null && !targets.contains(target)) targets.add(target);
        }
        return targets;
    }

    private static String multiplicityOf(Element property) {
        if (property == null) return "";
        String lower = boundValue(property, "lowerValue"), upper = boundValue(property, "upperValue");
        // A user-typed "*" is stored as a valueless LiteralUnlimitedNatural lower bound, and
        // native prints such a property as [*] (part labels and association ends alike); a
        // LiteralInteger default lower is a typed 0..* and keeps both bounds.
        if ("*".equals(upper) && valuelessBound(property, "lowerValue", "uml:LiteralUnlimitedNatural")) return "*";
        if (lower == null) lower = "1"; else if (lower.isEmpty()) lower = "0";
        if (upper == null) upper = "1"; else if (upper.isEmpty()) upper = "0";
        return lower.equals(upper) ? ("1".equals(lower) ? "" : lower) : lower + ".." + upper;
    }

    /**
     * An explicitly declared default value as MagicDraw prints it. Returns null when the property
     * declares none; an empty string is a real value (an empty LiteralString prints " = ").
     */
    private static String defaultValue(Element property, Map<String, Element> semantics, ObjectMapper mapper) {
        Element declared = null;
        for (Element candidate : children(property, "defaultValue")) { declared = candidate; break; }
        if (declared == null) for (Element extension : children(property, "Extension"))
            for (Element modelExtension : children(extension, "modelExtension"))
                for (Element candidate : children(modelExtension, "defaultValue")) { declared = candidate; break; }
        if (declared == null) return null;
        String type = attribute(declared, "type");
        if ("uml:InstanceValue".equals(type)) {
            String instanceId = semanticReference(declared, "instance");
            Element target = semantics.get(instanceId);
            if (target != null) return target.getAttribute("name");
            String name = semanticReferenceName(declared, "instance");
            return name.isEmpty() ? "" : name;
        }
        if ("uml:LiteralNull".equals(type)) return "null";
        String value = attribute(declared, "value");
        if (!value.isEmpty()) return value;
        String body = text(declared, "body");
        if (!body.isEmpty()) return body;
        // A declared literal with no value is still an explicit (empty) default.
        return "";
    }

    /**
     * A bound's printed value, or null when the property does not declare that bound at all.
     * MagicDraw 18.5 nests an upperValue under {@code xmi:Extension/modelExtension} after
     * migration; the bound is still source data, so both storage shapes must be read.
     */
    private static String boundValue(Element property, String name) {
        Element bound = boundElement(property, name);
        if (bound == null) return null;
        String value = attribute(bound, "value");
        if (!value.isBlank()) return value.strip();
        for (Element inner : children(bound, "value")) {
            String text = inner.getTextContent().strip();
            if (!text.isEmpty()) return text;
        }
        return bound.getTextContent().strip();
    }

    /** A declared bound element, direct or migrated under xmi:Extension/modelExtension; null when absent. */
    private static Element boundElement(Element property, String name) {
        Element bound = null;
        for (Element candidate : children(property, name)) { bound = candidate; break; }
        if (bound == null) for (Element extension : children(property, "Extension"))
            for (Element modelExtension : children(extension, "modelExtension"))
                for (Element candidate : children(modelExtension, name)) { bound = candidate; break; }
        return bound;
    }

    /** True when the bound element exists, carries the given xmi:type and declares no value. */
    private static boolean valuelessBound(Element property, String name, String type) {
        Element bound = boundElement(property, name);
        return bound != null && type.equals(attribute(bound, "type")) && boundValue(property, name).isEmpty();
    }

    private static boolean insideFilePart(Element e) {
        for (Node n = e.getParentNode(); n instanceof Element; n = n.getParentNode())
            if ("filePart".equals(n.getLocalName()) || "filePart".equals(n.getNodeName())) return true;
        return false;
    }

    private static String attribute(Element e, String local) {
        for (int i = 0; i < e.getAttributes().getLength(); i++) {
            Node a = e.getAttributes().item(i);
            if (local.equals(a.getLocalName()) || local.equals(a.getNodeName())) return a.getNodeValue();
        }
        return "";
    }

    private static List<Element> children(Element e, String name) {
        List<Element> result = new ArrayList<>();
        for (Node child = e.getFirstChild(); child != null; child = child.getNextSibling())
            if (child instanceof Element element && (name.equals(element.getLocalName()) || name.equals(element.getNodeName()))) result.add(element);
        return result;
    }

    private static List<Element> childElements(Element e) {
        List<Element> result = new ArrayList<>();
        for (Node child = e.getFirstChild(); child != null; child = child.getNextSibling())
            if (child instanceof Element element) result.add(element);
        return result;
    }

    private static String text(Element e, String name) {
        List<Element> nodes = children(e, name);
        return nodes.isEmpty() ? "" : nodes.get(0).getTextContent().strip();
    }
}
