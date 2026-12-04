# SysML parser Windows 7 适配版

目标环境：Windows 7 专业版 Service Pack 1，64 位。解析器版本：`0.1.0-win7.1`。

本分支将已于 2026-11-25 完成验证的 Win7 独立解析器源码同步到仓库根目录，同时保留 `feature/validator-ui-20261204` 的检验端、界面及桌面源码。最新解析器包含内部库 URI 绑定和资源内容输出，说明见 [内部资源解析记录](docs/parser-internal-resources-20261122.md)。

本次上传未重新修改解析语义，也未重新运行 Win7 虚拟机；下述 Win7 结果为已有验证证据。解析器的 Node 12 CommonJS 构建与完整桌面软件的旧 ESM 打包脚本是两套路径；接入完整软件时，应使用本分支 `npm run build` 的 `dist/server.cjs` 和 Node 12 运行时，不能假定旧 `packaging/bundle-parser-win7.mjs` 会自动保留所有适配。

范围：XML/XMI/mdzip 解析、ParsedModel 输出、解析器后端 API。不包含前端和模型校验模块。

## 在目标机使用

开发机执行后文步骤生成 `sysml-parser_win7_portable.zip`，解压到目标机可写目录。无需安装 Node.js、npm、Java 或构建工具，也无需联网。保留目录结构。运行时二进制、依赖目录、构建产物和便携 ZIP 不提交到 Git。

在命令提示符中执行（路径含空格时加双引号）：

```bat
parse.cmd "D:\模型\test.mdzip" "D:\模型\test.parsed.js"
parse.cmd "D:\模型\test.xml" "D:\模型\test.json" json
```

第一个命令保持原有 ES module 导出格式（默认导出及 `parsedModel` 具名导出）；第二个输出纯 JSON。输出文件的父目录须已存在。成功返回 0，错误返回 1。

作为库调用，使用随包运行时执行 CommonJS 脚本：

```js
const fs = require('fs');
const { parseModelInput } = require('./dist/parser.cjs');
const model = parseModelInput(fs.readFileSync('test.mdzip'), 'test.mdzip');
console.log(model.statistics);
```

如需原有解析 API，运行 `start-parser.cmd`，默认监听 `http://127.0.0.1:3000`。支持 `/health`、模型导入、模型树、元素/图查询、`export.js` 导出。服务不提供页面。可通过 `set PORT=3001` 调整端口。无需运行 API 即可使用命令行或解析库。

## 适配内容

- 使用 Node.js 12.22.12 Windows x64，它的平台支持表列出了 Windows 7；说明保存在 `runtime/NODE-BUILDING.md`。
- 使用 esbuild 将解析器及其 XML 依赖打包为 Node 12.22 可执行的 CommonJS，转换新版语法。
- 通过 `crypto.randomBytes` 生成 RFC 4122 v4 UUID，替代全局 `crypto.randomUUID()`。
- 替换旧 Node 不支持的 `node:` 内置模块导入，移除 CLI 顶层 await。
- 保持 ParsedModel v1.2.0 输出结构，固定 XML 解析依赖为原工程使用的版本；随机模型 UUID 仍会在每次解析时变化。
- Node 12 已结束维护；本运行时用于 Win7 兼容部署，后续应单独维护此兼容分支。

## 验证状态与虚拟机验证

虚拟机可以用于验证。应安装 Windows 7 **专业版 SP1 64 位**，验证期间不使用系统预装 Node；整个便携包通过共享文件夹或压缩包传入后，在虚拟机本地磁盘解压执行。记录系统版本、补丁、虚拟机软件版本、CPU 和内存配置。

1. 双击 `verify-win7.cmd`。脚本使用内置 Node 12，测试 XML/XMI、存储/压缩 mdzip、内部资源、UTF-16/Latin-1、UUID、中文及空格路径、CLI 导出、失败退出码和解析 API。
2. 查看 `verification/runtime-report.json`：`failed` 应为 0，`win7KernelAndX64` 应为 true，并人工确认 `osDetails` 显示专业版、SP1、64 位。报告中只有去掉随机模型 UUID 后的结果与原版完全一致才算通过。
3. 在虚拟机中使用实际业务模型运行 `parse.cmd`，核对导出结果及大模型的内存、耗时；脚本附带的脱敏样例不能替代业务验收。
4. 若 `runtime\node.exe --version` 在脚本开始前就启动失败，记录弹窗及缺失 DLL 名称；检查系统补丁和微软运行库。此时应判定该目标机尚未通过，不能以开发机检查代替。

已于 2026-11-25 在 VirtualBox 7.0.10 中完成 Windows 7 专业版 SP1 x64 验证，27 项检查全部通过，包含 3 个实际业务模型；未额外安装 Node、Java、Guest Additions 或微软运行库。报告见 `verification/win7-runtime-report.json`，详细记录见 `verification/ADAPTATION-REPORT.md`。随包脱敏基准为 24 项；虚拟机额外加入 3 个仅供本地验证的业务模型，因此验收报告为 27 项。业务模型不放入交付包。

## 开发机重新构建

构建和源码回归在现代 Windows + Node.js 24 上执行，**不在 Win7 上执行**：

```bat
npm ci
npm test
npm run build
node scripts\prepare-runtime.mjs
runtime\node.exe scripts\verify-runtime.cjs
node scripts\package.mjs
node scripts\verify-package.mjs
```

`npm ci`、测试与构建在现代 Node.js 24 下执行；`prepare-runtime.mjs` 下载并校验固定 Node 12 分发包，也可离线使用 `downloads/node-win-x64-12.22.12.tgz`。许可证、来源说明和 11 个脱敏样例的历史基准随源码保存。`package-lock.json` 固定全部依赖。

普通克隆不包含业务模型，`npm test` 中 3 个真实模型用例会明确跳过。拥有本地验证模型时，设置 `SYSML_MODEL_FIXTURE_ROOT` 指向包含 `export/test1.xml`、`export/test2.xml` 和航天器 mdzip 的模型目录，再运行测试：

```powershell
$env:SYSML_MODEL_FIXTURE_ROOT = 'E:\301\模型'
npm test
node_modules\.bin\tsx.cmd scripts\verify-real-models.ts
```

真实模型始终只从本地读取，不进入源码或便携包。`scripts/prepare-verification.ts` 可选地重新对比当前 TypeScript 源码与 CommonJS bundle，并刷新脱敏基准；历史 Win7 结果保存在 `verification/win7-runtime-report.json`，刷新基准后须重新验证目标系统，不能沿用历史结果作为新版本验收。

运行时下载来源、SHA-512 完整性摘要、node.exe SHA-256 见 `runtime/provenance.json`。本次因 nodejs.org 域名无法解析，从 npm 的 `node-win-x64@12.22.12` 分发包提取运行时，并校验 npm 发布摘要；Node 许可证和平台说明取自 Node.js 官方源码仓库。
