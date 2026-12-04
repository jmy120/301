const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const app = fs.readFileSync(path.resolve(__dirname, '../../main/resources/static/js/app.js'), 'utf8');
const start = app.indexOf('    function mdSourceList('), end = app.indexOf('    function metaStyle(', start);
assert.ok(start > 0 && end > start);

function fixture(flags = {}, sourceIds, block = true, externalOverride = {}, sourcePartIds, sourceReferenceIds) {
    const elements = [
        { id: 'block', stereotypes: block ? ['Block'] : [], childrenIds: ['v', 'external', 'ordinary', 'part', 'port', 'explicit', 'enum', 'operation'] },
        { id: 'value-type', metaClass: 'uml:DataType', name: 'cal/sec', stereotypes: ['ValueType'] },
        { id: 'class', metaClass: 'uml:Class', name: 'Other' },
        { id: 'enum-type', metaClass: 'uml:Enumeration', name: 'Mode' },
        { id: 'unclassified-type', name: 'unresolved type stub' },
        { id: 'v', metaClass: 'uml:Property', name: 'dQ/dt', attributes: {type: 'value-type'} },
        { id: 'external', metaClass: 'uml:Property', name: 'water temp', attributes: {} },
        { id: 'ordinary', metaClass: 'uml:Property', name: 'reference', attributes: {type: 'class'} },
        { id: 'part', metaClass: 'uml:Property', name: 'child', attributes: {association: 'association', type: 'class'} },
        { id: 'port', metaClass: 'uml:Port', name: 'in', attributes: {type: 'class'} },
        { id: 'explicit', metaClass: 'uml:Property', name: 'untyped value', stereotypes: ['ValueProperty'] },
        { id: 'enum', metaClass: 'uml:Property', name: 'mode', attributes: {type: 'enum-type'} },
        { id: 'operation', metaClass: 'uml:Operation', name: 'getRPM', attributes: {} }
    ];
    Object.assign(elements.find(e => e.id === 'external'), externalOverride);
    const before = JSON.stringify(elements), idx = new Map(elements.map(e => [e.id, e]));
    const context = vm.createContext({ elIndex: () => idx });
    vm.runInContext(app.slice(start, end) + '\nglobalThis.readCompartments = mdCompartments;', context);
    const style = {mdDisplayProperties: JSON.stringify(flags)};
    if (sourceIds !== undefined) style.mdValuePropertyIds = JSON.stringify(sourceIds);
    if (sourcePartIds !== undefined) style.mdPartPropertyIds = JSON.stringify(sourcePartIds);
    if (sourceReferenceIds !== undefined) style.mdReferencePropertyIds = JSON.stringify(sourceReferenceIds);
    const result = JSON.parse(JSON.stringify(context.readCompartments(elements[0], {style})));
    assert.equal(JSON.stringify(elements), before, 'presentation must leave semantic model untouched');
    return result;
}

test('ordinary attribute suppression does not hide Block values, including source external-type rows', () => {
    const result = fixture({SUPPRESS_CLASS_ATTRIBUTES: 'true', SORT_SYSML_STYLE: 'false'}, ['external']);
    assert.deepEqual(result.values, ['dQ/dt : cal/sec', 'water temp', 'untyped value', 'mode : Mode']);
    assert.deepEqual(result.attrs, []);
    assert.deepEqual(result.parts, ['child : Other']);
    assert.deepEqual(result.ports, ['in : Other']);
    assert.deepEqual(result.operations, ['getRPM()']);
});

test('SysML proxy/full port compartments are independent of UML ports and preserve conjugation', () => {
    const elements = [
        {id:'host',stereotypes:['Block'],childrenIds:['proxy','full','uml']},
        {id:'type',name:'ArbitraryInterface',metaClass:'uml:Class'},
        ...['proxy','full','uml'].map((id,i)=>({id,name:id,metaClass:'uml:Port',stereotypes:i===0?['ProxyPort']:i===1?['FullPort']:[],attributes:{type:'type',isConjugated:i===0?'true':'false'}}))
    ];
    const before=JSON.stringify(elements), idx=new Map(elements.map(e=>[e.id,e]));
    const ctx=vm.createContext({elIndex:()=>idx});
    vm.runInContext(app.slice(start,end)+'\nglobalThis.read=mdCompartments;',ctx);
    const run=flags=>JSON.parse(JSON.stringify(ctx.read(elements[0],{style:{mdDisplayProperties:JSON.stringify(flags)}})));
    const r=run({SUPPRESS_CLASS_PORTS:'true'});
    assert.deepEqual(r.ports,[]);assert.deepEqual(r.proxyPorts,['proxy : ~ArbitraryInterface']);assert.deepEqual(r.fullPorts,['full : ArbitraryInterface']);
    const hidden=run({SUPPRESS_PROXYPORTS_COMPARTMENT:'true',SUPPRESS_FULLPORTS_COMPARTMENT:'true'});
    assert.deepEqual(hidden.proxyPorts,[]);assert.deepEqual(hidden.fullPorts,[]);assert.deepEqual(hidden.ports,['uml : ArbitraryInterface']);
    assert.equal(JSON.stringify(elements),before);
});

test('operation compartments stay independent from property suppression and honor explicit hiding', () => {
    assert.deepEqual(fixture({SUPPRESS_CLASS_ATTRIBUTES:'true'}, ['external']).operations, ['getRPM()']);
    assert.deepEqual(fixture({SUPPRESS_OPERATIONS_COMPARTMENT:'true'}, ['external']).operations, []);
});

