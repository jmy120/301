package com.example.sysmlmodelchecker.service;

import com.example.sysmlmodelchecker.model.ValidationRule;
import com.example.sysmlmodelchecker.repository.RuleRepository;
import org.junit.jupiter.api.Test;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class RuleServiceSeedSyncTest {

    @Test
    void upgradesBuiltinMetadataAndPreservesCustomRule() {
        RuleRepository repository = mock(RuleRepository.class);
        RuleService service = new RuleService(repository);
        ValidationRule builtin = service.defaultRules().stream()
                .filter(r -> r.getRuleCode().equals("GEN-005")).findFirst().orElseThrow();
        builtin.setRuleVersion("1.3");
        builtin.setEnabled(false);
        builtin.setRuleName("旧规则名");
        builtin.setScript("旧脚本");
        ValidationRule custom = service.defaultRules().stream()
                .filter(r -> r.getRuleCode().equals("GEN-007")).findFirst().orElseThrow();
        custom.setRuleVersion("custom");
        custom.setRuleName("用户规则");
        custom.setScript("用户脚本");
        when(repository.findByRuleCode(any())).thenAnswer(invocation -> {
            String code = invocation.getArgument(0);
            return service.defaultRules().stream().filter(r -> r.getRuleCode().equals(code)).findFirst()
                    .map(r -> { r.setRuleVersion(code.equals("GEN-007") ? "custom" : "1.3"); return r; });
        });
        when(repository.findByRuleCode("GEN-005")).thenReturn(Optional.of(builtin));
        when(repository.findByRuleCode("GEN-007")).thenReturn(Optional.of(custom));

        assertEquals(service.defaultRules().size() - 1, service.syncSeedScripts());
        assertEquals("同一张图内不应有完全重复的图形视图", builtin.getRuleName());
        assertEquals("1.15", builtin.getRuleVersion());
        org.junit.jupiter.api.Assertions.assertFalse(builtin.isEnabled());
        assertEquals("用户规则", custom.getRuleName());
        assertEquals("用户脚本", custom.getScript());
        verify(repository, never()).save(custom);
    }
}
