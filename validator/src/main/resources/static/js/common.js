/* =========================================================
   通用工具：严重级别/来源映射、HTML转义、Toast、模型树构建
   ========================================================= */

const SEVERITY = {
    BLOCKER: { label: "阻断", cls: "sev-blocker" },
    ERROR:   { label: "错误", cls: "sev-error" },
    WARNING: { label: "警告", cls: "sev-warning" },
    INFO:    { label: "提示", cls: "sev-info" }
};

function sevInfo(code) {
    if (!code) return { label: "未知", cls: "sev-info" };
    const upper = String(code).toUpperCase();
    return SEVERITY[upper] || { label: code, cls: "sev-info" };
}

function severityLabel(code) {
    return sevInfo(code).label;
}

function sourceLabel(source) {
    const map = { parser: "解析器", builtin: "内置结构", rule: "规则" };
    return map[String(source || "").toLowerCase()] || source || "-";
}

function esc(s) {
    return String(s == null ? "" : s)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function showToast(msg, type) {
    type = type || "info";
    let box = document.getElementById("toast-box");
    if (!box) {
        box = document.createElement("div");
        box.id = "toast-box";
        document.body.appendChild(box);
    }
    const el = document.createElement("div");
    el.className = "toast " + type;
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(() => el.remove(), 3500);
}

function parseJsonSafe(text) {
    const trimmed = (text == null ? "" : String(text)).trim();
    try {
        return JSON.parse(trimmed);
    } catch (e) {
        // 容错：兼容学长导出的 test1.parsed.js（export const parsedModel = {...};）
        // 或从聊天里复制时带上的 ```json 代码块：只取首个 { 到最后一个 } 之间的内容再解析
        const start = trimmed.indexOf("{");
        const end = trimmed.lastIndexOf("}");
        if (start >= 0 && end > start) {
            const candidate = trimmed.substring(start, end + 1);
            try {
                return JSON.parse(candidate);
            } catch (ignored) {
                // 仍失败则继续抛原始错误
            }
        }
        throw new Error("JSON 解析失败：" + e.message);
    }
}

function fmtDate(ts) {
    const d = new Date(ts);
    const p = n => String(n).padStart(2, "0");
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) +
        " " + p(d.getHours()) + ":" + p(d.getMinutes()) + ":" + p(d.getSeconds());
}

/* ---------- localStorage 存取 ---------- */
const Store = {
    KEY_MODEL: "sysml.currentModel",
    KEY_RESULT: "sysml.lastResult",
    KEY_RESULT_TIME: "sysml.lastResultTime",
    KEY_SELECTION: "sysml.lastSelection",
    KEY_LAYOUT: "sysml.layout",
    KEY_OPEN_DOCS: "sysml.openDocs",
    KEY_TREE_OPEN: "sysml.treeOpen",
    KEY_RULES: "sysml.rulesCache",
    save(key, value) {
        try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* 忽略 */ }
    },
    load(key) {
        try {
            const raw = localStorage.getItem(key);
            return raw ? JSON.parse(raw) : null;
        } catch (e) { return null; }
    }
};

/* =========================================================
   列表页共用件：加载三态 / 请求序号 / 防抖 / 筛选状态持久化
   规则页与校验记录页原来各抄一份且行为不一致：一个有「加载中」一个没有，
   空列表和后端报错长得同一副灰字样子，慢响应还会反过来盖掉新结果。
   ========================================================= */
function listLoading(tbody, cols) {
    tbody.innerHTML = "<tr class='empty-row'><td colspan='" + cols + "'>加载中…</td></tr>";
}

/** 错误态要和「确实没有数据」区分开，并给一个重试入口 */
function listError(tbody, cols, msg, retry) {
    tbody.innerHTML = "<tr class='empty-row is-error'><td colspan='" + cols + "'>⚠ 加载失败：" + esc(msg) +
        (retry ? "　<button class='mini' data-retry='1'>重试</button>" : "") + "</td></tr>";
    if (retry) {
        const btn = tbody.querySelector("[data-retry]");
        if (btn) btn.addEventListener("click", e => { e.stopPropagation(); retry(); });
    }
}

function debounce(fn, ms) {
    let t = null;
    return function () {
        const self = this, args = arguments;
        clearTimeout(t);
        t = setTimeout(() => fn.apply(self, args), ms || 300);
    };
}

/** 请求序号：只让最后一次发出的响应落地 */
function makeSeq() {
    let n = 0;
    return { next: () => ++n, isCurrent: v => v === n };
}

/** 筛选/页码存 sessionStorage：切去工作台再回来不用重新筛一遍 */
const PageState = {
    load(key, defaults) {
        let obj = null;
        try {
            const raw = sessionStorage.getItem("sysml.page." + key);
            if (raw) obj = JSON.parse(raw);
        } catch (e) { obj = null; }
        return Object.assign({}, defaults || {}, obj || {});
    },
    save(key, obj) {
        try { sessionStorage.setItem("sysml.page." + key, JSON.stringify(obj)); } catch (e) { /* 忽略 */ }
    }
};

/* =========================================================
   由解析结果构建模型结构树（m-design 风格：单行紧凑、按真实包含层级组织、按需懒展开）
   统一把 elements / relations / diagrams 建成一棵无环包含树
   （根元素由 ownerId/childrenIds 推断；无法归位的项自动并列展示在根部）
   ========================================================= */

/* ---------- 树运行时状态（节点索引 / 展开状态 / 搜索辅助） ---------- */
const TREE = { model: null, nodes: [], sig: "", expanded: new Set(), hasSavedExpanded: false };

function treeShort(meta) {
    return String(meta || "").replace(/^.*:/, "");
}

/* ---------- 类型中文名（只用于显示，逻辑判断一律继续用英文） ----------
   译名口径与《用户手册》一致：
     · 图类型用中文全称（块定义图 / 内部块图 / 用例图…）
     · 元类与构造型用 OMG UML 2.5 / SysML 1.6 的通行中文译名（类 / 属性 / 块 / 端口…）
   键写 treeShort 之后的短名（`uml:Class` 存 `Class`）或图 type 的完整英文串。 */
const TYPE_CN = {
    // ── 结构元素 ──
    Model: "模型", Package: "包", Profile: "配置文件", ProfileApplication: "配置文件应用",
    Class: "类", AssociationClass: "关联类", Property: "属性", Operation: "操作", Port: "端口", Interface: "接口",
    DataType: "数据类型", ValueType: "值类型", Enumeration: "枚举", Signal: "信号",
    Constraint: "约束", InstanceSpecification: "实例规约", Comment: "注释",
    Parameter: "参数", ConnectorEnd: "连接器端", ExtensionEnd: "扩展端",
    Pin: "引脚", InputPin: "输入引脚", OutputPin: "输出引脚",
    // ── SysML 构造型 ──
    Block: "块", ConstraintBlock: "约束块", InterfaceBlock: "接口块", ValueBlock: "值块",
    ActivityPartition: "活动分区",
    ProxyPort: "代理端口", FlowPort: "流端口", FullPort: "完整端口",
    NestedConnectorEnd: "嵌套连接器端", ItemFlow: "项目流", Part: "部件",
    PartProperty: "部件属性", ValueProperty: "值属性", ConstraintProperty: "约束属性",
    ConstraintParameter: "约束参数",
    // ── 行为元素 ──
    Activity: "活动", Action: "动作", OpaqueAction: "不透明动作", CallBehaviorAction: "调用行为动作",
    AcceptEventAction: "接收事件动作", SendSignalAction: "发送信号动作",
    CallOperationAction: "调用操作动作", CreateObjectAction: "创建对象动作",
    InitialNode: "初始节点", ActivityFinalNode: "活动终止节点", FlowFinalNode: "流终止节点",
    DecisionNode: "判定节点", MergeNode: "合并节点", ForkNode: "分叉节点", JoinNode: "汇合节点",
    ActivityParameterNode: "活动参数节点", ObjectNode: "对象节点", ParameterNode: "参数节点",
    StateMachine: "状态机", State: "状态", Region: "区域", Pseudostate: "伪状态",
    FinalState: "终止状态", EntryPoint: "入口点", ExitPoint: "出口点", Choice: "选择点",
    Junction: "汇合点", ShallowHistory: "浅历史", DeepHistory: "深历史", Terminate: "终止节点",
    UseCase: "用例", Actor: "参与者", Include: "包含", Extend: "扩展用例",
    Lifeline: "生命线", Message: "消息",
    // ── 交互 ──
    Interaction: "交互", CombinedFragment: "组合片段", InteractionOperand: "交互操作数",
    ExecutionSpecification: "执行规约", OccurrenceSpecification: "出现规约",
    StateInvariant: "状态不变式", ProtocolConformance: "协议符合",
    TimeEvent: "时间事件", ChangeEvent: "变化事件", SignalEvent: "信号事件",
    // ── 需求（SysML 需求图）──
    Requirement: "需求", Satisfy: "满足", Verify: "验证", Refine: "精化", Trace: "追踪",
    Copy: "复制", DeriveReqt: "派生需求", Allocate: "分配", Rationale: "理由",
    Problem: "问题", TestCase: "测试用例", Conform: "符合",
    // ── 流 / 连接 ──
    Flow: "流", FlowProperty: "流属性", FlowSpecification: "流规约", BindingConnector: "绑定连接器",
    Substitution: "替换", CommunicationPath: "通信路径", InterruptFlow: "中断流",
    // ── 部署 ──
    Node: "部署节点", Device: "设备", Artifact: "制品", Deployment: "部署",
    // ── 字面量与表达式 ──
    LiteralString: "字符串字面量", LiteralInteger: "整数字面量", LiteralBoolean: "布尔字面量",
    LiteralNull: "空值字面量", LiteralUnlimitedNatural: "无限自然数字面量",
    OpaqueExpression: "不透明表达式", Expression: "表达式",
    // ── 关系 ──
    Transition: "迁移", ControlFlow: "控制流", ObjectFlow: "对象流", InformationFlow: "信息流",
    Dependency: "依赖", Generalization: "泛化", Realization: "实现", Connector: "连接器",
    Abstraction: "抽象", Usage: "使用", Extension: "扩展", InterfaceRealization: "接口实现",
    PackageImport: "包导入", PackageMerge: "包合并", ElementImport: "元素导入",
    Association: "关联",
    // ── 元模型自指 ──
    Stereotype: "构造型",
    // ── 规则里的检测对象（targetType）专用 ──
    "Model Element": "模型元素", Relation: "关系", "State Machine": "状态机",
    // ── 图类型（键为解析产物里的 type 原值）──
    "Activity Diagram": "活动图", "Block Definition Diagram": "块定义图",
    "Requirement Diagram": "需求图",
    "State Machine Diagram": "状态机图", "Internal Block Diagram": "内部块图",
    "Parametric Diagram": "参数图", "Profile Diagram": "配置文件图",
    "Use Case Diagram": "用例图", "Sequence Diagram": "顺序图", "Package Diagram": "包图",
    Diagram: "图"
};

/** 把元类 / 构造型 / 关系种类翻成中文；查不到就退回短名原文。 */
function cnType(name) {
    const s = String(name || "");
    if (!s) return "";
    return TYPE_CN[s] || TYPE_CN[treeShort(s)] || treeShort(s);
}

/** 图类型的中文名：查不到时剥掉 " Diagram" 后缀兜底，仍查不到就退回原文。 */
function cnDiagramType(type) {
    const t = String(type || "");
    if (!t) return "图";
    return TYPE_CN[t] || TYPE_CN[t.replace(/\s*Diagram$/i, "")] || t.replace(/\s*Diagram$/i, "") || "图";
}

/** 规则「检测对象」（targetType）的中文名。
    注意 targetType 存的是**英文元类名**，后端按包含匹配（填 Port 会连 PackageImport 一起命中），
    脚本里比对的也是英文原值——所以这个函数只用于显示，**绝不能把结果写回库里**。
    认不出来的（用户自建的元类）原样返回，不硬翻。 */
function targetTypeLabel(t) {
    const s = String(t == null ? "" : t).trim();
    if (!s) return "";
    return s.split("|").map(part => {
        const value = part.trim();
        return TYPE_CN[value] || TYPE_CN[treeShort(value)] || value;
    }).join("／");
}

/**
 * 规则「检测对象」的内置可选清单。
 *
 * /api/rules/target-types 返回的是**库里已用过的** targetType（SELECT DISTINCT），
 * 它只会随规则增加而增长，所以拿它当下拉候选，界面看起来就是个封闭集合 ——
 * 想新增一个类别，连名字都选不到。而 targetType 本身是自由文本：后端
 * matchesType() 会拿元素的 metaClass、关系的 kind、以及元素的构造型去比对，
 * 任何真实存在的元类/构造型都能当检测对象。
 *
 * ★ 这份清单不是按 UML/SysML 规范抄的，每一项都必须能追溯到解析端的一处位置：
 *   ① 伪类型 —— ModelValidationService.collectCandidates() 特判，不对应真实元类；
 *   ② 规则必需元类 —— src/sysml-whitelist.ts 的 RULE_REQUIRED_METACLASSES；
 *   ③ 解析端已知元类 —— src/parser.ts:13 的 knownMetaClasses（不在其中的元类
 *      解析时会报 UNKNOWN_METACLASS，也就是说「不是这个项目认识的东西」）；
 *   ④ 基线实际取值 —— examples/设计(1).mdxml 解析结果里真的出现过的
 *      metaClass / stereotype（用于 Catch ②③ 之外、模型里确实存在的那几个）；
 *   ⑤ 图类型 —— src/sysml-whitelist.ts 的 diagramTypeAliases。
 *
 * 对账脚本：`node tools/target-source-check.cjs`。清单里只要出现一项无出处，
 * 或漏掉一项有出处的，脚本就失败。**别凭规范印象往里加名字** —— 上一版列了
 * ValueBlock、FinalState、TestCase 这些解析端根本不产出的东西，选中就是必然
 * 命中 0 的空规则，比「选不到」更坑。规范里有、解析端没有的（DataType、
 * Enumeration、CombinedFragment 等）不进下拉，需要时直接填英文仍然可用。
 *
 * 顺序有两处语义：
 *   · "State Machine" 必须排在 StateMachine 之前 —— 两者中文都叫「状态机」，
 *     谁先出现就折到谁，规则库实际用的是前者；
 *   · 图类型排在最后，让「图」仍然优先命中 Diagram 而不是某个具体图类型。
 */
const TARGET_BUILTIN = [
    // ① 伪类型（collectCandidates 特判）
    "Model Element", "Relation", "State Machine",
    // ② 规则必需元类（sysml-whitelist.ts · RULE_REQUIRED_METACLASSES）
    "Model", "Package", "Class", "Block", "Property", "Operation", "Port", "Connector",
    "Association", "Dependency", "Generalization", "ConnectorEnd",
    "Actor", "UseCase", "Include", "Extend",
    "Activity", "Action", "OpaqueAction", "CallBehaviorAction", "ControlFlow",
    "InitialNode", "ActivityFinalNode", "FlowFinalNode", "Pseudostate",
    "Interaction", "Lifeline", "Message",
    "StateMachine", "State", "Transition",
    "Requirement", "Satisfy", "Verify", "DeriveReqt", "Refine", "Trace",
    "PackageImport", "PackageMerge",
    // ③ 解析端已知元类（parser.ts · knownMetaClasses；已剔除 DiagramInfo /
    //    CustomSort / additionalPackageImport / auxiliaryResource 这几个
    //    解析器内部标记，它们不是模型元素）
    "ActivityParameterNode", "InputPin", "OutputPin", "ObjectNode", "Region",
    "ConstraintBlock", "Constraint", "ConstraintParameter", "ConstraintProperty",
    "ValueProperty", "Node", "Device", "Artifact", "Deployment",
    "NestedConnectorEnd", "ProxyPort", "PartProperty", "InterfaceBlock",
    "ObjectFlow", "BindingConnector", "ItemFlow", "Allocate", "Flow",
    "Realization", "InterfaceRealization", "Substitution", "Abstraction",
    "CommunicationPath", "InterruptFlow",
    "OpaqueExpression", "LiteralString", "LiteralInteger", "LiteralUnlimitedNatural",
    "Comment", "ProfileApplication",
    // ④ 基线实际出现、但不在 ②③ 里的（元模型自指、剖面、以及几个白名单漏收的）
    "Stereotype", "Extension", "ExtensionEnd", "Profile",
    "Diagram", "InformationFlow", "Parameter",
    // ⑤ 图类型（sysml-whitelist.ts · diagramTypeAliases + 基线出现的 Profile Diagram）
    "Block Definition Diagram", "Internal Block Diagram", "Requirement Diagram",
    "Parametric Diagram", "Package Diagram", "Use Case Diagram",
    "Activity Diagram", "Sequence Diagram", "State Machine Diagram", "Profile Diagram"
];

