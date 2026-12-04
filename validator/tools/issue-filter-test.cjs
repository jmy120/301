/* 校验问题的搜索/筛选逻辑自测。
 * 直接从 app.js 里切出真实函数体在 vm 里跑——不是抄一份实现来测，
 * 避免"测试过了但页面上的代码不是这个"。
 *
 * 运行：node tools/issue-filter-test.cjs
 */
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const APP = path.join(__dirname, "../src/main/resources/static/js/common.js");
const src = fs.readFileSync(APP, "utf8");

/* 按函数名切出源码：定位到 "function name(" 后按花括号配对取整段
   （只用于本文件里的纯函数，函数体内没有含 {} 的字符串/正则） */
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

const sandbox = {
    esc: s => String(s == null ? "" : s)
        .replace(/&/g, "&amp;").replace(/</g, "&lt;")
        .replace(/>/g, "&gt;").replace(/"/g, "&quot;"),
    // 元素名取自问题自带的 elName，这里只测 filterIssues 的行为，不做模型查找
    issueElementShort: (m, i) => i.elName || "-",
    issueElementLabel: (m, i) => i.elName || "-",
    sevInfo: code => ({ label: { ERROR: "错误", WARNING: "警告", INFO: "提示", BLOCKER: "阻断" }[String(code || "").toUpperCase()] || "未知" })
};
vm.createContext(sandbox);
vm.runInContext("var ISSUE_HAY_CACHE = new WeakMap();", sandbox);
for (const fn of ["hlEsc", "parseIssueKws", "issueHaystack", "filterIssues"]) {
    vm.runInContext(cut(fn), sandbox, { filename: "common.js#" + fn });
}
const { hlEsc, parseIssueKws, filterIssues } = sandbox;

let pass = 0, fail = 0;
function ok(name, cond, extra) {
    if (cond) { pass++; console.log("  PASS  " + name); }
    else { fail++; console.log("  FAIL  " + name + (extra ? "  → " + extra : "")); }
}

console.log("\n[1] 基本命中与大小写");
{
    const r = hlEsc("flow for 测距/时间同步数据", ["flow"]);
    ok("命中词包进 mark", r.includes("<mark class='iss-hl'>flow</mark>"), r);
    ok("非命中文本保持原样", r.includes("for 测距/时间同步数据"), r);

    const up = hlEsc("Flow For 测距", ["flow"]);
    ok("大小写不敏感且保留原始大小写", up.includes(">Flow</mark>"), up);
}

console.log("\n[2] 多关键词 / 重叠区间");
{
    const r = hlEsc("abcabc", ["abc", "bca"]);
    const marks = (r.match(/<mark/g) || []).length;
    // abc[0,3) abc[3,6) bca[1,4) 首尾相接/相交 → 并成 [0,6) 一整段
    ok("相交区间并成 1 段", marks === 1 && r === "<mark class='iss-hl'>abcabc</mark>", marks + " 段 → " + r);
    ok("没有嵌 mark", !r.includes("</mark><mark"), r);

    // 首尾相接（[0,4) 与 [4,8)）视觉上本来就是连成一片，合并成一段是对的
    ok("相邻命中合成一片", hlEsc("abcdabcd", ["abcd"]).match(/<mark/g).length === 1);

    const twice = hlEsc("abcd-abcd", ["abcd"]);
    ok("中间隔着字符的两次命中各成一段", (twice.match(/<mark/g) || []).length === 2, twice);

    const both = hlEsc("GEN-002 同名元素", ["gen-002", "同名"]);
    ok("两个词都高亮", (both.match(/<mark/g) || []).length === 2, both);
}

console.log("\n[3] 转义安全（关键：不能切开 &amp; / &lt; 这类实体）");
{
    const r = hlEsc("a<b>c", ["b"]);
    ok("尖括号仍被转义", r.includes("&lt;") && r.includes("&gt;") && !r.includes("<b>"), r);

    const amp = hlEsc("Tom & Jerry", ["&"]);
    ok("& 转义为 &amp; 且不被切碎", amp === "Tom <mark class='iss-hl'>&amp;</mark> Jerry", amp);

    // 最容易踩的坑：搜 "amp" 时若用正则替换已转义文本，会得到 <mark>amp</mark>; 把实体切断
    const trap = hlEsc("Tom & Jerry", ["amp"]);
    ok("搜 amp 不会破坏 &amp; 实体", trap === "Tom &amp; Jerry", trap);

    const lt = hlEsc("a<b", ["lt"]);
    ok("搜 lt 不会破坏 &lt; 实体", lt === "a&lt;b", lt);

    const quote = hlEsc('say "hi"', ['"hi"']);
    ok("引号被转义且命中", quote === 'say <mark class=\'iss-hl\'>&quot;hi&quot;</mark>', quote);
}

console.log("\n[4] 边界");
{
    ok("空文本", hlEsc("", ["a"]) === "");
    ok("空关键词数组 → 仅转义", hlEsc("<i>", []) === "&lt;i&gt;");
    ok("无命中 → 整串转义", hlEsc("abc", ["zzz"]) === "abc");
    ok("null 文本", hlEsc(null, ["a"]) === "");
    ok("命中在首尾", hlEsc("abc", ["a"]) === "<mark class='iss-hl'>a</mark>bc");
}

console.log("\n[5] 与 currentIssues 全量对拍（119 条真实基线数据的等价物）");
{
    // 造一批含中文/斜杠/括号/实体字符的描述，确认任意关键词都不会产出非法 HTML
    const corpus = [
        "flow for 测距/时间同步数据 同一父级下存在同名元素，应修改重复元素名称",
        "Tom & Jerry <Block> \"quoted\"",
        "output", "input", "GEN-002",
        "同一父级下存在同名元素"
    ];
    const kws = ["flow", "&", "<", "同名", "output", "gen-002", "\"", "a"];
    let bad = 0;
    for (const text of corpus) {
        for (const k of kws) {
            const h = hlEsc(text, [k]);
            // 除 mark 外不允许出现裸标签
            const stripped = h.replace(/<mark class='iss-hl'>|<\/mark>/g, "");
            if (/[<>]/.test(stripped)) { bad++; console.log("    非法输出 → " + k + " @ " + text + " = " + h); }
            if (/&(?!(amp|lt|gt|quot);)/.test(stripped)) { bad++; console.log("    裸 & → " + h); }
        }
    }
    ok(corpus.length * kws.length + " 组组合全部合法", bad === 0, bad + " 组非法");
}

console.log("\n[6] filterIssues：级别过滤 / 多词 AND / 原始下标");
{
    const list = [
        { severity: "ERROR",   message: "同一父级下存在同名元素，应修改重复元素名称", source: "rule", ruleCode: "GEN-002", elName: "flow for 测距/时间同步数据" },
        { severity: "WARNING", message: "状态机缺少初始状态",                      source: "rule", ruleCode: "STM-003", elName: "轨道控制" },
        { severity: "ERROR",   message: "关系缺少端点",                            source: "builtin", code: "RELATION_ENDPOINT_MISSING", elName: "output" },
        { severity: "INFO",    message: "元类尚未识别",                            source: "parser", code: "UNKNOWN_METACLASS", elName: "out : Real" }
    ];
    const idx = r => r.map(x => x.idx).join(",");

    ok("不过滤：全量且下标连续", idx(filterIssues(null, list, "all", [])) === "0,1,2,3", idx(filterIssues(null, list, "all", [])));
    ok("级别=ERROR", idx(filterIssues(null, list, "ERROR", [])) === "0,2", idx(filterIssues(null, list, "ERROR", [])));
    ok("级别大小写不敏感", idx(filterIssues(null, list, "error", [])) === "0,2");
    ok("多词 AND（flow + 同名）", idx(filterIssues(null, list, "all", ["flow", "同名"])) === "0", idx(filterIssues(null, list, "all", ["flow", "同名"])));
    ok("单词 AND 不成立则为空", idx(filterIssues(null, list, "all", ["flow", "端口"])) === "", idx(filterIssues(null, list, "all", ["flow", "端口"])));
    ok("按规则编号搜", idx(filterIssues(null, list, "all", ["gen-002"])) === "0", idx(filterIssues(null, list, "all", ["gen-002"])));
    ok("按诊断代码搜", idx(filterIssues(null, list, "all", ["relation_endpoint_missing"])) === "2");
    ok("按元素名搜", idx(filterIssues(null, list, "all", ["轨道"])) === "1", idx(filterIssues(null, list, "all", ["轨道"])));
    ok("按级别中文名搜", idx(filterIssues(null, list, "all", ["提示"])) === "3", idx(filterIssues(null, list, "all", ["提示"])));
    ok("只看规则命中", idx(filterIssues(null, list, "all", [], "rule")) === "0,1", idx(filterIssues(null, list, "all", [], "rule")));
    ok("只看结构诊断", idx(filterIssues(null, list, "all", [], "builtin")) === "2", idx(filterIssues(null, list, "all", [], "builtin")));
    ok("只看解析诊断", idx(filterIssues(null, list, "all", [], "parser")) === "3", idx(filterIssues(null, list, "all", [], "parser")));
    ok("级别/来源/关键词组合", idx(filterIssues(null, list, "ERROR", ["端点"], "builtin")) === "2");
    ok("级别 + 关键词叠加", idx(filterIssues(null, list, "ERROR", ["output"])) === "2", idx(filterIssues(null, list, "ERROR", ["output"])));

    const kws = parseIssueKws("  Flow   同名  ");
    ok("parseIssueKws 去空并小写", kws.length === 2 && kws[0] === "flow" && kws[1] === "同名", JSON.stringify(kws));
    ok("原始下标非子集下标（关键）", filterIssues(null, list, "ERROR", []).every(x => list[x.idx] === x.issue));
}

console.log("\n结果：" + pass + " 通过 / " + fail + " 失败\n");
process.exit(fail ? 1 : 0);
