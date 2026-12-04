const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const {chromium} = require('C:/Users/MECHREVO/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root = path.resolve(__dirname, '../src/main/resources/static');
const out = path.resolve(__dirname, '../../_work/label-spacing-20261114');
fs.mkdirSync(out, {recursive:true});
let app = fs.readFileSync(path.join(root, 'js/app.js'), 'utf8');
const boundary = app.lastIndexOf('if (document.readyState === "loading")');
app = app.slice(0,boundary) + `window.labelTest = {
 load(m) { currentModel=m; return m.diagrams.map(d=>({id:d.id,name:d.name,svg:buildDiagramSvg(d)})); },
 host() { MD_HOSTS=[{x:0,y:0,w:100,h:100},{x:0,y:0,w:200,h:30}]; return mdHostOf(45,10,10,10); }
}; })();`;
(async()=>{
 const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
 try {
 const page=await browser.newPage({viewport:{width:1500,height:1000}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('http://labels.test/**',route=>{
  const n=new URL(route.request().url()).pathname;
  if(n.startsWith('/api/'))return route.fulfill({json:{data:[]}});
  const f=path.join(root,n==='/'?'index.html':n);
  if(!fs.existsSync(f))return route.fulfill({status:404,body:''});
  let body=n==='/js/app.js'?app:fs.readFileSync(f,'utf8');
  if(n==='/')body=body.replace('<script src="js/workspace.js"></script>','');
  return route.fulfill({contentType:n.endsWith('.js')?'text/javascript':n.endsWith('.css')?'text/css':'text/html',body});
 });
 await page.goto('http://labels.test/');
 assert.equal(await page.evaluate(()=>labelTest.host().w),200,'choose smallest area, not smallest width');
 const fixture={id:'ports',elements:[{id:'host',name:'模块标题',metaClass:'uml:Class',stereotypes:['Block']}],relations:[],diagrams:[{id:'d',name:'四侧端口',type:'Internal Block Diagram'}],views:[{id:'host-v',modelElementId:'host',diagramId:'d',kind:'Class',bounds:'220,220,180,42'}]};
 for(const [i,box] of ['215,236,10,10','395,236,10,10','305,215,10,10','305,257,10,10','330,257,10,10'].entries()){
  fixture.elements.push({id:'p'+i,name:'端口'+i+'：完整名称',metaClass:'uml:Port',stereotypes:['proxy']});
  fixture.views.push({id:'p-v'+i,modelElementId:'p'+i,diagramId:'d',kind:'Port',bounds:box});
 }
 const measure=()=>page.evaluate(()=>{
  const labels=[...document.querySelectorAll('.fallback-port-label')];
  const titles=[...document.querySelectorAll('[data-vid] > text')];
  const overlap=(a,b)=>Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x)>3 && Math.min(a.y+a.height,b.y+b.height)-Math.max(a.y,b.y)>2.5;
  const collisions=[];
  for(let i=0;i<labels.length;i++){
   const a=labels[i].getBBox();
   for(let j=i+1;j<labels.length;j++)if(overlap(a,labels[j].getBBox()))collisions.push([i,j]);
   for(const title of titles)if(overlap(a,title.getBBox()))collisions.push([i,title.textContent]);
  }
  return {labels:labels.length,collisions};
 });
 const render=async model=>{
  const before=JSON.stringify(model);
  const rendered=await page.evaluate(model=>labelTest.load(model),model);
  assert.equal(JSON.stringify(model),before);
  for(const r of rendered)assert.ok(!await page.evaluate(svg=>new DOMParser().parseFromString(svg,'image/svg+xml').querySelector('parsererror')!==null,r.svg),r.id);
  return rendered;
 };
 const [synthetic]=await render(fixture);
 await page.evaluate(svg=>{document.body.innerHTML=svg;},synthetic.svg);
 const test=await measure();assert.equal(test.labels,5);assert.deepEqual(test.collisions,[]);
 for(let i=0;i<5;i++)assert.ok((await page.locator('body').textContent()).includes('端口'+i+'：完整名称'));
 await page.screenshot({path:path.join(out,'four-side-ports.png')});
 const model=JSON.parse(fs.readFileSync(process.argv[2] || path.resolve(__dirname,'../../_work/model.json'),'utf8'));
 const diagrams=await render(model), report=[];
 for(const d of diagrams.filter(d=>/中高轨/.test(d.name))){
  await page.evaluate(svg=>{document.body.innerHTML=svg;},d.svg);
  const result=await measure();assert.deepEqual(result.collisions,[],d.name+' '+d.id);
  report.push({id:d.id,...result});
  await page.screenshot({path:path.join(out,d.id+'.png')});
 }
 assert.ok(report.length>=2);
 assert.deepEqual(errors,[]);
 fs.writeFileSync(path.join(out,'verification.json'),JSON.stringify({synthetic:test,validDiagrams:diagrams.length,real:report,errors},null,2));
 console.log(JSON.stringify({synthetic:test,validDiagrams:diagrams.length,real:report,errors},null,2));
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
