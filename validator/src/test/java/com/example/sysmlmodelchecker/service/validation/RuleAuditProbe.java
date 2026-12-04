package com.example.sysmlmodelchecker.service.validation;

import com.example.sysmlmodelchecker.model.ValidationRule;
import com.example.sysmlmodelchecker.model.dto.ModelIssue;
import com.example.sysmlmodelchecker.model.dto.ParsedModel;
import com.example.sysmlmodelchecker.model.dto.ValidationResult;
import com.example.sysmlmodelchecker.service.RuleService;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 临时诊断工具：跑全部内置规则，输出每条规则的命中数与样例，用于人工审查规则质量。
 * 不参与常规回归，跑完可删。
 */
class RuleAuditProbe {

    private static final ObjectMapper MAPPER = JsonMapper.builder().build();

    @Test
    void dumpPerRuleHits() throws Exception {
        String path = System.getProperty("audit.model",
                "C:/Users/MECHREVO/WorkBuddy/2026-09-30-20-36-20/_baseline.json");
        String out = System.getProperty("audit.out",
                "C:/Users/MECHREVO/WorkBuddy/2026-09-30-20-36-20/_audit_hits.txt");
        ParsedModel model = MAPPER.readValue(Files.readAllBytes(Paths.get(path)), ParsedModel.class);
        List<ValidationRule> rules = new RuleService(null).defaultRules();
        ModelValidationService svc = new ModelValidationService(null);
        ValidationResult result = svc.validate(model, rules);

        Map<String, List<ModelIssue>> byRule = new LinkedHashMap<>();
        for (ValidationRule r : rules) {
            byRule.put(r.getRuleCode(), new ArrayList<>());
        }
        for (ModelIssue issue : result.getIssues()) {
            String code = issue.getRuleCode();
            if (code != null && byRule.containsKey(code)) {
                byRule.get(code).add(issue);
            }
        }

        StringBuilder sb = new StringBuilder();
        sb.append("模型: ").append(path).append('\n');
        sb.append("元素=").append(model.getElements() == null ? 0 : model.getElements().size())
          .append(" 关系=").append(model.getRelations() == null ? 0 : model.getRelations().size())
          .append(" 图=").append(model.getDiagrams() == null ? 0 : model.getDiagrams().size())
          .append(" 视图=").append(model.getViews() == null ? 0 : model.getViews().size()).append('\n');
        sb.append("问题总数=").append(result.getIssues().size()).append('\n');
        sb.append("规则数=").append(rules.size()).append("\n\n");
        sb.append(String.format("%-9s %-8s %-7s %-22s %s%n", "编号", "严重度", "命中", "检测对象", "名称"));
        sb.append("-".repeat(110)).append('\n');

        for (ValidationRule r : rules) {
            List<ModelIssue> hits = byRule.get(r.getRuleCode());
            sb.append(String.format("%-9s %-8s %-7d %-22s %s%n",
                    r.getRuleCode(), r.getSeverity(), hits.size(),
                    truncate(r.getTargetType(), 22), r.getRuleName()));
            int shown = 0;
            for (ModelIssue i : hits) {
                if (shown++ >= 3) {
                    sb.append("              ... 共 ").append(hits.size()).append(" 条\n");
                    break;
                }
                sb.append("              · id=").append(shortId(i.getElementId()))
                  .append("  ").append(truncate(nullSafe(i.getMessage()), 60))
                  .append('\n');
            }
        }
        Files.writeString(Paths.get(out), sb.toString());
        System.out.println("已写出: " + out);
        System.out.println(sb.substring(0, Math.min(sb.length(), 3000)));

        // 明细导出，供去重/交叉分析
        String issuesOut = System.getProperty("audit.issues",
                "C:/Users/MECHREVO/WorkBuddy/2026-09-30-20-36-20/_audit_issues.json");
        MAPPER.writerWithDefaultPrettyPrinter()
                .writeValue(Paths.get(issuesOut).toFile(), result.getIssues());
        System.out.println("明细已写出: " + issuesOut);
    }

    private static String truncate(String s, int n) {
        if (s == null) {
            return "";
        }
        return s.length() <= n ? s : s.substring(0, n) + "…";
    }

    private static String nullSafe(String s) {
        return s == null ? "" : s;
    }

    private static String shortId(String id) {
        if (id == null) {
            return "";
        }
        return id.length() <= 26 ? id : id.substring(0, 26);
    }
}
