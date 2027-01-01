'use strict';

// The CLI controls the service on a private OS socket. HTTP never accepts
// filenames, enumerates captures or changes the running service.
const fs = require('node:fs');
const net = require('node:net');
const { homedir } = require('node:os');
const { join } = require('node:path');
const { fork } = require('node:child_process');
const { createHash, randomBytes } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');

function endpoint() {
    const home = homedir();
    const id = createHash('sha256').update(home).digest('hex').slice(0,32);
    let dir = join(home,'.harcat');
    // Unix-domain socket paths are limited to 103 bytes on macOS.
    if (process.platform !== 'win32' && Buffer.byteLength(join(dir,'service.sock')) > 100) {
        dir = join('/tmp', 'harcat-' + process.getuid() + '-' + id);
    }
    fs.mkdirSync(dir,{recursive:true, mode:0o700});
    const stat = fs.lstatSync(dir);
    if (!stat.isDirectory() || (process.getuid && (stat.uid !== process.getuid() || stat.mode & 0o077))) {
        throw new Error('Harcat 需要当前用户独占的服务目录：' + dir);
    }
    if (process.platform !== 'win32') return { path:join(dir,'service.sock') };

    // Named pipes are outside the home directory. Authenticate commands with
    // an independent secret stored in the user's profile.
    const key = join(dir,'control.key');
    try { fs.writeFileSync(key,randomBytes(32).toString('hex'),{flag:'wx',mode:0o600}); }
    catch (error) { if (error.code !== 'EEXIST') throw error; }
    const secret = fs.readFileSync(key,'utf8');
    if (!/^[a-f0-9]{64}$/.test(secret)) throw new Error('无法读取 Harcat 服务密钥');
    return { path:'\\\\.\\pipe\\harcat-' + id, secret };
}

function request(address,command) {
    return new Promise((resolve,reject) => {
        const client = net.connect(address.path);
        let result = '';
        client.setTimeout(5000, () => client.destroy(new Error('Harcat 服务未响应')));
        // End a request with a newline. Windows named pipes do not support
        // the half-close used by Unix sockets to signal end of input.
        client.once('connect', () => client.write(JSON.stringify({...command,secret:address.secret}) + '\n'));
        client.setEncoding('utf8').on('data', chunk => { result += chunk; });
        client.once('error', reject);
        client.once('end', () => {
            try {
                const response = JSON.parse(result);
                if (response.error) throw new Error(response.error);
                resolve(response);
            } catch (error) { reject(error); }
        });
    });
}

function start() {
    return new Promise((resolve,reject) => {
        const child = fork(join(__dirname,'service.js'),[],{
            detached:true, stdio:'ignore', windowsHide:true, execArgv:[], cwd:homedir()
        });
        const timeout = setTimeout(() => {
            child.kill();
            reject(new Error('Harcat 服务启动超时'));
        },10000);
        child.once('error', error => { clearTimeout(timeout); reject(error); });
        child.once('exit', () => { clearTimeout(timeout); reject(new Error('Harcat 服务启动失败')); });
        child.once('message', result => {
            clearTimeout(timeout);
            child.unref();
            if (child.connected) child.disconnect();
            if (result.error) reject(new Error(result.error));
            else resolve(result.started);
        });
    });
}

async function control(command) {
    const address = endpoint();
    let started = false;
    let refused;
    for (let attempt=0; attempt<5; attempt++) {
        const before = process.platform === 'win32' ? null : fs.lstatSync(address.path,{throwIfNoEntry:false});
        if (before && !before.isSocket()) throw new Error('Harcat 服务地址已被占用：' + address.path);
        try {
            return {...await request(address,command),started};
        } catch (error) {
            if (error.code !== 'ENOENT' && error.code !== 'ECONNREFUSED') throw error;
            if (command.action !== 'open') return null;
            if (error.code === 'ECONNREFUSED' && before?.isSocket()) {
                // A new socket may exist for an instant before listen(). Only
                // clean up a stale socket after two refusals on the same inode.
                if (refused?.ino !== before.ino || refused.ctimeMs !== before.ctimeMs) {
                    refused = before;
                    await delay(60);
                    continue;
                }
                const now = fs.lstatSync(address.path,{throwIfNoEntry:false});
                if (now?.ino === before.ino && now.ctimeMs === before.ctimeMs) {
                    fs.rmSync(address.path,{force:true});
                }
            }
            if (attempt < 2) started = await start();
            else await delay(60);
        }
    }
    throw new Error('无法连接 Harcat 服务');
}

function fileStamp(stat) {
    return [stat.dev,stat.ino,stat.size,stat.mtimeNs,stat.ctimeNs].join('/');
}

module.exports = { endpoint, control, fileStamp };