/**
 * 检测对象候选池：库里已用过的 → 内置清单。
 *
 * 顺序有语义：折算中文名时池子里先命中的赢。「状态机」既是 StateMachine 也是
 * "State Machine" 的中文，而规则库里实际在用后者 —— 所以 known 必须排最前。
 *
 * ★ 不要再把 TYPE_CN 的键兜底塞进来。TYPE_CN 是「模型树显示用的中文表」，
 * 里面有 DataType / CombinedFragment 这类解析端压根不产出的元类；一旦回填到
 * 池子里，下拉就会重新长出必然命中 0 的选项，收窄清单等于白做。
 */
function targetTypePool(known) {
    const seen = Object.create(null);
    const out = [];
    const push = t => {
        const s = String(t == null ? "" : t).trim();
        if (!s) return;
        const k = s.toLowerCase();
        if (seen[k]) return;
        seen[k] = 1;
        out.push(s);
    };
    (known || []).forEach(push);
    TARGET_BUILTIN.forEach(push);
    return out;
}

/**
 * 把「界面上填的东西」折算成后端认的英文元类名。
 *
 * 后端 matchesType() 是拿元素的 metaClass（英文，如 uml:Port）去 contains 目标类型，
 * 所以 targetType 存中文会命中 0 个对象、规则静默空转。界面因此统一显示中文，
 * 但存库前必须折回英文 —— 就是这个函数的职责。
 *
 * 查找顺序刻意如此：
 *   ① 直接是英文原值（用户从文档里拷英文过来也要能用）；
 *   ② 命中候选池的中文名（known 在前，见 targetTypePool 的注释）；
 *   ③ 包含匹配兜底（填 port / UseCase 这类片段也对得上）。
 * 全都没命中就原样返回 —— 可能是用户自定义的元类/构造型，交给上层放行。
 *
 * ★ 这里刻意**不查 TYPE_CN 全表**。全表里躺着 DataType / CombinedFragment /
 * TestCase 这些解析端不产出的名字，查全表等于让它们也能「折算成功」并入库，
 * 结果是一条永远命中 0 的规则。宁可折不出来让上层拦下并提示填英文 ——
 * 用户填英文时是明确知道自己在指定元类的。
 */
function targetTypeValue(text, known) {
    const raw = String(text == null ? "" : text).trim();
    if (!raw) return "";
    const pool = targetTypePool(known);
    const lower = raw.toLowerCase();
    const exact = pool.find(t => String(t).toLowerCase() === lower);
    if (exact) return exact;
    const byCn = pool.find(t => targetTypeLabel(t) === raw);
    if (byCn) return byCn;
    const contain = pool.find(t => String(t).toLowerCase().indexOf(lower) >= 0);
    if (contain) return contain;
    return raw;
}

/** 是否还残留中文（说明没折算成英文，多半是没收录的名字） */
function hasCjk(s) {
    return /[\u3400-\u9FFF]/.test(String(s || ""));
}

const TREE_INDEX = new WeakMap();

function treeIndex(model) {
    const cached = model && TREE_INDEX.get(model);
    if (cached) return cached;
    const elements = (model && model.elements) || [];
    const relations = (model && model.relations) || [];
    const diagrams = (model && model.diagrams) || [];
    const nodes = [];
    const byCat = { element: [], relation: [], diagram: [] };

    function add(cat, list) {
        list.forEach(o => {
            const n = { kind: cat, o: o, kids: [], parent: -1, key: "" };
            n.seq = nodes.length;
            nodes.push(n);
            byCat[cat].push(n);
        });
    }
    add("element", elements);
    add("relation", relations);
    add("diagram", diagrams);

    // 展开状态 key：kind|id|序号（允许重复 id）
    const occ = {};
    nodes.forEach(n => {
        const id = n.o && n.o.id != null ? String(n.o.id) : "";
        const base = n.kind + "|" + id;
        occ[base] = (occ[base] || 0) + 1;
        n.key = base + "#" + occ[base];
    });

    // 通过 childrenIds 构建父子关系（元素/关系/图统一处理；无法解析的引用是校验问题，不进树）
    // 每类建一张 id→首个节点 的表：否则每个子引用都要重扫 855/430/54 条，整棵树是 O(n²)
    const firstById = {};
    ["element", "relation", "diagram"].forEach(cat => {
        const m = new Map();
        byCat[cat].forEach(n => {
            if (!n.o || n.o.id == null) return;
            const k = String(n.o.id);
            if (!m.has(k)) m.set(k, n);
        });
        firstById[cat] = m;
    });
    const assigned = new Set();
    nodes.forEach(n => {
        const cid = n.o && n.o.childrenIds;
        if (!cid) return;
        cid.forEach(id => {
            if (id == null) return;
            const sid = String(id);
            ["element", "relation", "diagram"].some(cat => {
                const child = firstById[cat].get(sid);
                if (!child) return false;
                const key = cat + "|" + sid;
                if (assigned.has(key)) return true; // 已被其它父挂载，跳过
                if (child.seq !== n.seq) {
                    assigned.add(key);
                    child.parent = n.seq;
                    n.kids.push(child.seq);
                }
                return true;
            });
        });
    });
    // 保序去重（安全兜底）
    nodes.forEach(n => {
        const seen = new Set();
        n.kids = n.kids.filter(k => (seen.has(k) ? false : (seen.add(k), true)));
    });

    // MagicDraw shows root-level semantic relationships in a dedicated Relations
    // folder under the model, then orders each sibling set by UML object kind/name.
    const modelRoot = nodes.find(n => n.kind === "element" && /:Model$/.test(String(n.o && n.o.metaClass || "")));
    if (modelRoot) {
        nodes.forEach(n => {
            if (n.kind !== "relation" || n.parent >= 0 || n.o.relationOrigin === "diagram") return;
            n.parent = modelRoot.seq;
            modelRoot.kids.push(n.seq);
        });
    }

    const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
    function treeOrder(n) {
        if (n.kind === "element" && /:Model$/.test(String(n.o && n.o.metaClass || ""))) return -1;
        if (n.kind === "relation") return 0;
        if (n.kind === "diagram") return 3;
        const meta = String((n.o && n.o.metaClass) || "");
        if (/:Package$/.test(meta)) return 1;
        if (/:Profile$/.test(meta)) return 2;
        if (/:Comment$/.test(meta)) return 4;
        if (/:ProfileApplication$/.test(meta)) return 5;
        return 6;
    }
    function treeOrderName(n) {
        const o = n.o || {};
        return String(o.name || o.qualifiedName || o.id || "");
    }
    nodes.forEach(n => {
        n.kids.sort((a, b) => {
            const left = nodes[a], right = nodes[b];
            return treeOrder(left) - treeOrder(right) ||
                collator.compare(treeOrderName(left), treeOrderName(right)) || left.seq - right.seq;
        });
    });
    const roots = nodes.filter(n => n.parent < 0);
    roots.sort((a, b) => treeOrder(a) - treeOrder(b) ||
        collator.compare(treeOrderName(a), treeOrderName(b)) || a.seq - b.seq);
    const idx = { elements: elements, relations: relations, diagrams: diagrams, nodes: nodes, roots: roots };
    if (model) TREE_INDEX.set(model, idx);
    return idx;
}

function treeSig(model) {
    if (!model) return "";
    const src = model.source || {};
    return String(src.fileName || model.id || "") + "|" + String(src.xmiVersion || "");
}

function treeReset(model) {
    const idx = treeIndex(model);
    TREE.model = model;
    TREE.nodes = idx.nodes;
    TREE.elements = idx.elements;
    TREE.relations = idx.relations;
    TREE.diagrams = idx.diagrams;
    TREE.roots = idx.roots;
    const sig = treeSig(model);
    if (sig !== TREE.sig) {
        // 真正的新模型（或重新粘贴）：清空旧展开状态
        const savedExpanded = treeLoadExpanded(model);
        TREE.expanded = new Set(savedExpanded || []);
        TREE.hasSavedExpanded = Array.isArray(savedExpanded);
        TREE.sig = sig;
    }
    return idx;
}

/* 无名对象（绘图边、未命名关联）走 refIndex 里补出来的「种类：源 → 目标」，
   免得模型树里出现一片 _2026x_4680178_… 这种没人看得懂的裸 ID */
function treeIndexName(n) {
    const id = n.o && n.o.id;
    const r = id != null ? modelRefById(TREE.model, id) : null;
    return r && r.name !== String(id) ? r.name : null;
}

/* 取某个 id 指向对象的「可读名」：解不开、或只拿到裸 ID 就当没有，别把 ID 当名字。
   lookup 可注入：refIndex 构建过程中不能回调 modelRefById（索引还没写回，会递归重建） */
function refReadableName(model, id, lookup) {
    if (id == null) return null;
    const r = lookup ? lookup(id) : modelRefById(model, id);
    if (!r || !r.name || r.name === String(id)) return null;
    return r.name;
}

/* 兜底退到 qualifiedName 时只取最后一段：整条 Model::3低轨…::架构模型 既放不下、
   又会被列宽硬切成「Model」。完整路径仍在行的悬停提示里（treeTitle 的「路径:」）。 */
function shortQualifiedName(o) {
    const q = String((o && o.qualifiedName) || "");
    if (!q) return null;
    return q.split("::").pop() || q;
}

/* 元素的「显示名」——全页唯一口径：模型树、属性面板、问题列表、右键菜单都走这里。
   根因是这类元素在 XMI 里**根本没有 name**：MagicDraw 是「显示时才算」的——
   动作取它调用的行为名、字面量取自己的值、注释取正文…，导出时都不写进属性。
   以前直接退到 qualifiedName，于是到处渲染成一整条 Model::…::x 路径。
   这套规则与画布完全对齐（app.js 的 mdDisplayName() / mdTypedName() 就是它）。 */
