import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSysmlXml } from '../src/parser.js';
import { snapshotResourceUri } from '../src/resource-resolver.js';

const parse = (body: string) => parseSysmlXml(`<xmi:XMI xmlns:xmi="http://www.omg.org/XMI" xmlns:uml="urn:uml" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">${body}</xmi:XMI>`);
const ref = (href: string, id = 'p') => `<ownedAttribute xmi:id="${id}" name="Value"><type href="${href.replace(/&/g, '&amp;')}"/></ownedAttribute>`;
const resource = (name: string, body: string, uri?: string) => `<filePart name="${name}"${uri ? ` uri="${uri.replace(/&/g, '&amp;')}"` : ''}>${body}</filePart>`;
const cls = (id: string, name = id) => `<packagedElement xmi:type="uml:Class" xmi:id="${id}" name="${name}"/>`;

test('URI binding isolates equal main/library IDs and loads only requested libraries', () => {
  const model = parse(cls('T', 'Local') + ref('libs/a.uml#T') + resource('libs/a.uml', cls('T', 'Library A'))
    + resource('libs/b.uml', cls('T', 'Library B')));
  assert.equal(model.elements.find(e => e.id === 'T')?.name, 'Local');
  assert.equal(model.statistics.elements, 2);
  assert.equal(model.statistics.duplicateIds, 0);
  assert.deepEqual(model.indexes?.resourceBindings?.[0].target, { filePart: 'libs/a.uml', id: 'T', collection: 'element' });
  assert.deepEqual(model.indexes?.resourceModels?.map(r => r.filePart), ['libs/a.uml']);
  assert.equal(model.indexes?.resourceModels?.[0].elements[0].name, 'Library A');
});

test('missing resources, missing definitions and unsupported definitions have distinct statuses', () => {
  const model = parse(ref('absent.uml#T') + ref('a.uml#absent', 'p2') + ref('a.uml#vendor', 'p3')
    + resource('a.uml', cls('T') + '<vendor:Record xmi:id="vendor"/>'));
  assert.deepEqual(model.indexes?.resourceBindings?.map(b => b.status), ['missing-resource', 'missing-object', 'unsupported-object']);
  assert.ok(model.indexes?.resourceBindings?.every(b => !b.target));
});

test('multiple resources claiming the same full URI remain ambiguous', () => {
  const model = parse(ref('shared.uml#T') + resource('a.uml', cls('T'), 'shared.uml') + resource('b.uml', cls('T'), 'shared.uml'));
  assert.equal(model.indexes?.resourceBindings?.[0].status, 'ambiguous');
  assert.deepEqual(model.indexes?.resourceBindings?.[0].candidates, ['a.uml', 'b.uml']);
  assert.equal(model.indexes?.resourceModels, undefined);
});

test('duplicate IDs inside one library do not yield an arbitrary target', () => {
  const model = parse(ref('a.uml#T') + resource('a.uml', cls('T', 'First') + cls('T', 'Second')));
  assert.equal(model.indexes?.resourceBindings?.[0].status, 'ambiguous');
  assert.equal(model.indexes?.resourceBindings?.[0].target, undefined);
  assert.ok(model.indexes?.resourceModels?.[0].issues.some(i => i.code === 'DUPLICATE_ID'));
  assert.equal(model.statistics.duplicateIds, 0);
});

test('duplicate filePart scopes cannot be disambiguated just by separate URI aliases', () => {
  const model = parse(ref('first.uml#T') + resource('same', cls('T'), 'first.uml')
    + resource('same', cls('T'), 'second.uml'));
  assert.equal(model.indexes?.resourceBindings?.[0].status, 'ambiguous');
  assert.equal(model.indexes?.resourceModels, undefined);
});

