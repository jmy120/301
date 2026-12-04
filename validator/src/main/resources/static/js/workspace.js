/* Shared desktop workspace: switch application views without reloading the shell. */
(function () {
    "use strict";

    const pages = {
        "index.html": { title: "工作台", index: 0 },
        "rule.html": { title: "规则配置", index: 1 },
        "result.html": { title: "校验结果", index: 2 },
        "tasks.html": { title: "校验记录", index: 3 }
    };
    const views = new Map();
    const currentPage = location.pathname.split("/").pop() || "index.html";
    let activePage = currentPage;
    let switching = false;
    let switchToken = 0;

    function pageName(value) {
        const name = String(value || "").split(/[?#]/)[0].split("/").pop();
        return pages[name] ? name : null;
    }

    function isTopLevel() {
        try { return window.top === window; } catch (e) { return true; }
    }

    function hostView(doc) {
        // Keep every page fully laid out inside the retained shell. The frame is
        // hidden by the parent layer, never by toggling its document to display:none.
        doc.body.classList.add("workspace-frame");
        const host = doc.createElement("div");
        host.className = "workspace-frame-content";
        while (doc.body.firstChild) host.appendChild(doc.body.firstChild);
        doc.body.appendChild(host);
        return host;
    }

    function visibleInFrame(doc, selector) {
        const node = doc.querySelector(selector);
        if (!node) return false;
        const style = doc.defaultView.getComputedStyle(node);
        return style.display !== "none" && style.visibility !== "hidden" && node.getClientRects().length > 0;
    }

    function frameReady(doc) {
        // Do not reveal a page while its first layout is still settling: that is
        // the white/blank frame users perceive as a flash when changing tabs.
        if (!doc || doc.readyState !== "complete") return false;
        if (!doc.body || doc.body.clientWidth === 0 || doc.body.clientHeight === 0) return false;
        const app = doc.querySelector(".app");
        const page = doc.querySelector(".page, .result-page, .page-content");
        if (!app || !page) return false;
        if (!visibleInFrame(doc, ".app")) return false;
        // A hidden iframe still has layout, but deferred browser work can land on
        // the first visible frame. Flush style + layout while it is hidden so the
        // first frame the compositor presents is already the finished one.
        void doc.body.offsetWidth;
        const topbar = Array.from(app.children).find(node => node.classList.contains("topbar"));
        if (topbar && doc.defaultView.getComputedStyle(topbar).display === "none") return false;
        return true;
    }

    function prepareFrame(page, frame) {
        const win = frame.contentWindow;
        const doc = frame.contentDocument;
        if (!win || !doc || !doc.body) return false;
        if (frame.dataset.ready === "true") return true;
        if (!frameReady(doc)) return false;
        const host = hostView(doc);
        views.set(page, { frame, host, win });
        frame.dataset.ready = "true";
        frame.addEventListener("load", () => {
            // Only the initial hidden document is retained; an explicit reload resets it.
            if (frame.dataset.ready !== "true") prepareFrame(page, frame);
        });
        return true;
    }

    function loadView(page) {
        if (views.has(page)) return Promise.resolve(views.get(page));
        return new Promise((resolve, reject) => {
            const frame = document.createElement("iframe");
            frame.className = "workspace-view";
            frame.dataset.page = page;
            frame.title = pages[page].title;
            frame.setAttribute("aria-hidden", "true");
            frame.addEventListener("load", () => {
                try {
                    if (prepareFrame(page, frame)) resolve(views.get(page));
                } catch (e) { reject(e); }
            }, { once: true });
            frame.src = page;
            document.body.appendChild(frame);
            // The initial `load` means the document is parsed, not necessarily
            // painted. Give the embedded scripts one short settle interval before
            // deciding readiness; already-loaded views resolve immediately.
            const settle = window.setInterval(() => {
                if (!frame.isConnected) {
                    window.clearInterval(settle);
                    reject(new Error(pages[page].title + "视图已移除"));
                    return;
                }
                if (prepareFrame(page, frame)) {
                    window.clearInterval(settle);
                    resolve(views.get(page));
                }
            }, 24);
            window.setTimeout(() => window.clearInterval(settle), 2400);
        });
    }

    function activate(page, historyMode) {
        const target = views.get(page);
        if (!target) return false;

        // Keep the complete current page (including its shell) visible until the
        // target layer is really on top. Never blank the shell while waiting.
        views.forEach((view, name) => {
            const visible = name === page;
            view.frame.classList.toggle("active", visible);
            view.frame.setAttribute("aria-hidden", visible ? "false" : "true");
            view.frame.tabIndex = visible ? 0 : -1;
        });



        document.querySelectorAll(".doctype-tabs a").forEach(a => {
            const selected = pageName(a.getAttribute("href")) === page;
            a.classList.toggle("active", selected);
            if (selected) a.setAttribute("aria-current", "page");
            else a.removeAttribute("aria-current");
        });
        activePage = page;
        // Retained pages must refresh shared data on entry. Showing cached DOM
        // alone leaves result.html pointing at the previously loaded model.
        try {
            if (target.win && typeof target.win.dispatchEvent === "function") {
                target.win.dispatchEvent(new target.win.CustomEvent("sysml:workspaceactivate", {
                    detail: { page: page }
                }));
            }
        } catch (e) { console.warn("页面同步失败", page, e); }
        document.title = "SysML模型解析与校验系统 - " + pages[page].title;
        if (historyMode !== "restore") history.replaceState({ workspacePage: page }, "", page);
        return true;
    }

    async function navigate(page, historyMode) {
        if (!page || page === activePage && page === currentPage) return;
        switching = true;
        const token = ++switchToken;
        const promise = (async () => {
            try {
                const view = await loadView(page);
                if (token !== switchToken || !view || !views.has(page)) return;
                // The target remains hidden while its first two frames are painted.
                // Waiting here is safe: the current page and header are still shown.
                await new Promise(resolve => {
                    const win = view.win;
                    if (!win || typeof win.requestAnimationFrame !== "function") { resolve(); return; }
                    win.requestAnimationFrame(() => win.requestAnimationFrame(resolve));
                });
                if (token !== switchToken || !views.has(page)) return;
                activate(page, historyMode);
            } catch (e) {
                console.error(e);
                location.href = page; // Functional fallback when a frame cannot initialize.
            } finally {
                if (token === switchToken) switching = false;
            }
        })();
        try { return await promise; }
        finally { switching = false; }
    }
    function requestedPage(href) {
        if (!href) return null;
        try {
            const url = new URL(href, location.href);
            return url.origin === location.origin ? pageName(url.pathname) : null;
        } catch (e) { return null; }
    }

    function interceptLinks(doc) {
        doc.addEventListener("click", event => {
            if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
            const anchor = event.target.closest("a[href]");
            const page = requestedPage(anchor && anchor.getAttribute("href"));
            if (!page || anchor.target) return;
            event.preventDefault();
            navigate(page, "push");
        }, true);
    }

    function registerCurrentView() {
        // The root page participates in the same view map as every iframe. Without
        // this, returning to model creates an iframe for index.html, then hides the
        // root app and loses its state instead of revealing the original page.
        const root = document.querySelector(".app");
        const host = document.createElement("div");
        host.className = "workspace-root";
        const frame = document.createElement("div");
        frame.className = "workspace-view";
        frame.dataset.page = currentPage;
        frame.setAttribute("aria-hidden", "false");
        if (root) {
            while (document.body.firstChild) host.appendChild(document.body.firstChild);
            frame.appendChild(host);
            document.body.appendChild(frame);
        }
        views.set(currentPage, { frame, host, win: window, root });
        frame.classList.add("active");
    }
    function init() {
        if (!isTopLevel() || !pages[currentPage]) return;
        registerCurrentView();
        interceptLinks(document);
        const initial = document.querySelector(".app > .topbar");
        if (initial) initial.dataset.workspaceShell = currentPage;
        Object.keys(pages).filter(page => page !== currentPage).forEach(page => {
            loadView(page).then(() => {
                interceptLinks(views.get(page).frame.contentDocument);
                if (activePage === page) activate(page, "restore");
            }).catch(e => console.warn("辅助视图预加载失败", page, e));
        });
        history.replaceState({ workspacePage: currentPage }, "", location.href);
        window.addEventListener("popstate", event => {
            const page = pageName(location.pathname);
            if (page) navigate(page, "restore");
        });
    }

    function loadCurrentModel() {
        try {
            const snapshot = window.parent && window.parent.SysMLWorkbenchSnapshot && window.parent.SysMLWorkbenchSnapshot();
            if (snapshot && snapshot.model) return Promise.resolve(snapshot.model);
        } catch (e) { /* Cross-origin fallback uses the local model session. */ }
        return new Promise(resolve => {
            if (!window.indexedDB) { resolve(null); return; }
            const open = indexedDB.open("sysml-model-library", 2);
            open.onerror = () => resolve(null);
            open.onsuccess = () => {
                const db = open.result;
                if (!db.objectStoreNames.contains("session")) { db.close(); resolve(null); return; }
                const request = db.transaction("session", "readonly").objectStore("session").get("current");
                request.onerror = () => { db.close(); resolve(null); };
                request.onsuccess = () => {
                    const row = request.result;
                    if (!row || row.model) { db.close(); resolve(row && row.model || null); return; }
                    if (!row.libraryKey || !db.objectStoreNames.contains("body")) { db.close(); resolve(null); return; }
                    const body = db.transaction("body", "readonly").objectStore("body").get(row.libraryKey);
                    body.onerror = () => { db.close(); resolve(null); };
                    body.onsuccess = () => { db.close(); resolve(body.result && body.result.model || null); };
                };
            };
        });
    }
    function notifyTasksChanged() {
        // Embedded pages send the update through the retained workspace owner.
        if (!isTopLevel()) {
            try {
                if (window.parent.SysMLWorkspace) {
                    window.parent.SysMLWorkspace.notifyTasksChanged();
                    return;
                }
            } catch (e) { console.warn("记录同步失败", e); }
        }
        const targets = new Set([window]);
        views.forEach(view => targets.add(view.win));
        targets.forEach(win => {
            try { win.dispatchEvent(new win.CustomEvent("sysml:taskschanged")); }
            catch (e) { console.warn("记录列表同步失败", e); }
        });
    }
    window.SysMLWorkspace = { navigate: page => navigate(pageName(page), "push"), loadCurrentModel, notifyTasksChanged };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
    else init();
})();
