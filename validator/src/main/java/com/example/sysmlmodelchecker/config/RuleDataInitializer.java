package com.example.sysmlmodelchecker.config;

import com.example.sysmlmodelchecker.service.RuleService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

/**
 * 内置规则的启动期准备：
 * 1) 补齐缺失的规则（seedDefaults）；
 * 2) 把已有规则的求解脚本升级到当前内置版本（syncSeedScripts）；
 * 3) 内置规则替换时，被替代且非 custom 的旧规则随版本升级移除。
 *
 * <p>第 2 步是必需的：seedDefaults 只插入不更新，如果只做第 1 步，
 * 内置脚本的改动永远到不了已经建过库的环境。</p>
 */
@Component
public class RuleDataInitializer implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(RuleDataInitializer.class);

    private final RuleService ruleService;

    public RuleDataInitializer(RuleService ruleService) {
        this.ruleService = ruleService;
    }

    @Override
    public void run(ApplicationArguments args) {
        int added = ruleService.seedDefaults();
        int synced = ruleService.syncSeedScripts();
        int retired = ruleService.retireReplacedSeeds();
        // 规则内容是 2026-10-22 新加的字段，老库里是空的；单独补一遍，
        // 不跟脚本同步混在一起 —— 两者的判定条件不同（那个按版本号、这个按"是否空白"）。
        int described = ruleService.backfillDescriptions();
        if (added > 0) {
            log.info("规则库初始化：新增内置规则 {} 条", added);
        }
        if (synced > 0) {
            log.info("规则库初始化：已把 {} 条内置规则的求解脚本升级到当前版本（enabled 等设置保持不变）", synced);
        }
        if (described > 0) {
            log.info("规则库初始化：已为 {} 条内置规则补上规则内容", described);
        }
        if (retired > 0) {
            log.info("规则库初始化：移除 {} 条已被替换的内置规则", retired);
        }
        if (added == 0 && synced == 0 && described == 0 && retired == 0) {
            log.info("规则库初始化：内置规则已是最新，无需变更");
        }
    }
}
