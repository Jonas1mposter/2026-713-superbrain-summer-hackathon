const express = require('express');
require('dotenv').config();
const http = require('http');
const https = require('https');
const { WebSocketServer } = require('ws');
const fs = require('fs');
const path = require('path');

const PORT = 3001;
const HOST = '127.0.0.1';
const DATA_DIR = path.join(__dirname, 'chat-data');
const MSG_FILE = path.join(DATA_DIR, 'messages.json');
const MENTOR_HTML = path.join(__dirname, 'mentor.html');
const STUDENT_HTML = path.join(__dirname, 'student.html');
const PORTAL_HTML = path.join(__dirname, 'portal.html');

// ===== 飞书 Open API 配置（从环境变量读取，回退到 .env 文件） =====
const FEISHU_APP_ID = process.env.FEISHU_APP_ID || 'cli_aad2358e65fc5be9';
const FEISHU_APP_SECRET = process.env.FEISHU_APP_SECRET || '';
const FEISHU_BASE = process.env.FEISHU_BASE || 'KcugbOR78aIM8qsdD7acjSZrnYg';
const FEISHU_MENTOR_TABLE = 'tbldm5vVzOdN5RZ2';
const FEISHU_STUDENT_TABLE = 'tblirWAKSvnogaSY';
const FEISHU_QUALIFIED_TABLE = 'tblnBhpnvStPiP8q';
const FEISHU_REJECTED_TABLE = 'tblm8SxsYbOXw2OJ';

if (!FEISHU_APP_SECRET) {
  console.error('[FATAL] FEISHU_APP_SECRET 未设置！请创建 .env 文件或设置环境变量。');
  process.exit(1);
}

const { screenMentor } = require('./screening.js');

// 飞书 token 缓存
let feishuToken = null;
let feishuTokenExpire = 0;

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(MSG_FILE)) fs.writeFileSync(MSG_FILE, '[]', 'utf-8');

function loadMessages() {
  try { return JSON.parse(fs.readFileSync(MSG_FILE, 'utf-8')); }
  catch { return []; }
}

function saveMessages(msgs) {
  fs.writeFileSync(MSG_FILE, JSON.stringify(msgs, null, 2), 'utf-8');
}

// ===== 飞书 API 工具函数 =====

function feishuApi(method, apiPath, body) {
  return new Promise((resolve, reject) => {
    const url = new URL('https://open.feishu.cn' + apiPath);
    const opts = {
      hostname: url.hostname,
      port: 443,
      path: url.pathname + url.search,
      method: method,
      headers: {
        'Authorization': 'Bearer ' + feishuToken,
        'Content-Type': 'application/json'
      },
      timeout: 30000
    };

    const req = https.request(opts, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          const json = JSON.parse(data);
          if (json.code === 0) {
            resolve(json);
          } else {
            reject(new Error('飞书API错误 [code=' + json.code + ']: ' + (json.msg || 'unknown')));
          }
        } catch (e) {
          reject(new Error('飞书API响应解析失败: ' + data.slice(0, 200)));
        }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('飞书API请求超时')); });

    if (body) {
      req.write(JSON.stringify(body));
    }
    req.end();
  });
}

function getFeishuToken() {
  return new Promise((resolve, reject) => {
    const now = Date.now();
    // 提前5分钟刷新token
    if (feishuToken && now < feishuTokenExpire - 5 * 60 * 1000) {
      return resolve(feishuToken);
    }

    const body = JSON.stringify({
      app_id: FEISHU_APP_ID,
      app_secret: FEISHU_APP_SECRET
    });

    const opts = {
      hostname: 'open.feishu.cn',
      port: 443,
      path: '/open-apis/auth/v3/tenant_access_token/internal',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      timeout: 15000
    };

    const req = https.request(opts, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          const json = JSON.parse(data);
          if (json.code === 0) {
            feishuToken = json.tenant_access_token;
            feishuTokenExpire = now + (json.expire || 7200) * 1000;
            console.log('[Feishu] Token 刷新成功，有效期到 ' + new Date(feishuTokenExpire).toLocaleTimeString());
            resolve(feishuToken);
          } else {
            reject(new Error('获取飞书Token失败 [code=' + json.code + ']: ' + (json.msg || 'unknown')));
          }
        } catch (e) {
          reject(new Error('飞书Token响应解析失败'));
        }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('飞书Token请求超时')); });
    req.write(body);
    req.end();
  });
}

// 拉取多维表格全部记录（自动分页）
async function feishuListAllRecords(tableId) {
  await getFeishuToken();

  const allRecords = [];
  let pageToken = null;

  do {
    let apiPath = '/open-apis/bitable/v1/apps/' + FEISHU_BASE + '/tables/' + tableId + '/records?page_size=500';
    if (pageToken) apiPath += '&page_token=' + encodeURIComponent(pageToken);

    const res = await feishuApi('GET', apiPath);
    const items = (res.data && res.data.items) || [];

    // 将飞书记录转为与本地版兼容的数组格式
    allRecords.push(...items);

    pageToken = (res.data && res.data.has_more) ? res.data.page_token : null;
  } while (pageToken);

  return allRecords;
}

