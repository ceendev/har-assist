# Harcat

**Explore HAR and Reqable captures, compare requests and responses, and review HAR Audit 1.0 and 2.0 reports.**

> [ceendev](https://github.com/ceendev) maintains Harcat and **suminwell** publishes it. It is based
> on the GPL-licensed [HAR Analyzer by Matt Foulks](https://github.com/mfoulks3200/har-analyzer)
> and is **not affiliated with, endorsed by, or published by Matt Foulks**.

<img src="assets/icon.png" alt="Harcat icon" width="128" height="128">

Open a `.har` file in the [desktop app](#desktop-app), [VS Code](#install-in-vs-code)
or the [browser viewer](#command-line) to inspect requests and responses.
Harcat can open large captures that exceed VS Code's text-document size limit.

Harcat 0.2.8 reads [HAR Audit 2.0](AUDITHAR2.0.md) directly from HAR
comments. Try the [order example](docs/examples/har-audit-2.0.example.har).
Standard HAR, Reqable and [HAR Audit 1.0](AUDITHAR.md) files still open as usual.

## Desktop app

Launch **Harcat** from the applications menu. Click **打开 HAR 文件**, use
`⌘ O` on macOS or `Ctrl+O` on Windows and Linux, or drop one or more HAR
files into the window. Each file opens separately. The app reads a local
snapshot and starts no HTTP server. Open the file again to see later changes.
The desktop app includes the viewer. You can use it without Node.js or VS Code.

从[下载页](https://github.com/ceendev/harcat/releases/latest)获取对应平台的安装包。
启动后可以拖入多个 HAR 文件，每个文件有独立的窗口。双击请求查看详情，
点击「报告」查看待办，或在工具栏打开整份文件的审计报告。

### macOS

On macOS 13 or later, install Harcat from the
[CeenDev Homebrew tap](https://github.com/suminwell/homebrew-homebrew).
Homebrew selects the Apple silicon or Intel build automatically.

```sh
brew install --cask suminwell/homebrew/harcat
```

Open **Applications → Harcat**. To upgrade, run both commands below.
If you installed from `suminwell/ceendev`, `brew update` picks up the new tap name.

```sh
brew update
brew upgrade --cask suminwell/homebrew/harcat
```

If you installed from `ceendev/harcat/harcat`, keep using that name for upgrades.
You can also [download the DMG](https://github.com/ceendev/harcat/releases/latest)
for Apple silicon (`arm64`) or Intel (`x64`).

0.2.8 及更早的 Mac 版本使用临时签名，未经 Apple 公证，首次打开时系统可能阻止启动。
请先核对来源和校验值，确认信任该版本后按
[Apple 的首次打开说明](https://support.apple.com/zh-cn/102445)
在「系统设置 → 隐私与安全性」中确认打开。

### Windows

Download the x64 `.exe` installer from
[GitHub Releases](https://github.com/ceendev/harcat/releases/latest) and open
**Start → Harcat** after installation. The installer is currently unsigned.
Windows may ask for confirmation. Check the installer against the
`SHA256SUMS` file from the same release before running it.

Track the [WinGet submission](https://github.com/microsoft/winget-pkgs/pull/525587).
Once the first command lists Harcat, use the second to install it.

```powershell
winget search --id CeenDev.Harcat --exact
winget install --id CeenDev.Harcat --exact
```

### Linux

在下载目录里选择适合系统的命令。安装后可以直接从应用菜单打开 **Harcat**。
以下命令假设目录中只保留了一个版本。

```sh
# Ubuntu / Debian (amd64)
sudo apt install ./Harcat-*-linux-amd64.deb

# Fedora (x86_64)
sudo dnf install ./Harcat-*-linux-x86_64.rpm
```

也可以使用便携版 AppImage。它不创建应用菜单入口。

```sh
chmod +x ./Harcat-*-linux-x86_64.AppImage
./Harcat-*-linux-x86_64.AppImage
```

如果系统没有 FUSE，改用 `./Harcat-*-linux-x86_64.AppImage --appimage-extract-and-run`。
DEB 和 RPM 安装的桌面命令是 `harcat-desktop`，可以和 npm 的 `harcat` 同时使用。

## Install in VS Code

Install [Harcat](https://marketplace.visualstudio.com/items?itemName=suminwell.harcat)
from the Marketplace or run `code --install-extension suminwell.harcat`.

If you used the [previous extension](CHANGELOG.md#021), install Harcat separately
and disable the old extension. To open HAR files in Harcat by default, choose
**Reopen Editor With… → Configure default editor for `*.har` → Harcat**.
Use `harcat.open` for custom keybindings.

## Command line

With Node.js 22 or later, install [@suminwell/harcat](https://www.npmjs.com/package/@suminwell/harcat)
globally or run `npx @suminwell/harcat capture.har`.

```sh
npm install -g @suminwell/harcat
harcat capture.har
harcat another.har
harcat status
harcat stop
```

Opening a file starts a background HTTP service and returns control to the
terminal. Each file gets a private link on the same port. Harcat prints the
file, size, request count, local and network URLs, PID and stop command.
It opens the local URL on a desktop. From SSH or a headless system, use a
printed network URL in a browser that can reach the host.

**Use a trusted network.** The service listens on all IPv4 interfaces.
Anyone who can reach it and has the full link can read the entire HAR,
including cookies and credentials, over unencrypted HTTP. Run `harcat stop`
to invalidate all links. Closing a browser tab leaves the service running.
The browser viewer uses static HTML previews. Interactive audit checks run
in an isolated worker only on user action.

For terminal output, these commands read local files or standard input
without starting a server or executing embedded scripts.

```sh
harcat summary capture.har
harcat list capture.har
harcat issues capture.har --json
```

See the [CLI guide](src/cli/README.md) for link lifetime, JSON output and exit codes.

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
  Double-click a parent row or click its arrow to fold or expand the branch.
  Nested rows retain their folded state. Hover over a value or expected value
  in the tree or a request report to read and copy the full text. Line breaks,
  HTML tags and template expressions appear as written. Descriptions, inputs,
  algorithms and additional information still support interactive HTML previews.
- A light teal background identifies child fields derived by the audit in
  field trees and reports. In a request body, JSON objects and arrays with
  members show `-` in the value column. Expand the row to read each member.
  A string keeps its captured value even when the audit adds child fields.
- When checking coverage, Harcat counts every request field without its own
  valid verdict as **审计缺失**. This includes parents and children decoded by
  the audit. A parent and two children with no verdicts count as three gaps,
  even when folded. **未审计** is an explicit verdict from the producer.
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
- In VS Code, HTML Preview first shows a risk notice and a **确认预览** button. Only clicking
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

Reqable 的「备注」读写 **`log.entries[i].comment`**。Harcat 只读展示，保留换行，按纯文本处理。空白备注不显示。对普通 HAR 和 Reqable 文件，选择「备注」或「全部」可搜索下列三个字段。

| HAR 字段 | Inspector 位置 |
| --- | --- |
| `log.entries[i].comment` | 请求 → 备注 → 记录备注（Reqable） |
| `log.entries[i].request.comment` | 请求 → 备注 → 请求备注 |
| `log.entries[i].response.comment` | 响应 → 备注 → 响应备注 |

在 HAR Audit 2.0 中，Inspector 展示审计对象内保存的原始备注。请求体、请求头、查询参数等字段的备注也可以查看和搜索。文件备注显示在「审计 → 报告」顶部，可用 VS Code 的查找功能搜索。响应备注仍按原文显示。

## HAR Audit 文件规范

- [HAR Audit 2.0](AUDITHAR2.0.md) 使用原生 `comment` 保存审计对象。[类型定义](docs/examples/har-audit-2.0.d.ts) · [完整样例](docs/examples/har-audit-2.0.example.har) · [仅上下文样例](docs/examples/har-audit-2.0.context-only.har)
- [HAR Audit 1.0](AUDITHAR.md) 使用 `_audit`、`_context` 和 `_script`，Harcat 继续兼容。[1.0 样例](docs/examples/har-audit-1.0.har)

## 在 Harcat 中复核

从 [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=suminwell.harcat) 安装 Harcat，也可从 [GitHub Releases](https://github.com/ceendev/harcat/releases) 下载 VSIX。使用[旧扩展](CHANGELOG.md#021)的用户需要单独安装 Harcat 并禁用旧扩展。若打开文件时仍使用旧扩展，可在「重新打开编辑器的方式」中为 `*.har` 选择 Harcat 作为默认编辑器。自定义快捷键请使用 `harcat.open`。以下示例使用 2.0 格式的合成订单。

1. 打开[订单样例](docs/examples/har-audit-2.0.example.har)。点击「上下文」，左侧的 `har-audit-2.0.example.har - [上下文]` 会展开 `app` 和 `order`。点击「审计」，右侧的 `har-audit-2.0.example.har - [审计]` 可切换「报告」和「脚本」。每个脚本以名称作为子选项卡，选中后可查看说明和只读源码。
2. 点第一行「报告」列的「10 项」查看本次请求的统计和待办。第二行重试有 15 项待办。第三行未提供审计，仍可查看本地发现的 3 项缺失。普通 HAR 隐藏报告列。
3. 双击第一行，Inspector 顶部的 URL 左侧会显示 `#1`。向左拖动分隔条，最窄时只保留 ID 列。点击 ID 可以切换请求。请求列表、Inspector 和报告使用同一编号，依次取有效的 `AuditEntry.id`、Reqable 的 `_id` 或从 1 开始的原始序号。筛选不会改变编号。
4. 在请求面板选择「主机」「路径」「参数」或「请求头」。审计表依次显示**名称、值、预期值、归属、描述、输入、算法、补充信息、审计结果**。子项默认全部展开。**双击父行**或单击名称旁的箭头即可折叠或展开，重新展开时保留子项的折叠状态。拖动表头分隔线可调整列宽，横向滚动时保留名称列。
5. 选择「请求体 → 审计」。`order` 是一个对象，「值」列显示 `-`，展开后可逐行查看原始字段。`order.quantity` 保留原底色。`amount` 保留原值 `90`，其下的 `unitPrice` 和 `quantity` 是审计额外解析的子字段，两行都用**淡青色底纹**标出。
6. 在「算法」单元格或浮窗中点击「单价 × 数量」。两处都会显示复核结果 `100`，原始值 `90` 和「未通过」结论保持不变。双击「审计」按钮所在的标题栏可在独立标签页查看审计树。JSON、文本、Hex 等模式仍查看原始正文。

![订单金额的原始值为 90，复核结果为 100，淡青色标出审计解析的单价和数量](docs/images/har-audit-2.0.png)

鼠标悬停在「值」或「预期值」上，可在浮窗中查看完整的纯文本。原有换行会保留，HTML 标签和模板表达式按原文显示。分组或缺省值的占位符不会弹出浮窗。

「描述」「输入」「算法」和「补充信息」的浮窗支持渲染 HTML。将鼠标移入浮窗可滚动、选取文字或操作控件。移开鼠标或按 `Esc` 收起浮窗。

2.0 文件自动显示「审计」入口。提供上下文时显示「上下文」入口，提供脚本时显示「脚本」选项卡。打开文件不会执行审计脚本，只有主动操作才会在隔离环境中复核。普通 HAR 和 Reqable 文件无需转换。响应字段不参与报告统计。

选中主机、字段、报告或脚本中的文字后，可以在选区上右键复制。搜索框等可编辑区域保留编辑菜单。在请求列表空白处右键不会弹出剪贴板菜单。

### 审计缺失和未审计

当 HAR 版本至少为 `1.2`，且 `log.comment` 一次解码得到的对象包含 `engine: "AUDITHAR"` 和至少为 `"2.0"` 的 `version` 时，Harcat 会逐条核对实际主机、路径段、查询参数、请求头和正文。即使只有文件声明也会检查缺失。[仅上下文样例](docs/examples/har-audit-2.0.context-only.har) 可查到 31 项缺失。1.0 文件仍由 `log._audit` 开启缺失检查。

| 情况 | 页面显示 | 统计方式 |
| --- | --- | --- |
| 字段没有自己的有效审计结论 | 审计缺失，缺少的审计列显示 `—` | 计入本地缺失和待办 |
| 生产者明确标记为未审计 | 未审计 | 计入生产者的未审计结论 |
| 父项有子字段，但自身没有结论 | 父项显示审计缺失 | 父项计 1 项缺失，子项逐个检查 |
| 文件未保存正文 | 不从审计树生成正文 | 保留报告中的结论，无法推断未记录的正文还有哪些字段 |

每个请求字段单独计数，包括父项、原始子字段、数组元素和审计额外解析出的子字段。比如 `disk`、`disk.free` 和 `disk.total` 都没有结论，就计 3 项缺失。如果 `disk` 标了「未审计」，两个子字段没有结论，则计 1 项未审计和 2 项缺失。折叠表格不会改变统计。

启用缺失检查后，文件报告和单条请求报告的「字段统计」都会显示「审计缺失」，即使计数为 0。文件报告的问题清单中，缺失数为 0 时对应的筛选按钮会置灰。

Inspector 和独立正文页使用同一份字段列表。请求体的顶层字段取自 `request.postData`。有成员的 JSON 对象和数组在「值」列显示 `-`，折叠后也保持不变。空对象和空数组显示 `{}` 和 `[]`，内容恰好为短横线的字符串显示 `"-"`。可在「文本」模式查看完整正文。原生子字段、数组元素和 URL 路径段保留原底色。

已匹配的字段下还会列出审计额外解析的子字段，排在同级原始字段之后。审计树、单条请求待办和文件问题清单用相同的淡青色底纹表示这种来源。底色只表示来源，审计结果仍看「审计结果」列。Harcat 不会改写原文件。

### 查看 multipart 表单

从 0.1.44 起，普通 HAR 和带审计的 HAR 都可以在「参数」里查看 `multipart/form-data` 表单，并用「请求参数」搜索字段名、值或文件名。表单保留原始顺序、重名项和空值。上传文件的参数行显示文件名，正文仍可在「请求体」中查看。

表单不完整或分隔符冲突时，「请求体」仍保留原文，审计表会按整段正文展示。

### 查看单条请求报告

点击请求行末的「报告」按钮。弹窗顶部的编号与 Inspector 一致，展开「请求详情」可以查看完整 URL、平台和请求说明。1.0 请求还会显示原有的审计 ID。

拖动标题栏可以移动窗口，拖动任意边或角可以调整大小。双击标题栏或点击右上角的最大化按钮，报告会铺满当前 HAR 标签页。再次操作即可还原，搜索条件和已展开的详情会保留。

![单条请求的 10 项待办，展开 order.amount 对比值 90 与预期值 100](docs/images/har-audit-2.0-request.png)

- **字段统计**分列显示独立字段结论和审计缺失。整条请求的问题也会列入待办，但不计入字段统计。示例第二条请求有 1 项整条「未审计」和 14 项字段「审计缺失」，可分别筛选。
- **搜索待办**可以按名称、位置、值、预期值、归属或路径查找。存在多种状态时可叠加筛选。例如选择「未通过」后输入 `amount`，即可定位到订单金额。这里的筛选不影响主列表。
- **悬停查看**「值」或「预期值」的完整纯文本。浮窗打开时，按一次 `Esc` 收起浮窗，再按一次关闭报告。
- **滚动查看**较长的待办列表、请求详情和字段值。窗口较矮时，统计和待办一起滚动，标题栏始终可见。
- **展开一行**可对比完整值，阅读补充信息、描述、输入和算法，查看字段路径和原始引用。位置中的方括号使用 HAR 数组从 0 开始的下标，`参数 [1]` 指第二个参数，即使同名也能区分。按 `Esc` 关闭弹窗。

### 查看文件审计报告

「报告」默认打开**可视报告**。2.0 文件按当前记录计算统计和问题清单，重新排列或删除请求后再打开文件即可看到更新后的结果。点击右上角的**原始报告**查看 `log.comment` 解码后的完整对象，1.0 文件显示 `log._audit`。切回可视报告时保留问题筛选、已展开的详情和滚动位置。

![示例报告的三张请求审计卡片、请求统计、字段统计和问题清单](docs/images/har-audit-2.0-report.png)

- **请求审计**按请求计数。样例共有 3 次请求，2 次提供审计，1 次未提供。第二条请求明确给出「未审计」，因此计入「提供审计」。第三条只有编号和备注，计入「未提供审计」。
- **请求统计**只统计整条请求的独立结论。2.0 文件从 `request.comment` 解码后的 `status` 读取该结论。若所有请求都只提供字段结论，这五项计数就都是 0。样例只有第二条请求提供了 `AuditRequest.status`。
- **字段统计**展示五类独立字段结论，另列本地缺失。样例有 12 项独立结论和 22 项缺失，合计 34 项。1.0 文件中的原始统计与字段树不一致时会额外展示复核结果。
- **问题清单**可同时按状态、平台和版本筛选。右侧平台菜单按问题组计数，筛选只影响清单，顶部统计始终覆盖全文件。样例的 28 项问题中有 22 项审计缺失，选中 `Demo` 后可见其中 19 项。相同问题合并显示时，「共出现」保留每次请求中实际发生的次数。
- **展开问题**可按请求编号查看每次出现的值、预期值、说明和已有引用。平台、版本、请求名、问题层级、字段路径和引用位置、归属、状态及错误码都一致的问题合并展示。文件级异常及无法定位的引用单独列出。

遇到异常可展开「审计数据提示」查看具体位置。2.0 的某个节点损坏时，其他有效节点仍可查看。符合识别条件的更高版本会按已知字段读取。旧版 `_audit` 遇到未知版本时只展示原始报告和提示。

### 按平台和版本筛选

只要有一条请求标注了平台名称，应用下拉框后就会出现平台筛选。三个下拉框的首项分别为「全部域名」「全部应用」「全部平台」。选择「全部平台」会清除平台和版本限制，保留其他筛选条件。

平台菜单按整个文件统计请求数，只列出文件中有名称的版本。没有版本号的平台可直接勾选。勾选平台可查看它的所有版本，也可在多个平台下分别勾选多个版本。各勾选项取并集，再与域名、应用程序、快捷过滤和搜索条件取交集。

没有平台名称的记录在清除平台筛选后可见。选择一个版本时，也会显示该平台没有指定版本的请求。例如选中 `Demo / 1.0`，会命中示例中的第 1 条和第 2 条请求。

## Development

The VS Code extension starts in `src/extension.js`. The HAR editor and
standalone tabs live in `src/webview/`, with separate modules for `inspector/`,
`viewer/`, `toolbar/` and `audit/`. Icons and the vendored jQuery file live in
`assets/`. Edit the sources and run `npm run build` to regenerate `dist/`.

Use Node.js 22 or later to build and check the extension.

```bash
npm ci
npm run check
npm run check:cli
npm run package
npm run check:package
```

Press **F5** in VS Code to build and start the Extension Development Host,
then open `test/fixtures/example.har` or `docs/examples/har-audit-2.0.example.har`.
To test the browser viewer, run `npm run build:cli` and
`node dist/cli/bin/harcat.js docs/examples/har-audit-2.0.example.har`.
Run `node dist/cli/bin/harcat.js stop` when finished.

The package command creates `harcat.vsix`. Install it with VS Code's
**Extensions: Install from VSIX...** command.

For the desktop app, use Node.js 22.12 or later, then run
`npm ci --prefix desktop`, `npm run check:desktop` and `npm run package:desktop`
from the repository root after `npm ci`. The native build writes installers
for the current OS and CPU to `dist/desktop/release/`.

GitHub Actions checks pushes and pull requests targeting `ceen` or `main`.
Pushing a new version to `ceen` creates a GitHub Release with the desktop
installers, SHA-256 checksums and VSIX, then publishes the
extension to Marketplace and the CLI to npm. See [Publishing](PUBLISHING.md)
for versioning, verification and retries.

## License and attribution

Harcat is released under GPL-3.0 and retains the original project's license
and copyright notices. See the [source for 0.2.8](https://github.com/ceendev/harcat/tree/v0.2.8)
and [third-party notices](THIRD_PARTY_NOTICES.md).

The Harcat icon was created specifically for this project without using the
upstream artwork as an input or reference. See
[Icon provenance](PUBLISHING.md#icon-provenance).
