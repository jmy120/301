const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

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

const textOf = svg => svg.replace(/<[^>]*>/g, '|').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const tag = (name, value, propertyId = 'p') => ({ propertyId, value, stereotype: 'Viewpoint', name });
function renderView(elements, view) {
    P.setModel({ elements, relations: [], diagrams: [], views: [] });
    return P.shapeSvg(view);
}
const viewpointElement = (id, name) => ({ id, metaClass: 'uml:Class', name, stereotypes: ['Viewpoint'], childrenIds: [] });
const viewpointView = (element, bounds, styleExtra = {}) => ({
    id: element.id + '-view', diagramId: 'd', modelElementId: element.id, kind: 'Class', bounds,
    style: Object.assign({ mdSemanticId: element.id,
        mdSourceStereotypes: JSON.stringify(['Viewpoint']),
        mdElementTags: JSON.stringify([tag('stakeholder', 'Development Contractor')]),
        mdHiddenTagIds: '[]' }, styleExtra)
});
// Grey italic 9px «viewpoint» line that MagicDraw puts at the head of the tagged-values compartment.
const compartmentLabel = /<text font-style="italic"[^>]*font-size="9"[^>]*fill="#808080">«viewpoint»<\/text>/;

test('Viewpoint tagged values get their own grey italic stereotype compartment, not a merged brace expression', () => {
    const el = viewpointElement('vp', 'Development Contractor Viewpoint');
    const svg = renderView([el], viewpointView(el, '182,322,234,71'));
    assert.match(svg, compartmentLabel);
    assert.match(textOf(svg), /stakeholder = Development Contractor/);
    assert.match(svg, /<text[^>]*fill="#280000">stakeholder = Development Contractor<\/text>/);
    assert.doesNotMatch(textOf(svg), /\{stakeholder/);
    assert.match(textOf(svg), /Development Contractor Viewpoint/);
});

test('all five real Viewpoint views keep their full stakeholder text and the compartment label', () => {
    // Per-view fixtures copied verbatim from final-11-live-response.json (model 8d157811…), diagram 111.
    const rows = [
        { bounds: '182, 322, 234, 71', name: 'Development Contractor Viewpoint', value: 'Development Contractor', extra: {} },
        { bounds: '182, 49, 192, 71', name: 'Forest Service Viewpoint', value: 'Forest Service', extra: {} },
        { bounds: '182, 231, 148, 71', name: 'Sponsor Viewpoint', value: 'Sponsor', extra: {} },
        { bounds: '182, 140, 190, 71', name: 'Fire Department Viewpoint', value: 'Fire Department', extra: {} },
        { bounds: '182, 420, 149, 71', name: 'Operator Viewpoint', value: 'Operator',
          extra: { mdDisplayProperties: JSON.stringify({ SUPPRESS_CLASS_OPERATIONS: 'true',
              SHOW_ATTRIBUTES_COMPARTMENT_NAME: 'false', STEREOTYPES_DISPLAY_MODE: 'STEREOTYPE_DISPLAY_MODE_SHAPE_IMAGE_AND_TEXT',
              SHOW_RECEPTIONS_COMPARTMENT_NAME: 'false', SHOW_PORTS_COMPARTMENT_NAME: 'false' }) } }
    ];
    for (const row of rows) {
        const el = viewpointElement('vp-' + row.value.replace(/\s/g, ''), row.name);
        const view = viewpointView(el, row.bounds, Object.assign({
            mdElementTags: JSON.stringify([tag('stakeholder', row.value)])
        }, row.extra));
        const svg = renderView([el], view);
        assert.match(svg, compartmentLabel, row.name + ' must show its own compartment label');
        assert.ok(textOf(svg).includes('stakeholder = ' + row.value), row.name + ' must keep the whole tag value');
        assert.ok(textOf(svg).includes(row.name), row.name + ' must keep the whole classifier name');
        assert.doesNotMatch(textOf(svg), /\{stakeholder/, row.name + ' must not fold tags into braces');
    }
});

test('arbitrary tag names and values render verbatim; no element-name or text special case', () => {
    const el = viewpointElement('vp', 'Completely Arbitrary Classifier');
    const view = viewpointView(el, '182,322,234,71', {
        mdSourceStereotypes: JSON.stringify(['Viewpoint']),
        mdElementTags: JSON.stringify([tag('reviewer', 'Ω-Team & Partners, Group 7', 'weird-property-id')])
    });
    const svg = renderView([el], view);
    assert.match(svg, compartmentLabel);
    assert.ok(textOf(svg).includes('reviewer = Ω-Team & Partners, Group 7'));
    assert.doesNotMatch(textOf(svg), /Development|stakeholder =/);
});

test('whole tag-panel switches hide both the compartment label and every row', () => {
    const el = viewpointElement('vp', 'Development Contractor Viewpoint');
    for (const props of [{ SHOW_TAGGED_VALUES: 'false' }, { TAGGED_VALUES_DISPLAY_MODE: 'DO_NOT_DISPLAY' }]) {
        const svg = renderView([el], viewpointView(el, '182,322,234,71', { mdDisplayProperties: JSON.stringify(props) }));
        assert.doesNotMatch(svg, compartmentLabel);
        assert.doesNotMatch(textOf(svg), /stakeholder = Development Contractor/);
        assert.match(textOf(svg), /Development Contractor Viewpoint/, 'the classifier name must survive');
    }
});

test('one hidden tag id removes only that row while the compartment and other rows stay', () => {
    const el = viewpointElement('vp', 'Development Contractor Viewpoint');
    const hidden = viewpointView(el, '182,322,234,71', {
        mdElementTags: JSON.stringify([tag('stakeholder', 'Development Contractor', 'hidden-id'),
            tag('purpose', 'Give mission context', 'visible-id')]),
        mdHiddenTagIds: '["hidden-id"]'
    });
    const svg = renderView([el], hidden);
    assert.match(svg, compartmentLabel);
    assert.ok(textOf(svg).includes('purpose = Give mission context'));
    assert.doesNotMatch(textOf(svg), /stakeholder = Development Contractor/);
});

test('non-Viewpoint classifiers keep the legacy merged brace expression', () => {
    const el = { id: 'hw', metaClass: 'uml:Class', name: 'IR Scanner', stereotypes: ['hardware'], childrenIds: [] };
    const view = { id: 'hw-view', diagramId: 'd', modelElementId: 'hw', kind: 'Class', bounds: '182,322,234,71',
        style: { mdSemanticId: 'hw', mdSourceStereotypes: JSON.stringify(['hardware']),
            mdElementTags: JSON.stringify([{ propertyId: 'p', value: 'COTS', stereotype: 'hardware', name: 'development' }]),
            mdHiddenTagIds: '[]' } };
    const svg = renderView([el], view);
    assert.match(textOf(svg), /\{development = COTS\}/);
    assert.doesNotMatch(svg, compartmentLabel);
});

test('mixed stereotypes keep unrelated tags outside the Viewpoint compartment', () => {
    const el = viewpointElement('mixed', 'Multiple Stereotypes');
    el.stereotypes.push('ReviewMetadata');
    const view = viewpointView(el, '0,0,320,180', {
        mdElementTags: JSON.stringify([tag('stakeholder', 'Team A'),
            { propertyId: 'other', stereotype: 'ReviewMetadata', name: 'status', value: 'Ready' }])
    });
    const svg = renderView([el], view);
    assert.match(svg, compartmentLabel);
    assert.match(textOf(svg), /stakeholder = Team A/);
    assert.match(textOf(svg), /\{status = Ready\}/, 'unrelated tags retain their existing notation');
    view.style.mdElementTags = JSON.stringify([{ propertyId: 'other', stereotype: 'ReviewMetadata', name: 'status', value: 'Ready' }]);
    assert.doesNotMatch(renderView([el], view), compartmentLabel, 'Viewpoint alone cannot relabel another stereotype tag');
});

test('Stakeholder Actor views still draw their concern tag without borrowing the Viewpoint compartment', () => {
    const el = { id: 'stake', metaClass: 'uml:Actor', name: 'Sponsor', stereotypes: ['Stakeholder'], childrenIds: [] };
    const view = { id: 'stake-view', diagramId: 'd', modelElementId: 'stake', kind: 'Actor', bounds: '14,230,147,86',
        style: { mdSemanticId: 'stake', mdDisplayProperties: JSON.stringify({ WRAP_WORDS: 'true' }),
            mdElementTags: JSON.stringify([{ propertyId: 'p', value: 'Satisfy mission req\'ts within cost & schedule',
                stereotype: 'Stakeholder', name: 'concern' }]), mdHiddenTagIds: '[]' } };
    const svg = renderView([el], view);
    // The native Actor shows its concern tag as brace text; the source box is narrow so it wraps.
    assert.ok(textOf(svg).includes('{concern = Satisfy mission'));
    assert.ok(textOf(svg).includes('schedule}'));
    assert.doesNotMatch(svg, compartmentLabel);
});

test('rendering the Viewpoint compartment does not mutate the view or the semantic element', () => {
    const el = viewpointElement('vp', 'Development Contractor Viewpoint');
    const view = viewpointView(el, '182,322,234,71');
    const beforeEl = JSON.stringify(el), beforeView = JSON.stringify(view);
    renderView([el], view);
    assert.equal(JSON.stringify(el), beforeEl);
    assert.equal(JSON.stringify(view), beforeView);
});