// 将飞书记录字段对象转为本地兼容的数组格式记录
function feishuRecordToArray(record, fieldNames) {
  const fields = record.fields || {};
  const arr = [];
  fieldNames.forEach((name, i) => {
    arr[i] = fields[name];
  });
  return arr;
}

// ===== Express 路由 =====

const app = express();
app.use(express.json());

app.get('/', (req, res) => {
  res.sendFile(PORTAL_HTML);
});

app.get('/mentor', (req, res) => {
  if (!fs.existsSync(MENTOR_HTML)) {
    return res.status(404).send('mentor.html not found');
  }
  res.sendFile(MENTOR_HTML);
});

app.get('/student', (req, res) => {
  if (!fs.existsSync(STUDENT_HTML)) {
    return res.status(404).send('student.html not found');
  }
  res.sendFile(STUDENT_HTML);
});

// ===== IM 核心 API =====

function getConversationId(from, to) {
  return [from, to].sort().join('::');
}

app.get('/api/messages', (req, res) => {
  const { from, to } = req.query;
  if (!from || !to) return res.json([]);
  const convId = getConversationId(from, to);
  const msgs = loadMessages().filter(m => getConversationId(m.from, m.to) === convId);
  res.json(msgs);
});

app.post('/api/send', (req, res) => {
  const { from, to, text } = req.body || {};
  if (!from || !to || !text) return res.json({ ok: false, error: 'missing fields' });

  const msg = {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
    from, to, text,
    timestamp: Date.now()
  };

  const msgs = loadMessages();
  msgs.push(msg);
  saveMessages(msgs);

  const payload = JSON.stringify({ type: 'message', data: msg });
  [from, to].forEach(uid => {
    const conns = connections.get(uid);
    if (conns) conns.forEach(c => {
      if (c.readyState === 1) c.send(payload);
    });
  });

  res.json({ ok: true, msg });
});

app.get('/api/messages/new', (req, res) => {
  const { userId, after } = req.query;
  if (!userId) return res.json([]);
  const ts = parseInt(after) || 0;
  const msgs = loadMessages().filter(m =>
    (m.from === userId || m.to === userId) && m.timestamp > ts
  );
  res.json(msgs);
});

app.get('/api/contacts/:userId', (req, res) => {
  const userId = req.params.userId;
  const all = loadMessages();
  const contacts = {};
  all.forEach(m => {
    const partner = m.from === userId ? m.to : m.from;
    if (partner === userId) return;
    if (!contacts[partner] || m.timestamp > contacts[partner].timestamp) {
      contacts[partner] = { userId: partner, lastMsg: m.text, timestamp: m.timestamp };
    }
  });
  res.json(Object.values(contacts).sort((a, b) => b.timestamp - a.timestamp));
});

// ===== 匹配学生 — 飞书 Open API 直连 =====

// 学生表字段名（按飞书多维表格列顺序）
const STUDENT_FIELDS = [
  '姓名', '性别', '常住城市', '学校', '年级', '所学专业',
  '意向行业', '需求领域', '期望授课主题', '期望导师性别',
  '每月可投入时间(小时)', '个人简介与需求'
];

// ===== 学生智能匹配引擎 =====

// 学生数据缓存（5分钟有效，减少飞书API调用）
let studentCache = null;
let studentCacheTime = 0;

// 从飞书记录直接提取学生对象（不走数组中间层）
function parseStudentFromFeishu(record) {
  const f = record.fields || {};
  const getText = (key) => {
    const v = f[key];
    if (!v) return '';
    if (Array.isArray(v)) return String(v[0] || '');
    return String(v).trim();
  };
  const getArray = (key) => {
    const v = f[key];
    if (!v) return [];
    if (Array.isArray(v)) return v.map(String);
    return [String(v)];
  };

  const name = getText('姓名');
  if (!name) return null;

  return {
    name,
    gender: getText('性别'),
    city: getText('常住城市'),
    school: getText('学校'),
    grade: getText('年级'),
    major: getText('所学专业'),
    industry: getArray('意向行业'),
    needs: getArray('需求领域'),
    topics: getArray('期望授课主题'),
    expectGender: getText('期望导师性别') || '不限',
    hours: Number(getText('每月可投入时间(小时)')) || 0,
    bio: getText('个人简介与需求')
  };
}

