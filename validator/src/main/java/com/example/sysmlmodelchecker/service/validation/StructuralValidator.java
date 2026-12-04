package com.example.sysmlmodelchecker.service.validation;

import com.example.sysmlmodelchecker.model.dto.ModelDiagram;
import com.example.sysmlmodelchecker.model.dto.ModelElement;
import com.example.sysmlmodelchecker.model.dto.ModelIssue;
import com.example.sysmlmodelchecker.model.dto.ModelRelation;
import com.example.sysmlmodelchecker.model.dto.ModelStatistics;
import com.example.sysmlmodelchecker.model.dto.ModelView;
import com.example.sysmlmodelchecker.model.dto.ParsedModel;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 内置结构校验：不依赖数据库规则，直接对解析结果做一致性检查，包括：
 * 重复ID、悬空引用（关系端点/父引用/图-视图/视图-元素）、关系端点缺失、
 * 父子引用一致性。
 */
public class StructuralValidator {

    public static final String CODE_DANGLING_REFERENCE = "DANGLING_REFERENCE";
    public static final String CODE_DUPLICATE_ID = "DUPLICATE_ID";
    public static final String CODE_RELATION_ENDPOINT_MISSING = "RELATION_ENDPOINT_MISSING";
    public static final String CODE_PARENT_CHILD_MISMATCH = "PARENT_CHILD_MISMATCH";

    /** 结构校验结果：问题列表 + 统计信息 */
    public static final class StructuralResult {
        public final List<ModelIssue> issues = new java.util.ArrayList<>();
        public final ModelStatistics statistics = new ModelStatistics();
    }

