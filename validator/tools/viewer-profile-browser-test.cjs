const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { chromium } = require('C:/Users/MECHREVO/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root = path.resolve(__dirname, '../src/main/resources/static');
if (!process.argv[2]) throw new Error('Pass the source-enriched model JSON.');
const model = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const diagram = model.diagrams.find(d => d.type === 'Profile Diagram' && d.name === '元模型');
assert.ok(diagram);
const out = path.resolve(__dirname, '../../_work/profile-notation-20261122');
fs.mkdirSync(out, { recursive: true });
let app = fs.readFileSync(path.join(root, 'js/app.js'), 'utf8');
const boundary = app.lastIndexOf('if (document.readyState === "loading")');
assert.ok(boundary > 0);
app = app.slice(0, boundary) + `window.profileAudit={
 snapshot:()=>JSON.stringify(currentModel),
 all:()=>currentModel.diagrams.map(d=>({id:d.id,svg:buildDiagramSvg(d)}))
};\n` + app.slice(boundary);
(async () => {
 const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
 try {
  const page = await browser.newPage({viewport:{width:1760,height:950}}), errors=[];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(({model,diagram})=>{
   localStorage.setItem('sysml.currentModel',JSON.stringify(model));
   localStorage.setItem('sysml.openDocs',JSON.stringify({tabs:[{id:diagram.id,name:diagram.name}],active:diagram.id}));
  },{model,diagram});
  await page.route('http://profile.test/**', route=>{
   const n=new URL(route.request().url()).pathname;
   if(n.startsWith('/api/'))return route.fulfill({json:{data:[]}});
   const f=path.join(root,n==='/'?'index.html':n);
   if(!fs.existsSync(f))return route.fulfill({status:404,body:''});
   let body=n==='/js/app.js'?app:fs.readFileSync(f,'utf8');
   if(n==='/')body=body.replace('<script src="js/workspace.js"></script>','');
   return route.fulfill({contentType:n.endsWith('.js')?'text/javascript':n.endsWith('.css')?'text/css':'text/html',body});
  });
  await page.goto('http://profile.test/'); await page.waitForSelector('#viewer-svg');
  const original=await page.evaluate(()=>profileAudit.snapshot());
  const nodes=model.views.filter(v=>v.diagramId===diagram.id&&v.kind==='Stereotype');
  for(const view of nodes){
   const node=page.locator('g[data-vid="'+view.id+'"]');
   assert.ok((await node.textContent()).includes('[Property]'));
   const clipped=await node.evaluate(g=>{
    const rect=g.querySelector('rect').getBBox();
    return [...g.querySelectorAll(':scope > text')].filter(t=>{const b=t.getBBox();
     return b.x<rect.x-.5||b.x+b.width>rect.x+rect.width+.5||b.y<rect.y-.5||b.y+b.height>rect.y+rect.height+.5;
    }).map(t=>t.textContent);
   });
   assert.deepEqual(clipped,[], 'classifier text must fit its original bounds');
  }
  assert.equal(nodes.length,4);
  assert.ok((await page.locator('#viewer-svg').textContent()).includes('ValueProperty'));
  assert.ok(!(await page.locator('#viewer-svg').textContent()).includes('未命名'));
  const lines=page.locator('g[data-kind="relation"][data-vid] > polyline');
  const before=await lines.evaluateAll(ns=>ns.map(n=>n.getAttribute('points')));
  assert.equal(before.filter(p=>p.endsWith('171,104')).length,3);
  await page.screenshot({path:path.join(out,'profile-fixed.png')});
  await page.locator('#btn-adjust-view').click();
  const parent=nodes.find(v=>v.style.mdStereotypeName==='ValueProperty');
  const box=await page.locator('g[data-vid="'+parent.id+'"] > rect').first().boundingBox();
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2); await page.mouse.down();
  await page.mouse.move(box.x+box.width/2+35,box.y+box.height/2+20,{steps:8}); await page.mouse.up();
  const after=await lines.evaluateAll(ns=>ns.map(n=>n.getAttribute('points')));
  assert.notDeepEqual(after,before);
  assert.equal(new Set(after.map(p=>p.split(' ').at(-1))).size,1,'all branches follow the same parent attachment');
  assert.ok(after.every(p=>!p.endsWith('171,104')));
  await page.locator('#btn-adjust-undo').click();
  assert.deepEqual(await lines.evaluateAll(ns=>ns.map(n=>n.getAttribute('points'))),before);
  const all=await page.evaluate(()=>profileAudit.all());
  assert.equal(all.length,model.diagrams.length);
  for(const d of all)assert.doesNotMatch(d.svg, /(?:="|[ ,])(?:NaN|Infinity)(?:[ ,"])/,d.id);
  assert.equal(await page.evaluate(()=>profileAudit.snapshot()),original);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({diagrams:all.length,stereotypes:nodes.length,sharedBranches:before.length,screenshot:path.join(out,'profile-fixed.png')}));
  console.log('PASS Profile source names, base labels, original bounds, shared triangle routes, real parent drag/undo, all diagrams and unchanged semantic model');
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
