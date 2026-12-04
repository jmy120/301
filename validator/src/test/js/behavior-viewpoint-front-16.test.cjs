const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// 渲染16前端集成：分类器 classifierBehavior 源门控 + Viewpoint tag 的 Actor 引用图标。
// 与 actor-viewpoint-notation.test.cjs 同一 VM 口径，只走 shapeSvg，不依赖服务 / 浏览器。
const root = path.resolve(__dirname, '../../main/resources/static/js');
let app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
app = app.slice(0, app.lastIndexOf('if (document.readyState === "loading")')) +
    'globalThis.probe={shapeSvg,setModel:m=>{currentModel=m;}};})();';
const stub = () => ({ style: {}, dataset: {}, children: [], classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    addEventListener() {}, removeEventListener() {}, insertAdjacentHTML() {}, querySelector() { return null; },
    querySelectorAll() { return []; }, setAttribute() {} });
const storage = { getItem() { return null; }, setItem() {} };
const context = { console, document: { body: stub(), documentElement: stub(), getElementById() { return null; },
    addEventListener() {}, querySelector() { return null; }, querySelectorAll() { return []; }, createElement: stub },
    localStorage: storage, sessionStorage: storage, navigator: { language: 'zh-CN' }, location: { pathname: '/index.html' },
    setTimeout, clearTimeout, setInterval, clearInterval };
context.window = context; context.globalThis = context;
vm.createContext(context);
for (const file of ['common.js', 'diagram-layout.js']) vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), context);
vm.runInContext(app, context);
const P = context.probe;

const textOf = svg => svg.replace(/<[^>]*>/g, '|').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const GLYPH = 'data-viewpoint-actor-glyph="true"';
const glyphOpen = svg => svg.match(/<g data-viewpoint-actor-glyph="true"[^>]*>/);
function render(elements, view) {
    P.setModel({ elements, relations: [], diagrams: [], views: [] });
    return P.shapeSvg(view);
}

/* ------------------------------------------------------------------ *
 * 1. classifier behavior：源元数据模型必须“声明了 SUPPRESS_BEHAVIORS”才画
 * ------------------------------------------------------------------ */
const behaviorElement = (id = 'cls', behaviorId = 'beh') => ({
    id, metaClass: 'uml:Class', name: 'Spacecraft', stereotypes: [], childrenIds: [],
    attributes: { classifierBehavior: behaviorId }
});
const behaviorView = (styleExtra = {}, withSourceMeta = true) => ({
    id: 'cls-v', diagramId: 'd', modelElementId: 'cls', kind: 'Class', bounds: '10,20,310,180',
    style: Object.assign({ mdDisplayProperties: '{}',
        mdOwnedBehavior: JSON.stringify([
            { id: 'beh', name: 'My Lifecycle', kind: 'statemachine' },
            { id: 'other', name: 'Other Behavior', kind: 'activity' }]) },
        withSourceMeta ? { mdSemanticId: 'cls' } : {}, styleExtra)
});

test('source metadata: declaring SUPPRESS_BEHAVIORS=false (empty value) keeps the behavior compartment', () => {
    const el = behaviorElement();
    const svg = render([el, { id: 'beh', metaClass: 'uml:StateMachine', name: 'Lifecycle' }],
        behaviorView({ mdDisplayProperties: JSON.stringify({ SUPPRESS_BEHAVIORS: 'false' }) }));
    assert.match(textOf(svg), /classifier behavior/);
    assert.match(textOf(svg), /«statemachine»My Lifecycle/);
    assert.doesNotMatch(textOf(svg), /Other Behavior/);
});

