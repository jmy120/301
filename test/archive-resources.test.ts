import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { parseModelInput } from '../src/input.js';

/** A valid in-memory ZIP fixture, with local headers, CRC and central directory. */
function archive(entries: Array<[string, string, boolean?]>): Buffer {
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
    const entry = Buffer.concat([header, nameBytes, payload]);
    locals.push(entry);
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

test('fallback main entry and alternate XMI prefix retain compressed internal resources', () => {
  const data = archive([
    ['models/uml_model.model', '<alt:XMI xmlns:alt="urn:xmi"><uml:Model xmi:id="m" name="M"><ownedAttribute xmi:id="p" name="P"><type href="libs/types.uml#T"/></ownedAttribute></uml:Model></alt:XMI>'],
    ['libs/types.uml', '<?xml version="1.0"?><xmi:XMI><packagedElement xsi:type="uml:Class" xmi:id="T" name="Shared"/></xmi:XMI>', true],
    ['BINARY-&quot;"', '<mdOwnedViews><mdElement elementClass="Class" xmi:id="graphic"/></mdOwnedViews>'],
  ]);
  const result = parseModelInput(data, 'fallback.mdzip');
  assert.equal(result.indexes?.resourceBindings?.[0].status, 'resolved');
  assert.equal(result.indexes?.resourceModels?.[0].elements[0].name, 'Shared');
  assert.deepEqual(result.indexes?.idsByFilePart['BINARY-&quot;"'], ['graphic']);
});

test('self-closing main models still retain resource definitions', () => {
  const data = archive([
    ['com.nomagic.magicdraw.uml_model.model', '<uml:Model xmi:id="m" name="Empty"/>'],
    ['types.uml', '<xmi:XMI><packagedElement xmi:type="uml:Class" xmi:id="T" name="T"/></xmi:XMI>'],
  ]);
  const result = parseModelInput(data, 'empty.mdzip');
  assert.deepEqual(result.indexes?.idsByFilePart['types.uml'], ['T']);
  assert.equal(result.elements.length, 1);
});
