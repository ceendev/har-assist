/* global Response */
'use strict';
const { app, BrowserWindow, dialog, ipcMain, Menu, protocol, session } = require('electron');
const { constants, readdirSync, readFileSync } = require('node:fs');
const { open } = require('node:fs/promises');
const { randomUUID } = require('node:crypto');
const { basename, extname, join, resolve } = require('node:path');
const { policy, renderPage } = require('./page');

protocol.registerSchemesAsPrivileged([{
    scheme:'harcat', privileges:{standard:true, secure:true, supportFetchAPI:true}
}]);

const web = join(__dirname,'web');
const types = {'.js':'text/javascript', '.css':'text/css', '.ttf':'font/ttf', '.png':'image/png'};
const assets = new Map();
const captures = new Map();
const template = readFileSync(join(web,'index.html'),'utf8')
    .replace('</head>', '<link rel="stylesheet" href="desktop.css"></head>')
    .replace('</footer>', '<button type="button" data-open>打开 HAR 文件</button></footer>');
const mac = process.platform === 'darwin';

function serve(request) {
    const url = new URL(request.url);
    const item = captures.get(url.host);
    const name = url.pathname.slice(1);
    let asset = assets.get(name);
    if (item && !name) asset = {data:item.page, type:'text/html; charset=utf-8'};
    if (item && name === 'capture.har') asset = {data:item.bytes, type:'application/json'};
    if (!asset || (!item && url.host !== 'home') || request.method !== 'GET') {
        return new Response(null,{status:404});
    }
    return new Response(asset.data, { headers:{
        'Content-Type':asset.type, 'Content-Security-Policy':policy,
        'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff',
        'Cross-Origin-Resource-Policy':'same-origin'
    }});
}

function newWindow() {
    const win = new BrowserWindow({
        width:1080, height:740, minWidth:480, minHeight:460,
        backgroundColor:'#1e1f22', title:'Harcat', icon:join(web,'icon.png'),
        webPreferences:{
            partition:'harcat', sandbox:true, nodeIntegration:false, contextIsolation:true,
            preload:join(__dirname,'preload.js')
        }
    });
    win.webContents.setWindowOpenHandler(() => ({action:'deny'}));
    win.webContents.on('will-navigate', event => event.preventDefault());
    return win;
}

// Only the viewer's documented panels can open a window. They share a
// snapshot, but no opener, script context or direct filesystem access.
function showView(id, fragment = '', win = newWindow()) {
    const item = captures.get(id);
    const base = 'harcat://' + id + '/';
    item.windows.set(fragment,win);
    win.once('closed', () => {
        item.windows.delete(fragment);
        if (!item.windows.size) captures.delete(id);
    });
    win.webContents.setWindowOpenHandler(({url}) => {
        const target = url.startsWith(base) && url.slice(base.length);
        if (target && /^#(audit|context|(raw|body)\/\d+\/(request|response)\/(code|text|hex|audit|preview))$/.test(target)) {
            const open = item.windows.get(target);
            if (open) open.focus();
            else showView(id,target);
        }
        return {action:'deny'};
    });
    return win.loadURL(base + fragment);
}

// Keep a read-only snapshot so detached reports see the same capture even
// if another program replaces the file. URLs never contain a filesystem path.
async function openCapture(file, parent) {
    const handle = await open(file, constants.O_RDONLY | constants.O_NONBLOCK);
    let bytes;
    try {
        if (!(await handle.stat()).isFile()) throw Error('请选择普通 HAR 文件。');
        bytes = await handle.readFile();
    } finally {
        await handle.close();
    }
    const id = randomUUID();
    const win = parent && !parent.isDestroyed() && parent.webContents.getURL() === 'harcat://home/'
        ? parent : newWindow();
    captures.set(id,{page:renderPage(template,basename(file)), bytes, windows:new Map()});
    await showView(id,'',win);
}

async function openFiles(files, parent) {
    for (const file of files) {
        try {
            if (extname(file).toLowerCase() !== '.har') throw Error('请选择 .har 文件。');
            await openCapture(file,parent);
        } catch {
            await dialog.showMessageBox({
                type:'error', message:'无法打开 ' + basename(file),
                detail:'请选择可读取的 .har 文件。', buttons:['确定']
            });
        }
    }
}