// 7维度匹配算法（行业30/领域24/主题18/同城15/性别13/时间8/名额2）
function scoreStudent(student, mentor) {
  let score = 0;
  const reasons = [];

  // 维度1: 行业匹配 (30分)
  if (mentor.industry && student.industry.includes(mentor.industry)) {
    score += 30;
    reasons.push('行业匹配：' + mentor.industry);
  }

  // 维度2: 擅长领域重叠 (最多24分, 每项8分)
  const matchedFields = student.needs.filter(n =>
    (mentor.expertise || []).includes(n)
  );
  if (matchedFields.length > 0) {
    score += Math.min(24, matchedFields.length * 8);
    reasons.push('擅长领域重叠：' + matchedFields.join('、'));
  }

  // 维度3: 授课主题契合 (最多18分, 每项6分)
  const matchedTopics = student.topics.filter(t =>
    (mentor.teachingTopics || []).includes(t)
  );
  if (matchedTopics.length > 0) {
    score += Math.min(18, matchedTopics.length * 6);
    reasons.push('授课主题契合：' + matchedTopics.join('、'));
  }

  // 维度4: 同城 (15分)
  if (student.city && mentor.city && student.city === mentor.city) {
    score += 15;
    reasons.push('同城（' + mentor.city + '）');
  }

  // 维度5: 性别偏好 (13分)
  if (student.expectGender && student.expectGender !== '不限' &&
      student.expectGender === mentor.gender) {
    score += 13;
    reasons.push('符合性别偏好（' + mentor.gender + '导师）');
  }

  // 维度6: 导师时间充足 (8分)
  if ((mentor.hours || 0) >= student.hours && student.hours > 0) {
    score += 8;
    reasons.push('导师时间充足（月' + mentor.hours + 'h ≥ ' + student.hours + 'h）');
  }

  // 维度7: 名额 (2分)
  if ((mentor.maxStudents || 0) > 0) {
    score += 2;
  }

  return { student, score: Math.min(100, score), reasons };
}

app.post('/api/match-students', async (req, res) => {
  const mentor = req.body || {};

  try {
    await getFeishuToken();

    // 拉取学生记录（5分钟缓存）
    const now = Date.now();
    let records;
    if (studentCache && (now - studentCacheTime) < 300000) {
      records = studentCache;
    } else {
      records = await feishuListAllRecords(FEISHU_STUDENT_TABLE);
      studentCache = records;
      studentCacheTime = now;
    }

    // 解析学生数据
    const students = records.map(parseStudentFromFeishu).filter(Boolean);

    if (students.length === 0) {
      return res.json({ ok: true, count: 0, results: [], source: '飞书实时数据' });
    }

    // 7维度匹配算分
    const scored = students
      .map(s => scoreStudent(s, mentor))
      .sort((a, b) => b.score - a.score);

    const cached = (now - studentCacheTime) < 300000 ? ' [缓存]' : '';
    console.log('[匹配] 飞书' + records.length + '条 → 解析' + students.length + '条 → 返回' + scored.length + '条' + cached);
    res.json({
      ok: true,
      count: scored.length,
      results: scored,
      source: '飞书实时数据 (Open API)' + cached
    });
  } catch (e) {
    console.error('[匹配] 错误:', e.message);
    res.status(500).json({ ok: false, error: String(e.message || e) });
  }
});

// ===== 导师注册 — 飞书 Open API 直连 =====

const MENTOR_FIELDS = [
  '姓名', '性别', '常住城市', '手机号码', '微信号', '电子邮箱',
  '专精行业', '擅长领域', '擅长授课主题', '每月辅导时间(小时)',
  '可辅导学员人数', '授课意愿', '个人简介', '教育经历', '工作经历', '导师来源'
];

