const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('C:/Users/MECHREVO/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root=path.resolve(__dirname,'../src/main/resources/static'),out=path.resolve(__dirname,'../../_work/role-bridges-20261119');fs.mkdirSync(out,{recursive:true});
const model=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../../_work/compartment-fix-20261112/distiller.parsed.json.enriched.json'),'utf8'));
const view=model.views.find(v=>v.id==='_14_0_32d0110_1197401584078_925047_11409');assert.ok(view);
let app=fs.readFileSync(path.join(root,'js/app.js'),'utf8'),boundary=app.lastIndexOf('if (document.readyState === "loading")');assert.ok(boundary>0);
app=app.slice(0,boundary)+`window.roleBridges={props:id=>renderProps('relation',id),snapshot:()=>JSON.stringify(currentModel),
 load:m=>{currentModel=m;resetModelView();renderTree();openDiagram(m.diagrams[0]);},
 select:id=>{viewer.hl={kind:'relation',id};refreshDiagramMarks();},
 export:viewerSvgSource
};\n`+app.slice(boundary);
const synthetic={id:'bridge-drag',elements:[],relations:[{id:'h',relationOrigin:'semantic',metaClass:'uml:ControlFlow'},{id:'v',relationOrigin:'semantic',metaClass:'uml:ControlFlow'}],diagrams:[{id:'d',name:'交叉拱桥测试',type:'Activity Diagram'}],views:[
 {id:'frame',diagramId:'d',kind:'DiagramFrame',bounds:'0,0,420,320'},
 {id:'h',diagramId:'d',kind:'ControlFlow',modelElementId:'h',bounds:'50,150;350,150;'},
 {id:'v',diagramId:'d',kind:'Association',modelElementId:'v',bounds:'200,50;200,250;',style:{mdAssociationEnds:JSON.stringify([
  {at:'start',type:'a',navigable:'false',aggregation:'composite'},{at:'end',type:'b',navigable:'false'}])}}]};
(async()=>{const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});try{
 const page=await browser.newPage({viewport:{width:1600,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(({model,view})=>{localStorage.setItem('sysml.currentModel',JSON.stringify(model));localStorage.setItem('sysml.openDocs',JSON.stringify({tabs:[{id:view.diagramId,name:'hierarchy'}],active:view.diagramId}));},{model,view});
 await page.route('http://bridges.test/**',route=>{const name=new URL(route.request().url()).pathname;if(name.startsWith('/api/'))return route.fulfill({json:{data:[]}});const file=path.join(root,name==='/'?'index.html':name);if(!fs.existsSync(file))return route.fulfill({status:404,body:''});let body=name==='/js/app.js'?app:fs.readFileSync(file,'utf8');if(name==='/')body=body.replace('<script src="js/workspace.js"></script>','');return route.fulfill({contentType:name.endsWith('.js')?'text/javascript':name.endsWith('.css')?'text/css':'text/html',body});});
 await page.goto('http://bridges.test/');await page.waitForSelector('#viewer-svg');
 const original=await page.evaluate(()=>roleBridges.snapshot());
 await page.evaluate(id=>roleBridges.props(id),view.modelElementId);
 assert.equal(await page.locator('#association-role-picker').count(),0,'association itself does not guess/select a Role');
 assert.ok(!(await page.locator('#rtab-props').innerText()).includes('关联端属性'));
 assert.equal(await page.evaluate(()=>roleBridges.snapshot()),original);
 await page.evaluate(m=>roleBridges.load(m),synthetic);await page.locator('#btn-zoom-100').click();
 const before=await page.evaluate(()=>roleBridges.snapshot());
 const ink=()=>page.locator('g[data-vid="v"] > [data-edge-ink]');
 const crosses=()=>page.locator('g[data-vid="v"] [data-association-cross]');
 const crossPaths=()=>crosses().evaluateAll(nodes=>nodes.map(n=>n.getAttribute('d')));
 assert.equal(await crosses().count(),2);const originalCrosses=await crossPaths();
 assert.ok((await ink().getAttribute('d')).includes('A'));
 await page.evaluate(()=>roleBridges.select('v'));
 assert.equal(await page.locator('g[data-vid="v"] .diagram-status-mark path').getAttribute('d'),await ink().getAttribute('d'));
 assert.ok((await page.evaluate(()=>roleBridges.export())).includes('data-edge-ink'));
 assert.ok((await page.evaluate(()=>roleBridges.export())).includes('data-association-cross'));
 await page.screenshot({path:path.join(out,'crossing-bridge.png')});
 await page.locator('#btn-adjust-view').click();
 const point=await ink().evaluate(el=>{const m=el.getScreenCTM(),p=new DOMPoint(200,110).matrixTransform(m);return {x:p.x,y:p.y,scale:m.a};});
 await page.keyboard.down('Alt');await page.mouse.move(point.x,point.y);await page.mouse.down();await page.mouse.move(point.x+190*point.scale,point.y,{steps:8});
 await page.waitForTimeout(50);assert.ok(!(await ink().getAttribute('d')).includes('A'),'bridge disappears during drag when routes no longer cross');
 assert.equal(await crosses().count(),2);assert.notDeepEqual(await crossPaths(),originalCrosses,'both crosses follow the moving line during drag');
 const movingMark=page.locator('g[data-vid="v"] .diagram-status-mark path');
 if(await movingMark.count())assert.equal(await movingMark.first().getAttribute('d'),await ink().getAttribute('d'),'selection highlight follows live bridge geometry');
 await page.mouse.up();await page.keyboard.up('Alt');assert.ok(!(await ink().getAttribute('d')).includes('A'));
 await page.locator('#btn-adjust-undo').click();assert.ok((await ink().getAttribute('d')).includes('A'),'undo restores crossing bridge');
 assert.deepEqual(await crossPaths(),originalCrosses,'undo restores both crosses');
 await page.locator('#btn-adjust-redo').click();assert.ok(!(await ink().getAttribute('d')).includes('A'));
 await page.locator('#btn-adjust-reset').click();assert.ok((await ink().getAttribute('d')).includes('A'));
 assert.deepEqual(await crossPaths(),originalCrosses,'reset restores both crosses');
 assert.equal(await page.evaluate(()=>roleBridges.snapshot()),before);assert.deepEqual(errors,[]);
 console.log(JSON.stringify({status:'PASS',associationDoesNotGuessRole:true,crossingBridge:true,highlightAndExport:true,liveDragUndoRedoReset:true,modelUnchanged:true,errors}));
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
