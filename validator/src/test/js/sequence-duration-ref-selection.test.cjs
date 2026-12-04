// 顺序图 DurationConstraint 双端开放箭头与 InteractionUse(ref) 命中/选择定向测试。
// 只用合成视图证明通用机制，再用真实模型证明源到显示链路；不按图名/视图 ID 特判。
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../../main/resources/static/js');
let source = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const boundary = source.lastIndexOf('if (document.readyState === "loading")');
assert.ok(boundary > 0);
source = source.slice(0, boundary) + `
globalThis.probe = { shapeSvg, buildDiagramSvg, edgeLineSvg, edgeOf, edgePoints, initViewer, viewer,
  setModel: m => { currentModel = m; }, setShown: id => { shownDiagramId = id; } };
selectTreeItem = (kind, id) => globalThis.selections.push({kind, id});
resetViewer = () => { globalThis.resets++; };
})();`;
const stub = () => ({
    handlers: {}, classList: { add() {}, remove() {}, contains() { return false; }, toggle() {} },
    style: {removeProperty() {},setProperty() {}}, dataset: {}, children: [], value: '', innerHTML: '', textContent: '',
    focus() { document.activeElement=this; }, contains(node) { return node===this; },
    addEventListener(type, fn) { this.handlers[type] = fn; },
    querySelector() { return null; }, querySelectorAll() { return []; },
    setAttribute() {}, appendChild() {}, insertAdjacentHTML() {}, getBoundingClientRect() { return { width: 100, height: 100 }; }
});
const nodes = new Map();
const document = { readyState: 'complete', body: stub(), documentElement: stub(),
    getElementById() { return null; }, addEventListener() {}, createElement: stub, createElementNS: stub,
    querySelectorAll() { return []; },
    querySelector(key) { if (!nodes.has(key)) nodes.set(key, stub()); return nodes.get(key); } };
const storage = { getItem() { return null; }, setItem() {}, removeItem() {} };
const events = {};
const ctx = { console, document, localStorage: storage, sessionStorage: storage,
    setTimeout, clearTimeout, setInterval, clearInterval, performance,
    requestAnimationFrame() { return 0; }, cancelAnimationFrame() {},
    addEventListener(type, fn) { events[type] = fn; }, selections: [], resets: 0,
    navigator: { language: 'zh-CN', userAgent: 'node' }, location: { pathname: '/index.html', hash: '' },
    matchMedia: () => ({ matches: false, addEventListener() {} }) };
ctx.window = ctx; ctx.globalThis = ctx; ctx.self = ctx;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'common.js'), 'utf8'), ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'diagram-layout.js'), 'utf8'), ctx);
vm.runInContext(source, ctx);
const P = ctx.probe;

const arrows = svg => (svg.match(/data-duration-arrow="true"/g) || []).length;
const targetFor = attrs => {
    const group = { getAttribute: name => Object.prototype.hasOwnProperty.call(attrs, name) ? attrs[name] : null };
    return { closest: sel => {
        if (/data-interaction-use/.test(sel)) return attrs['data-interaction-use'] === 'true' ? group : null;
        if (/data-eid/.test(sel)) return group;
        if (/data-diagram-id/.test(sel)) return attrs['data-diagram-id'] ? group : null;
        if (/diagram-edit-handles/.test(sel)) return null;
        return null;
    }};
};
const click = (stage, target, button = 0) => {
    const ev = { button, clientX: 20, clientY: 20, target };
    stage.handlers.mousedown(ev);
    events.mouseup(ev);
    stage.handlers.click(ev);
};

test('DurationConstraint draws two open V arrows on the saved vertical segment', () => {
    P.setModel({ elements: [], relations: [], diagrams: [], views: [] });
    const fourPoint = { id: 'dc', kind: 'DurationConstraint',
        bounds: '392, 352; 348, 352; 348, 249; 392, 249; ',
        style: { mdSourceLabels: '[{"nameVisible":"true","kind":"TextBox","text":"{tmin..tmax}","bounds":"287,283,57,12"}]' } };
    let svg = P.edgeLineSvg(P.edgeOf(fourPoint, new Map()));
    assert.equal(arrows(svg), 2, '四点尺寸线两端各一个箭头');
    assert.match(svg, /M344,256L348,249L352,256/, '上端开放 V 指向保存的竖线顶点');
    assert.match(svg, /M352,345L348,352L344,345/, '下端开放 V 指向保存的竖线顶点');
    assert.match(svg, /M392,249L348,249L348,352L392,352/, '原折线几何不变');

    const twoPoint = { id: 'dc2', kind: 'DurationConstraint', bounds: '29, 326; 29, 224; ' };
    svg = P.edgeLineSvg(P.edgeOf(twoPoint, new Map()));
    assert.equal(arrows(svg), 2);
    assert.match(svg, /M25,231L29,224L33,231/);
    assert.match(svg, /M33,319L29,326L25,319/);

    const horizontal = { id: 'h', kind: 'DurationConstraint', bounds: '10,20; 90,20; ' };
    assert.equal(arrows(P.edgeLineSvg(P.edgeOf(horizontal, new Map()))), 0, '无竖直线段不画箭头');
    const normal = { id: 'm', kind: 'SeqMessage', bounds: '29, 326; 29, 224; ' };
    assert.equal(arrows(P.edgeLineSvg(P.edgeOf(normal, new Map()))), 0, '非 DurationConstraint 不加箭头');
});

