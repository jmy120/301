/* 通用 SVG 全图审计。用法：node tools/diagram-audit.cjs parsed.json output-dir
 * 只消费 ParsedModel；几何命中是复核候选，不能直接当作建模错误。
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const [input, output, rendererSource] = process.argv.slice(2);
if (!input || !output) {
    console.error('Usage: node tools/diagram-audit.cjs parsed.json output-dir');
    process.exit(2);
}
const root = path.resolve(__dirname, '../src/main/resources/static/js');
let app = fs.readFileSync(rendererSource || path.join(root, 'app.js'), 'utf8');
const tail = app.lastIndexOf('if (document.readyState === "loading")');
const edgeCollection = 'const eps = edges.filter(v => !isNoteAnchorView(v)).map(v => edgeOf(v, nodeBoxes)).filter(Boolean);';
if (tail < 0 || !app.includes(edgeCollection)) throw new Error('Renderer audit hook not found');
app = app.slice(0, tail).replace(edgeCollection,
    edgeCollection + '\n            globalThis.auditTrace.push({depth, raw:JSON.parse(JSON.stringify(eps)), edges:JSON.parse(JSON.stringify(eps)), boxes:Array.from(nodeBoxes.values())});') + `
globalThis.renderer = { buildDiagramSvg, diagramViews, edgePoints, dedupePts, isEdgeView, isNoteAnchorView, isEndpointGlyph, ovSegs, MD_BUILD, setModel: m => { currentModel = m; } };
})();`;
const stub = () => ({
    classList: {add(){}, remove(){}, toggle(){}, contains(){return false;}},
    style:{}, dataset:{}, children:[], value:'', innerHTML:'', textContent:'',
    addEventListener(){}, appendChild(){}, removeChild(){}, setAttribute(){}, insertAdjacentHTML(){},
    querySelector(){return null;}, querySelectorAll(){return [];},
    getBoundingClientRect(){return {x:0,y:0,width:0,height:0,top:0,left:0};}
});
const storage = {getItem(){return null;}, setItem(){}, removeItem(){}};
const ctx = {
    console, document: {readyState:'complete', hidden:false, body:stub(), documentElement:stub(),
        createElement:stub, createElementNS:stub, getElementById(){return null;},
        querySelector(){return null;}, querySelectorAll(){return [];}, addEventListener(){}},
    localStorage:storage, sessionStorage:storage, setTimeout, clearTimeout, setInterval, clearInterval,
    requestAnimationFrame(){return 0;}, cancelAnimationFrame(){},
    navigator:{userAgent:'node',language:'zh-CN'}, location:{hash:'',href:'',pathname:'/index.html'},
    fetch:async()=>({ok:true,json:async()=>({}),text:async()=>''}),
    performance:{now:()=>Date.now()}, crypto:{randomUUID:()=> 'audit'},
    matchMedia:()=>({matches:false,addEventListener(){},addListener(){}})
};
ctx.window=ctx;ctx.self=ctx;ctx.globalThis=ctx;ctx.document.defaultView=ctx;
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root,'common.js'),'utf8'),ctx,{filename:'common.js'});
vm.runInContext(app,ctx,{filename:'app.js'});
const json=JSON.parse(fs.readFileSync(path.resolve(input),'utf8'));
const model=json.data || json.parsedModel || json;
if (!Array.isArray(model.diagrams) || !Array.isArray(model.views)) throw new Error('Expected ParsedModel');
fs.mkdirSync(path.resolve(output),{recursive:true});ctx.renderer.setModel(model);
const close=(a,b)=>Math.abs(a-b)<.5;
function inspect(edges,boxes) {
    const overlaps=[],floating=[],diagonal=[];
    for(let i=0;i<edges.length;i++) {
        const p=edges[i];
        for(let k=1;k<p.pts.length;k++) {
            const a=p.pts[k-1],b=p.pts[k];
            if(!close(a.x,b.x)&&!close(a.y,b.y)&&!p.preserveRoute)diagonal.push({view:p.v.id,segment:k-1});
        }
        for(const end of [0,p.pts.length-1]) {
            const pt=p.pts[end];
            const gap=Math.min(...boxes.map(b=>Math.hypot(Math.max(b.x-pt.x,0,pt.x-b.x-b.w),Math.max(b.y-pt.y,0,pt.y-b.y-b.h))));
            if(Number.isFinite(gap)&&gap>6)floating.push({view:p.v.id,end,point:pt,gap});
        }
        for(let j=i+1;j<edges.length;j++) {
            for(const a of ctx.renderer.ovSegs(p))for(const b of ctx.renderer.ovSegs(edges[j])) {
                const length=Math.min(a.hi,b.hi)-Math.max(a.lo,b.lo);
                if(a.h===b.h&&close(a.k,b.k)&&length>8) overlaps.push({a:p.v.id,b:edges[j].v.id,length,
                    sharedSemanticEnd:(p.ends||[]).some(id=>id!=null&&(edges[j].ends||[]).includes(id))});
            }
        }
    }
    return {edges:edges.length,unexpectedDiagonal:diagonal,floatingCandidates:floating,overlapSegmentPairs:overlaps,
        jumps:edges.reduce((n,p)=>n+(p.jumps||[]).length,0)};
}
const rows=[];
for(let i=0;i<model.diagrams.length;i++) {
    const d=model.diagrams[i];ctx.auditTrace=[];
    const row={index:i+1,id:d.id,name:d.name,type:d.type};
    try {
        ctx.auditDiagram=d;
        const start=Date.now(),svg=vm.runInContext('renderer.buildDiagramSvg(auditDiagram)',ctx,{timeout:15000}),trace=ctx.auditTrace.find(t=>t.depth===0);
        row.ms=Date.now()-start;row.views=ctx.renderer.diagramViews(d).length;
        row.textCount=(svg.match(/<text\b/g)||[]).length;
        row.file=String(i+1).padStart(3,'0')+'_'+String(d.name||d.id).replace(/[\\/:*?"<>|]/g,'_')+'.svg';
        row.geometry=trace?inspect(trace.edges,trace.boxes):null;
        if(trace) {
            const originals=new Map(trace.raw.map(e=>[e.v.id,e]));
            row.changedRoutes=trace.edges.filter(e=>JSON.stringify(e.pts)!==JSON.stringify(originals.get(e.v.id)?.pts)).map(e=>e.v.id);
            row.sourceGeometry=inspect(trace.raw,trace.boxes);
            const views=ctx.renderer.diagramViews(d).filter(v=>ctx.renderer.isEdgeView(v)&&!ctx.renderer.isEndpointGlyph(v)&&!ctx.renderer.isNoteAnchorView(v));
            const usable=new Set(trace.edges.map(e=>e.v.id));
            row.repairedRoutes=views.filter(v=>usable.has(v.id)&&ctx.renderer.dedupePts(ctx.renderer.edgePoints(v)).length<2).map(v=>v.id);
            row.omittedRoutes=views.filter(v=>!usable.has(v.id)).map(v=>({id:v.id,kind:v.kind,modelElementId:v.modelElementId,bounds:v.bounds,waypoints:v.waypoints}));
            row.sourcePathChanges=trace.edges.filter(e=> {
                const pts=ctx.renderer.dedupePts(ctx.renderer.edgePoints(e.v));
                if(pts.length<2)return false;
                return JSON.stringify(pts)!==JSON.stringify(e.pts)&&JSON.stringify(pts.slice().reverse())!==JSON.stringify(e.pts);
            }).map(e=>e.v.id);
        }
        fs.writeFileSync(path.join(output,row.file),svg);
    }catch(error){row.error=error.stack;}
    rows.push(row);if((i+1)%20===0)console.log('Audited',i+1,'/',model.diagrams.length);
}
const summary={build:ctx.renderer.MD_BUILD,diagrams:rows.length,renderFailures:rows.filter(r=>r.error).length,
    textCount:rows.reduce((n,r)=>n+(r.textCount||0),0)};
for(const key of ['edges','unexpectedDiagonal','floatingCandidates','overlapSegmentPairs','jumps']) {
    summary[key]=rows.reduce((n,r)=>n+(Array.isArray(r.geometry?.[key])?r.geometry[key].length:r.geometry?.[key]||0),0);
}
for(const key of ['changedRoutes','sourcePathChanges','repairedRoutes','omittedRoutes'])summary[key]=rows.reduce((n,r)=>n+(r[key]?.length||0),0);
fs.writeFileSync(path.join(output,'audit.json'),JSON.stringify({summary,rows},null,2));
console.log(JSON.stringify(summary,null,2));
if(summary.renderFailures)process.exitCode=1;
