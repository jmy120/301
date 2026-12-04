/* 原生 SVG 连线路由的几何回归。只加载被测函数，不启动浏览器或服务。 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "..");
let src = fs.readFileSync(path.join(ROOT, "src/main/resources/static/js/app.js"), "utf8");
const tail = src.lastIndexOf('if (document.readyState === "loading")');
assert.ok(tail > 0, "找不到 app.js 初始化边界");
src = src.slice(0, tail) + `
globalThis.route = { planJumps, edgePathD, repairEdgePath, isEdgeView, resolveOverlaps, normalizeStateTransitionRoutes, firstOverlap, ovSegs, edgeOf, edgeLineSvg, isNoteAnchorView, shapeSvg, buildDiagramSvg, finalizeEdgePaths, setModel: m => { currentModel = m; }, getModel: () => currentModel };
})();`;
const stub = () => ({
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    style: {}, dataset: {}, children: [], value: "", textContent: "", innerHTML: "",
    addEventListener() {}, appendChild() {}, removeChild() {}, setAttribute() {},
    insertAdjacentHTML() {}, querySelector() { return null; }, querySelectorAll() { return []; },
    getBoundingClientRect() { return { x: 0, y: 0, width: 0, height: 0, top: 0, left: 0 }; }
});
const document = {
    readyState: "complete", body: stub(), documentElement: stub(), hidden: false,
    createElement: stub, createElementNS: stub, getElementById() { return null; }, querySelector() { return null; },
    querySelectorAll() { return []; }, addEventListener() {}
};
const storage = { getItem() { return null; }, setItem() {}, removeItem() {} };
const ctx = {
    console, process, document, localStorage: storage, sessionStorage: storage,
    setTimeout, clearTimeout, setInterval, clearInterval,
    requestAnimationFrame() { return 0; }, cancelAnimationFrame() {},
    navigator: { userAgent: "node", language: "zh-CN" },
    location: { hash: "", href: "", pathname: "/index.html" },
    fetch: async () => ({ ok: true, json: async () => ({}), text: async () => "" }),
    performance: { now: () => Date.now() }, alert() {}, prompt() { return null; },
    confirm() { return true; }, matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }),
    esc: String, mdTextW: s => String(s).length * 10
};
ctx.window = ctx; ctx.globalThis = ctx; ctx.self = ctx; ctx.document.defaultView = ctx;
vm.createContext(ctx);
ctx.RULE_CATEGORIES = {};
vm.runInContext(fs.readFileSync(path.join(ROOT, "src/main/resources/static/js/common.js"), "utf8"), ctx, { filename: "common.js" });
vm.runInContext(src, ctx, { filename: "app.js" });
const MD = ctx.route;
vm.runInContext(`route.setModel({
    elements: [], diagrams: [], views: [],
    relations: [{ id: "diagram-link:anchor-1", metaClass: "NoteAnchor", kind: "NoteAnchor" }]
})`, ctx);
const anchorView = { id: "anchor-1", kind: "NoteAnchor", modelElementId: "diagram-link:anchor-1", bounds: "509, 959; 411, 959; " };
assert.equal(MD.isNoteAnchorView(anchorView), true);
const anchorEdge = MD.edgeOf(anchorView, new Map());
assert.equal(JSON.stringify(anchorEdge.pts), JSON.stringify([{ x: 509, y: 959 }, { x: 411, y: 959 }]));
assert.equal(anchorEdge.es.marker, "");
assert.equal(anchorEdge.es.tail, "");
const anchorSvg = MD.edgeLineSvg(anchorEdge);
assert.ok(anchorSvg.includes('<polyline points="509,959 411,959"'));
assert.ok(!anchorSvg.includes("marker-end") && !anchorSvg.includes("marker-start"));
assert.equal(anchorEdge.noteAnchor, true);
console.log("NoteAnchor regression: geometry retained, no marker");
const P = (x, y) => ({ x, y });
const edge = pts => ({ pts: pts.map(p => P(...p)) });
const box = (x, y, w, h) => ({ x, y, w, h });
const overlapCount = eps => {
    let n = 0;
    for (let i = 0; i < eps.length; i++) {
        for (let j = i + 1; j < eps.length; j++) {
            for (const a of MD.ovSegs(eps[i])) {
                for (const b of MD.ovSegs(eps[j])) {
                    if (a.h === b.h && Math.abs(a.k - b.k) < 0.5 &&
                        Math.min(a.hi, b.hi) - Math.max(a.lo, b.lo) > 8) n++;
                }
            }
        }
    }
    return n;
};
const orthogonal = eps => eps.every(p => p.pts.every((b, i) => i === 0 ||
    Math.abs(p.pts[i - 1].x - b.x) < 0.01 || Math.abs(p.pts[i - 1].y - b.y) < 0.01));

/* 普通拐角及带小数误差的拐角都不是交叉。 */
for (const pts of [
    [[0, 0], [100, 0], [100, 100]],
    [[0.1, 0.1], [100.1, 0.1], [100.1, 100.1]]
]) {
    const p = edge(pts); MD.planJumps([p]);
    assert.equal(p.jumps.length, 0, "拐角不能画拱桥");
}