async function choose(parent) {
    const options = {
        title:'打开 HAR 文件', filters:[{name:'HTTP Archive',extensions:['har']}],
        properties:['openFile','multiSelections']
    };
    const {filePaths} = await (parent ? dialog.showOpenDialog(parent,options) : dialog.showOpenDialog(options));
    await openFiles(filePaths,parent);
}

ipcMain.on('choose-har', event => {
    if (event.senderFrame === event.sender.mainFrame) choose(BrowserWindow.fromWebContents(event.sender));
});
ipcMain.on('drop-har', (event, files) => {
    if (event.senderFrame !== event.sender.mainFrame || !Array.isArray(files)) return;
    openFiles(files.filter(file => typeof file === 'string'), BrowserWindow.fromWebContents(event.sender));
});

function configureMenu() {
    Menu.setApplicationMenu(Menu.buildFromTemplate([
        ...(mac ? [{role:'appMenu'}] : []),
        {label:'文件', submenu:[
            {label:'打开 HAR 文件…', accelerator:'CmdOrCtrl+O', click:() => choose(BrowserWindow.getFocusedWindow())},
            {role:'close', label:'关闭窗口'},
            ...(mac ? [] : [{role:'quit', label:'退出'}])
        ]},
        {role:'editMenu', label:'编辑'},
        {label:'视图', submenu:[
            {role:'resetZoom', label:'实际大小'}, {role:'zoomIn', label:'放大'},
            {role:'zoomOut', label:'缩小'}, {role:'togglefullscreen', label:'全屏'}
        ]},
        {role:'windowMenu', label:'窗口'}
    ]));
}

function argumentsToFiles(argv, cwd) {
    return argv.slice(process.defaultApp ? 2 : 1)
        .filter(arg => !arg.startsWith('-') && extname(arg).toLowerCase() === '.har')
        .map(arg => resolve(cwd,arg));
}

function activate() {
    const first = BrowserWindow.getAllWindows()[0];
    if (!first) return newWindow().loadURL('harcat://home/');
    if (first.isMinimized()) first.restore();
    first.focus();
}

function openFromOS(files) {
    const parent = BrowserWindow.getAllWindows().find(win => win.webContents.getURL() === 'harcat://home/');
    return openFiles(files,parent);
}

// Finder can deliver open-file before ready. Windows and Linux forward
// command lines from subsequent invocations to the running process.
const pending = new Set(argumentsToFiles(process.argv,process.cwd()));
let ready = false;
app.on('open-file', (event,file) => {
    event.preventDefault();
    if (ready) openFromOS([file]);
    else pending.add(file);
});
app.on('second-instance', (_event,argv,cwd) => {
    const files = argumentsToFiles(argv,cwd);
    if (!ready) files.forEach(file => pending.add(file));
    else if (files.length) openFromOS(files);
    else activate();
});

async function start() {
    configureMenu();
    for (const name of readdirSync(web)) {
        const type = types[extname(name)];
        if (type) assets.set(name,{type,data:readFileSync(join(web,name))});
    }
    const html = readFileSync(join(web,'welcome.html'),'utf8')
        .replace('{{version}}',app.getVersion())
        .replace('{{shortcut}}',mac ? '⌘ O' : 'Ctrl+O');
    assets.set('',{type:'text/html; charset=utf-8',data:html});
    const local = session.fromPartition('harcat');
    local.setPermissionRequestHandler((_contents, _name, reply) => reply(false));
    local.webRequest.onBeforeRequest(({url}, reply) => reply({cancel:!/^(harcat|blob|data|about):/.test(url)}));
    local.protocol.handle('harcat',serve);
    ready = true;
    await openFromOS(pending);
    pending.clear();
    if (!BrowserWindow.getAllWindows().length) activate();
    app.on('activate', activate);
}

if (!app.requestSingleInstanceLock()) app.quit();
else app.whenReady().then(start);
app.on('window-all-closed', () => { if (!mac) app.quit(); });
