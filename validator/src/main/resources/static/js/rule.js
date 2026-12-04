/* =========================================================
   规则配置页逻辑：对接 /api/rules 全套 CRUD
   ========================================================= */
(() => {
    "use strict";

    const $ = sel => document.querySelector(sel);

    const state = PageState.load("rules", {
        page: 0,
        size: 20,
        totalPages: 1,
        totalElements: 0,
        keyword: "",
        targetType: "",
        severity: "",
        selected: null,
        rules: [],
        checked: [],
        targetTypes: [],
        category: ""
    });
    state.checked = new Set(state.checked || []);
    const collapsedCategories = new Set();
    let deleting = false;
    const statusPending = new Set();
    const SEQ = makeSeq();
    let editingRuleId = null;
    let targetMatches = [];
    let targetActiveIndex = -1;

    function keepState() {
        PageState.save("rules", {
            page: state.page, size: state.size, keyword: state.keyword,
            targetType: state.targetType, severity: state.severity, category: state.category,
            checked: Array.from(state.checked || [])
        });
    }

    function kv(k, v) {
        return "<div class='kv'><span class='k'>" + esc(k) + "</span><span class='v'>" + esc(v) + "</span></div>";
    }

    /* 检测对象：库里存的是英文元类名（Port / Block Definition Diagram），界面上一律显示中文，
       但英文原名要留得住 —— 建图的人按英文找，只给中文反而对不上号。
       所以列表里悬停看原文，详情里写成「端口（Port）」。 */
    function targetTitleAttr(raw) {
        const cn = targetTypeLabel(raw);
        return cn && cn !== String(raw) ? " title='" + esc(String(raw)) + "'" : "";
    }
    function targetCellHtml(raw) {
        const t = String(raw == null ? "" : raw).trim();
        if (!t) return "-";
        return "<span" + targetTitleAttr(t) + ">" + esc(targetTypeLabel(t)) + "</span>";
    }
    function targetFullText(raw) {
        const t = String(raw == null ? "" : raw).trim();
        if (!t) return "-";
        const cn = targetTypeLabel(t);
        return cn === t ? t : cn + "（" + t + "）";
    }

    let visualDefinition;
    function syncVisualScript() {
        const valid = RuleVisualEditor.sync();
        visualDefinition = RuleVisualEditor.getDefinition();
        return valid;
    }
    function initVisualBuilder(rule) {
        RuleVisualEditor.open(rule);
        visualDefinition = RuleVisualEditor.getDefinition();
    }
    function bindVisualBuilder() {
        RuleVisualEditor.bind({ getTarget: () => $("#f-target").value, getKnownTypes: () => state.targetTypes, setTarget(target) {
            $("#f-target").value = targetTypeLabel(target);
            updateTargetHint();
        } });
    }

    async function loadTargetTypes(activeTarget) {
        try {
            const res = await Api.get("/api/rules/target-types");
            const list = (res && res.data) || [];
            state.targetTypes = list;
            const active = activeTarget == null ? (state.targetType || "") : activeTarget;
            const ul = $("#category-list");
            ul.innerHTML = '<li data-target=""' + (active ? '' : ' class="active"') + '>全部</li>' +
                list.map(t => "<li data-target='" + esc(t) + "'" + targetTitleAttr(t) +
                    (t === active ? ' class="active"' : '') + ">" + esc(targetTypeLabel(t)) + "</li>").join("");
            ul.querySelectorAll("li").forEach(li => {
                li.addEventListener("click", () => {
                    ul.querySelectorAll("li").forEach(x => x.classList.remove("active"));
                    li.classList.add("active");
                    if (state.checked.size) showToast("切换分类已清空 " + state.checked.size + " 条批量勾选", "info");
                    state.checked.clear();
                    state.targetType = li.dataset.target || "";
                            loadRules();
                });
            });
            // 表单“检测对象”下拉：主行给中文（和左栏、表格一致），小字给英文原值，
            // 提交时再由 targetTypeValue() 折回英文 —— 用户不必记元类名。
            // 候选池 = 库里已用过的（排最前）× 内置全量元类/构造型/图类型。
            // 只用库里那 19 个值当下拉，等于把「新增类别」这条路封死：想建需求类规则，
            // 连 Requirement 都选不到。targetType 本来是自由文本，没必要做封闭集合。
            if (!$("#target-options").hidden) renderTargetOptions();
            RuleVisualEditor.refreshTargetTypes();
        } catch (e) {
            $("#category-list").innerHTML = '<li class="muted" style="padding-left:8px;">加载失败：' + esc(e.message) + "</li>";
        }
    }

    // Render candidates ourselves: native datalist popups can keep stale results
    // while typing in WebView2. Keep input focus and update on every input event.
    function closeTargetOptions() {
        $("#target-options").hidden = true;
        $("#f-target").setAttribute("aria-expanded", "false");
        $("#f-target").removeAttribute("aria-activedescendant");
        $("#target-options-toggle").setAttribute("aria-expanded", "false");
        targetActiveIndex = -1;
    }
    function renderTargetOptions(showAll = false) {
        const query = showAll ? "" : $("#f-target").value.trim().toLowerCase();
        const seen = new Set();
        targetMatches = targetTypePool(state.targetTypes).filter(type => {
            const label = targetTypeLabel(type).toLowerCase();
            if (seen.has(label)) return false;
            seen.add(label);
            return !query || label.includes(query) || type.toLowerCase().includes(query);
        });
        targetActiveIndex = -1;
        const popup = $("#target-options");
        popup.innerHTML = targetMatches.map((type, index) => {
            const label = targetTypeLabel(type);
            return '<div class="target-type-option" id="target-option-' + index + '" role="option" aria-selected="false" data-target-index="' + index + '">' +
                '<span>' + esc(label) + '</span>' + (label !== type ? '<small>' + esc(type) + '</small>' : '') + '</div>';
        }).join("") || '<div class="target-type-empty" role="status">没有匹配项，可直接输入自定义英文类型</div>';
        popup.scrollTop = 0;
        popup.hidden = false;
        $("#f-target").setAttribute("aria-expanded", "true");
        $("#f-target").removeAttribute("aria-activedescendant");
        $("#target-options-toggle").setAttribute("aria-expanded", "true");
    }
    function activateTargetOption(index) {
        targetActiveIndex = index;
        const options = $("#target-options").querySelectorAll('[role="option"]');
        options.forEach((option, i) => option.setAttribute("aria-selected", String(i === index)));
        const option = options[index];
        if (option) {
            $("#f-target").setAttribute("aria-activedescendant", option.id);
            option.scrollIntoView({ block: "nearest" });
        }
    }
    function selectTargetOption(index) {
        const type = targetMatches[index];
        if (!type) return;
        const input = $("#f-target");
        input.focus();
        input.value = targetTypeLabel(type);
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
        closeTargetOptions();
    }
    function bindTargetPicker() {
        const input = $("#f-target"), popup = $("#target-options");
        input.addEventListener("input", () => {
            updateTargetHint();
            renderTargetOptions();
        });
        input.addEventListener("change", updateTargetHint);
        input.addEventListener("focus", () => renderTargetOptions());
        input.addEventListener("click", () => { if (popup.hidden) renderTargetOptions(); });
        input.addEventListener("keydown", event => {
            if (event.isComposing || event.keyCode === 229) return;
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                if (popup.hidden) renderTargetOptions();
                if (!targetMatches.length) return;
                const next = targetActiveIndex < 0 ? (event.key === "ArrowDown" ? 0 : targetMatches.length - 1)
                    : (targetActiveIndex + (event.key === "ArrowDown" ? 1 : -1) + targetMatches.length) % targetMatches.length;
                activateTargetOption(next);
            } else if (event.key === "Enter" && !popup.hidden && targetActiveIndex >= 0) {
                event.preventDefault();
                event.stopPropagation();
                selectTargetOption(targetActiveIndex);
            } else if (event.key === "Escape" && !popup.hidden) {
                event.preventDefault();
                event.stopPropagation();
                closeTargetOptions();
            } else if (event.key === "Tab") closeTargetOptions();
        });
        popup.addEventListener("mousedown", event => event.preventDefault());
        popup.addEventListener("click", event => {
            const option = event.target.closest("[data-target-index]");
            if (option) selectTargetOption(Number(option.dataset.targetIndex));
        });
        $("#target-options-toggle").addEventListener("mousedown", event => event.preventDefault());
        $("#target-options-toggle").addEventListener("click", () => {
            if (!popup.hidden) closeTargetOptions();
            else { input.focus(); renderTargetOptions(true); }
        });
        document.addEventListener("mousedown", event => {
            if (!$("#target-type-picker").contains(event.target)) closeTargetOptions();
        });
        $("#target-type-picker").addEventListener("focusout", event => {
            if (!event.relatedTarget || !$("#target-type-picker").contains(event.relatedTarget)) closeTargetOptions();
        });
    }

    /* 检测对象：界面填中文、存库折成英文元类名（后端拿 metaClass 做包含匹配，存中文会命中 0 个）。
       所以输入框下面实时回一句「端口 → Port」，让人知道自己填的东西最后会变成什么。 */
    function updateTargetHint() {
        const inp = $("#f-target"), hint = $("#f-target-cn");
        if (!inp || !hint) return;
        const raw = inp.value.trim();
        RuleVisualEditor.refreshTargetTypes();
        hint.classList.remove("warn");
        if (!raw) { hint.textContent = ""; return; }
        const en = targetTypeValue(raw, state.targetTypes);
        if (en !== raw) {
            /* 折出来了：把「你填的 → 实际存什么」摊开，免得以为库里存的是中文 */
            hint.textContent = raw + " → " + en;
            return;
        }
        if (hasCjk(raw)) {
            /* 中文折不出来分两种，得分开说：
               a) 映射表里认得这个名字（模型树里就会显示它），只是解析端不产出 ——
                  那就把英文名直接给出来，用户照着填就能存；
               b) 连映射表都没有 —— 只能说「没这个名字」，别瞎猜。 */
            const guess = Object.keys(TYPE_CN).find(t => TYPE_CN[t] === raw);
            hint.textContent = guess
                ? "⚠ 「" + raw + "」对应 " + guess + "，但它不在解析端清单里：要检测它请直接填英文 " + guess
                : "⚠ 「" + raw + "」没有对应的英文元类名：请从下拉里选一个，或直接填英文（如 Requirement / Satisfy）";
            hint.classList.add("warn");
            return;
        }
        /* 英文原样通过：可能只是清单里没给译名，也可能是全新的自定义元类。
           两者都能用（后端会拿 metaClass、kind、构造型去比），区别只在要不要提醒核对。 */
        const inList = targetTypePool(state.targetTypes).some(t => t.toLowerCase() === raw.toLowerCase());
        hint.textContent = (inList ? "内置检测对象：" : "自定义检测对象：")
            + "按 " + raw + " 匹配，保存后会出现在左侧分类里";
    }

    async function loadSeverities() {
        try {
            const res = await Api.get("/api/rules/severities");
            const list = (res && res.data) || [];
            $("#f-severity").innerHTML = list
                .map(s => "<option value='" + esc(s.code) + "'>" + esc(s.label) + "</option>")
                .join("");
            $("#filt-severity").innerHTML = "<option value=''>全部等级</option>" +
                list.map(s => "<option value='" + esc(s.code) + "'>" + esc(s.label) + "</option>").join("");
        } catch (e) {
            $("#f-severity").innerHTML = "<option value='ERROR'>错误</option><option value='WARNING'>警告</option><option value='INFO'>提示</option><option value='BLOCKER'>阻断</option>";
            $("#filt-severity").innerHTML = "<option value=''>全部等级</option><option value='ERROR'>错误</option><option value='WARNING'>警告</option><option value='INFO'>提示</option><option value='BLOCKER'>阻断</option>";
        }
    }

    async function loadRules() {
        // 规则数量只有几十条：一次取全量，列表内部滚动，不再分页。
        const seq = SEQ.next();
        const params = new URLSearchParams();
        if (state.keyword) params.set("keyword", state.keyword);
        if (state.targetType) params.set("targetType", state.targetType);
        if (state.severity) params.set("severity", state.severity);
        params.set("page", "0");
        params.set("size", "1000");

        const body = $("#rule-body");
        state.busy = true;
        listLoading(body, 6);
        try {
            const res = await Api.get("/api/rules?" + params.toString());
            if (!SEQ.isCurrent(seq)) return;
            if (!res || res.success === false) {
                throw new Error((res && res.message) || "查询失败");
            }
            const page = res.data || {};
            const allRules = [...(page.content || [])];
            for (let n = 1; n < (page.totalPages || 1); n++) {
                params.set("page", String(n));
                const next = await Api.get("/api/rules?" + params.toString());
                if (!SEQ.isCurrent(seq)) return;
                if (!next || next.success === false) throw new Error((next && next.message) || "查询失败");
                allRules.push(...((next.data || {}).content || []));
            }
            state.rules = allRules.filter(rule => !state.category || ruleCategoryCode(rule) === state.category);
            state.totalElements = state.rules.length;
            state.totalPages = 1;
            $("#rule-count").textContent = "共 " + state.totalElements + " 条";
            if (!state.rules.length) {
                body.innerHTML = "<tr class='empty-row'><td colspan='6'>未找到规则，可点击「初始化示例规则」</td></tr>";
                return;
            }
            const groups = new Map();
            state.rules.forEach(rule => {
                const code = ruleCategoryCode(rule);
                if (!groups.has(code)) groups.set(code, []);
                groups.get(code).push(rule);
            });
            body.innerHTML = Array.from(groups).sort(([a], [b]) => a.localeCompare(b)).map(([code, rules]) =>
                "<tr class='rule-category-heading'><td colspan='6'><button type='button' class='rule-category-toggle' data-category='" + code + "' aria-expanded='" + !collapsedCategories.has(code) + "'>" + (collapsedCategories.has(code) ? "▸ " : "▾ ") + esc(RULE_CATEGORIES[code] || "自定义规则") +
                " <span class='muted'>" + rules.length + " 条</span></button></td></tr>" + rules.map(ruleRow).join("")).join("");
            body.querySelectorAll('.rule-item-row').forEach(row => { row.hidden = collapsedCategories.has(row.dataset.category); });
            if (state.selected) {
                const still = state.rules.find(r => r.id === state.selected.id);
                if (still) { state.selected = still; renderDetail(still); }
                body.querySelectorAll(".rule-item-row").forEach(tr => {
                    tr.classList.toggle("selected", parseInt(tr.dataset.id, 10) === (state.selected || {}).id);
                });
            }
            refreshChkUi();
        } catch (e) {
            if (!SEQ.isCurrent(seq)) return;
            listError(body, 6, e.message, loadRules);
            showToast(e.message, "error");
        } finally {
            if (SEQ.isCurrent(seq)) state.busy = false;
        }
        keepState();
    }

    function ruleRow(r) {
        const s = sevInfo(r.severity);
        const isChecked = state.checked.has(r.id) ? " checked" : "";
        /* 规则内容不进列表列（会挤掉"规则名称"的宽度、还会把行高撑起来），
           改成挂在名称上的悬浮提示：想细看的人hover一下，不想看的人不占版面。 */
        const descTitle = r.description ? (" title='" + esc(r.description) + "'") : "";
        return "<tr class='rule-item-row' data-category='" + ruleCategoryCode(r) + "' data-id='" + r.id + "'>" +
            "<td class='chk-cell'><input type='checkbox' class='chk-row' data-id='" + r.id + "'" + isChecked + "></td>" +
            "<td>" + esc(r.ruleCode || "-") + "</td>" +
            "<td class='left'" + descTitle + ">" + esc(r.ruleName || "-") + "</td>" +
            "<td>" + targetCellHtml(r.targetType) + "</td>" +
            "<td><span class='badge-sev " + s.cls + "'>" + esc(s.label) + "</span></td>" +
            "<td class='rule-status-cell'>" + ruleSwitch(r) + "</td>" +
            "</tr>";
    }

    function ruleSwitch(r) {
        const pending = statusPending.has(r.id);
        return "<button type='button' class='rule-status-switch' role='switch' data-id='" + r.id +
            "' aria-checked='" + !!r.enabled + "' aria-label='" + esc((r.ruleCode || r.ruleName || "规则") + " 启用状态") +
            "' title='" + (pending ? "正在保存…" : r.enabled ? "已启用，点击停用" : "已停用，点击启用") +
            "'" + (pending ? " disabled aria-busy='true'" : "") + "><span class='rule-switch-thumb' aria-hidden='true'></span></button>";
    }

    async function toggleRuleStatus(id) {
        const rule = state.rules.find(r => r.id === id);
        if (!rule || statusPending.has(id)) return;
        const enabled = !rule.enabled;
        statusPending.add(id);
        const paint = () => {
            const button = document.querySelector(".rule-status-switch[data-id='" + id + "']");
            if (button) {
                const node = document.createElement("span");
                node.innerHTML = ruleSwitch(state.rules.find(r => r.id === id) || rule);
                const next = node.firstElementChild;
                // Keep the same focusable control while saving; keyboard focus must not disappear.
                Array.from(button.attributes).forEach(a => button.removeAttribute(a.name));
                Array.from(next.attributes).forEach(a => button.setAttribute(a.name, a.value));
            }
        };
        paint();
        try {
            const res = await Api.putJson("/api/rules/" + id + "/status", { enabled });
            if (!res || res.success === false) throw new Error(res && res.message || "状态保存失败");
            // Update only this row: do not reload the table or disturb bulk selection/scroll.
            Object.assign(rule, res.data || { enabled });
            if (state.selected && state.selected.id === id) { state.selected = rule; renderDetail(rule); }
            showToast(enabled ? "规则已启用，下次校验生效" : "规则已停用，下次校验不再执行", "success");
        } catch (error) {
            showToast(error.message || "状态保存失败，未更改原状态", "error");
        } finally {
            statusPending.delete(id);
            paint();
        }
    }

    function updateChkHeader() {
        const all = document.getElementById("chk-all-page");
        if (!all) return;
        const rows = document.querySelectorAll("#rule-body .chk-row");
        const checked = document.querySelectorAll("#rule-body .chk-row:checked");
        all.checked = rows.length > 0 && rows.length === checked.length;
        all.indeterminate = checked.length > 0 && checked.length < rows.length;
    }

    function updateBatchInfo() {
        const el = document.getElementById("batch-sel-info");
        if (el) el.textContent = "已选 " + state.checked.size + " 条";
    }

    function refreshChkUi() {
        document.querySelectorAll("#rule-body .chk-row").forEach(cb => {
            cb.checked = state.checked.has(parseInt(cb.dataset.id, 10));
        });
        updateChkHeader();
        updateBatchInfo();
    }

    async function batchSetStatus(enabled, idsArg) {
        const ids = Array.isArray(idsArg) && idsArg.length ? idsArg.slice() : Array.from(state.checked);
        const act = enabled ? "启用" : "停用";
        if (!ids.length) {
            showToast("请先在列表中勾选要" + act + "的规则", "error");
            return;
        }
        const ok = await askConfirm({
            title: "批量" + act + "规则",
            message: "将对所选的 " + ids.length + " 条规则执行「" + act + "」。",
            detail: enabled
                ? "启用后这些规则会立刻参与后续校验；已执行过的历史校验记录结果不会改变。"
                : "停用后这些规则不再参与后续校验；已执行过的历史校验记录结果不会改变。",
            confirmText: act
        });
        if (!ok) return;
        try {
            const res = await Api.putJson("/api/rules/batch/status", { ids: ids, enabled: enabled });
            if (!res || res.success === false) {
                throw new Error((res && res.message) || "批量操作失败");
            }
            showToast(res.message || "批量" + act + "成功", "success");
            state.checked.clear(); // 不清的话，下一次批量会把刚处理过的规则再处理一遍
            await loadRules();
        } catch (e) {
            showToast(e.message, "error");
        }
    }

    function selectRule(id) {
        const rule = state.rules.find(r => r.id === id);
        if (!rule) return;
        state.selected = rule;
        renderDetail(rule);
        document.querySelectorAll(".rule-item-row").forEach(tr => {
            tr.classList.toggle("selected", parseInt(tr.dataset.id, 10) === id);
        });
    }

    function renderDetail(rule) {
        const s = sevInfo(rule.severity);
        $("#rule-detail-body").innerHTML =
            kv("规则编号", rule.ruleCode || "-") +
            kv("规则名称", rule.ruleName || "-") +
            kv("检测对象", targetFullText(rule.targetType)) +
            kv("适用范围", rule.scope || "-") +
            kv("严重程度", s.label) +
            kv("状态", rule.enabled ? "已启用" : "已停用") +
            kv("规则版本", rule.ruleVersion || "-") +
            /* 规则内容排在参数前面：先看懂这条规则到底查什么，再看细节。
               没填的规则留一句提示，免得看起来像界面坏了。 */
            "<div style='margin-top:8px;'><b>规则内容</b></div>" +
            "<div class='script-box'>" + (rule.description
                ? esc(rule.description)
                : "<span class='muted'>未填写。可点「修改」补充：规则名称一长，光看名字就说不清判什么了。</span>") + "</div>" +
            "<div style='margin-top:8px;'><b>触发条件</b></div>" +
            "<div class='script-box'>" + esc(rule.condition || "-") + "</div>" +
            "<div style='margin-top:8px;'><b>结果信息</b></div>" +
            "<div class='script-box'>" + esc(rule.message || "-") + "</div>" +
            "<div style='margin-top:8px;'><b>修复建议</b></div>" +
            "<div class='script-box'>" + esc(rule.fixSuggestion || "-") + "</div>" +
            "<div style='margin-top:8px;'><b>求解脚本</b></div>" +
            "<div class='script-box'>" + esc(RuleDefinitionBuilder.executableScript(rule.script) || "-") + "</div>";
    }

    /* ---------- 弹窗 ---------- */
    function openModal(rule) {
        closeTargetOptions();
        editingRuleId = rule && rule.id != null ? rule.id : null;
        $("#rule-modal-title").textContent = rule ? "修改规则 " + (rule.ruleCode || "") : "新增规则";
        $("#f-code").value = rule ? (rule.ruleCode || "") : "";
        $("#f-name").value = rule ? (rule.ruleName || "") : "";
        $("#f-desc").value = rule ? (rule.description || "") : "";
        $("#f-target").value = rule ? targetTypeLabel(rule.targetType || "") : "";
        updateTargetHint();
        $("#f-scope").value = rule ? (rule.scope || "") : "";
        $("#f-condition").value = rule ? (rule.condition || "") : "";
        $("#f-message").value = rule ? (rule.message || "") : "";
        $("#f-fix").value = rule ? (rule.fixSuggestion || "") : "";
        $("#f-version").value = rule ? (rule.ruleVersion || "") : "";
        $("#f-script").value = rule ? (rule.script || "") : "";
        $("#rule-dry-run-result").hidden = true;
        $("#rule-dry-run-result").innerHTML = "";
        $("#f-enabled").checked = rule ? rule.enabled : true;
        if (rule && rule.severity) $("#f-severity").value = rule.severity;
        initVisualBuilder(rule);
        Modal.open("#rule-modal", { onDismiss: () => {
            if (typeof RuleScriptEditor !== "undefined" && RuleScriptEditor.isExpanded()) RuleScriptEditor.collapse();
            else closeModal();
        } });
        if (typeof RuleScriptEditor !== "undefined") RuleScriptEditor.show();
    }

    function closeModal() {
        closeTargetOptions();
        if (typeof RuleScriptEditor !== "undefined") RuleScriptEditor.collapse();
        Modal.close("#rule-modal");
        editingRuleId = null;
    }

    async function saveRule() {
        const visualMode = !$("#visual-rule-builder").hidden;
        if (visualMode && !syncVisualScript()) return;
        const id = editingRuleId;
        /* 界面填中文、库里存英文：这里统一折算一次，避免中文元类名入库后规则空转 */
        const targetRaw = $("#f-target").value.trim();
        const targetType = targetTypeValue(targetRaw, state.targetTypes);
        const payload = {
            ruleCode: $("#f-code").value.trim(),
            ruleName: $("#f-name").value.trim(),
            description: $("#f-desc").value.trim(),
            targetType: targetType,
            scope: $("#f-scope").value.trim(),
            severity: $("#f-severity").value,
            condition: $("#f-condition").value.trim(),
            message: $("#f-message").value.trim(),
            fixSuggestion: $("#f-fix").value.trim(),
            ruleVersion: $("#f-version").value.trim(),
            script: visualMode ? RuleDefinitionBuilder.toScript(visualDefinition) : RuleVisualEditor.scriptForSave(),
            enabled: $("#f-enabled").checked
        };
        if (!payload.ruleName) return fieldError("#f-name", "规则名称不能为空");
        if (!payload.targetType) return fieldError("#f-target", "检测对象不能为空");
        /* 折算后仍是中文，说明这个名字没有对应的英文元类名 —— 放过去会写进一个后端
           匹配不到的值，规则从此静默空转。注意这里拦的是「没有英文名」，不是
           「不在下拉里」：任何真实存在的元类/构造型（含自建的）填英文都能存。 */
        if (hasCjk(payload.targetType)) {
            return fieldError("#f-target", "「" + targetRaw + "」没有对应的英文元类名：请从下拉里选，或改成英文（如 Requirement / Satisfy）");
        }
        if (!payload.script || !payload.script.trim()) return fieldError("#f-script", "求解脚本不能为空");
        const btn = $("#btn-modal-save");
        setBusy(btn, true, "保存中…");
        try {
            const res = id
                ? await Api.putJson("/api/rules/" + id, payload)
                : await Api.postJson("/api/rules", payload);
            if (!res || res.success === false) {
                throw new Error((res && res.message) || "保存失败");
            }
            showToast(res.message || "保存成功", "success");
            closeModal();
            state.selected = res.data;
            await loadRules();
            loadTargetTypes();
        } catch (e) {
            showToast(e.message, "error");
        } finally {
            setBusy(btn, false);
        }
    }

    function translateScriptError(message) {
        let text = String(message || "");
        const diagnostics = Array.from(text.matchAll(/[\w.-]+\.js:(\d+):(\d+)\s+Expected\s+(\S+)\s+but\s+found\s+(\S+)/gi));
        if (diagnostics.length) {
            const prefix = text.slice(0, diagnostics[0].index).replace(/SyntaxError\s*:/i, "语法错误：").replace(/:\s*$/, "：");
            const token = value => ({ ";": "分号（;）", "}": "右花括号（}）", ")": "右括号（)）", "{": "左花括号（{）", "(": "左括号（(）", eof: "代码结束", identifier: "标识符" }[value] || value);
            return prefix + diagnostics.map(([, line, column, expected, found]) => "第 " + line + " 行第 " + column + " 列：应为 " + token(expected) + "，实际遇到 " + token(found)).join("；");
        }
        text = text.replace(/\bSyntaxError\s*:/gi, "语法错误：").replace(/\bTypeError\s*:/gi, "类型错误：").replace(/\bReferenceError\s*:/gi, "引用错误：");
        text = text.replace(/\b(\w+) is not defined\b/g, "未定义名称 $1");
        return text;
    }

    function renderDryRunResult(data, model) {
        const panel = $("#rule-dry-run-result");
        const samples = data.samples || [], errors = data.errorSamples || [];
        const elementsById = new Map();
        (model.elements || []).forEach(element => {
            const id = String(element.id || "");
            if (!elementsById.has(id)) elementsById.set(id, []);
            elementsById.get(id).push(element);
        });
        const renderSample = item => {
            const matches = elementsById.get(String(item.elementId || "")) || [];
            const element = matches.find(candidate => candidate.sourceXPath === item.xpath) || matches[0];
            const name = element && element.name ? element.name : "未命名元素";
            const type = element && ((element.stereotypes || []).join(" · ") || String(element.metaClass || "").replace(/^.*:/, ""));
            return "<li><div class='dry-run-sample-title'><strong>" + esc(name) + "</strong>" + (type ? "<span>" + esc(type) + "</span>" : "") + "</div>" +
                "<small class='dry-run-sample-meta'>ID：" + esc(item.elementId || "-") + " · 路径：" + esc(item.xpath || "未知") + "</small>" +
                (item.message ? "<div>" + esc(item.message) + "</div>" : "") + "</li>";
        };
        const metrics = [["候选", data.candidates], ["命中", data.hits], ["通过", data.passes], ["脚本错误", data.scriptErrors], ["耗时", data.elapsedMs + " ms"]];
        panel.innerHTML = "<div class='dry-run-metrics'>" + metrics.map(([label, value]) => "<span><b>" + esc(value) + "</b><small>" + label + "</small></span>").join("") + "</div>" +
            (samples.length ? "<div class='dry-run-section'><b>命中样例</b><ul>" + samples.map(renderSample).join("") + "</ul></div>" : "<p class='muted'>没有命中样例。</p>") +
            (errors.length ? "<div class='dry-run-errors'><b>脚本错误（最多显示 5 条）</b><ul>" + errors.map(item => "<li><code>" + esc(item.elementId || "-") + "</code> " + esc(translateScriptError(item.message)) + "</li>").join("") + "</ul></div>" : "");
        panel.hidden = false;
    }

    async function runDryRun() {
        const button = $("#btn-rule-dry-run"), panel = $("#rule-dry-run-result");
        const visualMode = !$("#visual-rule-builder").hidden;
        if (visualMode && !syncVisualScript()) return;
        let model;
        try { model = await window.SysMLWorkspace?.loadCurrentModel(); }
        catch (error) { model = null; }
        if (!model) {
            await askConfirm({ title: "无法试跑", message: "当前没有已导入的模型，请先在任务页或模型页导入。", confirmText: "知道了" });
            return;
        }
        const rawTarget = $("#f-target").value.trim();
        const payload = {
            ruleCode: $("#f-code").value.trim(), ruleName: $("#f-name").value.trim(),
            targetType: targetTypeValue(rawTarget, state.targetTypes), severity: $("#f-severity").value,
            message: $("#f-message").value.trim(),
            script: visualMode ? RuleDefinitionBuilder.toScript(visualDefinition) : RuleVisualEditor.scriptForSave()
        };
        if (!payload.targetType) return fieldError("#f-target", "检测对象不能为空");
        if (hasCjk(payload.targetType)) return fieldError("#f-target", "检测对象请输入对应的英文元类名");
        if (!payload.script || !payload.script.trim()) return fieldError("#f-script", "求解脚本不能为空");
        setBusy(button, true, "试跑中…");
        panel.hidden = false; panel.innerHTML = "<p class='muted'>正在当前模型上试跑…</p>";
        try {
            const response = await Api.postJson("/api/rules/dry-run", { rule: payload, model });
            if (!response || response.success === false) throw new Error(response && response.message || "试跑失败");
            renderDryRunResult(response.data || {}, model);
        } catch (error) {
            panel.innerHTML = "<p class='dry-run-errors'>试跑失败：" + esc(error.message) + "</p>";
        } finally { setBusy(button, false); }
    }

    /** 校验没过时把焦点送到出问题的那个输入框上，别只丢一句 toast 让人自己满屏找 */
    function fieldError(sel, msg) {
        showToast(msg, "error");
        if (sel === "#f-script" && typeof RuleScriptEditor !== "undefined") { RuleScriptEditor.focus(); return false; }
        const el = $(sel);
        if (el) {
            el.focus();
            el.classList.add("field-invalid");
            setTimeout(() => el.classList.remove("field-invalid"), 2200);
        }
        return false;
    }

    async function deleteSelected(onlyCurrent) {
        if (deleting || state.busy) return;
        const ids = onlyCurrent === true ? (state.selected ? [state.selected.id] : []) : (state.checked.size ? Array.from(state.checked) : (state.selected ? [state.selected.id] : []));
        if (!ids.length) { showToast("请先勾选要删除的规则", "error"); return; }
        const ok = await askConfirm({
            danger: true,
            title: "删除规则",
            message: "确定删除所选的 " + ids.length + " 条规则？",
            detail: "删除后不可恢复；已执行过的历史校验记录结果不受影响。",
            confirmText: "删除"
        });
        if (!ok || deleting) return;
        deleting = true;
        try {
            const res = await Api.postJson("/api/rules/batch/delete", {ids: ids});
            if (!res || res.success === false) {
                throw new Error((res && res.message) || "删除失败");
            }
            showToast(res.message || "删除成功", "success");
            ids.forEach(id => state.checked.delete(id));
            state.selected = null;
            $("#rule-detail-body").innerHTML = "<p class='muted'>点击左侧列表中的规则查看详情</p>";
            await loadRules();
            loadTargetTypes();
        } catch (e) {
            showToast(e.message, "error");
        } finally { deleting = false; }
    }

    async function toggleSelected() {
        const ids = Array.from(state.checked);
        if (ids.length) {
            const checkedRules = state.rules.filter(r => ids.indexOf(r.id) >= 0);
            const allEnabled = checkedRules.length === ids.length && checkedRules.every(r => r.enabled);
            // 勾选优先：只要列表里打过勾，就直接对勾选项批量启用/停用。
            // 全部已启用时点一次就是停用；只要混有停用项，就统一启用。
            return batchSetStatus(!allEnabled, ids);
        }
        if (!state.selected) { showToast("请勾选规则或先选中一条规则", "error"); return; }
        try {
            const res = await Api.putJson("/api/rules/" + state.selected.id + "/status", {
                enabled: !state.selected.enabled
            });
            if (!res || res.success === false) {
                throw new Error((res && res.message) || "更新失败");
            }
            const tip = state.selected.enabled ? "已启用，下次校验会执行该规则" : "已停用，下次校验不再执行该规则";
            showToast((res.message || "状态已更新") + "；" + tip, "success");
            state.selected = res.data;
            await loadRules();
        } catch (e) {
            showToast(e.message, "error");
        }
    }
    async function initRules() {
        try {
            const res = await Api.postJson("/api/rules/init", {});
            if (!res || res.success === false) {
                throw new Error((res && res.message) || "初始化失败");
            }
            showToast("初始化完成，新增 " + (res.data || 0) + " 条示例规则", "success");
            await loadRules();
            loadTargetTypes();
        } catch (e) {
            showToast(e.message, "error");
        }
    }

    /* ---------- 右键菜单（参考 MagicDraw：行上直接给常用动作） ---------- */
    function ruleMenu(ev) {
        const tr = ev.target.closest ? ev.target.closest(".rule-item-row") : null;
        const items = [];
        if (tr) {
            const id = parseInt(tr.dataset.id, 10);
            selectRule(id);                       // 先选中，后面这些动作都以 state.selected 为准
            const r = state.rules.find(x => x.id === id);
            if (r) {
                items.push({ head: (r.ruleCode ? r.ruleCode + " · " : "") + (r.ruleName || "规则") });
                items.push({ label: "修改规则…", icon: "pencil", onClick: () => openModal(r) });
                items.push({
                    label: r.enabled ? "停用此规则" : "启用此规则",
                    icon: r.enabled ? "pause" : "play",
                    onClick: () => toggleSelected()
                });
                items.push({ sep: true });
                items.push({
                    label: state.checked.has(id) ? "取消勾选" : "勾选此规则", icon: "check",
                    onClick: () => {
                        if (state.checked.has(id)) state.checked.delete(id); else state.checked.add(id);
                        refreshChkUi();
                        keepState();
                    }
                });
                items.push({ sep: true });
                items.push({ label: "复制规则编号", icon: "paste", disabled: !r.ruleCode, onClick: () => copyText(r.ruleCode || "", "规则编号") });
                items.push({ label: "复制规则名称", disabled: !r.ruleName, onClick: () => copyText(r.ruleName || "", "规则名称") });
                items.push({ label: "复制触发条件", disabled: !r.condition, onClick: () => copyText(r.condition || "", "触发条件") });
                items.push({ label: "复制求解脚本", disabled: !r.script, onClick: async () => {
                    try {
                        const response = await Api.get("/api/rules/" + r.id + "/script");
                        if (!response || response.success === false || typeof response.data !== "string") {
                            throw new Error(response && response.message || "脚本导出失败");
                        }
                        copyText(response.data, "求解脚本");
                    } catch (error) { showToast(error.message, "error"); }
                } });
                items.push({ sep: true });
                items.push({ label: "删除规则…", icon: "trash", danger: true, onClick: () => deleteSelected(true) });
                items.push({ sep: true });
            }
        }
        return items.concat(appMenuItems());
    }

    /* ---------- 初始化 ---------- */
    function init() {
        bindVisualBuilder();
        $("#btn-add").addEventListener("click", () => openModal(null));
        // 检测对象：界面用中文，存库时由 targetTypeValue() 折回英文元类名
        bindTargetPicker();
        $("#btn-edit").addEventListener("click", () => {
            if (!state.selected) { showToast("请先选择一条规则", "error"); return; }
            openModal(state.selected);
        });
        $("#btn-delete").addEventListener("click", deleteSelected);
        $("#btn-toggle").addEventListener("click", toggleSelected);
        $("#chk-all-page").addEventListener("change", e => {
            const want = e.target.checked;
            state.rules.forEach(r => {
                if (want) state.checked.add(r.id);
                else state.checked.delete(r.id);
            });
            refreshChkUi();
        });
        $("#btn-init").addEventListener("click", initRules);
        $("#btn-back").addEventListener("click", () => {
            if (window.SysMLWorkspace) window.SysMLWorkspace.navigate("index.html");
            else location.href = "index.html";
        });
        $("#btn-modal-cancel").addEventListener("click", closeModal);
        $("#btn-modal-save").addEventListener("click", saveRule);
        $("#btn-rule-dry-run").addEventListener("click", runDryRun);
        let searchTimer = null;
        $("#filt-severity").addEventListener("change", e => {
            state.severity = e.target.value || "";
            if (state.checked.size) showToast("切换筛选已清空 " + state.checked.size + " 条批量勾选", "info");
            state.checked.clear();
            loadRules();
        });
        $("#rule-search").addEventListener("input", debounce(e => {
            state.keyword = e.target.value.trim();
            loadRules();
        }, 300));

        // 行选中 / 批量勾选都委托到 tbody
        const body = $("#rule-body");
        body.addEventListener("click", e => {
            const statusSwitch = e.target.closest(".rule-status-switch");
            if (statusSwitch) {
                e.stopPropagation();
                toggleRuleStatus(Number(statusSwitch.dataset.id));
                return;
            }
            const toggle = e.target.closest(".rule-category-toggle");
            if (toggle) {
                const code = toggle.dataset.category;
                if (collapsedCategories.has(code)) collapsedCategories.delete(code); else collapsedCategories.add(code);
                toggle.setAttribute("aria-expanded", String(!collapsedCategories.has(code)));
                toggle.firstChild.textContent = (collapsedCategories.has(code) ? "▸ " : "▾ ") + (RULE_CATEGORIES[code] || "自定义规则") + " ";
                body.querySelectorAll('.rule-item-row').forEach(row => { row.hidden = collapsedCategories.has(row.dataset.category); });
                return;
            }
            if (e.target.closest(".chk-row")) return;
            const tr = e.target.closest(".rule-item-row");
            if (tr) selectRule(parseInt(tr.dataset.id, 10));
        });
        body.addEventListener("change", e => {
            const cb = e.target.closest(".chk-row");
            if (!cb) return;
            const id = parseInt(cb.dataset.id, 10);
            if (cb.checked) state.checked.add(id); else state.checked.delete(id);
            updateChkHeader();
            updateBatchInfo();
            keepState();
        });

        bindContextMenu(body, ruleMenu);

        const categoryFilter = $("#filt-category");
        categoryFilter.innerHTML = "<option value=''>全部规则分类</option>" +
            Object.entries(RULE_CATEGORIES).map(([code, name]) => "<option value='" + code + "'>" + name + "</option>").join("") +
            "<option value='CUSTOM'>自定义规则</option>";
        categoryFilter.value = state.category || "";
        categoryFilter.addEventListener("change", event => {
            state.category = event.target.value;
            state.checked.clear();
            loadRules();
        });
        // 回填上次的筛选条件
        $("#rule-search").value = state.keyword || "";
        $("#filt-severity").value = state.severity || "";
        loadSeverities().then(() => { $("#filt-severity").value = state.severity || ""; });
        loadTargetTypes(state.targetType || "");
        loadRules();
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }
})();

