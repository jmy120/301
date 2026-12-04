/* Requirement 正文布局回归：原生 11px / 15px 行距起步，真实测宽换行，按源框高缩小。
 * 只加载 app.js 的渲染函数（vm，无浏览器、无服务）。测宽用确定性 Arial 近似表。 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "..");
let src = fs.readFileSync(path.join(ROOT, "src/main/resources/static/js/app.js"), "utf8");
const tail = src.lastIndexOf('if (document.readyState === "loading")');
assert.ok(tail > 0, "找不到 app.js 初始化边界");
src = src.slice(0, tail) + `
globalThis.reqProbe = { shapeSvg, mdWrapText, mdSourceTextW, setModel: m => { currentModel = m; } };
})();`;
const stub = () => ({
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    style: {}, dataset: {}, children: [], value: "", textContent: "", innerHTML: "",
    addEventListener() {}, appendChild() {}, removeChild() {}, setAttribute() {},
    insertAdjacentHTML() {}, querySelector() { return null; }, querySelectorAll() { return []; },
    getBoundingClientRect() { return { x: 0, y: 0, width: 0, height: 0, top: 0, left: 0 }; }
});
/* Arial 近似字宽表（单位 /1000 em），给「真实测宽」一个确定性的实现。
 * mdSourceTextW 在浏览器里走 canvas.measureText；这里注入同签名的假 canvas。 */
const ARIAL_UNITS = {
    " ": 278, "!": 278, '"': 355, "(": 333, ")": 333, ",": 278, "-": 333, ".": 278, ":": 278, ";": 278,
    a: 556, b: 556, c: 500, d: 556, e: 556, f: 278, g: 556, h: 556, i: 222, j: 222, k: 500, l: 222,
    m: 833, n: 556, o: 556, p: 556, q: 556, r: 333, s: 500, t: 278, u: 556, v: 500, w: 722, x: 500, y: 500, z: 500,
    A: 667, B: 667, C: 722, D: 722, E: 667, F: 611, G: 778, H: 722, I: 278, J: 500, K: 667, L: 556,
    M: 833, N: 722, O: 778, P: 667, Q: 778, R: 722, S: 667, T: 611, U: 722, V: 667, W: 944, X: 667, Y: 667, Z: 611,
    "=": 584, "?": 556, "'": 191
};
const unitOf = ch => ARIAL_UNITS[ch] != null ? ARIAL_UNITS[ch] : (ch >= "0" && ch <= "9" ? 556 : 556);
const canvasStub = () => ({
    getContext: () => ({
        font: "",
        measureText(t) {
            const m = /(\d+(?:\.\d+)?)px/.exec(String(this.font));
            const size = m ? Number(m[1]) : 11;
            let w = 0;
            for (const ch of String(t)) w += unitOf(ch);
            return { width: w * size / 1000 };
        }
    })
});
const document = {
    readyState: "complete", body: stub(), documentElement: stub(), hidden: false,
    createElement(tag) { return tag === "canvas" ? canvasStub() : stub(); },
    createElementNS: stub, querySelector() { return null; },
    querySelectorAll() { return []; }, addEventListener() {}
};
const storage = { getItem() { return null; }, setItem() {}, removeItem() {} };
const ctx = {
    console, process, document, localStorage: storage, sessionStorage: storage,
    setTimeout, clearTimeout, setInterval, clearInterval,
    requestAnimationFrame() { return 0; }, cancelAnimationFrame() {},
    navigator: { userAgent: "node", language: "zh-CN" },
    location: { hash: "", href: "", pathname: "/index.html" },
    fetch: async () => ({ ok: true, json: async () => ({}), text: async () => "" }),
    performance: { now: () => Date.now() }, alert() {}, prompt() { return null; },
    confirm() { return true; }, matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }),
    /* 与 common.js 的 esc 同口径，保证 svg 文本与浏览器一致（引号也转义） */
    esc: s => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;")
        .replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;")
};
ctx.window = ctx; ctx.globalThis = ctx; ctx.self = ctx; ctx.document.defaultView = ctx;
vm.createContext(ctx);
ctx.RULE_CATEGORIES = {};
vm.runInContext(src, ctx, { filename: "app.js" });
const MD = ctx.reqProbe;

