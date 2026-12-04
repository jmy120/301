# 受限 Node 规则运行时

此目录为可选 `rule.engine=node` 引擎提供离线依赖。默认引擎仍为 `graal`。

## 已锁定依赖

| 包 | 版本 | 许可证 |
| --- | --- | --- |
| lodash | 4.17.21 | MIT |
| dayjs | 1.11.19 | MIT |

许可证文本随各包 `LICENSE` 文件一起交付。安装依赖只允许在开发/构建机上运行：

```powershell
npm --prefix packaging/rule-runtime ci --ignore-scripts --no-audit --no-fund
```

目标机器不运行 npm，不下载依赖。禁止通过修改脚本运行时随意新增包；新包需先审计其代码、传递依赖、原生插件和许可证，更新锁文件和白名单后再构建。

## 边界

- 只暴露 `require('lodash')` 和 `require('dayjs')`，Node 内置模块、其他包和 `node:` 前缀全部拒绝。
- 用户脚本没有 `process`、`global`、`Buffer`、定时器、`fetch`、DOM 或动态字符串代码生成能力。
- 规则与导出函数均有超时；Java 侧还有读取超时与强制进程终止。进程默认堆上限 128 MB，可按配置调整。
- 一个校验会话使用一个短生命周期 Node 进程。`vm` 正常捕获的超时可继续下一候选；进程无响应或崩溃时强制终止，当前会话余下候选记脚本错误。
- 支持同步 CommonJS、`main`、命名函数、表达式；不支持 async/Promise。
- Win7 随包 Node 为 12.22.12，语法上限 ES2019，不支持 `?.` 和 `??`。现代语法优先使用默认 Graal。

## 开启

交付配置中已固定 worker、模块目录和白名单，仅将 `rule.engine=graal` 改为 `rule.engine=node`。出现不兼容时改回 `graal`，不要改成自研 `self` 来运行 CommonJS。
