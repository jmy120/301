# 模型校验模块

Java 17 / Spring Boot 校验端及 Web 界面，消费解析端的 ParsedModel JSON。当前包含90条内置规则（脚本种子1.15）、GraalJS规则执行、可视化规则编排、校验记录与报告，以及基于源视图数据的SVG图查看器。

本次同步界面版本为 `渲染 2026-12-04-18`。图查看器保留源几何，支持临时调整、撤销重做和导出；矩阵/表格内容及部分源数据缺失的展示仍有边界，不能视为全图像素一致。

## 开发运行

使用JDK 17，在本目录运行 `./mvnw test`、`./mvnw spring-boot:run` 或 Windows 下的 `mvnw.cmd`。先准备MySQL数据库 `sysml_checker`，通过环境变量 `DB_USERNAME`、`DB_PASSWORD` 设置账号密码；也可通过Spring标准配置覆盖数据源。源码不携带本机密码。

默认校验服务为8080，解析端地址为 `http://localhost:3000`，可通过 `parser.base-url` 覆盖。XML/mdzip语义解析由根目录解析端负责；本模块只从源文件补充显示元数据。前端位于 `src/main/resources/static/`。

## 验证

前端单元测试：`node --test src/test/js/*.test.cjs`（Windows PowerShell需先用Get-ChildItem展开文件列表）。离线工具：`node tools/issue-filter-test.cjs`、`node tools/target-type-test.cjs`、`node tools/target-source-check.cjs`。部分集成测试需要另行安装根目录Node依赖、`../packaging/rule-runtime`依赖或提供外部真实模型；未提供的可选真实模型用例会跳过。类型清单对账还受解析端版本影响，本分支保留主分支解析端；同步时发现的清单来源差异见 `docs/源码同步验证-20261204.md`。

默认规则引擎为GraalJS，旧self与受限Node执行器保留兼容；参见 `docs/graaljs-migration.md`。受限Node引擎依赖在 `../packaging/rule-runtime` 执行 `npm ci` 安装。

## 桌面交付

`../desktop/` 包含WinForms/WebView2桌面壳源码和图标，`../packaging/` 包含装配及Inno Setup脚本。构建脚本仍有开发机路径，使用其他机器构建需调整路径，并另行准备JRE、Node、WebView2固定版及系统前置组件；运行时和安装包二进制不随Git源码提交。

Win7脚本包含安装前显式释放两个系统补丁和.NET Framework 4.8的修复。此次Git同步不重新生成安装包，也不代表在干净Win7环境完成安装验收。
