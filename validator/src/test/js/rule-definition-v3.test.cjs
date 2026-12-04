const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const resources = path.resolve(__dirname, '../../main/resources');
const compiler = fs.readFileSync(path.join(resources, 'static/js/rule-definition.js'), 'utf8');
const library = fs.readFileSync(path.join(resources, 'rule-query.js'), 'utf8');
const java = fs.readFileSync(path.resolve(resources, '../java/com/example/sysmlmodelchecker/service/validation/RuleScriptLibrary.java'), 'utf8');
const types = java.match(/private static final String SOURCE = """\r?\n([\s\S]*?)\s+""";/)[1];
vm.runInThisContext(compiler);
const builder = globalThis.RuleDefinitionBuilder;
function execute(d, element, context = {}) {
    const sandbox = { element, context };
    vm.runInNewContext(types + library + builder.toScript({ version: 3, steps: [], conditions: [], outcome: 'pass', ...d }) + '\nresult = main(element, context)', sandbox, { timeout: 2000 });
    return sandbox.result;
}
const port = (id, type) => ({ id, metaClass: 'uml:Port', type, ownerId: 'b' });
const block = { id: 'b', metaClass: 'uml:Class', _validationTypes: { block: true }, childrenIds: ['p', 'q'] };
const p = port('p', 'signal'), q = port('q', null);
const context = {
    childrenByOwner: { b: [p, q] }, elementsById: { b: [block], p: [p], q: [q], signal: [{ id: 'signal' }] },
    viewsByDiagram: { d: [{ id: 'v', modelElementId: 'b' }, { id: 'v2', modelElementId: 'b' }] },
    diagramsById: { d: [{ id: 'd', viewIds: ['v', 'v2'], type: 'Block Definition Diagram' }] },
    viewsByElement: { b: [{ diagramId: 'd' }] }
};

test('all templates emit valid short JavaScript and round-trip', () => {
    assert.equal(builder.templates.length, 12);
    for (const template of builder.templates) {
        const d = builder.fromTemplate(template.id);
        const source = builder.toScript(d);
        assert.doesNotThrow(() => new vm.Script(source), template.id);
        assert.deepEqual(JSON.parse(JSON.stringify(builder.decode(source))), d);
        assert.equal(builder.toScript(builder.decode(source)), source);
        assert.ok(builder.executableScript(source).split('\n').length < 18, template.id);
    }
});

test('recovers stripped generated templates without executing JavaScript', () => {
    for (const template of builder.templates) {
        const source = builder.executableScript(builder.toScript(builder.fromTemplate(template.id)));
        const recovered = builder.recoverGenerated(source);
        assert.ok(recovered, template.id);
        assert.equal(builder.executableScript(builder.toScript(recovered)), source, template.id);
    }
    assert.equal(builder.recoverGenerated('function main() { throw new Error("must not execute"); }'), null);
    assert.equal(builder.recoverGenerated(''), null);
});

test('recovers the outgoing-control-flow rule after its visual comment was lost', () => {
    const d = { version: 3, steps: [{ kind: 'relations', relationType: 'ControlFlow', direction: 'out' }], conditions: [], aggregate: 'count', countOp: 'gte', countValue: 1, outcome: 'pass' };
    const source = builder.executableScript(builder.toScript(d));
    const recovered = builder.recoverGenerated(source.replace(/\n/g, '\r\n'));
    assert.deepEqual(recovered.steps, d.steps);
    assert.equal(recovered.aggregate, 'count');
    assert.equal(recovered.countOp, 'gte');
    assert.equal(recovered.countValue, 1);
    assert.equal(recovered.outcome, 'pass');
    assert.equal(builder.executableScript(builder.toScript(recovered)), source);
    assert.equal(builder.recoverGenerated(source.replace('return nodes.length', 'console.log("edited");\n    return nodes.length')), null, 'never discard extra handwritten statements');
    assert.equal(builder.recoverGenerated(source.replace('"ControlFlow"', '(globalThis.recoveryExecuted = true)')), null, 'query steps must be JSON, not executable expressions');
    assert.equal(globalThis.recoveryExecuted, undefined);
});

