'use strict';
/* 拾光 · 站点服务端
   只用 Node 自带模块，不需要 npm install。
   启动：node server.js   默认端口 3000（可用环境变量 PORT 修改） */

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');

const PORT = Number(process.env.PORT || 3000);
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '123456';
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const SESSION_TTL = 7 * 24 * 60 * 60 * 1000; // 7 天
const COOKIE = 'zine_sid';

let db = null;
const sessions = new Map(); // token -> { userId, expires }

/* ---------- 数据 ---------- */
function nowISO() { return new Date().toISOString(); }
function uid(prefix) { return (prefix || '') + Date.now().toString(36) + crypto.randomBytes(3).toString('hex'); }

function hashPassword(password, salt) {
  const s = salt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), s, 32).toString('hex');
  return { salt: s, hash: hash };
}
function verifyPassword(password, user) {
  const attempt = crypto.scryptSync(String(password), user.salt, 32);
  const stored = Buffer.from(user.hash, 'hex');
  return attempt.length === stored.length && crypto.timingSafeEqual(attempt, stored);
}

function seedDatabase() {
  db = { users: [], comments: {}, records: [] };
  const admin = Object.assign({
    id: 'u_admin',
    username: 'thh',
    role: 'admin',
    createdAt: nowISO()
  }, hashPassword(ADMIN_PASSWORD));
  db.users.push(admin);

  db.records.push(
    {
      id: 'r_seed1',
      title: '站点第一次上线',
      body: '把文字、摄影、小游戏和记录放到了一起。以后想到什么就记一条。',
      author: 'thh',
      ts: Date.now()
    },
    {
      id: 'r_seed2',
      title: '换了新的相册排版',
      body: '照片改成四比三的格子，手机上两列，点开能看大图和留言。',
      author: 'thh',
      ts: Date.now() - 86400000
    }
  );
}

function loadDatabase() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (fs.existsSync(DB_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
      if (parsed && typeof parsed === 'object') db = parsed;
    } catch (e) {
      console.error('数据文件读不出来，已备份为 db.broken.json');
      try { fs.renameSync(DB_FILE, DB_FILE.replace('.json', '.broken.json')); } catch (_) {}
    }
  }
  if (!db) { seedDatabase(); saveDatabase(); return; }

  if (!Array.isArray(db.users)) db.users = [];
  if (!db.comments || typeof db.comments !== 'object') db.comments = {};
  if (!Array.isArray(db.records)) db.records = [];

  const hasAdmin = db.users.some(u => String(u.username).toLowerCase() === 'thh');
  if (!hasAdmin) {
    db.users.unshift(Object.assign({
      id: 'u_admin', username: 'thh', role: 'admin', createdAt: nowISO()
    }, hashPassword(ADMIN_PASSWORD)));
    saveDatabase();
  }
}

function saveDatabase() {
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_FILE);
}

/* ---------- 小工具 ---------- */
function send(res, code, data) {
  const body = JSON.stringify(data);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', chunk => {
      size += chunk.length;
      if (size > 1024 * 512) { reject(new Error('内容太大')); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) { resolve({}); return; }
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch (e) { reject(new Error('内容格式不对')); }
    });
    req.on('error', reject);
  });
}

function parseCookies(req) {
  const out = {};
  const raw = req.headers.cookie;
  if (!raw) return out;
  raw.split(';').forEach(part => {
    const i = part.indexOf('=');
    if (i > -1) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  });
  return out;
}

function publicUser(u) {
  return { id: u.id, username: u.username, role: u.role, createdAt: u.createdAt };
}

function sessionUser(req) {
  const token = parseCookies(req)[COOKIE];
  if (!token) return null;
  const s = sessions.get(token);
  if (!s) return null;
  if (s.expires < Date.now()) { sessions.delete(token); return null; }
  const user = db.users.find(u => u.id === s.userId);
  if (!user) { sessions.delete(token); return null; }
  s.expires = Date.now() + SESSION_TTL;
  return user;
}

function startSession(res, user) {
  const token = crypto.randomBytes(24).toString('hex');
  sessions.set(token, { userId: user.id, expires: Date.now() + SESSION_TTL });
  res.setHeader('Set-Cookie', COOKIE + '=' + token + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + Math.floor(SESSION_TTL / 1000));
}

