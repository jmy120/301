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
 * 临时诊断工具：只跑 SEQ-001/002/003/005/006/007/008/009/010，输出每条规则的命中对象，
 * 用于核对顺序图示例模型。不参与常规回归。
 */
class SeqRulesProbe {

    private static final ObjectMapper MAPPER = JsonMapper.builder().build();

    @Test
    void dumpSeqRuleHits() throws Exception {
        String path = System.getProperty("seq.model", "D:/huawang-daima/301/examples/seq-rules/seq-rules.parsed.json");
        String out = System.getProperty("seq.out", "D:/huawang-daima/301/examples/seq-rules/_seq_hits.txt");

        ParsedModel model = MAPPER.readValue(Files.readAllBytes(Paths.get(path)), ParsedModel.class);

        List<ValidationRule> all = new RuleService(null).defaultRules();
        List<ValidationRule> seq = new ArrayList<>();
        for (ValidationRule r : all) {
            String code = r.getRuleCode();
            if (code != null && code.startsWith("SEQ-")) {
                seq.add(r);
            }
        }
        seq.sort((a, b) -> String.valueOf(a.getRuleCode()).compareTo(String.valueOf(b.getRuleCode())));

        ModelValidationService svc = new ModelValidationService(null);
        ValidationResult result = svc.validate(model, seq);

        Map<String, List<ModelIssue>> byRule = new LinkedHashMap<>();
        for (ValidationRule r : seq) {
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
        sb.append("SEQ 规则数=").append(seq.size()).append("  问题总数=").append(result.getIssues().size()).append("\n\n");

        for (ValidationRule r : seq) {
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
            sb.append("\n非 SEQ 问题（本探针不应产生）: ").append(other.size()).append('\n');
            for (ModelIssue i : other) {
                sb.append("    · ").append(i.getStage()).append('/').append(i.getCode())
                  .append(' ').append(i.getElementId()).append(' ').append(i.getMessage()).append('\n');
            }
        }

        Files.writeString(Paths.get(out), sb.toString());
        System.out.println(sb);
        System.out.println("已写出: " + out);

        String resultOut = System.getProperty("seq.result", "D:/huawang-daima/301/examples/seq-rules/seq-rules-result.json");
        MAPPER.writerWithDefaultPrettyPrinter().writeValue(Paths.get(resultOut).toFile(), result);
        System.out.println("明细已写出: " + resultOut);
    }
}
