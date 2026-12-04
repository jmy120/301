const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('C:/Users/MECHREVO/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const [output, ...inputs] = process.argv.slice(2);
assert.ok(output && inputs.length && inputs.length % 2 === 0,
    'Usage: node magicdraw-tree-browser-test.cjs output-directory model.json native-directory [model.json native-directory ...]');
fs.mkdirSync(output, {recursive:true});
const root = path.resolve(__dirname, '../src/main/resources/static');
let app = fs.readFileSync(process.env.VIEWER_APP_SOURCE || path.join(root, 'js/app.js'), 'utf8');
const boundary = app.lastIndexOf('if (document.readyState === "loading")');
assert.ok(boundary > 0);
app = app.slice(0, boundary) + `window.treeTest = {
    load(model) { currentModel = model; }, buildDiagramSvg, temporaryViews, temporaryLayout, edgeOf
}; })();`;

(async () => {
    const browser = await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless:true});
    const reports = [], errors = [];
    try {
        const page = await browser.newPage({viewport:{width:1600,height:1000}, deviceScaleFactor:1});
        page.on('pageerror', e => errors.push(e.message));
        await page.route('http://tree.test/**', route => {
            const name = new URL(route.request().url()).pathname;
            if (name === '/js/app.js') return route.fulfill({contentType:'text/javascript',body:app});
            const file = path.join(root, name === '/' ? 'index.html' : name);
            if (!fs.existsSync(file)) return route.fulfill({status:404,body:''});
            const body = fs.readFileSync(file,'utf8').replace('<script src="js/workspace.js"></script>','');
            return route.fulfill({contentType:name.endsWith('.js')?'text/javascript':name.endsWith('.css')?'text/css':'text/html', body});
        });
        for (let i = 0; i < inputs.length; i += 2) {
            const model = JSON.parse(fs.readFileSync(inputs[i], 'utf8'));
            const nativeDir = inputs[i+1], native = JSON.parse(fs.readFileSync(path.join(nativeDir,'native-render.json'),'utf8'));
            await page.goto('http://tree.test/');
            for (const diagram of native.filter(d => d.symbols.some(s => s.connectors))) {
                const nativeSvg = fs.readFileSync(path.join(nativeDir,diagram.svg), 'utf8');
                const result = await page.evaluate(({model, diagram, nativeSvg}) => {
                    const t = window.treeTest, failures = [], before = JSON.stringify(model);
                    const check = (value, message) => { if (!value) failures.push(message); };
                    const equal = (a,b) => JSON.stringify(a) === JSON.stringify(b);
                    const samePath = (a,b) => equal(a,b) || equal(a,[...b].reverse());
                    const nums = s => (String(s).match(/-?\d*\.?\d+/g)||[]).map(Number);
                    const points = s => {const n=nums(s), p=[];for(let i=0;i<n.length;i+=2)p.push(n.slice(i,i+2));return p;};
                    t.load(model);
                    const d = model.diagrams.find(d => d.id === diagram.id), svg = t.buildDiagramSvg(d);
                    const actual = new DOMParser().parseFromString(svg,'image/svg+xml');
                    const original = new DOMParser().parseFromString(nativeSvg,'image/svg+xml');
                    check(!actual.querySelector('parsererror'), 'invalid SVG');
                    const trees = diagram.symbols.filter(s => s.connectors), index = new Map(diagram.symbols.map(s => [s.id,s]));
                    const nativeLines = [...original.querySelectorAll('line')].map(n => [[+n.getAttribute('x1'),+n.getAttribute('y1')],[+n.getAttribute('x2'),+n.getAttribute('y2')]]);
                    let branches = 0;
                    for (const tree of trees) {
                        const groups = [...actual.querySelectorAll('[data-source-tree]')].filter(n => n.getAttribute('data-source-tree') === tree.id);
                        check(groups.length === 1, tree.id + ': shared tree count ' + groups.length);
                        const group = groups[0]; if (!group) continue;
                        const stem = points(group.querySelector('[data-tree-stem]').getAttribute('d'));
                        const bar = points(group.querySelector('[data-tree-bar]').getAttribute('d'));
                        check(samePath(stem,tree.paths[0]), tree.id + ': native stem mismatch');
                        check(samePath(bar,tree.paths[1]), tree.id + ': native bar mismatch');
                        check(nativeLines.some(line => samePath(line,stem)), tree.id + ': stem absent from native SVG');
                        check(nativeLines.some(line => samePath(line,bar)), tree.id + ': bar absent from native SVG');
                        const polygon = group.querySelector('polygon'), circle = group.querySelector('circle');
                        if (polygon) {
                            const value = points(polygon.getAttribute('points'));
                            check([...original.querySelectorAll('polygon')].some(n => equal(points(n.getAttribute('points')),value)), tree.id + ': native triangle mismatch');
                        } else if (circle) {
                            const x=+circle.getAttribute('cx'), y=+circle.getAttribute('cy'), r=+circle.getAttribute('r');
                            check([...original.querySelectorAll('circle,ellipse')].some(n => +n.getAttribute('cx')===x && +n.getAttribute('cy')===y &&
                                +(n.getAttribute('r')||n.getAttribute('rx'))===r && +(n.getAttribute('r')||n.getAttribute('ry'))===r), tree.id+': native containment circle mismatch');
                            check(nativeLines.some(n=>samePath(n,[[x-r,y],[x+r,y]])) && nativeLines.some(n=>samePath(n,[[x,y-r],[x,y+r]])), tree.id+': native cross mismatch');
                        } else check(false, tree.id + ': missing decoration');
                        for (const id of tree.connectors) {
                            const branch = index.get(id); if (!branch.visible) continue;
                            branches++;
                            const relation = [...actual.querySelectorAll('g[data-kind="relation"][data-vid]')].find(n => n.getAttribute('data-vid') === id);
                            const ink = relation?.querySelector('[data-edge-ink]');
                            check(!!ink, id + ': missing branch'); if (!ink) continue;
                            const route=ink.getAttribute('d');
                            check(!/[ACQSTHVZ]/i.test(route), id + ': unexpected curve or path command');
                            check(samePath(points(route),branch.paths[0]), id + ': native branch mismatch');
                            check(!ink.hasAttribute('marker-end')&&!ink.hasAttribute('marker-start'),id+': repeated parent decoration');
                        }
                    }
                    const tree=trees[0], state=t.temporaryLayout(d.id);
                    state.offsets.set(tree.baseViewId,{x:20,y:10}); state.revision++;
                    const adjusted=t.temporaryViews(d).filter(v=>tree.connectors.includes(v.id));
                    for(const view of adjusted) {
                        const end=t.edgeOf(view,new Map()).pts.at(-1);
                        check(equal([end.x,end.y],[tree.verticalBarX+20,tree.verticalBarY+10]),view.id+': parent drag attachment');
                    }
                    state.offsets.clear(); state.revision++;
                    check(t.buildDiagramSvg(d)===svg,'restore changed original rendering');
                    check(JSON.stringify(model)===before,'modified parsed model');
                    return {id:d.id,name:d.name,trees:trees.length,branches,failures,svg};
                }, {model, diagram, nativeSvg});
                const svg = result.svg; delete result.svg;
                reports.push({input:inputs[i], ...result});
                fs.writeFileSync(path.join(output, diagram.id+'.viewer.svg'), svg);
                await page.evaluate(({svg,nativeSvg}) => {
                    const parse = s => new DOMParser().parseFromString(s,'image/svg+xml').documentElement;
                    const original=parse(nativeSvg), actual=parse(svg), box=original.getAttribute('viewBox'), dims=box.split(/\s+/).map(Number);
                    actual.querySelector(':scope > g')?.removeAttribute('transform');
                    document.body.innerHTML=''; document.body.style.cssText='margin:0;display:flex;background:white;width:max-content;';
                    for(const [label,item] of [['MagicDraw native',original],['Viewer',actual]]) {
                        const panel=document.createElement('section'), title=document.createElement('div');
                        panel.style.cssText='padding:8px;border-right:1px solid #ccc;';title.textContent=label; title.style.cssText='font:14px Arial;height:24px';
                        item.setAttribute('viewBox',box);item.setAttribute('width',dims[2]);item.setAttribute('height',dims[3]);
                        // The viewer's white backdrop is viewport-relative; the page is already white.
                        if(item===actual)item.querySelector(':scope > rect')?.remove();
                        panel.append(title,document.importNode(item,true));document.body.append(panel);
                    }
                }, {svg,nativeSvg});
                await page.screenshot({path:path.join(output,diagram.id+'.compare.png'),fullPage:true});
                console.log(JSON.stringify(result));
            }
        }
        fs.writeFileSync(path.join(output,'tree-browser-report.json'),JSON.stringify(reports,null,2));
        assert.deepEqual(errors,[]);
        for(const report of reports)assert.deepEqual(report.failures,[],report.name);
        console.log('PASS native tree coordinates, decorations, branches, parent movement, source immutability and restore');
    } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode=1; });
