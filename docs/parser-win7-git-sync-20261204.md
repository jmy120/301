# Win7 解析器源码同步

日期：2026-12-04。版本：0.1.0-win7.1。

本次以 `feature/validator-ui-20261204` 的提交 `fa732db2aa1df391c72f5df51128729cf78f1798` 为基线，将本地已验证 Win7 独立解析器同步到根目录；保留 validator、desktop 和 packaging 源码，不修改检验规则或界面行为。

## 包含的改动

- Node 12.22.12 x64 运行目标、CommonJS 解析库/CLI/后端 API、无全局 Web Crypto 的 UUID v4、旧运行时可用的内置模块导入。
- 固定 XML 依赖和构建依赖；通过 SHA-512 校验的可重建 Node 运行时；许可证与来源记录。
- 完整 URI 和 filePart 作用域的内部资源解析，resourceBindings/resourceModels、对应 Schema、脱敏样例和测试。
- 命令行、启动、自检、构建及便携包脚本；原始 Win7 虚拟机验证证据。
- 为新克隆调整开发脚本路径；私有模型测试改为通过 SYSML_MODEL_FIXTURE_ROOT 定位，缺少模型时明确跳过。
- 打包时只复制明确列出的部署文件，每次使用全新临时目录，防止 dist 中的本地模型审计文件混入 ZIP。
- 固定样例和验证 fixture 的字节内容，避免 Windows checkout 的换行转换破坏基准摘要。

## 本轮验证

- npm ci（本地缓存安装）和 npm run build 通过。
- 本地含三个业务模型的源码测试：88/88 通过；普通克隆路径：85 通过、3 个私有样例跳过、0 失败。
- Node 12 产物运行检查：24/24 通过，包括脱敏输入基准、编码、压缩归档、库绑定、CLI、路径及 API。
- test1.xml、test2.xml、MagicDraw 18.5 航天器模型：TypeScript 源码与 Node 12 CLI 输出一致，只排除随机模型 UUID。
- 新构建 dist/parser.cjs 的 SHA-256 为 `b8900737a7d7fd5bc760b394b0951ab96b0fd4df92a7d7346b93917c178c2d38`，与本地原 Win7 解析库相同。

历史 Win7 Professional SP1 x64 验收为 2026-11-25 的 27/27 通过，原报告保存在 verification/win7-runtime-report.json。本轮未重新启动 Win7 虚拟机，也未宣称完整桌面软件的安装或图形还原已重新验收。

## 构建和接入

见根目录 README。源码仓库不保存 node.exe、node_modules、便携 ZIP、业务模型、运行日志或虚拟机。Node 运行时可按固定摘要重新取得；脱敏自检无需原工程或业务模型。

本分支根目录服务是纯解析 API，不提供独立前端页面。完整软件应消费当前 CommonJS 构建 dist/server.cjs；现有 packaging 的 ESM 配方未在本次改写，完整桌面软件接入与安装包重建需另行验证。
