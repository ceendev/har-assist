'use strict';

const net = require('node:net');
const http = require('node:http');
const { open } = require('node:fs/promises');
const { constants, readFileSync, readdirSync } = require('node:fs');
const { basename, extname, join } = require('node:path');
const { randomBytes } = require('node:crypto');
const { pipeline } = require('node:stream/promises');
const { endpoint, fileStamp } = require('./control');

const files = new Map();
const links = new Map();

// Serve a fixed set of bundled assets. Never resolve a URL on the filesystem.
const webRoot = join(__dirname,'../web');
const template = readFileSync(join(webRoot,'index.html'),'utf8');
const types = {'.js':'text/javascript', '.css':'text/css', '.ttf':'font/ttf', '.png':'image/png'};
const assets = new Map();
for (const name of readdirSync(webRoot)) {
    const type = types[extname(name)];
    if (type) assets.set(name,{type,body:readFileSync(join(webRoot,name))});
}
const policy = [
    "default-src 'none'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
    "script-src 'self' 'wasm-unsafe-eval'", "connect-src 'self'", "worker-src blob:",
    "style-src 'self' 'unsafe-inline'", "font-src 'self'", "img-src 'self' blob: data:",
    "media-src blob:", "frame-src 'self'"
].join('; ');

function register(file) {
    const previous = files.get(file.path);
    if (previous?.stamp === file.stamp) return previous;
    if (previous) links.delete(previous.token);
    const token = randomBytes(24).toString('base64url');
    const item = {...file,token};
    files.set(item.path,item);
    links.set(token,item);
    return item;
}

async function handle(req,res) {
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Cross-Origin-Resource-Policy','same-origin');
    res.setHeader('Content-Security-Policy',policy);
    const match = /^\/([\w-]{32})\/([\w.-]*)(?:\?.*)?$/.exec(req.url);
    const file = match && links.get(match[1]);
    if (!file || !['GET','HEAD'].includes(req.method)) {
        res.writeHead(404).end();
        return;
    }
    if (!match[2]) {
        res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
        const title = basename(file.path).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
        res.end(template.replaceAll('{{filename}}', () => title));
        return;
    }
    if (match[2] !== 'capture.har') {
        const asset = assets.get(match[2]);
        if (asset) res.writeHead(200,{'Content-Type':asset.type}).end(asset.body);
        else res.writeHead(404).end();
        return;
    }
    let handle;
    try {
        handle = await open(file.path,constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
        const stat = await handle.stat({bigint:true});
        if (!stat.isFile() || file.stamp !== fileStamp(stat)) {
            res.writeHead(409).end();
            return;
        }
        res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Content-Length':Number(stat.size)});
        if (req.method === 'HEAD') res.end();
        else await pipeline(handle.createReadStream({autoClose:false}),res);
    } catch {
        if (res.headersSent) res.destroy();
        else res.writeHead(404).end();
    } finally { if (handle) await handle.close(); }
}

function listen(server,options) {
    return new Promise((resolve,reject) => {
        server.once('error',reject);
        server.listen(options, () => {
            server.off('error',reject);
            resolve();
        });
    });
}

async function run() {
    const address = endpoint();
    const web = http.createServer((req,res) => handle(req,res).catch(() => res.destroy()));
    const ipc = net.createServer(client => {
        client.on('error',() => client.destroy());
        client.setTimeout(5000,() => client.destroy());
        let body = '';
        client.setEncoding('utf8').on('data',part => {
            body += part;
            if (body.length > 65536) return client.destroy();
            if (!body.endsWith('\n') || client.writableEnded) return;
            try {
                const command = JSON.parse(body);
                if (command.secret !== address.secret) return client.destroy();
                const response = {pid:process.pid,port:web.address().port};
                if (command.action === 'open') response.file = register(command.file);
                else if (command.action === 'status') response.files = [...files.values()];
                else if (command.action === 'stop') shutdown();
                else return client.destroy();
                client.end(JSON.stringify(response));
            } catch { client.destroy(); }
        });
    });
    function shutdown() {
        ipc.close();
        web.close();
        web.closeAllConnections();
    }
    process.once('SIGTERM',shutdown);
    process.once('SIGINT',shutdown);
    try {
        await listen(web,{host:'0.0.0.0',port:0});
        // bind() is the election: simultaneous first opens can only start
        // one listener for this user. Losing starters close their HTTP port.
        await listen(ipc,address.path);
        // A caller killed between startup and registration must not leave
        // an empty, unreachable viewer running indefinitely.
        setTimeout(() => { if (!files.size) shutdown(); },15000).unref();
        process.send({started:true});
    } catch (error) {
        web.close();
        // Depending on the OS and timing, an existing Unix socket can
        // report either EADDRINUSE or EEXIST. Reconnect to the winner.
        const inUse = error.code === 'EADDRINUSE' || error.code === 'EEXIST';
        process.send(inUse ? {started:false} : {error:error.message});
    }
}

if (process.send) run().catch(error => process.send({error:error.message}));
