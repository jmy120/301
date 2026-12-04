/* =========================================================
   校验记录页逻辑：列表 / 筛选 / 分页 / 详情 / 重跑 / 删除 / 报告导出
   ========================================================= */
(() => {
    "use strict";

    const $ = sel => document.querySelector(sel);
    const state = PageState.load("tasks", { page: 0, size: 10, status: "", keyword: "", total: 0, pages: 0 });
    const SEQ = makeSeq();
    let currentDetail = null;

    function keepState() {
        PageState.save("tasks", { page: state.page, size: state.size, status: state.status, keyword: state.keyword });
    }

    const STATUS_META = {
        PENDING:   { label: "待执行", cls: "st-pending" },
        RUNNING:   { label: "执行中", cls: "st-running" },
        SUCCESS:   { label: "成功",   cls: "st-success" },
        FAILED:    { label: "失败",   cls: "st-failed" },
        CANCELLED: { label: "已取消", cls: "st-cancelled" }
    };

    function statusTag(s) {
        const m = STATUS_META[String(s || "").toUpperCase()] || { label: s || "-", cls: "st-pending" };
        return "<span class='status-tag " + m.cls + "'>" + esc(m.label) + "</span>";
    }

    function sevDots(sev) {
        if (!sev || typeof sev !== "object") return "-";
        const parts = ["BLOCKER", "ERROR", "WARNING", "INFO"];
        const html = parts.filter(k => (sev[k] || 0) > 0)
            .map(k => {
                const s = sevInfo(k);
                return "<span class='badge-sev " + s.cls + "' title='" + esc(s.label) + "'>" + esc(s.label) + " " + esc(sev[k]) + "</span>";
            });
        return html.length ? html.join(" ") : "<span class='muted'>0</span>";
    }

    function fmtMs(ms) {
        if (ms == null) return "-";
        return ms >= 1000 ? (ms / 1000).toFixed(1) + " s" : ms + " ms";
    }

    function rowHtml(t) {
        return "<tr data-id='" + esc(t.id) + "'>" +
            "<td>" + esc(t.id) + "</td>" +
            "<td class='left name-cell' title='" + esc(t.taskName || "-") + "'><a href='javascript:void(0)' class='task-name' data-id='" + esc(t.id) + "'>" + esc(t.taskName || "-") + "</a>" +
            (t.builtinOnly ? " <span class='src-tag' title='仅内置结构校验'>结构</span>" : "") + "</td>" +
            "<td class='left file-cell' title='" + esc(t.modelName || "-") + "'>" + esc(t.modelName || "-") + "</td>" +
            "<td>" + statusTag(t.status) + "</td>" +
            "<td><b>" + esc(t.issueCount != null ? t.issueCount : 0) + "</b></td>" +
            "<td class='left'>" + sevDots(t.severityCounts) + "</td>" +
            "<td>" + fmtMs(t.durationMs) + "</td>" +
            "<td class='left'>" + esc(t.createTime || "-") + "</td>" +
            "<td class='op-cell'>" +
            "<button class='mini' data-act='detail' data-id='" + esc(t.id) + "' title='查看详情'>详情</button> " +
            "<button class='mini' data-act='rerun' data-id='" + esc(t.id) + "' title='用当前规则库重新校验'>重跑</button> " +
            "<button class='mini' data-act='report' data-id='" + esc(t.id) + "' title='打开HTML报告'>报告</button> " +
            "<button class='mini danger-text' data-act='delete' data-id='" + esc(t.id) + "' title='删除该记录'>删除</button>" +
            "</td></tr>";
    }

    const ACT = { detail: openDetail, rerun: rerunTask, report: openReport, delete: deleteTask };
    function renderRows(items) {
        const body = $("#task-body");
        body.innerHTML = items.length
            ? items.map(rowHtml).join("")
            : "<tr class='empty-row'><td colspan='9'>暂无校验记录，请先在工作台执行校验并「保存为记录」</td></tr>";
    }

    function updatePager() {
        state.pages = Math.max(1, Math.ceil(state.total / state.size));
        if (state.page >= state.pages) state.page = state.pages - 1;
        $("#page-info").textContent = "第 " + (state.page + 1) + " / " + state.pages + " 页 · 共 " + state.total + " 条";
        $("#page-prev").disabled = state.busy || state.page <= 0;
        $("#page-next").disabled = state.busy || state.page >= state.pages - 1;
        $("#task-count").textContent = "（" + state.total + "）";
    }

    async function loadTasks() {
        const seq = SEQ.next();
        const params = new URLSearchParams();
        params.set("page", state.page);
        params.set("size", state.size);
        if (state.status) params.set("status", state.status);
        if (state.keyword) params.set("keyword", state.keyword);
        state.busy = true;
        listLoading($("#task-body"), 9);
        updatePager();
        try {
            const res = await Api.get("/api/tasks?" + params.toString());
            if (!SEQ.isCurrent(seq)) return; // 已有更新的请求在飞，丢掉这个旧响应
            if (!res || res.success === false) throw new Error((res && res.message) || "查询失败");
            const data = res.data || {};
            state.total = data.total || 0;
            renderRows(data.items || []);
        } catch (e) {
            if (!SEQ.isCurrent(seq)) return;
            listError($("#task-body"), 9, e.message, loadTasks);
            showToast(e.message, "error");
        } finally {
            if (SEQ.isCurrent(seq)) { state.busy = false; updatePager(); }
        }
        keepState();
    }

    /* ---------- 详情 ---------- */
    function renderDetail(detail) {
        currentDetail = detail;
        $("#detail-title").textContent = detail.taskName ? "（" + detail.taskName + "）" : "";
        const result = detail.result || null;
        const issues = (result && result.issues) || [];
        const st = (result && result.statistics) || {};

        const card = (label, value, cls) =>
            "<div class='card-stat'><div class='label'>" + esc(label) + "</div><div class='num " + (cls || "") + "'>" + esc(value) + "</div></div>";

        let html = "";
        html += "<div class='cards' style='margin-bottom:10px;'>" +
            card("阻断", (detail.severityCounts && detail.severityCounts.BLOCKER) || 0, "blocker") +
            card("错误", (detail.severityCounts && detail.severityCounts.ERROR) || 0, "error") +
            card("警告", (detail.severityCounts && detail.severityCounts.WARNING) || 0, "warning") +
            card("提示", (detail.severityCounts && detail.severityCounts.INFO) || 0, "info") +
            card("问题总数", detail.issueCount || 0, "") +
            card("耗时", fmtMs(detail.durationMs), "") +
            "</div>";

        html += "<div class='kv-grid'>" +
            kvHtml("状态", statusTag(detail.status), true) +
            kvHtml("记录名称", detail.taskName) +
            kvHtml("模型文件", detail.modelName || "-") +
            kvHtml("校验方式", detail.builtinOnly ? "仅内置结构" : "内置 + 规则库") +
            kvHtml("创建时间", detail.createTime || "-") +
            kvHtml("开始时间", detail.startTime || "-") +
            kvHtml("结束时间", detail.endTime || "-") +
            (detail.errorMessage ? kvHtml("失败原因", "<span class='err-text'>" + esc(detail.errorMessage) + "</span>", true) : "") +
            "</div>";

        if (result) {
            html += "<h4 style='margin:14px 0 6px;'>问题列表（" + issues.length + "）</h4>";
            html += "<div class='table-wrap' style='max-height:300px;'>" +
                "<table class='fixed'><thead><tr>" +
                "<th style='width:64px'>级别</th><th style='width:90px'>编号</th>" +
                "<th style='width:80px'>元素</th><th class='left'>问题描述</th></tr></thead><tbody>";
            html += issues.length
                ? issues.map(issue => {
                    const s = sevInfo(issue.severity);
                    return "<tr><td><span class='badge-sev " + s.cls + "'>" + esc(s.label) + "</span></td>" +
                        "<td>" + esc(issue.ruleCode || issue.code || "-") + "</td>" +
                        "<td>" + esc(issue.elementId || "-") + "</td>" +
                        "<td class='left wrap'>" + esc(issue.message || "-") + "</td></tr>";
                  }).join("")
                : "<tr class='empty-row'><td colspan='4'>✔ 未发现校验问题</td></tr>";
            html += "</tbody></table></div>";

            html += "<h4 style='margin:14px 0 6px;'>模型统计</h4>";
            html += "<div class='kv-grid'>" +
                kvHtml("元素", st.elements != null ? st.elements : "-") +
                kvHtml("关系", st.relations != null ? st.relations : "-") +
                kvHtml("图", st.diagrams != null ? st.diagrams : "-") +
                kvHtml("视图", st.views != null ? st.views : "-") +
                kvHtml("悬空引用", st.danglingReferences != null ? st.danglingReferences : "-") +
                kvHtml("重复ID", st.duplicateIds != null ? st.duplicateIds : "-") +
                "</div>";
        } else {
            html += "<p class='muted' style='margin-top:10px;'>该记录尚未产生校验结果（状态：" +
                esc((STATUS_META[String(detail.status || "").toUpperCase()] || {}).label || detail.status || "-") + "）</p>";
        }
        $("#detail-body").innerHTML = html;
        $("#detail-hint").textContent = "重跑使用当前规则库，结论可能与原记录不同";
    }

    /* 值默认转义：记录名称是用户自己填的，不转义就等于给自己造了个 XSS 入口。
       确实要插 HTML 的（状态徽标、失败原因）由调用方传 raw=true。 */
    function kvHtml(k, v, raw) {
        return "<div class='kv'><span class='k'>" + esc(k) + "</span><span class='v'>" + (raw ? v : esc(v == null ? "-" : v)) + "</span></div>";
    }

    async function openDetail(id) {
        try {
            const res = await Api.get("/api/tasks/" + id);
            if (!res || res.success === false) throw new Error((res && res.message) || "查询失败");
            renderDetail(res.data);
            Modal.open("#detail-modal");
        } catch (e) {
            showToast(e.message, "error");
        }
    }

    async function rerunTask(id) {
        const ok = await askConfirm({
            title: "重新执行记录 #" + id,
            message: "将复用该记录保存的模型快照，用当前的规则库重新跑一遍。",
            detail: "新结果会覆盖该记录原有的校验结果，历史记录无法找回。",
            confirmText: "重新执行"
        });
        if (!ok) return;
        const btn = $("#detail-rerun");
        setBusy(btn, true, "执行中…");
        try {
            const res = await Api.postJson("/api/tasks/" + id + "/rerun", {});
            if (!res || res.success === false) throw new Error((res && res.message) || "重跑失败");
            showToast(res.message || "重跑完成", "success");
            if ($("#detail-modal").classList.contains("show") && currentDetail && String(currentDetail.id) === String(id)) {
                renderDetail(res.data);
            }
            loadTasks();
        } catch (e) {
            showToast(e.message, "error");
        } finally {
            setBusy(btn, false);
        }
    }

    async function deleteTask(id) {
        const ok = await askConfirm({
            danger: true,
            title: "删除校验记录",
            message: "确定删除校验记录 #" + id + " ？",
            detail: "删除后不可恢复；该记录的模型快照与校验结果都会一并移除。",
            confirmText: "删除"
        });
        if (!ok) return;
        try {
            const res = await Api.del("/api/tasks/" + id);
            if (!res || res.success === false) throw new Error((res && res.message) || "删除失败");
            showToast(res.message || "已删除", "success");
            if ($("#detail-modal").classList.contains("show") && currentDetail && String(currentDetail.id) === String(id)) {
                Modal.close("#detail-modal");
            }
            loadTasks();
        } catch (e) {
            showToast(e.message, "error");
        }
    }

    /* ---------- 报告 ---------- */
    function openReport(id) {
        window.open("/api/tasks/" + id + "/report?format=html", "_blank");
    }

    const REPORT_FORMATS = {
        docx: { ext: "docx", label: "Word", filter: "Word 文档 (*.docx)|*.docx" },
        json: { ext: "json", label: "JSON", filter: "JSON 文件 (*.json)|*.json" }
    };

    /**
     * 导出报告：弹系统「另存为」，目录和文件名都交给用户定（见 common.js 的 saveUrlViaShell）。
     * 桌面外壳里成功/失败由外壳自己弹提示条；普通浏览器里才由这里提示。
     */
    async function downloadReport(id, format, button) {
        const meta = REPORT_FORMATS[format];
        if (!meta) return;
        const fileName = "task-" + id + "-report." + meta.ext;
        const url = "/api/tasks/" + id + "/report?format=" + format;
        setBusy(button, true, "正在导出…");
        try {
            const r = await saveUrlViaShell(url, fileName, meta.filter, meta.label);
            if (r && r.silent) return;                       // 外壳已经报过了
            if (r && r.canceled) return;                     // 用户主动取消，不弹提示打扰
            if (r && r.ok) showToast("已导出 " + meta.label + " 报告：" + (r.path || fileName), "success");
            else showToast("导出" + meta.label + "失败：" + ((r && r.error) || "未知错误"), "error");
        } catch (e) {
            showToast("导出" + meta.label + "失败：" + e.message, "error");
        } finally {
            setBusy(button, false);
        }
    }

    /* ---------- 右键菜单（参考 MagicDraw：行上直接给常用动作） ---------- */
    function taskMenu(ev) {
        const tr = ev.target.closest ? ev.target.closest("tr[data-id]") : null;
        const items = [];
        if (tr) {
            const id = tr.dataset.id;
            const a = tr.querySelector("a.task-name");
            const name = a ? a.textContent.trim() : "";
            items.push({ head: "记录 #" + id + (name ? " · " + name : "") });
            items.push({ label: "查看详情", icon: "info", onClick: () => openDetail(id) });
            items.push({ label: "重新执行（用当前规则库）", icon: "refresh", onClick: () => rerunTask(id) });
            items.push({ sep: true });
            items.push({ label: "打开 HTML 报告", icon: "print", onClick: () => openReport(id) });
            items.push({ label: "导出 Word 报告", icon: "download", onClick: () => downloadReport(id, "docx") });
            items.push({ label: "导出 JSON 结果", icon: "download", onClick: () => downloadReport(id, "json") });
            items.push({ sep: true });
            items.push({ label: "复制记录 ID", icon: "paste", onClick: () => copyText(id, "记录 ID") });
            items.push({ label: "复制记录名称", disabled: !name, onClick: () => copyText(name, "记录名称") });
            items.push({ sep: true });
            items.push({ label: "删除记录…", icon: "trash", danger: true, onClick: () => deleteTask(id) });
            items.push({ sep: true });
        }
        return items.concat(appMenuItems());
    }

    function init() {
        // 行内操作全部委托到 tbody：每行 4 个按钮 × 10 行不再各挂一个监听器
        $("#task-body").addEventListener("click", e => {
            const btn = e.target.closest("button[data-act]");
            if (btn) {
                e.stopPropagation();
                const fn = ACT[btn.dataset.act];
                if (fn) fn(btn.dataset.id);
                return;
            }
            const a = e.target.closest("a.task-name");
            if (a) openDetail(a.dataset.id);
        });
        bindContextMenu($("#task-body"), taskMenu);
        $("#btn-back").addEventListener("click", () => {
            if (window.SysMLWorkspace) window.SysMLWorkspace.navigate("index.html");
            else location.href = "index.html";
        });
        $("#btn-search").addEventListener("click", () => {
            state.page = 0;
            state.status = $("#filt-status").value;
            state.keyword = $("#keyword").value.trim();
            loadTasks();
        });
        $("#keyword").addEventListener("keydown", e => {
            if (e.key === "Enter") $("#btn-search").click();
        });
        $("#filt-status").addEventListener("change", () => $("#btn-search").click());
        $("#btn-reset").addEventListener("click", () => {
            $("#filt-status").value = "";
            $("#keyword").value = "";
            state.page = 0; state.status = ""; state.keyword = "";
            loadTasks();
        });
        $("#page-prev").addEventListener("click", () => {
            if (!state.busy && state.page > 0) { state.page--; loadTasks(); }
        });
        $("#page-next").addEventListener("click", () => {
            if (!state.busy && state.page < state.pages - 1) { state.page++; loadTasks(); }
        });

        // 详情弹窗关闭由弹窗内按钮或 Esc 统一处理
        $("#detail-close").addEventListener("click", () => Modal.close("#detail-modal"));
        $("#detail-rerun").addEventListener("click", () => {
            if (currentDetail) rerunTask(currentDetail.id);
        });
        $("#report-html").addEventListener("click", () => {
            if (currentDetail) openReport(currentDetail.id);
        });
        $("#report-word").addEventListener("click", () => {
            if (currentDetail) downloadReport(currentDetail.id, "docx", $("#report-word"));
        });
        $("#report-json").addEventListener("click", () => {
            if (currentDetail) downloadReport(currentDetail.id, "json", $("#report-json"));
        });

        // Retained views do not reload their document when switching tabs.
        window.addEventListener("sysml:workspaceactivate", () => loadTasks());
        window.addEventListener("sysml:taskschanged", () => {
            // A just-created record must not be hidden by an older filter/page.
            state.page = 0; state.status = ""; state.keyword = "";
            $("#filt-status").value = "";
            $("#keyword").value = "";
            loadTasks();
        });

        // 回填上次的筛选与页码
        $("#filt-status").value = state.status || "";
        $("#keyword").value = state.keyword || "";
        loadTasks();
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }
})();
