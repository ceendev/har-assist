# Third-party notices

The desktop app and npm CLI ship the browser bundles and runtime assets under `web/`.
The corresponding dependency licenses are under `licenses/`, grouped by
package name and version. The paths below refer to the VS Code extension.

The desktop app also ships [Electron](https://www.electronjs.org/) and Chromium.
The distribution includes `LICENSE.electron.txt` and `LICENSES.chromium.html`
in the Mac app's `Contents/Resources` or next to the executable on Windows and Linux.

Harcat bundles [CodeMirror 6](https://codemirror.net/), its selected language
packages and supporting libraries (including Lezer, style-mod, crelt and
w3c-keyname) into `dist/webview/components.bundle.js`. Their license files and package
metadata identifying versions and authors are retained under `node_modules/`.
CodeMirror and Lezer use the MIT license. The bundle is generated with esbuild;
separate library source trees and development tooling are not shipped.

[Codicons](https://github.com/microsoft/vscode-codicons) by Microsoft supplies the
unmodified icon font and CSS. The icon font uses CC-BY-4.0 and the code uses MIT;
see `node_modules/@vscode/codicons/LICENSE` and `LICENSE-CODE`.

The following MIT-licensed components also retain their attribution here:

- [jQuery 3.3.1](https://jquery.com/), (c) JS Foundation and other contributors.
  The original notice remains in `assets/vendor/jquery.min.js`.
- [lossless-json](https://github.com/josdejong/lossless-json), copyright (c)
  2016-2026 Jos de Jong. Its license is included under `node_modules/lossless-json`.
- [quickjs-emscripten 0.32.0](https://github.com/justjake/quickjs-emscripten),
  copyright (c) 2019-2024 Jake Teton-Landis. The worker bundles
  `quickjs-emscripten-core` and the single-file browser release.
- [QuickJS JavaScript Engine](https://bellard.org/quickjs/), copyright (c)
  2017-2021 Fabrice Bellard and copyright (c) 2017-2021 Charlie Gordon.
  Its WebAssembly build runs inside the audit worker.

## MIT license

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies
of the Software, and to permit persons to whom the Software is furnished to do
so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
