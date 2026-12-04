const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const root = path.resolve(__dirname, '../../main/resources/static/js');
let app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const boundary = app.lastIndexOf('if (document.readyState === "loading")');
assert.ok(boundary > 0);
app = app.slice(0, boundary) + 'globalThis.profile = { shapeSvg, setModel: m => { currentModel = m; } }; })();';
const stub = () => ({ classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    addEventListener() {}, removeEventListener() {}, insertAdjacentHTML() {}, querySelector() { return null; },
    querySelectorAll() { return []; }, setAttribute() {} });
const storage = { getItem() { return null; }, setItem() {} };
const context = { console, document: { body: stub(), documentElement: stub(), getElementById() { return null; },
    addEventListener() {}, querySelector() { return null; }, querySelectorAll() { return []; }, createElement: stub },
    localStorage: storage, sessionStorage: storage, navigator: { language: 'zh-CN' }, location: { pathname: '/index.html' },
    setTimeout, clearTimeout, setInterval, clearInterval };
context.window = context;
context.globalThis = context;
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root, 'common.js'), 'utf8'), context);
vm.runInContext(fs.readFileSync(path.join(root, 'diagram-layout.js'), 'utf8'), context);
vm.runInContext(app, context);

test('Use Case Actor with source TEXT_AND_ICON uses a framed actor icon so associations meet its border', () => {
    context.profile.setModel({ elements: [{ id: 'actor', metaClass: 'uml:Actor', name: 'Operator', stereotypes: [], attributes: {} }],
        relations: [], diagrams: [], views: [] });
    const svg = context.profile.shapeSvg({ id: 'actor-view', kind: 'Actor', modelElementId: 'actor', bounds: '37,59,71,45',
        style: { mdDisplayProperties: JSON.stringify({ FILL_COLOR: '-1', USE_FILL_COLOR: 'true', PEN_COLOR: '-16777216',
            STEREOTYPES_DISPLAY_MODE: 'STEREOTYPE_DISPLAY_MODE_TEXT_AND_ICON' }) } });
    assert.match(svg, /<rect x="37" y="59" width="71" height="45"/);
    assert.match(svg, />Operator<\/text>/);
    assert.match(svg, /text-anchor="start"/);
    assert.match(svg, /cx="95"/);
    assert.doesNotMatch(svg, /cx="72\.5" cy="/);
});

test('Actor without an explicit source icon notation keeps the existing stick-figure fallback', () => {
    context.profile.setModel({ elements: [{ id: 'actor', metaClass: 'uml:Actor', name: 'Operator', stereotypes: [], attributes: {} }],
        relations: [], diagrams: [], views: [] });
    const svg = context.profile.shapeSvg({ id: 'actor-view', kind: 'Actor', modelElementId: 'actor', bounds: '37,59,71,45', style: {} });
    assert.doesNotMatch(svg, /<rect x="37" y="59" width="71" height="45"/);
    assert.match(svg, /cy="66\.049"/);
    assert.match(svg, />Operator<\/text>/);
});
