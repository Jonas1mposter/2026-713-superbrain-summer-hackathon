/**
 * WorkBuddy Duo - Server
 * 手机号验证码登录 + 数据同步后端
 */

const express = require('express');
const WebSocket = require('ws');
const jwt = require('jsonwebtoken');
const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');

/* ===== Config ===== */
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');
const TOKEN_EXPIRY = '7d';
const DB_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DB_DIR, 'db.json');

/* ===== Express Setup ===== */
const app = express();
const server = http.createServer(app);

app.use(express.json());

// Serve static files (block data directory)
app.use('/data', (req, res) => res.status(403).json({ error: 'Forbidden' }));
app.use(express.static(__dirname, { index: 'index.html' }));

/* ===== Database ===== */
function ensureDataDir() {
  if (!fs.existsSync(DB_DIR)) fs.mkdirSync(DB_DIR, { recursive: true });
}

function loadDB() {
  ensureDataDir();
  try {
    if (fs.existsSync(DB_FILE)) {
      return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    }
  } catch (e) {
    console.error('[DB] Read error, creating fresh:', e.message);
  }
  return { users: [], tasks: [], notes: [], seeded: false };
}

function saveDB(db) {
  ensureDataDir();
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf8');
}

function seedData(db, user) {
  const now = Date.now();
  db.tasks = [
    {
      id: 'task-' + now.toString(36) + 'a',
      title: '完成项目需求文档',
      description: '整理双人协同平台的功能需求和技术方案，包含用户故事和验收标准',
      status: 'doing',
      assignee: user.id,
      priority: 'high',
      dueDate: '',
      createdAt: now,
      createdBy: user.id
    }
  ];
  db.notes = [
    {
      id: 'note-' + now.toString(36) + 'a',
      title: '欢迎使用 WorkBuddy Duo',
      content: '# 欢迎使用 WorkBuddy Duo\n\n这是一个**双人协同工作平台**，现已支持手机号登录！\n\n## 🚀 新功能\n\n- 📱 **手机号验证码登录** — 无需注册，输入手机号即可登录\n- ☁️ **云端数据同步** — 数据存储在服务器，多设备同步\n- 🔄 **实时协同** — WebSocket 推送，多人同时编辑实时刷新\n- 🆔 **动态用户体系** — 支持两位协作者独立登录\n\n## 使用方式\n\n1. 输入手机号，获取验证码（演示模式：验证码将直接显示）\n2. 输入验证码登录\n3. 两位协作者分别登录后，即可看到共享的看板和笔记\n\n> 💡 **提示**：在另一台设备或浏览器中登录另一个手机号，即可体验真正的双人协同！',
      lastEditedBy: user.id,
      lastEditedAt: now,
      createdAt: now
    }
  ];
  db.seeded = true;
}

/* ===== Verification Codes (in-memory, 5min expiry) ===== */
const codes = new Map();

// Cleanup expired codes every minute
setInterval(() => {
  const now = Date.now();
  for (const [phone, entry] of codes) {
    if (entry.expires < now) codes.delete(phone);
  }
}, 60000);

/* ===== Auth Middleware ===== */
function auth(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: '未登录，请先登录' });
  }
  try {
    req.user = jwt.verify(header.slice(7), JWT_SECRET);
    next();
  } catch (e) {
    return res.status(401).json({ error: '登录已过期，请重新登录' });
  }
}

/* ===== Auth Routes ===== */

// POST /api/auth/send-code — 发送验证码
app.post('/api/auth/send-code', (req, res) => {
  const { phone } = req.body;
  if (!phone || !/^\d{11}$/.test(phone)) {
    return res.status(400).json({ error: '请输入有效的11位手机号' });
  }

  // Check rate limit (60s cooldown)
  const existing = codes.get(phone);
  if (existing && Date.now() - existing.created < 60000) {
    return res.status(429).json({ error: '请60秒后再试' });
  }

  const code = String(Math.floor(100000 + Math.random() * 900000));
  codes.set(phone, { code, expires: Date.now() + 300000, created: Date.now() });

  console.log(`\n📱 [SMS Demo] → ${phone}  验证码: ${code}\n`);
  res.json({ success: true, demoCode: code });
});

