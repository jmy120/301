/* One-diagram audit: source XML -> parsed views -> current SVG, plus official SVG. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'C:/Users/MECHREVO/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');

async function main() {
    const [manifestFile, modelFile, referenceDir, outputDir] = process.argv.slice(2);
    assert.ok(outputDir, 'Usage: node md-diff-pilot.cjs manifest.json model.json reference-dir output-dir');
    const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
    const model = JSON.parse(fs.readFileSync(modelFile, 'utf8'));
    const referenceFile = fs.readdirSync(referenceDir).find(n => n.endsWith(manifest.representationId + '.svg'));
    assert.ok(referenceFile, 'Official SVG must match the source representation ID');
    const reference = fs.readFileSync(path.join(referenceDir, referenceFile), 'utf8');
    const appFile = path.resolve(__dirname, '../src/main/resources/static/js/app.js');
    const diskApp = fs.readFileSync(appFile, 'utf8');
    const origin = process.env.VIEWER_ORIGIN || 'http://127.0.0.1:18080';
    const response = await fetch(origin + '/js/app.js');
    assert.ok(response.ok);
    const app = await response.text();
    assert.equal(app, diskApp, 'The running viewer must serve the source being audited');
    const build = app.match(/const MD_BUILD\s*=\s*"([^"]+)"/)[1];
    const boundary = app.lastIndexOf('if (document.readyState === "loading")');
    assert.ok(boundary > 0);
    const exposed = app.slice(0, boundary) + `window.mdAudit = {
        load(m,id) {currentModel=m;const d=m.diagrams.find(d=>d.id===id);showDiagram(d);return buildDiagramSvg(d);},
        snapshot:()=>JSON.stringify(currentModel),
        diagramViews, isHiddenClassifierAttributeView, isEndpointGlyph, isEdgeView, parseBounds,
        edgePoints, dedupePts, mdSourceList, mdStereo, refOf, derivedElementName
    };\n` + app.slice(boundary);
    fs.mkdirSync(outputDir, { recursive: true });
    const browser = await chromium.launch({ executablePath: process.env.EDGE_EXECUTABLE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
    try {
        const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.route(origin + '/js/app.js', route => route.fulfill({ contentType: 'text/javascript', body: exposed }));
        await page.goto(origin + '/');
        await page.waitForFunction(() => !!window.mdAudit);
        const before = JSON.stringify(model);
        const svg = await page.evaluate(({ model, id }) => mdAudit.load(model, id), { model, id: manifest.diagram.id });
        fs.writeFileSync(path.join(outputDir, 'viewer.svg'), svg);
        await page.screenshot({ path: path.join(outputDir, 'viewer-interface.png') });
        const audit = await page.evaluate(({ model, manifest, svg }) => {
            const p = mdAudit, diagram = model.diagrams.find(d => d.id === manifest.diagram.id);
            const source = new Map(manifest.sourceViews.map(v => [v.id, v]));
            const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
            if (doc.querySelector('parsererror')) throw Error('Invalid SVG');
            const groups = [...doc.querySelectorAll('g[data-vid]')];
            const differences = [], checked = [], skipped = [], textChecks = [];
            const compact = value => String(value).replace(/\s+/g, '');
            const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
            for (const v of p.diagramViews(diagram)) {
                if (!source.has(v.id)) { skipped.push({ id: v.id, kind: v.kind, reason: 'structural record without source geometry' }); continue; }
                if (p.isHiddenClassifierAttributeView(v) || p.isEndpointGlyph(v)) { skipped.push({ id: v.id, kind: v.kind, reason: 'hidden or endpoint helper' }); continue; }
                const group = groups.find(g => g.getAttribute('data-vid') === v.id);
                if (!group) { differences.push({ type: 'missing-view', id: v.id, kind: v.kind }); continue; }
                const labelGroups = [...doc.querySelectorAll('[data-label-for], [data-edge-label]')].filter(n =>
                    (n.getAttribute('data-label-for') || n.getAttribute('data-edge-label')) === v.id);
                const actualText = [group, ...labelGroups].flatMap(n => [...n.querySelectorAll('text')].map(t => t.textContent)).join(' ');
                const expectedText = [
                    ...p.mdSourceList(v, 'mdSourceLabels').map(label => label.text).filter(Boolean),
                    ...((model.elements || []).some(e => e.id === (model.elements.find(e => e.id === v.modelElementId)?.attributes || {}).type &&
                        (e.stereotypes || []).some(s => /(?:^|:)ConstraintBlock$/i.test(s))) ? p.mdSourceList(v, 'mdPartConstraintRows') : [])
                ];
                const display = JSON.parse(v.style?.mdDisplayProperties || '{}');
                const visibleText = value => /<(?:html|body|p|div|span|table)\b/i.test(value)
                    ? new DOMParser().parseFromString(value, 'text/html').body.textContent : value;
                for(let i=0;i<expectedText.length;i++) expectedText[i]=visibleText(expectedText[i]);
                if (display.SUPPRESS_STATE_ACTIONS !== 'true') expectedText.push(...p.mdSourceList(v,'mdStateActions'));
                const semantic=model.elements.find(e=>e.id===v.modelElementId);
                if(v.kind==='ObjectNode' && !/ActivityParameterNode$/.test(semantic?.metaClass || '')) {
                    const type=p.refOf(semantic?.attributes?.type);
                    const typeName=type ? p.derivedElementName(model,type,p.refOf) : v.style?.mdObjectTypeName;
                    const name=v.label || (semantic ? p.derivedElementName(model,semantic,p.refOf) : '');
                    expectedText.push(name+(typeName && display.SHOW_OBJECT_CLASS!=='false' ? (name ? ' : ' : ': ')+typeName : ''));
                    const stereotype=p.mdStereo(type || {stereotypes:p.mdSourceList(v,'mdObjectTypeStereotypes')});
                    if(stereotype && display.SECONDARY_IMAGE_AND_STEREOTYPE_DISPLAY_MODE!=='DO_NOT_DISPLAY') expectedText.push('«'+stereotype+'»');
                    const states=p.mdSourceList(v,'mdObjectStates');
                    if(states.length) expectedText.push('['+states.join(', ')+']');
                }
                const callouts=p.mdSourceList(v,'mdPropertyCallout');
                if(callouts.length) expectedText.push('allocatedTo',...callouts.map(row=>'«'+row.kind+'»'+(row.owner ? row.owner+'::' : '')+row.name));
                if(v.kind==='FlowConnector' && v.style?.mdSourceText) expectedText.push(v.style.mdSourceText);
                if (/^(?:Note|Comment)$/.test(v.kind) && typeof v.style?.mdSourceText === 'string') {
                    const sourceText = v.style.mdSourceText;
                    expectedText.push(/<(?:html|body|p|div|span|table)\b/i.test(sourceText)
                        ? new DOMParser().parseFromString(sourceText, 'text/html').body.textContent : sourceText);
                }
                for (const expected of expectedText) {
                    const matches = compact(actualText).includes(compact(expected));
                    textChecks.push({ id: v.id, expected, matches });
                    if (!matches) differences.push({ type: 'source-text', id: v.id, expected, actual: actualText });
                }
                if (p.isEdgeView(v)) {
                    const expected = p.dedupePts(p.edgePoints(v)).map(pt => [pt.x, pt.y]);
                    const line = group.querySelector('polyline');
                    const actual = line?.getAttribute('points').trim().split(/\s+/).map(s => s.split(',').map(Number));
                    if (!same(actual, expected) && !same(actual, [...expected].reverse())) differences.push({ type: 'route', id: v.id, expected, actual });
                    checked.push({ id: v.id, kind: v.kind, geometry: actual });
                } else {
                    const b = p.parseBounds(v.bounds);
                    const rect = [...group.children].find(n => n.localName === 'rect');
                    const actual = rect && ['x', 'y', 'width', 'height'].map(k => +rect.getAttribute(k));
                    const expected = b && [b.x, b.y, b.w, b.h];
                    if (rect && !same(actual, expected)) differences.push({ type: 'bounds', id: v.id, expected, actual });
                    checked.push({ id: v.id, kind: v.kind, geometry: actual || null, rx: rect?.getAttribute('rx') || '0',
                        text: [...group.querySelectorAll('text')].map(n => n.textContent),
                        formulaRows: p.mdSourceList(v, 'mdPartConstraintRows'),
                        textBounds: [...group.querySelectorAll('text')].map(n => ({ text: n.textContent, x: n.getAttribute('x'), y: n.getAttribute('y') })) });
                }
            }
            for (const group of groups) {
                const id = group.getAttribute('data-vid');
                if (id && !source.has(id)) differences.push({ type: 'extra-view', id });
            }
            const text = [...doc.querySelectorAll('text')].map(n => n.textContent);
            const itemFlowArrows=[...doc.querySelectorAll('[data-item-flow-arrow]')].map(node=>{
                const numbers=node.getAttribute('d').match(/-?\d+(?:\.\d+)?/g).map(Number);
                return {tip:numbers.slice(0,2),path:node.getAttribute('d')};
            });
            return { differences, checked, skipped, textChecks, text, itemFlowArrows, grid: !!doc.querySelector('[data-source-grid]'),
                title: document.querySelector('#viewer-title').textContent,
                displayedBuild: document.querySelector('#sb-build').textContent,
                modelUnchanged: JSON.stringify(model) === p.snapshot() };
        }, { model, manifest, svg });
        assert.equal(JSON.stringify(model), before);
        assert.ok(audit.modelUnchanged);
        assert.equal(audit.displayedBuild, build, 'The visible build label must match the audited source');
        assert.deepEqual(errors, []);
        const render = await browser.newPage({ viewport: { width: 1200, height: 1000 }, deviceScaleFactor: 1 });
        const referenceInfo = await render.evaluate(reference => {
            const doc = new DOMParser().parseFromString(reference, 'image/svg+xml');
            if (doc.querySelector('parsererror')) throw Error('Invalid reference SVG');
            const root = doc.documentElement, box = root.getAttribute('viewBox').split(/\s+/).map(Number);
            const itemFlowTriangles=[...root.querySelectorAll('polygon')].filter(n=>n.getAttribute('stroke')==='none' &&
                n.getAttribute('fill')!=='none' && !String(n.getAttribute('fill')).startsWith('url(')).map(n=>{
                const points=(n.getAttribute('points').match(/-?\d+(?:\.\d+)?/g)||[]).map(Number);
                const xs=points.filter((_,i)=>i%2===0),ys=points.filter((_,i)=>i%2===1);
                return {points,tip:points.slice(2,4),w:Math.max(...xs)-Math.min(...xs),h:Math.max(...ys)-Math.min(...ys)};
            }).filter(t=>t.points.length===8 && t.w>=8 && t.w<=11 && t.h>=8 && t.h<=11);
            return { viewBox: box, textCount: root.querySelectorAll('text').length, itemFlowTriangles,
                rectangles: [...root.querySelectorAll('rect')].map(n => ({ x: +n.getAttribute('x'), y: +n.getAttribute('y'),
                    w: +n.getAttribute('width'), h: +n.getAttribute('height'), rx: n.getAttribute('rx') || '0', fill: n.getAttribute('fill') })) };
        }, reference);
        const [x, y, width, height] = referenceInfo.viewBox;
        const remainingTips=referenceInfo.itemFlowTriangles.map(t=>t.tip);
        const itemFlowArrowChecks=audit.itemFlowArrows.map(arrow=>{
            const distances=remainingTips.map(t=>Math.hypot(arrow.tip[0]-t[0],arrow.tip[1]-t[1]));
            const distance=Math.min(...distances), index=distances.indexOf(distance);
            if(index>=0)remainingTips.splice(index,1);
            return {tip:arrow.tip,nearestOfficialTipDistance:distance,matches:distance<=1.6};
        });
        const hasConnectors=model.views.some(v=>v.diagramId===manifest.diagram.id && v.kind==='Connector');
        if(hasConnectors && audit.itemFlowArrows.length!==referenceInfo.itemFlowTriangles.length)
            audit.differences.push({type:'item-flow-arrow-count',actual:audit.itemFlowArrows.length,official:referenceInfo.itemFlowTriangles.length});
        for(const check of itemFlowArrowChecks)if(!check.matches)audit.differences.push({type:'item-flow-arrow-position',...check});
        assert.ok(Number.isInteger(width) && Number.isInteger(height));
        await render.setViewportSize({ width, height });
        for (const [name, value] of [['reference', reference], ['viewer-aligned', svg]]) {
            const aligned = await render.evaluate(({ value, name, x, y, width, height }) => {
                const root = new DOMParser().parseFromString(value, 'image/svg+xml').documentElement;
                root.setAttribute('width', width); root.setAttribute('height', height);
                root.setAttribute('viewBox', [x, y, width, height].join(' '));
                if (name === 'viewer-aligned') [...root.children].find(n => n.localName === 'g')?.removeAttribute('transform');
                return root.outerHTML;
            }, { value, name, x, y, width, height });
            fs.writeFileSync(path.join(outputDir, name + '.svg'), aligned);
            await render.setContent('<style>body{margin:0;background:white}</style>' + aligned);
            await render.evaluate(() => document.fonts.ready);
            await render.screenshot({ path: path.join(outputDir, name + '.png') });
        }
        const constraints = audit.checked.filter(v => v.rx === '5');
        const referenceCorners = constraints.map(v => ({ id: v.id,
            matchingReference: referenceInfo.rectangles.filter(r => r.fill === 'none' &&
                JSON.stringify([r.x, r.y, r.w, r.h]) === JSON.stringify(v.geometry)).map(r => r.rx) }));
        const report = { date: new Date().toISOString(), build, origin, appSha256: crypto.createHash('sha256').update(app).digest('hex'),
            diagram: manifest.diagram, counts: manifest.counts, inputs: manifest.inputs,
            capture: { origin: [x, y], pixels: [width, height], scale: 1, dpr: 1, crop: 'official SVG viewBox' },
            reference: { file: path.join(referenceDir, referenceFile), ...referenceInfo, corners: referenceCorners },
            sourceProjectDifferences: manifest.sourceProjectDifferences, sourceParsedDifferences: manifest.sourceParsedDifferences,
            ...audit, itemFlowArrowChecks, pageErrors: errors,
            limitations: [
                'Text checks cover source labels, constraint formulas, object types/stereotypes/states, state actions, callouts and flow letters, ignoring wrapping whitespace; other derived headers require visual review.',
                ...(referenceInfo.textCount ? [] : ['Official SVG converts text to paths; semantic text equality against the official SVG is not automatically verified.'])
            ] };
        fs.writeFileSync(path.join(outputDir, 'report.json'), JSON.stringify(report, null, 2));
        console.log(JSON.stringify({ build, counts: manifest.counts, sourceProjectDifferences: manifest.sourceProjectDifferences.length,
            sourceParsedDifferences: manifest.sourceParsedDifferences.length, renderDifferences: audit.differences,
            checked: audit.checked.length, skipped: audit.skipped.length, referenceTextCount: referenceInfo.textCount, referenceCorners, outputDir }, null, 2));
        assert.deepEqual(manifest.sourceProjectDifferences, []);
        assert.deepEqual(manifest.sourceParsedDifferences, []);
        assert.deepEqual(audit.differences, []);
    } finally { await browser.close(); }
}
main().catch(e => { console.error(e); process.exitCode = 1; });