/* 真正的内部十字交叉只由后画的线拱一次。 */
const cross = [edge([[0, 50], [100, 50]]), edge([[50, 0], [50, 100]])];
MD.planJumps(cross);
assert.equal(cross[0].jumps.length, 0);
assert.equal(cross[1].jumps.length, 1);

/* 端点相接、T 形汇入、平行重合都不应靠拱桥掩盖。 */
const joins = [
    [edge([[0, 0], [100, 0]]), edge([[100, 0], [100, 100]])],
    [edge([[0, 50], [100, 50]]), edge([[50, 50], [50, 100]])],
    [edge([[0, 50], [100, 50]]), edge([[20, 50], [80, 50]])]
];
for (const eps of joins) {
    MD.planJumps(eps);
    assert.equal(eps.reduce((n, p) => n + p.jumps.length, 0), 0, "非内部十字交叉不能画拱桥");
}

/* 同一空白通道里的共享段：优先移到附近平行通道；线段带冗余点也保持正交。 */
const boxes = [box(0, 0, 40, 40), box(300, 0, 40, 40),
    box(0, 60, 40, 40), box(300, 60, 40, 40)];
const shared = [
    edge([[40, 20], [170, 20], [170, 20], [170, 80], [40, 80]]),
    edge([[300, 20], [170, 20], [170, 20], [170, 80], [300, 80]])
];
assert.ok(overlapCount(shared) > 0, "测试输入应包含共享段");
MD.resolveOverlaps(shared, new Map(boxes.map((b, i) => [String(i), b])));
assert.equal(overlapCount(shared), 0, "共享段必须分离");
assert.ok(orthogonal(shared), "移线后不能引入斜线");

/* 三边共用一条通道也能逐边让开，而不是因前两边失败提前终止。 */
const three = [
    edge([[40, 20], [170, 20], [170, 80], [300, 80]]),
    edge([[40, 20], [170, 20], [170, 80], [300, 80]]),
    edge([[300, 20], [170, 20], [170, 80], [40, 80]])
];
MD.resolveOverlaps(three, new Map(boxes.map((b, i) => [String(i), b])));
assert.equal(overlapCount(three), 0, "多重共享段必须全部分离");
assert.ok(orthogonal(three), "多重移线后仍须保持正交");

/* 一条线在通道中途汇入后，原通道可能由多段组成；必须整体平移。 */
const joined = [
    edge([[385, 253], [316, 253], [316, 345], [316, 363], [238, 363], [238, 375]]),
    edge([[385, 269], [316, 269], [316, 345], [316, 709], [238, 709]])
];
MD.resolveOverlaps(joined, new Map([
    ["a", box(385, 161, 174, 184)], ["b", box(91, 210, 129, 98)],
    ["c", box(91, 63, 114, 61)], ["d", box(84, 336, 154, 100)],
    ["e", box(77, 455, 168, 100)], ["f", box(70, 581, 168, 100)],
    ["g", box(581, 434, 140, 147)]
]));
assert.equal(overlapCount(joined), 0, "中途汇入后共线也必须分离");
assert.ok(orthogonal(joined), "同轴通道整体移动后不能留下斜接");

