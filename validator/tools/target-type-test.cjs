/* 检测对象「中文 ↔ 英文」折算自测。
 *
 * 背景：规则库里的 target_type 必须是英文元类名（后端拿 metaClass 做包含匹配），
 * 但界面要让人填中文。折算错了会有两种后果：
 *   · 折不回英文 → 中文入库 → 规则永远命中 0 个对象，静默空转；
 *   · 折错成同名的另一个元类（「状态机」同时是 StateMachine / "State Machine"）→ 命中错对象。
 * 所以这里直接切 common.js 的真实函数来跑，不另写一份实现。
 *
 * 运行：node tools/target-type-test.cjs
 */
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const SRC = path.join(__dirname, "../src/main/resources/static/js/common.js");
const src = fs.readFileSync(SRC, "utf8");

function cut(name) {
    const start = src.indexOf("function " + name + "(");
    if (start < 0) throw new Error("common.js 里找不到 " + name + "()");
    let depth = 0;
    for (let i = src.indexOf("{", start); i < src.length; i++) {
        if (src[i] === "{") depth++;
        else if (src[i] === "}") { depth--; if (depth === 0) return src.slice(start, i + 1); }
    }
    throw new Error(name + "() 的收尾括号没找到");
}

const typeCnMatch = src.match(/const TYPE_CN = \{[\s\S]*?\n\};/);
if (!typeCnMatch) throw new Error("common.js 里找不到 TYPE_CN");
const typeCnSrc = typeCnMatch[0];
const TYPE_CN = new Function(typeCnSrc + "\nreturn TYPE_CN;")();

const builtinMatch = src.match(/const TARGET_BUILTIN = \[[\s\S]*?\n\];/);
if (!builtinMatch) throw new Error("common.js 里找不到 TARGET_BUILTIN");
const TARGET_BUILTIN = new Function(builtinMatch[0] + "\nreturn TARGET_BUILTIN;")();

const sandbox = { TYPE_CN, TARGET_BUILTIN };
vm.createContext(sandbox);
for (const fn of ["treeShort", "targetTypeLabel", "targetTypePool", "targetTypeValue", "hasCjk"]) {
    vm.runInContext(cut(fn), sandbox, { filename: "common.js#" + fn });
}
const { targetTypeLabel, targetTypePool, targetTypeValue, hasCjk } = sandbox;

/* 真实接口返回的 19 个已入库目标类型（GET /api/rules/target-types） */
const KNOWN = ["Activity Diagram", "Actor", "Block", "Block Definition Diagram", "Connector",
    "Diagram", "Internal Block Diagram", "Message", "Model Element", "Package Diagram",
    "Parametric Diagram", "Port", "Property", "Relation", "Sequence Diagram", "State",
    "State Machine", "Use Case Diagram", "UseCase"];

let pass = 0, fail = 0, failed = [];
function ok(name, actual, expected) {
    if (actual === expected) { pass++; return; }
    fail++;
    failed.push({ name, actual, expected });
}

/* ---------- 1. 中文名 → 英文 ---------- */
const CN_CASES = [
    ["端口", "Port"],
    ["块", "Block"],
    ["连接器", "Connector"],
    ["用例", "UseCase"],
    ["用例图", "Use Case Diagram"],
    ["参与者", "Actor"],
    ["内部块图", "Internal Block Diagram"],
    ["块定义图", "Block Definition Diagram"],
    ["活动图", "Activity Diagram"],
    ["模型元素", "Model Element"],
    ["关系", "Relation"],
    ["图", "Diagram"],
    ["属性", "Property"],
    ["状态", "State"],
    ["参数图", "Parametric Diagram"],
    ["消息", "Message"],
    ["包图", "Package Diagram"],
    ["顺序图", "Sequence Diagram"]
];
CN_CASES.forEach(([cn, en]) => {
    ok("中文「" + cn + "」→ " + en, targetTypeValue(cn, KNOWN), en);
});

/* ---------- 2. 「状态机」的歧义必须折到库里在用的那个 ---------- */
ok("「状态机」优先折成 State Machine（KNOWN 里存在的那个）", targetTypeValue("状态机", KNOWN), "State Machine");
/* 库里还没有任何状态机规则时，也必须落到 "State Machine"：它是规则口径的写法，
   与 StateMachine 在 contains 下同样能命中，但混用会让左栏出现两个「状态机」分类。 */
