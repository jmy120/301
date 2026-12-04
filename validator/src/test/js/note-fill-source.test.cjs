/* 源显式 FILL_COLOR 的读取与原生渐变端点回归。
 * 原生 SVG 取证：带 FILL_COLOR 的 Note/Comment（含 -65536.0 / -65536）两端同色（纯红），
 * 无显式色的默认 Note 仍是 #FFF0B4→white 的真实渐变。产品不得把显式色当默认色画。 */
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '../../..');
const JS = path.join(ROOT, 'src/main/resources/static/js');
let src = fs.readFileSync(path.join(JS, 'app.js'), 'utf8');
const boundary = src.lastIndexOf('if (document.readyState === "loading")');
assert.ok(boundary > 0, 'app.js 初始化边界未找到');
src = src.slice(0, boundary) +
    '\nglobalThis.fillProbe = { mdSourceColor, mdGradientEnd, buildDiagramSvg, setModel: m => { currentModel = m; } };\n})();';

const stub = () => ({
    style: {}, dataset: {}, children: [], value: '', innerHTML: '', textContent: '',
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    addEventListener() {}, appendChild() {}, removeChild() {}, setAttribute() {},
    insertAdjacentHTML() {}, querySelector() { return null; }, querySelectorAll() { return []; },
    getBoundingClientRect() { return { x: 0, y: 0, width: 0, height: 0, top: 0, left: 0 }; }
});
const storage = { getItem() { return null; }, setItem() {}, removeItem() {} };
const ctx = {
    console, process, document: {
        readyState: 'complete', body: stub(), documentElement: stub(),
        createElement: stub, createElementNS: stub, getElementById() { return null; },
        querySelector() { return null; }, querySelectorAll() { return []; }, addEventListener() {}
    },
    localStorage: storage, sessionStorage: storage,
    navigator: { userAgent: 'node', language: 'zh-CN' },
    location: { pathname: '/index.html', hash: '', href: '' },
    performance: { now: () => Date.now() },
    crypto: { randomUUID: () => 'note-fill-probe' },
    setTimeout() { return 0; }, clearTimeout() {}, setInterval() { return 0; }, clearInterval() {},
    requestAnimationFrame() { return 0; }, cancelAnimationFrame() {},
    matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }),
    fetch() { throw new Error('offline proof must not fetch'); }
};
ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx; ctx.document.defaultView = ctx;
vm.createContext(ctx);
for (const file of ['common.js', 'diagram-layout.js'])
    vm.runInContext(fs.readFileSync(path.join(JS, file), 'utf8'), ctx, { filename: file, timeout: 15000 });
vm.runInContext(src, ctx, { filename: 'app.js', timeout: 15000 });
const P = ctx.fillProbe;

test('source color accepts both Java int forms with and without .0', () => {
    assert.equal(P.mdSourceColor('-65536'), '#ff0000');
    assert.equal(P.mdSourceColor('-65536.0'), '#ff0000', 'source serializes ColorProperty as -65536.0 in some diagrams');
    assert.equal(P.mdSourceColor('-52429.0'), '#ff3333');
    assert.equal(P.mdSourceColor('#FFF0B4'), '#FFF0B4');
    assert.equal(P.mdSourceColor('-3916'), '#fff0b4');
    assert.equal(P.mdSourceColor('not-a-color'), null);
    assert.equal(P.mdSourceColor('1.5'), null, 'fractional values other than .0 are not Java ints');
});

test('gradient end follows native brighter channel rule, including solid red', () => {
    const cases = [
        ['#ff0000', '#ff0000'],  // 源显式红 Note：原生两端都是 red
        ['#ff3333', '#ff4848'],  // -52429 显式浅红
        ['#fff0b4', '#ffffff'],  // 默认 Note：原生真渐变
        ['#ffcc99', '#ffffda'],
        ['#ddcd9e', '#ffffe1'],
        ['#feebe8', '#ffffff'],
        ['#f4f4f4', '#ffffff'],
        ['#d4ddff', '#ffffff'],
        ['#9acd9e', '#dcffe1'],
        ['#99ccff', '#daffff']
    ];
    for (const [from, to] of cases)
        assert.equal(P.mdGradientEnd(from), to, `${from} 原生第二色`);
});

