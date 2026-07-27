// 星声 · Cloudflare Worker 后端
// 提供 /api/* 鉴权接口，使用 KV 存储用户/会话数据
// 密码使用 SHA-256 + 随机盐存储（Web Crypto API）
//
// API 接口：
//   POST /api/register  — 注册（密码）
//   POST /api/login     — 登录（密码）
//   GET  /api/me        — 获取当前用户
//   POST /api/logout    — 登出

import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';

// ── 类型 ──

interface User {
  id: string;
  createdAt: number;
  nickname: string | null;
  phone: string | null;
  email: string | null;
  childName: string | null;
  childAge: number | null;
  passwordHash: string; // salt:sha256
}

type SafeUser = Omit<User, 'passwordHash'>;

interface SessionRecord {
  userId: string;
  expires: number;
}

type Channel = 'sms' | 'email';

// ── 环境绑定 ──

interface Env {
  XS_USERS: KVNamespace;
  XS_SESSIONS: KVNamespace;
}

// ── 常量 ──

const SESSION_TTL = 30 * 24 * 60 * 60; // 30 天

const PHONE_RE = /^1[3-9]\d{9}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// ── 密码工具（Web Crypto API） ──

async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomUUID();
  const encoder = new TextEncoder();
  const data = encoder.encode(password + salt);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
  return `${salt}:${hashHex}`;
}

async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split(':', 1);
  if (parts.length < 1) return false;
  const salt = parts[0];
  const expectedHash = stored.slice(salt.length + 1);

  const encoder = new TextEncoder();
  const data = encoder.encode(password + salt);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');

  return hashHex === expectedHash;
}

// ── 工具函数 ──

function generateId(): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let id = '';
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  for (let i = 0; i < 16; i++) {
    id += chars[bytes[i] % chars.length];
  }
  return id;
}

function generateToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

function now(): number {
  return Math.floor(Date.now() / 1000);
}

function userKey(channel: Channel, account: string): string {
  return `user:${channel}:${account}`;
}

function userIdKey(userId: string): string {
  return `uid:${userId}`;
}

function sessionKey(token: string): string {
  return `session:${token}`;
}

function toSafeUser(user: User): SafeUser {
  const { passwordHash, ...safe } = user;
  return safe;
}

// ── App ──

const app = new Hono<{ Bindings: Env }>();

// CORS
app.use('/api/*', cors({
  origin: (origin) => origin,
  credentials: true,
  allowMethods: ['GET', 'POST', 'OPTIONS'],
  allowHeaders: ['Content-Type'],
}));

// ── POST /api/register ──
app.post('/api/register', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const channel = body.channel as Channel;
  const account = (body.account || '').trim();
  const password = (body.password || '');
  const nickname = (body.nickname || '').trim();
  const phone = (body.phone || '').trim();
  const email = (body.email || '').trim();
  const childName = (body.childName || '').trim();
  const childAge = body.childAge ? parseInt(body.childAge, 10) : null;

  // 校验
  if (channel !== 'sms' && channel !== 'email') {
    return c.json({ error: 'channel 必须是 sms 或 email' }, 400);
  }
  if (channel === 'sms' && !PHONE_RE.test(account)) {
    return c.json({ error: '手机号格式不正确' }, 400);
  }
  if (channel === 'email' && !EMAIL_RE.test(account)) {
    return c.json({ error: '邮箱格式不正确' }, 400);
  }
  if (!password || password.length < 6) {
    return c.json({ error: '密码至少 6 位' }, 400);
  }
  if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
    return c.json({ error: '密码需包含字母和数字' }, 400);
  }
  if (!nickname) {
    return c.json({ error: '请输入您的称呼' }, 400);
  }

  const uk = userKey(channel, account);

  // 检查重复
  if (await c.env.XS_USERS.get(uk)) {
    return c.json({ error: '该账号已注册，请直接登录' }, 409);
  }
  if (phone && await c.env.XS_USERS.get(userKey('sms', phone))) {
    return c.json({ error: '该手机号已注册，请直接登录' }, 409);
  }
  if (email && await c.env.XS_USERS.get(userKey('email', email))) {
    return c.json({ error: '该邮箱已注册，请直接登录' }, 409);
  }

  // 创建用户
  const userId = generateId();
  const user: User = {
    id: userId,
    createdAt: Date.now(),
    nickname: nickname || null,
    phone: phone || null,
    email: email || null,
    childName: childName || null,
    childAge: childAge && !isNaN(childAge) ? childAge : null,
    passwordHash: await hashPassword(password),
  };

  // 写入 KV
  await c.env.XS_USERS.put(uk, JSON.stringify(user));
  await c.env.XS_USERS.put(userIdKey(userId), JSON.stringify(user));

  // 创建会话
  const token = generateToken();
  await c.env.XS_SESSIONS.put(sessionKey(token), JSON.stringify({
    userId,
    expires: now() + SESSION_TTL,
  } satisfies SessionRecord), { expirationTtl: SESSION_TTL });

  setCookie(c, 'xs_session', token, {
    path: '/',
    httpOnly: true,
    secure: true,
    sameSite: 'None',
    maxAge: SESSION_TTL,
  });

  return c.json({ user: toSafeUser(user) });
});

