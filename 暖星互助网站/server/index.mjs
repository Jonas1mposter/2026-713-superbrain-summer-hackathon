/* =========================================================
   暖星互助 · 后端服务（server/index.mjs）
   技术：Node 内置 http + crypto + fs + node:sqlite（零第三方依赖）
   职责：
     1) 托管前端静态文件（index.html / assets）
     2) 提供 /api 接口，把账号、帖子、作品存进 SQLite 数据库
   这样任何一台电脑打开本服务的网址，都能看到别人发布的作品。
   ========================================================= */
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, scryptSync, timingSafeEqual, createHmac } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve, normalize, join, extname } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');          // 项目根目录（含 index.html）
const DATA_DIR = join(__dirname, 'data');
const DB_PATH = join(DATA_DIR, 'app.db');
const SECRET_PATH = join(DATA_DIR, 'secret.txt');
const PORT = process.env.PORT || 3000;

/* ---------- 1. 数据库初始化 ---------- */
if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true });
const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id       INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    pass_hash TEXT NOT NULL,
    salt     TEXT NOT NULL,
    nick     TEXT NOT NULL DEFAULT '',
    role     TEXT NOT NULL DEFAULT 'parent',
    coins    INTEGER NOT NULL DEFAULT 120,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS posts (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id   INTEGER NOT NULL,
    nick      TEXT NOT NULL,
    title     TEXT NOT NULL,
    content   TEXT NOT NULL,
    category  TEXT NOT NULL DEFAULT '提问',
    status    TEXT NOT NULL DEFAULT 'pending',
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS comments (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    post_id   INTEGER NOT NULL,
    nick      TEXT NOT NULL,
    text      TEXT NOT NULL,
    status    TEXT NOT NULL DEFAULT 'approved',
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS works (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id   INTEGER NOT NULL,
    name      TEXT NOT NULL,
    type      TEXT NOT NULL DEFAULT 'art',
    intro     TEXT NOT NULL DEFAULT '',
    cover     TEXT NOT NULL DEFAULT '',
    html      TEXT NOT NULL DEFAULT '',
    status    TEXT NOT NULL DEFAULT 'approved',
    created_at INTEGER NOT NULL
  );
`);

/* ---------- 2. 初始化演示账号 ---------- */
function hashPassword(pw, salt) { return scryptSync(pw, salt, 32).toString('hex'); }
function makeSalt() { return randomBytes(16).toString('hex'); }

function seedUser(username, password, role) {
  const exists = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
  if (exists) return;
  const salt = makeSalt();
  db.prepare('INSERT INTO users (username, pass_hash, salt, nick, role, coins, created_at) VALUES (?,?,?,?,?,?,?)')
    .run(username, hashPassword(password, salt), salt, username, role, 120, Date.now());
}
// 确保「官方」审核账号存在且角色/密码正确（已存在则升级为 official 并重置密码）
function ensureOfficialAccount() {
  const row = db.prepare('SELECT id FROM users WHERE username = ?').get('官方');
  const salt = makeSalt();
  if (!row) {
    db.prepare('INSERT INTO users (username, pass_hash, salt, nick, role, coins, created_at) VALUES (?,?,?,?,?,?,?)')
      .run('官方', hashPassword('909625', salt), salt, '官方', 'official', 120, Date.now());
  } else {
    db.prepare('UPDATE users SET pass_hash = ?, salt = ?, nick = ?, role = ? WHERE username = ?')
      .run(hashPassword('909625', salt), salt, '官方', 'official', '官方');
  }
}
seedUser('admin', '123456', 'admin');
seedUser('parent', '123456', 'parent');
ensureOfficialAccount(); // 官方审核账号：name=官方 nick=官方 pwd=909625 role=official

// 可审核内容的角色（管理员 + 官方账号）
const MODERATOR_ROLES = new Set(['admin', 'official']);

/* ---------- 3. 鉴权（HMAC 签名 token） ---------- */
let SECRET = existsSync(SECRET_PATH) ? (await readFile(SECRET_PATH, 'utf8')).trim() : null;
if (!SECRET) { SECRET = randomBytes(32).toString('hex'); writeFileSync(SECRET_PATH, SECRET); }

function signToken(username) {
  const payload = Buffer.from(JSON.stringify({ u: username, exp: Date.now() + 1000 * 60 * 60 * 24 * 30 })).toString('base64url');
  const sig = createHmac('sha256', SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}
function verifyToken(token) {
  if (!token) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const expected = createHmac('sha256', SECRET).update(payload).digest('base64url');
  if (!timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
    if (data.exp < Date.now()) return null;
    return data.u;
  } catch { return null; }
}
function getUserByUsername(username) {
  return db.prepare('SELECT id, username, nick, role, coins FROM users WHERE username = ?').get(username);
}
function publicUser(row) {
  return { id: row.id, username: row.username, nick: row.nick || row.username, role: row.role, coins: row.coins };
}

/* ---------- 4. 业务辅助 ---------- */
const BANNED = ['政治', '暴力', '色情', '诈骗', '赌博', '毒品', '自杀', '枪支'];
function moderate(text) {
  for (const w of BANNED) if (text.includes(w)) return 'rejected';
  return 'pending';
}
function anonNick() { return '暖星小家长' + Math.floor(100 + Math.random() * 900); }

/* ---------- 5. HTTP 工具 ---------- */
function send(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(body);
}
function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    // 上限 30MB：小朋友上传真实手机照片当画作封面（base64 后更大）也能成功，避免静默失败
    req.on('data', c => { data += c; if (data.length > 30e6) req.destroy(); });
    req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch { resolve({}); } });
  });
}
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.pdf': 'application/pdf', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.ico': 'image/x-icon',
  '.webp': 'image/webp', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
};
async function serveStatic(req, res, pathname) {
  let rel = pathname === '/' ? '/index.html' : pathname;
  const filePath = normalize(join(ROOT, rel));
  if (!filePath.startsWith(ROOT)) { res.writeHead(403); res.end('Forbidden'); return; } // 防目录穿越
  try {
    const st = await stat(filePath);
    if (st.isDirectory()) throw new Error('dir');
    const buf = await readFile(filePath);
    // no-store：禁止浏览器缓存，确保每次都拿到最新文件（修复「图片没换」的缓存问题）
    res.writeHead(200, {
      'Content-Type': MIME[extname(filePath)] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    res.end(buf);
  } catch {
    // 未知静态路径回退到首页（兼容前端 hash 路由）
    try {
      const buf = await readFile(join(ROOT, 'index.html'));
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(buf);
    } catch { res.writeHead(404); res.end('Not Found'); }
  }
}

/* ---------- 6. API 路由 ---------- */
async function handleApi(req, res, url) {
  const { pathname } = url;
  const method = req.method;

  // 公共接口
  if (pathname === '/api/register' && method === 'POST') {
    const b = await readBody(req);
    const username = (b.username || '').trim();
    const password = b.password || '';
    if (username.length < 2) return send(res, 400, { msg: '用户名至少 2 位' });
    if (password.length < 6) return send(res, 400, { msg: '密码至少 6 位' });
    const exists = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
    if (exists) return send(res, 400, { msg: '该用户名已被注册' });
    const salt = makeSalt();
    const nick = (b.nick || '').trim() || anonNick();
    const info = db.prepare('INSERT INTO users (username, pass_hash, salt, role, coins, created_at) VALUES (?,?,?,?,?,?)')
      .run(username, hashPassword(password, salt), salt, 'parent', 120, Date.now());
    db.prepare('UPDATE users SET nick = ? WHERE id = ?').run(nick, info.lastInsertRowid);
    return send(res, 200, { token: signToken(username), user: publicUser(getUserByUsername(username)) });
  }

  if (pathname === '/api/login' && method === 'POST') {
    const b = await readBody(req);
    const username = (b.username || '').trim();
    const password = b.password || '';
    const row = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
    if (!row || !timingSafeEqual(Buffer.from(row.pass_hash), Buffer.from(hashPassword(password, row.salt))))
      return send(res, 401, { msg: '用户名或密码错误' });
    return send(res, 200, { token: signToken(username), user: publicUser(row) });
  }

  if (pathname === '/api/me' && method === 'GET') {
    const u = verifyToken(req.headers['authorization']?.split(' ')[1]);
    if (!u) return send(res, 401, { msg: '未登录' });
    const row = getUserByUsername(u);
    if (!row) return send(res, 401, { msg: '用户不存在' });
    return send(res, 200, { user: publicUser(row) });
  }

  // 公开读取：帖子（已审核）+ 评论（已审核）
  if (pathname === '/api/posts' && method === 'GET') {
    const posts = db.prepare(`SELECT p.id, p.title, p.content, p.category, p.nick, p.created_at
      FROM posts p WHERE p.status = 'approved' ORDER BY p.created_at DESC`).all();
    const out = posts.map(p => {
      const comments = db.prepare(`SELECT nick, text, created_at FROM comments WHERE post_id = ? AND status='approved' ORDER BY created_at ASC`).all(p.id);
      return { ...p, comments };
    });
    return send(res, 200, { posts: out });
  }

  // 公开读取：作品广场（不含 html，列表更轻量）
  if (pathname === '/api/works' && method === 'GET') {
    const works = db.prepare(`SELECT w.id, w.user_id, w.name, w.type, w.intro, w.cover, w.created_at,
      (SELECT username FROM users WHERE id = w.user_id) AS author
      FROM works w WHERE w.status = 'approved' ORDER BY w.created_at DESC`).all();
    return send(res, 200, { works });
  }
  // 单个作品（含 html，供“玩一玩”）
  const mWork = pathname.match(/^\/api\/works\/(\d+)$/);
  if (mWork && method === 'GET') {
    const w = db.prepare('SELECT id, name, type, intro, cover, html, created_at, (SELECT username FROM users WHERE id=user_id) AS author FROM works WHERE id = ? AND status = ?')
      .get(+mWork[1], 'approved');
    if (!w) return send(res, 404, { msg: '作品不存在' });
    return send(res, 200, { work: w });
  }

  /* ===== 以下接口需要登录 ===== */
  const authUser = verifyToken(req.headers['authorization']?.split(' ')[1]);
  if (!authUser) return send(res, 401, { msg: '请先登录' });
  const me = db.prepare('SELECT * FROM users WHERE username = ?').get(authUser);
  if (!me) return send(res, 401, { msg: '用户不存在' });

  // 发帖
  if (pathname === '/api/posts' && method === 'POST') {
    const b = await readBody(req);
    const title = (b.title || '').trim();
    const content = (b.content || '').trim();
    const category = (b.category || '提问').trim() || '提问';
    if (!title || !content) return send(res, 400, { msg: '请填写标题和内容' });
    const status = moderate(title + content);
    db.prepare('INSERT INTO posts (user_id, nick, title, content, category, status, created_at) VALUES (?,?,?,?,?,?,?)')
      .run(me.id, anonNick(), title, content, category, status, Date.now());
    return send(res, 200, { status, msg: status === 'rejected' ? '内容含不恰当用语，未通过审核' : '已提交，审核通过后公开展示' });
  }

  // 评论
  const mComment = pathname.match(/^\/api\/posts\/(\d+)\/comments$/);
  if (mComment && method === 'POST') {
    const b = await readBody(req);
    const text = (b.text || '').trim();
    if (!text) return send(res, 400, { msg: '评论不能为空' });
    const post = db.prepare('SELECT id FROM posts WHERE id = ?').get(+mComment[1]);
    if (!post) return send(res, 404, { msg: '帖子不存在' });
    db.prepare('INSERT INTO comments (post_id, nick, text, status, created_at) VALUES (?,?,?,?,?)')
      .run(post.id, anonNick(), text, 'approved', Date.now());
    return send(res, 200, { ok: true });
  }

  // 发布作品（儿童创作）
  if (pathname === '/api/works' && method === 'POST') {
    const b = await readBody(req);
    const name = (b.name || '').trim() || '我的作品';
    const type = ['game', 'art', 'story'].includes(b.type) ? b.type : 'art';
    const intro = (b.intro || '').trim();
    const cover = (b.cover || '').trim();
    const html = (b.html || '').trim();
    if (type === 'game' && !html) return send(res, 400, { msg: '请上传游戏 HTML 内容' });
    if (type !== 'game' && !cover) return send(res, 400, { msg: '请上传封面图片' });
    db.prepare('INSERT INTO works (user_id, name, type, intro, cover, html, status, created_at) VALUES (?,?,?,?,?,?,?,?)')
      .run(me.id, name, type, intro, cover, html, 'approved', Date.now());
    // 发布作品奖励 10 金币
    db.prepare('UPDATE users SET coins = coins + 10 WHERE id = ?').run(me.id);
    return send(res, 200, { ok: true, user: publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(me.id)) });
  }

  // 个人中心：我的帖子
  if (pathname === '/api/profile/posts' && method === 'GET') {
    const posts = db.prepare('SELECT id, title, content, category, status, created_at FROM posts WHERE user_id = ? ORDER BY created_at DESC').all(me.id);
    return send(res, 200, { posts });
  }

  /* ===== 管理后台 / 官方审核 ===== */
  if (!MODERATOR_ROLES.has(me.role)) return send(res, 403, { msg: '无权限' });

  if (pathname === '/api/admin/posts' && method === 'GET') {
    const posts = db.prepare('SELECT id, title, content, category, nick, status, created_at FROM posts ORDER BY created_at DESC').all();
    return send(res, 200, { posts });
  }
  const mMod = pathname.match(/^\/api\/admin\/posts\/(\d+)$/);
  if (mMod && method === 'POST') {
    const b = await readBody(req);
    const act = b.action === 'approve' ? 'approved' : 'rejected';
    db.prepare('UPDATE posts SET status = ? WHERE id = ?').run(act, +mMod[1]);
    return send(res, 200, { ok: true });
  }

  /* ===== 管理后台：作品管理（仅管理员可删除） ===== */
  if (me.role !== 'admin') return send(res, 403, { msg: '无权限' });

  if (pathname === '/api/admin/works' && method === 'GET') {
    const works = db.prepare(`SELECT w.id, w.name, w.type, w.intro, w.status, w.created_at,
      (SELECT username FROM users WHERE id = w.user_id) AS author
      FROM works w ORDER BY w.created_at DESC`).all();
    return send(res, 200, { works });
  }
  const mWorkDel = pathname.match(/^\/api\/admin\/works\/(\d+)$/);
  if (mWorkDel && method === 'DELETE') {
    db.prepare('DELETE FROM works WHERE id = ?').run(+mWorkDel[1]);
    return send(res, 200, { ok: true });
  }

  return send(res, 404, { msg: '接口不存在' });
}

/* ---------- 7. 主服务器 ---------- */
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);
    if (url.pathname.startsWith('/api/')) {
      await handleApi(req, res, url);
    } else {
      await serveStatic(req, res, url.pathname);
    }
  } catch (e) {
    send(res, 500, { msg: '服务器错误' });
    console.error(e);
  }
});

server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') {
    console.error(`\n❌ 启动失败：端口 ${PORT} 已被占用（可能上次的服务没关，或别的程序占用了）。`);
    console.error(`   解决：① 关掉占用端口的程序后重跑；或 ② 换端口启动： PORT=8080 node server/index.mjs`);
    process.exit(1);
  }
  throw e;
});
server.listen(PORT, () => {
  console.log(`暖星互助服务已启动：http://localhost:${PORT}`);
  console.log(`数据库文件：${DB_PATH}`);
  console.log(`演示账号：admin / 123456（管理员）  parent / 123456（家长）  官方 / 909625（官方审核）`);
});
