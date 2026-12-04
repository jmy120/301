const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

vm.runInThisContext(fs.readFileSync(path.join(__dirname, '../../main/resources/static/js/rule-definition.js'), 'utf8'));
const builder = globalThis.RuleDefinitionBuilder;

function execute(definition, element, context = {}) {
  const source = builder.toScript(definition);
  const sandbox = { element, context, result: undefined };
  vm.runInNewContext(`${source}\nresult = main(element, context);`, sandbox);
  return sandbox.result;
}

test('visual property rules retain a round-trippable definition and evaluate', () => {
  const definition = { version: 2, steps: [], join: 'AND', outcome: 'issue', aggregate: 'exists', conditions: [
    { field: 'name', op: 'notEmpty', value: '' },
    { field: 'visibility', op: 'equals', value: 'public' }
  ] };
  assert.equal(execute(definition, { name: 'PortA', visibility: 'public' }), false);
  assert.equal(execute(definition, { name: 'PortA', visibility: 'private' }), true);
  assert.deepEqual(JSON.parse(JSON.stringify(builder.decode(builder.toScript(definition)))), {
    ...definition, countOp: 'gt', countValue: 0
  });
  assert.doesNotMatch(builder.toScript(definition), /%7B|%22/);
  assert.doesNotMatch(builder.executableScript(builder.toScript(definition)), /可视化规则定义/);
});

test('visual type guard falls back to stereotypes so "Block" works without knowing the metaclass', () => {
  const definition = {
    version: 2, steps: [], appliesMetaClass: 'Block', join: 'AND', outcome: 'issue',
    aggregate: 'exists', conditions: [{ field: 'name', op: 'empty', value: '' }]
  };
  assert.equal(execute(definition, { name: '', stereotypes: ['Block'] }), false);
  assert.equal(execute(definition, { name: 'NamedBlock', stereotypes: ['Block'] }), true);
  assert.equal(execute(definition, { name: '', stereotypes: ['Interface'] }), true);
  assert.equal(execute(definition, { name: '', stereotypes: ['SysML::Blocks::Block'] }), false);
});

test('visual type guard survives a save-and-reopen round trip', () => {
  const definition = {
    version: 2, steps: [], appliesMetaClass: 'uml:Port', join: 'AND', outcome: 'issue',
    aggregate: 'exists', conditions: [{ field: 'type', op: 'empty', value: '' }]
  };
  const reopened = builder.decode(builder.toScript(definition));
  assert.equal(reopened.appliesMetaClass, 'uml:Port');
  assert.equal(builder.toScript(reopened), builder.toScript(definition));
});

test('visual exact metaclass guard excludes PackageImport from Port rules', () => {
  const definition = {
    version: 2, steps: [], appliesMetaClass: 'uml:Port', join: 'AND', outcome: 'issue',
    aggregate: 'exists', conditions: [{ field: 'type', op: 'empty', value: '' }]
  };
  assert.equal(execute(definition, { metaClass: 'uml:Port', type: null }), false);
  assert.equal(execute(definition, { metaClass: 'uml:Port', type: 'Signal' }), true);
  assert.equal(execute(definition, { metaClass: 'uml:PackageImport', type: null }), true);
});

test('visual metaclass guard normalizes full-width colon and spacing', () => {
  const definition = {
    version: 2, steps: [], appliesMetaClass: 'uml： Port', outcome: 'issue',
    conditions: [{ field: 'type', op: 'empty', value: '' }]
  };
  assert.equal(execute(definition, { metaClass: 'uml:Port', type: null }), false);
  assert.equal(execute(definition, { metaClass: 'uml:Port', type: 'Signal' }), true);
  assert.equal(execute(definition, { metaClass: 'uml:PackageImport', type: null }), true);
  assert.equal(builder.decode(builder.toScript(definition)).appliesMetaClass, 'uml:Port');
});

test('relationship path follows direction, filters target types and properties, and counts matches', () => {
  const start = { id: 'a', metaClass: 'uml:Block' };
  const target = { id: 'b', metaClass: 'uml:Port', direction: 'out' };
  const context = {
    relationsByElement: { a: [{ id: 'r1', kind: 'Connector', sourceId: 'a', targetId: 'b' }] },
    elementsById: { b: [target] }
  };
  const base = { steps: [{ relationType: 'Connector', direction: 'out', targetType: 'Port' }], conditions: [{ field: 'direction', op: 'equals', value: 'out' }], outcome: 'issue', aggregate: 'exists' };
  assert.equal(execute(base, start, context), false);
  assert.equal(execute({ ...base, steps: [{ ...base.steps[0], direction: 'in' }] }, start, context), true);
  assert.equal(execute({ ...base, aggregate: 'count', countOp: 'gte', countValue: 2 }, start, context), true);
});

test('visual rules support OR, numeric comparisons, and sibling duplicates', () => {
  assert.equal(execute({ join: 'OR', outcome: 'issue', conditions: [
    { field: 'name', op: 'empty' }, { field: 'lower', op: 'greaterThan', value: '1' }
  ] }, { name: 'p', lower: '2' }), false);
  assert.equal(execute({ outcome: 'issue', conditions: [{ field: 'name', op: 'duplicateSiblingName' }] },
    { ownerId: 'pkg', name: 'PortA' }, { siblingNameCount: { pkg: { PortA: 2 } } }), false);
});

