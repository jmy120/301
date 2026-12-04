const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../../main/resources/static/js');
let app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const boundary = app.lastIndexOf('if (document.readyState === "loading")');
assert.ok(boundary > 0);
app = app.slice(0, boundary) + 'globalThis.profile = { shapeSvg, edgeLabelGroup, edgeStyle, mdSourcePinLabels, contentRect, diagramSupportNotice, previewTemporaryDrag, edgeOf, edgePoints, temporaryViews, temporaryLayout, buildDiagramSvg, setModel: m => { currentModel = m; } }; })();';
const stub = () => ({ style: {}, dataset: {}, children: [], classList: { add() {}, remove() {}, contains() { return false; } },
    addEventListener() {}, insertAdjacentHTML() {}, querySelector() { return null; }, querySelectorAll() { return []; }, setAttribute() {} });
const storage = { getItem() { return null; }, setItem() {} };
const context = { console, document: { body: stub(), documentElement: stub(), getElementById() { return null; }, addEventListener() {}, querySelector() { return null; },
    querySelectorAll() { return []; }, createElement: stub }, localStorage: storage, sessionStorage: storage,
    navigator: { language: 'zh-CN' }, location: { pathname: '/index.html' }, setTimeout, clearTimeout, setInterval, clearInterval };
context.window = context; context.globalThis = context;
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root, 'common.js'), 'utf8'), context);
vm.runInContext(fs.readFileSync(path.join(root, 'diagram-layout.js'), 'utf8'), context);
vm.runInContext(app, context);
const P = context.profile;

test('sequence lifeline headers resolve represents/type and respect source stereotypes', () => {
    P.setModel({elements:[{id:'line',metaClass:'uml:Lifeline',attributes:{represents:'part'}},
        {id:'part',metaClass:'uml:Property',attributes:{type:'actor'}},
        {id:'actor',metaClass:'uml:Actor',name:'User'}],relations:[],diagrams:[],views:[]});
    const view={id:'head',kind:'SequenceLifeline',modelElementId:'line',bounds:'0,0,100,24'};
    assert.match(P.shapeSvg(view),/: User/);
    assert.match(P.shapeSvg(view),/data-lifeline-actor="true"/);
    view.style={mdLifelineLabel:': Device',mdLifelineActor:'false',mdLifelineStereotypes:'["Block"]'};
    view.modelElementId='source-only';
    assert.match(P.shapeSvg(view),/«block»/);
    assert.match(P.shapeSvg(view),/: Device/);
    view.style.mdDisplayProperties=JSON.stringify({STEREOTYPES_DISPLAY_MODE:'STEREOTYPE_DISPLAY_MODE_DO_NOT_DISPLAY_STEREOTYPES'});
    assert.doesNotMatch(P.shapeSvg(view),/«block»/);
});

test('sequence fragments render source splits and guards without invented operand lines', () => {
    P.setModel({elements:[],relations:[],diagrams:[],views:[]});
    const fragment={id:'f',kind:'CombinedFragment',bounds:'10,20,300,200',style:{mdInteractionOperator:'alt',mdSourceBounds:'10,20,300,200',mdInteractionSeparators:'[{"bounds":"10,90,300,6"}]'}};
    const svg=P.shapeSvg(fragment);
    assert.match(svg,/>alt<\/text>/); assert.match(svg,/data-interaction-tab/);
    assert.equal((svg.match(/data-interaction-split/g)||[]).length,1);
    assert.match(P.shapeSvg({...fragment,bounds:'30,40,300,200'}),/x1="30" y1="110"/);
    const operand=P.shapeSvg({id:'o',kind:'InteractionOperand',bounds:'10,40,300,50',style:{mdSourceText:'[ready]'}});
    assert.match(operand,/\[ready\]/);assert.doesNotMatch(operand,/<line|<rect/);
});

test('sequence reply/asynchronous markers use messageSort and source label visibility is authoritative', () => {
    const reply=P.edgeStyle('uml:Message','SeqMessage',{mdMessageSort:'reply'});
    assert.equal(reply.marker,'mdArrowOpen');assert.equal(reply.dash,'10 7');
    assert.equal(P.edgeStyle('uml:Message','SeqMessage',{mdMessageSort:'asynchCall'}).marker,'mdArrowOpen');
    assert.equal(P.edgeStyle('uml:Message','SeqMessage',{}).marker,'mdArrowFill');
    const edge={v:{id:'m',kind:'SeqMessage',style:{mdSourceLabels:'[]'}},label:'Hidden message',stereo:'',pts:[{x:0,y:0},{x:100,y:0}]};
    assert.equal(P.edgeLabelGroup(edge),'');
    edge.v.style.mdSourceLabels=JSON.stringify([{kind:'MessageSignature',text:'2: Reply',bounds:'25,10,60,12'}]);
    assert.match(P.edgeLabelGroup(edge),/2: Reply/);
});

test('sequence frame includes the Interaction context for any sequence diagram', () => {
    const diagram={id:'diagram',type:'SysML Sequence Diagram',name:'Exchange',ownerId:'interaction'};
    P.setModel({elements:[{id:'interaction',metaClass:'uml:Interaction',name:'Exchange'}],relations:[],diagrams:[diagram],views:[]});
    const svg=P.shapeSvg({id:'frame',modelElementId:'diagram',kind:'DiagramFrame',bounds:'0,0,500,500'});
    assert.match(svg.replace(/<[^>]*>/g,''),/sd \[Interaction\] Exchange \[ Exchange \]/);
    assert.match(svg,/<tspan font-weight="bold">sd<\/tspan>/);
});


test('sequence guards remain above activation rectangles that cross their text', () => {
    const diagram={id:'guard-diagram',type:'Sequence Diagram'};
    const views=[{id:'operand',diagramId:diagram.id,kind:'InteractionOperand',bounds:'0,0,300,100',style:{mdSourceText:'[while running]'}},
        {id:'activation',diagramId:diagram.id,kind:'Activation',bounds:'50,0,10,100'}];
    P.setModel({elements:[],relations:[],diagrams:[diagram],views});
    const svg=P.buildDiagramSvg(diagram);
    assert.ok(svg.indexOf('[while running]')>svg.indexOf('data-vid="activation"'));
});