function derivedElementName(model, o, lookup) {
    if (!o) return null;
    const attrs = o.attributes || {};
    const ownName = o.name == null ? '' : String(o.name).replace(/&#(?:10|x0*a);/gi, '\n').replace(/&#(?:13|x0*d);/gi, '\r');
    if (/ActivityPartition$/.test(String(o.metaClass || "")) && !o.name) {
        const represented = refReadableName(model, attrs.represents, lookup);
        const target = attrs.represents == null ? null : lookup ? lookup(attrs.represents) : modelRefById(model, attrs.represents);
        const type = /(?:^|:)Property$/.test(String(target?.metaClass || '')) ? refReadableName(model, target.attributes?.type, lookup) : '';
        if (represented) return represented + (type ? ' : ' + type : '');
    }
    if (/CallBehaviorAction$/.test(String(o.metaClass || ""))) {
        const behavior = refReadableName(model, attrs.behavior, lookup);
        if (behavior) return ownName ? ownName + " : " + behavior : behavior;
    }
    if (/ActivityParameterNode$/.test(String(o.metaClass || ""))) {
        const parameter = refReadableName(model, attrs.parameter, lookup);
        if (!o.name && parameter) return parameter;
    }
    if (ownName.trim()) return ownName;
    const nameOf = id => refReadableName(model, id, lookup);
    const a = o.attributes || {};
    const meta = String(o.metaClass || "");
    if (/Action$/.test(meta)) {
        // 动作：框里写的是它调用的行为/操作/信号名（CallBehaviorAction / SendSignalAction…）
        const d = nameOf(a.behavior) || nameOf(a.operation) || nameOf(a.signal) || nameOf(a.event);
        if (d) return d;
    } else if (/:Property$/.test(meta)) {
        // 部件/属性：按 UML 记法只留「: 类型」（关联的成员端本来就不写名字）
        const t = nameOf(a.type) || (a.type && /^[_0-9]/.test(String(a.type)) ? null : String(a.type));
        if (t) return ": " + t;
    } else if (/:ConnectorEnd$/.test(meta)) {
        // 连接器端：显示它绑定的角色/部件，不然只剩一串谁也看不懂的 ID
        const d = nameOf(a.role) || nameOf(a.partWithPort);
        if (d) return d;
    } else if (/^uml:Literal(String|Integer|UnlimitedNatural|Boolean|Real|Null)$/.test(meta)) {
        // 字面量：显示它的值——属性的默认值、重数的上下界都落在这里
        const v = a.value;
        if (v !== undefined && v !== null && String(v) !== "") return String(v);
        return /Null$/.test(meta) ? "null" : "0";   // 其余字面量的 UML 默认值
    } else if (/:Comment$/.test(meta) && a.body) {
        // 注释：显示正文首行（全文在悬停提示里）
        const first = String(a.body).split(/&#10;|\r?\n/)[0].replace(/&#\d+;/g, " ").trim();
        if (first) return first;
    } else if (/:ProfileApplication$/.test(meta)) {
        // 元模型的管道元素：自己没有名字，qualifiedName 恰好就是 "Model"，别再冒充根模型
        return "(Profile 应用)";
    }
    return shortQualifiedName(o);
}

function treeDerivedName(o) { return derivedElementName(TREE.model, o); }

function treeLabel(n) {
    const o = n.o || {};
    const idxName = treeIndexName(n);
    if (n.kind === "diagram") {
        return { name: o.name || o.id || "(未命名图)", chip: diagramShort(o.type) };
    }
    if (n.kind === "relation") {
        return { name: o.name || idxName || o.id || "(未命名关系)", chip: cnType(o.kind || o.metaClass) || "关系" };
    }
    const st = (o.stereotypes || [])[0];
    const name = o.name
        || (o.id != null && String(o.id).indexOf("diagram-link:") === 0 ? idxName : null)
        || treeDerivedName(o)
        || o.id || "(未命名)";
    if (st) return { name: name, chip: cnType(st) };
    const short = treeShort(o.metaClass) || "元素";
    if (short === "LiteralString" || short === "LiteralUnlimitedNatural" || short === "LiteralInteger" || short === "OpaqueExpression") {
        return { name: name, chip: cnType(short), tiny: true };
    }
    return { name: name, chip: cnType(short) || "元素" };
}

function diagramShort(type) {
    return cnDiagramType(type);
}

function treeIconCls(n) {
    if (n.kind === "diagram") return "di";
    if (n.kind === "relation") return relationIconCls(n.o);
    const meta = String((n.o && n.o.metaClass) || "");
    const st0 = String(((n.o && n.o.stereotypes) || [])[0] || "").toLowerCase();
    if (/:(Model|Package|Profile|ProfileApplication)$/.test(meta)) return "pa";
    // 端口：SysML 端口在数据里也是 uml:Property + «Port」，必须先于属性判定
    if (/(Port|ProxyPort)$/.test(meta) || /^(port|proxyport|flowport|fullport)$/.test(st0)) return "pr";
    // 属性 / 部件：端口之外的 Property、part/valueProperty 等
    if (/:Property$/.test(meta) || /^(part|property|valueproperty|shared|reference)$/.test(st0)) return "pv";
    // 块 / 类（含 InterfaceBlock / ConstraintBlock 等构造型）
    if (/^(block|interfaceblock|constraintblock|valueblock)$/.test(st0) || /:Class$/.test(meta)) return "bl";
    if (/:StateMachine$/.test(meta)) return "sm";
    if (/:Region$/.test(meta) || /:State$/.test(meta)) return "st";
    if (/:Activity$/.test(meta)) return "ac";
    if (/(OpaqueAction|CallBehaviorAction|AcceptEventAction)$/.test(meta) || /Pin$/.test(meta) || /Node$/.test(meta)) return "ac";
    if (/:UseCase$/.test(meta)) return "uc";
    if (/:Actor$/.test(meta) || st0 === "actor") return "at";
    if (/:Comment$/.test(meta)) return "cm";
    return "el";
}

/* 按图标类别生成 SVG：照 MagicDraw 模型树图标的画法——
   形状取自图上真实 UML/SysML 记法；**描边一律深灰（由 CSS 的 .ic 统一给），
   颜色只进填充**，每类一个低饱和淡彩（包=牛皮纸黄、块/类=浅蓝紫、活动=浅橙…）。
   校验严重程度才用高饱和色，元素类型不用。 */
const TREE_ICON_FILL = {
    file: "#FFFFFF",
    pa: "#F6EBCE",          // 包 / 模型：MagicDraw 的牛皮纸黄
    di: "#DFF0E4",          // 图：浅青绿
    bl: "#DBE7F6",          // 块 / 类：浅蓝紫
    pr: "#EFEFEF",          // 端口：方块本身是实心深灰，底衬留中性
    pv: "#DCEFE4",          // 属性 / 部件：浅绿
    sm: "#E5E0F3",          // 状态机：浅紫
    st: "#F0E4F2",          // 状态：浅紫粉
    ac: "#FBE4CE",          // 活动 / 动作：浅橙
    uc: "#DCEDF8",          // 用例：浅蓝
    at: "#E7EAEE",          // 参与者：浅灰
    cm: "#FBF3D6",          // 注释：浅黄便签
    el: "#EDF0F3",          // 其它元素：中性灰
    re: "#E9ECF0", ra: "#E9ECF0", rd: "#E9ECF0", rf: "#E9ECF0",
    rm: "#E9ECF0", rn: "#E9ECF0", rt: "#E9ECF0", rc: "#E9ECF0"  // 边：中性，靠虚实线+箭头区分
};

/* 关系按 UML 记法分箭头形状：颜色统一，靠“虚实线 + 箭头类型”区分语义 */
function relationIconCls(o) {
    const s = (String((o && o.metaClass) || "") + " " + String((o && o.kind) || "") + " " +
        ((o && o.stereotypes) || []).join(" ")).toLowerCase();
    if (/connector|itemflow/.test(s)) return "rc";
    if (/transition/.test(s)) return "rt";
    if (/controlflow|objectflow|activityedge/.test(s)) return "rf";
    if (/message/.test(s)) return "rm";
    if (/generalization|inherit/.test(s)) return "rn";
    if (/dependency|abstraction|usage|realization|interface/.test(s)) return "rd";
    if (/association|link/.test(s)) return "ra";
    return "re";
}

function treeIconSvg(cls) {
    const f = TREE_ICON_FILL[cls] || TREE_ICON_FILL.el;
    const bodies = {
        // 解析结果文件根节点：大折角文档（不画内部横线，避免与“块”的三格框混淆）
        file: "<path fill='" + f + "' d='M3.1 1.6h6.4l3.6 3.6v9.2H3.1z'/>" +
            "<path fill='#D8E2EC' d='M9.5 1.6l3.6 3.6H9.5z'/>",
        // 包 / 模型：UML 包（左上带标签页）
        pa: "<path fill='" + f + "' d='M1.8 4.7V3.4h4.9l1.3 1.3h6.2v8.6H1.8z'/>" +
            "<path stroke-opacity='.5' d='M1.8 6.5h12.4'/>",
        // 图：图框里两个节点一条连线
        di: "<rect fill='" + f + "' x='1.6' y='2.4' width='12.8' height='11.2' rx='1'/>" +
            "<rect fill='#fff' x='3.2' y='4.1' width='3.8' height='2.7' rx='.4'/>" +
            "<rect fill='#fff' x='9.1' y='8.9' width='3.8' height='2.9' rx='.4'/>" +
            "<path d='M5.1 6.8l4.2 2.9'/>" +
            "<path fill='currentColor' stroke='none' d='M8.4 8.6l1.5.6-.7-1.4z'/>",
        // 关系（通用）：实线 + UML 开口箭头
        re: "<path d='M2.6 8h8.6'/>" +
            "<path d='M9.4 5.5l3.6 2.5-3.6 2.5'/>" +
            "<circle fill='currentColor' stroke='none' cx='2.4' cy='8' r='1.15'/>",
        // 关联：实线 + 两端小空心圆
        ra: "<path d='M3.4 8h9.2'/>" +
            "<circle fill='#fff' cx='2.5' cy='8' r='1.4'/>" +
            "<circle fill='#fff' cx='13.5' cy='8' r='1.4'/>",
        // 依赖 / 实现：虚线 + 开口箭头
        rd: "<path stroke-dasharray='2.4 1.8' d='M2 8h8'/>" +
            "<path d='M9.4 5.5l3.8 2.5-3.8 2.5'/>",
        // 泛化：实线 + 空心三角箭头
        rn: "<path d='M2.2 8h7.4'/>" +
            "<path fill='#fff' d='M9.2 4.9 14.1 8l-4.9 3.1z'/>",
        // 控制流 / 对象流：实线 + 实心箭头
        rf: "<path d='M2.2 8h8'/>" +
            "<path fill='currentColor' stroke='none' d='M9.9 5.3 14.1 8l-4.2 2.7z'/>",
        // 消息：虚线 + 实心箭头
        rm: "<path stroke-dasharray='2.4 1.8' d='M2.2 8h8'/>" +
            "<path fill='currentColor' stroke='none' d='M9.9 5.3 14.1 8l-4.2 2.7z'/>",
        // 状态迁移：起点短竖线 + 实线 + 开口箭头
        rt: "<path d='M3.2 4.3v7.4'/>" +
            "<path d='M3.2 8h6.8'/>" +
            "<path d='M9.4 5.5l3.8 2.5-3.8 2.5'/>",
        // 连接器：实线 + 中部交叉记号
        rc: "<path d='M1.8 8h12.4'/>" +
            "<path d='M6.2 5.5l3.6 5M9.8 5.5l-3.6 5'/>",
        // 块 / 类：MagicDraw 的 block 记号 = 矩形 + 右上角两个小方块
        bl: "<rect fill='" + f + "' x='1.6' y='2.6' width='12.8' height='10.8' rx='.6'/>" +
            "<rect fill='currentColor' stroke='none' x='9.1' y='3.5' width='2' height='2'/>" +
            "<rect fill='currentColor' stroke='none' x='12' y='3.5' width='2' height='2'/>",
        // 端口：穿过方块的一条线 + 实心小方块（SysML port 记法）
        pr: "<path d='M1.4 8h13.2'/>" +
            "<rect fill='currentColor' stroke='none' x='5.6' y='5.6' width='4.8' height='4.8'/>",
        // 属性 / 部件：组合菱形端点 + 线
        pv: "<path d='M6.4 8h7.8'/>" +
            "<path fill='" + f + "' d='M2.1 8l3.1-2.4L8.3 8l-3.1 2.4z'/>",
        // 状态机：框内初始点 + 一个状态
        sm: "<rect fill='" + f + "' x='1.6' y='2.6' width='12.8' height='10.8' rx='2.2'/>" +
            "<circle fill='currentColor' stroke='none' cx='4.5' cy='5.9' r='1.25'/>" +
            "<rect fill='#fff' x='7.6' y='8.3' width='5.1' height='3.4' rx='1.2'/>",
        // 状态：圆角框 + 区域小圆点
        st: "<rect fill='" + f + "' x='1.6' y='3.4' width='12.8' height='9.2' rx='2.6'/>" +
            "<circle fill='currentColor' stroke='none' cx='4.3' cy='6' r='1.15'/>",
        // 活动 / 动作：圆角动作框 + 流向箭头
        ac: "<rect fill='" + f + "' x='1.6' y='4.3' width='12.8' height='7.4' rx='3.3'/>" +
            "<path stroke-opacity='.8' d='M4.9 8h5.2M8.3 6.3 10.3 8l-2 1.7'/>",
        // 用例：椭圆
        uc: "<ellipse fill='" + f + "' cx='8' cy='8' rx='6.3' ry='4.5'/>",
        // 参与者：火柴人
        at: "<circle fill='" + f + "' cx='8' cy='3.5' r='1.9'/>" +
            "<path d='M8 5.4v4.4M4.3 7.1h7.4M8 9.8 5.7 14M8 9.8 10.3 14'/>",
        // 注释 / 便签：UML note（虚线折角框 + 文字线）
        cm: "<path fill='" + f + "' stroke-dasharray='2.6 1.4' d='M2.6 2.4h7.1l3.7 3.7v7.5H2.6z'/>" +
            "<path stroke-opacity='.6' d='M9.7 2.4v3.7h3.7'/>" +
            "<path stroke-opacity='.55' d='M4.6 7.4h4.6M4.6 9.5h6M4.6 11.6h3.2'/>",
        // 其它元素：通用菱形节点
        el: "<path fill='" + f + "' d='M8 2.1 13.9 8 8 13.9 2.1 8z'/>" +
            "<circle fill='currentColor' stroke='none' cx='8' cy='8' r='1.35'/>"
    };
    return "<svg viewBox='0 0 16 16' aria-hidden='true' focusable='false'>" +
        "<g fill='none' stroke='currentColor' stroke-width='1.1' stroke-linejoin='round' stroke-linecap='round'>" +
        (bodies[cls] || bodies.el) + "</g></svg>";
}

function treeTitle(n) {
    const o = n.o || {};
    const parts = [];
    if (o.qualifiedName) parts.push("路径: " + o.qualifiedName);
    if (o.sourceXPath) parts.push(o.sourceXPath);
    if (o.id != null) parts.push("ID: " + o.id);
    if (o.metaClass || o.type || o.kind) parts.push(o.metaClass || o.type || o.kind);
    return parts.join("  |  ");
}

function treeNodeHtml(n, visible) {
    const isFolder = n.kids.length > 0;
    const open = isFolder && visible && TREE.expanded.has(n.key);
    const lb = treeLabel(n);
    const icon = treeIconCls(n);
    const idAttr = n.o && n.o.id != null ? esc(String(n.o.id)) : "";
    return "<li class='tnode " + (isFolder ? "folder" : "leaf") + (open ? " open" : "") + "' data-idx='" + n.seq +
        "' data-kind='" + n.kind + "' data-id='" + idAttr + "'>" +
        "<div class='tw' title='" + esc(treeTitle(n)) + "'>" +
        "<span class='toggle'>" + (isFolder ? (open ? "▾" : "▸") : "") + "</span>" +
        "<span class='ic " + icon + "'>" + treeIconSvg(icon) + "</span>" +
        "<span class='nm'><span class='nmx'>" + esc(lb.name) + "</span></span>" +
        (isFolder ? "<span class='cnt'>" + (/:Model$/.test(String(n.o && n.o.metaClass || ""))
            ? n.kids.filter(i => TREE.nodes[i] && TREE.nodes[i].kind !== "relation").length
            : n.kids.length) + "</span>" : "") +
        "<span class='mt" + (lb.tiny ? " tiny" : "") + "'>" + esc(lb.chip) + "</span>" +
        "</div>" +
        (isFolder ? "<ul class='tk'>" + (open ? treeKidsHtml(n) : "") + "</ul>" : "") +
        "</li>";
}

/* ---------- 关系分组 ----------
   关系（关联/依赖…）是树里的次要信息，一个块底下动辄十几条，会把元素和图淹掉。
   同一父级下 ≥2 条关系就收进一个默认折叠的「关系」分组，分组落在原来第一条关系的位置，
   其余子级（元素、图）顺序不变。分组是**合成节点**、不在 TREE.nodes 里，
   展开状态复用 TREE.expanded（key 由父节点派生），所以重绘后状态不丢。 */
const REL_GROUP_MIN = 2;   // 只有一条时不建组：包一层反而多一行缩进

function relGroupKey(n) { return "grp|rel|" + n.key; }

function relGroupCount(rels) {
    const cnt = {};
    rels.forEach(r => {
        const k = treeShort((r.o && (r.o.kind || r.o.metaClass)) || "") || "关系";
        const cn = REL_KIND_CN[k] || k;
        cnt[cn] = (cnt[cn] || 0) + 1;
    });
    return Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a]).map(k => k + " " + cnt[k]).join(" · ");
}

function relGroupHtml(parentNode, rels) {
    const open = TREE.expanded.has(relGroupKey(parentNode));
    const sum = relGroupCount(rels);
    const groupName = /:Model$/.test(String(parentNode.o && parentNode.o.metaClass || "")) ? "Relations" : "关系";
    return "<li class='tnode folder tgrp relgrp" + (open ? " open" : "") +
        "' data-grp='" + esc(relGroupKey(parentNode)) + "' data-pidx='" + parentNode.seq + "'>" +
        "<div class='tw' title='" + esc(rels.length + " 条关系（" + sum + "），已收起；点左侧箭头展开") + "'>" +
        "<span class='toggle'>" + (open ? "▾" : "▸") + "</span>" +
        "<span class='ic re'>" + treeIconSvg("re") + "</span>" +
        "<span class='nm'><span class='nmx'>" + esc(groupName) + "</span></span>" +
        "<span class='cnt'>" + rels.length + "</span>" +
        "<span class='mt'>" + esc(sum) + "</span>" +
        "</div>" +
        "<ul class='tk'>" + (open ? rels.map(r => treeNodeHtml(r, true)).join("") : "") + "</ul>" +
        "</li>";
}

/* 懒渲染：分组展开时才把关系行填进 DOM */
function relGroupKidsHtml(pidx) {
    const p = TREE.nodes[parseInt(pidx, 10)];
    if (!p) return "";
    return p.kids.map(k => TREE.nodes[k])
        .filter(k => k && k.kind === "relation")
        .map(r => treeNodeHtml(r, true)).join("");
}

function treeKidsHtml(n) {
    const kids = n.kids.map(k => TREE.nodes[k]);
    const rels = kids.filter(k => k && k.kind === "relation");
    const modelRelations = /:Model$/.test(String(n.o && n.o.metaClass || ""));
    if (rels.length < REL_GROUP_MIN && !(modelRelations && rels.length)) return kids.map(k => treeNodeHtml(k, true)).join("");
    let done = false;
    return kids.map(k => {
        if (!k || k.kind !== "relation") return treeNodeHtml(k, true);
        if (done) return "";          // 所有关系只在第一条关系的位置渲染一次
        done = true;
        return relGroupHtml(n, rels);
    }).join("");
}

function treeStatsText(model) {
    const el = (model && (model.statistics ? model.statistics.elements : null)) != null ? model.statistics.elements : TREE.elements.length;
    const re = (model && (model.statistics ? model.statistics.relations : null)) != null ? model.statistics.relations : TREE.relations.length;
    const di = (model && (model.statistics ? model.statistics.diagrams : null)) != null ? model.statistics.diagrams : TREE.diagrams.length;
    return el + " 元素 · " + re + " 关系 · " + di + " 图";
}

function isTreeContainer(n) {
    return n && n.kind === "element" && /:(Model|Package|Profile)$/.test(String(n.o && n.o.metaClass || ""));
}

/* 由解析结果构建模型结构树（返回 HTML 字符串；默认展开文件节点与顶层唯一容器） */
function buildTree(model) {
    if (!model) {
        return "<div class='empty-hint'><svg class='i big'><use href='#i-tree'></use></svg><div>暂无模型，请先导入模型或解析结果</div></div>";
    }
    treeReset(model);
    const roots = TREE.roots;
    // 顶层容器（Model/Package/Profile）优先列出；无法归位的孤儿节点收进“其他”分组
    const topContainers = roots.filter(isTreeContainer);
    const others = roots.filter(n => !isTreeContainer(n));
    TREE.groups = { orphan: others };

    // 单一容器根默认展开一层，方便一眼看到各顶层包
    if (!TREE.hasSavedExpanded && topContainers.length === 1 && topContainers[0].kids.length) {
        TREE.expanded.add(topContainers[0].key);
    }

    const fileName = (model.source && model.source.fileName) || model.id || "模型";
    let html = "<ul class='tree'>" +
        "<li class='tfile open'><div class='tw'>" +
        "<span class='toggle'>▾</span>" +
        "<span class='tic'>" + treeIconSvg("file") + "</span>" +
        "<span class='nm' title='" + esc(fileName) + "'>" + esc(fileName) + "</span>" +
        "<span class='cnt'>" + treeStatsText(model) + "</span>" +
        "</div><ul class='tk'>";

    if (topContainers.length) {
        html += topContainers.map(n => treeNodeHtml(n, true)).join("");
        if (others.length) {
            html += "<li class='tnode folder tgrp' data-n='orphan'><div class='tw' title='无法按模型层级归位的元素/关系/图'>" +
                "<span class='toggle'>▸</span><span class='ic el'>" + treeIconSvg("el") + "</span>" +
                "<span class='nm'>其他（未归位）</span><span class='cnt'>" + others.length + "</span><span class='mt'>…</span>" +
                "</div><ul class='tk'></ul></li>";
        }
    } else {
        html += roots.map(n => treeNodeHtml(n, true)).join("");
    }
    html += "</ul></li></ul>";
    return html;
}

