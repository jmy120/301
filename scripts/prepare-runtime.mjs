import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';

const filename = 'node-win-x64-12.22.12.tgz';
const expected = '+GWw29oc3r4AEmXKjIRA9Ek1jO1gK4GJ+rBFaPaE+6gvJl3ifzbdItnvYsvIvW8Ho/S3fjJOmClMRjY0QMYoWA==';
const source = `https://registry.npmjs.org/node-win-x64/-/${filename}`;
await mkdir('downloads', { recursive: true });
let data;
try {
  data = await readFile(`downloads/${filename}`);
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
  const response = await fetch(source);
  if (!response.ok) throw new Error(`Runtime download failed: HTTP ${response.status}`);
  data = Buffer.from(await response.arrayBuffer());
  if (createHash('sha512').update(data).digest('base64') !== expected) throw new Error('Runtime integrity mismatch');
  await writeFile(`downloads/${filename}`, data);
}
if (createHash('sha512').update(data).digest('base64') !== expected) throw new Error('Runtime integrity mismatch');
const tar = gunzipSync(data);
let binary;
for (let offset = 0; offset + 512 <= tar.length;) {
  const header = tar.subarray(offset, offset + 512);
  const name = header.subarray(0, 100).toString().replace(/\0.*$/, '');
  if (!name) break;
  const size = parseInt(header.subarray(124, 136).toString().replace(/\0.*$/, '').trim(), 8);
  if (!Number.isFinite(size)) throw new Error('Invalid tar entry');
  if (name === 'package/bin/node.exe') binary = tar.subarray(offset + 512, offset + 512 + size);
  offset += 512 + Math.ceil(size / 512) * 512;
}
if (!binary || binary.subarray(0, 2).toString() !== 'MZ') throw new Error('Runtime executable missing');
await mkdir('runtime', { recursive: true });
await writeFile('runtime/node.exe', binary);
// Official license and platform support text are versioned in runtime/.
await readFile('runtime/LICENSE.txt');
await readFile('runtime/NODE-BUILDING.md');
await writeFile('runtime/provenance.json', JSON.stringify({
  version: '12.22.12', architecture: 'win32-x64',
  source: `https://registry.npmjs.org/node-win-x64/-/${filename}`,
  integrity: `sha512-${expected}`,
  executableSha256: createHash('sha256').update(binary).digest('hex'),
  officialLicense: 'https://raw.githubusercontent.com/nodejs/node/v12.22.12/LICENSE',
  platformSupport: 'https://raw.githubusercontent.com/nodejs/node/v12.22.12/BUILDING.md',
  note: 'Obtained via npm node-bin distribution; nodejs.org DNS was unavailable. npm archive integrity verified.'
}, null, 2));
console.log('Extracted and verified Node.js 12.22.12 x64 runtime.');
