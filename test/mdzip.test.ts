import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseModelInput } from '../src/input.js';

const fixture = process.env.SYSML_MODEL_FIXTURE_ROOT
  ? resolve(process.env.SYSML_MODEL_FIXTURE_ROOT, 'architecting-spacecraft（MagicDraw18.5）.mdzip') : undefined;

test('imports a MagicDraw 18.5 mdzip archive through the normal input path', { skip: !(fixture && existsSync(fixture)) && 'Private fixture unavailable; set SYSML_MODEL_FIXTURE_ROOT.' }, async () => {
  const data = await readFile(fixture!);
  const result = parseModelInput(data, 'architecting-spacecraft（MagicDraw18.5）.mdzip');
  assert.equal(result.source.productVersion, '18.5');
  assert.equal(result.statistics.elements, 4231);
  assert.equal(result.statistics.relations, 1777);
  assert.equal(result.statistics.diagrams, 181);
  assert.equal(result.statistics.views, 5881);
  assert.ok(result.elements.length > 4000);
  assert.ok(result.views.some(view => view.modelElementId && view.diagramId));
  assert.ok(Object.keys(result.indexes?.idsByFilePart ?? {}).some(name => name.startsWith('proxy.local')));
});
