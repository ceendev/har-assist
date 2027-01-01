# Har Assist CLI

在终端读取 HTTP Archive（HAR）文件，查看请求和已有审计结果。支持标准 HAR、Reqable、[HAR Audit 1.0](https://github.com/ceendev/har-assist/blob/ceen/AUDITHAR.md) 和 [HAR Audit 2.0](https://github.com/ceendev/har-assist/blob/ceen/AUDITHAR2.0.md)。

需要 Node.js 22 或更高版本。工具在本地只读解析文件，不上传抓包数据，不执行 HAR 中的脚本。

## 安装

```sh
npm install -g har-assist
har-assist --version
har-assist summary capture.har
```

也可以直接运行 `npx har-assist summary capture.har`。在项目中使用时，运行 `npm install --save-dev har-assist` 可将版本写入项目依赖。

## 命令

| 命令 | 输出 |
| --- | --- |
| `har-assist summary capture.har` | 请求总数、审计覆盖、独立字段结论、缺失数和待办数 |
| `har-assist list capture.har` | 请求编号、方法、状态码、平台、主机和路径 |
| `har-assist issues capture.har` | 每条待办的请求编号、状态和字段位置 |

三个命令均支持 `--json`。文件名为 `-` 时从标准输入读取。使用 `--help` 查看帮助。

```sh
har-assist summary capture.har --json
har-assist list - --json < capture.har
har-assist issues capture.har --json > issues.json
```

JSON 输出包含 `result` 和 `warnings`。汇总中的 `requestCounts` 统计整条请求的独立结论，`fields` 统计字段结论。`missing` 表示实际字段的审计缺失数，`unaudited` 表示生产者明确标记的未审计数。普通 HAR 的审计统计为 `null`，问题列表为空。命令展示文件中已有的结论并核对覆盖范围，不能为普通 HAR 自动生成业务审计规则。

读取成功的退出码为 `0`，即使报告包含待办。参数错误、输入损坏或文件无法读取时退出码为 `2`，错误写入标准错误流。处理敏感数据时请留意输出中的主机、路径、字段名和数据提示。`list` 省略 URL 中的凭据、查询串和片段。

## 试用

下载[合成订单样例](https://raw.githubusercontent.com/ceendev/har-assist/ceen/docs/examples/har-audit-2.0.example.har)后运行以下命令。

```sh
har-assist summary har-audit-2.0.example.har
```

样例包含 3 次请求，2 次提供审计，12 项独立字段结论，17 项审计缺失，共 23 项待办。需要查看正文树、原始报告或交互式复核时，可用 [Har Assist for VS Code](https://marketplace.visualstudio.com/items?itemName=yeceen.har-assist) 打开同一个文件。

## License

Har Assist CLI is distributed under GPL-3.0-only. It shares the reader maintained by [ceendev](https://github.com/ceendev/har-assist), an independent project based on [HAR Analyzer by Matt Foulks](https://github.com/mfoulks3200/har-analyzer). Source files and bundled dependency licenses are included.
