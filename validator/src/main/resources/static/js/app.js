/* =========================================================
   主工作台逻辑（m-design 风格布局）：
   - 左侧模型树 / 中间图查看器 / 右侧校验结果，均可折叠与拖动
   - 统计信息收敛到底部状态栏，提高画布利用率
   ========================================================= */
(() => {
    "use strict";

    const $ = sel => document.querySelector(sel);

    /* ---------- 示例数据（与 sample/sample-parsed-model.json 一致） ---------- */
    const SAMPLE_MODEL = JSON.parse(`{
  "id": "sample-1",
  "source": {
    "fileName": "test1.xml",
    "encoding": "UTF-8",
    "xmiVersion": "2.5",
    "productVersion": "2026x v2"
  },
  "elements": [
    { "id": "e1", "metaClass": "uml:Class", "name": "BlockA", "qualifiedName": "系统::BlockA", "ownerId": null, "childrenIds": ["e2"], "stereotypes": ["Block"], "attributes": {}, "sourceXPath": "/xmi:XMI/uml:Model/BlockA" },
    { "id": "e1", "metaClass": "uml:Class", "name": "BlockB", "qualifiedName": "系统::BlockB", "ownerId": null, "childrenIds": [], "stereotypes": ["Block"], "attributes": {}, "sourceXPath": "/xmi:XMI/uml:Model/BlockB" },
    { "id": "e4", "metaClass": "uml:Class", "name": "BlockC", "qualifiedName": "系统::BlockC", "ownerId": null, "childrenIds": [], "stereotypes": ["Block"], "attributes": {}, "sourceXPath": "/xmi:XMI/uml:Model/BlockC" },
    { "id": "e2", "metaClass": "uml:Property", "name": "Port1", "qualifiedName": "系统::BlockA::Port1", "ownerId": "e1", "childrenIds": [], "stereotypes": ["Port"], "attributes": { "type": "Signal", "direction": "in" }, "sourceXPath": "/xmi:XMI/uml:Model/BlockA/Port1" },
    { "id": "e5", "metaClass": "uml:Property", "name": "itsFrame", "qualifiedName": "系统::BlockA::itsFrame", "ownerId": "e1", "childrenIds": [], "stereotypes": ["Part"], "attributes": { "type": "Frame" }, "sourceXPath": "/xmi:XMI/uml:Model/BlockA/itsFrame" },
    { "id": "e6", "metaClass": "uml:Property", "name": "badPart", "qualifiedName": "系统::BlockA::badPart", "ownerId": "e1", "childrenIds": [], "stereotypes": ["Part"], "attributes": { "type": "Gear" }, "sourceXPath": "/xmi:XMI/uml:Model/BlockA/badPart" },
    { "id": "e7", "metaClass": "uml:Port", "name": "pFrame", "qualifiedName": "系统::BlockA::pFrame", "ownerId": "e5", "childrenIds": [], "stereotypes": [], "attributes": { "type": "Signal", "direction": "in" }, "sourceXPath": "/xmi:XMI/uml:Model/BlockA/itsFrame/pFrame" },
    { "id": "e8", "metaClass": "uml:Port", "name": "PortX", "qualifiedName": "系统::BlockA::PortX", "ownerId": "e5", "childrenIds": [], "stereotypes": [], "attributes": { "type": "Signal", "direction": "out" }, "sourceXPath": "/xmi:XMI/uml:Model/BlockA/itsFrame/PortX" },
    { "id": "e9", "metaClass": "uml:Class", "name": "SubBlock", "qualifiedName": "系统::BlockA::SubBlock", "ownerId": "e1", "childrenIds": [], "stereotypes": ["Block"], "attributes": {}, "sourceXPath": "/xmi:XMI/uml:Model/BlockA/SubBlock" },
    { "id": "e10", "metaClass": "uml:UseCase", "name": "ucMissionPrepare", "qualifiedName": "系统用例::ucMissionPrepare", "ownerId": null, "childrenIds": [], "stereotypes": [], "attributes": {}, "sourceXPath": "/xmi:XMI/uml:Model/ucMissionPrepare" },
    { "id": "e11", "metaClass": "uml:Actor", "name": "acCommandCenter", "qualifiedName": "系统用例::acCommandCenter", "ownerId": null, "childrenIds": [], "stereotypes": [], "attributes": {}, "sourceXPath": "/xmi:XMI/uml:Model/acCommandCenter" },
    { "id": "e12", "metaClass": "uml:UseCase", "name": "ucOrphan", "qualifiedName": "系统用例::ucOrphan", "ownerId": null, "childrenIds": [], "stereotypes": [], "attributes": {}, "sourceXPath": "/xmi:XMI/uml:Model/ucOrphan" },
    { "id": "e13", "metaClass": "uml:Actor", "name": "acOrphan", "qualifiedName": "系统用例::acOrphan", "ownerId": null, "childrenIds": [], "stereotypes": [], "attributes": {}, "sourceXPath": "/xmi:XMI/uml:Model/acOrphan" },
    { "id": "e14", "metaClass": "uml:OpaqueAction", "name": "loadLayoutRoute", "qualifiedName": "活动::loadLayoutRoute", "ownerId": null, "childrenIds": [], "stereotypes": [], "attributes": {}, "sourceXPath": "/xmi:XMI/uml:Model/loadLayoutRoute" },
    { "id": "e15", "metaClass": "uml:OpaqueAction", "name": "BadAction", "qualifiedName": "活动::BadAction", "ownerId": null, "childrenIds": [], "stereotypes": [], "attributes": {}, "sourceXPath": "/xmi:XMI/uml:Model/BadAction" },
    { "id": "e16", "metaClass": "uml:InitialNode", "name": "", "qualifiedName": "活动::init", "ownerId": null, "childrenIds": [], "stereotypes": [], "attributes": {}, "sourceXPath": "/xmi:XMI/uml:Model/init" },
    { "id": "e17", "metaClass": "uml:ActivityFinalNode", "name": "", "qualifiedName": "活动::final", "ownerId": null, "childrenIds": [], "stereotypes": [], "attributes": {}, "sourceXPath": "/xmi:XMI/uml:Model/final" },
    { "id": "e18", "metaClass": "uml:Lifeline", "name": "llBlockA", "qualifiedName": "顺序::llBlockA", "ownerId": null, "childrenIds": [], "stereotypes": [], "attributes": {}, "sourceXPath": "/xmi:XMI/uml:Model/llBlockA" },
    { "id": "e19", "metaClass": "uml:State", "name": "stReady", "qualifiedName": "状态机::stReady", "ownerId": null, "childrenIds": [], "stereotypes": [], "attributes": {}, "sourceXPath": "/xmi:XMI/uml:Model/stReady" },
    { "id": "e20", "metaClass": "uml:State", "name": "stGo", "qualifiedName": "状态机::stGo", "ownerId": null, "childrenIds": [], "stereotypes": [], "attributes": {}, "sourceXPath": "/xmi:XMI/uml:Model/stGo" },
    { "id": "e21", "metaClass": "uml:State", "name": "stLonely", "qualifiedName": "状态机::stLonely", "ownerId": null, "childrenIds": [], "stereotypes": [], "attributes": {}, "sourceXPath": "/xmi:XMI/uml:Model/stLonely" },
    { "id": "e22", "metaClass": "uml:Class", "name": "BlockD", "qualifiedName": "系统::BlockD", "ownerId": null, "childrenIds": [], "stereotypes": ["Block"], "attributes": { "documentation": "飞机平台模型（示例）" }, "sourceXPath": "/xmi:XMI/uml:Model/BlockD" },
    { "id": "e23", "metaClass": "uml:Interface", "name": "itsA_itsB", "qualifiedName": "系统::itsA_itsB", "ownerId": null, "childrenIds": [], "stereotypes": [], "attributes": {}, "sourceXPath": "/xmi:XMI/uml:Model/itsA_itsB" },
    { "id": "e24", "metaClass": "uml:Interface", "name": "iface", "qualifiedName": "系统::iface", "ownerId": null, "childrenIds": [], "stereotypes": [], "attributes": {}, "sourceXPath": "/xmi:XMI/uml:Model/iface" }
  ],
  "relations": [
    { "id": "r1", "metaClass": "uml:Dependency", "kind": "uml:Dependency", "name": "依赖关系", "ownerId": null, "childrenIds": [], "stereotypes": [], "attributes": {}, "sourceXPath": "/xmi:XMI/uml:Model/Dependency_1", "sourceId": "e1", "targetId": "ghost", "endIds": [], "direction": null },
    { "id": "r2", "metaClass": "uml:Association", "kind": "uml:Association", "name": "关联关系", "ownerId": null, "childrenIds": [], "stereotypes": [], "attributes": {}, "sourceXPath": "/xmi:XMI/uml:Model/Association_1", "sourceId": null, "targetId": null, "endIds": [], "direction": null },
    { "id": "r3", "metaClass": "uml:Association", "kind": "uml:Association", "name": "用例关联", "ownerId": null, "childrenIds": [], "stereotypes": [], "attributes": {}, "sourceXPath": "/xmi:XMI/uml:Model/Association_2", "sourceId": "e10", "targetId": "e11", "endIds": [], "direction": null },
    { "id": "r4", "metaClass": "uml:ControlFlow", "kind": "uml:ControlFlow", "name": "", "ownerId": null, "childrenIds": [], "stereotypes": [], "attributes": {}, "sourceXPath": "/xmi:XMI/uml:Model/ControlFlow_1", "sourceId": "e14", "targetId": "e17", "endIds": [], "direction": null },
    { "id": "r5", "metaClass": "uml:Message", "kind": "uml:Message", "name": "evStateChanged", "ownerId": null, "childrenIds": [], "stereotypes": [], "attributes": {}, "sourceXPath": "/xmi:XMI/uml:Model/Message_1", "sourceId": "e18", "targetId": "e18", "endIds": [], "direction": null },
    { "id": "r6", "metaClass": "uml:Message", "kind": "uml:Message", "name": "CheckStatus", "ownerId": null, "childrenIds": [], "stereotypes": [], "attributes": {}, "sourceXPath": "/xmi:XMI/uml:Model/Message_2", "sourceId": "e18", "targetId": "e18", "endIds": [], "direction": null },
    { "id": "r7", "metaClass": "uml:Transition", "kind": "uml:Transition", "name": "", "ownerId": null, "childrenIds": [], "stereotypes": [], "attributes": { "trigger": "启动" }, "sourceXPath": "/xmi:XMI/uml:Model/Transition_1", "sourceId": "e19", "targetId": "e20", "endIds": [], "direction": null },
    { "id": "r8", "metaClass": "uml:Transition", "kind": "uml:Transition", "name": "", "ownerId": null, "childrenIds": [], "stereotypes": [], "attributes": { "trigger": "完成" }, "sourceXPath": "/xmi:XMI/uml:Model/Transition_2", "sourceId": "e20", "targetId": "e19", "endIds": [], "direction": null },
    { "id": "r9", "metaClass": "uml:Connector", "kind": "uml:Connector", "name": "信号连接", "ownerId": null, "childrenIds": [], "stereotypes": [], "attributes": {}, "sourceXPath": "/xmi:XMI/uml:Model/Connector_1", "sourceId": "e7", "targetId": "e8", "endIds": [], "direction": null },
    { "id": "r10", "metaClass": "uml:Connector", "kind": "uml:Connector", "name": "直连部件", "ownerId": null, "childrenIds": [], "stereotypes": [], "attributes": {}, "sourceXPath": "/xmi:XMI/uml:Model/Connector_2", "sourceId": "e5", "targetId": "e9", "endIds": [], "direction": null },
    { "id": "r11", "metaClass": "uml:ControlFlow", "kind": "uml:ControlFlow", "name": "", "ownerId": null, "childrenIds": [], "stereotypes": [], "attributes": { "trigger": "x > 0" }, "sourceXPath": "/xmi:XMI/uml:Model/ControlFlow_2", "sourceId": "e15", "targetId": "e17", "endIds": [], "direction": null }
  ],  "diagrams": [
    { "id": "d1", "metaClass": "uml:Diagram", "type": "Block Definition Diagram", "name": "架构模型", "ownerId": null, "childrenIds": [], "stereotypes": [], "attributes": {}, "sourceXPath": "/xmi:XMI/diagrams/d1", "imageRef": null, "viewIds": ["v1", "v2", "v3", "v4"] },
    { "id": "d2", "metaClass": "uml:Diagram", "type": "Internal Block Diagram", "name": "IBD_ucMissionPrepare", "ownerId": null, "childrenIds": [], "stereotypes": [], "attributes": {}, "sourceXPath": "/xmi:XMI/diagrams/d2", "imageRef": null, "viewIds": ["v5", "v6", "v7", "v8", "v9", "v10"] },
    { "id": "d3", "metaClass": "uml:Diagram", "type": "Use Case Diagram", "name": "系统用例图", "ownerId": null, "childrenIds": [], "stereotypes": [], "attributes": {}, "sourceXPath": "/xmi:XMI/diagrams/d3", "imageRef": null, "viewIds": ["v11", "v12", "v13", "v14", "v15"] },
    { "id": "d4", "metaClass": "uml:Diagram", "type": "Activity Diagram", "name": "任务准备活动", "ownerId": null, "childrenIds": [], "stereotypes": [], "attributes": {}, "sourceXPath": "/xmi:XMI/diagrams/d4", "imageRef": null, "viewIds": ["v16", "v17", "v18", "v19", "v20", "v21"] },
    { "id": "d5", "metaClass": "uml:Diagram", "type": "Sequence Diagram", "name": "任务准备顺序图", "ownerId": null, "childrenIds": [], "stereotypes": [], "attributes": {}, "sourceXPath": "/xmi:XMI/diagrams/d5", "imageRef": null, "viewIds": ["v22", "v23", "v24"] },
    { "id": "d6", "metaClass": "uml:Diagram", "type": "State Machine", "name": "飞行状态机", "ownerId": null, "childrenIds": [], "stereotypes": [], "attributes": {}, "sourceXPath": "/xmi:XMI/diagrams/d6", "imageRef": null, "viewIds": ["v25", "v26", "v27", "v28", "v29"] }
  ],
  "views": [
    { "id": "v1", "diagramId": "d1", "modelElementId": "e1", "kind": "mdElement", "bounds": "10,10,120,60", "waypoints": null, "label": "BlockA", "style": {}, "sourceXPath": "/xmi:XMI/diagrams/d1/views/v1" },
    { "id": "v2", "diagramId": "d1", "modelElementId": "e4", "kind": "mdElement", "bounds": "10,140,200,60", "waypoints": null, "label": "BlockC", "style": {}, "sourceXPath": "/xmi:XMI/diagrams/d1/views/v2" },
    { "id": "v3", "diagramId": "d1", "modelElementId": "e9", "kind": "mdElement", "bounds": "10,240,120,60", "waypoints": null, "label": "SubBlock", "style": {}, "sourceXPath": "/xmi:XMI/diagrams/d1/views/v3" },
    { "id": "v4", "diagramId": "d1", "modelElementId": "e22", "kind": "mdElement", "bounds": "10,340,120,60", "waypoints": null, "label": "BlockD", "style": {}, "sourceXPath": "/xmi:XMI/diagrams/d1/views/v4" },
    { "id": "v5", "diagramId": "d2", "modelElementId": "e5", "kind": "mdElement", "bounds": "20,20,140,80", "waypoints": null, "label": "itsFrame", "style": {}, "sourceXPath": "/xmi:XMI/diagrams/d2/views/v5" },
    { "id": "v6", "diagramId": "d2", "modelElementId": "e6", "kind": "mdElement", "bounds": "20,140,140,80", "waypoints": null, "label": "badPart", "style": {}, "sourceXPath": "/xmi:XMI/diagrams/d2/views/v6" },
    { "id": "v7", "diagramId": "d2", "modelElementId": "e7", "kind": "mdElement", "bounds": "20,260,140,80", "waypoints": null, "label": "pFrame", "style": {}, "sourceXPath": "/xmi:XMI/diagrams/d2/views/v7" },
    { "id": "v8", "diagramId": "d2", "modelElementId": "e8", "kind": "mdElement", "bounds": "20,380,140,80", "waypoints": null, "label": "PortX", "style": {}, "sourceXPath": "/xmi:XMI/diagrams/d2/views/v8" },
    { "id": "v9", "diagramId": "d2", "modelElementId": "r9", "kind": "mdEdge", "bounds": null, "waypoints": "20,80,20,260", "label": "信号连接", "style": {}, "sourceXPath": "/xmi:XMI/diagrams/d2/views/v9" },
    { "id": "v10", "diagramId": "d2", "modelElementId": "r10", "kind": "mdEdge", "bounds": null, "waypoints": "20,200,20,80", "label": "直连部件", "style": {}, "sourceXPath": "/xmi:XMI/diagrams/d2/views/v10" },
    { "id": "v11", "diagramId": "d3", "modelElementId": "e10", "kind": "mdElement", "bounds": "30,40,120,50", "waypoints": null, "label": "ucMissionPrepare", "style": {}, "sourceXPath": "/xmi:XMI/diagrams/d3/views/v11" },
    { "id": "v12", "diagramId": "d3", "modelElementId": "e11", "kind": "mdElement", "bounds": "30,120,120,50", "waypoints": null, "label": "acCommandCenter", "style": {}, "sourceXPath": "/xmi:XMI/diagrams/d3/views/v12" },
    { "id": "v13", "diagramId": "d3", "modelElementId": "e12", "kind": "mdElement", "bounds": "30,200,120,50", "waypoints": null, "label": "ucOrphan", "style": {}, "sourceXPath": "/xmi:XMI/diagrams/d3/views/v13" },
    { "id": "v14", "diagramId": "d3", "modelElementId": "e13", "kind": "mdElement", "bounds": "30,280,120,50", "waypoints": null, "label": "acOrphan", "style": {}, "sourceXPath": "/xmi:XMI/diagrams/d3/views/v14" },
    { "id": "v15", "diagramId": "d3", "modelElementId": "r3", "kind": "mdEdge", "bounds": null, "waypoints": "60,60,60,130", "label": "用例关联", "style": {}, "sourceXPath": "/xmi:XMI/diagrams/d3/views/v15" },
    { "id": "v16", "diagramId": "d4", "modelElementId": "e14", "kind": "mdElement", "bounds": "40,40,150,60", "waypoints": null, "label": "loadLayoutRoute", "style": {}, "sourceXPath": "/xmi:XMI/diagrams/d4/views/v16" },
    { "id": "v17", "diagramId": "d4", "modelElementId": "e15", "kind": "mdElement", "bounds": "40,140,150,60", "waypoints": null, "label": "BadAction", "style": {}, "sourceXPath": "/xmi:XMI/diagrams/d4/views/v17" },
    { "id": "v18", "diagramId": "d4", "modelElementId": "e16", "kind": "mdElement", "bounds": "80,20,30,30", "waypoints": null, "label": "", "style": {}, "sourceXPath": "/xmi:XMI/diagrams/d4/views/v18" },
    { "id": "v19", "diagramId": "d4", "modelElementId": "e17", "kind": "mdElement", "bounds": "80,300,30,30", "waypoints": null, "label": "", "style": {}, "sourceXPath": "/xmi:XMI/diagrams/d4/views/v19" },
    { "id": "v20", "diagramId": "d4", "modelElementId": "r4", "kind": "mdEdge", "bounds": null, "waypoints": "80,100,80,300", "label": "", "style": {}, "sourceXPath": "/xmi:XMI/diagrams/d4/views/v20" },
    { "id": "v21", "diagramId": "d4", "modelElementId": "r11", "kind": "mdEdge", "bounds": null, "waypoints": "80,200,80,300", "label": "", "style": {}, "sourceXPath": "/xmi:XMI/diagrams/d4/views/v21" },
    { "id": "v22", "diagramId": "d5", "modelElementId": "e18", "kind": "mdElement", "bounds": "60,30,100,400", "waypoints": null, "label": "llBlockA", "style": {}, "sourceXPath": "/xmi:XMI/diagrams/d5/views/v22" },
    { "id": "v23", "diagramId": "d5", "modelElementId": "r5", "kind": "mdEdge", "bounds": null, "waypoints": "60,120,60,120", "label": "evStateChanged", "style": {}, "sourceXPath": "/xmi:XMI/diagrams/d5/views/v23" },
    { "id": "v24", "diagramId": "d5", "modelElementId": "r6", "kind": "mdEdge", "bounds": null, "waypoints": "60,160,60,160", "label": "CheckStatus", "style": {}, "sourceXPath": "/xmi:XMI/diagrams/d5/views/v24" },
    { "id": "v25", "diagramId": "d6", "modelElementId": "e19", "kind": "mdElement", "bounds": "40,40,120,60", "waypoints": null, "label": "stReady", "style": {}, "sourceXPath": "/xmi:XMI/diagrams/d6/views/v25" },
    { "id": "v26", "diagramId": "d6", "modelElementId": "e20", "kind": "mdElement", "bounds": "40,140,120,60", "waypoints": null, "label": "stGo", "style": {}, "sourceXPath": "/xmi:XMI/diagrams/d6/views/v26" },
    { "id": "v27", "diagramId": "d6", "modelElementId": "e21", "kind": "mdElement", "bounds": "40,240,120,60", "waypoints": null, "label": "stLonely", "style": {}, "sourceXPath": "/xmi:XMI/diagrams/d6/views/v27" },
    { "id": "v28", "diagramId": "d6", "modelElementId": "r7", "kind": "mdEdge", "bounds": null, "waypoints": "80,100,80,140", "label": "启动", "style": {}, "sourceXPath": "/xmi:XMI/diagrams/d6/views/v28" },
    { "id": "v29", "diagramId": "d6", "modelElementId": "r8", "kind": "mdEdge", "bounds": null, "waypoints": "80,200,80,140", "label": "完成", "style": {}, "sourceXPath": "/xmi:XMI/diagrams/d6/views/v29" }
  ],
  "issues": [
    { "code": "DANGLING_REFERENCE", "severity": "error", "message": "Unresolved reference: ghost", "xpath": null, "elementId": "r1", "referenceId": "ghost" },
    { "code": "PARSE_WARNING", "severity": "warning", "message": "解析器自定义警告", "xpath": null, "elementId": "x", "referenceId": null }
  ],
  "statistics": { "elements": 24, "relations": 11, "diagrams": 6, "views": 29, "danglingReferences": 1, "duplicateIds": 1 }
}`);

    /* ---------- 状态 ---------- */
    let currentModel = null;
    let currentModelText = null;
    let modelOperations = 0;
    const logs = [];
    const viewer = { zoom: 1, tx: 0, ty: 0, dragging: false, lastX: 0, lastY: 0 };
    let shownDiagramId = null;   // 当前图查看器正在展示的图 id
    let shownDiagramHighlight = "null";
    let currentIssues = [];      // 最近一次校验的问题列表（右键菜单按行号取回原始数据）
    let keepIssueMarksVisible = true;
    let focusedIssueIndex = null;
    function refreshDiagramMarks() {
        const svg = $("#viewer-svg");
        if (!svg) return;
        svg.querySelectorAll(".diagram-status-mark").forEach(node => node.remove());
        const severityRank = { BLOCKER: 4, ERROR: 3, WARNING: 2, INFO: 1 };
        const severityColor = { BLOCKER: "#a21caf", ERROR: "#d62828", WARNING: "#d97706", INFO: "#2563eb" };
        const issueSeverityById = new Map();
        currentIssues.forEach(issue => {
            const issueId = String(issue.elementId || "");
            const issueLevel = String(issue.severity || "").toUpperCase();
            if (issueId && severityColor[issueLevel] && severityRank[issueLevel] > (severityRank[issueSeverityById.get(issueId)] || 0)) issueSeverityById.set(issueId, issueLevel);
        });
        const focusedIssue = focusedIssueIndex == null ? null : currentIssues[focusedIssueIndex];
        const focusedId = focusedIssue && String(focusedIssue.elementId || "");
        const focusedSeverity = focusedIssue && String(focusedIssue.severity || "").toUpperCase();
        const selected = viewer.hl && String(viewer.hl.id);
        svg.querySelectorAll("g[data-eid][data-vid]").forEach(group => {
            const id = group.getAttribute("data-eid");
            const vid = group.getAttribute("data-vid");
            const semanticId = group.getAttribute("data-semantic-id");
            const viewKeys = [id, vid, "diagram-link:" + vid, semanticId];
            const issueId = viewKeys.find(key => key && issueSeverityById.has(key));
            const severity = issueId && issueSeverityById.get(issueId);
            const focused = !!focusedIssue && viewKeys.includes(focusedId);
            const issueMark = !!severity && (keepIssueMarksVisible || focused);
            const markSeverity = !keepIssueMarksVisible && focused ? focusedSeverity : severity;
            if (!issueMark && id !== selected && vid !== selected && "diagram-link:" + vid !== selected && (!semanticId || semanticId !== selected)) return;
            const mark = document.createElementNS("http://www.w3.org/2000/svg", "g");
            mark.setAttribute("class", "diagram-status-mark");
            mark.setAttribute("pointer-events", "none");
            const active = selected != null && (viewer.hl.viewId ? String(viewer.hl.viewId) === vid :
                (id === selected || vid === selected || "diagram-link:" + vid === selected || semanticId === selected));
            if (!issueMark && !active) return;
            const color = issueMark ? severityColor[markSeverity] : "#111111";
            if (group.getAttribute("data-kind") === "relation") {
                const line = group.querySelector("[data-edge-ink], polyline, path[fill=none]");
                if (!line) return;
                const clone = line.cloneNode(false);
                clone.removeAttribute("marker-start"); clone.removeAttribute("marker-end");
                clone.setAttribute("stroke", color); clone.setAttribute("stroke-width", "3");
                clone.setAttribute("vector-effect", "non-scaling-stroke");
                if (issueMark && active) {
                    clone.setAttribute("stroke-width", "7"); mark.appendChild(clone);
                    const black = clone.cloneNode(false); black.setAttribute("stroke", "#111111"); black.setAttribute("stroke-width", "2"); mark.appendChild(black);
                } else mark.appendChild(clone);
            } else {
                const sourceView=(currentModel.views||[]).find(v=>String(v.id)===vid);
                const associationRole=isAssociationRoleView(sourceView,associationRoleIdsForDiagram(sourceView&&sourceView.diagramId));
                const shape = Array.from(group.children).find(node => /^(rect|ellipse|circle|polygon|path|polyline|line)$/.test(node.localName));
                if (!shape) return;
                const boxes = Array.from(group.children).filter(node => /^(rect|ellipse|circle|polygon|path|polyline|line)$/.test(node.localName)).map(node => node.getBBox());
                const x = Math.min(...boxes.map(b => b.x)), y = Math.min(...boxes.map(b => b.y));
                const b = {x, y, width:Math.max(...boxes.map(b => b.x + b.width)) - x, height:Math.max(...boxes.map(b => b.y + b.height)) - y};
                if (!b.width && !b.height) return;
                if(associationRole){
                    const box=shape.cloneNode(false);
                    box.setAttribute("fill","none");box.setAttribute("stroke",color);
                    box.setAttribute("stroke-width",issueMark?"2.5":"1.6");box.setAttribute("vector-effect","non-scaling-stroke");
                    mark.appendChild(box);
                    if(issueMark&&active){const black=box.cloneNode(false);black.setAttribute("stroke","#111111");black.setAttribute("stroke-width","1.2");mark.appendChild(black);}
                }else{
                    const box = document.createElementNS("http://www.w3.org/2000/svg", "rect");
                    // Keep an issue frame just outside the selection frame without a visible gap.
                    const padding = issueMark && active ? 2.75 : 0;
                    box.setAttribute("x", b.x - padding); box.setAttribute("y", b.y - padding);
                    box.setAttribute("width", b.width + padding * 2); box.setAttribute("height", b.height + padding * 2);
                    if (shape.hasAttribute("rx")) box.setAttribute("rx", shape.getAttribute("rx"));
                    box.setAttribute("fill", "none"); box.setAttribute("stroke", color);
                    box.setAttribute("stroke-width", issueMark ? "3.5" : "2"); box.setAttribute("vector-effect", "non-scaling-stroke");
                    mark.appendChild(box);
                    if (issueMark && active) {
                        const black = box.cloneNode(false);
                        black.setAttribute("x", b.x); black.setAttribute("y", b.y);
                        black.setAttribute("width", b.width); black.setAttribute("height", b.height);
                        black.setAttribute("stroke", "#111111"); black.setAttribute("stroke-width", "2");
                        mark.appendChild(black);
                    }
                }
            }
            group.appendChild(mark);
        });
    }
    const LEFT_COLLAPSED_W = 36;
    const RIGHT_COLLAPSED_W = 36;
    const LEFT_MIN = 170, LEFT_MAX = 480;
    const LAYOUT_REV = 2;
    /* 右栏要能铺开「级别|编号|规则名|元素|描述|XPath」六列，560 px 不够：上限放到 900。
       实际拖动时再按当次视口夹紧（给画布留 VIEWER_MIN_W），免得把中间区域挤没。 */
    const RIGHT_MIN = 240, RIGHT_MAX = 900;
    const VIEWER_MIN_W = 420;

    /* ---------- 小工具 ---------- */
    function kv(k, v) {
        return "<div class='kv'><span class='k'>" + esc(k) + "</span><span class='v'>" + esc(v) + "</span></div>";
    }

    function overviewCard(label, value, cls) {
        return "<div class='overview-card" + (cls ? " " + cls : "") + "'><span class='oc-value'>" +
            esc(value) + "</span><span class='oc-label'>" + esc(label) + "</span></div>";
    }

    function overviewGroup(title, inner) {
        return "<section class='overview-group'><h4>" + esc(title) + "</h4>" + inner + "</section>";
    }

    function topKinds(items, keyOf, limit) {
        const counts = new Map();
        (items || []).forEach(item => {
            const key = String(keyOf(item) || "未分类").replace(/^uml:/, "");
            counts.set(key, (counts.get(key) || 0) + 1);
        });
        return Array.from(counts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, limit || 5);
    }

    function kindBars(rows, total, labelOf) {
        if (!rows.length) return "<p class='overview-empty'>暂无数据</p>";
        const max = Math.max.apply(null, rows.map(r => r[1]));
        /* 统计条目的值仍是解析产物里的英文元类/图类型，只在显示时折成中文；
           计数与排序必须继续用原值，避免 StateMachine / "State Machine" 这类
           译名相同的键被提前合并。 */
        return "<div class='kind-bars'>" + rows.map(r => {
            const label = labelOf ? labelOf(r[0]) : r[0];
            return "<div class='kind-row'><span class='kind-name' title='" + esc(label) + "'>" + esc(label) +
                "</span><span class='kind-track'><i style='width:" + Math.max(4, Math.round(r[1] * 100 / max)) +
                "%'></i></span><b>" + r[1] + "</b><small>" + (total ? Math.round(r[1] * 100 / total) : 0) + "%</small></div>";
        }).join("") + "</div>";
    }

    function log(action, detail, ok) {
        logs.unshift({ time: fmtDate(Date.now()), action: action, detail: detail, ok: ok !== false });
        renderLog();
    }

    /* ---------- 左侧页签切换 ---------- */
    function switchLeftTab(tab) {
        document.querySelectorAll("#left-body .tabs span").forEach(s => s.classList.remove("active"));
        document.querySelector("#left-body .tabs span[data-ltab='" + tab + "']").classList.add("active");
        ["tree", "stats", "info"].forEach(t => {
            const el = $("#ltab-" + t);
            const tree = $("#tree-wrap");
            if (t === "tree") {
                tree.style.display = tab === "tree" ? "" : "none";
            } else if (el) {
                el.style.display = tab === t ? "" : "none";
                el.classList.toggle("active", tab === t);
            }
        });
        if (tab === "stats") renderModelStats();
        if (tab === "info") renderModelInfo();
    }

    /* ---------- 右侧页签切换 ---------- */
    function switchRightTab(tab) {
        document.querySelectorAll("#right-body .tabs span").forEach(s => s.classList.remove("active"));
        document.querySelector("#right-body .tabs span[data-rtab='" + tab + "']").classList.add("active");
        ["props", "issues", "rules", "log"].forEach(t => {
            const el = $("#rtab-" + t);
            if (el) el.classList.toggle("active", tab === t);
        });
    }

    /* ---------- 渲染：模型树 / 信息 / 统计 ---------- */
    function renderTree() {
        const wrap = $("#tree-wrap");
        wrap.innerHTML = buildTree(currentModel);
        bindTreeToggle(wrap);
        bindTreeSelect(wrap, sel => selectTreeItem(sel.kind, sel.id));
        bindTreeOpen(wrap, li => {
            if (li.dataset.kind === "diagram") {
                const diagram = (currentModel.diagrams || []).find(d => String(d.id) === String(li.dataset.id));
                if (diagram) openDiagram(diagram);
                return;
            }
            treeToggleRow(li);
        });
        if (!wrap.__treeSaveBound) {
            wrap.__treeSaveBound = true;
            wrap.addEventListener("click", e => {
                if (e.target.closest(".toggle")) treeSaveExpanded();
            });
        }
    }

    function renderModelInfo() {
        const m = currentModel;
        const el = $("#ltab-info");
        if (!m) { el.innerHTML = "<p class='muted' style='padding:8px 10px;'>暂无数据</p>"; return; }
        const s = m.source || {};
        const parserIssues = (m.issues || []).length;
        const fileName = s.fileName || "未命名模型";
        el.innerHTML = "<div class='model-summary'><div class='ms-file' title='" + esc(fileName) + "'>" +
            ico("folder") + "<div><b>" + esc(fileName) + "</b><small>当前已载入的模型解析结果</small></div></div></div>" +
            overviewGroup("来源信息", kv("模型 ID", m.id || "-") +
                kv("文件格式", s.format || s.fileType || "-") +
                kv("字符编码", s.encoding || "-") +
                kv("XMI 版本", s.xmiVersion || "-") +
                kv("建模工具版本", s.productVersion || "-")) +
            overviewGroup("解析状态", "<div class='overview-cards compact'>" +
                overviewCard("解析器问题", parserIssues, parserIssues ? "danger" : "ok") +
                overviewCard("模型完整性", parserIssues ? "需检查" : "正常", parserIssues ? "danger" : "ok") +
                "</div>");
    }

    function renderModelStats() {
        const m = currentModel;
        const el = $("#ltab-stats");
        if (!m) { el.innerHTML = "<p class='muted' style='padding:8px 10px;'>暂无数据</p>"; return; }
        const st = m.statistics || {};
        const num = (k, fallback) => (st[k] != null ? st[k] : fallback);
        const totals = {
            elements: num("elements", (m.elements || []).length),
            relations: num("relations", (m.relations || []).length),
            diagrams: num("diagrams", (m.diagrams || []).length),
            views: num("views", (m.views || []).length)
        };
        const dangling = num("danglingReferences", 0);
        const duplicates = num("duplicateIds", 0);
        el.innerHTML = overviewGroup("规模概览", "<div class='overview-cards'>" +
                overviewCard("元素", totals.elements) + overviewCard("关系", totals.relations) +
                overviewCard("图", totals.diagrams) + overviewCard("视图", totals.views) + "</div>") +
            overviewGroup("完整性检查", "<div class='overview-cards compact'>" +
                overviewCard("悬空引用", dangling, dangling ? "danger" : "ok") +
                overviewCard("重复 ID", duplicates, duplicates ? "danger" : "ok") + "</div>") +
            overviewGroup("主要元素类型", kindBars(topKinds(m.elements, x => x.metaClass, 5), totals.elements, cnType)) +
            overviewGroup("图类型分布", kindBars(topKinds(m.diagrams, x => x.type || x.metaClass, 5), totals.diagrams, cnDiagramType));
    }

    function renderStatusbar() {
        renderModelSelect();
        const m = currentModel;
        if (!m) {
            $("#sb-counts").innerHTML = "元素 <b>0</b> · 关系 <b>0</b> · 图 <b>0</b> · 视图 <b>0</b>";
            return;
        }
        const st = m.statistics || {};
        $("#sb-counts").innerHTML = "元素 <b>" + (st.elements || (m.elements || []).length) + "</b>" +
            " · 关系 <b>" + (st.relations || (m.relations || []).length) + "</b>" +
            " · 图 <b>" + (st.diagrams || (m.diagrams || []).length) + "</b>" +
            " · 视图 <b>" + (st.views || (m.views || []).length) + "</b>";
    }

    /** 工具栏「模型」下拉框：列出本会话已导入模型，选谁切谁；尾部附常用操作 */
    function renderModelSelect() {
        const sel = $("#model-select");
        if (!sel) return;
        const entries = importedModels.slice();
        let curVal = currentImportKey;
        // 按模型 id 归并当前模型：JSON 粘贴进来的模型可能和库里某条是同一份
        if (currentModel && !entries.some(x => x.key === curVal)) {
            const mid = currentModel.id;
            const byId = mid ? entries.find(x => x.modelId === mid) : null;
            if (byId) {
                curVal = byId.key;
            } else {
                // 列表里没有（清空列表后 / 全新 JSON），补一个仅展示的合成项，免得下拉框看不到当前是谁
                entries.push({
                    key: "__current__",
                    fileName: (currentModel.source && currentModel.source.fileName) || currentModel.id || "当前模型",
                    model: currentModel,
                    synthetic: true
                });
                curVal = "__current__";
            }
        }
        if (!currentModel) curVal = "";
        let html = "";
        if (curVal === "") {
            html += "<option value=\"\" selected>" +
                (importedModels.length ? "— 选择模型载入工作台 —" : "（尚未导入模型）") + "</option>";
        }
        entries.forEach(entry => {
            // 选项里只放文件名：元素/图数量在下拉框那种宽度里会把名字挤掉，用户认的是名字。
            // 详情仍然可查——鼠标悬停看 title，载入后状态栏也有一份。
            const el = entry.elements != null ? entry.elements : 0;
            const dg = entry.diagrams != null ? entry.diagrams : 0;
            html += "<option value=\"" + esc(entry.key) + "\"" + (entry.key === curVal ? " selected" : "") +
                " title=\"" + esc(entry.fileName + "（" + el + " 元素 · " + dg + " 图）") + "\">" +
                esc(entry.fileName) + "</option>";
        });
        if (importedModels.length) html += "<option value=\"__clear_models__\">清空模型列表…</option>";
        sel.innerHTML = html;
        sel.disabled = false;
        sel.classList.toggle("has-multi", importedModels.length > 1);
        sel.title = (importedModels.length > 1
            ? "已导入 " + importedModels.length + " 个模型，下拉切换"
            : (currentModel ? "当前模型" : "尚未导入模型，点工具栏「导入模型文件」开始"))
            + (importedModels.length ? "；下拉末尾可清空模型列表" : "");
    }

    /* ---------- 图查看器（按解析结果 views 数据绘制 SVG，替代占位图） ---------- */
    const NUM_RE = /-?\d+(?:\.\d+)?/g;
    function tokenNumbers(text) {
        if (text == null) return [];
        const m = String(text).match(NUM_RE);
        return m ? m.map(Number) : [];
    }
    function parseBounds(bounds) {
        const n = tokenNumbers(bounds);
        if (n.length < 4) return null;
        return { x: n[0], y: n[1], w: n[2], h: n[3] };
    }
    function parsePoints(waypoints) {
        const n = tokenNumbers(waypoints);
        const pts = [];
        for (let i = 0; i + 1 < n.length; i += 2) {
            if (isFinite(n[i]) && isFinite(n[i + 1])) pts.push({ x: n[i], y: n[i + 1] });
        }
        return pts;
    }
    function isEdgeView(v) {
        const k = String(v.kind || "");
        // 图的结构记录不是关系；节点的替代视图也不能因名字含 Connector 就当成线。
        if (v.presentationKind === "diagram-structure") return false;
        if (v.modelElementScope === "element" && parseBounds(v.bounds) && !edgePoints(v).length && !/Edge/i.test(k)) return false;
        if (/Edge|mdEdge/i.test(k)) return true;
        if (/(Association|Dependency|Connector|ControlFlow|ObjectFlow|CommunicationPath|Message|Transition|Realization|Abstraction|Usage|Instantiation|Generalization|InterfaceRealization)/i.test(k)) return true;
        const w = String(v.waypoints || "").trim();
        const b = String(v.bounds || "").trim();
        if (w) return true;
        // 真实 MagicDraw：连线折线存放在 bounds 里，以分号分隔多段
        if (b && b.split(";").length > 1) return true;
        return false;
    }
    function isShapeView(v) {
        return !isEdgeView(v);
    }
    /**
     * 连线端点记号（ConnectorEnd / Role）：MagicDraw 里只是连接线两端的小方块，
     * 解析结果只给出 10x10 的矩形位置，没有折线也没有 source/target。
     * 不作为独立线绘制；关联 Role 保留源矩形作透明命中区，选中真实 Property。
     */
    function isEndpointGlyph(v) {
        return /(^|:)(ConnectorEnd|AssociationEnd|Role|ExtensionEnd)$/.test(String(v.kind || ""));
    }
    function associationRoleIdsForDiagram(diagramId) {
        const ids=new Set(),key=String(diagramId);
        (currentModel&&currentModel.views||[]).filter(v=>String(v.diagramId)===key).forEach(v=>{
            if(/(^|:)Role$/.test(String(v.kind||""))&&v.modelElementId!=null)ids.add(String(v.modelElementId));
            mdSourceList(v,"mdAssociationEnds").forEach(end=>{if(end&&end.id)ids.add(String(end.id));});
        });
        return ids;
    }
    function isAssociationRoleView(v, roleIds) {
        if(!v||!roleIds||!roleIds.has(String(v.modelElementId)))return false;
        return /(^|:)Role$/.test(String(v.kind||"")) ||
            /^(TextBox|TextBoxWithIcon)$/.test(String(v.kind||""));
    }
    function associationRoleHitSvg(v) {
        const b=parseBounds(v.bounds);if(!b)return "";
        return '<g data-kind="element" data-eid="'+esc(v.modelElementId||"")+'" data-vid="'+esc(v.id||"")+'" data-association-role-hit="true">'+
            '<rect x="'+b.x+'" y="'+b.y+'" width="'+b.w+'" height="'+b.h+'" fill="transparent" stroke="none" pointer-events="all"><title>选择关联端</title></rect></g>';
    }
    function isHiddenClassifierAttributeView(v) {
        // 这类记录是分类器属性栏的子项而非独立形状；父分类器已从模型所有权关系绘制这些行。
        return String(v && v.style && v.style.mdVisible) === "false" ||
            /(?:^|\/)[^/]+_compartmentChildren(?:\/|$)/.test(String(v && v.sourceXPath || ""));
    }
    function isNoteAnchorView(v) {
        // NoteAnchor 的语义引用不一定代表线的两个几何端点。
        if (/(^|:)NoteAnchor$/i.test(String(v && v.kind || ""))) return true;
        const relation = v && refOf(v.modelElementId);
        return /(^|:)NoteAnchor$/i.test(String(relation && (relation.metaClass || relation.kind) || ""));
    }
    /** 折线点：优先 waypoints；bounds 只有在含分号时才是折线，否则是 x,y,w,h 矩形 */
    function edgePoints(v) {
        const wp = parsePoints(v.waypoints);
        if (wp.length >= 2) return wp;
        const segs = String(v.bounds || "").split(";").filter(s => s.trim());
        const pts = segs.length >= 2 ? parsePoints(v.bounds) : [];
        if (!pts.length && v.kind === "TransitionToSelf" && /^[0-3]$/.test(String((v.style || {}).mdSelfTransitionSide))) {
            const b = parseBounds(v.bounds), side = Number(v.style.mdSelfTransitionSide);
            if (b && b.w > 0 && b.h > 0) {
                const corners = [{x:b.x,y:b.y+b.h},{x:b.x,y:b.y},{x:b.x+b.w,y:b.y},{x:b.x+b.w,y:b.y+b.h}];
                return corners.map((_,i)=>corners[(i+side)%4]);
            }
        }
        return mdGeneralizationTreePoints(v, pts) || pts;
    }
    function mdConnectorTree(v, pts) {
        if (!/(^|:)(Generalization|ContainmentLink)$/.test(String(v.kind || ""))) return null;
        const raw = (v.style || {}).mdConnectorTree || (v.style || {}).mdGeneralizationTree;
        if (!raw) return null;
        let tree;
        try { tree = JSON.parse(raw); } catch (_) { return null; }
        const base = tree && parseBounds(tree.baseBounds);
        if (!base || base.w <= 0 || base.h <= 0 || !tree.id || pts.length < 2 ||
            !["verticalBarX", "verticalBarY", "horizontalBarLeft", "horizontalBarRight", "horizontalBarY"]
                .every(key => tree[key] != null && String(tree[key]).trim() !== "" && Number.isFinite(Number(tree[key])))) return null;
        const barY = Number(tree.horizontalBarY), left = Number(tree.horizontalBarLeft), right = Number(tree.horizontalBarRight);
        const onBar = p => Math.abs(p.y - barY) < 0.1 && p.x >= Math.min(left, right) - 0.1 && p.x <= Math.max(left, right) + 0.1;
        if (onBar(pts[0]) === onBar(pts[pts.length - 1])) return null;
        return {...tree, kind:v.kind, barY, left, right, stemX:base.x + Number(tree.verticalBarX), stemY:Number(tree.verticalBarY),
            branch:dedupePts(onBar(pts[0]) ? pts.slice().reverse() : pts)};
    }
    // Keep a complete logical path for hit testing and temporary edits; paint the shared Tree once.
    function mdGeneralizationTreePoints(v, pts) {
        const tree = mdConnectorTree(v, pts);
        return tree ? dedupePts(tree.branch.concat([{x:tree.stemX,y:tree.barY},{x:tree.stemX,y:tree.stemY}])) : null;
    }
    /* 并掉完全重合的相邻点，并滤掉非数值/NaN 坐标。解析层只保证「有坐标的点」合法，
     * 不保证点与点不重复——某些导出器会把同一个落点写两遍（如「160,125; 160,125」），
     * 长度仍是 2，能骗过 length>=2 的检查混进管线，却让下游取末段方向时读到零长度。 */
    function dedupePts(pts) {
        const out = [];
        for (const p of (pts || [])) {
            if (!p || typeof p.x !== "number" || typeof p.y !== "number") continue;
            if (!isFinite(p.x) || !isFinite(p.y)) continue;
            const t = out[out.length - 1];
            if (t && t.x === p.x && t.y === p.y) continue;
            out.push(p);
        }
        return out;
    }
    function refOf(id) {
        if (id == null) return null;
        return elIndex().get(String(id)) || null;
    }
    /*
     * MagicDraw 外观常量。取值来自 CAMEO 工程包 symbolStyles 里解析后的生效样式：
     * 该模型几乎不覆写元素级样式，所以下面这套就是 MagicDraw 的默认画法。
     */
    const MD_PEN = "#424242";
    /* 每次改动渲染逻辑都要改这里，状态栏会显示出来——用来一眼确认页面跑的是哪一版脚本 */
    const MD_BUILD = "渲染 2026-12-04-18";
    const MD_TYPES = {
        Class:              { shape: "classifier", fill: "#FFCC99", stroke: "#99795C" },
        Stereotype:         { shape: "classifier", fill: "#FFFFCC", stroke: "#99995C" },
        Part:               { shape: "rect", fill: "#FFF0B4", stroke: "#998D5C" },
        Property:           { shape: "rect", fill: "#FFF0B4", stroke: "#998D5C" },
        Port:               { shape: "port", fill: "#BDD2C1", stroke: "#5C9967" },
        FullPort:           { shape: "port", fill: "#BDD2C1", stroke: "#5C9967" },
        ProxyPort:          { shape: "port", fill: "#BDD2C1", stroke: "#5C9967" },
        FlowPort:           { shape: "port", fill: "#BDD2C1", stroke: "#5C9967" },
        Role:               { shape: "port", fill: "#BDD2C1", stroke: "#5C9967" },
        State:              { shape: "rounded", fill: "#FFFFCC", stroke: "#99995C" },
        Region:             { shape: "region", fill: "#FFFFFF", stroke: "#99995C" },
        OpaqueAction:       { shape: "rounded", fill: "#E1E1C3", stroke: "#99995C" },
        CallBehaviorAction: { shape: "rounded", fill: "#E1E1C3", stroke: "#99995C" },
        AcceptEventAction:  { shape: "rounded", fill: "#E1E1C3", stroke: "#99995C" },
        SendSignalAction:   { shape: "sendSignal", fill: "#E1E1C3", stroke: "#99995C" },
        Pin:                { shape: "port", fill: "#E1E1C3", stroke: "#99995C" },
        InputPin:           { shape: "port", fill: "#E1E1C3", stroke: "#99995C" },
        OutputPin:          { shape: "port", fill: "#E1E1C3", stroke: "#99995C" },
        Package:            { shape: "package", fill: "#D4DDFF", stroke: "#6D7899" },
        Comment:            { shape: "note", fill: "#F4F4F4", stroke: "#424242" },
        Note:               { shape: "note", fill: "#FFF0B4", stroke: "#998D5C" },
        Actor:              { shape: "actor", fill: "#FFFFCC", stroke: "#99995C" },
        UseCase:            { shape: "ellipse", fill: "#FFFFCC", stroke: "#99995C" },
        Component:          { shape: "classifier", fill: "#FFFFCC", stroke: "#99995C" },
        Node:               { shape: "cube", fill: "#FFFFCC", stroke: "#99995C" },
        TextBox:            { shape: "label" },
        TextBoxWithIcon:    { shape: "label" },
        Operation:          { shape: "label" },
        DiagramFrame:       { shape: "frame" },
        diagramRepresentation: { shape: "frame" },
        DiagramShape:       { shape: "nested", fill: "#FFFFCC", stroke: "#99995C" }
    };
    /* 视图 kind 不含义时按 metaClass / 构造型兜底 */
    const MD_META = [
        [/(ProxyPort|FullPort|FlowPort|Port)$/, "Port"],
        [/:(ExtensionEnd|Property)$/, "Property"],
        [/:(Package|Profile)$/, "Package"],
        [/:(State)$/, "State"],
        [/:(Region)$/, "Region"],
        [/:(Comment)$/, "Comment"],
        [/(OpaqueAction|CallBehaviorAction|AcceptEventAction|SendSignalAction)$/, "OpaqueAction"],
        [/Pin$/, "Pin"],
        [/:(Class|DataType)$/, "Class"],
        [/:(Actor)$/, "Actor"],
        [/:(UseCase)$/, "UseCase"],
        [/:(Component)$/, "Component"],
        [/:(Node|Device)$/, "Node"],
        [/:(Interface|Enumeration|Signal|Artifact|Instance|Object)$/, "Class"],
        [/:(Constraint)$/, "Comment"],
        [/:(Lifeline|ExecutionOccurrenceSpecification|DestructionOccurrenceSpecification)$/, "Part"],
        [/(InitialNode|ActivityFinalNode|FlowFinalNode|FinalState|Pseudostate|DecisionNode|MergeNode|JoinNode|ForkNode)$/, "node"]
    ];
    function mdStyle(el, kind) {
        const vk = String(kind || "");
        if (vk === "SwimlaneHeader") return { shape: "swimlane", fill: "none", stroke: "#000000" };
        if (/Interruptib(?:l)?eActivityRegion/.test(vk) || /InterruptibleActivityRegion$/.test(String(el && el.metaClass || ""))) return { shape: "interruptible" };
        if (vk === "SignalAction" && /AcceptEventAction$/.test(String(el && el.metaClass || ""))) return { shape: "acceptEvent", fill: "#E1E1C3" };
        if (/SendSignalAction$/.test(String(el && el.metaClass || ""))) return MD_TYPES.SendSignalAction;
        // 顺序图中的同一 Lifeline 有头框、虚线和多个激活框，必须按视图角色绘制。
        if (vk === "SequenceLifeline") return { shape: "lifelineHead" };
        if (vk === "LifeLineLine") return { shape: "lifeline" };
        if (vk === "Activation") return { shape: "activation", fill: "#ffffff" };
        if (vk === "FlowConnector") return { shape: "flowConnector" };
        if (vk === "Action" && /Action$/.test(String(el && el.metaClass || ""))) return MD_TYPES.OpaqueAction;
        if (/^(CombinedFragment|InteractionOperand|InteractionUse)$/.test(vk)) return { shape: "interaction", kind: vk };
        if (/diagramRepresentation|DiagramFrame|uml:Diagram/i.test(vk) && !/Edge|Connector/i.test(vk)) {
            return MD_TYPES.DiagramFrame;
        }
        const classifier = vk === 'Class' || !MD_TYPES[vk] && /:(Class|DataType)$/.test(String(el?.metaClass || ''));
        const stereotypes = (el?.stereotypes || []).map(s=>String(s).toLowerCase());
        // Profile defaults precede the UML Class default; saved local colors still override below.
        if (classifier && stereotypes.includes('requirement')) return {...MD_TYPES.Class,fill:'#FEEBE8'};
        if (classifier && stereotypes.some(s=>/^(block|constraintblock|interfaceblock)$/.test(s))) return {...MD_TYPES.Class,fill:'#DDCD9E'};
        if (MD_TYPES[vk]) return MD_TYPES[vk];
        const meta = String((el && el.metaClass) || "");
        for (const [re, key] of MD_META) if (re.test(meta)) return MD_TYPES[key] || { shape: "node", fill: "#FFFFFF" };
        const st = ((el && el.stereotypes) || []).map(s => String(s).toLowerCase());
        if (st.some(s => /^(port|proxyport|fullport|flowport)$/.test(s))) return MD_TYPES.Port;
        if (st.includes("block")) return MD_TYPES.Class;
        if (st.includes("actor")) return MD_TYPES.Actor;
        if (st.includes("usecase")) return MD_TYPES.UseCase;
        if (st.includes("component")) return MD_TYPES.Component;
        if (st.includes("node") || st.includes("device")) return MD_TYPES.Node;
        if (st.some(s => /^(interface|enumeration|datatype|signal|artifact|instance)$/.test(s))) return MD_TYPES.Class;
        return { shape: "rect", fill: "#FFFFCC", stroke: "#424242" };
    }
    /* 原生填充渐变按符号外框的两个对角定义。 */
    let mdGradUsed = null;
    /* 显式源填色与默认调色板填色的渐变必须各自独立标识：同一色值可能既是某图形的源显式
     * FILL_COLOR，又是另一图形的默认色（甚至大小写完全相同）。共用一个 gradient id 会让
     * 其中一类按自己的规则生成的第二色污染另一类。下面两个集合分别记录两类实际用到的填色，
     * 只在 buildDiagramSvg 写 defs 时使用；mdSrc: 前缀只随本图元 style.fill 传到 mdPaint。 */
    let mdSrcGradFills = null;
    let mdDefGradFills = null;
    function mdMix(hex, towardWhite) {
        const n = parseInt(hex.slice(1), 16);
        const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v =>
            Math.round(v + (towardWhite > 0 ? (255 - v) * towardWhite : -v * (-towardWhite))));
        return "#" + c.map(v => Math.max(0, Math.min(255, v)).toString(16).padStart(2, "0")).join("");
    }
    /* 源显式色的渐变第二色：逐通道 min(floor(c / 0.7), 255)，即 java.awt.Color.brighter()
     * 在通道值 >=3 时的缩放步；纯红 (255,0,0) 各通道已是极值，提亮后仍是纯红。
     * 原生证据：188 张原生导出 SVG 的 2696 个两端渐变中，2379 个逐通道吻合本式。
     * 限制：brighter() 另有纯黑 → (3,3,3) 灰、通道 1/2 先抬到 3 两个特例；本模型原生渐变
     * 没有以黑色或 1/2 通道为首色的样本，未获原生证据，故不实现这两支，本函数只到缩放步。
     * 另 317 个近白首色的原生第二色比提亮值更保守，不在源显式色（红/浅红）范围内。 */
    function mdGradientEnd(fill) {
        const n = parseInt(String(fill).slice(1), 16);
        if (!Number.isFinite(n)) return fill;
        const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255]
            .map(v => Math.min(255, Math.floor(v / 0.7)));
        return "#" + c.map(v => v.toString(16).padStart(2, "0")).join("");
    }
    function mdPaint(fill) {
        if (!fill || fill === "none") return fill;
        // 源显式 FILL_COLOR 的填色由 shapeSvg 加 mdSrc: 前缀；前缀只用于选 id 与记录集合，
        // 写进 defs / SVG 的一律是剥离前缀后的纯色。显式色走 mdgs…，默认色走 mdg…。
        // 先剥离再判断 mdGradUsed：直接调 shapeSvg 的离线断言没有渐变上下文，仍要拿到纯色。
        const src = typeof fill === "string" && fill.slice(0, 6) === "mdSrc:";
        if (src) fill = fill.slice(6);
        if (!mdGradUsed) return fill;
        mdGradUsed.add(fill);
        (src ? mdSrcGradFills : mdDefGradFills).add(fill);
        return "url(#mdg" + (src ? "s" : "") + fill.slice(1) + ")";
    }
    /* 元素 id 索引：一张图要反复查子元素，避免线性 find */
    const MD_IDX = new WeakMap();
    function elIndex() {
        if (!currentModel) return new Map();
        let m = MD_IDX.get(currentModel);
        if (!m) {
            m = new Map();
            ["elements", "relations", "diagrams"].forEach(k =>
                (currentModel[k] || []).forEach(o => { if (o && o.id != null && !m.has(String(o.id))) m.set(String(o.id), o); }));
            MD_IDX.set(currentModel, m);
        }
        return m;
    }
    /*
     * 视图上挂的是 diagram 侧关系（只有几何、没有名字），语义侧才有 name / 方向。
     * 契约里两者没有直接引用，这里按端点对（连接器按 ConnectorEnd 的 role 集合）回填，
     * 多命中时的取舍见 semanticOf。
     */
    const MD_SEM = new WeakMap();
    function semIndex() {
        if (!currentModel) return null;
        let ix = MD_SEM.get(currentModel);
        if (ix) return ix;
        const idx = elIndex();
        const pair = new Map();
        const push = (k, o) => { const a = pair.get(k); if (a) a.push(o); else pair.set(k, [o]); };
        const agg = [], gen = [], nav = [];
        (currentModel.relations || []).forEach(r => {
            if (!r || String(r.relationOrigin || "") !== "semantic") return;
            if (r.sourceId != null && r.targetId != null) {
                push(String(r.sourceId) + "\u0000" + String(r.targetId), r);
                push(String(r.targetId) + "\u0000" + String(r.sourceId), r);
            }
            if (/Connector/.test(String(r.metaClass || ""))) {
                const roles = (r.childrenIds || []).map(id => idx.get(String(id)))
                    .filter(c => c && /ConnectorEnd/.test(String(c.metaClass || "")))
                    .map(c => String((c.attributes && c.attributes.role) || ""))
                    .filter(Boolean);
                if (roles.length === 2 && roles[0] !== roles[1]) {
                    push(roles[0] + "\u0000" + roles[1], r);
                    push(roles[1] + "\u0000" + roles[0], r);
                }
            }
            if (/Generalization/.test(String(r.metaClass || ""))) {
                gen.push({
                    general: r.attributes && r.attributes.general ? String(r.attributes.general) : "",
                    specific: String(r.ownerId || "")
                });
            }
        });
        (currentModel.elements || []).forEach(e => {
            const a = e && e.attributes;
            if (!a || !a.association) return;
            /* 命名 ownedEnd（owner 是分类器而不是关联本身）＝可导航端：MagicDraw 在它的 type 那一端画开口箭头 */
            if (String(e.ownerId || "") !== String(a.association) && String(e.name || "").trim() && a.type) {
                nav.push({
                    whole: String(e.ownerId || ""), part: String(a.type),
                    kind: /^(composite|shared)$/.test(String(a.aggregation || "")) ? String(a.aggregation) : ""
                });
            }
            if (!/^(composite|shared)$/.test(String(a.aggregation || ""))) return;
            agg.push({ kind: String(a.aggregation), whole: String(e.ownerId || ""), part: String(a.type || "") });
        });
        ix = { pair: pair, agg: agg, gen: gen, nav: nav };
        MD_SEM.set(currentModel, ix);
        return ix;
    }
    /*
     * 一对端点上可能挂着多条语义关系（同一 Region 里的重复转移）。消歧次序：
     * 唯一命中 → 直接用；只有一条有名字 → 认那条（MagicDraw 显示的就是有名字的那条，
     * 实测 7 个 Transition 视图的 elementID 全部指向带名字的语义元素）；
     * 全部同向 → 方向仍可信；否则放弃，宁可不画也不猜。
     */
    // 高亮不能靠名称或任意首条关系猜测；端点、种类唯一对应时才关联绘图边。
    function relationViewSemanticId(view) {
        const sourceId = view && view.style && view.style.mdSemanticId;
        if (sourceId && elIndex().has(String(sourceId))) return String(sourceId);
        const rel = elIndex().get(String(view.modelElementId));
        if (!rel) return "";
        if (rel.relationOrigin === "semantic") return String(rel.id);
        if (rel.sourceId == null || rel.targetId == null) return "";
        const ix = semIndex();
        const type = value => String(value || "").replace(/^uml:/i, "").toLowerCase();
        const matches = (ix.pair.get(String(rel.sourceId) + "\u0000" + String(rel.targetId)) || [])
            .filter(candidate => type(candidate.metaClass || candidate.kind) === type(rel.metaClass || rel.kind));
        const ids = new Set(matches.map(candidate => String(candidate.id)));
        return ids.size === 1 ? ids.values().next().value : "";
    }
    function semanticOf(rel) {
        if (!rel) return null;
        if (String(rel.relationOrigin || "") === "semantic") return rel;
        if (rel.sourceId == null || rel.targetId == null) return null;
        const ix = semIndex(); if (!ix) return null;
        const hit = ix.pair.get(String(rel.sourceId) + "\u0000" + String(rel.targetId));
        if (!hit || !hit.length) return null;
        if (hit.length === 1) return hit[0];
        const named = hit.filter(h => String(h.name || "").trim());
        if (named.length === 1) return named[0];
        if (!named.length && new Set(hit.map(h => String(h.sourceId))).size === 1) return hit[0];
        return null;
    }
    /** 组合/共享菱形画在整体那一端 */
    function mdAggAt(aId, bId) {
        const ix = semIndex();
        if (!ix || aId == null || bId == null) return null;
        const a = String(aId), b = String(bId);
        const hit = ix.agg.filter(p =>
            (p.whole === a && p.part === b) || (p.whole === b && p.part === a));
        if (hit.length !== 1) return null;
        return { at: hit[0].whole === b ? "end" : "start", kind: hit[0].kind };
    }
    /** 关联端导航箭头：箭头画在命名 ownedEnd 的 type 那一端；两端都可导航时不猜 */
    function mdNavAt(aId, bId) {
        const ix = semIndex();
        if (!ix || aId == null || bId == null) return null;
        const a = String(aId), b = String(bId);
        const hit = ix.nav.filter(p => (p.whole === a && p.part === b) || (p.whole === b && p.part === a));
        if (!hit.length) return null;
        const parts = new Set(hit.map(h => h.part));
        if (parts.size !== 1) return null;
        return { part: parts.values().next().value, kind: hit.some(h => h.kind === "composite") ? "composite" : (hit[0].kind || "") };
    }
    /** 泛化三角指向父类那一端。Generalization 本身挂在子类名下，所以只要另一端认得出是子类就敢翻 */
    function mdGenAt(aId, bId) {
        const ix = semIndex();
        if (!ix || !ix.gen.length) return null;
        const a = aId == null ? "" : String(aId), b = bId == null ? "" : String(bId);
        if (!a && !b) return null;
        const pairA = ix.gen.filter(g => g.general && g.general === a && g.specific === b).length;
        const pairB = ix.gen.filter(g => g.general && g.general === b && g.specific === a).length;
        if (pairA && !pairB) return "start";
        if (pairB && !pairA) return "end";
        if (pairA || pairB) return null;
        const ownA = !!a && ix.gen.some(g => g.specific === a);
        const ownB = !!b && ix.gen.some(g => g.specific === b);
        if (ownB && !ownA) return "start";
        if (ownA && !ownB) return "end";
        return null;
    }
    /** 构造型显示名：SysML 的字面量是小写开头，端口另有简写 */
    const MD_STER = { ProxyPort: "proxy", FullPort: "full", FlowPort: "flow", ConstraintBlock: "constraint",
        Block: "block", ValueType: "valueType", Requirement: "requirement", Comment: "comment" };
    /*
     * 这几个元类在 MagicDraw 里不靠 stereotype 标签、而是直接按元类标出构造型（UML 标准表示法）：
     * Profile 图上的 stereotype、以及接口/枚举/数据类型/信号，画法都是「类框 + «xxx»」。
     * 只认 stereotypes 数组的话，这类元素会画成没有构造型的普通类框。
     */
    const MD_META_STER = {
        "uml:Activity": "activity",
        "uml:Interaction": "interaction",
        "uml:Interface": "interface",
        "uml:Enumeration": "enumeration",
        "uml:DataType": "dataType",
        "uml:Signal": "signal",
        "uml:Comment": "comment",
        "uml:Stereotype": "stereotype"
    };
    /*
     * SysML 里这些构造型**不上画布**（MD 规范：「构造型可以隐藏显示」，
     * 这些默认就是隐藏的，语义由连接器两端的端口/属性承载）：
     *   BindingConnector —— 只在 IBMPerform 内部记用途，不画标签
     *   NestedConnectorEnd —— 连接器端点角色，不画标签
     *   ItemFlow / FlowProperty / etc. —— 由connector 形状本身表达
     * 之前没屏蔽的结果：IBD 的连接器中点浮着一排「«bindingConnector»」，
     * 语义为零但极占版面（实测 6 张图各5 处）。
     *
     * 反过来，Block / InterfaceBlock 这类**要画**——它们是识别框用途的主要线索。
     * 注意不能一刀切按名字拦：`InterfaceBlock` 是要显示的（见下方 MD_STER_EXTRA）。
     */
    const MD_STER_HIDDEN = {
        BindingConnector: 1, NestedConnectorEnd: 1, ItemFlow: 1,
        FlowProperty: 1, SatisfyRequirement: 1, DeriveRequirement: 1,
        VerifyRequirement: 1, TraceRequirement: 1, Assumption: 1, Constraint: 1
    };
    /* SysML 构造型在框上的规范显示名，与 MagicDraw 一致 */
    const MD_STER_EXTRA = {
        InterfaceBlock: "interfaceBlock", ValueProperty: "valueProperty",
        ReferenceProperty: "referenceProperty", PartProperty: "partProperty",
        DistributedPort: "distributedPort", PortProperty: "portProperty",
        Rationale: "rationale", Documentation: "documentation", AdjunctProperty: "adjunct", Unit: "unit", TestCase: "testCase", Stakeholder: "stakeholder",
        View: "view", Viewpoint: "viewpoint"
    };
    /**
     * 取要显示的构造型。源模型里一个元素常带多个 stereotype（实测 ItemFlow 那条同时挂了
     * BindingConnector + ItemFlow + InterfaceBlock），只取 [0] 会画出错误的标签，
     * 所以这里按「隐藏名单 → 显示名单 → 第一个」的顺序逐个筛。
     */
    function mdStereo(el) {
        const list = (el && el.stereotypes) || [];
        for (let i = 0; i < list.length; i++) {
            const s = list[i];
            if (MD_STER_HIDDEN[s]) continue;
            if (MD_STER[s]) return MD_STER[s];
            if (MD_STER_EXTRA[s]) return MD_STER_EXTRA[s];
            return String(s).charAt(0).toLowerCase() + String(s).slice(1);
        }
        if (list.length) return "";
        return MD_META_STER[String((el && el.metaClass) || "")] || "";
    }
    /** 连线构造型遵循源视图文字显示模式；无源设置的旧数据保留原有隐藏回退。 */
    function mdEdgeStereo(semantic, viewElement, view) {
        const mode = mdSourceDisplay(view).properties.STEREOTYPES_DISPLAY_MODE || "";
        if (!/STEREOTYPE_DISPLAY_MODE_(?:TEXT|TEXT_AND_ICON|SHAPE_IMAGE_AND_TEXT)$/.test(mode)) return "";
        const stereotypes = (semantic && semantic.stereotypes && semantic.stereotypes.length
            ? semantic.stereotypes : (viewElement && viewElement.stereotypes) || []);
        const visible = stereotypes.filter(name => !MD_STER_HIDDEN[name] ||
            /^(?:DeriveRequirement|SatisfyRequirement|VerifyRequirement|TraceRequirement)$/.test(name)).map(name => {
            if (name === "DeriveRequirement") return "deriveReqt";
            if (name === "SatisfyRequirement") return "satisfy";
            if (name === "VerifyRequirement") return "verify";
            if (name === "TraceRequirement") return "trace";
            return MD_STER_EXTRA[name] || (String(name).charAt(0).toLowerCase() + String(name).slice(1));
        });
        return visible.length ? "«" + visible.join(", ") + "»" : "";
    }
    /** 元素标签正文：name : Type（类型解得开才带上，与 MagicDraw 一致）。
     *  没有名字的（关联的成员端）只留「: 类型」，不要留一个悬空的「 : 」。 */
    function mdTypedName(el, view) {
        if (!el) return "";
        const tid = el.attributes && el.attributes.type;
        const te = tid ? refOf(tid) : null;
        const sourceType = view && view.style && String(view.style.mdSourceTypeName || "").trim();
        let tn = te && te.name ? te.name : (sourceType || (/^_?\d/.test(String(tid || "")) ? "" : String(tid || "")));
        if (tn && String(el.attributes?.isConjugated) === 'true') tn = '~' + tn;
        const nm = el.name || "";
        const multiplicity = view?.style?.mdMultiplicity ? ' [' + view.style.mdMultiplicity + ']' : '';
        if (!tn) return nm + multiplicity;
        /* 名字与类型同名时 MagicDraw 照样写「X : X」，内容一律照抄（用户 2026-10-20 明确要求）。
         * 拥挤问题只在排版层解决，不靠删字。 */
        return (nm ? nm + " : " + tn : ": " + tn) + multiplicity;
    }
    /** 动作类元素自己常常没有名字，MagicDraw 在框里写的是它调用的那个行为/操作/信号的名字 */
    function mdDisplayName(el) {
        if (!el) return "";
        if (/Comment$/.test(String(el.metaClass || "")) && !el.name && !(el.attributes || {}).body) return "";
        if (/Action$|ActivityParameterNode$|ActivityPartition$|Comment$/.test(String(el.metaClass || ""))) return derivedElementName(currentModel, el, refOf) || "";
        return el.name || "";
    }

    /** Owner path under the name, only when the source symbol sets QNAME_DISPLAY_MODE to BELOW_NAME.
     *  ABOVE_NAME / MERGE_WITH_NAME have no verified MagicDraw layout reference yet, so they are not drawn. */
    function mdQualifiedOwnerLabel(el, properties) {
        if (!el || (properties || {}).QNAME_DISPLAY_MODE !== "QNAME_DISPLAY_MODE_BELOW_NAME") return "";
        const owner = refOf(el.ownerId);
        let qualified = String(owner && owner.qualifiedName || "");
        if (!qualified) return "";
        // MagicDraw omits the model root in classifier qualified-name labels.
        const root = (currentModel && currentModel.elements || []).find(item =>
            item && String(item.metaClass || "") === "uml:Model" && item.name && item.qualifiedName === item.name);
        if (root && qualified.startsWith(root.name + "::")) qualified = qualified.slice(root.name.length + 2);
        return qualified ? "(" + qualified.replace(/::/g, ".") + ")" : "";
    }

    /** Profile base-metaclass notation comes from explicit extension properties, never the view kind. */
    function mdStereotypeBases(el, v) {
        if ((v.style || {}).mdStereotypeBases) return String(v.style.mdStereotypeBases);
        if (!el || !/(^|:)Stereotype$/.test(String(el.metaClass || ""))) return "";
        return Array.from(new Set((el.childrenIds || []).map(refOf).filter(child => child &&
            /^base_.+/.test(String(child.name || "")) && (child.attributes || {}).association)
            .map(child => child.name.slice(5)))).join(", ");
    }

    function mdSourceList(v, key) {
        try { const list = JSON.parse((v.style || {})[key] || "[]"); return Array.isArray(list) ? list : []; }
        catch (_) { return []; }
    }
    function mdElementTags(v, sourceProperties) {
        if ((sourceProperties || {}).SHOW_TAGGED_VALUES === 'false' || (sourceProperties || {}).TAGGED_VALUES_DISPLAY_MODE === 'DO_NOT_DISPLAY') return [];
        return mdSourceList(v, 'mdElementTags').filter(tag => tag && tag.name && tag.value != null &&
            !mdSourceList(v, 'mdHiddenTagIds').includes(String(tag.propertyId || '')));
    }
    function mdSourceStereo(v) {
        return mdSourceList(v, 'mdSourceStereotypes').filter(name => typeof name === 'string' && name && !MD_STER_HIDDEN[name])
            .map(name => '«'+(MD_STER[name] || MD_STER_EXTRA[name] || name)+'»').join('\n');
    }
    function mdStereoText(cx, baseline, value, size, width) {
        return String(value || '').split('\n').filter(Boolean).map((row,i) => {
            const fs = Math.min(size, Math.max(5, (width || Infinity) / Math.max(1,mdSourceTextW(row,1))));
            return mdText(cx,baseline+i*(size+2),row,fs,'#000000');
        }).join('');
    }
    /** 原生 Viewpoint 的 stakeholder 行在值前画 16x16 的被引用 Actor 构造型图标：
     *  native-render.json 111 的 5 行 ElementTaggedValueView 文本为
     *  `stakeholder = <a mdel://<actor-id>><img width=16 height=16 src="_mdicon__<actor-id>">value</a>`。
     *  这里按该尺寸画一个装饰性小 Actor 火柴人；它不携带 data-eid，不改变 tag 文字与语义选择对象。
     *  调用方必须先用 refOf(referenceId) 精确解析且目标元类为 uml:Actor 才调用（禁止按显示名猜）。 */
    function mdTagActorGlyph(ax, baseline, size, stroke) {
        const s = Math.max(8, size), top = baseline - s * 0.8;
        const cx = ax + s / 2, hr = s * 0.17;
        const shoulder = top + hr * 2, hip = top + s * 0.64, foot = top + s;
        const lw = 1;
        const ln = (x1, y1, x2, y2) => '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 +
            '" stroke="' + stroke + '" stroke-width="' + lw + '"/>';
        return '<g data-viewpoint-actor-glyph="true" fill="none" stroke="' + stroke + '" stroke-width="' + lw + '">' +
            '<circle cx="' + cx + '" cy="' + (top + hr) + '" r="' + hr + '" fill="none" stroke="' + stroke + '"/>' +
            ln(cx, shoulder, cx, hip) +
            ln(cx - s * 0.26, shoulder + s * 0.12, cx + s * 0.26, shoulder + s * 0.12) +
            ln(cx, hip, cx - s * 0.22, foot) + ln(cx, hip, cx + s * 0.22, foot) + '</g>';
    }
    // Keep the source tag text in one text node; dx reserves its inline image slot after the prefix.
    function mdTagActorInline(x, baseline, text, prefix, fs, size, color, stroke) {
        const dx = [...Array.from(prefix).map(() => 0), size+2].join(' ');
        return mdTagActorGlyph(x+mdSourceTextW(prefix,fs),baseline,size,stroke) +
            mdText(x,baseline,text,fs,color,'start').replace('<text ', '<text dx="'+dx+'" ');
    }
    function mdSourcePinLabels(v, representedLabels) {
        const labels = mdSourceList(v, "mdSourceLabels"), b = parseBounds(v.bounds);
        const original = parseBounds((v.style || {}).mdSourceBounds) || b;
        if (!b || !original) return "";
        return labels.map(label => {
            if (representedLabels && representedLabels.has(JSON.stringify(label))) return "";
            const box = parseBounds(label.bounds);
            if (!box || typeof label.text !== "string") return "";
            const dx = b.x - original.x, dy = b.y - original.y;
            let content;
            if (label.interface) {
                const above = box.y + box.h / 2 < original.y + original.h / 2;
                const ix = box.x + dx + 6, iy = box.y + dy + (above ? box.h - 6 : 6);
                const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
                const vx = ix - cx, vy = iy - cy, angle = Math.atan2(-vy, -vx);
                // Interface stems meet the port outline, not its center (labels paint above ports).
                const t = Math.min(1, vx ? b.w / 2 / Math.abs(vx) : Infinity, vy ? b.h / 2 / Math.abs(vy) : Infinity);
                const px = cx + vx * t, py = cy + vy * t;
                const ex = ix + Math.cos(angle)*6, ey = iy + Math.sin(angle)*6;
                const symbol = label.interface === "provided" ? '<circle cx="'+ix+'" cy="'+iy+'" r="6" fill="white" stroke="#000000"/>' :
                    '<path d="M-6,-6Q6,-6 6,0Q6,6 -6,6" transform="translate('+ix+','+iy+') rotate('+(angle*180/Math.PI)+')" fill="none" stroke="#000000"/>';
                content = '<g data-port-interface="'+label.interface+'"><path d="M'+px+','+py+'L'+ex+','+ey+'" fill="none" stroke="#000000"/>'+symbol+'</g>' +
                    mdCommentText(label.text, box.x+dx, box.y+dy+(above ? 10 : box.h-2), box.w, 10, 12);
            } else content = mdSourceLabelText(label, dx, dy, 10);
            return '<g class="' + (v.kind === "Port" ? "source-port-label" : "source-pin-label") + '" data-label-for="' + esc(v.id) + '">' + content + '</g>';
        }).join("");
    }
    /** Block 分栏内容：MagicDraw 把约束/部件/属性/端口各起一栏，栏间有分割线 */
    function mdSourceDisplay(v) {
        const style = v && v.style || {};
        const parse = key => { try { return JSON.parse(style[key] || "null"); } catch (_) { return null; } };
        return { properties: parse("mdDisplayProperties") || {}, constraints: parse("mdConstraintRows") };
    }
    function mdSourceColor(value) {
        if (/^#[0-9a-f]{6}$/i.test(String(value))) return String(value);
        // MagicDraw 把 ColorProperty 序列化成 Java int，有时带 .0 小数（如 FILL_COLOR=-65536.0）。
        // 整数正则会静默丢掉这些显式颜色，导致源为红的 Note 落回默认浅黄。
        return /^-?\d+(?:\.0+)?$/.test(String(value))
            ? "#" + (Number(value) & 0xffffff).toString(16).padStart(6, "0") : null;
    }
    /** 实例规约的源展示元数据：{name, classifiers:[], stereotypes:[], slots:[{id,name,value}]}。
     *  只认校验端写进 views[].style.mdInstanceSpecification 的展示信息；缺失、非法或全空一律返回 null，
     *  由原有画法兜底——旧缓存和没有该字段的模型不会因此改变。 */
    function mdInstanceSpec(v) {
        const raw = v && v.style && v.style.mdInstanceSpecification;
        if (typeof raw !== "string" || !raw) return null;
        let data;
        try { data = JSON.parse(raw); } catch (_) { return null; }
        if (!data || typeof data !== "object" || Array.isArray(data)) return null;
        const strings = list => Array.isArray(list) ? list.filter(s => typeof s === "string" && s) : [];
        const spec = {
            name: typeof data.name === "string" ? data.name : "",
            classifiers: strings(data.classifiers),
            stereotypes: strings(data.stereotypes),
            slots: Array.isArray(data.slots) ? data.slots.filter(s => s && typeof s === "object").map(s => ({
                id: s.id == null ? "" : String(s.id),
                name: s.name == null ? "" : String(s.name),
                value: s.value == null ? "" : String(s.value)
            })) : []
        };
        return (spec.name || spec.classifiers.length || spec.slots.length) ? spec : null;
    }
    const MD_DISPLAYED_ASSOCIATIONS = new WeakMap();
    function mdDisplayedAssociationIds(v) {
        if (typeof currentModel === "undefined" || !currentModel || !v.diagramId) return new Set();
        let cache = MD_DISPLAYED_ASSOCIATIONS.get(currentModel);
        if (!cache) { cache = new Map(); MD_DISPLAYED_ASSOCIATIONS.set(currentModel, cache); }
        const diagramId = String(v.diagramId);
        if (!cache.has(diagramId)) {
            const ids = new Set(), idx = elIndex();
            const diagram = idx.get(diagramId) || {id:diagramId};
            diagramViews(diagram).forEach(view => {
                if (view.style?.mdVisible === "false" || view.presentationKind === "label" || view.presentationKind === "diagram-structure") return;
                const id = String(view.style?.mdSemanticId || view.modelElementId || "");
                const semantic = idx.get(id);
                if (!semantic || !/(^|:)(Association|AssociationClass)$/.test(String(semantic.metaClass || semantic.kind || ""))) return;
                if (isEdgeView(view) || parseBounds(view.bounds)) ids.add(id);
            });
            cache.set(diagramId, ids);
        }
        return cache.get(diagramId);
    }
    function mdCompartments(el, v, diagramProperties) {
        const idx = elIndex();
        const cons = [], parts = [], references = [], values = [], attrs = [], ports = [], proxyPorts = [], fullPorts = [], parameters = [], operations = [], flowProperties = [];
        const block = el && (el.stereotypes || []).some(s => /^block$/i.test(String(s)));
        const constraintBlock = el && (el.stereotypes || []).some(s => /^ConstraintBlock$/i.test(String(s)));
        const flowSpecification = el && (el.stereotypes || []).some(s => /^FlowSpecification$/i.test(String(s)));
        const source = mdSourceDisplay(v), p = Object.assign({}, diagramProperties, source.properties);
        const suppressed = key => p[key] === "true";
        const flatProperties = block && v?.style?.mdPropertyGrouping === 'properties';
        const hideAttrs = suppressed("SUPPRESS_PROPERTIES_COMPARTMENT") || (!block && suppressed("SUPPRESS_CLASS_ATTRIBUTES")) ||
            (block && !flatProperties && suppressed("SUPPRESS_CLASS_ATTRIBUTES") && p.SORT_SYSML_STYLE === 'false');
        // Source classification also covers external DataType references absent from semantic JSON.
        // These IDs affect presentation only; never invent a missing semantic type or type name.
        const sourceValues = new Set(mdSourceList(v || {}, "mdValuePropertyIds").map(String));
        const sourceParts = new Set(mdSourceList(v || {}, "mdPartPropertyIds").map(String));
        const sourceReferences = new Set(mdSourceList(v || {}, "mdReferencePropertyIds").map(String));
        const hasSourceClassification = Object.prototype.hasOwnProperty.call(v?.style || {},'mdPartPropertyIds');
        let sourceTypes = {};
        try { sourceTypes = JSON.parse((v && v.style && v.style.mdExternalPropertyTypes) || "{}"); } catch (_) { sourceTypes = {}; }
        let notations = {};
        try { notations = JSON.parse(v?.style?.mdAttributeNotations || "{}"); } catch (_) { /* Legacy data has no source notation. */ }
        let memberGroups = {};
        try { const parsed=JSON.parse(v?.style?.mdCompartmentMembers || '{}'); if(parsed && !Array.isArray(parsed))memberGroups=parsed; } catch (_) {}
        const memberByElement = new Map(Object.entries(memberGroups).flatMap(([group,rows])=>Array.isArray(rows) ? rows.map(row=>[String(row.elementId),{...row,group}]) : []));
        const memberTargets = {values,references,operations,parts,ports,proxyPorts,fullPorts,constraints:cons,parameters,flowProperties,attributes:attrs};
        let hiddenMembers = {};
        try {
            const parsed=JSON.parse(v?.style?.mdHiddenCompartmentMemberIds || '{}');
            if(parsed && typeof parsed === 'object' && !Array.isArray(parsed)) hiddenMembers=parsed;
        } catch (_) { /* Legacy data without source hidden IDs keeps its fallback. */ }
        const isHiddenMember = (key,id) => Array.isArray(hiddenMembers[key]) && hiddenMembers[key].includes(String(id));
        const appendMember = (key,id,row,target=memberTargets[key]) => {
            if(!isHiddenMember(key,id)) target.push(row);
        };
        const featureRows = new Map();
        const displayedAssociations = p.SHOW_ASSOCIATION_ENDS_MODE === "WITHOUT_ASSOCIATION" ? mdDisplayedAssociationIds(v) : null;
        /* 分栏行同样照抄 MagicDraw：名字与类型同名也写「X : X」（2026-10-20 用户要求） */
        const typedRow = (nm, tn2) => (nm || "") + (tn2 ? " : " + tn2 : "");
        Array.from(new Set([...((el && el.childrenIds) || []), ...memberByElement.keys()])).forEach(id => {
            const c = idx.get(String(id));
            if (!c) return;
            const member = memberByElement.get(String(id));
            const memberView = member && typeof currentModel !== 'undefined' && currentModel ? viewIndex(currentModel).byId.get(String(member.id)) : null;
            const inherited = member?.inherited === true && member.inheritedSign !== false ? '^' : '';
            const meta = String(c.metaClass || "");
            const st = (c.stereotypes || []).map(s => String(s).toLowerCase());
            const a = c.attributes || {};
            if (/(^|:)Stereotype$/.test(String(el.metaClass || "")) && /^base_.+/.test(String(c.name || "")) && a.association) return;
            if (st.includes("flowproperty") && mdSourceList(v, "mdFlowProperties").length) return;
            if (/:Operation$/.test(meta)) {
                if (c.name) {
                    const keywords=p.SHOW_OPERATIONS_STEREOTYPE === 'true' ? (c.stereotypes || []).map(s=>MD_STER_EXTRA[s] || s) : [];
                    const row=inherited+(keywords.length ? '«'+keywords.join(', ')+'»' : '')+String(c.name)+'()';
                    appendMember('operations',id,row); featureRows.set(String(id),row);
                }
                return;
            }
            const type = a.type ? idx.get(String(a.type)) : null;
            const typeName = type && type.name || String(sourceTypes[String(c.id)] || memberView?.style?.mdSourceTypeName || "");
            if (/Port$/.test(meta) || st.some(s => /^(port|proxyport|fullport|flowport)$/.test(s))) {
                const group = constraintBlock ? 'parameters' : st.includes('proxyport') ? 'proxyPorts' : st.includes('fullport') ? 'fullPorts' : 'ports';
                const row=inherited+typedRow(c.name, typeName && String(a.isConjugated) === 'true' ? '~'+typeName : typeName);
                appendMember(group,id,row); featureRows.set(String(id),row);
            } else if (/:Property$/.test(meta) || st.some(s => /^(part|valueproperty|reference|shared)$/.test(s))) {
                /* MagicDraw 把属性的默认值写成解析结果里该属性的直接子元素（uml:LiteralString 的
                 * attributes.value）；重数用的 LiteralUnlimitedNatural 不挂在 uml:Property 下，不会误取 */
                let def = "";
                (c.childrenIds || []).forEach(k => {
                    if (def) return;
                    const o = idx.get(String(k));
                    if (o?.sourceXPath && !/\/defaultValue(?:\[|\/|$)/.test(o.sourceXPath)) return;
                    const dv = o && o.attributes && o.attributes.value;
                    if (dv !== undefined && dv !== null && String(dv) !== "") def = " = " + String(dv);
                });
                /* 可见性遵循源图设置；SysML部件与普通UML分类器属性使用各自分栏。 */
                if (a.association && (p.SHOW_ASSOCIATION_ENDS_MODE === "DO_NOT_DISPLAY" || displayedAssociations?.has(String(a.association)))) return;
                const visibility = (p.SHOW_ATTRIBUTES_VISIBILITY === "true" || !block && v?.style?.mdSemanticId && p.SHOW_ATTRIBUTES_VISIBILITY == null) ? ({private:"-",public:"+",protected:"#",package:"~"}[a.visibility] || "") : "";
                const memberKeywords = mdSourceList(memberView || {},'mdSourceStereotypes').filter(s=>!/^(ValueProperty|PartProperty|ReferenceProperty|ConstraintProperty|FlowProperty)$/.test(s));
                const notation = notations?.[String(c.id)] || member?.notation || (memberKeywords.length ? {keyword:memberKeywords.join(', ')} : {});
                if (notation.hasDefault === true) def=' = '+String(notation.defaultValue ?? '');
                const keyword = typeof notation?.keyword === "string" && p.SHOW_ATTRIBUTES_STEREOTYPE !== "false" ? "«" + (MD_STER_EXTRA[notation.keyword] || notation.keyword) + "» " : "";
                const suffix=[];
                if (p.SHOW_ATTRIBUTES_PROPERTIES !== 'false') {
                    if (typeof notation?.redefines === 'string') suffix.push('redefines '+notation.redefines);
                    if (typeof notation?.tag === 'string' && typeof notation?.value === 'string') suffix.push(notation.tag+' = '+notation.value);
                    if (Array.isArray(notation?.tags)) notation.tags.filter(tag=>tag && tag.name && tag.value != null)
                        .forEach(tag=>suffix.push(tag.name+' = '+tag.value));
                }
                const tags=suffix.length ? '{'+[...new Set(suffix)].join(',')+'}' : '';
                const direction = notation?.direction;
                const directed = direction === 'required' && p.SHOW_REQUIRED_INTERFACES !== 'false' ? 'reqd ' :
                    direction === 'provided' && p.SHOW_PROVIDED_INTERFACES !== 'false' ? 'prov ' : '';
                const sourceMultiplicity = notation?.multiplicity || memberView?.style?.mdMultiplicity;
                const multiplicity = typeof sourceMultiplicity === 'string' && sourceMultiplicity ? ' ['+sourceMultiplicity+']' : '';
                const row = inherited + visibility + directed + keyword + (String(a.isDerived) === 'true' ? '/' : '') + typedRow(c.name, p.SHOW_ATTRIBUTES_TYPE === "false" ? "" : typeName) + multiplicity + def + tags;
                featureRows.set(String(id),row);
                if (member && memberTargets[member.group]) { appendMember(member.group,id,row); return; }
                const dataValue = !sourceParts.has(String(c.id)) && !sourceReferences.has(String(c.id)) && !st.includes('partproperty') && !st.includes('referenceproperty') &&
                    (sourceValues.has(String(c.id)) || (type && (/(?:^|:)(DataType|PrimitiveType|Enumeration)$/.test(String(type.metaClass || "")) ||
                    (type.stereotypes || []).some(s => /^valuetype$/i.test(String(s))))));
                const partProperty = block && !dataValue && (sourceParts.has(String(c.id)) || st.includes("partproperty") ||
                    (!hasSourceClassification && (a.aggregation === "composite" || a.association)));
                const referenceProperty = block && !dataValue && (sourceReferences.has(String(c.id)) || st.includes("referenceproperty") || a.aggregation === "shared");
                const valueProperty = block && !partProperty && !referenceProperty && (sourceValues.has(String(c.id)) || st.includes("valueproperty") ||
                    (type && (/(?:^|:)(DataType|PrimitiveType|Enumeration)$/.test(String(type.metaClass || "")) ||
                        (type.stereotypes || []).some(s => /^valuetype$/i.test(String(s))))));
                // Legacy caches/JSON can contain the property but omit its external type and source
                // compartment metadata. Keep its name in an available compartment rather than
                // dropping it through the ordinary-attribute hide flag. This is a display fallback,
                // not evidence that the missing semantic type is a ValueType.
                const unresolvedValueRow = block && !partProperty && !referenceProperty && (!type || !type.metaClass) && hideAttrs && !suppressed("SUPPRESS_VALUES_COMPARTMENT") &&
                    !a.association && a.aggregation !== "composite" && a.aggregation !== "shared" && !st.some(s => /^(part|partproperty|reference|referenceproperty|shared|constraintproperty)$/.test(s));
                if (valueProperty || unresolvedValueRow) {
                    appendMember('values',id,row,valueProperty && flatProperties ? attrs : values);
                } else if (!referenceProperty && partProperty) {
                    appendMember('parts',id,row);
                    /* 类型是约束块的部件同时出现在 constraints 栏（MagicDraw 两处都列） */
                    const tEl = a.type ? idx.get(String(a.type)) : null;
                    if (tEl && (tEl.stereotypes || []).some(s => /ConstraintBlock/i.test(String(s)))) appendMember('constraints',id,row);
                } else if (referenceProperty) {
                    appendMember('references',id,row);
                } else {
                    appendMember('attributes',id,row);
                }
            }
        });
        if (Array.isArray(source.constraints)) source.constraints.forEach(row => { if (typeof row === "string") cons.push(row); });
        const sourceOperations = mdSourceList(v || {}, "mdSourceOperations");
        if (sourceOperations.length) operations.splice(0, operations.length, ...sourceOperations);
        Object.entries(memberGroups).forEach(([key,members])=>{
            const target=memberTargets[key];
            if (!target || !Array.isArray(members)) return;
            target.splice(0,target.length,...members.filter(row=>row.visible !== false && !isHiddenMember(key,row.elementId)).map(row=>featureRows.get(String(row.elementId))).filter(row=>row != null));
        });
        mdSourceList(v || {}, "mdFlowProperties").forEach(row => {
            if (!row || (!row.name && !row.type)) return;
            flowProperties.push((row.direction ? row.direction + " " : "") + (row.name || '') +
                (row.type ? " : " + row.type : "") + (row.readOnly === "true" && p.SHOW_ATTRIBUTES_PROPERTIES !== "false" ? "{readOnly}" : ""));
        });
        if (suppressed("SUPPRESS_CONSTRAINTS_COMPARTMENT")) cons.length=0;
        // The native SysML default suppresses parts, references, ports and operations; an explicit source switch or
        // saved member compartment opens them. Legacy JSON without source provenance keeps its fallback.
        // InterfaceBlock is a Block specialization: source BDD symbols without explicit PORTS properties hide the
        // ports compartment too (109/117 Cmd&Tlm I/F evidence), so it joins this gate without reclassifying its rows.
        const blockLike = block || !!(el && (el.stereotypes || []).some(s => /^interfaceblock$/i.test(String(s))));
        const sourceDefaultHidden = key => blockLike && v?.style?.mdSemanticId && p[key] == null;
        if (suppressed("SUPPRESS_PARTS_COMPARTMENT") || sourceDefaultHidden('SUPPRESS_PARTS_COMPARTMENT') && !memberGroups.parts) parts.length=0;
        if (suppressed("SUPPRESS_REFERENCES_COMPARTMENT") || sourceDefaultHidden('SUPPRESS_REFERENCES_COMPARTMENT') && !memberGroups.references) references.length=0;
        if (suppressed("SUPPRESS_VALUES_COMPARTMENT")) values.length=0;
        if (hideAttrs || sourceDefaultHidden('SUPPRESS_PROPERTIES_COMPARTMENT') && p.SUPPRESS_CLASS_ATTRIBUTES == null &&
            !flatProperties && !memberGroups.attributes) attrs.length=0;
        if (suppressed("SUPPRESS_CLASS_PORTS") || sourceDefaultHidden('SUPPRESS_CLASS_PORTS') && !memberGroups.ports) ports.length=0;
        if (p.SHOW_PARAMETERS === 'false') parameters.length=0;
        // Proxy/full ports follow the same SysML default: a saved Block symbol with no explicit switch shows no
        // compartment (129-133 evidence; native renders those ports as border glyphs with floating labels).
        if (suppressed("SUPPRESS_PROXYPORTS_COMPARTMENT") || sourceDefaultHidden('SUPPRESS_PROXYPORTS_COMPARTMENT') && !memberGroups.proxyPorts) proxyPorts.length=0;
        if (suppressed("SUPPRESS_FULLPORTS_COMPARTMENT") || sourceDefaultHidden('SUPPRESS_FULLPORTS_COMPARTMENT') && !memberGroups.fullPorts) fullPorts.length=0;
        if (suppressed("SUPPRESS_OPERATIONS_COMPARTMENT") || suppressed("SUPPRESS_CLASS_OPERATIONS") ||
            sourceDefaultHidden('SUPPRESS_CLASS_OPERATIONS') && p.SUPPRESS_OPERATIONS_COMPARTMENT == null && !memberGroups.operations) operations.length=0;
        if (suppressed("SUPPRESS_FLOWPROPERTIES_COMPARTMENT")) flowProperties.length=0;
        return { cons, parts, references, values, attrs, ports, proxyPorts, fullPorts, parameters, operations, flowProperties };
    }
    function metaStyle(el, kind) { return mdStyle(el, kind); }
    function labelFont(label, w) {
        /* 按真实字宽退档：中日韩一个字顶一个 fs，用字符数*0.62 估会把中文标签高估成一档不下的字号，
         * 于是明明缩一号就能放全的名字被截成省略号 */
        let fs = 12;
        while (fs > 8 && mdTextW(label, fs) > w) fs--;
        return fs;
    }
    /** 中日韩全角字符按 1 个字宽算，其余按半角 */
    const MD_WIDE = /[\u1100-\u11FF\u2E80-\u9FFF\uA960-\uA97F\uAC00-\uD7AF\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFF60\uFFE0-\uFFE6]/;
    function mdTextW(s, size) {
        let w = 0;
        for (const ch of String(s)) w += MD_WIDE.test(ch) ? size : size * 0.56;
        return w;
    }
    /** 按框宽截断，超出补省略号（MagicDraw 不放行文字越出元素边框） */
    function mdFit(s, maxW, size) {
        s = String(s);
        // Fractional font sizes can exceed an exact width budget by floating-point roundoff.
        if (mdTextW(s, size) <= maxW + 1e-6) return s;
        let out = "", acc = 0;
        for (const ch of s) {
            const cw = mdTextW(ch, size);
            if (acc + cw > maxW - size) break;
            out += ch;
            acc += cw;
        }
        return out + "…";
    }
    /** 构造型 + 名字两行，按框宽截断；框太矮时只画名字（MagicDraw 的排布） */
    function mdNameLabel(cx, x, y, w, h, shown, stereo, top) {
        const fs = 11;
        if (!shown) return stereo ? mdStereoText(cx,y+h/2,stereo,9,w-8) : "";
        if (stereo && h >= 32) {
            const ss = Math.min(9, fs);
            /* 构造型行和名字行的净空：旧版基线距 13（字号 12）只留 1 px，两行看着糊成一行。
             * 构造型上提 1 px、名字下压 1 px，净空回到 3 px（框高门槛 h ≥ 32 不变）。 */
            const extra = (stereo.split('\n').length-1)*(ss+2);
            return mdStereoText(cx,y+11,stereo,ss,w-8) +
                mdBoxText(shown,x+4,y+15+extra,w-8,Math.max(8,h-18-extra),fs,'bold');
        }
        /* top：状态名不居中，写在框顶往下约一个字高多一点的位置（对齐 CAMEO 的 StateView） */
        const by = top ? y + 3 + fs * 0.85 : y + h / 2 + fs * 0.35;
        return mdSourceTextW(shown,fs,'bold') > w-8 ? mdBoxText(shown,x+4,top ? y+3 : y+2,w-8,h-4,fs,'bold') : mdText(cx, by, shown, fs, "#000000", "middle", "bold");
    }
    function mdWrapText(value, maxWidth, size, measure) {
        const width = measure || mdTextW;
        const lines = [];
        String(value == null ? "" : value).replace(/\r/g, "").split("\n").forEach(paragraph => {
            const words = paragraph.match(/\S+|\s+/g) || [""];
            let line = "";
            words.forEach(word => {
                const candidate = line + word;
                if (line && width(candidate.trimEnd(), size) > maxWidth) {
                    lines.push(line.trimEnd());
                    line = word.trimStart();
                } else if (!line && width(word.trim(), size) > maxWidth) {
                    let part = "";
                    for (const ch of word.trim()) {
                        if (part && width(part + ch, size) > maxWidth) { lines.push(part); part = ""; }
                        part += ch;
                    }
                    line = part;
                } else line = candidate;
            });
            lines.push(line.trimEnd());
        });
        return lines;
    }
    function mdBoxText(value, x, y, w, h, size = 11, weight = null, wrap = true) {
        const measure = (text, fs) => mdSourceTextW(text, fs, weight);
        const linesAt = fs => wrap ? mdWrapText(value, w, fs, measure) : [String(value)];
        let fs = size, lines = linesAt(fs);
        while (fs > 5 && (lines.length * (fs + 2) > h || lines.some(row => measure(row, fs) > w))) {
            fs -= .5; lines = linesAt(fs);
        }
        const top = y + (h - lines.length * (fs + 2)) / 2 + fs;
        return lines.map((row, i) => mdText(x + w / 2, top + i * (fs + 2), row, fs, '#000000', 'middle', weight)).join('');
    }
    /** A run's real painted size; the base size is only a fallback for undeclared runs. */
    function mdCommentRunSize(run, size) { return run && run.pt ? run.pt : size; }
    /** Native 14px body lines sit 17px apart; existing 11px lines use 13px. Both are ~1.2x the painted size. */
    function mdCommentLineHeight(line, size, base) {
        if (typeof line === 'string') return Math.max(base || 0, Math.round(size * 1.2));
        let height = base || 0;
        for (const run of line) height = Math.max(height, Math.round(mdCommentRunSize(run, size) * 1.2));
        if (!line.length && line.blankPt) height = Math.max(height, Math.round(line.blankPt * 1.2));
        return height;
    }
    function mdCommentLines(source, maxWidth, size, measure) {
        const textWidth = measure || mdTextW;
        const value = String(source || "");
        // 源 Note 的正文也可能是纯文字；<<block>> 等内容不能交给 HTML 解析器吞掉。
        if (!/<\/?(?:html|head|body|p|div|span|br|b|strong|i|em|u|a|ul|ol|li|table|tr|td|font|style|script)(?:\s[^<>]*|\/?)>/i.test(value))
            return mdWrapText(value, maxWidth, size, measure).map(text => [{ text, bold: false, italic: false, link: false }]);
        if (typeof DOMParser === "undefined") return mdWrapText(String(source || "").replace(/<head\b[^>]*>[\s\S]*?<\/head>|<style\b[^>]*>[\s\S]*?<\/style>|<script\b[^>]*>[\s\S]*?<\/script>|<[^>]+>/gi, " ")
            .replace(/\s+/g,' ').trim()
            .replace(/&(#x[0-9a-f]+|#\d+|nbsp|quot|apos|lt|gt|amp);/gi, (entity,token) => {
                if(token[0] !== '#') return {nbsp:' ',quot:'"',apos:"'",lt:'<',gt:'>',amp:'&'}[token.toLowerCase()] || entity;
                const hex=token[1].toLowerCase()==='x', point=parseInt(token.slice(hex?2:1),hex?16:10);
                return point>=0 && point<=0x10ffff ? String.fromCodePoint(point) : entity;
            }), maxWidth, size, measure)
            .map(text => [{ text, bold: false, italic: false, link: false }]);
        const doc = new DOMParser().parseFromString(String(source || ""), "text/html"), lines = [[]];
        const br = () => { if (lines[lines.length - 1].length) lines.push([]); };
        const walk = (node, style) => {
            if (node.nodeType === 3) {
                const raw = node.nodeValue;
                const value = raw.replace(/\s+/g, " ");
                if (!value) return;
                if (!value.trim()) {
                    // Only <p>&#160;</p> (NBSP, not inter-tag indentation) is a visible blank line in MagicDraw.
                    if (/\u00a0/.test(raw) && !raw.replace(/\s+/g, "").length)
                        lines[lines.length - 1].push({ text: "", blank: true, ...style });
                    return;
                }
                lines[lines.length - 1].push({ text: value, ...style });
                return;
            }
            if (node.nodeType !== 1) return;
            const tag = node.tagName.toLowerCase();
            if (["head", "style", "script", "title"].includes(tag)) return;
            if (["p", "div", "ul", "ol", "li"].includes(tag)) br();
            if (tag === "li") lines[lines.length - 1].push({ text: "• ", ...style });
            const color = mdSourceColor(node.getAttribute?.('color'));
            // MagicDraw's SVG export renders a source 14pt span at 14px; use the declared pt
            // value as the run size rather than a CSS-standard pt->px conversion.
            const inline = /font-size:\s*(\d+(?:\.\d+)?)pt/i.exec(node.getAttribute?.('style') || '');
            const next = { ...style, color: color || style.color, bold: style.bold || tag === "b" || tag === "strong", italic: style.italic || tag === "i" || tag === "em", link: style.link || tag === "a", ...(inline ? { pt: Number(inline[1]) } : {}) };
            if (tag === "br") br(); else for (const child of node.childNodes) walk(child, next);
            if (["p", "div", "ul", "ol", "li"].includes(tag)) br();
        };
        walk(doc.body, {});
        const output = [[]], blankRows = new Set(); let width = 0;
        const nextLine = () => {
            const last = output[output.length - 1];
            if (last.length || blankRows.has(output.length - 1)) output.push([]);
            width = 0;
        };
        lines.forEach((line, index) => {
            if (index) nextLine();
            line.forEach(run => {
                if (run.blank) {
                    const blank = Object.assign([], { blankPt: mdCommentRunSize(run, size) });
                    output.push(blank); blankRows.add(output.length - 1); width = 0; return;
                }
                // Wrapping must measure the run's own painted size and bold weight, not the base size.
                const runSize = mdCommentRunSize(run, size), weight = run.bold ? 'bold' : null;
                (run.text.match(/\s+|\S+/g) || []).forEach(word => {
                    if (width && !/^\s+$/.test(word) && width + textWidth(word, runSize, weight) > maxWidth) nextLine();
                    const row = output[output.length - 1], last = row[row.length - 1];
                    if (last && last.bold === run.bold && last.italic === run.italic && last.link === run.link && last.color === run.color && last.pt === run.pt) last.text += word;
                    else row.push({ ...run, text: word });
                    width += textWidth(word, runSize, weight);
                });
            });
        });
        return output.filter((row, i) => row.some(run => run.text.trim()) || blankRows.has(i));
    }
    function mdCommentText(source, x, y, maxWidth, size, lineHeight, rows) {
        const list = rows || mdCommentLines(source, maxWidth, size, mdSourceTextW);
        let baseline = y;
        return list.map(line => {
            const painted = '<text x="' + x + '" y="' + baseline + '" font-size="' + size + '" fill="#000000">' +
                line.map(run => '<tspan' + (run.pt ? ' font-size="' + run.pt + '"' : '') + (run.bold ? ' font-weight="bold"' : '') + (run.italic ? ' font-style="italic"' : '') +
                    (run.link ? ' fill="#0000ff" text-decoration="underline"' : run.color ? ' fill="'+run.color+'"' : '') + '>' + esc(run.text) + '</tspan>').join("") + '</text>';
            baseline += mdCommentLineHeight(line, size, lineHeight);
            return painted;
        }).join("");
    }
    let mdSourceMeasureContext;
    function mdSourceTextW(text, size, weight) {
        if (mdSourceMeasureContext === undefined) mdSourceMeasureContext = document.createElement('canvas').getContext?.('2d') || null;
        if (!mdSourceMeasureContext) return mdTextW(text,size);
        mdSourceMeasureContext.font = (weight ? weight + ' ' : '') + size + 'px Arial, "Microsoft YaHei", sans-serif';
        return mdSourceMeasureContext.measureText(text).width;
    }
    function mdSourceLabelText(label, dx, dy, size, color) {
        const box = parseBounds(label.bounds);
        if (!box || typeof label.text !== "string") return "";
        // The saved label rectangle includes wrapping even when its text has no literal newline.
        const rows = mdCommentLines(label.text, box.h < 2*(size+2) ? Infinity : box.w, size, mdSourceTextW);
        return rows.map((runs,i) => '<text x="'+(box.x+dx+box.w/2)+'" y="'+(box.y+dy+size+i*(size+2))+'" text-anchor="middle" font-size="'+size+'" fill="'+(color || '#000000')+'">'+
            runs.map(run => run.bold || run.italic ? '<tspan'+(run.bold ? ' font-weight="bold"' : '')+(run.italic ? ' font-style="italic"' : '')+'>'+esc(run.text)+'</tspan>' : esc(run.text)).join('')+'</text>').join('');
    }
    /* 端口/针脚是贴在宿主边框上的小方块，文字要写在宿主外侧——MagicDraw 的排法 */
    let MD_HOSTS = [];
    /* 本张图所有连线的箭头落点，标签让位用 */
    let MD_TIPS = [];
    /* 本张图所有连线的线段与图形边框，标签落位时用来挑不压线的地方 */
    let MD_SEGS = [];
    /* 本张图已经排好的连线标签，后来的要让位 */
    let MD_LABELS = [];
    /* 图形自己那行名字占的带子，连线标签别压上去 */
    let MD_TEXTS = [];
    /* 本张图的可视范围，标签不能挪出去被裁掉 */
    let MD_BOX = null;
    /* 本张图已经落位的形状侧文字（端口名那一类），后来的要让位 */
    let MD_PLACED = [];
    /* 本张图所有形状的外框：判断谁是谁的容器。22×22 的端口方块不算“成员” */
    let MD_ALLB = [];
    /* 容器之外真正要避开写字的图形本体 */
    let MD_LEAVES = [];
    /* 图形本体 + 贴在边框上的端口/针脚小方块：分栏那一行的字得绕开它们 */
    let MD_GLYPHS = [];
    let MD_NESTED_VIEW_BUDGET = 600;
    let MD_CHILDREN = new Map();
    function mdBoxKey(b) { return [b.x,b.y,b.w,b.h].join(","); }
    let MD_BOX_GRID = null;
    let MD_DIAGRAM_SOURCE_PROPERTIES = {};
    function buildMdBoxGrid(hosts, texts, glyphs, segs) {
        const cell=64, map=new Map();
        const add=(type,item,b)=>{const x0=Math.floor(b.x/cell),x1=Math.floor((b.x+b.w)/cell),y0=Math.floor(b.y/cell),y1=Math.floor((b.y+b.h)/cell);
            for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++){const k=x+","+y;let g=map.get(k);if(!g)map.set(k,g={placed:[],texts:[],glyphs:[],segs:[]});g[type].push(item);}};
        hosts.forEach(b=>add("placed",b,b));texts.forEach(b=>add("texts",b,b));glyphs.forEach(b=>add("glyphs",b,b));
        segs.forEach(s=>add("segs",s,{x:Math.min(s.a.x,s.b.x),y:Math.min(s.a.y,s.b.y),w:Math.abs(s.a.x-s.b.x)||1,h:Math.abs(s.a.y-s.b.y)||1}));
        return {cell,map};
    }
    function mdGridQuery(grid,r) {
        const out={placed:[],texts:[],glyphs:[],segs:[]},seen={placed:new Set(),texts:new Set(),glyphs:new Set(),segs:new Set()};
        const x0=Math.floor(r.x/grid.cell),x1=Math.floor((r.x+r.w)/grid.cell),y0=Math.floor(r.y/grid.cell),y1=Math.floor((r.y+r.h)/grid.cell);
        for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++){const g=grid.map.get(x+","+y);if(!g)continue;
            for(const k of Object.keys(out))for(const v of g[k])if(!seen[k].has(v)){seen[k].add(v);out[k].push(v);}}
        return out;
    }
    /** 矩形 a 是否把 b 整个包住（留 1 px 容差） */
    function mdInside(a, b) {
        return b.x >= a.x - 1 && b.y >= a.y - 1 &&
            b.x + b.w <= a.x + a.w + 1 && b.y + b.h <= a.y + a.h + 1;
    }
    /** 这个框里还画着别的图形——它就是容器，成员已经摊在图上了 */
    function mdHasChild(b) {
        return (MD_CHILDREN.get(mdBoxKey(b))||[]).some(q => q.w > 26 && q.h > 14 &&
            q.w * q.h < b.w * b.h * 0.98 && mdInside(b, q));
    }
    // 源设置要求顶部留白时，正文避开本视图所属的顶部端口；框和端口仍用原坐标。
    function mdPartHeaderInset(v, b, properties) {
        if (!/^BORDER_ELEMENT_MARGIN_(?:ALL|TOP|TOP_BOTTOM)$/.test(properties.BORDER_ELEMENT_MARGIN || "")) return 0;
        const ids = new Set(mdSourceList(v, "mdBorderPortIds"));
        return (MD_CHILDREN.get(mdBoxKey(b)) || []).reduce((inset, q) => {
            if (!ids.has(q.viewId) || q.y > b.y + 1 || q.y + q.h <= b.y ||
                q.x < b.x - 1 || q.x + q.w > b.x + b.w + 1) return inset;
            return Math.max(inset, q.y + q.h - b.y);
        }, 0);
    }
    function mdHostOf(x, y, w, h) {
        const pcx = x + w / 2, pcy = y + h / 2;
        let best = null;
        MD_HOSTS.forEach(b => {
            if (pcx < b.x - 2 || pcx > b.x + b.w + 2 || pcy < b.y - 2 || pcy > b.y + b.h + 2) return;
            if (!best || b.w * b.h < best.w * best.h) best = b;
        });
        return best;
    }
    function mdSideOf(host, x, y, w, h) {
        const pcx = x + w / 2, pcy = y + h / 2;
        const cand = [
            ["left", pcx - host.x], ["right", host.x + host.w - pcx],
            ["top", pcy - host.y], ["bottom", host.y + host.h - pcy]
        ].sort((a, b) => a[1] - b[1]);
        return cand[0][1] > Math.min(host.w, host.h) * 0.6 ? null : cand[0][0];
    }
    /** 形状侧文字打分：压到别的字最不行，其次是别的图形本体和线；贴在宿主底色上无所谓 */
    function mdLabelScore(R, host, self) {
        let sc = 0;
        if (MD_BOX && (R.x < MD_BOX.x - 1 || R.y < MD_BOX.y - 1 ||
            R.x + R.w > MD_BOX.x + MD_BOX.w + 1 || R.y + R.h > MD_BOX.y + MD_BOX.h + 1)) sc += 1e5;
        const near=MD_BOX_GRID?mdGridQuery(MD_BOX_GRID,R):null;
        MD_PLACED.forEach(Q => { sc += 80 * boxOv(R, Q); });
        (near?near.texts:MD_TEXTS).forEach(Q => { sc += 80 * boxOv(R, Q); });
        (near?near.glyphs:MD_GLYPHS).forEach(Q => {
            if (self && Q.x === self.x && Q.y === self.y && Q.w === self.w && Q.h === self.h) return;
            if (host && Q.x === host.x && Q.y === host.y && Q.w === host.w && Q.h === host.h) return;
            sc += 12 * boxOv(R, Q);
        });
        (near?near.segs:MD_SEGS).forEach(s => { if (segHitsRect(s, R.x, R.y, R.w, R.h)) sc += 300; });
        if (host) sc += 0.02 * boxOv(R, host);
        return sc;
    }
    /** 候选落位撑出来的文字框：mode 决定往哪个方向长，构造型那行也算进去 */
    function mdLabelBox(c, tw, fs, hasStereo) {
        const w = tw + 4;
        const x = c.mode === "start" ? c.ax - 2 : c.mode === "end" ? c.ax - w + 2 : c.ax - w / 2;
        const top = c.ty - fs - (hasStereo ? 12 : 0) + 1;
        return { x: x, y: top, w: w, h: fs + 3 + (hasStereo ? 12 : 0) };
    }
    /** 只对缺少独立坐标的标签排版：优先贴近端口外侧，避开模块标题、其他标签和连线。
     * 完整保留标签内容及端口几何；有源标签坐标的视图不走此回退。 */
    function mdPortLabel(side, x, y, w, h, name, stereo, host) {
        if (!name && !stereo) return "";
        const fs = 10, ss = 8, gap = 14, off = 7;
        const cx = x + w / 2, cy = y + h / 2;
        const stTxt = stereo ? "«" + stereo + "»" : "";
        const tw = Math.max(mdTextW(name || "", fs), mdTextW(stTxt, ss));
        const height = name && stTxt ? fs + gap + 3 : fs + 3;
        const candidates = [];
        const sides = [side || "bottom", ...["left", "right", "top", "bottom"].filter(s => s !== (side || "bottom"))];
        sides.forEach((s, rank) => {
            for (const shift of [0, -16, 16, -32, 32, -48, 48, -72, 72, -104, 104, -144, 144]) {
                let ax = cx, base = cy + fs * .36, anchor = "middle";
                if (s === "left") { ax = x - off; anchor = "end"; base += shift; }
                else if (s === "right") { ax = x + w + off; anchor = "start"; base += shift; }
                else if (s === "top") { ax += shift; base = y - 5; }
                else { ax += shift; base = y + h + fs + 5 + (name && stTxt ? gap : 0); }
                const R = {x:anchor === "end" ? ax-tw-2 : anchor === "start" ? ax-2 : ax-tw/2-2,
                    y:base-fs-(name && stTxt ? gap : 0),w:tw+4,h:height};
                candidates.push({ax,base,anchor,R,score:mdLabelScore(R,host,{x,y,w,h}) + rank * 60 + Math.abs(shift) * 2});
            }
        });
        candidates.sort((a,b)=>a.score-b.score);
        const {ax,base,anchor,R} = candidates[0];
        MD_PLACED.push(R);
        return '<g class="fallback-port-label">' +
            (stTxt ? mdText(ax, base - (name ? gap : 0), stTxt, ss, "#000000", anchor) : "") +
            (name ? mdText(ax, base, name, fs, "#000000", anchor) : "") + '</g>';
    }
    function mdFlowPortDirectionSvg(v, x, y, w, h, portStroke) {
        const source = v.style || {}, el = refOf(v.modelElementId);
        // A direction tag on another profile's Port is not a SysML direction glyph.
        // Legacy parser caches only whitelist SysML FlowPort; new source qualification takes precedence.
        const eligible = Object.prototype.hasOwnProperty.call(source, "mdFlowPortDirectionVisible")
            ? source.mdFlowPortDirectionVisible === "true"
            : ((el && el.stereotypes) || []).some(s => s === "FlowPort");
        const direction = String(source.mdFlowPortDirection || "").toLowerCase();
        if (!eligible) return "";
        if (!/^(in|out|inout)$/.test(direction) || mdSourceDisplay(v).properties.SHOW_PORT_DIRECTION === "false") return "";
        const host = mdHostOf(x, y, w, h) || parseBounds((v.style || {}).mdPortFrameBounds), side = host && mdSideOf(host, x, y, w, h);
        if (!side) return "";
        const inward = { left: [1, 0], right: [-1, 0], top: [0, 1], bottom: [0, -1] }[side];
        const outward = [-inward[0], -inward[1]];
        const cx = x + w / 2, cy = y + h / 2;
        if (direction === "inout") {
            // Native bidirectional ports use two separate open heads in the port's pen color.
            // Keep the integer center used by the port glyph, including odd-sized frames.
            const vertical = side === 'top' || side === 'bottom';
            const axis = vertical ? h : w, cross = vertical ? w : h;
            const a = Math.min(2,axis/5), b = axis-a, depth = Math.min(4,(b-a)/2), half = Math.min(2,cross/4);
            const point = (along,across=0) => vertical ? (x+Math.floor(w/2)+across)+','+(y+along) : (x+along)+','+(y+Math.floor(h/2)+across);
            const path = 'M'+point(a)+'L'+point(a+depth)+'M'+point(b)+'L'+point(Math.max(a+depth,b-depth-1))+
                'M'+point(a+depth,-half)+'L'+point(a)+'L'+point(a+depth,half)+
                'M'+point(b-depth,half)+'L'+point(b)+'L'+point(b-depth,-half);
            return '<g data-flow-port-direction="inout" pointer-events="none"><path d="'+path+'" fill="none" stroke="'+esc(portStroke || mdSourceColor(mdSourceDisplay(v).properties.PEN_COLOR) || mdStyle(el,v.kind).stroke)+'" stroke-width="1"/></g>';
        }
        const [dx, dy] = direction === "in" ? inward : outward;
        const sx = cx - dx * 4, sy = cy - dy * 4, tx = cx + dx * 4, ty = cy + dy * 4;
        const bx = tx - dx * 2.8, by = ty - dy * 2.8, px = -dy * 1.8, py = dx * 1.8;
        const paths = '<path d="M'+sx+','+sy+'L'+bx+','+by+'M'+tx+','+ty+'L'+(bx+px)+','+(by+py)+'L'+(bx-px)+','+(by-py)+'Z" fill="#000000" stroke="#000000" stroke-width="0.8" stroke-linejoin="round"/>';
        return '<g data-flow-port-direction="' + direction + '" pointer-events="none">' + paths + '</g>';
    }
    function mdText(x, y, s, size, fill, anchor, weight) {        return '<text x="' + x + '" y="' + y + '" text-anchor="' + (anchor || "middle") +
            '" font-size="' + size + '" fill="' + (fill || "#000000") + '"' +
            (weight ? ' font-weight="' + weight + '"' : "") + ">" + esc(s) + "</text>";
    }
    /* 嵌套图框要把内容裁在自己的边框里，clipPath 的 id 在这里攒、由 buildDiagramSvg 写进 defs */
    let MD_CLIPS = [];
    /** MagicDraw 的左上角页签：图框和嵌套图框都用它写图名 */
    function mdTab(x, y, w, d, stroke, fill, prefix, stereo = '', contextLabel = '') {
        if (!d) return "";
        const bold = prefix && d.startsWith(prefix+' ') ? prefix : '';
        const textWidth = mdSourceTextW(d, 11) + (bold ? mdSourceTextW(bold,11,'bold')-mdSourceTextW(bold,11) : 0);
        const extraHeight = stereo ? stereo.split('\n').length * 12 : 0;
        const tw = Math.min(w, Math.ceil(Math.max(textWidth, ...stereo.split('\n').map(row=>mdSourceTextW(row,10)))) + 16);
        const cut = Math.min(9, tw / 3);
        const contextAt = contextLabel ? d.indexOf(contextLabel, bold.length) : -1;
        const rest = contextAt >= bold.length && contextAt >= 0
            ? esc(d.slice(bold.length,contextAt))+'<tspan text-decoration="underline">'+esc(contextLabel)+'</tspan>'+esc(d.slice(contextAt+contextLabel.length))
            : esc(d.slice(bold.length));
        return '<path data-diagram-tab="true" d="M'+x+','+y+'H'+(x+tw)+'V'+(y+12+extraHeight)+'L'+(x+tw-cut)+','+(y+18+extraHeight)+'H'+x+'Z" fill="'+mdPaint(fill || "#E1E1C3")+'" stroke="'+stroke+'" stroke-width="1"/>' +
            (stereo ? mdStereoText(x+tw/2,y+11,stereo,10,tw-12) : '') +
            '<text x="'+(x+7)+'" y="'+(y+13+extraHeight)+'" font-size="11" fill="#000000"'+
            (textWidth > tw-16 ? ' textLength="'+Math.max(1,tw-16)+'" lengthAdjust="spacingAndGlyphs"' : '')+'>'+
            (bold ? '<tspan font-weight="bold">'+esc(bold)+'</tspan>' : '')+rest+'</text>';
    }
    // 图引用以目标 ID 为准，Note 与 DiagramShape 都可能引用图，不能按名称猜测。
    function diagramLinkAttrs(v) {
        if (MD_FRAME_RE.test(String(v.kind || "")) || v.presentationKind === "diagram-structure") return "";
        const target = findDiagram((v.style || {}).mdHyperlinkDiagramId || v.modelElementId);
        if (!target || String(target.id) === String(v.diagramId)) return "";
        return ' data-diagram-id="' + esc(target.id) + '"';
    }
    function shapeSvg(v, hl) {
        const b = parseBounds(v.bounds);
        if (!b) return "";
        const el = refOf(v.modelElementId);
        const flowSpecification = el && (el.stereotypes || []).some(s => /^FlowSpecification$/i.test(String(s)));
        const sourceMetaClass = (v.style || {}).mdSourceMetaClass;
        const displayStereotypes = mdSourceList(v, 'mdSourceStereotypes');
        const displayElement = sourceMetaClass || displayStereotypes.length
            ? {...el, metaClass: sourceMetaClass || el?.metaClass, stereotypes: displayStereotypes.length ? displayStereotypes : el?.stereotypes}
            : el;
        const style = Object.assign({}, mdStyle(displayElement, v.kind));
        const sourceProperties = Object.assign({}, MD_DIAGRAM_SOURCE_PROPERTIES, mdSourceDisplay(v).properties);
        const fill = mdSourceColor(sourceProperties.FILL_COLOR), pen = mdSourceColor(sourceProperties.PEN_COLOR);
        if (sourceProperties.USE_FILL_COLOR === "false") style.fill = "none";
        else if (fill) {
            // 源显式 FILL_COLOR 用 mdSrc: 前缀随 style.fill 传到 mdPaint，让它取独立的
            // mdgs… 渐变 id；默认调色板色仍走 mdg…，两类即使同色同大小写也互不污染。
            style.fill = (sourceProperties.FILL_COLOR != null ? "mdSrc:" : "") + fill;
        }
        if (pen) style.stroke = pen;
        const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
        const sw = 1;
        const stroke = style.stroke || MD_PEN;
        const x = b.x, y = b.y, w = b.w, h = b.h;
        const shadow = style.shape !== "frame" && style.shape !== "label" && style.shape !== "region"
            ? ' filter="url(#mdShadow)"' : "";
        const open = '<g data-kind="element" data-eid="' + esc(v.modelElementId || "") + '" data-vid="' + esc(v.id || "") + '"' + diagramLinkAttrs(v) + '>';
        if (v.kind === "ImageShape") {
            const data = String((v.style || {}).mdImageData || "");
            return /^data:image\/(?:png|jpeg|gif);base64,[A-Za-z0-9+/]+={0,2}$/.test(data)
                ? open + '<image data-source-image="true" x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" preserveAspectRatio="none" href="'+data+'"/></g>' : "";
        }
        if (v.kind === 'StateInvariant') {
            const body = String(v.style?.mdSourceText ?? el?.name ?? '');
            return open + '<rect data-state-invariant="true" x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="6" fill="'+mdPaint(style.fill)+'" stroke="'+stroke+'"/>' +
                mdBoxText(body,x+4,y+2,w-8,h-4) + '</g>';
        }
        if (v.kind === 'DiagramLegendShape' && v.style?.mdDiagramLegend) {
            let legend;
            try { legend=JSON.parse(v.style.mdDiagramLegend); } catch (_) {}
            if (Array.isArray(legend?.items)) {
                // Adornment colors are signed hexadecimal ARGB, unlike decimal display-manager colors.
                const color=value=>/^-?[0-9a-f]+$/i.test(String(value)) ? '#'+(parseInt(value,16)&0xffffff).toString(16).padStart(6,'0') : mdSourceColor(value);
                const rowHeight=Math.min(18,Math.max(8,(h-24)/Math.max(1,legend.items.length)));
                const title=el?.name || v.label || '';
                const rows=legend.items.map((item,i)=>{
                    const top=y+21+i*rowHeight, fill=item.useFill === 'NO' ? 'none' : color(item.fillColor) || '#ffffff';
                    const opacity=Number.isFinite(Number(item.transparency)) ? Math.max(0,Math.min(1,1-Number(item.transparency)/100)) : 1;
                    return '<g data-legend-item="true"><rect x="'+(x+6)+'" y="'+top+'" width="14" height="12" fill="'+fill+'" fill-opacity="'+opacity+'" stroke="'+(color(item.penColor)||stroke)+'"/>' +
                        mdText(x+25,top+10,String(item.name || ''),Math.min(11,rowHeight-2),color(item.textColor)||'#000000','start') + '</g>';
                }).join('');
                return open+'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+mdPaint(style.fill)+'" stroke="'+stroke+'"/>'+mdBoxText(title,x+4,y+1,w-8,17,11,'bold')+rows+'</g>';
            }
        }
        /* RectangularShape can be a source-only Link callout with no semantic element. */
        if (!el && v.kind === "RectangularShape" && (v.style || {}).mdSourceText != null) {
            const body = String(v.style.mdSourceText || '');
            const text = mdCommentText(body, x+3, y+14, Math.max(1,w-6),11,13);
            const rounded = sourceProperties.ROUNDED === 'true' || sourceProperties.IS_ROUNDED === 'true' ? ' rx="9"' : '';
            const dash = sourceProperties.LINE_STYLE === 'DASHED' ? ' stroke-dasharray="5 3"' : sourceProperties.LINE_STYLE === 'DOTTED' ? ' stroke-dasharray="1 3"' : '';
            return open + '<rect data-source-rectangle="true" x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'"'+rounded+' fill="'+mdPaint(style.fill)+'" stroke="'+stroke+'" stroke-width="1"'+dash+'/>' + text + '</g>';
        }
        if (v.kind === "Part" && /(^|:)Property$/.test(String(el && el.metaClass || ""))) {
            const type = refOf((el.attributes || {}).type);
            const kinds = (type && type.stereotypes || []).map(String);
            const isConstraint = kinds.some(s => /(?:^|:)ConstraintBlock$/i.test(s));
            const sourceMeta = String((v.style || {}).mdPartTypeMetaClass || "");
            const isValue = kinds.some(s => /(?:^|:)ValueType$/i.test(s)) ||
                /(?:^|:)(DataType|PrimitiveType|Enumeration)$/.test(String(type && type.metaClass || sourceMeta));
            // A Block classifier's keyword belongs to the classifier, not its part's header.
            const typeLabel = isConstraint ? "constraint" : isValue ? "valueType" : "";
            const hiddenStereo = /STEREOTYPE_DISPLAY_MODE_(?:DO_NOT_DISPLAY_STEREOTYPES|ICON|SHAPE_IMAGE)$/.test(sourceProperties.STEREOTYPES_DISPLAY_MODE || "");
            const typeKeywords = isConstraint ? kinds.filter(s=>!/^(Block|ConstraintBlock|ValueType)$/.test(s)).map(s=>MD_STER[s] || MD_STER_EXTRA[s] || s) : [];
            const stereo = !hiddenStereo && sourceProperties.SYSML_ELEMENT_TYPE !== "false"
                ? [typeLabel,...typeKeywords].filter(Boolean).map(s=>'«'+s+'»').join('\n') : "";
            const stereoHeight = stereo ? stereo.split('\n').length*13 : 0;
            const label = (v.style?.mdInheritedSign === 'true' ? '^' : '') + (v.label || mdTypedName(el, v));
            const formulas = isConstraint && sourceProperties.SHOW_CONSTRAINTS !== "false" ? mdSourceList(v,"mdPartConstraintRows") : [];
            const container = mdHasChild(b);
            const initialValues = sourceProperties.SUPPRESS_IBD_INITIALVALUES_COMPARTMENT === "false"
                ? mdSourceList(v,"mdInitialValues") : [];
            const propertyRows = sourceProperties.SHOW_ELEMENT_PROPERTIES === "true" ? mdSourceList(v,"mdElementPropertyRows") : [];
            const hasCompartments = initialValues.length || propertyRows.length;
            const inset = mdPartHeaderInset(v, b, sourceProperties), textY = y + inset;
            let fs = 11, rows;
            const wrap = size => sourceProperties.WRAP_WORDS === "true" || isConstraint
                ? mdWrapText(label, w - 14, size) : [label];
            rows = wrap(fs);
            const headerHeight = hasCompartments ? inset + stereoHeight + rows.length * 13 + 4 :
                container ? inset + stereoHeight + rows.length * 13 + 5 : h;
            const need = size => stereoHeight + wrap(size).length * (size + 2) + formulas.length * 12 + 4;
            while ((need(fs) > headerHeight - inset || wrap(fs).some(row => mdTextW(row,fs) > w-12)) && fs > 8) fs -= .5;
            rows = wrap(fs);
            const header = (stereo ? mdStereoText(cx,textY+12,stereo,10,w-8) : "") +
                rows.map((row,i) => mdText(cx,textY+stereoHeight+(stereo ? 1 : 2)+fs+i*(fs+2),row,fs,"#000000","middle",sourceProperties.SHOW_HEADER_IN_BOLD === "false" ? null : "bold")).join("");
            const formulaTop = textY + stereoHeight+(stereo ? 1 : 2) + rows.length * (fs+2) + 1;
            const body = formulas.flatMap(value => mdWrapText(value,w-14,10)).map((row,i) => mdText(cx,formulaTop+10+i*12,row,10,"#000000")).join("");
            let compartments = '', compartmentY = y + headerHeight;
            const divider = () => sourceProperties.SHOW_LINE_BETWEEN_COMPARTMENTS === "false" ? '' :
                '<line data-part-compartment="true" x1="'+x+'" y1="'+compartmentY+'" x2="'+(x+w)+'" y2="'+compartmentY+'" stroke="'+stroke+'"/>';
            if (propertyRows.length) {
                compartments += divider();
                propertyRows.forEach(row => { compartments += mdText(x+6,compartmentY+12,row,10,'#000000','start'); compartmentY += 14; });
            }
            if (initialValues.length) {
                compartments += divider();
                if (sourceProperties.SHOW_DEFAULT_VALUE_COMPARTMENT_NAME !== "false") {
                    compartments += mdText(cx,compartmentY+11,'initial values',9,'#777777').replace('<text ','<text font-style="italic" ');
                    compartmentY += 13;
                }
                initialValues.forEach(row => {
                    const text = row.name + (row.type && sourceProperties.SHOW_SLOT_TYPE_ON_PART !== 'SHOW_TYPE_MODE_NONE' ? ' : '+row.type : '') + ' = '+row.value;
                    mdWrapText(text,w-12,10,mdSourceTextW).forEach(line => {
                        compartments += mdText(x+6,compartmentY+11,line,10,'#000000','start'); compartmentY += 12;
                    });
                });
                compartmentY += 3;
            }
            if (hasCompartments && container) compartments += divider();
            const reference = !isValue && !isConstraint && (el.attributes || {}).aggregation !== "composite";
            return open + '<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+(isConstraint ? 5 : 0)+'" fill="'+mdPaint(style.fill)+'" stroke="'+stroke+'"'+(reference ? ' stroke-dasharray="8 5"' : '')+shadow+'/>' +
                header + body + compartments + (!hasCompartments && container ? '<line x1="'+x+'" y1="'+(y+headerHeight)+'" x2="'+(x+w)+'" y2="'+(y+headerHeight)+'" stroke="'+stroke+'"/>' : '') + '</g>';
        }
        /* 实例规约：源构造型 + 下划线「name : classifier」+ 槽「name = value」分栏。
         * 只画校验端补进来的源展示元数据；缺字段时保持原有纯名称画法，旧图不受影响。 */
        if (v.kind === "InstanceSpecification" || /(^|:)InstanceSpecification$/.test(String(el && el.metaClass || ""))) {
            const spec = mdInstanceSpec(v);
            if (spec) {
                const p = sourceProperties;
                const innerW = Math.max(1, w - 12);
                const weight = p.SHOW_HEADER_IN_BOLD === "false" ? null : "bold";
                const shrink = (rows, bold) => {
                    let size = 11;
                    while (size > 6 && rows.some(row => mdSourceTextW(row, size, bold) > innerW)) size -= 0.5;
                    return size;
                };
                const name = spec.name || shown;
                const classifier = p.SHOW_OBJECT_CLASS === "false" ? "" : spec.classifiers.join(", ");
                const title = name + (classifier ? " : " + classifier : "");
                /* 先按整行实测退字号；只有退到最小字号仍放不下才截断，保证文字不越出源框 */
                const rowText = (row, size) => mdSourceTextW(row, size, weight) > innerW ? mdFit(row, innerW, size) : row;
                let titleRows = p.WRAP_WORDS === "true" ? mdWrapText(title, innerW, 11, mdSourceTextW) : [title];
                if (!title.trim()) titleRows = [];
                const titleFs = shrink(titleRows, weight);
                const stereoText = spec.stereotypes.length ? "«" + spec.stereotypes.map(s => mdStereo({stereotypes:[s]})).filter(Boolean).join(", ") + "»" : "";
                /* 实例的类型/构造型显示由源 SECONDARY_IMAGE_AND_STEREOTYPE_DISPLAY_MODE 与本图构造型文字模式共同决定 */
                const showStereo = !!stereoText && p.SECONDARY_IMAGE_AND_STEREOTYPE_DISPLAY_MODE !== "DO_NOT_DISPLAY" &&
                    !/STEREOTYPE_DISPLAY_MODE_(?:DO_NOT_DISPLAY_STEREOTYPES|ICON|SHAPE_IMAGE)$/.test(p.STEREOTYPES_DISPLAY_MODE || "");
                const top = y + 3;
                let contents = "", titleBase = showStereo ? top + 25 : top + 14;
                if (showStereo) contents += '<g data-instance-stereotype="true">' + mdText(cx, top + 10, mdFit(stereoText, innerW, 11), 11, "#000000") + '</g>';
                if (titleRows.length) {
                    let under = "";
                    titleRows.forEach((row, i) => {
                        const by = titleBase + i * (titleFs + 2);
                        const shownRow = rowText(row, titleFs);
                        const tw = Math.min(innerW, mdSourceTextW(shownRow, titleFs, weight));
                        contents += mdText(cx, by, shownRow, titleFs, "#000000", "middle", weight);
                        /* UML 实例名带下划线；下划线画在基线下 1px，宽度按实测文字宽度（MagicDraw 同款居中） */
                        if (by + 2 <= y + h) under += '<line x1="' + (cx - tw / 2) + '" y1="' + (by + 1) + '" x2="' + (cx + tw / 2) + '" y2="' + (by + 1) + '" stroke="#000000" stroke-width="1"/>';
                    });
                    contents += '<g data-instance-title="true">' + under + '</g>';
                }
                const slotRows = (p.SUPPRESS_OBJECT_ATTRIBUTES === "true" ? [] : spec.slots)
                    .map(slot => slot.value === "" ? slot.name : slot.name + " = " + slot.value)
                    .filter(row => row !== "");
                let slotBase = titleBase + Math.max(0, titleRows.length - 1) * (titleFs + 2) + 5;
                if (slotRows.length) {
                    const slotFs = shrink(slotRows, null);
                    const divider = p.SHOW_LINE_BETWEEN_COMPARTMENTS === "false" ? "" :
                        '<line data-instance-slots-divider="true" x1="' + x + '" y1="' + slotBase + '" x2="' + (x + w) + '" y2="' + slotBase + '" stroke="' + stroke + '"/>';
                    contents += '<g data-instance-slots="true">' + divider;
                    for (let i = 0; i < slotRows.length; i++) {
                        const by = slotBase + 14 + i * 15;
                        if (by > y + h - 2) break;
                        const row = slotRows[i];
                        contents += mdText(x + 6, by, mdSourceTextW(row, slotFs) > innerW ? mdFit(row, innerW, slotFs) : row, slotFs, "#000000", "start");
                    }
                    contents += '</g>';
                }
                return open + '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="' + mdPaint(style.fill) +
                    '" stroke="' + stroke + '" stroke-width="' + sw + '"' + shadow + '/>' + contents + '</g>';
            }
        }
        if (style.shape === "swimlane") {
            const original = parseBounds((v.style || {}).mdSourceBounds) || b;
            const childTops = (currentModel.views || []).filter(child => child.diagramId === v.diagramId && child.kind === 'SwimlaneHeader' &&
                refOf(child.modelElementId)?.ownerId === el?.id).map(child => parseBounds(child.bounds)).filter(Boolean)
                .filter(child => child.y > y && child.y < y+h && child.x >= x && child.x+child.w <= x+w).map(child => child.y);
            const titleHeight = childTops.length ? Math.min(...childTops)-y : h;
            const cells = mdSourceList(v, "mdSwimlaneCells").map(parseBounds).filter(Boolean);
            const lines = cells.map(cell => {
                const dx = x - original.x, dy = y - original.y;
                const vertical = Math.abs(cell.x - original.x) < 1 && Math.abs(cell.w - original.w) < 1;
                const d = vertical
                    ? 'M' + (cell.x + dx) + ',' + (cell.y + dy) + 'v' + cell.h + ' M' + (cell.x + dx + cell.w) + ',' + (cell.y + dy) + 'v' + cell.h
                    : 'M' + (cell.x + dx) + ',' + (cell.y + dy) + 'h' + cell.w + ' M' + (cell.x + dx) + ',' + (cell.y + dy + cell.h) + 'h' + cell.w;
                return '<path class="source-swimlane-boundary" d="' + d + '" fill="none" stroke="' + stroke + '" stroke-width="2"/>';
            }).join("");
            const allocated = (el?.stereotypes || []).some(s => /(?:^|:)AllocateActivityPartition$/i.test(String(s)));
            const hiddenStereo = sourceProperties.SECONDARY_IMAGE_AND_STEREOTYPE_DISPLAY_MODE === 'DO_NOT_DISPLAY' ||
                /STEREOTYPE_DISPLAY_MODE_(?:DO_NOT_DISPLAY_STEREOTYPES|ICON|SHAPE_IMAGE)$/.test(sourceProperties.STEREOTYPES_DISPLAY_MODE || '');
            const st = hiddenStereo ? '' : allocated ? '«allocate»' : mdSourceStereo(v);
            const name = (v.style || {}).mdPartitionName ?? mdDisplayName(el);
            // Native headers use 11px rows at the top, including peers spanning nested header bands.
            const stereoHeight = st.split('\n').length*13;
            const nameHeight = 13*mdWrapText(name,w-12,11,(text,size)=>mdSourceTextW(text,size,'bold')).length;
            const title = st && titleHeight >= 32 ? mdStereoText(cx,y+14,st,11,w-12) +
                mdBoxText(name,x+6,y+5+stereoHeight,w-12,Math.min(nameHeight,titleHeight-8-stereoHeight),11,'bold') :
                mdNameLabel(cx,x,y,w,titleHeight,name,st);
            return open + lines + '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="' + mdPaint(style.fill) + '" stroke="' + stroke + '" stroke-width="2"/>' + title + '</g>';
        }
        if (style.shape === "interruptible") return open + '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="10" fill="none" stroke="' + stroke + '" stroke-dasharray="8 5"/>' +
            (el?.name ? mdBoxText(el.name,x+4,y+3,w-8,Math.min(26,h-6),11) : '') + '</g>';
        if (style.shape !== 'note' && style.shape !== 'flowConnector' && !/ActivityParameterNode$/.test(String(el && el.metaClass || "")) &&
            (v.kind === "ObjectNode" || /(?:CentralBufferNode|DataStoreNode|ObjectNode)$/.test(String(el && el.metaClass || "")))) {
            const type = refOf((el && el.attributes || {}).type), source = v.style || {};
            const typeName = type ? derivedElementName(currentModel, type, refOf) : source.mdObjectTypeName || source.mdSourceTypeName || "";
            const name = v.label || (el ? derivedElementName(currentModel, el, refOf) : "");
            const title = name + (typeName && sourceProperties.SHOW_OBJECT_CLASS !== "false" ? (name ? ' : ' : ': ') + typeName : '');
            const typeStereo = mdStereo({stereotypes: Array.from(new Set([
                ...(el && el.stereotypes || []), ...(type && type.stereotypes || []), ...mdSourceList(v,'mdObjectTypeStereotypes')
            ]))});
            const stereotype = sourceProperties.SECONDARY_IMAGE_AND_STEREOTYPE_DISPLAY_MODE !== "DO_NOT_DISPLAY" && typeStereo ? '«'+typeStereo+'»' : '';
            const states = mdSourceList(v,'mdObjectStates');
            const rows = [stereotype,title,states.length ? '['+states.join(', ')+']' : ''].filter(Boolean);
            const fs = Math.max(8,Math.min(11,(h-4)/Math.max(1,rows.length)-2,...rows.map(row=>(w-8)/Math.max(mdTextW(row,1),1))));
            return open + '<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+mdPaint(style.fill)+'" stroke="'+stroke+'"'+shadow+'/>' +
                rows.map((row,i)=>mdText(cx,y+5+fs+i*(fs+3),row,fs,'#000000','middle',row===title && sourceProperties.SHOW_HEADER_IN_BOLD !== 'false' ? 'bold' : null)).join('')+'</g>';
        }
        if (style.shape === "acceptEvent") {
            const notch = Math.min(18, w / 4);
            return open + '<path d="M' + x + ',' + y + 'H' + (x+w) + 'V' + (y+h) + 'H' + x + 'L' + (x+notch) + ',' + cy + 'Z" fill="' + mdPaint(style.fill) + '" stroke="' + stroke + '"/>' + mdBoxText(v.style?.mdActionName ?? mdDisplayName(el),x+notch,y,w-notch,h,11,'bold',sourceProperties.WRAP_WORDS !== 'false') + '</g>';
        }
        if (style.shape === "sendSignal") {
            const tip = Math.min(18, w / 4);
            return open + '<path data-send-signal="true" d="M' + x + ',' + y + 'H' + (x+w-tip) + 'L' + (x+w) + ',' + cy + 'L' + (x+w-tip) + ',' + (y+h) + 'H' + x + 'Z" fill="' + mdPaint(style.fill) + '" stroke="' + stroke + '"' + shadow + '/>' +
                mdBoxText(v.label ?? v.style?.mdActionName ?? mdDisplayName(el),x+4,y,w-tip-4,h,11,'bold',sourceProperties.WRAP_WORDS !== 'false') + '</g>';
        }
        if (style.shape !== 'note' && /ActivityParameterNode$/.test(String(el && el.metaClass || ""))) {
            const parameter = refOf((el.attributes || {}).parameter);
            const a = parameter && parameter.attributes || el.attributes || {}, type = refOf(a.type);
            const name = v.label || (el.name || (parameter && parameter.name) || "");
            const typeName = v.style?.mdObjectTypeName || type?.name || '';
            const rows = [name + (typeName ? ' : ' + typeName : '')];
            if (String(a.isStream) === 'true') rows.push('{stream}');
            const continuous = [el, parameter].filter(Boolean).some(o => (o.stereotypes || []).some(s => /(?:^|:)continuous$/i.test(String(s))));
            if (continuous) rows.unshift('«continuous»');
            const typeStereotype = mdStereo({stereotypes:[...(type && type.stereotypes || []), ...mdSourceList(v,'mdObjectTypeStereotypes')]});
            if (typeStereotype && sourceProperties.SECONDARY_IMAGE_AND_STEREOTYPE_DISPLAY_MODE !== 'DO_NOT_DISPLAY' &&
                !/STEREOTYPE_DISPLAY_MODE_(?:DO_NOT_DISPLAY_STEREOTYPES|ICON|SHAPE_IMAGE)$/.test(sourceProperties.STEREOTYPES_DISPLAY_MODE || '')) rows.unshift('«'+typeStereotype+'»');
            const valueIcon = /(?:^|,\s*)valueType(?:,|$)/.test(typeStereotype) && sourceProperties.SECONDARY_IMAGE_AND_STEREOTYPE_DISPLAY_MODE !== 'DO_NOT_DISPLAY' &&
                !/STEREOTYPE_DISPLAY_MODE_(?:DO_NOT_DISPLAY_STEREOTYPES|TEXT)$/.test(sourceProperties.STEREOTYPES_DISPLAY_MODE || '');
            const textWidth = Math.max(1,w-(valueIcon ? 30 : 8)), textCx = cx-(valueIcon ? 10 : 0);
            const lh = 13, fs = Math.max(8, Math.min(11, ...rows.map(t => textWidth / Math.max(1, mdSourceTextW(t, 1, /stream|continuous|^\u00ab/.test(t) ? null : 'bold')))));
            const icon = valueIcon ? '<g data-value-type-icon="true" transform="translate('+(x+w-22)+','+(y+5)+')"><rect x="1.5" y="3.5" width="13" height="9" fill="#ffebee" stroke="#424242" stroke-width="0.7"/><path d="M10 11L8 5.3H9.3L10.7 9.5L12.1 5.3H13.3L11.3 11Z" fill="#424242"/></g>' : '';
            return open + '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="' + mdPaint(style.fill || '#FFFFCC') + '" stroke="' + stroke + '"' + shadow + '/>' + rows.map((t,i) => mdText(textCx, cy - (rows.length-1)*lh/2 + fs*.35 + i*lh, t, fs, '#000000', 'middle', /stream|continuous|^«/.test(t) ? null : 'bold')).join('') + icon + '</g>';
        }
        if (style.shape === "flowConnector") {
            // 只绘制该视图提供的文字，不能把所引用动作/对象的名字猜成连接符编号。
            const text = (v.style || {}).mdSourceText != null ? String(v.style.mdSourceText) : String(v.label || '');
            return open + '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + w / 2 + '" ry="' + h / 2 +
                '" fill="' + mdPaint(style.fill) + '" stroke="' + stroke + '" stroke-width="' + sw + '"/>' +
                (text ? mdText(cx, cy + 3, text, 10, "#000000", "middle") : "") + "</g>";
        }

        if (style.shape === "lifelineHead") {
            const property = refOf((el && el.attributes || {}).represents);
            const type = refOf((property && property.attributes || {}).type);
            const source = v.style || {};
            const name = el && el.name || property && property.name || "";
            const typeName = source.mdLifelineTypeName || type && mdDisplayName(type) || "";
            const label = source.mdLifelineLabel != null ? source.mdLifelineLabel : name +
                (sourceProperties.SHOW_OBJECT_CLASS !== "false" && typeName ? " : " + typeName : "");
            const actor = source.mdLifelineActor === "true" || /(?:^|:)Actor$/.test(String(type && type.metaClass || ""));
            const hideStereo = /STEREOTYPE_DISPLAY_MODE_(?:DO_NOT_DISPLAY_STEREOTYPES|ICON|SHAPE_IMAGE)$/.test(sourceProperties.STEREOTYPES_DISPLAY_MODE || "");
            const stereotypes = mdSourceList(v, "mdLifelineStereotypes");
            const kinds = source.mdLifelineStereotypes != null ? stereotypes : type && type.stereotypes || [];
            const stereo = !hideStereo && !actor ? mdSourceStereo({style:{mdSourceStereotypes:JSON.stringify(kinds)}}) : "";
            const fs = 11, textWidth = w - (actor ? 22 : 8);
            const rows = sourceProperties.WRAP_WORDS === "true" ? mdWrapText(label, textWidth, fs) : [label];
            const stereoHeight = stereo ? stereo.split('\n').length * 12 : 0;
            const top = cy - (stereoHeight + rows.length * 13) / 2;
            const icon = actor ? '<g data-lifeline-actor="true" transform="translate('+(x+w-12)+','+(cy-7)+')" fill="none" stroke="'+stroke+'" stroke-width="1"><circle cx="0" cy="2" r="2"/><path d="M0,4V10M-5,6H5M0,10L-4,14M0,10L4,14"/></g>' : "";
            return open + '<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+mdPaint(style.fill || "#ffffff")+'" stroke="'+stroke+'"'+shadow+'/>' +
                mdStereoText(cx,top+10,stereo,10,w-8) +
                rows.map((row,i) => mdText(cx-(actor ? 7 : 0),top+stereoHeight+11+i*13,row,fs,"#000000","middle",sourceProperties.SHOW_HEADER_IN_BOLD === "false" ? null : "bold")).join("") + icon + '</g>';
        }
        if (style.shape === "lifeline") {
            return open + '<line x1="' + cx + '" y1="' + y + '" x2="' + cx + '" y2="' + (y + h) + '" stroke="' + stroke + '" stroke-width="1" stroke-dasharray="6 4"/>' + "</g>";
        }
        if (style.shape === "activation") {
            return open + '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="' + mdPaint(style.fill) + '" stroke="' + stroke + '" stroke-width="' + sw + '"/>' + "</g>";
        }
        if (style.shape === "interaction") {
            const source = v.style || {};
            const label = String(source.mdSourceText != null ? source.mdSourceText : v.label || mdDisplayName(el) || "");
            if (style.kind === "InteractionOperand") {
                // Operand boundaries belong to the source Split views, not every operand's top edge.
                return open + (label ? mdText(x+3,y+12,label,10,"#000000","start") : "") + '</g>';
            }
            const use = style.kind === 'InteractionUse';
            const operator = use ? 'ref' : source.mdInteractionOperator || el && el.attributes && el.attributes.interactionOperator || label;
            const tw = Math.min(w,mdTextW(operator,11)+13), th = 16;
            const tab = operator ? '<path data-interaction-tab="true" d="M'+x+','+y+'H'+(x+tw)+'V'+(y+th-5)+'L'+(x+tw-5)+','+(y+th)+'H'+x+'Z" fill="none" stroke="'+stroke+'"/>'+mdText(x+5,y+11,operator,11,"#000000","start") : "";
            const original = parseBounds(source.mdSourceBounds) || b;
            const separators = mdSourceList(v,"mdInteractionSeparators").map(value => {
                const box = parseBounds(typeof value === "string" ? value : value.bounds);
                if (!box) return "";
                const sx = box.x+x-original.x, sy = box.y+y-original.y;
                return '<line data-interaction-split="true" x1="'+sx+'" y1="'+sy+'" x2="'+(sx+box.w)+'" y2="'+sy+'" stroke="'+stroke+'" stroke-dasharray="10 7"/>';
            }).join("");
            const reference = use ? source.mdInteractionUseName ?? derivedElementName(currentModel, refOf(el?.attributes?.refersTo), refOf) : '';
            // 图引用的矩形是 fill=none，正文空白处点不到；给 ref 自身加整框透明命中区，
            // 让页签/边框/正文都选中同一个真实 InteractionUse，而不是让后面的生命线接走点击。
            // 保留 data-diagram-id 的既有跳转，只把单击让给选择，双击仍可跳转。
            const hit = use ? '<rect data-interaction-use-hit="true" x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="#000000" fill-opacity="0" pointer-events="all"/>' : "";
            const groupOpen = use
                ? '<g data-kind="element" data-interaction-use="true" data-eid="'+esc(v.modelElementId||"")+'" data-vid="'+esc(v.id||"")+'"'+diagramLinkAttrs(v)+'>'
                : open;
            return groupOpen + hit + '<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="none" stroke="'+stroke+'" stroke-width="'+sw+'"/>'+tab+separators+
                (reference ? mdText(cx,cy+4,reference,11,'#000000') : '')+'</g>';
        }

        if (style.shape === "label") {
            const lb = v.style && v.style.mdSourceText != null ? String(v.style.mdSourceText) :
                (v.label && String(v.label).trim()) ? String(v.label) : ((el && (el.name || "")) || "");
            if (!lb) return "";
            if ((v.style || {}).mdSourceText != null && v.kind === 'TextBox')
                return open + mdCommentText(lb, x, y+11, w, 11, 13, mdCommentLines(lb, w, 11, mdSourceTextW)) + '</g>';
            const lfs = Math.max(9, Math.min(12, Math.round(w / Math.max(String(lb).length * 0.6, 8))));
            return open + mdText(x, y + h / 2, lb, lfs, "#000000", "start") + "</g>";
        }
        if (style.shape === "frame") {
            /* 页签单独绘制，不改变源图框的矩形边界。 */
            const sourceDiagram = findDiagram(v.modelElementId);
            const frameElement = el || sourceDiagram;
            const sourceDiagramKind = sourceDiagram && diagramViews(sourceDiagram).map(view => String(view.kind || "")).find(kind => /(?:Activity|Parametric|Block Definition|Internal Block|State Machine|Class|Profile|Sequence) Diagram/i.test(kind));
            const diagramType = sourceDiagramKind || String(frameElement && frameElement.type || "");
            let d = frameElement ? derivedElementName(currentModel, frameElement, refOf) : (v.label || "");
            const ownerId = frameElement && frameElement.attributes && (frameElement.attributes.context || frameElement.attributes.ownerOfDiagram);
            const owner = frameElement && refOf(ownerId || frameElement.ownerId);
            const ownerName = owner ? derivedElementName(currentModel, owner, refOf) : "";
            let frameTitle = {};
            try { const value=JSON.parse((v.style || {}).mdFrameTitle || '{}'); if(value && !Array.isArray(value) && typeof value === 'object') frameTitle=value; } catch (_) {}
            const titleFlag = (key, legacy) => typeof frameTitle[key] === 'boolean' ? frameTitle[key] : sourceProperties[legacy] !== 'false';
            let titlePrefix = '';
            const title = (prefix, type) => {
                const longType = {act:'activity',stm:'state machine',sd:'interaction'}[prefix] || diagramType;
                titlePrefix = titleFlag('showType','SHOW_DIAGRAM_TYPE') ? (titleFlag('abbreviatedType','SHOW_ABBREVIATED_DIAGRAM_TYPE') ? prefix : longType) : '';
                return [
                    titlePrefix,
                    titleFlag('showContextType','SHOW_CONTEXT_TYPE') ? '['+type+']' : "",
                    titleFlag('showContextName','SHOW_CONTEXT_NAME') ? ownerName : "",
                    titleFlag('showDiagramName','SHOW_DIAGRAM_NAME') ? '[ '+d+' ]' : ""
                ].filter(Boolean).join(' ');
            };
            if (/Activity Diagram/i.test(diagramType) && owner && /Activity$/.test(String(owner.metaClass || "")))
                d = title('act', (owner.stereotypes || []).some(s=>/^TestCase$/i.test(s)) ? 'Test Case' : 'Activity');
            if (/Sequence Diagram/i.test(diagramType) && owner && /Interaction$/.test(String(owner.metaClass || ""))) d = title('sd', 'Interaction');
            const contextType = owner && (owner.stereotypes || []).find(s => /^(System|Domain|ConstraintBlock)$/i.test(s));
            const contextName = contextType ? (contextType === 'ConstraintBlock' ? 'Constraint Block' : contextType) :
                /Activity$/.test(String(owner && owner.metaClass || '')) ? 'Activity' :
                (owner?.stereotypes || []).some(s=>/^Block$/i.test(s)) || !v.style?.mdFrameTitle ? 'Block' : String(owner?.metaClass || '').split(':').pop() || 'Block';
            if (/Parametric Diagram/i.test(diagramType) && owner) d = title('par', contextName);
            if (/State Machine Diagram/i.test(diagramType) && owner) d = title('stm', 'State Machine');
            if (/Internal Block Diagram/i.test(diagramType) && owner) d = title('ibd', contextName);
            if (/Block Definition Diagram/i.test(diagramType) && owner)
                d = title('bdd', /Model$/.test(String(owner.metaClass || "")) ? "Model" : /Package$/.test(String(owner.metaClass || "")) ? "Package" : contextName);
            if (/Use Case/i.test(diagramType) && owner) d = title('uc', 'Package');
            if (/Requirement/i.test(diagramType) && owner) d = title('req', 'Package');
            if (/SysML Package|Views and Viewpoints/i.test(diagramType) && owner) d = title('pkg', /Model$/.test(String(owner.metaClass || '')) ? 'Model' : 'Package');
            if (/Free Form Diagram/i.test(diagramType) && owner) d = title('Free Form Diagram', /Model$/.test(String(owner.metaClass || '')) ? 'Model' : 'Package');
            if (/Content Diagram/i.test(diagramType) && owner) d = title('content', /Model$/.test(String(owner.metaClass || '')) ? 'Model' : 'Package');
            if (el && el.type === "Class Diagram" && owner && /(?:Package|Model)$/.test(String(owner.metaClass || "")))
                d = "package " + ownerName + " [ " + d + " ]";
            if (el && el.type === "Profile Diagram") d = "Profile Diagram " + (ownerName ? ownerName + " " : "") + "[ " + d + " ]";
            const gridSize = Number(sourceProperties.GRID_SIZE);
            const spacing = Number.isFinite(gridSize) && gridSize >= 2 && gridSize <= 1000 ? gridSize : 7;
            const gridId = "mdGrid-" + String(v.id || "frame").replace(/[^a-zA-Z0-9_-]/g, "_");
            const grid = sourceProperties.SHOW_GRID === "true"
                ? '<defs><pattern id="'+gridId+'" width="'+spacing+'" height="'+spacing+'" patternUnits="userSpaceOnUse"><circle cx="0.5" cy="0.5" r="0.45" fill="#b8b8b8"/></pattern></defs>' +
                  '<rect data-source-grid="true" x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="url(#'+gridId+')" pointer-events="none"/>' : "";
            return open + grid +
                '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="' + (/Activity Diagram/i.test(diagramType) ? 9 : 0) + '" fill="none" stroke="' + stroke + '" stroke-width="1"/>' +
                mdTab(x, y, w, d, stroke, style.fill || '#ffffff', titlePrefix,
                    /STEREOTYPE_DISPLAY_MODE_(?:DO_NOT_DISPLAY_STEREOTYPES|ICON|SHAPE_IMAGE)$/.test(sourceProperties.STEREOTYPES_DISPLAY_MODE || '') ? '' : mdSourceStereo(v),
                    titleFlag('showContextName','SHOW_CONTEXT_NAME') ? ownerName : '') +
                "</g>";
        }
        if (style.shape === "port") {
            const fig = '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="' + mdPaint(style.fill) + '" stroke="' + stroke + '" stroke-width="' + sw + '"' + shadow + "/>";
            let direction = mdFlowPortDirectionSvg(v, x, y, w, h, stroke);
            const pinDirection = ['in','out'].includes(v.style?.mdPinDirection) ? v.style.mdPinDirection :
                /(?:^|:)InputPin$/.test(String(el?.metaClass || '')) ? 'in' : /(?:^|:)OutputPin$/.test(String(el?.metaClass || '')) ? 'out' : '';
            if (pinDirection) {
                const connected = (v.style || {}).mdPinConnected != null ? v.style.mdPinConnected === 'true' :
                    (currentModel.views || []).some(flow => {
                        if (flow.diagramId !== v.diagramId || !/(?:^|:)ObjectFlow$/.test(String(flow.kind || ''))) return false;
                        const relation = refOf(flow.modelElementId);
                        return relation && [relation.sourceId,relation.targetId].some(id => id === (el?.id || v.modelElementId));
                    });
                const owner = el && (currentModel.views || []).find(view => view.diagramId === v.diagramId && view.modelElementId === el.ownerId && parseBounds(view.bounds));
                const host = owner && parseBounds(owner.bounds), side = ['top','right','bottom','left'][Number(v.style?.mdPinEdge ?? -1)] || (host && mdSideOf(host, x, y, w, h));
                direction = '';
                // A connected pin's direction is already shown by its ObjectFlow endpoint.
                if (side && !connected) {
                    const inward = {left:[1,0],right:[-1,0],top:[0,1],bottom:[0,-1]}[side];
                    const sign = pinDirection === 'in' ? 1 : -1;
                    const dx = inward[0]*sign, dy = inward[1]*sign, r = (dx ? w : h)/2;
                    const tx = cx+dx*r, ty = cy+dy*r, bx = tx-dx*4, by = ty-dy*4;
                    direction = '<path data-pin-direction="'+pinDirection+'" d="M'+(cx-dx*r)+','+(cy-dy*r)+'L'+tx+','+ty+'M'+(bx-dy*2)+','+(by+dx*2)+'L'+tx+','+ty+'L'+(bx+dy*2)+','+(by-dx*2)+'" fill="none" stroke="'+stroke+'" stroke-width="1"/>';
                }
            }
            if (sourceProperties.SHOW_NAME === 'false' || Object.prototype.hasOwnProperty.call(v.style || {}, "mdSourceLabels")) return open + fig + direction + '</g>';
            const lb = (v.label && String(v.label).trim()) ? String(v.label) : mdTypedName(el);
            const st = mdStereo(el);
            const hb = (w < 26 || h < 14) ? mdHostOf(x, y, w, h) : null;
            const side = hb ? mdSideOf(hb, x, y, w, h) : null;
            if (side) return open + fig + direction + mdPortLabel(side, x, y, w, h, lb, st, hb) + "</g>";
            const outside = w < 26 || h < 14;
            return open + fig + direction + (lb || st
                ? (outside
                    ? mdPortLabel("top", x, y, w, h, lb, st, null)
                    : mdNameLabel(cx, x, y, w, h, lb, st ? "«" + st + "»" : ""))
                : "") + "</g>";
        }
        if (style.shape === "node") {
            const meta = String((v.style || {}).mdSourceMetaClass || (el && el.metaClass) || "");
            const r = Math.max(Math.min(w, h) / 2, 4);
            const pseudoKind = /(?:^|:)Pseudostate$/.test(meta)
                ? String((v.style || {}).mdPseudostateKind ?? el?.attributes?.kind ?? 'initial') : '';
            if (pseudoKind === 'choice') {
                return open + '<polygon data-pseudostate="choice" points="' + cx + ',' + y + ' ' + (x+w) + ',' + cy + ' ' + cx + ',' + (y+h) + ' ' + x + ',' + cy + '" fill="' + mdPaint(style.fill) + '" stroke="' + stroke + '"/></g>';
            }
            if (/FinalState$/.test(meta)) {
                return open + '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="#000000" stroke-width="1.5"/>' +
                    '<circle cx="' + cx + '" cy="' + cy + '" r="' + Math.max(r - 4, 2) + '" fill="#000000"/>' + "</g>";
            }
            if (/InitialNode/.test(meta) || pseudoKind === 'initial') {
                return open + '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="#000000" stroke="none"/>' + "</g>";
            }
            if (/FlowFinalNode$/.test(meta)) {
                const cross = r / Math.sqrt(2);
                return open + '<g data-flow-final="true"><circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="' + mdPaint(style.fill) + '" stroke="' + stroke + '"/>' +
                    '<path d="M' + (cx-cross) + ',' + (cy-cross) + 'L' + (cx+cross) + ',' + (cy+cross) + 'M' + (cx-cross) + ',' + (cy+cross) + 'L' + (cx+cross) + ',' + (cy-cross) + '" stroke="' + stroke + '" fill="none"/></g></g>';
            }
            if (/ActivityFinal|FinalNode/.test(meta)) {
                return open + '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="#000000" stroke-width="1.5"/>' +
                    '<circle cx="' + cx + '" cy="' + cy + '" r="' + Math.max(r - 4, 2) + '" fill="#000000"/>' + "</g>";
            }
            if (/(Decision|Merge)Node/.test(meta)) {
                return open + '<polygon points="' + cx + "," + (cy - r) + " " + (cx + r) + "," + cy + " " + cx + "," + (cy + r) + " " + (cx - r) + "," + cy + '" fill="' + mdPaint(style.fill) + '" stroke="' + stroke + '" stroke-width="' + sw + '"' + shadow + "/>" + "</g>";
            }
            if (/(Join|Fork)Node/.test(meta)) {
                // 同步条的方向和长度来自视图外框；竖条截短会让所有接在中下部的流悬空。
                return open + '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="#000000"/>' + "</g>";
            }
            return open + '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="' + mdPaint(style.fill) + '" stroke="' + stroke + '" stroke-width="' + sw + '"/>' + "</g>";
        }

        /* 部件（uml:Property）MagicDraw 写成「名字 : 类型」，类型是它指向的 Block，属于名字之外的信息 */
        const label = (v.label && String(v.label).trim()) ? String(v.label)
            : (v.style || {}).mdActionName != null ? String(v.style.mdActionName)
            : (v.kind === "Stereotype" && (v.style || {}).mdStereotypeName) ? String(v.style.mdStereotypeName)
            : ((/Property$/.test(String((el && el.metaClass) || "")) ? mdTypedName(el, v) : mdDisplayName(el)) || String((v.style || {}).mdReferenceName || ""));
        const isUnnamed = !label && !el;
        const shown = label || (isUnnamed ? "未命名" : "");
        const sourceStereotypes = [...mdSourceList(v, "mdSourceStereotypes"),...mdSourceList(v,'mdActionStereotypes')];
        const hasSourceStereotypes = (v.style || {}).mdSourceStereotypes != null;
        const notationElement = hasSourceStereotypes || sourceStereotypes.length ? {...el, stereotypes:sourceStereotypes} : el;
        const customStereo = sourceStereotypes.length ? mdSourceStereo({style:{mdSourceStereotypes:JSON.stringify([...new Set(sourceStereotypes)])}}) : '';
        const plainInterface = /(^|:)Interface$/.test(String(el && el.metaClass || "")) && !flowSpecification;
        const actionKeyword = sourceProperties.SYSML_ELEMENT_TYPE !== 'false' ? (v.style || {}).mdActionKeyword : '';
        const stereo = plainInterface && !(el.stereotypes || []).length && !sourceStereotypes.length ? "" : sourceProperties.SECONDARY_IMAGE_AND_STEREOTYPE_DISPLAY_MODE === 'DO_NOT_DISPLAY' || /STEREOTYPE_DISPLAY_MODE_(?:DO_NOT_DISPLAY_STEREOTYPES|ICON|SHAPE_IMAGE)$/.test(sourceProperties.STEREOTYPES_DISPLAY_MODE || "") ? "" :
            actionKeyword ? '«'+actionKeyword+'»' : hasSourceStereotypes && !sourceStereotypes.length ? '' : customStereo || (mdStereo(notationElement) ? "«" + mdStereo(notationElement) + "»" : v.kind === "Stereotype" ? "«stereotype»" : "");
        const stereoRows = stereo ? stereo.split('\n').length : 0;
        let fig, inner = "";

        if (style.shape === "package") {
            const context = mdQualifiedOwnerLabel(el, sourceProperties);
            // MagicDraw's package tab is empty; its name belongs to the body header.
            const tabH = Math.min(15, h), tabW = w * .35;
            fig = '<rect x="' + x + '" y="' + y + '" width="' + tabW + '" height="' + tabH + '" fill="' + mdPaint(style.fill) + '" stroke="' + stroke + '" stroke-width="' + sw + '"/>' +
                '<rect x="' + x + '" y="' + (y + tabH) + '" width="' + w + '" height="' + (h - tabH) + '" fill="' + mdPaint(style.fill) + '" stroke="' + stroke + '" stroke-width="' + sw + '"' + shadow + "/>";
            // Native PackageHeaderView reserves 3px on each side of its name area.
            const nameRows = mdWrapText(shown, Math.max(1,w-6), 13, (text,size)=>mdSourceTextW(text,size,'bold'));
            const nameH = Math.min(Math.max(0,h-tabH-6), nameRows.length*15);
            if (shown && nameH > 0) inner = mdBoxText(shown,x+3,y+tabH+3,w-6,nameH,13,'bold',sourceProperties.WRAP_WORDS !== 'false') +
                (context ? mdText(cx, y+tabH+nameH+13, mdFit(context,w-12,8),8,"#000000","middle") : "");
        } else if (style.shape === "note") {
            const cut = Math.min(14, w / 4);
            fig = '<polygon points="' + x + "," + y + " " + (x + w - cut) + "," + y + " " + (x + w) + "," + (y + cut) +
                " " + (x + w) + "," + (y + h) + " " + x + "," + (y + h) + '" fill="' + mdPaint(style.fill) +
                '" stroke="' + stroke + '" stroke-width="' + sw + '"' + shadow + "/>" +
                '<path d="M' + (x + w - cut) + "," + y + " v" + cut + " h" + cut + '" fill="none" stroke="' + stroke + '" stroke-width="' + sw + '"/>';
            const navigation = String((v.style || {}).mdNavigationDirection || "");
            if (navigation === "Next" || navigation === "Previous") {
                const body = String((v.style || {}).mdSourceText || (el && el.attributes && el.attributes.body) || "");
                const hasBody = mdCommentLines(body, Infinity, 11).some(line=>line.some(run=>run.text.trim()));
                const ax = x + w - 10, ay = hasBody ? y + 12 : y + h / 2;
                inner = mdText(x+(w-18)/2,ay+3,"«"+navigation+"»",11,"#000000","middle") +
                    '<g data-navigation-arrow="'+navigation+'" transform="translate('+ax+','+ay+')'+(navigation === "Previous" ? ' scale(-1,1)' : '')+'">'+
                    '<path d="M-7,-4H-2V-7L6,0L-2,7V4H-7Z" fill="#a4ed27" stroke="#70bd37" stroke-width="1" stroke-linejoin="round"/>'+
                    '<path d="M-6,-3H-1V-5L3,-1H-6Z" fill="#cdff64" stroke="none"/></g>';
                if (hasBody) inner += mdCommentText(body, x+7, y+29, w-14, 11, 13);
            } else {
                const sourceText = (v.style || {}).mdSourceText;
                const callout = mdSourceList(v, 'mdPropertyCallout');
                const body = String(sourceText != null ? sourceText : ((el && el.attributes && el.attributes.body) || (v.kind === 'Note' ? '' : shown) || "")).trim();
                const hiddenTags = new Set(mdSourceList(v, 'mdHiddenTagIds'));
                const tags = sourceProperties.TAGGED_VALUES_DISPLAY_MODE === 'DO_NOT_DISPLAY' ? [] :
                    mdSourceList(v, 'mdCommentTags').filter(tag => !hiddenTags.has(tag.propertyId));
                const tagValues = [...tags.map(tag => tag.name + ' = ' + (tag.kind === 'reference' || tag.kind === 'literal' ? tag.value : JSON.stringify(tag.value))), ...mdElementTags(v, sourceProperties).map(tag => tag.name+(tag.value === '' ? '' : ' = '+tag.value))];
                const tagText = tagValues.length ? '{' + tagValues.join(',\n') + '}' : '';
                const noteStereotypes = (hasSourceStereotypes || sourceStereotypes.length ? sourceStereotypes : v.kind === 'Note' ? [] : el && el.stereotypes || [])
                    .filter(name=>v.kind !== 'Note' || !/^comment$/i.test(name));
                const noteStereo = /STEREOTYPE_DISPLAY_MODE_(?:DO_NOT_DISPLAY_STEREOTYPES|ICON|SHAPE_IMAGE)$/.test(sourceProperties.STEREOTYPES_DISPLAY_MODE || "")
                    || sourceProperties.SECONDARY_IMAGE_AND_STEREOTYPE_DISPLAY_MODE === 'DO_NOT_DISPLAY' ? "" : !noteStereotypes.length ? '' : customStereo || (mdStereo({stereotypes:noteStereotypes}) ? '«'+mdStereo({stereotypes:noteStereotypes})+'»' : '');
                if (callout.length || (v.style || {}).mdPropertyCalloutLabel) {
                    inner = mdText(x+4,y+15,(v.style || {}).mdPropertyCalloutLabel || 'allocatedTo',11,'#000000','start','bold') + callout.map((row,i) => {
                        const name = row.name || '';
                        return mdText(x+4,y+29+i*12,(row.kind ? '«'+row.kind+'»' : '')+(row.owner ? row.owner+'::' : '')+name,10,'#000000','start');
                    }).join('');
                } else if (body || tagValues.length) {
                    // A source Note's <text> is its one-line name area: MagicDraw never wraps it
                    // unless WRAP_WORDS is explicitly on. Comment bodies still wrap as before.
                    const sourceNoteName = v.kind === 'Note' && sourceText != null &&
                        v.modelElementScope === 'diagram' && sourceProperties.WRAP_WORDS !== 'true';
                    const bodyRows = size => !body ? [] : sourceNoteName
                        ? [[{ text: String(body).replace(/\s+/g, ' ').trim(), bold: false, italic: false, link: false }]]
                        : mdCommentLines(body, w-10, size, mdSourceTextW);
                    const tagRows = size => tagText ? mdWrapText(tagText,w-10,size,mdSourceTextW) : [];
                    let fs = 11, rows = [...bodyRows(fs), ...tagRows(fs)];
                    const top = y + (noteStereo ? 15+noteStereo.split('\n').length*12 : 15), avail = Math.max(0, y + h - top - 4);
                    const fits = () => {
                        if (!rows.length) return true;
                        const heights = rows.map(line => mdCommentLineHeight(line, fs, fs + 2));
                        const last = rows[rows.length - 1];
                        const lastSize = typeof last === 'string' ? fs
                            : last.reduce((n, run) => Math.max(n, mdCommentRunSize(run, fs)), fs);
                        return heights.slice(0, -1).reduce((a, b) => a + b, 0) + lastSize * .25 <= avail;
                    };
                    while (!sourceNoteName && !fits() && fs > 5) { fs -= 0.5; rows = [...bodyRows(fs), ...tagRows(fs)]; }
                    const stereotype = noteStereo;
                    const icon = stereotype && /TEXT_AND_ICON$/.test(sourceProperties.STEREOTYPES_DISPLAY_MODE || "")
                        ? '<g data-comment-stereotype-icon="true" transform="translate('+(x+w-18)+','+(y+20)+')" fill="none" stroke="#555" stroke-width="0.7"><path d="M0,0h11v8H0zM2,2h7M2,4h7M2,6h4M7,8v4l3,-4"/></g>' : "";
                    inner = icon + mdStereoText(cx,y+14,stereotype,10,w-10) +
                        (bodyRows(fs).length ? mdCommentText(body, x + 4, top, w - 10, fs, fs + 2, bodyRows(fs)) : '') +
                        tagRows(fs).map((row,i) => {
                            const bodyHeight = bodyRows(fs).reduce((n, line) => n + mdCommentLineHeight(line, fs, fs + 2), 0);
                            return mdText(x+4, top+bodyHeight+i*(fs+2), row, fs, '#000000', 'start');
                        }).join('');
                } else if (noteStereo) inner = mdStereoText(cx,y+14,noteStereo,11,w-10);
            }
            if (!navigation && (v.style || {}).mdHyperlinkDiagramId && diagramLinkAttrs(v)) {
                // The source hyperlink supplies the badge; navigation text alone never does.
                inner += '<g data-diagram-link-badge="true" transform="translate('+x+','+(y+h-1)+')" pointer-events="none">' +
                    '<rect width="13" height="13" fill="#fff8d9" stroke="#8a8367" stroke-width="0.6"/>' +
                    '<path d="M2,2h3v3H2zM8,8h3v3H8zM3.5,5v4.5H8M8,2h3v3H8zM9.5,5v3" fill="none" stroke="#77705b" stroke-width="0.7"/></g>';
            }
        } else if (style.shape === "actor") {
            const actorTags=mdElementTags(v,sourceProperties);
            /* Source Actor views using TEXT_AND_ICON are classifier-style boxes in CAMEO:
             * the name occupies the left side and the actor glyph sits inside the right edge.
             * Keep the legacy stick figure for old JSON without an explicit notation setting. */
            if (sourceProperties.STEREOTYPES_DISPLAY_MODE === "STEREOTYPE_DISPLAY_MODE_TEXT_AND_ICON") {
                const gx = x + w - Math.min(13, w * 0.2), gh = Math.min(20, h * 0.62), gy = cy - gh / 2;
                const head = Math.max(2, gh * 0.12), bodyTop = gy + head * 2, bodyBottom = gy + gh * 0.68;
                const lw = Math.max(sw, 1.1);
                const ln = (x1, y1, x2, y2) => '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 +
                    '" stroke="' + stroke + '" stroke-width="' + lw + '"/>';
                fig = '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="' + mdPaint(style.fill) + '" stroke="' + stroke + '" stroke-width="' + sw + '"' + shadow + '/>' +
                    '<circle cx="' + gx + '" cy="' + (gy + head) + '" r="' + head + '" fill="none" stroke="' + stroke + '" stroke-width="' + lw + '"/>' +
                    ln(gx, bodyTop, gx, bodyBottom) + ln(gx - 3.2, bodyTop + 2, gx + 3.2, bodyTop + 2) +
                    ln(gx, bodyBottom, gx - 2.8, gy + gh) + ln(gx, bodyBottom, gx + 2.8, gy + gh);
                if (shown) inner = mdText(x + 5, cy + 3.5, mdFit(shown, Math.max(1, w - 22), 10), 10, "#000000", "start");
            } else {
                /* 默认 Actor：火柴人，名称写在图形下方。 */
                const s = stereo ? Math.min(27,h-26) : Math.min(h * 0.66, w * 1.1);
                const top = y + 2, hr = s * 0.17;
                const shoulder = top + hr * 2, hip = top + s * 0.64, foot = top + s;
                const lw = Math.max(sw, 1.2);
                const ln = (x1, y1, x2, y2) => '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 +
                    '" stroke="' + stroke + '" stroke-width="' + lw + '"/>';
                fig = '<circle cx="' + cx + '" cy="' + (top + hr) + '" r="' + hr + '" fill="none" stroke="' + stroke + '" stroke-width="' + lw + '"/>' +
                    ln(cx, shoulder, cx, hip) +
                    ln(cx - s * 0.26, shoulder + s * 0.12, cx + s * 0.26, shoulder + s * 0.12) +
                    ln(cx, hip, cx - s * 0.22, foot) + ln(cx, hip, cx + s * 0.22, foot);
                if (actorTags.length) {
                    const top=y+s+3,rows=[...stereo.split('\n').filter(Boolean),shown,
                        '{'+actorTags.map(tag=>tag.name+' = '+tag.value).join(', ')+'}'];
                    inner=mdBoxText(rows.join('\n'),x+3,top,w-6,Math.max(1,h-s-5),10);
                } else if (stereo) inner = mdStereoText(cx,y+s+11,stereo,10,w-6) + mdBoxText(shown,x+3,y+s+13,w-6,Math.max(12,h-s-13),10);
                else if (shown) inner = mdText(cx, y + h - 2, mdFit(shown, Math.max(w, 76) - 2, 10), 10, "#000000");
            }
        } else if (style.shape === "ellipse") {
            fig = '<ellipse cx="' + cx + '" cy="' + cy + '" rx="' + w / 2 + '" ry="' + h / 2 + '" fill="' + mdPaint(style.fill) +
                '" stroke="' + stroke + '" stroke-width="' + sw + '"' + shadow + "/>";
            if (shown) {
                inner = mdBoxText(shown,x+w*.12,y+h*.15,w*.76,h*.7,11,null,sourceProperties.WRAP_WORDS !== 'false');
            }
            const extensionPoints = /(?:^|:)UseCase$/.test(String(el?.metaClass || '')) && sourceProperties.SUPPRESS_EXTENSION_POINTS !== 'true'
                ? (el.childrenIds || []).map(refOf).filter(row=>row && /(?:^|:)ExtensionPoint$/.test(String(row.metaClass)) && row.name) : [];
            if (extensionPoints.length) {
                const split=y+h*.43;
                inner=mdBoxText(shown,x+w*.15,y+3,w*.7,h*.4,11)+
                    '<line data-extension-points="true" x1="'+(x+w*.07)+'" y1="'+split+'" x2="'+(x+w*.93)+'" y2="'+split+'" stroke="'+stroke+'"/>'+
                    mdBoxText(['extension points',...extensionPoints.map(row=>row.name)].join('\n'),x+w*.15,split+1,w*.7,h*.48,10);
            }
        } else if (style.shape === "cube") {
            /* UML Node / Device：带立体折角的方框 */
            const d = Math.max(6, Math.min(14, w * 0.14, h * 0.26));
            const fill = mdPaint(style.fill);
            fig = '<rect x="' + x + '" y="' + (y + d) + '" width="' + (w - d) + '" height="' + (h - d) + '" fill="' + fill + '" stroke="' + stroke + '" stroke-width="' + sw + '"' + shadow + "/>" +
                '<polygon points="' + x + ',' + (y + d) + ' ' + (x + d) + ',' + y + ' ' + (x + w) + ',' + y + ' ' + (x + w - d) + ',' + (y + d) + '" fill="' + fill + '" stroke="' + stroke + '" stroke-width="' + sw + '"/>' +
                '<polygon points="' + (x + w - d) + ',' + (y + d) + ' ' + (x + w) + ',' + y + ' ' + (x + w) + ',' + (y + h - d) + ' ' + (x + w - d) + ',' + (y + h) + '" fill="' + fill + '" stroke="' + stroke + '" stroke-width="' + sw + '"/>';
            if (shown) inner = mdNameLabel(cx, x, y + d, w - d, h - d, shown, stereo);
        } else if (style.shape === "rounded") {
            /* CAMEO 的状态框只有很小的圆角（实测 55 高的框圆角约 3），名字贴在框顶上 */
            const isState = !!(el && /State/.test(String(el.metaClass || "")));
            const rx = isState ? Math.min(3, h / 2) : Math.min(8, h / 4);
            fig = '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="' + rx + '" fill="' + mdPaint(style.fill) + '" stroke="' + stroke + '" stroke-width="' + sw + '"' + shadow + "/>";
            inner = mdNameLabel(cx, x, y, w, h, shown, stereo, isState || /Action$/.test(String(el && el.metaClass || "")));
            if (!isState && /Action$/.test(String(el && el.metaClass || "")) && sourceProperties.WRAP_WORDS !== "false") {
                const fs = 11, lh = 12;
                const parts = shown.split(' : ');
                const weight = sourceProperties.SHOW_HEADER_IN_BOLD === 'false' ? null : 'bold';
                const measure = (text,size) => mdSourceTextW(text,size,weight);
                const rows = parts.flatMap((part,i) => {
                    const tokens = (part + (i < parts.length-1 ? ' :' : '')).match(/[A-Z]+(?![a-z])|[A-Z]?[a-z]+|\d+|[^A-Za-z\d]+/g) || [''];
                    const lines = []; let line = '';
                    for (const token of tokens) {
                        if (line && measure(line+token,fs) > w-10) { lines.push(line); line = ''; }
                        line += token;
                    }
                    lines.push(line);
                    return lines.flatMap(text => mdWrapText(text,w-10,fs,measure));
                });
                inner = (stereo ? mdText(cx,y+11,stereo,9,'#000000') : '') +
                    rows.map((row,i) => mdText(cx,y+(stereo ? 24 : 12)+i*lh,row,fs,'#000000','middle',weight)).join('');
            }
            const actionTags = !isState && /Action$/.test(String(el && el.metaClass || '')) ? mdElementTags(v,sourceProperties) : [];
            if (actionTags.length || (!isState && stereoRows > 1)) {
                const tags = actionTags.length ? '{'+actionTags.map(tag=>tag.name+(tag.value === '' ? '' : ' = '+tag.value)).join(', ')+'}' : '';
                const weight = sourceProperties.SHOW_HEADER_IN_BOLD === 'false' ? null : 'bold';
                const rowsAt = size => [
                    ...stereo.split('\n').filter(Boolean).map(text=>({text,weight:null})),
                    ...(sourceProperties.WRAP_WORDS === 'true' ? mdWrapText(shown,w-10,size,mdSourceTextW) : [shown]).map(text=>({text,weight})),
                    ...(tags ? mdWrapText(tags,w-10,size,mdSourceTextW).map(text=>({text,weight:null})) : [])
                ];
                let fs=11, rows=rowsAt(fs);
                while (fs>5 && (rows.length*(fs+2)>h-5 || rows.some(row=>mdSourceTextW(row.text,fs,row.weight)>w-10))) { fs-=0.5;rows=rowsAt(fs); }
                inner=rows.map((row,i)=>mdText(cx,y+fs+3+i*(fs+2),row.text,fs,'#000000','middle',row.weight)).join('');
            }
            const actions = isState && sourceProperties.SUPPRESS_STATE_ACTIONS !== "true" ? mdSourceList(v,'mdStateActions') : [];
            // The native rake marks a called Activity with its own diagram, not every call.
            const calledActivity = /(?:^|:)CallBehaviorAction$/.test(String(el?.metaClass || ''))
                ? refOf(el?.attributes?.behavior) : null;
            if (calledActivity && /(?:^|:)Activity$/.test(String(calledActivity.metaClass || '')) &&
                (currentModel?.diagrams || []).some(diagram => String(diagram.ownerId) === String(calledActivity.id))) {
                const iconX = x+w-18, iconY = y+h-18;
                inner += '<g data-subactivity-rake="true" transform="translate('+iconX+','+iconY+')" fill="#4d4d4d">' +
                    '<rect x="5" y="0" width="2" height="12"/><rect x="1" y="5" width="10" height="2"/>' +
                    '<rect x="1" y="5" width="2" height="7"/><rect x="9" y="5" width="2" height="7"/></g>';
            }
            const stateConstraints = isState && sourceProperties.SHOW_CONSTRAINTS !== 'false' && sourceProperties.SUPPRESS_CONSTRAINTS_COMPARTMENT !== 'true'
                ? mdSourceList(v,'mdConstraintRows') : [];
            if (isState && (actions.length || stateConstraints.length)) {
                // State constraints belong to the header, above the internal-action compartment.
                // A constraint-only header has no divider; blank nested regions do not add one.
                const stereoLines = stereo.split('\n').filter(Boolean);
                const nameRows = sourceProperties.WRAP_WORDS === 'false' ? [shown] :
                    mdWrapText(shown,w-12,11,(text,size)=>mdSourceTextW(text,size,'bold'));
                const constraintRows = stateConstraints.flatMap(row=>mdWrapText(row,w-12,11,mdSourceTextW));
                const nameTop = y + stereoLines.length*13;
                const constraintTop = nameTop + Math.max(1,nameRows.length)*13 + 15;
                const top = nameTop + 18 + Math.max(0,nameRows.length-1)*13 + constraintRows.length*15;
                inner = stereoLines.map((row,i)=>mdText(cx,y+12+i*13,row,10,'#000000')).join('') +
                    nameRows.map((row,i)=>mdText(cx,nameTop+13+i*13,row,11,'#000000','middle',sourceProperties.SHOW_HEADER_IN_BOLD==='false'?null:'bold')).join('') +
                    constraintRows.map((row,i)=>mdText(x+w-6,constraintTop+i*15,row,11,'#000000','end')).join('');
                if (actions.length) inner +=
                    (sourceProperties.SHOW_LINE_BETWEEN_COMPARTMENTS === 'false' ? '' : '<line data-state-actions-divider="true" x1="'+x+'" y1="'+top+'" x2="'+(x+w)+'" y2="'+top+'" stroke="'+stroke+'"/>') +
                    actions.flatMap(row=>mdWrapText(row,w-12,11,mdSourceTextW)).map((row,i)=>mdText(x+6,top+13+i*13,row,11,'#000000','start')).join('');
            }
        } else if (style.shape === "region") {
            const source = v.style || {}, stateRegion = source.mdStateRegion === 'true';
            const original = parseBounds(source.mdSourceBounds || (currentModel && viewIndex(currentModel).byId.get(String(v.id))?.bounds)) || b;
            fig = stateRegion ? (source.mdRegionSeparatorY != null ? '<path data-state-region-separator="true" d="M'+x+','+(Number(source.mdRegionSeparatorY)+y-original.y)+'h'+w+'" fill="none" stroke="'+stroke+'" stroke-dasharray="10 10"/>' : '') :
                '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="6" fill="none" stroke="' + stroke + '" stroke-width="1"/>';
            if (shown && w > 60 && source.mdRegionShowName !== 'false') inner = mdText(x + w - 8, y + 13, shown, 11, "#000000", "end");
        } else if (style.shape === "classifier" && (v.kind === "Stereotype" || /(^|:)Stereotype$/.test(String(el && el.metaClass || ""))) &&
            (!el || Object.values(mdCompartments(el, v)).every(rows => !rows.length))) {
            const bases = mdStereotypeBases(el, v);
            const rows = [stereo, shown, bases ? "[" + bases + "]" : ""].filter(Boolean);
            const fs = Math.max(6, Math.min(10, (h - 6) / Math.max(rows.length, 1) - 2,
                ...rows.map(row => (w - 8) / Math.max(mdTextW(row, 1), 1))));
            const lh = fs + 3, top = y + (h - rows.length * lh) / 2 + fs;
            fig = '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="' + mdPaint(style.fill) + '" stroke="' + stroke + '" stroke-width="' + sw + '"' + shadow + '/>';
            inner = rows.map((row, i) => mdText(cx, top + i * lh, row, fs, "#000000", "middle", row === shown ? "bold" : null)).join("");
        } else if (style.shape === "classifier") {
            /* Block/类：名称栏 + constraints/parts/properties/ports 各一栏，栏间分割线，栏名小写灰字（MagicDraw SysML 样式） */
            const requirementTagsVisible = sourceProperties.SHOW_TAGGED_VALUES !== 'false' &&
                sourceProperties.TAGGED_VALUES_DISPLAY_MODE !== 'DO_NOT_DISPLAY';
            const comp = mdCompartments(el, v, sourceProperties);
            const literals = sourceProperties.SUPPRESS_ENUMERATION_LITERALS === 'true' ? [] : mdSourceList(v,'mdEnumerationLiterals').map(row=>row.name).filter(Boolean);
            const valueType = [...(el && el.stereotypes || []), ...sourceStereotypes].some(s => /^ValueType$/i.test(String(s)));
            if (valueType && !literals.length && [comp.parts,comp.references,comp.values,comp.attrs,comp.ports].every(rows => !rows.length)) {
                const hiddenTags = new Set(mdSourceList(v,"mdHiddenTagIds"));
                const tags = Object.prototype.hasOwnProperty.call(v.style || {},"mdHiddenTagIds")
                    ? mdSourceList(v,"mdValueTypeTags").filter(tag => !hiddenTags.has(tag.propertyId)) : [];
                const constraints = sourceProperties.SHOW_CONSTRAINTS === "false" ? [] : comp.cons;
                const head = (stereo ? 13 : 0) + 17;
                const nameSize = Math.min(11, Math.max(8,(w-10)/Math.max(mdTextW(shown,1),1)));
                let contents = (stereo ? mdText(cx,y+12,stereo,10,"#000000") : "") +
                    mdText(cx,y+(stereo ? 26 : 16),shown,nameSize,"#000000","middle","bold");
                constraints.forEach((row,i) => { contents += mdText(x+w-5,y+head+12+i*12,row,9,"#000000","end"); });
                if (tags.length) {
                    const top = y+head+constraints.length*12+3;
                    contents += '<line x1="'+x+'" y1="'+top+'" x2="'+(x+w)+'" y2="'+top+'" stroke="'+stroke+'"/>' +
                        mdText(cx,top+11,"«valueType»",9,"#777777").replace('<text ','<text font-style="italic" ');
                    tags.forEach((tag,i) => {
                        const row = tag.name + " = " + tag.value;
                        const fs = Math.min(10,Math.max(7,(w-20)/Math.max(mdTextW(row,1),1)));
                        const prefix = tag.name + " = ", iconX = x+4+mdTextW(prefix,fs), baseline = top+24+i*12;
                        contents += mdText(x+4,baseline,prefix,fs,"#000000","start") +
                            '<rect data-unit-icon="true" x="'+iconX+'" y="'+(baseline-7)+'" width="9" height="8" fill="#f5dede" stroke="#7d5858" stroke-width="0.5"/>' +
                            mdText(iconX+4.5,baseline-0.5,tag.name === "unit" ? "U" : "Q",7,"#633333") +
                            mdText(iconX+11,baseline,tag.value,fs,"#000000","start");
                    });
                }
                return open + '<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+mdPaint(style.fill)+'" stroke="'+stroke+'"'+shadow+'/>'+contents+'</g>';
            }
            const bases = mdStereotypeBases(el, v);
            const qualifiedOwner = mdQualifiedOwnerLabel(el, sourceProperties);
            const classifierNameRows = sourceProperties.WRAP_WORDS === 'false' ? [shown] :
                mdWrapText(shown,w-10,11,(text,size)=>mdSourceTextW(text,size,'bold'));
            let classifierNameHeight = Math.min(Math.max(12,h-stereoRows*12-4), Math.max(16,classifierNameRows.length*13));
            // A multiline requirement title shares this saved box with its Id/Text compartment.
            // Fit both together before allocating the header, so a larger title cannot erase the body.
            if (requirementTagsVisible && classifierNameRows.length > 1 && (el?.stereotypes || []).some(s=>/^requirement$/i.test(String(s)))) {
                const fields = [];
                if (v.style?.mdRequirementId) fields.push('Id = "'+v.style.mdRequirementId+'"');
                if (v.style?.mdRequirementText) fields.push('Text = "'+v.style.mdRequirementText+'"');
                if (sourceProperties.SHOW_TAGGED_VALUES !== 'false' && sourceProperties.TAGGED_VALUES_DISPLAY_MODE !== 'DO_NOT_DISPLAY')
                    mdSourceList(v,'mdRequirementRelations').filter(row=>row && row.name && row.value != null &&
                        !mdSourceList(v,'mdHiddenTagIds').includes(String(row.propertyId || '')))
                        .forEach(row=>fields.push(row.name+' = '+row.value));
                if (fields.length) for (let size=11;size>=5;size-=.5) {
                    const titleRows=sourceProperties.WRAP_WORDS === 'false' ? [shown] :
                        mdWrapText(shown,w-10,size,(text,fs)=>mdSourceTextW(text,fs,'bold'));
                    const titleHeight=Math.max(16,titleRows.length*(size+2));
                    const bodyRows=fields.flatMap(text=>mdWrapText(text,Math.max(16,w-14),size,mdSourceTextW));
                    const required=stereoRows*14+titleHeight+(qualifiedOwner?12:0)+(bases?12:0)+18+
                        bodyRows.length*Math.max(size+1,size*15/11);
                    if (required<=h) { classifierNameHeight=Math.min(classifierNameHeight,titleHeight); break; }
                }
            }
            const head = (plainInterface ? 16 : flowSpecification ? 34 : stereoRows*14 + classifierNameHeight) + (qualifiedOwner ? 12 : 0) + (bases ? 12 : 0);
            const avail = Math.max(0, h - head - 4);
            const propsTitle = (el && (el.stereotypes || []).some(s => /^block$/i.test(String(s)))) ? "properties" : "attributes";
            const elementTags = mdElementTags(v, sourceProperties);
            /* A Viewpoint's tagged values belong to the stereotype that defines them. MagicDraw
             * draws them in their own compartment under a grey italic stereotype label, with one
             * "name = value" row per tag; it never folds them into a single brace expression.
             * This is a semantic stereotype check, never an id / diagram-name / text exception. */
            const viewpointTags = [...(el?.stereotypes || []), ...sourceStereotypes]
                .some(s => /^viewpoint$/i.test(String(s)))
                ? elementTags.filter(tag => /^viewpoint$/i.test(String(tag.stereotype || ''))) : [];
            const otherElementTags = elementTags.filter(tag => !viewpointTags.includes(tag));
            /* 只有单一、完全解析的 referenceId 才可能是 Actor glyph 的候选；多 referenceIds（列表）与
             * 旧缓存（无该字段）一律 null，绝按 tag 显示名猜图标。目标类型在绘制时再经 refOf 精确校验。 */
            const viewpointTagRefs = viewpointTags.map(tag => (typeof tag?.referenceId === 'string' &&
                tag.referenceId && !tag.referenceIds) ? { id: tag.referenceId, prefix: tag.name+(tag.value === '' ? '' : ' = ') } : null);
            /* MagicDraw 的 classifier behavior 栏必须由符号**显式声明** SUPPRESS_BEHAVIORS 才出现：
             * 声明空值（Java 合成为 "false"）→ 显示；显式 "true" → 隐藏；未声明 → 原生不显示。
             * 全 188 原生图中 24 个带 classifierBehavior 的分类器 24/24 符合此规则（见
             * _work/spacecraft-20261202/full-08/classifier-compartments-source-13.md）。
             * 只作用于带源展示元数据（mdSemanticId）的视图；无源元数据的旧 JSON 走原兼容回退。 */
            const behaviorSwitchDeclared = !!v.style?.mdSemanticId &&
                Object.prototype.hasOwnProperty.call(mdSourceDisplay(v).properties, 'SUPPRESS_BEHAVIORS');
            const hideBehavior = v.style?.mdSemanticId
                ? (!behaviorSwitchDeclared || sourceProperties.SUPPRESS_BEHAVIORS === 'true')
                : sourceProperties.SUPPRESS_BEHAVIORS === 'true';
            const classifierBehavior = hideBehavior ? [] : mdSourceList(v,'mdOwnedBehavior')
                .filter(row => row.id && String(row.id) === String(el?.attributes?.classifierBehavior || ''))
                .map(row => (sourceProperties.SHOW_BEHAVIORS_STEREOTYPE !== 'false' && row.kind ? '«'+row.kind+'»' : '') + row.name);
            const groups = [
                { title: "literals", items: literals },
                { title: "constraints", items: comp.cons },
                { title: "parts", items: comp.parts },
                { title: "references", items: comp.references || [] },
                { title: "values", items: comp.values },
                { title: comp.flowProperties.length ? "flow properties" : propsTitle, items: comp.flowProperties.length ? comp.flowProperties : comp.attrs },
                { title: "ports", items: comp.ports },
                { title: "parameters", items: comp.parameters || [] },
                { title: "proxy ports", items: comp.proxyPorts || [] },
                { title: "full ports", items: comp.fullPorts || [] },
                { title: "operations", items: comp.operations || [] },
                { title: "classifier behavior", items: classifierBehavior },
                { title: "tagged values", items: viewpointTags.map(tag => tag.name+(tag.value === '' ? '' : ' = '+tag.value)),
                  viewpoint: true, tagRefs: viewpointTagRefs },
                { title: "tagged values", items: otherElementTags.length
                    ? ['{' + otherElementTags.map(tag => tag.name+(tag.value === '' ? '' : ' = '+tag.value)).join(', ') + '}'] : [] }
            ];
            let hiddenCompartmentCounts={};
            try {
                const parsed=JSON.parse(v.style?.mdHiddenCompartmentCounts || '{}');
                if(parsed && !Array.isArray(parsed)) hiddenCompartmentCounts=parsed;
            } catch (_) { /* Older models have no source hidden-member counts. */ }
            groups.forEach(group=>{
                const key={'proxy ports':'proxyPorts','full ports':'fullPorts','properties':'attributes','flow properties':'flowproperties'}[group.title] || group.title;
                const count=hiddenCompartmentCounts[key] ?? hiddenCompartmentCounts[group.title];
                if(group.items.length && Number.isInteger(count) && count>0) {
                    group.hiddenMembers=true;
                    group.items=[...group.items,'...'];
                }
            });
            const titleVisible = (title, viewpoint) => viewpoint ? true : title === 'tagged values' || title === 'literals' ? false : title === 'operations' ? sourceProperties.SHOW_OPERATIONS_COMPARTMENT_NAME === 'true' : title === 'classifier behavior' ? true :
                /^(proxy|full) ports$/.test(title) ? sourceProperties.FULL_PORTS_COMPARTMENT_NAME_PROPERTY_ID !== 'false' :
                sourceProperties[title === "attributes" ? "SHOW_ATTRIBUTES_COMPARTMENT_NAME" :
                title === "ports" ? "SHOW_PORTS_COMPARTMENT_NAME" : "SHOW_" + title.toUpperCase() + "_COMPARTMENT_NAME"] !== "false";
            /* MagicDraw 放得下全部行：它把行距压扁。这里同样自适应——从 15 往下试，
             * 能整框放全就用最松的行距；实在放不下才回落 12 + 裁行 + 省略号。
             * （旧版是从 12 起试，模型里框往往给得比内容高，结果一律挤在 12，行间只剩
             *  2 px 净空，框里反而空一大片——用户反馈"字很挤"就是这个 2026-10-20） */
            let lh = 12, titleH = 13, rowFs = 9, fits = false;
            /* 行距与字号必须成对降：只压行距会让「行距 12 + 字号 10」只剩 2 px 净空，
             * 看着就是一坨糊字（用户 2026-10-20 反复反馈的"挤"）。这里按 ≈1.4 倍行高配对，
             * 放不下时先降字号再降行距，宁可字小一号也不让两行贴住。 */
            for (const pair of (plainInterface || flowSpecification ? [[12, 11], [11, 10], [10, 9]] : [[15, 10], [14, 10], [13, 10], [13, 9], [12, 9], [11, 8], [10, 8]])) {
                const cand = pair[0];
                const candTitle = flowSpecification ? 10 : Math.min(12, cand + 1);
                const need = groups.reduce((n, g) =>
                    g.items.length ? n + (titleVisible(g.title, g.viewpoint) ? candTitle : 0) + g.items.length * cand + (g.title === "operations" ? 0 : 2) : n, 0);
                if (need <= avail) {
                    lh = cand; titleH = candTitle; rowFs = pair[1];
                    fits = true;
                    break;
                }
            }
            if (!fits) {
                if (v.style?.mdSemanticId) {
                    // Fit source rows inside the saved rectangle when the resulting text is usable.
                    const rows = [...stereo.split('\n').filter(Boolean).map(text=>({text})), {text:shown,bold:true}];
                    if (qualifiedOwner) rows.push({text:qualifiedOwner});
                    if (bases) rows.push({text:'['+bases+']'});
                    groups.filter(g=>g.items.length).forEach(g=>{
                        if (titleVisible(g.title, g.viewpoint)) rows.push({text:g.viewpoint ? '«'+(MD_STER_EXTRA['Viewpoint']||'viewpoint')+'»' : g.title,title:true,divider:true});
                        g.items.forEach((text,i)=>rows.push({text,overflow:g.hiddenMembers && i===g.items.length-1,divider:i===0 && !titleVisible(g.title, g.viewpoint),
                            actorRef: g.viewpoint && g.tagRefs ? g.tagRefs[i] : null}));
                    });
                    if (requirementTagsVisible && (el?.stereotypes || []).some(s=>/^requirement$/i.test(String(s)))) {
                        const requirementRows=[];
                        if (v.style.mdRequirementId) requirementRows.push('Id = "'+v.style.mdRequirementId+'"');
                        if (v.style.mdRequirementText) requirementRows.push('Text = "'+v.style.mdRequirementText+'"');
                        if (sourceProperties.SHOW_TAGGED_VALUES !== 'false' && sourceProperties.TAGGED_VALUES_DISPLAY_MODE !== 'DO_NOT_DISPLAY')
                            mdSourceList(v,'mdRequirementRelations').filter(row=>row && row.name && row.value != null &&
                                !mdSourceList(v,'mdHiddenTagIds').includes(String(row.propertyId || '')))
                                .forEach(row=>requirementRows.push(row.name+' = '+row.value));
                        requirementRows.forEach((text,i)=>rows.push({text,divider:i===0}));
                    }
                    const lineHeight=(h-6)/Math.max(1,rows.length);
                    const fs=Math.min(10,lineHeight*.78,...rows.filter(r=>r.text).map(r=>(w-12)/Math.max(1,mdSourceTextW(r.text,1,r.bold?'bold':null))));
                    // Keep the source header readable when semantic members cannot fit this saved box.
                    if(fs >= 5 || (el?.stereotypes || []).some(s=>/^requirement$/i.test(String(s)))) {
                        const content=rows.map((row,i)=>{
                        const top=y+3+i*lineHeight, center=row.title || i<=stereoRows;
                        let tx = center ? cx : x+6, glyph = '';
                        if (row.actorRef && !center) {
                            const target = refOf(row.actorRef.id);
                            if (target && String(target.metaClass) === 'uml:Actor') {
                                const gs = Math.min(16, Math.max(10, lineHeight));
                                const rowSize = Math.max(5, Math.min(fs, (w-12-gs-2)/Math.max(1,mdSourceTextW(row.text,1))));
                                return (row.divider ? '<line x1="'+x+'" y1="'+(top-1)+'" x2="'+(x+w)+'" y2="'+(top-1)+'" stroke="'+stroke+'"/>' : '') +
                                    mdTagActorInline(tx,top+fs,row.text,row.actorRef.prefix,rowSize,gs,'#000000',stroke);
                            }
                        }
                        return (row.divider ? '<line x1="'+x+'" y1="'+(top-1)+'" x2="'+(x+w)+'" y2="'+(top-1)+'" stroke="'+stroke+'"/>' : '') + glyph +
                            mdText(tx,top+fs,row.text,row.overflow?Math.min(9,fs):fs,row.title || row.overflow?'#808080':'#000000',center?'middle':'start',row.bold?'bold':null)
                                .replace('<text ',row.overflow?'<text font-style="italic" ':'<text ');
                        }).join('');
                        return open+'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+mdPaint(style.fill)+'" stroke="'+stroke+'"'+shadow+'/>'+
                        '<g data-compact-classifier="true">'+content+'</g></g>';
                    }
                }
                let budget = avail;
                const operationReserve = groups.find(g => g.title === "operations")?.items.length ? lh : 0;
                groups.forEach(g => {
                    g.count = 0;
                    const th = titleVisible(g.title, g.viewpoint) ? titleH : 0;
                    const room = budget - (g.title === "operations" ? 0 : operationReserve);
                    if (!g.items.length || room < th + lh) return;
                    g.count = Math.max(0, Math.min(g.items.length, Math.floor((room - th) / lh)));
                    budget -= th + g.count * lh + (g.count < g.items.length ? lh : 0) + (g.title === "operations" ? 0 : 2);
                });
            } else {
                groups.forEach(g => { g.count = g.items.length; });
            }
            // A short source classifier may have room for all rows but need a smaller font horizontally.
            // Keep the source rectangle; do not truncate a row that fits at a readable size.
            const rowWidths = groups.flatMap(g => g.items.slice(0,g.count || 0)).map(t => Math.max(mdSourceTextW(t,1),mdTextW(t,1))).filter(n => n > 0);
            // mdFit uses the conservative estimate and the actual left/right padding below.
            if (rowWidths.length && !plainInterface) rowFs = Math.max(v.style?.mdSemanticId ? .1 : 8,Math.min(rowFs,(w-11)/Math.max(...rowWidths)));
            fig = '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="' + mdPaint(style.fill) + '" stroke="' + stroke + '" stroke-width="' + sw + '"' + shadow + "/>";
            let yy = y + stereoRows*12;
            /* 构造型行与名字行之间留 3 px 净空（旧版基线距 13 + 12 号字只剩 1 px，糊成一行） */
            if (stereo) inner += mdStereoText(cx, y + (flowSpecification ? 14 : 11), stereo, flowSpecification ? 11 : 10, w-8);
            // Wrap at the source header size before reducing it to fit the available height.
            const nameFs = 11;
            inner += plainInterface ? mdText(cx,yy+12,mdFit(shown,w-30,nameFs),nameFs,'#000000','middle','bold') :
                mdBoxText(shown,x+5,yy+1,w-10,classifierNameHeight,nameFs,'bold',sourceProperties.WRAP_WORDS !== 'false');
            const ownerRows = qualifiedOwner ? 12 : 0;
            if (qualifiedOwner) {
                const qfs = Math.max(5, Math.min(9, (w - 10) / Math.max(mdTextW(qualifiedOwner, 1), 1)));
                inner += mdText(cx, yy + 26, mdFit(qualifiedOwner, w - 8, qfs), qfs, "#000000");
            }
            if (bases) inner += mdText(cx, yy + 26 + ownerRows, mdFit("[" + bases + "]", w - 10, 10), 10, "#000000");
            let lineY = y + head + 2;
            const box = (title, items, start, count, viewpoint, tagRefs) => {
                if (!items.length || count <= 0) return "";
                const right = x + w - 5;
                /* 标题占栏顶 titleH，行按 lh 往下排：行距压扁时标题与首行仍隔整行，不会互相压住 */
                const base0 = start + (titleVisible(title, viewpoint) ? titleH : 0) - 2;
                const titleText = viewpoint ? '«'+(MD_STER_EXTRA['Viewpoint']||'viewpoint')+'»' : title;
                const lines = titleVisible(title, viewpoint) ? [{ b: base0, t: titleText, fs: Math.min(9, rowFs), c: viewpoint ? '#808080' : "#6B6B6B", vp: !!viewpoint }] : [];
                let s = base0;
                items.slice(0, count).forEach((t, itemIdx) => {
                    s += lh;
                    if (s <= y + h - 3) lines.push({ b: s, t: t, fs: rowFs, c: "#280000",
                        actorRef: viewpoint && tagRefs ? tagRefs[itemIdx] : null });
                });
                if (items.length > count) {
                    s += lh;
                    if (s <= y + h - 3) lines.push({ b: s, t: "…", fs: rowFs, c: "#6B6B6B" });
                }
                // 固定栏内边距，保留重叠；不能因端口或其他文字遮挡而移动或隐藏行。
                const ind = x + (plainInterface || flowSpecification ? 3 : 6);
                let out = '<line x1="' + x + '" y1="' + start + '" x2="' + (x + w) + '" y2="' + start + '" stroke="' + stroke + '" stroke-width="1"/>';
                lines.forEach(L => {
                    if(L.vp) out+=mdText(ind,L.b,L.t,L.fs,L.c,'start').replace('<text ','<text font-style="italic" ');
                    else if(L.t === '...') out+=mdText(ind,L.b,L.t,Math.min(9,L.fs),'#808080','start').replace('<text ','<text font-style="italic" ');
                    else if ((title === "values" || title === "flow properties" || (title === "constraints" && Array.isArray(mdSourceDisplay(v).constraints))) && L === lines[0])
                        out += mdText(cx, L.b, L.t, L.fs, L.c, "middle").replace("<text ", '<text font-style="italic" ');
                    else {
                        /* Viewpoint tag 的引用图标：仅当 referenceId 经 refOf 精确解析到 uml:Actor 才画。
                         * 图标是装饰（无 data-eid），完整 tag 文字仍留在单个 <text> 中可检索，选择对象不变。 */
                        let textX = ind, glyph = '', rowFs = L.fs;
                        if (viewpoint && L.actorRef) {
                            const target = refOf(L.actorRef.id);
                            if (target && String(target.metaClass) === 'uml:Actor') {
                                const gs = Math.min(16, Math.max(10, lh));
                                rowFs = Math.max(5, Math.min(rowFs, (right-ind-gs-2)/Math.max(1,mdSourceTextW(L.t,1))));
                                out += mdTagActorInline(ind,L.b,L.t,L.actorRef.prefix,rowFs,gs,L.c,stroke);
                                return;
                            }
                        }
                        // 无图标的行沿用原 mdFit 裁行口径；只有图标行保留完整文字并收字号。
                        const fitText = glyph ? L.t : (plainInterface ? L.t : mdFit(L.t, right - ind, L.fs));
                        out += glyph + mdText(textX, L.b, fitText, rowFs, L.c, "start");
                    }
                });
                return out;
            };
            groups.forEach(g => {
                if (!g.count) return;
                inner += box(g.title, g.items, lineY, g.count, g.viewpoint, g.tagRefs);
                lineY += (titleVisible(g.title, g.viewpoint) ? titleH : 0) + g.count * lh + (g.count < g.items.length ? lh : 0) + (g.title === "operations" ? 0 : 2);
            });
            if (requirementTagsVisible && (el && (el.stereotypes || []).some(s => /^requirement$/i.test(String(s)))) &&
                ((v.style || {}).mdRequirementId || (v.style || {}).mdRequirementText)) {
                const id = String((v.style || {}).mdRequirementId || "").trim();
                const text = String((v.style || {}).mdRequirementText || "").trim();
                const maxW = Math.max(16, w - 14), top = lineY + 12, bottom = y + h - 4;
                // Native requirement bodies render at 11px on a 15px line pitch (044/068/074/142
                // native rows are all 15px tall). Start from the native size with real text metrics
                // and only shrink when the source rectangle cannot hold the complete text.
                const NATIVE_FS = 11, NATIVE_PITCH = 15;
                const pitchAt = size => Math.max(size + 1, size * NATIVE_PITCH / NATIVE_FS);
                let fs = NATIVE_FS;
                const wrapFields = size => {
                    const result = [];
                    if (id) result.push(...mdWrapText('Id = "' + id + '"', maxW, size, mdSourceTextW));
                    if (text) result.push(...mdWrapText('Text = "' + text + '"', maxW, size, mdSourceTextW));
                    if (sourceProperties.SHOW_TAGGED_VALUES !== 'false' && sourceProperties.TAGGED_VALUES_DISPLAY_MODE !== 'DO_NOT_DISPLAY')
                        mdSourceList(v, 'mdRequirementRelations').filter(row => row && row.name && row.value != null &&
                            !mdSourceList(v,'mdHiddenTagIds').includes(String(row.propertyId || ''))).forEach(row =>
                            result.push(...mdWrapText(row.name + ' = ' + row.value, maxW, size, mdSourceTextW)));
                    return result;
                };
                let rows = wrapFields(fs);
                while (rows.length * pitchAt(fs) > bottom - top && fs > 5) { fs -= 0.5; rows = wrapFields(fs); }
                // Keep requirement content inside its source rectangle; omit the compartment if it cannot fit.
                if (rows.length && rows.length * pitchAt(fs) <= bottom - top) {
                    const pitch = pitchAt(fs);
                    inner += '<line data-requirement-divider="true" x1="' + x + '" y1="' + lineY + '" x2="' + (x + w) + '" y2="' + lineY + '" stroke="' + stroke + '" stroke-width="1"/>';
                    inner += rows.map((row, i) => mdText(x + 7, top + i * pitch, row, fs, "#000000", "start")).join("");
                }
            }
        } else {
            fig = '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="' + mdPaint(style.fill) + '" stroke="' + stroke + '" stroke-width="' + sw + '"' + shadow + "/>";
            if (w > 26 && h > 16) inner = mdNameLabel(cx, x, y, w, h, shown, stereo);
        }
        const tip = (!el && v.modelElementId)
            ? ("<title>" + esc("未找到对应模型元素（view " + (v.id || "") + "）") + "</title>")
            : "";
        /* 选中态统一由 refreshDiagramMarks() 绘制黑色实线框。
         * 这里不能再绘制旧的橙/红色虚线框，否则模型树选中、问题定位和
         * 错误常亮会叠出一个与模型无关的第二层框；任何后续导入模型也同样适用。 */
        const interfaceMark = /(^|:)Interface$/.test(String(el && el.metaClass || "")) &&
            !(el.stereotypes || []).some(s => /^FlowSpecification$/i.test(String(s)))
            ? '<circle data-interface-mark="true" cx="' + (x + w - 10) + '" cy="' + (y + 9) + '" r="5.5" fill="#ffffff" stroke="' + stroke + '" stroke-width="1"/>' : "";
        return open + tip + fig + inner + interfaceMark + "</g>";
    }
    // 残缺连线自动补全：数据里只存了一小段锚点/断线时，按两端节点框位置补一条完整连线
    function repairEdgePath(pts, el, nodeBoxes) {
        if (!el || !nodeBoxes || !nodeBoxes.size) return null;
        if (el.sourceId == null || el.targetId == null) return null;
        // 缺少路径时不能区分同一元素的多个图形实例，拒绝随意选第一个实例补线。
        const instances = id => Array.from(nodeBoxes.entries())
            .filter(([key, b]) => String(b.meid == null ? key : b.meid) === String(id)).map(([, b]) => b);
        const sources = instances(el.sourceId), targets = instances(el.targetId);
        if (sources.length !== 1 || targets.length !== 1) return null;
        const srcBox = sources[0], tgtBox = targets[0];
        if (!srcBox || !tgtBox) return null;
        const sc = { x: srcBox.x + srcBox.w / 2, y: srcBox.y + srcBox.h / 2 };
        const tc = { x: tgtBox.x + tgtBox.w / 2, y: tgtBox.y + tgtBox.h / 2 };
        const inside = (b, p) => b.x <= p.x && p.x <= b.x + b.w && b.y <= p.y && p.y <= b.y + b.h;
        if (inside(srcBox, tc) || inside(tgtBox, sc)) return null; // 嵌套/包含关系不重画
        const centerDist = Math.hypot(tc.x - sc.x, tc.y - sc.y);
        if (centerDist < 2) return null; // 自环或几乎重叠，保留原样
        let pathLen = 0;
        for (let i = 1; i < pts.length; i++) pathLen += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
        const distToBox = (p, r) => Math.hypot(
            Math.max(r.x - p.x, 0, p.x - (r.x + r.w)),
            Math.max(r.y - p.y, 0, p.y - (r.y + r.h)));
        const complete = pts.length >= 2 &&
            distToBox(pts[0], srcBox) <= 6 &&
            distToBox(pts[pts.length - 1], tgtBox) <= 6 &&
            pathLen >= centerDist * 0.45;
        if (complete) return null; // 记录路径完整，保留原始折线
        // 分别取两节点框边界上的点，得到一条贴边的直线连接
        const clip = (r, a, b) => {
            const dx = b.x - a.x, dy = b.y - a.y;
            let t = Infinity;
            if (dx > 0) t = Math.min(t, (r.x + r.w - a.x) / dx);
            else if (dx < 0) t = Math.min(t, (r.x - a.x) / dx);
            if (dy > 0) t = Math.min(t, (r.y + r.h - a.y) / dy);
            else if (dy < 0) t = Math.min(t, (r.y - a.y) / dy);
            if (!isFinite(t) || t <= 0) t = 1;
            return { x: a.x + dx * Math.min(t, 1), y: a.y + dy * Math.min(t, 1) };
        };
        const p1 = clip(srcBox, sc, tc);
        const p2 = clip(tgtBox, tc, sc);
        if (Math.hypot(p2.x - p1.x, p2.y - p1.y) < 2) return null;
        return [p1, p2];
    }
    /* 关系视图的 waypoints 并没有统一的点序：旧版 MagicDraw 导出通常是
     * target -> source，但其他导出器可能已经是 source -> target。不要按导出器
     * 猜测，直接用两个端点到语义源/目标图形的距离判定方向。 */
    function edgeBoxesFor(id, nodeBoxes) {
        if (id == null || !nodeBoxes) return [];
        return Array.from(nodeBoxes.values()).filter(b => String(b.meid) === String(id));
    }
    function edgePointGap(p, b) {
        if (!p || !b) return Infinity;
        return Math.hypot(Math.max(b.x - p.x, 0, p.x - (b.x + b.w)),
            Math.max(b.y - p.y, 0, p.y - (b.y + b.h)));
    }
    function pickEdgeBoxes(src, dst, pts, nodeBoxes) {
        const ss = edgeBoxesFor(src, nodeBoxes), tt = edgeBoxesFor(dst, nodeBoxes);
        if (!ss.length || !tt.length || !pts.length) return { source: ss[0] || null, target: tt[0] || null, reverse: false };
        let best = null;
        ss.forEach(s => tt.forEach(t => {
            const direct = edgePointGap(pts[0], s) + edgePointGap(pts[pts.length - 1], t);
            const reverse = edgePointGap(pts[pts.length - 1], s) + edgePointGap(pts[0], t);
            const candidate = reverse + 0.01 < direct
                ? { source: s, target: t, reverse: true, score: reverse }
                : { source: s, target: t, reverse: false, score: direct };
            if (!best || candidate.score < best.score) best = candidate;
        }));
        return best || { source: ss[0], target: tt[0], reverse: false };
    }
    function stateTransitionKind(sem, el, view) {
        return /(^|:|\b)transition\b/i.test(String((sem && (sem.metaClass || sem.kind)) || (el && (el.metaClass || el.kind)) || view.kind || ""));
    }
    /* MagicDraw 连线：细黑实线 + 按语义给箭头；依赖/实现类走虚线。折线形状沿用解析结果里的原始路径点 */
    function edgeStyle(meta, kind, style) {
        const s = (String(meta || "") + " " + String(kind || "")).toLowerCase();
        let sourceProperties = {};
        try { sourceProperties = JSON.parse((style || {}).mdDisplayProperties || "{}"); } catch (_) { /* retain defaults */ }
        const sourcePen = mdSourceColor(sourceProperties.PEN_COLOR);
        const out = { pen: sourcePen || MD_PEN, dash: "", marker: "", tail: "", tri: false, midArrow: false };
        const isConnector = [meta, kind].some(value => /(^|[.:])connector$/i.test(String(value || "")));
        if (isConnector) return out;
        if (/noteanchor/.test(s)) { out.dash = "6 4"; out.marker = ""; }
        else if (/containmentlink/.test(s)) { out.marker = ""; out.tail = "mdContainment"; }
        else if (/dependency|abstraction|usage|realization|interface|include|extend|packageimport/.test(s)) { out.dash = "6 4"; out.marker = "mdArrowOpen"; }
        else if (/controlflow/.test(s)) {
            out.marker = "mdArrowOpen";
            if ((style || {}).mdControlFlowStyle === "true") out.dash = "6 4";
        }
        else if (/generalization|inherit/.test(s)) { out.marker = "mdTriangle"; out.tri = true; }
        else if (/objectflow|itemflow/.test(s)) { out.marker = "mdArrowOpen"; }
        else if (/message|sendsignal/.test(s)) {
            const sort = String((style || {}).mdMessageSort || "").toLowerCase();
            out.marker = /^(reply|asynchcall|asynchsignal)$/.test(sort) ? "mdArrowOpen" : "mdArrowFill";
            if (sort === "reply") out.dash = "10 7";
        }
        /* 状态机的 Transition 在 CAMEO 里画的是开口箭头（实测：两条 1px 短斜线，约 7×9 像素，
         * 内部是白的），和活动边的实心三角不是一套，别混用 */
        else if (/transition/.test(s)) { out.marker = "mdArrowOpen"; }
        // A Connector has no direction by default; never infer an arrow from its endpoints.
        else if (/connector/.test(s)) { out.marker = ""; }
        else if (/association|link|partner/.test(s)) { out.marker = ""; } /* 开口箭头由 edgeOf 的关联端导航（mdNavAt）补 */
        return out;
    }
    /** 两个矩形的相交面积 */
    function boxOv(A, B) {
        const w = Math.min(A.x + A.w, B.x + B.w) - Math.max(A.x, B.x);
        const h = Math.min(A.y + A.h, B.y + B.h) - Math.max(A.y, B.y);
        return w > 0 && h > 0 ? w * h : 0;
    }
    /** 两个矩形之间的最近空隙（相交时为负）——「不重叠」不等于「不挤」，
     *  排版打分要按真实留白扣分，否则两块字贴到 1 px 也算合格 */
    function boxGap(A, B) {
        const dx = Math.max(A.x - (B.x + B.w), B.x - (A.x + A.w));
        const dy = Math.max(A.y - (B.y + B.h), B.y - (A.y + A.h));
        return Math.max(dx, dy);
    }
    /** 图形自己那行名字大概占在哪个带子上——连线文字要躲开它 */
    function mdTextZone(v, b) {
        const k = String(v.kind || "");
        const tall = /Class|Block|Package|Region|Interface|Actor|UseCase|State|Part|Property/i.test(k);
        const zw = Math.min(b.w, 240);
        return { x: b.x + (b.w - zw) / 2, y: tall ? b.y + 3 : b.y + b.h / 2 - 9, w: zw, h: tall ? 26 : 18 };
    }
    /** 缺少独立标签几何时固定贴在最长线段旁，不因交叉、重叠而自动搬移。 */
    function edgeLabelSvg(p) {
        const pts = p.pts, lines = [];
        if (p.stereo) lines.push(/^«.*»$/.test(p.stereo) ? p.stereo : "«" + p.stereo + "»");
        if (p.label) lines.push(p.label);
        if (!lines.length || pts.length < 2) return "";
        let bi = 1, bl = -1;
        for (let i = 1; i < pts.length; i++) {
            const len = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
            if (len > bl) { bl = len; bi = i; }
        }
        const a = pts[bi - 1], b = pts[bi];
        const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        const vertical = Math.abs(b.y - a.y) > Math.abs(b.x - a.x);
        const fs = 10, th = lines.length * (fs + 2) + 2;
        const tw = Math.max(...lines.map(l => mdTextW(l, fs))) + 6;
        const tx = vertical ? mx + tw / 2 + 6 : mx;
        const ty = vertical ? my - th / 2 : my - th - 3;
        const color = mdSourceColor(mdSourceDisplay(p.v).properties.TEXT_COLOR) || "#000000";
        return lines.map((l, i) => mdText(tx, ty + fs + 2 + i * (fs + 2), l, fs, color, "middle")).join("");
    }
    function associationEndMarkers(ends) {
        const markers = {start:"",end:""};
        // Aggregation and navigability are independent: a diamond must not hide a cross.
        ends.forEach(end => {
            if (/^(composite|shared)$/.test(end.aggregation)) markers[end.at === "start" ? "end" : "start"] =
                end.aggregation === "composite" ? "mdDiamondFill" : "mdDiamondOpen";
        });
        const oneWay = ends.filter(end => end.navigable === "true").length === 1;
        const neitherNavigable = ends.length === 2 && ends.every(end => end.navigable === "false");
        const nonNavigableEnds = [];
        ends.forEach(end => {
            if (end.showNavigability === "false") return;
            // MagicDraw shows crosses only when neither end is navigable.
            if (neitherNavigable) nonNavigableEnds.push(end.at);
            const navigation = end.navigable === "true" && oneWay ? "ArrowOpen" : "";
            if (navigation) markers[end.at] = markers[end.at] ? markers[end.at] + navigation : "md" + navigation;
        });
        return {tail:markers.start,marker:markers.end,nonNavigableEnds};
    }
    function associationCompoundMarkerDefs() {
        let svg = "";
        for (const diamond of ["mdDiamondFill","mdDiamondOpen"]) {
            // Keep the diamond tip on the original endpoint and place the arrow outside it.
            // Native markers follow endpoints during dragging and survive SVG/PNG export.
            const shape = '<path d="M0,3L7,0L14,3L7,6z" fill="' + (diamond === "mdDiamondFill" ? "context-stroke" : "#ffffff") + '" stroke="context-stroke" stroke-width="0.8"/>';
            const nav = 'M-10,-1L-2,3L-10,7';
            svg += '<marker id="' + diamond + 'ArrowOpen" viewBox="-11 -2 26 10" refX="14" refY="3" markerWidth="26" markerHeight="10" markerUnits="userSpaceOnUse" orient="auto-start-reverse">' + shape +
                '<path d="' + nav + '" fill="none" stroke="context-stroke" stroke-width="0.8"/></marker>';
        }
        return svg;
    }
    function associationCrossesSvg(p) {
        const f = n => Math.round(n * 100) / 100;
        return (p.es.nonNavigableEnds || []).map(at => {
            const pts = at === "start" ? p.pts : p.pts.slice().reverse();
            if (pts.length < 2) return "";
            let a = pts[0], b = pts[1], dx = b.x-a.x, dy = b.y-a.y;
            const diamond = /^mdDiamond/.test(p.es[at === "start" ? "tail" : "marker"] || "") ? 14 : 0;
            let distance = diamond + 10;
            // A cross belongs beyond the diamond. On a short orthogonal end stub,
            // move it to the next segment, as the source viewer does, without editing the route.
            if (pts.length > 2 && (Math.abs(dx) < 0.01 || Math.abs(dy) < 0.01) && Math.hypot(dx,dy)-diamond < 20) {
                a=pts[1]; b=pts[2]; dx=b.x-a.x; dy=b.y-a.y; distance=10;
            }
            const length = Math.hypot(dx,dy);
            if (length < 0.01) return "";
            const ux=dx/length, uy=dy/length, x=a.x+ux*distance, y=a.y+uy*distance;
            const point = (along,across) => f(x+ux*along-uy*across)+","+f(y+uy*along+ux*across);
            return '<path data-association-cross="' + at + '" d="M'+point(-4,-2)+'L'+point(4,2)+'M'+point(-4,2)+'L'+point(4,-2)+
                '" fill="none" stroke="'+p.es.pen+'" stroke-width="0.8" pointer-events="none"/>';
        }).join("");
    }
    function attachPackageOutline(points, packageViews) {
        if (!Array.isArray(packageViews) || !packageViews.length || points.length < 2) return points;
        for (const index of [0, points.length - 1]) {
            const point = points[index], adjacent = points[index === 0 ? 1 : index - 1];
            if (!point || !adjacent || Math.abs(point.x - adjacent.x) > 0.01 || adjacent.y >= point.y) continue;
            for (const view of packageViews) {
                const b = parseBounds(view.bounds);
                if (!b || Math.abs(point.y - b.y) > 0.01 || point.x <= b.x || point.x >= b.x + b.w) continue;
                const tabHeight = Math.min(15,b.h), tabWidth = b.w*.35;
                if (point.x <= b.x + tabWidth + 0.01) continue;
                // A Package has a tab at its bounds top; beyond the tab its visible top edge is below the header.
                points[index] = { x: point.x, y: b.y + tabHeight };
                break;
            }
        }
        return points;
    }
    function diagramReferenceIconBounds(v) {
        if (!v || v.kind !== "DiagramShape" || mdSourceDisplay(v).properties.SHOW_DIAGRAM_OVERVIEW_CONTENT === "true") return null;
        const b = parseBounds(v.bounds);
        if (!b || b.w < 27 || b.h < 30) return null;
        return {x:Math.floor(b.x+(b.w-27)/2),y:b.y+3,w:27,h:27};
    }
    function noteAnchorDisplayPoints(v, viewsById) {
        const pts = edgePoints(v).map(p => ({x:p.x,y:p.y}));
        const ends = mdSourceList(v,"mdNoteAnchorEnds");
        if (v.mdTemporaryRoute || !viewsById || ends.length !== 2 || pts.length < 2) return pts;
        ends.forEach((id,i) => {
            const target = id && viewsById.get(String(id));
            const box = target && String(target.diagramId) === String(v.diagramId) && diagramReferenceIconBounds(target);
            const at = i ? pts.length-1 : 0, p = pts[at];
            // MagicDraw reattaches this icon row at its left edge while keeping the
            // saved y and all bends. Text-row attachments need a separate rule.
            if (box && p.y >= box.y && p.y <= box.y+box.h) pts[at] = {x:box.x,y:p.y};
        });
        return pts;
    }
    function editableEdgePoints(v, views) {
        return DiagramLayout.clean(dedupePts(isNoteAnchorView(v)
            ? noteAnchorDisplayPoints(v,new Map(views.map(n=>[String(n.id),n]))) : edgePoints(v)));
    }
    function edgeOf(v, nodeBoxes, packageViews, viewsById) {
        let pts = edgePoints(v);
        const el = refOf(v.modelElementId);
        if (v.kind === "TransitionToSelf" && pts.length >= 2 && /^[0-3]$/.test(String((v.style || {}).mdSelfTransitionSide)))
            return {v,pts,label:"",ends:[],stereo:"",preserveRoute:true,isStateTransition:true,es:edgeStyle("Transition",v.kind,v.style)};
        const tree = mdConnectorTree(v, parsePoints(v.bounds));
        if (tree && pts.length >= 2) {
            const es = edgeStyle(v.kind, v.kind, v.style);
            if (v.kind === "ContainmentLink") { es.marker = es.tail; es.tail = ""; }
            return { v, pts, label: "", ends: [], stereo: "", preserveRoute: true,
                tree, es };
        }
        const sourceEnds = mdSourceList(v, "mdAssociationEnds");
        if (sourceEnds.length === 2 && sourceEnds.every(e => e && /^(start|end)$/.test(e.at)) && sourceEnds[0].at !== sourceEnds[1].at) {
            pts = dedupePts(pts);
            if (pts.length < 2) return null;
            const first = sourceEnds.find(e => e.at === "start"), last = sourceEnds.find(e => e.at === "end");
            const edgePaint = edgeStyle("Association", v.kind, v.style);
            const es = Object.assign({pen:edgePaint.pen, dash:"", tri:false, midArrow:false}, associationEndMarkers(sourceEnds));
            const picked = pickEdgeBoxes(first.type, last.type, pts, nodeBoxes);
            attachPackageOutline(pts, packageViews);
            const semantic = refOf(relationViewSemanticId(v));
            return {v,pts,label:mdEdgeLabel(v.label || (semantic && semantic.name) || "",first.type,last.type),
        ends:[first.type,last.type],stereo:mdEdgeStereo(semantic,el,v),preserveRoute:true,
                sourceBox:picked.source,targetBox:picked.target,es};
        }
        /* 锚点关系的两端可能都引用被注释的图形，不能据此改动折线几何。 */
        if (isNoteAnchorView(v)) {
            pts = dedupePts(noteAnchorDisplayPoints(v,viewsById));
            if (pts.length < 2) return null;
            return {
                v: v, pts: pts, label: "", ends: [], stereo: "",
                es: Object.assign({}, edgeStyle("NoteAnchor", v.kind, v.style), { marker: "", tail: "", tri: false, midArrow: false }),
                noteAnchor: true
            };
        }
        if (/^ContainmentLink$/i.test(String(v.kind || ""))) {
            pts = dedupePts(pts);
            if (pts.length < 2) return null;
            return { v, pts, label: "", ends: [], stereo: "", preserveRoute: true,
                es: edgeStyle("ContainmentLink", v.kind, v.style) };
        }
        const sem = semanticOf(el);
        /* 方向真值：语义关系记录（uml:Transition / ControlFlow / Dependency 等）的 source/target
         * 就是人读的方向。模型没带语义关系时退到 diagram-link —— 它的 sourceId 是箭头尖端那一端、
         * targetId 才是起点（全模型实测成立），千万别把 diagram-link 的 source 当语义 source。 */
        let src, dst;
        if (sem && sem.sourceId != null && sem.targetId != null) { src = sem.sourceId; dst = sem.targetId; }
        else if (el && el.sourceId != null && el.targetId != null) { dst = el.sourceId; src = el.targetId; }
        // 不从语义端点推测原图路径；缺失或完全退化的几何不补画。
        pts = dedupePts(pts);
        if (pts.length < 2) return null;
        {
            const picked = pickEdgeBoxes(src, dst, pts, nodeBoxes);
            /* 有语义端点时按图形边界判定点序；没有语义端点的旧 diagram-link
             * 才保留原来的兼容性反转。这样状态机 Transition、活动边和其他
             * 关系都不会被某一种解析器的点序假设绑死。 */
            if (sem && sem.sourceId != null && sem.targetId != null) {
                if (picked.reverse) pts = pts.slice().reverse();
            } else {
                pts = pts.slice().reverse();
            }
        }
        const picked = pickEdgeBoxes(src, dst, pts, nodeBoxes);
        attachPackageOutline(pts, packageViews);
        let endA = src, endB = dst;
        const styleSemantic = refOf(relationViewSemanticId(v)) || sem;
        const es = edgeStyle((styleSemantic && (styleSemantic.metaClass || styleSemantic.kind)) || (el && (el.metaClass || el.kind)), v.kind, v.style);
        /* 关联的可导航端：命名 ownedEnd 的 type 那一端画开口箭头，聚合时整体端画菱形，
         * 一条记录定齐两端（这种关联不再走 mdAggAt，避免两套翻转互相打架） */
        const sKey = (String((sem && (sem.metaClass || sem.kind)) || (el && (el.metaClass || el.kind)) || "") + " " + String(v.kind || "")).toLowerCase();
        const nav = (/association|link/.test(sKey) && !es.marker && !es.midArrow) ? mdNavAt(src, dst) : null;
        if (nav) {
            es.marker = "mdArrowOpen";
            if (String(nav.part) === String(src)) {
                pts = pts.slice().reverse();
                const t = endA; endA = endB; endB = t;
            }
            if (nav.kind === "composite" || nav.kind === "shared") es.tail = nav.kind === "composite" ? "mdDiamondFill" : "mdDiamondOpen";
        }
        /* 菱形归整体那一端、泛化三角归父类那一端；端点在起始侧就翻点序，保证只挂一个标记 */
        const ag = es.marker ? null : mdAggAt(src, dst);
        if (ag) {
            es.tail = ag.kind === "composite" ? "mdDiamondFill" : "mdDiamondOpen";
            if (ag.at === "end") { pts = pts.slice().reverse(); const t = endA; endA = endB; endB = t; }
        } else if (es.tri && mdGenAt(src, dst) === "start") {
            pts = pts.slice().reverse();
            const t = endA; endA = endB; endB = t;
        }
        const label = (v.label && String(v.label).trim()) ? String(v.label)
            : ((el && el.name) || (sem && sem.name) || "");
        return {
            v: v, pts: pts, label: mdEdgeLabel(label, endA, endB), ends: [endA, endB],
            stereo: mdEdgeStereo(sem, el, v),
            preserveRoute: true,
            isStateTransition: stateTransitionKind(sem, el, v),
            sourceBox: picked.source,
            targetBox: picked.target,
            es: es
        };
    }
    /* 「A→B」式的连线名不画。这类产品里连线名大量就是「源名 + 箭头词 + 目标名」，
     * 它只是把连线两端的图形名重复一遍，看图时端点在哪本来就一目了然，标出来纯属噪声。
     *
     * 分隔符实测有三种（基线模型 123 条关系名，100% 都是两端名字的拼接）：
     *   「到」87 条（如「现役稳定运行到能力评估」）、「至」22 条、「 -> 」14 条。
     * 所以这里不能只认「到」，否则「A -> B」「A 至 B」会漏掉；也不能只按含箭头就隐藏，
     * 「完成任务到锁定」这类自带语义的名字会被误吞。
     *
     * 判据：**按分隔符切成两段，两段正好等于两端图形名（正序或反序）才隐藏**。
     * 比对前统一去掉空白 —— 模型作者手输「乙 到 丙」会多空格，不去掉就漏判。 */
    const MD_EDGE_SEP = /\s*(?:到|至|-->|->|—>|―>|=>|→|➡)\s*/;
    function mdEdgeLabel(label, endA, endB) {
        const t = String(label == null ? "" : label).trim();
        if (!t || !MD_EDGE_SEP.test(t)) return label;
        const squash = s => String(s == null ? "" : s).replace(/\s+/g, "");
        /* 用未 squash 的原文切分，才能保留两端名字里本来的空格 */
        const parts = t.split(MD_EDGE_SEP);
        if (parts.length !== 2) return label;
        const nm = id => squash((refOf(id) || {}).name);
        const a = nm(endA), b = nm(endB);
        const l = squash(parts[0]), r = squash(parts[1]);
        if (a && b && ((l === a && r === b) || (l === b && r === a))) return "";
        return label;
    }
    /*
     * 交叉跳线：后画的线在交点处拱一个半圆越过先画的线，和 MagicDraw 的 line jump 一致。
     * 只跳关系线（不跳图形），且只对“已经画出来的”那几条做判断，避免同一交点两边都拱。
     */
    const MD_JUMP_R = 4.5;
    function jumpSweep(ux, uy) {
        const n1x = uy, n1y = -ux;
        const useN1 = n1y !== 0 ? n1y < 0 : n1x > 0;
        return useN1 ? 1 : 0;
    }
    function segHit(a, b, c, d) {
        const rx = b.x - a.x, ry = b.y - a.y, sx = d.x - c.x, sy = d.y - c.y;
        const den = rx * sy - ry * sx;
        if (Math.abs(den) < 1e-9) return null;
        const t = ((c.x - a.x) * sy - (c.y - a.y) * sx) / den;
        const u = ((c.x - a.x) * ry - (c.y - a.y) * rx) / den;
        if (t <= 0 || t >= 1 || u <= 0 || u >= 1) return null;
        return { x: a.x + t * rx, y: a.y + t * ry, t: t, u: u };
    }
    /** 线段是否穿过矩形：文字落位时用来判断这个位置会不会压到线 */
    function segHitsRect(s, x, y, w, h) {
        const inR = v => v.x >= x && v.x <= x + w && v.y >= y && v.y <= y + h;
        if (inR(s.a) || inR(s.b)) return true;
        const c = [{ x: x, y: y }, { x: x + w, y: y }, { x: x + w, y: y + h }, { x: x, y: y + h }];
        for (let i = 0; i < 4; i++) { if (segHit(s.a, s.b, c[i], c[(i + 1) % 4])) return true; }
        return false;
    }
    /** 线段到矩形的净空隙（不相交时 ≥0；相交返回 -1）。
     *  端口标签"骑"在宿主框的边框上时字和线只差 1 px —— 不算压线，但看着就是糊在一起，
     *  所以落位要按净空隙扣分，而不是只判"穿没穿过"。 */
    function segGap(s, x, y, w, h) {
        if (segHitsRect(s, x, y, w, h)) return -1;
        const bx = Math.min(s.a.x, s.b.x), by = Math.min(s.a.y, s.b.y);
        const bw = Math.abs(s.a.x - s.b.x), bh = Math.abs(s.a.y - s.b.y);
        /* 轴对齐的框边/正交折线用外接框算就是精确的；斜线时会略微偏保守，可接受 */
        return boxGap({ x: x, y: y, w: w, h: h }, { x: bx, y: by, w: Math.max(bw, 0.5), h: Math.max(bh, 0.5) });
    }
    function planJumps(eps) {
        // Native Tree branches stay straight; ordinary paths bridge over the shared tree.
        const sourceTree = p => p.tree && !p.v.waypoints;
        eps = eps.filter(sourceTree).concat(eps.filter(p => !sourceTree(p)));
        const grid = new Map(), cell = 64;
        const key = (x,y) => Math.floor(x/cell)+","+Math.floor(y/cell);
        const insert = sg => {
            for(let x=Math.floor(Math.min(sg.a.x,sg.b.x)/cell);x<=Math.floor(Math.max(sg.a.x,sg.b.x)/cell);x++)
                for(let y=Math.floor(Math.min(sg.a.y,sg.b.y)/cell);y<=Math.floor(Math.max(sg.a.y,sg.b.y)/cell);y++){
                    const k=key(x*cell,y*cell);let a=grid.get(k);if(!a)grid.set(k,a=[]);a.push(sg);
                }
        };
        const near = sg => {
            const seen=new Set(),out=[];
            for(let x=Math.floor(Math.min(sg.a.x,sg.b.x)/cell);x<=Math.floor(Math.max(sg.a.x,sg.b.x)/cell);x++)
                for(let y=Math.floor(Math.min(sg.a.y,sg.b.y)/cell);y<=Math.floor(Math.max(sg.a.y,sg.b.y)/cell);y++)
                    for(const q of grid.get(key(x*cell,y*cell))||[])if(!seen.has(q)){seen.add(q);out.push(q);}
            return out;
        };
        eps.forEach(p => {
            const pts = p.pts, segs = [];
            let total = 0;
            for (let i = 0; i + 1 < pts.length; i++) {
                const a = pts[i], b = pts[i + 1];
                const len = Math.hypot(b.x - a.x, b.y - a.y);
                segs.push({ a: a, b: b, len: len, off: total });
                total += len;
            }
            const js = [];
            segs.forEach((sg, si) => {
                if (sg.len <= 0) return;
                near(sg).forEach(od => {
                    /* 相邻段共端点不是交叉。浮点舍入若把 t/u 算进开区间，
                     * 旧逻辑会在普通拐角上画一个没有跨越任何线的拱桥。 */
                    /* 同一条折线的非相邻段也不能互相“架桥”。自折返、回环或
                       清理前的重复路径不是两条关系相交，不能显示拱桥。 */
                    if (od.edge === p) return;
                    if ((p.channelSpread || od.edge.channelSpread) &&
                        (sg.len < 48 || od.len < 48)) return;
                    if (sg.len < 2 * MD_JUMP_R + 2 || od.len < 2 * MD_JUMP_R + 2) return;
                    const hit = segHit(sg.a, sg.b, od.a, od.b);
                    if (!hit) return;
                    const at = hit.t * sg.len;
                    const otherAt = hit.u * od.len;
                    /* 端点相接和 T 形汇入都不是“跨越”，不应制造视觉噪声。 */
                    if (at <= MD_JUMP_R + 1 || sg.len - at <= MD_JUMP_R + 1 ||
                        otherAt <= 0.5 || od.len - otherAt <= 0.5) return;
                    const cross = Math.abs((sg.b.x - sg.a.x) * (od.b.y - od.a.y) -
                        (sg.b.y - sg.a.y) * (od.b.x - od.a.x)) / (sg.len * od.len);
                    if (cross < 0.15) return;
                    /* 多线共点只画一个等价交点，不能叠着画一串拱桥。 */
                    if (js.some(j => Math.hypot(j.x - hit.x, j.y - hit.y) < 0.5)) return;
                    js.push({ si: si, at: at, x: hit.x, y: hit.y });
                });
            });
            p.jumps = js.filter(j => {
                const sg = segs[j.si], abs = sg.off + j.at;
                return abs > MD_JUMP_R + 1 && total - abs > MD_JUMP_R + 1;
            }).sort((m, n) => (m.si - n.si) || (m.at - n.at));
            segs.forEach((sg, si) => {
                if (sg.len > 0) insert({ a: sg.a, b: sg.b, len: sg.len, edge: p, si: si });
            });
        });
    }
    // 完成所有改线后统一清理并计算交点，避免拱桥引用已经失效的段号。
    function finalizeEdgePaths(eps) {
        eps.forEach(p => { if (!p.preserveRoute) dropSpikes(p.pts); });
        planJumps(eps);
    }
    /* 仅给需要正交路由的边补直角：按两端附着方向选择折点和空白带。
     * 原始结构关系直线及顺序图时间几何在调用前已排除。 */
    function orthSideOf(boxes, x, y) {
        for (const b of boxes) {
            if (Math.abs(x - b.x) <= 1.5 && y >= b.y - 1 && y <= b.y + b.h + 1) return "left";
            if (Math.abs(x - b.x - b.w) <= 1.5 && y >= b.y - 1 && y <= b.y + b.h + 1) return "right";
            if (Math.abs(y - b.y) <= 1.5 && x >= b.x - 1 && x <= b.x + b.w + 1) return "top";
            if (Math.abs(y - b.y - b.h) <= 1.5 && x >= b.x - 1 && x <= b.x + b.w + 1) return "bottom";
        }
        return "";
    }
    function orthOK(pts, boxes) {
        for (let i = 0; i + 1 < pts.length; i++) { if (ovCrossesBox(pts[i], pts[i + 1], boxes)) return false; }
        return true;
    }
    function orthBend(a, b, boxes, out) {
        const ho = s => s === "left" || s === "right";
        const sa = orthSideOf(boxes, a.x, a.y), sb = orthSideOf(boxes, b.x, b.y);
        const midX = (a.x + b.x) / 2, midY = (a.y + b.y) / 2;
        const xs = [midX].concat(ovBands(boxes, false, midX));
        const ys = [midY].concat(ovBands(boxes, true, midY));
        const cands = [];
        const L = (p, q) => [{ x: p, y: q }];
        if (sa && sb && ho(sa) !== ho(sb)) cands.push(ho(sa) ? L(b.x, a.y) : L(a.x, b.y));
        else if (sa && sb && ho(sa) && ho(sb)) xs.forEach(x => cands.push([{ x: x, y: a.y }, { x: x, y: b.y }]));
        else if (sa && sb && !ho(sa) && !ho(sb)) ys.forEach(y => cands.push([{ x: a.x, y: y }, { x: b.x, y: y }]));
        else { cands.push(L(b.x, a.y)); cands.push(L(a.x, b.y)); }
        if (cands.length < 3) { cands.push(L(b.x, a.y)); cands.push(L(a.x, b.y)); }
        for (const c of cands) { if (orthOK([a].concat(c).concat([b]), boxes)) { c.forEach(p => out.push(p)); return; } }
        cands[0].forEach(p => out.push(p));
    }
    function orthogonalize(eps, boxes) {
        eps.forEach(p => {
            if (p.pts.length < 2) return;
            let diag = false;
            for (let i = 0; i + 1 < p.pts.length; i++) {
                if (p.pts[i].x !== p.pts[i + 1].x && p.pts[i].y !== p.pts[i + 1].y) diag = true;
            }
            if (!diag) return;
            const out = [p.pts[0]];
            for (let i = 0; i + 1 < p.pts.length; i++) {
                const a = out[out.length - 1], b = p.pts[i + 1];
                if (a.x !== b.x && a.y !== b.y) orthBend(a, b, boxes, out);
                if (b.x !== out[out.length - 1].x || b.y !== out[out.length - 1].y) out.push(b);
            }
            p.pts = out;
            p.orthogonalized = true;
        });
    }
    /*
     * 悬空端点归位。有少数连线在解析数据里只存了贴着某一端的那一小截（MagicDraw 显示时自己
     * 把线补到另一端图形上），照点序画就留下一个悬在半空的箭头，看着就是「箭头没指到元素」。
     * 通用规则：端点附近一个图形都没有、而它对应的语义元素在这张图上有图形，就把这一端补到该
     * 图形靠端点那一侧的边上；补出来仍走直角、不穿别的图形、不跑出画布，否则保持原样。
     */
    function attachFloatingEnds(eps, nodeBoxes) {
        const boxes = [];
        nodeBoxes.forEach(b => { if (b && b.w > 8 && b.h > 8) boxes.push(b); });
        if (!boxes.length) return;
        const gapTo = p => {
            let g = 1e9;
            boxes.forEach(b => {
                const dx = Math.max(b.x - p.x, 0, p.x - b.x - b.w), dy = Math.max(b.y - p.y, 0, p.y - b.y - b.h);
                g = Math.min(g, Math.hypot(dx, dy));
            });
            return g;
        };
        eps.forEach(p => {
            const ends = p.ends || [];
            /* 先补尾端、再补首端：补尾是往追加长数组，补首是在前面插入。若先补首端，
             * 「尾端下标」就变成中间点了，会在路径中间多接一条悬空小尾巴（元模型图上实测到斜线）。 */
            [{ i: p.pts.length - 1, e: ends[1] }, { i: 0, e: ends[0] }].forEach(side => {
                if (side.i < 0) return;
                const pt = p.pts[side.i];
                const eid = String(side.e == null ? "" : side.e);
                const candidates = Array.from(nodeBoxes.values()).filter(b => String(b.meid) === eid);
                const distance = b => Math.hypot(Math.max(b.x - pt.x, 0, pt.x - b.x - b.w), Math.max(b.y - pt.y, 0, pt.y - b.y - b.h));
                const box = pt ? candidates.sort((a, b) => distance(a) - distance(b))[0] : null;
                if (!box || !pt || gapTo(pt) <= 6) return;
                const q = { x: Math.max(box.x, Math.min(pt.x, box.x + box.w)), y: Math.max(box.y, Math.min(pt.y, box.y + box.h)) };
                if (Math.abs(q.x - pt.x) < 0.5 && Math.abs(q.y - pt.y) < 0.5) return;
                const mid = [];
                orthBend(pt, q, boxes, mid);
                const ded = [];
                mid.forEach(mm => { const t2 = ded[ded.length - 1]; if (!t2 || Math.abs(t2.x - mm.x) > 0.01 || Math.abs(t2.y - mm.y) > 0.01) ded.push(mm); });
                while (ded.length && Math.abs(ded[ded.length - 1].x - q.x) < 0.01 && Math.abs(ded[ded.length - 1].y - q.y) < 0.01) ded.pop();
                const np = side.i === 0 ? [q].concat(ded.slice().reverse()).concat(p.pts) : p.pts.concat(ded).concat([q]);
                if (np.length < 2) return;
                const t = np[np.length - 1], h0 = np[0];
                const edge = side.i === 0 ? h0 : t, join = side.i === 0 ? np[1] : np[np.length - 2];
                if (Math.hypot(edge.x - join.x, edge.y - join.y) < 6) return;
                if (!orthOK(np, boxes)) return;
                if (MD_BOX && np.some(r => r.x < MD_BOX.x + 2 || r.y < MD_BOX.y + 2 ||
                    r.x > MD_BOX.x + MD_BOX.w - 2 || r.y > MD_BOX.y + MD_BOX.h - 2)) return;
                p.pts = np;
                p.reattached = true;
            });
        });
    }
    /*
     * 贴边接入段修正。avoidBlocks 绕行后，接入端点的那一段可能与端点图形的某条边共线——
     * 终点落在框边上、前一个点又在同一条边的延长线上，整段线贴着框边走，一半线宽被图形
     * 盖住，看着就是「线被模块挡住」（端点豁免让这种走法在避让里是合法的）。规则：末段/
     * 首段与端点框的边共线且沿边走的长度超过阈值时，把端点改附到框「朝向来向」那条边的
     * 中点，路径补成直角；补完仍须正交、不穿图形、端点不与别的线相碰、不出画布，否则保持原样。
     */
    function fixEdgeHugging(eps, nodeBoxes) {
        const boxes = [];
        if (nodeBoxes && typeof nodeBoxes.forEach === "function") {
            nodeBoxes.forEach(b => { if (b && b.w > 8 && b.h > 8) boxes.push(b); });
        }
        if (!boxes.length) return;
        const near = (v, w) => Math.abs(v - w) <= 2;
        /* 端点恰好落在某个框的边上时返回该框 */
        const boxAtEdge = pt => boxes.find(b =>
            ((near(pt.x, b.x) || near(pt.x, b.x + b.w)) && pt.y >= b.y - 1 && pt.y <= b.y + b.h + 1) ||
            ((near(pt.y, b.y) || near(pt.y, b.y + b.h)) && pt.x >= b.x - 1 && pt.x <= b.x + b.w + 1)) || null;
        eps.forEach(p => {
            if (!p.pts || p.pts.length < 2) return;
            const endIds = (p.ends || []).map(String);
            /* 先修首段、再修末段：修完的端点位置参与了 ovAttachFree 判定。
             * pts 每轮重取——前一轮修复可能已经换掉 p.pts 的数组引用。 */
            [{ ei: 0, ji: 1, isEnd: false },
             { ei: -1, ji: -2, isEnd: true }].forEach(side => {
                const pts = p.pts;
                const b = pts[side.ei < 0 ? pts.length + side.ei : side.ei], a = pts[side.ji < 0 ? pts.length + side.ji : side.ji];
                if (b == null || a == null) return;
                if (Math.abs(a.x - b.x) > 0.01 && Math.abs(a.y - b.y) > 0.01) return;
                const box = boxAtEdge(b);
                if (!box || !endIds.includes(String(box.meid || ""))) return;
                let sideName = "";
                if (Math.abs(a.x - b.x) <= 0.01) {
                    /* 垂直段贴着框左/右边缘走：来向在框上/下外侧时才贴边 */
                    if ((near(b.x, box.x) || near(b.x, box.x + box.w)) &&
                        Math.abs(a.y - b.y) >= 8 &&
                        (a.y < box.y - 1 || a.y > box.y + box.h + 1))
                        sideName = a.y < box.y ? "top" : "bottom";
                } else {
                    /* 水平段贴着框上/下边缘走：来向在框左/右外侧时才贴边 */
                    if ((near(b.y, box.y) || near(b.y, box.y + box.h)) &&
                        Math.abs(a.x - b.x) >= 8 &&
                        (a.x < box.x - 1 || a.x > box.x + box.w + 1))
                        sideName = a.x < box.x ? "left" : "right";
                }
                if (!sideName) return;
                /* 改附点从「朝向来向那条边的中点」起步；中点被别的连线端点占着或拐不出
                 * 干净路径时，沿边错开重试（MagicDraw 对同一边多点接入也是这么错开的）。 */
                const q0 = ovSide(box, sideName);
                const vertSide = sideName === "left" || sideName === "right";
                const lo = vertSide ? box.y + 10 : box.x + 10;
                const hi = vertSide ? box.y + box.h - 10 : box.x + box.w - 10;
                for (const off of [0, 16, -16, 30, -30, 44, -44]) {
                    const q = { x: q0.x, y: q0.y };
                    if (vertSide) q.y = Math.max(lo, Math.min(hi, q0.y + off));
                    else q.x = Math.max(lo, Math.min(hi, q0.x + off));
                    if (Math.abs(q.x - b.x) <= 0.01 && Math.abs(q.y - b.y) <= 0.01) continue;
                    if (!ovAttachFree(eps, eps.indexOf(p), q)) continue;
                    let np;
                    if (side.isEnd) {
                        /* 末段：… → a → (拐) → q。a 在延长线上，q 是新端点。 */
                        const mid = [];
                        orthBend(a, q, boxes, mid);
                        if (!mid.length) mid.push({ x: q.x, y: a.y });
                        const ded = [];
                        [a].concat(mid).concat([q]).forEach(mm => {
                            const t2 = ded[ded.length - 1];
                            if (!t2 || Math.abs(t2.x - mm.x) > 0.01 || Math.abs(t2.y - mm.y) > 0.01) ded.push(mm);
                        });
                        np = pts.slice(0, side.ji).concat(ded);
                    } else {
                        /* 首段：q → (拐) → a → …。原锚点 b 被换成 q，去向点 a 保留。 */
                        const mid = [];
                        orthBend(q, a, boxes, mid);
                        if (!mid.length) mid.push({ x: a.x, y: q.y });
                        const ded = [];
                        [q].concat(mid).forEach(mm => {
                            const t2 = ded[ded.length - 1];
                            if (!t2 || Math.abs(t2.x - mm.x) > 0.01 || Math.abs(t2.y - mm.y) > 0.01) ded.push(mm);
                        });
                        np = ded.concat(pts.slice(side.ji));
                    }
                    if (np.length < 2) continue;
                    let bad = false;
                    for (let i = 0; i + 1 < np.length && !bad; i++) {
                        if (Math.abs(np[i].x - np[i + 1].x) > 0.01 && Math.abs(np[i].y - np[i + 1].y) > 0.01) bad = true;
                        else if (ovCrossesBox(np[i], np[i + 1], boxes)) bad = true;
                    }
                    if (!bad) {
                        /* 新接入段不得再与任何框边共线，否则等于白修（走向与边一致才算共线） */
                        const li = side.isEnd ? np.length - 1 : 0, lp = np[li], lq = np[side.isEnd ? np.length - 2 : 1];
                        const lx0 = Math.min(lp.x, lq.x), lx1 = Math.max(lp.x, lq.x);
                        const ly0 = Math.min(lp.y, lq.y), ly1 = Math.max(lp.y, lq.y);
                        const vseg = Math.abs(lp.x - lq.x) <= 0.01, hseg = Math.abs(lp.y - lq.y) <= 0.01;
                        for (const bb of boxes) {
                            const onV = near(lp.x, bb.x) || near(lp.x, bb.x + bb.w);
                            const onH = near(lp.y, bb.y) || near(lp.y, bb.y + bb.h);
                            if (onV && vseg && ly1 > bb.y + 8 && ly0 < bb.y + bb.h - 8) bad = true;
                            else if (onH && hseg && lx1 > bb.x + 8 && lx0 < bb.x + bb.w - 8) bad = true;
                            if (bad) break;
                        }
                    }
                    if (!bad && MD_BOX && np.some(r => r.x < MD_BOX.x + 2 || r.y < MD_BOX.y + 2 ||
                        r.x > MD_BOX.x + MD_BOX.w - 2 || r.y > MD_BOX.y + MD_BOX.h - 2)) bad = true;
                    if (bad) continue;
                    p.pts = np;
                    p.unhugged = true;
                    break;
                }
            });
        });
    }
    /*
     * 共线重叠消解。模型自己的视图几何里就有两条关系线走同一条直线的情况（MagicDraw 靠图形填色
     * 把穿越段遮成断口），连线一画到上层就变成「一条线、两头箭头」。规则：较长的那条整体让到最近
     * 的空白带（图形行/列间隙的中线），并按 MagicDraw 的默认附着方式贴到目标图形朝向该空白带那条
     * 边的中点；找不到既不穿图形又不重叠的走法就保持原样。
     */
    const MD_OV_MIN = 8;
    function ovSegs(p) {
        const out = [];
        for (let i = 0; i + 1 < p.pts.length; i++) {
            const a = p.pts[i], b = p.pts[i + 1];
            if (a.x !== b.x && a.y !== b.y) continue;
            const h = a.y === b.y;
            const lo = h ? Math.min(a.x, b.x) : Math.min(a.y, b.y);
            const hi = h ? Math.max(a.x, b.x) : Math.max(a.y, b.y);
            if (hi - lo <= 0) continue;
            out.push({ i: i, h: h, k: h ? a.y : a.x, lo: lo, hi: hi });
        }
        return out;
    }
    function ovLen(p) {
        let t = 0;
        for (let i = 0; i + 1 < p.pts.length; i++) t += Math.hypot(p.pts[i + 1].x - p.pts[i].x, p.pts[i + 1].y - p.pts[i].y);
        return t;
    }
    function ovClash(x, y) {
        return x.h === y.h && Math.abs(x.k - y.k) < 0.5 &&
            Math.min(x.hi, y.hi) - Math.max(x.lo, y.lo) > MD_OV_MIN;
    }
    function firstOverlap(eps) {
        const segs = eps.map(p => ovSegs(p));
        for (let i = 0; i < eps.length; i++) {
            for (let j = i + 1; j < eps.length; j++) {
                for (const A of segs[i]) {
                    for (const B of segs[j]) {
                        if (ovClash(A, B)) return { i: i, j: j, a: A, b: B };
                    }
                }
            }
        }
        return null;
    }
    /** 空白带中线：图形在某一方向上投影区间的补集，离原走线近的排前面 */
    function ovBands(boxes, horiz, at) {
        const iv = boxes.map(b => (horiz ? [b.y, b.y + b.h] : [b.x, b.x + b.w])).sort((m, n) => m[0] - n[0]);
        const merged = [];
        iv.forEach(r => {
            const last = merged[merged.length - 1];
            if (last && r[0] <= last[1] + 2) last[1] = Math.max(last[1], r[1]); else merged.push([r[0], r[1]]);
        });
        const from = (MD_BOX ? (horiz ? MD_BOX.y : MD_BOX.x) : (merged[0] ? merged[0][0] - 60 : 0)) + 6;
        const to = (MD_BOX ? (horiz ? MD_BOX.y + MD_BOX.h : MD_BOX.x + MD_BOX.w) : (merged.length ? merged[merged.length - 1][1] + 60 : 0)) - 6;
        const out = [];
        let cur = from;
        merged.forEach(r => {
            if (r[0] - cur >= 12) out.push((cur + r[0]) / 2);
            cur = Math.max(cur, r[1] + 2);
        });
        if (to - cur >= 12) out.push((cur + to) / 2);
        return out.sort((m, n) => Math.abs(m - at) - Math.abs(n - at));
    }
    function overlapScore(eps) {
        let score = 0;
        const segs = eps.map(p => ovSegs(p));
        const groups=new Map();
        segs.forEach((list,ei)=>list.forEach(s=>{const k=(s.h?"h":"v")+":"+Math.round(s.k*2)/2;let g=groups.get(k);if(!g)groups.set(k,g=[]);g.push({...s,ei});}));
        groups.forEach(g=>{g.sort((a,b)=>a.lo-b.lo||a.hi-b.hi);for(let i=0;i<g.length;i++)for(let j=i+1;j<g.length&&g[j].lo<g[i].hi;j++){
            const a=g[i],b=g[j];if(a.ei===b.ei&&Math.abs(a.i-b.i)<=1)continue;
            score+=Math.min(a.hi,b.hi)-Math.max(a.lo,b.lo);
        }});
        return score;
    }
    /** 线段内部（两端各缩 3px）是否穿过某个图形 */
    function ovCrossesBox(a, b, boxes) {
        const L = Math.hypot(b.x - a.x, b.y - a.y);
        if (L <= 6) return false;
        const t = 3 / L;
        const ax = a.x + (b.x - a.x) * t, ay = a.y + (b.y - a.y) * t;
        const bx = b.x - (b.x - a.x) * t, by = b.y - (b.y - a.y) * t;
        const x0 = Math.min(ax, bx), x1 = Math.max(ax, bx), y0 = Math.min(ay, by), y1 = Math.max(ay, by);
        return boxes.some(bb => x1 > bb.x + 1.5 && x0 < bb.x + bb.w - 1.5 && y1 > bb.y + 1.5 && y0 < bb.y + bb.h - 1.5);
    }
    function ovBoxAt(boxes, x, y) {
        const on = v => v >= -1 && v <= 1;
        return boxes.find(b => {
            if (x < b.x - 1 || x > b.x + b.w + 1 || y < b.y - 1 || y > b.y + b.h + 1) return false;
            return on(x - b.x) || on(x - b.x - b.w) || on(y - b.y) || on(y - b.y - b.h);
        }) || null;
    }
    function ovSide(box, side) {
        return side === "top" ? { x: box.x + box.w / 2, y: box.y }
            : side === "bottom" ? { x: box.x + box.w / 2, y: box.y + box.h }
                : side === "left" ? { x: box.x, y: box.y + box.h / 2 }
                    : { x: box.x + box.w, y: box.y + box.h / 2 };
    }
    function ovAttachFree(eps, idx, pt) {
        for (let j = 0; j < eps.length; j++) {
            if (j === idx) continue;
            const q = eps[j].pts;
            if (!q.length) continue;
            const ends = [q[0], q[q.length - 1]];
            for (const e of ends) { if (Math.hypot(e.x - pt.x, e.y - pt.y) < 4) return false; }
        }
        return true;
    }
    function ovReroute(eps, idx, seg, boxes) {
        const p = eps[idx], pts = p.pts, last = pts.length - 1;
        const h = seg.h;
            const lockedSpread = p.channelSpread;
        const before = overlapScore(eps);
        /* 沿同一轴连续的多个段是一条逻辑通道。汇入线常把它拆成
         * 316,253→316,345→316,363 这样的两段，只移动其中一段会
         * 留下斜接，移动全部相邻同轴段才能保留直角汇流。 */
        let from = seg.i, to = seg.i;
        const axis = (a, b) => h ? Math.abs(a.y - b.y) < 0.01 && Math.abs(a.y - seg.k) < 0.01
            : Math.abs(a.x - b.x) < 0.01 && Math.abs(a.x - seg.k) < 0.01;
        while (from > 0 && axis(pts[from - 1], pts[from])) from--;
        while (to + 2 < pts.length && axis(pts[to + 1], pts[to + 2])) to++;
        const mergeRun = from !== to;
        /* 空白带中线只是候选之一。两条线已经占据同一个中线时，继续只试
         * “空白带”必然无解；在原通道两侧按固定线距再开平行通道。 */
        const lanes = ovBands(boxes, h, seg.k);
        for (let d = 12; d <= 48; d += 12) lanes.push(seg.k - d, seg.k + d);
        const seen = new Set();
        const ordered = lanes.filter(c => {
            const key = Math.round(c * 100) / 100;
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        }).sort((a, b) => Math.abs(a - seg.k) - Math.abs(b - seg.k));
        for (const c of ordered) {
            if (Math.abs(c - seg.k) < 0.5) continue;
            let np = null;
            if (mergeRun) {
                np = pts.slice(0, from + 1).concat([
                    h ? { x: pts[from].x, y: c } : { x: c, y: pts[from].y },
                    h ? { x: pts[to + 1].x, y: c } : { x: c, y: pts[to + 1].y }
                ]).concat(pts.slice(to + 1));
            } else if (seg.i === last - 1) {
                if (lockedSpread) continue;
                const box = ovBoxAt(boxes, pts[last].x, pts[last].y);
                if (!box) continue;
                const side = h ? (c < pts[last].y ? "top" : "bottom") : (c < pts[last].x ? "left" : "right");
                const a1 = ovSide(box, side);
                if (!ovAttachFree(eps, idx, a1)) continue;
                /* 保留被移动线段的起点；它前面可能有同轴冗余点，
                 * 漏掉会让接入新通道的那一段变成斜线。 */
                np = pts.slice(0, seg.i + 1).concat([
                    h ? { x: pts[seg.i].x, y: c } : { x: c, y: pts[seg.i].y },
                    h ? { x: a1.x, y: c } : { x: c, y: a1.y }, a1]);
            } else if (seg.i === 0) {
                if (lockedSpread) continue;
                const box = ovBoxAt(boxes, pts[0].x, pts[0].y);
                if (!box) continue;
                const side = h ? (c < pts[0].y ? "top" : "bottom") : (c < pts[0].x ? "left" : "right");
                const a0 = ovSide(box, side);
                if (!ovAttachFree(eps, idx, a0)) continue;
                /* 与末段分支对称：先从新附着点垂直/水平走到空白带 c，再沿 c 走到 pts[1] 的投影。
                 * 少了「先走到 c」这一步，a0 与投影点之间就是一条斜线段（状态机图上实测能画出来）。 */
                np = [a0,
                    h ? { x: a0.x, y: c } : { x: c, y: a0.y },
                    h ? { x: pts[1].x, y: c } : { x: c, y: pts[1].y }].concat(pts.slice(2));
            } else {
                /* 保留被移动线段的起点；它前面可能有同轴冗余点，
                 * 漏掉会让接入新通道的那一段变成斜线。 */
                np = pts.slice(0, seg.i + 1).concat([
                    h ? { x: pts[seg.i].x, y: c } : { x: c, y: pts[seg.i].y },
                    h ? { x: pts[seg.i + 1].x, y: c } : { x: c, y: pts[seg.i + 1].y }]).concat(pts.slice(seg.i + 2));
            }
            for (let i = 0; i + 1 < np.length; i++) {
                if (ovCrossesBox(np[i], np[i + 1], boxes)) { np = null; break; }
                /* 绕行结果也必须是直角走线：出现斜线段就换下一个空白带 */
                if (Math.abs(np[i].x - np[i + 1].x) > 0.01 && Math.abs(np[i].y - np[i + 1].y) > 0.01) { np = null; break; }
            }
            if (!np) continue;
            if (p.channelSpread && (np[0].x !== pts[0].x || np[0].y !== pts[0].y ||
                np[np.length - 1].x !== pts[pts.length - 1].x || np[np.length - 1].y !== pts[pts.length - 1].y)) continue;
            if (MD_BOX && np.some(q => q.x < MD_BOX.x + 2 || q.y < MD_BOX.y + 2 ||
                q.x > MD_BOX.x + MD_BOX.w - 2 || q.y > MD_BOX.y + MD_BOX.h - 2)) continue;
            /* 折线也可能与自己折回重合。清理冗余点后，连自身非相邻段
             * 也一起检查，避免把一种重合换成另一种重合。 */
            dropSpikes(np);
            if (np.length < 2) continue;
            /* 尚未处理的其它共享段可以暂时保留，但本次移线必须让全图
             * 共线重合总长度严格下降，不能把冲突换一个位置就算成功。 */
            p.pts = np;
            const after = overlapScore(eps);
            if (after >= before - 0.01) { p.pts = pts; continue; }
            p.pts = np;
            p.detoured = true;
            return true;
        }
        return false;
    }
    /*
     * 连线穿块避让。orthogonalize 把对角线补成直角后，中间段可能正好穿过非端点的图形。
     * 检测每条边的每个线段是否穿过某个「不是自己两端」的图形；找到就沿该图形的上/下或左/右
     * 空白带绕过去。只处理正交线段（斜线已由 orthogonalize 消除），且绕行结果仍须全部正交、
     * 不穿其他图形、不出画布，否则保持原样。
     */
    function avoidBlocks(eps, nodeBoxes) {
        const boxes = [];
        if (nodeBoxes && typeof nodeBoxes.forEach === "function") {
            nodeBoxes.forEach(b => { if (b && b.w > 8 && b.h > 8) boxes.push(b); });
        }
        if (!boxes.length) return;
        const segCrossesBox = (a, b, box) => {
            const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x);
            const y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
            return x1 > box.x + 2 && x0 < box.x + box.w - 2 &&
                   y1 > box.y + 2 && y0 < box.y + box.h - 2;
        };
        const ptInBox = (p, box) => p.x >= box.x - 1 && p.x <= box.x + box.w + 1 &&
                                     p.y >= box.y - 1 && p.y <= box.y + box.h + 1;
        const pathClear = (testPts, endIds) => {
            for (let j = 0; j + 1 < testPts.length; j++) {
                if (Math.abs(testPts[j].x - testPts[j+1].x) > 0.5 && Math.abs(testPts[j].y - testPts[j+1].y) > 0.5) return false;
                for (const box of boxes) {
                    if (endIds.includes(String(box.meid || "")) && (ptInBox(testPts[j], box) || ptInBox(testPts[j+1], box))) continue;
                    if (segCrossesBox(testPts[j], testPts[j+1], box)) return false;
                }
            }
            if (MD_BOX) {
                for (const q of testPts) {
                    if (q.x < MD_BOX.x + 2 || q.y < MD_BOX.y + 2 ||
                        q.x > MD_BOX.x + MD_BOX.w - 2 || q.y > MD_BOX.y + MD_BOX.h - 2) return false;
                }
            }
            return true;
        };
        /* Find all crossing segments in a path, returning [{i, box}] */
        const findCrossings = (pts, endIds) => {
            const hits = [];
            for (let i = 0; i + 1 < pts.length; i++) {
                const a = pts[i], b = pts[i + 1];
                if (Math.abs(a.x - b.x) > 0.5 && Math.abs(a.y - b.y) > 0.5) continue;
                for (const box of boxes) {
                    if (endIds.includes(String(box.meid || "")) && (ptInBox(a, box) || ptInBox(b, box))) continue;
                    if (segCrossesBox(a, b, box)) { hits.push({ i, box }); break; }
                }
            }
            return hits;
        };
        eps.forEach(p => {
            const pts = p.pts;
            if (pts.length < 3) return;
            const endIds = (p.ends || []).map(String);
            let changed = true;
            for (let pass = 0; pass < 8 && changed; pass++) {
                changed = false;
                const crossings = findCrossings(pts, endIds);
                if (!crossings.length) break;
                const { i, box: blocker } = crossings[0];
                const a = pts[i], b = pts[i + 1];
                const horiz = Math.abs(a.y - b.y) < 0.5;
                /* Strategy 1: simple detour — shift crossing segment to a gap band */
                const bands = horiz
                    ? ovBands(boxes, true, a.y).filter(c => Math.abs(c - a.y) > 4)
                    : ovBands(boxes, false, a.x).filter(c => Math.abs(c - a.x) > 4);
                let found = false;
                for (const c of bands) {
                    let np;
                    if (horiz) {
                        np = pts.slice(0, i).concat([
                            { x: a.x, y: a.y }, { x: a.x, y: c },
                            { x: b.x, y: c }, { x: b.x, y: b.y }
                        ]).concat(pts.slice(i + 2));
                    } else {
                        np = pts.slice(0, i).concat([
                            { x: a.x, y: a.y }, { x: c, y: a.y },
                            { x: c, y: b.y }, { x: b.x, y: b.y }
                        ]).concat(pts.slice(i + 2));
                    }
                    if (pathClear(np, endIds)) {
                        p.pts = np; p.avoidedBlock = true; changed = true; found = true; break;
                    }
                }
                if (found) continue;
                /* Strategy 2: two-bend detour — lateral shift + gap band */
                const sideBands = horiz
                    ? ovBands(boxes, false, (a.x + b.x) / 2)
                    : ovBands(boxes, true, (a.y + b.y) / 2);
                for (const sc of sideBands) {
                    if (horiz) {
                        const nearBand = ovBands(boxes, true, a.y).filter(c => Math.abs(c - a.y) > 4);
                        for (const yc of nearBand) {
                            const np = pts.slice(0, i).concat([
                                { x: a.x, y: a.y }, { x: a.x, y: yc },
                                { x: sc, y: yc }, { x: sc, y: b.y }, { x: b.x, y: b.y }
                            ]).concat(pts.slice(i + 2));
                            if (pathClear(np, endIds)) {
                                p.pts = np; p.avoidedBlock = true; changed = true; found = true; break;
                            }
                        }
                    } else {
                        const nearBand = ovBands(boxes, false, a.x).filter(c => Math.abs(c - a.x) > 4);
                        for (const xc of nearBand) {
                            const np = pts.slice(0, i).concat([
                                { x: a.x, y: a.y }, { x: xc, y: a.y },
                                { x: xc, y: sc }, { x: b.x, y: sc }, { x: b.x, y: b.y }
                            ]).concat(pts.slice(i + 2));
                            if (pathClear(np, endIds)) {
                                p.pts = np; p.avoidedBlock = true; changed = true; found = true; break;
                            }
                        }
                    }
                    if (found) break;
                }
                if (found) continue;
                /* Strategy 3: full corridor reroute.
                 * When the endpoint sits inside the blocker's projection, single-segment
                 * fixes can't work. Replace the entire sub-path from source-side to
                 * target-side with: exit → lateral to corridor → traverse corridor →
                 * lateral to target at safe position → entry. */
                const src = pts[0], tgt = pts[pts.length - 1];
                const xCorridors = ovBands(boxes, false, (src.x + tgt.x) / 2);
                const yCorridors = ovBands(boxes, true, (src.y + tgt.y) / 2);
                /* Determine safe approach Y for target: below or above blocker */
                const safeYs = [];
                if (tgt.y > blocker.y + blocker.h) safeYs.push(blocker.y + blocker.h + 8);
                if (tgt.y < blocker.y) safeYs.push(blocker.y - 8);
                /* Also try y-corridors as approach lines */
                for (const yc of yCorridors) {
                    if (yc > blocker.y + blocker.h + 2 || yc < blocker.y - 2) safeYs.push(yc);
                }
                for (const xc of xCorridors) {
                    for (const sy of safeYs) {
                        /* Build candidate: src → (src.x, sy_or_exit) → (xc, ...) → (xc, sy) → (tgt.x, sy) → tgt
                         * Simplified: replace everything between first and last point with corridor path */
                        const np = [
                            { x: src.x, y: src.y },
                            { x: xc, y: src.y },
                            { x: xc, y: sy },
                            { x: tgt.x, y: sy },
                            { x: tgt.x, y: tgt.y }
                        ];
                        if (pathClear(np, endIds)) {
                            p.pts = np; p.avoidedBlock = true; changed = true; found = true; break;
                        }
                        /* Try reversed order: go to target-x first, then corridor-y */
                        const np2 = [
                            { x: src.x, y: src.y },
                            { x: src.x, y: sy },
                            { x: xc, y: sy },
                            { x: xc, y: tgt.y },
                            { x: tgt.x, y: tgt.y }
                        ];
                        if (pathClear(np2, endIds)) {
                            p.pts = np2; p.avoidedBlock = true; changed = true; found = true; break;
                        }
                    }
                    if (found) break;
                }
                if (!found) break;
            }
            /* 同轴折返清理。绕障把出问题的横段整体挪到空白带时（Strategy 1 保留两端点、中间插新段），
               相邻竖段常会多出一截：原本「竖着下来→横着走」被改成「竖着下来→折回空白带走→
               再折回原处」，路径上留下一个同轴折返的尖角，画出来就是一条扎出去又收回来的悬空短线。
               实测「燃料资源状态机1」机动受限→寿命末期规划：
               原始 670,130→670,212→265,212，绕障后变成 670,130→670,212→670,159→265,159→265,212，
               那个 670,212 就是扎到横线以下又折回来的尖角。折返的两段共线且反向，图形上只是一条线、
               不含任何信息，删掉拐点即可。只在删掉后仍剩非零长度时动，避免把「出去再回来」的空戳
               压成零长段（那种交给 attachFloatingEnds 处理）。
               注意要传 p.pts 而不是下面那个 const pts——Strategy 1 是用 p.pts = np 整体换掉
               数组引用的，旧引用上的修改丢掉了（这就是第一版改完没效果的原因）。 */
            dropSpikes(p.pts);
        });
    }
    /* 删掉路径上「与左右邻居共线」的中间拐点：同向的是冗余点，反向的是折返尖角。
     * 两者删掉后图形完全等价，因此可以放心反复迭代到收敛。
     * a 与 c 重合（路径原样折回原点）时不能删 b：那会把「出去再回来」的空戳压成零长段，
     * 这种情况留给 attachFloatingEnds 处理。 */
    function dropSpikes(pts) {
        const near = (a, b) => Math.abs(a - b) < 0.01;
        for (let guard = 0; guard < 16; guard++) {
            let cut = -1;
            /* 先找完全重复的相邻点（元模型图上实测 170,119 连续出现两次） */
            for (let i = 0; i + 1 < pts.length; i++) {
                if (near(pts[i].x, pts[i + 1].x) && near(pts[i].y, pts[i + 1].y)) { cut = i + 1; break; }
            }
            if (cut < 0) {
                for (let i = 1; i + 1 < pts.length; i++) {
                    const a = pts[i - 1], b = pts[i], c = pts[i + 1];
                    const vert = near(a.x, b.x) && near(b.x, c.x);
                    const horz = near(a.y, b.y) && near(b.y, c.y);
                    if (!vert && !horz) continue;
                    if (near(a.x, c.x) && near(a.y, c.y)) continue;
                    cut = i; break;
                }
            }
            if (cut < 0) return;
            pts.splice(cut, 1);
        }
    }
    /* 共线不是交叉，不能用跳线掩盖。将确实共享同一条通道的独立关系
     * 成组展开，保留全部原端点；同轴但区间不重叠的线不受影响。 */
    function spreadSharedChannels(eps, nodeBoxes) {
        // 每条共享线最多有 9 种走法，穷举会增长为 9^N。
        // 限制整轮搜索节点数与递归深度；超限保留已找到的最佳路径或原路径，所有连线照常显示。
        let searchRemaining = 2048;
        const boxes = [];
        if (nodeBoxes) nodeBoxes.forEach(b => { if (b && b.w > 8 && b.h > 8) boxes.push(b); });
        const metric = list => {
            let score = overlapScore(list) * 10000;
            for (let i = 0; i < list.length; i++) {
                score += ovLen(list[i]);
                for (let j = i + 1; j < list.length; j++) {
                    const a = list[i].pts, b = list[j].pts;
                    for (let u = 0; u + 1 < a.length; u++) for (let v = 0; v + 1 < b.length; v++) {
                        if (segHit(a[u], a[u + 1], b[v], b[v + 1])) score += 200;
                    }
                }
            }
            return score;
        };
        const groups = new Map();
        eps.forEach((p, idx) => {
            ovSegs(p).forEach(sg => {
                const key = (sg.h ? "h" : "v") + ":" + sg.k;
                if (!groups.has(key)) groups.set(key, []);
                groups.get(key).push({ idx: idx, sg: sg });
            });
        });
        groups.forEach(items => {
            if (items.length < 2 || searchRemaining <= 0) return;
            const pending = items.slice();
            while (pending.length && searchRemaining > 0) {
                const cluster = [pending.shift()];
                for (let n = 0; n < cluster.length; n++) {
                    const a = cluster[n].sg;
                    for (let j = pending.length - 1; j >= 0; j--) {
                        if (Math.min(a.hi, pending[j].sg.hi) - Math.max(a.lo, pending[j].sg.lo) > MD_OV_MIN) {
                            cluster.push(pending.splice(j, 1)[0]);
                        }
                    }
                }
                if (cluster.length < 2 || cluster.length > 64) continue;
                const sg = cluster[0].sg, h = sg.h;
                const before = eps.map(p => ({ pts: p.pts.map(q => ({ x: q.x, y: q.y })) }));
                const initialScore = metric(before);
                const options = cluster.map(it => {
                    const pts = eps[it.idx].pts, a = pts[it.sg.i], b = pts[it.sg.i + 1];
                    let from = it.sg.i, to = it.sg.i + 1;
                    const axis = (u, v) => h ? Math.abs(u.y - v.y) < 0.01 && Math.abs(u.y - sg.k) < 0.01
                        : Math.abs(u.x - v.x) < 0.01 && Math.abs(u.x - sg.k) < 0.01;
                    while (from > 0 && axis(pts[from - 1], pts[from])) from--;
                    while (to + 1 < pts.length && axis(pts[to], pts[to + 1])) to++;
                    const choices = [{ pts: pts, cost: 0 }];
                    for (const out of [-1, 1]) for (let d = 10; d <= 40; d += 10) {
                        const c = sg.k + out * d;
                        if (MD_BOX && (h ? c < MD_BOX.y + 2 || c > MD_BOX.y + MD_BOX.h - 2
                            : c < MD_BOX.x + 2 || c > MD_BOX.x + MD_BOX.w - 2)) continue;
                        const aa = h ? { x: pts[from].x, y: c } : { x: c, y: pts[from].y };
                        const bb = h ? { x: pts[to].x, y: c } : { x: c, y: pts[to].y };
                        const np = pts.slice(0, from + 1).concat([aa, bb]).concat(pts.slice(to));
                        let clear = true;
                        for (let i = 0; i + 1 < np.length; i++) {
                            if (ovCrossesBox(np[i], np[i + 1], boxes)) { clear = false; break; }
                        }
                        if (clear) { dropSpikes(np); choices.push({ pts: np, cost: d }); }
                    }
                    return { idx: it.idx, choices: choices };
                });
                let best = null;
                const chosen = new Map();
                const search = n => {
                    if (searchRemaining-- <= 0) return;
                    if (n === options.length) {
                        const trial = eps.map((p, i) => ({ pts: chosen.has(i) ? chosen.get(i) : p.pts }));
                        const score = metric(trial);
                        if (!best || score < best.score) best = { score: score, chosen: new Map(chosen) };
                        return;
                    }
                    const op = options[n];
                    for (const ch of op.choices) {
                        if (searchRemaining <= 0) break;
                        chosen.set(op.idx, ch.pts);
                        search(n + 1);
                    }
                    chosen.delete(op.idx);
                };
                search(0);
                if (best && best.score < initialScore) {
                    best.chosen.forEach((pts, idx) => { eps[idx].pts = pts; eps[idx].channelSpread = true; });
                }
                return;
                /* 与端口相连的共享段由邻接段的方向决定向哪一侧展开。
                 * 沿目标端点排序，减少线束出口处的交叉。 */
                const info = cluster.map(it => {
                    const pts = eps[it.idx].pts, a = pts[it.sg.i], b = pts[it.sg.i + 1];
                    let out = 0;
                    if (it.sg.i > 0) out = h ? Math.sign(a.y - pts[it.sg.i - 1].y)
                        : Math.sign(a.x - pts[it.sg.i - 1].x);
                    if (!out && it.sg.i + 2 < pts.length) out = h ? Math.sign(pts[it.sg.i + 2].y - b.y)
                        : Math.sign(pts[it.sg.i + 2].x - b.x);
                    if (!out) {
                        const end = pts[it.sg.i > 0 ? 0 : pts.length - 1];
                        out = h ? Math.sign(end.y - sg.k) : Math.sign(end.x - sg.k);
                    }
                    return { it: it, out: out || 1 };
                });
                const sides = new Map();
                info.forEach(x => {
                    if (x.it.sg.i > 0 && x.it.sg.i + 2 < eps[x.it.idx].pts.length) {
                        if (!sides.has(-x.out)) sides.set(-x.out, []);
                        sides.get(-x.out).push(x.it);
                    }
                    if (!sides.has(x.out)) sides.set(x.out, []);
                    sides.get(x.out).push(x.it);
                });
                sides.forEach((members, out) => {
                    if (out === -1) return;
                    if (sg.i === 0) {
                        const p = eps[members[0].idx], a = p.pts[0], b = p.pts[1];
                        out = h ? Math.sign(a.y - b.y) : Math.sign(a.x - b.x);
                    }
                    members.sort((a, b) => {
                        const pa = eps[a.idx].pts, pb = eps[b.idx].pts;
                        const ta = pa[pa.length - 1], tb = pb[pb.length - 1];
                        return (h ? ta.x - tb.x : ta.y - tb.y) || a.idx - b.idx;
                    });
                    members.forEach((it, order) => {
                        const p = eps[it.idx], pts = p.pts, a = pts[it.sg.i], b = pts[it.sg.i + 1];
                        for (let extra = 0; extra < 3; extra++) {
                            const c = sg.k + out * 10 * (order + 1 + extra);
                            if (MD_BOX && (h ? c < MD_BOX.y + 2 || c > MD_BOX.y + MD_BOX.h - 2
                                : c < MD_BOX.x + 2 || c > MD_BOX.x + MD_BOX.w - 2)) continue;
                            const aa = h ? { x: a.x, y: c } : { x: c, y: a.y };
                            const bb = h ? { x: b.x, y: c } : { x: c, y: b.y };
                            const np = pts.slice(0, it.sg.i + 1).concat([aa, bb]).concat(pts.slice(it.sg.i + 2));
                            let clear = true;
                            for (let i = 0; i + 1 < np.length; i++) {
                                if (ovCrossesBox(np[i], np[i + 1], boxes)) { clear = false; break; }
                            }
                            if (!clear) continue;
                            const old = p.pts;
                            const before = overlapScore(eps);
                            p.pts = np;
                            dropSpikes(p.pts);
                            if (overlapScore(eps) < before) { p.channelSpread = true; break; }
                            p.pts = old;
                        }
                    });
                });
            }
        });
    }
    function resolveOverlaps(eps, nodeBoxes) {
        // MagicDraw 导出的有效路径是权威几何，不能为消除重叠而改写源折点。
        const editable = eps.filter(p => !p.preserveRoute);
        editable.forEach(p => dropSpikes(p.pts));
        for (let pass = 0; pass < 3; pass++) spreadSharedChannels(editable, nodeBoxes);
        const boxes = [];
        if (nodeBoxes && typeof nodeBoxes.forEach === "function") {
            nodeBoxes.forEach(b => { if (b && b.w > 8 && b.h > 8) boxes.push(b); });
        }
        const stuck = new Set();
        for (let n = 0; n < 24; n++) {
            const ov = firstOverlap(editable);
            if (!ov) break;
            let pick = ovLen(editable[ov.i]) >= ovLen(editable[ov.j]) ? ov.i : ov.j;
            const other = pick === ov.i ? ov.j : ov.i;
            if (stuck.has(pick)) pick = stuck.has(other) ? -1 : other;
            if (pick < 0) break;
            const seg = pick === ov.i ? ov.a : ov.b;
            if (!ovReroute(editable, pick, seg, boxes)) stuck.add(pick);
        }
    }
    function stateBoundaryPoint(box, toward) {
        if (!box) return null;
        const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
        const dx = (toward ? toward.x : cx) - cx, dy = (toward ? toward.y : cy) - cy;
        if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) return { x: box.x + box.w, y: cy };
        const tx = Math.abs(dx) < 0.01 ? Infinity : (box.w / 2) / Math.abs(dx);
        const ty = Math.abs(dy) < 0.01 ? Infinity : (box.h / 2) / Math.abs(dy);
        const t = Math.min(tx, ty);
        return { x: cx + dx * t, y: cy + dy * t };
    }
    function stateRouteClear(pts, boxes) {
        for (let i = 0; i + 1 < pts.length; i++) {
            const a = pts[i], b = pts[i + 1];
            if (Math.abs(a.x - b.x) > 0.01 && Math.abs(a.y - b.y) > 0.01) return false;
            if (ovCrossesBox(a, b, boxes)) return false;
        }
        return true;
    }
    function stateTransitionRouteValid(p, allBoxes) {
        if (!p || !p.isStateTransition || !p.sourceBox || !p.targetBox || p.pts.length < 2) return false;
        const first = p.pts[0], last = p.pts[p.pts.length - 1];
        if (edgePointGap(first, p.sourceBox) > 8 || edgePointGap(last, p.targetBox) > 8) return false;
        const others = allBoxes.filter(b => b !== p.sourceBox && b !== p.targetBox);
        if (!stateRouteClear(p.pts, others)) return false;
        const compact = p.pts.map(q => ({ x: q.x, y: q.y }));
        dropSpikes(compact);
        return compact.length === p.pts.length;
    }
    /* 状态机 Transition 是最容易暴露不同解析器差异的一类关系：它要求箭头
     * 真正落在目标状态上，路径通常为正交折线，并且不能穿过第三个状态。
     * 这里只在原始路径不满足这些几何约束时重建，合法的 MagicDraw 路由保持不动。 */
    function normalizeStateTransitionRoutes(eps, nodeBoxes) {
        const all = Array.from(nodeBoxes.values()).filter(b => b && b.w > 8 && b.h > 8);
        eps.forEach(p => {
            if (!p.isStateTransition) return;
            if (p.preserveRoute) return;
            if (stateTransitionRouteValid(p, all)) {
                p.preserveRoute = true;
                return;
            }
            const s = p.sourceBox, t = p.targetBox;
            if (!s || !t) { p.preserveRoute = false; return; }
            const sc = { x: s.x + s.w / 2, y: s.y + s.h / 2 };
            const tc = { x: t.x + t.w / 2, y: t.y + t.h / 2 };
            const a = stateBoundaryPoint(s, tc), b = stateBoundaryPoint(t, sc);
            const others = all.filter(x => x !== s && x !== t);
            const candidates = [];
            if (Math.abs(a.x - b.x) < 0.01 || Math.abs(a.y - b.y) < 0.01) candidates.push([a, b]);
            const bends = [];
            orthBend(a, b, all, bends);
            candidates.push([a].concat(bends, [b]));
            candidates.push([a, { x: b.x, y: a.y }, b]);
            candidates.push([a, { x: a.x, y: b.y }, b]);
            let chosen = candidates.find(route => stateRouteClear(route, others));
            if (!chosen) chosen = candidates[0];
            p.pts = dedupePts(chosen);
            p.preserveRoute = false;
            p.stateRouteInvalid = true;
        });
    }
    function edgePathD(p) {
        const f = n => Math.round(n * 100) / 100;
        const pts = p.pts;
        let d = "M" + f(pts[0].x) + "," + f(pts[0].y);
        for (let i = 0; i + 1 < pts.length; i++) {
            const a = pts[i], b = pts[i + 1];
            const len = Math.hypot(b.x - a.x, b.y - a.y);
            if (len <= 0) continue;
            const ux = (b.x - a.x) / len, uy = (b.y - a.y) / len;
            const at = (p.jumps || []).filter(j => j.si === i).map(j => j.at).sort((x, y) => x - y);
            // 密集交点的桥区间合并，避免半圆重叠后沿路径折返成小圈。
            const bridges = [];
            at.forEach(x => {
                const r = Math.min(MD_JUMP_R, x - 0.5, len - x - 0.5);
                if (r < 2) return;
                const lo = x - r, hi = x + r, last = bridges[bridges.length - 1];
                if (last && lo <= last.hi + 1) last.hi = Math.max(last.hi, hi);
                else bridges.push({ lo: lo, hi: hi });
            });
            bridges.forEach(bridge => {
                d += "L" + f(a.x + ux * bridge.lo) + "," + f(a.y + uy * bridge.lo) +
                    "A" + f((bridge.hi - bridge.lo) / 2) + "," + f(Math.min(MD_JUMP_R, (bridge.hi - bridge.lo) / 2)) + " 0 0 " + jumpSweep(ux, uy) + " " +
                    f(a.x + ux * bridge.hi) + "," + f(a.y + uy * bridge.hi);
            });
            d += "L" + f(b.x) + "," + f(b.y);
        }
        return d;
    }
    /* MagicDraw 画连接器箭头用的是「连线中点」：它不是一个端标记，而是按弧长取中点、单独画一个
     * 实心三角，尖端顺着 target 方向。不能用 marker-mid —— 折线的避让圆弧会在每个中间顶点冒出
     * 一个箭头。中点的标记缩放照抄 marker-end 的算法（markerWidth 9 × strokeWidth 1.2 ÷ viewBox 12）。 */
    function edgeMidPoint(pts, fraction) {
        const segs = [];
        let total = 0;
        for (let i = 0; i + 1 < pts.length; i++) {
            const a = pts[i], b = pts[i + 1];
            const len = Math.hypot(b.x - a.x, b.y - a.y);
            if (len <= 0.01) continue;
            segs.push({ a: a, b: b, len: len });
            total += len;
        }
        if (!segs.length) return null;
        const half = total * (fraction == null ? .5 : fraction);
        let acc = 0;
        for (let i = 0; i < segs.length; i++) {
            const sg = segs[i];
            if (acc + sg.len >= half || i === segs.length - 1) {
                const t = Math.min(1, Math.max(0, (half - acc) / sg.len));
                return {
                    x: sg.a.x + (sg.b.x - sg.a.x) * t,
                    y: sg.a.y + (sg.b.y - sg.a.y) * t,
                    deg: Math.atan2(sg.b.y - sg.a.y, sg.b.x - sg.a.x) * 180 / Math.PI
                };
            }
            acc += sg.len;
        }
        return null;
    }
    function edgeMidArrowSvg(p, es) {
        const m = edgeMidPoint(p.pts);
        if (!m) return "";
        const f = n => Math.round(n * 100) / 100;
        const k = 9 * 1.2 / 12;
        return '<path d="M0,0.5L11,6L0,11.5z" fill="' + es.pen + '" transform="translate(' + f(m.x) + ',' + f(m.y) +
            ') rotate(' + f(m.deg) + ') scale(' + f(k) + ') translate(-10,-6)"/>';
    }
    /* DurationConstraint：源视图把尺寸线存成折线（两条水平延长线接一条竖直尺寸线）。
     * MagicDraw 在竖线两端画开放的 V 形箭头；按保存的折线坐标画在竖线段两端，
     * 不改原始 bounds / 语义，也不按某张图或某个视图 ID 特判。 */
    function durationArrowSvg(v) {
        const pts = edgePoints(v);
        let seg = -1;
        for (let i = 0; i + 1 < pts.length; i++) {
            if (Math.abs(pts[i].x - pts[i + 1].x) < 0.01 && Math.abs(pts[i].y - pts[i + 1].y) > 0.01) { seg = i; break; }
        }
        if (seg < 0) return "";
        const a = pts[seg], b = pts[seg + 1], x = a.x;
        const top = Math.min(a.y, b.y), bottom = Math.max(a.y, b.y);
        const pen = mdSourceColor(mdSourceDisplay(v).properties.PEN_COLOR) || "#424242";
        const f = n => Math.round(n * 100) / 100;
        return '<g data-duration-dimension="true">' +
            '<path data-duration-arrow="true" d="M'+f(x-4)+','+f(top+7)+'L'+f(x)+','+f(top)+'L'+f(x+4)+','+f(top+7)+'" fill="none" stroke="'+pen+'" stroke-width="1"/>' +
            '<path data-duration-arrow="true" d="M'+f(x+4)+','+f(bottom-7)+'L'+f(x)+','+f(bottom)+'L'+f(x-4)+','+f(bottom-7)+'" fill="none" stroke="'+pen+'" stroke-width="1"/>' +
            '</g>';
    }
    function edgeLineSvg(p) {
        const es = p.es;
        const dash = es.dash ? ' stroke-dasharray="' + es.dash + '"' : "";
        const geo = '<polyline points="' + p.pts.map(pt => pt.x + "," + pt.y).join(" ") + '" fill="none"';
        const ink = '<path data-edge-ink="true" d="' + edgePathD(p) + '" fill="none"';
        let line = ink + ' stroke="' + es.pen + '" stroke-width="1.2"' + dash +
            (es.marker ? ' marker-end="url(#' + es.marker + ')"' : "") +
            (es.tail ? ' marker-start="url(#' + es.tail + ')"' : "") + "/>";
        if (p.tree && !p.v.waypoints) {
            const tree = p.tree;
            line = '<path data-edge-ink="true" d="' + edgePathD({...p,pts:tree.branch}) + '" fill="none" stroke="' + es.pen + '" stroke-width="1"/>';
            if (p.paintTree !== false && tree.visible !== "false") line += mdConnectorTreeSvg(tree, es.pen);
        }
        return '<g data-kind="relation" data-bridge-edge="' + (p.noteAnchor ? 'false' : 'true') + '" data-eid="' + esc(p.v.modelElementId || "") + '" data-vid="' + esc(p.v.id || "") + '" data-semantic-id="' + esc(relationViewSemanticId(p.v)) + '">' +
            line + (String(p.v.kind || "") === "DurationConstraint" ? durationArrowSvg(p.v) : "") + (p.v.style && Object.prototype.hasOwnProperty.call(p.v.style, 'mdItemFlowArrows') ? mdItemFlowArrowsSvg(p) : '') + geo + ' class="diagram-edge-hit" stroke="transparent" stroke-width="12" vector-effect="non-scaling-stroke" pointer-events="stroke"/>' +
            (es.nonNavigableEnds && es.nonNavigableEnds.length ? '<g data-association-navigation="true">'+associationCrossesSvg(p)+'</g>' : '') +
            (es.midArrow ? edgeMidArrowSvg(p, es) : "") + "</g>";
    }
    function mdConnectorTreeSvg(tree, fallbackPen) {
        let properties = {};
        try { properties = JSON.parse(tree.displayProperties || "{}"); } catch (_) { /* retain the connector pen */ }
        const pen = mdSourceColor(properties && properties.PEN_COLOR) || fallbackPen;
        const x = tree.stemX, y = tree.stemY, sign = tree.barY < y ? -1 : 1;
        // BaseTreeShape paints its anchor, shortened stem, then the shared bar (8px default arrow).
        const containment = tree.kind === "ContainmentLink", depth = containment ? 8 : 7;
        const decoration = containment
            ? '<g data-tree-decoration="ContainmentLink"><circle cx="'+x+'" cy="'+(y+sign*4)+'" r="4"/><path d="M'+x+','+y+'L'+x+','+(y+sign*8)+'M'+(x-4)+','+(y+sign*4)+'L'+(x+4)+','+(y+sign*4)+'"/></g>'
            : '<polygon data-tree-decoration="Generalization" points="'+(x+4)+','+(y+sign*7)+' '+x+','+y+' '+(x-4)+','+(y+sign*7)+'"/>';
        return '<g data-source-tree="'+esc(tree.id)+'" fill="none" stroke="'+pen+'" stroke-width="1" pointer-events="none">'+decoration+
            '<path data-tree-stem="true" d="M'+x+','+(y+sign*depth)+'L'+x+','+tree.barY+'"/>'+
            '<path data-tree-bar="true" d="M'+Math.min(tree.left,x)+','+tree.barY+'L'+Math.max(tree.right,x)+','+tree.barY+'"/></g>';
    }
    function mdItemFlowArrowsSvg(p) {
        const original = edgePoints(p.v), points = p.pts;
        if (original.length < 2 || points.length < 2) return '';
        const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
        const firstAtStart = distance(points[0],original[0]) <= distance(points[points.length-1],original[0]);
        const arrows=mdSourceList(p.v,'mdItemFlowArrows');
        const duplex=arrows.some(a=>a.towardFirst===true) && arrows.some(a=>a.towardFirst===false);
        return arrows.map(arrow => {
            if (typeof arrow.towardFirst !== 'boolean') return '';
            const towardStart=arrow.towardFirst===firstAtStart;
            // Official exports place a single flow at half arc length; opposing flows use 20%/80%.
            const point=edgeMidPoint(points,duplex ? (towardStart ? .2 : .8) : .5);
            if (!point) return '';
            const sign=towardStart ? -1 : 1, dx=Math.cos(point.deg*Math.PI/180)*sign,dy=Math.sin(point.deg*Math.PI/180)*sign;
            const x=point.x,y=point.y,px=-dy*3.5,py=dx*3.5,f=n=>Math.round(n*10000)/10000;
            return '<path data-item-flow-arrow="true" d="M'+f(x+dx*4)+','+f(y+dy*4)+'L'+f(x-dx*3+px)+','+f(y-dy*3+py)+'L'+f(x-dx*3-px)+','+f(y-dy*3-py)+'Z" fill="'+p.es.pen+'" stroke="#ffffff" stroke-width="2" stroke-linejoin="round" paint-order="stroke"/>';
        }).join('');
    }
    function edgeLabelGroup(p) {
        const source = mdSourceList(p.v, "mdSourceLabels");
        const properties = mdSourceDisplay(p.v).properties;
        const color = mdSourceColor(properties.TEXT_COLOR) || "#000000";
        const fill = properties.USE_FILL_COLOR === "true" && mdSourceColor(properties.FILL_COLOR);
        const sourceText = source.length ? source.map(label => {
            const box = parseBounds(label.bounds);
            if (!box || typeof label.text !== "string") return "";
            // MagicDraw paints the owning relation's fill behind its saved label box.
            const shadow = properties.USE_SHADOW_FOR_SHAPES || MD_DIAGRAM_SOURCE_PROPERTIES.USE_SHADOW_FOR_SHAPES;
            const backdrop = fill && label.text.trim() ?
                (shadow === "true" ? '<rect data-edge-label-shadow="true" x="'+(box.x+3)+'" y="'+(box.y+3)+'" width="'+box.w+'" height="'+box.h+'" fill="#b2b2b2"/>' : '') +
                '<rect data-edge-label-background="true" x="'+box.x+'" y="'+box.y+'" width="'+box.w+'" height="'+box.h+'" fill="'+mdPaint(fill)+'"/>' : '';
            return backdrop + mdSourceLabelText(label, 0, 0, 11, color);
        }).join("") : "";
        const hasSourceLabels = Object.prototype.hasOwnProperty.call(p.v.style || {}, "mdSourceLabels");
        const s = hasSourceLabels ? sourceText : edgeLabelSvg(p);
        if (!s) return "";
        const textOnly = source.length && source.some(label => label.kind === "TextBoxWithIcon" && label.nameVisible === "true");
        return '<g pointer-events="none" data-kind="relation" data-edge-label="' + esc(p.v.id || "") + '" data-eid="' + esc(p.v.modelElementId || "") + '">' + s +
            (textOnly ? '<title>' + esc(p.label || "") + '</title>' : "") + "</g>";
    }
    /* 视图按图建索引：711 条视图逐个开图都线性扫一遍的话，每打开一张图要白扫 711 次。
       输出顺序仍按契约里的原始视图顺序，免得前后层级（z-order）跟以前不一致。 */
    const VIEW_INDEX = new WeakMap();
    const DIAGRAM_SVG_CACHE = new WeakMap();
    function viewIndex(model) {
        let ix = VIEW_INDEX.get(model);
        if (ix) return ix;
        const byDiagram = new Map();
        const byId = new Map();
        const pos = new Map();
        ((model && model.views) || []).forEach((v, i) => {
            if (!v) return;
            const dk = String(v.diagramId);
            let arr = byDiagram.get(dk);
            if (!arr) byDiagram.set(dk, arr = []);
            arr.push(v);
            const vid = String(v.id);
            if (!byId.has(vid)) byId.set(vid, v);
            if (!pos.has(v)) pos.set(v, i);
        });
        ix = { byDiagram: byDiagram, byId: byId, pos: pos };
        VIEW_INDEX.set(model, ix);
        return ix;
    }
    function diagramViews(diagram) {
        const model = currentModel;
        if (!model || !diagram) return [];
        const ix = viewIndex(model);
        const seen = new Set();
        const out = [];
        const push = v => {
            const vid = String(v.id);
            if (seen.has(vid)) return;
            seen.add(vid);
            out.push(v);
        };
        (ix.byDiagram.get(String(diagram.id)) || []).forEach(push);
        (diagram.viewIds || []).forEach(id => {
            const v = ix.byId.get(String(id));
            if (v) push(v);
        });
        out.sort((a, b) => ix.pos.get(a) - ix.pos.get(b));
        out.slice().filter(v => v.kind === "DiagramFrame").forEach(frame => {
            mdSourceList(frame, "mdSourceNotes").forEach(note => {
                if (note && note.id && /^(Note|TextBox)$/.test(note.kind) && parseBounds(note.bounds))
                    push({...note, diagramId:diagram.id, presentationKind:"graphic"});
            });
            mdSourceList(frame, "mdSourceImages").forEach(image => {
                if (image && image.id && image.kind === "ImageShape" && image.style?.mdVisible !== "false" && parseBounds(image.bounds))
                    push({...image, diagramId:diagram.id, presentationKind:"graphic"});
            });
            mdSourceList(frame, "mdSourceRectangles").forEach(shape => {
                if (shape && shape.id && shape.kind === 'RectangularShape' && shape.style?.mdVisible !== 'false' && parseBounds(shape.bounds))
                    push({...shape,diagramId:diagram.id,presentationKind:'graphic'});
            });
        });
        return out;
    }
    const MD_FRAME_RE = /DiagramFrame|diagramRepresentation|uml:Diagram/i;
    /* 视口包住原始图框和图形。留白只改变查看范围，不改任何图形的坐标或尺寸。 */
    function contentRect(views, padIn) {
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        views.forEach(v => {
            if (!isEdgeView(v) && (!MD_FRAME_RE.test(String(v.kind || "")) || /(^|:)DiagramFrame$/.test(String(v.kind || "")))) {
                const b = parseBounds(v.bounds);
                if (b) {
                    minX = Math.min(minX, b.x); minY = Math.min(minY, b.y);
                    maxX = Math.max(maxX, b.x + b.w); maxY = Math.max(maxY, b.y + b.h);
                }
            }
            const pts = edgePoints(v);
            pts.forEach(p => {
                minX = Math.min(minX, p.x); minY = Math.min(minY, p.y);
                maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y);
            });
            const box = parseBounds(v.bounds), original = parseBounds((v.style || {}).mdSourceBounds) || box;
            mdSourceList(v, "mdSourceLabels").forEach(label => {
                const b = parseBounds(label.bounds);
                if (!b) return;
                const dx = box && original ? box.x - original.x : 0, dy = box && original ? box.y - original.y : 0;
                minX = Math.min(minX, b.x + dx); minY = Math.min(minY, b.y + dy);
                maxX = Math.max(maxX, b.x + dx + b.w); maxY = Math.max(maxY, b.y + dy + b.h);
            });
        });
        if (!isFinite(minX)) return { x: 0, y: 0, w: 720, h: 480 };
        const pad = padIn == null ? 60 : padIn;
        return { x: minX - pad, y: minY - pad, w: maxX - minX + pad * 2, h: maxY - minY + pad * 2 };
    }
    /* 一张图的绘图主体。避让状态（MD_* 这几个全局）是「本张图」的，嵌套图框要复用同一套
     * 流程，所以进去前先进栈、出来还原，不然内外两层互相踩。 */
    function mdStatePush() {
        return [MD_HOSTS, MD_TIPS, MD_SEGS, MD_LABELS, MD_TEXTS, MD_BOX, MD_PLACED, MD_ALLB, MD_LEAVES, MD_GLYPHS, MD_BOX_GRID, MD_CHILDREN, MD_DIAGRAM_SOURCE_PROPERTIES];
    }
    function mdStatePop(s) {
        MD_HOSTS = s[0]; MD_TIPS = s[1]; MD_SEGS = s[2]; MD_LABELS = s[3]; MD_TEXTS = s[4];
        MD_BOX = s[5]; MD_PLACED = s[6]; MD_ALLB = s[7]; MD_LEAVES = s[8]; MD_GLYPHS = s[9];
        MD_BOX_GRID = s[10]; MD_CHILDREN = s[11]; MD_DIAGRAM_SOURCE_PROPERTIES = s[12];
    }
    function diagramBody(views, hl, rect, depth) {
        const back = views.filter(v => isShapeView(v) && MD_FRAME_RE.test(String(v.kind || "")));
        const edges = views.filter(isEdgeView);
        const fronts = views.filter(v => isShapeView(v) && !MD_FRAME_RE.test(String(v.kind || "")));
        const roleIds=associationRoleIdsForDiagram(views[0]&&views[0].diagramId);
        const roleGlyphs=fronts.filter(v=>isAssociationRoleView(v,roleIds)&&/(^|:)Role$/.test(String(v.kind||"")));
        const roleLabels=fronts.filter(v=>isAssociationRoleView(v,roleIds)&&/^(TextBox|TextBoxWithIcon)$/.test(String(v.kind||"")));
        const roleViews=new Set(roleGlyphs.concat(roleLabels));
        // A saved role TextBox may also be included in its Role's source-label metadata.
        // Paint the independent object once, retaining its owner's label association for audits.
        const representedRoleLabels=new Map(), roleLabelOwners=new Map();
        roleGlyphs.forEach(role=>{
            const represented=new Set();
            mdSourceList(role,"mdSourceLabels").forEach(label=>{
                const box=parseBounds(label.bounds);
                const child=box && roleLabels.find(v=>{
                    const b=parseBounds(v.bounds);
                    return String(v.modelElementId)===String(role.modelElementId) && b &&
                        b.x===box.x && b.y===box.y && b.w===box.w && b.h===box.h &&
                        v.style?.mdSourceText===label.text;
                });
                if(child){represented.add(JSON.stringify(label));roleLabelOwners.set(child,role.id);}
            });
            representedRoleLabels.set(role,represented);
        });
        // 建立 modelElementId -> 节点外框 索引，用于残缺连线自动补全
        const nodeBoxes = new Map();
        back.concat(fronts).filter(v=>!roleViews.has(v)).forEach(v => {
            const meid = v.modelElementId;
            if (meid == null) return;
            if (/TextBox|FreeText|Label|diagramRepresentation|DiagramFrame/i.test(String(v.kind || ""))) return;
            const b = parseBounds(v.bounds);
            if (b && b.w > 4 && b.h > 4) {
                b.meid = String(meid);
                // 一个语义元素可在同图出现多次，保留每个视图外框，不能用最后一个覆盖前面的。
                nodeBoxes.set(nodeBoxes.has(String(meid)) ? String(meid) + "\u0000" + String(v.id) : String(meid), b);
            }
        });
        MD_BOX = rect;
        /* 端口/针脚要找自己贴在哪一块的哪条边上 */
        const hostViews = back.concat(fronts).filter(v => {
            if (/ImageShape|TextBox|FreeText|Label|Port|Pin|Edge|Connector|Flow|Transition|diagramRepresentation|DiagramFrame|uml:Diagram/i.test(String(v.kind || ""))) return false;
            const b = parseBounds(v.bounds);
            return b && b.w > 26 && b.h > 14;
        });
        const allBoxes=back.concat(fronts).filter(v=>!roleViews.has(v) && v.kind !== "ImageShape").map(v=>{
            const b=parseBounds(v.bounds);
            return b ? Object.assign(b,{viewId:v.id}) : null;
        }).filter(bb=>bb&&bb.w>4&&bb.h>4);
        MD_ALLB=allBoxes;
        MD_CHILDREN=new Map();
        const cell=128,spatial=new Map();
        allBoxes.forEach(b=>{
            for(let x=Math.floor(b.x/cell);x<=Math.floor((b.x+b.w)/cell);x++)
                for(let y=Math.floor(b.y/cell);y<=Math.floor((b.y+b.h)/cell);y++){
                    const k=x+","+y;let a=spatial.get(k);if(!a)spatial.set(k,a=[]);a.push(b);
                }
        });
        allBoxes.forEach(b=>{
            const seen=new Set(),near=[];
            for(let x=Math.floor(b.x/cell);x<=Math.floor((b.x+b.w)/cell);x++)
                for(let y=Math.floor(b.y/cell);y<=Math.floor((b.y+b.h)/cell);y++)
                    for(const q of spatial.get(x+","+y)||[])if(!seen.has(q)){seen.add(q);near.push(q);}
            MD_CHILDREN.set(mdBoxKey(b),near.filter(q=>q!==b));
        });
        MD_HOSTS = hostViews.map(v => parseBounds(v.bounds));
        MD_TEXTS = hostViews.map(v => {
            const b = parseBounds(v.bounds);
            return b ? mdTextZone(v, b) : null;
        }).filter(Boolean);
        // 原始标签优先占位，避免兼容回退标签压到它们；原始坐标本身保持不变。
        fronts.forEach(v => {
            const b = parseBounds(v.bounds), original = parseBounds((v.style || {}).mdSourceBounds) || b;
            if (!b || !original) return;
            mdSourceList(v, "mdSourceLabels").forEach(label => {
                const box = parseBounds(label.bounds);
                if (!box || typeof label.text !== "string") return;
                const lines = label.text.split(/\r?\n/), width = Math.max(box.w, ...lines.map(s => mdTextW(s, 10)));
                MD_TEXTS.push({x:box.x+b.x-original.x+(box.w-width)/2,y:box.y+b.y-original.y,w:width,h:Math.max(box.h,lines.length*12)});
            });
        });
        /* 容器判定要看全图形状；能写字的“图形本体”只是那些没被当成容器用的框 */
        MD_LEAVES = MD_HOSTS.filter(bb => bb && !mdHasChild(bb));
        /* 端口/针脚这类贴在边框上的小方块不进 hostViews（它们不能当宿主），但字得躲着它们 */
        MD_GLYPHS = MD_LEAVES.concat(fronts.filter(v=>!roleViews.has(v)).map(v => {
            const b = parseBounds(v.bounds);
            return b && (b.w <= 26 || b.h <= 14) ? b : null;
        }).filter(Boolean));
        MD_PLACED = [];
        MD_BOX_GRID = buildMdBoxGrid(MD_HOSTS,MD_TEXTS,MD_GLYPHS,MD_SEGS);
        let body = "";
        {
            // 图框与其他图形一样，严格使用解析坐标及宽高。
            back.forEach(v => { body += shapeSvg(v, null); });
            const viewsById = new Map(views.map(v => [String(v.id),v]));
            const noteAnchors = edges.filter(isNoteAnchorView).map(v => edgeOf(v, nodeBoxes, null, viewsById)).filter(Boolean);
            const packageViews = fronts.filter(v => v.kind === "Package");
            const eps = edges.filter(v => !isNoteAnchorView(v)).map(v => edgeOf(v, nodeBoxes, packageViews)).filter(Boolean);
            // 保留源路径；仅当 Package 路径落在页签外的虚拟顶边时，延伸到可见主体边框。
            // 交叉、斜线和重叠由校验端依据原始几何提示。
            MD_TIPS = [];
            MD_SEGS = [];
            eps.forEach(q => {
                const z = q.pts[q.pts.length - 1], y = q.pts[q.pts.length - 2];
                if (!z) return;
                MD_TIPS.push(z);
                if (y) {
                    const L = Math.hypot(z.x - y.x, z.y - y.y);
                    if (L > 8) MD_TIPS.push({ x: z.x - (z.x - y.x) / L * 8, y: z.y - (z.y - y.y) / L * 8 });
                }
                for (let i = 0; i + 1 < q.pts.length; i++) {
                    const u = q.pts[i], t = q.pts[i + 1];
                    if (u.x !== t.x || u.y !== t.y) MD_SEGS.push({ a: u, b: t });
                }
            });
            /* 图形边框也算「要压断的东西」，但只有边框——底色上写字本来就读得清 */
            MD_HOSTS.forEach(b => {
                const c = [{ x: b.x, y: b.y }, { x: b.x + b.w, y: b.y }, { x: b.x + b.w, y: b.y + b.h }, { x: b.x, y: b.y + b.h }];
                for (let i = 0; i < 4; i++) MD_SEGS.push({ a: c[i], b: c[(i + 1) % 4] });
            });
            MD_BOX_GRID = buildMdBoxGrid(MD_HOSTS,MD_TEXTS,MD_GLYPHS,MD_SEGS);
            // 容器先于成员绘制；所有元素绘制完成后再绘制连线，避免填充色遮住原路径。
            const containers = fronts.filter(v => {
                if(roleViews.has(v) || v.kind === "InteractionOperand" || v.kind === "ImageShape")return false;
                const b = parseBounds(v.bounds);
                return b && mdStyle(refOf(v.modelElementId), v.kind).shape !== "nested" && mdHasChild(b);
            }).sort((a, b) => {
                const A = parseBounds(a.bounds), B = parseBounds(b.bounds);
                return B.w * B.h - A.w * A.h;
            });
            const containerSet = new Set(containers);
            containers.forEach(v => { body += shapeSvg(v, hl); });
            fronts.filter(v => !containerSet.has(v) && !roleViews.has(v) && v.kind !== "InteractionOperand").forEach(v => {
                body += mdStyle(refOf(v.modelElementId), v.kind).shape === "nested"
                    ? nestedShapeSvg(v, hl, depth) : shapeSvg(v, hl);
            });
            // 关系线与注释锚线都位于元素上层；除 Package 虚拟顶边适配外，源路径与折点不变。
            noteAnchors.forEach(p => { body += edgeLineSvg(p); });
            planJumps(eps);
            const treeBars = new Map();
            eps.forEach(p => {
                if (!p.tree || p.v.waypoints) return;
                const tree = p.tree, x = tree.branch[tree.branch.length - 1].x;
                const bar = treeBars.get(tree.id) || {left:tree.stemX, right:tree.stemX};
                // BaseTreeShape measures visible supplier endpoints, not its saved helper bounds.
                bar.left = Math.min(bar.left, x); bar.right = Math.max(bar.right, x);
                treeBars.set(tree.id, bar);
            });
            const paintedTrees = new Set();
            eps.forEach(p => {
                if (p.tree && !p.v.waypoints) {
                    Object.assign(p.tree, treeBars.get(p.tree.id));
                    p.paintTree = !paintedTrees.has(p.tree.id);
                    paintedTrees.add(p.tree.id);
                }
                body += edgeLineSvg(p);
            });
            /* 连线文字压在图形之上，和 MagicDraw 一致 */
            MD_LABELS = [];
            fronts.forEach(v => { body += mdSourcePinLabels(v, representedRoleLabels.get(v)); });
            eps.forEach(p => { body += edgeLabelGroup(p); });
            // Association, Role and role-name TextBox are distinct MagicDraw presentation objects.
            // Hit areas use only their actual source bounds; labels are raised above line hit strokes.
            roleGlyphs.forEach(v=>{body+=associationRoleHitSvg(v);});
            roleLabels.forEach(v=>{
                const owner=roleLabelOwners.get(v);
                body+=(owner ? '<g data-label-for="'+esc(owner)+'">' : '')+shapeSvg(v,hl)+(owner ? '</g>' : '');
            });
            // Guards stay above activations and message hit strokes, like other source labels.
            fronts.filter(v=>v.kind === "InteractionOperand").forEach(v=>{body+=shapeSvg(v,hl);});
        }
        return body;
    }
    /* DiagramShape：MagicDraw 把另一张图嵌在这个框里（契约里 modelElementId 指向一张图，
     * modelElementScope=diagram）。框内按被引图自己的坐标原样画一遍、等比缩放贴进框，
     * 图名写在左上角页签——和被引图单独打开时是同一套画法，不针对某个模型写死。 */
    function nestedShapeSvg(v, hl, depth) {
        const b = parseBounds(v.bounds);
        const el = refOf(v.modelElementId);
        const name = ((el && el.name) || String(v.label || "").trim());
        const open = '<g data-kind="element" data-eid="' + esc(v.modelElementId || "") + '" data-vid="' + esc(v.id || "") + '"' + diagramLinkAttrs(v) + '>';
        const diagramType = String((el && el.type) || "");
        const properties = mdSourceDisplay(v).properties;
        // A diagram reference's overview header has its own abbreviation switch, not the frame's.
        const overviewTitle = () => {
            if (properties.SHOW_DIAGRAM_HEADER === 'false') return '';
            const baseType = diagramType.replace(/^SysML /,'');
            const sysmlType = /^(Parametric|Internal Block|Block Definition|Requirement|Package) Diagram$/.test(baseType);
            const fullType = (sysmlType ? 'SysML ' : '') + baseType;
            const shortType = {'Parametric Diagram':'par','Internal Block Diagram':'ibd','Block Definition Diagram':'bdd',
                'Activity Diagram':'act','State Machine Diagram':'stm','Sequence Diagram':'sd','Package Diagram':'pkg','Use Case Diagram':'uc','Requirement Diagram':'req'}[baseType] || baseType;
            const owner = el && refOf(el.attributes?.context || el.attributes?.ownerOfDiagram || el.ownerId);
            const ownerType = (owner?.stereotypes || []).some(s=>/^Block$/i.test(s)) ? 'Block' : String(owner?.metaClass || '').split(':').pop().replace(/([a-z])([A-Z])/g,'$1 $2');
            const context = [properties.SHOW_CONTEXT_TYPE !== 'false' && owner ? '['+ownerType+']' : '',
                properties.SHOW_CONTEXT_NAME !== 'false' && owner ? derivedElementName(currentModel,owner,refOf) : ''].filter(Boolean).join(' ');
            return [properties.SHOW_DIAGRAM_TYPE !== 'false' ? (properties.SHOW_ABBREVIATED_TYPE === 'false' ? fullType : shortType) : '',
                context, (v.style || {}).mdDiagramNameVisible !== 'false' ? '[ '+name+' ]' : ''].filter(Boolean).join(' ');
        };
        // A saved overview scale is only a cache; the overview requires its explicit display switch.
        if (properties.SHOW_DIAGRAM_OVERVIEW_CONTENT !== "true") {
            const cx=b.x+b.w/2, icon=diagramReferenceIconBounds(v), px=icon ? icon.x : cx-13, py=icon ? icon.y : b.y+1;
            const pen=mdSourceColor(properties.PEN_COLOR)||"#424242";
            const fill=/(?:Matrix|Table)/i.test(diagramType)?"#dbe2f0":"#f2ecc7";
            const page='<path d="M0,0H20L27,7V27H0zM20,0V7H27" fill="'+fill+'" stroke="'+pen+'" stroke-width="0.8"/>';
            let glyph;
            if (/Activity/i.test(diagramType)) glyph='<circle cx="5" cy="8" r="1.5" fill="'+pen+'"/><rect x="9" y="6" width="12" height="7" rx="3"/><path d="M6,8h3M15,13v5H6v4h15v-4h-6"/>';
            else if (/Parametric/i.test(diagramType)) glyph='<path d="M3,5h7v7H3zM16,5h7v7h-7zM3,18h7v6H3zM16,18h7v6h-7zM10,8h6M6,12v6M20,12v6M10,21h6"/>';
            else if (/Internal Block/i.test(diagramType)) glyph='<path d="M6,5h15v18H6zM3,9h6v5H3zM18,15h6v5h-6zM9,12h5v6h4"/>';
            else if (/(?:Matrix|Table)/i.test(diagramType)) glyph='<path d="M3,9h20M3,16h20M10,3v21M17,8v16"/><path d="M4,10h5v5H4zM11,17h5v6h-5zM18,17h5v6h-5z" fill="#6486d8" stroke="none"/>';
            else if (/Use Case/i.test(diagramType)) glyph='<circle cx="6" cy="7" r="2"/><path d="M6,9v7M2,12h8M6,16l-3,6M6,16l3,6M10,12h4"/><ellipse cx="18" cy="12" rx="5" ry="3"/>';
            else if (/Sequence/i.test(diagramType)) glyph='<path d="M3,4h6v4H3zM17,4h6v4h-6zM6,8v16M20,8v16M6,13h14l-3,-2M20,19H6l3,-2"/>';
            else if (/Content/i.test(diagramType)) glyph='<path d="M5,8h16M5,12h16M5,16h16M5,20h16"/>';
            else if (/State/i.test(diagramType)) glyph='<rect x="5" y="7" width="16" height="14" rx="3"/><path d="M5,12h16"/>';
            else if (/Block Definition|Package/i.test(diagramType)) glyph='<path d="M8,3h10v6H8zM3,18h8v6H3zM16,18h8v6h-8zM13,9v5H7v4M13,14h7v4"/>';
            else glyph='<path d="M5,5h16v18H5zM5,11h16M5,17h16"/>';
            const nameVisible=(v.style || {}).mdDiagramNameVisible;
            const label=(nameVisible === 'false' || nameVisible == null && properties.SHOW_DIAGRAM_NAME === "false") ? "" : mdText(cx,b.y+b.h-1,name,11,"#000000","middle","bold");
            return open+'<g data-diagram-reference-icon="true" transform="translate('+px+','+py+')">'+page+
                '<g fill="none" stroke="'+pen+'" stroke-width="0.9">'+glyph+'</g></g>'+label+'</g>';
        }
        if (/^(?:Content Diagram|Requirement Table)$/i.test(diagramType)) {
            const pen = mdSourceColor(mdSourceDisplay(v).properties.PEN_COLOR) || "#424242";
            const table = /Requirement Table/i.test(diagramType);
            const pw = table ? Math.min(30, b.w - 8) : Math.min(26, b.w - 8);
            const ph = Math.min(35, b.h - (table ? 8 : 14));
            const px = b.x + (table ? 2 : (b.w - pw) / 2), py = b.y + 2, fold = 6;
            const page = '<path d="M' + px + ',' + py + 'h' + (pw - fold) + 'l' + fold + ',' + fold + 'v' + (ph - fold) + 'h-' + pw + 'z M' + (px + pw - fold) + ',' + py + 'v' + fold + 'h' + fold + '" fill="#ffffff" stroke="' + pen + '"/>';
            const lines = table
                ? '<path d="M' + (px + 4) + ',' + (py + 13) + 'h' + (pw - 8) + ' M' + (px + 4) + ',' + (py + 19) + 'h' + (pw - 8) + ' M' + (px + 4) + ',' + (py + 25) + 'h' + (pw - 8) + ' M' + (px + 10) + ',' + (py + 8) + 'v' + (ph - 12) + ' M' + (px + 18) + ',' + (py + 8) + 'v' + (ph - 12) + '" fill="none" stroke="' + pen + '" stroke-width="0.7"/>'
                : '<path d="M' + (px + 5) + ',' + (py + 13) + 'h' + (pw - 10) + ' M' + (px + 5) + ',' + (py + 18) + 'h' + (pw - 10) + ' M' + (px + 5) + ',' + (py + 23) + 'h' + (pw - 10) + '" fill="none" stroke="' + pen + '" stroke-width="0.8"/>';
            const label = table
                ? mdBoxText(name,px+pw+7,b.y+2,Math.max(20,b.w-pw-12),b.h-4,8)
                : mdText(b.x + b.w / 2, b.y + b.h - 1, mdFit(name, b.w - 2, 8), 8, "#000000", "middle");
            const header = properties.SHOW_DIAGRAM_OVERVIEW_CONTENT === 'true' ? overviewTitle() : '';
            return open + page + lines + label + (header ? mdBoxText(header,b.x+6,b.y+3,b.w-12,30,11,'bold',properties.WRAP_WORDS !== 'false') : '') + "</g>";
        }
        const fig = '<rect x="' + b.x + '" y="' + b.y + '" width="' + b.w + '" height="' + b.h +
            '" fill="' + mdPaint("#FFFFCC") + '" stroke="#99995C" stroke-width="1"/>';
        const dg = el && /^uml:Diagram$/.test(String(el.metaClass || "")) && depth < 1 ? el : null;
        const nviews = dg ? diagramViews(dg).filter(q => (!isEndpointGlyph(q) || isAssociationRoleView(q,associationRoleIdsForDiagram(q.diagramId))) && !isHiddenClassifierAttributeView(q) && !MD_FRAME_RE.test(String(q.kind || ""))) : [];
        if (!nviews.length || nviews.length > MD_NESTED_VIEW_BUDGET) {
            const header = overviewTitle();
            return open + fig + (header ? mdBoxText(header,b.x+6,b.y+3,b.w-12,b.h-6,11,'bold',properties.WRAP_WORDS !== 'false') : '') + "</g>";
        }
        MD_NESTED_VIEW_BUDGET -= nviews.length;
        const nr = contentRect(nviews, 6);
        const s = Math.min(1, (b.w - 10) / nr.w, (b.h - 36) / nr.h);
        const cid = "mdc" + MD_CLIPS.length;
        MD_CLIPS.push({ id: cid, x: b.x + 1, y: b.y + 1, w: b.w - 2, h: b.h - 2 });
        const st = mdStatePush();
        MD_DIAGRAM_SOURCE_PROPERTIES = mdDiagramProperties(diagramViews(dg));
        const inner = diagramBody(nviews, hl, nr, depth + 1);
        mdStatePop(st);
        return open + fig +
            '<g pointer-events="none" clip-path="url(#' + cid + ')"><g transform="translate(' + (b.x + 5).toFixed(1) + "," + (b.y + 32).toFixed(1) +
            ') scale(' + s.toFixed(4) + ") translate(" + (-nr.x) + "," + (-nr.y) + ')">' + inner + "</g></g>" +
            (overviewTitle() ? mdTab(b.x, b.y, b.w, overviewTitle(), "#99995C", "#E1E1C3") : '') + "</g>";
    }
    // 临时布局只驻留内存，按模型对象和图 ID 隔离；绝不写入 ParsedModel/任务/存储。
    let temporaryLayouts = new WeakMap();
    function temporaryLayout(diagramId = shownDiagramId) {
        if (!currentModel || diagramId == null) return null;
        let diagrams = temporaryLayouts.get(currentModel);
        if (!diagrams) temporaryLayouts.set(currentModel, diagrams = new Map());
        const key = String(diagramId);
        if (!diagrams.has(key)) diagrams.set(key, { offsets: new Map(), routes: new Map(), selectedEdge: null, selectedBend: null, history: [], future: [], editing: false, revision: 0 });
        return diagrams.get(key);
    }
    function movableView(v) {
        return v && !isEdgeView(v) && !isEndpointGlyph(v) && !isAssociationRoleView(v,associationRoleIdsForDiagram(v.diagramId)) && !isHiddenClassifierAttributeView(v) &&
            v.presentationKind !== "diagram-structure" && !MD_FRAME_RE.test(String(v.kind || "")) && !!parseBounds(v.bounds);
    }
    function temporaryChanged(state) { return !!(state && (state.offsets.size || state.routes.size)); }
    function layoutSnapshot(state) { return {offsets:new Map(state.offsets), routes:new Map(state.routes)}; }
    function rememberLayout(state, before) {
        state.history.push(before);
        if (state.history.length > 50) state.history.shift();
        state.future = [];
    }
    function storeTemporaryRoute(state, edgeId, points) {
        state.routes.set(String(edgeId), {points:DiagramLayout.clean(points), basis:new Map(state.offsets)});
        state.revision++;
    }
    function editTemporaryBend(edgeId, index, point) {
        const state = temporaryLayout(), diagram = currentDiagram();
        if (!state || !state.editing || !diagram) return;
        const edge = temporaryViews(diagram).find(v=>String(v.id)===String(edgeId));
        if (!edge) return;
        const points = editableEdgePoints(edge,temporaryViews(diagram));
        const next = point ? DiagramLayout.insert(points,index,point) : DiagramLayout.remove(points,index);
        if (JSON.stringify(points) === JSON.stringify(next)) return;
        rememberLayout(state,layoutSnapshot(state));
        storeTemporaryRoute(state,edgeId,next);
        state.selectedEdge=String(edgeId); state.selectedBend=null;
        repaintTemporaryDiagram();
    }
    function edgeAttachments(v, views) {
        const pts = dedupePts(edgePoints(v)), nodes = views.filter(movableView);
        const sourceEnds = isNoteAnchorView(v) ? mdSourceList(v,"mdNoteAnchorEnds") : [];
        const el = refOf(v.modelElementId), sem = semanticOf(el) || el;
        const refs = new Set([sem && sem.sourceId, sem && sem.targetId].filter(x => x != null).map(String));
        return [pts[0],pts[pts.length-1]].map((p,i) => {
            if (!p) return null;
            if (sourceEnds.length === 2 && sourceEnds[i]) return nodes.find(n => String(n.id) === String(sourceEnds[i]) && String(n.diagramId) === String(v.diagramId)) || null;
            let candidates = nodes.filter(n => refs.has(String(n.modelElementId)));
            const explicit = candidates.length > 0;
            if (!explicit) candidates = nodes;
            const ranked = candidates.map(v => {
                const b = parseBounds(v.bounds), outside = Math.hypot(Math.max(b.x-p.x,0,p.x-b.x-b.w), Math.max(b.y-p.y,0,p.y-b.y-b.h));
                return {v,b,gap:outside || Math.min(Math.abs(p.x-b.x),Math.abs(p.x-b.x-b.w),Math.abs(p.y-b.y),Math.abs(p.y-b.y-b.h))};
            }).sort((a,b)=>a.gap-b.gap || a.b.w*a.b.h-b.b.w*b.b.h);
            return ranked[0] && (explicit || ranked[0].gap <= 8) ? ranked[0].v : null;
        });
    }
    function renderPathHandles(editPoints) {
        const svg = $("#viewer-svg"), state = shownDiagramId && temporaryLayout();
        if (!svg) return;
        svg.querySelectorAll(".diagram-edit-handles").forEach(n=>n.remove());
        if (!state || !state.editing || !state.selectedEdge) return;
        const views = temporaryViews(currentDiagram());
        const v = editPoints ? {id:state.selectedEdge} : views.find(v=>String(v.id)===state.selectedEdge);
        if (!v) return;
        const root = svg.querySelector(":scope > g"), matrix = root.getScreenCTM();
        if (!matrix) return;
        const r = 5 / Math.max(.05,Math.hypot(matrix.a,matrix.b)), pts = editPoints || editableEdgePoints(v,views);
        const overlay = document.createElementNS("http://www.w3.org/2000/svg","g");
        overlay.setAttribute("class","diagram-edit-handles");overlay.setAttribute("data-edge-id",v.id);
        let html = "";
        pts.forEach((p,i)=>{
            if (i) {const a=pts[i-1], cursor=Math.abs(a.y-p.y)<.001?'ns-resize':Math.abs(a.x-p.x)<.001?'ew-resize':'move';
                html += '<rect class="edit-segment" style="cursor:'+cursor+'" data-edit-type="segment" data-edit-index="'+(i-1)+'" x="'+((a.x+p.x)/2-r)+'" y="'+((a.y+p.y)/2-r)+'" width="'+2*r+'" height="'+2*r+'" stroke-width="'+r/3+'"><title>拖动此线段；双击线段添加折弯</title></rect>';}
        });
        pts.forEach((p,i)=>{const end=i===0||i===pts.length-1;
            html += '<circle class="'+(end?'edit-endpoint':'edit-bend')+(state.selectedBend===i&&!end?' active':'')+'" data-edit-type="'+(end?'endpoint':'bend')+'" data-edit-index="'+i+'" cx="'+p.x+'" cy="'+p.y+'" r="'+r+'" stroke-width="'+r/3+'"><title>'+(end?'沿当前元素边界拖动端点':'拖动折点；双击或 Delete 删除折弯')+'</title></circle>';});
        overlay.innerHTML=html;root.appendChild(overlay);
    }
    // During a drag retain the SVG, node DOM, markers and camera. Only the
    // affected symbols and paths change; a complete render happens on release.
    function previewTemporaryDrag(drag, points) {
        const svg=$("#viewer-svg");
        if (!svg) return;
        if (!drag.preview) {
            const nodes=new Map(), edges=new Map(), labels=new Map(), sourceLabels=new Map();
            svg.querySelectorAll("g[data-vid]").forEach(n=>{
                const id=n.getAttribute("data-vid");
                if(n.getAttribute("data-kind")==="relation") edges.set(id,n);
                else nodes.set(id,{node:n,transform:n.getAttribute("transform")||""});
            });
            svg.querySelectorAll("[data-edge-label]").forEach(n=>labels.set(n.getAttribute("data-edge-label"),n));
            svg.querySelectorAll("[data-label-for]").forEach(n=>{
                const id=n.getAttribute("data-label-for");
                if(!sourceLabels.has(id))sourceLabels.set(id,[]);
                sourceLabels.get(id).push({node:n,transform:n.getAttribute("transform")||""});
            });
            const boxes=new Map();
            drag.views.filter(movableView).forEach(v=>{
                const b=parseBounds(v.bounds),id=String(v.modelElementId);b.meid=id;
                boxes.set(boxes.has(id)?id+'\u0000'+v.id:id,b);
            });
            const info=new Map();
            drag.views.filter(isEdgeView).forEach(v=>{
                const group=edges.get(String(v.id)),line=group&&group.querySelector("polyline"),raw=dedupePts(edgePoints(v));
                const old=line&&parsePoints(line.getAttribute("points"));
                if(!old||!old.length||!raw.length)return;
                const p=edgeOf(v,boxes);
                info.set(String(v.id),{reverse:Math.hypot(old[0].x-raw[0].x,old[0].y-raw[0].y)>Math.hypot(old[0].x-raw[raw.length-1].x,old[0].y-raw[raw.length-1].y),label:p&&p.label,stereo:p&&p.stereo,es:p&&p.es});
            });
            drag.preview={nodes,edges,labels,sourceLabels,info};
        }
        const patchEdge=(v,ps)=>{
            const group=drag.preview.edges.get(String(v.id)); if(!group)return;
            const info=drag.preview.info.get(String(v.id));
            if(info&&info.reverse)ps=ps.slice().reverse();
            const value=ps.map(p=>p.x+","+p.y).join(" ");
            const visible=group.querySelector(':scope > polyline');
            if(visible&&visible.getAttribute('points')===value)return;
            group.querySelectorAll("polyline").forEach(n=>n.setAttribute("points",value));
            const ink=group.querySelector('[data-edge-ink]');
            if(ink)ink.setAttribute('d',edgePathD({pts:ps}));
            const navigation=group.querySelector('[data-association-navigation]');
            if(navigation&&info&&info.es)navigation.innerHTML=associationCrossesSvg({pts:ps,es:info.es});
            const arrow=group.querySelector(":scope > path[transform]");
            if(arrow){const m=edgeMidPoint(ps);if(m)arrow.setAttribute("transform","translate("+m.x+","+m.y+") rotate("+m.deg+") scale(0.9) translate(-10,-6)");}
            const label=drag.preview.labels.get(String(v.id));
            if(label&&info)label.innerHTML=edgeLabelSvg({pts:ps,label:info.label,stereo:info.stereo});
        };
        if(drag.edgeId){
            patchEdge({id:drag.edgeId,modelElementId:drag.edge.modelElementId,label:drag.edge.label},points);
            renderPathHandles(points);
        } else {
            const movedViews=temporaryViews(drag.diagram), movedById=new Map(movedViews.map(v=>[String(v.id),v]));
            movedViews.forEach(v=>{
                const id=String(v.id);
                if(drag.ids.has(id)){
                    const item=drag.preview.nodes.get(id),now=drag.state.offsets.get(id)||{x:0,y:0},before=drag.before.offsets.get(id)||{x:0,y:0};
                    if(item)item.node.setAttribute("transform","translate("+(now.x-before.x)+","+(now.y-before.y)+") "+item.transform);
                    (drag.preview.sourceLabels.get(id)||[]).forEach(label=>label.node.setAttribute("transform",
                        "translate("+(now.x-before.x)+","+(now.y-before.y)+") "+label.transform));
                }else if(isEdgeView(v))patchEdge(v,dedupePts(isNoteAnchorView(v) ? noteAnchorDisplayPoints(v,movedById) : edgePoints(v)));
            });
        }
        const roleIds=associationRoleIdsForDiagram(drag.diagram.id),beforeViews=new Map(drag.views.map(v=>[String(v.id),v]));
        temporaryViews(drag.diagram).forEach(v=>{
            if(!isAssociationRoleView(v,roleIds))return;
            const item=drag.preview.nodes.get(String(v.id)),before=beforeViews.get(String(v.id));
            const a=before&&parseBounds(before.bounds),b=parseBounds(v.bounds);
            if(item&&a&&b)item.node.setAttribute('transform','translate('+(b.x-a.x)+','+(b.y-a.y)+') '+item.transform);
        });
        // Recompute display bridges on every drag frame, including unchanged crossing neighbours.
        // The transparent hit polylines retain the exact editable source/temporary routes.
        const displayEdges=[];
        drag.preview.edges.forEach(group=>{
            const raw=group.querySelector('polyline'),ink=group.querySelector('[data-edge-ink]');
            const pts=raw&&parsePoints(raw.getAttribute('points'));
            if(ink&&pts&&pts.length>1&&group.getAttribute('data-bridge-edge')!=='false')displayEdges.push({pts,ink,group});
        });
        planJumps(displayEdges);
        displayEdges.forEach(p=>{
            const d=edgePathD(p);p.ink.setAttribute('d',d);
            p.group.querySelectorAll('.diagram-status-mark path').forEach(mark=>mark.setAttribute('d',d));
        });
    }
    // Attach only by explicit source end IDs. Ambiguous/missing references stay unchanged.
    function followAssociationRoleViews(source, moved) {
        const byId=new Map(moved.map(v=>[String(v.id),v])), deltas=new Map();
        source.filter(isEdgeView).forEach(edge=>{
            const before=dedupePts(edgePoints(edge)), after=dedupePts(edgePoints(byId.get(String(edge.id))||edge));
            if(before.length<2||after.length<2)return;
            mdSourceList(edge,"mdAssociationEnds").forEach(end=>{
                if(!end.id||!['start','end'].includes(end.at))return;
                const a=end.at==='start'?before[0]:before[before.length-1],b=end.at==='start'?after[0]:after[after.length-1];
                const id=String(end.id),d={x:b.x-a.x,y:b.y-a.y};
                deltas.set(id,deltas.has(id)?null:d);
            });
        });
        const roles=associationRoleIdsForDiagram(source[0]&&source[0].diagramId);
        return moved.map(v=>{
            if(!isAssociationRoleView(v,roles))return v;
            const d=deltas.get(String(v.modelElementId)),b=parseBounds(v.bounds);
            return d&&b&&(d.x||d.y)?Object.assign({},v,{bounds:[b.x+d.x,b.y+d.y,b.w,b.h].join(',')}):v;
        });
    }
    function temporaryViews(diagram) {
        const source = diagramViews(diagram), state = temporaryLayout(diagram.id);
        if (!state || !temporaryChanged(state)) return source;
        const offset = id => state.offsets.get(String(id)) || { x: 0, y: 0 };
        const moved=source.map(v => {
            if (movableView(v)) {
                const d = offset(v.id), b = parseBounds(v.bounds);
                return d.x || d.y ? Object.assign({}, v, { bounds: [b.x + d.x, b.y + d.y, b.w, b.h].join(",") }) : v;
            }
            if (!isEdgeView(v)) return v;
            const pts = dedupePts(edgePoints(v));
            if (pts.length < 2) return v;
            if(!state.attachments)state.attachments=new Map();
            let anchors=state.attachments.get(String(v.id));
            if(!anchors){anchors=edgeAttachments(v,source);state.attachments.set(String(v.id),anchors);}
            const route = state.routes.get(String(v.id));
            const base = route ? route.points : pts;
            const delta = node => {
                const d = node ? offset(node.id) : {x:0,y:0};
                const old = route && node && route.basis.get(String(node.id)) || {x:0,y:0};
                return {x:d.x-old.x,y:d.y-old.y};
            };
            const first = delta(anchors[0]), last = delta(anchors[1]);
            if (!route && !(first.x || first.y || last.x || last.y)) return v;
            const moved = DiagramLayout.follow(base, first, last);
            return Object.assign({}, v, { waypoints: moved.map(p => p.x + "," + p.y).join(";") }, route ? {mdTemporaryRoute:true} : {});
        });
        return followAssociationRoleViews(source,moved);
    }
    function updateTemporaryControls() {
        const state = shownDiagramId ? temporaryLayout() : null;
        const toggle = $("#btn-adjust-view"), undo = $("#btn-adjust-undo"), redo = $("#btn-adjust-redo"), reset = $("#btn-adjust-reset"), status = $("#view-adjust-status");
        if (toggle) { toggle.disabled = !state; toggle.setAttribute("aria-pressed", String(!!(state && state.editing))); toggle.textContent = state && state.editing ? "结束调整" : "调整视图"; }
        if (undo) undo.disabled = !state || !state.history.length;
        if (redo) redo.disabled = !state || !state.future.length;
        if (reset) reset.disabled = !temporaryChanged(state);
        if (status) {
            status.textContent = temporaryChanged(state) ? "已调整" : state && state.editing ? "调整中" : "原图";
            status.title = status.textContent + "；临时调整不保存到模型，校验始终使用原图";
            status.classList.toggle("adjusted", !!(temporaryChanged(state)));
        }
        const stage = $("#viewer-stage");
        if (stage) stage.classList.toggle("adjusting", !!(state && state.editing));
        if(stage&&!(state&&state.editing))stage.querySelectorAll("g[data-kind='relation'][data-vid]").forEach(n=>n.style.removeProperty('cursor'));
        const title = $("#viewer-title .layout-caption");
        if (title) title.textContent = temporaryChanged(state) ? "临时布局" : "原始布局";
        renderPathHandles();
    }
    function repaintTemporaryDiagram() {
        const diagram = currentDiagram(), stage = $("#viewer-stage"), svg = $("#viewer-svg");
        if (!diagram || !stage || !svg) return;
        const origin = svg.querySelector(":scope > g");
        const before = origin && origin.getScreenCTM();
        stage.innerHTML = buildDiagramSvg(diagram);
        applyViewer();
        const after = $("#viewer-svg").querySelector(":scope > g").getScreenCTM();
        if (before && after) { viewer.tx += before.e - after.e; viewer.ty += before.f - after.f; applyViewer(); }
        refreshDiagramMarks();
        updateTemporaryControls();
    }
    function restoreTemporaryDiagram(diagramId, notify) {
        const state = temporaryLayout(diagramId);
        if (!state) return;
        const changed = temporaryChanged(state);
        state.offsets.clear(); state.routes.clear(); state.selectedEdge = null; state.selectedBend = null; state.history = []; state.future = []; state.editing = false; state.revision++;
        if (String(diagramId) === String(shownDiagramId)) {
            if (changed) repaintTemporaryDiagram();
            updateTemporaryControls();
        }
        if (changed && notify) showToast("已恢复原始布局，按原图定位校验问题", "info");
    }
    function diagramSupportNotice(diagram) {
        return /(?:Matrix|Table)$/i.test(String(diagram && diagram.type || ""))
            ? "当前查看器尚未支持此类矩阵/表格内容，请在 MagicDraw 中查看" : "";
    }
    function mdDiagramProperties(views) {
        return Object.assign({}, ...views.filter(v => MD_FRAME_RE.test(String(v.kind || '')))
            .map(v => mdSourceDisplay(v).properties));
    }
    function buildDiagramSvg(diagram) {
        MD_NESTED_VIEW_BUDGET = 600;
        const cacheKey="layout:" + temporaryLayout(diagram.id).revision + "|" + String(viewer.hl&&viewer.hl.kind?viewer.hl.kind+":"+viewer.hl.id:"")+
            "|"+(MD_NESTED_VIEW_BUDGET===600?"outer":"nested:"+MD_NESTED_VIEW_BUDGET);
        const cached=DIAGRAM_SVG_CACHE.get(diagram);
        if(cached&&cached.model===currentModel&&cached.key===cacheKey)return cached.svg;
        const views = temporaryViews(diagram).filter(v => !isHiddenClassifierAttributeView(v) &&
            (!isEndpointGlyph(v) || isAssociationRoleView(v,associationRoleIdsForDiagram(v.diagramId))));
        MD_DIAGRAM_SOURCE_PROPERTIES = mdDiagramProperties(views);
        const rect = contentRect(views);
        const hl = (viewer.hl && (viewer.hl.kind === "element" || viewer.hl.kind === "relation")) ? viewer.hl.id : null;
        const dx = -rect.x, dy = -rect.y;
        MD_CLIPS = [];
        mdGradUsed = new Set();
        mdSrcGradFills = new Set();
        mdDefGradFills = new Set();
        MD_NESTED_VIEW_BUDGET = 600;
        const notice = diagramSupportNotice(diagram);
        const body = (views.length ? diagramBody(views, hl, rect, 0) : "") + (notice
            ? '<text data-viewer-limitation="unsupported-diagram" x="' + (rect.x + rect.w / 2) + '" y="' +
              (rect.y + rect.h / 2) + '" text-anchor="middle" font-size="12" fill="#686B65">' + esc(notice) + '</text>' : "");
        /* 原生 SVG 的渐变起止点分别位于符号左上与右下角。显式源色与默认色各写各的 defs：
         * mdgs… 用原生提亮第二色，mdg… 保留原调色板 / mdMix，同色同大小写也不会互相污染。 */
        const gradDef = (id, f, end) =>
            '<linearGradient id="' + id + '" x1="0" y1="0" x2="1" y2="1">' +
            '<stop offset="0" stop-color="' + f + '"/>' +
            '<stop offset="1" stop-color="' + end + '"/></linearGradient>';
        const grads = [...mdDefGradFills].map(f => gradDef('mdg' + f.slice(1), f,
                ({'#DDCD9E':'#FFFFE1','#FEEBE8':'#ffffff','#F4F4F4':'#ffffff','#D4DDFF':'#ffffff','#FFF0B4':'#ffffff','#FFCC99':'#FFFFDA'}[f.toUpperCase()] || mdMix(f, 0.95)))).join("") +
            [...mdSrcGradFills].map(f => gradDef('mdgs' + f.slice(1), f, mdGradientEnd(f))).join("");
        mdGradUsed = null;
        mdSrcGradFills = null;
        mdDefGradFills = null;
        const marker = (id, d, refX, size) => {
            const mw = size || 9;
            /* refX 单独给：菱形要把尖角压在端点上（refX=1），三角形/开口箭头压在箭尖。
             * 箭头 path 的尖端在 x=11，所以 refX 用 11（不是 10）——refX=10 会让尖端比端点
             * 多伸出 1 个 viewBox 单位，渲染后箭头尖端戳进目标框的填充色里约 3px，看起来
             * 就是「箭头被模块挡住」。别再往 extra 里塞 refX——同一标签出现两次 refX 是非法 XML。 */
            return '<marker id="' + id + '" viewBox="0 0 12 12" refX="' + (refX == null ? 11 : refX) + '" refY="6" markerWidth="' + mw + '" markerHeight="' + mw + '" orient="auto-start-reverse">' + d + "</marker>";
        };
        const svg='<svg id="viewer-svg" xmlns="http://www.w3.org/2000/svg" width="' + rect.w + '" height="' + rect.h + '" viewBox="0 0 ' + rect.w + ' ' + rect.h + '" font-family="Arial, \'Microsoft YaHei\', sans-serif">' +
            '<defs>' +
            grads +
            MD_CLIPS.map(c => '<clipPath id="' + c.id + '"><rect x="' + c.x + '" y="' + c.y + '" width="' + c.w + '" height="' + c.h + '"/></clipPath>').join("") +
            '<filter id="mdShadow" x="-20%" y="-20%" width="150%" height="150%"><feDropShadow dx="2" dy="2" stdDeviation="0.2" flood-color="#b2b2b2" flood-opacity="1"/></filter>' +
            marker("mdArrowFill", '<path d="M0,0.5L11,6L0,11.5z" fill="context-stroke"/>') +
            marker("mdArrowOpen", '<path d="M0,0L11,6L0,12" fill="none" stroke="context-stroke" stroke-width="1.2"/>', null, 7.5) +
            marker("mdTriangle", '<path d="M0.5,1L11,6L0.5,11z" fill="#ffffff" stroke="context-stroke" stroke-width="1.2"/>') +
            '<marker id="mdContainment" viewBox="-1 -1 10 10" refX="8" refY="4" markerWidth="10" markerHeight="10" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><circle cx="4" cy="4" r="3" fill="#ffffff" stroke="context-stroke" stroke-width="0.8"/><path d="M2,4H6M4,2V6" fill="none" stroke="context-stroke" stroke-width="0.8"/></marker>' +
            '<marker id="mdNonNavigable" viewBox="-1 -1 8 10" refX="6" refY="4" markerWidth="8" markerHeight="10" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path d="M1,0L5,8M1,8L5,0" fill="none" stroke="context-stroke" stroke-width="0.8"/></marker>' +
            '<marker id="mdDiamondFill" viewBox="0 0 14 6" refX="14" refY="3" markerWidth="14" markerHeight="6" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path d="M0,3L7,0L14,3L7,6z" fill="context-stroke"/></marker>' +
            '<marker id="mdDiamondOpen" viewBox="-1 -1 16 8" refX="14" refY="3" markerWidth="16" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto-start-reverse"><path d="M0,3L7,0L14,3L7,6z" fill="#ffffff" stroke="context-stroke" stroke-width="0.8"/></marker>' +
            associationCompoundMarkerDefs() +
            '</defs>' +
            '<rect x="0" y="0" width="' + rect.w + '" height="' + rect.h + '" fill="#ffffff"/>' +
            '<g transform="translate(' + dx + ',' + dy + ')">' + body + '</g></svg>';
        DIAGRAM_SVG_CACHE.set(diagram,{model:currentModel,key:cacheKey,svg:svg});
        return svg;
    }
    function showDiagram(diagram) {
        const title = $("#viewer-title");
        const empty = $("#viewer-empty");
        const stage = $("#viewer-stage");
        if (!diagram) {
            shownDiagramId = null;
            if (title) title.innerHTML = "图查看器 <span class='muted'>未打开任何图</span>";
            if (empty) empty.style.display = "flex";
            if (stage) stage.style.display = "none";
            updateTemporaryControls();
            return;
        }
        const svgHtml = buildDiagramSvg(diagram);
        shownDiagramId = String(diagram.id);
        shownDiagramHighlight = JSON.stringify(viewer.hl || null);
        if (stage) {
            stage.innerHTML = svgHtml;
            stage.style.display = "flex";
            refreshDiagramMarks();
        }
        if (empty) empty.style.display = "none";
        const sourceViews = diagramViews(diagram);
        const viewCount = sourceViews.length;
        const missingRoutes = sourceViews.filter(v => !isEndpointGlyph(v) && isEdgeView(v) && dedupePts(edgePoints(v)).length < 2).length;
        if (title) {
            title.innerHTML = esc(diagram.name || diagram.id) +
                " <span class='muted'>" + esc(cnDiagramType(diagram.type || "Diagram")) + " · " +
                viewCount + " 个视图（<span class='layout-caption'>原始布局</span>）" +
                (missingRoutes ? " · " + missingRoutes + " 条连线缺少有效路径，未绘制" : "") + "</span>";
            if (diagramSupportNotice(diagram)) title.innerHTML += " <span class='muted'> · 矩阵/表格内容尚未支持</span>";
        }
        resetViewer();
        updateTemporaryControls();
    }

    /* ---------- 图标签条：一次可打开多张图，切换时恢复各自的缩放状态 ---------- */
    const DOCS = { tabs: [], active: null };

    function saveDocs() {
        try {
            Store.save(Store.KEY_OPEN_DOCS, { tabs: DOCS.tabs.map(t => ({ id: t.id, name: t.name, view: t.view })), active: DOCS.active });
        } catch (e) { /* 忽略 */ }
    }
    function restoreDocs() {
        if (!currentModel) return;
        const saved = Store.load(Store.KEY_OPEN_DOCS);
        if (!saved || !Array.isArray(saved.tabs)) return;
        const restored = [];
        for (const t of saved.tabs) {
            if (!t || !t.id) continue;
            if (findDiagram(t.id)) restored.push({ id: String(t.id), name: t.name, view: t.view || null });
        }
        if (!restored.length) return;
        DOCS.tabs = restored;
        const act = saved.active && findDiagram(saved.active) ? String(saved.active) : restored[restored.length - 1].id;
        DOCS.active = act;
        const d = findDiagram(act);
        if (d) showDiagram(d);
        renderDocTabs();
    }

    function findDiagram(id) {
        return ((currentModel && currentModel.diagrams) || []).find(d => String(d.id) === String(id)) || null;
    }
    function docTabOf(id) {
        return DOCS.tabs.find(t => t.id === String(id)) || null;
    }
    function syncDocScrollButtons() {
        const el = $("#doc-tabs");
        const left = $("#doc-scroll-left");
        const right = $("#doc-scroll-right");
        if (!el || !left || !right) return;
        const max = Math.max(0, el.scrollWidth - el.clientWidth);
        const hasOverflow = max > 2;
        left.hidden = !hasOverflow;
        right.hidden = !hasOverflow;
        left.disabled = !hasOverflow || el.scrollLeft <= 1;
        right.disabled = !hasOverflow || el.scrollLeft >= max - 1;
    }

    function revealActiveDocTab() {
        const el = $("#doc-tabs");
        if (!el) return;
        const tab = el.querySelector(".doctab.active");
        if (!tab) return;
        const left = tab.offsetLeft;
        const right = left + tab.offsetWidth;
        if (left < el.scrollLeft) el.scrollLeft = left;
        else if (right > el.scrollLeft + el.clientWidth) el.scrollLeft = right - el.clientWidth;
        syncDocScrollButtons();
    }

    function scrollDocTabs(direction) {
        const el = $("#doc-tabs");
        if (!el) return;
        const step = Math.max(180, Math.round(el.clientWidth * 0.72));
        el.scrollBy({ left: direction * step, behavior: "smooth" });
        setTimeout(syncDocScrollButtons, 260);
    }
    function renderDocTabs() {
        const el = $("#doc-tabs");
        if (!el) return;
        if (!DOCS.tabs.length) {
            el.innerHTML = "<span class='dt-empty'>" + ico("diagram") + " 尚未打开任何图</span>";
            syncDocScrollButtons();
            return;
        }
        el.innerHTML = DOCS.tabs.map(t => {
            const d = findDiagram(t.id);
            const kind = d ? (diagramShort(d.type) || "图") : "图";
            const name = (d && (d.name || d.id)) || t.name || "未命名图";
            // 图名本身已带 IBD_/BDD_ 前缀时不再重复显示类型角标
            const dup = name.slice(0, kind.length).toUpperCase() === kind.toUpperCase();
            return "<span class='doctab" + (t.id === DOCS.active ? " active" : "") + "' data-doc='" + esc(t.id) + "' title='" + esc(name + " · " + kind) + "'>" +
                (dup ? "" : "<span class='dt-kind'>" + esc(kind) + "</span>") +
                "<span class='dt-name'>" + esc(name) + "</span>" +
                "<span class='dt-close' data-close-doc='" + esc(t.id) + "' title='关闭'>" + ico("close") + "</span>" +
                "</span>";
        }).join("");
        requestAnimationFrame(() => { revealActiveDocTab(); syncDocScrollButtons(); });
    }
    function rememberView() {
        const t = docTabOf(DOCS.active);
        if (t) t.view = { zoom: viewer.zoom, tx: viewer.tx, ty: viewer.ty };
        saveDocs();
    }
    function applyView(v) {
        viewer.zoom = v.zoom; viewer.tx = v.tx; viewer.ty = v.ty;
        applyViewer();
    }
    function activateDoc(tab) {
        const d = findDiagram(tab.id);
        if (!d) { showToast("模型中已不存在该图", "error"); closeDoc(tab.id); return; }
        if (DOCS.active !== tab.id) rememberView();
        DOCS.active = tab.id;
        showDiagram(d);
        if (tab.view) applyView(tab.view);
        renderDocTabs();
        saveDocs();
    }
    function openDiagram(diagram) {
        if (!diagram) return;
        const id = String(diagram.id);
        if (DOCS.active === id && String(shownDiagramId) === id) {
            refreshDiagramMarks();
            shownDiagramHighlight = JSON.stringify(viewer.hl || null);
            return;
        }
        let tab = docTabOf(id);
        if (!tab) {
            rememberView();
            tab = { id: id, name: diagram.name || diagram.id, view: null };
            DOCS.tabs.push(tab);
            DOCS.active = id;
            showDiagram(diagram);
            tab.view = { zoom: viewer.zoom, tx: viewer.tx, ty: viewer.ty };
            renderDocTabs();
            saveDocs();
            return;
        }
        activateDoc(tab);
    }
    function closeDoc(id) {
        const sid = String(id);
        const i = DOCS.tabs.findIndex(t => t.id === sid);
        if (i < 0) return;
        DOCS.tabs.splice(i, 1);
        if (DOCS.active === sid) {
            const next = DOCS.tabs[Math.min(i, DOCS.tabs.length - 1)];
            DOCS.active = null;
            if (next) activateDoc(next);
            else { showDiagram(null); renderDocTabs(); saveDocs(); }
        } else {
            renderDocTabs();
            saveDocs();
        }
    }
    function resetDocs() {
        DOCS.tabs = [];
        DOCS.active = null;
        saveDocs();
        renderDocTabs();
    }
    function initDocTabs() {
        const el = $("#doc-tabs");
        if (!el || el.__bound) return;
        el.__bound = true;
        const left = $("#doc-scroll-left");
        const right = $("#doc-scroll-right");
        if (left && !left.__docBound) {
            left.__docBound = true;
            left.addEventListener("click", () => scrollDocTabs(-1));
        }
        if (right && !right.__docBound) {
            right.__docBound = true;
            right.addEventListener("click", () => scrollDocTabs(1));
        }
        el.addEventListener("scroll", syncDocScrollButtons, { passive: true });
        el.addEventListener("wheel", e => {
            if (el.scrollWidth <= el.clientWidth + 2) return;
            const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
            if (!delta) return;
            e.preventDefault();
            el.scrollLeft += delta;
            syncDocScrollButtons();
        }, { passive: false });
        el.addEventListener("click", e => {
            const close = e.target.closest("[data-close-doc]");
            if (close) { closeDoc(close.dataset.closeDoc); return; }
            const tab = e.target.closest("[data-doc]");
            if (!tab) return;
            const t = docTabOf(tab.dataset.doc);
            if (t) activateDoc(t);
        });
        renderDocTabs();
    }

    /* ---------- 属性面板：展示当前选中对象，子引用可点击跳转 ---------- */
    function propRow(k, v, valueHtml) {
        const empty = v == null || (typeof v === "string" && !v.trim()) || (Array.isArray(v) && !v.length);
        return "<div class='prop'><span class='pk' title='" + esc(k) + "'>" + esc(k) + "</span>" +
            "<span class='pv" + (empty ? " empty" : "") + "'" + (empty ? " title='当前导入数据未提供此值'" : "") + ">" +
            (empty ? "—" : valueHtml == null ? esc(typeof v === "object" ? JSON.stringify(v) : v) : valueHtml) + "</span></div>";
    }
    const PROP_REFERENCE_FIELDS = new Set(("type association behavior operation method specification signal event role partWithPort parameter represents general specific source target client supplier memberEnd ownedEnd contract classifier covered redefinedProperty subsettedProperty redefinedPort definingFeature instance ownerId sourceId targetId").split(" "));
    const PROP_REFERENCE_LISTS = new Set(("client supplier memberEnd ownedEnd classifier covered redefinedProperty subsettedProperty redefinedPort").split(" "));
    const PROP_ATTRIBUTE_INDEX = new WeakMap();
    function propTypeNames(o) {
        return [o.metaClass].concat(o.stereotypes || []).map(type => String(type || "").split(":").pop().toLowerCase());
    }
    function propAttributeGroup(kind, o) {
        return JSON.stringify([kind, String(o.metaClass || "").toLowerCase(), (o.stereotypes || []).map(String).sort(),
            kind === "diagram" ? o.type : kind === "relation" ? [o.kind, o.relationOrigin] : null]);
    }
    function propAttributeKeys(kind, o) {
        // Optional XML attributes disappear from the input, not from this view.
        // Cache fields observed on the same metaclass/stereotypes, keeping unrelated
        // categories (for example Block and Requirement) out of each other's panel.
        let groups = PROP_ATTRIBUTE_INDEX.get(currentModel);
        if (!groups) {
            groups = new Map();
            for (const [itemKind, items] of [["element", currentModel.elements], ["relation", currentModel.relations], ["diagram", currentModel.diagrams]]) {
                for (const item of items || []) {
                    const group = propAttributeGroup(itemKind, item);
                    if (!groups.has(group)) groups.set(group, new Set());
                    Object.keys(item.attributes || {}).forEach(key => groups.get(group).add(key));
                }
            }
            PROP_ATTRIBUTE_INDEX.set(currentModel, groups);
        }
        const fields = new Set(["xmi:type", "xmi:id", "name", "visibility"]);
        const types = propTypeNames(o);
        const property = types.some(type => /^(property|port|proxyport|fullport|flowport|partproperty|referenceproperty|valueproperty|constraintproperty|constraintparameter|flowproperty)$/.test(type));
        if (property || types.some(type => /^(parameter|pin|inputpin|outputpin|valuepin|actioninputpin|objectnode|activityparameternode|centralbuffernode|datastorenode)$/.test(type))) {
            fields.add("type"); fields.add("lower"); fields.add("upper");
        }
        if (property) { fields.add("aggregation"); fields.add("association"); }
        if (types.some(type => /^(parameter|flowproperty|flowport)$/.test(type))) fields.add("direction");
        if (types.includes("callbehavioraction")) fields.add("behavior");
        if (types.includes("connectorend")) { fields.add("role"); fields.add("partWithPort"); }
        for (const key of groups.get(propAttributeGroup(kind, o)) || []) fields.add(key);
        Object.keys(o.attributes || {}).forEach(key => fields.add(key));
        return Array.from(fields);
    }
    function propReferenceRow(key, value) {
        const values = Array.isArray(value) ? value : PROP_REFERENCE_LISTS.has(key) ? String(value ?? "").trim().split(/\s+/) : [value];
        const html = values.map(raw => {
            const id = String(raw ?? "");
            const ref = modelRefById(currentModel, id) || (id.startsWith("#") ? modelRefById(currentModel, id.slice(1)) : null);
            if (!ref) return esc(id); // Do not hide unresolved/external references or guess by name.
            const name = derivedElementName(currentModel, ref.o) || ref.name || id;
            const title = "原始引用：" + id + (ref.o && ref.o.qualifiedName ? "\n限定名：" + ref.o.qualifiedName : "");
            return "<a href='#' data-ref-kind='" + esc(ref.kind) + "' data-ref-id='" + esc(ref.id) + "' title='" + esc(title) + "'>" + esc(name) + "</a>";
        }).join("、");
        return propRow(key, value, html);
    }
    function propAttributeRow(key, value) {
        return PROP_REFERENCE_FIELDS.has(key) || /Ids?$/.test(key) ? propReferenceRow(key, value) : propRow(key, value);
    }
    function propGroup(name, iconName, inner) {
        return "<div class='prop-group'><div class='pg-head'>" + ico(iconName) + "<span>" + esc(name) + "</span>" +
            "<span class='pg-caret'>▾</span></div><div class='pg-body'>" + inner + "</div></div>";
    }
    function refLinks(ids, kind) {
        if (!ids || !ids.length) return "<div class='prop'><span class='pk'></span><span class='pv empty'>—</span></div>";
        return "<ul class='prop-list'>" + ids.map(id => {
            const o = modelRefById(currentModel, id);
            const sid = String(id);
            const label = o ? o.name : sid;
            const k = o ? o.kind : (kind || "element");
            // 只有解析出可读名、且 ID 本身是人能看懂的模型 ID 时才附带 ID；
            // 绘图边的 diagram-link:uuid 附上去等于同一行念两遍。
            const showId = label !== sid && !(o && o.synthetic);
            // 用模型树同一套图标，别在属性面板里另画一套方框项目符号
            const raw = (o && o.o) || {};
            const ic = treeIconCls({ kind: k, o: raw });
            return "<li><span class='ic " + ic + "'>" + treeIconSvg(ic) + "</span>" +
                "<a href='#' data-ref-kind='" + esc(k) + "' data-ref-id='" + esc(sid) + "'>" +
                esc(label) + "</a>" + (showId ? " <span class='muted'>" + esc(sid) + "</span>" : "") + "</li>";
        }).join("") + "</ul>";
    }
    function associationPropertyRoles(relation) {
        if(!/(^|:)Association$/.test(String(relation.metaClass||relation.kind||'')))return [];
        const views=(currentModel.views||[]).filter(v=>String(v.modelElementId)===String(relation.id)||
            String(v.style&&v.style.mdSemanticId)===String(relation.id));
        const view=views.find(v=>String(v.diagramId)===String(shownDiagramId))||views[0];
        const metadata=view?mdSourceList(view,'mdAssociationEnds'):[];
        const semanticId=view&&view.style&&view.style.mdSemanticId;
        const semantic=semanticId&&(currentModel.relations||[]).find(r=>String(r.id)===String(semanticId));
        const ids=Array.from(new Set([...(relation.endIds||[]),...((semantic&&semantic.endIds)||[]),...metadata.map(end=>end.id)]
            .filter(id=>id!=null&&String(id).trim()).map(String)));
        return ids.map(id=>{
            const ref=modelRefById(currentModel,id),role=ref&&ref.kind==='element'?ref.o:null;
            const source=metadata.find(end=>String(end.id)===id)||{};
            const attrs=role&&role.attributes||{};
            return {id,name:role&&role.name!=null?role.name:source.name||'',
                type:Object.prototype.hasOwnProperty.call(attrs,'type')?attrs.type:source.type,
                resolved:!!role};
        });
    }
    function associationPropertyRolesHtml(relation) {
        return associationPropertyRoles(relation).map((role,index)=>{
            const name=String(role.name||'').trim()||'(未命名)';
            const link=role.resolved?"<a href='#' data-ref-kind='element' data-ref-id='"+esc(role.id)+"' title='"+esc(role.id)+"'>"+esc(name)+"</a>":null;
            return "<div data-association-role-id='"+esc(role.id)+"'>"+
                propGroup('Role '+(index+1)+'：'+esc(name),'props',propRow('role',name,link)+propReferenceRow('type',role.type))+"</div>";
        }).join('');
    }
    function renderProps(kind, id) {
        const el = $("#rtab-props");
        if (!el) return;
        const view = (currentModel && currentModel.views || []).find(v => String(v.id) === String(id)) ||
            diagramViews(currentDiagram()).find(v => String(v.id) === String(id));
        if (view && view.kind === "Note") {
            el.innerHTML = propGroup("图形注释", "box", propRow("视图 ID", view.id) +
                propRow("正文", (view.style || {}).mdSourceText || "") + propRow("原始位置", view.bounds));
            return;
        }
        if (view && view.modelElementScope === "external") {
            el.innerHTML = propGroup("外部引用", "box", propRow("名称", (view.style || {}).mdReferenceName || "(未命名)") +
                propRow("视图 ID", view.id) + propRow("元类", view.kind) +
                propRow("源引用", (view.style || {}).mdReferenceHref || (view.style || {}).mdReferencePath || view.modelElementId));
            return;
        }
        const ref = modelRefById(currentModel, id);
        if (!ref) { clearProps("在左侧模型树中选择一个元素、关系或图"); return; }
        const o = ((kind === "element" ? currentModel.elements : kind === "relation" ? currentModel.relations : currentModel.diagrams) || [])
            .find(x => String(x.id) === String(id)) || {};
        const src = (currentModel && currentModel.source) || {};
        let html = propGroup("基本信息", "box",
            propRow("名称", derivedElementName(currentModel, o) || "(未命名)") +
            propRow("ID", o.id) +
            propRow("元类", cnType(o.metaClass) + (o.metaClass ? "（" + o.metaClass + "）" : "")) +
            (kind === "relation" ? propRow("关系种类", o.kind ? cnType(o.kind) + "（" + o.kind + "）" : null) : "") +
            (kind === "diagram" ? propRow("图类型", o.type ? diagramShort(o.type) + "（" + o.type + "）" : null) : "") +
            propRow("限定名", o.qualifiedName) +
            propRow("构造型", (o.stereotypes || []).map(s => cnType(s) + "（" + s + "）").join("、")) +
            propReferenceRow("所有者", o.ownerId || "(根)"));
        const kids = (o.childrenIds || []);
        html += propGroup("包含的元素 (" + kids.length + ")", "tree", refLinks(kids));
        if (kind === "relation") {
            const ends = [];
            (o.sourceIds || (o.sourceId ? [o.sourceId] : [])).forEach(x => ends.push(x));
            (o.targetIds || (o.targetId ? [o.targetId] : [])).forEach(x => ends.push(x));
            html += propGroup("端点", "diagram", refLinks(ends));
            html += associationPropertyRolesHtml(o);
        }
        if (kind === "diagram") {
            const vs = diagramViews(o);
            html += propGroup("视图 (" + vs.length + ")", "layers",
                "<div class='prop'><span class='pk'>视图数</span><span class='pv'>" + vs.length + "</span></div>" +
                "<div class='prop'><span class='pk'>视图 ID 数</span><span class='pv'>" + ((o.viewIds || []).length) + "</span></div>");
        }
        const attrs = propAttributeKeys(kind, o);
        html += propGroup("属性表 (" + attrs.length + ")", "props",
            attrs.map(k => propAttributeRow(k, (o.attributes || {})[k])).join(""));
        html += propGroup("来源", "folder",
            propRow("文件", src.fileName) +
            propRow("XPath", o.sourceXPath));
        el.innerHTML = html;
        el.querySelectorAll(".pg-head").forEach(h => {
            h.addEventListener("click", () => {
                const g = h.parentElement;
                g.classList.toggle("closed");
                h.querySelector(".pg-caret").textContent = g.classList.contains("closed") ? "▸" : "▾";
            });
        });
    }
    function clearProps(hint) {
        const el = $("#rtab-props");
        if (el) el.innerHTML = "<div class='props-empty'>" + ico("props", "big") + "<div>" + esc(hint || "尚未选中对象") + "</div></div>";
    }
    /**
     * 选中模型树里的一个节点：高亮 + 渲染属性面板 + （按需）打开对应图。
     *
     * @param opts.restoring 会话恢复专用。只还原高亮与属性，**不去动图标签**。
     *        见下面 diagram 分支里的说明（2026-10-21 用户反馈的「关光图又自己冒出来」）。
     */
    function selectTreeItem(kind, id, opts) {
        if (!(opts && opts.issueFocus)) focusedIssueIndex = null;
        const restoring = !!(opts && opts.restoring);
        const model = currentModel;
        if (!model) return;
        const diagrams = model.diagrams || [];
        const views = model.views || [];
        let diagram = null;
        let targetView = null;
        const findById = (list, key) => list.find(x => String(x[key]) === String(id));
        const graphicViewsFor = elementId => views.filter(v => String(v.modelElementId) === String(elementId) ||
            (isEdgeView(v) && relationViewSemanticId(v) === String(elementId)))
            .sort((a, b) => Number(!!(b.bounds || b.waypoints)) - Number(!!(a.bounds || a.waypoints)));
        const childrenByOwner = new Map();
        (model.elements || []).forEach(element => {
            const key = String(element.ownerId);
            if (!childrenByOwner.has(key)) childrenByOwner.set(key, []);
            childrenByOwner.get(key).push(element);
        });

        if (kind === "diagram") {
            diagram = findById(diagrams, "id");
        } else if (kind === "element") {
            targetView = graphicViewsFor(id).find(v => String(v.diagramId) === String(shownDiagramId)) || graphicViewsFor(id)[0] || null;
            if (targetView) diagram = diagrams.find(d => String(d.id) === String(targetView.diagramId));
            if (!diagram) diagram = diagrams.find(d => String(d.ownerId) === String(id)) || null;
            if (!diagram) {
                const elements = model.elements || [];
                const queue = [String(id)], seen = new Set(queue);
                while (queue.length && !diagram) {
                    const ownerId = queue.shift();
                    for (const child of childrenByOwner.get(ownerId) || []) {
                        if (seen.has(String(child.id))) continue;
                        seen.add(String(child.id));
                        const childView = graphicViewsFor(child.id)[0];
                        if (childView) {
                            diagram = diagrams.find(d => String(d.id) === String(childView.diagramId));
                            if (diagram) { targetView = childView; break; }
                        }
                        queue.push(String(child.id));
                    }
                }
            }
        } else if (kind === "relation") {
            const rel = (model.relations || []).find(r => String(r.id) === String(id));
            let view = graphicViewsFor(id).find(v => String(v.diagramId) === String(shownDiagramId)) ||
                graphicViewsFor(id)[0] || views.find(v => "diagram-link:" + v.id === String(id)) || null;
            if (rel) {
                view = view || (rel.sourceId && graphicViewsFor(rel.sourceId)[0]) ||
                    (rel.targetId && graphicViewsFor(rel.targetId)[0]) || null;
            }
            targetView = view;
            if (view) diagram = diagrams.find(d => String(d.id) === String(view.diagramId));
        }
        viewer.hl = (kind === "element" || kind === "relation") ? { kind: kind, id: id } : null;
        renderProps(kind, id);
        const selBar = $("#sb-sel");
        if (selBar) {
            const ref = modelRefById(model, id);
            selBar.innerHTML = ico(kind === "diagram" ? "diagram" : kind === "relation" ? "layers" : "box") +
                "选中：<b>" + esc((ref && ref.name) || id) + "</b>";
        }
        if (restoring) {
            /* 恢复会话时，图标签只有 KEY_OPEN_DOCS 一个来源，不能让「树里选中的是谁」代劳。
               以前这里无条件 openDiagram()，而 init() 的恢复顺序是
               「先 restoreDocs() 再 restoreSelection()」，于是：
               把图标签全部关掉 → 切到别的页面（整页跳转）→ 切回来，
               树里那个选中元素会把它的图重新开出来，看起来就是「关光了又自己冒出一张」。
               用户 2026-10-21 反馈的现象就是它 —— 而且冒出来的正好是原来最右边那张，
               因为那正是他最后在树里点的元素。 */
        } else if (diagram) {
            if (opts && opts.issueFocus) restoreTemporaryDiagram(diagram.id, true);
            openDiagram(diagram);
            log("查看图", "选中 " + kind + " " + id + " → 图 " + (diagram.name || diagram.id));
        } else if (kind === "diagram" || !shownDiagramId) {
            // 本来就没在浏览任何图，或点的是不存在的图：显示空态提示
            showDiagram(null);
        } else {
            // 选中的模型元素没有对应图：保留正在展示的图，不把画布清空
            log("查看图", "选中 " + kind + " " + id + " 未关联任何图，保留当前图");
        }
        refreshDiagramMarks();
        Store.save(Store.KEY_SELECTION, { kind: kind, id: id });
    }

    /* 恢复上次选中的树节点：自动展开所在路径并高亮 */
    function restoreSelection() {
        const model = currentModel;
        const sel = Store.load(Store.KEY_SELECTION);
        if (!model || !sel || !sel.kind) return;
        revealTreeItem($("#tree-wrap"), sel.kind, String(sel.id));
        // restoring：只恢复高亮与属性面板，图标签交给 restoreDocs() 按保存的状态还原。
        // 少了这个标记，「关掉全部图再切页面回来」会把选中项对应的图重新打开。
        selectTreeItem(sel.kind, sel.id, { restoring: true });
    }

        function svgNatural() {
        const svg = $("#viewer-svg");
        if (!svg) return null;
        const w = parseFloat(svg.getAttribute("width"));
        const h = parseFloat(svg.getAttribute("height"));
        return (isFinite(w) && isFinite(h) && w > 0 && h > 0) ? { w: w, h: h } : null;
    }
    function viewerFit() {
        const stage = $("#viewer-stage");
        const n = svgNatural();
        if (!stage || !n) return 1;
        const rect = stage.getBoundingClientRect();
        if (rect.width < 40 || rect.height < 40) return 1;
        return Math.max(0.05, Math.min((rect.width - 20) / n.w, (rect.height - 20) / n.h, 1));
    }
    function applyViewer(keepAutoFit) {
        const svg = $("#viewer-svg");
        if (!svg) return;
        viewer.autoFit = keepAutoFit === true;
        svg.style.transform = "translate(" + viewer.tx + "px," + viewer.ty + "px) scale(" + viewer.zoom + ")";
        svg.style.transformOrigin = "center center";
        $("#zoom-info").textContent = Math.round(viewer.zoom * 100) + "%";
        renderPathHandles();
    }
    function resetViewer() {
        viewer.zoom = viewerFit();
        viewer.tx = 0;
        viewer.ty = 0;
        applyViewer(true);
    }
    function initViewer() {
        let moveElement = null, moveFrame = 0, pendingMove = null;
        const finishElement = cancel => {
            if (!moveElement) return;
            if (!cancel && pendingMove) applyDragMove(pendingMove);
            if (moveFrame) cancelAnimationFrame(moveFrame);
            moveFrame=0; pendingMove=null;
            const drag = moveElement; moveElement = null;
            const changed = drag.moved && JSON.stringify([Array.from(drag.before.offsets),Array.from(drag.before.routes)]) !==
                JSON.stringify([Array.from(drag.state.offsets),Array.from(drag.state.routes)]);
            if (cancel || !changed) { drag.state.offsets = drag.before.offsets; drag.state.routes = drag.before.routes; }
            else rememberLayout(drag.state,drag.before);
            if(drag.moved){drag.state.selectedBend=null;drag.state.revision++;repaintTemporaryDiagram();}
            const stage=$("#viewer-stage");
            stage.classList.remove("moving-element");stage.style.removeProperty("--diagram-drag-cursor");
            stage.querySelectorAll(".diagram-snap-guides").forEach(n=>n.remove());
        };
        $("#btn-adjust-view").addEventListener("click", () => {
            finishElement(true);
            const state = temporaryLayout(); if (!state) return;
            state.editing = !state.editing; updateTemporaryControls();
        });
        const undoLayout = redo => {
            finishElement(true);
            const state = temporaryLayout(); if (!state) return;
            const from=redo?state.future:state.history,to=redo?state.history:state.future;
            if(!from.length)return;
            to.push(layoutSnapshot(state));
            const previous=from.pop();state.offsets=previous.offsets;state.routes=previous.routes;
            state.selectedBend=null;state.revision++;repaintTemporaryDiagram();
        };
        $("#btn-adjust-undo").addEventListener("click", () => undoLayout(false));
        $("#btn-adjust-redo").addEventListener("click", () => undoLayout(true));
        $("#btn-adjust-reset").addEventListener("click", () => { finishElement(true); restoreTemporaryDiagram(shownDiagramId, false); });
        window.addEventListener("keydown", e => {
            if (e.key === "Escape" && moveElement) { finishElement(true); e.preventDefault(); }
            if(e.target.closest && e.target.closest('input,textarea,select,[contenteditable="true"],[role="textbox"]'))return;
            const state=temporaryLayout(),stage=$("#viewer-stage");
            if(!state||!state.editing||!stage.contains(document.activeElement))return;
            if((e.ctrlKey||e.metaKey)&&/^[zy]$/i.test(e.key)){
                e.preventDefault();undoLayout(e.key.toLowerCase()==='y'||e.shiftKey);return;
            }
            if(!moveElement&&(e.key==='Delete'||e.key==='Backspace')&&state.selectedEdge&&state.selectedBend!=null){
                e.preventDefault();editTemporaryBend(state.selectedEdge,state.selectedBend);
            }
        });
        window.addEventListener("blur", () => { finishElement(true); viewer.dragging = false; $("#viewer-stage").classList.remove("dragging"); });
        updateTemporaryControls();
        $("#btn-error-marks").addEventListener("click", e => {
            keepIssueMarksVisible = !keepIssueMarksVisible;
            const button = e.currentTarget;
            button.setAttribute("aria-pressed", String(keepIssueMarksVisible));
            button.textContent = keepIssueMarksVisible ? "关闭错误常亮" : "开启错误常亮";
            button.title = keepIssueMarksVisible ? "关闭后仅在点击问题时显示对应等级标记" : "开启后持续显示所有校验问题标记";
            refreshDiagramMarks();
        });
        $("#btn-zoom-in").addEventListener("click", () => {
            viewer.zoom = Math.min(viewer.zoom * 1.25, 8);
            applyViewer();
        });
        $("#btn-zoom-out").addEventListener("click", () => {
            viewer.zoom = Math.max(viewer.zoom / 1.25, 0.1);
            applyViewer();
        });
        $("#btn-zoom-fit").addEventListener("click", () => { resetViewer(); });
        $("#btn-zoom-100").addEventListener("click", () => { viewer.zoom = 1; viewer.tx = 0; viewer.ty = 0; applyViewer(); });

        const viewerEl = $("#viewer");
        const stage = $("#viewer-stage");
        stage.tabIndex=0;
        stage.setAttribute("aria-label","图画布；调整模式下可拖动元素和线，Ctrl+Z 撤销，Ctrl+Y 重做");
        // The desktop first loads this page inside its small splash window.
        // Refit when the canvas expands, until the user moves or zooms the view.
        const refitCanvas = () => {
            if (moveElement) finishElement(true);
            if (viewer.autoFit && $("#viewer-svg")) resetViewer();
        };
        if (window.ResizeObserver) new ResizeObserver(refitCanvas).observe(stage);
        else window.addEventListener("resize", refitCanvas);
        let press = null;
        let dragged = false;
        const diagramLink = e => e.target.closest ? e.target.closest("g[data-diagram-id]") : null;
        viewerEl.addEventListener("wheel", e => {
            if (stage.style.display === "none") return;
            e.preventDefault();
            if (moveElement) return;
            const factor = e.deltaY < 0 ? 1.1 : 0.9;
            viewer.zoom = Math.min(Math.max(viewer.zoom * factor, 0.1), 8);
            applyViewer();
        }, { passive: false });

        stage.addEventListener("mousedown", e => {
            if (e.button !== 0) return;
            stage.focus({preventScroll:true});
            press = { x: e.clientX, y: e.clientY };
            dragged = false;
            const state = temporaryLayout(), diagram = currentDiagram();
            if (state && state.editing && diagram) {
                const handle = e.target.closest && e.target.closest("[data-edit-type]");
                const line = e.target.closest && e.target.closest("g[data-kind='relation'][data-vid]");
                const edgeId = handle ? handle.parentElement.getAttribute("data-edge-id") : line && line.getAttribute("data-vid");
                const edge = edgeId && temporaryViews(diagram).find(v=>String(v.id)===edgeId && isEdgeView(v));
                if (edge) {
                    const inverse = $("#viewer-svg").querySelector(":scope > g").getScreenCTM().inverse();
                    const start = new DOMPoint(e.clientX,e.clientY).matrixTransform(inverse), points=editableEdgePoints(edge,temporaryViews(diagram));
                    if (points.length >= 2) {
                        // The new handles can become the mouseup target. Keep the
                        // originating edge so the subsequent click cannot clear it.
                        press.edgeId = edgeId;
                        state.selectedEdge = edgeId;
                        state.selectedBend=handle&&handle.getAttribute("data-edit-type")==="bend"?Number(handle.getAttribute("data-edit-index")):null;
                        const original = diagramViews(diagram).find(v=>String(v.id)===edgeId);
                        const anchors = edgeAttachments(original,diagramViews(diagram)).map(v=>v && temporaryViews(diagram).find(n=>String(n.id)===String(v.id)));
                        const views=temporaryViews(diagram);
                        moveElement = {state,before:layoutSnapshot(state),inverse,start,moved:false,edgeId,edge,points,anchors,diagram,views,
                            type:handle?handle.getAttribute("data-edit-type"):"segment",
                            index:handle?Number(handle.getAttribute("data-edit-index")):DiagramLayout.nearest(points,start)};
                        viewer.hl={kind:"relation",id:edge.modelElementId || edge.id};renderProps(viewer.hl.kind,viewer.hl.id);
                        refreshDiagramMarks();if(!handle)renderPathHandles();
                        else {handle.parentElement.querySelectorAll('.active').forEach(n=>n.classList.remove('active'));handle.classList.toggle('active',moveElement.type==='bend');}
                        viewer.dragging=false;e.preventDefault();
                        const a=points[moveElement.index],b=points[moveElement.index+1];
                        const cursor=moveElement.type!=="segment"?'move':a&&b&&Math.abs(a.y-b.y)<.001?'ns-resize':a&&b&&Math.abs(a.x-b.x)<.001?'ew-resize':'move';
                        stage.style.setProperty("--diagram-drag-cursor",cursor);stage.classList.add("moving-element");return;
                    }
                }
                let group = e.target.closest && e.target.closest("g[data-kind='element'][data-vid]");
                const views = temporaryViews(diagram);
                let selected = group && views.find(v => String(v.id) === group.getAttribute("data-vid"));
                while (group && !selected) {
                    group = group.parentElement && group.parentElement.closest("g[data-kind='element'][data-vid]");
                    selected = group && views.find(v => String(v.id) === group.getAttribute("data-vid"));
                }
                if (movableView(selected)) {
                    state.selectedEdge = null; renderPathHandles();
                    const box = parseBounds(selected.bounds), ids = new Set([String(selected.id)]);
                    views.filter(movableView).forEach(v => {
                        const b = parseBounds(v.bounds);
                        const port = /Port|Pin/i.test(String(v.kind || ""));
                        const centerInside = b.x + b.w / 2 >= box.x - 2 && b.x + b.w / 2 <= box.x + box.w + 2 &&
                            b.y + b.h / 2 >= box.y - 2 && b.y + b.h / 2 <= box.y + box.h + 2;
                        if (b.w * b.h < box.w * box.h && (mdInside(box, b) || (port && centerInside))) ids.add(String(v.id));
                    });
                    const inverse = $("#viewer-svg").querySelector(":scope > g").getScreenCTM().inverse();
                    moveElement = { state: state, before: layoutSnapshot(state), ids: ids, inverse: inverse, diagram, views,
                        start: new DOMPoint(e.clientX, e.clientY).matrixTransform(inverse), moved: false };
                    viewer.hl = { kind: "element", id: selected.modelElementScope === "external" ? selected.id : selected.modelElementId || selected.id, viewId: selected.id };
                    renderProps(viewer.hl.kind, viewer.hl.id);
                    viewer.dragging = false; e.preventDefault();
                    stage.classList.add("moving-element");
                    return;
                }
            }
            viewer.dragging = true;
            viewer.lastX = e.clientX;
            viewer.lastY = e.clientY;
            stage.classList.add("dragging");
        });
        const applyDragMove = e => {
            if (moveElement) {
                if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) <= 4 && !moveElement.moved) return;
                dragged = true; moveElement.moved = true;
                const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(moveElement.inverse);
                let dx = Math.round((p.x - moveElement.start.x) * 100) / 100, dy = Math.round((p.y - moveElement.start.y) * 100) / 100;
                if (e.shiftKey && moveElement.type!=="segment") { if (Math.abs(dx) >= Math.abs(dy)) dy=0; else dx=0; }
                const drag=moveElement;
                if (drag.edgeId) {
                    let points,guides=[];
                    const boxes=drag.anchors.map(v=>v&&parseBounds(v.bounds));
                    if(!e.altKey){
                        const a=drag.points[drag.index],b=drag.points[drag.index+1];
                        const base=drag.type==='segment'?{x:(a.x+b.x)/2,y:(a.y+b.y)/2}:a;
                        const axes=drag.type==='segment'?{x:Math.abs(a.x-b.x)<.001,y:Math.abs(a.y-b.y)<.001}:{x:true,y:true};
                        if(e.shiftKey&&drag.type!=='segment'){axes.x=dy===0;axes.y=dx===0;}
                        const candidates=drag.points.filter((p,i)=>drag.type!=='segment'||(i!==drag.index&&i!==drag.index+1));
                        boxes.filter(Boolean).forEach(b=>candidates.push({x:b.x,y:b.y},{x:b.x+b.w,y:b.y+b.h},{x:b.x+b.w/2,y:b.y+b.h/2}));
                        const snapped=DiagramLayout.snap({x:base.x+dx,y:base.y+dy},candidates,6*Math.hypot(drag.inverse.a,drag.inverse.b),axes);
                        dx=snapped.point.x-base.x;dy=snapped.point.y-base.y;guides=snapped.guides;
                    }
                    if (drag.type === "endpoint") {
                        const i=drag.index, end=i===0?0:1, anchor=drag.anchors[end];
                        const q=DiagramLayout.outline({x:drag.points[i].x+dx,y:drag.points[i].y+dy},anchor && parseBounds(anchor.bounds));
                        points=DiagramLayout.endpoint(drag.points,i,q,boxes[end]);
                    } else if (drag.type === "bend") points=DiagramLayout.bend(drag.points,drag.index,{x:dx,y:dy},boxes);
                    else points=DiagramLayout.segment(drag.points,drag.index,{x:dx,y:dy},boxes);
                    drag.state.routes = new Map(drag.before.routes);
                    if (JSON.stringify(points) !== JSON.stringify(drag.points))
                        drag.state.routes.set(drag.edgeId,{points,basis:new Map(drag.state.offsets)});
                    previewTemporaryDrag(drag,points);
                    const root=$("#viewer-svg > g");
                    root.querySelectorAll(".diagram-snap-guides").forEach(n=>n.remove());
                    if(guides.length){
                        const overlay=document.createElementNS("http://www.w3.org/2000/svg","g");overlay.setAttribute("class","diagram-snap-guides");
                        const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
                        overlay.innerHTML=guides.map(g=>g.axis==='x'?'<line x1="'+g.value+'" x2="'+g.value+'" y1="'+(Math.min(...ys)-25)+'" y2="'+(Math.max(...ys)+25)+'"/>':'<line y1="'+g.value+'" y2="'+g.value+'" x1="'+(Math.min(...xs)-25)+'" x2="'+(Math.max(...xs)+25)+'"/>').join('');root.appendChild(overlay);
                    }
                } else {
                    drag.state.offsets = new Map(drag.before.offsets);
                    drag.ids.forEach(id => {
                        const d = drag.before.offsets.get(id) || { x: 0, y: 0 };
                        if (d.x + dx || d.y + dy) drag.state.offsets.set(id, { x: d.x + dx, y: d.y + dy });
                        else drag.state.offsets.delete(id);
                    });
                    previewTemporaryDrag(drag);
                }
                moveElement.state.revision++;
                return;
            }
        };
        window.addEventListener("mousemove", e => {
            if(moveElement){
                pendingMove={clientX:e.clientX,clientY:e.clientY,shiftKey:e.shiftKey,altKey:e.altKey};
                if(!moveFrame)moveFrame=requestAnimationFrame(()=>{moveFrame=0;const next=pendingMove;pendingMove=null;if(next)applyDragMove(next);});
                return;
            }
            if(!viewer.dragging){
                const state=temporaryLayout(),line=e.target.closest&&e.target.closest("g[data-kind='relation'][data-vid]");
                stage.style.cursor='';
                if(state&&state.editing&&line){
                    const v=temporaryViews(currentDiagram()).find(v=>String(v.id)===line.getAttribute('data-vid'));
                    if(v){const ps=DiagramLayout.clean(dedupePts(edgePoints(v))),matrix=$("#viewer-svg > g").getScreenCTM();
                        const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse()),i=DiagramLayout.nearest(ps,p),a=ps[i],b=ps[i+1];
                        if(a&&b)line.style.cursor=Math.abs(a.y-b.y)<.001?'ns-resize':Math.abs(a.x-b.x)<.001?'ew-resize':'move';}
                }
            }
            if (!viewer.dragging) return;
            if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 4) dragged = true;
            viewer.tx += e.clientX - viewer.lastX;
            viewer.ty += e.clientY - viewer.lastY;
            viewer.lastX = e.clientX;
            viewer.lastY = e.clientY;
            applyViewer();
        });
        window.addEventListener("mouseup", () => {
            finishElement(false);
            viewer.dragging = false;
            stage.classList.remove("dragging");
        });
        stage.addEventListener("click", e => {
            if (e.button !== 0 || dragged || (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 4)) return;
            // ref 的页签/边框/正文都选中同一个真实 InteractionUse；跳转留给双击，
            // 其他视图仍按既有 data-diagram-id 单击跳转。
            const refGroup = e.target.closest && e.target.closest("g[data-interaction-use='true']");
            const isRef = !!(refGroup && refGroup.getAttribute("data-interaction-use") === "true");
            const link = isRef ? null : diagramLink(e);
            const state = temporaryLayout();
            if (state && state.editing && press && press.edgeId) { renderPathHandles(); return; }
            if (!link || (state && state.editing)) {
                const g = e.target.closest && e.target.closest("g[data-eid][data-vid]");
                const view = g && currentDiagram() && diagramViews(currentDiagram()).find(v=>String(v.id)===g.getAttribute("data-vid"));
                const frame = view && (MD_FRAME_RE.test(String(view.kind || "")) || view.presentationKind === "diagram-structure");
                if (g && !frame) { viewer.hl = {kind:g.getAttribute("data-kind"),id:view && view.modelElementScope === "external" ? view.id : g.getAttribute("data-eid") || g.getAttribute("data-vid"),viewId:g.getAttribute("data-vid")}; renderProps(viewer.hl.kind,viewer.hl.id); refreshDiagramMarks(); }
                else if (!(e.target.closest && e.target.closest(".diagram-edit-handles"))) {
                    viewer.hl = null; focusedIssueIndex = null;
                    if (state) state.selectedEdge = null;
                    refreshDiagramMarks(); renderPathHandles();
                }
                return;
            }
            const target = findDiagram(link.getAttribute("data-diagram-id"));
            if (!target || String(target.id) === String(shownDiagramId)) return;
            viewer.hl = null;
            selectTreeItem("diagram", target.id);
        });
        stage.addEventListener("dblclick", e => {
            const state=temporaryLayout();
            if(state&&state.editing){
                const handle=e.target.closest&&e.target.closest('[data-edit-type]'),line=e.target.closest&&e.target.closest("g[data-kind='relation'][data-vid]");
                const id=handle?handle.parentElement.getAttribute('data-edge-id'):line&&line.getAttribute('data-vid')||state.selectedEdge;
                if(!id||handle&&handle.getAttribute('data-edit-type')==='endpoint')return;
                const v=temporaryViews(currentDiagram()).find(v=>String(v.id)===id);if(!v)return;
                const points=editableEdgePoints(v,temporaryViews(currentDiagram())),p=new DOMPoint(e.clientX,e.clientY).matrixTransform($("#viewer-svg > g").getScreenCTM().inverse());
                if(!handle&&!line){const i=DiagramLayout.nearest(points,p),a=points[i],b=points[i+1],dx=b.x-a.x,dy=b.y-a.y,t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1)));
                    if(Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy)*viewer.zoom>8)return;}
                e.preventDefault();editTemporaryBend(id,handle?Number(handle.getAttribute('data-edit-index')):DiagramLayout.nearest(points,p),handle&&handle.getAttribute('data-edit-type')==='bend'?null:p);
            }else{
                const refGroup = e.target.closest && e.target.closest("g[data-interaction-use='true']");
                const isRef = !!(refGroup && refGroup.getAttribute("data-interaction-use") === "true");
                if (isRef) {
                    const link = diagramLink(e);
                    if (link) {
                        const target = findDiagram(link.getAttribute("data-diagram-id"));
                        if (target && String(target.id) !== String(shownDiagramId)) {
                            viewer.hl = null; selectTreeItem("diagram", target.id); return;
                        }
                    }
                }
                if (!diagramLink(e))resetViewer();
            }
        });
    }

    /* ---------- 布局：折叠 + 拖动分割条 ---------- */
    let leftCollapsed = false;
    let rightCollapsed = false;

    function applyLayout() {
        const l = Store.load(Store.KEY_LAYOUT) || {};
        const left = $("#left-panel");
        const right = $("#right-panel");
        // v1.2 画布优先：老布局默认 268 / 322 一次性迁到 204 / 312；
        // 用户自己拖过的其他宽度保留，不覆盖。
        if (l.layoutRev !== LAYOUT_REV) {
            if (!l.leftWidth || Math.round(l.leftWidth) === 268) l.leftWidth = 204;
            if (!l.rightWidth || Math.round(l.rightWidth) === 322) l.rightWidth = 312;
            l.layoutRev = LAYOUT_REV;
            Store.save(Store.KEY_LAYOUT, l);
        }
        if (l.leftWidth && left) left.style.width = l.leftWidth + "px";
        if (l.rightWidth && right) right.style.width = l.rightWidth + "px";
        if (l.leftCollapsed) setCollapsed("left", true, false);
        if (l.rightCollapsed) setCollapsed("right", true, false);
    }

    function saveLayout() {
        const l = Store.load(Store.KEY_LAYOUT) || {};
        const left = $("#left-panel");
        const right = $("#right-panel");
        if (left && !leftCollapsed) l.leftWidth = Math.round(left.getBoundingClientRect().width);
        if (right && !rightCollapsed) l.rightWidth = Math.round(right.getBoundingClientRect().width);
        l.leftCollapsed = leftCollapsed;
        l.rightCollapsed = rightCollapsed;
        Store.save(Store.KEY_LAYOUT, l);
    }

    function setCollapsed(side, collapsed, persist) {
        const panel = $("#" + (side === "left" ? "left" : "right") + "-panel");
        const body = $("#" + (side === "left" ? "left" : "right") + "-body");
        const btn = $("#btn-" + (side === "left" ? "left" : "right") + "-collapse");
        if (!panel) return;
        if (side === "left") leftCollapsed = collapsed;
        else rightCollapsed = collapsed;
        panel.classList.toggle("collapsed", collapsed);
        if (collapsed) {
            panel.style.width = (side === "left" ? LEFT_COLLAPSED_W : RIGHT_COLLAPSED_W) + "px";
            body.style.display = side === "right" ? "" : "none";
            if (btn) btn.classList.add("collapsed");
        } else {
            panel.style.width = "";
            body.style.display = "";
            if (btn) btn.classList.remove("collapsed");
        }
        if (persist !== false) saveLayout();
    }

    function initSplitters() {
        const bindVertical = (splitter, target, min, max, isRight) => {
            splitter.addEventListener("mousedown", e => {
                if (e.button !== 0) return;
                e.preventDefault();
                const startX = e.clientX;
                const startW = target.getBoundingClientRect().width;
                splitter.classList.add("active");
                document.body.classList.add("resizing", "col");
                const move = ev => {
                    let w = isRight ? startW - (ev.clientX - startX) : startW + (ev.clientX - startX);
                    // max 允许传函数：右栏上限得看当次视口（还要扣掉左栏与画布最小宽度）
                    const lim = typeof max === "function" ? max() : max;
                    w = Math.min(Math.max(w, min), Math.max(min, lim));
                    target.style.width = w + "px";
                };
                const up = () => {
                    window.removeEventListener("mousemove", move);
                    window.removeEventListener("mouseup", up);
                    splitter.classList.remove("active");
                    document.body.classList.remove("resizing", "col");
                    saveLayout();
                };
                window.addEventListener("mousemove", move);
                window.addEventListener("mouseup", up);
            });
        };

        bindVertical($("#split-left"), $("#left-panel"), LEFT_MIN, LEFT_MAX, false);
        bindVertical($("#split-right"), $("#right-panel"), RIGHT_MIN, () => {
            const left = $("#left-panel");
            const lw = left ? left.getBoundingClientRect().width : 0;
            return Math.min(RIGHT_MAX, window.innerWidth - lw - VIEWER_MIN_W);
        }, true);

        /* 双击右分隔条：本栏在「常规 322」和「够铺开六列」之间来回切 —— 窄栏时问题列表
           会把「编号/规则名/元素/XPath」折成描述上方的灰色小字，双击一次就全铺开 */
        const splitRightEl = $("#split-right");
        if (splitRightEl) {
            splitRightEl.addEventListener("dblclick", () => {
                const panel = $("#right-panel");
                if (!panel || rightCollapsed) return;
                const left = $("#left-panel");
                const fit = Math.min(RIGHT_MAX, window.innerWidth - (left ? left.getBoundingClientRect().width : 0) - VIEWER_MIN_W);
                const wide = Math.min(Math.max(700, RIGHT_MIN), Math.max(RIGHT_MIN, fit));
                panel.style.width = (Math.round(panel.getBoundingClientRect().width) < 640 ? wide : 312) + "px";
                saveLayout();
            });
        }

        $("#btn-left-collapse").addEventListener("click", () => {
            setCollapsed("left", !leftCollapsed);
        });
        $("#btn-right-collapse").addEventListener("click", () => {
            setCollapsed("right", !rightCollapsed);
        });
    }

    /* ---------- 校验结果渲染 ----------
       右侧栏宽度可在 240~900 px 之间拖（默认 312），一个「级别|编号|规则名|元素|描述|XPath」
       的六列表格塞不进窄栏。所以按面板实际宽度切档，**只重排列、不丢信息**：
       折掉的列会挪到问题描述上方那行灰色小字里，任何宽度下都看得到。 */
    const ISSUE_TIERS = [
        // 从宽到窄，取第一个 width >= 档位阈值的档。
        // 300 这一档是给「右栏保持默认 312 px」用的：默认宽度下也能看到「级别|编号|描述」三列
        { id: 6, width: 700, cols: ["sev", "code", "rule", "el", "msg", "xpath"] },
        { id: 4, width: 500, cols: ["sev", "code", "el", "msg"] },
        { id: 3, width: 300, cols: ["sev", "code", "msg"] },
        { id: 2, width: 0, cols: ["sev", "msg"] }
    ];
    const ISSUE_COL_HEAD = { sev: "级别", code: "问题代码", rule: "规则名称", el: "元素", msg: "问题描述", xpath: "定位 (XPath)" };
    // 六列档固定列宽合计 516 px，剩下的都留给问题描述（面板拖到 700 时描述约 180 px，
    // 拖满 900 则约 380 px）；窄档只留「级别」这一列是固定宽，其余全给描述
    const ISSUE_COL_W = { sev: "46px", code: "84px", rule: "108px", el: "128px", msg: "", xpath: "150px" };
    let issueTier = ISSUE_TIERS[ISSUE_TIERS.length - 1];
    let hasResult = false;   // 有没有跑过校验：决定空表位显示「尚未执行」还是「未发现问题」

    /* 问题列表的本地筛选状态（纯前端，不动后端数据）。
       原先这一行只放「共 N 条 本栏较窄，已折叠：…」的说明文字，用户反馈不如直接给筛选。 */
    let issueQuery = "";        // 搜索词，多个词按空格分开 = 全部命中（AND）
    let issueSev = "all";       // 级别筛选：all / BLOCKER / ERROR / WARNING / INFO
    let issueSource = "all";    // 来源筛选：all / rule / builtin / parser
    let issueKws = [];          // issueQuery 拆出来的小写词条，供高亮与匹配共用

    function issueTierFor(width) {
        return ISSUE_TIERS.find(t => width >= t.width) || ISSUE_TIERS[ISSUE_TIERS.length - 1];
    }

    /* 高亮/搜索/过滤的实现放在 common.js（结果页也要用同一套），
       这里只管本页的筛选状态与渲染。 */

    /* 命中的原始下标要留住：行上的 data-idx 是 currentIssues 的索引，
       右键菜单/getIssue 都靠它取原始数据，过滤后不能改成子集下标。 */
    let issueHits = [];   // [{ issue, idx }]，渲染时用
    const ISSUE_ROW_HEIGHT = 64; // 与工作台 CSS 一致，包含两行描述和元素信息
    const ISSUE_OVERSCAN = 8;
    let issueWindowKey = "";
    let issueWindowFrame = 0;

    function paintIssueWindow() {
        const body = $("#issues-body");
        const wrap = body && body.closest(".table-wrap");
        if (!wrap || !hasResult || !issueHits.length) return;
        const head = $("#issues-head");
        const headHeight = head ? head.getBoundingClientRect().height : 0;
        const height = wrap.clientHeight || 640;
        const maxScroll = Math.max(0, headHeight + issueHits.length * ISSUE_ROW_HEIGHT - height);
        if (wrap.scrollTop > maxScroll) wrap.scrollTop = maxScroll;
        const offset = Math.max(0, wrap.scrollTop - headHeight);
        const start = Math.max(0, Math.floor(offset / ISSUE_ROW_HEIGHT) - ISSUE_OVERSCAN);
        const end = Math.min(issueHits.length,
            Math.ceil((offset + height) / ISSUE_ROW_HEIGHT) + ISSUE_OVERSCAN);
        const key = start + ":" + end;
        if (key === issueWindowKey) return;
        issueWindowKey = key;
        const spacer = pixels => pixels > 0
            ? "<tr class='issue-spacer' aria-hidden='true'><td colspan='" + issueTier.cols.length +
                "' style='height:" + pixels + "px'></td></tr>" : "";
        body.innerHTML = spacer(start * ISSUE_ROW_HEIGHT) +
            issueHits.slice(start, end).map(h => issueRow(h.issue, h.idx)).join("") +
            spacer((issueHits.length - end) * ISSUE_ROW_HEIGHT);
    }

    function scheduleIssueWindow() {
        if (issueWindowFrame) return;
        issueWindowFrame = requestAnimationFrame(() => {
            issueWindowFrame = 0;
            paintIssueWindow();
        });
    }

    function computeIssueHits() {
        issueHits = filterIssues(currentModel, currentIssues, issueSev, issueKws, issueSource);
        return issueHits;
    }

    function issueHeadHtml() {
        return "<tr>" + issueTier.cols.map(c => {
            const w = ISSUE_COL_W[c];
            return "<th" + (c === "msg" || c === "el" || c === "rule" ? " class='left'" : "") +
                (w ? " style='width:" + w + "'" : "") + ">" + ISSUE_COL_HEAD[c] + "</th>";
        }).join("") + "</tr>";
    }

    /* 折档后被收起来的列，改成描述上方一行灰色小字 */
    function issueMetaHtml(code, elText, elFull, source) {
        const cols = issueTier.cols;
        const showCode = cols.indexOf("code") < 0 && code && code !== "-";
        const showEl = cols.indexOf("el") < 0 && elText && elText !== "-";
        if (!showCode && !showEl) return "";
        const sourceLabel = { rule: "规则命中", builtin: "结构诊断", parser: "解析诊断" }[source] || "校验诊断";
        return "<div class='issue-meta'><span class='issue-source-tag source-" + esc(source) + "'>" + sourceLabel + "</span>" +
            (showCode ? "<code>" + hlEsc(code, issueKws) + "</code>" : "") +
            (showEl ? "<span class='issue-el'" + (elFull !== "-" ? " title='" + esc(elFull) + "'" : "") + ">" + hlEsc(elText, issueKws) + "</span>" : "") +
            "</div>";
    }

    /* 工具条右侧的计数：无筛选显示总数，有筛选显示「命中 / 总数」 */
    function updateIssueBar() {
        const bar = $("#issues-bar"), cnt = $("#issue-count");
        const total = currentIssues.length;
        const hit = issueHits.length;
        const filtering = !!issueKws.length || issueSev !== "all" || issueSource !== "all";
        if (bar) bar.hidden = !hasResult || total === 0;
        const clearBtn = $("#issue-search-clear");
        if (clearBtn) clearBtn.hidden = !issueQuery;
        if (cnt) {
            cnt.classList.toggle("hit", filtering && hit > 0);
            cnt.classList.toggle("none", filtering && hit === 0);
            cnt.textContent = filtering ? hit + " / " + total : String(total);
            cnt.title = filtering
                ? "已筛出 " + hit + " 条，共 " + total + " 条"
                : "共 " + total + " 条";
        }
        const groups = { rule: 0, builtin: 0, parser: 0 };
        currentIssues.forEach(issue => {
            const source = issue.source || (issue.ruleCode ? "rule" : "parser");
            groups[source] = (groups[source] || 0) + 1;
        });
        const groupCounts = $("#issue-source-counts");
        if (groupCounts) groupCounts.innerHTML = "<span class='issue-count-rule'>规则 " + groups.rule +
            "</span><span class='issue-count-builtin'>结构 " + groups.builtin +
            "</span><span class='issue-count-parser'>解析 " + groups.parser + "</span>";
    }

    /* 按当前筛选把正文重画一遍（表头由调用方按列档画） */
    function paintIssueRows(resetScroll = true) {
        const body = $("#issues-body");
        if (!body) return;
        computeIssueHits();
        updateIssueBar();
        issueWindowKey = "";
        const wrap = body.closest(".table-wrap");
        if (resetScroll && wrap) wrap.scrollTop = 0;
        if (!currentIssues.length) {
            body.innerHTML = doEmptyRow("✔ 未发现校验问题");
            return;
        }
        if (!issueHits.length) {
            body.innerHTML = "<tr class='iss-no-hit'><td colspan='" + issueTier.cols.length + "'>" +
                "没有匹配的问题（共 " + currentIssues.length + " 条）· " +
                "<span class='iss-reset' id='iss-reset'>清除筛选条件</span></td></tr>";
            return;
        }
        paintIssueWindow();
    }

    function doEmptyRow(text) {
        return "<tr class='empty-row'><td colspan='" + issueTier.cols.length + "'>" + text + "</td></tr>";
    }

    function renderIssues(issues, resetScroll = true) {
        hasResult = true;
        const head = $("#issues-head");
        if (head) head.innerHTML = issueHeadHtml();
        paintIssueRows(resetScroll);
    }

    /* 还没跑过校验：表头照给（列集一样随宽度变），正文留一句提示 */
    function renderIssuesEmpty() {
        hasResult = false;
        issueHits = [];
        issueWindowKey = "";
        const head = $("#issues-head");
        if (head) head.innerHTML = issueHeadHtml();
        const bar = $("#issues-bar");
        if (bar) bar.hidden = true;
        const body = $("#issues-body");
        if (body) body.innerHTML = doEmptyRow("尚未执行校验");
    }

    function resetValidationResult() {
        currentIssues = [];
        refreshDiagramMarks();
        resetIssueFilter();
        renderIssuesEmpty();
        $("#rtab-rules").innerHTML = "";
        $("#sb-sev").innerHTML = "";
        $("#sb-time").textContent = "";
        Store.save(Store.KEY_RESULT, null);
        Store.save(Store.KEY_RESULT_TIME, null);
    }

    function resetModelView() {
        temporaryLayouts = new WeakMap();
        viewer.hl = null;
        shownDiagramId = null;
        resetDocs();
        clearProps();
        $("#sb-sel").textContent = "未选中对象";
        $("#tree-search").value = "";
        const stage = $("#viewer-stage");
        if (stage) { stage.innerHTML = ""; stage.style.display = "none"; }
        const empty = $("#viewer-empty");
        if (empty) empty.style.display = "flex";
        const title = $("#viewer-title");
        if (title) title.innerHTML = "图查看器 <span class='muted'>点击左侧模型树中的图或元素查看</span>";
        updateTemporaryControls();
    }

    function repaintIssues() {
        if (hasResult) renderIssues(currentIssues, false);
        else renderIssuesEmpty();
    }

    /* 清空筛选（换模型 / 关闭模型时调，免得把上一个模型的搜索词带到新模型上） */
    function resetIssueFilter() {
        issueQuery = "";
        issueSev = "all";
        issueSource = "all";
        issueKws = [];
        const inp = $("#issue-search");
        if (inp) inp.value = "";
        const sel = $("#issue-sev");
        if (sel) { sel.value = "all"; sel.classList.remove("on"); }
        const source = $("#issue-source");
        if (source) { source.value = "all"; source.classList.remove("on"); }
        const clr = $("#issue-search-clear");
        if (clr) clr.hidden = true;
    }

    /* 搜索词 → 词条数组（小写、去空） */
    function setIssueQuery(raw) {
        issueQuery = String(raw || "");
        issueKws = parseIssueKws(issueQuery);
        if (hasResult) paintIssueRows();
        else updateIssueBar();
    }

    function setIssueSev(v) {
        issueSev = v || "all";
        const sel = $("#issue-sev");
        if (sel) sel.classList.toggle("on", issueSev !== "all");
        if (hasResult) paintIssueRows();
        else updateIssueBar();
    }

    /* 面板宽度变了就切档（ResizeObserver 驱动；档位没变直接返回，不会自激） */
    function applyIssueTier(force) {
        const panel = $("#right-panel");
        if (!panel) return;
        const w = Math.round(panel.getBoundingClientRect().width) - 6;   // 去掉面板自身描边
        if (w <= 0) return;                                              // 隐藏/折叠时不降档
        const t = issueTierFor(w);
        if (!force && t === issueTier) return;
        issueTier = t;
        repaintIssues();   // 换档要连表头一起重排（空表位也算，colspan 得跟着变）
    }

    function bindIssueTierWatch() {
        const panel = $("#right-panel");
        if (!panel) return;
        if (window.ResizeObserver) new ResizeObserver(() => applyIssueTier()).observe(panel);
        else window.addEventListener("resize", () => applyIssueTier());
        const wrap = $("#issues-body").closest(".table-wrap");
        wrap.addEventListener("scroll", scheduleIssueWindow, { passive: true });
        if (window.ResizeObserver) new ResizeObserver(scheduleIssueWindow).observe(wrap);
        else window.addEventListener("resize", scheduleIssueWindow);
    }

    /* 问题列表的搜索框 / 级别下拉 / 清除按钮。
       搜索防抖 120 ms（与模型树一致）：119 行重建一次约几毫秒，逐键重绘会连卡。 */
    function bindIssueFilter() {
        const inp = $("#issue-search");
        if (inp) {
            let timer = null;
            inp.addEventListener("input", e => {
                const v = e.target.value;
                const clr = $("#issue-search-clear");
                if (clr) clr.hidden = !v;
                clearTimeout(timer);
                timer = setTimeout(() => setIssueQuery(v), 120);
            });
            inp.addEventListener("keydown", e => {
                if (e.key === "Enter") {
                    clearTimeout(timer);
                    setIssueQuery(e.target.value);
                } else if (e.key === "Escape" && e.target.value) {
                    e.preventDefault();
                    e.stopPropagation();          // 别让全局 Esc 把面板/弹窗一起关掉
                    e.target.value = "";
                    setIssueQuery("");
                }
            });
        }
        const clr = $("#issue-search-clear");
        if (clr) clr.addEventListener("click", () => {
            const i = $("#issue-search");
            if (i) { i.value = ""; i.focus(); }
            setIssueQuery("");
        });
        const sel = $("#issue-sev");
        if (sel) sel.addEventListener("change", e => setIssueSev(e.target.value));
        const source = $("#issue-source");
        if (source) source.addEventListener("change", e => {
            issueSource = e.target.value || "all";
            source.classList.toggle("on", issueSource !== "all");
            if (hasResult) paintIssueRows();
        });
        // 「清除筛选条件」跟着 tbody 一起重绘，只能走事件委托
        const body = $("#issues-body");
        if (body) body.addEventListener("click", e => {
            if (!e.target.closest || !e.target.closest("#iss-reset")) return;
            resetIssueFilter();
            paintIssueRows();
            const i = $("#issue-search");
            if (i) i.focus();
        });
    }

    function renderResult(result) {
        const sum = calcSummary(result);

        const issues = result.issues || [];
        currentIssues = issues;
        renderIssues(issues);
        refreshDiagramMarks();

        // 底部状态栏汇总
        $("#sb-sev").innerHTML =
            "<span class='chip sev-blocker'>阻断 <b>" + sum.counts.BLOCKER + "</b></span>" +
            "<span class='chip sev-error'>错误 <b>" + sum.counts.ERROR + "</b></span>" +
            "<span class='chip sev-warning'>警告 <b>" + sum.counts.WARNING + "</b></span>" +
            "<span class='chip sev-info'>提示 <b>" + sum.counts.INFO + "</b></span>";
        $("#sb-time").textContent = "校验时间 " + fmtDate(Date.now());

        const ruleCodes = Array.from(new Set(issues
            .filter(i => i.source === "rule" && i.ruleCode)
            .map(i => i.ruleCode)));
        const ruleIssues = issues.filter(i => (i.source === "rule" || (!i.source && i.ruleCode)) && i.ruleCode);
        const issueCountByRule = new Map();
        ruleIssues.forEach(i => issueCountByRule.set(i.ruleCode, (issueCountByRule.get(i.ruleCode) || 0) + 1));
        $("#rtab-rules").innerHTML =
            "<div class='rule-hit-summary'><b>规则执行 " + (result.rulesExecuted != null ? result.rulesExecuted : 0) + " 次</b>" +
            "<span>参与执行 <strong>" + (result.rulesMatched != null ? result.rulesMatched : 0) + "</strong> 条规则"
            + (result.rulesEnabled > 0 ? "／启用 " + result.rulesEnabled + " 条" : "") + "</span>" +
            "<span>产生问题 <strong>" + ruleCodes.length + "</strong> 条规则，共 <strong>" + ruleIssues.length + "</strong> 个规则问题</span></div>" +
            (ruleCodes.length
                ? "<table class='fixed'><thead><tr><th style='width:82px'>编号</th><th class='left'>规则名称</th><th style='width:62px'>问题数</th></tr></thead><tbody>" +
                  ruleCodes.map(code => {
                      const it = issues.find(i => i.ruleCode === code);
                      return "<tr><td>" + esc(code) + "</td><td class='left'>" + esc((it && it.ruleName) || "-") +
                          "</td><td><b>" + (issueCountByRule.get(code) || 0) + "</b></td></tr>";
                  }).join("") + "</tbody></table>"
                : "<p class='muted' style='padding:8px 10px;'>本次没有规则校验问题</p>");
        switchRightTab("issues");
    }

    function issueRow(issue, idx) {
        const s = sevInfo(issue.severity);
        const code = issue.ruleCode || issue.code || "-";
        const source = issue.source || (issue.ruleCode ? "rule" : "parser");
        const sourceLabel = { rule: "规则命中", builtin: "结构诊断", parser: "解析诊断" }[source] || "校验诊断";
        const showSourceInline = issueTier.cols.indexOf("code") >= 0 && issueTier.cols.indexOf("el") >= 0;
        const elFull = issueElementLabel(currentModel, issue);   // 名字（裸 ID）：完整串进 title
        const elText = issueElementShort(currentModel, issue);   // 列里只放名字，ID 会把列撑爆
        // data-idx 供右键菜单取回这条问题的原始数据（data-el-id 只能定位元素，拿不到描述/XPath）
        // 行上的 title 放 XPath：低档位没有 XPath 列，悬停整行也能看到定位路径
        const rowAttr = (issue.xpath ? " title='" + esc(issue.xpath) + "'" : "") +
            " data-idx='" + (idx == null ? -1 : idx) + "'" +
            (issue.elementId ? " data-el-id='" + esc(String(issue.elementId)) + "'" : "");
        const xp = issue.xpath ? "<code>" + hlEsc(issue.xpath, issueKws) + "</code>" : "-";
        const cells = {
            sev: "<td><span class='badge-sev " + s.cls + "'>" + esc(s.label) + "</span></td>",
            code: "<td class='nowrap'>" + (code === "-" ? "-" : "<code>" + hlEsc(code, issueKws) + "</code>") + "</td>",
            rule: "<td class='left wrap'>" + hlEsc(issue.ruleName || "-", issueKws) + "</td>",
            el: "<td class='left wrap'" + (elFull !== "-" ? " title='" + esc(elFull) + "'" : "") + ">" + hlEsc(elText, issueKws) + "</td>",
            msg: "<td class='left'>" + issueMetaHtml(code, elText, elFull, source) +
                "<div class='issue-msg'>" + (showSourceInline ? "<span class='issue-source-tag source-" + esc(source) + "'>" + sourceLabel + "</span>" : "") +
                hlEsc(issue.message || "-", issueKws) + "</div></td>",
            xpath: "<td class='left wrap' title='" + esc(issue.xpath || "") + "'>" + xp + "</td>"
        };
        return "<tr" + rowAttr + ">" + issueTier.cols.map(c =>
            cells[c].replace(/^(<td[^>]*>)([\s\S]*)(<\/td>)$/, "$1<div class='issue-cell'>$2</div>$3")
        ).join("") + "</tr>";
    }

    /* 在模型树中定位并选中一个引用（属性面板里的子元素/端点跳转也用它） */
    function gotoRef(kind, id, opts) {
        const wrap = $("#tree-wrap");
        if (!wrap || !currentModel) return;
        if (leftCollapsed) setCollapsed("left", false);
        switchLeftTab("tree");
        const search = $("#tree-search");
        if (search && search.value) { search.value = ""; renderTree(); }
        if (!revealTreeItem(wrap, kind, id)) {
            showToast("模型树中未找到元素 " + id, "info");
            return;
        }
        selectTreeItem(kind, id, opts);
    }

    /* 点击校验问题：在左侧模型树中展开路径并高亮对应元素/关系/图 */
    function locateIssueElement(id, issueIndex) {
        const ref = modelRefById(currentModel, id);
        if (!ref) { showToast("模型树中未找到元素 " + id, "info"); return; }
        if (!ref.inTree) { showToast("“" + id + "”是图上的绘图元素，不在模型树中", "info"); return; }
        focusedIssueIndex = issueIndex;
        gotoRef(ref.kind, ref.id, { issueFocus: true });
    }

    function renderLog() {
        $("#rtab-log").innerHTML = logs.length
            ? "<div class='log-list'>" + logs.map(l =>
                "<div class='log-row " + (l.ok ? "ok" : "bad") + "'>" +
                ico(l.ok ? "check" : "error") +
                "<span class='lg-time'>" + esc(l.time) + "</span>" +
                "<b>" + esc(l.action) + "</b>" +
                "<span class='lg-detail'>" + esc(l.detail || "") + "</span></div>").join("") + "</div>"
            : "<p class='muted' style='padding:8px 10px;'>暂无日志</p>";
    }

    /* ---------- 动作：模型加载 / 校验 ---------- */
    async function closeCurrentModel() {
        if (!currentModel) {
            showToast("当前没有打开的模型", "info");
            return;
        }
        const isBusy = () => modelOperations > 0 || $("#btn-save-task").classList.contains("busy");
        if (isBusy()) {
            showToast("请等待导入、校验或保存完成后再关闭模型", "info");
            return;
        }
        const model = currentModel;
        const confirmed = await askConfirm({
            title: "关闭当前模型",
            message: "将清空工作台中的模型、图和校验结果。未保存的内容不会保留，已保存的校验记录不受影响。",
            confirmText: "关闭模型",
            danger: true
        });
        if (!confirmed || currentModel !== model) return;
        if (isBusy()) {
            showToast("请等待导入、校验或保存完成后再关闭模型", "info");
            return;
        }
        clearCurrentModelState();
    }

    function clearCurrentModelState(showMessage) {
        if (!currentModel) return;
        currentModel = null;
        currentModelText = null;
        currentImportKey = null;
        currentIssues = [];
        viewer.hl = null;
        shownDiagramId = null;
        resetDocs();
        showDiagram(null);
        $("#viewer-stage").innerHTML = "";
        $("#viewer-title").textContent = "图查看器";
        $("#json-input").value = "";
        $("#tree-search").value = "";
        $("#file-input").value = "";
        importFiles = [];
        logs.length = 0;
        renderTree();
        renderModelInfo();
        renderModelStats();
        renderStatusbar();
        clearProps();
        resetIssueFilter();   // 换模型时清掉上一个模型留下的搜索词/级别筛选
        renderIssuesEmpty();
        renderLog();
        $("#rtab-rules").innerHTML = "";
        $("#sb-sev").innerHTML = "";
        $("#sb-time").textContent = "";
        $("#sb-sel").textContent = "未选中对象";
        switchLeftTab("tree");
        switchRightTab("props");
        [Store.KEY_RESULT, Store.KEY_RESULT_TIME, Store.KEY_SELECTION, Store.KEY_OPEN_DOCS]
            .forEach(key => Store.save(key, null));
        ModelLibrary.clearCurrent().catch(() => {});
        if (showMessage !== false) showToast("当前模型已关闭", "success");
    }

    function loadModelFromText(text) {
        const model = parseJsonSafe(text);
        currentModel = model;
        currentModelText = String(text || "").trim();
        resetValidationResult();
        resetModelView();
        // JSON 粘贴 / 手工改过 JSON 的模型可能不在模型库里，
        // 必须摘掉 currentImportKey，否则下拉框会把旧条目错标成「当前」。
        // 按 model.id 认领（runValidate 会把文本框重新 parse 成新对象，引用比对必然误判）。
        const mid = model && model.id;
        const hit = mid ? importedModels.find(x => x.modelId === mid) : null;
        currentImportKey = hit ? hit.key : null;
        ModelLibrary.saveCurrent(model, currentImportKey).catch(e => console.warn("当前模型会话保存失败：", e));
        renderModelInfo();
        renderModelStats();
        renderTree();
        renderStatusbar();
        log("解析模型", "id=" + (model.id || "") + "，元素 " + (model.elements || []).length +
            "，关系 " + (model.relations || []).length + "，图 " + (model.diagrams || []).length);
        showToast("模型已解析，可以开始校验", "success");
        return model;
    }

    /** 执行校验；返回 true 表示成功（导入弹窗据此决定完成态显示什么） */
    async function runValidate(builtinOnly, categories, elementScope, ruleCodes) {
        const raw = $("#json-input").value.trim();
        if (!currentModel && !raw) {
            showToast("请先导入模型或导入解析结果", "error");
            return false;
        }
        let model = currentModel;
        if (raw && (!model || raw !== currentModelText)) {
            try { model = loadModelFromText(raw); } catch (e) { showToast(e.message, "error"); return false; }
        }

        const params = !builtinOnly && Array.isArray(ruleCodes)
            ? "?" + ruleCodes.map(code => "ruleCodes=" + encodeURIComponent(code)).join("&")
            : !builtinOnly && Array.isArray(categories)
                ? (categories.length ? "?" + categories.map(c => "categories=" + encodeURIComponent(c)).join("&") : "?categories=") : "";
        const url = (builtinOnly ? "/api/models/validate/builtin" : "/api/models/validate") + params;
        const btn = builtinOnly ? $("#modal-validate-builtin") : $("#modal-validate");
        setBusy(btn, true, "校验中…");
        modelOperations++;
        try {
            const payload = elementScope ? { model: model, elementScope: elementScope } : model;
            const res = await Api.postJson(url, payload);
            if (!res || res.success === false) {
                throw new Error((res && res.message) || "校验失败");
            }
            Store.save(Store.KEY_RESULT, res.data);
            Store.save(Store.KEY_RESULT_TIME, fmtDate(Date.now()));
            renderResult(res.data);
            log("执行校验", url + "，发现 " + (res.data.issues || []).length + " 个问题，耗时 " + res.data.durationMs + " ms");
            showToast(res.message || "校验完成（按当前规则库实时计算，停用规则不会再执行）", "success");
            closeJsonModal();
            return true;
        } catch (e) {
            log("执行校验", url + " 失败：" + e.message, false);
            showToast(e.message, "error");
            return false;
        } finally {
            modelOperations--;
            setBusy(btn, false);
        }
    }

    /** 保存当前模型为校验记录（同步执行并落库） */
    async function saveAsTask() {
        if (!currentModel) {
            showToast("请先导入模型或导入解析结果，再保存为记录", "error");
            return;
        }
        const name = await askText({
            title: "保存为校验记录",
            label: "记录名称",
            placeholder: "留空则按模型名自动生成",
            hint: "记录会连同当前的模型快照一起入库，可在「校验记录」页重跑或导出报告。",
            confirmText: "保存并执行"
        });
        if (name === null) return;   // 用户取消

        const btn = $("#btn-save-task");
        setBusy(btn, true, "保存中…");
        try {
            const res = await Api.postJson("/api/tasks", {
                taskName: name,
                modelName: (currentModel.source && currentModel.source.fileName) || null,
                modelJson: JSON.stringify(currentModel),
                builtinOnly: false
            });
            if (!res || res.success === false) {
                throw new Error((res && res.message) || "保存失败");
            }
            log("保存校验记录", "记录 #" + res.data.id + "，问题 " + (res.data.issueCount || 0) + " 个");
            showToast("校验记录 #" + res.data.id + " 已创建并执行完成（" + (res.data.issueCount || 0) + " 个问题），可在「校验记录」页查看/导出报告", "success");
        } catch (e) {
            log("保存校验记录", "失败：" + e.message, false);
            showToast(e.message, "error");
        } finally {
            setBusy(btn, false);
        }
    }
    /* ---------- 导入模型弹窗：多文件并行解析，每个任务独立进度 ----------
       进度口径（界面上如实区分，不把估算伪装成实测）：
         ① 上传中 —— XHR 的 upload.onprogress 是真实字节进度；
         ② 排队 / 预处理 —— 服务端任务状态，真实事件；
         ③ 解析中 —— 解析端是黑盒（一次性吃完整 XML，中间没有任何回调），
            只能按文件大小估时折算百分比，条纹填充 + 「预估」角标；
         ④ 完成 —— 真实事件，直接跳 100%。
       并发口径：默认 2 个解析进程（parser.workers）+ 线程池并行调度，
       超出的排队并在卡片上如实显示「排队中」，不是假并行。 */
    const IMPORT_STEPS = ["pick", "run", "done"];
    const PARSE_POLL_MS = 400;
    const ACTIVE_PHASES = ["uploading", "queued", "preprocessing", "parsing"];
    let importFiles = [];          // 待导入的 File[]
    let importJobs = [];           // 解析任务视图模型[]
    let importTickTimer = null;    // 全局节拍：刷所有任务的已用时 + 状态栏芯片
    let importAutoLoaded = false;  // 本批次是否已自动载入过工作台
    let importJobSeq = 0;
    /* ---------- 模型库：跨会话保留的已导入模型 ----------
       以前只存在内存里，关掉软件记录就全没了；同名文件还会因为 job.key 每次不同而重复出现。
       现在两处都改了：
         · 去重 —— 记录键 = 文件名（忽略大小写），同名文件再导入就是覆盖那一条，不再新增；
         · 持久化 —— 模型 JSON 动辄几 MB，localStorage 上限 5 MB 放不下第二个，改落 IndexedDB：
           元信息（名字/元素数/图数/时间）与模型正文分开存，启动只读元信息渲染下拉框，
           真正切换时才懒加载正文。
       任何一步失败都降级为「内存态 + 本次会话有效」，不影响当前工作台。 */
    const ModelLibrary = (function () {
        const DB_NAME = "sysml-model-library";
        const DB_VER = 2;
        const T_META = "meta";
        const T_BODY = "body";
        const T_SESSION = "session";
        let dbPromise = null;

        function open() {
            if (dbPromise) return dbPromise;
            dbPromise = new Promise((resolve, reject) => {
                if (!window.indexedDB) { reject(new Error("本机不支持 IndexedDB")); return; }
                const req = indexedDB.open(DB_NAME, DB_VER);
                req.onupgradeneeded = () => {
                    const db = req.result;
                    if (!db.objectStoreNames.contains(T_META)) db.createObjectStore(T_META, { keyPath: "key" });
                    if (!db.objectStoreNames.contains(T_BODY)) db.createObjectStore(T_BODY, { keyPath: "key" });
                    if (!db.objectStoreNames.contains(T_SESSION)) db.createObjectStore(T_SESSION, { keyPath: "key" });
                };
                req.onsuccess = () => resolve(req.result);
                req.onerror = () => reject(req.error || new Error("打开本地模型库失败"));
            });
            // 打开失败不要让后面的调用共享一个已 reject 的 promise
            dbPromise.catch(() => { dbPromise = null; });
            return dbPromise;
        }

        /** 单表事务；fn 返回请求对象，事务提交后把请求结果抛出来 */
        function run(stores, mode, fn) {
            return open().then(db => new Promise((resolve, reject) => {
                const t = db.transaction(stores, mode);
                const req = fn(t, stores);
                t.oncomplete = () => resolve(req ? req.result : undefined);
                t.onerror = () => reject(t.error || new Error("模型库读写失败"));
                t.onabort = () => reject(t.error || new Error("模型库操作被中断"));
            }));
        }

        return {
            list() {
                return run(T_META, "readonly", t => t.objectStore(T_META).getAll())
                    .then(rows => rows || []);
            },
            get(key) {
                return run(T_BODY, "readonly", t => t.objectStore(T_BODY).get(key))
                    .then(row => (row && row.model) || null);
            },
            saveCurrent(model, libraryKey) {
                const session = libraryKey
                    ? { key: "current", libraryKey: libraryKey }
                    : { key: "current", model: model };
                return run(T_SESSION, "readwrite", t => t.objectStore(T_SESSION).put(session));
            },
            loadCurrent() {
                return run(T_SESSION, "readonly", t => t.objectStore(T_SESSION).get("current"))
                    .then(row => {
                        if (row && row.model) return row.model;
                        return row && row.libraryKey ? this.get(row.libraryKey) : null;
                    });
            },
            clearCurrent() {
                return run(T_SESSION, "readwrite", t => t.objectStore(T_SESSION).delete("current"));
            },
            put(meta, model) {
                return run([T_META, T_BODY], "readwrite", t => {
                    t.objectStore(T_META).put(meta);
                    t.objectStore(T_BODY).put({ key: meta.key, model: model });
                    return null;
                });
            },
            remove(key) {
                return run([T_META, T_BODY], "readwrite", t => {
                    t.objectStore(T_META).delete(key);
                    t.objectStore(T_BODY).delete(key);
                    return null;
                });
            },
            clear() {
                return this.loadCurrent().then(current => run([T_META, T_BODY, T_SESSION], "readwrite", t => {
                    t.objectStore(T_META).clear();
                    t.objectStore(T_BODY).clear();
                    if (current) t.objectStore(T_SESSION).put({ key: "current", model: current });
                    return null;
                }));
            }
        };
    })();

    let importedModels = [];       // { key, fileName, fileSize, modelId, elements, diagrams, importedAt, model? }
    let currentImportKey = null;   // 当前载入工作台的是哪一个

    /** 记录键 = 文件名（去空白、忽略大小写）。同名即同一个模型，再导入就是覆盖。 */
    function modelLibKey(fileName) {
        return String(fileName || "").trim().toLowerCase() || "unnamed";
    }

    function fmtSize(bytes) {
        if (bytes >= 1048576) return (bytes / 1048576).toFixed(2) + " MB";
        if (bytes >= 1024) return (bytes / 1024).toFixed(1) + " KB";
        return bytes + " B";
    }

    function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

    function setImportStep(step) {
        const cur = IMPORT_STEPS.indexOf(step);
        IMPORT_STEPS.forEach(s => $("#imp-pane-" + s).classList.toggle("hidden", s !== step));
        document.querySelectorAll("#imp-steps li").forEach(li => {
            const i = IMPORT_STEPS.indexOf(li.dataset.step);
            li.classList.toggle("active", i === cur);
            li.classList.toggle("done", i < cur);
        });
        $("#import-phase-label").textContent = "第 " + (cur + 1) + " 步 / 共 3 步";
        $("#imp-start").classList.toggle("hidden", step !== "pick");
        $("#imp-again").classList.toggle("hidden", step !== "done");
        $("#imp-start").disabled = step !== "pick" || importFiles.length === 0;
    }

    /* ----- 第 1 步：文件队列（多选 / 拖放多个） ----- */
    function renderImportFileList() {
        const box = $("#imp-filelist");
        if (!importFiles.length) {
            box.classList.add("hidden");
            box.innerHTML = "";
        } else {
            box.classList.remove("hidden");
            box.innerHTML = importFiles.map((f, i) =>
                "<div class='imp-file'>" +
                "<svg class='i'><use href='#i-paste'></use></svg>" +
                "<span class='fname'>" + esc(f.name) + "</span>" +
                "<span class='fsize muted'>" + esc(fmtSize(f.size)) + "</span>" +
                "<button data-rm='" + i + "' title='移除'><svg class='i'><use href='#i-close'></use></svg></button>" +
                "</div>"
            ).join("");
            box.querySelectorAll("button[data-rm]").forEach(b => {
                b.addEventListener("click", () => {
                    importFiles.splice(parseInt(b.dataset.rm, 10), 1);
                    renderImportFileList();
                    setImportStep("pick");
                });
            });
        }
        $("#imp-start").disabled = importFiles.length === 0;
        $("#imp-hint").textContent = importFiles.length
            ? "已选 " + importFiles.length + " 个文件，将并行解析"
            : "请选择 .mdzip / .mdxml / .xml / .xmi 文件";
    }

    function addImportFiles(list) {
        const accept = /\.(mdzip|mdxml|xml|xmi|zip)$/i;
        let skipped = 0;
        for (const f of list) {
            if (f.size > 100 * 1024 * 1024 || !accept.test(f.name)) { skipped++; continue; }
            if (importFiles.some(x => x.name === f.name && x.size === f.size)) continue; // 同名去重
            importFiles.push(f);
        }
        renderImportFileList();
        setImportStep("pick");
        if (skipped) showToast("已跳过 " + skipped + " 个文件（类型不支持或超过 100 MB）", "info");
    }

    /* ----- 任务卡：进度渲染 ----- */
    function jobPhaseLabel(job) {
        return {
            uploading: "上传中", queued: "排队中", preprocessing: "预处理",
            parsing: "解析中", done: "完成", error: "失败", cancelled: "已取消"
        }[job.phase] || job.phase;
    }

    /** 任务整体百分比：上传占 0-15%（真实字节），解析占 15-100%（服务端百分比，解析段为预估） */
    function jobPercent(job) {
        if (job.phase === "done") return 100;
        if (job.phase === "error" || job.phase === "cancelled") return job.percent || 0;
        if (job.phase === "uploading") return Math.round((job.uploadPct || 0) * 0.15);
        return Math.min(99, Math.round(15 + (job.percent || 0) * 0.85));
    }

    function jobCardHtml(job, mode) {
        const pct = jobPercent(job);
        const stateCls = job.phase === "done" ? "ok" : job.phase === "error" ? "err" : "active";
        const fillCls = job.phase === "done" ? "ok" : job.phase === "error" ? "err" : (job.estimated ? "estimated" : "");
        const isActive = ACTIVE_PHASES.includes(job.phase);
        let h = "<div class='imp-job " + (job.phase === "done" ? "done" : job.phase === "error" ? "err" : "") + "' data-job='" + job.key + "'>";
        h += "<div class='imp-job-head'>" +
            "<svg class='i'><use href='#i-layers'></use></svg>" +
            "<span class='fname'>" + esc(job.fileName) + "</span>" +
            "<span class='fsize muted'>" + esc(fmtSize(job.fileSize)) + "</span>" +
            "<span class='job-state " + stateCls + "'>" + jobPhaseLabel(job) + "</span>" +
            (isActive ? "<button data-act='cancel' title='取消该任务'>取消</button>" : "") +
            "</div>";
        h += "<div class='imp-bar' role='progressbar' aria-label='解析任务进度' aria-valuemin='0' aria-valuemax='100' aria-valuenow='" + pct + "'><div class='imp-bar-fill " + fillCls + "' style='width:" + pct + "%'></div></div>";
        h += "<div class='imp-job-foot'>" +
            "<span class='pct'>" + pct + "%</span>" +
            "<span class='stage'>" + esc(job.stage || jobPhaseLabel(job)) + "</span>" +
            (job.estimated ? "<span class='est-tag'>预估</span>" : "") +
            "<span class='msg muted'>" + esc(job.message || "") + "</span>" +
            "<span class='grow'></span>" +
            "<span class='muted'>已用 <b class='elapsed'>" + (((job.endedAt || Date.now()) - job.t0) / 1000).toFixed(1) + "</b> 秒</span>" +
            (job.phase === "done" && job.model
                ? (mode === "done"
                    ? "<button class='load-btn' data-act='load'>" + (job.autoLoaded ? "已在工作台" : "载入工作台") + "</button>"
                    : "<button class='load-btn' data-act='load'>载入工作台</button>")
                : "") +
            "</div>";
        // 完成态补一排模型规模，省得用户还得去状态栏看
        if (job.phase === "done" && job.model && mode === "done") {
            const st = job.model.statistics || {};
            h += "<div class='imp-stats' style='margin-top:7px;'>" +
                statCell(st.elements != null ? st.elements : (job.model.elements || []).length, "元素") +
                statCell(st.relations != null ? st.relations : (job.model.relations || []).length, "关系") +
                statCell(st.diagrams != null ? st.diagrams : (job.model.diagrams || []).length, "图") +
                statCell(st.views != null ? st.views : (job.model.views || []).length, "视图") +
                "</div>";
        }
        if (job.phase === "error" && job.error) {
            h += "<div class='imp-job-foot'><span class='msg' style='color:var(--err)'>" + esc(job.error) + "</span></div>";
        }
        h += "</div>";
        return h;
    }

    function renderImportJobs(targetSel, mode) {
        const wrap = $(targetSel);
        if (!wrap) return;
        wrap.innerHTML = importJobs.map(j => jobCardHtml(j, mode)).join("");
    }

    /** 只刷进度相关节点，不整卡重绘（避免进度条过渡动画被打断、滚动位置乱跳） */
    function updateJobCardProgress(job) {
        document.querySelectorAll(".imp-job[data-job='" + job.key + "']").forEach(el => {
            const pct = jobPercent(job);
            const fill = el.querySelector(".imp-bar-fill");
            const bar = el.querySelector(".imp-bar[role='progressbar']");
            if (bar) bar.setAttribute("aria-valuenow", String(pct));
            if (fill) {
                fill.style.width = pct + "%";
                fill.className = "imp-bar-fill " + (job.phase === "done" ? "ok" : job.phase === "error" ? "err" : (job.estimated ? "estimated" : ""));
            }
            const pctEl = el.querySelector(".pct");
            if (pctEl) pctEl.textContent = pct + "%";
            const stageEl = el.querySelector(".stage");
            if (stageEl) stageEl.textContent = job.stage || jobPhaseLabel(job);
            const msgEl = el.querySelector(".imp-job-foot .msg");
            if (msgEl) msgEl.textContent = job.message || "";
            const estEl = el.querySelector(".est-tag");
            if (estEl) estEl.classList.toggle("hidden", !job.estimated);
            const stateEl = el.querySelector(".job-state");
            if (stateEl) {
                stateEl.textContent = jobPhaseLabel(job);
                stateEl.className = "job-state " + (job.phase === "done" ? "ok" : job.phase === "error" ? "err" : "active");
            }
        });
    }

    function startImportTick() {
        stopImportTick();
        importTickTimer = setInterval(() => {
            document.querySelectorAll(".imp-job[data-job]").forEach(el => {
                const job = importJobs.find(j => j.key === el.dataset.job);
                if (!job) return;
                const e = el.querySelector(".elapsed");
                if (e) e.textContent = (((job.endedAt || Date.now()) - job.t0) / 1000).toFixed(1);
            });
            updateJobsChip();
        }, 250);
    }
    function stopImportTick() { clearInterval(importTickTimer); importTickTimer = null; }

    /** 状态栏解析进度芯片：带真实百分比 + 内嵌进度条，呼吸灯抓眼球。
     *  点它回到任务面板（不重置，任务可能还在跑）。 */
    function updateJobsChip() {
        const chip = $("#sb-jobs");
        if (!chip) return;
        const total = importJobs.length;
        const active = importJobs.filter(j => ACTIVE_PHASES.includes(j.phase));
        const ok = importJobs.filter(j => j.phase === "done").length;
        if (!total) {
            chip.classList.add("hidden");
            chip.classList.remove("busy");
            return;
        }
        chip.classList.remove("hidden");
        if (active.length > 0) {
            // 总体进度 = 所有任务 jobPercent 的平均值（完成的算 100）
            const overall = Math.round(importJobs.reduce((s, j) => s + jobPercent(j), 0) / total);
            chip.classList.add("busy");
            chip.innerHTML = "<svg class='i'><use href='#i-layers'></use></svg>" +
                "解析 " + (total - active.length) + "/" + total +
                "<span class='sb-bar'><span class='sb-bar-fill' style='width:" + overall + "%'></span></span>" +
                overall + "%";
            chip.title = "正在解析 " + active.length + " 个模型（共 " + total + " 个），点击查看进度";
        } else {
            chip.classList.remove("busy");
            const err = importJobs.filter(j => j.phase === "error").length;
            const cancel = total - ok - err;
            let tail = ok + "/" + total;
            if (err) tail += " · " + err + " 失败";
            if (cancel > 0) tail += " · " + cancel + " 取消";
            chip.innerHTML = "<svg class='i'><use href='#i-" + (ok === total ? "check" : "error") + "'></use></svg>" +
                "解析完成 " + tail;
            chip.title = "解析完成，点击查看任务详情";
        }
    }

    function openImportModal() {
        // 有任务在跑就别清场，直接回到进度页；否则重新开始
        const hasActive = importJobs.some(j => ACTIVE_PHASES.includes(j.phase));
        if (hasActive) {
            setImportStep("run");
            Modal.open("#import-modal");
            return;
        }
        importFiles = [];
        importJobs = [];
        importAutoLoaded = false;
        renderImportFileList();
        $("#imp-banner").className = "imp-banner hidden";
        $("#imp-banner").innerHTML = "";
        $("#imp-summary").innerHTML = "";
        $("#imp-jobs").innerHTML = "";
        $("#imp-jobs-done").innerHTML = "";
        setImportStep("pick");
        Modal.open("#import-modal");
    }
    function closeImportModal() {
        // 任务在后台继续跑，计时器留着刷状态栏芯片；全部结束后 runImport 的 finally 会停
        Modal.close("#import-modal");
    }

    function importBanner(ok, html) {
        const b = $("#imp-banner");
        b.className = "imp-banner " + (ok ? "ok" : "err");
        b.innerHTML = "<svg class='i'><use href='#i-" + (ok ? "check" : "error") + "'></use></svg><div>" + html + "</div>";
    }

    function statCell(value, label) {
        return "<div class='imp-stat'><div class='v'>" + esc(value) + "</div><div class='k'>" + esc(label) + "</div></div>";
    }

    /** 载入解析结果，不自动触发校验。 */
    async function loadJobToWorkbench(job) {
        if (!job.model) return false;
        importAutoLoaded = true;   // 必须在 await 之前置位，防止并发完成时两个都自动载入
        const key = await registerImportedModel(job);
        if (key) currentImportKey = key;
        const input = $("#json-input");
        if (input) input.value = "";
        currentModel = job.model;
        currentModelText = null;
        resetValidationResult();
        resetModelView();
        ModelLibrary.saveCurrent(job.model, key).catch(e => console.warn("当前模型会话保存失败：", e));
        renderModelInfo();
        renderModelStats();
        renderTree();
        renderStatusbar();
        log("载入模型", job.fileName + " → id=" + ((job.model && job.model.id) || ""), true);
        showToast("模型已载入，请选择校验分类后手动开始校验", "success");
        const validated = true;
        job.autoLoaded = true;
        renderImportJobs("#imp-jobs", "run");
        renderImportJobs("#imp-jobs-done", "done");
        renderStatusbar();
        return validated;
    }

    /** 解析成功的模型登记进模型库（同名覆盖，并落 IndexedDB，重启后仍在） */
    async function registerImportedModel(job) {
        if (!job || !job.model) return null;
        const key = modelLibKey(job.fileName);
        const st = job.model.statistics || {};
        const meta = {
            key: key,
            fileName: job.fileName,
            fileSize: job.fileSize || 0,
            modelId: job.model.id || null,
            elements: st.elements != null ? st.elements : (job.model.elements || []).length,
            diagrams: st.diagrams != null ? st.diagrams : (job.model.diagrams || []).length,
            importedAt: Date.now()
        };
        const entry = importedModels.find(x => x.key === key);
        const alreadyStored = !!(entry && entry.model === job.model && entry.bodyStored);
        if (entry) {
            // 同名 = 同一份模型：就地更新，不新增第二条（这就是「重复记录」的根治点）
            Object.assign(entry, meta, { model: job.model, bodyStored: alreadyStored });
        } else {
            importedModels.push(Object.assign({ model: job.model, bodyStored: false }, meta));
        }
        if (job.key) job.libraryKey = key;
        if (!alreadyStored) {
            try {
                await ModelLibrary.put(meta, job.model);
                const stored = importedModels.find(x => x.key === key);
                if (stored && stored.model === job.model) stored.bodyStored = true;
            } catch (e) {
                // 落盘失败不影响本次使用：只是关掉软件后这条就没了
                console.warn("模型库写入失败：", e);
            }
        }
        return key;
    }

    /** 启动时把模型库里的记录读回来（只读元信息，正文等切换时再懒加载） */
    async function restoreModelLibrary() {
        let metas = [];
        try {
            metas = await ModelLibrary.list();
        } catch (e) {
            return;   // 没有 IndexedDB / 读写被禁：静默降级为内存态
        }
        if (!metas.length) return;
        metas.sort((a, b) => (a.importedAt || 0) - (b.importedAt || 0));
        metas.forEach(meta => {
            if (importedModels.some(x => x.key === meta.key)) return;
            importedModels.push({
                key: meta.key,
                fileName: meta.fileName,
                fileSize: meta.fileSize,
                modelId: meta.modelId,
                elements: meta.elements,
                diagrams: meta.diagrams,
                importedAt: meta.importedAt
            });
        });
    }

    /** 切换模型只载入数据；校验必须由用户显式启动。 */
    async function switchImportedModel(entry) {
        if (!entry) return false;
        let model = entry.model;
        if (!model) {
            try {
                model = await ModelLibrary.get(entry.key);
            } catch (e) {
                model = null;
            }
            if (!model) {
                showToast("「" + entry.fileName + "」的本地副本已失效，请重新导入该文件", "error");
                return false;
            }
            entry.model = model;
        }
        currentImportKey = entry.key;
        const input = $("#json-input");
        if (input) input.value = "";
        currentModel = model;
        currentModelText = null;
        ModelLibrary.saveCurrent(model, entry.key).catch(e => console.warn("当前模型会话保存失败：", e));
        resetValidationResult();
        resetModelView();
        renderTree();
        renderModelInfo();
        renderModelStats();
        renderStatusbar();
        log("切换模型", entry.fileName + " → id=" + ((model && model.id) || ""));
        showToast("已载入 " + entry.fileName + "，可手动选择分类开始校验", "success");
        return true;
    }

    /** 工具栏「模型」下拉框选择变更：选谁切谁 */
    async function onModelSelectChange(value) {
        if (value === "__clear_models__") {
            renderModelSelect();
            await clearModelLibrary();
            renderModelSelect();
            return;
        }
        if (value === "__current__" || value === "") {
            renderModelSelect();
            return;
        }
        const entry = importedModels.find(x => x.key === value);
        if (entry) await switchImportedModel(entry);
        renderModelSelect();
    }

    /** 清空模型列表（右键菜单入口，必须二次确认——记录丢了很难找回） */
    async function clearModelLibrary() {
        if (!importedModels.length) {
            showToast("模型列表已经是空的", "info");
            return;
        }
        if (modelOperations > 0) {
            showToast("请等待导入、校验或保存完成后再清空模型列表", "info");
            return;
        }
        const hasCurrentModel = !!currentModel;
        const ok = await askConfirm({
            title: "清空模型列表",
            message: "将从列表移除全部 " + importedModels.length + " 个已导入模型，连同本地缓存副本。" +
                (hasCurrentModel ? " 当前工作台模型及校验结果也会一并关闭。" : ""),
            detail: "磁盘上的原始模型文件不受影响，需要时重新导入即可。",
            confirmText: "清空列表"
        });
        if (!ok) return;
        importedModels = [];
        currentImportKey = null;
        if (currentModel) clearCurrentModelState(false);
        renderStatusbar();
        ModelLibrary.clear().catch(() => { /* 清不掉也只是下次还在，不影响当前操作 */ });
        showToast("已清空模型列表（磁盘文件不受影响）", "info");
    }

    function renderImportDoneAll() {
        const ok = importJobs.filter(j => j.phase === "done").length;
        const err = importJobs.filter(j => j.phase === "error").length;
        const cancel = importJobs.filter(j => j.phase === "cancelled").length;
        const parts = ["共 " + importJobs.length + " 个任务："];
        if (ok) parts.push(ok + " 个成功");
        if (err) parts.push(err + " 个失败");
        if (cancel) parts.push(cancel + " 个取消");
        let note = "<div class='imp-note muted'>" + parts.join("，") + "。" +
            (ok ? "点卡片上的「载入工作台」可切换当前模型；" : "") +
            "解析端报告的问题不等于校验问题，右侧「校验结果」页签里才是规则命中。</div>";
        $("#imp-summary").innerHTML = note;
    }

    /** 服务端任务视图 → 本地任务卡状态 */
    function applyServerView(job, v) {
        if (!v) return;
        if (v.id) job.jobId = v.id;
        job.percent = v.percent != null ? v.percent : job.percent;
        if (v.stage) job.stage = v.stage;
        if (v.message != null) job.message = v.message;
        job.estimated = !!v.estimated;
        if (v.error) job.error = v.error;
        const map = { QUEUED: "queued", PREPROCESSING: "preprocessing", PARSING: "parsing", DONE: "done", ERROR: "error", CANCELLED: "cancelled" };
        if (v.state && map[v.state]) job.phase = map[v.state];
        if (!ACTIVE_PHASES.includes(job.phase) && !job.endedAt) job.endedAt = Date.now();
    }

    async function cancelJob(job) {
        job.cancelled = true;
        if (job.upload && job.upload.abort) job.upload.abort();
        if (job.jobId) {
            try { await Api.del("/api/parse-jobs/" + job.jobId); } catch (e) { /* 已结束则忽略 */ }
        }
        if (ACTIVE_PHASES.includes(job.phase)) {
            job.phase = "cancelled";
            job.stage = "已取消";
            job.message = "任务已取消";
            if (!job.endedAt) job.endedAt = Date.now();
        }
        renderImportJobs("#imp-jobs", "run");
        renderImportJobs("#imp-jobs-done", "done");
        updateJobsChip();
    }

    /** 单个任务：上传（真实字节）→ 轮询进度 → 取结果 → （首个成功）自动载入工作台 */
    async function runOneImport(job) {
        try {
            job.phase = "uploading";
            job.stage = "上传中";
            job.message = "正在上传到校验后端…";
            updateJobCardProgress(job);
            const up = Api.uploadWithProgress("/api/parse-jobs", job.file, (loaded, total) => {
                job.uploadPct = total ? Math.round(loaded / total * 100) : 0;
                updateJobCardProgress(job);
            });
            job.upload = up;
            const res = await up;
            if (job.cancelled) return;
            if (!res || res.success === false) throw new Error((res && res.message) || "提交解析任务失败");
            applyServerView(job, res.data);
            updateJobCardProgress(job);

            // 轮询服务端进度（排队 / 预处理 / 解析中）
            while (ACTIVE_PHASES.includes(job.phase) && !job.cancelled) {
                await sleep(PARSE_POLL_MS);
                if (job.cancelled) return;
                const st = await Api.get("/api/parse-jobs/" + job.jobId);
                if (job.cancelled) return;
                if (!st || st.success === false) throw new Error((st && st.message) || "查询解析进度失败");
                applyServerView(job, st.data);
                updateJobCardProgress(job);
            }
            if (job.cancelled) return;

            if (job.phase === "done") {
                const r = await Api.get("/api/parse-jobs/" + job.jobId + "/result");
                if (!r || r.success === false) throw new Error((r && r.message) || "获取解析结果失败");
                job.model = r.data;
                job.percent = 100;
                job.stage = "完成";
                job.message = "解析完成";
                await registerImportedModel(job);   // 立刻登记（同名覆盖），关弹窗后也能在工具栏下拉框切换
                renderModelSelect();                // 刷新下拉框选项（不自动载入时也出现在列表里）
                // 首个成功的模型自动载入工作台，但校验由用户显式启动
                if (!importAutoLoaded) {
                    await loadJobToWorkbench(job);
                }
                log("导入解析", job.fileName + " → id=" + ((job.model && job.model.id) || "") +
                    "，元素 " + ((job.model && job.model.statistics && job.model.statistics.elements) || 0), true);
            } else if (job.phase === "error") {
                log("导入解析", job.fileName + " 失败：" + (job.error || "未知错误"), false);
            }
        } catch (e) {
            if (job.cancelled) {
                job.phase = "cancelled";
                job.stage = "已取消";
                job.message = "任务已取消";
            } else {
                job.phase = "error";
                job.error = e.message;
                job.stage = "失败";
                job.message = e.message;
            }
            if (!job.endedAt) job.endedAt = Date.now();
            log("导入解析", job.fileName + " 失败：" + e.message, false);
        } finally {
            if (!job.endedAt && !ACTIVE_PHASES.includes(job.phase)) job.endedAt = Date.now();
            // 终态要整卡重绘：取消按钮消失、「载入工作台」/失败原因才出得来
            renderImportJobs("#imp-jobs", "run");
            renderImportJobs("#imp-jobs-done", "done");
            updateJobsChip();
        }
    }

    /** 三步流程主体：提交所有文件 → 并行解析 → 汇总 */
    async function runImport() {
        if (!importFiles.length) return;
        const files = importFiles.slice();
        const n = files.length;
        modelOperations += n;
        importAutoLoaded = false;
        importJobs = files.map(f => ({
            key: "j" + (++importJobSeq),
            file: f,
            fileName: f.name,
            fileSize: f.size,
            upload: null,
            jobId: null,
            phase: "uploading",
            uploadPct: 0,
            percent: 0,
            stage: "准备中",
            message: "正在上传…",
            estimated: false,
            t0: Date.now(),
            endedAt: 0,
            model: null,
            error: null,
            autoLoaded: false,
            validated: null,
            cancelled: false
        }));
        importFiles = [];
        renderImportFileList();
        setImportStep("run");
        $("#imp-run-title").textContent = "正在解析 " + n + " 个模型…";
        renderImportJobs("#imp-jobs", "run");
        updateJobsChip();
        startImportTick();
        Modal.lock("#import-modal", true);   // 解析中按 Esc 不再误关，关闭按钮仍可用（后台继续跑）
        try {
            await Promise.all(importJobs.map(runOneImport));
            // 全部落地 → 第 3 步汇总
            const ok = importJobs.filter(j => j.phase === "done").length;
            const bad = importJobs.length - ok;
            importBanner(ok > 0 && bad === 0,
                ok && !bad
                    ? "<b>" + ok + " 个模型解析完成</b>" + (importAutoLoaded ? "，首个已载入工作台，可手动选择分类开始校验" : "")
                    : "<b>" + ok + " 个成功</b>，" + bad + " 个未成功（详见下方卡片）");
            renderImportDoneAll();
            renderImportJobs("#imp-jobs-done", "done");
            if (Modal.isOpen("#import-modal")) setImportStep("done");
        } finally {
            stopImportTick();
            updateJobsChip();
            modelOperations -= n;
            Modal.lock("#import-modal", false);
        }
    }
    /* ---------- JSON 弹窗 ---------- */
    function openJsonModal() { Modal.open("#json-modal"); }
    function closeJsonModal() { Modal.close("#json-modal"); }

    const VALIDATION_CATEGORIES = RULE_CATEGORIES;
    let validationCategoryBusy = false;
    let validationAvailableRules = [];
    let validationScopeModel = null;
    let validationScopeObjects = [];
    let validationScopeIds = new Set();
    let validationScopeFocusId = null;
    let validationScopeTreeQuery = "";
    let validationScopeExpanded = new Set();
    let validationScopeIndexedModel = null;
    let validationProgressTimer = null;
    let validationProgressStarted = 0;

    function validationScopeSelectedCount() {
        return validationScopeIds.size;
    }

    function updateValidationScopeCount() {
        const count = $("#validation-scope-count");
        if (!count) return;
        count.textContent = "已选 " + validationScopeSelectedCount() + " 项，覆盖 " + validationScopeCoverageCount() + " 个对象";
    }

    function validationScopeCoverageCount() {
        if (!validationScopeIds.size) return 0;
        const byId = new Map(validationScopeObjects.map(object => [String(object.id), object]));
        const covered = new Set(validationScopeIds);
        const pending = [];
        validationScopeIds.forEach(id => {
            const object = byId.get(id);
            const meta = String(object && object.metaClass || "");
            const isContainer = object && object.scopeKind === "element" && /:(Model|Package|Profile)$/.test(meta);
            const isPackage = object && object.scopeKind === "element" && (isContainer ||
                (object.stereotypes || []).some(stereotype => String(stereotype).toLowerCase() === "package"));
            if (isPackage) pending.push(id);
        });
        for (let i = 0; i < pending.length; i++) {
            const parent = byId.get(pending[i]);
            (parent && parent.childrenIds || []).forEach(childId => {
                const id = String(childId);
                const child = byId.get(id);
                if (!child || covered.has(id)) return;
                covered.add(id);
                const meta = String(child.metaClass || "");
                if (child.scopeKind === "element" && (/:(Model|Package|Profile)$/.test(meta) ||
                    (child.stereotypes || []).some(stereotype => String(stereotype).toLowerCase() === "package"))) pending.push(id);
            });
        }
        return covered.size;
    }

    function validationScopeLabel(node) {
        const o = node.o || {};
        if (node.kind === "diagram") return { name: o.name || o.id || "（未命名图）", type: cnDiagramType(o.type) };
        if (node.kind === "relation") return { name: o.name || o.qualifiedName || o.id || "（未命名关系）", type: cnType(o.kind || o.metaClass) || "关系" };
        const stereotype = (o.stereotypes || [])[0];
        return { name: derivedElementName(currentModel, o) || o.id || "（未命名）", type: cnType(stereotype || treeShort(o.metaClass) || "元素") };
    }

    function validationScopeNodeHtml(node, depth) {
        const children = node.kids.map(i => validationScopeIndex.nodes[i]);
        const hasChildren = children.length > 0;
        const expanded = hasChildren && validationScopeExpanded.has(node.key);
        const label = validationScopeLabel(node);
        const id = String((node.o && node.o.id) == null ? "" : node.o.id);
        const icon = treeIconCls(node);
        return "<li class='tnode " + (hasChildren ? "folder" : "leaf") + (expanded ? " open" : "") + "' data-scope-idx='" + node.seq + "' data-kind='" + node.kind + "' data-id='" + esc(id) + "'>" +
            "<div class='tw' title='" + esc(treeTitle(node)) + "' style='--scope-depth:" + Math.min(depth, 8) + "'>" +
            "<span class='toggle'>" + (hasChildren ? (expanded ? "▾" : "▸") : "") + "</span>" +
            "<span class='ic " + icon + "'>" + treeIconSvg(icon) + "</span>" +
            "<span class='nm'><span class='nmx'>" + esc(label.name) + "</span></span>" +
            (hasChildren ? "<span class='cnt'>" + children.length + "</span>" : "") +
            "<span class='mt'>" + esc(label.type) + "</span></div>" +
            (hasChildren ? "<ul class='tk'>" + (expanded ? children.map(i => validationScopeNodeHtml(i, depth + 1)).join("") : "") + "</ul>" : "") +
            "</li>";
    }

    let validationScopeIndex = null;

    function validationScopeRow(object) {
        const id = String(object.id);
        const label = validationScopeLabel({ kind: object.scopeKind, o: object, kids: [] });
        const name = label.name;
        const isPackage = object.scopeKind === "element" && (/:(Model|Package|Profile)$/.test(String(object.metaClass || "")) ||
            (object.stereotypes || []).some(stereotype => String(stereotype).toLowerCase() === "package"));
        const detail = isPackage ? "包 · 含 " + Math.max(0, validationScopeCoverageForRoot(id) - 1) + " 个内部对象" : label.type;
        return "<div class='scope-element'><span class='scope-element-name' title='" + esc(object.qualifiedName || name) + "'>" + esc(name) + "</span>" +
            "<span class='scope-element-type' title='" + esc(detail) + "'>" + esc(detail) + "</span>" +
            "<button type='button' class='icon-btn scope-remove' data-scope-remove='" + esc(id) + "' title='从校验范围移除' aria-label='移除'>×</button></div>";
    }

    function validationScopeCoverageForRoot(rootId) {
        const byId = new Map(validationScopeObjects.map(object => [String(object.id), object]));
        const seen = new Set([String(rootId)]);
        const pending = [String(rootId)];
        for (let i = 0; i < pending.length; i++) {
            const parent = byId.get(pending[i]);
            (parent && parent.childrenIds || []).forEach(childId => {
                const id = String(childId);
                const child = byId.get(id);
                if (!child || seen.has(id)) return;
                seen.add(id);
                if (child.scopeKind === "element" && (/:(Model|Package|Profile)$/.test(String(child.metaClass || "")) ||
                    (child.stereotypes || []).some(stereotype => String(stereotype).toLowerCase() === "package"))) pending.push(id);
            });
        }
        return seen.size;
    }

    function renderValidationScopeSelected() {
        const list = $("#validation-scope-list");
        if (!list) return;
        const byId = new Map(validationScopeObjects.map(e => [String(e.id), e]));
        const chosen = Array.from(validationScopeIds).map(id => byId.get(id)).filter(Boolean);
        list.innerHTML = chosen.length ? chosen.map(validationScopeRow).join("") : "<div class='scope-empty'>尚未添加对象</div>";
    }

    function renderValidationScopeTree() {
        const root = $("#validation-scope-tree");
        if (!root || !currentModel) return;
        const scrollTop = root.scrollTop;
        if (!validationScopeIndex || validationScopeIndexedModel !== currentModel) {
            validationScopeIndex = treeIndex(currentModel);
            validationScopeIndexedModel = currentModel;
            const top = validationScopeIndex.roots.filter(isTreeContainer);
            validationScopeExpanded = new Set(top.length === 1 && top[0].kids.length ? [top[0].key] : []);
        }
        const q = String(validationScopeTreeQuery || "").trim().toLowerCase();
        if (q) {
            const matches = validationScopeIndex.nodes.filter(node => {
                const label = validationScopeLabel(node);
                const o = node.o || {};
                return [label.name, label.type, o.qualifiedName, o.id, o.metaClass, o.kind, o.type].join(" ").toLowerCase().includes(q);
            }).sort((a, b) => (a.kind === "diagram" ? 0 : 1) - (b.kind === "diagram" ? 0 : 1)).slice(0, 300);
            root.innerHTML = "<ul class='tree search'>" + matches.map(node => {
                const label = validationScopeLabel(node);
                const icon = treeIconCls(node);
                const id = String((node.o && node.o.id) == null ? "" : node.o.id);
                return "<li class='tnode leaf hit' data-kind='" + node.kind + "' data-id='" + esc(id) + "'><div class='tw' title='" + esc(treeTitle(node)) + "'>" +
                    "<span class='toggle'></span><span class='ic " + icon + "'>" + treeIconSvg(icon) + "</span>" +
                    "<span class='nm'><span class='nmx'>" + esc(label.name) + "</span></span><span class='mt'>" + esc(label.type) + "</span></div></li>";
            }).join("") + (matches.length ? "" : "<li class='search-note'>没有匹配的元素、关系或图</li>") + "</ul>";
        } else {
            const top = validationScopeIndex.roots.filter(isTreeContainer);
            const others = validationScopeIndex.roots.filter(n => !isTreeContainer(n));
            const roots = top.length ? top : validationScopeIndex.roots;
            const fileName = (currentModel.source && currentModel.source.fileName) || currentModel.id || "模型";
            const stats = currentModel.statistics || {};
            const statText = (stats.elements == null ? (currentModel.elements || []).length : stats.elements) + " 元素 · " +
                (stats.relations == null ? (currentModel.relations || []).length : stats.relations) + " 关系 · " +
                (stats.diagrams == null ? (currentModel.diagrams || []).length : stats.diagrams) + " 图";
            root.innerHTML = "<ul class='tree'><li class='tfile open'><div class='tw'><span class='toggle'>▾</span><span class='tic'>" + treeIconSvg("file") + "</span><span class='nm'>" + esc(fileName) + "</span><span class='cnt'>" + statText + "</span></div><ul class='tk'>" +
                roots.map(node => validationScopeNodeHtml(node, 0)).join("") +
                (top.length && others.length ? "<li class='search-note'>另有 " + others.length + " 个未归位节点</li>" : "") + "</ul></li></ul>";
        }
        root.querySelectorAll("li[data-kind='element']").forEach(li => {
            li.classList.toggle("scope-added", validationScopeIds.has(String(li.dataset.id || "")));
            li.classList.toggle("scope-focus", String(li.dataset.id || "") === String(validationScopeFocusId || ""));
        });
        root.querySelectorAll("li[data-kind='relation'], li[data-kind='diagram']").forEach(li => {
            li.classList.toggle("scope-added", validationScopeIds.has(String(li.dataset.id || "")));
            li.classList.toggle("scope-focus", String(li.dataset.id || "") === String(validationScopeFocusId || ""));
        });
        root.scrollTop = scrollTop;
    }

    function openValidationScopePicker() {
        if (!currentModel) {
            showToast("请先导入并载入模型", "error");
            return;
        }
        if (validationScopeModel !== currentModel) {
            validationScopeModel = currentModel;
            validationScopeObjects = [
                ...(currentModel.elements || []).filter(e => e && e.id != null).map(e => ({ ...e, scopeKind: "element" })),
                ...(currentModel.relations || []).filter(e => e && e.id != null).map(e => ({ ...e, scopeKind: "relation" })),
                ...(currentModel.diagrams || []).filter(e => e && e.id != null).map(e => ({ ...e, scopeKind: "diagram" }))
            ];
            validationScopeIds = new Set();
            validationScopeIndex = null;
            validationScopeIndexedModel = null;
        }
        const search = $("#validation-scope-search");
        if (search) search.value = "";
        updateValidationScopeCount();
        validationScopeFocusId = null;
        validationScopeTreeQuery = "";
        renderValidationScopeTree();
        renderValidationScopeSelected();
        $("#validation-scope-add").disabled = true;
        Modal.open("#validation-scope-modal");
    }

    function validationElementScopePayload() {
        return validationScopeIds.size ? { mode: "include", ids: Array.from(validationScopeIds) } : null;
    }

    function validationRuleSelection() {
        return Array.from($("#validation-category-list").querySelectorAll("input[data-rule-code]:checked"));
    }

    function updateValidationCategorySelection() {
        const structure = $("#validation-category-modal").querySelector("input[value='__builtin__']");
        const structureOnly = !!(structure && structure.checked);
        const ruleBoxes = Array.from($("#validation-category-list").querySelectorAll("input[data-rule-code]"));
        ruleBoxes.forEach(box => { box.disabled = structureOnly; });
        $("#validation-category-list").querySelectorAll("input[data-rule-group]").forEach(group => {
            const members = ruleBoxes.filter(box => box.dataset.ruleCategory === group.dataset.ruleGroup);
            const checked = members.filter(box => box.checked).length;
            group.checked = members.length > 0 && checked === members.length;
            group.indeterminate = checked > 0 && checked < members.length;
            group.disabled = structureOnly;
        });
        const selectedCount = validationRuleSelection().length;
        const count = $("#validation-category-count");
        if (count) count.textContent = structureOnly ? "仅结构完整性检查" :
            selectedCount ? "已选 " + selectedCount + " 条规则（共 " + validationAvailableRules.length + " 条适用规则）" : "尚未选择规则";
        $("#validation-category-run").disabled = !structureOnly && selectedCount === 0;
    }

    function selectAllValidationCategories() {
        $("#validation-category-list").querySelectorAll("input[data-rule-code]").forEach(box => { box.checked = true; });
        updateValidationCategorySelection();
    }

    function clearValidationCategories() {
        $("#validation-category-list").querySelectorAll("input[data-rule-code]").forEach(box => { box.checked = false; });
        const structure = $("#validation-category-modal").querySelector("input[value='__builtin__']");
        if (structure) structure.checked = false;
        updateValidationCategorySelection();
    }

    function renderApplicableValidationRules(rules) {
        const groups = new Map();
        rules.forEach(rule => {
            const category = String(rule.category || (rule.ruleCode || "").split("-")[0]).toUpperCase();
            if (!groups.has(category)) groups.set(category, []);
            groups.get(category).push(rule);
        });
        const list = $("#validation-category-list");
        if (!rules.length) {
            list.innerHTML = "<div class='category-load-error'>当前范围内没有可执行的已启用规则。可返回扩大校验对象范围，或选择仅结构完整性检查。</div>";
            return;
        }
        list.innerHTML = Array.from(groups.entries()).map(([category, items]) =>
            "<details class='validation-rule-group'><summary><input type='checkbox' data-rule-group='" + esc(category) +
            "'><span class='rule-group-name'>" + esc(VALIDATION_CATEGORIES[category] || category) +
            "</span><span class='rule-group-count'>" + items.length + " 条</span></summary><div class='validation-rule-items'>" +
            items.map(rule => "<label class='validation-rule-option'><input type='checkbox' data-rule-code='" + esc(rule.ruleCode) +
                "' data-rule-category='" + esc(category) + "' checked><span class='validation-rule-title'><b>" + esc(rule.ruleCode) +
                "</b> " + esc(rule.ruleName || "未命名规则") + "</span><span class='validation-rule-target'>" +
                esc(cnType(rule.targetType) || rule.targetType || "对象") + " · " + Number(rule.candidateCount || 0) + " 个对象</span></label>").join("") +
            "</div></details>").join("");
    }

    async function openValidationCategoryPicker() {
        if (!currentModel) {
            showToast("请先导入并载入模型", "error");
            return;
        }
        closeJsonModal();
        const list = $("#validation-category-list");
        clearValidationCategories();
        list.textContent = "正在计算当前范围适用的规则…";
        Modal.open("#validation-category-modal");
        try {
            const scope = validationElementScopePayload();
            const request = scope ? { model: currentModel, elementScope: scope } : currentModel;
            const res = await Api.postJson("/api/models/validate/options", request);
            const data = res && res.data ? res.data : res;
            validationAvailableRules = data.rules || [];
            renderApplicableValidationRules(validationAvailableRules);
            validationAvailableRules.length && list.querySelectorAll("input[data-rule-category]").forEach(box => { box.checked = true; });
            updateValidationCategorySelection();
        } catch (e) {
            list.innerHTML = "<div class='category-load-error'>加载规则分类失败：" + esc(e.message) + "</div>";
        }
    }

    async function startSelectedValidation() {
        if (validationCategoryBusy) return;
        const structureOnly = !!$("#validation-category-modal").querySelector("input[value='__builtin__']:checked");
        const ruleCodes = structureOnly ? [] : validationRuleSelection().map(input => input.dataset.ruleCode);
        if (!structureOnly && !ruleCodes.length) return;
        validationCategoryBusy = true;
        validationProgressStarted = Date.now();
        const progress = $("#validation-progress");
        if (progress) progress.hidden = false;
        const updateProgress = () => {
            const seconds = Math.floor((Date.now() - validationProgressStarted) / 1000);
            $("#validation-progress-label").textContent = "正在执行所选规则… 已用时 " + seconds + " 秒";
        };
        updateProgress();
        validationProgressTimer = setInterval(updateProgress, 1000);
        setBusy($("#validation-category-run"), true, "校验中…");
        try {
            const ok = structureOnly
                ? await runValidate(false, [], validationElementScopePayload())
                : await runValidate(false, null, validationElementScopePayload(), ruleCodes);
            if (ok) Modal.close("#validation-category-modal");
        } finally {
            clearInterval(validationProgressTimer);
            validationProgressTimer = null;
            if (progress) progress.hidden = true;
            validationCategoryBusy = false;
            setBusy($("#validation-category-run"), false);
            updateValidationCategorySelection();
        }
    }

    /* =====================================================
       右键菜单（参考 MagicDraw 的上下文菜单）

       分工：页面这里只回答"这一处右键该给哪些动作"，
       渲染与交互（定位、翻转、键盘、关闭）统一在 common.js 的 showContextMenu。
       每个容器都在 HTML 上标了 data-ctx —— 桌面外壳靠它判断本次右键归页面管，
       不会在页面菜单上再叠一层自己的菜单（那份能力作为"应用"区收进每份菜单末尾）。
       ===================================================== */

    /** 右键选中某个树行：与左键单击保持同一套行为（高亮 + 属性 + 打开关联图） */
    function ctxSelectTreeRow(li) {
        if (!li || !li.dataset.kind) return;
        const wrap = $("#tree-wrap");
        if (wrap) wrap.querySelectorAll("li[data-kind].select").forEach(x => x.classList.remove("select"));
        li.classList.add("select");
        selectTreeItem(li.dataset.kind, li.dataset.id);
    }

    /** 复制模型对象的一个字段（名称/限定名/ID/XPath 四项共用） */
    function copyRefField(kind, id, field) {
        const ref = modelRefById(currentModel, id);
        const o = (ref && ref.o) || {};
        const label = { name: "名称", qn: "限定名", id: "ID", xpath: "XPath" }[field] || field;
        const val = field === "name" ? ((o.name != null && o.name !== "") ? o.name : id)
            : field === "qn" ? (o.qualifiedName || "")
                : field === "xpath" ? (o.sourceXPath || "")
                    : id;
        if (val == null || val === "") { showToast("该对象没有" + label, "info"); return; }
        copyText(val, label);
    }

    function hasRefField(id, field) {
        const ref = modelRefById(currentModel, id);
        const o = (ref && ref.o) || {};
        return field === "qn" ? !!o.qualifiedName : field === "xpath" ? !!o.sourceXPath : true;
    }

    /** 元素/关系/图 → 它能出现在哪张图上（口径与 selectTreeItem 一致） */
    function diagramFor(kind, id) {
        const model = currentModel;
        if (!model) return null;
        const diagrams = model.diagrams || [];
        const views = model.views || [];
        if (kind === "diagram") return diagrams.find(d => String(d.id) === String(id)) || null;
        let view = views.find(v => String(v.modelElementId) === String(id));
        if (!view && kind === "element") {
            const ownedDiagram = diagrams.find(d => String(d.ownerId) === String(id));
            if (ownedDiagram) return ownedDiagram;
            const childrenByOwner = new Map();
            (model.elements || []).forEach(element => {
                const key = String(element.ownerId);
                if (!childrenByOwner.has(key)) childrenByOwner.set(key, []);
                childrenByOwner.get(key).push(element);
            });
            const viewsByElement = new Map();
            views.forEach(item => { if (!viewsByElement.has(String(item.modelElementId))) viewsByElement.set(String(item.modelElementId), item); });
            const queue = [String(id)], seen = new Set(queue);
            while (queue.length && !view) {
                const ownerId = queue.shift();
                for (const child of childrenByOwner.get(ownerId) || []) {
                    if (seen.has(String(child.id))) continue;
                    seen.add(String(child.id));
                    view = viewsByElement.get(String(child.id));
                    if (view) break;
                    queue.push(String(child.id));
                }
            }
        }
        if (!view && kind === "relation") {
            const rel = (model.relations || []).find(r => String(r.id) === String(id));
            if (rel) {
                view = (rel.sourceId && views.find(v => String(v.modelElementId) === String(rel.sourceId)))
                    || (rel.targetId && views.find(v => String(v.modelElementId) === String(rel.targetId)))
                    || null;
            }
        }
        return view ? (diagrams.find(d => String(d.id) === String(view.diagramId)) || null) : null;
    }

    /* ---------- 模型树 ---------- */
    function treeMenu(ev) {
        // 关系分组行：只给展开/折叠（它不是模型对象，没有属性、也不能复制字段）
        const relGrp = ev.target.closest ? ev.target.closest("li.relgrp") : null;
        if (relGrp) {
            const p = relGrp.dataset.pidx != null ? TREE.nodes[parseInt(relGrp.dataset.pidx, 10)] : null;
            const lb = p ? treeLabel(p) : null;
            return [
                { head: "关系分组" + (lb ? " · " + lb.name : "") },
                { label: "展开本组", icon: "chevD", onClick: () => treeSetOpen(relGrp, true) },
                { label: "折叠本组", icon: "chevR", onClick: () => treeSetOpen(relGrp, false) },
                { sep: true }
            ].concat(appMenuItems());
        }
        const li = ev.target.closest ? ev.target.closest("li[data-kind]") : null;
        const items = [];

        if (li) {
            ctxSelectTreeRow(li);
            const kind = li.dataset.kind, id = li.dataset.id;
            const ref = modelRefById(currentModel, id);
            const name = (ref && ref.name) || id || "(未命名)";
            const qn = (ref && ref.o && ref.o.qualifiedName) || "";
            const dg = diagramFor(kind, id);

            items.push({ head: qn || name });
            items.push({
                label: dg ? "在图中定位（" + (dg.name || dg.id) + "）" : "没有关联的图",
                icon: "diagram", disabled: !dg,
                onClick: () => openDiagram(dg)
            });
            if (li.classList.contains("folder")) {
                items.push({ label: "展开全部子级", icon: "chevD", onClick: () => treeSetOpen(li, true) });
                items.push({ label: "折叠全部子级", icon: "chevR", onClick: () => treeSetOpen(li, false) });
            }
            items.push({ sep: true });
            items.push({ label: "复制名称", icon: "paste", onClick: () => copyText(name, "名称") });
            items.push({ label: "复制限定名", disabled: !hasRefField(id, "qn"), onClick: () => copyRefField(kind, id, "qn") });
            items.push({ label: "复制 ID", onClick: () => copyRefField(kind, id, "id") });
            items.push({ label: "复制 XPath", disabled: !hasRefField(id, "xpath"), onClick: () => copyRefField(kind, id, "xpath") });
            items.push({ sep: true });
            items.push({ label: "查看属性", icon: "props", onClick: () => { renderProps(kind, id); switchRightTab("props"); } });
            items.push({ sep: true });
            return items.concat(appMenuItems());
        }

        // 「其他（未归位）」分组行：只提供展开/折叠
        const grp = ev.target.closest ? ev.target.closest("li.tgrp") : null;
        if (grp) {
            items.push({ head: "分组：其他（未归位）" });
            items.push({ label: "展开全部子级", icon: "chevD", onClick: () => treeSetOpen(grp, true) });
            items.push({ label: "折叠全部子级", icon: "chevR", onClick: () => treeSetOpen(grp, false) });
            items.push({ sep: true });
            return items.concat(appMenuItems());
        }

        // 空白区 / 文件根行：给整棵树的动作
        const m = currentModel || {};
        const file = ((m.source || {}).fileName) || "模型";
        items.push({ head: currentModel ? ("模型 " + file) : "模型树" });
        if (currentModel) {
            items.push({ label: "全部展开", icon: "chevD", onClick: () => treeSetOpen($("#tree-wrap .tfile"), true) });
            items.push({ label: "全部折叠", icon: "chevR", onClick: () => treeSetOpen($("#tree-wrap .tfile"), false) });
            items.push({ sep: true });
            items.push({ label: "复制文件名", icon: "paste", onClick: () => copyText(file, "文件名") });
            items.push({ label: "刷新模型树", icon: "refresh", onClick: renderTree });
            items.push({ sep: true });
        }
        return items.concat(appMenuItems());
    }

    /* ---------- 图查看器 ---------- */
    function currentDiagram() { return shownDiagramId ? findDiagram(shownDiagramId) : null; }
    function diagramName() { const d = currentDiagram(); return d ? (d.name || d.id) : ""; }
    function diagramExportName() { const state = shownDiagramId && temporaryLayout(); return diagramName() + (temporaryChanged(state) ? "_临时布局" : ""); }

    function downloadBlob(blob, fileName) {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = fileName;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    }

    /* 图上用到的 marker / clipPath 都定义在同一个 <svg> 内部，没有引用页面上的 symbol，
       所以把这一棵子树原样序列化出来就是一个能单独打开的 SVG 文件。 */
    function viewerSvgSource() {
        const svg = $("#viewer-svg");
        if (!svg) return null;
        const clone = svg.cloneNode(true);
        clone.querySelectorAll(".diagram-edit-handles,.diagram-snap-guides").forEach(n=>n.remove());
        clone.removeAttribute("style");      // 导出当前显示布局，不带屏幕上的缩放平移
        const state = shownDiagramId && temporaryLayout();
        if (temporaryChanged(state)) {
            const desc = document.createElementNS("http://www.w3.org/2000/svg", "desc");
            desc.textContent = "临时调整视图；模型及校验结果仍以导入的原始布局为准。";
            clone.insertBefore(desc, clone.firstChild);
        }
        clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
        clone.setAttribute("xmlns:xlink", "http://www.w3.org/1999/xlink");
        return new XMLSerializer().serializeToString(clone);
    }

    function exportDiagramSvg() {
        const src = viewerSvgSource();
        if (!src) { showToast("当前没有打开任何图", "error"); return; }
        downloadBlob(new Blob(['<?xml version="1.0" encoding="UTF-8"?>\n' + src],
            { type: "image/svg+xml;charset=utf-8" }),
            (diagramExportName() || "diagram").replace(/[\\/:*?"<>|]/g, "_") + ".svg");
        showToast("已导出 SVG", "success");
    }

    function exportDiagramPng() {
        const src = viewerSvgSource();
        const n = svgNatural();
        if (!src || !n) { showToast("当前没有打开任何图", "error"); return; }
        const name = (diagramExportName() || "diagram").replace(/[\\/:*?"<>|]/g, "_");
        const img = new Image();
        img.onload = () => {
            try {
                const k = Math.min(3, Math.max(1, 1800 / n.w));   // 放大到 1800px 宽封顶，再大就没意义了
                const c = document.createElement("canvas");
                c.width = Math.max(1, Math.round(n.w * k));
                c.height = Math.max(1, Math.round(n.h * k));
                const g2 = c.getContext("2d");
                g2.fillStyle = "#fff";
                g2.fillRect(0, 0, c.width, c.height);
                g2.drawImage(img, 0, 0, c.width, c.height);
                c.toBlob(b => {
                    if (!b) { showToast("导出 PNG 失败，可改用 SVG", "error"); return; }
                    downloadBlob(b, name + ".png");
                    showToast("已导出 PNG（" + c.width + "×" + c.height + "）", "success");
                }, "image/png");
            } catch (e) {
                showToast("导出 PNG 失败：" + e.message + "，可改用 SVG", "error");
            }
        };
        img.onerror = () => showToast("导出 PNG 失败，可改用 SVG", "error");
        img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(src);
    }

    function viewerMenu(ev) {
        const items = [];
        const state=temporaryLayout(),diagram=currentDiagram();
        const handle=ev.target.closest&&ev.target.closest('[data-edit-type]');
        const edgeGroup=ev.target.closest&&ev.target.closest("g[data-kind='relation'][data-vid]");
        const edgeId=handle?handle.parentElement.getAttribute('data-edge-id'):edgeGroup&&edgeGroup.getAttribute('data-vid');
        if(state&&state.editing&&diagram&&edgeId){
            const edge=temporaryViews(diagram).find(v=>String(v.id)===edgeId);
            if(edge){
                const ps=DiagramLayout.clean(dedupePts(edgePoints(edge)));
                const p=new DOMPoint(ev.clientX,ev.clientY).matrixTransform($("#viewer-svg > g").getScreenCTM().inverse());
                const type=handle&&handle.getAttribute('data-edit-type'),i=handle?Number(handle.getAttribute('data-edit-index')):DiagramLayout.nearest(ps,p);
                items.push({head:'连线调整'});
                if(type==='bend')items.push({label:'删除此处折弯',key:'Delete',disabled:DiagramLayout.remove(ps,i).length>=ps.length,onClick:()=>editTemporaryBend(edgeId,i)});
                else if(type!=='endpoint')items.push({label:'在此添加折弯',key:'双击线段',onClick:()=>editTemporaryBend(edgeId,i,p)});
                items.push({sep:true});
            }
        }
        const g = ev.target.closest ? ev.target.closest("g[data-eid]") : null;
        const eid = g ? String(g.getAttribute("data-eid") || "") : "";
        if (eid && currentModel) {
            const ref = modelRefById(currentModel, eid);
            const name = (ref && ref.name) || eid;
            const kind = (ref && ref.kind) || "element";
            items.push({ head: "图形：" + name });
            items.push({ label: "在模型树中定位", icon: "target", onClick: () => locateIssueElement(eid) });
            items.push({ label: "查看属性", icon: "props", onClick: () => { selectTreeItem(kind, eid); switchRightTab("props"); } });
            items.push({ sep: true });
            items.push({ label: "复制名称", icon: "paste", onClick: () => copyText(name, "名称") });
            items.push({ label: "复制 ID", onClick: () => copyText(eid, "ID") });
            items.push({ sep: true });
        }
        const has = !!shownDiagramId;
        items.push({ head: has ? ("画布 · " + diagramName()) : "画布（未打开图）" });
        items.push({ label: "适应窗口", key: "双击画布", icon: "fit", disabled: !has, onClick: resetViewer });
        items.push({ label: "实际大小 100%", disabled: !has, onClick: () => { viewer.zoom = 1; viewer.tx = 0; viewer.ty = 0; applyViewer(); } });
        items.push({ label: "放大", key: "滚轮 ↑", icon: "zoomin", disabled: !has, onClick: () => { viewer.zoom = Math.min(viewer.zoom * 1.25, 8); applyViewer(); } });
        items.push({ label: "缩小", key: "滚轮 ↓", icon: "zoomout", disabled: !has, onClick: () => { viewer.zoom = Math.max(viewer.zoom / 1.25, 0.1); applyViewer(); } });
        items.push({ sep: true });
        items.push({ label: "复制图名", icon: "paste", disabled: !has, onClick: () => copyText(diagramName(), "图名") });
        items.push({ label: "导出为 SVG", icon: "download", disabled: !has, onClick: exportDiagramSvg });
        items.push({ label: "导出为 PNG", icon: "download", disabled: !has, onClick: exportDiagramPng });
        items.push({ sep: true });
        return items.concat(appMenuItems());
    }

    /* ---------- 图标签条 ---------- */
    function closeOtherDocs(keepId) {
        const keep = docTabOf(keepId);
        if (!keep) return;
        DOCS.tabs = [keep];
        activateDoc(keep);
    }

    function docsMenu(ev) {
        const el = ev.target.closest ? ev.target.closest("[data-doc]") : null;
        const id = el ? el.dataset.doc : "";
        const tab = id ? docTabOf(id) : null;
        const items = [{ head: DOCS.tabs.length ? ("图标签（共 " + DOCS.tabs.length + " 张）") : "图标签" }];
        items.push({ label: "关闭此图", icon: "close", disabled: !tab, onClick: () => closeDoc(id) });
        items.push({ label: "关闭其它图", icon: "close", disabled: DOCS.tabs.length < 2, onClick: () => closeOtherDocs(id) });
        items.push({ label: "关闭全部图", icon: "close", disabled: !DOCS.tabs.length, onClick: resetDocs });
        items.push({ sep: true });
        items.push({
            label: "复制图名", icon: "paste", disabled: !tab,
            onClick: () => { const d = findDiagram(id); copyText((d && (d.name || d.id)) || (tab && tab.name) || "", "图名"); }
        });
        items.push({ label: "适应窗口", icon: "fit", disabled: !tab, onClick: () => { activateDoc(tab); resetViewer(); } });
        items.push({ sep: true });
        return items.concat(appMenuItems());
    }

    /* ---------- 校验结果（问题列表） ---------- */
    function issueMenu(ev) {
        const tr = ev.target.closest ? ev.target.closest("tr[data-idx]") : null;
        const body = $("#issues-body");
        if (body) body.querySelectorAll("tr.selected").forEach(r => r.classList.remove("selected"));
        if (tr) tr.classList.add("selected");

        const items = [];
        const idx = tr ? parseInt(tr.dataset.idx, 10) : -1;
        const issue = (idx >= 0 ? currentIssues[idx] : null) || null;
        if (issue) {
            const s = sevInfo(issue.severity);
            const eid = issue.elementId ? String(issue.elementId) : "";
            items.push({ head: (issue.ruleCode || issue.code || "校验问题") + " · " + s.label });
            items.push({ label: "在模型树中定位", icon: "target", disabled: !eid, onClick: () => locateIssueElement(eid) });
            items.push({
                label: "查看元素属性", icon: "props", disabled: !eid,
                onClick: () => { const ref = modelRefById(currentModel, eid); selectTreeItem(ref ? ref.kind : "element", eid); switchRightTab("props"); }
            });
            items.push({ sep: true });
            items.push({ label: "复制问题描述", icon: "paste", onClick: () => copyText(issue.message || "", "问题描述") });
            items.push({ label: "复制 XPath", disabled: !issue.xpath, onClick: () => copyText(issue.xpath || "", "XPath") });
            items.push({ label: "复制问题编号", disabled: !(issue.ruleCode || issue.code), onClick: () => copyText(issue.ruleCode || issue.code || "", "问题编号") });
            items.push({ label: "复制元素 ID", disabled: !eid, onClick: () => copyText(eid, "元素 ID") });
            items.push({ sep: true });
        }
        return items.concat(appMenuItems());
    }

    /* ---------- 属性面板 ---------- */
    function propsMenu(ev) {
        const items = [];
        const a = ev.target.closest ? ev.target.closest("a[data-ref-id]") : null;
        if (a) {
            const kind = a.dataset.refKind, id = a.dataset.refId;
            const ref = modelRefById(currentModel, id);
            items.push({ head: "引用：" + ((ref && ref.name) || id) });
            items.push({ label: "在模型树中定位", icon: "target", onClick: () => gotoRef(kind, id) });
            items.push({ label: "查看属性", icon: "props", onClick: () => { selectTreeItem(kind, id); switchRightTab("props"); } });
            items.push({ sep: true });
            items.push({ label: "复制名称", icon: "paste", onClick: () => copyText((ref && ref.name) || id, "名称") });
            items.push({ label: "复制 ID", onClick: () => copyText(id, "ID") });
            items.push({ sep: true });
            return items.concat(appMenuItems());
        }
        const prop = ev.target.closest ? ev.target.closest(".prop") : null;
        if (prop) {
            const kEl = prop.querySelector(".pk"), vEl = prop.querySelector(".pv");
            const val = vEl ? vEl.textContent.trim() : "";
            items.push({ head: "属性：" + (kEl ? kEl.textContent.trim() : "") });
            items.push({ label: "复制值", icon: "paste", disabled: !val || val === "—", onClick: () => copyText(val, "属性值") });
            items.push({ sep: true });
        }
        return items.concat(appMenuItems());
    }

    function initContextMenus() {
        bindContextMenu("#tree-wrap", treeMenu);
        bindContextMenu("#doc-tabs", docsMenu);
        bindContextMenu("#viewer", viewerMenu);
        bindContextMenu("#rtab-props", propsMenu);
        bindContextMenu("#issues-body", issueMenu);
        // 表头/表体之外点右键不该弹空菜单：容器上没标 data-ctx，外壳会照常接过去
    }

    /* ---------- 初始化 ---------- */
    async function init() {
        const bchip = $("#sb-build");
        if (bchip) bchip.textContent = MD_BUILD;
        // 左侧页签
        document.querySelectorAll("#left-body .tabs span").forEach(s => {
            s.addEventListener("click", () => switchLeftTab(s.dataset.ltab));
        });
        // 右侧页签
        document.querySelectorAll("#right-body .tabs span").forEach(s => {
            s.addEventListener("click", () => switchRightTab(s.dataset.rtab));
        });

        // 图标签条 + 属性面板
        initDocTabs();
        clearProps();
        const propsEl = $("#rtab-props");
        if (propsEl) {
            propsEl.addEventListener("click", e => {
                const a = e.target.closest("a[data-ref-id]");
                if (!a) return;
                e.preventDefault();
                gotoRef(a.dataset.refKind, a.dataset.refId);
            });
        }

        // JSON 弹窗关闭由弹窗内按钮或 Esc 统一处理
        $("#btn-json").addEventListener("click", openJsonModal);
        $("#btn-save-task").addEventListener("click", saveAsTask);
        $("#btn-close-model").addEventListener("click", closeCurrentModel);
        $("#btn-validate").addEventListener("click", openValidationScopePicker);
        $("#validation-scope-search").addEventListener("input", debounce(e => {
            validationScopeTreeQuery = e.target.value;
            renderValidationScopeTree();
        }, 120));
        $("#validation-scope-tree").addEventListener("click", e => {
            const toggle = e.target.closest(".toggle");
            if (toggle) {
                const li = toggle.closest("li[data-scope-idx]");
                if (!li) return;
                const node = validationScopeIndex.nodes[Number(li.dataset.scopeIdx)];
                if (!node || !node.kids.length) return;
                if (validationScopeExpanded.has(node.key)) validationScopeExpanded.delete(node.key);
                else validationScopeExpanded.add(node.key);
                renderValidationScopeTree();
                return;
            }
            const row = e.target.closest("li[data-kind='element'] > .tw");
            const objectRow = row || e.target.closest("li[data-kind='relation'] > .tw, li[data-kind='diagram'] > .tw");
            if (!objectRow) return;
            const li = objectRow.parentElement;
            validationScopeFocusId = li.dataset.id;
            $("#validation-scope-add").disabled = !validationScopeFocusId || validationScopeIds.has(String(validationScopeFocusId));
            renderValidationScopeTree();
        });
        $("#validation-scope-add").addEventListener("click", () => {
            if (!validationScopeFocusId) return;
            validationScopeIds.add(String(validationScopeFocusId));
            updateValidationScopeCount();
            renderValidationScopeSelected();
            renderValidationScopeTree();
            $("#validation-scope-add").disabled = true;
        });
        $("#validation-scope-list").addEventListener("click", e => {
            const remove = e.target.closest("[data-scope-remove]");
            if (!remove) return;
            validationScopeIds.delete(remove.dataset.scopeRemove);
            updateValidationScopeCount();
            renderValidationScopeSelected();
            renderValidationScopeTree();
        });
        $("#validation-scope-cancel").addEventListener("click", () => Modal.close("#validation-scope-modal"));
        $("#validation-scope-next").addEventListener("click", () => {
            Modal.close("#validation-scope-modal");
            openValidationCategoryPicker();
        });
        $("#validation-category-cancel").addEventListener("click", () => Modal.close("#validation-category-modal"));
        $("#validation-category-run").addEventListener("click", startSelectedValidation);
        $("#validation-category-all").addEventListener("click", selectAllValidationCategories);
        $("#validation-category-clear").addEventListener("click", clearValidationCategories);
        $("#validation-category-list").addEventListener("change", e => {
            const group = e.target.closest("input[data-rule-group]");
            if (group) {
                $("#validation-category-list").querySelectorAll("input[data-rule-code]").forEach(box => {
                    if (box.dataset.ruleCategory === group.dataset.ruleGroup) box.checked = group.checked;
                });
            }
            updateValidationCategorySelection();
        });
        $("#validation-category-modal").addEventListener("change", e => {
            if (e.target.matches("input[value='__builtin__']")) updateValidationCategorySelection();
        });
        $("#modal-close").addEventListener("click", closeJsonModal);
        $("#modal-sample").addEventListener("click", () => {
            const text = JSON.stringify(SAMPLE_MODEL, null, 2);
            $("#json-input").value = text;
            try { loadModelFromText(text); } catch (e) { showToast(e.message, "error"); }
        });
        $("#modal-validate").addEventListener("click", () => {
            const raw = $("#json-input").value.trim();
            if (!currentModel && raw) {
                try { loadModelFromText(raw); } catch (e) { showToast(e.message, "error"); return; }
            }
            openValidationCategoryPicker();
        });
        $("#modal-validate-builtin").addEventListener("click", () => runValidate(true));

        // 工具栏：导入模型弹窗（多文件并行解析，每个任务独立进度）
        $("#btn-upload").addEventListener("click", openImportModal);
        $("#imp-close").addEventListener("click", closeImportModal);
        $("#imp-start").addEventListener("click", runImport);
        $("#imp-again").addEventListener("click", () => {
            importFiles = [];
            importJobs = [];
            importAutoLoaded = false;
            renderImportFileList();
            $("#imp-banner").className = "imp-banner hidden";
            $("#imp-summary").innerHTML = "";
            $("#imp-jobs").innerHTML = "";
            $("#imp-jobs-done").innerHTML = "";
            setImportStep("pick");
        });
        // 任务卡按钮（取消 / 载入工作台）：事件委托，卡片会重绘
        function onJobCardClick(e) {
            const btn = e.target.closest("button[data-act]");
            if (!btn) return;
            const card = btn.closest(".imp-job");
            const job = card && importJobs.find(j => j.key === card.dataset.job);
            if (!job) return;
            if (btn.dataset.act === "cancel") cancelJob(job);
            else if (btn.dataset.act === "load") loadJobToWorkbench(job);
        }
        $("#imp-jobs").addEventListener("click", onJobCardClick);
        $("#imp-jobs-done").addEventListener("click", onJobCardClick);
        // 状态栏「解析中」芯片 → 回到任务面板（不重置，任务可能还在跑）
        $("#sb-jobs").addEventListener("click", () => {
            Modal.open("#import-modal");
            const active = importJobs.some(j => ACTIVE_PHASES.includes(j.phase));
            setImportStep(active ? "run" : "done");
        });
        // 工具栏「模型」下拉框 → 切换模型或执行下拉末尾的清空操作
        $("#model-select").addEventListener("change", function () {
            const v = this.value;
            onModelSelectChange(v);
        });
        // 右键菜单保留快捷入口；清空操作仍会二次确认
        $("#model-select").addEventListener("contextmenu", function (e) {
            e.preventDefault();
            e.stopPropagation();   // 别让 common.js 的兜底菜单把它顶掉
            const r = this.getBoundingClientRect();
            showContextMenu(r.left, r.bottom + 2, [
                { head: "模型列表（" + importedModels.length + "）" },
                { label: "导入新模型…", icon: "folder", onClick: openImportModal },
                {
                    label: "清空列表…",
                    icon: "trash",
                    danger: true,
                    disabled: !importedModels.length,
                    onClick: clearModelLibrary
                }
            ]);
        });

        const drop = $("#imp-drop");
        drop.addEventListener("click", () => $("#file-input").click());
        drop.addEventListener("keydown", e => {
            if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("#file-input").click(); }
        });
        ["dragenter", "dragover"].forEach(ev => drop.addEventListener(ev, e => {
            e.preventDefault();
            drop.classList.add("over");
        }));
        ["dragleave", "drop"].forEach(ev => drop.addEventListener(ev, e => {
            e.preventDefault();
            drop.classList.remove("over");
        }));
        drop.addEventListener("drop", e => {
            const fs = e.dataTransfer && e.dataTransfer.files;
            if (fs && fs.length) addImportFiles(fs);
        });
        $("#file-input").addEventListener("change", e => {
            if (e.target.files && e.target.files.length) {
                if (!$("#import-modal").classList.contains("show")) openImportModal();
                addImportFiles(e.target.files);
            }
            e.target.value = "";
        });

        // 模型树搜索（整树 450+ 行重建一次约 15 ms，每敲一键就建会连卡一串，防抖 120 ms）
        let treeSearchTimer = null;
        $("#tree-search").addEventListener("input", e => {
            clearTimeout(treeSearchTimer);
            const q = e.target.value.trim().toLowerCase();
            treeSearchTimer = setTimeout(() => {
            const wrap = $("#tree-wrap");
            if (!q) {
                renderTree();
                return;
            }
            wrap.innerHTML = treeSearchHtml(currentModel, q);
            bindTreeToggle(wrap);
            bindTreeSelect(wrap, sel => selectTreeItem(sel.kind, sel.id));
            bindTreeOpen(wrap, li => treeToggleRow(li));
            }, 120);
        });


        // 点击校验问题 → 左侧模型树定位高亮
        $("#issues-body").addEventListener("click", e => {
            const tr = e.target.closest("tr[data-el-id]");
            if (!tr) return;
            const body = $("#issues-body");
            body.querySelectorAll("tr.selected").forEach(r => r.classList.remove("selected"));
            tr.classList.add("selected");
            locateIssueElement(tr.dataset.elId, Number(tr.dataset.idx));
        });

        initViewer();
        initContextMenus();
        applyLayout();
        initSplitters();
        bindIssueTierWatch();   // 右侧栏宽度一变就重排问题列表的列
        bindIssueFilter();      // 问题列表的搜索 / 级别筛选

        /* 页面级快捷键。Ctrl+Enter 允许在弹窗里用（JSON 弹窗粘完就想直接跑校验）；
           Ctrl+O / Ctrl+S 在弹窗打开时让路，免得把背后的工作台给操作了。 */
        initShortcuts({
            "ctrl+o": openImportModal,
            "ctrl+s": saveAsTask,
            "ctrl+enter": () => { const b = $("#btn-validate"); if (b) b.click(); }
        }, ["ctrl+enter"]);

        // 恢复上次会话
        let cachedModel = null;
        try { cachedModel = await ModelLibrary.loadCurrent(); } catch (e) { /* 使用旧版会话快照回退 */ }
        if (!cachedModel) cachedModel = Store.load(Store.KEY_MODEL);
        if (cachedModel) {
            currentModel = cachedModel;
            currentModelText = null;
            $("#json-input").value = "";
            ModelLibrary.saveCurrent(cachedModel).catch(() => {});
            Store.save(Store.KEY_MODEL, null);
            renderModelInfo();
            renderModelStats();
            renderTree();
            renderStatusbar();
            log("恢复会话", "载入上次解析的模型 " + (cachedModel.id || ""));
        }
        const cachedResult = Store.load(Store.KEY_RESULT);
        if (cachedResult) {
            renderResult(cachedResult);
            log("恢复会话", "载入上次校验结果，问题 " + (cachedResult.issues || []).length + " 个");
        } else {
            renderIssuesEmpty();
        }

        // 恢复模型库（IndexedDB，跨会话保留），并把上次工作台里的模型认领到对应记录
        restoreModelLibrary().then(() => {
            if (currentModel) {
                const mid = currentModel.id;
                const hit = mid ? importedModels.find(x => x.modelId === mid) : null;
                if (hit) {
                    currentImportKey = hit.key;
                    hit.model = currentModel;   // 顺手补上正文，省一次 IndexedDB 读取
                }
            }
            renderModelSelect();
        });

        // 无模型时展示空态提示
        if (!currentModel) renderTree();

        // 恢复上次查看的图（先恢复标签页，再恢复选中项以避免覆盖）
        restoreDocs();
        restoreSelection();

        window.SysMLWorkbenchSnapshot = () => ({
            model: currentModel,
            result: Store.load(Store.KEY_RESULT),
            resultTime: Store.load(Store.KEY_RESULT_TIME)
        });
        window.addEventListener("beforeunload", saveDocs);
        document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") saveDocs(); });
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }
})();