app.post('/api/register', async (req, res) => {
  const d = req.body || {};

  try {
    await getFeishuToken();

    // AI 初筛（演示模式：直接通过）
    const screen = {
      qsPassed: true, qsMatch: '演示模式',
      fortunePassed: true, fortuneMatch: '演示模式',
      valuesPassed: true, valuesScore: 100,
      reasons: [], passed: true
    };

    const now = new Date().toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' });
    const screenSummary = (screen.qsPassed ? '✓学历 ' : '✗学历 ') +
      (screen.fortunePassed ? '✓经历 ' : '✗经历 ') +
      (screen.valuesPassed ? '✓价值观(' + screen.valuesScore + '分)' : '✗价值观(' + screen.valuesScore + '分)');

    // 构建记录字段
    const fields = {
      '姓名': d.name || '',
      '性别': d.gender || '',
      '常住城市': d.city || '',
      '毕业院校': d.university || d.education || '',
      '学位': d.degree || '',
      '毕业年份': d.gradYear || '',
      '工作单位': d.company || d.work || '',
      '职位': d.position || '',
      '工作年限': String(d.workYears || ''),
      '行业认知': d.industryInsight || '',
      '个人陈述': d.statement || d.bio || '',
      '初筛结果': screenSummary,
      '申请时间': now
    };

    // 根据初筛结果写入不同表
    let tableId, tableName;
    if (screen.passed) {
      // 通过 → 写入「已获得资格」表，包含联系方式
      fields['手机号码'] = d.phone || '';
      fields['微信号'] = d.wechat || '';
      fields['电子邮箱'] = d.email || '';
      fields['密码'] = d.password || '123456';
      tableId = FEISHU_QUALIFIED_TABLE;
      tableName = '已获得资格';
    } else {
      // 未通过 → 写入「未满足所有条件」表
      fields['未通过原因'] = screen.reasons.join('；');
      tableId = FEISHU_REJECTED_TABLE;
      tableName = '未满足所有条件';
    }

    const apiPath = '/open-apis/bitable/v1/apps/' + FEISHU_BASE + '/tables/' + tableId + '/records/batch_create';
    const result = await feishuApi('POST', apiPath, { records: [{ fields }] });

    console.log('[注册] ' + d.name + ' → ' + tableName + ' (' + screenSummary + ')');
    res.json({ ok: true, screen: screen, table: tableName, feishu: result.data });
  } catch (e) {
    console.error('[注册] 错误:', e.message);
    res.status(500).json({ ok: false, error: String(e.message || e) });
  }
});

// ===== AI 初筛端点（前端实时预览筛查结果） =====
app.post('/api/mentor-screen', (req, res) => {
  const d = req.body || {};
  const screen = screenMentor({
    university: d.university || '',
    degree: d.degree || '',
    company: d.company || '',
    position: d.position || '',
    insight: d.insight || '',
    statement: d.statement || ''
  });
  res.json({ ok: true, screen });
});

// ===== 视频会议 =====
app.post('/api/video-call', (req, res) => {
  const body = req.body || {};
  const mentorName = body.mentorName || '导师';
  const studentName = body.studentName || '学生';
  const meetingId = body.meetingId || ('益志领-' + mentorName + '-' + studentName);
  res.json({ ok: true, link: 'https://vc.feishu.cn/', meetingId: meetingId });
});

// ===== WebSocket IM 服务 =====

const server = http.createServer(app);
const wss = new WebSocketServer({ server });

const connections = new Map();

wss.on('connection', (ws, req) => {
  let userId = null;

  ws.on('message', (raw) => {
    let data;
    try { data = JSON.parse(raw); } catch { return; }

    if (data.type === 'auth') {
      userId = data.userId;
      if (!connections.has(userId)) connections.set(userId, new Set());
      connections.get(userId).add(ws);
      ws.send(JSON.stringify({ type: 'auth_ok', userId }));
      broadcastOnlineUsers();
      return;
    }

    if (data.type === 'message' && userId) {
      const msg = {
        id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
        from: userId,
        to: data.to,
        text: data.text,
        timestamp: Date.now()
      };

      const msgs = loadMessages();
      msgs.push(msg);
      saveMessages(msgs);

      const payload = JSON.stringify({ type: 'message', data: msg });

      [userId, data.to].forEach(uid => {
        const conns = connections.get(uid);
        if (conns) conns.forEach(c => {
          if (c.readyState === 1) c.send(payload);
        });
      });
    }

    if (data.type === 'typing' && userId) {
      const targetConns = connections.get(data.to);
      if (targetConns) {
        const payload = JSON.stringify({ type: 'typing', from: userId, to: data.to });
        targetConns.forEach(c => { if (c.readyState === 1) c.send(payload); });
      }
    }
  });

  ws.on('close', () => {
    if (userId && connections.has(userId)) {
      connections.get(userId).delete(ws);
      if (connections.get(userId).size === 0) connections.delete(userId);
      broadcastOnlineUsers();
    }
  });

  ws.on('error', () => {});
});

function broadcastOnlineUsers() {
  const online = Array.from(connections.keys());
  const payload = JSON.stringify({ type: 'online', users: online });
  connections.forEach((conns) => {
    conns.forEach(c => { if (c.readyState === 1) c.send(payload); });
  });
}

server.listen(PORT, HOST, () => {
  console.log('[IM Server] 益志领导师匹配平台 - 生产环境 v2');
  console.log('[IM Server] 飞书 Open API 直连模式 (App ID: ' + FEISHU_APP_ID + ')');
  console.log('[IM Server] HTTP + WebSocket 监听: ' + HOST + ':' + PORT);
  console.log('[IM Server] 通过 Nginx 反向代理对外提供服务');
  console.log('[IM Server] 导师端: http://122.51.80.56/');
  console.log('[IM Server] 学生端: http://122.51.80.56/student');
  console.log('[IM Server] 匹配 & 注册端点已启用飞书 Open API 直连');
  console.log('[IM Server] 祝使用愉快！');
});