test('source metadata: undeclared SUPPRESS_BEHAVIORS hides the behavior compartment (real 019/020/091/092/149)', () => {
    const el = behaviorElement();
    for (const props of [{}, { SHOW_ATTRIBUTES_COMPARTMENT_NAME: 'false' }, { SUPPRESS_BEHAVIORS_STEREOTYPE: 'true' }]) {
        const svg = render([el, { id: 'beh', metaClass: 'uml:StateMachine', name: 'Lifecycle' }],
            behaviorView({ mdDisplayProperties: JSON.stringify(props) }));
        assert.doesNotMatch(textOf(svg), /classifier behavior/, JSON.stringify(props));
        assert.doesNotMatch(textOf(svg), /My Lifecycle/, JSON.stringify(props));
    }
});

test('source metadata: explicit SUPPRESS_BEHAVIORS=true also hides the behavior compartment', () => {
    const el = behaviorElement();
    const svg = render([el, { id: 'beh', metaClass: 'uml:StateMachine', name: 'Lifecycle' }],
        behaviorView({ mdDisplayProperties: JSON.stringify({ SUPPRESS_BEHAVIORS: 'true' }) }));
    assert.doesNotMatch(textOf(svg), /classifier behavior/);
    assert.doesNotMatch(textOf(svg), /My Lifecycle/);
});

test('source metadata: without a classifierBehavior match no behavior row is drawn even when the switch is declared', () => {
    const svg = render([behaviorElement('cls', 'missing'), { id: 'beh', metaClass: 'uml:StateMachine', name: 'Lifecycle' }],
        behaviorView({ mdDisplayProperties: JSON.stringify({ SUPPRESS_BEHAVIORS: 'false' }) }));
    assert.doesNotMatch(textOf(svg), /classifier behavior/);
    assert.doesNotMatch(textOf(svg), /My Lifecycle/);
});

test('legacy JSON without source metadata keeps the old hide-switch compatibility path', () => {
    const el = behaviorElement();
    const rows = [el, { id: 'beh', metaClass: 'uml:StateMachine', name: 'Lifecycle' }];
    const shown = render(rows, behaviorView({}, false));
    assert.match(textOf(shown), /classifier behavior/);
    assert.match(textOf(shown), /«statemachine»My Lifecycle/);
    const hidden = render(rows, behaviorView({ mdDisplayProperties: JSON.stringify({ SUPPRESS_BEHAVIORS: 'true' }) }, false));
    assert.doesNotMatch(textOf(hidden), /My Lifecycle/);
});

const BEHAVIOR_JSON = path.resolve(__dirname, '../../../../_work/spacecraft-20261202/full-08/final-11-live-response.json');
test('real model cross-check: only the 5 declared SUPPRESS_BEHAVIORS views show classifier behavior (24/24 rule)', {
    skip: !fs.existsSync(BEHAVIOR_JSON)
}, () => {
    const data = JSON.parse(fs.readFileSync(BEHAVIOR_JSON, 'utf8'));
    const model = data.data || data;
    const idx = new Map((model.elements || []).map(e => [String(e.id), e]));
    let declared = 0, undeclared = 0;
    for (const v of model.views || []) {
        let props = {}, owned = [];
        try { props = JSON.parse(v.style?.mdDisplayProperties || '{}'); } catch (_) { /* ignore */ }
        try { owned = JSON.parse(v.style?.mdOwnedBehavior || '[]'); } catch (_) { /* ignore */ }
        const el = idx.get(String(v.modelElementId));
        if (!el?.attributes?.classifierBehavior) continue;
        if (!owned.some(o => String(o.id) === String(el.attributes.classifierBehavior))) continue;
        const hasKey = Object.prototype.hasOwnProperty.call(props, 'SUPPRESS_BEHAVIORS');
        if (!hasKey && props.SUPPRESS_BEHAVIORS !== 'true') undeclared++; // legacy-only hide does not apply to source metadata
        if (!v.style?.mdSemanticId) continue;
        const svg = render([el], { id: v.id + '-probe', diagramId: v.diagramId, modelElementId: el.id,
            kind: v.kind, bounds: v.bounds, style: v.style });
        const text = textOf(svg);
        if (hasKey && props.SUPPRESS_BEHAVIORS !== 'true') {
            declared++;
            assert.match(text, /classifier behavior/, el.name + ' ' + v.id);
        } else {
            assert.doesNotMatch(text, /classifier behavior/, el.name + ' ' + v.id);
        }
    }
    assert.equal(declared, 5, 'the 5 positive classifierBehavior views');
    assert.equal(undeclared, 19, 'the 19 negative classifierBehavior views');
});