ok("KNOWN 为空时仍折成 State Machine（保持规则口径统一）", targetTypeValue("状态机", []), "State Machine");

/* ---------- 3. 英文原值 / 片段 / 大小写 ---------- */
ok("英文原值原样保留", targetTypeValue("Port", KNOWN), "Port");
ok("英文小写也能折回规范值", targetTypeValue("port", KNOWN), "Port");
ok("多词英文原值", targetTypeValue("Use Case Diagram", KNOWN), "Use Case Diagram");
ok("无空格写法", targetTypeValue("UseCase", KNOWN), "UseCase");
ok("片段包含匹配", targetTypeValue("Block Def", KNOWN), "Block Definition Diagram");
ok("两侧空格", targetTypeValue("  端口  ", KNOWN), "Port");

/* ---------- 4. 已收录但库里还没用过的元类（中文兜底查全表） ---------- */
ok("「参数」→ Parameter（TYPE_CN 有、KNOWN 没有）", targetTypeValue("参数", KNOWN), "Parameter");
ok("「不透明动作」→ OpaqueAction", targetTypeValue("不透明动作", KNOWN), "OpaqueAction");

/* ---------- 4b. 新增类别：库里还没有、中文也得能填 ----------
 * 这批是「想建需求图/分配关系的规则」时会用到的检测对象，全部在解析端白名单内
 * （sysml-whitelist.ts / parser.ts），所以填中文必须能折出来。 */
const NEW_CLASS_CN = [
    ["需求", "Requirement"],
    ["满足", "Satisfy"],
    ["验证", "Verify"],
    ["精化", "Refine"],
    ["追踪", "Trace"],
    ["分配", "Allocate"],
    ["派生需求", "DeriveReqt"],
    ["绑定连接器", "BindingConnector"],
    ["类", "Class"],
    ["包", "Package"],
    ["操作", "Operation"],
    ["包含", "Include"],
    ["扩展用例", "Extend"],
    ["动作", "Action"],
    ["部件属性", "PartProperty"],
    ["值属性", "ValueProperty"],
    ["部署节点", "Node"],
    ["需求图", "Requirement Diagram"]
];
NEW_CLASS_CN.forEach(([cn, en]) => {
    ok("新增类别「" + cn + "」→ " + en, targetTypeValue(cn, KNOWN), en);
    ok("新增类别「" + cn + "」已进下拉候选", targetTypePool(KNOWN).indexOf(en) >= 0, true);
});

/* ---------- 4b-2. 规范里有、解析端不产出的名字：不进下拉，但填英文仍可用 ----------
 * 上一版把这些也塞进了清单，选中就是必然命中 0 的空规则。现在只保留「填英文
 * 仍然能存」这条路径 —— 用户明确写元类名，责任清晰。 */
const NO_SOURCE = ["Rationale", "Problem", "TestCase", "CombinedFragment",
    "FinalState", "FlowProperty", "ValueBlock", "DataType", "Enumeration",
    "AssociationClass", "Signal", "CallOperationAction", "DecisionNode"];
NO_SOURCE.forEach(en => {
    ok("无出处「" + en + "」不进下拉", targetTypePool(KNOWN).indexOf(en), -1);
    ok("无出处「" + en + "」填英文原样通过", targetTypeValue(en, KNOWN), en);
    ok("无出处「" + en + "」英文无中文残留", hasCjk(targetTypeValue(en, KNOWN)), false);
});
/* 反过来：这类名字的中文（如「测试用例」）折不出来，必须被拦住而不是静默入库 */
ok("「测试用例」折不出英文（会被拦下提示填英文）", targetTypeValue("测试用例", KNOWN), "测试用例");
ok("「终止状态」折不出英文", targetTypeValue("终止状态", KNOWN), "终止状态");
ok("「理由」折不出英文", targetTypeValue("理由", KNOWN), "理由");

