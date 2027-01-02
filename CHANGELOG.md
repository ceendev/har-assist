# Changelog

All notable changes to Harcat are documented here.

## 0.2.8

- Open HAR files in a standalone macOS, Windows or Linux app. Use the system
  picker, drag files into the window or open a file from the file manager.
  Each capture stays local, with independent windows for bodies and reports.
- Ship macOS DMGs for Apple silicon and Intel, a Windows x64 installer with
  a Start menu shortcut, and Linux x64 DEB, RPM and AppImage packages.
  The macOS builds use ad hoc signatures and have not been notarized.
  The Windows installer is unsigned.

## 0.2.7

- Hover over a value or expected value in the Inspector, a detached audit
  table or a request report to read and copy the full text. Previews preserve
  line breaks and show HTML tags and template expressions literally.
- Scroll long previews even in narrow windows. Press `Esc` to dismiss a
  preview while keeping the request report open.

## 0.2.6

- Double-click a parent row in Inspector audit tables or detached body views
  to collapse or expand its branch. Nested folds are preserved.
- Count each request field without a valid verdict as **审计缺失** across the
  Inspector, request and file reports, and CLI. A parent and two children
  with no verdicts now count as three gaps, including audit-derived children.
- Use a matching `$body` verdict when the direct field annotation supplies
  only a description. Resolve child verdicts independently.

## 0.2.5

- Show **审计缺失** even when the count is zero in file and request reports
  whenever Harcat checks field coverage. The issue list keeps the filter
  visible and disables it when there are no matching gaps.
- Clarify that request totals count explicit whole-request verdicts. Field
  verdicts and missing coverage are counted separately.

## 0.2.4

- Open a capture with `harcat capture.har` in a local or remote browser.
  Each file gets a separate link on one background HTTP service. The CLI
  prints file details, addresses, PID and stop instructions, and opens the
  default browser on a desktop. Use `harcat status` and `harcat stop` to
  manage the service. Share links only on trusted networks.
- Inspect requests, responses and audit reports using the same viewer as
  VS Code. Browser HTML previews are static. Incomplete captures without a
  response or initiator stack can still be inspected.
- Update the Marketplace title to **Harcat - Har File Viewer & Http Archive Viewer**.
  The extension ID stays `suminwell.harcat`.

## 0.2.3

- Rename the VS Code Marketplace listing to **Harcat - HAR Viewer(HTTP Archive Viewer)**.
  The extension ID remains `suminwell.harcat` and the editor is still called **Harcat**.

## 0.2.2

