package com.example.sysmlmodelchecker.service.report;

import com.example.sysmlmodelchecker.model.ValidationRule;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 规则目录渲染器：把规则库导出为可交付的规则目录文档。
 *
 * <p>设计参考 Open-MBEE / mtip-cameo 的 {@code VALIDATION_REQS.md}——同类项目把
 * 「校验需求」作为一份随代码走查的正式文档维护；本系统把它做成由规则库自动生成，
 * 避免文档与规则实现脱节（文档写的是规则库里真实存在、真实启用的条目）。</p>
 */
public final class RuleCatalogRenderer {

    private static final DateTimeFormatter FMT = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");

    /** 规则编号前缀 → 所属图/领域的中文名 */
    private static final Map<String, String> CATEGORY_NAMES = new LinkedHashMap<>();

    static {
        CATEGORY_NAMES.put("ACT", "活动图");
        CATEGORY_NAMES.put("BDD", "块定义图");
        CATEGORY_NAMES.put("GEN", "通用规则");
        CATEGORY_NAMES.put("IBD", "内部块图");
        CATEGORY_NAMES.put("INT", "端口与接口");
        CATEGORY_NAMES.put("PAR", "参数图");
        CATEGORY_NAMES.put("PKG", "包图");
        CATEGORY_NAMES.put("REQ", "需求图");
        CATEGORY_NAMES.put("SEQ", "顺序图");
        CATEGORY_NAMES.put("STM", "状态机图");
        CATEGORY_NAMES.put("STR", "结构关系");
        CATEGORY_NAMES.put("USE", "用例图");
    }

    private RuleCatalogRenderer() {
    }

    /** 规则编号前缀（如 IBD-006 → IBD） */
    public static String categoryOf(String ruleCode) {
        if (ruleCode == null) {
            return "OTHER";
        }
        int idx = ruleCode.indexOf('-');
        return idx > 0 ? ruleCode.substring(0, idx) : ruleCode;
    }

    public static String categoryLabel(String ruleCode) {
        String category = categoryOf(ruleCode);
        return CATEGORY_NAMES.getOrDefault(category, category);
    }

    /** 渲染 Markdown 规则目录 */
    public static String renderMarkdown(List<ValidationRule> rules) {
        List<ValidationRule> sorted = sort(rules);
        long enabled = sorted.stream().filter(ValidationRule::isEnabled).count();

        StringBuilder sb = new StringBuilder();
        sb.append("# SysML 模型校验规则目录\n\n");
        sb.append("> 本文档由系统自动生成，内容取自规则库当前快照，请勿手工编辑。\n>\n");
        sb.append("> 重新生成：`GET /api/rules/catalog?format=markdown`\n\n");
        sb.append("- 规则总数：").append(sorted.size()).append(" 条（启用 ").append(enabled)
                .append(" 条、停用 ").append(sorted.size() - enabled).append(" 条）\n");
        sb.append("- 生成时间：").append(LocalDateTime.now().format(FMT)).append("\n\n");

        // 一、总览
        sb.append("## 一、规则总览\n\n");
        sb.append("| 规则编号 | 规则名称 | 严重度 | 检测对象 | 类别 | 状态 |\n");
        sb.append("|---|---|---|---|---|---|\n");
        for (ValidationRule r : sorted) {
            sb.append("| `").append(nvl(r.getRuleCode())).append("` | ")
                    .append(nvl(r.getRuleName())).append(" | ")
                    .append(severityLabel(r)).append(" | `").append(nvl(r.getTargetType())).append("` | ")
                    .append(categoryLabel(r.getRuleCode())).append(" | ")
                    .append(r.isEnabled() ? "启用" : "停用").append(" |\n");
        }
        sb.append('\n');

        // 二、按类别明细
        sb.append("## 二、规则明细\n\n");
        Map<String, List<ValidationRule>> grouped = new LinkedHashMap<>();
        for (ValidationRule r : sorted) {
            grouped.computeIfAbsent(categoryOf(r.getRuleCode()), k -> new ArrayList<>()).add(r);
        }
        int section = 0;
        for (Map.Entry<String, List<ValidationRule>> entry : grouped.entrySet()) {
            section++;
            String category = entry.getKey();
            List<ValidationRule> group = entry.getValue();
            sb.append("### ").append(section).append(". ").append(category).append(" ")
                    .append(CATEGORY_NAMES.getOrDefault(category, "")).append("（").append(group.size()).append(" 条）\n\n");
            for (ValidationRule r : group) {
                sb.append("#### ").append(nvl(r.getRuleCode())).append(" ").append(nvl(r.getRuleName())).append("\n\n");
                // 规则内容放在最前面：先让人看懂这条规则查什么，再看参数细节。
                // 没用列表项是有意的 —— 它是一段说明，不是可勾选的属性。
                if (r.getDescription() != null && !r.getDescription().isBlank()) {
                    sb.append("> ").append(r.getDescription()).append("\n\n");
                }
                sb.append("- **严重度**：").append(severityLabel(r)).append("（").append(nvl(r.getSeverity() == null ? null : r.getSeverity().name())).append("）\n");
                sb.append("- **检测对象**：`").append(nvl(r.getTargetType())).append("`\n");
                sb.append("- **适用范围**：").append(nvl(r.getScope())).append("\n");
                sb.append("- **触发条件**：").append(nvl(r.getCondition())).append("\n");
                sb.append("- **结果信息**：").append(nvl(r.getMessage())).append("\n");
                sb.append("- **修复建议**：").append(nvl(r.getFixSuggestion())).append("\n");
                sb.append("- **规则版本**：").append(nvl(r.getRuleVersion())).append("　**状态**：")
                        .append(r.isEnabled() ? "启用" : "停用").append("\n\n");
            }
        }

        // 三、严重度口径
        sb.append("## 三、严重度口径\n\n");
        sb.append("| 严重度 | 含义 | 处理建议 |\n|---|---|---|\n");
        sb.append("| BLOCKER 阻断 | 模型存在结构性错误，后续分析无法进行 | 出报告前必须清除 |\n");
        sb.append("| ERROR 错误 | 违反建模规范，影响模型可理解性与可追溯性 | 应在本轮修复 |\n");
        sb.append("| WARNING 警告 | 建模质量隐患，不一定导致错误但会降低模型质量 | 建议修复 |\n");
        sb.append("| INFO 提示 | 命名规范等改进建议 | 按需处理 |\n\n");
        sb.append("严重度只描述问题性质，不构成「合格 / 不合格」的判定。\n");
        sb.append("校验结论以各严重度的实际计数为准，是否放行由使用方结合项目阶段自行决定。\n");
        return sb.toString();
    }

