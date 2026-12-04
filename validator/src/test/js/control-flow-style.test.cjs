const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.resolve(__dirname, '../../main/resources/static/js/app.js'), 'utf8');
const start = source.indexOf('    function edgeStyle(');
const end = source.indexOf('    /** 两个矩形的相交面积 */', start);
assert.ok(start >= 0 && end > start);
const context = vm.createContext({ MD_PEN: '#000000', mdSourceColor: () => null });
vm.runInContext(source.slice(start, end) + '\nglobalThis.edgeStyle = edgeStyle;', context);

test('uses serialized MagicDraw Control Flow display setting without changing other edge types', () => {
    assert.equal(context.edgeStyle('uml:ControlFlow', '', { mdControlFlowStyle: 'true' }).dash, '6 4');
    assert.equal(context.edgeStyle('uml:ControlFlow', '', { mdControlFlowStyle: 'false' }).dash, '');
    assert.equal(context.edgeStyle('uml:ControlFlow', '', {}).dash, '');
    assert.equal(context.edgeStyle('uml:ObjectFlow', '', { mdControlFlowStyle: 'true' }).dash, '');
    assert.equal(context.edgeStyle('uml:ControlFlow', '', { mdControlFlowStyle: 'true' }).marker, 'mdArrowOpen');
});

test('renders NoteAnchor with the dashed source notation', () => {
    assert.equal(context.edgeStyle('NoteAnchor', '', {}).dash, '6 4');
    assert.equal(context.edgeStyle('NoteAnchor', '', {}).marker, '');
});

test('renders containment at the owning start without an arrowhead', () => {
    const style = context.edgeStyle('ContainmentLink', '', {});
    assert.equal(style.marker, '');
    assert.equal(style.tail, 'mdContainment');
    assert.equal(style.dash, '');
});

test('shows edge stereotypes only when the source view requests text', () => {
    const start = source.indexOf('    function mdEdgeStereo(');
    const end = source.indexOf('    /** 元素标签正文', start);
    assert.ok(start >= 0 && end > start);
    const stereoContext = vm.createContext({
        MD_STER_HIDDEN: { DeriveRequirement: 1, BindingConnector: 1 },
        MD_STER_EXTRA: {},
        mdSourceDisplay: view => ({ properties: JSON.parse(view.style.mdDisplayProperties || '{}') })
    });
    vm.runInContext(source.slice(start, end) + '\nglobalThis.mdEdgeStereo = mdEdgeStereo;', stereoContext);
    const relation = { stereotypes: ['DeriveRequirement'] };
    const textView = { style: { mdDisplayProperties: '{"STEREOTYPES_DISPLAY_MODE":"STEREOTYPE_DISPLAY_MODE_TEXT_AND_ICON"}' } };
    const iconView = { style: { mdDisplayProperties: '{"STEREOTYPES_DISPLAY_MODE":"STEREOTYPE_DISPLAY_MODE_ICON"}' } };
    assert.equal(stereoContext.mdEdgeStereo(relation, null, textView), '«deriveReqt»');
    assert.equal(stereoContext.mdEdgeStereo(relation, null, iconView), '');
    assert.equal(stereoContext.mdEdgeStereo(relation, null, { style: {} }), '');
    assert.equal(stereoContext.mdEdgeStereo({ stereotypes: ['BindingConnector'] }, null, textView), '');
});

test('binding connector equality has no endpoint or middle arrow, including hidden stereotypes', () => {
    for (const stereotypes of [['BindingConnector'], ['SysML::Blocks::BindingConnector']]) {
        const style = context.edgeStyle('uml:Connector', 'Connector', {}, stereotypes);
        assert.equal(style.marker, '');
        assert.equal(style.tail, '');
        assert.equal(style.midArrow, false);
        assert.equal(style.dash, '');
    }
    assert.equal(context.edgeStyle('uml:Connector', 'BindingConnector', {}).midArrow, false);
    assert.equal(context.edgeStyle('uml:Connector', 'Connector', {}, []).midArrow, false);
    assert.equal(context.edgeStyle('uml:ControlFlow', '', {}, []).marker, 'mdArrowOpen');
});


test('ordinary connectors and unknown edges never gain arrows by default', () => {
    for(const kind of ['Connector','BindingConnector','UnknownRelationship']) {
        const style=context.edgeStyle(kind,kind,{});
        assert.equal(style.marker,'');assert.equal(style.midArrow,false);
    }
    for(const kind of ['Dependency','Include','Extend','ControlFlow','ObjectFlow','Transition'])
        assert.equal(context.edgeStyle(kind,kind,{}).marker,'mdArrowOpen',kind);
});
