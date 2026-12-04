package com.example.sysmlmodelchecker.service;

import com.example.sysmlmodelchecker.model.Severity;
import com.example.sysmlmodelchecker.model.ValidationRule;
import com.example.sysmlmodelchecker.repository.RuleRepository;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

@Service
public class RuleService {

    private static final int DEFAULT_PAGE_SIZE = 20;
    private static final int MAX_PAGE_SIZE = 100;

    /**
     * 内置规则求解脚本的版本号。
     *
     * <p>{@link #seedDefaults()} 只补新增规则、不覆盖已有规则，所以改动 {@link #defaultRules()}
     * 里的脚本后，已经建过库的环境（含所内机器）不会自动拿到新脚本。凡是修改了内置脚本，
     * 必须递增这个版本号，{@link #syncSeedScripts()} 会在启动时把旧版本的规则脚本升级过来。</p>
     */
    private static final String SEED_SCRIPT_VERSION = "1.15";

    /** 在界面上改过脚本的规则带这个版本标记，启动时不再被内置脚本同步覆盖 */
    private static final String RULE_VERSION_CUSTOM = "custom";

    private final RuleRepository repository;

    public RuleService(RuleRepository repository) {
        this.repository = repository;
    }

    public ValidationRule create(ValidationRule rule) {
        validate(rule);
        if (repository.existsByRuleCode(rule.getRuleCode())) {
            throw new IllegalArgumentException("规则编号已存在：" + rule.getRuleCode());
        }
        rule.setId(null);
        rule.setCreateTime(LocalDateTime.now());
        rule.setUpdateTime(LocalDateTime.now());
        return repository.save(rule);
    }

    public ValidationRule update(Long id, ValidationRule rule) {
        ValidationRule existing = findById(id);
        validate(rule);
        if (!rule.getRuleCode().equals(existing.getRuleCode())
                && repository.existsByRuleCodeAndIdNot(rule.getRuleCode(), id)) {
            throw new IllegalArgumentException("规则编号已存在：" + rule.getRuleCode());
        }
        existing.setRuleCode(rule.getRuleCode());
        existing.setRuleName(rule.getRuleName());
        // null 视为「这次没提交该字段」（旧客户端/旧缓存页面），保留原值不覆盖；
        // 空串是明确的清空动作，允许写进去。规则内容是给人看的，误清空的代价比误保留大。
        if (rule.getDescription() != null) {
            existing.setDescription(rule.getDescription());
        }
        existing.setScope(rule.getScope());
        existing.setTargetType(rule.getTargetType());
        existing.setCondition(rule.getCondition());
        existing.setSeverity(rule.getSeverity());
        existing.setMessage(rule.getMessage());
        existing.setFixSuggestion(rule.getFixSuggestion());
        // 脚本被人工改过之后就不再等同于内置脚本，打上 custom 标记，
        // 否则下次启动 syncSeedScripts() 会把用户的自定义脚本覆盖回内置版本。
        boolean scriptEdited = !java.util.Objects.equals(rule.getScript(), existing.getScript());
        existing.setScript(rule.getScript());
        if (scriptEdited) {
            existing.setRuleVersion(RULE_VERSION_CUSTOM);
        } else if (rule.getRuleVersion() != null && !rule.getRuleVersion().isBlank()) {
            existing.setRuleVersion(rule.getRuleVersion());
        }
        existing.setEnabled(rule.isEnabled());
        existing.setUpdateTime(LocalDateTime.now());
        return repository.save(existing);
    }

    public void delete(Long id) {
        ValidationRule rule = findById(id);
        repository.delete(rule);
    }

    @org.springframework.transaction.annotation.Transactional
    public int deleteBatch(List<Long> ids) {
        if (ids == null || ids.isEmpty() || ids.stream().anyMatch(id -> id == null || id <= 0)) throw new IllegalArgumentException("请提供有效的规则 ID");
        List<Long> unique = ids.stream().distinct().toList();
        List<ValidationRule> rules = repository.findAllById(unique);
        if (rules.size() != unique.size()) throw new IllegalArgumentException("部分规则已不存在，请刷新列表后重试");
        repository.deleteAll(rules);
        return rules.size();
    }

