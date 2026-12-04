/* Offline Monaco adapter. The textarea remains the persistence/fallback boundary. */
(function () {
    "use strict";
    let loading;
    let editor;
    let source;
    let host;
    let status;
    let syncing = false;
    let expanded = false;
    const apiFields = {
        element: { id: "元素 ID", name: "名称，可为空", metaClass: "元类", ownerId: "所属元素 ID", qualifiedName: "限定名", childrenIds: "子元素 ID 数组", stereotypes: "构造型数组", siblingNameKey: "同类型重名索引键", sourceXPath: "源路径" },
        context: { elements: "全部模型元素", relations: "全部关系，含图形连线", diagrams: "全部图", views: "全部视图", elementsById: "元素 ID → 元素数组", relationsById: "关系 ID → 关系数组", relationsByElement: "元素 ID → 关联关系数组", viewsByDiagram: "图 ID → 视图数组", graphicViewsByDiagram: "图 ID → 图形视图数组", siblingNameCount: "ownerId → name → 同名数量", typedSiblingNameCount: "ownerId → siblingNameKey → 数量", diagramNameCount: "ownerId → 图名 → 数量", diagramTypeNameCount: "ownerId → 类型|图名 → 数量", externalReferenceIds: "外部引用 ID 集合", connectedPortIds: "已连接端口 ID 集合", ibdPartIds: "内部块图部件 ID 集合", ibdConnectorIds: "内部块图连接器 ID 集合", cyclicDependencyIds: "循环依赖关系 ID 集合", cyclicGeneralizationIds: "循环泛化关系 ID 集合", cyclicCompositeIds: "循环组合关系 ID 集合", childrenByOwner: "ownerId → 子元素数组", diagramsById: "图 ID → 图数组", directRequirementViolations: "直接需求关联违规索引", semanticRelationsByElement: "元素 ID → 纯语义关系数组", typesWithPort: "具有端口的类型 ID 集合", viewsByElement: "模型元素 ID → 视图数组" }
    };
    const templates = {
        entry: "function main(element, context) {\n    return true;\n}",
        name: "function main(element, context) {\n    return element.name != null && String(element.name).trim().length > 0;\n}",
        duplicate: "function main(element, context) {\n    if (element.name == null || String(element.name).trim() === \"\") return true;\n    const names = (context.siblingNameCount || {})[String(element.ownerId)] || {};\n    return (names[String(element.name)] || 0) <= 1;\n}",
        relation: "function main(element, context) {\n    const relations = (context.relationsByElement || {})[String(element.id)] || [];\n    return relations.some(relation => relation.diagramLink !== true);\n}"
    };
    let lintTimer;
    // shortcut: template interpolations are masked with their literal; upgrade if scripts need linting inside ${...}.
    function maskNonCode(text) {
        const chars = String(text).split(""); let state = "code";
        for (let i = 0; i < chars.length; i++) {
            const c = chars[i], next = chars[i + 1];
            if (state === "line") { if (c === "\n") state = "code"; else if (c !== "\r") chars[i] = " "; continue; }
            if (state === "block") { if (c === "*" && next === "/") { chars[i] = chars[i + 1] = " "; i++; state = "code"; } else if (c !== "\n" && c !== "\r") chars[i] = " "; continue; }
            if (state !== "code") { if (c === "\\") { chars[i] = " "; if (i + 1 < chars.length) { if (chars[i + 1] !== "\n" && chars[i + 1] !== "\r") chars[i + 1] = " "; i++; } continue; } if (c === state) state = "code"; if (c !== "\n" && c !== "\r") chars[i] = " "; continue; }
            if (c === "/" && (next === "/" || next === "*")) { chars[i] = chars[i + 1] = " "; i++; state = next === "/" ? "line" : "block"; }
            else if (c === "'" || c === '"' || c === "`") { chars[i] = " "; state = c; }
        }
        return chars.join("");
    }
    function editDistance(a, b) {
        const row = Array.from({ length: b.length + 1 }, (_, i) => i);
        for (let i = 1; i <= a.length; i++) { let diagonal = row[0]; row[0] = i; for (let j = 1; j <= b.length; j++) { const old = row[j]; row[j] = Math.min(row[j] + 1, row[j - 1] + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1)); diagonal = old; } }
        return row[b.length];
    }
    function lint(text) {
        const code = maskNonCode(text), problems = [], known = Object.keys(apiFields.context);
        const add = (id, message, start, length) => problems.push({ id, message, start, end: start + Math.max(length || 1, 1) });
        const main = /\bfunction\s+main\s*\([^)]*\)\s*\{/.exec(code);
        if (!main) add("main", "缺少 main(element, context)", 0, Math.max(code.length, 1));
        for (const m of code.matchAll(/\.\s*attributes\s*\.\s*[\w$]+/g)) add("attributes", "属性已摊平到顶层，请写 element.字段名", m.index, m[0].length);
        for (const m of code.matchAll(/\bcontext\s*\.\s*([\w$]+)/g)) {
            const key = m[1]; if (known.includes(key)) continue;
            const near = known.map(name => [name, editDistance(key.toLowerCase(), name.toLowerCase())]).filter(([, n]) => n <= 2).sort((a, b) => a[1] - b[1])[0];
            add("context", "context 没有 " + key + (near ? "，是否想写 " + near[0] + "？" : ""), m.index, m[0].length);
        }
        const relation = /\bcontext\s*\.\s*relations\b/.exec(code);
        if (relation && !/\bdiagramLink\b/.test(code)) add("diagram-links", "relations 含图形连线，遍历前需跳过 diagramLink === true", relation.index, relation[0].length);
        if (main) {
            let depth = 1, end = main.index + main[0].length;
            for (; end < code.length && depth; end++) { if (code[end] === "{") depth++; else if (code[end] === "}") depth--; }
            const offset = main.index + main[0].length, body = code.slice(offset, Math.max(offset, end - 1)), tables = "(?:elements|relations|views|diagrams)";
            const patterns = [new RegExp("for\\s*\\(([^)]*context\\s*\\.\\s*" + tables + "[^)]*)\\)", "g"), new RegExp("context\\s*\\.\\s*" + tables + "\\s*\\.\\s*(?:filter|some|find|forEach)\\s*\\(", "g")];
            for (const re of patterns) for (const m of body.matchAll(re)) add("full-scan", "每个候选都会扫全表，建议改用索引键", offset + m.index, m[0].length);
        }
        for (const m of code.matchAll(/\b[\w$]+\s*\[[^\]]+\]\s*\|\|\s*\{\s*\}/g)) add("empty-fallback", "会让空值静默放行，应写 (字典 || {})[id]", m.index, m[0].length);
        for (const m of code.matchAll(/\b(?:elementsById|relationsById)\s*\[(?:[^\[\]]|\[[^\[\]]*\])+\]\s*\.\s*[\w$]+/g)) add("array-index", "索引值是数组，需要 [0]", m.index, m[0].length);
        return problems;
    }
    function updateLint(model) {
        if (!window.monaco || !model) return;
        const markers = lint(model.getValue()).map(problem => {
            const start = model.getPositionAt(problem.start), end = model.getPositionAt(problem.end);
            return { severity: window.monaco.MarkerSeverity.Warning, message: problem.message, code: problem.id,
                startLineNumber: start.lineNumber, startColumn: start.column, endLineNumber: end.lineNumber, endColumn: end.column };
        });
        window.monaco.editor.setModelMarkers(model, "rule-script-lint", markers);
    }
    function scheduleLint(model) { clearTimeout(lintTimer); lintTimer = setTimeout(() => updateLint(model), 400); }

    function load() {
        if (loading) return loading;
        loading = new Promise((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error("编辑器加载超时")), 20000);
            const base = new URL("vendor/monaco/vs/", document.baseURI).href;
            window.MonacoEnvironment = { getWorkerUrl: () => base + "base/worker/workerMain.js" };
            const script = document.createElement("script");
            script.src = base + "loader.js";
            script.onerror = () => { clearTimeout(timer); reject(new Error("编辑器资源加载失败")); };
            script.onload = () => {
                window.require.config({ paths: { vs: base.replace(/\/$/, "") } });
                window.require(["vs/editor/editor.main"], () => { clearTimeout(timer); resolve(window.monaco); }, error => { clearTimeout(timer); reject(error); });
            };
            document.head.appendChild(script);
        });
        return loading;
    }

    const declarations = `
/** 内置类型判断，识别元类、构造型与已知特化类型，无需在脚本中重复定义。 */
declare function ruleIsType(element: RuleElement | RuleView | null, type: string): boolean;
/** 判断图形或其引用的模型元素类型，由执行环境统一提供。 */
declare function ruleViewIsType(view: RuleView, context: RuleContext, type: string): boolean;
/** 按预建索引查找对象，结果按 ID 去重；不修改模型。 */
declare function ruleQuery(nodes: any[], context: RuleContext, step: { kind: string; targetType?: string; relationType?: string; direction?: string; field?: string }): any[];
/** 引用必须非空，且所有 ID 都在模型或已登记外部引用中。 */
declare function ruleReferencesValid(value: any, context: RuleContext): boolean;
/** 当前候选对象。解析出的属性直接位于对象顶层。 */
interface RuleElement {
    id: string; name: string | null; metaClass: string; ownerId: string | null;
    qualifiedName: string | null; childrenIds: string[]; stereotypes: string[];
    siblingNameKey: string; sourceXPath: string | null;
    [property: string]: any;
}
interface RuleRelation extends RuleElement {
    kind: string; sourceId: string | null; targetId: string | null;
    sourceIds: string[]; targetIds: string[]; endIds: string[];
    /** true 表示图形连线；统计语义关系时需要排除。 */
    diagramLink: boolean;
}
interface RuleDiagram extends RuleElement { type: string; viewIds: string[]; rootViewId: string | null; imageRef: string | null; }
interface RuleView { id: string; diagramId: string; modelElementId: string | null; kind: string; bounds: string | null; graphic: boolean; label: string | null; [property: string]: any; }
interface RuleContext {
    elements: RuleElement[]; relations: RuleRelation[]; diagrams: RuleDiagram[]; views: RuleView[];
    /** 同一 ID 可以对应多个元素，值是数组。 */
    elementsById: Record<string, RuleElement[]>;
    relationsById: Record<string, RuleRelation[]>;
    /** 按元素 ID 查询关联关系，可能包含图形连线。 */
    relationsByElement: Record<string, RuleRelation[]>;
    /** 语义关系索引，包含多端点并排除图形连线。 */
    semanticRelationsByElement: Record<string, RuleRelation[]>;
    childrenByOwner: Record<string, RuleElement[]>;
    viewsByElement: Record<string, RuleView[]>;
    diagramsById: Record<string, RuleDiagram[]>;
    viewsByDiagram: Record<string, RuleView[]>; graphicViewsByDiagram: Record<string, RuleView[]>;
    /** ownerId → name → 同名元素数量。键使用 String(value)。 */
    siblingNameCount: Record<string, Record<string, number>>;
    typedSiblingNameCount: Record<string, Record<string, number>>;
    diagramNameCount: Record<string, Record<string, number>>;
    diagramTypeNameCount: Record<string, Record<string, number>>;
    externalReferenceIds: Record<string, boolean>; connectedPortIds: Record<string, boolean>;
    ibdPartIds: Record<string, boolean>; ibdConnectorIds: Record<string, boolean>;
    cyclicDependencyIds: Record<string, boolean>; cyclicGeneralizationIds: Record<string, boolean>; cyclicCompositeIds: Record<string, boolean>;
}
declare var element: RuleElement;
declare var context: RuleContext;
declare var module: { exports: any };
declare var exports: any;
declare var console: { log(...args: any[]): void; info(...args: any[]): void; warn(...args: any[]): void; error(...args: any[]): void; debug(...args: any[]): void };
`;

    async function show() {
        source = document.getElementById("f-script");
        host = document.getElementById("rule-monaco");
        status = document.getElementById("script-editor-status");
        if (!source || !host) return;
        if (editor) {
            setValue(source.value);
            editor.layout();
            return;
        }
        try {
            if (status) status.textContent = "正在加载编辑器…";
            const monaco = await load();
            // Re-read the textarea after loading: the user may have opened another rule.
            if (!editor) {
                const js = monaco.languages.typescript.javascriptDefaults;
                js.setCompilerOptions({ target: monaco.languages.typescript.ScriptTarget.ESNext, allowNonTsExtensions: true, allowJs: true, checkJs: true, lib: ["esnext"] });
                // The backend accepts expressions and top-level return, not only JS files.
                // 2362 is valid JavaScript numeric coercion used by existing rules (for example, string bounds arithmetic).
                js.setDiagnosticsOptions({ noSemanticValidation: false, noSyntaxValidation: false, diagnosticCodesToIgnore: [1108, 2362, 7044] });
                js.addExtraLib(declarations, "file:///rule-api.d.ts");
                monaco.languages.registerCompletionItemProvider("javascript", {
                    triggerCharacters: ["."],
                    provideCompletionItems(model, position) {
                        const line = model.getLineContent(position.lineNumber).slice(0, position.column - 1);
                        const match = /\b(element|context)\.(\w*)$/.exec(line);
                        if (!match) return { suggestions: [] };
                        const range = new monaco.Range(position.lineNumber, position.column - match[2].length, position.lineNumber, position.column);
                        return { suggestions: Object.entries(apiFields[match[1]]).map(([name, detail]) => ({ label: name, insertText: name, detail, documentation: detail, kind: monaco.languages.CompletionItemKind.Property, range })) };
                    }
                });
                monaco.languages.registerHoverProvider("javascript", {
                    provideHover(model, position) {
                        const word = model.getWordAtPosition(position);
                        if (!word) return null;
                        const prefix = model.getLineContent(position.lineNumber).slice(0, word.startColumn - 1);
                        const match = /\b(element|context)\.$/.exec(prefix);
                        const detail = match && apiFields[match[1]][word.word];
                        return detail ? { range: new monaco.Range(position.lineNumber, word.startColumn, position.lineNumber, word.endColumn), contents: [{ value: detail }] } : null;
                    }
                });
                const model = monaco.editor.createModel(source.value, "javascript", monaco.Uri.parse("file:///rule.js"));
                editor = monaco.editor.create(host, { model, theme: "vs", automaticLayout: true, minimap: { enabled: false }, fontFamily: "Consolas, monospace", fontSize: 13, lineHeight: 21, tabSize: 4, insertSpaces: true, scrollBeyondLastLine: false, fixedOverflowWidgets: true, contextmenu: false, padding: { top: 12, bottom: 12 }, wordWrap: "on", ariaLabel: "规则 JavaScript 编辑器" });
                editor.onDidChangeModelContent(() => {
                    if (syncing) return;
                    source.value = editor.getValue();
                    source.dispatchEvent(new Event("input", { bubbles: true }));
                    scheduleLint(editor.getModel());
                });
                editor.onDidChangeCursorPosition(event => {
                    if (status) status.textContent = "第 " + event.position.lineNumber + " 行，第 " + event.position.column + " 列";
                });
                host.addEventListener("keydown", event => {
                    const mod = event.ctrlKey || event.metaKey;
                    if (mod && event.key.toLowerCase() === "s") { event.preventDefault(); event.stopPropagation(); document.getElementById("btn-modal-save").click(); }
                    if (mod && event.key.toLowerCase() === "v" && window.chrome && window.chrome.webview) { event.preventDefault(); event.stopPropagation(); editor.focus(); shellCmd("paste"); }
                }, true);
                bindContextMenu(host, () => [
                    { label: "撤销", key: "Ctrl+Z", onClick: () => editor.trigger("toolbar", "undo") },
                    { label: "重做", key: "Ctrl+Y", onClick: () => editor.trigger("toolbar", "redo") },
                    { sep: true },
                    { label: "复制", onClick: () => copyText(editor.getModel().getValueInRange(editor.getSelection()), "脚本") },
                    { label: "粘贴", onClick: async () => { editor.focus(); if (window.chrome && window.chrome.webview) shellCmd("paste"); else { try { window.RuleScriptEditor.insertText(await navigator.clipboard.readText()); } catch (error) { showToast("请按 Ctrl+V 粘贴", "info"); } } } },
                    { label: "查找", key: "Ctrl+F", onClick: () => editor.getAction("actions.find").run() }
                ]);
            }
            setValue(source.value);
            source.hidden = true;
            host.hidden = false;
            if (status) status.textContent = "JavaScript · 4 空格";
            scheduleLint(editor.getModel());
            editor.layout();
        } catch (error) {
            source.hidden = false;
            host.hidden = true;
            if (status) status.textContent = "编辑器加载失败，已保留文本编辑";
            console.error(error);
        }
    }

    function setValue(value) {
        value = String(value == null ? "" : value);
        if (source) source.value = value;
        if (!editor || editor.getValue() === value) return;
        syncing = true;
        try { editor.setValue(value); } finally { syncing = false; }
    }

    function expand(value) {
        expanded = !!value;
        document.getElementById("script-rule-editor").classList.toggle("script-expanded", expanded);
        const button = document.getElementById("script-expand");
        if (button) { button.textContent = expanded ? "收起编辑器" : "放大编辑"; button.setAttribute("aria-expanded", String(expanded)); }
        if (editor) editor.layout();
    }

    function init() {
        const root = document.getElementById("script-rule-editor");
        if (!root) return;
        document.getElementById("script-expand").addEventListener("click", () => expand(!expanded));
        document.getElementById("script-find").addEventListener("click", () => editor ? editor.getAction("actions.find").run() : document.getElementById("f-script").focus());
        document.getElementById("script-template-apply").addEventListener("click", async () => {
            const value = templates[document.getElementById("script-template").value];
            if (!value) return;
            source = document.getElementById("f-script");
            if (source.value.trim() && !(await askConfirm({ title: "使用脚本模板", message: "模板将替换当前脚本。是否继续？", detail: "编辑器内可用 Ctrl+Z 撤销这次替换。", confirmText: "替换" }))) return;
            if (editor) { editor.pushUndoStop(); editor.executeEdits("template", [{ range: editor.getModel().getFullModelRange(), text: value }]); editor.pushUndoStop(); editor.focus(); }
            else setValue(value);
        });
    }
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();

    window.RuleScriptEditor = {
        show, setValue, collapse: () => expand(false), isExpanded: () => expanded,
        lint,
        getValue: () => source ? source.value : document.getElementById("f-script").value,
        insertText: text => {
            if (!editor || !editor.hasTextFocus()) return false;
            editor.pushUndoStop();
            editor.executeEdits("shell-paste", [{ range: editor.getSelection(), text: String(text), forceMoveMarkers: true }]);
            editor.pushUndoStop();
            return true;
        },
        focus: () => editor && !host.hidden ? editor.focus() : document.getElementById("f-script").focus(),
        layout: () => { if (editor) editor.layout(); }
    };
})();
