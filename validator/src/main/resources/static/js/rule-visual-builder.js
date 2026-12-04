/* Visual editor for indexed navigation, applicability and grouped predicates. */
(function (root) {
    "use strict";
    const $ = selector => document.querySelector(selector);
    const builder = root.RuleDefinitionBuilder;
    const clone = value => JSON.parse(JSON.stringify(value));
    const fields = [
        ["name", "名称"], ["metaClass", "元类"], ["type", "类型引用 / 图类型"], ["qualifiedName", "限定名"],
        ["ownerId", "所属元素 ID"], ["direction", "方向"], ["visibility", "可见性"],
        ["lower", "多重性下界"], ["upper", "多重性上界"], ["aggregation", "聚合方式"],
        ["text", "需求文字"], ["association", "关联引用"], ["behavior", "行为引用"],
        ["isAbstract", "是否抽象"], ["isReadOnly", "是否只读"], ["isLeaf", "是否叶级"],
        ["sourceId", "源端 ID"], ["targetId", "目标端 ID"], ["guard", "守卫条件"],
        ["childrenIds", "子元素 ID 列表"], ["stereotypes", "构造型列表"]
    ];
    const fixedOps = new Set(["matches", "notMatches", "inList", "notInList", "typeIs", "typeIsNot"]);
    // Known ancestry mirrors ModelTypeHierarchy; the browser regression checks this table against Java.
    const typeEdges = [
        ["InterfaceBlock ConstraintBlock", "Block"],
        ["Block", "Class"],
        ["ProxyPort FullPort FlowPort", "Port"],
        ["Port", "Property"],
        ["PartProperty ReferenceProperty ValueProperty ConstraintProperty ConstraintParameter FlowProperty", "Property"],
        ["BindingConnector", "Connector"],
        ["Requirement", "Class"],
        ["ExtendedRequirement", "Requirement"],
        ["FunctionalRequirement InterfaceRequirement PerformanceRequirement PhysicalRequirement DesignConstraint UsabilityRequirement", "ExtendedRequirement"],
        ["Model Profile", "Package"],
        ["AssociationClass", "Association Class"],
        ["Behavior Component Node Stereotype", "Class"],
        ["Activity StateMachine Interaction OpaqueBehavior FunctionBehavior", "Behavior"],
        ["Device ExecutionEnvironment", "Node"],
        ["CommunicationPath Extension", "Association"],
        ["Usage Abstraction", "Dependency"],
        ["Realization Trace Refine DeriveReqt Copy Allocate", "Abstraction"],
        ["InterfaceRealization Substitution", "Realization"],
        ["Satisfy", "Realization"],
        ["Verify", "Abstraction"],
        ["FinalState", "State"],
        ["ProtocolStateMachine", "StateMachine"],
        ["ProtocolTransition", "Transition"],
        ["ActivityFinalNode FlowFinalNode", "FinalNode"],
        ["InputPin OutputPin", "Pin"],
        ["ValuePin ActionInputPin", "InputPin"],
        ["OpaqueAction AcceptEventAction AcceptCallAction ReplyAction CreateObjectAction DestroyObjectAction", "Action"],
        ["InvocationAction CallAction CallBehaviorAction CallOperationAction SendSignalAction SendObjectAction BroadcastSignalAction", "Action"],
        ["StructuredActivityNode ConditionalNode LoopNode SequenceNode", "Action"],
        ["ExpansionRegion", "StructuredActivityNode"],
        ["AcceptCallAction", "AcceptEventAction"],
        ["CallAction SendSignalAction SendObjectAction BroadcastSignalAction", "InvocationAction"],
        ["CallBehaviorAction CallOperationAction", "CallAction"],
        ["ConditionalNode LoopNode SequenceNode", "StructuredActivityNode"],
        ["ReadSelfAction ReadExtentAction ReadIsClassifiedObjectAction ReclassifyObjectAction StartClassifierBehaviorAction StartObjectBehaviorAction", "Action"],
        ["ReadLinkAction ReadLinkObjectEndAction ReadLinkObjectEndQualifierAction LinkAction WriteLinkAction CreateLinkAction CreateLinkObjectAction DestroyLinkAction ClearAssociationAction", "Action"],
        ["StructuralFeatureAction ReadStructuralFeatureAction WriteStructuralFeatureAction AddStructuralFeatureValueAction RemoveStructuralFeatureValueAction ClearStructuralFeatureAction", "Action"],
        ["VariableAction ReadVariableAction WriteVariableAction AddVariableValueAction RemoveVariableValueAction ClearVariableAction RaiseExceptionAction TestIdentityAction ValueSpecificationAction ReduceAction UnmarshallAction", "Action"]
    ];
    const typeKey = value => String(value || "").trim().split(":").pop().replace(/\s+/g, "").toLowerCase();
    const typeParents = new Map();
    typeEdges.forEach(([children, parents]) => children.split(" ").forEach(child => {
        const key = typeKey(child);
        typeParents.set(key, (typeParents.get(key) || []).concat(parents.split(" ").map(typeKey)));
    }));
    // Semantic relation catalog from the parser adapter, not names containing a shared word.
    const relationTypes = new Set(("Association Dependency Generalization Connector ControlFlow Message Transition Include Extend Satisfy Verify DeriveReqt Refine Trace PackageImport PackageMerge ObjectFlow Deployment BindingConnector ItemFlow Allocate Flow Realization InterfaceRealization Substitution Abstraction CommunicationPath InterruptFlow").split(" ").map(typeKey));
    function isSubtype(type, target, visited = new Set()) {
        const key = typeKey(type);
        if (key === typeKey(target)) return true;
        if (visited.has(key)) return false;
        visited.add(key);
        return (typeParents.get(key) || []).some(parent => isSubtype(parent, target, visited));
    }
    const expandedPathTypes = new Set();
    const expandedRelationTypes = new Set();
    const typeLabel = type => targetTypeLabel(type) === type ? type : `${targetTypeLabel(type)}（${type}）`;
    function semanticTypePool() {
        const seen = new Set();
        return targetTypePool(options.getKnownTypes?.()).filter(type => {
            const key = typeKey(type);
            if (["*", "modelelement", "relation"].includes(key) || /diagram|\|/.test(type.toLowerCase()) || hasCjk(type) || seen.has(key)) return false;
            seen.add(key); return true;
        });
    }
    function normalizeTargets(raw) {
        const pool = targetTypePool(options.getKnownTypes?.());
        return String(raw || "").split("|").map(part => {
            const text = part.trim();
            return pool.find(type => typeKey(type) === typeKey(text) || targetTypeLabel(type) === text) || text;
        }).filter(Boolean);
    }
    // Recommendations describe common endpoint roles; they never restrict what can be saved.
    function relationSuggestions(inputTypes, direction) {
        const all = semanticTypePool().filter(type => relationTypes.has(typeKey(type)));
        const specific = new Set();
        const add = names => names.split(" ").forEach(name => specific.add(typeKey(name)));
        inputTypes.forEach(type => {
            if (isSubtype(type, "Action") || ["InitialNode", "FinalNode", "ObjectNode", "Pin", "ActivityParameterNode"].some(base => isSubtype(type, base)))
                add("ControlFlow ObjectFlow InterruptFlow");
            if (["State", "Pseudostate"].some(base => isSubtype(type, base))) add("Transition");
            if (isSubtype(type, "Lifeline")) add("Message");
            if (isSubtype(type, "Requirement")) {
                add("DeriveReqt Refine Trace");
                if (direction !== "out") add("Satisfy Verify");
            }
            if (isSubtype(type, "Class") && !isSubtype(type, "Requirement")) {
                add("Association Generalization Realization InterfaceRealization Substitution");
                if (direction !== "in") add("Satisfy Verify");
            }
            if (isSubtype(type, "Property")) add("Connector BindingConnector ItemFlow Association");
            if (isSubtype(type, "Actor") || isSubtype(type, "UseCase")) add("Association Generalization");
            if (isSubtype(type, "UseCase")) add("Include Extend");
            if (isSubtype(type, "Package")) add("PackageImport PackageMerge");
            if (isSubtype(type, "Node") || isSubtype(type, "Artifact")) add("Deployment CommunicationPath");
        });
        if (!specific.size) return all;
        // Generic trace/dependency relations remain available for all recognized endpoints.
        add("Dependency Abstraction Trace Refine Allocate");
        return all.filter(type => specific.has(typeKey(type)));
    }
    function refreshRelationChoice(row, index, inputTypes) {
        const choice = row.querySelector(".vp-relation-choice");
        const value = row.querySelector(".vp-relation").value.trim();
        const custom = choice.value === "__custom__";
        const all = semanticTypePool().filter(type => relationTypes.has(typeKey(type)));
        const suggested = relationSuggestions(inputTypes, row.querySelector(".vp-direction").value);
        const types = expandedRelationTypes.has(index) ? all : suggested;
        const choices = [["", "不限关系类型"]].concat(types.map(type => [type, typeLabel(type)]));
        if (value && !choices.some(([id]) => id === value) && all.includes(value)) choices.push([value, `${typeLabel(value)}；已保留`]);
        if (!expandedRelationTypes.has(index) && all.some(type => !suggested.includes(type))) choices.push(["__all__", "显示全部关系类型…"]);
        choices.push(["__custom__", "自定义关系类型…"]);
        const selected = custom ? "__custom__" : !value ? "" : choices.some(([id]) => id === value) ? value : "__custom__";
        choice.innerHTML = optionList(choices, selected);
        const relation = ["related", "relations"].includes(row.querySelector(".vp-kind").value);
        row.querySelector(".vp-relation-custom").hidden = !relation || selected !== "__custom__";
        choice.title = "根据当前步骤的输入对象及方向推荐；也可显示全部关系类型或输入自定义类型。";
    }
    function pathSuggestions(step, inputTypes) {
        const pool = semanticTypePool();
        const elements = pool.filter(type => !relationTypes.has(typeKey(type)));
        const descendants = names => pool.filter(type => names.some(name => isSubtype(type, name)));
        if (["relations", "diagramRelations"].includes(step.kind)) {
            const relation = normalizeTargets(step.relationType);
            return relation.length && step.kind === "relations" ? descendants(relation).filter(type => relationTypes.has(typeKey(type))) : pool.filter(type => relationTypes.has(typeKey(type)));
        }
        if (step.kind === "diagrams") return targetTypePool().filter(type => /diagram/i.test(type));
        if (step.kind === "views") return pool;
        if (step.kind === "diagramElements") return elements;
        if (step.kind === "reference") {
            if (step.field === "behavior") return descendants(["Behavior"]);
            if (step.field === "association") return descendants(["Association"]);
            return elements;
        }
        if (step.kind === "children") {
            const bases = [];
            inputTypes.forEach(type => {
                if (isSubtype(type, "Class")) bases.push("Property", "Operation", "Constraint", "Class");
                if (isSubtype(type, "Activity")) bases.push("Action", "ObjectNode", "ActivityParameterNode", "InitialNode", "FinalNode");
                if (isSubtype(type, "Action")) bases.push("Pin", "Constraint");
                if (isSubtype(type, "StateMachine") || isSubtype(type, "State")) bases.push("Region", "State", "Pseudostate");
                if (isSubtype(type, "Interaction")) bases.push("Lifeline");
                if (isSubtype(type, "Package")) bases.push("Package", "Class", "Activity", "Interaction", "StateMachine");
            });
            return bases.length ? descendants(bases) : elements;
        }
        if (step.kind === "owner") {
            const bases = [];
            inputTypes.forEach(type => {
                if (isSubtype(type, "Property") || isSubtype(type, "Operation")) bases.push("Class", "Association");
                if (isSubtype(type, "Pin")) bases.push("Action");
                if (isSubtype(type, "Action")) bases.push("Activity", "Action");
                if (isSubtype(type, "Class")) bases.push("Package", "Class");
            });
            return bases.length ? descendants(bases) : elements;
        }
        if (step.kind === "related" && ["ControlFlow", "ObjectFlow"].some(type => isSubtype(step.relationType, type)))
            return descendants(["Action", "ObjectNode", "Pin", "InitialNode", "FinalNode", "ActivityParameterNode"]);
        return elements;
    }
    function refreshPathTypes() {
        let inputTypes = normalizeTargets($("#visual-metaclass").value || options.getTarget?.());
        document.querySelectorAll("#visual-rule-path .visual-path-step").forEach((row, index) => {
            refreshRelationChoice(row, index, inputTypes);
            const choice = row.querySelector(".vp-target-choice");
            const value = row.querySelector(".vp-target").value.trim();
            const custom = choice.value === "__custom__";
            const step = { kind: row.querySelector(".vp-kind").value, relationType: row.querySelector(".vp-relation").value.trim(), field: row.querySelector(".vp-reference").value.trim() };
            const suggested = pathSuggestions(step, inputTypes);
            const all = step.kind === "diagrams" ? suggested : semanticTypePool();
            const types = expandedPathTypes.has(index) ? all : suggested;
            const choices = [["", "不限结果类型"]].concat(types.map(type => [type, typeLabel(type)]));
            if (value && !choices.some(([id]) => id === value) && targetTypePool(options.getKnownTypes?.()).includes(value))
                choices.push([value, `${typeLabel(value)}；已保留`]);
            if (!expandedPathTypes.has(index) && all.some(type => !suggested.includes(type))) choices.push(["__all__", "显示全部类型…"]);
            choices.push(["__custom__", "自定义类型…"]);
            const selected = custom ? "__custom__" : !value ? "" : choices.some(([id]) => id === value) ? value : "__custom__";
            choice.innerHTML = optionList(choices, selected);
            row.querySelector(".vp-target-custom").hidden = selected !== "__custom__";
            choice.title = "根据前面对象和查找方式推荐；其他类型可通过显示全部类型或自定义选择。";
            inputTypes = value ? normalizeTargets(value) : suggested;
        });
    }
    let definition, legacy, legacySnapshot, lastGenerated = "", previousTemplate, options = {};
    function defaults() { return { version: 3, steps: [], conditions: [{ field: "name", op: "empty", value: "" }], groups: [], applicability: { conditions: [], groups: [], join: "AND" }, join: "AND", aggregate: "exists", countOp: "gt", countValue: 0, outcome: "issue" }; }
    function optionList(list, value) {
        return list.map(([id, label]) => `<option value="${esc(id)}"${id === value ? " selected" : ""}>${esc(label)}</option>`).join("");
    }
    function conditionRow(c, applicable) {
        const field = c.field || "name", op = c.op || "empty";
        const custom = !fields.some(([name]) => name === field);
        const source = c.source === "root" ? "root" : "item";
        return `<div class="visual-condition">
            <div class="vc-subject"><select class="vc-source" aria-label="条件对象"${applicable || !definition.steps.length ? " hidden" : ""}>${optionList([["item", "查找到的对象"], ["root", "起点元素"]], source)}</select>
            <select class="vc-field" aria-label="属性"${builder.objectOps.has(op) ? " hidden" : ""}>${optionList(fields.concat([["__custom__", "自定义属性…"]]), custom ? "__custom__" : field)}</select>
            <input class="vc-custom-field" aria-label="自定义属性名" value="${esc(custom ? field : "")}"${!custom || builder.objectOps.has(op) ? " hidden" : ""} placeholder="如 aggregation 或 details.name">
            <span class="vc-object"${builder.objectOps.has(op) ? "" : " hidden"}>元素本身</span></div>
            <select class="vc-op" aria-label="比较方式">${optionList(builder.operators, op)}</select>
            <div class="vc-operand"${builder.noValueOps.has(op) ? " hidden" : ""}>
                <select class="vc-value-source" aria-label="比较值来源"${fixedOps.has(op) ? " hidden" : ""}>${optionList([["literal", "固定值"], ["field", "该对象的另一属性"], ["rootField", "起点元素的属性"]], c.valueSource || "literal")}</select>
                <input class="vc-value" aria-label="比较值" value="${esc(c.value ?? "")}" placeholder="${["inList", "notInList"].includes(op) ? "逗号分隔，如 in,out,inout" : ["typeIs", "typeIsNot"].includes(op) ? "如 Block、Port" : ["matches", "notMatches"].includes(op) ? "如 ^[a-z][A-Za-z0-9]*$" : c.valueSource && c.valueSource !== "literal" ? "属性名，如 lower" : "比较值"}">
            </div>
            <button type="button" class="icon-btn vc-remove" aria-label="删除条件" title="删除条件">×</button></div>`;
    }
    function groupMarkup(group, applicable, depth = 0) {
        return `<div class="visual-group" data-depth="${depth}"${applicable ? ' data-applicability="true"' : ""}>
            <div class="vg-head"><select class="vg-join" aria-label="条件组合">${optionList([["AND", "全部条件满足（AND）"], ["OR", "任一条件满足（OR）"]], group.join || "AND")}</select>
                <label class="vg-negate"><input class="vg-not" type="checkbox"${group.not ? " checked" : ""}>取反</label>
                ${depth ? '<button type="button" class="btn-sm vg-remove">删除组</button>' : ""}</div>
            <div class="vg-items">${(group.conditions || []).map(c => conditionRow(c, applicable)).join("")}${(group.groups || []).map(child => groupMarkup(child, applicable, depth + 1)).join("")}</div>
            <div class="vg-actions"><button type="button" class="btn-sm vg-add-condition">添加条件</button>${depth < 4 ? '<button type="button" class="btn-sm vg-add-group">添加条件组</button>' : ""}</div>
            </div>`;
    }
    function readGroup(group) {
        const result = { join: group.querySelector(":scope > .vg-head .vg-join").value, conditions: [], groups: [] };
        if (group.querySelector(":scope > .vg-head .vg-not").checked) result.not = true;
        group.querySelectorAll(":scope > .vg-items > .visual-condition").forEach(row => {
            const field = row.querySelector(".vc-field").value;
            const c = { field: field === "__custom__" ? row.querySelector(".vc-custom-field").value.trim() : field, op: row.querySelector(".vc-op").value, value: row.querySelector(".vc-value").value };
            if (row.querySelector(".vc-source").value === "root") c.source = "root";
            if (!builder.noValueOps.has(c.op) && !fixedOps.has(c.op) && row.querySelector(".vc-value-source").value !== "literal") c.valueSource = row.querySelector(".vc-value-source").value;
            result.conditions.push(c);
        });
        group.querySelectorAll(":scope > .vg-items > .visual-group").forEach(child => result.groups.push(readGroup(child)));
        return result;
    }
    function renderPath() {
        $("#visual-rule-path").innerHTML = definition.steps.map((step, index) => {
            const kind = step.kind || "related", relation = ["related", "relations"].includes(kind);
            return `<div class="visual-path-step" data-step="${index}">
                <div class="vp-step-heading"><b>第 ${index + 1} 步</b><button type="button" class="icon-btn vp-remove" aria-label="删除步骤">×</button></div>
                <label class="vp-field"><span>查找方式</span><select class="vp-kind" aria-label="查找方式">${optionList(builder.stepKinds, kind)}</select></label>
                <label class="vp-field"${relation ? "" : " hidden"}><span>关系类型</span><select class="vp-relation-choice" aria-label="关系类型"></select></label>
                <label class="vp-field"${relation ? "" : " hidden"}><span>关系方向</span><select class="vp-direction" aria-label="关系方向">${optionList([["out", "从当前对象出发"], ["in", "指向当前对象"], ["both", "任一方向"]], step.direction || "both")}</select></label>
                <label class="vp-field vp-relation-custom" hidden><span>自定义关系类型（英文）</span><input class="vp-relation" aria-label="自定义关系类型" value="${esc(step.relationType || "")}" placeholder="如 MyRelation；留空为任意语义关系"></label>
                <label class="vp-field"${kind === "reference" ? "" : " hidden"}><span>引用属性名</span><input class="vp-reference" value="${esc(step.field || "type")}" placeholder="如 type、behavior"></label>
                <label class="vp-field"><span>结果类型（可选）</span><select class="vp-target-choice" aria-label="结果类型"></select></label>
                <label class="vp-field vp-target-custom" hidden><span>自定义结果类型（英文）</span><input class="vp-target" aria-label="自定义结果类型" value="${esc(step.targetType || "")}" placeholder="如 MyPort；包含已识别特化类型"></label>
            </div>`;
        }).join("");
        refreshPathTypes();
        $("#visual-path-empty").hidden = definition.steps.length > 0;
        $("#visual-filter-hint").textContent = definition.steps.length ? "条件作用于最后一步找到的对象，也可选择起点元素。" : "没有查找步骤时，直接检查当前元素的属性。";
    }
    function render() {
        $("#visual-metaclass").value = definition.appliesMetaClass || "";
        renderTypeChoice();
        $("#visual-applicability").innerHTML = groupMarkup(definition.applicability || {}, true);
        $("#visual-rule-conditions").innerHTML = groupMarkup(definition, false);
        $("#visual-aggregate").value = definition.aggregate || "exists";
        $("#visual-count-op").value = definition.countOp || "gt";
        $("#visual-count-value").value = definition.countValue ?? 0;
        $("#visual-outcome").value = definition.outcome || "issue";
        $("#visual-count-op").hidden = $("#visual-count-value").hidden = definition.aggregate !== "count";
        renderPath();
    }
    function renderTypeChoice(preserveCustom = false) {
        const value = $("#visual-metaclass").value.trim();
        const custom = preserveCustom && $("#visual-metaclass-choice").value === "__custom__";
        const pool = targetTypePool(options.getKnownTypes?.());
        const raw = options.getTarget?.() || "";
        const targets = raw.split("|").map(part => {
            const text = part.trim();
            return pool.find(type => typeKey(type) === typeKey(text) || targetTypeLabel(type) === text) || text;
        }).filter(Boolean);
        const broad = !targets.length || targets.some(type => ["*", "modelelement", "元素"].includes(typeKey(type)));
        const seen = new Set();
        const types = pool.concat(targets).filter(type => {
            const key = typeKey(type);
            if (["*", "modelelement", "relation", "元素"].includes(key) || /diagram|\|/i.test(type) || hasCjk(type) || seen.has(key)) return false;
            seen.add(key);
            return broad || targets.some(target => typeKey(target) === "relation" ? relationTypes.has(key) : isSubtype(type, target));
        });
        const retained = value && !types.some(type => typeKey(type) === typeKey(value)) && pool.some(type => typeKey(type) === typeKey(value));
        const choices = [["", "不额外限制（沿用上方检测对象）"]].concat(types.map(type => {
            const cn = targetTypeLabel(type);
            return [type, cn === type ? type : `${cn}（${type}）`];
        }), retained ? [[value, `${targetTypeLabel(value)}（${value}；已保留，请核对检测对象）`]] : [], [["__custom__", "自定义类型…"]]);
        const selected = custom ? "__custom__" : !value ? "" : choices.some(([id]) => id === value) ? value : "__custom__";
        $("#visual-metaclass-choice").innerHTML = optionList(choices, selected);
        $("#visual-metaclass-custom").hidden = selected !== "__custom__";
    }
    function read() {
        const group = readGroup($("#visual-rule-conditions > .visual-group"));
        definition = {
            version: 3, ...group, appliesMetaClass: $("#visual-metaclass").value.trim(),
            applicability: readGroup($("#visual-applicability > .visual-group")),
            steps: Array.from(document.querySelectorAll("#visual-rule-path .visual-path-step")).map(row => {
                const step = { kind: row.querySelector(".vp-kind").value };
                const target = row.querySelector(".vp-target").value.trim();
                if (target) step.targetType = target;
                if (["related", "relations"].includes(step.kind)) {
                    step.relationType = row.querySelector(".vp-relation").value.trim();
                    step.direction = row.querySelector(".vp-direction").value;
                }
                if (step.kind === "reference") step.field = row.querySelector(".vp-reference").value.trim();
                return step;
            }),
            aggregate: $("#visual-aggregate").value, countOp: $("#visual-count-op").value,
            countValue: $("#visual-count-value").value, outcome: $("#visual-outcome").value
        };
        return legacy && JSON.stringify(definition) === legacySnapshot ? clone(legacy) : definition;
    }
    function setSource(script) {
        $("#f-script").value = script;
        if (root.RuleScriptEditor) root.RuleScriptEditor.setValue(script);
    }
    function unchangedScript(script) {
        const normalized = value => String(value || "").replace(/\r\n?/g, "\n").trim();
        return !!lastGenerated && normalized(script) === normalized(lastGenerated);
    }
    function scriptForSave() {
        const script = root.RuleScriptEditor ? root.RuleScriptEditor.getValue() : $("#f-script").value;
        // The editor shows only executable code; retain its visual definition on an unchanged save.
        return unchangedScript(script) ? builder.toScript(read()) : script;
    }
    function sync(write = true) {
        try {
            const source = builder.executableScript(builder.toScript(read()));
            $("#visual-rule-error").textContent = "";
            $("#visual-script-preview").textContent = source;
            lastGenerated = source;
            if (write) setSource(source);
            const aggregate = $("#visual-aggregate").selectedOptions[0].textContent;
            const path = definition.steps.map(step => builder.stepKinds.find(([id]) => id === step.kind)?.[1] + (step.targetType ? `（${step.targetType}）` : "")).join(" → ");
            const outcome = definition.outcome === "pass" ? "通过" : "问题";
            const otherwise = definition.outcome === "pass" ? "问题" : "通过";
            $("#visual-rule-summary").textContent = `${path || "检查当前元素"}；${definition.steps.length ? aggregate + "时" : "条件满足时"}判为${outcome}，否则判为${otherwise}。`;
            return true;
        } catch (error) {
            $("#visual-rule-error").textContent = error.message;
            $("#visual-script-preview").textContent = "请先完成条件设置。";
            $("#visual-rule-summary").textContent = "";
            return false;
        }
    }
    function mode(value) {
        const visual = value === "visual";
        $("#visual-rule-builder").hidden = !visual;
        $("#script-rule-editor").hidden = visual;
        document.querySelectorAll("[data-definition-mode]").forEach(button => {
            button.classList.toggle("active", button.dataset.definitionMode === value);
            button.setAttribute("aria-selected", String(button.dataset.definitionMode === value));
        });
        if (!visual && root.RuleScriptEditor) root.RuleScriptEditor.show();
    }
    function open(rule) {
        expandedPathTypes.clear();
        expandedRelationTypes.clear();
        const decoded = builder.decode(rule?.script) || builder.recoverGenerated(rule?.script);
        legacy = decoded?.version === 2 ? clone(decoded) : null;
        definition = decoded ? clone(decoded) : defaults();
        definition.steps = (definition.steps || []).map(step => ({ kind: "related", ...step }));
        definition.groups ||= [];
        previousTemplate = null;
        $("#visual-template-undo").hidden = true;
        $("#visual-template").value = "";
        $("#visual-applies-details").open = !!(definition.applicability?.conditions?.length || definition.applicability?.groups?.length);
        render();
        legacySnapshot = null;
        read();
        legacySnapshot = JSON.stringify(definition);
        mode(!rule || decoded ? "visual" : "script");
        if (decoded) sync();
        else if (!rule) { sync(false); lastGenerated = ""; setSource(""); }
        else { lastGenerated = ""; $("#visual-rule-error").textContent = ""; }
    }
    function groupAt(element) {
        const container = element.closest("#visual-applicability") ? "applicability" : null;
        let current = container ? definition.applicability : definition;
        const ancestors = [];
        for (let group = element; group && group.classList.contains("visual-group"); group = group.parentElement.closest(".visual-group")) ancestors.unshift(group);
        for (let i = 1; i < ancestors.length; i++) {
            const siblings = Array.from(ancestors[i].parentElement.children).filter(child => child.classList.contains("visual-group"));
            current = current.groups[siblings.indexOf(ancestors[i])];
        }
        return current;
    }
    function bind(config) {
        options = config || {};
        $("#visual-template").innerHTML = '<option value="">选择常见规则…</option>' + optionList(builder.templates.map(t => [t.id, t.label]), "");
        $("#visual-template-apply").addEventListener("click", () => {
            const id = $("#visual-template").value;
            if (!id) { $("#visual-rule-error").textContent = "请先选择一个模板"; return; }
            read();
            previousTemplate = { definition: clone(definition), target: $("#f-target").value, legacy, legacySnapshot };
            legacy = null;
            expandedPathTypes.clear();
            expandedRelationTypes.clear();
            definition = builder.fromTemplate(id);
            const template = builder.templates.find(t => t.id === id);
            options.setTarget(template.targetType);
            render(); sync();
            $("#visual-applies-details").open = !!definition.applicability?.conditions?.length;
            $("#visual-template-undo").hidden = false;
        });
        $("#visual-template-undo").addEventListener("click", () => {
            if (!previousTemplate) return;
            ({ definition, legacy, legacySnapshot } = previousTemplate);
            expandedPathTypes.clear();
            expandedRelationTypes.clear();
            options.setTarget(previousTemplate.target);
            previousTemplate = null; render(); sync(); $("#visual-template-undo").hidden = true;
        });
        document.querySelectorAll("[data-definition-mode]").forEach(button => button.addEventListener("click", async () => {
            const visual = button.dataset.definitionMode === "visual";
            if (visual && $("#visual-rule-builder").hidden) {
                const script = root.RuleScriptEditor ? root.RuleScriptEditor.getValue() : $("#f-script").value;
                if (script.trim() && !unchangedScript(script) && !await askConfirm({ title: "切换为可视化", message: "当前 JavaScript 已手动编写或修改。切换后将用可视化条件重新生成脚本，是否继续？", confirmText: "重新生成" })) return;
                if (!sync()) { mode("visual"); return; }
            }
            if (!visual && !$("#visual-rule-builder").hidden && ($("#f-script").value || lastGenerated) && !sync()) return;
            mode(button.dataset.definitionMode);
        }));
        $("#visual-add-step").addEventListener("click", () => { read(); definition.steps.push({ kind: "children" }); render(); sync(); });
        const host = $("#visual-rule-builder");
        host.addEventListener("input", event => {
            if (event.target.matches("input:not([type=checkbox])")) {
                if (event.target.matches(".vp-target, .vp-relation, .vp-reference, #visual-metaclass")) refreshPathTypes();
                sync();
            }
        });
        host.addEventListener("change", event => {
            const target = event.target;
            if (target.matches(".vp-relation-choice")) {
                const row = target.closest(".visual-path-step");
                if (target.value === "__all__") {
                    expandedRelationTypes.add(Number(row.dataset.step));
                    refreshPathTypes(); return;
                }
                row.querySelector(".vp-relation").value = target.value === "__custom__" ? "" : target.value;
                refreshPathTypes();
                if (target.value === "__custom__") row.querySelector(".vp-relation").focus();
            }
            if (target.matches(".vp-direction")) refreshPathTypes();
            if (target.matches(".vp-target-choice")) {
                const row = target.closest(".visual-path-step");
                if (target.value === "__all__") {
                    expandedPathTypes.add(Number(row.dataset.step));
                    refreshPathTypes(); return;
                }
                row.querySelector(".vp-target").value = target.value === "__custom__" ? "" : target.value;
                refreshPathTypes();
                if (target.value === "__custom__") row.querySelector(".vp-target").focus();
            }
            if (target.id === "visual-metaclass-choice") {
                const custom = target.value === "__custom__";
                $("#visual-metaclass-custom").hidden = !custom;
                $("#visual-metaclass").value = custom ? "" : target.value;
                renderTypeChoice(true);
                refreshPathTypes();
                if (custom) $("#visual-metaclass").focus();
            }
            if (target.id === "visual-template") return;
            if (target.id === "visual-aggregate") $("#visual-count-op").hidden = $("#visual-count-value").hidden = target.value !== "count";
            if (target.matches(".vp-kind")) {
                const index = Number(target.closest(".visual-path-step").dataset.step);
                expandedPathTypes.delete(index); expandedRelationTypes.delete(index);
            }
            if (target.matches(".vc-op, .vc-field, .vc-value-source, .vp-kind")) { read(); render(); }
            sync();
        });
        host.addEventListener("click", event => {
            const button = event.target.closest(".vg-add-condition, .vg-add-group, .vg-remove, .vc-remove, .vp-remove");
            if (!button) return;
            read();
            if (button.matches(".vp-remove")) { definition.steps.splice(Number(button.closest(".visual-path-step").dataset.step), 1); expandedPathTypes.clear(); expandedRelationTypes.clear(); }
            else {
                const groupElement = button.closest(".visual-group");
                const group = groupAt(groupElement);
                if (button.matches(".vg-add-condition")) group.conditions.push({ field: "name", op: "empty", value: "" });
                if (button.matches(".vg-add-group")) { group.groups ||= []; group.groups.push({ join: "AND", conditions: [{ field: "name", op: "empty", value: "" }], groups: [] }); }
                if (button.matches(".vc-remove")) {
                    const rows = Array.from(button.closest(".vg-items").children).filter(child => child.classList.contains("visual-condition"));
                    group.conditions.splice(rows.indexOf(button.closest(".visual-condition")), 1);
                }
                if (button.matches(".vg-remove")) {
                    const parent = groupElement.parentElement.closest(".visual-group");
                    const siblings = Array.from(groupElement.parentElement.children).filter(child => child.classList.contains("visual-group"));
                    groupAt(parent).groups.splice(siblings.indexOf(groupElement), 1);
                }
            }
            render(); sync();
        });
    }
    root.RuleVisualEditor = { bind, open, sync, refreshTargetTypes: () => { renderTypeChoice(true); refreshPathTypes(); }, getDefinition: read, scriptForSave };
})(window);
