/* 用内存版 IndexedDB 跑 app.js 里真实的 ModelLibrary 代码，验证 put/list/get/remove/clear。 */
const fs = require("fs");

const src = fs.readFileSync(
    "D:/huawang-daima/301/validator/src/main/resources/static/js/app.js", "utf8");

const start = src.indexOf("const ModelLibrary = (function () {");
if (start < 0) throw new Error("没找到 ModelLibrary 定义");
const endMark = "\n    })();";
const end = src.indexOf(endMark, start);
if (end < 0) throw new Error("没找到 ModelLibrary 结尾");
const code = src.slice(start, end + endMark.length) + "\nreturn ModelLibrary;";

/* ---------- 极简内存版 IndexedDB ---------- */
const DBS = new Map();
function makeStore() { return new Map(); }
class FakeRequest {
    constructor(run) { this.result = undefined; this.error = null; this._run = run; }
}
class FakeTransaction {
    constructor(db, names, mode) {
        this.db = db; this.mode = mode; this.error = null;
        this.oncomplete = null; this.onerror = null; this.onabort = null;
        this._ops = [];
        this._storeNames = Array.isArray(names) ? names : [names];
    }
    objectStore(name) {
        const self = this;
        if (!self._storeNames.includes(name)) throw new Error("store 未在事务范围内：" + name);
        const data = self.db._stores.get(name);
        const track = (fn) => {
            const req = new FakeRequest(fn);
            self._ops.push(req);
            return req;
        };
        return {
            put(v) { return track(() => { data.set(v.key, JSON.parse(JSON.stringify(v))); return v.key; }); },
            get(k) { return track(() => data.get(k)); },
            getAll() { return track(() => Array.from(data.values())); },
            delete(k) { return track(() => { data.delete(k); return undefined; }); },
            clear() { return track(() => { data.clear(); return undefined; }); }
        };
    }
}
class FakeDB {
    constructor() { this._stores = new Map(); this.objectStoreNames = { contains: n => this._stores.has(n) }; }
    createObjectStore(n) { this._stores.set(n, makeStore()); }
    transaction(names, mode) {
        const t = new FakeTransaction(this, names, mode);
        // 真实 IDB 在事务提交时才把请求结果公开；这里等一拍再跑，模拟异步
        setTimeout(() => {
            try {
                for (const req of t._ops) req.result = req._run();
                if (t.oncomplete) t.oncomplete();
            } catch (e) {
                t.error = e;
                if (t.onerror) t.onerror();
            }
        }, 0);
        return t;
    }
}
const indexedDB = {
    open() {
        const req = { result: null, error: null, onsuccess: null, onupgradeneeded: null, onerror: null };
        setTimeout(() => {
            let db = DBS.get("db");
            if (!db) { db = new FakeDB(); DBS.set("db", db); req.result = db; if (req.onupgradeneeded) req.onupgradeneeded(); }
            req.result = db;
            if (req.onsuccess) req.onsuccess();
        }, 0);
        return req;
    }
};

const window = { indexedDB };
const ModelLibrary = new Function("window", "indexedDB", code)(window, indexedDB);

(async () => {
    const meta1 = { key: "a.mdxml", fileName: "a.mdxml", elements: 855, diagrams: 54, modelId: "m1", importedAt: 1 };
    await ModelLibrary.put(meta1, { id: "m1", elements: [{}, {}] });

    let list = await ModelLibrary.list();
    console.log("put 后 list:", list.length, JSON.stringify(list[0]));
    if (list.length !== 1 || list[0].elements !== 855) throw new Error("put/list 不对");

    const body = await ModelLibrary.get("a.mdxml");
    console.log("get 正文元素数:", body.elements.length);
    if (body.elements.length !== 2) throw new Error("get 不对");

    await ModelLibrary.saveCurrent({ id: "m1", elements: [{ id: "session" }] });
    const current = await ModelLibrary.loadCurrent();
    if (!current || current.elements[0].id !== "session") throw new Error("当前会话保存/恢复失败");

    // 同名覆盖（去重）
    await ModelLibrary.put({ ...meta1, elements: 22, diagrams: 3, importedAt: 2 }, { id: "m1", elements: [{}] });
    list = await ModelLibrary.list();
    console.log("同名覆盖后条数:", list.length, "元素:", list[0].elements);
    if (list.length !== 1 || list[0].elements !== 22) throw new Error("同名覆盖失败（会变成重复记录）");

    // 再加一条并删除
    await ModelLibrary.put({ key: "b.mdxml", fileName: "b.mdxml", elements: 5, diagrams: 1, modelId: "m2", importedAt: 3 }, { id: "m2" });
    list = await ModelLibrary.list();
    console.log("两条后 list:", list.length);
    await ModelLibrary.remove("a.mdxml");
    list = await ModelLibrary.list();
    console.log("remove 后 list:", list.map(x => x.key).join(","));
    if (list.length !== 1 || list[0].key !== "b.mdxml") throw new Error("remove 不对");
    if (await ModelLibrary.get("a.mdxml") !== null) throw new Error("remove 没有清掉正文");

    await ModelLibrary.clear();
    list = await ModelLibrary.list();
    console.log("clear 后 list:", list.length);
    if (list.length !== 0) throw new Error("clear 不对");
    await ModelLibrary.put({ key: "current.mdxml", fileName: "current.mdxml", elements: 1, diagrams: 0, modelId: "current-model", importedAt: 4 },
        { id: "current-model", elements: [{ id: "large-model-sentinel" }] });
    await ModelLibrary.saveCurrent(null, "current.mdxml");
    const referenced = await ModelLibrary.loadCurrent();
    if (!referenced || referenced.id !== "current-model") throw new Error("模型库引用会话恢复失败");
    await ModelLibrary.clear();
    list = await ModelLibrary.list();
    if (list.length !== 0) throw new Error("clear 后模型库不为空");
    const preserved = await ModelLibrary.loadCurrent();
    if (!preserved || preserved.id !== "current-model") throw new Error("清空模型库破坏了当前工作模型");
    await ModelLibrary.clearCurrent();
    if (await ModelLibrary.loadCurrent() !== null) throw new Error("关闭模型后当前会话未清理");

    console.log("PASS: ModelLibrary 增删改查与同名覆盖全部正确");
})().catch(e => { console.error("FAIL:", e.message); process.exit(1); });