/* ------------------------------------------------------------------ *
 * 2. Viewpoint tag：只有 refOf(referenceId) 精确解析到 uml:Actor 才画小图标
 * ------------------------------------------------------------------ */
const actorTarget = id => ({ id, metaClass: 'uml:Actor', name: 'Development Contractor', stereotypes: ['Stakeholder'], childrenIds: [] });
const vpElement = (id = 'vp') => ({ id, metaClass: 'uml:Class', name: 'Development Contractor Viewpoint', stereotypes: ['Viewpoint'], childrenIds: [] });
const stakeholderTag = (value = 'Development Contractor', refId = 'actor-1') => ({
    propertyId: 'p', stereotype: 'Viewpoint', name: 'stakeholder', value, referenceId: refId
});
const vpView = (el, styleExtra = {}, bounds = '182,322,234,71') => ({
    id: el.id + '-view', diagramId: 'd', modelElementId: el.id, kind: 'Class', bounds,
    style: Object.assign({ mdSemanticId: el.id,
        mdSourceStereotypes: JSON.stringify(['Viewpoint']),
        mdElementTags: JSON.stringify([stakeholderTag()]),
        mdHiddenTagIds: '[]' }, styleExtra)
});

test('a single resolved uml:Actor referenceId draws the native-size glyph and keeps the whole tag text searchable', () => {
    const el = vpElement();
    const svg = render([el, actorTarget('actor-1')], vpView(el));
    assert.match(svg, new RegExp(GLYPH));
    const open = glyphOpen(svg);
    assert.ok(open && !/data-eid/.test(open[0]), 'the decorative glyph must not carry a semantic selection id');
    assert.ok(textOf(svg).includes('stakeholder = Development Contractor'));
    assert.match(svg, /<g data-kind="element" data-eid="vp"/);
    assert.doesNotMatch(svg, /data-eid="actor-1"/);
});

test('references to Comment, Enumeration/EnumerationLiteral, unresolved ids and multi-id lists never impersonate an Actor', () => {
    const el = vpElement();
    const nonActors = [
        { id: 'actor-1', metaClass: 'uml:Comment' },
        { id: 'actor-1', metaClass: 'uml:Enumeration' },
        { id: 'actor-1', metaClass: 'uml:EnumerationLiteral' }
    ];
    for (const target of nonActors) {
        const svg = render([el, target], vpView(el));
        assert.doesNotMatch(svg, new RegExp(GLYPH), target.metaClass);
        assert.ok(textOf(svg).includes('stakeholder = Development Contractor'), target.metaClass + ' keeps the tag text');
    }
    // Unresolved referenceId: no target in the model at all.
    assert.doesNotMatch(render([el], vpView(el)), new RegExp(GLYPH));
    // Multiple referenceIds (Java writes the list form) are preserved as data but never treated as a single Actor.
    const multi = vpView(el, { mdElementTags: JSON.stringify([
        { propertyId: 'p', stereotype: 'Viewpoint', name: 'stakeholder', value: 'Development Contractor',
            referenceIds: 'actor-1 actor-2' }
    ]) });
    const multiSvg = render([el, actorTarget('actor-1'), actorTarget('actor-2')], multi);
    assert.doesNotMatch(multiSvg, new RegExp(GLYPH));
    assert.ok(textOf(multiSvg).includes('stakeholder = Development Contractor'));
});

