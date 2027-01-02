# HAR Audit 2.0 文件规范

[TypeScript 定义](docs/examples/har-audit-2.0.d.ts) · [完整订单样例](docs/examples/har-audit-2.0.example.har) · [仅含上下文的样例](docs/examples/har-audit-2.0.context-only.har)

HAR Audit 2.0 借用 [HAR 1.2](https://github.com/ahmadnassri/har-spec/blob/master/versions/1.2.md) 的原生 `comment` 字符串保存审计数据。每个结论跟随对应的抓包对象，重排或删除记录、同名请求头、同名查询参数后仍能对应原来的数据。生成工具保留完整报文、原始备注和 Reqable 元数据，另存审计文件。Harcat 只读打开文件。

[识别条件](#如何开启审计模式) · [写入位置](#存放位置) · [对象定义](#字段定义) · [统计](#解析与统计) · [样例结果](#样例的预期结果) · [旧版 1.0 规范](AUDITHAR.md) · [实现进度](https://github.com/ceendev/harcat/issues/2)

## 如何开启审计模式

以下四项都满足时，查看器开启审计模式并立即检查审计缺失。缺少任意一项都不会触发本协议的审计模式。

1. `log` 自身包含 `version`，HAR 版本大于或等于 `1.2`。
2. `log.comment` 能一次解析为 JSON 对象。数组、`null`、数字、布尔值和字符串均不符合。
3. 解析出的对象直接包含 `engine`，值严格等于字符串 `"AUDITHAR"`。区分大小写，前后空格也会导致匹配失败。
4. 同一对象直接包含 `version`，审计协议版本大于或等于 `2.0`。

协议标识只需在文件级 `Audit` 中填写一次。无须报告、上下文、脚本、请求编号或任何已有结论。其他审计字段缺失或损坏时，分别处理对应字段，继续检查实际采集的主机、路径段、查询参数、请求头和正文。更高版本同样开启审计模式，查看器读取能识别的内容。

### 版本比较与识别示例

两个版本号沿用字符串格式。按点分隔的非负整数逐段比较，缺少的末尾段按零处理。例如 `"1.10"` 高于 `"1.2"`，`"2.0.0"` 等于 `"2.0"`。缺少版本、版本格式无效或任一版本低于下限，均不开启本协议的审计模式。普通 HAR 和 Reqable 仍可查看原始备注，HAR Audit 1.0 沿用原协议独立识别。

| `log.version` | `log.comment` 解码结果 | 开启审计模式 | 原因 |
|---|---|---|---|
| `"1.2"` | `{"engine":"AUDITHAR","version":"2.0"}` | 是 | 标识匹配，两个版本都达到下限 |
| `"1.10"` | `{"engine":"AUDITHAR","version":"2.1"}` | 是 | 标识匹配，两个版本都高于下限 |
| `"1.2"` | `{"engine":"AUDITHAR","version":"3.0"}` | 是 | 审计版本没有上限 |
| `"1.2"` | `{"version":"2.0"}` | 否 | 缺少协议标识 |
| `"1.2"` | `{"engine":"audithar","version":"2.0"}` | 否 | 标识大小写不符 |
| `"1.2"` | `{"engine":"OTHER","version":"3.0"}` | 否 | 其他协议 |
| `"1.1"` | `{"engine":"AUDITHAR","version":"3.0"}` | 否 | HAR 版本过低 |
| `"1.2"` | `{"engine":"AUDITHAR","version":"1.99"}` | 否 | 审计版本过低 |
| 缺少 | `{"engine":"AUDITHAR","version":"2.0"}` | 否 | 缺少 HAR 版本 |
| `"1.2"` | `{"engine":"AUDITHAR"}` | 否 | 缺少审计版本 |
| `"1.2"` | `[{"engine":"AUDITHAR","version":"2.0"}]` | 否 | 解码结果是数组 |

### 写入 HAR

HAR 的 `comment` 类型是字符串。生产者将审计对象序列化一次，赋给对应节点的 `comment`，再序列化整份 HAR。下面是 `log` 中开启审计模式所需的两个字段。

```json
{
  "version": "1.2",
  "comment": "{\"engine\":\"AUDITHAR\",\"version\":\"2.0\"}"
}
```

- `JSON.parse(log.comment)` 得到 `Audit` 对象。内层 `comment` 保存原始纯文本备注，按原样展示、搜索和复制。文件备注可在报告页查找，请求和字段备注可在主列表搜索。备注为空字符串时可原样保留。即使内层备注看起来像 JSON，也不再解码。
- 所有生产工具都在文件级 `Audit` 中写入同一个标识 `"AUDITHAR"`。只在 `log.engine`、`producer`、单条记录或请求中写入这个标识均无效。

### 从 1.0 迁移

1. 先保存每个要写入的节点的原始备注，再将它放入相应审计对象的 `comment`。保留文件原有的 `log.version` 和 `log.creator`。
2. 将文件级上下文和脚本分别写到 `Audit.context` 和 `Audit.scripts`。请求编号、名称、平台和版本写到 `AuditEntry`。主机、路径和请求级结论写到 `AuditRequest`。请求体的字段树写到 `AuditPost.fields`。
3. 将请求头和查询参数的审计写到对应元素。将异常码写入所属节点的 `code`，无法归属的异常放入 `Audit.errors`。无须维护问题清单、数组下标、指纹或统计快照。
4. 输出 2.0 时不再写入 1.0 的 `_context`、`_script`、`_audit`。如果两种格式同时存在，满足上述识别条件时优先使用 2.0，避免重复统计。没有有效 2.0 声明时，按原有规则读取 1.0、标准 HAR 和 Reqable。

## 存放位置

下表中每条请求均来自 `log.entries[i].request`。`postData` 是该请求的一个可选对象。

| HAR 节点 | 解码后的类型 | 用途 |
|---|---|---|
| `log.comment` | `Audit` | 文件声明、上下文、脚本、文件级结论与异常 |
| `log.entries[i].comment` | `AuditEntry` | 交互编号、名称、平台和版本 |
| `log.entries[i].request.comment` | `AuditRequest` | 请求级结论、主机和路径 |
| `log.entries[i].request.postData.comment` | `AuditPost` | 请求体的字段树、整段正文审计和原始正文备注 |
| `log.entries[i].request.headers[j].comment` | `AuditField` | 当前请求头 |
| `log.entries[i].request.queryString[j].comment` | `AuditField` | 当前查询参数 |
| `log.entries[i].response.comment` | `AuditResponse` | 预留 |
| `log.entries[i].response.headers[j].comment` | `AuditField` | 预留 |

响应侧保留原有备注，不参与缺失检查。保留 Reqable 的 `_uid`、`_id` 等已有字段。2.0 的审计数据只写入原生 `comment` 字段。

## 字段定义

下列接口描述解码后的对象。`?` 代表可省略。`JsonValue` 和 `AuditStatus` 是值类型。

```ts
type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue }
type AuditStatus = "passed" | "failed" | "unaudited" | "unauditable" | "error"

/** log.comment */
export interface Audit {
  /** 文件级协议标识，严格匹配大写字符串。 */
  engine: "AUDITHAR"
  /** 审计版本按数字分段比较。标识匹配且 log.version >= 1.2、此版本 >= 2.0 时开启审计。 */
  version: string
  id?: string
  name?: string
  producer?: { name: string, version?: string }
  startedDateTime?: string
  endedDateTime?: string
  context?: { name: string, value: JsonValue }[]
  scripts?: { name: string, source: string, description?: string }[]
  status?: AuditStatus
  description?: string
  information?: string
  errors?: { code?: string, information: string }[]
  comment?: string
}

/** log.entries[i].comment */
export interface AuditEntry {
  id: number
  name?: string
  platform?: string
  platformVersion?: string
  comment?: string
}

/** log.entries[i].request.comment */
export interface AuditRequest {
  status?: AuditStatus
  code?: string
  description?: string
  information?: string
  url?: { host?: AuditField, path?: AuditField }
  comment?: string
}

/** log.entries[i].request.postData.comment */
export interface AuditPost {
  /** 根字段及可选的 $body 整体结论。 */
  fields?: AuditField[]
  comment?: string
}

/** 请求头和查询参数各自的 comment，以及 URL、正文和递归子项。 */
export interface AuditField {
  name?: string
  value?: JsonValue
  expected?: JsonValue
  ownership?: string
  description?: string
  inputs?: string
  algorithm?: string
  information?: string
  status?: AuditStatus
  code?: string
  children?: AuditField[]
  comment?: string
}
```

### 文件

`Audit.engine` 和 `Audit.version` 必填，分别标识协议和协议版本。`id` 标识本次审计任务，`producer` 标识生成审计的工具，`log.creator` 继续记录原抓包工具。起止时间使用带时区的 ISO 8601 字符串。文件级 `status` 仅表示生产者独立给出的结论，不参与请求或字段计数。`errors` 只收录无法归属到具体节点的文件级异常。

`context`、`scripts` 中的名称分别在各自数组内唯一。脚本源为 JavaScript 函数表达式字符串。上下文可按 `{{context.app.currency}}` 引用。交互片段可在用户点击后调用 `script.total(context.order.unitPrice, audit.children[1].value)`。脚本由隔离环境执行，打开文件不会运行脚本，复核结果不会覆盖原始结论。

片段可用的只读对象包括 `log`、`entry`、`request`、`response`、`field` 和 `audit`。前四项保留 HAR 中的原始结构，包括字符串形式的 `comment`。可通过 `log.entries` 读取其他请求。`field` 包含实测名称和值，`audit` 为当前已解码的审计对象。可用的模板语法、局部 CSS 和执行限制参见[脚本和 HTML](AUDITHAR.md#上下文脚本和-html)。

### 交互与请求

每条记录分配一个从 1 开始、文件内唯一的正整数 ID。排序或删除后不重新编号。列表、Inspector 与报告使用同一显示 ID，优先采用有效的 `AuditEntry.id`，其次取 Reqable 的 `entry._id`，最后用原始顺序编号。无效或重复的审计 ID 会提示数据异常。平台为空时忽略版本，平台有效而版本为空时匹配该平台内任意版本。

显示编号只用于阅读。重复的 Reqable 编号，或占用了无编号记录原始序号的 Reqable 编号，会回退到原始序号。如果原始序号已被有效的审计 ID 占用，查看器会分配最小的可用正整数。编号冲突不会合并请求或改变原始数据。

`AuditEntry` 仅标识交互。请求的独立结论在 `AuditRequest.status` 中，避免同一结论重复统计。`url.host` 和 `url.path` 都是字段对象，分段写入 `url.path.children`。例如 `/v1/orders` 的第二段使用 `{"name":"segment[1]","value":"orders","status":"passed"}`，部分覆盖时保留原段编号。请求头和查询参数的审计只放在各自元素上。Cookie 仍通过实际存在的 Cookie 请求头审计。

### 请求体

`AuditPost` 单独存放在 `request.postData.comment`。使用 `fields` 保存字段树，使用 `comment` 保存正文原有的备注。下例是 HAR 中一个完整的 `postData` 对象。

```json
{
  "mimeType": "application/json",
  "text": "{\"amount\":90}",
  "comment": "{\"fields\":[{\"name\":\"amount\",\"status\":\"failed\",\"expected\":100}],\"comment\":\"金额单位为元。\"}"
}
```

将该对象的 `comment` 解码一次，得到如下 `AuditPost`。

```json
{
  "fields": [
    {
      "name": "amount",
      "status": "failed",
      "expected": 100
    }
  ],
  "comment": "金额单位为元。"
}
```

- `amount` 的实测值 90 取自原始正文，预期值 100 和结论来自审计字段。原始备注是“金额单位为元。”。
- `fields` 中的每项为 `AuditField`。JSON、表单、multipart 和非结构化正文使用同一入口。所有请求体字段审计均放在这里。`params[j]` 保持原样。
- 如果有整段正文的独立结论，沿用名称为 `$body` 的字段。拆分成功时保留 `$body` 父行，值显示 `-`。每层优先使用该字段的直接有效结论，缺失时再取 `$body.children` 对应字段的有效结论。父项的结论不传给子项。若原始正文顶层本身含有名为 `$body` 的字段，优先按原始字段匹配。
- 同一字段的直接审计和 `$body.children` 都含有派生子项时，逐层按名称与同名出现次序配对。相同位置只保留一项有效结论，补充分析中独有的子项仍会展示。表格和报告遵循同一规则。
- 读取原始正文时优先使用非空的 `postData.params`。multipart 只有 `text` 时按边界拆分，保留重名、空值和文件名。无法可靠拆分时回退到 `$body`。JSON 按同层原始键名匹配，嵌套结构通过 `children` 表示，数组元素用 `[0]`、`[1]` 等下标定位。表单同名字段保留出现顺序和实测值。
- 原生对象和数组有子项时，父行的值显示 `-`。原始标量即使有审计子项也保留实测值。例如 `disk` 的原值是 `25/64`，展开后仍显示 `25/64`。只有审计额外解析的子项带淡青色底纹。双击父行或单击箭头可折叠或展开，折叠不影响统计。
- 有正文但 `AuditPost` 缺失、无效或仅含备注时，仍逐项检查原始字段及其父项。没有 `postData` 时不补造正文或字段，也不因 POST 方法本身增加缺失。
- `AuditPost` 独立解析。即使 `request.comment` 损坏，仍可展示正文、请求头和查询参数中有效的审计信息。

### 字段

请求头和查询参数取外层原始 `name`、`value`。其他字段可以用 `name` 标识和匹配，`value` 表示实测值，`expected` 表示预期值。保留原始类型和数字精度，区分省略、空字符串、零、false 和 null。`description`、`inputs`、`algorithm` 和 `information` 支持文本与受限 HTML。原始备注只按纯文本处理。可选的 `code` 保存节点的错误码。

## 解析与统计

1. 逐项检查请求字段树中的主机、路径、路径段、查询参数、请求头和正文。父项、数组元素和审计额外解析的子项都单独计数。同一表单字段在参数和请求体中只计一次。合法独立节点的审计不受其他节点损坏影响。缺少整条请求的独立结论不会额外增加字段缺失数。
2. 记录只有 ID、名称、平台或备注时不算提供审计。提供请求结论或有效的主机、路径、请求头、查询参数、正文字段审计，均可计为提供审计。
3. 每个字段都需要自己的有效 `status`。仅有说明、值、预期值或子项的字段计 1 项审计缺失。若 `disk`、`disk.free` 和 `disk.total` 都没有结论，共计 3 项缺失。若只有父项为 `unaudited`，则计 1 项未审计和 2 项缺失。无效 JSON 或对象结构错误时同时提示数据错误。尚未封装成 JSON 对象的普通备注仍可按原文查看。此类错误不计为生产者的 `error`，也不计为 `unaudited`。
4. `passed` 表示通过，`failed` 表示未通过，`unaudited` 表示明确未审计，`unauditable` 表示无法审计，`error` 表示执行异常。后两项通过 `information` 说明原因。审计缺失由读取端计算。
5. 请求统计只计请求自身的独立结论。字段统计分别列出有效的独立结论和缺失项。未匹配到原始正文字段的有效独立结论仍保留在报告中，正文表格不补造顶层字段。报告、待办、问题清单和平台统计均从当前记录生成，排序或删除后重新计算。

报告的可视视图按当前文件计算。原始报告视图展示 `log.comment` 解码后的完整对象，保留未知字段。缺失项、重新计算的统计和内部定位信息不会回写到原文件。

## 同名同值的查询参数

以下两个参数的结论随各自的对象移动。片段来自完整订单样例。

```json
[
  {
    "name": "tag",
    "value": "new",
    "comment": "{\"status\":\"passed\",\"expected\":\"new\"}"
  },
  {
    "name": "tag",
    "value": "new",
    "comment": "{\"status\":\"failed\",\"expected\":\"sale\",\"information\":\"第二个标签应为 sale\"}"
  }
]
```

## 样例的预期结果

| 样例 | 请求总数 | 提供审计 | 未提供审计 | 字段独立结论 | 审计缺失 |
|---|---:|---:|---:|---:|---:|
| 完整订单样例 | 3 | 2 | 1 | 12 | 22 |
| 仅含上下文的样例 | 3 | 0 | 3 | 0 | 31 |

完整订单样例中，字段级有 7 项通过、2 项未通过、1 项未审计、1 项无法审计和 1 项异常。另有 1 项请求级未审计。第 1 条请求的路径父项、`Host` 请求头、`order` 和 `amount` 下两个解析字段共缺 5 项。第 2 条缺 14 项，第 3 条缺 3 项，合计 22 项缺失。原文件和新样例都采用合成数据。

仅含上下文的样例保留原记录、编号和原始报文，不提供请求或字段级审计。两条订单请求各有 1 个主机、1 段路径、2 个查询参数、4 个请求头和 6 个正文字段（含 `order` 父项），健康检查有 1 个主机、1 段路径和 1 个请求头，共 `14 + 14 + 3 = 31` 项。保留原有的 `log.version`，将 `log.comment` 简化为只含 `engine` 和 `version` 的 JSON 字符串，删除所有记录的审计编号，仍应检查出相同的 31 项缺失。