    public StructuralResult run(ParsedModel model) {
        StructuralResult result = new StructuralResult();
        ModelStatistics stats = result.statistics;
        List<ModelIssue> issues = result.issues;

        stats.setElements(model.getElements().size());
        stats.setRelations(model.getRelations().size());
        stats.setDiagrams(model.getDiagrams().size());
        stats.setViews(model.getViews().size());

        // ---------- 建立索引 ----------
        Map<String, ModelElement> elementById = new LinkedHashMap<>();
        Map<String, ModelRelation> relationById = new LinkedHashMap<>();
        Map<String, ModelDiagram> diagramById = new LinkedHashMap<>();
        Map<String, ModelView> viewById = new LinkedHashMap<>();
        Map<String, Integer> idCount = new LinkedHashMap<>();

        for (ModelElement e : model.getElements()) {
            if (blank(e.getId())) {
                continue;
            }
            if (elementById.putIfAbsent(e.getId(), e) != null) {
            }
            idCount.merge(e.getId(), 1, Integer::sum);
        }
        for (ModelRelation r : model.getRelations()) {
            if (blank(r.getId())) {
                continue;
            }
            relationById.putIfAbsent(r.getId(), r);
            idCount.merge(r.getId(), 1, Integer::sum);
            if (idCount.get(r.getId()) > 1) {
            }
        }
        for (ModelDiagram d : model.getDiagrams()) {
            if (blank(d.getId())) {
                continue;
            }
            diagramById.putIfAbsent(d.getId(), d);
            idCount.merge(d.getId(), 1, Integer::sum);
            if (idCount.get(d.getId()) > 1) {
            }
        }
        for (ModelView v : model.getViews()) {
            if (blank(v.getId())) {
                continue;
            }
            viewById.putIfAbsent(v.getId(), v);
            idCount.merge(v.getId(), 1, Integer::sum);
            if (idCount.get(v.getId()) > 1) {
            }
        }

        // ---------- 重复ID ----------
        int duplicateCount = 0;
        for (Map.Entry<String, Integer> entry : idCount.entrySet()) {
            if (entry.getValue() > 1) {
                duplicateCount++;
                issues.add(issue(CODE_DUPLICATE_ID, "ERROR",
                        "ID重复出现 " + entry.getValue() + " 次：" + entry.getKey(),
                        null, entry.getKey(), entry.getKey(), "builtin"));
            }
        }
        stats.setDuplicateIds(duplicateCount);

        // ---------- 悬空引用 ----------
        Map<String, String> elementAndRelationIds = new HashMap<>();
        for (String eid : elementById.keySet()) {
            elementAndRelationIds.put(eid, "element");
        }
        for (String rid : relationById.keySet()) {
            elementAndRelationIds.put(rid, "relation");
        }
        Map<String, String> allObjectIds = new HashMap<>(elementAndRelationIds);
        for (String did : diagramById.keySet()) {
            allObjectIds.put(did, "diagram");
        }
        for (String vid : viewById.keySet()) {
            allObjectIds.put(vid, "view");
        }
        // 外部库引用（如 UML Standard Profile 中的元素）不在本文件的 elements/relations 里，
        // 解析模块已在 indexes.externalReferences 中登记，不应报为悬空引用。
        for (String refId : externalReferenceIds(model)) {
            elementAndRelationIds.putIfAbsent(refId, "external");
            allObjectIds.putIfAbsent(refId, "external");
        }

        for (ModelRelation r : model.getRelations()) {
            java.util.Set<String> checkedEndpoints = new java.util.HashSet<>();
            checkEndpointReference(issues, r, r.getSourceId(), "关系起点",
                    elementAndRelationIds, checkedEndpoints);
            checkEndpointReference(issues, r, r.getTargetId(), "关系终点",
                    elementAndRelationIds, checkedEndpoints);
            addEndpointReferences(issues, r, r.getSourceIds(), "关系起点",
                    elementAndRelationIds, checkedEndpoints);
            addEndpointReferences(issues, r, r.getTargetIds(), "关系终点",
                    elementAndRelationIds, checkedEndpoints);
            addEndpointReferences(issues, r, r.getEndIds(), "关系端点",
                    elementAndRelationIds, checkedEndpoints);
            if (isConnectorLike(r)) {
                // Connector 未显式给出端点时，其 ConnectorEnd 子元素即端点引用
                addEndpointReferences(issues, r, r.getChildrenIds(), "关系端点",
                        elementAndRelationIds, checkedEndpoints);
            }
        }

        for (ModelElement e : model.getElements()) {
            checkReference(issues, e.getId(), e.getOwnerId(), "父元素", e.getSourceXPath(),
                    elementAndRelationIds);
            for (String childId : e.getChildrenIds()) {
                checkReference(issues, e.getId(), childId, "子元素", e.getSourceXPath(),
                        allObjectIds);
            }
        }

        for (ModelDiagram d : model.getDiagrams()) {
            checkReference(issues, d.getId(), d.getOwnerId(), "所属包", d.getSourceXPath(), elementById);
            for (String viewId : d.getViewIds()) {
                checkReference(issues, d.getId(), viewId, "图视图", d.getSourceXPath(), viewById);
            }
        }

        for (ModelView v : model.getViews()) {
            checkReference(issues, v.getId(), v.getDiagramId(), "所属图", v.getSourceXPath(), diagramById);
            checkReference(issues, v.getId(), v.getModelElementId(), "模型元素", v.getSourceXPath(),
                    allObjectIds);
        }

        int danglingCount = 0;
        for (ModelIssue issue : issues) {
            if (CODE_DANGLING_REFERENCE.equals(issue.getCode())) {
                danglingCount++;
            }
        }
        stats.setDanglingReferences(danglingCount);

        // ---------- 关系端点缺失 ----------
        for (ModelRelation r : model.getRelations()) {
            boolean hasEndpoint = !blank(r.getSourceId()) || !blank(r.getTargetId())
                    || listHasText(r.getSourceIds()) || listHasText(r.getTargetIds())
                    || listHasText(r.getEndIds())
                    || (isMessage(r) && (messageEventRef(r, "sendEvent") != null
                    || messageEventRef(r, "receiveEvent") != null))
                    || (isConnectorLike(r) && listHasText(r.getChildrenIds()));
            if (isMessage(r)) {
                checkEndpointReference(issues, r, messageEventRef(r, "sendEvent"), "发送事件",
                        elementAndRelationIds, new java.util.HashSet<>());
                checkEndpointReference(issues, r, messageEventRef(r, "receiveEvent"), "接收事件",
                        elementAndRelationIds, new java.util.HashSet<>());
            }
            if (!hasEndpoint && !isImportRelation(r)) {
                issues.add(issue(CODE_RELATION_ENDPOINT_MISSING, "ERROR",
                        "关系缺少起点/终点：" + display(r.getId(), r.getName()),
                        r.getSourceXPath(), r.getId(), null, "builtin"));
            }
        }

        // ---------- 父子引用一致性 ----------
        for (ModelElement e : model.getElements()) {
            for (String childId : e.getChildrenIds()) {
                ModelElement child = elementById.get(childId);
                if (child != null && !e.getId().equals(child.getOwnerId())) {
                    issues.add(issue(CODE_PARENT_CHILD_MISMATCH, "WARNING",
                            "父元素 " + e.getId() + " 声明了子元素 " + childId
                                    + "，但该子元素的 ownerId 为 " + child.getOwnerId(),
                            e.getSourceXPath(), e.getId(), childId, "builtin"));
                }
            }
        }
        for (ModelElement e : model.getElements()) {
            if (blank(e.getOwnerId())) {
                continue;
            }
            ModelElement parent = elementById.get(e.getOwnerId());
            if (parent != null && !parent.getChildrenIds().contains(e.getId())) {
                issues.add(issue(CODE_PARENT_CHILD_MISMATCH, "WARNING",
                        "元素 " + e.getId() + " 的 ownerId 指向 " + e.getOwnerId()
                                + "，但父元素未将其列入 childrenIds",
                        e.getSourceXPath(), e.getId(), e.getOwnerId(), "builtin"));
            }
        }

        return result;
    }

