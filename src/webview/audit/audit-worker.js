/* eslint-env worker */
const variant = require('@jitl/quickjs-singlefile-browser-release-sync').default;
const { newQuickJSWASMModuleFromVariant } = require('quickjs-emscripten-core');
const guest = require('./audit-guest.txt');

// Single-use worker. Use a separate VM, no module loader or host callbacks.
// Never evaluate a producer's JavaScript in a Webview or in this worker's JS.
async function run(message) {
    const quickjs = await newQuickJSWASMModuleFromVariant(variant);
    const vm = quickjs.newContext();
    try {
        const deadline = Date.now() + 1500;
        vm.runtime.setInterruptHandler(() => Date.now() >= deadline);
        vm.runtime.setMemoryLimit(96 * 1024 * 1024);
        vm.runtime.setMaxStackSize(512 * 1024);
        const input = vm.newString(message);
        vm.setProp(vm.global,'auditInput',input);
        input.dispose();
        const result = vm.evalCode(guest, 'audit.js', {type:'global'});
        if (result.error) {
            result.error.dispose();
            throw Error('审计脚本中断或超出资源限制');
        }
        result.value.dispose();
        while (vm.runtime.hasPendingJob()) {
            const jobs = vm.runtime.executePendingJobs(32);
            if (jobs.error) {
                jobs.error.dispose();
                throw Error('审计脚本中断或超出资源限制');
            }
            if (Date.now() >= deadline) throw Error('审计脚本运行超时');
        }
        const output = vm.getProp(vm.global,'auditOutput');
        try {
            if (vm.typeof(output) !== 'string') throw Error('审计脚本中断或异步操作未完成');
            const json = vm.getString(output);
            if (json.length > 1024 * 1024) throw Error('脚本输出过大');
            return JSON.parse(json);
        } finally { output.dispose(); }
    } finally { vm.dispose(); }
}
self.onmessage = async ({data}) => {
    try { self.postMessage(await run(data)); }
    catch (error) { self.postMessage({error: error.message || '审计脚本运行失败'}); }
};
