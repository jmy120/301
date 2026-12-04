const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const app = fs.readFileSync(path.resolve(__dirname, '../../main/resources/static/js/app.js'), 'utf8');
const start = app.indexOf('    function mdSourceList('), end = app.indexOf('    function metaStyle(', start);
assert.ok(start > 0 && end > start);

function compartmentContext(elements) {
    const before = JSON.stringify(elements), idx = new Map(elements.map(e => [e.id, e]));
    const ctx = vm.createContext({ elIndex: () => idx });
    vm.runInContext(app.slice(start, end) + '\nglobalThis.readCompartments = mdCompartments;', ctx);
    const run = (el, style) => JSON.parse(JSON.stringify(ctx.readCompartments(el, { style })));
    return { run, untouched: () => JSON.stringify(elements) === before };
}

const port = (id, name, stereotypes, type) => ({ id, metaClass: 'uml:Port', name, stereotypes: stereotypes || [], attributes: { type: type || 'if-type' } });

test('InterfaceBlock ports follow the SysML default suppression like Block symbols', () => {
    // 109/117 Cmd&Tlm I/F: symbol without PORTS properties, native hides ports entirely.
    const elements = [
        { id: 'ifb', metaClass: 'uml:Class', stereotypes: ['InterfaceBlock'], childrenIds: ['p1', 'p2'] },
        port('p1', 'cmd i/f'), port('p2', 'tlm i/f'), { id: 'if-type', metaClass: 'uml:Class', name: 'IF' }
    ];
    const { run, untouched } = compartmentContext(elements);
    const style = { mdSemanticId: 'ifb' };
    assert.deepEqual(run(elements[0], style).ports, [], 'no explicit switch means the ports compartment stays hidden');
    // LV Elecrictal I/F evidence: SHOW_PORTS_COMPARTMENT_NAME=true alone still shows no compartment in the native export.
    assert.deepEqual(run(elements[0], { mdSemanticId: 'ifb', mdDisplayProperties: JSON.stringify({ SHOW_PORTS_COMPARTMENT_NAME: 'true' }) }).ports, []);
    // An explicit false switch reopens the compartment.
    assert.deepEqual(run(elements[0], { mdSemanticId: 'ifb', mdDisplayProperties: JSON.stringify({ SUPPRESS_CLASS_PORTS: 'false' }) }).ports,
        ['cmd i/f : IF', 'tlm i/f : IF']);
    assert.ok(untouched(), 'presentation must leave the semantic model untouched');
});

test('Block proxy and full ports default to hidden; explicit false and saved members reopen them', () => {
    // 129-133 evidence: Block symbols with ProxyPort children and no switches render no compartment natively.
    const elements = [
        { id: 'blk', metaClass: 'uml:Class', stereotypes: ['Block'], childrenIds: ['proxy', 'full', 'plain'] },
        port('proxy', 'lv electrical i/f', ['ProxyPort']),
        port('full', 'pwr i/f', ['FullPort']),
        port('plain', 'gnd cmd & data i/f', []),
        { id: 'if-type', metaClass: 'uml:Class', name: 'IF' }
    ];
    const { run, untouched } = compartmentContext(elements);
    const style = { mdSemanticId: 'blk' };
    const empty = run(elements[0], style);
    assert.deepEqual(empty.proxyPorts, [], 'proxy ports compartment follows the SysML default suppression');
    assert.deepEqual(empty.fullPorts, [], 'full ports compartment follows the SysML default suppression');
    assert.deepEqual(empty.ports, [], 'plain ports stay default-hidden on blocks');
    // Explicit false reopens only the requested compartment.
    const opened = run(elements[0], { mdSemanticId: 'blk', mdDisplayProperties: JSON.stringify({ SUPPRESS_PROXYPORTS_COMPARTMENT: 'false' }) });
    assert.deepEqual(opened.proxyPorts, ['lv electrical i/f : IF']);
    assert.deepEqual(opened.fullPorts, []);
    // A saved member compartment also reopens it.
    const members = run(elements[0], { mdSemanticId: 'blk', mdCompartmentMembers: JSON.stringify({ proxyPorts: [{ elementId: 'proxy' }] }) });
    assert.deepEqual(members.proxyPorts, ['lv electrical i/f : IF']);
    assert.deepEqual(members.fullPorts, []);
    assert.ok(untouched());
});

test('plain classes and constraint blocks keep their existing port presentation', () => {
    const elements = [
        { id: 'cls', metaClass: 'uml:Class', stereotypes: [], childrenIds: ['p'] },
        { id: 'cb', metaClass: 'uml:Class', stereotypes: ['ConstraintBlock'], childrenIds: ['pp'] },
        port('p', 'in'), port('pp', 'req'),
        { id: 'if-type', metaClass: 'uml:Class', name: 'IF' }
    ];
    const { run } = compartmentContext(elements);
    // Non-block classifiers without source provenance keep the legacy fallback.
    assert.deepEqual(run(elements[0], { mdSemanticId: 'cls' }).ports, ['in : IF']);
    // ConstraintBlock ports remain constraint parameters, untouched by the ports gates.
    const cb = run(elements[1], { mdSemanticId: 'cb' });
    assert.deepEqual(cb.ports, []);
    assert.deepEqual(cb.proxyPorts, []);
    assert.deepEqual(cb.parameters, ['req : IF']);
});
