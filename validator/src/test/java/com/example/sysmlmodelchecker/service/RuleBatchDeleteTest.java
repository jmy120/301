package com.example.sysmlmodelchecker.service;

import com.example.sysmlmodelchecker.model.ValidationRule;
import com.example.sysmlmodelchecker.repository.RuleRepository;
import org.junit.jupiter.api.Test;
import java.util.List;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class RuleBatchDeleteTest {
    @Test void deletesDistinctRulesTogether() {
        RuleRepository repo = mock(RuleRepository.class);
        ValidationRule a = new ValidationRule(), b = new ValidationRule();
        when(repo.findAllById(List.of(1L, 2L))).thenReturn(List.of(a,b));
        assertEquals(2, new RuleService(repo).deleteBatch(List.of(1L,2L,1L)));
        verify(repo).deleteAll(List.of(a,b));
    }
    @Test void missingRuleDoesNotDeleteAny() {
        RuleRepository repo = mock(RuleRepository.class);
        when(repo.findAllById(List.of(1L,2L))).thenReturn(List.of(new ValidationRule()));
        assertThrows(IllegalArgumentException.class, () -> new RuleService(repo).deleteBatch(List.of(1L,2L)));
        verify(repo, never()).deleteAll(anyIterable());
    }
    @Test void rejectsEmptyAndInvalidIds() {
        RuleRepository repo = mock(RuleRepository.class);
        RuleService service = new RuleService(repo);
        assertThrows(IllegalArgumentException.class, () -> service.deleteBatch(List.of()));
        assertThrows(IllegalArgumentException.class, () -> service.deleteBatch(List.of(-1L)));
        verifyNoInteractions(repo);
    }
}