const unesc = s => String(s).replace(/&(amp|lt|gt|quot|#39);/g, (_, e) =>
    ({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" })[e]);

/* 独立预言机：按新算法（11px 起步 / 15px 行距比例 / 真实测宽）推期望行与字号 */
const NATIVE_FS = 11, NATIVE_PITCH = 15;
const pitchAt = size => Math.max(size + 1, size * NATIVE_PITCH / NATIVE_FS);
function oracle(id, text, maxW, budget) {
    const fields = [];
    if (id) fields.push('Id = "' + id + '"');
    if (text) fields.push('Text = "' + text + '"');
    let fsRows = null, fs = null;
    for (fs = NATIVE_FS; fs > 5; fs -= 0.5) {
        fsRows = fields.flatMap(f => MD.mdWrapText(f, maxW, fs, MD.mdSourceTextW));
        if (fsRows.length * pitchAt(fs) <= budget) break;
    }
    return { fs, rows: fsRows, pitch: pitchAt(fs), fits: fsRows.length * pitchAt(fs) <= budget };
}
/* 正文在独立分隔线之后；不依赖历史蓝色来定位文本。 */
function reqRows(svg) {
    const rows = [];
    const divider = svg.indexOf('data-requirement-divider="true"');
    if (divider < 0) return rows;
    svg = svg.slice(divider);
    const re = /<text x="([0-9.]+)" y="([0-9.]+)" text-anchor="start" font-size="([0-9.]+)" fill="#000000">([^<]*)<\/text>/g;
    let m;
    while ((m = re.exec(svg))) rows.push({ x: Number(m[1]), y: Number(m[2]), fs: Number(m[3]), text: unesc(m[4]) });
    return rows;
}
const dividerY = svg => {
    const m = /data-requirement-divider="true" x1="[0-9.]+" y1="([0-9.]+)"/.exec(svg);
    return m ? Number(m[1]) : null;
};
function makeReq(id, text, bounds, extraStyle, name = "R") {
    const style = Object.assign({}, extraStyle);
    if (id != null) style.mdRequirementId = id;
    if (text != null) style.mdRequirementText = text;
    MD.setModel({
        elements: [{ id: "req1", metaClass: "uml:Class", name, stereotypes: ["Requirement"] }],
        relations: [], diagrams: [{ id: "d", name: "d" }],
        views: [{ id: "v1", diagramId: "d", kind: "Class", modelElementId: "req1", bounds, style }]
    });
    return MD.shapeSvg({ id: "v1", diagramId: "d", kind: "Class", modelElementId: "req1", bounds, style }, null);
}
function assertInside(svg, rows, bounds, fs) {
    const [x, y, w, h] = bounds.split(",").map(Number);
    const div = dividerY(svg);
    assert.ok(div != null, "应有正文分隔线");
    const top = div + 12, bottom = y + h - 4;
    let prev = null;
    rows.forEach(r => {
        assert.ok(r.y > div && r.y <= bottom, `基线 ${r.y} 应在分隔线 ${div} 与底边 ${bottom} 之间`);
        assert.ok(r.x >= x && r.x < x + w, "行起点应在框内");
        if (prev != null) assert.ok(Math.abs((r.y - prev) - pitchAt(fs)) < 0.01, "行距应等于 pitchAt(fs)");
        prev = r.y;
    });
    const maxW = Math.max(16, w - 14);
    rows.forEach(r => assert.ok(MD.mdSourceTextW(r.text, r.fs) <= maxW + 1e-6, `行「${r.text}」宽 ${MD.mdSourceTextW(r.text, r.fs)} 应 ≤ ${maxW}`));
}

let n = 0;
const ok = msg => console.log(`  ok ${++n} - ${msg}`);

/* ---- 1. 正向：068 图 34.2 原尺寸复刻（469,140,162,117），应从 11px 起步并按预言机收敛 ---- */
{
    const text = "Coverage of specified forest areas within the US at least twice daily.";
    const svg = makeReq("34.2", text, "469,140,162,117");
    const rows = reqRows(svg);
    const maxW = 162 - 14, budget = 140 + 117 - 4 - (dividerY(svg) + 12);
    const exp = oracle("34.2", text, maxW, budget);
    assert.ok(exp.fits, "预言机应有可行字号");
    assert.equal(rows.length, exp.rows.length, `行数应为预言机值（11px 起步换行后 ${exp.rows.length} 行）`);
    assert.equal(rows[0].fs, exp.fs, `字号应为 ${exp.fs}`);
    assert.ok(rows[0].fs > 8, `字号 ${rows[0].fs} 应大于旧上限 8`);
    rows.forEach((r, i) => assert.equal(r.text, exp.rows[i], `第 ${i} 行文字应与预言机一致`));
    assertInside(svg, rows, "469,140,162,117", exp.fs);
    assert.equal(Math.max(...rows.map(r => r.fs)), NATIVE_FS <= exp.fs ? exp.fs : exp.fs, "字号即预言机收敛值");
    ok(`正向 34.2 原尺寸：fs=${exp.fs}，${rows.length} 行（Id 1 行 + Text ${rows.length - 1} 行），全部在框内`);
}

/* ---- 2. 正向：w<200 短框（旧版固定 8px），现在按框高缩小、文字完整 ---- */
{
    const text = "The sensor mass shall be less than 5 kg.";
    const svg = makeReq("80.2.1", text, "300,40,150,100");
    const rows = reqRows(svg);
    const maxW = 150 - 14, budget = 40 + 100 - 4 - (dividerY(svg) + 12);
    const exp = oracle("80.2.1", text, maxW, budget);
    assert.ok(exp.fits && rows.length === exp.rows.length && rows[0].fs === exp.fs,
        `w<200 短框应按预言机收敛（fs=${exp.fs}），不再是固定 8px`);
    assert.ok(rows[0].fs >= 5 && rows[0].fs <= NATIVE_FS, "字号应在 (5, 11] 内");
    rows.forEach((r, i) => assert.equal(r.text, exp.rows[i]));
    assertInside(svg, rows, "300,40,150,100", exp.fs);
    ok(`正向 w<200 短框：fs=${exp.fs}，${rows.length} 行，完整文字且在框内`);
}

/* ---- 3. 正向：宽大框（旧版固定 9px），短内容应停在原生 11px ---- */
{
    const svg = makeReq("80.3.1", "The sensor shall sense payloads.", "500,40,220,120");
    const rows = reqRows(svg);
    const maxW = 220 - 14, budget = 40 + 120 - 4 - (dividerY(svg) + 12);
    const exp = oracle("80.3.1", "The sensor shall sense payloads.", maxW, budget);
    assert.equal(rows[0].fs, NATIVE_FS, "宽大框短内容应保持原生 11px");
    assert.equal(rows.length, exp.rows.length);
    rows.forEach((r, i) => assert.equal(r.text, exp.rows[i]));
    assertInside(svg, rows, "500,40,220,120", NATIVE_FS);
    ok(`正向 宽大框：保持原生 fs=${NATIVE_FS}，${rows.length} 行`);
}

/* ---- 4. 反向：框高不足时字号收缩，文字仍完整且在框内 ---- */
{
    const text = "Coverage of specified forest areas within the US at least twice daily.";
    const svg = makeReq("34.2", text, "469,40,162,80");
    const rows = reqRows(svg);
    const maxW = 162 - 14, budget = 40 + 80 - 4 - (dividerY(svg) + 12);
    const exp = oracle("34.2", text, maxW, budget);
    assert.ok(exp.fits, "收缩循环应能放下");
    assert.equal(rows[0].fs, exp.fs);
    assert.ok(rows[0].fs < NATIVE_FS, `矮框应收缩字号（得到 ${exp.fs} < 11）`);
    rows.forEach((r, i) => assert.equal(r.text, exp.rows[i]));
    assertInside(svg, rows, "469,40,162,80", exp.fs);
    ok(`反向 矮框收缩：fs=${exp.fs}（<11），文字完整且在框内`);
}

/* ---- 5. 反向：极端矮框放不下时整栏省略（不越框红线，不截断半行） ---- */
{
    const svg = makeReq("34.2", "Coverage of specified forest areas within the US at least twice daily.", "469,40,162,44");
    assert.equal(dividerY(svg), null, "放不下时应省略整栏");
    assert.equal(reqRows(svg).length, 0, "不应输出正文行");
    ok("反向 极端矮框：整栏省略，无正文输出");
}

/* ---- 6. 反向：真实测宽路径生效——同框、假测宽下与 mdTextW 估计值换行结果不同 ---- */
{
    // 该字段在假 Arial 表下 11px 宽 141.8（1 行），mdTextW 估计 240.2（2 行）：两者必然不同
    const text = "ill fit it still, it is little";
    const svg = makeReq("80.3.1", text, "500,40,170,120");
    const rows = reqRows(svg);
    const estW = MD.mdWrapText('Text = "' + text + '"', 170 - 14, 11).length;
    const realW = MD.mdWrapText('Text = "' + text + '"', 170 - 14, 11, MD.mdSourceTextW).length;
    assert.notEqual(estW, realW, "估计宽与真实测宽的换行应不同，证明走的是真实测宽");
    assert.equal(rows.length, 1 + realW, "正文行数应等于真实测宽换行结果");
    const joined = rows.filter(r => r.text.startsWith('Text') || !r.text.startsWith('Id')).map(r => r.text).join(" ")
        .replace(/^Text = /, "").replace(/"/g, "");
    assert.equal(joined, text, "换行后的正文拼接应还原完整原文");
    ok(`反向 测宽路径：估计 ${estW} 行 vs 真实测宽 ${realW} 行，渲染取真实值且文字完整`);
}

/* ---- 7. 正向：mdRequirementRelations 关系行也按同一字号/行距换行 ---- */
{
    const style = { mdRequirementRelations: JSON.stringify([{ name: "satisfy", value: "Sensor spec", propertyId: "p1" }]) };
    const svg = makeReq("34.2", "Coverage of specified forest areas within the US at least twice daily.", "469,140,162,117", style);
    const rows = reqRows(svg);
    const maxW = 162 - 14, budget = 140 + 117 - 4 - (dividerY(svg) + 12);
    const exp = oracle("34.2", text7(), maxW, budget);
    function text7() { return null; }
    // 预言机补上关系行：直接对三段字段重跑
    const fields = ['Id = "34.2"', 'Text = "Coverage of specified forest areas within the US at least twice daily."', 'satisfy = Sensor spec'];
    let fs = NATIVE_FS, oRows = null;
    for (; fs > 5; fs -= 0.5) {
        oRows = fields.flatMap(f => MD.mdWrapText(f, maxW, fs, MD.mdSourceTextW));
        if (oRows.length * pitchAt(fs) <= budget) break;
    }
    assert.ok(oRows.length * pitchAt(fs) <= budget, "含关系行时应有可行字号");
    assert.equal(rows.length, oRows.length, `行数应含关系行（${oRows.length}）`);
    assert.equal(rows[0].fs, fs);
    rows.forEach((r, i) => assert.equal(r.text, oRows[i]));
    assertInside(svg, rows, "469,140,162,117", fs);
    ok(`正向 关系行：fs=${fs}，${rows.length} 行（含 satisfy 关系），同一字号/行距`);
}

/* ---- 8. 反向：无 Id/Text/关系时不输出正文与分隔线 ---- */
{
    const svg = makeReq("", "", "469,140,162,117");
    assert.equal(dividerY(svg), null);
    assert.equal(reqRows(svg).length, 0);
    ok("反向 空字段：无分隔线无正文");
}

// Real 067 regression: wrapping a long title must preserve both source body fields.
{
    const bounds = "252,105,162,84";
    const name = "Detect and Monitor Forest Fires in US and Canada";
    const svg = makeReq("5.1", "The mission is", bounds, { mdSemanticId: "req1" }, name);
    const rows = reqRows(svg);
    assert.equal(rows.map(r=>r.text).join(" "), 'Id = "5.1" Text = "The mission is"');
    assertInside(svg, rows, bounds, rows[0].fs);
    assert.ok(rows[0].fs >= 5);
    const title = [...svg.matchAll(/<text\b[^>]*font-weight="bold"[^>]*>([^<]*)<\/text>/g)];
    assert.equal(title.map(m=>unesc(m[1])).join(" "), name);
    ok("真实长标题：标题、Id 和 Text 同框完整保留");
}
console.log(`requirement-body-layout-test: ${n} 项全部通过`);