/* 真实模型链路：末次真实导入的 final-11-live-response.json 仍含全部源 mdDisplayProperties。
 * 证据文件不在交付包里，缺失时跳过，不影响纯单元测试。 */
const MODEL = path.join(ROOT, '../_work/spacecraft-20261202/full-08/final-11-live-response.json');
const TARGETS = {
    '100': { id: '_18_0_1_ae502ce_1416088090811_459576_47713', redNotes: 1, defaultNotes: 0 },
    '154': { id: '_18_0_1_1a82048c_1413206455258_491850_43455', redNotes: 3, defaultNotes: 0 },
    '159': { id: '_18_0_1_1a82048c_1413206685932_301985_43488', redNotes: 1, defaultNotes: 0 },
    '163': { id: '_18_0_1_ae502ce_1416771600576_748828_48836', redNotes: 2, defaultNotes: 0 },
    '168': { id: '_18_0_1_ae502ce_1418675440884_730245_44613', redNotes: 1, defaultNotes: 0 },
    '173': { id: '_18_0_1_ae502ce_1414610984929_443036_44617', redNotes: 2, defaultNotes: 1 }
};

function render(model, diagramId) {
    const diagram = model.diagrams.find(d => String(d.id) === String(diagramId));
    assert.ok(diagram, `diagram ${diagramId} missing`);
    P.setModel(model);
    ctx.proofDiagram = diagram;
    return vm.runInContext('fillProbe.buildDiagramSvg(proofDiagram)', ctx, { timeout: 20000 });
}

function gradientStops(svg, id) {
    const m = new RegExp('<linearGradient id="' + id + '"[^>]*>([\\s\\S]*?)</linearGradient>').exec(svg);
    assert.ok(m, `gradient ${id} not found`);
    return [...m[1].matchAll(/stop-color="([^"]+)"/g)].map(x => x[1].toLowerCase());
}