function endSession(req, res) {
  const token = parseCookies(req)[COOKIE];
  if (token) sessions.delete(token);
  res.setHeader('Set-Cookie', COOKIE + '=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
}

function commentCounts() {
  const counts = {};
  Object.keys(db.comments).forEach(k => { counts[k] = (db.comments[k] || []).length; });
  return counts;
}

/* ---------- 接口 ---------- */
async function handleApi(req, res, url) {
  const pathname = url.pathname;
  const method = req.method;
  const user = sessionUser(req);

  if (pathname === '/api/me' && method === 'GET') {
    if (!user) return send(res, 401, { error: '未登录' });
    return send(res, 200, { user: publicUser(user) });
  }

  if (pathname === '/api/register' && method === 'POST') {
    const body = await readBody(req);
    const username = String(body.username || '').trim();
    const password = String(body.password || '');
    if (!/^[A-Za-z0-9_\u4e00-\u9fa5]{2,20}$/.test(username)) {
      return send(res, 400, { error: '用户名要 2–20 个字，只能是中文、字母、数字或下划线。' });
    }
    if (password.length < 6) return send(res, 400, { error: '密码至少 6 位。' });
    if (db.users.some(u => u.username.toLowerCase() === username.toLowerCase())) {
      return send(res, 409, { error: '这个用户名已经被注册了，换一个。' });
    }
    const record = Object.assign({
      id: uid('u'),
      username: username,
      role: 'user',
      createdAt: nowISO()
    }, hashPassword(password));
    db.users.push(record);
    saveDatabase();
    startSession(res, record);
    return send(res, 200, { user: publicUser(record) });
  }

  if (pathname === '/api/login' && method === 'POST') {
    const body = await readBody(req);
    const username = String(body.username || '').trim();
    const password = String(body.password || '');
    const found = db.users.find(u => u.username.toLowerCase() === username.toLowerCase());
    if (!found) return send(res, 401, { error: '没有这个用户名，先注册一个吧。' });
    if (!verifyPassword(password, found)) return send(res, 401, { error: '密码不对，再试一次。' });
    startSession(res, found);
    return send(res, 200, { user: publicUser(found) });
  }

  if (pathname === '/api/logout' && method === 'POST') {
    endSession(req, res);
    return send(res, 200, { ok: true });
  }

  if (pathname === '/api/comments' && method === 'GET') {
    const item = url.searchParams.get('item') || '';
    return send(res, 200, { comments: db.comments[item] || [] });
  }

  if (pathname === '/api/comment-counts' && method === 'GET') {
    return send(res, 200, { counts: commentCounts() });
  }

  if (pathname === '/api/comments' && method === 'POST') {
    if (!user) return send(res, 401, { error: '登录后才能评论。' });
    const body = await readBody(req);
    const item = String(body.item || '');
    const text = String(body.text || '').trim();
    if (!item) return send(res, 400, { error: '不知道评论的是哪一条。' });
    if (!text) return send(res, 400, { error: '评论内容不能为空。' });
    if (text.length > 200) return send(res, 400, { error: '评论最多 200 个字。' });
    if (!db.comments[item]) db.comments[item] = [];
    db.comments[item].push({ user: user.username, text: text, ts: Date.now() });
    saveDatabase();
    return send(res, 200, { comments: db.comments[item] });
  }

  if (pathname === '/api/comments' && method === 'DELETE') {
    if (!user || user.role !== 'admin') return send(res, 403, { error: '只有管理员能删除评论。' });
    const item = url.searchParams.get('item') || '';
    const index = Number(url.searchParams.get('index'));
    const list = db.comments[item];
    if (!list || !Number.isInteger(index) || index < 0 || index >= list.length) {
      return send(res, 404, { error: '找不到这条评论。' });
    }
    list.splice(index, 1);
    if (!list.length) delete db.comments[item];
    saveDatabase();
    return send(res, 200, { comments: list });
  }

  if (pathname === '/api/records' && method === 'GET') {
    const records = db.records.slice().sort((a, b) => (b.ts || 0) - (a.ts || 0));
    return send(res, 200, { records: records });
  }

  if (pathname === '/api/records' && method === 'POST') {
    if (!user || user.role !== 'admin') return send(res, 403, { error: '记录由管理员发布。' });
    const body = await readBody(req);
    const title = String(body.title || '').trim();
    const text = String(body.body || '').trim();
    if (!title) return send(res, 400, { error: '给这条记录起个标题。' });
    if (!text) return send(res, 400, { error: '内容还没写。' });
    const record = {
      id: uid('r'),
      title: title.slice(0, 60),
      body: text.slice(0, 600),
      author: user.username,
      ts: Date.now()
    };
    db.records.push(record);
    saveDatabase();
    return send(res, 200, { record: record });
  }

  if (pathname.startsWith('/api/records/') && method === 'DELETE') {
    if (!user || user.role !== 'admin') return send(res, 403, { error: '只有管理员能删除记录。' });
    const id = decodeURIComponent(pathname.slice('/api/records/'.length));
    const before = db.records.length;
    db.records = db.records.filter(r => r.id !== id);
    if (db.records.length === before) return send(res, 404, { error: '找不到这条记录。' });
    saveDatabase();
    return send(res, 200, { ok: true });
  }

  if (pathname === '/api/users' && method === 'GET') {
    if (!user || user.role !== 'admin') return send(res, 403, { error: '只有管理员能看注册信息。' });
    const counts = {};
    Object.keys(db.comments).forEach(item => {
      (db.comments[item] || []).forEach(c => { counts[c.user] = (counts[c.user] || 0) + 1; });
    });
    const users = db.users.map(u => Object.assign(publicUser(u), {
      comments: counts[u.username] || 0
    }));
    let comments = 0;
    Object.keys(db.comments).forEach(k => { comments += (db.comments[k] || []).length; });
    return send(res, 200, {
      users: users,
      stats: { users: db.users.length, comments: comments, records: db.records.length }
    });
  }

  if (pathname.startsWith('/api/users/') && method === 'DELETE') {
    if (!user || user.role !== 'admin') return send(res, 403, { error: '只有管理员能删除账号。' });
    const id = decodeURIComponent(pathname.slice('/api/users/'.length));
    if (id === user.id) return send(res, 400, { error: '不能删除自己正在用的账号。' });
    const target = db.users.find(u => u.id === id);
    if (!target) return send(res, 404, { error: '找不到这个账号。' });
    if (target.role === 'admin') return send(res, 400, { error: '不能删除管理员账号。' });
    db.users = db.users.filter(u => u.id !== id);
    saveDatabase();
    return send(res, 200, { ok: true });
  }

  return send(res, 404, { error: '没有这个接口。' });
}

/* ---------- 静态文件 ---------- */
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf'
};

