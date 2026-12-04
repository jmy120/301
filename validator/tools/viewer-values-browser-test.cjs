const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const {chromium} = require('C:/Users/MECHREVO/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root = path.resolve(__dirname, '../src/main/resources/static');
const fixture = path.resolve(process.argv[2] || path.join(__dirname, '../../_work/compartment-fix-20261112/distiller.parsed.json.enriched.json'));
const out = path.resolve(__dirname, '../../_work/values-compartment-20261119');
fs.mkdirSync(out, {recursive: true});
const model = JSON.parse(fs.readFileSync(fixture, 'utf8'));
const legacy = process.argv.includes('--legacy-cache');
if (legacy) for (const view of model.views) if (view.style) delete view.style.mdValuePropertyIds;
const diagram = model.diagrams.find(d => d.name === 'Decomposition of Activity Distill Water');
assert.ok(diagram, 'supply the distiller fixture with the reported diagram');
let app = fs.readFileSync(path.join(root, 'js/app.js'), 'utf8');
const boundary = app.lastIndexOf('if (document.readyState === "loading")');
assert.ok(boundary > 0);
app = app.slice(0, boundary) + `window.valuesTest = {
 snapshot:()=>JSON.stringify(currentModel),
 shapeWithFlags(id, flags) {
   const v=currentModel.views.find(v=>v.id===id), copy={...v,style:{...v.style}};
   copy.style.mdDisplayProperties=JSON.stringify({...mdSourceDisplay(v).properties,...flags});
   return shapeSvg(copy, refOf(v.modelElementId));
 }
};\n` + app.slice(boundary);

(async () => {
 const browser = await chromium.launch({executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true});
 try {
  const page = await browser.newPage({viewport: {width: 1440, height: 960}}), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(({model,diagram}) => {
   localStorage.setItem('sysml.currentModel', JSON.stringify(model));
   localStorage.setItem('sysml.openDocs', JSON.stringify({tabs: [{id:diagram.id,name:diagram.name}], active:diagram.id}));
  }, {model,diagram});
  await page.route('http://values.test/**', route => {
   const name = new URL(route.request().url()).pathname;
   if (name.startsWith('/api/')) return route.fulfill({json:{data:[]}});
   const file = path.join(root, name === '/' ? 'index.html' : name);
   if (!fs.existsSync(file)) return route.fulfill({status:404,body:''});
   let body = name === '/js/app.js' ? app : fs.readFileSync(file, 'utf8');
   if (name === '/') body = body.replace('<script src="js/workspace.js"></script>', '');
   return route.fulfill({contentType:name.endsWith('.js')?'text/javascript':name.endsWith('.css')?'text/css':'text/html',body});
  });
  await page.goto('http://values.test/');
  await page.waitForSelector('#viewer-svg');
  const original = await page.evaluate(() => valuesTest.snapshot());
  const expected = {
   Heat: ['dQ/dt'],
   H2O: ['water temp', 'specific heat', 'latent heat', 'water press', 'mass flow rate'],
   Residue: ['sludge temp', 'sludge press']
  };
  const checked = [];
  for (const [name,names] of Object.entries(expected)) {
   const element = model.elements.find(e=>e.name===name && e.stereotypes.includes('Block'));
   const view = model.views.find(v=>v.diagramId===diagram.id && v.modelElementId===element.id);
   if (!legacy) assert.equal(JSON.parse(view.style.mdValuePropertyIds).length, names.length, name+' source row classification');
   const shape = page.locator('g[data-vid="'+view.id+'"]');
   const rows = await shape.locator(':scope > text').allTextContents();
   assert.ok(rows.includes('values'), name+' values heading');
   const title = shape.locator('text').filter({hasText:/^values$/});
   assert.equal(await title.getAttribute('font-style'), 'italic');
   assert.equal(await title.getAttribute('text-anchor'), 'middle');
   for (const label of names) assert.equal(rows.filter(t=>t===label||t.startsWith(label+' : ')).length, 1, name+' '+label+' appears once');
   assert.ok(!rows.includes('properties'), name+' value properties must not be duplicated in ordinary properties');
   const bounds = view.bounds.split(',').map(Number), rect = shape.locator(':scope > rect').first();
   for (const [i,key] of ['x','y','width','height'].entries()) assert.equal(Number(await rect.getAttribute(key)), bounds[i], 'source '+key+' preserved');
   // These flags are independent in MagicDraw; ordinary attributes/properties must not suppress values.
   const shown = await page.evaluate(id=>valuesTest.shapeWithFlags(id,{SUPPRESS_CLASS_ATTRIBUTES:'true',SUPPRESS_PROPERTIES_COMPARTMENT:'true'}),view.id);
   for (const label of names) assert.ok(shown.includes(label), 'ordinary property suppression must retain '+label);
   const hidden = await page.evaluate(id=>valuesTest.shapeWithFlags(id,{SUPPRESS_VALUES_COMPARTMENT:'true'}),view.id);
   for (const label of names) assert.ok(!hidden.includes(label), 'explicit values suppression must hide '+label);
   checked.push({name,rows:names.length});
  }
  for (const width of [1440, 1280]) {
   await page.setViewportSize({width,height:960});
   await page.screenshot({path:path.join(out,'distiller-values-'+(legacy?'legacy-':'')+width+'.png')});
  }
  assert.equal(await page.evaluate(()=>valuesTest.snapshot()), original, 'all rendering leaves model semantics and geometry unchanged');
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({status:'PASS',mode:legacy?'legacy-cache':'source-enriched',diagram:diagram.name,checked,totalRows:8,sourceGeometryUnchanged:true,independentSuppression:true,errors}));
 } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