test('recovers generated query chains, applicability types and count outcomes', () => {
    for (const countOp of ['gt', 'gte', 'eq', 'ne', 'lt', 'lte']) {
        for (const outcome of ['pass', 'issue']) {
            const d = { version: 3, appliesMetaClass: 'Action', steps: [{ kind: 'owner' }, { kind: 'children', targetType: 'Action' }], conditions: [], aggregate: 'count', countOp, countValue: 2, outcome };
            const source = builder.executableScript(builder.toScript(d));
            const recovered = builder.recoverGenerated(source);
            assert.ok(recovered);
            assert.equal(recovered.appliesMetaClass, 'Action');
            assert.equal(recovered.countOp, countOp);
            assert.equal(recovered.outcome, outcome);
            assert.equal(builder.executableScript(builder.toScript(recovered)), source);
        }
    }
});

test('indexed child traversal recognizes specialized types and deduplicates explicit children', () => {
    const d = { steps: [{ kind: 'children', targetType: 'uml:Port' }], aggregate: 'count', countOp: 'eq', countValue: 2 };
    assert.equal(execute(d, block, context), true);
    assert.equal(execute({ ...d, countValue: 3 }, block, context), false);
    assert.equal(execute(builder.fromTemplate('diagramBlock'), { id: 'd' }, context), true);
    assert.equal(execute({ steps: [{ kind: 'diagramElements' }], aggregate: 'count', countOp: 'eq', countValue: 1 }, { id: 'd' }, context), true);
    assert.equal(execute({ steps: [{ kind: 'views', targetType: 'Block' }] }, { id: 'd' }, { ...context, graphicViewsByDiagram: context.viewsByDiagram }), true);
});

test('owner, siblings, references and diagram navigation compose', () => {
    assert.equal(execute({ steps: [{ kind: 'owner' }, { kind: 'children', targetType: 'Port' }], aggregate: 'count', countOp: 'eq', countValue: 2 }, p, context), true);
    assert.equal(execute({ steps: [{ kind: 'siblings' }], conditions: [{ field: 'id', op: 'equals', value: 'q' }] }, p, context), true);
    assert.equal(execute({ steps: [{ kind: 'reference', field: 'type' }], conditions: [{ field: 'id', op: 'equals', value: 'signal' }] }, p, context), true);
    assert.equal(execute({ steps: [{ kind: 'diagrams', targetType: 'Block Definition Diagram' }] }, block, context), true);
});

test('relation counts count parallel edges, handle multi-endpoints and exclude diagram links', () => {
    const rels = [
        { id: 'r1', metaClass: 'uml:ControlFlow', sourceIds: ['b', 'other'], targetIds: ['p'] },
        { id: 'r2', metaClass: 'uml:ControlFlow', sourceId: 'b', targetId: 'p' },
        { id: 'vlink', metaClass: 'uml:ControlFlow', sourceId: 'b', targetId: 'q', diagramLink: true }
    ];
    const ctx = { ...context, semanticRelationsByElement: { b: rels } };
    assert.equal(execute({ steps: [{ kind: 'relations', relationType: 'ControlFlow', direction: 'out' }], aggregate: 'count', countOp: 'eq', countValue: 2 }, block, ctx), true);
    assert.equal(execute({ steps: [{ kind: 'related', relationType: 'ControlFlow', direction: 'out' }], aggregate: 'count', countOp: 'eq', countValue: 1 }, block, ctx), true);
    assert.equal(execute({ steps: [{ kind: 'related', relationType: 'ControlFlow', direction: 'in' }], aggregate: 'none' }, block, ctx), true);
});

test('all requires nonempty matches and none checks only filtered results', () => {
    const d = builder.fromTemplate('allPorts');
    assert.equal(execute(d, block, context), false);
    assert.equal(execute(d, block, { ...context, childrenByOwner: { b: [p] }, elementsById: {} }), true);
    assert.equal(execute(d, { id: 'empty', metaClass: 'Class', stereotypes: ['Block'] }, {}), false);
    assert.equal(execute({ ...d, aggregate: 'none', conditions: [{ field: 'type', op: 'empty' }] }, block, context), false);
});