    /** 渲染结构化 JSON 目录（供前端与外部系统消费） */
    public static Map<String, Object> renderJson(List<ValidationRule> rules) {
        List<ValidationRule> sorted = sort(rules);
        List<Map<String, Object>> items = new ArrayList<>();
        Set<String> categories = new LinkedHashSet<>();
        for (ValidationRule r : sorted) {
            categories.add(categoryOf(r.getRuleCode()));
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("ruleCode", r.getRuleCode());
            m.put("ruleName", r.getRuleName());
            m.put("severity", r.getSeverity() == null ? null : r.getSeverity().name());
            m.put("severityLabel", severityLabel(r));
            m.put("targetType", r.getTargetType());
            m.put("scope", r.getScope());
            m.put("condition", r.getCondition());
            m.put("message", r.getMessage());
            m.put("fixSuggestion", r.getFixSuggestion());
            m.put("ruleVersion", r.getRuleVersion());
            m.put("enabled", r.isEnabled());
            m.put("category", categoryOf(r.getRuleCode()));
            m.put("categoryLabel", categoryLabel(r.getRuleCode()));
            items.add(m);
        }
        Map<String, Object> doc = new LinkedHashMap<>();
        doc.put("generatedAt", LocalDateTime.now().format(FMT));
        doc.put("total", sorted.size());
        doc.put("enabled", sorted.stream().filter(ValidationRule::isEnabled).count());
        doc.put("categories", new ArrayList<>(categories));
        doc.put("rules", items);
        return doc;
    }

    private static List<ValidationRule> sort(List<ValidationRule> rules) {
        List<ValidationRule> sorted = new ArrayList<>(rules == null ? List.of() : rules);
        sorted.sort((a, b) -> nvl(a.getRuleCode()).compareTo(nvl(b.getRuleCode())));
        return sorted;
    }

    private static String severityLabel(ValidationRule rule) {
        if (rule.getSeverity() == null) {
            return "-";
        }
        return rule.getSeverity().getLabel() + " " + rule.getSeverity().name();
    }

    private static String nvl(String s) {
        return s == null || s.isBlank() ? "-" : s;
    }
}
