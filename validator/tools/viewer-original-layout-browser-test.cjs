const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('C:/Users/MECHREVO/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root = path.resolve(__dirname, '../src/main/resources/static');
let app = fs.readFileSync(process.env.VIEWER_APP_SOURCE || path.join(root, 'js/app.js'), 'utf8');
const boundary = app.lastIndexOf('if (document.readyState === "loading")');
assert.ok(boundary > 0);
app = app.slice(0, boundary) + `window.layoutTest = {
  load(model) { currentModel = model; return model.diagrams.map(d => ({id:d.id, svg:buildDiagramSvg(d)})); },
  edgePoints, isEdgeView, isEndpointGlyph, isHiddenClassifierAttributeView, dedupePts, parseBounds,
  edgeLabelSvg,
  show(diagram) { showDiagram(diagram); },
  highlight(id) { currentIssues = [{elementId:id,severity:'WARNING'}]; focusedIssueIndex = 0; viewer.hl = {kind:'element',id}; refreshDiagramMarks(); },
  port(obstacles) { MD_PLACED = obstacles; MD_TEXTS = obstacles; MD_GLYPHS = obstacles; MD_SEGS = [];
    MD_BOX_GRID = null;
    return mdPortLabel('left', 95, 130, 10, 10, 'port : Type', 'proxy', {x:100,y:100,w:200,h:180}); }
}; })();`;
(async () => {
 const browser = await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
 try {
  const page = await browser.newPage({viewport:{width:1766,height:950}});
  const errors=[]; page.on('pageerror', e=>errors.push(e.message));
  await page.route('http://layout.test/**', route => {
   const name=new URL(route.request().url()).pathname;
   if(name==='/js/app.js')return route.fulfill({contentType:'text/javascript',body:app});
   const file=path.join(root,name==='/'?'index.html':name);
   if(!fs.existsSync(file))return route.fulfill({status:404,body:''});
   let body=fs.readFileSync(file,'utf8');
   if(name==='/')body=body.replace('<script src="js/workspace.js"></script>','');
   return route.fulfill({contentType:name.endsWith('.js')?'text/javascript':name.endsWith('.css')?'text/css':'text/html',body});
  });
  await page.goto('http://layout.test/');
  const fixture={id:'source-layout', elements:[{id:'a',metaClass:'uml:Class',name:'A',stereotypes:['Block']},{id:'b',metaClass:'uml:Class',name:'B',stereotypes:['Block']},{id:'package',metaClass:'uml:Package',name:'Package'}],relations:[],diagrams:[{id:'d',name:'Source layout',type:'Activity Diagram'}],views:[
   {id:'frame',diagramId:'d',kind:'DiagramFrame',presentationKind:'diagram-structure',bounds:'5,5,900,700'},
   {id:'a-view',diagramId:'d',kind:'Class',modelElementId:'a',bounds:'100,100,200,180'},
   {id:'b-view',diagramId:'d',kind:'Class',modelElementId:'b',bounds:'200,160,200,180'},
   {id:'h',diagramId:'d',kind:'ControlFlow',bounds:'40,420;700,420;'},
   {id:'v',diagramId:'d',kind:'ControlFlow',bounds:'350,350;350,620;'},
   {id:'overlap',diagramId:'d',kind:'ControlFlow',bounds:'150,420;750,420;'},
   {id:'diag',diagramId:'d',kind:'ControlFlow',bounds:'40,350;700,620;'},
   {id:'bends',diagramId:'d',kind:'ControlFlow',bounds:'40,550;100,480;100,540;700,540;'},
   {id:'tiny',diagramId:'d',kind:'ControlFlow',waypoints:'40,550;40.001,550.001;100,580;'},
   {id:'over-node',diagramId:'d',kind:'ControlFlow',bounds:'40,240;700,240;'},
   {id:'anchor-over-node',diagramId:'d',kind:'NoteAnchor',bounds:'40,270;700,270;'},
   {id:'missing',diagramId:'d',kind:'ControlFlow'},
   {id:'package-view',diagramId:'d',kind:'Package',modelElementId:'package',bounds:'500,400,250,100'},
   {id:'package-import',diagramId:'d',kind:'PackageImport',bounds:'700,350;700,400;'},
   {id:'plain-note',diagramId:'d',kind:'Note',bounds:'500,80,250,70',style:{mdSourceText:'nodes <<block>> and <T>\nq < limit & rate > 0'}},
   {id:'rich-note',diagramId:'d',kind:'Note',bounds:'500,170,250,60',style:{mdSourceText:'<html><body><p><b>Bold</b> <i>Italic</i> <a href="https://example.invalid">Link</a></p></body></html>'}}
  ]};
  async function verify(model) {
   return page.evaluate(model=>{
    const t=window.layoutTest, before=JSON.stringify(model), out=t.load(model), failures=[];
    if (JSON.stringify(model)!==before) failures.push('modified parsed model');
    let edgeCount=0, frameCount=0, shapeCount=0, packageOutlineEndpoints=0;
    const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
    for(const {id,svg} of out){
     const doc=new DOMParser().parseFromString(svg,'image/svg+xml');
     if(doc.querySelector('parsererror'))throw Error('invalid SVG '+id);
     // 每一层（含嵌套图）都必须先画元素，再画连线。
     for(const group of doc.querySelectorAll('g')) {
      const children=[...group.children];
      const lastElement=children.reduce((last,n,i)=>n.getAttribute('data-kind')==='element'&&n.hasAttribute('data-vid')?i:last,-1);
      const firstLine=children.findIndex(n=>n.getAttribute('data-kind')==='relation'&&n.hasAttribute('data-vid'));
      if(firstLine>=0&&lastElement>firstLine){
       const unrelated=children.slice(firstLine+1).some(n=>{
        if(n.getAttribute('data-kind')!=='element'||!n.hasAttribute('data-vid')||n.hasAttribute('data-association-role-hit'))return false;
        const view=model.views.find(v=>String(v.id)===n.getAttribute('data-vid'));
        // 顺序图 guard 是覆盖在激活框上方的纯文字，不会遮挡连线本体。
        if(view?.kind==='InteractionOperand'&&!n.querySelector('rect,path,polygon,circle,ellipse,line,polyline,image'))return false;
        return !(view&&/^TextBox/.test(String(view.kind||''))&&model.views.some(r=>r.kind==='Role'&&String(r.diagramId)===String(view.diagramId)&&String(r.modelElementId)===String(view.modelElementId)));
       });
       if(unrelated)failures.push('line below unrelated element '+id+': '+children.slice(firstLine+1).filter(n=>n.getAttribute('data-kind')==='element'&&n.hasAttribute('data-vid')).map(n=>[n.getAttribute('data-vid'),n.getAttribute('data-eid'),model.views.find(v=>String(v.id)===n.getAttribute('data-vid'))?.kind,n.getAttribute('data-association-role-hit')]).map(x=>x.join('|')).join(';'));
      }
     }
     for(const view of model.views.filter(v=>String(v.diagramId)===String(id))){
      if(t.isEndpointGlyph(view))continue;
      const groups=[...doc.querySelectorAll('g[data-vid]')].filter(g=>g.getAttribute('data-vid')===String(view.id));
      if(t.isHiddenClassifierAttributeView(view)){
       if(groups.length)failures.push('painted hidden source view '+view.id);
       continue;
      }
      if(t.isEdgeView(view)){
       const points=t.dedupePts(t.edgePoints(view));
       if(points.length<2){if(groups.length)failures.push('invented '+view.id);continue;}
       const line=groups.find(g=>g.getAttribute('data-kind')==='relation')?.querySelector('polyline');
       if(!line){failures.push('missing edge '+view.id);continue;}
       const actual=line.getAttribute('points').split(' ').map(s=>s.split(',').map(Number));
       const expected=points.map(p=>[p.x,p.y]);
       if(!equal(actual,expected)&&!equal(actual,[...expected].reverse())) {
        // A Package's saved top includes its tab; beyond the tab, attach to its visible body.
        const outlineMatch=route=>actual.length===route.length&&actual.every((point,i)=>{
         const from=route[i]; if(equal(point,from))return true;
         if(i!==0&&i!==route.length-1)return false;
         const next=route[i===0?1:i-1];
         if(point[0]!==from[0]||point[1]<=from[1]||next[0]!==from[0]||next[1]>=from[1])return false;
         return model.views.some(pack=>{
          if(pack.kind!=='Package'||String(pack.diagramId)!==String(id))return false;
          const b=t.parseBounds(pack.bounds);if(!b||from[1]!==b.y)return false;
          const group=[...doc.querySelectorAll('g[data-vid]')].find(g=>g.getAttribute('data-vid')===String(pack.id));
          const rects=[...(group?.children||[])].filter(n=>n.localName==='rect');
          const tab=rects.find(n=>+n.getAttribute('y')===b.y),body=rects.find(n=>+n.getAttribute('y')>b.y&&+n.getAttribute('width')===b.w);
          return tab&&body&&point[0]>b.x+(+tab.getAttribute('width'))&&point[0]<b.x+b.w&&point[1]===+body.getAttribute('y');
         });
        });
        if(outlineMatch(expected)||outlineMatch([...expected].reverse()))packageOutlineEndpoints++;
        else failures.push('moved edge '+view.id);
       }
       edgeCount++;
      }else if(/(^|:)DiagramFrame$/.test(view.kind)){
       const rect=groups[0]?.querySelector('rect');
       const expected=String(view.bounds).split(',').map(Number);
       if(!rect||!equal(['x','y','width','height'].map(k=>+rect.getAttribute(k)),expected))failures.push('moved frame '+view.id);
       frameCount++;
      }else {
       const rects=[...(groups[0]?.children||[])].filter(n=>n.localName==='rect');
       const b=t.parseBounds(view.bounds);
       if(rects.length&&b){
        // Package 的页签和主体是两个矩形，比较两者的外接框。
        const boxes=rects.map(n=>['x','y','width','height'].map(k=>+n.getAttribute(k)));
        const x=Math.min(...boxes.map(r=>r[0])),y=Math.min(...boxes.map(r=>r[1]));
        const actual=[x,y,Math.max(...boxes.map(r=>r[0]+r[2]))-x,Math.max(...boxes.map(r=>r[1]+r[3]))-y];
        if(!equal(actual,[b.x,b.y,b.w,b.h]))failures.push('moved node '+view.id);
        shapeCount++;
       }
      }
     }
     const arcs=[...doc.querySelectorAll('g[data-kind="relation"][data-vid] > path[d]')].filter(p=>!p.hasAttribute('transform')&&!p.hasAttribute('data-edge-ink'));
     if(arcs.length)failures.push('unexpected curved route '+id);
    }
    return {diagrams:out.length,edges:edgeCount,frames:frameCount,shapes:shapeCount,packageOutlineEndpoints,failures};
   },model);
  }
  const synthetic=await verify(fixture);assert.deepEqual(synthetic.failures,[]);assert.equal(synthetic.edges,9);assert.equal(synthetic.shapes,3);assert.equal(synthetic.packageOutlineEndpoints,1);
  await page.evaluate(model=>{
   const svg=window.layoutTest.load(model)[0].svg;
   const doc=new DOMParser().parseFromString(svg,'image/svg+xml');
   const plain=doc.querySelector('[data-vid="plain-note"]');
   if(!plain.textContent.includes('<<block>>')||!plain.textContent.includes('<T>')||!plain.textContent.includes('q < limit & rate > 0'))throw Error('Lost literal plain-text comment');
   const rich=doc.querySelector('[data-vid="rich-note"]');
   if(!rich.querySelector('tspan[font-weight="bold"]')||!rich.querySelector('tspan[font-style="italic"]')||!rich.querySelector('tspan[text-decoration="underline"]'))throw Error('Lost rich-text comment formatting');
  },fixture);
  const labels=await page.evaluate(()=>{const t=window.layoutTest;return [t.port([]),t.port([{x:90,y:90,w:500,h:500}])];});
  for(const label of labels) { assert.ok(label.includes('port : Type')); assert.ok(label.includes('«proxy»')); }
  const display = await page.evaluate(model=>{
   const t=window.layoutTest;t.load(model);t.show(model.diagrams[0]);
   const title=document.querySelector('#viewer-title').textContent;
   const before=document.querySelector('[data-vid="diag"] [data-edge-ink]').getAttribute('d');
   t.highlight('diag');
   const mark=document.querySelector('[data-vid="diag"] .diagram-status-mark path');
   return {title,before,marked:mark?.getAttribute('d'),node:document.querySelector('[data-vid="a-view"] rect').getAttribute('x')};
  },fixture);
  assert.match(display.title,/1 条连线缺少有效路径/);
  assert.equal(display.marked,display.before,'issue highlight must follow the unchanged original path');
  assert.equal(display.node,'100');
  await page.evaluate(model=>{document.body.innerHTML=window.layoutTest.load(model)[0].svg;},fixture);
  const painted = await page.evaluate(async()=>{
   const svg=document.querySelector('#viewer-svg');
   const image=new Image();
   image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(svg));
   await image.decode();
   const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;
   const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0);
   const transform=svg.querySelector('[data-vid="a-view"]').getCTM();
   return [240,270].map(y=>{
    const p=new DOMPoint(160,y).matrixTransform(transform);
    const data=ctx.getImageData(Math.floor(p.x),Math.floor(p.y)-1,1,3).data;
    return Math.min(...[0,1,2].map(i=>(data[i*4]+data[i*4+1]+data[i*4+2])/3));
   });
  });
  assert.ok(painted.every(shade=>shade<150),'relation and note anchor must be visible over node fill: '+JSON.stringify(painted));
  await page.screenshot({path:path.resolve(__dirname,'../../_work/viewer-original-layout.png')});
  const reports=[{input:'synthetic',...synthetic}];
  for(const input of process.argv.slice(2)){
   const model=JSON.parse(fs.readFileSync(input,'utf8')), before=JSON.stringify(model);
   const report=await verify(model);
   assert.equal(JSON.stringify(model),before);reports.push({input,...report});
  }
  assert.deepEqual(errors,[]);
  if(process.env.LAYOUT_REPORT_FILE)fs.writeFileSync(process.env.LAYOUT_REPORT_FILE,JSON.stringify(reports,null,2));
  console.log(JSON.stringify(reports,null,2));
  for(const report of reports)assert.deepEqual(report.failures,[],report.input);
  console.log('PASS original routes, crossings, collinear overlap, diagonal bends, node overlap, frame bounds, missing paths and full fallback labels');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});