test('applicability, nested groups and negation use independent Boolean scopes', () => {
    const d = { applicability: { conditions: [{ field: 'association', op: 'notEmpty' }] }, conditions: [{ field: 'name', op: 'notEmpty' }], groups: [{ join: 'OR', conditions: [{ field: 'visibility', op: 'equals', value: 'public' }, { field: 'isAbstract', op: 'isTrue' }] }] };
    assert.equal(execute(d, { name: '' }), true);
    assert.equal(execute(d, { association: 'a', name: 'X', visibility: 'private', isAbstract: true }), true);
    assert.equal(execute(d, { association: 'a', name: 'X', visibility: 'private', isAbstract: false }), false);
    assert.equal(execute({ conditions: [{ field: 'name', op: 'empty' }], not: true }, { name: 'X' }), true);
});

test('root comparisons, field comparisons, safe numeric handling and unlimited upper bound', () => {
    const d = builder.fromTemplate('multiplicity');
    for (const [lower, upper, expected] of [[1, 2, true], [2, 1, false], [1, '*', true], [1, '', false], [null, 1, false], ['x', 2, false]]) assert.equal(execute(d, { metaClass: 'Property', lower, upper }), expected);
    assert.equal(execute({ steps: [{ kind: 'children' }], conditions: [{ field: 'ownerId', op: 'equals', valueSource: 'rootField', value: 'id' }] }, block, context), true);
});

test('string, list, Boolean, reference, length and type operators cover common predicates', () => {
    const element = { name: 'loadData', direction: 'out', enabled: 'false', type: 'signal', list: ['a', 'b'], metaClass: 'Class', stereotypes: ['SysML::Block'] };
    for (const c of [
        { field: 'name', op: 'startsWith', value: 'load' }, { field: 'name', op: 'endsWith', value: 'Data' },
        { field: 'name', op: 'matches', value: '^[a-z][A-Za-z]*$' }, { field: 'name', op: 'notMatches', value: '^X' },
        { field: 'direction', op: 'inList', value: 'in，out' }, { field: 'direction', op: 'notInList', value: 'left,right' },
        { field: 'enabled', op: 'isFalse' }, { field: 'type', op: 'referenceValid' },
        { field: 'list', op: 'lengthEquals', value: '2' }, { field: 'name', op: 'typeIs', value: 'uml： Block' }
    ]) assert.equal(execute({ conditions: [c] }, element, context), true, c.op);
    for (const value of ['', null, 'missing', ['signal', 'missing']]) assert.equal(execute({ conditions: [{ field: 'type', op: 'referenceValid' }] }, { type: value }, context), false);
    assert.equal(execute({ conditions: [{ field: 'type', op: 'referenceValid' }] }, { type: 'external' }, { externalReferenceIds: { external: true } }), true);
    assert.equal(execute({ conditions: [{ field: 'flag', op: 'isFalse' }] }, {}), false);
});

test('invalid configuration fails before saving and literals cannot escape comments or script', () => {
    for (const d of [
        { conditions: [{ field: 'x', op: 'matches', value: '[' }] },
        { conditions: [{ field: 'x', op: 'greaterThan', value: 'hello' }] },
        { conditions: [{ field: 'x', op: 'equals', valueSource: 'field', value: 'x);inject()' }] },
        { steps: [{ kind: 'reference', field: 'x);inject()' }] },
        { steps: [{ kind: 'unknown' }] }, { aggregate: 'count', countValue: -1 },
        { steps: [{ kind: 'children' }], aggregate: 'all' }, { groups: [{ conditions: [] }] }
    ]) assert.throws(() => builder.toScript({ version: 3, steps: [], conditions: [], ...d }));
    const value = '*/\nthrow new Error("injected"); /*';
    const d = { version: 3, steps: [], conditions: [{ field: 'name', op: 'equals', value }], outcome: 'pass' };
    assert.equal(execute(d, { name: value }), true);
    assert.equal(builder.decode(builder.toScript(d)).conditions[0].value, value);
});

if (require.main === module && process.env.VISUAL_V3_FIXTURES) {
    fs.writeFileSync(process.env.VISUAL_V3_FIXTURES, JSON.stringify(builder.templates.map(t => ({ id: t.id, targetType: t.targetType, script: builder.toScript(builder.fromTemplate(t.id)) })), null, 2));
}
