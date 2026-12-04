const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('C:/Users/MECHREVO/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root=path.resolve(__dirname,'../src/main/resources/static'),out=path.resolve(__dirname,'../../_work/compartment-fix-20261112');
const model=JSON.parse(fs.readFileSync(path.join(out,'distiller.parsed.json.enriched.json'),'utf8'));
const diagram=model.diagrams.find(d=>d.name==='power station breakdown'),heatId='_12_1_32d0110_1177786591421_985124_3385';
let app=fs.readFileSync(path.join(root,'js/app.js'),'utf8'),boundary=app.lastIndexOf('if (document.readyState === "loading")');
app=app.slice(0,boundary)+`window.presentationTest={origin:()=>{const m=document.querySelector('#viewer-svg > g').getScreenCTM();return {a:m.a,b:m.b,c:m.c,d:m.d,e:m.e,f:m.f};},snapshot:()=>JSON.stringify(currentModel),clearIssues:()=>{currentIssues=[];refreshDiagramMarks();},issue:()=>{currentIssues=[{elementId:'_12_1_32d0110_1176323434640_398320_3731',severity:'ERROR'}];refreshDiagramMarks();}};\n`+app.slice(boundary);
(async()=>{
 const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
 try{
 const page=await browser.newPage({viewport:{width:1440,height:950}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(({model,diagram})=>{localStorage.setItem('sysml.currentModel',JSON.stringify(model));localStorage.setItem('sysml.openDocs',JSON.stringify({tabs:[{id:diagram.id,name:diagram.name}],active:diagram.id}));},{model,diagram});
 await page.route('http://presentation.test/**',route=>{
  const n=new URL(route.request().url()).pathname;
  if(n.startsWith('/api/'))return route.fulfill({json:{data:[]}});
  const f=path.join(root,n==='/'?'index.html':n);if(!fs.existsSync(f))return route.fulfill({status:404,body:''});
  let body=n==='/js/app.js'?app:fs.readFileSync(f,'utf8');if(n==='/')body=body.replace('<script src="js/workspace.js"></script>','');
  return route.fulfill({contentType:n.endsWith('.js')?'text/javascript':n.endsWith('.css')?'text/css':'text/html',body});
 });
 await page.goto('http://presentation.test/');await page.waitForSelector('#viewer-svg');
 const original=await page.evaluate(()=>presentationTest.snapshot());
 const heat=page.locator('g[data-vid="'+heatId+'"]');
 const rows=await heat.locator(':scope > text').allTextContents();
 for(const text of ['constraints','{c in.temp<=60}','{c out.temp<=90}','{h in.temp<=120}','{h out.temp<=120}'])assert.ok(rows.includes(text),'missing source constraint '+text);
 for(const v of model.views.filter(v=>v.diagramId===diagram.id&&['Class'].includes(v.kind))){
  const g=page.locator('g[data-vid="'+v.id+'"]');assert.doesNotMatch(await g.textContent(),/ports| : Fluid/,'source-hidden port compartments must stay hidden');
  assert.equal(await g.locator(':scope > rect').first().getAttribute('stroke'),'#000000');
 }
 assert.equal(await heat.locator('text').filter({hasText:/^constraints$/}).getAttribute('font-style'),'italic');
 const cursor=await heat.evaluate(n=>getComputedStyle(n).cursor);assert.equal(cursor,'default');
 assert.equal(await page.locator('#viewer-stage').evaluate(n=>getComputedStyle(n).cursor),'default');
 async function at(x,y){return page.evaluate(({x,y})=>{const m=presentationTest.origin();return{x:x*m.a+y*m.c+m.e,y:x*m.b+y*m.d+m.f};},{x,y});}
 const click=async(x,y)=>{const p=await at(x,y);await page.mouse.click(p.x,p.y);};
 await click(420,190);assert.ok(await heat.locator('.diagram-status-mark [stroke="#111111"]').count());
 await click(805,290);assert.equal(await page.locator('.diagram-status-mark [stroke="#111111"]').count(),0,'paper blank click clears selected black frame');
 await click(420,190);await click(5,240);assert.equal(await page.locator('.diagram-status-mark [stroke="#111111"]').count(),0,'diagram frame border counts as blank');
 await page.evaluate(()=>presentationTest.issue());await click(420,190);assert.ok(await heat.locator('.diagram-status-mark [stroke="#111111"]').count());
 await click(805,290);assert.equal(await page.locator('.diagram-status-mark [stroke="#111111"]').count(),0);assert.ok(await heat.locator('.diagram-status-mark [stroke="#d62828"]').count(),'persistent validation marks stay visible after deselection');
 await page.locator('#btn-adjust-view').click();await click(420,190);await click(805,290);assert.equal(await page.locator('.diagram-status-mark [stroke="#111111"]').count(),0);
 assert.equal(await page.evaluate(()=>presentationTest.snapshot()),original);assert.deepEqual(errors,[]);
 await page.locator('#btn-adjust-view').click();
 await page.evaluate(()=>presentationTest.clearIssues());
 await page.screenshot({path:path.join(out,'power-station-fixed.png')});
 console.log('PASS source inherited/local display flags, real four constraint rows, hidden ports, source pen, arrow cursor, blank/frame clicks clear selection, persistent issue marks, edit-mode deselection and unmodified model');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