/* 同一水平通道被一束独立关系复用，保留端点并分配到平行通道。 */
const fan = [
    edge([[182, 76], [72, 76], [72, 112]]),
    edge([[182, 76], [135, 76], [135, 175]]),
    edge([[292, 76], [318, 76], [318, 175]]),
    edge([[292, 76], [396, 76], [396, 112]]),
    edge([[292, 76], [501, 76], [501, 175]]),
    edge([[292, 76], [588, 76], [588, 175]])
];
const fanEnds = fan.map(p => [p.pts[0], p.pts[p.pts.length - 1]]);
MD.resolveOverlaps(fan, new Map([
    ["a", box(182, 49, 110, 37)], ["b", box(28, 112, 83, 37)],
    ["c", box(196, 112, 75, 37)], ["d", box(364, 112, 75, 37)],
    ["e", box(49, 175, 173, 78)], ["f", box(273, 175, 126, 108)],
    ["g", box(455, 175, 174, 78)]
]));
assert.ok(overlapCount(fan) < 8, "同通道线束必须显著减少重合");
assert.ok(fan.every((p, i) => p.pts[0] === fanEnds[i][0] && p.pts[p.pts.length - 1] === fanEnds[i][1]),
    "分流不能改变任何关系端点");
assert.ok(orthogonal(fan), "线束分流后仍须保持正交");

// A large shared channel previously attempted 9^12 combinations and froze the UI.
// The VM timeout makes a missing search bound fail instead of hanging the suite.
const bundle = Array.from({ length: 12 }, (_, i) => edge([[i, 100], [200 + i, 100]]));
const originalEnds = bundle.map(p => [p.pts[0], p.pts[p.pts.length - 1]].map(q => ({ ...q })));
ctx.stressEdges = bundle;
vm.runInContext('route.resolveOverlaps(stressEdges, new Map())', ctx, { timeout: 5000 });
assert.equal(bundle.length, 12, "all edges must remain present");
assert.ok(orthogonal(bundle));
bundle.forEach((p, i) => {
    assert.deepEqual(p.pts[0], originalEnds[i][0]);
    assert.deepEqual(p.pts[p.pts.length - 1], originalEnds[i][1]);
});
console.log("diagram-routing-test: 11 组用例全部通过（含 12 条共享线压力回归）");

// 路径清理会改变段号，交点必须在清理后重新计算。
const simplified = [edge([[75, 0], [75, 100]]), edge([[0, 50], [50, 50], [100, 50]])];
MD.finalizeEdgePaths(simplified);
assert.equal(simplified[1].pts.length, 2);
assert.equal(simplified[1].jumps.length, 1);
assert.equal(simplified[1].jumps[0].si, 0);
assert.equal(simplified[1].jumps[0].at, 75);

vm.runInContext(`route.setModel({
 elements: [{id:'fork',metaClass:'uml:ForkNode'}, {id:'join',metaClass:'uml:JoinNode'},
 {id:'life',metaClass:'uml:Lifeline',name:'Participant'}, {id:'cf',metaClass:'uml:CombinedFragment',name:'loop'}],
 relations: [], diagrams: [], views: []
})`, ctx);
for (const [id, bounds] of [['fork','10,20,6,150'], ['join','20,30,150,6']]) {
    const svg = MD.shapeSvg({id, modelElementId:id, kind:'Bar', bounds}, null);
    assert.ok(svg.includes(id === 'fork' ? 'width="6" height="150"' : 'width="150" height="6"'));
}
const life = MD.shapeSvg({id:'line',modelElementId:'life',kind:'LifeLineLine',bounds:'50,40,0,300'}, null);
assert.ok(life.includes('<line') && life.includes('y2="340"') && life.includes('stroke-dasharray'));
const activation = MD.shapeSvg({id:'active',modelElementId:'life',kind:'Activation',bounds:'45,80,10,60'}, null);
assert.ok(activation.includes('fill="#ffffff"') && !activation.includes('<text'));
const fragment = MD.shapeSvg({id:'cf-view',modelElementId:'cf',kind:'CombinedFragment',bounds:'10,60,180,200'}, null);
assert.ok(fragment.includes('fill="none"'));