test('old cache without referenceId and hidden tags draw no glyph; show/hide switches hide both glyph and text', () => {
    const el = vpElement();
    const oldCache = vpView(el, { mdElementTags: JSON.stringify([
        { propertyId: 'p', stereotype: 'Viewpoint', name: 'stakeholder', value: 'Development Contractor' }
    ]) });
    assert.doesNotMatch(render([el, actorTarget('actor-1')], oldCache), new RegExp(GLYPH));
    const hiddenTag = vpView(el, { mdHiddenTagIds: '["p"]' });
    assert.doesNotMatch(render([el, actorTarget('actor-1')], hiddenTag), new RegExp(GLYPH));
    for (const props of [{ SHOW_TAGGED_VALUES: 'false' }, { TAGGED_VALUES_DISPLAY_MODE: 'DO_NOT_DISPLAY' }]) {
        const svg = render([el, actorTarget('actor-1')], vpView(el, { mdDisplayProperties: JSON.stringify(props) }));
        assert.doesNotMatch(svg, new RegExp(GLYPH));
        assert.doesNotMatch(textOf(svg), /stakeholder = Development Contractor/);
        assert.match(textOf(svg), /Development Contractor Viewpoint/, 'the classifier name must survive');
    }
});

test('mixed stereotypes keep unrelated tags in braces and only the Actor-referenced Viewpoint tag gets the glyph', () => {
    const el = vpElement('mixed');
    el.stereotypes.push('ReviewMetadata');
    const view = vpView(el, { mdElementTags: JSON.stringify([
        stakeholderTag('Team A', 'actor-1'),
        { propertyId: 'other', stereotype: 'ReviewMetadata', name: 'status', value: 'Ready' }
    ]) });
    const svg = render([el, actorTarget('actor-1')], view);
    assert.match(svg, new RegExp(GLYPH));
    assert.ok(textOf(svg).includes('stakeholder = Team A'));
    assert.match(textOf(svg), /\{status = Ready\}/);
    // Removing the Viewpoint tag removes the glyph, but the unrelated tag stays.
    const without = vpView(el, { mdElementTags: JSON.stringify([
        { propertyId: 'other', stereotype: 'ReviewMetadata', name: 'status', value: 'Ready' }
    ]) });
    assert.doesNotMatch(render([el, actorTarget('actor-1')], without), new RegExp(GLYPH));
});

test('rendering the glyph never mutates the semantic elements or the view', () => {
    const el = vpElement(), target = actorTarget('actor-1'), view = vpView(el);
    const before = JSON.stringify([el, target, view]);
    render([el, target], view);
    assert.equal(JSON.stringify([el, target, view]), before);
});

// 真实 111 五引用：数值、bounds、引用 id 逐条取自 final-11-live-response.json / _viewpoint-refid-after.json。
const REAL_FIVE = [
    { id: 'vp-dc', name: 'Development Contractor Viewpoint', value: 'Development Contractor', ref: '_18_0_1_ae502ce_1409005153699_379414_13825', bounds: '182,322,234,71' },
    { id: 'vp-fs', name: 'Forest Service Viewpoint', value: 'Forest Service', ref: '_18_0_1_ae502ce_1409003914407_252114_13473', bounds: '182,49,192,71' },
    { id: 'vp-sp', name: 'Sponsor Viewpoint', value: 'Sponsor', ref: '_18_0_1_ae502ce_1409003868986_82055_13428', bounds: '182,231,148,71' },
    { id: 'vp-fd', name: 'Fire Department Viewpoint', value: 'Fire Department', ref: '_18_0_1_ae502ce_1409003908674_676820_13451', bounds: '182,140,190,71' },
    { id: 'vp-op', name: 'Operator Viewpoint', value: 'Operator', ref: '_18_0_1_ae502ce_1416091142977_218896_49770', bounds: '182,420,149,71' }
];