/* ---------- 搜索：平铺命中的模型元素/关系/图 ---------- */
function treeSearchText(n) {
    const o = n.o || {};
    // 带上「显示名」：动作在树里/画布上显示的是它调用的行为名，搜索时也得搜得到
    return [o.name, o.qualifiedName, o.id, o.metaClass, o.kind, o.type,
        (o.stereotypes || []).join(" "), o.sourceXPath, treeDerivedName(o), n.kind].join(" | ").toLowerCase();
}

function treeSearchRowHtml(n) {
    const lb = treeLabel(n);
    const qn = (n.o && n.o.qualifiedName) ? "<span class='q'>" + esc(n.o.qualifiedName) + "</span>" : "";
    const idAttr = n.o && n.o.id != null ? esc(String(n.o.id)) : "";
    return "<li class='tnode leaf hit' data-kind='" + n.kind + "' data-id='" + idAttr + "'>" +
        "<div class='tw' title='" + esc(treeTitle(n)) + "'>" +
        "<span class='toggle'></span>" +
        "<span class='ic " + treeIconCls(n) + "'>" + treeIconSvg(treeIconCls(n)) + "</span>" +
        "<span class='nm'><span class='nmx'>" + esc(lb.name) + "</span>" + qn + "</span>" +
        "<span class='mt" + (lb.tiny ? " tiny" : "") + "'>" + esc(lb.chip) + "</span>" +
        "</div></li>";
}

function treeSearchHtml(model, q) {
    if (!model) {
        return "<div class='empty-hint'><svg class='i big'><use href='#i-tree'></use></svg><div>暂无模型，请先导入模型或解析结果</div></div>";
    }
    treeReset(model);
    q = String(q || "").trim().toLowerCase();
    if (!q) return buildTree(model);
    const hits = [];
    TREE.nodes.forEach(n => {
        if (treeSearchText(n).indexOf(q) >= 0) hits.push(n);
    });
    const MAX = 300;
    /* 命中数一大就把图挤掉了，图反而打不开——图永远排在前面 */
    hits.sort((a, b) => (a.kind === "diagram" ? 0 : 1) - (b.kind === "diagram" ? 0 : 1));
    const shown = hits.slice(0, MAX);
    let html = "<ul class='tree search'>" +
        "<li class='search-note'>命中 <b>" + hits.length + "</b> 项" + (hits.length > MAX ? "（仅显示前 " + MAX + " 项）" : "") + "</li>";
    html += shown.map(treeSearchRowHtml).join("");
    if (!shown.length) {
        html += "<li class='search-note'>没有匹配的元素、关系或图</li>";
    }
    html += "</ul>";
    return html;
}

/* 展开树中某节点路径并在 DOM 中定位高亮；返回是否找到（选中操作请再调用 selectTreeItem） */
function revealTreeItem(wrap, kind, id) {
    if (!wrap || !TREE.model) return false;
    const nodes = TREE.nodes;
    let target = null;
    nodes.forEach(n => {
        if (!target && n.kind === kind && n.o && String(n.o.id) === String(id)) target = n;
    });
    if (!target) return false;
    const chain = [];
    let cur = target;
    const guard = new Set();
    while (cur && cur.parent >= 0 && !guard.has(cur.seq)) {
        guard.add(cur.seq);
        chain.unshift(cur.parent);
        cur = nodes[cur.parent];
    }
    chain.forEach(pid => { if (nodes[pid]) TREE.expanded.add(nodes[pid].key); });
    // 合成的关系分组不在 parent 链中。目标可能是关联端、连接器端等关系的后代，
    // 必须展开路径上每一层关系分组，而不只是目标本身为关系的情况。
    chain.concat(target.seq).forEach(idx => {
        const n = nodes[idx];
        if (!n || n.kind !== "relation" || n.parent < 0) return;
        const p = nodes[n.parent];
        const modelRelations = /:Model$/.test(String(p && p.o && p.o.metaClass || ""));
        if (p && (modelRelations || p.kids.filter(k => nodes[k] && nodes[k].kind === "relation").length >= REL_GROUP_MIN)) {
            TREE.expanded.add(relGroupKey(p));
        }
    });
    // 根据展开状态重建视图（懒加载会按需渲染整条路径）
    wrap.innerHTML = buildTree(TREE.model);
    // 无法归位的根节点在“其他”合成分组内，同样不出现在 parent 链中。
    const root = nodes[chain.length ? chain[0] : target.seq];
    if (root && TREE.groups && TREE.groups.orphan.includes(root)) {
        const group = wrap.querySelector("li[data-n='orphan']");
        if (group) {
            group.classList.add("open");
            group.querySelector(":scope > .tw > .toggle").textContent = "▾";
            group.querySelector(":scope > ul.tk").innerHTML = TREE.groups.orphan.map(n => treeNodeHtml(n, true)).join("");
        }
    }
    const sel = wrap.querySelector("li[data-kind='" + kind + "'][data-id='" + esc(String(id)) + "']");
    if (!sel) return false;
    wrap.querySelectorAll("li.select").forEach(x => x.classList.remove("select"));
    sel.classList.add("select");
    if (sel.scrollIntoView) sel.scrollIntoView({ block: "nearest" });
    return true;
}

/* 树折叠/展开（委托，防止重复渲染叠加多个监听器） */
function bindTreeToggle(root) {
    if (root.__treeBound) return;
    root.__treeBound = true;
    bindTreeKeys(root); // 树重绘只换 innerHTML，容器上的键盘导航绑一次即可（内部自带重复绑定保护）
    root.addEventListener("click", e => {
        const toggle = e.target.closest(".toggle");
        if (!toggle) return;
        const li = toggle.closest("li");
        if (!li) return;
        const ul = li.querySelector("ul.tk");
        if (!ul) return;
        if (li.classList.contains("tfile")) {
            li.classList.toggle("open");
            toggle.textContent = li.classList.contains("open") ? "▾" : "▸";
            return;
        }
        // 关系分组（合成节点）：状态存 TREE.expanded，子级懒渲染
        if (li.dataset.grp) {
            const ul = li.querySelector(":scope > ul.tk");
            if (li.classList.contains("open")) {
                li.classList.remove("open");
                TREE.expanded.delete(li.dataset.grp);
                toggle.textContent = "▸";
            } else {
                li.classList.add("open");
                TREE.expanded.add(li.dataset.grp);
                if (ul && !ul.childElementCount) ul.innerHTML = relGroupKidsHtml(li.dataset.pidx);
                toggle.textContent = "▾";
            }
            return;
        }
        if (li.classList.contains("tgrp")) {
            if (li.classList.contains("open")) {
                li.classList.remove("open");
                toggle.textContent = "▸";
            } else {
                li.classList.add("open");
                const ul = li.querySelector("ul.tk");
                if (ul && !ul.childElementCount) {
                    const list = (TREE.groups && TREE.groups[li.dataset.n]) || [];
                    ul.innerHTML = list.map(n => treeNodeHtml(n, true)).join("");
                }
                toggle.textContent = "▾";
            }
            return;
        }
        const idx = parseInt(li.dataset.idx, 10);
        const n = TREE.nodes[idx];
        if (!n) return;
        if (li.classList.contains("open")) {
            li.classList.remove("open");
            TREE.expanded.delete(n.key);
            toggle.textContent = "▸";
        } else {
            li.classList.add("open");
            TREE.expanded.add(n.key);
            if (!ul.childElementCount) ul.innerHTML = treeKidsHtml(n);
            toggle.textContent = "▾";
        }
    });
}

/* 树节点选中（委托，防重复绑定）；onSelect({kind,id}) kind 为 element/relation/diagram */
function bindTreeSelect(root, onSelect) {
    if (root.__treeSelectBound) return;
    root.__treeSelectBound = true;
    root.addEventListener("click", e => {
        if (e.target.closest(".toggle")) return; // 折叠按钮不触发选中
        // 只忽略“文件根行”本身的点击；整棵树嵌套在 li.tfile 内部，不能因命中祖先而跳过子树节点
        const ownRow = e.target.closest("li");
        if (ownRow && ownRow.classList.contains("tfile")) return;
        // 关系分组行不是模型对象：点它不该顺带选中它挂着的那个父元素
        const hit = e.target.closest("li[data-kind], li.relgrp");
        if (!hit || hit.classList.contains("relgrp")) return;
        const li = hit;
        root.querySelectorAll("li[data-kind].select").forEach(x => x.classList.remove("select"));
        li.classList.add("select");
        if (onSelect) onSelect({ kind: li.dataset.kind, id: li.dataset.id });
    });
}

/* 树键盘导航：折叠的子孙不在 DOM 里，所以「可见行」= 当前 DOM 顺序；
   焦点停在容器上，用 .kb 标出当前行（重绘后不丢 tabIndex） */
function bindTreeKeys(root) {
    if (root.__treeKeysBound) return;
    root.__treeKeysBound = true;
    root.setAttribute("role", "tree");
    root.tabIndex = 0;
    // 关系分组行没有 data-kind（不是模型对象，不参与选中），但键盘也要能走到它
    const rows = () => Array.prototype.slice.call(root.querySelectorAll("li[data-kind] > .tw, li.relgrp > .tw"));
    const clear = () => { rows().forEach(r => r.classList.remove("kb")); };
    const show = row => {
        clear();
        if (!row) return;
        row.classList.add("kb");
        if (row.scrollIntoView) row.scrollIntoView({ block: "nearest" });
    };
    const current = list => root.querySelector(".tw.kb") || root.querySelector("li.select > .tw") || list[0];
    root.addEventListener("focus", () => show(current(rows())));
    root.addEventListener("blur", clear);
    root.addEventListener("click", e => {
        const tw = e.target.closest(".tw");
        if (tw) show(tw);
    });
    root.addEventListener("keydown", e => {
        const list = rows();
        if (!list.length) return;
        const cur = current(list);
        const i = list.indexOf(cur);
        const li = cur.parentElement;   // .tw 永远是行 li 的直接子节点（含关系分组行）
        const folder = li && li.classList.contains("folder");
        const opened = li && li.classList.contains("open");
        const toggle = cur.querySelector(".toggle");
        if (e.key === "ArrowDown") { e.preventDefault(); show(list[Math.min(i + 1, list.length - 1)]); }
        else if (e.key === "ArrowUp") { e.preventDefault(); show(list[Math.max(i - 1, 0)]); }
        else if (e.key === "ArrowRight") { e.preventDefault(); if (folder && !opened && toggle) toggle.click(); }
        else if (e.key === "ArrowLeft") {
            e.preventDefault();
            if (folder && opened && toggle) { toggle.click(); show(cur); return; }
            const parent = li && li.parentElement.closest("li[data-kind], li.relgrp");
            if (parent) show(parent.querySelector(".tw"));
        } else if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            if (folder && toggle) toggle.click(); // 有子级先展开/折叠，和资源管理器一致
            else cur.click();                      // 叶子：选中（走既有点击委托）
        } else if (e.key === "Home") { e.preventDefault(); show(list[0]); }
        else if (e.key === "End") { e.preventDefault(); show(list[list.length - 1]); }
    });
}

/* 展开/收起一个树行（等价于点击该行的折叠箭头）；叶子行无子级则忽略 */
function treeToggleRow(li) {
    if (!li) return false;
    const toggle = li.querySelector(":scope > .tw > .toggle");
    if (!toggle) return false;
    toggle.click();
    return true;
}

/* 递归展开/收起一棵子树。
   子级是"展开时才渲染进 DOM"的，所以展开必须边点开边往下走 ——
   一次性 querySelectorAll 只能拿到展开前那一层。 */
function treeSetOpen(li, open) {
    if (!li) return;
    const toggle = li.querySelector(":scope > .tw > .toggle");
    if (!toggle) return;
    if (open) {
        if (!li.classList.contains("open")) toggle.click();
        li.querySelectorAll(":scope > ul.tk > li.tnode, :scope > ul.tk > li.tgrp").forEach(k => treeSetOpen(k, true));
    } else {
        // 先把已渲染的后代逐层收起，再收起当前节点；重新展开父级后后代仍保持收起。
        li.querySelectorAll(":scope > ul.tk > li.tnode, :scope > ul.tk > li.tgrp").forEach(k => treeSetOpen(k, false));
        if (li.classList.contains("open")) toggle.click();
    }
}
/* 树行双击（委托，防重复绑定）：双击行 = 在树内展开/收起，不打开中间区域
   双击折叠箭头不触发（避免与单击展开叠加成两次切换）；双击文件根行不触发 */
function bindTreeOpen(root, onOpen) {
    if (root.__treeOpenBound) return;
    root.__treeOpenBound = true;
    root.addEventListener("dblclick", e => {
        if (e.target.closest(".toggle")) return; // 双击折叠箭头交给单击展开逻辑
        const li = e.target.closest("li");
        if (!li || li.classList.contains("tfile")) return; // 文件根行不响应
        if (!li.classList.contains("tnode") && !li.classList.contains("tgrp")) return;
        if (onOpen) onOpen(li);
    });
}

/* ---------- 校验问题定位：把问题里的元素 ID 映射回模型树对象 ---------- */
/* 按 ID 在模型的 元素/关系/图/视图 中查找；inTree=false 表示该对象不在模型结构树里（如视图）
   同一个 model 对象只建一次 id→ref 索引：整模型 2050 条，逐条线性 find 会让每处引用解析都变成 O(2050)。 */
const MODEL_REF_INDEX = new WeakMap();

/* 关系种类的中文名已并入 TYPE_CN（见文件上方），这里保留别名给旧调用点；
   两份表各自维护迟早会漂移，现在只有一个来源。 */
const REL_KIND_CN = TYPE_CN;
const RULE_CATEGORIES = Object.freeze({
    ACT: "活动图", BDD: "块定义图", GEN: "通用规则", IBD: "内部块图", INT: "端口与接口",
    PAR: "参数图", PKG: "包图", REQ: "需求图", SEQ: "顺序图", STM: "状态机图",
    STR: "结构关系", USE: "用例图"
});
function ruleCategoryCode(rule) {
    const code = String(rule.category || rule.ruleCode || "").toUpperCase();
    const prefix = code.split("-")[0];
    return Object.prototype.hasOwnProperty.call(RULE_CATEGORIES, prefix) ? prefix : "CUSTOM";
}
function issueScopeIds(model, kind, id) {
    const ids = new Set([String(id)]);
    const children = new Map();
    for (const item of [...(model.elements || []), ...(model.relations || []), ...(model.diagrams || [])]) {
        const owner = String(item.ownerId || "");
        if (!children.has(owner)) children.set(owner, []);
        children.get(owner).push(String(item.id));
        for (const child of item.childrenIds || []) {
            const key = String(item.id);
            if (!children.has(key)) children.set(key, []);
            children.get(key).push(String(child));
        }
    }
    const queue = Array.from(ids);
    for (let i = 0; i < queue.length; i++) {
        for (const child of children.get(queue[i]) || []) {
            if (!ids.has(child)) { ids.add(child); queue.push(child); }
        }
    }
    const objects = new Set(ids);
    for (const view of model.views || []) {
        if (objects.has(String(view.diagramId)) || (kind !== "diagram" && objects.has(String(view.modelElementId)))) {
            ids.add(String(view.id));
            ids.add("diagram-link:" + view.id);
            if (kind === "diagram" && view.modelElementId) ids.add(String(view.modelElementId));
        }
    }
    return ids;
}