    /**
     * 解析模块在 indexes.externalReferences 中登记的外部库引用 ID 列表，
     * 元素形如 {"href": "#id", "id": "id"}，也兼容纯字符串形式。
     */
    private static List<String> externalReferenceIds(ParsedModel model) {
        List<String> ids = new ArrayList<>();
        Map<String, Object> indexes = model.getIndexes();
        if (indexes == null) {
            return ids;
        }
        Object raw = indexes.get("externalReferences");
        if (!(raw instanceof List<?> list)) {
            return ids;
        }
        for (Object item : list) {
            if (item instanceof Map<?, ?> map) {
                Object id = map.get("id");
                if (id != null && !id.toString().isBlank()) {
                    ids.add(id.toString());
                }
            } else if (item != null && !item.toString().isBlank()) {
                ids.add(item.toString());
            }
        }
        return ids;
    }

    private void checkReference(List<ModelIssue> issues, String elementId, String referenceId,
                                String role, String xpath, Map<String, ?> index) {
        if (blank(referenceId)) {
            return;
        }
        if (!index.containsKey(referenceId)) {
            issues.add(issue(CODE_DANGLING_REFERENCE, "ERROR",
                    role + "引用不存在：" + referenceId, xpath, elementId, referenceId, "builtin"));
        }
    }

    /** 检查单个关系端点引用（同一关系内按引用 ID 去重，避免单端点与多端点数组重复报告） */
    private void checkEndpointReference(List<ModelIssue> issues, ModelRelation relation, String referenceId,
                                        String role, Map<String, ?> index, java.util.Set<String> checked) {
        if (blank(referenceId) || !checked.add(referenceId)) {
            return;
        }
        checkReference(issues, relation.getId(), referenceId, role,
                relation.getSourceXPath(), index);
    }

    private void addEndpointReferences(List<ModelIssue> issues, ModelRelation relation,
                                       List<String> referenceIds, String role,
                                       Map<String, ?> index, java.util.Set<String> checked) {
        if (referenceIds == null) {
            return;
        }
        for (String id : referenceIds) {
            checkEndpointReference(issues, relation, id, role, index, checked);
        }
    }

    /** 导入类关系（如 PackageImport）本身不携带模型元素端点，豁免“端点缺失”检查 */
    private boolean isImportRelation(ModelRelation relation) {
        return containsIgnoreCase(relation.getMetaClass(), "Import")
                || containsIgnoreCase(relation.getKind(), "Import");
    }

    /** Connector 等连接器关系：端点未显式给出时以其 ConnectorEnd 子元素作为端点 */
    private boolean isConnectorLike(ModelRelation relation) {
        return containsIgnoreCase(relation.getMetaClass(), "Connector")
                || containsIgnoreCase(relation.getKind(), "Connector");
    }

    private boolean isMessage(ModelRelation relation) {
        return containsIgnoreCase(relation.getMetaClass(), "Message")
                || containsIgnoreCase(relation.getKind(), "Message");
    }

    /** UML Message uses sendEvent/receiveEvent references instead of sourceId/targetId. */
    private String messageEventRef(ModelRelation relation, String attribute) {
        Object value = relation.getAttributes() == null ? null : relation.getAttributes().get(attribute);
        if (value == null || value.toString().isBlank()) return null;
        String token = value.toString().trim().split("\\s+")[0];
        int hash = token.lastIndexOf('#');
        String reference = (hash >= 0 ? token.substring(hash + 1) : token).trim();
        return reference.isEmpty() ? null : reference;
    }

    private boolean containsIgnoreCase(String text, String token) {
        return text != null && text.toLowerCase(java.util.Locale.ROOT)
                .contains(token.toLowerCase(java.util.Locale.ROOT));
    }

    private boolean listHasText(List<String> list) {
        if (list == null) {
            return false;
        }
        for (String s : list) {
            if (!blank(s)) {
                return true;
            }
        }
        return false;
    }

    private ModelIssue issue(String code, String severity, String message, String xpath,
                             String elementId, String referenceId, String source) {
        ModelIssue issue = new ModelIssue();
        issue.setStage("validate");
        issue.setCode(code);
        issue.setSeverity(severity);
        issue.setMessage(message);
        issue.setXpath(xpath);
        issue.setElementId(elementId);
        issue.setReferenceId(referenceId);
        issue.setSource(source);
        return issue;
    }

    private String display(String id, String name) {
        if (!blank(name)) {
            return name + " (" + id + ")";
        }
        return id;
    }

    private boolean blank(String s) {
        return s == null || s.isBlank();
    }
}