// 顺序消息保留时间坐标；结构关系直线不被正交化。
for (const kind of ['SeqMessage','SeqSelfMessage','DurationConstraint','Association','Include','ContainmentLink']) {
    const p = MD.edgeOf({id:kind,kind,bounds:'100,200; 30,80;'}, new Map());
    assert.equal(p.preserveRoute, true, kind);
    const original = JSON.stringify(p.pts); MD.finalizeEdgePaths([p]);
    assert.equal(JSON.stringify(p.pts), original, kind);
}

// 同图重复展示同一元素，后一个视图不能使前一个视图的线被“补”到远处。
vm.runInContext(`route.setModel({
 elements:[{id:'a',metaClass:'uml:OpaqueAction',name:'A'},{id:'b',metaClass:'uml:OpaqueAction',name:'B'}],
 relations:[{id:'diagram-link:e',metaClass:'ControlFlow',sourceId:'b',targetId:'a'}],
 diagrams:[{id:'d',name:'Repeated views'}], views:[
 {id:'a1',diagramId:'d',kind:'OpaqueAction',modelElementId:'a',bounds:'10,30,40,30'},
 {id:'b1',diagramId:'d',kind:'OpaqueAction',modelElementId:'b',bounds:'80,30,40,30'},
 {id:'b2',diagramId:'d',kind:'OpaqueAction',modelElementId:'b',bounds:'280,150,40,30'},
 {id:'e',diagramId:'d',kind:'ControlFlow',modelElementId:'diagram-link:e',bounds:'80,45;50,45;'}]
})`, ctx);
const repeated = MD.buildDiagramSvg(MD.getModel().diagrams[0]);
assert.ok(repeated.includes('points="50,45 80,45"'), '连线应保持连接前一个实例: ' + repeated.match(/<(?:path|polyline)[^>]*(?:points|d)="[^"]*"[^>]*>/g));
console.log('diagram-rendering-test: 5 组通用渲染回归通过');

const layeredModel = MD.getModel();
layeredModel.elements.push({id:'container',metaClass:'uml:State',name:'Container'});
layeredModel.views.unshift({id:'parent',diagramId:'d',kind:'State',modelElementId:'container',bounds:'0,0,350,240'});
// 模型索引有缓存，使用新的模型对象模拟正常导入。
MD.setModel(JSON.parse(JSON.stringify(layeredModel)));
const layered = MD.buildDiagramSvg(MD.getModel().diagrams[0]);
const parentAt = layered.indexOf('data-vid="parent"'), relationAt = layered.indexOf('data-kind="relation"');
assert.ok(parentAt >= 0 && relationAt > parentAt, '容器底色必须先于内部连线绘制');
assert.ok(layered.indexOf('data-vid="a1"') < relationAt, '关系线按当前显示原则绘制在普通节点上层');
console.log('diagram-layering-test: 容器、内部连线和普通节点层级通过');

// 有效路径对所有关系类型都保持原坐标：含斜线、自环、同轴折返、共享通道。
for (const kind of ['ControlFlow', 'ObjectFlow', 'Transition', 'Connector', 'Dependency', 'Association', 'Generalization', 'SeqSelfMessage']) {
    MD.setModel({elements:[],relations:[],diagrams:[{id:'routes',name:'Routes'}],views:[
        {id:'obstacle',diagramId:'routes',kind:'OpaqueAction',bounds:'60,20,40,80'},
        {id:'one',diagramId:'routes',kind,bounds:'180,50;120,50;80,70;80,50;0,50;'},
        {id:'two',diagramId:'routes',kind,bounds:'180,50;0,50;'}
    ]});
    const svg=MD.buildDiagramSvg(MD.getModel().diagrams[0]);
    assert.ok(svg.includes('points="0,50 80,50 80,70 120,50 180,50"'), kind + ': 原路径不能被障碍物或折返清理改动');
    assert.ok(svg.includes('points="0,50 180,50"'), kind + ': 原共享通道不能自动移线');
}

// 有源几何是 MagicDraw 的权威路线；冲突消解与状态机修复不能改写原始斜率和折点。
{
    const source = { pts: [P(10, 10), P(60, 40), P(110, 10)], preserveRoute: true, isStateTransition: true };
    const generated = { pts: [P(10, 10), P(60, 10), P(110, 10)], preserveRoute: false, isStateTransition: false };
    const original = JSON.stringify(source.pts);
    MD.resolveOverlaps([source, generated], new Map());
    assert.equal(JSON.stringify(source.pts), original, '重叠消解不得挪动MagicDraw源路径');
    MD.setModel({elements:[],relations:[],diagrams:[{id:'state-route',name:'State route'}],views:[]});
    const stateModel = MD.getModel();
    stateModel.elements.push({id:'s1',metaClass:'uml:State',name:'A'},{id:'s2',metaClass:'uml:State',name:'B'});
    stateModel.relations.push({id:'tr',metaClass:'uml:Transition',sourceId:'s1',targetId:'s2'});
    const stateView = MD.edgeOf({id:'trv',kind:'Transition',modelElementId:'tr',bounds:'10,10;60,40;110,10;'}, new Map([
        ['s1',{x:0,y:0,w:20,h:20,meid:'s1'}],['s2',{x:100,y:0,w:20,h:20,meid:'s2'}]
    ]));
    const originalStateRoute = JSON.stringify(stateView.pts);
    MD.normalizeStateTransitionRoutes([stateView], new Map([
        ['s1',{x:0,y:0,w:20,h:20,meid:'s1'}],['s2',{x:100,y:0,w:20,h:20,meid:'s2'}]
    ]));
    assert.equal(JSON.stringify(stateView.pts), originalStateRoute, '状态机修复不得重画有效源路由');
}

// 近似 T 形交点在另一段端点 0.5px 内，两种绘制顺序都不能画拱桥。
for(const eps of [
    [edge([[50,49.9],[50,100]]),edge([[0,50],[100,50]])],
    [edge([[0,50],[100,50]]),edge([[50,49.9],[50,100]])]
]) {
    MD.planJumps(eps);
    assert.equal(eps.reduce((n,p)=>n+p.jumps.length,0),0);
}
// 密集交点合并为一个桥区间，路径沿当前段不能折返。
const dense=[edge([[50,0],[50,100]]),edge([[52,0],[52,100]]),edge([[0,50],[100,50]])];
MD.planJumps(dense);
assert.equal(dense[2].jumps.length,2);
const densePath=MD.edgePathD(dense[2]);
assert.equal((densePath.match(/A/g)||[]).length,1,densePath);

// 缺失路径只能在两端图形实例唯一时恢复，不许猜测重复实例。
const repairBoxes=new Map([['a',{...box(0,0,40,40),meid:'a'}],['b',{...box(100,0,40,40),meid:'b'}]]);
assert.equal(MD.repairEdgePath([],{sourceId:'a',targetId:'b'},repairBoxes).length,2);
repairBoxes.set('b\u0000copy',{...box(200,100,40,40),meid:'b'});
assert.equal(MD.repairEdgePath([],{sourceId:'a',targetId:'b'},repairBoxes),null);
console.log('diagram-fidelity-test: 8 种关系的完整 SVG 路径保真、近端交点、密集拱桥、补线歧义通过');

const connectorGlyph={id:'glyph',kind:'FlowConnector',presentationKind:'graphic',modelElementScope:'element',bounds:'50,50,20,20',label:'A'};
assert.equal(MD.isEdgeView(connectorGlyph),false);
assert.ok(MD.shapeSvg(connectorGlyph,null).includes('<ellipse'));
assert.ok(MD.shapeSvg(connectorGlyph,null).includes('>A</text>'));
assert.equal(MD.isEdgeView({...connectorGlyph,id:'line',kind:'Connector',modelElementScope:'relation',bounds:'50,50;100,100;'}),true);
MD.setModel({elements:[],relations:[],diagrams:[{id:'matrix',name:'Matrix'}],views:[
    {id:'structure',diagramId:'matrix',kind:'Dependency Matrix',presentationKind:'diagram-structure'},
    {id:'frame',diagramId:'matrix',kind:'DiagramFrame',presentationKind:'diagram-structure',bounds:'0,0,333,110'}
]});
assert.equal(MD.isEdgeView(MD.getModel().views[0]),false);
assert.ok(!MD.buildDiagramSvg(MD.getModel().diagrams[0]).includes('解析结果未提供可绘制的图形内容'));
console.log('diagram-view-classification-test: 图结构记录、连接符节点、真实折线和空画布保留通过');

