const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../../main/resources/static/js');
let app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const boundary = app.lastIndexOf('if (document.readyState === "loading")');
assert.ok(boundary > 0);
app = app.slice(0, boundary) + 'globalThis.profile = { shapeSvg, setModel: m => { currentModel = m; } }; })();';
const stub = () => ({ style: {}, dataset: {}, children: [], classList: { add() {}, remove() {}, contains() { return false; } },
    addEventListener() {}, insertAdjacentHTML() {}, querySelector() { return null; }, querySelectorAll() { return []; }, setAttribute() {} });
const storage = { getItem() { return null; }, setItem() {} };
const context = { console, document: { body: stub(), documentElement: stub(), getElementById() { return null; }, addEventListener() {}, querySelector() { return null; },
    querySelectorAll() { return []; }, createElement: stub }, localStorage: storage, sessionStorage: storage,
    navigator: { language: 'zh-CN' }, location: { pathname: '/index.html' }, setTimeout, clearTimeout, setInterval, clearInterval };
context.window = context; context.globalThis = context;
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root, 'common.js'), 'utf8'), context);
vm.runInContext(fs.readFileSync(path.join(root, 'diagram-layout.js'), 'utf8'), context);
vm.runInContext(app, context);
const P = context.profile;

const ELEMENT = { id: 'inst-el', metaClass: 'uml:InstanceSpecification', name: 'fallbackName', childrenIds: [] };
P.setModel({ elements: [ELEMENT], relations: [], diagrams: [], views: [] });