    public ValidationRule findById(Long id) {
        return repository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("规则不存在：" + id));
    }

    public Page<ValidationRule> search(String keyword, String targetType, Severity severity,
                                       Boolean enabled, int page, int size) {
        int pageSize = size <= 0 ? DEFAULT_PAGE_SIZE : Math.min(size, MAX_PAGE_SIZE);
        PageRequest pageable = PageRequest.of(Math.max(page, 0), pageSize,
                Sort.by("ruleCode").ascending());
        return repository.search(blankToNull(keyword), blankToNull(targetType),
                severity, enabled, pageable);
    }

    public ValidationRule setEnabled(Long id, boolean enabled) {
        ValidationRule rule = findById(id);
        rule.setEnabled(enabled);
        rule.setUpdateTime(LocalDateTime.now());
        return repository.save(rule);
    }


    /** 批量启用/停用：返回实际更新的规则数量 */
    public int setEnabledBatch(List<Long> ids, boolean enabled) {
        if (ids == null || ids.isEmpty()) {
            throw new IllegalArgumentException("请先勾选要操作的规则");
        }
        List<ValidationRule> rules = repository.findAllById(ids);
        if (rules.isEmpty()) {
            throw new IllegalArgumentException("所选规则不存在");
        }
        LocalDateTime now = LocalDateTime.now();
        for (ValidationRule rule : rules) {
            rule.setEnabled(enabled);
            rule.setUpdateTime(now);
        }
        repository.saveAll(rules);
        return rules.size();
    }

    public List<String> listTargetTypes() {
        return repository.findDistinctTargetTypes();
    }

    public int seedDefaults() {
        int added = 0;
        for (ValidationRule rule : defaultRules()) {
            if (!repository.existsByRuleCode(rule.getRuleCode())) {
                repository.save(rule);
                added++;
            }
        }
        return added;
    }

    /**
     * 把已存在规则的求解脚本升级到当前 {@link #SEED_SCRIPT_VERSION}。
     *
     * <p>同步非 custom 内置规则的脚本、版本和展示字段，保留 enabled；custom 规则保持原样。</p>
     *
     * <p>返回实际升级的规则条数。版本号已经是当前值的规则会被跳过，
     * 因此用户在界面上编辑过的脚本（版本号随之更新）不会被下次重启冲掉。</p>
     */
    public int syncSeedScripts() {
        int updated = 0;
        for (ValidationRule seed : defaultRules()) {
            ValidationRule existing = repository.findByRuleCode(seed.getRuleCode()).orElse(null);
            if (existing == null) {
                continue; // 新增规则由 seedDefaults() 负责
            }
            if (SEED_SCRIPT_VERSION.equals(existing.getRuleVersion())
                    || RULE_VERSION_CUSTOM.equals(existing.getRuleVersion())) {
                continue;
            }
            // 内置规则的判定和展示口径必须一起升级；用户自定义脚本保持原样。
            existing.setRuleName(seed.getRuleName());
            existing.setScope(seed.getScope());
            existing.setTargetType(seed.getTargetType());
            existing.setCondition(seed.getCondition());
            existing.setSeverity(seed.getSeverity());
            existing.setMessage(seed.getMessage());
            existing.setFixSuggestion(seed.getFixSuggestion());
            existing.setDescription(seed.getDescription());
            existing.setScript(seed.getScript());
            existing.setRuleVersion(SEED_SCRIPT_VERSION);
            existing.setUpdateTime(LocalDateTime.now());
            repository.save(existing);
            updated++;
        }
        return updated;
    }

    /**
     * 移除被新内置规则替代的旧规则。custom 版本可能是用户仍有业务用途的规则，不自动删除。
     */
    public int retireReplacedSeeds() {
        int removed = 0;
        String[] replacedCodes = {"SEQ-004"};
        for (String code : replacedCodes) {
            ValidationRule existing = repository.findByRuleCode(code).orElse(null);
            if (existing == null || RULE_VERSION_CUSTOM.equals(existing.getRuleVersion())) {
                continue;
            }
            repository.delete(existing);
            removed++;
        }
        return removed;
    }

    /**
     * 给「规则内容」还是空的内置规则补上说明文字。
     *
     * <p>为什么不能顺手塞进 {@link #syncSeedScripts()}：那个方法按版本号决定是否升级脚本，
     * 已经是最新版本的规则会被整条跳过 —— 而"新加了一个字段"跟"脚本改过没"是两件事，
     * 老库里 40 条规则的版本号都已经是当前值，挂在同步里补就等于一条都补不上。</p>
     *
     * <p>只补空白、不覆盖已有内容：用户在界面上改过的说明不能被重启冲掉。</p>
     */
    public int backfillDescriptions() {
        int updated = 0;
        for (ValidationRule seed : defaultRules()) {
            String text = seed.getDescription();
            if (text == null || text.isBlank()) {
                continue;
            }
            ValidationRule existing = repository.findByRuleCode(seed.getRuleCode()).orElse(null);
            if (existing == null) {
                continue; // 缺的规则由 seedDefaults() 负责插入
            }
            if (existing.getDescription() != null && !existing.getDescription().isBlank()) {
                continue;
            }
            existing.setDescription(text);
            existing.setUpdateTime(LocalDateTime.now());
            repository.save(existing);
            updated++;
        }
        return updated;
    }

    private void validate(ValidationRule rule) {
        if (rule.getRuleCode() == null || rule.getRuleCode().isBlank()) {
            throw new IllegalArgumentException("规则编号不能为空");
        }
        if (rule.getRuleName() == null || rule.getRuleName().isBlank()) {
            throw new IllegalArgumentException("规则名称不能为空");
        }
        if (rule.getTargetType() == null || rule.getTargetType().isBlank()) {
            throw new IllegalArgumentException("检测对象不能为空");
        }
        if (rule.getSeverity() == null) {
            throw new IllegalArgumentException("严重程度不能为空");
        }
        if (rule.getScript() == null || rule.getScript().isBlank()) {
            throw new IllegalArgumentException("求解脚本不能为空");
        }
        // 数据库列是 varchar(1000)，超长会在落库时抛 SQL 异常、报错信息对用户毫无意义，
        // 这里提前拦一道，给一句看得懂的话。
        if (rule.getDescription() != null && rule.getDescription().length() > 1000) {
            throw new IllegalArgumentException("规则内容最多 1000 个字符，当前 "
                    + rule.getDescription().length() + " 个");
        }
    }

    private String blankToNull(String value) {
        return (value == null || value.isBlank()) ? null : value.trim();
    }

    /**
     * 内置规则种子（纯函数，不访问数据库）：原70条修订后保留，并追加可执行的结构与布局检查。
     * 覆盖九类图；工程建议与强制结构检查分别标注严重度。
     * 幂等初始化（只补充缺失编号），可在规则页面停用/修改。
     *
     * <p>public 是为了让回归测试与离线校验能直接拿到与运行时完全一致的内置规则，
     * 从而在不依赖 MySQL 的前提下做确定性比对。</p>
     */
    public List<ValidationRule> defaultRules() {
        List<ValidationRule> rules = new ArrayList<>();

        /* ================= 3.1 总体要求（通用） ================= */
        rules.add(buildRule("GEN-001", "Block名称不能为空", "模型", "Block",
                "name不能为空", Severity.ERROR,
                "Block元素必须具有有效名称",
                "为Block元素补充有效名称",
                """
                function main(element) {
                  if (!ruleIsType(element, "Block")) return true;
                  return element.name != null && ("" + element.name).trim() !== "";
                }
                """));
        rules.add(buildRule("GEN-002", "同一父级下同类对象名称不能重复", "模型", "Model Element",
                "普通元素按父级、元类、构造型和名称联合查重；图按父级、图类型和图名联合查重", Severity.ERROR,
                "同一父级下存在同名元素，应修改重复元素名称",
                "修改重复元素的名称",
                """
                function main(element, context) {
                  if (element.name == null || element.name.trim() === "") {
                    return true;
                  }
                  if (element.viewIds == null && (element.metaClass === "Operation" || element.metaClass === "uml:Operation")) { return true; }
                  var idx = context.typedSiblingNameCount;
                  if (element.viewIds != null) { idx = context.diagramTypeNameCount; }
                  if (idx == null) { return true; }
                  var byOwner = idx[element.ownerId];
                  if (byOwner == null) { return true; }
                  var key = element.siblingNameKey;
                  if (element.viewIds != null) { key = element.type + "|" + element.name.trim(); }
                  var n = byOwner[key];
                  if (n == null) { return true; }
                  return n <= 1;
                }
                """));
        rules.add(buildRule("GEN-003", "单张图视图数量不宜过多", "图", "Diagram",
                "独立图形视图数超过30时提示人工评估复杂度", Severity.INFO,
                "单张图独立图形视图超过30个，请人工评估阅读与打印效果",
                "将复杂图拆分为多张子图",
                """
                function main(element, context) {
                  if (element.viewIds == null) { return true; }
                  var vIdx = context.graphicViewsByDiagram;
                  if (vIdx == null) { return true; }
                  var vs = vIdx[element.id];
                  if (vs == null) { return true; }
                  var count = 0;
                  for (var i = 0; i < vs.length; i++) {
                    var k = "" + (vs[i].kind || "");
                    if (vs[i].modelElementId == null || k.indexOf("Text") >= 0 || k.indexOf("Label") >= 0) { continue; }
                    count += 1;
                  }
                  return count <= 30;
                }
                """));
        rules.add(buildRule("GEN-004", "需求应具有文本描述", "模型", "Requirement",
                "需求的text属性去空白后非空", Severity.ERROR,
                "需求缺少文本描述，无法明确需求内容和验收含义",
                "为需求补充准确、可验证的文本描述",
                """
                function main(element) {
                  if (!(ruleIsType(element, "Requirement"))) { return true; }
                  var text = "" + (element.text || "").trim();
                  return text.length > 0;
                }
                """));
        rules.add(buildRule("GEN-005", "同一张图内不应有完全重复的图形视图", "图", "Diagram",
                "同一图内modelElementId、视图类型和外框均相同的视图不重复", Severity.WARNING,
"同一张图中存在模型元素、视图类型和位置尺寸均相同的图形视图，通常是重复放置",
                "删除重复的图形视图",
                """
                function main(element, context) {
                  if (element.viewIds == null) { return true; }
                  var vIdx = context.graphicViewsByDiagram;
                  if (vIdx == null) { return true; }
                  var vs = vIdx[element.id];
                  if (vs == null) { return true; }
                  for (var i = 0; i < vs.length; i++) {
                    var meId = vs[i].modelElementId;
                    if (meId == null || meId === "") { continue; }
                    for (var j = i + 1; j < vs.length; j++) {
                      if (vs[j].modelElementId === meId && vs[j].kind === vs[i].kind
                          && ("" + (vs[j].bounds || "")) === ("" + (vs[i].bounds || ""))) {
                        return false;
                      }
                    }
                  }
                  return true;
                }
                """));
        rules.add(buildRule("GEN-006", "图应有可见内容元素", "图", "Diagram",
                "图中存在图形视图", Severity.ERROR,
                "图中没有任何图形视图，只剩图框与标题，实际上是一张空图",
                "在图中补充模型元素，或删除该空图",
                """
                function isGraphic(kind) {
                  var s = "" + (kind || "");
                  if (s.trim() === "") { return false; }
                  var low = s.toLowerCase();
                  if (low === "diagramrepresentation") { return false; }
                  return low.indexOf("diagram") < 0;
                }
                function main(element, context) {
                  if (element.viewIds == null) { return true; }
                  var vIdx = context.viewsByDiagram;
                  if (vIdx == null) { return true; }
                  var vs = vIdx[element.id];
                  if (vs == null) { return false; }
                  for (var i = 0; i < vs.length; i++) {
                    if (isGraphic(vs[i].kind)) { return true; }
                  }
                  return false;
                }
                """));
        rules.add(buildRule("GEN-007", "图内独立元素不应相互重叠", "图", "Diagram",
                "同一图内非容器、非附属元素的外框两两不得显著重叠（重叠面积占较小外框不足 5% 视为不相交）", Severity.WARNING,
                "图中存在相互重叠的元素图形，两个元素压在一起会导致内容不可读",
                "调整元素位置，使图形外框互不重叠",
                """
                function numOf(v) {
                  var n = ("" + v).trim() - 0;
                  if (!((n - n) === 0)) { return null; }
                  return n;
                }
                function rectOf(b) {
                  var s = "" + (b || "");
                  if (s.length === 0 || s.indexOf(";") >= 0) { return null; }
                  var p = s.split(",");
                  if (p.length !== 4) { return null; }
                  var x = numOf(p[0]);
                  var y = numOf(p[1]);
                  var w = numOf(p[2]);
                  var h = numOf(p[3]);
                  if (x === null || y === null || w === null || h === null) { return null; }
                  return [x, y, w, h];
                }
                function isComparable(view, context) {
                  var k = "" + (view.kind || "");
                  if (ruleViewIsType(view, context, "Port") || ruleViewIsType(view, context, "Pin") || ruleViewIsType(view, context, "ConnectorEnd")) { return false; }
                  if (k.indexOf("ActivityPartition") >= 0 || k.indexOf("Diagram") >= 0) { return false; }
                  return true;
                }
                function isDecoration(kind) {
                  var k = "" + (kind || "");
                  if (k.indexOf("TextBox") >= 0) { return true; }
                  if (k === "Note" || k === "Comment" || k === "Text" || k === "Label") { return true; }
                  return k.indexOf("Separator") >= 0 || k.indexOf("Frame") >= 0;
                }
                function contains(a, b) {
                  return a[0] <= b[0] && a[1] <= b[1]
                      && a[0] + a[2] >= b[0] + b[2] && a[1] + a[3] >= b[1] + b[3];
                }
                function overlapRatio(a, b) {
                  var ax2 = a[0] + a[2];
                  var ay2 = a[1] + a[3];
                  var bx2 = b[0] + b[2];
                  var by2 = b[1] + b[3];
                  var ox = (ax2 < bx2 ? ax2 : bx2) - (a[0] > b[0] ? a[0] : b[0]);
                  var oy = (ay2 < by2 ? ay2 : by2) - (a[1] > b[1] ? a[1] : b[1]);
                  if (ox <= 0 || oy <= 0) { return 0; }
                  var sa = a[2] * a[3];
                  var sb = b[2] * b[3];
                  var small = sa < sb ? sa : sb;
                  if (small <= 0) { return 0; }
                  return (ox * oy) / small;
                }
                function hasSemanticContainment(a, b, eIdx) {
                  var list = eIdx[a.modelElementId];
                  if (list == null) { return false; }
                  for (var i = 0; i < list.length; i++) {
                    var kids = list[i].childrenIds || [];
                    for (var j = 0; j < kids.length; j++) {
                      if (kids[j] === b.modelElementId) { return true; }
                    }
                  }
                  return false;
                }
                function main(element, context) {
                  if (element.viewIds == null) { return true; }
                  var vIdx = context.graphicViewsByDiagram;
                  if (vIdx == null) { return true; }
                  var vs = vIdx[element.id];
                  if (vs == null) { return true; }
                  for (var i = 0; i < vs.length; i++) {
                    if (!isComparable(vs[i], context) || isDecoration(vs[i].kind)) { continue; }
                    if (vs[i].modelElementId == null) { continue; }
                    var a = rectOf(vs[i].bounds);
                    if (a === null) { continue; }
                    for (var j = i + 1; j < vs.length; j++) {
                      if (!isComparable(vs[j], context) || isDecoration(vs[j].kind)) { continue; }
                      if (vs[j].modelElementId == null) { continue; }
                      var b = rectOf(vs[j].bounds);
                      if (b === null) { continue; }
                      var aContainsB = contains(a, b) && hasSemanticContainment(vs[i], vs[j], context.elementsById);
                      var bContainsA = contains(b, a) && hasSemanticContainment(vs[j], vs[i], context.elementsById);
                      if (aContainsB || bContainsA) { continue; }
                      if (overlapRatio(a, b) >= 0.05) {
                        return false;
                      }
                    }
                  }
                  return true;
                }
                """));
        rules.add(buildRule("GEN-008", "连线应为直线或直角折线", "图", "Diagram",
                "整条连线共线，或所有折线段水平/垂直，允许0.5px误差", Severity.INFO,
                "连线存在斜向折弯，请改为直线或直角折线",
                "保留直线，或将折弯线调整为水平和垂直线段",
                """
                function main(element, context) {
                  var vs = context.graphicViewsByDiagram[element.id] || [];
                  for (var i = 0; i < vs.length; i++) {
                    var s = "" + (vs[i].waypoints || "");
                    if (s.indexOf(";") < 0) { s = "" + (vs[i].bounds || ""); }
                    if (s.indexOf(";") < 0) { continue; }
                    var ps = s.split(";"); var px = null; var py = null;
                    var dx0 = null; var dy0 = null; var orthogonal = true; var straight = true;
                    for (var j = 0; j < ps.length; j++) {
                      if (ps[j].trim() === "") { continue; }
                      var p = ps[j].split(","); if (p.length !== 2) { continue; }
                      var x = p[0] - 0; var y = p[1] - 0;
                      if (!((x-x) === 0) || !((y-y) === 0)) { continue; }
                      if (px !== null) {
                        var dx = x-px; var dy = y-py; var ax = dx; var ay = dy;
                        if (ax < 0) { ax = -ax; } if (ay < 0) { ay = -ay; }
                        if (ax > 0.5 && ay > 0.5) { orthogonal = false; }
                        if (ax > 0.5 || ay > 0.5) {
                          if (dx0 === null) { dx0 = dx; dy0 = dy; }
                          else { var cross = dx0*dy-dy0*dx; if (cross < 0) { cross = -cross; }
                            var tolerance = 0.5*(ax+ay); if (cross > tolerance) { straight = false; }
                          }
                        }
                      }
                      px = x; py = y;
                    }
                    if (!orthogonal && !straight) { return false; }
                  }
                  return true;
                }
                """));
        rules.add(buildRule("GEN-009", "同类元素尺寸宜协调", "图", "Diagram",
                "同一图内同类固定尺寸图形的宽高一致，允许2px绘制误差", Severity.INFO,
"同一张图里同类固定尺寸图形的宽高差异超过2px，绘制规格不一致",
                "统一端口、引脚、初始节点、决策节点等固定尺寸图形的规格",
                """
                function numOf(v) {
                  var n = ("" + v).trim() - 0;
                  if (!((n - n) === 0)) { return null; }
                  return n;
                }
                function rectOf(b) {
                  var s = "" + (b || "");
                  if (s.length === 0 || s.indexOf(";") >= 0) { return null; }
                  var p = s.split(",");
                  if (p.length !== 4) { return null; }
                  var x = numOf(p[0]);
                  var y = numOf(p[1]);
                  var w = numOf(p[2]);
                  var h = numOf(p[3]);
                  if (x === null || y === null || w === null || h === null) { return null; }
                  return [x, y, w, h];
                }
                function isFixedSize(view) {
                  return ruleIsType(view, "Port") || ruleIsType(view, "Pin") || ruleIsType(view, "InitialNode")
                      || ruleIsType(view, "FinalNode") || ruleIsType(view, "Pseudostate") || ruleIsType(view, "DecisionNode")
                      || ruleIsType(view, "MergeNode") || ruleIsType(view, "ForkNode") || ruleIsType(view, "JoinNode");
                }
                function main(element, context) {
                  if (element.viewIds == null) { return true; }
                  var vIdx = context.graphicViewsByDiagram;
                  if (vIdx == null) { return true; }
                  var vs = vIdx[element.id];
                  if (vs == null) { return true; }
                  for (var i = 0; i < vs.length; i++) {
                    if (!isFixedSize(vs[i])) { continue; }
                    var a = rectOf(vs[i].bounds);
                    if (a === null) { continue; }
                    for (var j = i + 1; j < vs.length; j++) {
                      if (!isFixedSize(vs[j]) || vs[j]._validationKind !== vs[i]._validationKind) { continue; }
                      var b = rectOf(vs[j].bounds);
                      if (b === null) { continue; }
                      var dw = a[2] - b[2];
                      var dh = a[3] - b[3];
                      if (dw < 0) { dw = -dw; }
                      if (dh < 0) { dh = -dh; }
                      if (dw > 2 || dh > 2) { return false; }
                    }
                  }
                  return true;
                }
                """));
        rules.add(buildRule("GEN-010", "连线端点应落在元素图形上", "图", "Diagram",
                "连线首尾点吸附在对应元素图形边界，2px容差", Severity.WARNING,
                "连线端点悬空或落在无关元素上，视觉连接与模型语义不一致",
                "把连线端点吸附到元素图形边界上",
                """
                function numOf(v) {
                  var n = ("" + v).trim() - 0;
                  if (!((n - n) === 0)) { return null; }
                  return n;
                }
                function rectOf(b) {
                  var s = "" + (b || "");
                  if (s.length === 0 || s.indexOf(";") >= 0) { return null; }
                  var p = s.split(",");
                  if (p.length !== 4) { return null; }
                  var x = numOf(p[0]);
                  var y = numOf(p[1]);
                  var w = numOf(p[2]);
                  var h = numOf(p[3]);
                  if (x === null || y === null || w === null || h === null) { return null; }
                  return [x, y, w, h];
                }
                function touches(r, x, y) {
                  var onLeft = x >= r[0] - 2 && x <= r[0] + 2;
                  var onRight = x >= r[0] + r[2] - 2 && x <= r[0] + r[2] + 2;
                  var onTop = y >= r[1] - 2 && y <= r[1] + 2;
                  var onBottom = y >= r[1] + r[3] - 2 && y <= r[1] + r[3] + 2;
                  var withinX = x >= r[0] - 2 && x <= r[0] + r[2] + 2;
                  var withinY = y >= r[1] - 2 && y <= r[1] + r[3] + 2;
                  return ((onLeft || onRight) && withinY) || ((onTop || onBottom) && withinX);
                }
                function inside(vs, x, y) {
                  for (var k = 0; k < vs.length; k++) {
                    var r = rectOf(vs[k].bounds);
                    if (r === null) { continue; }
                    if (touches(r, x, y)) { return true; }
                  }
                  return false;
                }
                function touchesTarget(vs, hasRelation, endpointId, x, y) {
                  if (!hasRelation) { return inside(vs, x, y); }
                  if (endpointId == null || ("" + endpointId) === "") { return inside(vs, x, y); }
                  for (var k = 0; k < vs.length; k++) {
                    if (vs[k].modelElementId !== endpointId) { continue; }
                    var r = rectOf(vs[k].bounds);
                    if (r !== null && touches(r, x, y)) { return true; }
                  }
                  return false;
                }
                function main(element, context) {
                  if (element.viewIds == null) { return true; }
                  var vIdx = context.graphicViewsByDiagram;
                  if (vIdx == null) { return true; }
                  var vs = vIdx[element.id];
                  if (vs == null) { return true; }
                  var hasNode = false;
                  for (var i = 0; i < vs.length; i++) {
                    if (rectOf(vs[i].bounds) !== null) { hasNode = true; }
                  }
                  if (!hasNode) { return true; }
                  for (var i = 0; i < vs.length; i++) {
                    var s = "" + (vs[i].bounds || "");
                    if (s.indexOf(";") < 0) { continue; }
                    var segs = s.split(";");
                    var firstX = null;
                    var firstY = null;
                    var lastX = null;
                    var lastY = null;
                    for (var j = 0; j < segs.length; j++) {
                      var t = segs[j].trim();
                      if (t.length === 0) { continue; }
                      var p = t.split(",");
                      if (p.length !== 2) { continue; }
                      var x = numOf(p[0]);
                      var y = numOf(p[1]);
                      if (x === null || y === null) { continue; }
                      if (firstX === null) { firstX = x; firstY = y; }
                      lastX = x;
                      lastY = y;
                    }
                    if (firstX === null) { continue; }
                    var relationIndex = context.relationsById;
                    if (relationIndex == null) { return true; }
                    var relations = relationIndex[vs[i].modelElementId];
                    if (relations == null || relations.length === 0) { continue; }
                    var relation = relations[0];
                    var kind = "" + (relation.kind || relation.metaClass || "");
                    if (ruleIsType(relation, "Message")) { continue; }
                    if (relation.sourceId == null || relation.targetId == null) { continue; }
                    var sourceVisible = false; var targetVisible = false;
                    for (var k = 0; k < vs.length; k++) {
                      if (rectOf(vs[k].bounds) === null) { continue; }
                      if (vs[k].modelElementId === relation.sourceId) { sourceVisible = true; }
                      if (vs[k].modelElementId === relation.targetId) { targetVisible = true; }
                    }
                    if (!sourceVisible || !targetVisible) { continue; }
                    var forward = touchesTarget(vs, true, relation.sourceId, firstX, firstY)
                        && touchesTarget(vs, true, relation.targetId, lastX, lastY);
                    var reverse = touchesTarget(vs, true, relation.targetId, firstX, firstY)
                        && touchesTarget(vs, true, relation.sourceId, lastX, lastY);
                    if (!forward && !reverse) { return false; }
                  }
                  return true;
                }
                """));
        rules.add(buildRule("GEN-011", "操作命名应遵循小写驼峰格式", "活动图", "Action",
                "操作名以小写字母开头，后续单词首字母大写，不含空格和下划线", Severity.INFO,
                "操作命名不符合小写驼峰格式，例如 loadLayoutRoute",
                "以小写动词开头，后续单词首字母大写，去掉空格和下划线",
                """
                function main(element) {
                  var mc = "" + (element.metaClass || "");
                  if (!ruleIsType(element, "Action")) { return true; }
                  var name = "" + (element.name || "").trim();
                  if (name === "") { return true; }
                  var first = name.charAt(0);
                  if (first < "a" || first > "z") { return false; }
                  if (name.indexOf(" ") >= 0 || name.indexOf("_") >= 0) { return false; }
                  for (var i = 1; i < name.length; i++) {
                    var c = name.charAt(i);
                    var ok = (c >= "a" && c <= "z") || (c >= "A" && c <= "Z") || (c >= "0" && c <= "9");
                    if (!ok) { return false; }
                  }
                  return true;
                }
                """));
        rules.add(buildRule("GEN-012", "图中元素之间应建立连线", "图", "Diagram",
                "图形元素不少于3个时至少存在1条连线", Severity.INFO,
                "图中至少有三个内容节点但未绘制连线，请确认是否为清单视图",
                "补充元素之间的连接关系，或把无关系的元素拆到各自的图中",
                """
                function main(element, context) {
                  if (element.viewIds == null) { return true; }
                  var vIdx = context.graphicViewsByDiagram;
                  if (vIdx == null) { return true; }
                  var vs = vIdx[element.id];
                  if (vs == null) { return true; }
                  var nodes = 0;
                  var seen = "|";
                  var edges = 0;
                  for (var i = 0; i < vs.length; i++) {
                    if (vs[i].modelElementId == null) { continue; }
                    var k = "" + (vs[i].kind || "");
                    if (k.indexOf("Text") >= 0 || k.indexOf("Label") >= 0 || k.indexOf("Boundary") >= 0) { continue; }
                    var b = "" + (vs[i].bounds || "");
                    if (b.length === 0) { continue; }
                    if (b.indexOf(";") >= 0) { edges++; }
                    else {
                      var key = "|" + vs[i].modelElementId + "|";
                      if (seen.indexOf(key) < 0) { nodes++; seen = seen + vs[i].modelElementId + "|"; }
                    }
                  }
                  if (nodes < 3) { return true; }
                  return edges > 0;
                }
                """));
        /* ================= 结构关系（逻辑闭合性） ================= */
        rules.add(buildRule("STR-001", "其他非交互关系不应自指", "模型", "Relation",
                "非交互关系源和目标不同；依赖与泛化自指交由专门环规则检查", Severity.WARNING,
                "关系的起点与终点为同一元素，请确认该自环关系是否符合设计意图",
                "检查并修正关系端点",
                """
                function main(element) {
                  var k = "" + (element.kind || element.metaClass || "");
                  if (ruleIsType(element, "Dependency") || ruleIsType(element, "Generalization") || ruleIsType(element, "Message") || ruleIsType(element, "Transition") || (ruleIsType(element, "ControlFlow") || ruleIsType(element, "ObjectFlow") || ruleIsType(element, "InformationFlow")) || ruleIsType(element, "Association") || ruleIsType(element, "Connector")) { return true; }
                  var s = element.sourceId;
                  var t = element.targetId;
                  if (s == null || t == null) { return true; }
                  if (("" + s) === "" || ("" + t) === "") { return true; }
                  return ("" + s) !== ("" + t);
                }
                """));
        rules.add(buildRule("STR-002", "连接关系必须具有端点", "模型", "Connector",
                "存在两个非空直接端点，或至少两个ConnectorEnd且role非空", Severity.ERROR,
                "连接器缺少两个可识别的连接端点",
                "为连接关系补充连接端点",
                """
                function main(element, context) {
                  var mc = "" + (element.metaClass || element.kind || "");
                  if (!ruleIsType(element, "Connector") || ruleIsType(element, "ConnectorEnd")) { return true; }
                  if (("" + (element.sourceId || "")).trim() !== "" && ("" + (element.targetId || "")).trim() !== "") { return true; }
                  var ids = element.childrenIds || []; var count = 0;
                  for (var i = 0; i < ids.length; i++) {
                    var es = context.elementsById[ids[i]] || [];
                    for (var j = 0; j < es.length; j++) {
                      if (ruleIsType(es[j], "ConnectorEnd") && ("" + (es[j].role || "")).trim() !== "") { count += 1; break; }
                    }
                  }
                  return count >= 2;
                }
                """));
        rules.add(buildRule("STR-003", "属性类型引用必须有效", "模型", "Property",
                "type引用的元素存在", Severity.ERROR,
                "属性指定的类型无法解析，请检查类型引用是否为有效的模型元素",
                "修正属性类型引用或补充类型定义",
                """
                function isTarget(element) {
                  return ruleIsType(element, "Property") && !ruleIsType(element, "Port");
                }
                function main(element, context) {
                  if (!isTarget(element)) { return true; }
                  var t = element.type;
                  if (t == null || ("" + t).trim() === "") { return true; }
                  if (context.externalReferenceIds != null && context.externalReferenceIds[t] === true) { return true; }
                  var eIdx = context.elementsById;
                  var rIdx = context.relationsById;
                  if (eIdx == null || rIdx == null) { return true; }
                  var es = eIdx[t];
                  if (es != null && es.length > 0) { return true; }
                  var rs = rIdx[t];
                  if (rs != null && rs.length > 0) { return true; }
                  return false;
                }
                """));

        rules.add(buildRule("STR-004", "依赖关系不应形成循环", "模型", "Dependency",
                "沿依赖方向无法回到起点", Severity.WARNING,
                "依赖关系形成了循环：A 依赖 B，B 又通过若干层依赖绕回 A，说明层次划分存在环形耦合",
                "打破循环依赖，把共享部分下沉为被双方依赖的独立元素",
                """
                function main(element, context) {
                  var idx = context.cyclicDependencyIds;
                  if (idx == null) { return true; }
                  return idx[element.id] !== true;
                }
                """));
        rules.add(buildRule("STR-005", "组合包含关系不应形成环", "模型", "Class",
                "沿组合属性的类型引用无法回到起点", Severity.WARNING,
                "组合关系形成了类型环，请确认递归结构是否具有明确终止条件，避免实例化时无限递归",
                "检查环上的组合关系；无终止条件时改为普通关联或重新划分层次",
                """
                function main(element, context) {
                  var idx = context.cyclicCompositeIds;
                  if (idx == null) { return true; }
                  return idx[element.id] !== true;
                }
                """));
        rules.add(buildRule("STR-006", "泛化关系不应形成环", "模型", "Generalization",
                "沿泛化方向无法回到起点", Severity.ERROR,
                "泛化关系形成了环：类型之间互为父类，继承层次无法成立",
                "删除环上的一条泛化关系，重整继承层次",
                """
                function main(element, context) {
                  var idx = context.cyclicGeneralizationIds;
                  if (idx == null) { return true; }
                  return idx[element.id] !== true;
                }
                """));

        /* ================= 接口与端口 ================= */
        rules.add(buildRule("INT-001", "端口应定义类型", "模型", "Port",
                "type不能为空", Severity.WARNING,
                "端口未指定类型，无法确定端口传递的信息与接口",
                "为端口指定接口块或信息类型",
                """
                function isTarget(element) {
                  return ruleIsType(element, "Port");
                }
                function main(element) {
                  if (!isTarget(element)) { return true; }
                  var t = element.type;
                  if (t == null || ("" + t).trim() === "") { return false; }
                  return true;
                }
                """));
        rules.add(buildRule("INT-002", "端口应参与连接", "模型", "Port",
                "端口被Connector引用", Severity.INFO,
                "当前模型中未找到该端口的语义连接，请确认是否为预留或对外端口",
                "确认预留和外部接口用途；需要通信时补充连接",
                """
                function main(element, context) {
                  var mc = "" + (element.metaClass || "");
                  if (!ruleIsType(element, "Port")) { return true; }
                  return context.connectedPortIds[element.id] === true;
                }
                """));
        rules.add(buildRule("INT-003", "端口类型引用必须有效", "模型", "Port",
                "type引用的元素存在", Severity.ERROR,
                "端口指定的类型无法解析，请检查端口类型引用",
                "修正端口类型引用或补充接口定义",
                """
                function isTarget(element) {
                  return ruleIsType(element, "Port");
                }
                function main(element, context) {
                  if (!isTarget(element)) { return true; }
                  var t = element.type;
                  if (t == null || ("" + t).trim() === "") { return true; }
                  if (context.externalReferenceIds != null && context.externalReferenceIds[t] === true) { return true; }
                  var eIdx = context.elementsById;
                  if (eIdx == null) { return true; }
                  var list = eIdx[t];
                  if (list == null || list.length === 0) { return false; }
                  return true;
                }
                """));
        rules.add(buildRule("INT-004", "接口命名应遵循its前缀格式", "模型", "Interface|InterfaceBlock",
                "接口名称采用its<发送者>_its<接收者>格式", Severity.INFO,
                "接口命名不符合 its<发送者>_its<接收者> 格式",
                "按 its<发送者>_its<接收者> 重命名接口，例如 itsSender_itsReceiver",
                """
                function main(element) {
                  if (!(ruleIsType(element, "Interface") || ruleIsType(element, "InterfaceBlock"))) { return true; }
                  var name = "" + (element.name || "").trim();
                  if (name === "") { return true; }
                  if (!name.startsWith("its")) { return false; }
                  var parts = name.split("_its");
                  if (parts.length !== 2 || parts[0].length <= 3 || parts[1].length === 0) { return false; }
                  if (name.indexOf(" ") >= 0) { return false; }
                  return true;
                }
                """));
        rules.add(buildRule("INT-005", "端口应具有名称", "模型", "Port",
                "端口name去空白后非空", Severity.ERROR,
                "端口没有名称，连接端点和接口交互难以识别",
                "为端口补充能够区分交互用途的名称",
                """
                function isTarget(element) {
                  return ruleIsType(element, "Port");
                }
                function main(element) {
                  if (!isTarget(element)) { return true; }
                  var name = "" + (element.name || "").trim();
                  return name.length > 0;
                }
                """));

        /* ================= 3.2 模块定义图 BDD ================= */
        rules.add(buildRule("BDD-001", "BDD应包含模块要素", "模块定义图", "Block Definition Diagram",
                "图中存在Block或已知标准特化类型", Severity.ERROR,
                "模块定义图缺少模块（Block）要素，应包含数据和行为的实体",
                "在图中补充模块并按层级分解",
                """
                function main(element, context) {
                  var vs = context.viewsByDiagram[element.id] || [];
                  for (var i = 0; i < vs.length; i++) {
                    var es = context.elementsById[vs[i].modelElementId] || [];
                    for (var j = 0; j < es.length; j++) {
                      if (ruleIsType(es[j], "Block")) { return true; }
                    }
                  }
                  return false;
                }
                """));
        rules.add(buildRule("BDD-002", "BDD应包含连接关系", "模块定义图", "Block Definition Diagram",
                "图中存在关系视图", Severity.ERROR,
                "模块定义图缺少连接，应使用组合/关联等关系表示块和子块之间的关联",
                "在块之间补充组合或关联关系",
                """
                function main(element, context) {
                  if (element.viewIds == null) { return true; }
                  var vIdx = context.viewsByDiagram;
                  var rIdx = context.relationsById;
                  if (vIdx == null || rIdx == null) { return true; }
                  var vs = vIdx[element.id];
                  if (vs == null) { return false; }
                  for (var i = 0; i < vs.length; i++) {
                    var rl = rIdx[vs[i].modelElementId];
                    if (rl == null) { continue; }
                    for (var j = 0; j < rl.length; j++) {
                      var kind = "" + (rl[j].kind || rl[j].metaClass || "");
                      if (ruleIsType(rl[j], "Association") || ruleIsType(rl[j], "Generalization") || ruleIsType(rl[j], "Dependency")) { return true; }
                    }
                  }
                  return false;
                }
                """));
        rules.add(buildRule("BDD-003", "模块定义图中不应出现属性/操作/端口", "模块定义图", "Block Definition Diagram",
                "图中不含独立绘制的Property、Operation、Port、Part视图", Severity.WARNING,
                "模块定义图中画出了属性或端口，块的分解应采用组合关系表达，部件内部细节放到内部块图",
                "从模块定义图中移除属性/端口图形，改用组合关系表达分解",
                """
                function isForbidden(kind) {
                  var k = "" + (kind || "");
                  if (k === "Port") { return true; }
                  if (k === "Part") { return true; }
                  if (k === "Property" || k === "Operation") { return true; }
                  return false;
                }
                function main(element, context) {
                  if (element.viewIds == null) { return true; }
                  var vIdx = context.viewsByDiagram;
                  if (vIdx == null) { return true; }
                  var vs = vIdx[element.id];
                  if (vs == null) { return true; }
                  for (var i = 0; i < vs.length; i++) {
                    if (isForbidden(vs[i].kind) || ruleViewIsType(vs[i], context, "Property") || ruleViewIsType(vs[i], context, "Operation")) { return false; }
                  }
                  return true;
                }
                """));
        rules.add(buildRule("BDD-004", "BDD中Block图形不应互相嵌套", "模块定义图", "Block Definition Diagram",
                "同一BDD内两个不同Block外框不构成完整包含", Severity.WARNING,
                "BDD中一个Block图形包含另一个Block图形，请核对是否应改用组合关系",
                "在BDD中用组合关系表达分解，调整Block图形位置",
                """
                function rect(value) {
                  var s = "" + (value || ""); if (s.indexOf(";") >= 0) { return null; }
                  var p = s.split(","); if (p.length !== 4) { return null; }
                  var x = p[0]-0; var y = p[1]-0; var w = p[2]-0; var h = p[3]-0;
                  if (!((x-x) === 0) || !((y-y) === 0) || !((w-w) === 0) || !((h-h) === 0) || w <= 0 || h <= 0) { return null; }
                  return [x,y,w,h];
                }
                function main(element, context) {
                  var vs = context.graphicViewsByDiagram[element.id] || [];
                  for (var i = 0; i < vs.length; i++) {
                    if (!ruleViewIsType(vs[i], context, "Block")) { continue; }
                    var a = rect(vs[i].bounds); if (a === null) { continue; }
                    for (var j = 0; j < vs.length; j++) {
                      if (i === j || !ruleViewIsType(vs[j], context, "Block") || vs[i].modelElementId === vs[j].modelElementId) { continue; }
                      var b = rect(vs[j].bounds); if (b === null) { continue; }
                      if (b[0] >= a[0] && b[1] >= a[1] && b[0]+b[2] <= a[0]+a[2] && b[1]+b[3] <= a[1]+a[3]) { return false; }
                    }
                  }
                  return true;
                }
                """));
        rules.add(buildRule("BDD-005", "模块定义图命名规范", "模块定义图", "Block Definition Diagram",
                "名称采用BDD_<系统名>格式", Severity.INFO,
                "模块定义图命名不符合规范 BDD_<系统名>（如 BDD_AirplanePlatform）",
                "按 BDD_<系统名> 重命名图",
                """
                function main(element) {
                  var name = "" + (element.name || "").trim();
                  return name.startsWith("BDD_") && name.length > 4;
                }
                """));

        rules.add(buildRule("BDD-006", "空Block宜补充说明或内容", "模块定义图", "Class",
                "«Block»块具有属性或子元素", Severity.INFO,
                "该Block当前没有子元素，请确认是否为叶级、黑盒或占位定义",
                "确认建模阶段；按需要补充属性、操作或说明",
                """
                function main(element) {
                  if (!ruleIsType(element, "Block")) { return true; }
                  var kids = element.childrenIds || [];
                  return kids.length > 0;
                }
                """));
        rules.add(buildRule("BDD-007", "关联端应命名", "模块定义图", "Property",
                "关联端（角色）具有名称", Severity.WARNING,
                "关联端没有名称，读图时无法判断这个角色在关联中代表哪一部分",
                "为关联端补充角色名称",
                """
                function main(element) {
                  if (!ruleIsType(element, "Property")) { return true; }
                  var assoc = element.association;
                  if (assoc == null || ("" + assoc).trim() === "") { return true; }
                  var name = "" + (element.name || "").trim();
                  return name.length > 0;
                }
                """));

        /* ================= 3.3 内部块图 IBD ================= */
        rules.add(buildRule("IBD-001", "IBD应包含标准端口", "内部块图", "Internal Block Diagram",
                "图中存在Port", Severity.ERROR,
                "内部块图缺少标准端口要素，块应通过端口交换信息",
                "为部件补充带名称的交互端口",
                """
                function main(element, context) {
                  if (element.viewIds == null) { return true; }
                  var vIdx = context.viewsByDiagram;
                  var eIdx = context.elementsById;
                  if (vIdx == null || eIdx == null) { return true; }
                  var vs = vIdx[element.id];
                  if (vs == null) { return false; }
                  for (var i = 0; i < vs.length; i++) {
                    var el = eIdx[vs[i].modelElementId];
                    if (el == null) { continue; }
                    for (var j = 0; j < el.length; j++) {
                      var mc = "" + (el[j].metaClass || "");
                      if (ruleIsType(el[j], "Port")) { return true; }
                    }
                  }
                  return false;
                }
                """));
        rules.add(buildRule("IBD-002", "IBD应包含连接线", "内部块图", "Internal Block Diagram",
                "图中存在连接线视图", Severity.ERROR,
                "内部块图缺少连接线，信息流应经过接口和两个端口之间的连接",
                "在端口之间补充连接线",
                """
                function main(element, context) {
                  if (element.viewIds == null) { return true; }
                  var vIdx = context.viewsByDiagram;
                  var rIdx = context.relationsById;
                  if (vIdx == null || rIdx == null) { return true; }
                  var vs = vIdx[element.id];
                  if (vs == null) { return false; }
                  for (var i = 0; i < vs.length; i++) {
                    var rl = rIdx[vs[i].modelElementId];
                    if (rl == null) { continue; }
                    for (var j = 0; j < rl.length; j++) {
                      var kind = "" + (rl[j].kind || rl[j].metaClass || "");
                      if (ruleIsType(rl[j], "Connector")) { return true; }
                    }
                  }
                  return false;
                }
                """));
        rules.add(buildRule("IBD-003", "连接线应通过端口建立", "内部块图", "Connector",
                "连接线两端的角色（ConnectorEnd）都是Port，且该线画在内部块图上", Severity.WARNING,
                "连接线未通过端口连接，所有部件都应通过端口和定义好的接口进行通讯",
                "在部件之间建立端口后再连接",
                """
                function isPort(eIdx, id) {
                  var list = eIdx[id];
                  if (list == null) { return false; }
                  for (var i = 0; i < list.length; i++) {
                    var mc = "" + (list[i].metaClass || "");
                    if (ruleIsType(list[i], "Port")) { return true; }
                  }
                  return false;
                }
                function drawnDiagramType(context, a, b) {
                  var rels = context && context.relations ? context.relations : [];
                  var ds = context && context.diagrams ? context.diagrams : [];
                  for (var i = 0; i < rels.length; i++) {
                    var r = rels[i];
                    if (r.diagramLink !== true) { continue; }
                    if (!ruleIsType(r, "Connector")) { continue; }
                    var s = "" + (r.sourceId || "");
                    var t = "" + (r.targetId || "");
                    var same = (s === a && t === b) || (s === b && t === a);
                    if (!same) { continue; }
                    for (var j = 0; j < ds.length; j++) {
                      if (ds[j].id === r.ownerId) { return "" + (ds[j].type || ""); }
                    }
                    return "";
                  }
                  return "";
                }
                function main(element, context) {
                  var eIdx = context && context.elementsById ? context.elementsById : null;
                  if (eIdx == null) { return true; }
                  var kids = element.childrenIds || [];
                  var cnt = 0;
                  var end1 = null;
                  var end2 = null;
                  for (var i = 0; i < kids.length; i++) {
                    var ends = eIdx[kids[i]];
                    if (ends == null) { continue; }
                    for (var j = 0; j < ends.length; j++) {
                      var role = ends[j].role;
                      if (role == null) { continue; }
                      cnt = cnt + 1;
                      if (cnt === 1) { end1 = "" + role; }
                      if (cnt === 2) { end2 = "" + role; }
                    }
                  }
                  if (cnt < 2) {
                    if (element.sourceId != null) { end1 = "" + element.sourceId; }
                    if (element.targetId != null) { end2 = "" + element.targetId; }
                  }
                  if (end1 == null || end2 == null) { return true; }
                  if (eIdx[end1] == null || eIdx[end2] == null) { return true; }
                  if (context.ibdConnectorIds != null) {
                    if (context.ibdConnectorIds[element.id] !== true) { return true; }
                    return isPort(eIdx, end1) && isPort(eIdx, end2);
                  }
                  var where = drawnDiagramType(context, end1, end2);
                  if (where !== "" && where.indexOf("Internal Block Diagram") < 0) { return true; }
                  return isPort(eIdx, end1) && isPort(eIdx, end2);
                }
                """));
        rules.add(buildRule("IBD-004", "内部块图命名规范", "内部块图", "Internal Block Diagram",
                "名称采用IBD_<用例名>格式", Severity.INFO,
                "内部块图命名不符合规范 IBD_<用例名>（如 IBD_ucMissionPrepare）",
                "按 IBD_<用例名> 重命名图",
                """
                function main(element) {
                  var name = "" + (element.name || "").trim();
                  return name.startsWith("IBD_") && name.length > 4;
                }
                """));
        rules.add(buildRule("IBD-005", "IBD中的部件应指定类型", "内部块图", "Internal Block Diagram",
                "Part视图对应元素具有type", Severity.ERROR,
                "内部块图中的部件未指定类型（块），无法确定其内部结构与接口",
                "为部件指定对应的块类型",
                """
                function main(element, context) {
                  if (element.viewIds == null) { return true; }
                  var vIdx = context.viewsByDiagram;
                  var eIdx = context.elementsById;
                  if (vIdx == null || eIdx == null) { return true; }
                  var vs = vIdx[element.id];
                  if (vs == null) { return true; }
                  for (var i = 0; i < vs.length; i++) {
                    if (vs[i]._validationPart !== true) { continue; }
                    var list = eIdx[vs[i].modelElementId];
                    if (list == null || list.length === 0) { return false; }
                    var found = null;
                    for (var j = 0; j < list.length; j++) { found = list[j]; }
                    var t = found.type;
                    if (t == null || ("" + t).trim() === "") { return false; }
                  }
                  return true;
                }
                """));
        rules.add(buildRule("IBD-006", "端口命名规范", "内部块图", "Port",
                "名称采用p<部件名>格式", Severity.INFO,
                "端口名称应以 p 开头，命名规范为 p<部件名>",
                "按 p<部件名> 重命名端口",
                """
                function isTarget(element) {
                  return ruleIsType(element, "Port");
                }
                function main(element) {
                  if (!isTarget(element)) { return true; }
                  var name = "" + (element.name || "");
                  if (name === "") { return true; }

                  return name.length > 1 && name.charAt(0) === "p";
                }
                """));

        rules.add(buildRule("IBD-007", "部件命名应遵循its前缀", "内部块图", "Property",
                "IBD中的部件名采用its<块名>格式", Severity.INFO,
                "内部块图中的部件没有按 its<块名> 命名，与建模工具的默认命名约定不一致，部件归属不易辨认",
                "按 its<块名> 重命名部件",
                """
                function inIbd(element, context) { return context.ibdPartIds[element.id] === true; }
                function main(element, context) {
                  if (!ruleIsType(element, "Property")) { return true; }
                  if (!inIbd(element, context)) { return true; }
                  var name = "" + (element.name || "").trim();
                  return name.length > 3 && name.indexOf("its") === 0;
                }
                """));
        rules.add(buildRule("IBD-008", "部件类型应具备端口", "内部块图", "Property",
                "部件所指的块至少有一个端口", Severity.INFO,
                "部件类型及其可解析的父类型未找到端口，请确认外部继承或当前建模阶段",
                "核对继承端口与建模阶段，按需要完善类型接口",
                """
                function inIbd(element, context) { return context.ibdPartIds[element.id] === true; }
                function main(element, context) {
                  if (!ruleIsType(element, "Property")) { return true; }
                  var t = "" + (element.type || "");
                  if (t === "") { return true; }
                  if (!inIbd(element, context)) { return true; }
                  var eIdx = context.elementsById;
                  if (eIdx == null) { return true; }
                  return context.typesWithPort[t] === true;
                }
                """));
        rules.add(buildRule("IBD-009", "IBD应包含部件", "内部块图", "Internal Block Diagram",
                "图中存在Part视图", Severity.ERROR,
                "内部块图里没有任何部件（Part），白盒视图只有一个空框，没有表达块的内部组成",
                "把块的组成部件拖入内部块图",
                """
                function main(element, context) {
                  if (element.viewIds == null) { return true; }
                  var vIdx = context.viewsByDiagram;
                  if (vIdx == null) { return true; }
                  var vs = vIdx[element.id];
                  if (vs == null) { return false; }
                  for (var i = 0; i < vs.length; i++) {
                    if (vs[i]._validationPart === true) { return true; }
                  }
                  return false;
                }
                """));
        rules.add(buildRule("IBD-010", "部件应声明为组合属性", "内部块图", "Property",
                "IBD中的部件aggregation为composite", Severity.WARNING,
                "部件属性没有声明为组合（composite），在语义上只是普通关联端，表达不出整体与部分的归属",
                "把该部件属性的聚合方式改为 composite",
                """
                function inIbd(element, context) { return context.ibdPartIds[element.id] === true; }
                function main(element, context) {
                  if (!ruleIsType(element, "Property")) { return true; }
                  if (!inIbd(element, context)) { return true; }
                  return ("" + (element.aggregation || "")) === "composite";
                }
                """));

        /* ================= 3.4 用例图 ================= */
        rules.add(buildRule("USE-001", "用例图应包含用例", "用例图", "Use Case Diagram",
                "图中存在UseCase", Severity.ERROR,
                "用例图缺少用例要素",
                "在系统边界内补充用例，并保证用例完全覆盖系统功能",
                """
                function main(element, context) {
                  if (element.viewIds == null) { return true; }
                  var vIdx = context.viewsByDiagram;
                  var eIdx = context.elementsById;
                  if (vIdx == null || eIdx == null) { return true; }
                  var vs = vIdx[element.id];
                  if (vs == null) { return false; }
                  for (var i = 0; i < vs.length; i++) {
                    var el = eIdx[vs[i].modelElementId];
                    if (el == null) { continue; }
                    for (var j = 0; j < el.length; j++) {
                      var mc = "" + (el[j].metaClass || "");
                      if (ruleIsType(el[j], "UseCase")) { return true; }
                    }
                  }
                  return false;
                }
                """));
        rules.add(buildRule("USE-002", "用例图应包含参与者", "用例图", "Use Case Diagram",
                "图中存在Actor", Severity.ERROR,
                "用例图缺少参与者要素，参与者应在系统边界外与用例相连",
                "补充参与者并与用例建立关联",
                """
                function main(element, context) {
                  if (element.viewIds == null) { return true; }
                  var vIdx = context.viewsByDiagram;
                  var eIdx = context.elementsById;
                  if (vIdx == null || eIdx == null) { return true; }
                  var vs = vIdx[element.id];
                  if (vs == null) { return false; }
                  for (var i = 0; i < vs.length; i++) {
                    var el = eIdx[vs[i].modelElementId];
                    if (el == null) { continue; }
                    for (var j = 0; j < el.length; j++) {
                      var mc = "" + (el[j].metaClass || "");
                      if (ruleIsType(el[j], "Actor")) { return true; }
                    }
                  }
                  return false;
                }
                """));
        rules.add(buildRule("USE-003", "用例图应包含关联", "用例图", "Use Case Diagram",
                "图中存在关联关系视图", Severity.ERROR,
                "用例图缺少关联，关联用于连接参与者与用例，表示哪个参与者执行哪个用例",
                "补充参与者与用例之间的关联",
                """
                function main(element, context) {
                  if (element.viewIds == null) { return true; }
                  var vIdx = context.viewsByDiagram;
                  var rIdx = context.relationsById;
                  if (vIdx == null || rIdx == null) { return true; }
                  var vs = vIdx[element.id];
                  if (vs == null) { return false; }
                  for (var i = 0; i < vs.length; i++) {
                    var rl = rIdx[vs[i].modelElementId];
                    if (rl == null) { continue; }
                    for (var j = 0; j < rl.length; j++) {
                      var kind = "" + (rl[j].kind || rl[j].metaClass || "");
                      if (ruleIsType(rl[j], "Association")) { return true; }
                    }
                  }
                  return false;
                }
                """));
        rules.add(buildRule("USE-004", "每个用例应连接至少一个参与者", "用例图", "UseCase",
                "存在指向Actor的关系", Severity.WARNING,
                "用例未连接任何参与者，确保每个用例都要与至少一个参与者连接",
                "为该用例补充与参与者的关联",
                """
                function main(element, context) {
                  var rIdx = context.relationsByElement;
                  var eIdx = context.elementsById;
                  if (rIdx == null || eIdx == null) { return true; }
                  var rels = rIdx[element.id];
                  if (rels == null) { return false; }
                  for (var i = 0; i < rels.length; i++) {
                    var kind = "" + (rels[i].kind || rels[i].metaClass || "");
                    if (!ruleIsType(rels[i], "Association")) { continue; }
                    var otherId = null;
                    if (rels[i].sourceId === element.id) { otherId = rels[i].targetId; }
                    if (rels[i].targetId === element.id) { otherId = rels[i].sourceId; }
                    if (otherId == null) { continue; }
                    var list = eIdx[otherId];
                    if (list == null) { continue; }
                    for (var j = 0; j < list.length; j++) {
                      var mc = "" + (list[j].metaClass || "");
                      if (ruleIsType(list[j], "Actor")) { return true; }
                    }
                  }
                  return false;
                }
                """));
        rules.add(buildRule("USE-005", "每个参与者应连接至少一个用例", "用例图", "Actor",
                "存在指向UseCase的关系", Severity.WARNING,
                "参与者未连接任何用例，确保每个参与者至少与一个用例连接",
                "为该参与者补充与用例的关联",
                """
                function main(element, context) {
                  var rIdx = context.relationsByElement;
                  var eIdx = context.elementsById;
                  if (rIdx == null || eIdx == null) { return true; }
                  var rels = rIdx[element.id];
                  if (rels == null) { return false; }
                  for (var i = 0; i < rels.length; i++) {
                    var kind = "" + (rels[i].kind || rels[i].metaClass || "");
                    if (!ruleIsType(rels[i], "Association")) { continue; }
                    var otherId = null;
                    if (rels[i].sourceId === element.id) { otherId = rels[i].targetId; }
                    if (rels[i].targetId === element.id) { otherId = rels[i].sourceId; }
                    if (otherId == null) { continue; }
                    var list = eIdx[otherId];
                    if (list == null) { continue; }
                    for (var j = 0; j < list.length; j++) {
                      var mc = "" + (list[j].metaClass || "");
                      if (ruleIsType(list[j], "UseCase")) { return true; }
                    }
                  }
                  return false;
                }
                """));

        rules.add(buildRule("USE-006", "用例应具有名称", "用例图", "UseCase",
                "用例name不能为空", Severity.ERROR,
                "用例没有名称，读图时无法判断它描述的是哪项系统功能",
                "为用例补充动词短语形式的名称",
                """
                function main(element) {
                  if (!ruleIsType(element, "UseCase")) { return true; }
                  var name = "" + (element.name || "").trim();
                  return name.length > 0;
                }
                """));

        /* ================= 3.5 活动图 ================= */
        rules.add(buildRule("ACT-001", "活动图应包含操作", "活动图", "Activity Diagram",
                "图中存在Action", Severity.ERROR,
                "活动图缺少操作（Action）要素，操作表示系统中的一个功能实现",
                "在图中补充操作",
                """
                function main(element, context) {
                  if (element.viewIds == null) { return true; }
                  var vIdx = context.viewsByDiagram;
                  var eIdx = context.elementsById;
                  if (vIdx == null || eIdx == null) { return true; }
                  var vs = vIdx[element.id];
                  if (vs == null) { return false; }
                  for (var i = 0; i < vs.length; i++) {
                    var el = eIdx[vs[i].modelElementId];
                    if (el == null) { continue; }
                    for (var j = 0; j < el.length; j++) {
                      var mc = "" + (el[j].metaClass || "");
                      if (ruleIsType(el[j], "Action")) { return true; }
                    }
                  }
                  return false;
                }
                """));
        rules.add(buildRule("ACT-002", "活动图应包含控制流", "活动图", "Activity Diagram",
                "图中存在ControlFlow", Severity.ERROR,
                "活动图缺少控制流，操作之间应通过控制流连接",
                "在操作之间补充控制流",
                """
                function main(element, context) {
                  if (element.viewIds == null) { return true; }
                  var vIdx = context.viewsByDiagram;
                  var rIdx = context.relationsById;
                  if (vIdx == null || rIdx == null) { return true; }
                  var vs = vIdx[element.id];
                  if (vs == null) { return false; }
                  for (var i = 0; i < vs.length; i++) {
                    var rl = rIdx[vs[i].modelElementId];
                    if (rl == null) { continue; }
                    for (var j = 0; j < rl.length; j++) {
                      var kind = "" + (rl[j].kind || rl[j].metaClass || "");
                      if (ruleIsType(rl[j], "ControlFlow")) { return true; }
                    }
                  }
                  return false;
                }
                """));
        rules.add(buildRule("ACT-003", "活动图应包含初始流", "活动图", "Activity Diagram",
                "图中存在InitialNode或明确kind=initial的伪状态", Severity.WARNING,
                "活动图缺少初始流（初始节点），活动图应自上而下放置，默认初始流在上方",
                "在活动图顶部补充初始节点与初始流",
                """
                function main(element, context) {
                  var vs = context.viewsByDiagram[element.id] || [];
                  for (var i = 0; i < vs.length; i++) {
                    if (ruleIsType(vs[i], "InitialNode")) { return true; }
                    var es = context.elementsById[vs[i].modelElementId] || [];
                    for (var j = 0; j < es.length; j++) {
                      if (ruleIsType(es[j], "InitialNode") || (ruleIsType(es[j], "Pseudostate") && es[j].kind === "initial")) { return true; }
                    }
                  }
                  return false;
                }
                """));
        rules.add(buildRule("ACT-004", "活动图应包含活动终点", "活动图", "Activity Diagram",
                "图中存在活动终点节点", Severity.WARNING,
                "活动图缺少活动终点（终止流），活动图应自上而下放置，终止流在底部",
                "在活动图底部补充活动终点",
                """
                function main(element, context) {
                  if (element.viewIds == null) { return true; }
                  var vIdx = context.viewsByDiagram;
                  var eIdx = context.elementsById;
                  if (vIdx == null || eIdx == null) { return true; }
                  var vs = vIdx[element.id];
                  if (vs == null) { return false; }
                  for (var i = 0; i < vs.length; i++) {
                    var vk = "" + (vs[i].kind || "");
                    if (ruleIsType(vs[i], "ActivityFinalNode")) { return true; }
                    var el = eIdx[vs[i].modelElementId];
                    if (el == null) { continue; }
                    for (var j = 0; j < el.length; j++) {
                      var mc = "" + (el[j].metaClass || "");
                      if (ruleIsType(el[j], "ActivityFinalNode")) { return true; }
                      var kd = "" + (el[j].kind || "");

                    }
                  }
                  return false;
                }
                """));
        rules.add(buildRule("ACT-005", "操作应只有一个出口控制流", "活动图", "Action",
                "动作的出口控制流不超过1条", Severity.WARNING,
                "该动作有多条出口控制流，但并没有经过决策节点，分支条件无从表达，执行路径不确定",
                "条件分支经过决策节点，并行分支经过分支节点，让动作只保留一条出口控制流",
                """
                function main(element, context) {
                  var rels = context.relationsByElement[element.id] || [];
                  var out = 0;
                  for (var i = 0; i < rels.length; i++) {
                    var r = rels[i];
                    if (r.diagramLink === true) { continue; }
                    var k = "" + (r.kind || r.metaClass || "");
                    if (!ruleIsType(r, "ControlFlow")) { continue; }
                    if (r.sourceId === element.id) { out++; }
                  }
                  return out <= 1;
                }
                """));
        rules.add(buildRule("ACT-006", "操作应具有名称", "活动图", "Action",
                "动作name不能为空；调用行为动作改看被调用活动是否有名字", Severity.WARNING,
                "动作没有名称，图上只是一个空框，读者看不出这一步到底做了什么",
                "为动作补充动词短语形式的名称",
                """
                function main(element, context) {
                  var name = "" + (element.name || "").trim();
                  if (name.length > 0) { return true; }
                  var b = element.behavior;
                  if (b == null) { return false; }
                  var eIdx = context && context.elementsById ? context.elementsById : null;
                  if (eIdx == null) { return true; }
                  var list = eIdx["" + b];
                  if (list == null) { return false; }
                  for (var i = 0; i < list.length; i++) {
                    var n = "" + (list[i].name || "").trim();
                    if (n.length > 0) { return true; }
                  }
                  return false;
                }
                """));
        rules.add(buildRule("ACT-007", "动作应连接控制流", "活动图", "Action",
                "动作至少参与一条控制流", Severity.WARNING,
                "当前未找到与动作相连的控制流，请核对对象流或隐式启动方式",
                "核对动作的对象流和控制流，按需接入流程",
                """
                function main(element, context) {
                  var rels = context.relationsByElement[element.id] || [];
                  for (var i = 0; i < rels.length; i++) {
                    var r = rels[i];
                    if (r.diagramLink === true) { continue; }
                    var k = "" + (r.kind || r.metaClass || "");
                    if (!ruleIsType(r, "ControlFlow")) { continue; }
                    if (r.sourceId === element.id || r.targetId === element.id) { return true; }
                  }
                  return false;
                }
                """));

        /* ================= 3.6 顺序图 ================= */
        rules.add(buildRule("SEQ-001", "顺序图应包含生命线", "顺序图", "Sequence Diagram",
                "图中存在Lifeline", Severity.ERROR,
                "顺序图缺少生命线要素，顺序图应由参与者和块的垂直生命线构成",
                "补充参与者与块的生命线",
                """
                function main(element, context) {
                  if (element.viewIds == null) { return true; }
                  var vIdx = context.viewsByDiagram;
                  var eIdx = context.elementsById;
                  if (vIdx == null || eIdx == null) { return true; }
                  var vs = vIdx[element.id];
                  if (vs == null) { return false; }
                  for (var i = 0; i < vs.length; i++) {
                    var el = eIdx[vs[i].modelElementId];
                    if (el == null) { continue; }
                    for (var j = 0; j < el.length; j++) {
                      var mc = "" + (el[j].metaClass || "");
                      if (ruleIsType(el[j], "Lifeline")) { return true; }
                    }
                  }
                  return false;
                }
                """));
        rules.add(buildRule("SEQ-002", "顺序图应包含消息", "顺序图", "Sequence Diagram",
                "图中存在Message", Severity.ERROR,
                "顺序图缺少消息要素，生命线上应是一段时间内消息的相互传递",
                "在生命线之间补充消息",
                """
                function main(element, context) {
                  if (element.viewIds == null) { return true; }
                  var vIdx = context.viewsByDiagram;
                  var rIdx = context.relationsById;
                  if (vIdx == null || rIdx == null) { return true; }
                  var vs = vIdx[element.id];
                  if (vs == null) { return false; }
                  for (var i = 0; i < vs.length; i++) {
                    var rl = rIdx[vs[i].modelElementId];
                    if (rl == null) { continue; }
                    for (var j = 0; j < rl.length; j++) {
                      var kind = "" + (rl[j].kind || rl[j].metaClass || "");
                      if (ruleIsType(rl[j], "Message")) { return true; }
                    }
                  }
                  return false;
                }
                """));
        rules.add(buildRule("SEQ-003", "消息命名规范", "顺序图", "Message",
                "名称以req/ret/ev为前缀并包含服务名称", Severity.INFO,
                "消息命名不符合规范：请求服务用 req、应答用 ret、变化通知用 ev 前缀",
                "按 req/ret/ev 前缀重命名消息",
                """
                function main(element) {
                  var name = "" + (element.name || "");
                  if (name === "") { return true; }
                  if ((name.startsWith("req") || name.startsWith("ret")) && name.length > 3) { return true; }
                  if (name.startsWith("ev") && name.length > 2) { return true; }
                  return false;
                }
                """));

        rules.add(buildRule("REQ-001", "需求图应包含需求要素", "需求图", "Requirement Diagram",
                "图中存在Requirement元素", Severity.ERROR,
                "需求图缺少需求（Requirement）要素，无法表达需求及其追踪关系",
                "在需求图中补充需求要素，并建立满足、验证或派生等追踪关系",
                """
                function main(element, context) {
                  if (element.viewIds == null) { return true; }
                  var vIdx = context.graphicViewsByDiagram;
                  var eIdx = context.elementsById;
                  if (vIdx == null || eIdx == null) { return true; }
                  var vs = vIdx[element.id];
                  if (vs == null) { return false; }
                  for (var i = 0; i < vs.length; i++) {
                    var list = eIdx[vs[i].modelElementId];
                    if (list == null) { continue; }
                    for (var j = 0; j < list.length; j++) {
                      if (ruleIsType(list[j], "Requirement")) { return true; }
                    }
                  }
                  return false;
                }
                """));

        rules.add(buildRule("SEQ-005", "消息应具有发送和接收端点", "顺序图", "Message",
                "消息具有发送方与接收方", Severity.ERROR,
                "消息缺少发送方或接收方，这条消息在时序上落不到任何生命线上",
                "把消息的发送端与接收端分别绑定到生命线",
                """
                function main(element) {
                  var s = "" + (element.sourceId || "").trim();
                  var t = "" + (element.targetId || "").trim();
                  if (s === "" || t === "") { return false; }
                  return true;
                }
                """));
        rules.add(buildRule("SEQ-006", "顺序图消息线应水平", "顺序图", "Sequence Diagram",
                "非反身消息视图的各线段纵坐标差不超过0.5px", Severity.INFO,
                "非反身消息线存在倾斜或折弯，请核对水平绘制要求",
                "把消息线调整为水平",
                """
                function numOf(v) {
                  var n = ("" + v).trim() - 0;
                  if (!((n - n) === 0)) { return null; }
                  return n;
                }
                function main(element, context) {
                  if (element.viewIds == null) { return true; }
                  var vIdx = context.graphicViewsByDiagram;
                  if (vIdx == null) { return true; }
                  var vs = vIdx[element.id];
                  if (vs == null) { return true; }
                  for (var i = 0; i < vs.length; i++) {
                    var rs = context.relationsById[vs[i].modelElementId] || [];
                    var message = false; var self = false;
                    for (var k = 0; k < rs.length; k++) {
                      if (ruleIsType(rs[k], "Message")) {
                        message = true;
                        if (rs[k].sourceId != null && rs[k].sourceId === rs[k].targetId) { self = true; }
                      }
                    }
                    if (!message || self) { continue; }
                    var s = "" + (vs[i].bounds || "");
                    if (s.indexOf(";") < 0) { continue; }
                    var segs = s.split(";");
                    var py = null;
                    for (var j = 0; j < segs.length; j++) {
                      var t = segs[j].trim();
                      if (t.length === 0) { continue; }
                      var p = t.split(",");
                      if (p.length !== 2) { continue; }
                      var y = numOf(p[1]);
                      if (y === null) { continue; }
                      if (py !== null) {
                        var dy = y - py;
                        if (dy < 0) { dy = -dy; }
                        if (dy > 0.5) { return false; }
                      }
                      py = y;
                    }
                  }
                  return true;
                }
                """));

        /* ================= 3.7 状态机图 ================= */
        rules.add(buildRule("STM-001", "状态机图应包含状态", "状态机图", "State Machine",
                "图中存在State", Severity.ERROR,
                "状态机图缺少状态要素",
                "在图中补充状态",
                """
                function main(element, context) {
                  if (element.viewIds == null) { return true; }
                  var vIdx = context.viewsByDiagram;
                  var eIdx = context.elementsById;
                  if (vIdx == null || eIdx == null) { return true; }
                  var vs = vIdx[element.id];
                  if (vs == null) { return false; }
                  for (var i = 0; i < vs.length; i++) {
                    var el = eIdx[vs[i].modelElementId];
                    if (el == null) { continue; }
                    for (var j = 0; j < el.length; j++) {
                      var mc = "" + (el[j].metaClass || "");
                      if (ruleIsType(el[j], "State")) { return true; }
                    }
                  }
                  return false;
                }
                """));
        rules.add(buildRule("STM-002", "状态机图应包含过渡", "状态机图", "State Machine",
                "图中存在Transition", Severity.ERROR,
                "状态机图缺少过渡（Transition），事件通过过渡触发状态的变化",
                "在状态之间补充过渡",
                """
                function main(element, context) {
                  if (element.viewIds == null) { return true; }
                  var vIdx = context.viewsByDiagram;
                  var rIdx = context.relationsById;
                  if (vIdx == null || rIdx == null) { return true; }
                  var vs = vIdx[element.id];
                  if (vs == null) { return false; }
                  for (var i = 0; i < vs.length; i++) {
                    var rl = rIdx[vs[i].modelElementId];
                    if (rl == null) { continue; }
                    for (var j = 0; j < rl.length; j++) {
                      var kind = "" + (rl[j].kind || rl[j].metaClass || "");
                      if (ruleIsType(rl[j], "Transition")) { return true; }
                    }
                  }
                  return false;
                }
                """));
        rules.add(buildRule("STM-003", "状态机图应具有初始入口", "状态机图", "State Machine",
                "图中存在initial伪状态（kind缺省按initial处理）", Severity.WARNING,
                "状态机图未找到明确的初始入口，请核对初始伪状态",
                "补充初始伪状态；默认转换的连接由入口连接规则检查",
                """
                function main(element, context) {
                  var vs = context.viewsByDiagram[element.id] || [];
                  for (var i = 0; i < vs.length; i++) {
                    var es = context.elementsById[vs[i].modelElementId] || [];
                    for (var j = 0; j < es.length; j++) {
                      var mc = "" + (es[j].metaClass || ""); var kind = "" + (es[j].kind || "");
                      if ((ruleIsType(es[j], "Pseudostate")) && (kind === "" || kind === "initial")) { return true; }
                    }
                    if (ruleIsType(vs[i], "InitialNode")) { return true; }
                  }
                  return false;
                }
                """));
        rules.add(buildRule("STM-004", "状态应至少有进入和出口过渡", "状态机图", "State",
                "进入过渡>=1且出口过渡>=1", Severity.WARNING,
                "普通状态缺少进入或离开过渡，请确认可达路径、复合状态出口及建模阶段",
                "为状态补充进入/出口过渡",
                """
                function isTarget(element) {
                  var mc = "" + (element.metaClass || "");
                  return ruleIsType(element, "State");
                }
                function main(element, context) {
                  if (!isTarget(element)) { return true; }
                  var mc = "" + (element.metaClass || "");
                  if (ruleIsType(element, "FinalState")) { return true; }
                  if (element.kind === "initial" || element.kind === "final" || element.kind === "terminate") { return true; }
                  if (element.viewIds != null) { return true; }
                  var rIdx = context.relationsByElement;
                  if (rIdx == null) { return true; }
                  var rels = rIdx[element.id];
                  if (rels == null) { return false; }
                  var inCount = 0;
                  var outCount = 0;
                  for (var i = 0; i < rels.length; i++) {
                    if (rels[i].diagramLink === true) { continue; }
                    var kind = "" + (rels[i].kind || rels[i].metaClass || "");
                    if (!ruleIsType(rels[i], "Transition")) { continue; }
                    if (rels[i].targetId === element.id) { inCount++; }
                    if (rels[i].sourceId === element.id) { outCount++; }
                  }
                  return inCount > 0 && outCount > 0;
                }
                """));

        rules.add(buildRule("STM-005", "状态应具有名称", "状态机图", "State",
                "状态name不能为空", Severity.ERROR,
                "状态没有名称，无法判断它表示系统的哪种情形",
                "为状态补充名称，或改用初始/终止伪状态",
                """
                function main(element) {
                  var mc = "" + (element.metaClass || "");
                  if (!ruleIsType(element, "State") || ruleIsType(element, "FinalState")) { return true; }
                  return ("" + (element.name || "")).trim().length > 0;
                }
                """));
        rules.add(buildRule("STM-006", "状态应属于本图的状态机", "状态机图", "State Machine Diagram",
                "图中状态所属状态机与本图一致", Severity.WARNING,
                "图中有状态不属于本图描述的状态机，跨状态机复用状态会让两张图互相干扰，改动一处影响另一处",
                "把外来状态从图中移除，或为本图补充属于该状态机自身的状态",
                """
                function main(element, context) {
                  if (element.viewIds == null) { return true; }
                  var vIdx = context.viewsByDiagram;
                  var eIdx = context.elementsById;
                  if (vIdx == null || eIdx == null) { return true; }
                  var owner = "" + (element.ownerId || "");
                  if (owner === "") { return true; }
                  var owners = eIdx[owner];
                  if (owners == null || owners.length === 0 || !ruleIsType(owners[0], "StateMachine")) { return true; }
                  var vs = vIdx[element.id];
                  if (vs == null) { return true; }
                  for (var i = 0; i < vs.length; i++) {
                    if (!ruleViewIsType(vs[i], context, "State")) { continue; }
                    var list = eIdx[vs[i].modelElementId];
                    if (list == null) { continue; }
                    for (var j = 0; j < list.length; j++) {
                      var id = "" + (list[j].ownerId || ""); var seen = "|";
                      var sm = "";
                      for (var k = 0; k < context.elements.length; k++) {
                        if (id === "" || seen.indexOf("|" + id + "|") >= 0) { break; }
                        seen = seen + id + "|";
                        var parents = eIdx[id]; if (parents == null || parents.length === 0) { break; }
                        if (ruleIsType(parents[0], "StateMachine")) { sm = id; break; }
                        id = "" + (parents[0].ownerId || "");
                      }
                      if (sm !== "" && sm !== owner) { return false; }
                    }
                  }
                  return true;
                }
                """));
        rules.add(buildRule("STM-007", "状态机图名应与状态机一致", "状态机图", "State Machine Diagram",
                "图名与所属状态机元素同名", Severity.INFO,
                "状态机图名与所属状态机不同，请确认是否为局部视图的有意命名",
                "核对命名意图，按需要使图名与状态机名称一致",
                """
                function main(element, context) {
                  if (element.viewIds == null) { return true; }
                  var eIdx = context.elementsById;
                  if (eIdx == null) { return true; }
                  var owner = eIdx[element.ownerId];
                  if (owner == null || owner.length === 0) { return true; }
                  var mc = "" + (owner[0].metaClass || "");
                  if (!ruleIsType(owner[0], "StateMachine")) { return true; }
                  var a = "" + (element.name || "").trim();
                  var b = "" + (owner[0].name || "").trim();
                  if (a === "" || b === "") { return true; }
                  return a === b;
                }
                """));

        /* ================= 参数图、包图 ================= */
        rules.add(buildRule("PAR-001", "参数图应包含绑定连接", "参数图", "Parametric Diagram",
                "本图存在BindingConnector元类或构造型的关系视图", Severity.ERROR,
                "参数图未找到绑定连接视图，无法查看参数之间的等值约束",
                "补充或显示BindingConnector，核对其端点引用",
                """
                function isBinding(relation) { return ruleIsType(relation, "BindingConnector"); }
                function isValidBinding(relation, eIdx) {
                  if (!isBinding(relation)) { return false; }
                  return true;
                }
                function main(element, context) {
                  if (element.viewIds == null) { return true; }
                  var vIdx = context.graphicViewsByDiagram;
                  var rIdx = context.relationsById;
                  var eIdx = context.elementsById;
                  if (vIdx == null || rIdx == null || eIdx == null) { return true; }
                  var vs = vIdx[element.id];
                  if (vs == null) { return false; }
                  for (var i = 0; i < vs.length; i++) {
                    var list = rIdx[vs[i].modelElementId];
                    if (list == null) { continue; }
                    for (var j = 0; j < list.length; j++) {
                      if (isValidBinding(list[j], eIdx)) { return true; }
                    }
                  }
                  return false;
                }
                """));
        rules.add(buildRule("PKG-001", "包图应包含包元素", "包图", "Package Diagram",
                "图中存在包元素", Severity.ERROR,
                "包图缺少包（Package）元素，包图用于表达模型的包结构与层级组织，没有包元素的包图没有实际内容",
                "在包图中补充包元素",
                """
                function main(element, context) {
                  if (element.viewIds == null) { return true; }
                  var vIdx = context.graphicViewsByDiagram;
                  var eIdx = context.elementsById;
                  if (vIdx == null || eIdx == null) { return true; }
                  var vs = vIdx[element.id];
                  if (vs == null) { return false; }
                  for (var i = 0; i < vs.length; i++) {
                    var el = eIdx[vs[i].modelElementId];
                    if (el == null) { continue; }
                    for (var j = 0; j < el.length; j++) {
                      var mc = "" + (el[j].metaClass || "");
                      if (ruleIsType(el[j], "Package")) { return true; }
                    }
                  }
                  return false;
                }
                """));

        rules.add(buildRule("PKG-002", "用例图应包含系统边界框", "用例图", "Use Case Diagram",
                "图中存在系统边界框视图", Severity.ERROR,
                "用例图缺少系统边界框，无法明确系统与外部参与者的边界",
                "补充系统边界框，将用例置于边界内、参与者置于边界外",
                """
                function main(element, context) {
                  if (element.viewIds == null) { return true; }
                  var vIdx = context.viewsByDiagram;
                  if (vIdx == null) { return true; }
                  var vs = vIdx[element.id];
                  if (vs == null) { return false; }
                  for (var i = 0; i < vs.length; i++) {
                    var kind = "" + (vs[i].kind || "");
                    if (kind.indexOf("SystemBoundary") >= 0 || kind.indexOf("Subject") >= 0
                        || kind.indexOf("Boundary") >= 0) { return true; }
                  }
                  return false;
                }
                """));
        rules.add(buildRule("PKG-003", "包应包含内容", "包图", "Package",
                "包内有子元素或挂有图", Severity.INFO,
                "这个包既没有子元素也没有挂任何图，是一条空目录，会让模型树的层级看起来比实际更复杂",
                "向包内补入实际内容，或删除空包",
                """
                function main(element, context) {
                  var mc = "" + (element.metaClass || "");
                  if (!ruleIsType(element, "Package")) { return true; }
                  if (ruleIsType(element, "PackageImport")) { return true; }
                  var kids = element.childrenIds || [];
                  if (kids.length > 0) { return true; }
                  var dias = context.diagrams || [];
                  for (var i = 0; i < dias.length; i++) {
                    if (dias[i].ownerId === element.id) { return true; }
                  }
                  return false;
                }
                """));

        // 在原70条基础上追加，不复用已有编号。
        rules.add(buildRule("USE-007", "用例图中的用例应位于系统边界内", "用例图", "Use Case Diagram",
                "存在可解析边界时，用例外框完全包含于至少一个系统边界内", Severity.WARNING,
                "有用例图形未完全位于任何系统边界内",
                "将用例移入对应的系统边界内，核对边界与坐标",
                """
                function rect(value) {
                  var s = "" + (value || ""); if (s.indexOf(";") >= 0) { return null; }
                  var p = s.split(","); if (p.length !== 4) { return null; }
                  var x = p[0]-0; var y = p[1]-0; var w = p[2]-0; var h = p[3]-0;
                  if (!((x-x) === 0) || !((y-y) === 0) || !((w-w) === 0) || !((h-h) === 0) || w <= 0 || h <= 0) { return null; }
                  return [x,y,w,h];
                }
                function boundary(k) { return k.indexOf("SystemBoundary") >= 0 || k === "Subject" || k === "Boundary"; }
                function main(element, context) {
                  var vs = context.viewsByDiagram[element.id] || []; var has = false;
                  for (var i = 0; i < vs.length; i++) { if (boundary("" + (vs[i].kind || "")) && rect(vs[i].bounds) !== null) { has = true; } }
                  if (!has) { return true; }
                  for (var i = 0; i < vs.length; i++) {
                    var es = context.elementsById[vs[i].modelElementId] || []; var target = false;
                    for (var k = 0; k < es.length; k++) { if (ruleIsType(es[k], "UseCase")) { target = true; } }
                    if (!target) { continue; } var a = rect(vs[i].bounds); if (a === null) { continue; }
                    var inside = false;
                    for (var j = 0; j < vs.length; j++) {
                      if (!boundary("" + (vs[j].kind || ""))) { continue; } var b = rect(vs[j].bounds); if (b === null) { continue; }
                      if (a[0] >= b[0]-2 && a[1] >= b[1]-2 && a[0]+a[2] <= b[0]+b[2]+2 && a[1]+a[3] <= b[1]+b[3]+2) { inside = true; }
                    }
                    if (!inside) { return false; }
                  }
                  return true;
                }
                """));
        rules.add(buildRule("USE-008", "用例图中的参与者应位于系统边界外", "用例图", "Use Case Diagram",
                "存在可解析边界时，参与者外框不与任何系统边界内部相交", Severity.WARNING,
                "有参与者图形进入系统边界内部",
                "将外部参与者移至系统边界外，核对边界与坐标",
                """
                function rect(value) {
                  var s = "" + (value || ""); if (s.indexOf(";") >= 0) { return null; }
                  var p = s.split(","); if (p.length !== 4) { return null; }
                  var x = p[0]-0; var y = p[1]-0; var w = p[2]-0; var h = p[3]-0;
                  if (!((x-x) === 0) || !((y-y) === 0) || !((w-w) === 0) || !((h-h) === 0) || w <= 0 || h <= 0) { return null; }
                  return [x,y,w,h];
                }
                function boundary(k) { return k.indexOf("SystemBoundary") >= 0 || k === "Subject" || k === "Boundary"; }
                function main(element, context) {
                  var vs = context.viewsByDiagram[element.id] || []; var has = false;
                  for (var i = 0; i < vs.length; i++) { if (boundary("" + (vs[i].kind || "")) && rect(vs[i].bounds) !== null) { has = true; } }
                  if (!has) { return true; }
                  for (var i = 0; i < vs.length; i++) {
                    var es = context.elementsById[vs[i].modelElementId] || []; var target = false;
                    for (var k = 0; k < es.length; k++) { if (ruleIsType(es[k], "Actor")) { target = true; } }
                    if (!target) { continue; } var a = rect(vs[i].bounds); if (a === null) { continue; }
                    var inside = false;
                    for (var j = 0; j < vs.length; j++) {
                      if (!boundary("" + (vs[j].kind || ""))) { continue; } var b = rect(vs[j].bounds); if (b === null) { continue; }
                      if (a[0]+a[2] > b[0]+2 && a[0] < b[0]+b[2]-2 && a[1]+a[3] > b[1]+2 && a[1] < b[1]+b[3]-2) { return false; }
                    }

                  }
                  return true;
                }
                """));
        rules.add(buildRule("ACT-008", "活动初始节点应无入口且具有出口", "活动图", "Activity Diagram",
                "InitialNode无进入ControlFlow且至少一条离开ControlFlow", Severity.WARNING,
                "活动初始节点有进入控制流，或缺少离开控制流",
                "删除进入初始节点的控制流，并连接后续动作",
                """
                function main(element, context) {
                  var vs = context.viewsByDiagram[element.id] || [];
                  for (var i = 0; i < vs.length; i++) {
                    var es = context.elementsById[vs[i].modelElementId] || [];
                    for (var j = 0; j < es.length; j++) {
                      var mc = "" + (es[j].metaClass || ""); var kd = "" + (es[j].kind || "");
                      if (!(ruleIsType(es[j], "InitialNode"))) { continue; }
                      var rs = context.relationsByElement[es[j].id] || []; var incoming = 0; var outgoing = 0;
                      for (var k = 0; k < rs.length; k++) {
                        if (rs[k].diagramLink === true || !ruleIsType(rs[k], "ControlFlow")) { continue; }
                        if (rs[k].sourceId === es[j].id) { outgoing += 1; }
                        if (rs[k].targetId === es[j].id) { incoming += 1; }
                      }
                      if (!(incoming === 0 && outgoing >= 1)) { return false; }
                    }
                  }
                  return true;
                }
                """));
        rules.add(buildRule("ACT-009", "活动终点与流终点不应有出口", "活动图", "Activity Diagram",
                "ActivityFinalNode和FlowFinalNode无离开ControlFlow", Severity.WARNING,
                "活动终点或流终点仍有离开控制流",
                "删除终点之后的控制流，或改用普通流程节点",
                """
                function main(element, context) {
                  var vs = context.viewsByDiagram[element.id] || [];
                  for (var i = 0; i < vs.length; i++) {
                    var es = context.elementsById[vs[i].modelElementId] || [];
                    for (var j = 0; j < es.length; j++) {
                      var mc = "" + (es[j].metaClass || ""); var kd = "" + (es[j].kind || "");
                      if (!(ruleIsType(es[j], "ActivityFinalNode") || ruleIsType(es[j], "FlowFinalNode"))) { continue; }
                      var rs = context.relationsByElement[es[j].id] || []; var incoming = 0; var outgoing = 0;
                      for (var k = 0; k < rs.length; k++) {
                        if (rs[k].diagramLink === true || !ruleIsType(rs[k], "ControlFlow")) { continue; }
                        if (rs[k].sourceId === es[j].id) { outgoing += 1; }
                        if (rs[k].targetId === es[j].id) { incoming += 1; }
                      }
                      if (!(outgoing === 0)) { return false; }
                    }
                  }
                  return true;
                }
                """));
        rules.add(buildRule("ACT-010", "调用行为动作应引用有效活动", "活动图", "CallBehaviorAction",
                "behavior指向本地Activity或已登记外部引用", Severity.ERROR,
                "调用行为动作缺少behavior，或引用未解析为活动",
                "为调用行为动作指定有效Activity，核对外部引用登记",
                """
                function main(element, context) {
                  var mc = "" + (element.metaClass || ""); if (!ruleIsType(element, "CallBehaviorAction")) { return true; }
                  var id = "" + (element.behavior || "").trim(); if (id === "") { return false; }
                  if (context.externalReferenceIds[id] === true) { return true; }
                  var es = context.elementsById[id] || [];
                  for (var i = 0; i < es.length; i++) { if (ruleIsType(es[i], "Activity")) { return true; } }
                  return false;
                }
                """));
        rules.add(buildRule("ACT-011", "控制流不应设置触发事件", "活动图", "ControlFlow",
                "已导出的trigger属性为空；guard不作为触发事件", Severity.WARNING,
                "控制流设置了trigger事件属性",
                "移除控制流触发事件；需要事件等待时使用相应事件动作",
                """
                function main(element) {
                  if (!ruleIsType(element, "ControlFlow")) { return true; }
                  return ("" + (element.trigger || "")).trim() === "";
                }
                """));
        rules.add(buildRule("ACT-012", "活动图起止节点宜按上下方向布置", "活动图", "Activity Diagram",
                "初始节点中心不低于动作中心范围，活动终点中心不高于动作中心范围", Severity.INFO,
                "活动图初始节点偏低，或活动终点偏高",
                "核对布局，按需要将初始节点上移、活动终点下移",
                """
                function rect(value) {
                  var s = "" + (value || ""); if (s.indexOf(";") >= 0) { return null; }
                  var p = s.split(","); if (p.length !== 4) { return null; }
                  var x = p[0]-0; var y = p[1]-0; var w = p[2]-0; var h = p[3]-0;
                  if (!((x-x) === 0) || !((y-y) === 0) || !((w-w) === 0) || !((h-h) === 0) || w <= 0 || h <= 0) { return null; }
                  return [x,y,w,h];
                }
                function main(element, context) {
                  var vs = context.viewsByDiagram[element.id] || []; var top = null; var bottom = null;
                  for (var i = 0; i < vs.length; i++) {
                    var es = context.elementsById[vs[i].modelElementId] || []; var r = rect(vs[i].bounds); if (r === null) { continue; }
                    for (var j = 0; j < es.length; j++) {
                      var mc = "" + (es[j].metaClass || "");
                      if (ruleIsType(es[j], "Action")) { var cy = r[1]+r[3]/2; if (top === null || cy < top) { top = cy; } if (bottom === null || cy > bottom) { bottom = cy; } }
                    }
                  }
                  if (top === null) { return true; }
                  for (var i = 0; i < vs.length; i++) {
                    var r = rect(vs[i].bounds); if (r === null) { continue; } var es = context.elementsById[vs[i].modelElementId] || [];
                    for (var j = 0; j < es.length; j++) {
                      var mc = "" + (es[j].metaClass || ""); var kd = "" + (es[j].kind || ""); var cy = r[1]+r[3]/2;
                      if ((ruleIsType(es[j], "InitialNode")) && cy > top+2) { return false; }
                      if ((ruleIsType(es[j], "ActivityFinalNode")) && cy < bottom-2) { return false; }
                    }
                  }
                  return true;
                }
                """));
        rules.add(buildRule("STM-008", "状态机初始入口应有一个出口且无入口", "状态机图", "State Machine Diagram",
                "initial伪状态无进入Transition且恰有一条离开Transition", Severity.WARNING,
                "状态机初始入口存在进入过渡，或离开过渡不是一条",
                "移除进入初始入口的过渡，保留一条缺省进入路径",
                """
                function main(element, context) {
                  var vs = context.viewsByDiagram[element.id] || [];
                  for (var i = 0; i < vs.length; i++) {
                    var es = context.elementsById[vs[i].modelElementId] || [];
                    for (var j = 0; j < es.length; j++) {
                      var mc = "" + (es[j].metaClass || ""); var kd = "" + (es[j].kind || "");
                      if (!((ruleIsType(es[j], "Pseudostate")) && (kd === "" || kd === "initial"))) { continue; }
                      var rs = context.relationsByElement[es[j].id] || []; var incoming = 0; var outgoing = 0;
                      for (var k = 0; k < rs.length; k++) {
                        if (rs[k].diagramLink === true || !ruleIsType(rs[k], "Transition")) { continue; }
                        if (rs[k].sourceId === es[j].id) { outgoing += 1; }
                        if (rs[k].targetId === es[j].id) { incoming += 1; }
                      }
                      if (!(incoming === 0 && outgoing === 1)) { return false; }
                    }
                  }
                  return true;
                }
                """));
        rules.add(buildRule("STM-009", "终止状态不应有离开过渡", "状态机图", "State Machine Diagram",
                "FinalState无离开Transition", Severity.WARNING,
                "终止状态存在离开过渡",
                "删除终止状态的离开过渡，或核对是否应为普通状态",
                """
                function main(element, context) {
                  var vs = context.viewsByDiagram[element.id] || [];
                  for (var i = 0; i < vs.length; i++) {
                    var es = context.elementsById[vs[i].modelElementId] || [];
                    for (var j = 0; j < es.length; j++) {
                      var mc = "" + (es[j].metaClass || ""); var kd = "" + (es[j].kind || "");
                      if (!(ruleIsType(es[j], "FinalState"))) { continue; }
                      var rs = context.relationsByElement[es[j].id] || []; var incoming = 0; var outgoing = 0;
                      for (var k = 0; k < rs.length; k++) {
                        if (rs[k].diagramLink === true || !ruleIsType(rs[k], "Transition")) { continue; }
                        if (rs[k].sourceId === es[j].id) { outgoing += 1; }
                        if (rs[k].targetId === es[j].id) { incoming += 1; }
                      }
                      if (!(outgoing === 0)) { return false; }
                    }
                  }
                  return true;
                }
                """));
        rules.add(buildRule("STM-010", "状态机起止节点宜按上下方向布置", "状态机图", "State Machine Diagram",
                "初始入口位于普通状态上方，终止状态位于普通状态下方", Severity.INFO,
                "状态机初始入口偏低，或终止状态偏高",
                "核对布局，按需要将初始入口上移、终止状态下移",
                """
                function rect(value) {
                  var s = "" + (value || ""); if (s.indexOf(";") >= 0) { return null; }
                  var p = s.split(","); if (p.length !== 4) { return null; }
                  var x = p[0]-0; var y = p[1]-0; var w = p[2]-0; var h = p[3]-0;
                  if (!((x-x) === 0) || !((y-y) === 0) || !((w-w) === 0) || !((h-h) === 0) || w <= 0 || h <= 0) { return null; }
                  return [x,y,w,h];
                }
                function main(element, context) {
                  var vs = context.viewsByDiagram[element.id] || []; var top = null; var bottom = null;
                  for (var i = 0; i < vs.length; i++) {
                    var es = context.elementsById[vs[i].modelElementId] || []; var r = rect(vs[i].bounds); if (r === null) { continue; }
                    for (var j = 0; j < es.length; j++) {
                      var mc = "" + (es[j].metaClass || "");
                      if (ruleIsType(es[j], "State") && !ruleIsType(es[j], "FinalState")) { var cy = r[1]+r[3]/2; if (top === null || cy < top) { top = cy; } if (bottom === null || cy > bottom) { bottom = cy; } }
                    }
                  }
                  if (top === null) { return true; }
                  for (var i = 0; i < vs.length; i++) {
                    var r = rect(vs[i].bounds); if (r === null) { continue; } var es = context.elementsById[vs[i].modelElementId] || [];
                    for (var j = 0; j < es.length; j++) {
                      var mc = "" + (es[j].metaClass || ""); var kd = "" + (es[j].kind || ""); var cy = r[1]+r[3]/2;
                      if (((ruleIsType(es[j], "Pseudostate")) && (kd === "" || kd === "initial")) && cy > top+2) { return false; }
                      if ((ruleIsType(es[j], "FinalState")) && cy < bottom-2) { return false; }
                    }
                  }
                  return true;
                }
                """));
        rules.add(buildRule("SEQ-007", "顺序图生命线宜垂直绘制", "顺序图", "Sequence Diagram",
                "线段坐标形式的Lifeline视图横坐标差不超过0.5px", Severity.INFO,
                "生命线轴线的横坐标不一致，未垂直绘制",
                "调整生命线轴线使其垂直，保留对象头框位置",
                """
                function main(element, context) {
                  var vs = context.graphicViewsByDiagram[element.id] || [];
                  for (var i = 0; i < vs.length; i++) {
                    if (!ruleViewIsType(vs[i], context, "Lifeline")) { continue; }
                    var s = "" + (vs[i].bounds || ""); if (s.indexOf(";") < 0) { continue; }
                    var ps = s.split(";"); var x0 = null;
                    for (var j = 0; j < ps.length; j++) {
                      if (ps[j].trim() === "") { continue; } var p = ps[j].split(","); if (p.length !== 2) { continue; }
                      var x = p[0]-0; if (!((x-x) === 0)) { continue; }
                      if (x0 !== null) { var dx = x-x0; if (dx < 0) { dx = -dx; } if (dx > 0.5) { return false; } }
                      x0 = x;
                    }
                  }
                  return true;
                }
                """));
        rules.add(buildRule("SEQ-008", "消息应具有名称或有效签名名称", "顺序图", "Message",
                "消息name非空，或signature引用的元素具有非空name", Severity.WARNING,
                "消息缺少名称，且未找到有名称的签名引用",
                "为消息命名，或关联具有名称的有效signature",
                """
                function main(element, context) {
                  if (("" + (element.name || "")).trim() !== "") { return true; }
                  var es = context.elementsById[element.signature] || [];
                  for (var i = 0; i < es.length; i++) { if (("" + (es[i].name || "")).trim() !== "") { return true; } }
                  return false;
                }
                """));

        rules.add(directRule("GEN-013", "图中连线宜避免交叉", "图", "Diagram", Severity.INFO,
                "原始连线路径不存在内部交叉；公共端点和共线重叠不计入",
                "原始连线存在交叉，查看器拱桥仅帮助辨认，不代表原图没有交叉", "调整连线路径，减少交叉"));
        rules.add(directRule("GEN-014", "同排同列元素宜对齐", "图", "Diagram", Severity.INFO,
                "同容器同类至少3个邻近排列的图形，边缘或中心对齐误差不超过2px",
                "同排或同列的同类图形未对齐，请复核布局", "对齐同一排列中的图形边缘或中心"));
        rules.add(directRule("GEN-015", "同排同列元素间距宜一致", "图", "Diagram", Severity.INFO,
                "已对齐同类图形的正间隙差不超过2px或中位间隙的10%，取较大值",
                "同排或同列的同类图形间距不一致，请复核布局", "均匀分布同一排列中的图形"));
        rules.add(directRule("ACT-013", "活动控制流应横平竖直", "活动图", "Activity Diagram", Severity.WARNING,
                "原始控制流各段水平或垂直，允许0.5px误差，斜直线也提示",
                "活动控制流存在斜线段，未横平竖直绘制", "将控制流调整为水平、垂直或直角折线"));
        rules.add(directRule("ACT-014", "控制流不应穿过其他活动", "活动图", "Activity Diagram", Severity.WARNING,
                "原始控制流不穿入其他动作图形内部，豁免含连线端点的动作及容器",
                "控制流穿过其他活动图形，可能使流程含义不清", "调整控制流绕开其他活动图形"));
        rules.add(directRule("ACT-015", "参与者不应独立划入泳道", "活动图", "ActivityPartition", Severity.WARNING,
                "泳道明确导出的represents不应指向Actor",
                "泳道以参与者为代表对象，请核对活动与外部参与者的表达方式", "通过操作引脚表达与参与者的交互"));
        rules.add(directRule("SEQ-009", "交互调用嵌套不宜超过四层", "顺序图", "Interaction", Severity.WARNING,
                "已解析交互引用的调用链不超过4次调用，且不形成递归调用环",
                "交互调用超过四层或存在循环引用，请复核调用结构", "减少交互调用层数并拆解循环引用"));
        rules.add(directRule("SEQ-010", "消息同步方式应符合交互约定", "顺序图", "Message", Severity.WARNING,
                "明确两端生命线和messageSort时，明确块类型的跨生命线调用采用异步，反身调用采用同步；回复及创建删除消息豁免",
                "消息同步方式与块间异步、反身同步的项目约定不一致", "核对消息两端与同步方式；回复消息保持回复语义"));
        return rules;
    }

    /* =====================================================================
       内置规则的「规则内容」
       ---------------------------------------------------------------------
       为什么放在一张表里、而不当成 buildRule 的又一个入参（2026-10-22）：
         * 40 处调用点逐个加参数，改动量大且容易漏，漏了不报错、只是一片空白；
         * 规则内容是要给评审的人**连着读**的，集中在一处比散落在 40 段脚本之间
           更容易校对口径（同一句"为什么"不该有两种说法）。
       规则名称＝规范（应该怎样），求解脚本＝判据（怎么识别），
       规则内容＝两者之间那句话："为什么这个判据就代表那种不规范"。
       ===================================================================== */
    private static final java.util.Map<String, String> RULE_DESCRIPTIONS = buildDescriptions();

    private static java.util.Map<String, String> buildDescriptions() {
        java.util.Map<String, String> m = new java.util.LinkedHashMap<>();
        m.put("ACT-001", "活动图表达的是行为流程，Action 是流程里的节点。缺少操作的图只剩下控制流线条，看不出到底做了什么。判据是图中是否存在操作视图。");
        m.put("ACT-002", "只统计本图关系视图中类型匹配的关系（ControlFlow），任意其他关系不作为通过依据。此项检查可见结构存在性，不证明关系业务语义正确。");
        m.put("ACT-003", "初始节点确定流程起点。只接受 InitialNode 或明确 initial 的伪状态；其他伪状态不代表起点。节点连接完整性由新增规则检查。");
        m.put("ACT-004", "ActivityFinalNode 结束整个活动，FlowFinalNode 只结束单条流，二者不能替代。按已导出的活动终点元类或明确 ActivityFinal 视图检查；持续运行活动可人工复核警告。");
        m.put("ACT-005", "动作的出口控制流不超过1条。此规则检查结构或格式，不判断业务语义正确性。");
        m.put("ACT-006", "动作名是活动流程可读性的基础，空名动作无法清楚表达这一步执行的功能。判据是 Action 的 name 去空白后非空；调用行为动作（CallBehaviorAction）在图上显示的是被调用活动的名字，自身 name 为空但 behavior 指向一个有名字的活动时属于正常写法，不报。");
        m.put("ACT-007", "没有控制流不必然代表无法执行，动作也可能由对象流触发。这条规则仅检查控制流连接缺失并警告复核，不宣称动作永远不会执行。");
        m.put("ACT-008", "检查已识别初始节点无语义进入控制流且至少有一条离开控制流，允许多个出口，不计图形连线副本。缺少节点由ACT-003检查。");
        m.put("ACT-009", "终点不应再发出控制流，活动终点与流终点均检查；不要求两个终点类型互相替代。");
        m.put("ACT-010", "调用行为动作需要明确被调用活动。本地behavior引用检查目标为Activity；已登记外部引用只确认存在，无法确认外部元类。不读取未导出的动作正文，不判断业务目的是否正确。");
        m.put("ACT-011", "只检查ControlFlow明确导出的trigger属性，守卫guard允许存在且不会被误判为触发事件；未输出trigger时不推测其存在。");
        m.put("ACT-012", "对已输出坐标的初始、动作、活动终点做相对高度检查，允许2px误差。只是布局建议，不要求所有流都单向向下；复杂布局可人工确认。");
        m.put("BDD-001", "图中至少存在一个 Block 或其已知标准特化类型（含 InterfaceBlock、ConstraintBlock）。普通 Class 不自动视为 Block；这是项目内容检查，不是所有 BDD 的通用合法性条件。");
        m.put("BDD-002", "只统计本图关系视图中类型匹配的关系（Association、Generalization、Dependency），任意其他关系不作为通过依据。此项检查可见结构存在性，不证明关系业务语义正确。");
        m.put("BDD-003", "用于架构分解的 BDD 不应以属性、操作和端口独立图形代替块关系。只检查已导出的独立视图，不能推断未导出的块内文本分隔栏内容。");
        m.put("BDD-004", "命名空间嵌套不等于绘图嵌套。检查同一 BDD 上两个不同 Block 图形的外框包含，不禁止模型树中合法的嵌套定义。");
        m.put("BDD-005", "检查区分大小写的 BDD_ 前缀和非空后缀，不因中文名称而跳过。仅判断格式，不判断后缀是否确为对应系统或用例的准确名称。");
        m.put("BDD-006", "叶级块、黑盒块不必继续分解。无子元素仅提示确认，不能断言块不能承载功能；不强制所有块继续分解。");
        m.put("BDD-007", "关联端（角色名）回答了「这个关联从哪一侧看是什么」。没有角色名的关联端，读图时只能看到一条线，无法判断两端各自扮演什么角色。判据是带 association 的 Property 其 name 是否为空。");
        m.put("GEN-001", "模型元素靠名称被引用、被检索、被画到图上。带 «Block» 构造型的类如果没有名称，在模型树、图和问题报告里都无法区分是哪一个，后续的引用和评审都会失效。因此凡判定为 Block 的元素，其 name 必须非空。");
        m.put("GEN-002", "同一父级下同类对象重名容易产生引用歧义。元素按元类、排序后构造型集合与去空白名称分组，图按图类型和图名分组。用viewIds区分图与带type属性。允许重载的Operation不参加名称查重；需要操作签名时应另行补充参数数据。");
        m.put("GEN-003", "30 是当前工程提示阈值，不是页幅或业务完整性的判据。超过阈值只提示评估；不能据此断言无法打印在 A4 上。");
        m.put("GEN-004", "需求的text属性去空白后非空。此规则检查结构或格式，不判断业务语义正确性。");
        m.put("GEN-005", "同一元素在一张图中可以因表达需要有多个不同视图，但模型元素、视图类型和外框完全相同的视图通常是重复放置。判据是只检查这三个属性同时相同的图形视图。");
        m.put("GEN-006", "一张图如果只有图框和标题、没有任何图形视图，它在交付物里就是一条占位记录，评审时会被当成「这里应该还有内容」。判据是排除图框与图表示后，图中是否还剩图形视图。");
        m.put("GEN-007", "独立元素外框重叠会影响阅读，但部件嵌套、组合状态、包和泳道等合法包含不应误报，元素内部的文字标签和图标也不是独立图形。判据是排除无 elementID 的绘制碎片、端口、引脚、图框、分隔线与 TextBox 标签，并豁免有几何包含且存在父子归属的元素；重叠面积须占较小外框至少 5% 才计入，避免贴边 1~2px 的擦碰被当成重叠。");
        m.put("GEN-008", "直线可以倾斜；有折弯的走线才要求直角。判据同时接受共线点序列和正交折线，避免把普通斜直线误报。");
        m.put("GEN-009", "文本长度、自动布局和不同语义图形允许产生合理尺寸差异。判据是只比较端口、引脚、初始节点、决策节点等固定尺寸图形，并允许 2px 绘制误差。");
        m.put("GEN-010", "只检查有关系引用且两个语义端点均有矩形视图的连线，允许2px误差。连线点序可以与语义方向相反；不检查消息与生命线轴线、未解析端点和辅助绘线，避免把缺少几何数据当成悬空。");
        m.put("GEN-011", "检查动作名称小写英文字母开头，后续仅含字母和数字，不含空格或下划线。词性和词边界无法可靠推断，因此不声称已经验证动词开头或每个词的大小写；空名称由ACT-006检查。");
        m.put("GEN-012", "清单型图可以不画关系。至少三个不同模型内容节点且无连线视图时提示人工确认；排除无模型引用的碎片、文字标签和边界。不以此判定业务关系缺失。");
        m.put("IBD-001", "内部块图的核心是部件通过端口交换信息。没有端口的 IBD 只剩下几个孤立的部件框，看不出信息从哪里进出。判据是图中是否存在端口视图。");
        m.put("IBD-002", "只统计本图关系视图中类型匹配的关系（Connector），任意其他关系不作为通过依据。此项检查可见结构存在性，不证明关系业务语义正确。");
        m.put("IBD-003", "仅检查确实绘制在内部块图中的语义Connector，按ConnectorEnd.role或直接端点确定两端；两端均应为Port。未解析端点留给结构检查，不把其他图中的绑定连接误报为端口连接错误。");
        m.put("IBD-004", "检查区分大小写的 IBD_ 前缀和非空后缀，不因中文名称而跳过。仅判断格式，不判断后缀是否确为对应系统或用例的准确名称。");
        m.put("IBD-005", "部件不指向某个 Block，就无法确定它拥有哪些端口和内部结构，图上的连接也就无从校验。判据是部件视图对应元素的 type 是否为空。");
        m.put("IBD-006", "检查 p 前缀和非空后缀，不因中文名称跳过；空名称由 INT-005 检查。仅验证格式，不把后缀自动认定为正确部件名称。");
        m.put("IBD-007", "IBD中的部件名采用its<块名>格式。此规则检查结构或格式，不判断业务语义正确性。");
        m.put("IBD-008", "沿已解析的语义 Generalization 检查类型及其父类型的端口；排除图形连线，支持多层继承并防止循环。外部父类型或未导出的重定义信息无法验证；未找到端口只提示确认，不断言无法通信。");
        m.put("IBD-009", "白盒阶段内部块图的全部意义就是把块拆成部件。一个 Part 都没有的 IBD 仍然是黑盒视角，等于没做分解。判据是图中是否存在 Part 视图。");
        m.put("IBD-010", "IBD中的部件aggregation为composite。此规则检查结构或格式，不判断业务语义正确性。");
        m.put("INT-001", "端口是交互契约的载体，类型（接口或流规范）决定了通过它能传什么。没有类型的端口在接口层面是空洞的。判据是 Port 的 type 是否为空。");
        m.put("INT-002", "预留端口、外部接口和类型定义端口可以暂不连接，因此只提示确认。按语义连接器及 ConnectorEnd.role 检查，不把图形线、partWithPort 或 type 引用当成端口连接。");
        m.put("INT-003", "端口指定type时，检查本地元素或已登记外部引用是否存在；未指定type由INT-001提示。不把合法外部类型当成不存在。");
        m.put("INT-004", "接口名称用于表达发送者与接收者之间的交互关系。判据是采用 its<发送者>_its<接收者> 格式，例如 itsSender_itsReceiver；检测对象为 Interface 与 InterfaceBlock 的显式并集；二者不是 UML 继承关系。普通端口不被强制要求 ProxyPort 或 FullPort 构造型。");
        m.put("INT-005", "端口名用于识别连接端点和区分交互用途，空名端口难以追踪。判据是 Port 的 name 去空白后非空；端口重名由 GEN-002 统一检查，避免两条规则重复报告。");
        m.put("PAR-001", "绑定连接表达两端值相等，允许参数与参数等绑定，不限定必须 ConstraintParameter 对 ValueProperty。检查绑定连接的元类或构造型；普通 Connector 不能自动认定为绑定连接。");
        m.put("PKG-001", "包图用于表达模型的包结构与层级组织，没有包元素的包图等于空图。判据是图中是否存在 «Package» 元素视图。");
        m.put("PKG-002", "图中存在系统边界框视图。此规则检查结构或格式，不判断业务语义正确性。");
        m.put("PKG-003", "空包可能为后续建模预留，只作内容提示。按子元素或所属图检查，不能把空目录自动认定为建模错误。");
        m.put("REQ-001", "需求图用于表达需求及其满足、验证、派生和精化关系，没有需求要素就无法承担这些作用。判据是图中是否存在带 Requirement 构造型的元素或 Requirement 元类元素。");
        m.put("SEQ-001", "生命线代表参与这次交互的对象，消息要挂在生命线之间。没有生命线的顺序图，消息无处安放。判据是图中是否存在 Lifeline。");
        m.put("SEQ-002", "只统计本图关系视图中类型匹配的关系（Message），任意其他关系不作为通过依据。此项检查可见结构存在性，不证明关系业务语义正确。");
        m.put("SEQ-003", "检查 req、ret 加非空服务名，或 ev 加非空服务名；ev 前缀长度是2，evX 可通过。空名称由新增 SEQ-008 检查，不从前缀推断消息实际用途。");
        m.put("SEQ-005", "检查sourceId和targetId去空白后非空；反身消息允许两端相同。当前判据不证明两个端点一定是生命线，名称据此限定为发送和接收端点。");
        m.put("SEQ-006", "只检查已识别的消息关系视图，不检查生命线等辅助线。反身消息需要回折而予以豁免；非反身消息按0.5px容差检查水平。");
        m.put("SEQ-007", "只检查明确Lifeline视图且bounds为线段坐标的生命线；矩形头框不作为生命线轴线，坐标未输出时不推断。");
        m.put("SEQ-008", "空名称检查补充消息前缀规则；允许消息通过有效signature显示名称，不要求反身消息一定带req、ret或ev业务前缀。");
        m.put("STM-001", "图中至少存在一个普通 State 或明确的状态视图，不能把 Pseudostate 或 StateMachine 元素本身当成普通状态。");
        m.put("STM-002", "没有过渡，状态之间永远无法迁移，状态机就退化成了状态清单。判据是图中是否存在过渡关系。");
        m.put("STM-003", "初始入口与缺省过渡不是同一个对象。本条只检查 initial 伪状态，缺省 kind 按 initial 处理；choice、history 等不能替代。初始入口的语义出边由 STM-008 检查。");
        m.put("STM-004", "只统计普通State的语义Transition入度和出度，不计图形连线、伪状态和FinalState。作为项目完整性警告，复合状态经父状态离开等情况需人工复核，不据此断言状态不可达。");
        m.put("STM-005", "普通 State 的名称用于表达系统状态。只检查 State；初始、历史等伪状态及终止状态不强制命名。");
        m.put("STM-006", "沿状态的归属链查找最近 StateMachine，允许组合状态内多层 Region 嵌套。仅在所属状态机可以确定且与本图明确的 StateMachine 所有者不同时报告。");
        m.put("STM-007", "同一状态机允许多个局部视图，图名不同并不必然出错。仅提示名称差异，供人工确认，不断言图与模型不一致。");
        m.put("STM-008", "初始入口应有明确的缺省进入路径。检查语义Transition入度与出度，排除choice和history节点；不存在初始入口时由STM-003检查。");
        m.put("STM-009", "识别FinalState后检查其无离开过渡；不要求终止状态命名，也不将其纳入普通状态出度要求。");
        m.put("STM-010", "按初始入口、普通状态和终止状态的中心纵坐标检查布局，允许2px误差。复杂组合状态布局可能需人工确认，不以此推断状态迁移语义。");
        m.put("STR-001", "自消息、自转换、循环控制流和递归关联可以合法存在，予以豁免。Dependency和Generalization自指分别交由STR-004与STR-006检查，避免重复报告；其他非交互关系自指只警告核对。");
        m.put("STR-002", "仅有子元素不能证明端点完整。检查非空 sourceId/targetId，或检查至少两个 ConnectorEnd 子元素各自带 role。端点引用存在性由结构检查负责。");
        m.put("STR-003", "属性（含已知特化类型）指定type时，检查目标是否在当前元素、关系或已登记的外部引用中。Port及其特化类型统一由INT-003检查，避免重复报告。有效外部类型不误报为悬空；缺少type不由本条强制补全。");
        m.put("STR-004", "依赖环可能引起层次耦合，按语义 Dependency 图完整检测有向环并给出警告。使用预建邻接表与访问集合，不截断到六层，不计图形连线。");
        m.put("STR-005", "组合类型的递归可以是有限实例结构，因此仅警告核对终止条件。完整检查 composite 属性 type 构成的类型环，不把类型环直接认定为非法实例环。");
        m.put("STR-006", "泛化环会破坏继承层次。完整检测语义 Generalization 有向环，不计图形连线，不因超过八层漏检。");
        m.put("USE-001", "用例是系统对外提供的能力单元，用例图没有用例就没有主体内容。判据是图中是否存在 «UseCase» 元素视图。");
        m.put("USE-002", "参与者界定了系统边界之外的使用方，缺了它就无法说明系统是给谁用的。判据是图中是否存在 «Actor» 元素视图。");
        m.put("USE-003", "只统计本图关系视图中类型匹配的关系（Association），任意其他关系不作为通过依据。此项检查可见结构存在性，不证明关系业务语义正确。");
        m.put("USE-004", "检查与对端 Actor/UseCase 的 Association 连接，普通依赖不充当关联。此为项目用例表达约定，间接参与、包含用例等合法表达需人工复核。");
        m.put("USE-005", "检查与对端 Actor/UseCase 的 Association 连接，普通依赖不充当关联。此为项目用例表达约定，间接参与、包含用例等合法表达需人工复核。");
        m.put("USE-006", "用例名就是这项系统功能的标签，评审、需求追踪、测试用例都靠它对齐。没有名字的用例在模型里是不可引用的。判据是 UseCase 元素的 name 是否非空。");
        m.put("USE-007", "通过系统边界和内容图形的外框位置检查内外关系，允许2px绘制误差。没有可识别边界或坐标时跳过位置判断；缺少边界由原PKG-002检查，不从位置推断业务归属。");
        m.put("USE-008", "通过系统边界和内容图形的外框位置检查内外关系，允许2px绘制误差。没有可识别边界或坐标时跳过位置判断；缺少边界由原PKG-002检查，不从位置推断业务归属。");
        m.put("GEN-013", "按导出模型原始折点检查不同关系视图的内部交叉，允许0.5px端点误差。排除公共端点、注释锚线、生命线和共线重叠。查看器添加拱桥不改变判定；仅提示人工复核，不自动改线。");
        m.put("GEN-014", "对同容器、同类且至少3个邻近排列图形检查边缘或中心对齐。邻近行列按横向尺寸的25%加2px分组，对齐容差2px。排除端口、引脚、图框、注释及标签，布局自由度仍需人工复核。");
        m.put("GEN-015", "只对同容器同类且至少3个已对齐图形比较间隙，间隙须均不少于4px；最大最小间隙差超过2px或中位间隙10%的较大值时提示。阈值为工程容差，不要求所有图形全局等间距。");
        m.put("ACT-013", "只检查活动图ControlFlow原始路径，每段横纵坐标同时变化超过0.5px即提示。专门落实活动流程横平竖直的绘图约定，不禁止其他图种合法的斜直线。");
        m.put("ACT-014", "检查活动图控制流是否穿入其他Action及其已知特化类型图形内部，允许0.5px贴边误差。含路径首尾端点的动作或结构化动作容器豁免，端口引脚和标注不作为障碍。");
        m.put("ACT-015", "只检查明确represents引用到Actor及其已知特化类型的ActivityPartition。不根据泳道名称猜测参与者身份；缺少或无法解析引用时无法判定。");
        m.put("SEQ-009", "以InteractionUse.refersTo和归属链构建交互调用图，允许4次调用，第5次或循环调用提示。忽略无法解析的外部引用，不把CombinedFragment几何嵌套混同于交互调用层数。");
        m.put("SEQ-010", "本项目的交互绘图约定：两端可明确解析到Lifeline且messageSort明确时，明确块类型的跨生命线synchCall、反身asynchCall/asynchSignal提示。reply、createMessage、deleteMessage豁免；不猜测缺失的同步方式、生命线和箭头样式，不作为通用UML合法性结论。");
        return m;
    }

    private ValidationRule directRule(String code, String name, String scope, String target, Severity severity,
                                      String condition, String message, String fix) {
        return buildRule(code, name, scope, target, condition, severity, message, fix,
                "function main(element, context) {\n"
                        + "    var flags = context.directRequirementViolations[\"" + code + "\"];\n"
                        + "    return flags[element.id] !== true;\n}");
    }

    private ValidationRule buildRule(String ruleCode, String ruleName, String scope,
                                     String targetType, String condition, Severity severity,
                                     String message, String fixSuggestion, String script) {
        ValidationRule rule = new ValidationRule();
        rule.setRuleCode(ruleCode);
        rule.setRuleName(ruleName);
        rule.setDescription(RULE_DESCRIPTIONS.get(ruleCode));
        rule.setScope(scope);
        rule.setTargetType(targetType);
        rule.setCondition(condition);
        rule.setSeverity(severity);
        rule.setMessage(message);
        rule.setFixSuggestion(fixSuggestion);
        rule.setRuleVersion(SEED_SCRIPT_VERSION);
        rule.setScript(script.strip() + "\n");
        rule.setEnabled(true);
        rule.setCreateTime(LocalDateTime.now());
        rule.setUpdateTime(LocalDateTime.now());
        return rule;
    }
}
