// Development-only: compare the TypeScript source with the Node 12 bundle.
import { parseModelInput } from '../src/input.js';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { deflateRawSync } from 'node:zlib';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const adapted = require('../dist/parser.cjs');
const digest = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');
function normalized(model: unknown): string {
  return JSON.stringify(model, (_key, value) => value && value.schemaVersion && Array.isArray(value.elements)
    ? { ...value, id: '<generated-model-id>' } : value);
}
function archive(entries: Array<[string, string, boolean]>): Buffer {
  const locals: Buffer[] = [], central: Buffer[] = [];
  let offset = 0;
  for (const [name, text, compressed] of entries) {
    const nameBytes = Buffer.from(name), body = Buffer.from(text);
    const payload = compressed ? deflateRawSync(body) : body;
    let crc = 0xffffffff;
    for (const byte of body) {
      crc ^= byte;
      for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
    crc = (crc ^ 0xffffffff) >>> 0;
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50); header.writeUInt16LE(20, 4);
    header.writeUInt16LE(compressed ? 8 : 0, 8); header.writeUInt32LE(crc, 14);
    header.writeUInt32LE(payload.length, 18); header.writeUInt32LE(body.length, 22); header.writeUInt16LE(nameBytes.length, 26);
    const entry = Buffer.concat([header, nameBytes, payload]); locals.push(entry);
    const directory = Buffer.alloc(46);
    directory.writeUInt32LE(0x02014b50); directory.writeUInt16LE(20, 4); directory.writeUInt16LE(20, 6);
    directory.writeUInt16LE(compressed ? 8 : 0, 10); directory.writeUInt32LE(crc, 16);
    directory.writeUInt32LE(payload.length, 20); directory.writeUInt32LE(body.length, 24);
    directory.writeUInt16LE(nameBytes.length, 28); directory.writeUInt32LE(offset, 42);
    central.push(Buffer.concat([directory, nameBytes])); offset += entry.length;
  }
  const directory = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}
await mkdir('verification/fixtures', { recursive: true });
const sample = await readFile('examples/sample.sysml.xml', 'utf8');
const main = '<xmi:XMI><uml:Model xmi:id="m" name="M"><ownedAttribute xmi:id="p" name="P"><type href="libs/types.uml#T"/></ownedAttribute></uml:Model></xmi:XMI>';
const library = '<xmi:XMI><packagedElement xsi:type="uml:Class" xmi:id="T" name="Shared"/></xmi:XMI>';
for (const compressed of [false, true]) {
  await writeFile(`verification/fixtures/resources-${compressed ? 'deflated' : 'stored'}.mdzip`, archive([
    ['com.nomagic.magicdraw.uml_model.model', main, compressed],
    ['libs/types.uml', library, compressed],
    ['BINARY-1', '<mdOwnedViews><mdElement elementClass="Class" xmi:id="graphic"/></mdOwnedViews>', compressed]
  ]));
}
await writeFile('verification/fixtures/sample.xmi', sample);
await writeFile('verification/fixtures/utf16le.xml', Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(sample, 'utf16le')]));
const be = Buffer.from(sample, 'utf16le'); be.swap16();
await writeFile('verification/fixtures/utf16be.xml', Buffer.concat([Buffer.from([0xfe, 0xff]), be]));
await writeFile('verification/fixtures/latin1.xml', Buffer.from('<?xml version="1.0" encoding="ISO-8859-1"?><xmi:XMI><packagedElement xmi:id="c" xmi:type="uml:Class" name="caf\u00e9"/></xmi:XMI>', 'latin1'));
const files = (await readdir('examples')).filter(x => x.endsWith('.xml')).map(x => `examples/${x}`);
files.push(...(await readdir('verification/fixtures')).filter(x => /\.(xml|xmi|mdzip)$/.test(x)).map(x => `verification/fixtures/${x}`));
const cases = [];
for (const path of files) {
  const data = await readFile(path);
  const original = parseModelInput(data, path);
  const actual = adapted.parseModelInput(data, path);
  if (normalized(actual) !== normalized(original)) throw new Error(`Output mismatch: ${path}`);
  cases.push({ path, inputSha256: digest(data), outputSha256: digest(normalized(original)), statistics: original.statistics });
}
await writeFile('verification/baseline.json', JSON.stringify({
  source: 'src/input.ts (current source compared with Node 12 CommonJS bundle)',
  normalization: 'Only generated ParsedModel IDs are excluded; all semantic IDs and all other fields are compared.', cases
}, null, 2));
console.log(`Prepared ${cases.length} portable baseline cases; bundled output matches original parser.`);
