const assert = require('node:assert/strict');
const {test} = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname,'../../main/resources/static/js');
let app = fs.readFileSync(path.join(root,'app.js'),'utf8');
app = app.slice(0,app.lastIndexOf('if (document.readyState === "loading")')) +
    'globalThis.P={edgeOf,edgeAttachments,noteAnchorDisplayPoints,nestedShapeSvg,editableEdgePoints,temporaryViews,temporaryLayout,setModel:m=>{currentModel=m;}};})();';
const stub = () => ({style:{},dataset:{},children:[],classList:{add(){},remove(){},contains(){return false;}},
    addEventListener(){},insertAdjacentHTML(){},querySelector(){return null;},querySelectorAll(){return [];}});
const storage={getItem(){return null;},setItem(){}};
const c={console,document:{body:stub(),documentElement:stub(),getElementById(){return null;},addEventListener(){},
    querySelector(){return null;},querySelectorAll(){return [];},createElement:stub},localStorage:storage,sessionStorage:storage,
    navigator:{language:'zh-CN'},location:{pathname:'/index.html'},setTimeout,clearTimeout,setInterval,clearInterval};
c.window=c;c.globalThis=c;vm.createContext(c);
vm.runInContext(fs.readFileSync(path.join(root,'common.js'),'utf8'),c);
vm.runInContext(fs.readFileSync(path.join(root,'diagram-layout.js'),'utf8'),c);
vm.runInContext(app,c);
const plain = x => JSON.parse(JSON.stringify(x));
const shape={id:'chosen-view',diagramId:'sheet',modelElementId:'target',kind:'DiagramShape',bounds:'149,753,136,45'};
const anchor={id:'line',diagramId:'sheet',kind:'NoteAnchor',bounds:'155,781;103,781',
    style:{mdNoteAnchorEnds:JSON.stringify([shape.id,''])}};
const map = (...views) => new Map(views.map(v=>[v.id,v]));
c.P.setModel({elements:[],relations:[],diagrams:[{id:'target',metaClass:'uml:Diagram',name:'Any reference',type:'State Machine Diagram'}],views:[]});

test('stale icon endpoint reaches the rendered icon without changing saved route or model',()=>{
    const before=JSON.stringify({shape,anchor});
    const edge=c.P.edgeOf(anchor,new Map(),null,map(shape));
    assert.deepEqual(plain(edge.pts),[{x:203,y:781},{x:103,y:781}]);
    assert.match(c.P.nestedShapeSvg(shape,null,1),/translate\(203,756\)/);
    assert.equal(JSON.stringify({shape,anchor}),before);
});
test('exact view identity wins over a nearer copy of the same semantic diagram',()=>{
    const copy={...shape,id:'other-view',bounds:'90,753,136,45'};
    assert.equal(c.P.edgeOf(anchor,new Map(),null,map(copy,shape)).pts[0].x,203);
    assert.equal(c.P.edgeAttachments(anchor,[copy,shape])[0].id,shape.id);
    assert.equal(c.P.edgeAttachments({...anchor,style:{mdNoteAnchorEnds:'["absent",""]'}},[copy,shape])[0],null);
});
test('last endpoint and diagonal saved y project independently, with all bends preserved',()=>{
    const a={...anchor,bounds:'40,810;70,780;155,779',style:{mdNoteAnchorEnds:JSON.stringify(['',shape.id])}};
    assert.deepEqual(plain(c.P.noteAnchorDisplayPoints(a,map(shape))),[{x:40,y:810},{x:70,y:780},{x:203,y:779}]);
});
test('overview, cross-diagram, missing metadata and text-row endpoints retain their saved routes',()=>{
    const cases=[
        [anchor,{...shape,style:{mdDisplayProperties:'{"SHOW_DIAGRAM_OVERVIEW_CONTENT":"true"}'}}],
        [anchor,{...shape,diagramId:'elsewhere'}],
        [{...anchor,style:{}},shape],
        [{...anchor,bounds:'155,793;103,793'},shape],
        [anchor,{...shape,kind:'Class'}]
    ];
    for (const [a,s] of cases) assert.deepEqual(plain(c.P.noteAnchorDisplayPoints(a,map(s))),
        a.bounds.split(';').map(p=>{const [x,y]=p.split(',').map(Number);return {x,y};}));
});
test('moving the exact reference keeps attachment on its current displayed icon',()=>{
    const moved={...shape,bounds:'169,763,136,45'};
    const followed={...anchor,waypoints:'175,791;103,781'};
    assert.deepEqual(plain(c.P.noteAnchorDisplayPoints(followed,map(moved))),[{x:223,y:791},{x:103,y:781}]);
});
test('an explicit temporary line edit keeps its chosen endpoint instead of resnapping',()=>{
    const edited={...anchor,mdTemporaryRoute:true,waypoints:'230,780;103,781'};
    assert.deepEqual(plain(c.P.noteAnchorDisplayPoints(edited,map(shape))),[{x:230,y:780},{x:103,y:781}]);
    assert.equal(anchor.mdTemporaryRoute,undefined);
});
test('editing starts on the displayed line and temporary routes leave the model unchanged',()=>{
    const diagram={id:'sheet',name:'Sheet',type:'Package Diagram'};
    const model={elements:[],relations:[],diagrams:[diagram],views:[shape,anchor]};
    c.P.setModel(model);
    const before=JSON.stringify(model);
    assert.deepEqual(plain(c.P.editableEdgePoints(anchor,model.views)),[{x:203,y:781},{x:103,y:781}]);
    const state=c.P.temporaryLayout('sheet');
    state.routes.set(anchor.id,{points:[{x:230,y:780},{x:103,y:781}],basis:new Map()});
    const edited=c.P.temporaryViews(diagram).find(v=>v.id===anchor.id);
    assert.equal(edited.mdTemporaryRoute,true);
    assert.deepEqual(plain(c.P.edgeOf(edited,new Map(),null,map(shape)).pts),[{x:230,y:780},{x:103,y:781}]);
    state.routes.clear();
    assert.deepEqual(plain(c.P.editableEdgePoints(anchor,model.views)),[{x:203,y:781},{x:103,y:781}]);
    assert.equal(JSON.stringify(model),before);
});