test('absolute resource URIs normalize dot segments and retain relative dependency origins', () => {
  const model = parse(ref('file:///libs/../libs/a.uml#T')
    + resource('a-snapshot', cls('T') + ref('../shared/b.uml#T', 'pa'), 'file:///libs/a.uml')
    + resource('b-snapshot', cls('T'), 'file:///shared/b.uml'));
  assert.equal(model.indexes?.resourceBindings?.length, 2);
  assert.ok(model.indexes?.resourceBindings?.every(b => b.status === 'resolved'));
});

test('relative dependency URIs and resource cycles terminate in isolated scopes', () => {
  const model = parse(ref('libs/a.uml#T')
    + resource('libs/a.uml', cls('T') + ref('../shared/b.uml#T', 'pa'))
    + resource('shared/b.uml', cls('T') + ref('../libs/a.uml#T', 'pb')));
  assert.deepEqual(model.indexes?.resourceModels?.map(r => r.filePart), ['libs/a.uml', 'shared/b.uml']);
  assert.equal(model.indexes?.resourceBindings?.length, 3);
  assert.ok(model.indexes?.resourceBindings?.every(b => b.status === 'resolved'));
  assert.equal(model.indexes?.resourceBindings?.[1].sourceFilePart, 'libs/a.uml');
});

test('MagicDraw snapshot aliases retain project identity and xsi:type semantics', () => {
  const name = 'proxy.local__PROJECT$hA_resource_com$dnomagic$dmodel$dsnapshot';
  assert.equal(snapshotResourceUri(name), 'PROJECT-A?resource=com.nomagic.model');
  assert.equal(snapshotResourceUri('proxy.local__PROJECT$xA_resource_model$dsnapshot'), undefined);
  const model = parse(ref('PROJECT-A?resource=com.nomagic.model#T')
    + resource(name, '<packagedElement xsi:type="uml:Class" xmi:id="T" name="Shared"/>')
    + resource('proxy.local__PROJECT$hB_resource_com$dnomagic$dmodel$dsnapshot', cls('T', 'Wrong project')));
  assert.equal(model.indexes?.resourceBindings?.[0].status, 'resolved');
  assert.equal(model.indexes?.resourceBindings?.[0].target?.filePart, name);
  assert.equal(model.indexes?.resourceModels?.[0].elements[0].metaClass, 'uml:Class');
});

test('local fragment references stay local and never load a same-ID library', () => {
  const model = parse('<packagedElement xmi:type="uml:Dependency" xmi:id="d" name="D" client="missing" supplier="#T"/>'
    + resource('a.uml', cls('T')));
  assert.equal(model.indexes?.resourceModels, undefined);
  assert.equal(model.indexes?.resourceBindings, undefined);
  assert.ok(model.issues.some(i => i.code === 'DANGLING_REFERENCE' && i.referenceId === 'T'));
});

test('external references occurring only in drawing fragments can load library objects', () => {
  for (const name of ['BINARY-1', 'drawing-stream']) {
    const model = parse(resource(name, '<mdElement xmi:id="shape"><elementID href="types.uml#T"/></mdElement>')
      + resource('types.uml', cls('T')));
    assert.equal(model.indexes?.resourceBindings?.[0].status, 'resolved');
    assert.equal(model.indexes?.resourceBindings?.[0].target?.filePart, 'types.uml');
    assert.deepEqual(model.indexes?.resourceModels?.map(r => r.filePart), ['types.uml']);
  }
});

test('URI matching keeps directories and handles encoded entry names and fragment IDs', () => {
  const model = parse(ref('libs/A%20B.uml#Type%20A') + ref('other/A%20B.uml#Type%20A', 'p2')
    + resource('libs/A B.uml', cls('Type A')));
  assert.deepEqual(model.indexes?.resourceBindings?.map(b => b.status), ['resolved', 'missing-resource']);
});

test('prototype-like resource names can be indexed without corrupting the dictionary', () => {
  const model = parse(ref('__proto__#T') + resource('__proto__', cls('T')));
  assert.equal(model.indexes?.resourceBindings?.[0].status, 'resolved');
  assert.deepEqual(model.indexes?.idsByFilePart['__proto__'], ['T']);
});
