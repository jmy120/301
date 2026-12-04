const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('C:/Users/MECHREVO/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');

const root = path.resolve(__dirname, '../src/main/resources/static');
const fixture = process.argv[2];
if (!fixture) throw new Error('Pass a model JSON imported from the source XMI.');
const model = JSON.parse(fs.readFileSync(fixture, 'utf8'));
const diagram = model.diagrams.find(d => d.name === 'Distiller' && d.type === 'Internal Block Diagram');
assert.ok(diagram, 'Distiller internal block diagram exists');
const screenshot = path.resolve(process.env.TEMP, 'viewer-regression-distiller-fixed-20261122/browser/distiller-ibd.png');
fs.mkdirSync(path.dirname(screenshot), { recursive: true });

let app = fs.readFileSync(path.join(root, 'js/app.js'), 'utf8');
const boundary = app.lastIndexOf('if (document.readyState === "loading")');
assert.ok(boundary > 0);
app = app.slice(0, boundary) + `window.flowPortAudit={render(model,id){currentModel=model;return buildDiagramSvg(model.diagrams.find(d=>d.id===id));},show(model,id){currentModel=model;showDiagram(model.diagrams.find(d=>d.id===id));}};\n` + app.slice(boundary);

(async()=>{
 const browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1500,height:1000}}),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('http://labels.test/**',route=>{
    const name=new URL(route.request().url()).pathname;
    if(name.startsWith('/api/'))return route.fulfill({json:{data:[]}});
    const file=path.join(root,name==='/'?'index.html':name);
    if(!fs.existsSync(file))return route.fulfill({status:404,body:''});
    let body=name==='/js/app.js'?app:fs.readFileSync(file,'utf8');
    if(name==='/')body=body.replace('<script src="js/workspace.js"></script>','');
    return route.fulfill({contentType:name.endsWith('.js')?'text/javascript':name.endsWith('.css')?'text/css':'text/html',body});
  });
  await page.goto('http://labels.test/');
  const result=await page.evaluate(model=>{
    const before=JSON.stringify(model);
    const ibd=model.diagrams.find(d=>d.name==='Distiller'&&d.type==='Internal Block Diagram');
    const types=model.diagrams.find(d=>d.name==='value types for distiller');
    const parse=svg=>{const doc=new DOMParser().parseFromString(svg,'image/svg+xml');if(doc.querySelector('parsererror'))throw new Error('Invalid SVG');return doc;};
    const ibdSvg=flowPortAudit.render(model,ibd.id), ibdDoc=parse(ibdSvg);
    const namesSvg=flowPortAudit.render(model,types.id), namesDoc=parse(namesSvg);
    const sourcePortViews=model.views.filter(v=>v.diagramId===ibd.id&&v.kind==='Port');
    let checked=0;
    for(const view of sourcePortViews){
      const labels=JSON.parse(view.style.mdSourceLabels);
      const groups=Array.from(ibdDoc.querySelectorAll('.source-port-label')).filter(g=>g.getAttribute('data-label-for')===view.id);
      if(labels.length!==groups.length)throw new Error('Missing source port label: '+view.id);
      labels.forEach((label,index)=>{
        const box=label.bounds.split(',').map(Number),text=groups[index].querySelector('text');
        if(text.textContent!==label.text)throw new Error('Source text mismatch');
        if(Number(text.getAttribute('x'))!==box[0]+box[2]/2||Number(text.getAttribute('y'))!==box[1]+10)throw new Error('Source label position mismatch');
        checked++;
      });
    }
    const limitations=model.diagrams.filter(d=>/(?:Matrix|Table)$/.test(d.type)).map(d=>{
      flowPortAudit.show(model,d.id);
      if(!document.querySelector('[data-viewer-limitation]'))throw new Error('Missing table notice');
      if(!document.querySelector('#viewer-title').textContent.includes('尚未支持'))throw new Error('Missing title notice');
      return d.name;
    });
    return {ibdSvg,namesSvg,portViews:sourcePortViews.length,labelsChecked:checked,
       typeNames:Array.from(namesDoc.querySelectorAll('text')).map(t=>t.textContent),
       hiddenDirectionShown:ibdDoc.documentElement.textContent.includes('{direction'),
       unchanged:before===JSON.stringify(model),limitations};
  },model);
  for(const name of ['Real','˚C','Pa'])assert.ok(result.typeNames.includes(name),name);
  assert.ok(!result.typeNames.includes('未命名'));
  assert.equal(result.hiddenDirectionShown,false);assert.equal(result.unchanged,true);
  assert.equal(result.portViews,22);assert.equal(result.limitations.length,7);assert.deepEqual(errors,[]);
  await page.evaluate(({model,id})=>flowPortAudit.show(model,id),{model,id:diagram.id});
  await page.locator('#btn-adjust-view').click();
  const labelView='_15_1_32d0110_1215922377156_229969_28152';
  const portRect=page.locator('g[data-vid="'+labelView+'"] > rect').first();
  const portBox=await portRect.boundingBox();
  assert.ok(portBox);
  const initialLabel=await page.locator('.source-port-label[data-label-for="'+labelView+'"]').first().boundingBox();
  await page.keyboard.down('Alt');
  await page.mouse.move(portBox.x+1,portBox.y+1);await page.mouse.down();
  await page.mouse.move(portBox.x+21,portBox.y+11,{steps:6});
  const liveLabel=await page.locator('.source-port-label[data-label-for="'+labelView+'"]').first().boundingBox();
  assert.ok(Math.abs(liveLabel.x-initialLabel.x)>5,'source label follows during native mouse drag');
  await page.mouse.up();await page.keyboard.up('Alt');
  const committedLabel=await page.locator('.source-port-label[data-label-for="'+labelView+'"]').first().boundingBox();
  assert.ok(Math.abs(committedLabel.x-initialLabel.x)>5,'source label stays with port after release');
  await page.locator('#btn-adjust-undo').click();
  const restoredLabel=await page.locator('.source-port-label[data-label-for="'+labelView+'"]').first().boundingBox();
  assert.ok(Math.abs(restoredLabel.x-initialLabel.x)<0.5,'undo restores the source label');
  const shotPage=await browser.newPage({viewport:{width:1500,height:1000}});
  for(const [name,markup] of [['distiller-ibd',result.ibdSvg],['value-types',result.namesSvg]]){
    await shotPage.setContent('<style>body{margin:0;background:#fff}svg{width:1480px;height:auto}</style>'+markup);
    await shotPage.screenshot({path:path.join(path.dirname(screenshot),name+'.png'),fullPage:true});
  }
  assert.deepEqual(errors,[]);
  const summary={status:'PASS',portViews:result.portViews,labelsChecked:result.labelsChecked,sourceNames:['Real','˚C','Pa'],unsupportedTablesDisclosed:result.limitations.length,modelUnchanged:result.unchanged,nativePortDragAndUndo:true,errors};
  fs.writeFileSync(path.join(path.dirname(screenshot),'browser-result.json'),JSON.stringify(summary,null,2));
  console.log(JSON.stringify(summary));
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
