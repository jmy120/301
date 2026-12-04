const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../../main/resources/static/js');
let source = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const boundary = source.lastIndexOf('if (document.readyState === "loading")');
assert.ok(boundary > 0);
source = source.slice(0, boundary) + `
globalThis.navigation = { diagramLinkAttrs, shapeSvg, nestedShapeSvg, buildDiagramSvg, initViewer, isHiddenClassifierAttributeView,
    viewer, setModel: m => { currentModel = m; }, setShown: id => { shownDiagramId = id; } };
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
    getElementById() { return null; },
    addEventListener() {}, createElement: stub, createElementNS: stub, querySelectorAll() { return []; },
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
vm.runInContext(source, ctx);
const nav = ctx.navigation;
const model = { elements: [{ id: 'block', metaClass: 'uml:Class', name: '目标' }], relations: [],
    diagrams: [{ id: 'index', name: '目录', metaClass: 'uml:Diagram' },
        { id: 'target', name: '目标', metaClass: 'uml:Diagram' },
        { id: 'same-name', name: '目标', metaClass: 'uml:Diagram' }],
    views: [{ id: 'note', diagramId: 'index', modelElementId: 'target', kind: 'Note', bounds: '10,10,80,40' },
        { id: 'thumbnail', diagramId: 'index', modelElementId: 'target', kind: 'DiagramShape', bounds: '110,10,160,120',
            style: {mdDisplayProperties:'{"SHOW_DIAGRAM_OVERVIEW_CONTENT":"true"}'} },
        { id: 'target-node', diagramId: 'target', modelElementId: 'block', kind: 'Class', bounds: '10,10,80,40' }] };
nav.setModel(model);
for (const view of model.views.slice(0, 2)) assert.match(nav.diagramLinkAttrs(view), /data-diagram-id="target"/);
assert.match(nav.shapeSvg(model.views[0], null), /data-diagram-id="target"/);
const svg = nav.buildDiagramSvg(model.diagrams[0]);
assert.equal((svg.match(/data-diagram-id="target"/g) || []).length, 2);
assert.match(svg, /pointer-events="none" clip-path=/, '缩略图内部应由外框接收点击');
for (const view of [
    { ...model.views[0], modelElementId: 'block' },
    { ...model.views[0], modelElementId: 'missing' },
    { ...model.views[0], modelElementId: 'index' },
    { ...model.views[0], kind: 'DiagramFrame' },
    { ...model.views[0], presentationKind: 'diagram-structure' }
]) assert.equal(nav.diagramLinkAttrs(view), '');

nav.initViewer();
nav.setShown('index');
const stage = nodes.get('#viewer-stage');
const event = (id, x = 20, y = 20, button = 0) => ({ button, clientX: x, clientY: y,
    target: { closest: () => id ? { getAttribute: () => id } : null } });
const click = (id, start = 20, end = 20, button = 0) => {
    stage.handlers.mousedown(event(id, start, 20, button));
    events.mouseup(event(id, end));
    stage.handlers.click(event(id, end, 20, button));
};
nav.viewer.hl = { kind: 'element', id: 'block' };
click('target');
assert.equal(ctx.selections.length, 1);
assert.equal(ctx.selections[0].id, 'target', '同名图必须按 ID 跳转');
assert.equal(ctx.selections[0].kind, 'diagram');
assert.equal(nav.viewer.hl, null);
click('missing'); click(null); click('target', 20, 35); click('target', 20, 20, 2);
nav.setShown('target'); click('target');
assert.equal(ctx.selections.length, 1, '无效目标、自引用、普通图形、右键、拖动不能跳图');
nav.setShown('index');
stage.handlers.mousedown(event('target'));
events.mousemove(event('target', 40));
events.mousemove(event('target', 20));
events.mouseup(event('target'));
stage.handlers.click(event('target'));
assert.equal(ctx.selections.length, 1, '拖动后回到原位也不能跳图');
stage.handlers.dblclick(event('target'));
assert.equal(ctx.resets, 0);
stage.handlers.dblclick(event(null));
assert.equal(ctx.resets, 1);

const hiddenCompartmentChild = { id: 'hidden-row', kind: 'Attribute',
    sourceXPath: '/xmi:XMI/xmi:Extension/filePart/mdOwnedViews/mdElement/COMPARTMENT_ID_VALUES_compartmentChildren/mdElement' };
assert.equal(nav.isHiddenClassifierAttributeView(hiddenCompartmentChild), true);
assert.equal(nav.isHiddenClassifierAttributeView({ ...hiddenCompartmentChild, kind: 'Class',
    sourceXPath: '/xmi:XMI/xmi:Extension/filePart/mdOwnedViews/mdElement' }), false);
console.log('diagram-navigation: 图引用渲染、同名图 ID 跳转、拖动防误触、无效引用及双击回归通过');

// 可选真实模型输入；默认测试不依赖用户机器上的模型路径。
if (process.argv[2]) {
    const real = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
    nav.setModel(real);
    const diagrams = new Set(real.diagrams.map(d => String(d.id)));
    const references = real.views.filter(v => v.presentationKind === 'graphic' &&
        !/DiagramFrame/.test(v.kind) && diagrams.has(String(v.modelElementId)) && v.modelElementId !== v.diagramId);
    for (const v of references) {
        assert.ok(nav.diagramLinkAttrs(v).includes(v.modelElementId));
        nav.setShown(v.diagramId);
        click(v.modelElementId);
        assert.equal(ctx.selections[ctx.selections.length - 1].id, v.modelElementId);
    }
    const compartmentViews = real.views.filter(nav.isHiddenClassifierAttributeView);
    for (const v of compartmentViews) {
        const d = real.diagrams.find(d => d.id === v.diagramId);
        const rendered = nav.buildDiagramSvg(d);
        assert.ok(!rendered.includes(`data-vid="${v.id}"`), `compartment proxy ${v.id} must not render as an independent shape`);
    }
    console.log(`真实模型：${references.length} 个跨图引用的目标解析和点击处理通过`);
    console.log(`真实模型：${compartmentViews.length} 个分类器内部属性代理视图均未重复渲染`);
}
