# Harcat CLI

在浏览器或终端查看 HTTP Archive（HAR）文件、请求详情和已有审计结果。支持标准 HAR、Reqable、[HAR Audit 1.0](https://github.com/ceendev/harcat/blob/ceen/AUDITHAR.md) 和 [HAR Audit 2.0](https://github.com/ceendev/harcat/blob/ceen/AUDITHAR2.0.md)。

需要 Node.js 22 或更高版本。

## 安装

```sh
npm install -g @suminwell/harcat
harcat --version
harcat capture.har
```

也可以直接运行 `npx @suminwell/harcat capture.har`，结束时运行 `npx @suminwell/harcat stop`。

## 在浏览器中查看

首次运行 `harcat capture.har` 会在后台启动 HTTP 服务并返回终端。桌面环境会尝试自动打开默认浏览器。通过 SSH 或在无桌面环境中运行时，把输出中的远程地址复制到能访问该主机的浏览器。防火墙需要允许访问该端口。

每次打开都会打印文件路径、大小、请求数、本机和远程地址、服务 PID 和停止命令。

```sh
harcat first.har
harcat "second file.har"
harcat status
harcat stop
```

同一用户的多个终端共用一个进程和端口。不同文件各有独立的随机链接，即使文件同名也能区分。重复打开未变更的文件会返回原链接。文件修改后请重新运行命令获取新链接。

- 双击请求行查看请求和响应。双击审计表中的父行可以折叠或展开子字段。点击「报告」列查看单条请求的待办。
- 在审计表或单条请求报告中，悬停在「值」或「预期值」上可查看并复制完整纯文本。浮窗保留换行，按原文显示 HTML 标签和模板表达式。按 `Esc` 收起浮窗。
- 点击「上下文」或「审计」打开独立标签页，双击正文或原始报文的模式栏可单独打开当前视图。
- 关闭浏览器不会停止服务。`harcat status` 查看当前服务和全部链接，`harcat stop` 停止当前用户的服务，所有链接随即失效。

**只在可信网络中使用。** 服务监听所有 IPv4 接口（`0.0.0.0`）的动态端口。HTTP 没有加密，任何能访问服务且持有完整链接的人都能读取整个 HAR，包括 Cookie、凭据和请求正文。分享前请脱敏，用完后及时停止服务。已下载的内容不会被撤回。

查看器资源随 npm 包提供。网页里的 HTML 正文采用静态预览，禁用脚本、表单和外部资源。审计复核需要主动操作，计算在浏览器的隔离环境中运行。

## 在终端中查看

下列命令只在本地读取文件或标准输入，不启动 HTTP 服务，也不执行 HAR 中的脚本。

| 命令 | 输出 |
| --- | --- |
| `harcat summary capture.har` | 请求总数、审计覆盖、独立字段结论、缺失数和待办数 |
| `harcat list capture.har` | 请求编号、方法、状态码、平台、主机和路径 |
| `harcat issues capture.har` | 每条待办的请求编号、状态和字段位置 |

三个命令均支持 `--json`。文件名为 `-` 时从标准输入读取。使用 `--help` 查看帮助。

```sh
harcat summary capture.har --json
harcat list - --json < capture.har
harcat issues capture.har --json > issues.json
```

JSON 输出包含 `result` 和 `warnings`。汇总中的 `requestCounts` 统计整条请求的独立结论，`fields` 统计字段结论。`missing` 逐个统计缺少有效结论的请求字段，包括父项和审计额外解析出的子项。比如 `disk` 和它的两个子字段都没有结论，就计 3 项缺失。`unaudited` 统计生产者明确标记的未审计项。普通 HAR 的审计统计为 `null`，问题列表为空。命令展示文件中已有的结论并核对覆盖范围，不能为普通 HAR 自动生成业务审计规则。

读取成功的退出码为 `0`，即使报告包含待办。参数错误、输入损坏或文件无法读取时退出码为 `2`，错误写入标准错误流。处理敏感数据时请留意输出中的主机、路径、字段名和数据提示。`list` 省略 URL 中的凭据、查询串和片段。

## 试用

下载[合成订单样例](https://raw.githubusercontent.com/ceendev/harcat/ceen/docs/examples/har-audit-2.0.example.har)后运行以下命令。

```sh
harcat summary har-audit-2.0.example.har
harcat har-audit-2.0.example.har
```

样例包含 3 次请求，2 次提供审计，12 项独立字段结论，22 项审计缺失，共 28 项待办。在浏览器中双击第一行，选择「请求体 → 审计」即可核对订单金额。也可用 [Harcat for VS Code](https://marketplace.visualstudio.com/items?itemName=suminwell.harcat) 打开同一个文件。

## License

Harcat CLI is distributed under GPL-3.0-only. It shares the reader maintained by [ceendev](https://github.com/ceendev/harcat), an independent project based on [HAR Analyzer by Matt Foulks](https://github.com/mfoulks3200/har-analyzer). Source files and bundled dependency licenses are included.