test('invalid property paths are rejected instead of emitted as executable code', () => {
  assert.throws(() => builder.toScript({ conditions: [
    { field: 'name]; globalThis.compromised=true;//', op: 'empty' }
  ] }), /属性路径格式无效/);
});

test('legacy encoded visual definitions remain readable after switching to readable metadata', () => {
  const legacy = '/*@visual-rule-v2:' + encodeURIComponent(JSON.stringify({
    version: 2, steps: [], conditions: [{ field: 'ownerId', op: 'empty', value: '' }],
    join: 'AND', aggregate: 'exists', countOp: 'gt', countValue: 0, outcome: 'issue'
  })) + '*/\nfunction main(element) { return element.ownerId == null; }';
  const decoded = builder.decode(legacy);
  assert.equal(decoded.conditions[0].field, 'ownerId');
  assert.match(builder.executableScript(legacy), /^function main/);
});

test('metaclass guard accepts stereotype names and short metaclass names', () => {
  // Block 只是构造型，元类是 uml:Class —— 精确等值会让它静默全放行
  const byStereotype = { version: 2, steps: [], appliesMetaClass: 'Block', outcome: 'issue', conditions: [{ field: 'name', op: 'empty', value: '' }] };
  assert.equal(execute(byStereotype, { name: '', metaClass: 'uml:Class', stereotypes: ['Block'] }), false);
  assert.equal(execute(byStereotype, { name: '', metaClass: 'uml:Class', stereotypes: [] }), true);
  // 简写 Port 仍须把 PackageImport 排除在外（它也以 port 结尾）
  const byShortName = { version: 2, steps: [], appliesMetaClass: 'Port', outcome: 'issue', conditions: [{ field: 'type', op: 'empty', value: '' }] };
  assert.equal(execute(byShortName, { metaClass: 'uml:Port', type: null }), false);
  assert.equal(execute(byShortName, { metaClass: 'uml:PackageImport', type: null }), true);
});

test('blank relationship step is rejected instead of silently matching any relation', () => {
  assert.throws(() => builder.toScript({ steps: [{ relationType: '', direction: 'both', targetType: '' }], conditions: [] }),
    /关系步骤至少要填/);
});

test('count aggregate without any relationship path is rejected', () => {
  assert.throws(() => builder.toScript({ steps: [], aggregate: 'count', countOp: 'gt', countValue: 1, conditions: [] }),
    /必须.*关系路径/);
});

test('condition values containing the block-comment terminator round-trip safely', () => {
  const definition = { version: 2, steps: [], outcome: 'issue', aggregate: 'exists',
    conditions: [{ field: 'name', op: 'equals', value: 'x */ injected=1; /*' }] };
  const source = builder.toScript(definition);
  const header = source.slice(0, source.indexOf('\n*/\n'));
  assert.equal(header.includes('*/'), false);
  assert.equal(builder.decode(source).conditions[0].value, 'x */ injected=1; /*');
});

test('generated property checks use readable statements and preserve nested null handling', () => {
  const definition = { outcome: 'issue', conditions: [{ field: 'type', op: 'empty' }] };
  const code = builder.executableScript(builder.toScript(definition));
  assert.equal(code, 'function main(element, context) {\n    return String(element?.type ?? "").trim() !== "";\n}');
  assert.equal(execute(definition, { type: null }), false);
  assert.equal(execute(definition, { type: 'Signal' }), true);
  const nested = { outcome: 'issue', conditions: [{ field: 'details.type', op: 'empty' }] };
  assert.equal(execute(nested, {}), false);
  assert.equal(execute(nested, { details: { type: 'Signal' } }), true);
  const literal = 'quote " ; { } // line\nnext */';
  assert.equal(execute({ conditions: [{ field: 'name', op: 'equals', value: literal }] }, { name: literal }), false);
});

test('formatted multi-step paths retain deduplication, direction and diagram-link exclusion', () => {
  const a = { id: 'a' }, b = { id: 'b' }, c = { id: 'c', name: 'Destination' };
  const context = {
    elementsById: { a: [a], b: [b], c: [c] },
    relationsByElement: {
      a: [{ kind: 'ControlFlow', sourceId: 'a', targetId: 'b' },
          { kind: 'ControlFlow', sourceId: 'a', targetId: 'b' }],
      b: [{ kind: 'ControlFlow', sourceId: 'c', targetId: 'b' },
          { kind: 'ControlFlow', sourceId: 'a', targetId: 'b', diagramLink: true }]
    }
  };
  const definition = { steps: [
    { relationType: 'ControlFlow', direction: 'out' },
    { relationType: 'ControlFlow', direction: 'both' }
  ], conditions: [{ field: 'name', op: 'equals', value: 'Destination' }],
  aggregate: 'count', countOp: 'eq', countValue: 1, outcome: 'pass' };
  assert.equal(execute(definition, a, context), true);
  const code = builder.executableScript(builder.toScript(definition));
  assert.equal((code.match(/function follow\(/g) || []).length, 1);
  assert.equal((code.match(/nodes = follow\(/g) || []).length, 2);
  assert.ok(code.split('\n').length < 45);
  assert.doesNotMatch(code, /;var |;if\(/);
  assert.equal(execute({ ...definition, countValue: 2 }, a, context), false);
});