// POST /api/auth/verify — 验证码登录/注册
app.post('/api/auth/verify', (req, res) => {
  const { phone, code } = req.body;
  if (!phone || !code) {
    return res.status(400).json({ error: '请提供手机号和验证码' });
  }

  const stored = codes.get(phone);
  if (!stored) {
    return res.status(400).json({ error: '请先获取验证码' });
  }
  if (Date.now() > stored.expires) {
    codes.delete(phone);
    return res.status(400).json({ error: '验证码已过期，请重新获取' });
  }
  if (stored.code !== code) {
    return res.status(400).json({ error: '验证码错误' });
  }

  codes.delete(phone);
  const db = loadDB();

  // Find or create user
  let user = db.users.find(u => u.phone === phone);
  const colors = ['#3b82f6', '#f59e0b', '#10b981', '#8b5cf6', '#ec4899'];
  const isNew = !user;

  if (!user) {
    const idx = db.users.length;
    user = {
      id: 'usr-' + Date.now().toString(36),
      phone: phone,
      name: phone.slice(-4) + '用户',
      avatar: phone.slice(-1),
      color: colors[idx % colors.length],
      createdAt: Date.now()
    };
    db.users.push(user);
  }

  // Seed sample data for first user
  if (!db.seeded) {
    seedData(db, user);
  }

  saveDB(db);

  // Issue JWT
  const token = jwt.sign(
    { id: user.id, phone: user.phone, name: user.name },
    JWT_SECRET,
    { expiresIn: TOKEN_EXPIRY }
  );

  console.log(`${isNew ? '🆕 注册' : '🔑 登录'} → ${phone} (${user.name})`);
  res.json({ token, user, isNew });
});

// GET /api/auth/me — 获取当前用户信息
app.get('/api/auth/me', auth, (req, res) => {
  const db = loadDB();
  const user = db.users.find(u => u.id === req.user.id);
  if (!user) return res.status(404).json({ error: '用户不存在' });
  res.json(user);
});

// PUT /api/auth/me — 更新个人信息（改名）
app.put('/api/auth/me', auth, (req, res) => {
  const db = loadDB();
  const user = db.users.find(u => u.id === req.user.id);
  if (!user) return res.status(404).json({ error: '用户不存在' });
  if (req.body.name) user.name = req.body.name;
  saveDB(db);
  res.json(user);
});

/* ===== Users Routes ===== */

// GET /api/users — 获取所有用户列表
app.get('/api/users', auth, (req, res) => {
  const db = loadDB();
  res.json(db.users.map(u => ({
    id: u.id, name: u.name, avatar: u.avatar, color: u.color, phone: u.phone
  })));
});

/* ===== Tasks Routes ===== */

// GET /api/tasks
app.get('/api/tasks', auth, (req, res) => {
  const db = loadDB();
  res.json(db.tasks);
});

// POST /api/tasks
app.post('/api/tasks', auth, (req, res) => {
  const db = loadDB();
  const task = {
    id: 'task-' + Date.now().toString(36) + crypto.randomBytes(2).toString('hex'),
    title: req.body.title || '',
    description: req.body.description || '',
    status: req.body.status || 'todo',
    assignee: req.body.assignee || req.user.id,
    priority: req.body.priority || 'medium',
    dueDate: req.body.dueDate || '',
    createdAt: Date.now(),
    createdBy: req.user.id
  };

  if (!task.title.trim()) {
    return res.status(400).json({ error: '请输入任务标题' });
  }

  db.tasks.push(task);
  saveDB(db);
  broadcast({ type: 'tasks-updated' });
  res.status(201).json(task);
});

