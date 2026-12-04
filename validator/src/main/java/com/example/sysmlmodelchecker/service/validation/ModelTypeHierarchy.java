package com.example.sysmlmodelchecker.service.validation;

import java.util.*;

/** Known UML/SysML type ancestry, not lexical resemblance or user classifier generalization.
 * Unknown profile stereotypes remain exact matches: ParsedModel does not export profile ancestry. */
public final class ModelTypeHierarchy {
    private ModelTypeHierarchy() {}
    private static final Map<String, List<String>> PARENTS = new LinkedHashMap<>();
    static {
        edge("InterfaceBlock ConstraintBlock", "Block");
        edge("Block", "Class");
        edge("ProxyPort FullPort FlowPort", "Port");
        edge("Port", "Property");
        edge("PartProperty ReferenceProperty ValueProperty ConstraintProperty ConstraintParameter FlowProperty", "Property");
        edge("BindingConnector", "Connector");
        edge("Requirement", "Class");
        edge("ExtendedRequirement", "Requirement");
        edge("FunctionalRequirement InterfaceRequirement PerformanceRequirement PhysicalRequirement DesignConstraint UsabilityRequirement", "ExtendedRequirement");
        edge("Model Profile", "Package");
        edge("AssociationClass", "Association Class");
        edge("Behavior Component Node Stereotype", "Class");
        edge("Activity StateMachine Interaction OpaqueBehavior FunctionBehavior", "Behavior");
        edge("Device ExecutionEnvironment", "Node");
        edge("CommunicationPath Extension", "Association");
        edge("Usage Abstraction", "Dependency");
        edge("Realization Trace Refine DeriveReqt Copy Allocate", "Abstraction");
        edge("InterfaceRealization Substitution", "Realization");
        edge("Satisfy", "Realization");
        edge("Verify", "Abstraction");
        edge("FinalState", "State");
        edge("ProtocolStateMachine", "StateMachine");
        edge("ProtocolTransition", "Transition");
        edge("ActivityFinalNode FlowFinalNode", "FinalNode");
        edge("InputPin OutputPin", "Pin");
        edge("ValuePin ActionInputPin", "InputPin");
        edge("OpaqueAction AcceptEventAction AcceptCallAction ReplyAction CreateObjectAction DestroyObjectAction", "Action");
        edge("InvocationAction CallAction CallBehaviorAction CallOperationAction SendSignalAction SendObjectAction BroadcastSignalAction", "Action");
        edge("StructuredActivityNode ConditionalNode LoopNode SequenceNode", "Action");
        edge("ExpansionRegion", "StructuredActivityNode");
        edge("AcceptCallAction", "AcceptEventAction");
        edge("CallAction SendSignalAction SendObjectAction BroadcastSignalAction", "InvocationAction");
        edge("CallBehaviorAction CallOperationAction", "CallAction");
        edge("ConditionalNode LoopNode SequenceNode", "StructuredActivityNode");
        edge("ReadSelfAction ReadExtentAction ReadIsClassifiedObjectAction ReclassifyObjectAction StartClassifierBehaviorAction StartObjectBehaviorAction", "Action");
        edge("ReadLinkAction ReadLinkObjectEndAction ReadLinkObjectEndQualifierAction LinkAction WriteLinkAction CreateLinkAction CreateLinkObjectAction DestroyLinkAction ClearAssociationAction", "Action");
        edge("StructuralFeatureAction ReadStructuralFeatureAction WriteStructuralFeatureAction AddStructuralFeatureValueAction RemoveStructuralFeatureValueAction ClearStructuralFeatureAction", "Action");
        edge("VariableAction ReadVariableAction WriteVariableAction AddVariableValueAction RemoveVariableValueAction ClearVariableAction RaiseExceptionAction TestIdentityAction ValueSpecificationAction ReduceAction UnmarshallAction", "Action");
    }
    private static void edge(String children, String parents) {
        for (String child : children.split(" "))
            PARENTS.computeIfAbsent(key(child), k -> new ArrayList<>()).addAll(Arrays.asList(parents.split(" ")));
    }
    public static String key(Object value) {
        if (value == null) return "";
        String s = value.toString().trim();
        int colon = s.lastIndexOf(':');
        if (colon >= 0) s = s.substring(colon + 1);
        return s.toLowerCase(Locale.ROOT);
    }
    public static Map<String, Boolean> types(Object... names) {
        Map<String, Boolean> result = new LinkedHashMap<>();
        ArrayDeque<String> queue = new ArrayDeque<>();
        for (Object name : names) {
            if (name instanceof Collection<?> list) {
                for (Object n : list) if (!key(n).isEmpty()) queue.add(key(n));
            } else if (!key(name).isEmpty()) queue.add(key(name));
        }
        while (!queue.isEmpty()) {
            String name = queue.removeFirst();
            if (result.putIfAbsent(name, true) != null) continue;
            for (String parent : PARENTS.getOrDefault(name, List.of())) queue.add(key(parent));
        }
        return result;
    }
    public static boolean matches(Object actual, String target) {
        return types(actual).containsKey(key(target));
    }
    public static boolean is(Map<String, Object> object, String target) {
        if (object == null) return false;
        Object types = object.get("_validationTypes");
        return types instanceof Map<?, ?> map && Boolean.TRUE.equals(map.get(key(target)));
    }
}