function refIndex(model) {
    if (!model || typeof model !== "object") return null;
    const cached = MODEL_REF_INDEX.get(model);
    if (cached) return cached;
    const map = new Map();
    const put = (list, kind, inTree) => {
        (list || []).forEach(o => {
            if (!o || o.id == null) return;
            const sid = String(o.id);
            if (map.has(sid)) return;
            // diagram-link:* 是解析端给「某条关系在某张图上的绘图边」造的合成 ID，
            // 它的 qualifiedName 其实是所属图的路径，拿来当名字会让人以为是元素名。
            const synthetic = sid.indexOf("diagram-link:") === 0;
            map.set(sid, {
                kind: kind, id: sid, o: o, synthetic: synthetic,
                name: synthetic ? sid : refName(o, kind), inTree: inTree
            });
        });
    };
    put(model.elements, "element", true);
    put(model.relations, "relation", true);
    put(model.diagrams, "diagram", true);
    put(model.views, "view", false);
    // 第二遍：元素「显示名」——XMI 里没有 name 的元素（动作/字面量/注释/无名成员端…）
    // 必须补上派生名，否则它们会以整条 Model::…::x 路径出现在模型树、属性面板、
    // 问题列表和右键菜单里。lookup 直接读 map：此刻 MODEL_REF_INDEX 还没写回，
    // 回调 modelRefById 会递归重建索引。
    const lookup = id => map.get(String(id));
    (model.elements || []).forEach(o => {
        if (!o || o.id == null) return;
        const cur = map.get(String(o.id));
        if (!cur || cur.synthetic) return;   // 绘图边的合成名交给下面 fill 生成
        const d = derivedElementName(model, o, lookup);
        if (d) cur.name = d;
    });
    // 第三遍：无名对象（绘图边、未命名关联等）用「种类：源 → 目标」补可读名
    const shortOf = id => {
        const r = map.get(String(id));
        if (!r) return null;
        const o = r.o || {};
        // 端点用短名：qualifiedName 是 Model::x::y::活动模型 这种整路径，塞进标签没人看得完
        return o.name || (o.qualifiedName ? String(o.qualifiedName).split("::").pop() : r.name) || null;
    };
    const fill = (list) => {
        (list || []).forEach(o => {
            if (!o || o.id == null) return;
            const cur = map.get(String(o.id));
            if (!cur || cur.name !== cur.id) return; // 已有可读名的不动
            const srcs = o.sourceIds && o.sourceIds.length ? o.sourceIds : (o.sourceId ? [o.sourceId] : []);
            const tgts = o.targetIds && o.targetIds.length ? o.targetIds : (o.targetId ? [o.targetId] : []);
            const ends = (o.endIds || []).map(shortOf).filter(Boolean);
            const meta = treeShort(o.kind) || treeShort(o.metaClass);
            const cn = REL_KIND_CN[meta] || (meta ? treeShort(meta) : "") || "关系";
            if (srcs.length || tgts.length) {
                // 泛化的「特殊端」按 UML 语义就是它自己所属的那个分类器，契约里不写 sourceId
                const s = srcs.map(shortOf).filter(Boolean)[0]
                    || (meta === "Generalization" ? shortOf(o.ownerId) : null)
                    || "(未知)";
                const t = tgts.map(shortOf).filter(Boolean)[0] || "(未知)";
                cur.name = cn + "：" + s + " → " + t;
            } else if (ends.length >= 2) {
                // 契约里不少关联只给了 endIds、没给方向，就不能画成箭头骗人
                cur.name = cn + "：" + ends[0] + " — " + ends[1];
            } else if (ends.length === 1) {
                cur.name = cn + "：" + ends[0];
            } else {
                cur.name = "(未命名" + cn + ")";
            }
        });
    };
    fill(model.relations);
    fill(model.elements);
    MODEL_REF_INDEX.set(model, map);
    return map;
}

function modelRefById(model, id) {
    if (!model || id == null || id === "") return null;
    const map = refIndex(model);
    return map ? (map.get(String(id)) || null) : null;
}

function refName(o, kind) {
    if (!o) return "";
    if (kind === "diagram") return o.name || o.id || "(未命名图)";
    if (kind === "relation") return o.name || o.id || "(未命名关系)";
    if (kind === "view") return o.label || o.name || o.id || "(未命名视图)";
    return o.name || o.qualifiedName || o.id || "(未命名)";
}

/* 问题行里展示的“元素”文本：名称（ID）；查不到时退回原始 ID，空值返回 "-" */
function issueElementLabel(model, issue) {
    const id = issue && issue.elementId;
    if (id == null || id === "") return "-";
    const sid = String(id);
    const ref = modelRefById(model, id);
    if (!ref) return sid;
    if (ref.synthetic) return ref.name; // 绘图边：合成 ID 对用户无意义，只给可读名
    if (!ref.name || String(ref.name) === sid) return sid;
    return ref.name + "（" + sid + "）";
}

/* 表格「元素」列专用的短名：issueElementLabel 会把裸 ID 拼在名字后面
   （flow for 测距/时间同步数据（_2026x_4680178_1784721199397_317258_2943）），
   在 110~150 px 的列里能把一行撑成 6 行、把问题描述挤没。ID 仍保留在整串里，
   需要时（复制 ID、悬停提示）照旧拿得到。 */
function issueElementShort(model, issue) {
    const t = String(issueElementLabel(model, issue));
    const m = t.match(/[（(]([^（()）]*)[）)]\s*$/);
    if (m && /^[_0-9A-Fa-fx{}-]{6,}$/.test(m[1])) return t.slice(0, m.index).trim() || t;
    return t;
}

/* =========================================================
   问题列表的搜索 / 级别筛选（工作台右栏与结果页共用）
   ---------------------------------------------------------
   搜索覆盖：问题描述、元素名/ID、规则编号、规则名、XPath、级别中文名。
   多个词用空格分开 = 全部命中（AND），比单串匹配好用：
   「flow 同名」能直接筛出「名字带 flow 且描述含同名」的那几条。
   ========================================================= */

/* 高亮命中词：按原文切片、再逐段 esc，绝不拿正则去替换已转义的 HTML
   （否则搜 "amp" 会把 &amp; 从中间切开，转义直接坏掉） */
function hlEsc(text, kws) {
    const s = String(text == null ? "" : text);
    if (!kws || !kws.length || !s) return esc(s);
    const lower = s.toLowerCase();
    const spans = [];
    kws.forEach(k => {
        if (!k) return;
        let from = 0, at;
        while ((at = lower.indexOf(k, from)) >= 0) {
            spans.push([at, at + k.length]);
            from = at + k.length;
        }
    });
    if (!spans.length) return esc(s);
    spans.sort((a, b) => a[0] - b[0]);
    const merged = [];
    spans.forEach(r => {
        const last = merged[merged.length - 1];
        if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
        else merged.push([r[0], r[1]]);
    });
    let out = "", pos = 0;
    merged.forEach(seg => {
        out += esc(s.slice(pos, seg[0])) +
            "<mark class='iss-hl'>" + esc(s.slice(seg[0], seg[1])) + "</mark>";
        pos = seg[1];
    });
    return out + esc(s.slice(pos));
}

/* 搜索词 → 词条数组（小写、去空） */
function parseIssueKws(raw) {
    return String(raw == null ? "" : raw).toLowerCase().split(/\s+/).filter(Boolean);
}

/* 一条问题的可搜索文本。按 issue 对象缓存：拖分隔条时每帧都会重算，
 * issue 对象随每次校验重建，WeakMap 不会留下脏数据。 */
const ISSUE_HAY_CACHE = new WeakMap();
function issueHaystack(model, issue) {
    const hit = ISSUE_HAY_CACHE.get(issue);
    if (hit != null) return hit;
    const v = [
        issue.message,
        issue.ruleCode, issue.code, issue.ruleName,
        issueElementShort(model, issue), issueElementLabel(model, issue), issue.elementId,
        issue.xpath,
        sevInfo(issue.severity).label
    ].filter(Boolean).join("\n").toLowerCase();
    ISSUE_HAY_CACHE.set(issue, v);
    return v;
}

/* 过滤后的条目带着**原始下标**：行上的 data-idx 是原始列表的索引，
 * 右键菜单/复制都靠它取数据，绝不能换成过滤后子集的下标。 */
function filterIssues(model, list, sev, kws, source) {
    const want = String(sev || "all").toUpperCase();
    const wantSource = String(source || "all").toLowerCase();
    const out = [];
    for (let i = 0; i < list.length; i++) {
        const it = list[i];
        if (want !== "ALL" && String(it.severity || "").toUpperCase() !== want) continue;
        const issueSource = it.source || (it.ruleCode ? "rule" : "parser");
        if (wantSource !== "all" && issueSource !== wantSource) continue;
        if (kws && kws.length) {
            const hay = issueHaystack(model, it);
            if (!kws.every(k => hay.indexOf(k) >= 0)) continue;
        }
        out.push({ issue: it, idx: i });
    }
    return out;
}

/* 校验统计：严重度计数 + 规则执行口径。
   这里曾经算过一个「通过率」＝(元素+关系+图+视图 − 问题数)/总数。它把「一条问题」
   当成「一个不合格对象」来减，两个量纲不同还直接相减；同一对象上有多条问题时，
   数字还会跌破真实比例。看着像质量结论，其实只是 1 − 119/2050，没有任何判定依据，
   与已删除的质量门禁属同一类伪结论。改用三个可直接核对、可复现的实测量：
     - rulesExecuted：规则执行次数（一条规则 × 一个候选对象算一次，基线 1967）；
     - rulesMatched：真正执行过的规则条数（候选为空的规则不计数，基线 31）；
     - rulesEnabled：规则库当时启用的规则总数（基线 40）。
   matched < enabled 不是缺陷，是「本模型里没有该规则要检的对象」；两个数都摆出来，
   才能看出覆盖率为什么不满。旧记录没有 rulesEnabled 字段，前端按 0 兜底。 */
function calcSummary(result) {
    const counts = { BLOCKER: 0, ERROR: 0, WARNING: 0, INFO: 0 };
    const issues = (result && result.issues) || [];
    issues.forEach(it => {
        const key = String(it.severity || "INFO").toUpperCase();
        counts[key] = (counts[key] || 0) + 1;
    });
    return {
        counts: counts,
        rulesExecuted: (result && result.rulesExecuted != null) ? result.rulesExecuted : 0,
        rulesMatched: (result && result.rulesMatched != null) ? result.rulesMatched : 0,
        rulesEnabled: (result && result.rulesEnabled != null) ? result.rulesEnabled : 0
    };
}

/* =========================================================
   图标：内联 SVG symbol 精灵表（零依赖，替代 emoji）
   用法：<svg class="i"><use href="#i-play"></use></svg>
   ========================================================= */
const ICON_PATHS = {
    shield: "<path d='M8 1.7 13.1 3.7v4c0 3-2.2 5.4-5.1 6.6-2.9-1.2-5.1-3.6-5.1-6.6v-4z'/><path d='M5.6 7.9 7.2 9.6 10.5 6.1'/>",
    user: "<circle cx='8' cy='5.3' r='2.4'/><path d='M3.4 13.5c.6-2.3 2.4-3.5 4.6-3.5s4 1.2 4.6 3.5'/>",
    folder: "<path d='M2 4.7c0-.9.7-1.6 1.6-1.6h2.2l1.5 1.7h5.1c.9 0 1.6.7 1.6 1.6v5c0 .9-.7 1.6-1.6 1.6H3.6c-.9 0-1.6-.7-1.6-1.6z'/><path d='M2 6.6h12'/>",
    paste: "<rect x='3.3' y='2.5' width='9.4' height='11' rx='1.2'/><path d='M5.7 6.1h4.6M5.7 8.5h4.6M5.7 10.9h2.6'/>",
    save: "<path d='M3.1 2.6h7.6l2.2 2.2v8.6H3.1z'/><path d='M5.5 2.6v3.9h4.6V2.6M5.5 13.4V9.4h4.6v4'/>",
    play: "<path d='M4.7 2.9 12.4 8l-7.7 5.1z'/>",
    wrench: "<path d='M10.4 2.3a3.7 3.7 0 0 0-3.1 5.6L2.9 12.3l1.8 1.8 4.4-4.4a3.7 3.7 0 0 0 4.6-4.8l-2 2-1.8-1.8z'/>",
    zoomin: "<circle cx='6.9' cy='6.9' r='4.4'/><path d='M10.3 10.3 14 14M6.9 5v3.8M5 6.9h3.8'/>",
    zoomout: "<circle cx='6.9' cy='6.9' r='4.4'/><path d='M10.3 10.3 14 14M5 6.9h3.8'/>",
    fit: "<path d='M2.6 6V2.6H6M10 2.6h3.4V6M13.4 10v3.4H10M6 13.4H2.6V10'/>",
    plus: "<path d='M8 3.3v9.4M3.3 8h9.4'/>",
    pencil: "<path d='M11.3 2.5 13.5 4.7 5.6 12.6l-3 .8.8-3z'/>",
    trash: "<path d='M3.2 4.8h9.6M6.2 4.8V3h3.6v1.8M4.4 4.8 5.1 13.3h5.8l.7-8.5'/>",
    check: "<path d='M3.2 8.4 6.3 11.5 12.8 4.6'/>",
    pause: "<path d='M5.8 3.3v9.4M10.2 3.3v9.4'/>",
    refresh: "<path d='M13.1 8a5.1 5.1 0 1 1-1.6-3.7'/><path d='M13.3 2.5v3.2h-3.2'/>",
    download: "<path d='M8 2.6v7.6M5 7.3 8 10.3l3-3M2.9 13.3h10.2'/>",
    search: "<circle cx='6.9' cy='6.9' r='4.4'/><path d='M10.3 10.3 14 14'/>",
    close: "<path d='M4 4l8 8M12 4l-8 8'/>",
    info: "<circle cx='8' cy='8' r='6.1'/><path d='M8 7.1v4.2M8 4.9v.7'/>",
    tree: "<path d='M3.6 2.7h9M3.6 6.9h9M3.6 11.1h5.4'/><path d='M1.7 2.7h.9M1.7 6.9h.9M1.7 11.1h.9'/>",
    chart: "<path d='M2.6 13.3h10.8'/><rect x='3.9' y='7.4' width='2.4' height='4.6'/><rect x='7.4' y='4.6' width='2.4' height='7.4'/><rect x='10.9' y='9.2' width='2.4' height='2.8'/>",
    props: "<path d='M2.6 5h10.8M2.6 11h10.8'/><circle cx='6.2' cy='5' r='1.7'/><circle cx='10.4' cy='11' r='1.7'/>",
    diagram: "<rect x='1.6' y='2.4' width='12.8' height='11.2' rx='1.2'/><rect x='3.6' y='4.6' width='3.4' height='2.6'/><rect x='9.2' y='9' width='3.4' height='2.6'/><path d='M7 5.9h2.2v3.1'/>",
    chevL: "<path d='M9.8 3.4 5.2 8l4.6 4.6'/>",
    chevR: "<path d='M6.2 3.4 10.8 8l-4.6 4.6'/>",
    chevD: "<path d='M3.4 6.2 8 10.8l4.6-4.6'/>",
    warn: "<path d='M8 2.3 14 13.4H2z'/><path d='M8 6.2v3.4M8 11.3v.7'/>",
    error: "<circle cx='8' cy='8' r='6.1'/><path d='M5.8 5.8l4.4 4.4M10.2 5.8l-4.4 4.4'/>",
    clock: "<circle cx='8' cy='8' r='6.1'/><path d='M8 4.4V8l2.5 1.6'/>",
    layers: "<path d='M8 2.2 14 5.4 8 8.6 2 5.4z'/><path d='M2 8.6 8 11.8l6-3.2'/>",
    list: "<path d='M5.4 4.2h8.2M5.4 8h8.2M5.4 11.8h8.2M2.8 4.2h.9M2.8 8h.9M2.8 11.8h.9'/>",
    box: "<rect x='2.4' y='2.4' width='11.2' height='11.2' rx='1.3'/><path d='M2.4 6h11.2'/>",
    print: "<path d='M4.4 6.2V2.6h7.2v3.6'/><rect x='2.4' y='6.2' width='11.2' height='5.2' rx='1'/><path d='M4.4 9.6h7.2v3.8H4.4z'/>",
    external: "<path d='M6.6 2.8H2.9v10.3h10.3V9.4'/><path d='M9.6 2.3h4.1v4.1'/><path d='M13.7 2.3 7.9 8.1'/>",
    target: "<circle cx='8' cy='8' r='4.9'/><path d='M8 1.3v2.5M8 12.2v2.5M1.3 8h2.5M12.2 8h2.5'/><circle cx='8' cy='8' r='1.2'/>",
    // 文本编辑用的三个（右键菜单里"剪切 / 复制 / 撤销"）
    copy: "<rect x='5.8' y='5.6' width='7.6' height='8' rx='1.2'/><path d='M3.6 10.2h-.3c-.7 0-1.2-.5-1.2-1.2V3.4c0-.7.5-1.2 1.2-1.2h5.6c.7 0 1.2.5 1.2 1.2v.3'/>",
    cut: "<circle cx='3.9' cy='12.1' r='1.9'/><circle cx='3.9' cy='3.9' r='1.9'/><path d='M5.4 5.1 13.7 13M5.4 10.9 13.7 3'/>",
    undo: "<path d='M5.6 3.5 2.7 6.4l2.9 2.9'/><path d='M2.9 6.4h6.1a3.9 3.9 0 0 1 0 7.8H6.2'/>"
};