/* ---------- 4b-3. 候选池 == 内置清单（KNOWN 全在清单内，不该有多余项） ---------- */
ok("候选池长度 = 内置清单长度", targetTypePool(KNOWN).length, TARGET_BUILTIN.length);
ok("候选池每项都在 TARGET_BUILTIN 里",
    targetTypePool(KNOWN).filter(t => TARGET_BUILTIN.indexOf(t) < 0).length, 0);

/* ---------- 4c. 候选池自身的完整性 ---------- */
/* 每一项都必须是自带英文名的：pool 里的值如果折不到自己，说明它会和别的项互相抢。 */
TARGET_BUILTIN.forEach(t => {
    ok("候选自反 " + t, targetTypeValue(t, []), t);
});
/* 候选池里不能有中文值（有就意味着提交时会写进中文） */
const cjkInPool = targetTypePool(KNOWN).filter(t => hasCjk(t));
ok("候选池无中文值", JSON.stringify(cjkInPool), "[]");
/* 已用过的值必须排在最前，否则「状态机」这类歧义会被内置清单抢走 */
ok("候选池前缀 = 库里已用的值", JSON.stringify(targetTypePool(KNOWN).slice(0, KNOWN.length)), JSON.stringify(KNOWN));
/* 不能有大小写不同的重复项（否则下拉会出现两条一样的） */
const poolLower = targetTypePool(KNOWN).map(t => t.toLowerCase());
ok("候选池无大小写重复", poolLower.length, new Set(poolLower).size);

/* ---------- 4d. 下拉去重后每个中文名都能折回唯一英文 ---------- */
const seenCn = Object.create(null);
const dupCn = [];
targetTypePool(KNOWN).forEach(t => {
    const cn = targetTypeLabel(t);
    if (seenCn[cn] && seenCn[cn] !== t) dupCn.push(cn + " (" + seenCn[cn] + " / " + t + ")");
    else seenCn[cn] = t;
});
ok("同一中文名不指向两个不同元类以外的重复项（允许状态机、保留先到者）",
    dupCn.filter(x => x.indexOf("状态机") < 0).length, 0);
ok("「状态机」在候选池里只保留 State Machine",
    targetTypeValue(targetTypeLabel("State Machine"), KNOWN), "State Machine");

/* ---------- 5. 未收录：原样返回，交给上层拦下来 ---------- */
ok("未收录中文原样返回", targetTypeValue("量子纠缠", KNOWN), "量子纠缠");
ok("未收录中文被判定为含中文", hasCjk(targetTypeValue("量子纠缠", KNOWN)), true);
ok("空串返回空", targetTypeValue("", KNOWN), "");
ok("null 返回空", targetTypeValue(null, KNOWN), "");
ok("英文自定义元类原样返回", targetTypeValue("MyDevice", KNOWN), "MyDevice");
ok("英文自定义元类不含中文", hasCjk(targetTypeValue("MyDevice", KNOWN)), false);

/* ---------- 6. 回归：所有 KNOWN 值经「中文→英文」必须回到自身 ---------- */
KNOWN.forEach(t => {
    const cn = targetTypeLabel(t);
    ok("往返 " + t + "（中文「" + cn + "」）", targetTypeValue(cn, KNOWN), t);
});

/* ---------- 7. 折算后的值不能再含中文 ---------- */
CN_CASES.forEach(([cn]) => {
    ok("折算后无中文残留：" + cn, hasCjk(targetTypeValue(cn, KNOWN)), false);
});

ok("活动分区中文显示", targetTypeLabel("uml:ActivityPartition"), "活动分区");
ok("组合类型逐项翻译", targetTypeLabel("Interface|InterfaceBlock"), "接口／接口块");
ok("组合类型存储仍为英文", targetTypeValue("接口／接口块", ["Interface|InterfaceBlock"]), "Interface|InterfaceBlock");
ok("组合类型保留自定义英文", targetTypeLabel("Port|CustomType"), "端口／CustomType");
console.log("通过 " + pass + " 项，失败 " + fail + " 项");
if (fail) {
    failed.forEach(f => console.log("  FAIL  " + f.name + "：得到 " + JSON.stringify(f.actual) + "，期望 " + JSON.stringify(f.expected)));
    process.exit(1);
}
