const assert = require('node:assert/strict');
const {test} = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname,'../../main/resources/static/js');
let app = fs.readFileSync(path.join(root,'app.js'),'utf8');
app = app.slice(0,app.lastIndexOf('if (document.readyState === "loading")')) +
    'globalThis.P={nestedShapeSvg,setModel:m=>{currentModel=m;}};})();';
const stub = () => ({style:{},dataset:{},children:[],classList:{add(){},remove(){},contains(){return false;}},
    addEventListener(){},insertAdjacentHTML(){},querySelector(){return null;},querySelectorAll(){return [];}});
const storage={getItem(){return null;},setItem(){}};
const c={console,document:{body:stub(),documentElement:stub(),getElementById(){return null;},addEventListener(){},
    querySelector(){return null;},querySelectorAll(){return [];},createElement:stub},localStorage:storage,sessionStorage:storage,
    navigator:{language:'zh-CN'},location:{pathname:'/index.html'},setTimeout,clearTimeout,setInterval,clearInterval};
c.window=c;c.globalThis=c;vm.createContext(c);
vm.runInContext(fs.readFileSync(path.join(root,'common.js'),'utf8'),c);
vm.runInContext(app,c);
const diagram={id:'arbitrary-target',metaClass:'uml:Diagram',name:'Custom <reference> & name',type:'SysML Block Definition Diagram'};
c.P.setModel({elements:[],relations:[],diagrams:[diagram],views:[]});
function render(style) {
    const view={id:'arbitrary-reference',modelElementId:diagram.id,diagramId:'index',kind:'DiagramShape',bounds:'10,20,300,45'};
    if (style !== undefined) view.style=style;
    return c.P.nestedShapeSvg(view,null,1);
}

test('old JSON and saved scale alone keep diagram references as icon and complete escaped name',()=>{
    for (const style of [undefined,{}, {mdDiagramOverview:'{"scale":1}'},
        {mdDisplayProperties:'{"WRAP_WORDS":"true"}',mdDiagramOverview:'{"scale":0.5}'}]) {
        const svg=render(style);
        assert.match(svg,/data-diagram-reference-icon="true"/);
        assert.ok(svg.includes('Custom &lt;reference&gt; &amp; name'));
        assert.doesNotMatch(svg,/<reference>/);
        assert.doesNotMatch(svg,/<rect/);
    }
});

test('only the explicit true overview switch enables the overview branch',()=>{
    for (const value of ['false','','true']) {
        const svg=render({mdDisplayProperties:JSON.stringify({SHOW_DIAGRAM_OVERVIEW_CONTENT:value})});
        assert.equal(svg.includes('data-diagram-reference-icon="true"'),value!=='true');
        assert.equal(svg.includes('<rect'),value==='true');
    }
});

test('icon references respect local diagram name visibility and the legacy name switch',()=>{
    for (const overview of [undefined,'false']) {
        const props={SHOW_DIAGRAM_NAME:'false'};
        if (overview !== undefined) props.SHOW_DIAGRAM_OVERVIEW_CONTENT=overview;
        const style={mdDisplayProperties:JSON.stringify(props)};
        assert.ok(!render(style).includes('Custom &lt;reference&gt;'));
        assert.ok(render({...style,mdDiagramNameVisible:'true'}).includes('Custom &lt;reference&gt;'));
        assert.ok(!render({...style,mdDiagramNameVisible:'false'}).includes('Custom &lt;reference&gt;'));
    }
});
