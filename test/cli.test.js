const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { copyFileSync, mkdtempSync, readFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');

const root = resolve(__dirname,'..');
const scratch = mkdtempSync(join(tmpdir(),'harcat-cli-'));
const cli = join(scratch,'node_modules/@suminwell/harcat/bin/harcat.js');
const example = name => join(root, 'docs/examples/har-audit-' + name + '.har');
const manifest = require('../src/cli/manifest.json');

// Exercise the installable artifact without access to project dependencies or a registry.
before(() => {
    const npm = args => execFileSync(process.execPath, [process.env.npm_execpath,
        '--offline', '--ignore-scripts', '--no-audit', '--no-fund', ...args], {cwd:scratch,encoding:'utf8'});
    const [pack] = JSON.parse(npm(['pack',join(root,'dist/cli'),'--json']));
    assert.equal(pack.id, '@suminwell/harcat@' + manifest.version);
    assert.equal(manifest.version, require('../package.json').version, 'CLI and extension versions must match');
    assert.deepEqual(manifest.bin, {harcat:'bin/harcat.js'});
    assert.ok(pack.files.some(f => f.path === 'bin/harcat.js' && (f.mode & 0o111)));
    for (const file of pack.files) {
        assert.match(file.path,/^(bin\/harcat\.js|src\/.+\.(?:js|json)|licenses\/.+|scripts\/build-cli\.mjs|package\.json|README\.md|LICENSE\.md)$/);
    }
    const archive = join(scratch,pack.filename);
    npm(['install','--prefix',scratch,archive]);
    assert.equal(npm(['exec','--','harcat','--version']).trim(),manifest.version);
    // CI publishes these exact bytes only after the whole suite passes.
    if (process.env.HARCAT_CLI_ARCHIVE) copyFileSync(archive,process.env.HARCAT_CLI_ARCHIVE);
});
after(() => rmSync(scratch,{recursive:true,force:true}));

function run(args,input) {
    return execFileSync(process.execPath,[cli,...args],{cwd:scratch,input,encoding:'utf8'});
}
function json(command,path,input) {
    const {result,warnings} = JSON.parse(run([command,path,'--json'],input));
    assert.deepEqual(warnings,[]);
    return result;
}

test('installed CLI prints usage and version and accepts standard HAR and Reqable IDs', () => {
    assert.match(run(['--help']),/harcat .*summary\|list\|issues/);
    assert.equal(run(['--version']).trim(),manifest.version);
    const plain = join(root,'test/fixtures/example.har');
    const summary = json('summary',plain);
    assert.equal(summary.audit,null);
    assert.equal(summary.missing,null);
    assert.deepEqual(json('issues',plain),[]);
    const source = JSON.stringify({log:{version:'1.2',creator:{name:'Reqable'},entries:[{
        _id:312, request:{method:'GET',url:'https://user:secret@example.test/api?token=value#fragment'},response:{status:204}
    }]}});
    assert.deepEqual(json('list','-',source),[
        {id:'312',method:'GET',target:'example.test/api',status:204,platform:null}
    ]);
});

test('both protocols share the reader totals, field locations and issue IDs', () => {
    for (const [name,version] of [['1.0','1.0'],['2.0.example','2.0']]) {
        const file = example(name);
        const summary = json('summary',file);
        assert.equal(summary.audit,version);
        assert.equal(summary.requests,3);
        assert.equal(summary.provided,2);
        assert.deepEqual(summary.fields,{passed:7,failed:2,unaudited:1,unauditable:1,errors:1});
        assert.equal(summary.missing,17);
        assert.equal(summary.issues,23);
        const items = json('issues',file);
        assert.equal(items.length,23);
        assert.equal(items.filter(i => i.status === 'missing').length,17);
        assert.ok(items.some(i => i.id === '1' && i.field === 'body.order.amount' && i.status === 'failed'));
        assert.ok(items.some(i => i.id === '2' && i.field === '整条请求' && i.status === 'unaudited'));
    }
});

test('stdin accepts a BOM and distinguishes missing coverage from explicit unaudited verdicts', () => {
    const input = '\uFEFF' + readFileSync(example('2.0.context-only'),'utf8');
    const summary = json('summary','-',input);
    assert.equal(summary.provided,0);
    assert.equal(summary.fields.unaudited,0);
    assert.equal(summary.missing,29);
    assert.equal(json('issues','-',input).length,29);
});

test('invalid input fails with empty stdout and capture text cannot emit terminal controls', () => {
    for (const input of ['{','{"log":{"entries":[null]}}','{}']) {
        const result = spawnSync(process.execPath,[cli,'summary','-','--json'],{input,encoding:'utf8'});
        assert.equal(result.status,2);
        assert.equal(result.stdout,'');
        assert.match(result.stderr,/HAR/);
    }
    const plain = JSON.parse(readFileSync(join(root,'test/fixtures/example.har'),'utf8'));
    plain.log.entries[0].request.method = 'x\u001b[2J\nGET';
    const output = run(['list','-'],JSON.stringify(plain));
    assert.ok(!output.includes('\u001b'));
    assert.equal(output.trim().split('\n').length,2);
});
