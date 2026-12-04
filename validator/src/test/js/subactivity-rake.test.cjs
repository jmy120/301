const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../../main/resources/static/js');
let app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
app = app.slice(0, app.lastIndexOf('if (document.readyState === "loading")')) +
    'globalThis.probe={shapeSvg,setModel:model=>{currentModel=model;}};})();';
const stub = () => ({ style: {}, dataset: {}, children: [], classList: { add() {}, remove() {}, contains() { return false; } },
    addEventListener() {}, insertAdjacentHTML() {}, querySelector() { return null; }, querySelectorAll() { return []; }, setAttribute() {} });
const storage = { getItem() { return null; }, setItem() {} };
const context = { console, document: { body: stub(), documentElement: stub(), getElementById() { return null; },
    addEventListener() {}, querySelector() { return null; }, querySelectorAll() { return []; }, createElement: stub },
    localStorage: storage, sessionStorage: storage, navigator: { language: 'zh-CN' }, location: { pathname: '/index.html' },
    setTimeout, clearTimeout, setInterval, clearInterval };
context.window = context; context.globalThis = context; vm.createContext(context);
for (const file of ['common.js', 'diagram-layout.js']) vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), context);
vm.runInContext(app, context);
const P = context.probe;
const called = { id: 'behavior', metaClass: 'uml:Activity', name: 'Arbitrary Behavior' };
const action = { id: 'call', metaClass: 'uml:CallBehaviorAction', attributes: { behavior: 'behavior' } };
const view = { id: 'call-view', diagramId: 'parent', modelElementId: 'call', kind: 'Action',
    bounds: '112,133,100,36', style: { mdActionName: ': Arbitrary Behavior' } };
function model(elements = [action, called], diagrams = [{ id: 'child', ownerId: 'behavior' }]) {
    return { elements, diagrams, relations: [], views: [view] };
}
test('called Activity with its own diagram draws the native four-rectangle rake inside the source box', () => {
    const input = model(), before = JSON.stringify(input); P.setModel(input);
    const svg = P.shapeSvg(view);
    assert.match(svg, /data-subactivity-rake="true" transform="translate\(194,151\)" fill="#4d4d4d"/);
    assert.match(svg, /<rect x="5" y="0" width="2" height="12"\/>/);
    assert.match(svg, /<rect x="1" y="5" width="10" height="2"\/>/);
    assert.match(svg, /<rect x="1" y="5" width="2" height="7"\/>/);
    assert.match(svg, /<rect x="9" y="5" width="2" height="7"\/>/);
    assert.equal(JSON.stringify(input), before);
});
test('diagram ownership must match the called Activity, not the action, a same-name owner, or another behavior', () => {
    for (const ownerId of ['call', 'different-behavior', null]) {
        P.setModel(model([action, called], [{ id: 'child', name: called.name, ownerId }]));
        assert.doesNotMatch(P.shapeSvg(view), /data-subactivity-rake/);
    }
    P.setModel(model([action, called], []));
    assert.doesNotMatch(P.shapeSvg(view), /data-subactivity-rake/);
});
test('unresolved behavior, non-Activity calls, and ordinary actions never gain a rake', () => {
    const cases = [
        [action],
        [{ ...action, attributes: {} }, called],
        [action, { ...called, metaClass: 'uml:StateMachine' }],
        [{ ...action, metaClass: 'uml:OpaqueAction' }, called]
    ];
    for (const elements of cases) {
        P.setModel(model(elements)); assert.doesNotMatch(P.shapeSvg(view), /data-subactivity-rake/);
    }
});
test('rake does not depend on action text wrapping or stereotype display', () => {
    const hidden = { ...view, style: { mdActionName: '', mdSourceStereotypes: '[]',
        mdDisplayProperties: '{"WRAP_WORDS":"false","STEREOTYPE_DISPLAY_MODE":"DO_NOT_DISPLAY_STEREOTYPES"}' } };
    P.setModel(model());
    assert.match(P.shapeSvg(hidden), /data-subactivity-rake="true"/);
});