function iconSprite() {
    let s = "<svg xmlns='http://www.w3.org/2000/svg' style='display:none' aria-hidden='true'>";
    for (const k in ICON_PATHS) {
        s += "<symbol id='i-" + k + "' viewBox='0 0 16 16'>" + ICON_PATHS[k] + "</symbol>";
    }
    return s + "</svg>";
}

/** 生成一个图标标签，供 JS 拼接 HTML 时使用 */
function ico(name, cls) {
    return "<svg class='i" + (cls ? " " + cls : "") + "' aria-hidden='true'><use href='#i-" + name + "'></use></svg>";
}

/* =========================================================
   菜单栏：点击展开下拉，菜单项通过 data-click 复用工具栏按钮，
   通过 data-act 触发内置动作（视图折叠 / 恢复布局 / 关于）
   ========================================================= */
function initMenubar() {
    const bar = document.getElementById("menubar");
    if (!bar || bar.__bound) return;
    bar.__bound = true;

    const closeAll = () => {
        bar.querySelectorAll(".menu.open").forEach(m => m.classList.remove("open"));
        bar.querySelectorAll(".menu-title[aria-expanded]").forEach(t => t.setAttribute("aria-expanded", "false"));
    };

    /* 键盘路径：菜单标题原本是纯 click 的 span，键盘完全进不去。
       这里补 role 与 方向键/Enter/Space/Esc，下拉里的项本来就是 <button>，Tab 能走到。 */
    bar.setAttribute("role", "menubar");
    const titles = Array.prototype.slice.call(bar.querySelectorAll(".menu > .menu-title"));
    bar.querySelectorAll(".menu-pop").forEach(p => p.setAttribute("role", "menu"));
    bar.querySelectorAll(".menu-pop button").forEach(b => b.setAttribute("role", "menuitem"));
    titles.forEach((t, i) => {
        t.tabIndex = 0;
        t.setAttribute("role", "menuitem");
        t.setAttribute("aria-haspopup", "true");
        t.setAttribute("aria-expanded", "false");
        const openOne = () => { closeAll(); t.parentElement.classList.add("open"); t.setAttribute("aria-expanded", "true"); };
        t.addEventListener("keydown", e => {
            if (e.key === "Enter" || e.key === " " || e.key === "ArrowDown") {
                e.preventDefault();
                if (t.parentElement.classList.contains("open")) closeAll(); else openOne();
            } else if (e.key === "ArrowRight") {
                e.preventDefault(); (titles[i + 1] || titles[0]).focus();
            } else if (e.key === "ArrowLeft") {
                e.preventDefault(); (titles[i - 1] || titles[titles.length - 1]).focus();
            } else if (e.key === "Escape") {
                closeAll();
            }
        });
        t.addEventListener("click", e => {
            e.stopPropagation();
            const m = t.parentElement;
            const was = m.classList.contains("open");
            closeAll();
            if (!was) openOne();
        });
        t.addEventListener("mouseenter", () => {
            if (bar.querySelector(".menu.open")) { closeAll(); openOne(); }
        });
    });
    bar.querySelectorAll(".menu").forEach(m => {
        m.addEventListener("click", e => {
            const it = e.target.closest("button[data-click],button[data-act]");
            if (!it) return;
            closeAll();
            if (it.dataset.act === "about") { showAbout(); return; }
            if (it.dataset.act === "shortcuts") { showShortcuts(); return; }
            if (it.dataset.act === "layout-reset") { resetLayout(); return; }
            if (it.dataset.act === "toggle-left") { togglePanel("left"); return; }
            if (it.dataset.act === "toggle-right") { togglePanel("right"); return; }
            if (it.dataset.href) {
                if (window.SysMLWorkspace) window.SysMLWorkspace.navigate(it.dataset.href);
                else window.location.href = it.dataset.href;
                return;
            }
            const target = it.dataset.click ? document.querySelector(it.dataset.click) : null;
            if (target) target.click();
        });
    });
    document.addEventListener("click", closeAll);
    document.addEventListener("keydown", e => { if (e.key === "Escape") closeAll(); });
}

/** 视图菜单：折叠左右栏 / 恢复布局（工作台专有元素，缺失时静默跳过） */
function togglePanel(side) {
    const btn = document.getElementById("btn-" + side + "-collapse");
    if (btn) btn.click();
}

function resetLayout() {
    try { localStorage.removeItem(Store.KEY_LAYOUT); } catch (e) { /* 忽略 */ }
    const left = document.getElementById("left-panel");
    const right = document.getElementById("right-panel");
    if (left) left.style.width = "";
    if (right) right.style.width = "";
    ["left", "right"].forEach(side => {
        const btn = document.getElementById("btn-" + side + "-collapse");
        const body = document.getElementById(side + "-body");
        if (btn) btn.classList.remove("collapsed");
        if (body) body.style.display = "";
    });
    showToast("已恢复默认布局", "success");
}

/* ---------- 关于对话框（不引用任何内部资料名称） ---------- */
function showAbout() {
    let mask = document.getElementById("about-modal");
    if (!mask) {
        mask = document.createElement("div");
        mask.className = "modal-mask";
        mask.id = "about-modal";
        mask.innerHTML =
            "<div class='modal modal-sm'>" +
            "<header>" + ico("info") + " 关于本系统</header>" +
            "<div class='modal-body'>" +
            "<div class='about-name'>SysML模型解析与校验系统</div>" +
            "<div class='about-sub'>模型校验模块</div>" +
            "<div class='kv-grid' id='about-kv'></div>" +
            "<p class='muted' style='margin:10px 0 0;'>校验器只消费解析模块输出的 ParsedModel JSON，不直接读取 XML。</p>" +
            "</div>" +
            "<footer><button class='primary' data-close>关闭</button></footer>" +
            "</div>";
        document.body.appendChild(mask);
        mask.querySelector("[data-close]").addEventListener("click", () => Modal.close(mask));
    }
    const rows = [
        ["版本", "0.1.0"],
        ["规则库", "40 条内置规则（可在规则页增删改）"],
        ["结构校验", "重复ID / 悬空引用 / 端点缺失 / 父子不一致"],
        ["报告导出", "Word(.docx) / HTML / JSON"],
        ["运行环境", "JDK 17 + Spring Boot + MySQL"]
    ];
    mask.querySelector("#about-kv").innerHTML =
        rows.map(r => "<div class='kv'><span class='k'>" + esc(r[0]) + "</span><span class='v'>" + esc(r[1]) + "</span></div>").join("");
    Modal.open(mask);
}

/* =========================================================
   统一弹窗控制器
   原来四个弹窗各写各的：Esc 谁都关不掉、打开不聚焦、
   Tab 能跑到背后的页面上、关掉之后焦点就丢了。这里收口成一处。
   ========================================================= */
const Modal = (() => {
    const stack = [];
    let restoreFocus = null;

    /* 传 id（"import-modal"）或选择器（"#import-modal"）都认，也接受直接传元素 */
    function el(id) {
        if (typeof id !== "string") return id;
        return id.charAt(0) === "#" ? document.querySelector(id) : document.getElementById(id);
    }
    function top() { return stack.length ? stack[stack.length - 1] : null; }
    function isOpen(id) { const m = el(id); return !!m && m.classList.contains("show"); }

    /** 可聚焦元素：排除禁用、隐藏，以及被 .hidden 父级盖住的 */
    function focusables(root) {
        const sel = "a[href],button:not([disabled]),input:not([disabled])," +
            "select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex='-1'])";
        return Array.prototype.filter.call(root.querySelectorAll(sel), n => {
            if (n.closest(".hidden") || n.hasAttribute("hidden")) return false;
            return n.offsetWidth > 0 || n.offsetHeight > 0;
        });
    }

    function open(id, opts) {
        const mask = el(id);
        if (!mask) return;
        opts = opts || {};
        if (!stack.length) restoreFocus = document.activeElement;
        mask.__onDismiss = typeof opts.onDismiss === "function" ? opts.onDismiss : null;
        if (stack.indexOf(mask) < 0) stack.push(mask);
        mask.classList.add("show");
        const target = mask.querySelector("[data-autofocus]") || focusables(mask)[0];
        /* 同步聚焦：读完 offsetWidth 时布局已经带上了 .show，元素此刻就是可聚焦的，
           不用等 requestAnimationFrame——无头环境里 rAF 未必按时触发。 */
        if (target) { try { target.focus(); } catch (e) { /* 忽略 */ } }
    }

    function close(id) {
        const mask = el(id);
        if (!mask) return;
        mask.classList.remove("show");
        const i = stack.indexOf(mask);
        if (i >= 0) stack.splice(i, 1);
        if (!stack.length && restoreFocus && document.contains(restoreFocus)) {
            try { restoreFocus.focus(); } catch (e) { /* 忽略 */ }
            restoreFocus = null;
        }
    }

    /** 用户主动取消（Esc）。锁定中的弹窗拒绝关闭，避免解析到一半被手滑关掉。 */
    function dismiss(mask) {
        if (!mask || mask.dataset.locked === "1") return;
        if (typeof mask.__onDismiss === "function") mask.__onDismiss();
        else close(mask);
    }

    /** 锁住后 Esc 失效，但「关闭」按钮仍可用——不把人困死在弹窗里 */
    function lock(id, on) {
        const m = el(id);
        if (m) m.dataset.locked = on === false ? "" : "1";
    }

    document.addEventListener("keydown", e => {
        const mask = top();
        if (!mask) return;
        // Monaco owns Esc while its find/suggest UI is open; the next Esc dismisses the dialog.
        if (e.key === "Escape" && mask.querySelector(".monaco-editor .find-widget.visible, .monaco-editor .suggest-widget.visible")) return;
        // Let an expanded combobox close its candidate list before the dialog.
        if (e.key === "Escape" && e.target.matches && e.target.matches('[role="combobox"][aria-expanded="true"]')) return;
        if (e.key === "Escape") { e.preventDefault(); dismiss(mask); return; }
        if (e.key !== "Tab") return;
        const list = focusables(mask);
        if (!list.length) { e.preventDefault(); return; }
        const first = list[0], last = list[list.length - 1], active = document.activeElement;
        if (!mask.contains(active)) { e.preventDefault(); first.focus(); return; }
        if (e.shiftKey && active === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus(); }
    }, true);

    return { open, close, dismiss, lock, isOpen, top, focusables };
})();

/* =========================================================
   轻量输入 / 确认弹窗（Promise）
   替掉 window.prompt 与 window.confirm：原生弹窗样式不受控、
   跟整套自绘 UI 脱节，而且「危险操作」和普通询问长得一模一样。
   ========================================================= */
function askText(opts) {
    opts = opts || {};
    return new Promise(resolve => {
        const mask = document.createElement("div");
        mask.className = "modal-mask";
        mask.innerHTML =
            "<div class='modal modal-sm' role='dialog' aria-modal='true' aria-label='" + esc(opts.title || "请输入") + "'>" +
            "<header>" + ico(opts.icon || "pencil") + " " + esc(opts.title || "请输入") + "</header>" +
            "<div class='modal-body'>" +
            (opts.label ? "<label class='ask-label' for='ask-input'>" + esc(opts.label) + "</label>" : "") +
            "<input type='text' id='ask-input'>" +
            (opts.hint ? "<div class='ask-hint'>" + esc(opts.hint) + "</div>" : "") +
            "</div>" +
            "<footer>" +
            "<button data-ask='cancel'>" + esc(opts.cancelText || "取消") + "</button>" +
            "<button class='primary' data-ask='ok'>" + esc(opts.confirmText || "确定") + "</button>" +
            "</footer></div>";
        document.body.appendChild(mask);
        const input = mask.querySelector("#ask-input");
        input.value = opts.value == null ? "" : opts.value;
        if (opts.placeholder) input.placeholder = opts.placeholder;
        input.setAttribute("data-autofocus", "1");

        let settled = false;
        const finish = val => {
            if (settled) return;
            settled = true;
            Modal.close(mask);
            setTimeout(() => mask.remove(), 0);
            resolve(val);
        };
        mask.querySelector("[data-ask='cancel']").addEventListener("click", () => finish(null));
        mask.querySelector("[data-ask='ok']").addEventListener("click", () => finish(input.value.trim()));
        input.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); finish(input.value.trim()); } });
        Modal.open(mask, { onDismiss: () => finish(null) });
    });
}

function askConfirm(opts) {
    opts = opts || {};
    return new Promise(resolve => {
        const mask = document.createElement("div");
        mask.className = "modal-mask";
        mask.innerHTML =
            "<div class='modal modal-sm' role='alertdialog' aria-modal='true' aria-label='" + esc(opts.title || "请确认") + "'>" +
            "<header>" + ico(opts.danger ? "warn" : "info") + " " + esc(opts.title || "请确认") + "</header>" +
            "<div class='modal-body'>" +
            "<div class='ask-msg'>" + (opts.html != null ? opts.html : esc(opts.message || "")) + "</div>" +
            (opts.detail ? "<div class='ask-hint'>" + esc(opts.detail) + "</div>" : "") +
            "</div>" +
            "<footer>" +
            /* 焦点默认落在「取消」上：危险操作的弹窗里，闭着眼按回车不该把东西删掉 */
            "<button data-ask='cancel' data-autofocus>" + esc(opts.cancelText || "取消") + "</button>" +
            "<button class='" + (opts.danger ? "danger" : "primary") + "' data-ask='ok'>" +
            esc(opts.confirmText || "确定") + "</button>" +
            "</footer></div>";
        document.body.appendChild(mask);

        let settled = false;
        const finish = val => {
            if (settled) return;
            settled = true;
            Modal.close(mask);
            setTimeout(() => mask.remove(), 0);
            resolve(val);
        };
        mask.querySelector("[data-ask='cancel']").addEventListener("click", () => finish(false));
        mask.querySelector("[data-ask='ok']").addEventListener("click", () => finish(true));
        Modal.open(mask, { onDismiss: () => finish(false) });
    });
}

/* =========================================================
   按钮忙碌态 / 全局快捷键
   ========================================================= */
/** 禁用 + 换文案 + 尾部转圈。务必在 finally 里成对还原。 */
function setBusy(btn, on, busyText) {
    if (!btn) return;
    const lbl = btn.querySelector(".lbl");
    if (on) {
        if (btn.dataset.busy === "1") return;
        btn.dataset.busy = "1";
        btn.dataset.wasDisabled = btn.disabled ? "1" : "";
        if (lbl) { btn.dataset.wasText = lbl.textContent; lbl.textContent = busyText || "处理中…"; }
        btn.disabled = true;
        btn.classList.add("busy");
        btn.setAttribute("aria-busy", "true");
    } else {
        if (btn.dataset.busy !== "1") return;
        btn.dataset.busy = "";
        if (lbl && btn.dataset.wasText != null) lbl.textContent = btn.dataset.wasText;
        btn.disabled = btn.dataset.wasDisabled === "1";
        btn.classList.remove("busy");
        btn.removeAttribute("aria-busy");
    }
}

/**
 * 注册全局快捷键。bindings 形如 { "ctrl+o": fn, "ctrl+enter": fn, "alt+1": fn }。
 * 弹窗打开时默认全部让路，只放行 allowInModal 点名的组合，
 * 免得在弹窗里打字时把背后的页面给切走了。
 */