// PUT /api/tasks/:id
app.put('/api/tasks/:id', auth, (req, res) => {
  const db = loadDB();
  const task = db.tasks.find(t => t.id === req.params.id);
  if (!task) return res.status(404).json({ error: '任务不存在' });

  const fields = ['title', 'description', 'status', 'assignee', 'priority', 'dueDate'];
  fields.forEach(f => {
    if (req.body[f] !== undefined) task[f] = req.body[f];
  });

  saveDB(db);
  broadcast({ type: 'tasks-updated' });
  res.json(task);
});

// DELETE /api/tasks/:id
app.delete('/api/tasks/:id', auth, (req, res) => {
  const db = loadDB();
  const idx = db.tasks.findIndex(t => t.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: '任务不存在' });

  db.tasks.splice(idx, 1);
  saveDB(db);
  broadcast({ type: 'tasks-updated' });
  res.json({ success: true });
});

/* ===== Notes Routes ===== */

// GET /api/notes
app.get('/api/notes', auth, (req, res) => {
  const db = loadDB();
  res.json(db.notes);
});

// POST /api/notes
app.post('/api/notes', auth, (req, res) => {
  const db = loadDB();
  const now = Date.now();
  const note = {
    id: 'note-' + now.toString(36) + crypto.randomBytes(2).toString('hex'),
    title: req.body.title || '新建笔记',
    content: req.body.content || '',
    lastEditedBy: req.user.id,
    lastEditedAt: now,
    createdAt: now
  };

  db.notes.unshift(note);
  saveDB(db);
  broadcast({ type: 'notes-updated' });
  res.status(201).json(note);
});

// PUT /api/notes/:id
app.put('/api/notes/:id', auth, (req, res) => {
  const db = loadDB();
  const note = db.notes.find(n => n.id === req.params.id);
  if (!note) return res.status(404).json({ error: '笔记不存在' });

  const fields = ['title', 'content'];
  fields.forEach(f => {
    if (req.body[f] !== undefined) note[f] = req.body[f];
  });
  note.lastEditedBy = req.user.id;
  note.lastEditedAt = Date.now();

  saveDB(db);
  broadcast({ type: 'notes-updated' });
  res.json(note);
});

// DELETE /api/notes/:id
app.delete('/api/notes/:id', auth, (req, res) => {
  const db = loadDB();
  const idx = db.notes.findIndex(n => n.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: '笔记不存在' });

  db.notes.splice(idx, 1);
  saveDB(db);
  broadcast({ type: 'notes-updated' });
  res.json({ success: true });
});

/* ===== WebSocket ===== */
const wss = new WebSocket.Server({ server, path: '/ws' });

function broadcast(data) {
  const msg = JSON.stringify(data);
  wss.clients.forEach(client => {
    if (client.readyState === WebSocket.OPEN) {
      try { client.send(msg); } catch (e) {}
    }
  });
}

wss.on('connection', (ws, req) => {
  console.log('[WS] Client connected (' + wss.clients.size + ' total)');

  ws.on('close', () => {
    console.log('[WS] Client disconnected (' + wss.clients.size + ' total)');
  });

  ws.on('error', () => {
    // Ignore transport errors
  });
});

// Heartbeat to keep connections alive
const heartbeat = setInterval(() => {
  wss.clients.forEach(ws => {
    if (ws.readyState === WebSocket.OPEN) {
      try { ws.send(JSON.stringify({ type: 'heartbeat' })); } catch (e) {}
    }
  });
}, 30000);

wss.on('close', () => clearInterval(heartbeat));

/* ===== Start Server ===== */
server.listen(PORT, () => {
  console.log('\n' + '='.repeat(50));
  console.log('  🤝  WorkBuddy Duo Server');
  console.log('  📍  http://localhost:' + PORT);
  console.log('  🔑  JWT Secret: ' + JWT_SECRET.slice(0, 16) + '...');
  console.log('  💾  Database:  ' + DB_FILE);
  console.log('  📱  Demo SMS:  验证码将在 API 响应中返回');
  console.log('='.repeat(50) + '\n');
});