function serveStatic(req, res, url) {
  let pathname = decodeURIComponent(url.pathname);
  if (pathname === '/') pathname = '/index.html';

  const filePath = path.normalize(path.join(PUBLIC_DIR, pathname));
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('没有权限');
  }

  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('页面不存在');
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff'
    });
    fs.createReadStream(filePath).pipe(res);
  });
}

/* ---------- 启动 ---------- */
loadDatabase();

const server = http.createServer((req, res) => {
  let url;
  try { url = new URL(req.url, 'http://localhost'); }
  catch (e) { res.writeHead(400); return res.end(); }

  if (url.pathname.startsWith('/api/')) {
    handleApi(req, res, url).catch(err => {
      console.error(err);
      if (!res.headersSent) send(res, 500, { error: '服务器出错了，稍后再试。' });
    });
    return;
  }
  serveStatic(req, res, url);
});

server.listen(PORT, '0.0.0.0', () => {
  const lines = [];
  lines.push('拾光已启动，端口 ' + PORT);
  lines.push('  本机：http://localhost:' + PORT);
  const nets = os.networkInterfaces();
  Object.keys(nets).forEach(name => {
    (nets[name] || []).forEach(net => {
      if (net && net.family === 'IPv4' && !net.internal) {
        lines.push('  局域网：http://' + net.address + ':' + PORT);
      }
    });
  });
  lines.push('  数据文件：' + DB_FILE);
  console.log(lines.join('\n'));
});