- Update links in the VS Code extension, npm CLI and documentation to
  [ceendev/harcat](https://github.com/ceendev/harcat).
- Use Harcat consistently in the Marketplace description and installation
  guide. The extension ID and CLI command stay the same.
- Use `HARCAT_VSIX` and `HARCAT_TEST_ROOT` for packaged extension tests.

## 0.2.1

- Install **Harcat** as `suminwell.harcat`. The old `yeceen.har-assist` listing
  has been removed. To migrate, install Harcat and select it as the default
  editor for `*.har`.
- Update custom keybindings from `har-assist.open` to `harcat.open` and use
  `harcat.editor` for file associations.
- Install the companion CLI with `npm install -g @suminwell/harcat`. Run
  `harcat summary`, `harcat list` or `harcat issues` on a capture or stdin.
  The CLI and VS Code extension share the HAR Audit 1.0 and 2.0 reader.

## 0.2.0

- Read HAR Audit 2.0 from native HAR comments. Audit results follow their
  entries, request headers and query parameters through reordering and deletion.
  Standard HAR, Reqable and HAR Audit 1.0 remain supported.
- Recalculate request and field totals, missing coverage, issues and platform
  filters from the current capture. Inspect the original file declaration in
  the raw report. A damaged comment leaves other results available.
- Show the same request number in the list, Inspector and reports. Keep
  original notes searchable and preserve precise numbers in detached views.
- Load context, scripts and request body audits from their 2.0 locations.
  User-triggered checks run in isolation and leave captured data unchanged.
- Add the 2.0 specification, TypeScript definitions and two example captures
  with expected results.

## 0.1.45

- Link the README to the standalone HAR Audit 1.0 specification in
  `AUDITHAR.md`. The file format stays the same.
- Move the icons and bundled jQuery to `assets/`. The Marketplace listing
  and README now use `assets/icon.png`. The full-size `icon-master.png`
  stays in the source repository. Icon provenance is now in `PUBLISHING.md`.

## 0.1.44

- Read multipart form fields from captured text when the HAR omits form
  parameters. Preserve repeated names, empty values and uploaded filenames
  in the Inspector and parameter search. Incomplete forms keep their full body.
- Keep an overall `$body` verdict above the captured fields in both audit
  views. Direct field audits take priority, nested audits fill gaps and
  only additional analysis gets the teal background. Report pointers and
  the original capture stay intact.

## 0.1.43

- Show `-` for request body objects and arrays whose members already appear
  as rows in the Inspector and detached body tabs. Empty objects and arrays
  remain visible as `{}` and `[]`. Report details keep the full JSON.
- Keep a scalar's original value visible when an audit adds child fields.
  A literal hyphen string appears as `"-"` to distinguish it from a group.

## 0.1.42

- Highlight child fields derived by the audit in light teal across the
  Inspector, detached body tabs, request reports and file issue lists.
  Captured JSON fields, array elements and URL path segments keep their
  usual backgrounds. Extra children appear under matching fields without
  adding top-level body fields or changing coverage counts.
- Show the original JSON text for objects and arrays in the value column.
  Hover to read or copy the full value, including duplicate keys and large
  numbers. Report details show the same captured values.

## 0.1.41

- Drag a request report by its title bar, resize it from any edge or corner,
  or double-click the title bar to maximize and restore it in the HAR tab.
- Scroll through long lists, request details and field values while the
  window controls stay visible. Narrow reports stack comparisons and keep
  searches and expanded details when the window size changes.

## 0.1.40

- Open context and audit tabs with the source HAR tab's name. Filter the
  report's issue list by platform, version and status together.
- Inspect captured request body fields in their original order in both the
  Inspector and detached views. Match audit details to the captured values,
  including nested JSON, repeated form fields and large numeric identifiers.
- With a file report, see **审计缺失** separately from **未审计** for the
  host, path segments, query parameters, headers and body fields. Request
  dialogs and the visual file report count these gaps locally. The original
  report and its references stay intact.

## 0.1.39

- Review a request's outstanding audit items in a compact, searchable table.
  Filter by result and compare captured and expected values side by side.
  Original header and parameter positions distinguish duplicate names.
- Expand an item for its full values, notes, inputs, algorithm and source paths.
  Narrow editor groups show each comparison below its name. Requests with
  only a request-level issue display the reason directly.

## 0.1.38

- Show visible tooltips for **上下文**, **审计**, **区分大小写** and **清除搜索**
  on hover or keyboard focus, including in narrow editor groups.
- Show only named versions in the platform menu. Platforms without version
  numbers have no empty expansion control. Requests without a version still
  match every selected version of their own platform.

## 0.1.37

- Switch between the visual audit report and the original JSON in the upper
  right. The visual report keeps its filters, expanded rows and scroll position.
- See total requests, requests with audit data and requests without it on
  three cards. Compare request and field verdicts separately, filter grouped
  issues by status and expand a row to inspect each occurrence.
- Open each audit script in a named tab with read-only JavaScript highlighting.
  Hover over the new toolbar icons for **上下文** and **审计**.
- Keep right-click actions on selected text and in editable controls. Suppress
  the clipboard menu over empty space.

## 0.1.36

- Double-click the Inspector URL or focus it and press Enter to copy the full
  address. A brief **已复制** appears after a successful copy.
- Maximize the Inspector within the current HAR tab and restore the previous
  split with the same button. Both Maximize and Close use VS Code panel icons.
- Highlight column boundaries with a one-pixel guide on hover, drag and
  keyboard focus. The wider drag targets remain available in all tables.

## 0.1.35

- Move the domain, application and platform labels into the first options
  (**全部域名**, **全部应用**, **全部平台**) to leave more room for search.
- Choose **全部平台** at the top of the platform menu to clear platform and
  version selections while keeping the other filters in place.

## 0.1.34

- Double-click the mode bar in either Raw view, the request body or the
  response body to open the current view in a separate tab. The hint appears
  on hover, freeing a line for the content. Keyboard users can focus the bar
  and press Enter.
- Reuse the open tab for the same entry and view. Raw tabs keep the complete
  HTTP message in text and Hex, including decoded Base64 body bytes.

## 0.1.33

- Hide empty Inspector tabs for each request and response. Keep a tab selected
  when the next entry has data for it, including audit-only paths and bodies.
- Display and search Reqable entry comments and standard HAR request and
  response comments as plain text.
- Count audited requests by platform and version. Select multiple platforms
  or individual versions. Unspecified versions match any version of their own
  platform. A version without a platform is ignored.
- Move the scope and match mode into the search box and keep the text input
  accessible in narrow editor groups.

## 0.1.32

- Drag the Inspector divider to leave just the request ID column. Match the
  selected row to the ID badge beside the URL, even after filtering.
- Compare captured and expected values side by side. The audit verdict now
  appears in the last column.
- Hover over descriptions, inputs, algorithms and additional information to
  read long notes or use rendered HTML controls. The popup and the table share
  the same check results in the Inspector and in standalone body tabs.

## 0.1.31

- Read optional HAR Audit 1.0 context, scripts, request reports and file reports.
  Validate field counts and references while keeping the original report available.
- Add the Host tab, expandable field tables and a body audit mode that also works
  in standalone tabs. Move the case toggle inside the search box.
- Render scoped HTML and CSS with read-only HAR data. Run interactive checks
  in an isolated QuickJS worker on user action.

## 0.1.30

- Rename the HTML preview confirmation button to “确认预览”; keep the risk notice
  and explicit-confirmation behavior unchanged.

## 0.1.29

- Replace disabled HTML preview with a risk notice and “开始真实预览” button.
  No HTML frame or live resources are loaded until explicitly confirmed; each
  request, new tab and return to Preview requires a fresh confirmation.
- Allow scripts, external resources, links and forms in confirmed previews, and
  resolve relative resources against the recorded request URL in standalone tabs
  as well as the Inspector. Preserve page-owned policies and original HAR bytes.
- Keep active pages isolated from the VS Code host and ignore preview-originated
  messages that impersonate extension messages. Browser/site restrictions still apply.

## 0.1.28

- Rename the request Path tab to “路径” and move Parameters ahead of Request
  Headers, keeping each tab's contents and behavior unchanged.

## 0.1.27

- Add a Request Path tab between Raw and Request Headers, listing each URL path
  segment in a numbered, two-column table with independently resizable columns.
- Exclude the URL authority, query and fragment while preserving recorded path
  spelling, percent-encoding, dot segments and empty segments; refresh on selection.
- Render Inspector table cells as literal text, retaining Unicode characters such
  as emoji without interpreting captured values as HTML or changing HAR data.

## 0.1.26

- Theme text/code search inputs, buttons, checkboxes and panels with VS Code colors,
  removing CodeMirror's default light gradients and keeping controls readable in
  dark, light and high-contrast themes. Use compact Chinese search labels.
- Hide the Hex search toolbar by default; open it from the right-hand Find button
  or Ctrl/Cmd+F and close it with the close button or Escape, reclaiming its space.
- Retain Hex selection and keyboard copying while search is closed, and keep Find
  working after mode switches. Apply the shared fix to request/response bodies,
  Raw views and standalone tabs.

## 0.1.25

- Remove the extra blank space below collapsed request and response headers by
  overriding the expanded panel's minimum height only while collapsed.
- Preserve expanded panel sizing, splitter dragging and the one-open-panel rule.
- Color both response header badges by status class: blue for 1xx, green for 2xx,
  yellow for 3xx, orange for 4xx, red for 5xx, and neutral for zero/unknown status.
  Refresh the colors when selecting requests, including while collapsed.

## 0.1.24

- Redesign the request overview with Reqable-style basic information and collapsible
  application, connection, timing and size groups, with aligned resizable columns.
- Read Reqable's application/connection metadata and microsecond timestamps, and
  match its complete header/message size display without double-counting standard HAR.
- Fall back to standard HAR timing fields where available, without double-counting
  SSL; show unknown values as dashes and preserve real zero sizes and durations.
- Keep the full URL in the Inspector bar and retain the body and Raw viewers.

## 0.1.23

- Remove the Base64-only Hex restriction from request/response bodies and their
  standalone tabs. JSON, plain text, XML, HTML and other recorded text support Hex.
- Use the unformatted HAR text as UTF-8 when no decoded Base64 bytes are available,
  preserving whitespace, line endings, BOMs, escapes, duplicate keys and numbers.
- Retain direct Base64 byte decoding, image/media previews and complete-message
  Raw views, without adding encoding banners or changing the HAR source.

## 0.1.22

- Keep UTF-8 text readable in both complete-message Raw views when a Base64 HAR
  body has no MIME type or Content-Type header, preserving its BOM and Hex bytes.

## 0.1.21

- Correct both Raw tabs to offer exactly **文本** and **Hex**, showing the complete
  HTTP message in either mode: start line, all headers, separator and body.
- Append Base64-decoded body bytes directly after the serialized headers in Raw
  Hex, preserving binary values, character encodings and BOMs without re-encoding.
- Enable complete-message Raw Hex for text-only and empty bodies as well. Keep
  body-only viewers separate, with no extra encoding/provenance banners.

## 0.1.20

- Fix Raw Hex to display the independently captured body bytes, labeled
  **正文 Hex**, instead of UTF-8 re-encoding a reconstructed HTTP message.
- Only enable Hex for explicitly saved, valid Base64 bytes in Raw, body and
  standalone views; never invent bytes from text-only or missing captures.
- Remove encoding/provenance banners and their empty rows while preserving
  byte-exact selection/copy, charset-independent Hex and SVG text previews.

## 0.1.19

- Horizontally scroll the request list to read complete URLs, sizing the URL
  column from visible rows rather than truncating addresses with an ellipsis.
- Pin duration and status cells and their headers to the right, retaining row
  highlighting, column resizing and the vertically sticky header.
- Preserve horizontal position during keyboard request navigation, and resize
  the scrollable grid when filters or fonts change.

## 0.1.18

- Remove the Base64 byte-source hint and its row from Hex views in the inspector
  and standalone tabs, without changing decoded bytes, search or copy behavior.

## 0.1.17

- Use the shared read-only CodeMirror/Text and virtualized Hex viewer in both Raw
  tabs, with line numbers, search, byte selection/copy and resizable panel layout.
- Preserve complete reconstructed HTTP messages without body formatting or
  redaction, and explicitly distinguish them from captured transport bytes.
- Remember each Raw tab's display mode, update on request selection, and release
  inactive viewers; use the response's recorded HTTP version in its status line.

## 0.1.16

- Replace JSONEditor with a bundled, read-only CodeMirror 6 content viewer for
  JSON, XML, HTML, JavaScript, CSS and plain text in the inspector and body tabs.
- Add a virtualized Hex view with byte offsets, ASCII, byte search, selection and
  clipboard support; preserve Base64 bytes and label text-derived UTF-8 bytes.
- Add image zoom/pan/rotation, native audio/video controls and opt-in sandboxed
  HTML preview without scripts, external resources or navigation.
- Preserve original body payloads when opening tabs and switching display modes.
- Format JSON without rounding large integers or discarding duplicate keys.

## 0.1.15

- Package only the required browser bundles, UI assets and third-party notices,
  excluding duplicate Ace builds, examples, source maps and development files.
- Keep JSON code highlighting, formatting and folding without changing the viewer.
- Show XML, plain text and malformed JSON as original text without JSON validation
  error panels, including in standalone body tabs.
- Verify the actual VSIX's size, resources and body-viewer behavior before publishing.

## 0.1.6

- Fix quick-filter group lookup so every toolbar button filters requests correctly,
  with OR within groups and AND across groups.
- Normalize domains consistently in dropdown options and request entries, recognize
  WebSocket handshakes and SVG images, and use captured response metadata as fallbacks.
- Search full request/response headers and bodies, including UTF-8 base64 text,
  with value-based prefix and exact matching.
- Preserve native toolbar keyboard controls and restrict request navigation to
  visible results; close stale inspectors when their request is filtered out.
- Add DOM interaction regression tests for toolbar controls and filter combinations.

## 0.1.5

- Rebrand the extension as `Har Assist` with extension ID
  `yeceen.har-assist` and repository `ceendev/har-assist`.
- Replace the previous artwork with a new network-flow and assistant-spark icon.

## 0.1.4

- Reveal a copy button when hovering or focusing the Inspector URL bar.
- Replace the copy icon with a checkmark briefly after a successful copy while
  retaining pointer-local feedback.

## 0.1.3

- Show URL copy feedback beside the pointer instead of in VS Code's global
  notification area.

## 0.1.2

- Copy the selected request URL to the system clipboard by double-clicking the
  Inspector URL bar.
- Show a VS Code notification after the URL is copied.
- Correct the response Inspector's expand and collapse chevrons.

## 0.1.1

- Move the selected request URL into the top Inspector bar.
- Allow long URLs to be scrolled with the scrollbar, mouse/touch dragging,
  mouse wheel, or keyboard navigation.

## 0.1.0

- Rebrand the extension as `yeceen.har-editor` with an original icon and an
  independent Marketplace presentation.
- Open `.har` files automatically through a read-only custom editor.
- Load HAR content directly without VS Code's text-document size limit.
- Add domain, application, protocol, method, content-type, status, and text
  filters.
- Show sequence numbers, application names, and complete URLs in the request
  list.
- Redesign the inspector as resizable request and response sections.
- Add draggable request/inspector splitting and resizable table columns.

Earlier development history remains available in the Git repository.