test('values and properties suppression act independently', () => {
    assert.equal(fixture({SUPPRESS_PROPERTIES_COMPARTMENT: 'true'}, ['external']).values.length, 4);
    const hiddenValues = fixture({SUPPRESS_VALUES_COMPARTMENT: 'true'}, ['external']);
    assert.deepEqual(hiddenValues.values, []);
    assert.deepEqual(hiddenValues.attrs, ['reference : Other']);
});

test('ordinary classes keep DataType attributes in their attributes compartment', () => {
    const result = fixture({}, ['external'], false);
    assert.deepEqual(result.values, []);
    assert.equal(result.attrs.length, 6);
    assert.deepEqual(result.parts, [], 'ordinary UML classifiers use the attributes compartment for association properties');
    assert.deepEqual(fixture({SUPPRESS_CLASS_ATTRIBUTES: 'true'}, [], false).attrs, []);
});

test('source association-end suppression and visibility symbols apply to ordinary classifiers', () => {
    const hidden = fixture({SHOW_ASSOCIATION_ENDS_MODE:'DO_NOT_DISPLAY'}, [], false);
    assert.ok(!hidden.attrs.includes('child : Other'));
    const result = fixture({SHOW_ATTRIBUTES_VISIBILITY:'true'}, [], false,
        {attributes:{visibility:'private'}});
    assert.ok(result.attrs.includes('-water temp'));
});

test('legacy JSON recognizes known value types but does not guess missing external types', () => {
    const result = fixture();
    assert.deepEqual(result.values, ['dQ/dt : cal/sec', 'untyped value', 'mode : Mode']);
    assert.deepEqual(result.attrs, ['water temp', 'reference : Other']);
});

test('hidden parts and ports remain hidden when values become visible', () => {
    const result = fixture({SUPPRESS_PARTS_COMPARTMENT: 'true', SUPPRESS_CLASS_PORTS: 'true'}, ['external']);
    assert.deepEqual(result.parts, []);
    assert.deepEqual(result.ports, []);
    assert.equal(result.values.length, 4);
});

test('legacy cache never drops unresolved Block rows merely because ordinary attributes are hidden', () => {
    for (const type of [undefined, '', 'missing-target', 'SI-library.mdzip#external-type', 'unclassified-type']) {
        for (const flags of [
            {SUPPRESS_CLASS_ATTRIBUTES: 'true', SORT_SYSML_STYLE: 'false'},
            {SUPPRESS_PROPERTIES_COMPARTMENT: 'true'}
        ]) {
            const result = fixture(flags, undefined, true, {name: 'unrelated-model-field', attributes: {type}});
            const label = 'unrelated-model-field' + (type === 'unclassified-type' ? ' : unresolved type stub' : '');
            assert.deepEqual(result.values, ['dQ/dt : cal/sec', label, 'untyped value', 'mode : Mode']);
            assert.deepEqual(result.attrs, []);
        }
    }
});

test('partial, empty or malformed source metadata cannot make unresolved row names disappear', () => {
    for (const sourceIds of [[], ['some-other-property'], 'not-an-id-list']) {
        const result = fixture({SUPPRESS_CLASS_ATTRIBUTES: 'true', SORT_SYSML_STYLE: 'false'}, sourceIds);
        assert.ok(result.values.includes('water temp'));
    }
});

test('explicitly hiding both possible compartments still hides unresolved rows', () => {
    const result = fixture({SUPPRESS_CLASS_ATTRIBUTES: 'true', SORT_SYSML_STYLE: 'false', SUPPRESS_VALUES_COMPARTMENT: 'true'});
    assert.deepEqual(result.values, []);
    assert.deepEqual(result.attrs, []);
});

test('known references and parts are never treated as value rows by the legacy fallback', () => {
    for (const stereotype of ['ReferenceProperty', 'PartProperty', 'ConstraintProperty', 'shared']) {
        const result = fixture({SUPPRESS_CLASS_ATTRIBUTES: 'true', SORT_SYSML_STYLE: 'false'}, undefined, true,
            {stereotypes: [stereotype]});
        assert.ok(!result.values.includes('water temp'));
    }
    const ordinary = fixture({SUPPRESS_PROPERTIES_COMPARTMENT: 'true'});
    assert.ok(!ordinary.values.includes('reference : Other'), 'a known Class type must not become a value');
});

test('source PartProperty and ReferenceProperty tags select their own Block compartments', () => {
    const result = fixture({}, undefined, true,
        {name:'composite child', attributes:{type:'class',aggregation:'composite'}},
        ['external'], ['ordinary']);
    assert.ok(result.parts.includes('composite child : Other'));
    assert.deepEqual(result.references, ['reference : Other']);
    assert.ok(!result.attrs.includes('reference : Other'));
    assert.ok(!result.values.includes('water temp'));
});

test('Reference compartments honor the source suppression flag independently', () => {
    const result = fixture({SUPPRESS_REFERENCES_COMPARTMENT:'true'}, undefined, true,
        {}, undefined, ['ordinary']);
    assert.deepEqual(result.references, []);
    assert.ok(!result.attrs.includes('reference : Other'));
});

test('when ordinary attributes are visible unresolved names stay there without an inferred type', () => {
    const result = fixture({SUPPRESS_VALUES_COMPARTMENT: 'true'}, undefined, true,
        {attributes:{type:'missing-target'}});
    assert.deepEqual(result.values, []);
    assert.deepEqual(result.attrs, ['water temp', 'reference : Other']);
});