function render({ bounds = '100,200,218,61', spec, flags = {}, name = 'fallbackName' } = {}) {
    const style = {};
    if (spec !== undefined) style.mdInstanceSpecification = typeof spec === 'string' ? spec : JSON.stringify(spec);
    if (Object.keys(flags).length) style.mdDisplayProperties = JSON.stringify(flags);
    return P.shapeSvg({ id: 'inst', kind: 'InstanceSpecification', modelElementId: 'inst-el', bounds, style });
}
const textOf = svg => svg.replace(/<[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const count = (svg, needle) => svg.split(needle).length - 1;

test('source instance notation draws stereotype, underlined name : classifier and slots', () => {
    const svg = render({ spec: {
        name: 'angularVelocity',
        classifiers: ['DerivedQuantityKind'],
        stereotypes: ['quantityKind'],
        slots: [{ id: 's1', name: 'name', value: '"angular velocity"' }]
    }});
    assert.match(svg, /data-instance-stereotype="true"/);
    assert.ok(textOf(svg).includes('«quantityKind»'), textOf(svg));
    assert.ok(textOf(svg).includes('angularVelocity : DerivedQuantityKind'));
    assert.ok(svg.includes('font-weight="bold"'), 'source header defaults to bold');
    assert.match(svg, /data-instance-title="true"><line /);
    assert.equal(count(svg, 'data-instance-slots-divider="true"'), 1);
    assert.ok(textOf(svg).includes('name = "angular velocity"'), 'LiteralString keeps its quotes');
    assert.ok(!textOf(svg).includes('fallbackName'), 'semantic name is not used when source metadata exists');
    // source box is preserved (no re-layout)
    assert.match(svg, /<rect x="100" y="200" width="218" height="61"/);
});

test('slot order, classifier choice and absence of inferred types follow the source metadata', () => {
    const svg = render({ bounds: '100,200,245,105', spec: {
        name: 'radianPerSecond', classifiers: ['DerivedUnit', 'OtherUnit'], stereotypes: ['unit'],
        slots: [{ id: 'c', name: 'factor', value: 'second^-1' }, { id: 'a', name: 'name', value: '"radian per second"' }]
    }});
    const text = textOf(svg);
    assert.ok(text.indexOf('factor = second^-1') < text.indexOf('name = "radian per second"'), 'source slot order is preserved');
    assert.ok(text.includes('radianPerSecond : DerivedUnit'));
    assert.ok(text.includes('DerivedUnit, OtherUnit'), 'all explicitly supplied classifiers are preserved');
    assert.ok(!/: DerivedUnit =/.test(text), 'no invented slot type');
});

test('source stereotype switch, bold switch and slots suppression are honored', () => {
    const spec = { name: 'torque', classifiers: ['DerivedQuantityKind'], stereotypes: ['quantityKind'],
        slots: [{ id: 's', name: 'name', value: '"torque"' }] };
    const hidden = render({ spec, flags: { SECONDARY_IMAGE_AND_STEREOTYPE_DISPLAY_MODE: 'DO_NOT_DISPLAY' } });
    assert.ok(!textOf(hidden).includes('quantityKind'));
    const iconOnly = render({ spec, flags: { STEREOTYPES_DISPLAY_MODE: 'STEREOTYPE_DISPLAY_MODE_ICON' } });
    assert.ok(!textOf(iconOnly).includes('quantityKind'));
    const textOff = render({ spec, flags: { STEREOTYPES_DISPLAY_MODE: 'STEREOTYPE_DISPLAY_MODE_DO_NOT_DISPLAY_STEREOTYPES' } });
    assert.ok(!textOf(textOff).includes('quantityKind'));
    const plain = render({ spec, flags: { SHOW_HEADER_IN_BOLD: 'false' } });
    assert.ok(!plain.includes('font-weight="bold"'));
    const noSlots = render({ spec, flags: { SUPPRESS_OBJECT_ATTRIBUTES: 'true' } });
    assert.ok(!noSlots.includes('data-instance-slots'));
    assert.ok(textOf(noSlots).includes('torque : DerivedQuantityKind'));
    const noType = render({ spec, flags: { SHOW_OBJECT_CLASS: 'false' } });
    assert.ok(!textOf(noType).includes('DerivedQuantityKind'));
    assert.ok(textOf(noType).includes('name = "torque"'));
});

test('arbitrary names, stereotypes and slot text are escaped instead of injected', () => {
    const svg = render({ spec: {
        name: '<b>&"quoted"', classifiers: ['T<1>&'], stereotypes: ['unit&<'],
        slots: [{ id: 's', name: 'q<1', value: '"a&b"' }]
    }});
    assert.ok(!svg.includes('<b>&'), 'raw markup from source text must not reach the SVG');
    assert.ok(textOf(svg).includes('<b>&"quoted" : T<1>&'), 'all text is present after unescaping');
    assert.ok(svg.includes('&lt;b&gt;&amp;&quot;quoted&quot;'));
    assert.ok(textOf(svg).includes('q<1 = "a&b"'));
});

test('missing, empty or malformed source metadata keeps the previous name-only rendering', () => {
    for (const spec of [undefined, '', 'null', '[]', '{}', 'not-json', '{"name":"","classifiers":[],"slots":[]}', '{"slots":{}}']) {
        const svg = render({ spec });
        assert.match(svg, /<rect x="100" y="200" width="218" height="61"/, 'box still rendered');
        assert.ok(!svg.includes('data-instance-slots'), 'no invented slot compartment');
        assert.ok(textOf(svg).includes('fallbackName'), 'legacy name label survives');
    }
});

test('long title and long slot rows shrink to fit the source box instead of overflowing', () => {
    const longName = 'aVeryLongInstanceNameForTesting';
    const longSlot = 'quantityKind = aVeryLongQuantityKindNameForSlot';
    const svg = render({ bounds: '100,200,245,120', spec: {
        name: longName, classifiers: ['DerivedUnit'], stereotypes: ['unit'],
        slots: [{ id: 's', name: 'quantityKind', value: 'aVeryLongQuantityKindNameForSlot' }]
    }});
    const text = textOf(svg);
    assert.ok(text.includes(longName + ' : DerivedUnit'), 'title is not truncated when shrinking can fit it');
    assert.ok(text.includes(longSlot), 'slot row is not truncated when shrinking can fit it');
    assert.ok(!text.includes('…'));
    const titleMatch = svg.match(/<text [^>]*font-size="([\d.]+)"[^>]*>aVeryLongInstanceNameForTesting : DerivedUnit<\/text>/);
    assert.ok(titleMatch, 'title is rendered');
    const titleSize = Number(titleMatch[1]);
    assert.ok(titleSize > 6 && titleSize < 11, 'title font shrinks before truncating: ' + titleSize);
    const slotMatch = svg.match(/<text x="106" y="([\d.]+)" text-anchor="start" font-size="([\d.]+)"[^>]*>quantityKind = aVeryLongQuantityKindNameForSlot<\/text>/);
    assert.ok(slotMatch, 'long slot row is rendered in full');
    assert.ok(Number(slotMatch[2]) < 11, 'slot font shrinks to fit');
    // stays inside the source rectangle
    assert.ok(Number(slotMatch[1]) <= 320, 'slot baseline stays inside the box bottom');
});