function initShortcuts(bindings, allowInModal) {
    const allow = allowInModal || [];
    document.addEventListener("keydown", e => {
        if (!(e.ctrlKey || e.metaKey || e.altKey)) return;
        if (e.ctrlKey && e.altKey) return;
        const mods = [];
        if (e.ctrlKey || e.metaKey) mods.push("ctrl");
        if (e.altKey) mods.push("alt");
        const k = String(e.key || "").toLowerCase();
        const combo = mods.join("+") + "+" + (k === " " ? "space" : k);
        const fn = bindings[combo];
        if (!fn) return;
        /* 先吃掉按键：否则弹窗里按 Ctrl+S 会弹出浏览器的「保存网页」对话框 */
        e.preventDefault();
        if (Modal.top() && allow.indexOf(combo) < 0) return;
        fn(e);
    });
}

const SHORTCUTS = [
    ["Ctrl + O", "导入模型文件"],
    ["Ctrl + Enter", "开始校验"],
    ["Ctrl + S", "保存为校验记录"],
    ["Ctrl + F", "聚焦本页的搜索框"],
    ["Alt + 1 ~ 4", "切换到 模型 / 规则 / 结果 / 校验记录"],
    ["Esc", "关闭弹窗或下拉菜单"],
    ["Tab / Shift+Tab", "在弹窗内循环移动焦点"]
];

function showShortcuts() {
    let mask = document.getElementById("shortcut-modal");
    if (!mask) {
        mask = document.createElement("div");
        mask.className = "modal-mask";
        mask.id = "shortcut-modal";
        mask.innerHTML =
            "<div class='modal modal-sm' role='dialog' aria-modal='true' aria-label='键盘快捷键'>" +
            "<header>" + ico("list") + " 键盘快捷键</header>" +
            "<div class='modal-body'><div class='sc-list' id='sc-list'></div></div>" +
            "<footer><button class='primary' data-sc-close data-autofocus>知道了</button></footer></div>";
        document.body.appendChild(mask);
        mask.querySelector("[data-sc-close]").addEventListener("click", () => Modal.close(mask));
    }
    mask.querySelector("#sc-list").innerHTML = SHORTCUTS.map(s =>
        "<div class='sc-row'><kbd>" + esc(s[0]) + "</kbd><span>" + esc(s[1]) + "</span></div>").join("");
    Modal.open(mask);
}

/** 脚本随 body 末尾加载，这里立即注入精灵表并接管菜单栏 */
document.body.insertAdjacentHTML("afterbegin", iconSprite());
initMenubar();

/* Alt+1~4 切页（不用 Ctrl+数字：那是浏览器切标签页的键，抢了会招人烦） */
initShortcuts({
    "ctrl+f": () => {
        const input = document.querySelector("#tree-search, #rule-search, #keyword");
        if (!input) return;
        input.focus();
        if (input.select) input.select();
    },
    "alt+1": () => navTo(0),
    "alt+2": () => navTo(1),
    "alt+3": () => navTo(2),
    "alt+4": () => navTo(3)
});

function navTo(i) {
    const links = document.querySelectorAll(".doctype-tabs a");
    if (links.length > i) {
        const href = links[i].getAttribute("href");
        if (window.SysMLWorkspace) window.SysMLWorkspace.navigate(href);
        else location.href = href;
    }
}

/* =========================================================
   右键上下文菜单（参考 MagicDraw 的上下文菜单）

   ---- 设计口径 ----
   1) 结构、配色、行高、hover 全部照搬菜单栏下拉（.menu-pop）那一套 ——
      右键菜单不是另一套皮肤，跟软件本身的观感保持一致。
   2) 每份菜单末尾都带一段「应用」区（复制 / 缩放 / 刷新 / 窗口），
      这样外壳那一份右键菜单在这里也点得到：页面接管右键之后不会把它弄丢。
   3) DOM 全局只有一份，挂在 body 上，反复右键不堆节点。
   4) 关闭方式：点菜单外 / 滚轮 / 改窗口尺寸 / 窗口失焦 / Esc。
   5) 菜单项里凡是「容器自己知道」的上下文（元素名、图名、规则脚本…）
      一律由调用方拼好传进来；本文件只管渲染和交互。

   ---- 用法 ----
   showContextMenu(x, y, items)
   items[] 元素形态：
     {label, key, icon, danger, disabled, onClick}  普通项
     {sep: true}                                     分隔线
     {head: "分组名"}                                 分组标题（不可点）
   ========================================================= */

/** 把一条「应用级」命令交给桌面外壳执行；在普通浏览器里打开时退化成页面自己做得到的那些 */
function shellCmd(cmd) {
    // ★ 页面自己干得了的，绝不绕外壳。
    //   外壳那条"宿主 → 页面"的腿在 WebView2 里不可靠（见 shellPollLoop 的说明），
    //   能让页面直接做的就页面直接做。
    if (cmd === "selectAll") { try { document.execCommand("selectAll"); } catch (e) { /* 忽略 */ } return; }
    if (cmd === "reload") { location.reload(); return; }

    const host = window.chrome && window.chrome.webview;
    if (host) {
        try { host.postMessage(JSON.stringify({ t: "cmd", c: cmd })); return; } catch (e) { /* 回退 */ }
    }

    // 普通浏览器里（开发调试用）退化成页面自己做得到的那些。
    // 缩放用 CSS zoom、剪贴板用 execCommand；窗口动作浏览器里没有，静默忽略。
    if (cmd === "zoomIn" || cmd === "zoomOut" || cmd === "zoomReset") {
        try {
            const cur = parseFloat(document.documentElement.style.zoom || "") || 1;
            const next = cmd === "zoomReset"
                ? 1
                : Math.min(Math.max(cur + (cmd === "zoomIn" ? 0.1 : -0.1), 0.25), 3);
            document.documentElement.style.zoom = String(next);
        } catch (e) { /* 忽略 */ }
        return;
    }
    if (cmd === "paste" || cmd === "copy" || cmd === "cut") {
        try { document.execCommand(cmd); } catch (e) { /* 忽略 */ }
        return;
    }
    if (cmd === "print") window.print();
}

/* =========================================================
   导出文件：让用户自己选存到哪
   ---------------------------------------------------------
   以前的导出是 <a download>，文件静默落进浏览器的下载目录，
   用户既没选过目录、也不知道存哪了。
   桌面外壳里改成弹系统「另存为」：目录和文件名都由用户定。
   ========================================================= */

/** 未兑现的导出请求，按 token 索引（允许同时存在多个） */
const _saveWaiters = {};

/** 扩展名 → MIME，给"另存为"的过滤器用 */
const _MIME_OF = {
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    json: "application/json",
    csv: "text/csv",
    html: "text/html",
    htm: "text/html",
    xmi: "application/xml",
    xml: "application/xml",
    txt: "text/plain",
    svg: "image/svg+xml",
    png: "image/png"
};

/** 按文件名推"另存为"对话框里的文件类型过滤器；认不出来就返回 undefined（对话框架自己显示"所有文件"） */
function _saveTypesOf(fileName, label) {
    const m = String(fileName).match(/\.([a-z0-9]+)$/i);
    if (!m) return undefined;
    const ext = m[1].toLowerCase();
    const mime = _MIME_OF[ext];
    if (!mime) return undefined;
    return [{ description: (label ? label + " 文件" : ext.toUpperCase() + " 文件"), accept: { [mime]: ["." + ext] } }];
}

/** 给 Promise 加个超时（浏览器里读响应体偶尔会卡住，宁可报错也别让导出按钮一直转） */
function _withTimeout(promise, ms, msg) {
    return new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(new Error(msg)), ms);
        Promise.resolve(promise).then(
            v => { clearTimeout(t); resolve(v); },
            e => { clearTimeout(t); reject(e); }
        );
    });
}

/**
 * 导出文件：让用户自己选存到哪个目录。
 *
 * 以前的导出是 <a download>，文件静默落进浏览器的下载目录，用户既没选过目录、
 * 也不知道存哪了。这里改成弹**系统「另存为」**。
 *
 * @param {string} url      后端地址（相对路径即可）
 * @param {string} fileName 建议文件名（另存为对话框里的默认值）
 * @param {string} filter   WinForms 风格的过滤器（只有走外壳时用得上）
 * @param {string} label    用于提示文案，如 "Word"
 * @returns {Promise<{ok:boolean, canceled?:boolean, silent?:boolean, path?:string, error?:string}>}
 *          `silent` 表示"结果已经有人报过了"，调用方不用再弹提示。
 */
async function saveUrlViaShell(url, fileName, filter, label) {
    // Retained workspace pages are same-origin frames. Only the root owns the
    // native message channel and poll queue; keep waiters there as well.
    if (window.parent !== window) {
        try {
            if (typeof window.parent.saveUrlViaShell === "function") {
                return window.parent.saveUrlViaShell(url, fileName, filter, label);
            }
        } catch (e) { return { ok: false, error: "无法连接主窗口的报告导出服务" }; }
    }
    const host = window.chrome && window.chrome.webview;

    // ① 桌面外壳：整个活都交给外壳。
    //    外壳自己取字节、弹系统「另存为」、写盘，成功/失败也由外壳自己弹提示条
    //    （MainForm.SaveFileToDiskAsync / Toast）。
    //
    //    ★ 这里**故意不用**页面自己的 File System Access API 去弹框写盘：
    //      本机 WebView2 在页面第二次导航之后会把渲染进程节流得几乎只剩背景配额，
    //      `fetch` 拿到 200 之后读响应体能卡十几秒 —— 用户选好文件名、文件都建出来了，
    //      字节却写不进去，留下一个 0 字节的"报告"。别再往这个方向改。
    if (host && host.postMessage) {
        return new Promise(resolve => {
            const token = "exp" + Date.now() + "-" + Math.random().toString(36).slice(2, 8);
            const waiter = { resolve: resolve, timer: null };
            waiter.timer = setTimeout(() => {
                if (_saveWaiters[token] !== waiter) return;
                delete _saveWaiters[token];
                resolve({ ok: false, error: "桌面保存对话框响应超时，请重试" });
            }, 300000);
            _saveWaiters[token] = waiter;
            try {
                host.postMessage(JSON.stringify({
                    t: "saveFile", token: token, url: url,
                    name: fileName, filter: filter || "", label: label || ""
                }));
            } catch (e) {
                clearTimeout(waiter.timer);
                delete _saveWaiters[token];
                resolve({ ok: false, error: "无法与桌面外壳通信" });
            }
        });
    }

    // ② 普通浏览器：优先用自带的「另存为」（File System Access API）。
    //    顺序是**先取字节、再弹框** —— 反过来的话取字节失败时会留下一个空文件。
    if (typeof window.showSaveFilePicker === "function") {
        let blob = null;
        try {
            const resp = await _withTimeout(fetch(url, { cache: "no-store" }), 20000, "读取报告超时");
            if (!resp.ok) throw new Error("HTTP " + resp.status);
            blob = await resp.blob();
        } catch (e) {
            blob = null;      // 取不到就退到浏览器下载，至少别把文件写坏
        }

        if (blob) {
            const opts = { suggestedName: fileName };
            const types = _saveTypesOf(fileName, label);
            if (types) opts.types = types;

            let handle = null;
            try {
                handle = await window.showSaveFilePicker(opts);
            } catch (e) {
                if (e && e.name === "AbortError") return { canceled: true };   // 用户点了取消
                handle = null;                                                 // 被策略禁掉等
            }

            if (handle) {
                let w = null;
                try {
                    w = await handle.createWritable();
                    await w.write(blob);
                    await w.close();
                    return { ok: true, path: handle.name };
                } catch (e) {
                    if (w) { try { await w.abort(); } catch (e2) { /* 忽略 */ } }
                    return { ok: false, error: e.message };
                }
            }
        }
    }

    // ③ 最后兜底：普通浏览器的下载
    return fetch(url)
        .then(res => {
            if (!res.ok) throw new Error("HTTP " + res.status);
            return res.blob();
        })
        .then(blob => {
            const a = document.createElement("a");
            a.href = URL.createObjectURL(blob);
            a.download = fileName;
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 1000);
            return { ok: true };
        })
        .catch(e => ({ ok: false, error: e.message }));
}

/** 兑现一个导出请求（哪条腿先到都走这里，第二次到会因为 waiter 已删而自动忽略） */
function _resolveSave(token, data) {
    const waiter = _saveWaiters[token];
    if (!waiter) return;
    delete _saveWaiters[token];
    clearTimeout(waiter.timer);
    // silent：外壳那边已经弹过自己的提示条了（MainForm.Toast），页面不用再弹一遍
    waiter.resolve(Object.assign({ silent: true }, data || { ok: false, error: "回执内容为空" }));
}

// 腿一：外壳用 web 消息通道推过来（第一次导航后这路是通的，延迟最低）
(function initShellSaveReply() {
    const host = window.chrome && window.chrome.webview;
    if (!host || !host.addEventListener) return;
    host.addEventListener("message", ev => {
        const d = ev && ev.data;
        if (!d || d.t !== "saveFileResult" || !d.token) return;
        _resolveSave(d.token, d);
    });
})();

/* =========================================================
   外壳 → 页面：页面自己来取件（唯一可靠的腿）
   ---------------------------------------------------------
   WebView2 有个实测坑（本机 Win11 26200 + WebView2 154 必现）：
   **第二次导航之后**，外壳那边 ExecuteScriptAsync / PostWebMessageAsJson
   / ZoomFactor 这一整条"宿主 → 渲染"的路会整体失效 ——
   ExecuteScriptAsync 返回的 Task 永久停在 WaitingForActivation，脚本一次
   都不跑，而且不报错；ZoomFactor 也没反应。反过来（页面 → 宿主 postMessage）
   始终正常。症状极具迷惑性：点菜单什么也不发生，日志里却一切正常。

   所以外壳要页面做的事，一律排进它的队列，由**页面自己发 HTTP 请求取走**：
   请求是页面发起的、走网络栈，与上面那条失效的通道无关。
   外壳侧见 MainForm.OnWebResourceRequested。

   普通浏览器里没有 window.chrome.webview，这段整个不启用。
   ========================================================= */

/** 外壳让页面执行的 JS 统一从这里进来；单条脚本出错不该影响页面本身 */
window.__shellRunJs = function (js) {
    try { (new Function(js))(); } catch (e) { /* 忽略外壳脚本的异常 */ }
};

/** Route the shell clipboard to the focused retained page, then to Monaco edits. */
window.__sysmlPasteText = function (text) {
    let win = window;
    try {
        while (win.document.activeElement && win.document.activeElement.tagName === "IFRAME") win = win.document.activeElement.contentWindow;
        if (win.RuleScriptEditor && win.RuleScriptEditor.insertText(text)) return;
        win.document.execCommand("insertText", false, text);
    } catch (error) { /* Preserve the existing shell clipboard fallback. */ }
};

/** 腿二：外壳把导出回执排进取件队列，页面拉回来在这里兑现 */
window.__shellSaveResult = function (token, data) {
    _resolveSave(token, data);
};

(function shellPollLoop() {
    // A shared queue must have exactly one consumer, not one per iframe.
    if (window.parent !== window) return;
    const host = window.chrome && window.chrome.webview;
    if (!host) return;                 // 普通浏览器：没有外壳，不用轮询
    let stopped = false;

    function tick() {
        if (stopped) return;
        if (document.hidden) { setTimeout(tick, 800); return; }   // 后台标签页放慢
        fetch("/__shell/poll?n=" + Date.now(), { cache: "no-store" })
            .then(r => (r.ok ? r.json() : null))
            .then(d => {
                if (d && d.js && d.js.length) d.js.forEach(js => window.__shellRunJs(js));
            })
            .catch(() => { /* 外壳没接上就算了，下一轮再试 */ })
            .then(() => { if (!stopped) setTimeout(tick, 350); });
    }

    setTimeout(tick, 150);
    window.addEventListener("pagehide", () => { stopped = true; });
})();

