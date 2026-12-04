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
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 临时诊断工具：只跑 REQ-001 / PAR-001 / PKG-001 / PKG-002 / PKG-003，
 * 输出每条规则的命中对象，用于核对参数图 / 包图 / 需求图示例模型。不参与常规回归。
 */
class ParPkgReqRulesProbe {

    private static final ObjectMapper MAPPER = JsonMapper.builder().build();

    private static final List<String> CODES =
            List.of("PAR-001", "PKG-001", "PKG-002", "PKG-003", "REQ-001");

    @Test
    void dumpParPkgReqRuleHits() throws Exception {
        String path = System.getProperty("ppr.model",
                "D:/huawang-daima/301/examples/par-pkg-req-rules/par-pkg-req-rules.parsed.json");
        String out = System.getProperty("ppr.out",
                "D:/huawang-daima/301/examples/par-pkg-req-rules/_ppr_hits.txt");

        ParsedModel model = MAPPER.readValue(Files.readAllBytes(Paths.get(path)), ParsedModel.class);

        List<ValidationRule> all = new RuleService(null).defaultRules();
        List<ValidationRule> picked = new ArrayList<>();
        for (ValidationRule r : all) {
            if (CODES.contains(String.valueOf(r.getRuleCode()))) {
                picked.add(r);
            }
        }
        picked.sort((a, b) -> String.valueOf(a.getRuleCode()).compareTo(String.valueOf(b.getRuleCode())));

        ModelValidationService svc = new ModelValidationService(null);
        ValidationResult result = svc.validate(model, picked);

        Map<String, List<ModelIssue>> byRule = new LinkedHashMap<>();
        for (ValidationRule r : picked) {
            byRule.put(r.getRuleCode(), new ArrayList<>());
        }
        List<ModelIssue> other = new ArrayList<>();
        for (ModelIssue issue : result.getIssues()) {
            String code = issue.getRuleCode();
            if (code != null && byRule.containsKey(code)) {
                byRule.get(code).add(issue);
            } else {
                other.add(issue);
            }
        }

        StringBuilder sb = new StringBuilder();
        sb.append("模型: ").append(path).append('\n');
        sb.append("元素=").append(model.getElements() == null ? 0 : model.getElements().size())
          .append(" 关系=").append(model.getRelations() == null ? 0 : model.getRelations().size())
          .append(" 图=").append(model.getDiagrams() == null ? 0 : model.getDiagrams().size())
          .append(" 视图=").append(model.getViews() == null ? 0 : model.getViews().size()).append('\n');
        sb.append("规则数=").append(picked.size()).append("  问题总数=").append(result.getIssues().size()).append("\n\n");

        for (ValidationRule r : picked) {
            List<ModelIssue> hits = byRule.get(r.getRuleCode());
            sb.append(String.format("%s %-8s 命中 %-3d %s%n",
                    r.getRuleCode(), String.valueOf(r.getSeverity()), hits.size(), r.getRuleName()));
            for (ModelIssue i : hits) {
                sb.append("    · ").append(i.getElementId())
                  .append(i.getDiagramId() == null ? "" : "  (图 " + i.getDiagramId() + ")")
                  .append("  ").append(i.getMessage()).append('\n');
            }
        }

        if (!other.isEmpty()) {
            sb.append("\n非本组问题（探针不应产生）: ").append(other.size()).append('\n');
            for (ModelIssue i : other) {
                sb.append("    · ").append(i.getStage()).append('/').append(i.getCode())
                  .append(' ').append(i.getElementId()).append(' ').append(i.getMessage()).append('\n');
            }
        }

        Files.writeString(Paths.get(out), sb.toString());
        System.out.println(sb);
        System.out.println("已写出: " + out);

        String resultOut = System.getProperty("ppr.result",
                "D:/huawang-daima/301/examples/par-pkg-req-rules/par-pkg-req-rules-result.json");
        MAPPER.writerWithDefaultPrettyPrinter().writeValue(Paths.get(resultOut).toFile(), result);
        System.out.println("明细已写出: " + resultOut);
    }
}
