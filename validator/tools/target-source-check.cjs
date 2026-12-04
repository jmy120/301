/* 检测对象清单的对账脚本。
 *
 * 作用：证明 common.js 里的 TARGET_BUILTIN **不是凭规范印象抄的**，每一项都能
 * 追溯到解析端或基线模型的一处具体位置。任何人往里加名字，只要解析端不认识、
 * 基线里也没出现，这个脚本就会失败。
 *
 * 四个来源（对应 TARGET_BUILTIN 注释里的 ①②③④⑤）：
 *   ① 伪类型        ModelValidationService.collectCandidates() 特判
 *   ② 规则必需元类  src/sysml-whitelist.ts · RULE_REQUIRED_METACLASSES
 *   ③ 解析端已知元类 src/parser.ts · knownMetaClasses
 *   ④ 图类型        src/sysml-whitelist.ts · diagramTypeAliases
 *   ⑤ 基线实际取值  examples/设计(1).mdxml 的解析结果（tools/_preview/model7.json）
 *
 * 运行：node tools/target-source-check.cjs
 */
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "../.."); // -> D:/huawang-daima/301
const COMMON = path.join(__dirname, "../src/main/resources/static/js/common.js");
const WHITELIST = path.join(ROOT, "src/sysml-whitelist.ts");
const PARSER = path.join(ROOT, "src/parser.ts");
const BASELINE = path.join(__dirname, "_preview/model7.json");

/** 解析器内部标记，会出现在 knownMetaClasses 里但不是模型元素，不能当检测对象 */
const INTERNAL_TAGS = new Set([
    "DiagramInfo", "CustomSort", "additionalPackageImport", "auxiliaryResource"
]);

/** ① 伪类型：不对应真实元类，由 collectCandidates 特判 */
const PSEUDO = ["Model Element", "Relation", "State Machine"];

function strings(block) {
    return [...block.matchAll(/'([A-Za-z][A-Za-z0-9]*)'/g)].map(m => m[1]);
}

/* ---------- ② 规则必需元类 ---------- */
const wl = fs.readFileSync(WHITELIST, "utf8");
const requiredBlock = wl.match(/RULE_REQUIRED_METACLASSES = new Set\(\[([\s\S]*?)\]\)/);
if (!requiredBlock) throw new Error("sysml-whitelist.ts 里找不到 RULE_REQUIRED_METACLASSES");
const required = strings(requiredBlock[1]);

/* ---------- ③ 解析端已知元类 ---------- */
const pt = fs.readFileSync(PARSER, "utf8");
const knownLine = pt.split("\n").find(l => l.trim().startsWith("const knownMetaClasses"));
if (!knownLine) throw new Error("parser.ts 里找不到 knownMetaClasses");
const known = strings(knownLine).filter(t => !INTERNAL_TAGS.has(t));

/* ---------- ④ 图类型 ---------- */
const aliasBlock = wl.match(/diagramTypeAliases[^{]*\{([\s\S]*?)\n\};/);
const diagrams = aliasBlock
    ? [...new Set([...aliasBlock[1].matchAll(/:\s*'([^']+)'/g)].map(m => m[1]))]
    : [];

/* ---------- ⑤ 基线实际取值 ---------- */
let baseline = [];
let baselineNote = "";
if (fs.existsSync(BASELINE)) {
    const m = JSON.parse(fs.readFileSync(BASELINE, "utf8"));
    const set = new Set();
    const add = v => { if (v) set.add(String(v).replace(/^uml:/, "")); };
    (m.elements || []).forEach(e => { add(e.metaClass); (e.stereotypes || []).forEach(add); });
    (m.relations || []).forEach(r => { add(r.metaClass); (r.stereotypes || []).forEach(add); });
    (m.diagrams || []).forEach(d => { add(d.type); add(d.metaClass); });
    baseline = [...set];
} else {
    baselineNote = "  （基线解析结果 " + path.basename(BASELINE) + " 不存在，跳过 ⑤）";
}

/* ---------- 清单本身 ---------- */
const src = fs.readFileSync(COMMON, "utf8");
const tbMatch = src.match(/const TARGET_BUILTIN = \[([\s\S]*?)\n\];/);
if (!tbMatch) throw new Error("common.js 里找不到 TARGET_BUILTIN");
const TARGET_BUILTIN = [...tbMatch[1].matchAll(/"([^"]+)"/g)].map(m => m[1]);

const lower = s => String(s).toLowerCase();
const sources = {
    "①伪类型": PSEUDO,
    "②规则必需": required,
    "③解析端已知": known,
    "④图类型": diagrams,
    "⑤基线实际": baseline
};
const traced = new Map(); // lower -> 原始写法
for (const [tag, list] of Object.entries(sources)) {
    list.forEach(t => { if (!traced.has(lower(t))) traced.set(lower(t), { name: t, from: tag }); });
}

let pass = 0, fail = 0;
const bad = [];
function ok(name, cond, detail) {
    if (cond) { pass++; return; }
    fail++;
    bad.push(name + (detail ? "：" + detail : ""));
}

/* 1. 清单每一项都必须有出处 */
const orphans = TARGET_BUILTIN.filter(t => !traced.has(lower(t)));
ok("清单每项都有出处", orphans.length === 0, orphans.join(", "));

/* 2. 有出处的项不能漏（否则下拉里少东西） */
const inList = new Set(TARGET_BUILTIN.map(lower));
const missing = [...traced.values()].filter(x => !inList.has(lower(x.name)));
ok("有出处的项都在清单里", missing.length === 0,
    missing.map(x => x.name + "(" + x.from + ")").join(", "));

/* 3. 清单内部无重复 */
ok("清单无重复项", TARGET_BUILTIN.length === new Set(TARGET_BUILTIN.map(lower)).size,
    "共 " + TARGET_BUILTIN.length + " 项");

/* 4. 「状态机」的折算顺序：伪类型 State Machine 必须排在元类 StateMachine 之前 */
const iPseudo = TARGET_BUILTIN.indexOf("State Machine");
const iMeta = TARGET_BUILTIN.indexOf("StateMachine");
ok("State Machine 排在 StateMachine 之前", iPseudo >= 0 && iMeta > iPseudo,
    "State Machine@" + iPseudo + " StateMachine@" + iMeta);

/* 5. 图类型必须覆盖 diagramTypeAliases（含 Requirement Diagram） */
diagrams.forEach(d => ok("图类型 " + d + " 在清单里", inList.has(lower(d))));

/* 6. 解析器内部标记不能进清单 */
INTERNAL_TAGS.forEach(t => ok("内部标记 " + t + " 不该进清单", !inList.has(lower(t))));

/* 7. 清单里不能出现非 ASCII（中文写进 targetType 必然空转） */
const cjk = TARGET_BUILTIN.filter(t => /[^\x00-\x7F]/.test(t));
ok("清单全部为 ASCII 英文名", cjk.length === 0, cjk.join(", "));

console.log("清单 " + TARGET_BUILTIN.length + " 项；来源："
    + Object.entries(sources).map(([k, v]) => k + " " + v.length).join("，") + baselineNote);
console.log("通过 " + pass + " 项，失败 " + fail + " 项");
if (fail) {
    bad.forEach(x => console.log("  FAIL  " + x));
    process.exit(1);
}