/** 复制文本。WebView2 里 navigator.clipboard 可能被权限策略拒掉，所以留一条 execCommand 兜底 */
function copyText(text, what) {
    const s = String(text == null ? "" : text);
    if (!s) { showToast("没有可复制的内容", "info"); return; }
    const done = () => showToast("已复制" + (what ? what : "内容"), "success");
    const fallback = () => {
        try {
            const ta = document.createElement("textarea");
            ta.value = s;
            ta.setAttribute("readonly", "");
            // 不能用 display:none —— 那样选不中，execCommand 会直接失败
            ta.style.cssText = "position:fixed;top:0;left:-9999px;opacity:0;";
            document.body.appendChild(ta);
            ta.select();
            const ok = document.execCommand("copy");
            document.body.removeChild(ta);
            if (ok) done();
            else showToast("复制失败，请手动选中后按 Ctrl+C", "error");
        } catch (e) {
            showToast("复制失败：" + e.message, "error");
        }
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(s).then(done, fallback);
    } else {
        fallback();
    }
}

/**
 * 所有上下文菜单末尾共用的「窗口」区。
 *
 * ★ 刻意不含「刷新页面 / 在浏览器中打开 / 打印」这三项 ——
 *   它们是"浏览器才有的动作"，留在菜单里会让人一眼看出软件是网页套壳。
 *   同理这里不再重复放"复制 / 全选"：各容器菜单自己有"复制 XXX"，
 *   空白处的编辑动作由 <see cref="defaultContextItems"/> 提供。
 */
function appMenuItems() {
    // 窗口动作已收口到右上角按钮；右键菜单不再重复注入“窗口”区。
    return [];
}
const ContextMenu = (() => {
    let el = null;
    let items = [];
    let bound = false;

    function dom() {
        if (el) return el;
        el = document.createElement("div");
        el.className = "ctx-menu";
        el.setAttribute("role", "menu");
        el.hidden = true;
        document.body.appendChild(el);
        // 点菜单项时不要抢走输入框的焦点与选区 —— 原生软件的右键菜单不会。
        // 抢了的话「粘贴 / 剪切」就没有落点，输入框里刚选中的文字也会被清掉。
        el.addEventListener("mousedown", ev => ev.preventDefault());
        el.addEventListener("click", ev => {
            const b = ev.target.closest("button[data-i]");
            if (!b) return;
            const it = items[parseInt(b.dataset.i, 10)];
            hide();
            if (it && it.onClick) it.onClick();
        });
        return el;
    }

    function rows() {
        return Array.prototype.slice.call(dom().querySelectorAll("button[data-i]:not([disabled])"));
    }
    function mark(i) {
        const list = rows();
        const b = list[i];
        list.forEach(x => x.classList.remove("on"));
        if (!b) return;
        b.classList.add("on");
        if (b.scrollIntoView) b.scrollIntoView({ block: "nearest" });
    }
    function moveBy(d) {
        const list = rows();
        if (!list.length) return;
        const i = list.findIndex(x => x.classList.contains("on"));
        const n = i < 0 ? (d > 0 ? 0 : list.length - 1) : (i + d + list.length) % list.length;
        mark(n);
    }
    function active() {
        const list = rows();
        return list.find(x => x.classList.contains("on")) || null;
    }

    function onDown(ev) {
        if (el && !el.contains(ev.target)) hide();
    }
    function onKey(ev) {
        if (ev.key === "Escape") { ev.preventDefault(); ev.stopPropagation(); hide(); return; }
        if (ev.key === "ArrowDown") { ev.preventDefault(); moveBy(1); return; }
        if (ev.key === "ArrowUp") { ev.preventDefault(); moveBy(-1); return; }
        if (ev.key === "Enter" || ev.key === " ") {
            const b = active();
            if (!b) return;
            ev.preventDefault();
            ev.stopPropagation();
            b.click();
            return;
        }
        if (ev.key === "Tab") hide();
    }

    function listen(on) {
        if (on === bound) return;
        bound = on;
        const fn = on ? "addEventListener" : "removeEventListener";
        document[fn]("mousedown", onDown, true);
        document[fn]("wheel", hide, true);
        document[fn]("keydown", onKey, true);
        window[fn]("resize", hide);
        window[fn]("blur", hide);
    }

    function render() {
        return items.map((it, i) => {
            if (it.sep) return "<hr>";
            if (it.head) return "<div class='ctx-head'>" + esc(it.head) + "</div>";
            return "<button type='button' data-i='" + i + "'" +
                (it.disabled ? " disabled" : "") +
                (it.danger ? " class='danger'" : "") + ">" +
                (it.icon ? ico(it.icon, "ci") : "<span class='ci'></span>") +
                "<span class='cl'>" + esc(it.label) + "</span>" +
                (it.key ? "<span class='ck'>" + esc(it.key) + "</span>" : "") +
                "</button>";
        }).join("");
    }

    function show(x, y, list) {
        if (!list || !list.length) return;
        items = list;
        const m = dom();
        m.innerHTML = render();
        // 先按 (0,0) 摆好量一次尺寸再决定最终坐标：不能等显示稳定后再挪，
        // 那样用户会看到菜单从左上角"跳"到鼠标处。
        m.style.visibility = "hidden";
        m.hidden = false;
        m.style.left = "0px";
        m.style.top = "0px";
        const r = m.getBoundingClientRect();
        const vw = window.innerWidth, vh = window.innerHeight;
        let left = x, top = y;
        if (left + r.width > vw - 4) left = Math.max(4, vw - r.width - 4);
        if (top + r.height > vh - 4) top = Math.max(4, vh - r.height - 4);
        m.style.left = Math.round(Math.max(4, left)) + "px";
        m.style.top = Math.round(Math.max(4, top)) + "px";
        m.style.visibility = "";
        listen(true);
    }

    function hide() {
        if (!el || el.hidden) { listen(false); return; }
        el.hidden = true;
        el.innerHTML = "";
        items = [];
        listen(false);
    }

    return { show, hide, isOpen: () => !!(el && !el.hidden) };
})();

function showContextMenu(x, y, items) {
    const clean = [];
    (items || []).forEach(it => {
        if (it.sep) {
            if (clean.length && !clean[clean.length - 1].sep) clean.push(it);
        } else {
            clean.push(it);
        }
    });
    while (clean.length && clean[clean.length - 1].sep) clean.pop();
    if (clean.length) ContextMenu.show(x, y, clean);
}
function hideContextMenu() { ContextMenu.hide(); }

/**
 * 给一个容器挂上右键菜单（委托，容器 innerHTML 被重绘也不影响）。
 * @param {string|Element} target 选择器或元素
 * @param {(ev: MouseEvent) => Array|null} build 返回菜单项；返回 null / 空数组表示这次不接管
 *   注意：容器需要在 HTML 上标 data-ctx，桌面外壳靠这个标记判断右键该不该交给页面
 *   （否则外壳会同时弹它自己的菜单，两层菜单会叠在一起）。
 */
function bindContextMenu(target, build) {
    const el = typeof target === "string" ? document.querySelector(target) : target;
    if (!el || el.__ctxBound) return;
    el.__ctxBound = true;
    el.addEventListener("contextmenu", ev => {
        const list = build(ev);
        if (!list || !list.length) return;
        ev.preventDefault();
        ev.stopPropagation();
        showContextMenu(ev.clientX, ev.clientY, list);
    });
}


/* =========================================================
   右键菜单兜底 —— 任何位置右键都有菜单

   以前只有标了 data-ctx 的容器（模型树 / 画布 / 问题表 …）才接管右键，
   其余地方（标题栏、工具栏、空白区、表单）右键会落到桌面外壳的 WinForms 菜单
   —— 那是另一套观感（系统字体、纯文字、还带"刷新页面 / 在浏览器中打开 / 打印"），
   跟软件本身的风格对不上。外壳那份已经撤掉，这里补一份同风格的兜底菜单。
   ========================================================= */

/** 右键落点是不是输入框；是的话返回它（用于决定给"编辑"菜单还是"通用"菜单） */
function editTargetOf(node) {
    for (let n = node; n && n !== document.body; n = n.parentElement) {
        if (!n.tagName) continue;
        if (n.tagName === "TEXTAREA") return { el: n, hasSel: n.selectionStart !== n.selectionEnd };
        if (n.tagName === "INPUT") {
            const ty = String(n.type || "text").toLowerCase();
            const ok = ["text", "search", "url", "tel", "email", "password", "number"].indexOf(ty) >= 0;
            if (!ok || n.readOnly || n.disabled) return null;
            return { el: n, hasSel: n.selectionStart !== n.selectionEnd };
        }
        if (n.isContentEditable) return { el: n, hasSel: true };
    }
    return null;
}

/**
 * 右键那一刻的选区快照。
 *
 * ★ 必须在 mousedown 的捕获阶段取：等 contextmenu 事件到手时，
 *   浏览器的默认动作往往已经把插入点挪到鼠标处、选区没了，
 *   那时候再判断"有没有选中文字"永远是 false，剪切/复制就都是灰的。
 */
let _ctxSnap = null;
document.addEventListener("mousedown", ev => {
    if (ev.button !== 2) { _ctxSnap = null; return; }
    const t = editTargetOf(ev.target);
    if (!t) { _ctxSnap = null; return; }
    try {
        _ctxSnap = {
            el: t.el,
            start: t.el.selectionStart,
            end: t.el.selectionEnd,
            text: String(t.el.value || "").slice(t.el.selectionStart, t.el.selectionEnd)
        };
    } catch (e) { _ctxSnap = null; }
}, true);

/** 输入框上的编辑菜单。剪贴板动作全部走显式文本，不依赖浏览器当前选区。 */
function editMenuItems(el, snap) {
    const text = (snap && snap.text) || "";
    const cut = () => {
        if (text) copyText(text, "选中文字");
        try {
            // 用 setRangeText 而不是 execCommand('delete')：后者依赖"当前选区",
            // 而右键之后选区可能已经没了，剪了个空。
            el.setRangeText("", snap.start, snap.end, "end");
            el.dispatchEvent(new Event("input", { bubbles: true }));
            el.focus();
        } catch (e) { /* 忽略 */ }
    };
    return [
        { head: "编辑" },
        { label: "撤销", key: "Ctrl+Z", icon: "undo", onClick: () => { try { el.focus(); document.execCommand("undo"); } catch (e) { } } },
        { sep: true },
        { label: "剪切", key: "Ctrl+X", icon: "cut", disabled: !text, onClick: cut },
        { label: "复制", key: "Ctrl+C", icon: "copy", disabled: !text, onClick: () => copyText(text, "选中文字") },
        { label: "粘贴", key: "Ctrl+V", icon: "paste", onClick: () => { try { el.focus(); } catch (e) { } shellCmd("paste"); } },
        { sep: true },
        { label: "全选", key: "Ctrl+A", icon: "list", onClick: () => { try { el.focus(); el.select(); } catch (e) { } } }
    ].concat(appMenuItems());
}

/** 非输入框区域的通用菜单：页面级复制 / 全选 + 窗口动作 */
function defaultContextItems() {
    let sel = "";
    try { sel = String(window.getSelection() || ""); } catch (e) { /* 忽略 */ }
    return [
        { label: "复制", key: "Ctrl+C", icon: "copy", disabled: !sel, onClick: () => copyText(sel, "选中文字") },
        { label: "全选", key: "Ctrl+A", icon: "list", onClick: () => shellCmd("selectAll") },
        { sep: true }
    ].concat(appMenuItems());
}

// 冒泡阶段监听：专属容器（data-ctx）已经在自己的处理里 stopPropagation，
// 到不了这里；剩下的地方由本兜底接管。
//
// ⚠️ 这里**不能**判断 ev.defaultPrevented —— 桌面外壳的注入脚本会在
//    **捕获阶段**对每次 contextmenu 调 preventDefault（为了按死 WebView2
//    自带的英文菜单），等事件冒泡到 document 时 defaultPrevented 已经是 true，
//    一判断就再也弹不出菜单了。
document.addEventListener("contextmenu", ev => {
    const node = ev.target;
    if (node && node.closest && node.closest("[data-ctx]")) return;

    const t = editTargetOf(node);
    if (t) { try { t.el.focus(); } catch (e) { /* 忽略 */ } }

    ev.preventDefault();
    const items = t ? editMenuItems(t.el, _ctxSnap) : defaultContextItems();
    showContextMenu(ev.clientX, ev.clientY, items);
}, false);

/* =========================================================
   去"网页味"加固层
   ---------------------------------------------------------
   外壳侧已经在 WebView2 的 Settings 里关掉了浏览器右键菜单、自动填充、
   浏览器快捷键、整页缩放。下面这层是同一件事的页面侧兜底，
   让"用普通浏览器打开"时行为也一致，同时覆盖外壳管不到的部分。
   ========================================================= */

/* ① 浏览器级快捷键：F5 刷新、Ctrl+R 重载、Ctrl+P 打印、Ctrl+U 源码……
      在桌面软件里按下去会"闪一下整页"或弹打印框，非常出戏。
      ⚠️ 绝不能拦 Ctrl+F / Ctrl+S / Ctrl+O / Ctrl+Enter —— 那是软件自己的快捷键。 */
document.addEventListener("keydown", ev => {
    const k = String(ev.key || "").toLowerCase();
    const mod = ev.ctrlKey || ev.metaKey;
    const shift = ev.shiftKey;
    let hit = false;
    if (k === "f5" || k === "f3" || k === "f7") hit = true;                       // 刷新 / 查找 / 光标浏览
    if (mod && (k === "r" || k === "p" || k === "u" || k === "j")) hit = true;    // 重载 / 打印 / 源码 / 下载
    if (mod && shift && (k === "i" || k === "j" || k === "c")) hit = true;        // 开发者工具
    if (mod && (k === "+" || k === "=" || k === "-" || k === "_" || k === "0")) hit = true; // 整页缩放
    if (!hit) return;
    ev.preventDefault();
    ev.stopPropagation();
}, true);

/* ② 拖拽幽灵：把文字或图片从界面上拖出去，会拖出一个网页味十足的半透明影子。
      桌面软件里不该有。（注意只拦 dragstart，不影响 file drop 导入模型。） */
document.addEventListener("dragstart", ev => { ev.preventDefault(); }, true);

/* ③ 表单自动填充：浏览器会把以前输过的内容记住，
      下次在规则编号之类的输入框里弹一个"保存的信息"下拉 —— 一眼就是网页。
      这里给所有输入框补上禁用属性，动态生成的（弹窗里的表单）也一并照顾。 */
function hardenInput(el) {
    if (!el || !el.setAttribute) return;
    try {
        el.setAttribute("autocomplete", "off");
        el.setAttribute("autocorrect", "off");
        el.setAttribute("autocapitalize", "off");
        el.setAttribute("spellcheck", "false");
        el.setAttribute("data-form-type", "other");
    } catch (e) { /* 忽略 */ }
}
function hardenInputs(root) {
    const scope = root && root.querySelectorAll ? root : document;
    try {
        Array.prototype.forEach.call(scope.querySelectorAll("input, textarea"), hardenInput);
        if (scope !== document && scope.tagName && (scope.tagName === "INPUT" || scope.tagName === "TEXTAREA")) {
            hardenInput(scope);
        }
    } catch (e) { /* 忽略 */ }
}

(function () {
    const start = () => {
        hardenInputs(document);
        try {
            new MutationObserver(muts => {
                muts.forEach(m => Array.prototype.forEach.call(m.addedNodes || [], n => {
                    if (n && n.nodeType === 1) hardenInputs(n);
                }));
            }).observe(document.documentElement, { childList: true, subtree: true });
        } catch (e) { /* 忽略 */ }
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
    else start();
})();
/* 模型树展开状态：按模型 ID 持久化，切页后恢复同一棵树的展开层级。 */
function treeStateKey(model) {
    const id = model && (model.id || (model.source && model.source.fileName));
    return String(id || "default");
}

function treeLoadExpanded(model) {
    try {
        const all = Store.load(Store.KEY_TREE_OPEN) || {};
        const value = all[treeStateKey(model)];
        return Array.isArray(value) ? value : null;
    } catch (e) { return null; }
}

function treeSaveExpanded() {
    if (!TREE.model) return;
    try {
        const all = Store.load(Store.KEY_TREE_OPEN) || {};
        all[treeStateKey(TREE.model)] = Array.from(TREE.expanded);
        Store.save(Store.KEY_TREE_OPEN, all);
        TREE.hasSavedExpanded = true;
    } catch (e) { /* localStorage 不可用时不影响树操作 */ }
}