// ── POST /api/login ──
app.post('/api/login', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const channel = body.channel as Channel;
  const account = (body.account || '').trim();
  const password = (body.password || '');

  // 查找用户
  const uk = userKey(channel, account);
  const userRaw = await c.env.XS_USERS.get(uk);
  if (!userRaw) {
    return c.json({ error: '账号未注册' }, 404);
  }

  const user: User = JSON.parse(userRaw);

  // 验证密码
  if (!(await verifyPassword(password, user.passwordHash))) {
    return c.json({ error: '密码错误' }, 401);
  }

  // 创建会话
  const token = generateToken();
  await c.env.XS_SESSIONS.put(sessionKey(token), JSON.stringify({
    userId: user.id,
    expires: now() + SESSION_TTL,
  } satisfies SessionRecord), { expirationTtl: SESSION_TTL });

  setCookie(c, 'xs_session', token, {
    path: '/',
    httpOnly: true,
    secure: true,
    sameSite: 'None',
    maxAge: SESSION_TTL,
  });

  return c.json({ user: toSafeUser(user) });
});

// ── GET /api/me ──
app.get('/api/me', async (c) => {
  const token = getCookie(c, 'xs_session');
  if (!token) {
    return c.json({ user: null });
  }

  const sk = sessionKey(token);
  const sessRaw = await c.env.XS_SESSIONS.get(sk);
  if (!sessRaw) {
    return c.json({ user: null });
  }

  const sess: SessionRecord = JSON.parse(sessRaw);
  if (now() > sess.expires) {
    await c.env.XS_SESSIONS.delete(sk);
    return c.json({ user: null });
  }

  const userRaw = await c.env.XS_USERS.get(userIdKey(sess.userId));
  if (!userRaw) {
    return c.json({ user: null });
  }

  const user: User = JSON.parse(userRaw);
  return c.json({ user: toSafeUser(user) });
});

// ── POST /api/logout ──
app.post('/api/logout', async (c) => {
  const token = getCookie(c, 'xs_session');
  if (token) {
    await c.env.XS_SESSIONS.delete(sessionKey(token));
  }

  deleteCookie(c, 'xs_session', { path: '/' });
  return c.json({ ok: true });
});

// ── 鉴权中间件：数据同步接口需要登录 ──
async function requireAuth(c: any, next: any) {
  const token = getCookie(c, 'xs_session');
  if (!token) return c.json({ error: '未登录' }, 401);

  const sessRaw = await c.env.XS_SESSIONS.get(sessionKey(token));
  if (!sessRaw) return c.json({ error: '会话已过期' }, 401);

  const sess: SessionRecord = JSON.parse(sessRaw);
  if (now() > sess.expires) {
    await c.env.XS_SESSIONS.delete(sessionKey(token));
    return c.json({ error: '会话已过期' }, 401);
  }

  const userRaw = await c.env.XS_USERS.get(userIdKey(sess.userId));
  if (!userRaw) return c.json({ error: '用户不存在' }, 401);

  c.set('user', JSON.parse(userRaw) as User);
  c.set('userId', sess.userId);
  await next();
}

function dataKey(userId: string): string {
  return `data:${userId}`;
}