test('real model: explicit FILL_COLOR notes render solid red, default note keeps its native gradient', { skip: !fs.existsSync(MODEL) }, () => {
    const response = JSON.parse(fs.readFileSync(MODEL, 'utf8'));
    const model = response.data || response;
    for (const [num, spec] of Object.entries(TARGETS)) {
        const svg = render(model, spec.id);
        const red = (svg.match(/url\(#mdgsff0000\)/g) || []).length;
        const yellow = (svg.match(/url\(#mdgFFF0B4\)/g) || []).length;
        assert.equal(red > 0, spec.redNotes > 0, `${num}: 源显式红 Note 应取独立 id mdgsff0000（实际红 ${red} / 浅黄 ${yellow}）`);
        assert.equal(yellow > 0, spec.defaultNotes > 0, `${num}: 默认 Note 应保留浅黄渐变的原生反例`);
        assert.deepEqual(gradientStops(svg, 'mdgsff0000'), ['#ff0000', '#ff0000'], `${num}: 红注记原生两端同色`);
        if (spec.defaultNotes) assert.deepEqual(gradientStops(svg, 'mdgFFF0B4'), ['#fff0b4', '#ffffff'], `${num}: 默认 Note 原生确为渐变`);
        // 源声明红色的多边形不得仍落回默认浅黄；逐视图按源 bounds 绑定而非按名字。
        const frame = model.views.find(v => v.diagramId === spec.id && v.kind === 'DiagramFrame');
        const notes = JSON.parse(frame.style.mdSourceNotes || '[]');
        for (const note of notes) {
            let props = {};
            try { props = JSON.parse(note.style?.mdDisplayProperties || '{}'); } catch (_) {}
            if (P.mdSourceColor(props.FILL_COLOR) !== '#ff0000') continue;
            const g = new RegExp('<g[^>]*data-vid="' + note.id + '"[^>]*>([\\s\\S]*?)</g>').exec(svg);
            assert.ok(g && /<polygon[^>]*fill="url\(#mdgsff0000\)"/.test(g[1]), `${num}: 源红色 Note ${note.id} 未画成纯红`);
        }
    }
});

/* ---- 合成模型正反例：不依赖真实模型文件，精确复现显式色与默认色同值同大小写的冲突。 ---- */
function syntheticModel(notes, extraViews = []) {
    const frame = {
        id: 'syn-frame', diagramId: 'syn-diagram', kind: 'DiagramFrame', modelElementId: 'syn-diagram',
        bounds: '0, 0, 320, 260', style: { mdSourceNotes: JSON.stringify(notes) }
    };
    const diagram = {
        id: 'syn-diagram', metaClass: 'uml:Diagram', type: 'SysML Activity Diagram', name: 'Synthetic',
        viewIds: ['syn-frame', ...extraViews.map(v => v.id)], childrenIds: [], stereotypes: []
    };
    return { diagrams: [diagram], views: [frame, ...extraViews], elements: [], relations: [] };
}
function synNote(id, props, bounds) {
    return { id, kind: 'Note', bounds: bounds || '10, 10, 80, 60',
        style: { mdDisplayProperties: JSON.stringify(props || {}) } };
}

test('synthetic: explicit red note solid, default note keeps native gradient', () => {
    const model = syntheticModel([
        synNote('src-red', { FILL_COLOR: '-65536' }, '10, 10, 80, 60'),
        synNote('def-yellow', {}, '110, 10, 80, 60')
    ]);
    const svg = render(model, 'syn-diagram');
    assert.deepEqual(gradientStops(svg, 'mdgsff0000'), ['#ff0000', '#ff0000'], '正例：源显式红是纯色');
    assert.deepEqual(gradientStops(svg, 'mdgFFF0B4'), ['#fff0b4', '#ffffff'], '反例：默认 Note 仍是原生渐变');
    assert.ok(/<g[^>]*data-vid="src-red"[^>]*>[\s\S]*?fill="url\(#mdgsff0000\)"/.test(svg), '显式红取 mdgs… id');
    assert.ok(/<g[^>]*data-vid="def-yellow"[^>]*>[\s\S]*?fill="url\(#mdgFFF0B4\)"/.test(svg), '默认黄取 mdg… id');
});

test('synthetic collision: identical fill string and case still produce independent gradients', () => {
    // #E1E1C3 是 OpaqueAction 默认填色（走 mdMix(0.95) → #fefefc）；源显式用同一字符串
    // #E1E1C3 时按原生提亮 → #ffffff。旧实现按 fill 字符串全图共享，会让默认 Action 被污染成 #ffffff。
    const action = { id: 'syn-action', diagramId: 'syn-diagram', kind: 'Action',
        modelElementId: 'syn-action-el', bounds: '10, 110, 80, 40' };
    const model = syntheticModel([synNote('src-e1', { FILL_COLOR: '#E1E1C3' }, '110, 100, 80, 60')], [action]);
    model.elements = [{ id: 'syn-action-el', metaClass: 'uml:OpaqueAction', name: 'A' }];
    const svg = render(model, 'syn-diagram');
    assert.deepEqual(gradientStops(svg, 'mdgE1E1C3'), ['#e1e1c3', '#fefefc'], '默认色保持 mdMix 第二色，未被显式色污染');
    assert.deepEqual(gradientStops(svg, 'mdgsE1E1C3'), ['#e1e1c3', '#ffffff'], '源显式同色按原生提亮');
    assert.ok(/<rect[^>]*fill="url\(#mdgE1E1C3\)"/.test(svg), '默认 Action 仍引用 mdg…');
    assert.ok(/<g[^>]*data-vid="src-e1"[^>]*>[\s\S]*?fill="url\(#mdgsE1E1C3\)"/.test(svg), '显式 Note 引用 mdgs…');
});

test('mdGradientEnd limitation: no native evidence for black / 1-2 channel brighter special cases', () => {
    // java.awt.Color.brighter() 另有纯黑→(3,3,3) 和通道 1/2 先抬到 3 两支；
    // 188 张原生 SVG 的 2696 个渐变中无黑色或 1/2 通道首色，故本实现不含这两支（不扩规则）。
    assert.equal(P.mdGradientEnd('#000000'), '#000000', '黑色保持原样：未获原生证据，不套 brighter 特例');
    assert.equal(P.mdGradientEnd('#010000'), '#010000', '通道 1 保持原样：不扩规则');
    assert.equal(P.mdGradientEnd('#020202'), '#020202', '通道 2 保持原样：不扩规则');
});