test('real 111 five Viewpoint stakeholder references each resolve to uml:Actor and get a glyph with full text', () => {
    for (const row of REAL_FIVE) {
        const el = { id: row.id, metaClass: 'uml:Class', name: row.name, stereotypes: ['Viewpoint'], childrenIds: [] };
        const target = { id: row.ref, metaClass: 'uml:Actor', name: row.value, stereotypes: ['Stakeholder'], childrenIds: [] };
        const svg = render([el, target], vpView(el, {
            mdElementTags: JSON.stringify([stakeholderTag(row.value, row.ref)])
        }, row.bounds));
        assert.match(svg, new RegExp(GLYPH), row.name);
        assert.ok(textOf(svg).includes('stakeholder = ' + row.value), row.name + ' keeps its complete tag text');
        assert.ok(textOf(svg).includes(row.name), row.name + ' keeps its classifier name');
    }
});

const REAL_JSON = path.resolve(__dirname, '../../../../_work/spacecraft-20261202/full-08/_viewpoint-refid-after.json');
test('Actor image slot follows the tag prefix while the text remains complete', () => {
    const el = vpElement();
    const svg = render([el, actorTarget('actor-1')], vpView(el));
    const text = svg.match(/<text dx="([^"]+)"[^>]*x="([^"]+)"[^>]*>stakeholder = Development Contractor<\/text>/);
    assert.ok(text, 'reserve an inline slot within the complete source text');
    const dx = text[1].split(' ').map(Number);
    assert.equal(dx.length, Array.from('stakeholder = ').length + 1);
    assert.ok(dx.slice(0, -1).every(n => n === 0));
    assert.ok(dx.at(-1) > 0);
    const circle = svg.match(/data-viewpoint-actor-glyph="true"[^>]*><circle cx="([^"]+)"/);
    assert.ok(circle);
    assert.ok(Number(circle[1]) > Number(text[2]) + 20, 'glyph follows the prefix, not the whole row');
});
test('real model JSON cross-check: 5 Viewpoint stakeholder tags carry single Actor referenceIds', {
    skip: !fs.existsSync(REAL_JSON)
}, () => {
    const data = JSON.parse(fs.readFileSync(REAL_JSON, 'utf8'));
    const model = data.data || data;
    const idx = new Map((model.elements || []).map(e => [String(e.id), e]));
    const tags = [];
    for (const v of model.views || []) {
        let list = [];
        try { list = JSON.parse(v.style?.mdElementTags || '[]'); } catch (_) { /* ignore malformed */ }
        for (const tag of list) if (tag && tag.referenceId) tags.push({ view: v, tag });
    }
    const stakeholder = tags.filter(x => /^viewpoint$/i.test(String(x.tag.stereotype || '')) && /^stakeholder$/i.test(String(x.tag.name)));
    assert.equal(stakeholder.length, 5);
    for (const x of stakeholder) {
        const target = idx.get(String(x.tag.referenceId));
        assert.ok(target, 'referenceId must resolve: ' + x.tag.referenceId);
        assert.equal(String(target.metaClass), 'uml:Actor');
        const el = idx.get(String(x.view.modelElementId));
        assert.ok(el);
        assert.ok((el.stereotypes || []).some(s => /^viewpoint$/i.test(String(s))));
        const svg = render([el, target], {
            id: x.view.id + '-probe', diagramId: x.view.diagramId, modelElementId: el.id,
            kind: x.view.kind, bounds: x.view.bounds,
            style: Object.assign({}, x.view.style, { mdSemanticId: el.id })
        });
        assert.match(svg, new RegExp(GLYPH), x.tag.value);
        assert.ok(textOf(svg).includes('stakeholder = ' + x.tag.value));
    }
    // The 5 concern tags on Actor views point to uml:Comment and must never get a glyph.
    const concerns = tags.filter(x => /^concern$/i.test(String(x.tag.name)));
    assert.equal(concerns.length, 5);
    for (const x of concerns) assert.equal(String(idx.get(String(x.tag.referenceId))?.metaClass), 'uml:Comment');
});
