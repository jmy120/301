import { XMLBuilder } from 'fast-xml-parser';
import { posix } from 'path';
import { localName } from './adapter.js';
import type { ParsedModel, ResourceBinding, ResourceModel } from './types.js';

type XmlRecord = Record<string, unknown>;
interface Resource {
  name: string;
  nodes: unknown[];
  aliases: string[];
}

/** Match complete resource URIs, never a basename or an unqualified fragment ID. */
function resourceUri(value: string, base?: string): string {
  let decoded: string;
  try { decoded = decodeURIComponent(value); } catch { decoded = value; }
  decoded = decoded.replace(/\\/g, '/');
  if (/^PROJECT-[^?]+\?resource=/.test(decoded)) return decoded;
  if (/^[a-z][a-z\d+.-]*:/i.test(decoded)) {
    try { return decodeURIComponent(new URL(decoded).href); } catch { return decoded; }
  }
  if (base && /^[a-z][a-z\d+.-]*:/i.test(base)) {
    try { return decodeURIComponent(new URL(value, base).href); } catch { return decoded; }
  }
  return posix.normalize(base ? posix.join(posix.dirname(base), decoded) : decoded);
}

/** MagicDraw's local snapshot spelling encodes '-' as $h and '.' as $d. */
export function snapshotResourceUri(name: string): string | undefined {
  const match = /^proxy\.local__(.+)_resource_(.+)\$dsnapshot$/.exec(name);
  if (!match) return undefined;
  const decode = (value: string): string => value.replace(/\$h/g, '-').replace(/\$d/g, '.');
  // Unknown escapes cannot be interpreted safely as a URI alias.
  if (/\$/.test(decode(match[1]) + decode(match[2]))) return undefined;
  return `${decode(match[1])}?resource=${decode(match[2])}`;
}

function discover(nodes: unknown[], resources: Resource[], mainTokens: Set<string>): void {
  for (const item of nodes) {
    if (!item || typeof item !== 'object') continue;
    const record = item as XmlRecord;
    const attrs = (record[':@'] ?? {}) as Record<string, string>;
    for (const [tag, value] of Object.entries(record)) {
      if (tag === ':@') continue;
      if (localName(tag) === 'filePart') {
        const name = attrs['@_name'];
        // Drawing fragments are not semantic library resources.
        const drawing = /^BINARY-/i.test(name ?? '') || (Array.isArray(value) && value.some(child =>
          child && typeof child === 'object' && Object.keys(child).some(key => ['mdElement', 'mdOwnedViews'].includes(localName(key)))));
        if (drawing && Array.isArray(value)) discover(value, resources, mainTokens);
        else if (name && Array.isArray(value)) {
          resources.push({ name, nodes: value, aliases: [name, attrs['@_uri'], snapshotResourceUri(name)].filter((x): x is string => Boolean(x)) });
        }
        continue;
      }
      for (const text of Object.values(attrs)) for (const token of String(text).trim().split(/\s+/)) mainTokens.add(token);
      if (tag === '#text') for (const token of String(value).trim().split(/\s+/)) mainTokens.add(token);
      if (Array.isArray(value)) discover(value, resources, mainTokens);
    }
  }
}

/** Add scoped, lazy library data without changing the main model's ID namespace. */
export function resolveInternalResources(
  model: ParsedModel, document: unknown[], parse: (xml: string, fileName?: string) => ParsedModel,
): void {
  if (!model.indexes) return;
  const resources: Resource[] = [];
  const mainTokens = new Set<string>();
  discover(document, resources, mainTokens);
  const byUri = new Map<string, Resource[]>();
  const nameCounts = new Map<string, number>();
  for (const resource of resources) {
    nameCounts.set(resource.name, (nameCounts.get(resource.name) ?? 0) + 1);
    for (const uri of new Set(resource.aliases.map(alias => resourceUri(alias)))) {
      (byUri.get(uri) ?? byUri.set(uri, []).get(uri)!).push(resource);
    }
  }
  const pending = model.indexes.externalReferences.filter(ref => mainTokens.has(ref.href))
    .map(ref => ({ href: ref.href, sourceFilePart: undefined as string | undefined, base: undefined as string | undefined }));
  if (!pending.length) return;
  const bindings: ResourceBinding[] = [];
  const loaded = new Map<Resource, ParsedModel | null>();
  const resourceModels: ResourceModel[] = [];
  const seen = new Set<string>();
  const expanded = new Set<string>();
  const builder = new XMLBuilder({ ignoreAttributes: false, attributeNamePrefix: '@_', preserveOrder: true });
  for (let index = 0; index < pending.length; index++) {
    const request = pending[index];
    const key = JSON.stringify([request.sourceFilePart, request.base, request.href]);
    if (seen.has(key)) continue;
    seen.add(key);
    const hash = request.href.lastIndexOf('#');
    if (hash <= 0) continue;
    const file = request.href.slice(0, hash);
    let id = request.href.slice(hash + 1);
    try { id = decodeURIComponent(id); } catch { /* Preserve malformed lexical IDs. */ }
    const uri = resourceUri(file, request.base);
    const candidates = byUri.get(uri) ?? [];
    const binding: ResourceBinding = { href: request.href, sourceFilePart: request.sourceFilePart, file, id,
      status: 'missing-resource', candidates: candidates.map(candidate => candidate.name) };
    bindings.push(binding);
    if (!candidates.length) continue;
    if (candidates.length !== 1 || nameCounts.get(candidates[0].name)! > 1) { binding.status = 'ambiguous'; continue; }
    const resource = candidates[0];
    if (!loaded.has(resource)) {
      try {
        const parsed = parse(`<xmi:XMI xmlns:xmi="http://www.omg.org/XMI">${builder.build(resource.nodes)}</xmi:XMI>`, resource.name);
        loaded.set(resource, parsed);
        resourceModels.push({ filePart: resource.name, elements: parsed.elements, relations: parsed.relations,
          diagrams: parsed.diagrams, views: parsed.views, extensions: parsed.extensions, issues: parsed.issues });
      } catch { loaded.set(resource, null); }
    }
    const parsed = loaded.get(resource);
    if (!parsed) { binding.status = 'invalid-resource'; continue; }
    // A resource is parsed once. Dependencies are followed under its request URI;
    // seen request tuples also terminate cycles across resources and URI aliases.
    const expansionKey = JSON.stringify([resource.name, uri]);
    if (!expanded.has(expansionKey)) {
      expanded.add(expansionKey);
      for (const ref of parsed.indexes?.externalReferences ?? []) {
        pending.push({ href: ref.href, sourceFilePart: resource.name, base: uri });
      }
    }
    if (parsed.issues.some(issue => issue.code === 'DUPLICATE_ID' && issue.elementId === id)) {
      binding.status = 'ambiguous'; continue;
    }
    const collections = [ ['element', parsed.elements], ['relation', parsed.relations], ['diagram', parsed.diagrams] ] as const;
    const found = collections.find(([, objects]) => objects.some(object => object.id === id));
    if (found) {
      binding.status = 'resolved';
      binding.target = { filePart: resource.name, id, collection: found[0] };
    } else {
      // An XML definition can exist without being a supported semantic object.
      const ids = model.indexes.idsByFilePart[resource.name] ?? [];
      binding.status = ids.includes(id) ? 'unsupported-object' : 'missing-object';
    }
  }
  model.indexes.resourceBindings = bindings;
  if (resourceModels.length) model.indexes.resourceModels = resourceModels;
}
