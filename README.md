# Codex_SuperSwarm

**v0.1 · Windows Demo**　两名执行者并行处理任务，一名验收者独立复核。出错时只退回对应的任务。看板会保留每次提交、退回理由和验收依据。

![SuperSwarm 协作看板，B 已通过，A 正在修订](examples/board.png)

本例让 A 检查吞吐变化，B 比对并发参数。第 6 条消息中，验收者指出初稿用了未完成的估算值。点击播放，观察 A 如何从 12% 的估算改为 5% 的最终结果，B 的已通过版本保持不变。**压测数值为演示样本**，随仓库提供的[脱敏记录](examples/native-run.json)来自一次真实的 Codex 子代理协作。

## 1　先看回放

已打包的 Demo 可直接用浏览器打开 `SuperSwarm.html`。从源码生成回放需要 Node.js 22.13+，推荐 Node.js 24。请在仓库根目录用 PowerShell 执行。

```powershell
npm.cmd run demo
Start-Process .\dist\SuperSwarm.html
```

离线模式无需安装依赖、登录或调用模型。点击节点筛选消息，展开「查看依据」核对原始数据。拖动时间轴回放任务状态。「运行事件」展示整轮 App Server 的状态变化，成员编号按首次出现顺序分配。

## 2　实际跑一轮

使用已登录的 Codex CLI，需要原生子代理和 MCP 能力。先确认 `codex` 和 `node` 在 PATH 中。

```powershell
npm.cmd run probe
npm.cmd run native
```

- `probe` 用临时配置握手并查询默认能力。不会启动模型任务。
- **`native` 会消耗模型额度。** 它在临时目录启动自己的 Codex App Server，以只读沙箱运行固定演示。使用本机登录与现有 Codex 策略，仅向当前进程登记源码里的 Skill 和本地 MCP 服务。不会接管已有聊天或永久安装插件。
- 终端出现 `Live board` 后，在本机浏览器打开后面的完整地址。地址包含随机访问路径，请勿转发。任务结束时本地服务退出，成功后在 `dist/SuperSwarm-native.html` 写入本次回放。失败时已有的导出文件仍是上次记录。
- 回放中的角色和验收内容由协调者登记。独立的运行事件来自 App Server。只有实际观察到三个成员活动、两次不同成员跟进，并验证 B 首版通过、A 退回与第二版通过，脚本才导出。模型调度存在差异，可能无法满足这套演示条件。最长运行约五分钟，可按 Ctrl+C 请求中断。

## 3　作为本地插件安装

这一步可选，会添加个人市场并启用插件。仓库目录需要保留。以下命令使用 npm 安装的 Codex CLI。如果 PATH 中只有桌面版自带的 `codex.exe`，请将命令里的 `codex.cmd` 换成 `codex.exe`。

```powershell
codex.cmd plugin marketplace add (Get-Location).Path
codex.cmd plugin add super-swarm@superswarm-local
codex.cmd plugin list --marketplace superswarm-local --json
```

重启桌面应用，新建本地对话，选中 **SuperSwarm**，再输入以下请求。

> 运行 SuperSwarm 演示。派发两名原生执行者和一名独立验收者，只对未通过的任务返工，并打开本次看板。

只想看模拟样例时，输入「用 SuperSwarm 打开内置示例回放，不调用子代理」。手动打开会话面板时默认显示模拟样例。点击「连接任务」并输入协调者返回的 `runId` 可绑定指定任务。面板会定时刷新，不默认选择其他会话的最新记录。若客户端不提供面板，可请求用 `swarm_read` 汇总，或使用上面的独立运行方式。

需要卸载时，可用下面两条命令移除插件和专用市场。

```powershell
codex.cmd plugin remove super-swarm@superswarm-local
codex.cmd plugin marketplace remove superswarm-local
```

## 4　验证和边界

```powershell
npm.cmd test
npm.cmd run check:plugin
npm.cmd ci --ignore-scripts
npm.cmd run check:ui
```

前两项不依赖 npm 包。安装测试使用临时 Codex 配置，检查插件、Skill、四个 MCP 工具、thread 入口和 HTML 资源读取。界面测试使用 Playwright Core 与本机 Edge，也可设置 `$env:BROWSER_CHANNEL='chrome'`。Node.js 可能提示其内置 SQLite API 仍处于实验阶段。

- Windows 验证环境为 Node.js 24.14。插件隔离安装测试在桌面内置运行时 0.178.0-alpha.5 和 npm CLI 0.177.4 上通过。原生协作使用前者。已验证独立实时页面和沙箱内两个模拟宿主面板的任务隔离。**尚未实点 Codex 桌面客户端的会话侧面板。**
- 本版限定两个任务。协调者使用原生子代理转交消息，MCP 管理本地记录。Monitor 依据任务状态提示待办。它不会在后台唤醒成员或自动审批。任务状态不代表进程在线，回放不会重复执行工作。
- 插件使用本地 SQLite，按 `SUPERSWARM_DATA`、`PLUGIN_DATA`、`~/.codex-superswarm` 的顺序选择数据目录。运行 ID 用于定位记录，不提供跨用户权限隔离。只提交可分享的摘要与证据，勿写入凭据或私聊。独立演示的临时数据库随进程退出清理。

## English quick start

SuperSwarm coordinates two native Codex workers and an independent reviewer. The included example uses synthetic benchmark data. Run `npm run demo` and open `dist/SuperSwarm.html` for an offline replay. Run `npm run native` for a new model-backed exercise using your Codex allowance. The terminal prints a temporary loopback URL. No runtime packages are required beyond Node.js 22.13+ and, for live runs, an authenticated Codex CLI.

See [Codex subagents](https://learn.chatgpt.com/docs/agent-configuration/subagents), [App Server](https://learn.chatgpt.com/docs/app-server), [plugin packaging](https://developers.openai.com/plugins/build/plugins) and [MCP Extensions](https://developers.openai.com/plugins/build/extensions).
