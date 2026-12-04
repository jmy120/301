const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('C:/Users/MECHREVO/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root=path.resolve(__dirname,'../..'),out=path.join(root,'_work/association-selection-20261120');fs.mkdirSync(out,{recursive:true});
const model=JSON.parse(fs.readFileSync(path.join(root,'_work/source-notation-20261119/distiller.live.json'),'utf8'));
const diagramId='_15_1_32d0110_1215911736812_394888_6757';
const associationView=model.views.find(v=>v.id==='_15_1_32d0110_1215911737656_622928_15079');assert.ok(associationView);
const ends=JSON.parse(associationView.style.mdAssociationEnds),a5=ends.find(r=>r.name==='a5'),whole=ends.find(r=>r.id!==a5.id);
const roleViews=model.views.filter(v=>v.diagramId===diagramId&&v.kind==='Role');
const a5Glyph=roleViews.find(v=>v.modelElementId===a5.id),wholeGlyph=roleViews.find(v=>v.modelElementId===whole.id);
const a5Label=model.views.find(v=>v.diagramId===diagramId&&v.kind==='TextBox'&&v.modelElementId===a5.id);
assert.ok(a5Glyph&&wholeGlyph&&a5Label,'fixture has exact independent source Role and TextBox views');
const url=process.argv[2]||JSON.parse(fs.readFileSync(path.join(root,'_dev/preview/instance.json'),'utf8')).url;
(async()=>{const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});try{
 const page=await browser.newPage({viewport:{width:1700,height:1050}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(({model,diagramId})=>{localStorage.setItem('sysml.currentModel',JSON.stringify(model));localStorage.setItem('sysml.openDocs',JSON.stringify({tabs:[{id:diagramId,name:'Overview diagram of package 5. Refined'}],active:diagramId}));},{model,diagramId});
 await page.goto(url+'/index.html');await page.waitForSelector('#viewer-svg');assert.match(await page.locator('#sb-build').textContent(),/2026-11-20-08/);
 const group=id=>page.locator('#viewer-svg g[data-vid="'+id+'"]');
 const bounds=async v=>{const a=v.bounds.split(',').map(Number);return {x:a[0]+a[2]/2,y:a[1]+a[3]/2};};
 const clickAt=async p=>{const point=await page.evaluate(({x,y})=>{const m=document.querySelector('#viewer-svg > g').getScreenCTM(),q=new DOMPoint(x,y).matrixTransform(m);return {x:q.x,y:q.y};},p);await page.mouse.click(point.x,point.y);};
 const checkRole=async(roleId,typeName)=>{
  const typeKey=page.locator('#rtab-props .pk').filter({hasText:/^type$/});
  assert.equal(await typeKey.count(),1,'a role exposes one type');
  assert.equal((await typeKey.locator('..').locator('.pv').innerText()).trim(),typeName,'type is readable');
  assert.equal(await typeKey.locator('..').locator('.pv a').count(),1,'type links to its model object');
  assert.equal(await typeKey.locator('..').locator('.pv a').evaluate(a=>getComputedStyle(a).cursor),'pointer','diagram property references use click cursor');
  assert.equal((await page.locator('#rtab-props .pk').filter({hasText:/^ID$/}).locator('..').locator('.pv').innerText()).trim(),roleId,'selects the exact Property ID');
  assert.equal(await page.locator('#association-role-picker').count(),0,'there is no synthetic endpoint selector');
  assert.ok(!(await page.locator('#rtab-props').innerText()).includes('关联端属性'));
 };
 // Exact MagicDraw-owned TextBox and Role view bounds select the actual role property.
 await clickAt(await bounds(a5Label));await checkRole(a5.id,'Divert Feed');
 await page.screenshot({path:path.join(out,'a5-role-selected.png')});
 await clickAt(await bounds(wholeGlyph));await checkRole(whole.id,'Distill Water');
 await clickAt(await bounds(a5Glyph));await checkRole(a5.id,'Divert Feed');
 // Click the middle of the relationship body: it selects the Association, never guesses a role.
 const route=associationView.bounds.split(';').filter(Boolean).map(x=>x.split(',').map(Number));
 const longest=route.slice(1).map((p,i)=>({a:route[i],b:p,len:Math.hypot(p[0]-route[i][0],p[1]-route[i][1])})).sort((a,b)=>b.len-a.len)[0];
 await clickAt({x:(longest.a[0]+longest.b[0])/2,y:(longest.a[1]+longest.b[1])/2});
 assert.ok((await page.locator('#rtab-props').innerText()).includes('关系种类'));
 const checkAssociation=async()=>{
  assert.equal(await page.locator('#rtab-props [data-association-role-id]').count(),2,'line exposes both Roles separately');
  for(const end of ends){
   const role=page.locator('#rtab-props [data-association-role-id="'+end.id+'"]');
   const typeId=end.type,name=model.elements.find(e=>e.id===typeId).name;
   assert.equal(await role.locator('.pk').filter({hasText:/^type$/}).count(),1);
   assert.equal((await role.locator('[data-ref-id="'+typeId+'"]').innerText()).trim(),name,'each role has its own exact type');
   assert.equal(await role.locator('[data-ref-id="'+end.id+'"]').count(),1,'role links to its Property');
  }
 };
 await checkAssociation();await page.screenshot({path:path.join(out,'association-roles-types.png')});
 assert.equal(await page.locator('#association-role-picker').count(),0);
 for(const fraction of [.15,.85]){
  await clickAt({x:longest.a[0]+(longest.b[0]-longest.a[0])*fraction,y:longest.a[1]+(longest.b[1]-longest.a[1])*fraction});
  assert.ok((await page.locator('#rtab-props').innerText()).includes('关系种类'),'both halves of line select Association');
  await checkAssociation();
 }
 // Role labels remain on top of the transparent line hit stroke and association role views are not movable.
 await page.locator('#btn-adjust-view').click();await clickAt(await bounds(a5Label));await checkRole(a5.id,'Divert Feed');
 const hitRects=page.locator('[data-association-role-hit="true"][data-eid="'+a5.id+'"] rect');assert.ok(await hitRects.count()>=1);
 const expected=a5Glyph.bounds.split(',').map(Number),actual=await hitRects.evaluateAll(rs=>rs.map(r=>['x','y','width','height'].map(k=>+r.getAttribute(k))));assert.ok(actual.every(r=>JSON.stringify(r)===JSON.stringify(expected)),'all transparent hit areas use exact source Role geometry');
 // Move its attached classifier using native mouse input. The Role label and hit area follow live and after release.
 const anchor=model.views.find(v=>v.diagramId===diagramId&&v.modelElementId===a5.type&&v.kind!=='TextBox');assert.ok(anchor);
 const center=async v=>group(v.id).first().evaluate(g=>{const r=g.querySelector(':scope > rect')||g,b=r.getBBox(),p=new DOMPoint(b.x+b.width/2,b.y+b.height/2).matrixTransform(g.getScreenCTM());return {x:p.x,y:p.y};});
 const roleBefore=await center(a5Glyph),labelBefore=await center(a5Label);
 const start=await center(anchor);
 await page.keyboard.down('Alt');await page.mouse.move(start.x,start.y);await page.mouse.down();await page.mouse.move(start.x+45,start.y,{steps:8});
 const roleDuring=await center(a5Glyph),labelDuring=await center(a5Label);
 assert.ok(roleDuring.x-roleBefore.x>30,'Role hit follows moving node during drag');
 assert.ok(Math.abs((roleDuring.x-roleBefore.x)-(labelDuring.x-labelBefore.x))<1,'Role label follows its hit area live');
 await page.mouse.up();await page.keyboard.up('Alt');
 const roleAfter=await center(a5Glyph),labelAfter=await center(a5Label);
 assert.ok(Math.abs(roleAfter.x-roleDuring.x)<1,'Role hit does not jump on release');
 await page.mouse.click(labelAfter.x,labelAfter.y);await checkRole(a5.id,'Divert Feed');
 await page.locator('#btn-adjust-undo').click();
 assert.ok(Math.abs((await center(a5Glyph)).x-roleBefore.x)<1,'undo restores source role geometry');
 await page.locator('#btn-adjust-redo').click();
 assert.ok(Math.abs((await center(a5Glyph)).x-roleAfter.x)<1,'redo restores adjusted role geometry');
 await page.locator('#btn-adjust-reset').click();
 assert.ok(Math.abs((await center(a5Glyph)).x-roleBefore.x)<1,'reset restores exact original role geometry');
 // Exact association shown in the user's screenshot: a2 and the unnamed opposite Role.
 const screenshotView=model.views.find(v=>v.id==='_17_0_2_17530432_1338948454945_689911_14160');assert.ok(screenshotView);
 const screenshotPage=await browser.newPage({viewport:{width:1912,height:941}});
 screenshotPage.on('pageerror',e=>errors.push(e.message));
 await screenshotPage.addInitScript(({model,view})=>{localStorage.setItem('sysml.currentModel',JSON.stringify(model));localStorage.setItem('sysml.openDocs',JSON.stringify({tabs:[{id:view.diagramId,name:'autogenerated heirearchy Activity Distill Water (d.revised)'}],active:view.diagramId}));},{model,view:screenshotView});
 await screenshotPage.goto(url+'/index.html');await screenshotPage.waitForSelector('#viewer-svg');
 const p=await screenshotPage.evaluate(()=>{const p=new DOMPoint(560,277).matrixTransform(document.querySelector('#viewer-svg > g').getScreenCTM());return {x:p.x,y:p.y};});
 await screenshotPage.mouse.click(p.x,p.y);
 const screenshotRoles=JSON.parse(screenshotView.style.mdAssociationEnds);
 const drilldown=screenshotPage.locator('#viewer-svg g[data-diagram-id]').first();
 if(await drilldown.count())assert.equal(await drilldown.evaluate(g=>getComputedStyle(g).cursor),'pointer','nested diagram drilldown uses click cursor');
 for(const end of screenshotRoles){
  const role=screenshotPage.locator('[data-association-role-id="'+end.id+'"]');
  assert.equal(await role.count(),1,'screenshot association exposes each actual Role');
  assert.equal((await role.locator('[data-ref-id="'+end.type+'"]').innerText()).trim(),end.name==='a2'?'Boil Water':'Distill Water');
 }
 await screenshotPage.screenshot({path:path.join(out,'screenshot-a2-roles-types.png')});
 await screenshotPage.locator('[data-association-role-id="'+screenshotRoles[0].id+'"] [data-ref-id="'+screenshotRoles[0].id+'"]').click();
 assert.equal((await screenshotPage.locator('#rtab-props .pk').filter({hasText:/^ID$/}).locator('..').locator('.pv').innerText()).trim(),screenshotRoles[0].id,'Role link selects actual Property');
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({status:'PASS',sourceRoleAndLabelClicks:true,associationListsEachRoleType:true,userScreenshotA2Fixed:true,associationLineSelectsAssociation:true,noNearestEndInference:true,noFakeDropdown:true,exactRoleGeometry:true,roleTypeIsLink:true,adjustModePreservesRoleSelection:true,roleFollowsLiveDragUndoRedoReset:true,errors}));
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
