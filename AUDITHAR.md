# HAR Audit 1.0 文件规范

本规范说明如何在 HAR 1.2 文件中保存审计输入、脚本、请求审计和文件报告。生产者可以在标准 HAR 或 Reqable 导出的抓包上添加扩展。审计数据由生成工具写入，Harcat 负责展示和复核。

[完整 HAR 样例](docs/examples/har-audit-1.0.har) · [下载原始 JSON](https://raw.githubusercontent.com/ceendev/harcat/ceen/docs/examples/har-audit-1.0.har) · [实现记录](https://github.com/ceendev/harcat/issues/1) · [在 Harcat 中复核](README.md#在-harcat-中复核)

样例使用合成数据。下文的字段路径从 `log` 或单条 `request` 开始，报告中的 `pointer` 统一以 `request` 为根。

[写入位置](#写入位置) · [字段与请求](#auditfield-与-requestaudit) · [结论与计数](#结论与计数) · [文件报告](#reportaudit) · [上下文与脚本](#上下文脚本和-html)

## 写入位置

保留 [HAR 1.2](https://github.com/ahmadnassri/har-spec/blob/master/versions/1.2.md#custom-fields) 的 `.har` 后缀、`log.version`、原始 `creator` 和所有已有字段，包括 Reqable 的 `_app`、`_uid`、`_id`、时间戳等。只增加 `_context`、`_script` 和 `_audit`。另存扩展文件，保留原始抓包。其他工具重新导出时可能丢弃这些扩展。

| 位置 | 数据 | 用途 |
| --- | --- | --- |
| `log._context` | `[{name, value}]` | 命名的输入快照 |
| `log._script` | `[{name, description?, source}]` | 可复用的 JavaScript 函数 |
| `log._audit` | `ReportAudit` | 文件信息、统计和问题清单直接放在这一层 |
| `log.entries[i].request._audit` | `RequestAudit` | **这一次**请求的标识、整体结论、URL 和正文审计 |
| `request._audit.url.host`、`request._audit.url.path` | 各为一个 `AuditField` | 域名和路径，均可带子字段 |
| `request._audit.postData[j]` | `AuditField` | 每个顶层请求体字段，可递归展开 |
| `request.headers[j]._audit`、`request.queryString[j]._audit` | `AuditField` | 对应数组中的这一个元素，即使名称和值均重复 |
| `AuditField.children[j]` | `AuditField` | 任意深度的子字段或计算依据 |

三个扩展字段可独立使用。允许只有上下文、脚本库或局部字段审计。完整文件报告使用 `log._audit.version = "1.0"`。缺少文件报告时可按已知的 1.0 结构读取局部扩展。遇到显式未知版本或损坏的扩展时，保留原始 HAR 浏览能力，提示受影响的部分并停用相应交互。

**生产顺序**　先建立每次请求和审计记录的对应关系，再写字段树，最后根据最终数组顺序生成问题引用和统计。同一 URL 的多次调用分别保存，不能用 URL、显示行号或“最后一次结果”代替请求标识。无法确定对应关系时保留原请求，在文件级 `errors` 中说明。

## AuditField 与 RequestAudit

下面的 TypeScript 描述 JSON 结构。`?` 表示可省略，`unknown` 仅限 JSON 值。协议共有三个核心对象。

```ts
interface AuditField {
  name?: string
  value?: unknown
  description?: string
  ownership?: string
  status?: "passed" | "failed" | "unaudited" | "unauditable" | "error"
  expected?: unknown
  inputs?: string
  algorithm?: string
  information?: string
  children?: AuditField[]
}

interface RequestAudit {
  id: string
  name: string
  platform?: string
  platformVersion?: string
  description?: string
  status?: AuditField["status"]
  information?: string
  url?: { host?: AuditField, path?: AuditField }
  postData?: AuditField[]
}
```

- `RequestAudit.id` 是文件内唯一的非空字符串，`name` 是可读名称。相同逻辑请求允许同名。`platform` 与 `ownership` 由生产者自由命名。
- 头和查询参数直接使用外层 `name`、`value`。其余节点用 `value` 表示实测值，`expected` 表示预期值。保留原始类型，区分缺省、`null`、`""`、`0`、`false` 和数字字符串。保留 JSON 数字精度，避免把大整数先转为有损浮点数。采集到的字符串标识符仍写成字符串。
- 主机审计写在 `request._audit.url.host`。路径审计写在 `request._audit.url.path`，它是一个对象。分段审计按路径原序放入 `path.children`。建议子项名称使用 `segment[0]`、`segment[1]`，部分覆盖时保留原段编号。例如 `/v1/orders` 只审计第二段，可写 `"path": {"children": [{"name":"segment[1]","value":"orders","status":"passed"}]}`。路径父项和第一段都将显示「审计缺失」。编码斜杠 `%2F` 保留在同一段。
- 查询参数只在 `request.queryString[i]._audit` 标注，请求头同理。保留同名项的原始顺序，无需另写 `url.query`。
- [HAR 1.2 的 request](https://github.com/ahmadnassri/har-spec/blob/master/versions/1.2.md#request) 中 `postData` 是可选项。要核对正文覆盖情况，请保存 `request.postData.mimeType`，并按格式提供 `text` 或 `params`。正文审计统一写在 `request._audit.postData`。不改写已保存的正文和编码。
- JSON 对象按同层原始键名对应，嵌套字段写入父项的 `children`。键名里的点号和方括号按字面匹配。数组元素按下标命名为 `[0]`、`[1]`。顶层数组可用 `$body` 的 `children` 标注元素。表单同名字段保留出现顺序并写出各自的值，以便只审计部分字段时准确对应。非结构化正文按 `$body` 整体展示。
- Cookie 通过实际存在的 `Cookie` 请求头审计，单个 Cookie 可以是子节点。不在 `entry` 本身、原始 `postData`、`params[]`、`cookies[]` 或 `response` 中挂载审计。响应可作为输入。没有对应原始元素时不伪造头或查询参数。
- 计算说明及脚本引用写在 `algorithm`。实测值、补充说明分别使用 `value`、`information`。无需额外的 `actual`、`message`、`encrypt` 或 `decrypt` 字段。

### 请求体与 multipart 表单

Harcat 优先读取非空的 `postData.params`。对于只有 `text` 的 `multipart/form-data` 表单，先检查 `postData.mimeType` 和请求头 `Content-Type` 中的 `boundary`。两处都省略分隔符时，尝试从首行识别并验证整份表单。分隔符冲突、正文截断或分段无法识别时，保留整段正文，审计表按 `$body` 展示，避免列出不完整的字段。

拆分后的表单保留字段顺序、重名项和空值。上传文件的字段值取文件名，文件内容仍保留在原始正文中。

### 整体审计与字段审计

如果能拆出原始字段，也提供了整体审计，可将名为 `$body` 的节点放入 `request._audit.postData`。例如表单依次包含 `sku=A`、`disk=25/64` 和 `notes=sample`，可以写成下列数组。

```json
[
  {
    "name": "$body",
    "status": "failed",
    "information": "整份表单校验失败",
    "children": [
      { "name": "disk", "value": "25/64", "status": "unaudited" },
      { "name": "checksum", "value": "computed" }
    ]
  },
  { "name": "sku", "value": "A", "status": "passed" }
]
```

- `$body` 父行保留整体结论，「值」显示 `-`。每个原始字段按实际顺序展示一次。直接标注的有效结论优先，缺少结论时再匹配 `$body.children`。示例中的 `sku` 显示「通过」，`disk` 显示「未审计」，开启文件审计时 `notes` 和 `checksum` 各计 1 项「审计缺失」。只有额外计算出的 `checksum` 带淡青色底纹。
- 整体结论不传给子项。报告仍按生产者写入的独立结论和原始指针统计。例如上面 `disk` 的引用是 `/_audit/postData/0/children/0`。避免对同一项重复写入结论。
- 如果正文顶层确实存在名为 `$body` 的字段，优先按字面字段匹配。顶层 JSON 数组仅用 `$body.children` 标注元素、没有整体信息时，沿用原有的元素列表。

### 复合字段示例

假设原始正文包含 `{"disk":"25/64"}`。如果需要分别展示可用空间和总容量，生产者可以在 `request._audit.postData` 中写入以下节点。

```json
{
  "name": "disk",
  "value": "25/64",
  "ownership": "复合字段",
  "status": "unaudited",
  "children": [
    { "name": "available", "value": 25, "description": "可用空间（MiB）" },
    { "name": "total", "value": 64, "description": "总容量（MiB）" }
  ]
}
```

父行显示 `25/64`，展开后两条子项带有淡青色底纹。启用缺失检查时，示例中父行计 1 项「未审计」，两个子字段各计 1 项「审计缺失」。如果父行也省略 `status`，则共计 3 项缺失。`ownership` 仅用于标注归属。省略 `children` 时，查看器保留原字符串，不根据斜杠或算法说明自行拆分。

### 同名参数示例

下面两个查询参数在展示和统计时各自保留结论。

```json
[
  { "name": "tag", "value": "new", "_audit": { "status": "passed", "expected": "new" } },
  { "name": "tag", "value": "new", "_audit": { "status": "failed", "expected": "sale", "information": "第二个标签应为 sale" } }
]
```

### 平台和版本

- `platform` 和 `platformVersion` 使用字符串，比较时去除两端空白。平台为空时，版本也按空处理。这类记录不计入平台统计，清除平台筛选后可见。
- 平台有效时，缺失或留空的 `platformVersion` 合并为 `""`，在该平台内匹配任意版本。例如选中 `Demo / 1.0`，会命中[示例文件](docs/examples/har-audit-1.0.har)中的第 1 条（`1.0`）和第 2 条（未指定版本）。其他平台即使也有 `1.0`，也需要单独勾选。

## 结论与计数

| `status` | 含义 | 问题清单 |
| --- | --- | --- |
| `passed` | 已核对并通过 | 只计数 |
| `failed` | 已核对但未通过 | `failed` |
| `unaudited` | 规则未完成或尚未执行 | `unaudited` |
| `unauditable` | 缺少独立依据，无法作出判断 | `unauditable` |
| `error` | 尝试执行时发生异常 | `errors` |

`unauditable` 和 `error` 必须用 `information` 说明原因。生产者只写上表的五种状态。「审计缺失」由查看器按请求字段逐项计算，无需在 `status`、`summary` 或问题清单中写入 `missing`。

生产者的 `summary` 只统计带有**独立结论**的字段。父项和子项的独立结论各计一次。没有独立结论时省略 `status`，Harcat 会将该字段列为审计缺失。整条请求的独立状态写入 `RequestAudit.status`，与字段统计分开。

### 审计缺失和未审计

存在 `log._audit` 时，Harcat 根据采集到的主机、每段路径、查询参数、请求头和请求体字段检查覆盖情况。字段缺少自己的有效结论时，查看器将其列为「审计缺失」。明确标注 `status: "unaudited"` 的节点才有「未审计」结论。

- 没有文件报告时，仍可读取局部审计，不计算缺失。
- 每层父项、数组元素、原始子字段和审计额外解析的子字段分别检查。只含说明或子项的父字段也计 1 项缺失。同一表单字段在「参数」和「请求体」中各显示一次，统计只计一次。
- 没有保存正文时，保留生产者报告中的结论。查看器无法推断未记录的字段，也不会用审计内容补造原始正文。

## ReportAudit

`log._audit` 直接包含以下字段。`producer` 标识生成审计数据的工具，`log.creator` 继续标识生成抓包的工具。日期采用带时区的 ISO 8601 字符串。

```ts
interface ReportAudit {
  version: "1.0"
  id: string
  name: string
  description?: string
  producer: { name: string, version?: string }
  startedDateTime?: string
  endedDateTime?: string
  information?: string
  summary: {
    requests: number
    passed: number
    failed: number
    unaudited: number
    unauditable: number
    errors: number
  }
  failed: { requestId: string, pointer?: string, information?: string }[]
  unaudited: { requestId: string, pointer?: string, information?: string }[]
  unauditable: { requestId: string, pointer?: string, information?: string }[]
  errors: { code?: string, requestId?: string, pointer?: string, information: string }[]
}
```

### 生成报告

1. `id` 标识本次审计。`summary.requests` 等于 `log.entries.length`，包括没有审计数据的请求。其余五个计数均为非负整数，分别统计有独立结论的**字段**，其中 `error` 对应 `summary.errors`。
2. 每个未通过、未审计、无法审计或异常的独立结论在对应清单中出现一次。保留空数组。按 `requestId` 指向 `RequestAudit.id`，按 `pointer` 指向该次请求中的字段审计对象。整条请求的问题只写 `requestId`，省略 `pointer`。文件级异常只进 `errors`，省略两者。给出 `pointer` 时必须给出 `requestId`。
3. 整条请求的五类数量根据 `RequestAudit.status` 分别计算。文件级异常、请求级问题不累加进字段计数，因此清单长度与字段数可以不同。读取端独立核对原始报告、引用与字段树。遇到重复 ID、失效引用或统计差异时保留原报告并提示，不静默改写或猜测匹配。

`pointer` 是以 **`request` 对象** 为根的 [RFC 6901 JSON Pointer](https://www.rfc-editor.org/rfc/rfc6901)，数组从 0 开始。段内 `~` 和 `/` 分别转义为 `~0` 和 `~1`。它定位审计节点，和原始正文内部的路径无关。

| 想定位的审计对象 | `pointer` |
| --- | --- |
| 域名 | `/_audit/url/host` |
| 路径的第一个子字段 | `/_audit/url/path/children/0` |
| 第三个请求头 | `/headers/2/_audit` |
| 第二个查询参数 | `/queryString/1/_audit` |
| 请求体首个节点的第三个子字段 | `/_audit/postData/0/children/2` |

### 用样例核对生产结果

[完整样例](docs/examples/har-audit-1.0.har) 有 3 次请求。`req-101` 的 12 个独立字段中，7 个通过、2 个未通过、1 个未审计、1 个无法审计、1 个异常。同 URL 的 `req-102` 整条未审计。第三条未提供审计数据。以下截取样例中的统计和未审计清单，两条引用分别对应一个字段和一条请求。

```json
{
  "summary": { "requests": 3, "passed": 7, "failed": 2, "unaudited": 1, "unauditable": 1, "errors": 1 },
  "unaudited": [
    { "requestId": "req-101", "pointer": "/headers/2/_audit" },
    { "requestId": "req-102" }
  ]
}
```

## 上下文、脚本和 HTML

以下为 `log` 的局部示例。两个数组的 `name` 都是非空字符串，在各自数组内唯一。`_context[].value` 可放任意 JSON 数据。`_script[].source` 是 JavaScript 函数表达式文本，可附加 `description`。1.0 只支持 JavaScript。

```json
{
  "_context": [
    { "name": "app", "value": { "currency": "CNY" } },
    { "name": "order", "value": { "unitPrice": 50 } }
  ],
  "_script": [
    { "name": "total", "description": "单价乘数量", "source": "function (unitPrice, quantity) { return unitPrice * quantity }" }
  ]
}
```

`description`、`information`、`inputs` 和 `algorithm` 支持文本、HTML 片段和局部 CSS。片段可用 `{{context.app.currency}}` 或 `{{log._context[0].value.currency}}` 读取路径。模板按文本转义插值，初始显示只读数据，不求值任意 JavaScript。交互代码可直接使用以下变量。

| 变量 | 内容 |
| --- | --- |
| `log` | 完整只读 HAR `log`，包括其他请求及其响应 |
| `context`、`script` | 按名称索引的上下文值和可调用函数，如 `context.order.unitPrice`、`script.total` |
| `entry`、`request`、`response` | 当前记录及其请求、响应 |
| `field`、`audit` | 当前字段（含从外层取得的 `name`、`value`）和当前层级审计对象 |

没有对应对象时变量为 `undefined`。例如文件级片段可用 `log.entries[0].response.status`。跨请求读取数据属于 1.0 范围，界面跳转协议暂缓。

以下展示样例中 `amount.algorithm` 解码后的内容。点击按钮时，片段自行调用脚本并显示结果。同步、异步、参数、返回值和异常处理由片段及函数自行约定，复核结果不覆盖原结论。

```html
<style>output{font-weight:bold}</style>
<button onclick="this.nextElementSibling.textContent = script.total(context.order.unitPrice, audit.children[1].value)">单价 × 数量</button>
<output></output>
```

**安全边界**　审计片段只在用户主动交互时执行代码。渲染环境须隔离样式和脚本，禁止访问宿主文件、网络、VS Code API 或修改原始数据。无法隔离时仅展示安全的静态内容。分享前检查整个文件，包括输入快照、原始报文和脚本，避免携带凭据或个人信息。

### Harcat 的片段运行环境

以下说明 Harcat 的实现范围。其他生产者可直接用上面的示例验证兼容性。

- 支持常见文本标签、列表、表格、`details`、按钮、输入框、下拉框及 `output`。局部 `<style>` 和内联样式支持简单选择器、颜色、字体、边框、间距和对齐。片段内的脚本标签、自动加载事件、外部资源、导航和文件选择控件会被过滤。模板只做属性和数组下标读取，插值结果按文本处理。
- 用户实际点击或编辑控件时，`onclick`、`oninput`、`onchange` 的代码在独立的 QuickJS 环境中运行。支持普通函数、Promise 与 `await`。可用 `this`、`event.target`、`nextElementSibling`、`previousElementSibling`、`document.getElementById` 和简单的 `document.querySelector`（标签、`#id`、`.class`）读写当前片段。可写回 `textContent`、`innerText`、表单值 `value` 和勾选状态 `checked`。
- 每次交互独立运行。只提供上述局部控件接口和只读数据，不提供浏览器或 Node.js 环境。外部请求、宿主文件、VS Code API、跨请求跳转均不可用。运行时间和内存受限，异常会在片段内提示。原始正文的「确认预览」是单独的功能。
- 表格与上下文保留大整数和高精度小数。脚本里超出 JavaScript 安全范围的整数字面量使用 `BigInt`，无法无损表示的小数字面量使用原始数字文本。数字字符串仍是字符串。