// 允许的同步表名白名单
const SYNC_TABLES = [
  'emotion_events', 'game_progress', 'collectibles',
  'planet_progress', 'achievement_progress', 'daily_task_progress'
] as const;

// ── GET /api/data — 拉取当前用户全部云端数据 ──
app.get('/api/data', requireAuth, async (c) => {
  const userId = c.get('userId') as string;
  const raw = await c.env.XS_USERS.get(dataKey(userId));
  if (!raw) {
    return c.json({ data: null });
  }
  return c.json({ data: JSON.parse(raw) });
});

// ── PUT /api/data — 全量上传/覆盖云端数据 ──
app.put('/api/data', requireAuth, async (c) => {
  const userId = c.get('userId') as string;
  const body = await c.req.json().catch(() => ({}));
  const clientData = body.data;
  const clientUpdatedAt = body.updatedAt || 0;

  if (!clientData || typeof clientData !== 'object') {
    return c.json({ error: 'data 字段必须为对象' }, 400);
  }

  // 冲突检测：last-write-wins
  const existing = await c.env.XS_USERS.get(dataKey(userId));
  if (existing) {
    const cloud = JSON.parse(existing);
    if (cloud.updatedAt > clientUpdatedAt) {
      return c.json({ error: '云端数据较新', cloudData: cloud }, 409);
    }
  }

  const storeData = {
    version: 1,
    updatedAt: now(),
    ...clientData,
  };

  await c.env.XS_USERS.put(dataKey(userId), JSON.stringify(storeData));
  return c.json({ ok: true, updatedAt: storeData.updatedAt });
});

// ── POST /api/data/merge — 增量合并（仅更新指定表）──
app.post('/api/data/merge', requireAuth, async (c) => {
  const userId = c.get('userId') as string;
  const body = await c.req.json().catch(() => ({}));
  const changes = body.changes; // { tableName: [records], ... }

  if (!changes || typeof changes !== 'object') {
    return c.json({ error: 'changes 字段必须为对象' }, 400);
  }

  // 读取现有云端数据
  const existing = await c.env.XS_USERS.get(dataKey(userId));
  let cloudData: Record<string, any> = existing
    ? JSON.parse(existing)
    : { version: 1, updatedAt: 0 };

  // 合并每张表的变更
  for (const [table, records] of Object.entries(changes)) {
    if (!SYNC_TABLES.includes(table as any) && table !== 'aac_custom_items' && table !== 'aac_edited_defaults' && table !== 'game_meta') {
      continue; // 跳过不在白名单的表
    }

    if (table === 'aac_custom_items' || table === 'aac_edited_defaults' || table === 'game_meta') {
      // 整体覆盖型数据
      cloudData[table] = records;
    } else if (table === 'collectibles' || table === 'emotion_events') {
      // autoIncrement 主键的表：追加新记录（按内容去重）
      const existing = cloudData[table] || [];
      const merged = [...existing];
      for (const rec of records as any[]) {
        // 去重：如果已有相同内容（不含 id）则跳过
        const exists = merged.some(r =>
          JSON.stringify({ ...r, id: undefined }) === JSON.stringify({ ...rec, id: undefined })
        );
        if (!exists) merged.push(rec);
      }
      cloudData[table] = merged;
    } else {
      // keyPath 型表（game_progress, planet_progress, achievement_progress, daily_task_progress）
      // 按 keyPath 去重合并（后写覆盖前写）
      const existing = cloudData[table] || [];
      const merged = [...existing];
      const keyFields: Record<string, string> = {
        game_progress: 'sceneId',
        planet_progress: 'category',
        achievement_progress: 'achievementId',
        daily_task_progress: 'date',
      };
      const kf = keyFields[table];
      for (const rec of records as any[]) {
        const idx = merged.findIndex(r => r[kf] === rec[kf]);
        if (idx >= 0) merged[idx] = rec;
        else merged.push(rec);
      }
      cloudData[table] = merged;
    }
  }

  cloudData.updatedAt = now();
  await c.env.XS_USERS.put(dataKey(userId), JSON.stringify(cloudData));
  return c.json({ ok: true, updatedAt: cloudData.updatedAt });
});

// ── 404 ──
app.all('*', (c) => {
  return c.json({ error: 'Not Found' }, 404);
});

export default app;