test('real model: all eight DurationConstraint views have both arrows', {skip: !fs.existsSync(path.resolve(__dirname, '../../../../_work/spacecraft-20261202/full-08/final-16-ui-live-response.json')) && 'optional external model fixture is not available'}, () => {
    const real = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../../../_work/spacecraft-20261202/full-08/final-16-ui-live-response.json'), 'utf8')).data;
    P.setModel(real);
    const targets = ['_18_1_ae502ce_1424646558227_378011_60717', '_18_0_1_ae502ce_1419700353764_986331_45121',
        '_18_0_1_ae502ce_1414083152677_618259_46327', '_18_0_1_ae502ce_1419602503580_835830_45012'];
    const durViews = real.views.filter(v => String(v.kind) === 'DurationConstraint' && targets.includes(String(v.diagramId)));
    assert.equal(durViews.length, 8, '按 metaClass × view kind 盘点的 8 个时长视图');
    for (const did of targets) {
        const diagram = real.diagrams.find(d => String(d.id) === did);
        const svg = P.buildDiagramSvg(diagram);
        for (const v of durViews.filter(v => String(v.diagramId) === did)) {
            const start = svg.indexOf('data-vid="' + v.id + '"');
            assert.ok(start >= 0, `view ${v.id} 必须渲染`);
            const end = svg.indexOf('</g>', start);
            const group = svg.slice(start, end);
            assert.equal(arrows(group), 2, `view ${v.id} 必须两端各一个开放箭头`);
        }
    }
});

test('InteractionUse hit area covers the whole ref and keeps the real element id', () => {
    const model = { elements: [{ id: 'iu', metaClass: 'uml:InteractionUse', name: 'On-Orbit & Data Distribution Events',
            attributes: { refersTo: 'ref-diagram' } },
            { id: 'ref-diagram', metaClass: 'uml:Interaction', name: 'On-Orbit & Data Distribution Events' }], relations: [],
        diagrams: [{ id: 'index', name: 'Mission Events' }, { id: 'target', name: 'On-Orbit & Data Distribution Events' }],
        views: [] };
    P.setModel(model);
    const ref = { id: 'iuv', diagramId: 'index', kind: 'InteractionUse', modelElementId: 'iu',
        bounds: '350, 518, 252, 49',
        style: { mdHyperlinkDiagramId: 'target' } };
    const svg = P.shapeSvg(ref);
    assert.match(svg, /data-interaction-use="true"/);
    assert.match(svg, /data-interaction-use-hit="true" x="350" y="518" width="252" height="49"[^>]*pointer-events="all"/);
    assert.match(svg, /data-eid="iu" data-vid="iuv"/);
    assert.match(svg, /data-diagram-id="target"/, '既有跳转目标仍在');
    assert.doesNotMatch(P.shapeSvg({ ...ref, kind: 'CombinedFragment' }), /data-interaction-use/);
    // ref 名称仍由 Refers To 精确引用解析，不被特判字符串代替。
    assert.match(svg, /On-Orbit &amp; Data Distribution Events/);
});

test('single click selects the ref, double click keeps the jump, other links unchanged', () => {
    const model = { elements: [{ id: 'iu', metaClass: 'uml:InteractionUse', attributes: { refersTo: 'target' } }], relations: [],
        diagrams: [{ id: 'index' }, { id: 'target' }],
        views: [{ id: 'iuv', diagramId: 'index', kind: 'InteractionUse', modelElementId: 'iu', bounds: '10,10,80,40',
            style: { mdHyperlinkDiagramId: 'target' } },
            { id: 'nv', diagramId: 'index', kind: 'Note', modelElementId: 'target', bounds: '110,10,80,40' }] };
    P.setModel(model);
    P.initViewer();
    P.setShown('index');
    const stage = nodes.get('#viewer-stage');
    ctx.selections.length = 0;
    const refAttrs = { 'data-interaction-use': 'true', 'data-eid': 'iu', 'data-vid': 'iuv',
        'data-diagram-id': 'target', 'data-kind': 'element' };
    click(stage, targetFor(refAttrs));
    assert.equal(ctx.selections.length, 0, '单击 ref 不跳图');
    assert.equal(P.viewer.hl && P.viewer.hl.id, 'iu', '选中真实 InteractionUse');
    assert.equal(P.viewer.hl && P.viewer.hl.viewId, 'iuv');

    stage.handlers.dblclick({ clientX: 20, clientY: 20, target: targetFor(refAttrs) });
    assert.equal(ctx.selections.length, 1, '双击 ref 仍跳到 Refers To 目标图');
    assert.equal(ctx.selections[0].kind, 'diagram');
    assert.equal(ctx.selections[0].id, 'target');

    // 非 ref 的图引用单击仍按既有规则跳转。
    click(stage, targetFor({ 'data-eid': 'target', 'data-vid': 'nv', 'data-diagram-id': 'target' }));
    assert.equal(ctx.selections.length, 2);
    assert.equal(ctx.selections[1].id, 'target');
});
