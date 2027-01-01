#!/usr/bin/env node
'use strict';

const { readFileSync } = require('node:fs');
const { parseArgs } = require('node:util');
const { version } = require('./manifest.json');
const { readCapture, fieldLocation, label } = require('../webview/audit/audit-data');

const help = `Har Assist ${version}

用法  har-assist <summary|list|issues> <文件.har|-> [--json]

  summary    请求数、审计覆盖、字段统计和待办数
  list       请求编号、方法、状态码、平台、主机和路径
  issues     未通过、未审计、无法审计、审计异常和审计缺失

  -          从标准输入读取 HAR
  --json     以 JSON 输出结果和数据提示
  -v, --version   查看版本
  -h, --help      查看帮助

示例  har-assist summary capture.har
      har-assist issues - --json < capture.har`;

// Captures are untrusted. Keep terminal control sequences out of human output.
function text(value) {
    return String(value ?? '—').replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, ' ');
}

function load(input) {
    const source = readFileSync(input === '-' ? 0 : input, 'utf8').replace(/^\uFEFF/, '');
    let file;
    try {
        file = readCapture(source).file;
    } catch (error) {
        throw new Error(error instanceof SyntaxError ? 'HAR JSON 解析失败' : '无法解析 HAR 记录');
    }
    if (!file || !file.log.entries.every(e => typeof e?.request?.url === 'string')) {
        throw new Error('HAR 应包含 log.entries 数组，且每条记录都应有 request.url');
    }
    if (!file.supported) throw new Error(file.warnings.join(' ') || '无法读取此审计版本');
    return file;
}

function findings(file) {
    // A partial 1.0 capture may have local verdicts without a file-level index.
    const issues = file.hasReport ? file.issues : file.requests.flatMap(r => r?.issues || []);
    return issues.concat(file.missing);
}

function summary(file, row) {
    const {requests, ...fields} = file.summary;
    const audited = file.hasReport || file.requests.some(Boolean);
    const result = {
        har: file.log.version ?? null,
        audit: file.v2 ? file.report.version : audited ? '1.0' : null,
        requests,
        provided: audited ? file.requests.filter(r => r?.provided).length : null,
        requestCounts: audited ? file.requestCounts : null,
        fields: audited ? fields : null,
        missing: file.hasReport ? file.missing.length : null,
        issues: audited ? findings(file).length : null
    };
    row('HAR', result.har, '请求', requests);
    if (audited) {
        row('HAR Audit', result.audit, '提供审计', result.provided, '未提供审计', requests - result.provided);
        row('独立字段结论', Object.values(fields).reduce((a,b) => a+b,0), '审计缺失', result.missing, '待办', result.issues);
        row('通过', fields.passed, '未通过', fields.failed, '未审计', fields.unaudited,
            '无法审计', fields.unauditable, '异常', fields.errors);
    }
    return result;
}

function target(url) {
    try {
        const parsed = new URL(url);
        if (['http:', 'https:', 'ws:', 'wss:'].includes(parsed.protocol)) return parsed.host + parsed.pathname;
    } catch (_) { /* Never fall back to a full URL with credentials or query parameters. */ }
    return null;
}

function list(file, row) {
    row('ID', '方法', '状态码', '平台', '主机和路径');
    return file.log.entries.map((entry, index) => {
        const id = file.displayIds[index];
        const method = entry.request.method ?? null;
        const status = entry.response?.status ?? null;
        const platform = file.requests[index]?.platform || null;
        const address = target(entry.request.url);
        row(id, method, status, platform, address);
        return {id, method, status, platform, target:address};
    });
}

function issues(file, row) {
    row('ID', '状态', '字段');
    return findings(file).map(issue => {
        const request = issue.index !== undefined ? file.requests[issue.index]
            : issue.entry && file.ids.get(issue.item.requestId);
        const id = request?.displayId ?? null;
        const field = issue.node && request ? fieldLocation(request,issue.node).path
            : issue.fileLevel ? '文件' : request ? '整条请求' : '无法定位';
        row(id, label(issue.status), field);
        return {id, status:issue.status, field};
    });
}

function main() {
    const {values, positionals} = parseArgs({options:{
        json:{type:'boolean'}, help:{type:'boolean',short:'h'}, version:{type:'boolean',short:'v'}
    }, allowPositionals:true});
    if (values.version) return console.log(version);
    if (values.help || !process.argv.slice(2).length) return console.log(help);
    const [command, input] = positionals;
    const commands = {summary, list, issues};
    if (positionals.length !== 2 || !Object.hasOwn(commands,command)) throw new Error(help);
    const file = load(input);
    const row = values.json ? () => {} : (...cells) => console.log(cells.map(text).join('\t'));
    const result = commands[command](file, row);
    if (values.json) console.log(JSON.stringify({result, warnings:file.warnings}));
    else for (const warning of file.warnings) console.error(text(warning));
}

process.stdout.on('error', error => {
    if (error.code === 'EPIPE') process.exit(0);
    throw error;
});
try {
    main();
} catch (error) {
    console.error(error.message === help ? help : text(error.message));
    process.exitCode = 2;
}
