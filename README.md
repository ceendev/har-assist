# Har Assist

**A visual HAR assistant for VS Code with automatic file opening, fast request filtering, resizable tables, and split request/response inspection.**

> **Independent project:** Har Assist is independently maintained by
> [ceendev](https://github.com/ceendev) and published by **yeceen**. It is based
> on the GPL-licensed [HAR Analyzer by Matt Foulks](https://github.com/mfoulks3200/har-analyzer)
> and is **not affiliated with, endorsed by, or published by Matt Foulks**.

<img src="resources/har-assist-icon.png" alt="Har Assist icon" width="128" height="128">

Open a `.har` file and Har Assist takes over automatically. The file opens as a
dedicated read-only network workspace instead of raw JSON, including large HAR
files that exceed VS Code's normal text-document size limit.

Producing audited captures? See the [HAR Audit 1.0 producer specification / 审计扩展协议](#har-audit-10)
and [sample HAR](docs/examples/har-audit-1.0.har) to try the audit viewer
and interactive checks.

## Highlights

- Open `.har` files directly with a first-class VS Code custom editor.
- Filter by domain, application, protocol, method, content type, status, or text.
  Choose the search scope and match mode inside the search box. Audited captures
  can also be filtered by multiple platforms and versions at once. Choose
  **全部域名**, **全部应用** or **全部平台** to reset only that filter.
- Drag the Inspector divider until only the ID column remains. The badge beside
  the URL shows the same request number, even after filtering. Drag back to see
  the other columns and scroll horizontally to read complete URLs.
- Drag the Inspector URL horizontally to reveal long paths and query strings.
  Double-click the URL or focus it and press Enter to copy the entire URL
  without its ID badge. A brief **已复制** confirms the copy.
- Use the maximize button next to Close to fill the current HAR tab with the
  Inspector. Click again to restore the previous split and filter settings.
- The split Inspector shows tabs with data for the selected entry. Each side
  keeps its current tab when possible. Read Reqable and standard HAR comments
  in **备注** and find them with the **备注** or **全部** search scope.
- Inspect the request host, path, query parameters and headers. Audited fields
  expand into a nine-column tree with values and expected values side by side.
  Hover over descriptions, inputs, algorithms and additional information to read
  full notes and interact with rendered HTML.
- A light teal background identifies child fields derived by the audit in
  field trees and reports. In a request body, JSON objects and arrays with
  members show `-` in the value column. Expand the row to read each member.
  A string keeps its captured value even when the audit adds child fields.
- With a file report, **审计缺失** marks captured fields without matching audit
  information. **未审计** is an explicit decision from the producer. Both the
  Inspector and detached editors build the body tree from `request.postData`.
- Inspect and search multipart form fields even when the HAR saved only the
  request body text. A `$body` audit can keep its overall verdict alongside
  individual field results. The original body stays available in the viewer.
- Open **报告** on a request row to compare values with expectations. Search
  within that request, filter by audit result, and expand a row for its full
  values, notes, and source paths.
- Use the **上下文** and **审计** toolbar icons to open tabs named after the HAR.
  Each JavaScript source has its own named tab. The report opens with three
  cards for total requests, requests with audit data and requests without it.
  Review request and field results separately, filter issues by platform, version
  and status, expand a group to inspect each occurrence,
  or switch to the original report JSON in the upper right.
- Right-click selected text to copy it. Editable controls keep their editing
  menu. Empty space in the request list no longer opens a clipboard menu.
- Inspect a Reqable-style overview with basic metadata and collapsible application,
  connection, timing and size groups. Preserve Reqable's microsecond timestamps,
  align resizable key/value columns, and distinguish unknown values from zero.
- Drag a column boundary in the request list, Inspector or audit tables to
  resize it. A thin guide marks the boundary on hover and while dragging.
- Collapse either the request or response inspector while keeping one visible.
- View JSON, XML, HTML, JavaScript, CSS and plain text in read-only CodeMirror
  controls; JSON is automatically indented without changing number tokens or keys.
- Inspect the complete HTTP message in both Raw tabs, with exactly **文本** and
  **Hex** modes. Both include the start line, all headers, separator and body.
  Hex serializes the HAR header fields and appends decoded Base64 body bytes
  unchanged (or UTF-8 text when only text was saved).
- Switch request and response bodies to Hex with byte offsets, ASCII, byte search
  and selection/copy, including JSON, text, XML and HTML in standalone tabs.
  Hex uses decoded Base64 bytes directly, or the unchanged HAR text as UTF-8;
  JSON formatting and HTML preview never alter its content.
- Preview images with zoom/pan/rotate, and play captured audio/video when the
  content is complete and its codec is supported by VS Code.
- HTML Preview first shows a risk notice and a **确认预览** button. Only clicking
  this button enables captured scripts, live resources, links and forms; other
  requests and new tabs require their own confirmation. Relative resources resolve
  against the recorded request URL. The preview stays isolated from the VS Code
  host, and browser/site security policies still apply. HAR/source bytes stay unchanged.
- Double-click anywhere on the mode bar in either Raw view or body viewer
  to open the current mode in a separate tab. Hover to see the hint, or
  focus the bar and press Enter. Reopening the same view for the same entry
  brings its tab back into focus.
- Parse HAR data directly in the WebView, with available memory as the practical
  file-size limit.

Filters within a quick-filter group use OR; different groups, domain, application,
and search filters use AND. **All** clears only the quick filters, while the search
clear button clears only the search text. Search ignores case by default. Toggle
**Aa** to match case. Hover over a toolbar icon or focus it with Tab to see its
label. Search covers the complete captured request/response headers and bodies.
**Starts with** and **Equals** match individual values in the selected
scope (for example a URL, header value, or body).

### Inspector 选项卡和备注

双击 Inspector 顶部的 URL，或聚焦后按 `Enter`，可复制完整地址。复制成功后会短暂显示「已复制」。长地址仍可横向拖动查看。点击关闭按钮旁的「最大化 Inspector」可占满当前 HAR 标签页，再点一次还原分栏。筛选条件、所选请求、选项卡和正文模式都会保留。

请求列表、总览和审计表格的列分隔线在悬停时以细线标出。拖动分隔线，或聚焦后按左右方向键，即可调整列宽。

Inspector 随当前记录显示有内容的选项卡。没有路径段和路径结论时隐藏「路径」，查询参数和表单参数都为空时隐藏「参数」。请求头、响应头、Cookies 和正文分别判断。GET 请求保存了正文也能查看。POST 请求如果没有保存正文，单凭审计记录不会出现「请求体」。切换记录后，两侧各自保留仍有内容的选项卡，否则请求侧回到「总览」，响应侧回到「原始」。

在请求和响应的「原始」「请求体」「响应体」中，鼠标移到「文本」「Hex」等按钮所在的标题栏时，会显示「双击在新标签页打开」。直接双击标题栏任意位置，或用键盘聚焦标题栏后按 `Enter`，即可在独立标签页查看当前模式。同一条记录的四个视图可分别打开，再次双击同一视图会切回已有标签页并同步显示模式。独立标签页内不会再打开副本。

Reqable 的「备注」读写 **`log.entries[i].comment`**。Har Assist 只读展示，保留换行，按纯文本处理。空白备注不显示。选择「备注」或「全部」可搜索下列三个字段。

| HAR 字段 | Inspector 位置 |
| --- | --- |
| `log.entries[i].comment` | 请求 → 备注 → 记录备注（Reqable） |
| `log.entries[i].request.comment` | 请求 → 备注 → 请求备注 |
| `log.entries[i].response.comment` | 响应 → 备注 → 响应备注 |

## HAR Audit 1.0

**生产者协议 · Producer specification**　[完整 HAR 样例](docs/examples/har-audit-1.0.har) · [下载原始 JSON](https://raw.githubusercontent.com/ceendev/har-assist/ceen/docs/examples/har-audit-1.0.har) · [实现记录](https://github.com/ceendev/har-assist/issues/1)

从 0.1.31 起，Har Assist 支持 HAR Audit 1.0。可从 [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=yeceen.har-assist) 安装或更新，也可从 [GitHub Releases](https://github.com/ceendev/har-assist/releases) 下载 VSIX。以下示例使用合成数据。

### 在 Har Assist 中复核

1. 打开[示例文件](docs/examples/har-audit-1.0.har)。点击「上下文」，左侧的 `har-audit-1.0.har - [上下文]` 会展开 `app` 和 `order`。点击「审计」，右侧的 `har-audit-1.0.har - [审计]` 可切换「报告」和「脚本」。每个脚本以名称作为子选项卡，选中后可查看说明和只读源码。文件只带报告或脚本时会直接显示对应内容。
2. 点第一行「报告」列的「6 项」查看本次请求的统计和待办。第二行重试有 14 项待办。第三行未提供审计，仍可查看本地发现的 3 项缺失。普通 HAR 隐藏报告列。
3. 双击第一行，Inspector 顶部的 URL 左侧会显示 `#1`。向左拖动分隔条，最窄时只保留 ID 列。点击 ID 可以切换请求。编号取自 `log.entries` 的原始顺序，从 1 开始，在当前文件内唯一，筛选后保持不变。报告引用仍使用生产者写入的 `RequestAudit.id`。
4. 在请求面板选择「主机」「路径」「参数」或「请求头」。审计表依次显示**名称、值、预期值、归属、描述、输入、算法、补充信息、审计结果**。子项默认全部展开。点击名称旁的箭头可折叠，拖动表头分隔线可调整列宽，横向滚动时保留名称列。
5. 选择「请求体 → 审计」。`order` 是一个对象，「值」列显示 `-`，展开后可逐行查看原始字段。`order.quantity` 保留原底色。`amount` 保留原值 `90`，其下的 `unitPrice` 和 `quantity` 是审计额外解析的子字段，两行都用**淡青色底纹**标出。
6. 在「算法」单元格或浮窗中点击「单价 × 数量」。两处都会显示复核结果 `100`，原始值 `90` 和「未通过」结论保持不变。双击「审计」按钮所在的标题栏可在独立标签页查看审计树。JSON、文本、Hex 等模式仍查看原始正文。

![订单金额的原始值为 90，复核结果为 100，淡青色标出审计解析的单价和数量](https://raw.githubusercontent.com/ceendev/har-assist/ceen/docs/images/har-audit-1.0.png)

悬停在「描述」「输入」「算法」或「补充信息」上可查看全文或渲染后的 HTML。将鼠标移入浮窗可滚动、选取文字或操作控件。移开鼠标或按 `Esc` 收起浮窗。

上下文和审计入口分别由 `log._context` 与 `log._audit` 或 `log._script` 控制。普通 HAR 和 Reqable 文件无需转换。常规主机表只显示主机地址，普通路径表仍按「序号」「路径值」逐段展示。响应头和响应体可复用树表展示，1.0 生产者只需写请求侧审计。响应字段不参与报告统计。

选中主机、字段、报告或脚本中的文字后，可以在选区上右键复制。搜索框等可编辑区域保留编辑菜单。在请求列表空白处右键不会弹出剪贴板菜单。

### 审计缺失和未审计

从 0.1.40 起，存在 `log._audit` 时开启审计模式。Har Assist 逐条核对实际请求中的主机、每段路径、查询参数、请求头和请求体字段。没有文件报告时仍可阅读局部审计，未覆盖的字段不计为缺失。

| 情况 | 页面显示 | 统计方式 |
| --- | --- | --- |
| 实际字段找不到对应的审计信息 | 审计缺失，缺少的审计列显示 `—` | 计入本地缺失和待办 |
| 生产者明确写入 `status: "unaudited"` | 未审计 | 计入生产者的未审计结论 |
| 对象或数组仅用于组织子字段 | 结论显示 `—` | 逐个检查子项，父级不重复计数 |
| 文件未保存正文 | 不从审计树生成正文 | 保留报告中的结论，无法推断未记录的正文还有哪些字段 |

Inspector 和独立正文页使用同一份字段列表。请求体的顶层字段取自 `request.postData`。有成员的 JSON 对象和数组在「值」列显示 `-`，折叠后也保持不变。空对象和空数组显示 `{}` 和 `[]`，内容恰好为短横线的字符串显示 `"-"`。可在「文本」模式查看完整正文。原生子字段、数组元素和 URL 路径段保留原底色。

从 0.1.42 起，已匹配的字段下还会列出审计额外解析的子字段，排在同级原始字段之后。审计树、单条请求待办和文件问题清单用相同的淡青色底纹表示这种来源。底色只表示来源，审计结果仍看「审计结果」列。额外子字段不会增加本地缺失数。原始 `log._audit`、请求审计和各项引用保持不变。

### 查看 multipart 表单

从 0.1.44 起，普通 HAR 和带审计的 HAR 都可以在「参数」里查看 `multipart/form-data` 表单，并用「请求参数」搜索字段名、值或文件名。表单保留原始顺序、重名项和空值。上传文件的参数行显示文件名，正文仍可在「请求体」中查看。

Har Assist 优先读取非空的 `postData.params`。只有 `text` 时，先检查 `postData.mimeType` 和请求头 `Content-Type` 中的 `boundary`。两处都省略分隔符时，尝试从首行识别并验证整份表单。分隔符冲突、正文截断或分段无法识别时，保留整段正文，审计表按 `$body` 展示，避免列出不完整的字段。

### 查看单条请求报告

点击请求行末的「报告」按钮。弹窗顶部的编号与 Inspector 一致，展开「请求详情」可以查看完整 URL、审计 ID 和请求说明。

拖动标题栏可以移动窗口，拖动任意边或角可以调整大小。双击标题栏或点击右上角的最大化按钮，报告会铺满当前 HAR 标签页。再次操作即可还原，搜索条件和已展开的详情会保留。

![单条请求的 6 项待办，展开 order.amount 对比值 90 与预期值 100](https://raw.githubusercontent.com/ceendev/har-assist/ceen/docs/images/har-request-report.png)

- **字段统计**分列显示独立字段结论和审计缺失。整条请求的问题也会列入待办，但不计入字段统计。示例第二条请求有 1 项整条「未审计」和 13 项字段「审计缺失」，可分别筛选。
- **搜索待办**可以按名称、位置、值、预期值、归属或路径查找。存在多种状态时可叠加筛选。例如选择「未通过」后输入 `amount`，即可定位到订单金额。这里的筛选不影响主列表。
- **滚动查看**较长的待办列表、请求详情和字段值。窗口较矮时，统计和待办一起滚动，标题栏始终可见。
- **展开一行**可对比完整值，阅读补充信息、描述、输入和算法，查看字段路径和原始引用。位置中的方括号使用 HAR 数组从 0 开始的下标，`参数 [1]` 指第二个参数，即使同名也能区分。按 `Esc` 关闭弹窗。

### 查看文件审计报告

「报告」默认打开**可视报告**。点击右上角的**原始报告**查看 `log._audit` 的只读 JSON。切回可视报告时保留问题筛选、已展开的详情和滚动位置。

![示例报告的三张请求审计卡片、请求统计、字段统计和问题清单](https://raw.githubusercontent.com/ceendev/har-assist/ceen/docs/images/har-audit-report.png)

- **请求审计**按请求计数。样例共有 3 次请求，2 次提供审计，1 次未提供。请求本身、请求头或查询参数带有 `_audit` 都会计入「提供审计」。第二条请求标记为「未审计」，仍有审计数据。
- **请求统计**只统计有独立 `RequestAudit.status` 的请求。样例只有第二条请求给出了整条请求的结论。
- **字段统计**展示报告中的五类字段结论，另列本地缺失。样例有 12 项独立结论和 17 项缺失，合计 29 项。原始统计不一致时会同时展示按字段树复核的结果。
- **问题清单**可同时按状态、平台和版本筛选。右侧平台菜单按问题组计数，筛选只影响清单，顶部统计始终覆盖全文件。样例的 23 项问题中有 17 项审计缺失，选中 `Demo` 后可见其中 14 项。
- **展开问题**可按请求编号查看每次出现的值、预期值、说明和已有引用。平台、版本、请求名、问题层级、字段路径和引用位置、归属、状态及错误码都一致的问题合并展示。文件级异常及无法定位的引用单独列出。

遇到异常可展开「审计数据提示」并切换到「原始报告」核对。未知版本只展示原始报告和提示，失效引用不会按 URL 猜配。

### 按平台和版本筛选

只要有一条请求的 `request._audit.platform` 是非空字符串，应用下拉框后就会出现平台筛选。三个下拉框的首项分别为「全部域名」「全部应用」「全部平台」。选择「全部平台」会清除平台和版本限制，保留其他筛选条件。

平台菜单按整个文件统计请求数，只列出文件中有名称的版本。没有版本号的平台可直接勾选。勾选平台可查看它的所有版本，也可在多个平台下分别勾选多个版本。各勾选项取并集，再与域名、应用程序、快捷过滤和搜索条件取交集。

- `platform` 和 `platformVersion` 使用字符串，比较时去除两端空白。平台为空时，版本也按空处理。这类记录不计入平台统计，清除平台筛选后可见。
- 平台有效时，缺失或留空的 `platformVersion` 合并为 `""`，在该平台内匹配任意版本。例如选中 `Demo / 1.0`，会命中[示例文件](docs/examples/har-audit-1.0.har)中的第 1 条（`1.0`）和第 2 条（未指定版本）。其他平台即使也有 `1.0`，也需要单独勾选。

### 写入位置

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

### AuditField 与 RequestAudit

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
- 主机审计写在 `request._audit.url.host`。路径审计写在 `request._audit.url.path`，它是一个对象。分段审计按路径原序放入 `path.children`。建议子项名称使用 `segment[0]`、`segment[1]`，部分覆盖时保留原段编号。例如 `/v1/orders` 只审计第二段，可写 `"path": {"children": [{"name":"segment[1]","value":"orders","status":"passed"}]}`。第一段将显示「审计缺失」。编码斜杠 `%2F` 保留在同一段。
- 查询参数只在 `request.queryString[i]._audit` 标注，请求头同理。保留同名项的原始顺序，无需另写 `url.query`。
- [HAR 1.2 的 request](https://github.com/ahmadnassri/har-spec/blob/master/versions/1.2.md#request) 中 `postData` 是可选项。要核对正文覆盖情况，请保存 `request.postData.mimeType`，并按格式提供 `text` 或 `params`。正文审计统一写在 `request._audit.postData`。不改写已保存的正文和编码。
- JSON 对象按同层原始键名对应，嵌套字段写入父项的 `children`。键名里的点号和方括号按字面匹配。数组元素按下标命名为 `[0]`、`[1]`。顶层数组可用 `$body` 的 `children` 标注元素。表单同名字段保留出现顺序并写出各自的值，以便只审计部分字段时准确对应。非结构化正文按 `$body` 整体展示。
- Cookie 通过实际存在的 `Cookie` 请求头审计，单个 Cookie 可以是子节点。不在 `entry` 本身、原始 `postData`、`params[]`、`cookies[]` 或 `response` 中挂载审计。响应可作为输入。没有对应原始元素时不伪造头或查询参数。
- 计算说明及脚本引用写在 `algorithm`。实测值、补充说明分别使用 `value`、`information`。无需额外的 `actual`、`message`、`encrypt` 或 `decrypt` 字段。

**整体审计与字段审计**　如果能拆出原始字段，也提供了整体审计，可将名为 `$body` 的节点放入 `request._audit.postData`。例如表单依次包含 `sku=A`、`disk=25/64` 和 `notes=sample`，可以写成下列数组。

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

- `$body` 父行保留整体结论，「值」显示 `-`。每个原始字段按实际顺序展示一次。直接标注优先，未标注的字段再匹配 `$body.children`。示例中的 `sku` 显示「通过」，`disk` 显示「未审计」，开启文件审计时 `notes` 显示「审计缺失」。只有额外计算出的 `checksum` 带淡青色底纹。
- 整体结论不传给子项。报告仍按生产者写入的独立结论和原始指针统计。例如上面 `disk` 的引用是 `/_audit/postData/0/children/0`。避免对同一项重复写入结论。
- 如果正文顶层确实存在名为 `$body` 的字段，优先按字面字段匹配。顶层 JSON 数组仅用 `$body.children` 标注元素、没有整体信息时，沿用原有的元素列表。

**复合字段示例**　假设原始正文包含 `{"disk":"25/64"}`。如果需要分别展示可用空间和总容量，生产者可以在 `request._audit.postData` 中写入以下节点。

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

父行显示 `25/64`，展开后两条子项带有淡青色底纹。示例中只有父行有独立结论，计入一项「未审计」。`ownership` 仅用于标注归属。省略 `children` 时，查看器保留原字符串，不根据斜杠或算法说明自行拆分。

**同名参数示例**　下面两个查询参数在展示和统计时各自保留结论。

```json
[
  { "name": "tag", "value": "new", "_audit": { "status": "passed", "expected": "new" } },
  { "name": "tag", "value": "new", "_audit": { "status": "failed", "expected": "sale", "information": "第二个标签应为 sale" } }
]
```

### 结论与计数

| `status` | 含义 | 问题清单 |
| --- | --- | --- |
| `passed` | 已核对并通过 | 只计数 |
| `failed` | 已核对但未通过 | `failed` |
| `unaudited` | 规则未完成或尚未执行 | `unaudited` |
| `unauditable` | 缺少独立依据，无法作出判断 | `unauditable` |
| `error` | 尝试执行时发生异常 | `errors` |

`unauditable` 和 `error` 必须用 `information` 说明原因。生产者只写上表的五种状态。「审计缺失」由查看器根据实测字段计算，无需在 `status`、`summary` 或问题清单中写入 `missing`。

只统计带有**独立结论**的节点。纯分组、由子树汇总出的状态、重复展示的计算依据均省略 `status`。有独立校验的复合字段和有独立校验的子字段各计一次。没有独立结论的父节点可根据子项提示问题，不重复计数。整条请求的独立状态写入 `RequestAudit.status`，与字段统计分开。

### ReportAudit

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

**生成报告**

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

**用样例核对生产结果**　[完整样例](docs/examples/har-audit-1.0.har) 有 3 次请求。`req-101` 的 12 个独立字段中，7 个通过、2 个未通过、1 个未审计、1 个无法审计、1 个异常。同 URL 的 `req-102` 整条未审计。第三条未提供审计数据。以下截取样例中的统计和未审计清单，两条引用分别对应一个字段和一条请求。

```json
{
  "summary": { "requests": 3, "passed": 7, "failed": 2, "unaudited": 1, "unauditable": 1, "errors": 1 },
  "unaudited": [
    { "requestId": "req-101", "pointer": "/headers/2/_audit" },
    { "requestId": "req-102" }
  ]
}
```

### 上下文、脚本和 HTML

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

### 本插件的片段运行环境

以下说明 Har Assist 的实现范围。其他生产者可直接用上面的示例验证兼容性。

- 支持常见文本标签、列表、表格、`details`、按钮、输入框、下拉框及 `output`。局部 `<style>` 和内联样式支持简单选择器、颜色、字体、边框、间距和对齐。片段内的脚本标签、自动加载事件、外部资源、导航和文件选择控件会被过滤。模板只做属性和数组下标读取，插值结果按文本处理。
- 用户实际点击或编辑控件时，`onclick`、`oninput`、`onchange` 的代码在独立的 QuickJS 环境中运行。支持普通函数、Promise 与 `await`。可用 `this`、`event.target`、`nextElementSibling`、`previousElementSibling`、`document.getElementById` 和简单的 `document.querySelector`（标签、`#id`、`.class`）读写当前片段。可写回 `textContent`、`innerText`、表单值 `value` 和勾选状态 `checked`。
- 每次交互独立运行。只提供上述局部控件接口和只读数据，不提供浏览器或 Node.js 环境。外部请求、宿主文件、VS Code API、跨请求跳转均不可用。运行时间和内存受限，异常会在片段内提示。原始正文的「确认预览」是单独的功能。
- 表格与上下文保留大整数和高精度小数。脚本里超出 JavaScript 安全范围的整数字面量使用 `BigInt`，无法无损表示的小数字面量使用原始数字文本。数字字符串仍是字符串。

## Development

The VS Code extension starts in `src/extension.js`. The HAR editor and
standalone tabs live in `src/webview/`, with separate modules for `inspector/`,
`viewer/`, `toolbar/` and `audit/`. Icons and the vendored jQuery file live in
`resources/`. Edit the sources and run `npm run build` to regenerate `dist/`.

Use Node.js 22 or later to build and check the extension.

```bash
npm ci
npm run check
npm run package
npm run check:package
```

Press **F5** in VS Code to build and start the Extension Development Host,
then open `test/fixtures/example.har` or `docs/examples/har-audit-1.0.har`.
For a browser-only preview of the request list, serve the repository root
on localhost after building and open `/test/preview/`. Use the Extension
Development Host for clipboard operations and separate editor tabs.

The package command creates `har-assist.vsix`. Install it with VS Code's
**Extensions: Install from VSIX...** command.

GitHub Actions builds pushes and pull requests targeting `ceen` or `main`.
Pushing a new package version automatically creates its tag/Release and publishes
to Marketplace after source and VSIX tests succeed. See [Publishing](PUBLISHING.md).

## License and attribution

Har Assist is released under GPL-3.0 and retains the original project's license
and copyright notices. The current extension has a new identity, original icon,
automatic custom-editor integration, large-file loading, a redesigned filtering
toolbar, a split request/response inspector, and resizable tables.

The Har Assist icon was created specifically for this project without using the
upstream artwork as an input or reference. See
[Artwork provenance](ARTWORK-PROVENANCE.md).
