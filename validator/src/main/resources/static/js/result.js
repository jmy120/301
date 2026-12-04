/* =========================================================
   校验结果页逻辑：展示上次校验结果（localStorage 缓存）
   ========================================================= */
(() => {
    "use strict";

    const $ = sel => document.querySelector(sel);

    function kv(k, v) {
        return "<div class='kv'><span class='k'>" + esc(k) + "</span><span class='v'>" + esc(v) + "</span></div>";
    }

    function renderEmpty() {
        $("#summary-cards").innerHTML =
            "<div class='card-stat' style='flex:2;'><div class='label'>暂无校验结果</div>" +
            "<div class='num info' style='font-size:16px;line-height:1.6;'>请先在「工作台」导入模型或解析结果并执行校验</div></div>";
        $("#issues-body").innerHTML = "";
        $("#issue-count").textContent = "";
        const bar = $("#issues-bar");
        if (bar) bar.hidden = true;
    }

    function renderResult(result) {
        const model = MODEL || {};
        const sum = calcSummary(result);
        /* sub：卡片第二行小字，tip：悬停解释口径，unit：主数字后的单位小标。
         * unit 用 11px 而不是跟数字同字号——「1967 次」按 19px 会顶到卡片边缘，
         * 把这张卡撑得比同排其它卡宽，一排卡片就不齐了。 */
        const card = (label, value, cls, sub, tip, unit) =>
            "<div class='card-stat'" + (tip ? " title='" + esc(tip) + "'" : "") + ">" +
            "<div class='label'>" + esc(label) + "</div>" +
            "<div class='num " + (cls || "") + "'>" + esc(value) +
            (unit ? "<span class='u'>" + esc(unit) + "</span>" : "") + "</div>" +
            (sub ? "<div class='sub'>" + esc(sub) + "</div>" : "") + "</div>";

        /* 覆盖 = 真正执行过的规则条数 / 规则库启用条数。旧记录没有 rulesEnabled，
         * 只能显示前半段，不能补一个猜出来的分母。 */
        const coverText = sum.rulesEnabled > 0
            ? sum.rulesMatched + " / " + sum.rulesEnabled + " 条"
            : sum.rulesMatched + " 条";
        const coverTip = "规则执行 " + sum.rulesExecuted + " 次：一条规则在一个可检对象上执行算一次；"
            + "覆盖 " + sum.rulesMatched + " 条"
            + (sum.rulesEnabled > 0
                ? "，规则库启用 " + sum.rulesEnabled + " 条，其余 " + (sum.rulesEnabled - sum.rulesMatched)
                  + " 条在本模型里没有对应对象，未执行"
                : "");

        $("#summary-cards").innerHTML =
            card("阻断", sum.counts.BLOCKER, "blocker") +
            card("错误", sum.counts.ERROR, "error") +
            card("警告", sum.counts.WARNING, "warning") +
            card("提示", sum.counts.INFO, "info") +
            card("规则执行", sum.rulesExecuted, "", "覆盖 " + coverText, coverTip, "次") +
            card("耗时", (result.durationMs != null ? result.durationMs : "-") + " ms", "");

        const issues = result.issues || [];
        CURRENT_ISSUES = issues;
        const barEl = $("#issues-bar");
        if (barEl) barEl.hidden = !issues.length;
        /* 分页渲染：119 行一次性铺满 DOM 既卡又难找，滚到底还容易丢行号。
         * 索引仍用全局下标（data-idx），右键菜单取原始数据不受分页影响。 */
        renderIssues();

        const st = result.statistics || {};
        const time = Store.load(Store.KEY_RESULT_TIME);
        $("#task-info").innerHTML =
            kv("模型ID", result.modelId || "-") +
            "<div class='kv'><span class='k'>执行状态</span><span class='v'><span class='ok'>✔ 已完成</span></span></div>" +
            kv("发现问题", issues.length + " 个") +
            kv("规则执行", sum.rulesExecuted + " 次（覆盖 " + coverText + "）") +
            kv("耗时", (result.durationMs != null ? result.durationMs : "-") + " ms") +
            kv("结果生成", time || "-") +
            kv("悬空引用", st.danglingReferences != null ? st.danglingReferences : "-") +
            kv("重复ID", st.duplicateIds != null ? st.duplicateIds : "-");
        const hint = document.getElementById("result-hint");
        if (hint) {
            hint.textContent = "提示：本页展示的是最近一次校验结果；修改/停用规则后，请回到工作台重新点「开始校验」";
        }

        const m = model;
        const ms = m.statistics || {};
        const modelStatsEl = $("#model-stats");
        if (m.elements || m.relations || m.diagrams || m.views || st.elements) {
            modelStatsEl.innerHTML =
                kv("元素", ms.elements != null ? ms.elements : (m.elements || []).length) +
                kv("关系", ms.relations != null ? ms.relations : (m.relations || []).length) +
                kv("图", ms.diagrams != null ? ms.diagrams : (m.diagrams || []).length) +
                kv("视图", ms.views != null ? ms.views : (m.views || []).length);
        } else {
            modelStatsEl.innerHTML = "<p class='muted'>暂无模型统计</p>";
        }

        // 模型结构树
        renderTree("");
    }

    /* ---------- 问题列表的搜索 / 级别筛选 ----------
     * 原先问题列表只有翻页，119 条要一页页翻着找。加一层纯前端过滤：
     * 过滤实现（hlEsc / filterIssues）在 common.js，与工作台右栏共用同一份代码。 */
    const ISSUE_FILTER = { sev: "all", raw: "" };
    const treeScopes = new Map();
    // 问题定位独立于筛选范围，树重绘时也不能被筛选状态覆盖。
    let locatedIssueKey = null;
    let multiScope = false;
    let treeScopeIds = null;
    const scopeKey = selection => selection.kind + ":" + selection.id;
    const scopeCache = new Map();
    function scopeIds(selection) {
        const key = scopeKey(selection);
        if (!scopeCache.has(key)) scopeCache.set(key, issueScopeIds(MODEL || {}, selection.kind, selection.id));
        return scopeCache.get(key);
    }
    function scopeName(selection) {
        const ref = modelRefById(MODEL, selection.id);
        return ref ? derivedElementName(MODEL, ref.o) || ref.name : selection.id;
    }
    function setMultiScope(enabled) {
        multiScope = enabled;
        const button = $("#tree-filter-multi");
        button.setAttribute("aria-pressed", String(enabled));
        button.textContent = enabled ? "完成多选" : "多选";
        $("#tree-filter-hint").textContent = enabled
            ? "勾选多个对象；选择包包含其全部后代"
            : "点击对象筛选；Ctrl＋点击增减，已选范围保持不变";
        syncScopeChecks();
    }
    function syncScopeChecks() {
        $("#tree-wrap").querySelectorAll("li[data-kind][data-id]").forEach(li => {
            const selected = treeScopes.has(scopeKey(li.dataset));
            const included = !selected && !!treeScopeIds && treeScopeIds.has(li.dataset.id);
            li.classList.toggle("select", selected);
            const located = scopeKey(li.dataset) === locatedIssueKey;
            li.classList.toggle("issue-located", located);
            if (located) li.setAttribute("aria-current", "true");
            else li.removeAttribute("aria-current");
            li.classList.toggle("scope-included", included);
            const row = li.querySelector(":scope > .tw");
            if (!row) return;
            let check = row.querySelector(".result-scope-check");
            if (!multiScope) { if (check) check.remove(); return; }
            if (!check) {
                check = document.createElement("input");
                check.type = "checkbox";
                check.className = "result-scope-check";
                check.setAttribute("aria-label", "筛选此对象及后代");
                row.insertBefore(check, row.querySelector(".toggle")?.nextSibling || row.firstChild);
            }
            check.checked = selected;
            check.indeterminate = included;
            check.disabled = included;
            check.title = included ? "已包含在所选范围中；移除对应上级对象后可单独选择" : "筛选此对象及后代";
        });
    }
    function updateTreeScope() {
        treeScopeIds = treeScopes.size ? new Set() : null;
        treeScopes.forEach(selection => {
            scopeIds(selection).forEach(id => treeScopeIds.add(id));
        });
        const names = Array.from(treeScopes.values(), selection => {
            return scopeName(selection);
        });
        const label = $("#tree-filter-label");
        label.textContent = names.length ? "筛选：" + names.slice(0, 2).join("、") + (names.length > 2 ? " 等 " + names.length + " 项" : "") : "全部对象";
        label.title = names.join("、");
        $("#tree-filter-clear").hidden = !names.length;
        const selectedList = $("#tree-filter-selection");
        selectedList.hidden = !names.length;
        selectedList.querySelector("summary").textContent = "已选 " + names.length + " 项（含后代） · 查看 / 移除";
        $("#tree-filter-items").innerHTML = Array.from(treeScopes, ([key, selection]) =>
            "<div class='result-scope-item'><span title='" + esc(scopeName(selection)) + "'>" + esc(scopeName(selection)) +
            "</span><button type='button' data-remove-scope='" + esc(key) + "' aria-label='移除 " + esc(scopeName(selection)) + "'>移除</button></div>"
        ).join("");
        syncScopeChecks();
        applyIssueFilter();
    }
    function clearTreeScope() {
        treeScopes.clear();
        updateTreeScope();
    }
    let ISSUE_KWS = [];

    function visibleIssueRows() {
        const hits = filterIssues(MODEL, CURRENT_ISSUES, ISSUE_FILTER.sev, ISSUE_KWS);
        if (!treeScopeIds) return hits;
        return hits.filter(hit => treeScopeIds.has(String(hit.issue.elementId || "")));
    }

    /* 顶部「共 N 条」：有筛选时改成「筛出 X / 共 N 条」 */
    function updateIssueCount(hitCount) {
        const el = $("#issue-count");
        if (!el) return;
        const total = CURRENT_ISSUES.length;
        const filtering = !!treeScopes.size || !!ISSUE_KWS.length || ISSUE_FILTER.sev !== "all";
        if (!total) { el.textContent = ""; return; }
        el.textContent = filtering ? "筛出 " + hitCount + " / 共 " + total + " 条" : "共 " + total + " 条";
    }

    function applyIssueFilter() {
        const bar = $("#issues-bar");
        if (bar) bar.hidden = !CURRENT_ISSUES.length;
        // 筛选后剩下来的行高可能完全不同（全是短描述 / 全是长描述），条数要重量
        renderIssues();
    }

    function paintIssues(hits) {
        const body = $("#issues-body");
        if (!body) return;
        // 不分页：整表交给表格容器滚动，data-idx 仍是原始列表下标。
        body.innerHTML = hits.map(h => issueRow(h.issue, h.idx, MODEL)).join("");
    }

    function renderIssues() {
        const body = $("#issues-body");
        if (!body) return;
        const hits = visibleIssueRows();
        updateIssueCount(hits.length);
        if (!CURRENT_ISSUES.length) {
            body.innerHTML = "<tr class='empty-row'><td colspan='6'>✔ 未发现校验问题</td></tr>";
            return;
        }
        if (!hits.length) {
            body.innerHTML = "<tr class='iss-no-hit'><td colspan='6'>" +
                "没有匹配的问题（共 " + CURRENT_ISSUES.length + " 条）· " +
                "<span class='iss-reset' id='iss-reset'>清除筛选条件</span></td></tr>";
            return;
        }
        paintIssues(hits);
    }

    function refitIssues() { renderIssues(); }
    function issueRow(issue, idx, model) {
        const s = sevInfo(issue.severity);
        // 「元素」列只放可读名：完整串是「名字（裸 ID）」，150 px 的列会被 ID 撑成六行，
        // 整串仍留在悬停提示里（复制 ID 走右键菜单，不受影响）
        const full = issueElementLabel(model, issue);
        const short = issueElementShort(model, issue);
        const elId = issue.elementId
            ? (short === String(issue.elementId)
                ? "<code class='el2' title='" + esc(full) + "'>" + hlEsc(short, ISSUE_KWS) + "</code>"
                : "<span class='el2' title='" + esc(full) + "'>" + hlEsc(short, ISSUE_KWS) + "</span>")
            : "-";
        /* XPath 动辄 100+ 字符，折行会把整行撑到 5 行高、一屏只剩 4 条。
         * 单行省略 + 悬停看全串，右键菜单本来也能整条复制。 */
        const xp = issue.xpath
            ? "<code class='xp' title='" + esc(issue.xpath) + "'>" + hlEsc(issue.xpath, ISSUE_KWS) + "</code>"
            : "-";
        // data-idx 供右键菜单取回这条问题的原始数据（描述、XPath 在 <td> 里被转义/截断过）
        const rowAttr = " data-idx='" + (idx == null ? -1 : idx) + "'" +
            (issue.elementId ? " data-el-id='" + esc(String(issue.elementId)) + "'" : "");
        return "<tr" + rowAttr + ">" +
            "<td><span class='badge-sev " + s.cls + "'>" + esc(s.label) + "</span></td>" +
            "<td>" + hlEsc(issue.ruleCode || issue.code || "-", ISSUE_KWS) + "</td>" +
            "<td class='left'>" + hlEsc(issue.ruleName || "-", ISSUE_KWS) + "</td>" +
            "<td>" + elId + "</td>" +
            /* 描述限两行（.msg2）：行高统一才能把"每页几条"算准，页面才能次次铺满；
               完整文本挂 title，右键菜单也能整条复制 */
            "<td class='left wrap'><div class='msg2' title='" + esc(issue.message || "") + "'>" +
                hlEsc(issue.message || "-", ISSUE_KWS) + "</div></td>" +
            "<td class='left wrap'>" + xp + "</td>" +
            "</tr>";
    }

    /* 在左侧模型结构树中展开路径并高亮问题对应的元素/关系/图 */
    function locateIssueElement(model, id) {
        if (!id) return;
        const ref = modelRefById(model, id);
        if (!ref) { showToast("模型树中未找到元素 " + id, "info"); return; }
        if (!ref.inTree) { showToast("“" + id + "”是图上的绘图元素，不在模型树中", "info"); return; }
        locatedIssueKey = scopeKey(ref);
        const search = $("#tree-search");
        if (search && search.value) search.value = "";
        if (!revealTreeItem($("#tree-wrap"), ref.kind, ref.id)) {
            showToast("模型树中未找到元素 " + id, "info");
        }
        syncScopeChecks();
    }

    /** 保存校验记录，并将 Word 报告导出到用户选择的位置 */
    async function saveTaskAndReport() {
        const model = MODEL || await (window.SysMLWorkspace?.loadCurrentModel?.() || Promise.resolve(Store.load(Store.KEY_MODEL)));
        if (!model || !model.elements) {
            showToast("没有可用的模型数据，请先回工作台导入模型或解析结果", "error");
            return;
        }
        const name = await askText({
            title: "保存为校验记录",
            label: "记录名称",
            placeholder: "留空则按模型名自动生成",
            hint: "记录会连同当前模型快照一起入库，随后可选择 Word 报告的保存位置。",
            confirmText: "保存并导出 Word"
        });
        if (name === null) return;   // 用户取消
        const btn = $("#btn-task-report");
        setBusy(btn, true, "正在保存记录…");
        try {
            const res = await Api.postJson("/api/tasks", {
                taskName: name,
                modelName: (model.source && model.source.fileName) || null,
                modelJson: JSON.stringify(model),
                builtinOnly: false
            });
            if (!res || res.success === false) {
                throw new Error((res && res.message) || "保存失败");
            }
            const taskId = res.data.id;
            showToast("校验记录 #" + taskId + " 已创建，正在准备 Word 报告…", "success");
            const busyLabel = btn.querySelector(".lbl");
            if (busyLabel) busyLabel.textContent = "正在导出 Word…";
            const report = await saveUrlViaShell(
                "/api/tasks/" + taskId + "/report?format=docx",
                "task-" + taskId + "-report.docx",
                "Word 文档 (*.docx)|*.docx",
                "Word"
            );
            if (report && report.canceled) {
                showToast("校验记录已保存；你取消了 Word 报告导出。", "info");
            } else if (report && report.silent) {
                // 桌面外壳已负责显示保存成功或失败提示。
            } else if (report && report.ok) {
                showToast("Word 报告已保存：" + (report.path || ""), "success");
            } else {
                showToast("校验记录已保存，但 Word 报告导出失败：" + ((report && report.error) || "未知错误"), "error");
            }
        } catch (e) {
            showToast(e.message, "error");
        } finally {
            setBusy(btn, false);
        }
    }
    /* 整模型 localStorage 里 1.3 MB，一次 JSON.parse ≈4 ms：
       全页只在 init 解析一次，之后所有引用解析走同一对象上的 refIndex。 */
    let MODEL = null;
    let CURRENT_ISSUES = [];   // 右键菜单按行号取回问题原始数据

    /* ---------- 右键菜单（参考 MagicDraw 的上下文菜单） ---------- */
    function treeContextItems(ev) {
        // 关系分组行：只给展开/折叠
        const relGrp = ev.target.closest ? ev.target.closest("li.relgrp") : null;
        if (relGrp) {
            return [
                { head: "关系分组" },
                { label: "展开本组", icon: "chevD", onClick: () => treeSetOpen(relGrp, true) },
                { label: "折叠本组", icon: "chevR", onClick: () => treeSetOpen(relGrp, false) },
                { sep: true }
            ].concat(appMenuItems());
        }
        const li = ev.target.closest ? ev.target.closest("li[data-kind]") : null;
        const items = [];
        if (li) {
            const kind = li.dataset.kind, id = li.dataset.id;
            const ref = modelRefById(MODEL, id);
            const o = (ref && ref.o) || {};
            const name = (ref && ref.name) || id;
            items.push({ head: o.qualifiedName || name });
            items.push({
                label: "在树中展开定位", icon: "target",
                onClick: () => {
                    const s = $("#tree-search");
                    if (s && s.value) { s.value = ""; renderTree(""); }
                    if (!revealTreeItem($("#tree-wrap"), kind, id)) showToast("模型树中未找到元素 " + id, "info");
                }
            });
            if (li.classList.contains("folder")) {
                items.push({ label: "展开全部子级", icon: "chevD", onClick: () => treeSetOpen(li, true) });
                items.push({ label: "折叠全部子级", icon: "chevR", onClick: () => treeSetOpen(li, false) });
            }
            items.push({ sep: true });
            items.push({ label: "复制名称", icon: "paste", onClick: () => copyText(name, "名称") });
            items.push({ label: "复制限定名", disabled: !o.qualifiedName, onClick: () => copyText(o.qualifiedName || "", "限定名") });
            items.push({ label: "复制 ID", onClick: () => copyText(id, "ID") });
            items.push({ label: "复制 XPath", disabled: !o.sourceXPath, onClick: () => copyText(o.sourceXPath || "", "XPath") });
            items.push({ sep: true });
            return items.concat(appMenuItems());
        }
        items.push({ head: MODEL ? "模型 " + (((MODEL.source || {}).fileName) || "") : "模型树" });
        items.push({ label: "全部展开", icon: "chevD", onClick: () => treeSetOpen($("#tree-wrap .tfile"), true) });
        items.push({ label: "全部折叠", icon: "chevR", onClick: () => treeSetOpen($("#tree-wrap .tfile"), false) });
        items.push({ sep: true });
        items.push({ label: "刷新模型树", icon: "refresh", onClick: () => renderTree("") });
        items.push({ sep: true });
        return items.concat(appMenuItems());
    }

    function issueContextItems(ev) {
        const tr = ev.target.closest ? ev.target.closest("tr[data-idx]") : null;
        const body = $("#issues-body");
        if (body) body.querySelectorAll("tr.selected").forEach(r => r.classList.remove("selected"));
        if (tr) tr.classList.add("selected");
        const items = [];
        const idx = tr ? parseInt(tr.dataset.idx, 10) : -1;
        const issue = (idx >= 0 ? CURRENT_ISSUES[idx] : null) || null;
        if (issue) {
            const s = sevInfo(issue.severity);
            const eid = issue.elementId ? String(issue.elementId) : "";
            items.push({ head: (issue.ruleCode || issue.code || "校验问题") + " · " + s.label });
            items.push({ label: "在模型树中定位", icon: "target", disabled: !eid, onClick: () => locateIssueElement(MODEL, eid) });
            items.push({ sep: true });
            items.push({ label: "复制问题描述", icon: "paste", onClick: () => copyText(issue.message || "", "问题描述") });
            items.push({ label: "复制 XPath", disabled: !issue.xpath, onClick: () => copyText(issue.xpath || "", "XPath") });
            items.push({ label: "复制问题编号", disabled: !(issue.ruleCode || issue.code), onClick: () => copyText(issue.ruleCode || issue.code || "", "问题编号") });
            items.push({ label: "复制元素 ID", disabled: !eid, onClick: () => copyText(eid, "元素 ID") });
            items.push({ sep: true });
        }
        return items.concat(appMenuItems());
    }

    function renderTree(q) {
        const wrap = $("#tree-wrap");
        wrap.innerHTML = q ? treeSearchHtml(MODEL, q) : buildTree(MODEL);
        bindTreeToggle(wrap);
        bindTreeOpen(wrap, li => treeToggleRow(li));
        if (!wrap.__scopeSelectBound) {
            wrap.__scopeSelectBound = true;
            wrap.addEventListener("click", event => {
                if (event.target.closest(".toggle")) { syncScopeChecks(); return; }
                const li = event.target.closest("li[data-kind][data-id]");
                if (!li || event.target.closest("li") !== li) return;
                const selection = { kind: li.dataset.kind, id: li.dataset.id };
                const key = scopeKey(selection);
                const additive = multiScope || event.ctrlKey || event.metaKey;
                if (!additive) { treeScopes.clear(); treeScopes.set(key, selection); }
                else if (treeScopes.has(key)) treeScopes.delete(key);
                else {
                    if (treeScopeIds && treeScopeIds.has(selection.id)) return;
                    const ids = scopeIds(selection);
                    for (const [oldKey, old] of treeScopes) {
                        if (ids.has(old.id)) treeScopes.delete(oldKey);
                    }
                    treeScopes.set(key, selection);
                }
                updateTreeScope();
            });
            new MutationObserver(syncScopeChecks).observe(wrap, { childList: true, subtree: true });
        }
        syncScopeChecks();
    }

    const RESULT_LAYOUT_KEY = "mbse.result.layout.v1";
    function initResultLayout() {
        const page = document.querySelector(".result-page");
        const left = $("#result-left-panel");
        const split = $("#result-split-left");
        const right = $("#result-right-panel");
        const collapse = $("#btn-result-right-collapse");
        if (!page || !left || !right) return;
        let state = {};
        try { state = JSON.parse(localStorage.getItem(RESULT_LAYOUT_KEY) || "{}"); } catch (e) { state = {}; }
        const save = () => {
            state.leftWidth = Math.round(left.getBoundingClientRect().width);
            if (!right.classList.contains("collapsed")) state.rightWidth = Math.round(right.getBoundingClientRect().width);
            state.rightCollapsed = right.classList.contains("collapsed");
            try { localStorage.setItem(RESULT_LAYOUT_KEY, JSON.stringify(state)); } catch (e) { /* storage unavailable */ }
        };
        if (state.leftWidth) left.style.width = Math.max(200, Math.min(460, state.leftWidth)) + "px";
        if (state.rightWidth) right.style.width = Math.max(220, Math.min(900, state.rightWidth)) + "px";
        const setRightCollapsed = collapsed => {
            right.classList.toggle("collapsed", collapsed);
            right.style.width = collapsed ? "36px" : ((state.rightWidth || 322) + "px");
            collapse.setAttribute("aria-expanded", String(!collapsed));
            collapse.classList.toggle("collapsed", collapsed);
            collapse.title = collapsed ? "展开信息栏" : "收起信息栏";
            save();
        };
        if (state.rightCollapsed) setRightCollapsed(true);
        else collapse.setAttribute("aria-expanded", "true");
        collapse.addEventListener("click", () => setRightCollapsed(!right.classList.contains("collapsed")));
        if (split) {
            split.addEventListener("mousedown", event => {
                if (event.button !== 0) return;
                event.preventDefault();
                const startX = event.clientX;
                const startW = left.getBoundingClientRect().width;
                split.classList.add("active");
                document.body.classList.add("resizing", "col");
                const move = ev => {
                    const width = Math.max(200, Math.min(460, startW + ev.clientX - startX));
                    left.style.width = width + "px";
                };
                const up = () => {
                    window.removeEventListener("mousemove", move);
                    window.removeEventListener("mouseup", up);
                    split.classList.remove("active");
                    document.body.classList.remove("resizing", "col");
                    save();
                };
                window.addEventListener("mousemove", move);
                window.addEventListener("mouseup", up);
            });
        }
    }

    function init() {
        MODEL = Store.load(Store.KEY_MODEL);
        initResultLayout();
        $("#tree-filter-clear").addEventListener("click", clearTreeScope);
        $("#tree-filter-multi").addEventListener("click", () => setMultiScope(!multiScope));
        $("#tree-filter-items").addEventListener("click", event => {
            const button = event.target.closest("[data-remove-scope]");
            if (!button) return;
            treeScopes.delete(button.dataset.removeScope);
            updateTreeScope();
        });
        const back = () => {
            if (window.SysMLWorkspace) window.SysMLWorkspace.navigate("index.html");
            else location.href = "index.html";
        };
        $("#btn-back").addEventListener("click", back);
        $("#btn-revalidate").addEventListener("click", back);
        $("#btn-task-report").addEventListener("click", saveTaskAndReport);

        // 模型树搜索
        let searchTimer = null;
        $("#tree-search").addEventListener("input", e => {
            clearTimeout(searchTimer);
            const q = e.target.value.trim().toLowerCase();
            searchTimer = setTimeout(() => renderTree(q), 120);
        });

        /* 问题列表的搜索 / 级别筛选。防抖 120 ms，与模型树同一个节奏。 */
        const issSearch = $("#issue-search");
        if (issSearch) {
            let t = null;
            issSearch.addEventListener("input", e => {
                const v = e.target.value;
                const clr = $("#issue-search-clear");
                if (clr) clr.hidden = !v;
                clearTimeout(t);
                t = setTimeout(() => {
                    ISSUE_FILTER.raw = v;
                    ISSUE_KWS = parseIssueKws(v);
                    applyIssueFilter();
                }, 120);
            });
            issSearch.addEventListener("keydown", e => {
                if (e.key === "Enter") {
                    clearTimeout(t);
                    ISSUE_FILTER.raw = e.target.value;
                    ISSUE_KWS = parseIssueKws(e.target.value);
                    applyIssueFilter();
                } else if (e.key === "Escape" && e.target.value) {
                    e.preventDefault();
                    e.stopPropagation();
                    e.target.value = "";
                    ISSUE_FILTER.raw = "";
                    ISSUE_KWS = [];
                    applyIssueFilter();
                }
            });
        }
        const issClear = $("#issue-search-clear");
        if (issClear) issClear.addEventListener("click", () => {
            const i = $("#issue-search");
            if (i) { i.value = ""; i.focus(); }
            ISSUE_FILTER.raw = "";
            ISSUE_KWS = [];
            applyIssueFilter();
        });
        const issSev = $("#issue-sev");
        if (issSev) issSev.addEventListener("change", e => {
            ISSUE_FILTER.sev = e.target.value || "all";
            e.target.classList.toggle("on", ISSUE_FILTER.sev !== "all");
            applyIssueFilter();
        });
        // 「清除筛选条件」跟着 tbody 一起重绘，走委托
        const issBody = $("#issues-body");
        if (issBody) issBody.addEventListener("click", e => {
            const tr = e.target.closest("#issues-body tr");
            if (!tr) return;
            issBody.querySelectorAll("tr.selected").forEach(r => r.classList.remove("selected"));
            tr.classList.add("selected");
            if (tr.dataset.elId) locateIssueElement(MODEL, tr.dataset.elId);
        });
        if (issBody) issBody.addEventListener("click", e => {
            if (!e.target.closest || !e.target.closest("#iss-reset")) return;
            ISSUE_FILTER.sev = "all";
            ISSUE_FILTER.raw = "";
            ISSUE_KWS = [];
            const i = $("#issue-search"), s = $("#issue-sev"), c = $("#issue-search-clear");
            clearTreeScope();
            if (i) i.value = "";
            if (s) { s.value = "all"; s.classList.remove("on"); }
            if (c) c.hidden = true;
            applyIssueFilter();
        });

        // This page is retained by workspace.js. Its initial load is not the
        // last time the model changes: refresh both model and result whenever
        // this view is entered, or when another view writes either cache key.
        let syncGeneration = 0;
        let syncedModelId = null;
        let syncedResult = null;
        async function syncFromWorkspace() {
            const generation = ++syncGeneration;
            let snapshot = null;
            try {
                const owner = window.parent || window;
                if (owner.SysMLWorkbenchSnapshot) snapshot = owner.SysMLWorkbenchSnapshot();
            } catch (e) { /* Standalone result page uses the persisted model session. */ }
            const hasLiveSnapshot = !!snapshot;
            MODEL = snapshot && snapshot.model ? snapshot.model : null;
            if (!MODEL && window.SysMLWorkspace && window.SysMLWorkspace.loadCurrentModel) {
                MODEL = await window.SysMLWorkspace.loadCurrentModel();
            }
            if (!MODEL && !hasLiveSnapshot) MODEL = Store.load(Store.KEY_MODEL);
            if (generation !== syncGeneration) return;
            const result = snapshot ? snapshot.result : Store.load(Store.KEY_RESULT);
            const modelId = MODEL && MODEL.id || null;
            if (modelId !== syncedModelId || result !== syncedResult) {
                locatedIssueKey = null;
                scopeCache.clear();
                clearTreeScope();
                syncedModelId = modelId;
                syncedResult = result;
                ISSUE_FILTER.sev = "all";
                ISSUE_FILTER.raw = "";
                ISSUE_KWS = [];
                const search = $("#issue-search"), severity = $("#issue-sev"), clear = $("#issue-search-clear");
                if (search) search.value = "";
                if (severity) { severity.value = "all"; severity.classList.remove("on"); }
                if (clear) clear.hidden = true;
            }
            if (result) {
                renderResult(result);
            } else {
                CURRENT_ISSUES = [];
                renderEmpty();
                $("#task-info").innerHTML = "<p class='muted'>暂无记录信息</p>";
                $("#model-stats").innerHTML = "<p class='muted'>暂无模型统计</p>";
            }
            renderTree("");
        }
        window.addEventListener("sysml:workspaceactivate", syncFromWorkspace);
        window.addEventListener("storage", event => {
            if (event.key === Store.KEY_MODEL || event.key === Store.KEY_RESULT ||
                event.key === Store.KEY_RESULT_TIME) syncFromWorkspace();
        });
        window.SysMLResultPage = { sync: syncFromWorkspace };
        syncFromWorkspace();

        bindContextMenu($("#tree-wrap"), treeContextItems);
        bindContextMenu($("#issues-body"), issueContextItems);


    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }
})();

