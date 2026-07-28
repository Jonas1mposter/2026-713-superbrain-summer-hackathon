const express = require('express');
const http = require('http');
const { WebSocketServer } = require('ws');
const fs = require('fs');
const path = require('path');

const PORT = 3001;
const DATA_DIR = path.join(__dirname, 'chat-data');
const MSG_FILE = path.join(DATA_DIR, 'messages.json');
const MENTOR_HTML = path.join(require('os').homedir(), 'Desktop', 'mentor.html');
const STUDENT_HTML = path.join(__dirname, 'student.html');

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(MSG_FILE)) fs.writeFileSync(MSG_FILE, '[]', 'utf-8');

function loadMessages() {
  try { return JSON.parse(fs.readFileSync(MSG_FILE, 'utf-8')); }
  catch { return []; }
}

function saveMessages(msgs) {
  fs.writeFileSync(MSG_FILE, JSON.stringify(msgs, null, 2), 'utf-8');
}

const app = express();
app.use(express.json());

app.get('/', (req, res) => {
  if (!fs.existsSync(MENTOR_HTML)) {
    return res.status(404).send('mentor.html not found on Desktop');
  }
  res.sendFile(MENTOR_HTML);
});

app.get('/student', (req, res) => {
  if (!fs.existsSync(STUDENT_HTML)) {
    return res.status(404).send('student.html not found');
  }
  res.sendFile(STUDENT_HTML);
});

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

// ===== 导师注册接口（同步飞书多维表格导师表）=====
const { execSync } = require('child_process');
const LARK_CLI = 'C:/Users/hugoc/.workbuddy/binaries/node/cli-connector-packages/lark-cli';
// 固定环境变量，防止长时间运行后 HOME/PATH 丢失导致 lark-cli 找不到认证配置
const LARK_ENV = { ...process.env, HOME: require('os').homedir(), USERPROFILE: require('os').homedir() };
const FEISHU_BASE = 'KcugbOR78aIM8qsdD7acjSZrnYg';
const FEISHU_MENTOR_TABLE = 'tbldm5vVzOdN5RZ2';
const FEISHU_STUDENT_TABLE = 'tblirWAKSvnogaSY';

// ===== 匹配学生（实时从飞书学生表拉数据 + 7维度算分）=====
app.post('/api/match-students', (req, res) => {
  const mentor = req.body || {};
  try {
    const out = execSync('"' + LARK_CLI + '" base +record-list --base-token ' + FEISHU_BASE + ' --table-id ' + FEISHU_STUDENT_TABLE + ' --as user --format json', { encoding: 'utf-8', cwd: __dirname, shell: true, timeout: 30000, env: LARK_ENV });
    const raw = JSON.parse(out);
    const rows = (raw.data && raw.data.data) || [];
    const fieldNames = (raw.data && raw.data.fields) || [];
    if (rows.length === 0 || fieldNames.length === 0) {
      return res.json({ ok: true, count: 0, results: [] });
    }
    // 建立字段名→索引映射
    var fieldIdx = {};
    fieldNames.forEach(function(f, i) { fieldIdx[f] = i; });

    // 映射飞书行 → 匹配引擎格式
    var students = rows.map(function(r) {
      var name = r[fieldIdx['姓名']];
      if (!name || !String(name).trim()) return null;
      function getVal(key, fallback) { var v = r[fieldIdx[key]]; return (v !== undefined && v !== null) ? v : (fallback || ''); }
      return {
        name: String(name).trim(),
        gender: Array.isArray(r[fieldIdx['性别']]) ? r[fieldIdx['性别']][0] : String(getVal('性别','')),
        city: String(getVal('常住城市','')),
        school: String(getVal('学校','')),
        grade: Array.isArray(r[fieldIdx['年级']]) ? r[fieldIdx['年级']][0] : String(getVal('年级','')),
        major: String(getVal('所学专业','')),
        industry: Array.isArray(r[fieldIdx['意向行业']]) ? r[fieldIdx['意向行业']].map(String) : (getVal('意向行业','') ? [String(getVal('意向行业'))] : []),
        needs: Array.isArray(r[fieldIdx['需求领域']]) ? r[fieldIdx['需求领域']].map(String) : (getVal('需求领域','') ? [String(getVal('需求领域'))] : []),
        topics: Array.isArray(r[fieldIdx['期望授课主题']]) ? r[fieldIdx['期望授课主题']].map(String) : (getVal('期望授课主题','') ? [String(getVal('期望授课主题'))] : []),
        expectGender: Array.isArray(r[fieldIdx['期望导师性别']]) ? r[fieldIdx['期望导师性别']][0] : '不限',
        hours: Number(getVal('每月可投入时间(小时)',0)),
        bio: String(getVal('个人简介与需求',''))
      };
    }).filter(Boolean);

    // 7维度匹配算法
    var scored = students.map(function(s) {
      var score = 0, reasons = [];
      // 1. 行业匹配 (30)
      if (s.industry.indexOf(mentor.industry) >= 0) { score += 30; reasons.push('行业匹配：' + mentor.industry); }
      // 2. 擅长领域 (24)
      var fields = s.needs.filter(function(n){ return (mentor.expertise||[]).indexOf(n) >= 0; });
      if (fields.length > 0) { score += Math.min(24, fields.length * 8); reasons.push('擅长领域重叠：' + fields.join('、')); }
      // 3. 授课主题 (18)
      var topics = s.topics.filter(function(t){ return (mentor.teachingTopics||[]).indexOf(t) >= 0; });
      if (topics.length > 0) { score += Math.min(18, topics.length * 6); reasons.push('授课主题契合：' + topics.join('、')); }
      // 4. 同城 (15)
      if (s.city === mentor.city) { score += 15; reasons.push('同城（' + mentor.city + '）'); }
      // 5. 性别偏好 (13)
      if (s.expectGender && s.expectGender !== '不限' && s.expectGender === mentor.gender) { score += 13; reasons.push('符合性别偏好（' + mentor.gender + '导师）'); }
      // 6. 时间充足 (8)
      if ((mentor.hours||0) >= s.hours) { score += 8; reasons.push('导师时间充足（月' + mentor.hours + 'h）'); }
      // 7. 名额 (2)
      if ((mentor.maxStudents||0) > 0) { score += 2; }
      return { student: s, score: Math.min(100, score), reasons: reasons };
    }).sort(function(a,b){ return b.score - a.score; });

    res.json({ ok: true, count: scored.length, results: scored });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e.message || e) });
  }
});

app.post('/api/register', (req, res) => {
  const d = req.body || {};
  // 字段顺序与飞书导师表一致
  const fields = ["姓名","性别","常住城市","手机号码","微信号","电子邮箱","专精行业","擅长领域","擅长授课主题","每月辅导时间(小时)","可辅导学员人数","授课意愿","个人简介","教育经历","工作经历","导师来源"];
  const row = [
    d.name || '', [d.gender].filter(Boolean), d.city || '', d.phone || '', d.wechat || '',
    d.email || '', [d.industry].filter(Boolean), d.expertise || [], d.topics || [],
    Number(d.hours) || 0, Number(d.maxStudents) || 0, [d.willing || '是'].filter(Boolean),
    d.bio || '', d.education || '', d.work || '', [d.source || '自主报名'].filter(Boolean)
  ];
  const payload = JSON.stringify({ fields: fields, rows: [row] });
  const tmpRel = 'chat-data/_register.json';
  fs.writeFileSync(path.join(__dirname, tmpRel), payload, 'utf-8');
  try {
    const out = execSync('"' + LARK_CLI + '" base +record-batch-create --base-token ' + FEISHU_BASE + ' --table-id ' + FEISHU_MENTOR_TABLE + ' --as user --json @./' + tmpRel, { encoding: 'utf-8', cwd: __dirname, shell: true, timeout: 30000, env: LARK_ENV });
    let result;
    try { result = JSON.parse(out); } catch { result = { raw: out }; }
    res.json({ ok: true, feishu: result });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e.message || e) });
  }
});

// ===== 视频沟通：创建飞书视频会议（AI妙记自动记录）=====
app.post('/api/video-call', (req, res) => {
  const body = req.body || {};
  const mentorName = body.mentorName || '导师';
  const studentName = body.studentName || '学生';
  const meetingId = body.meetingId || ('益志领-' + mentorName + '-' + studentName);
  // 直接返回会议信息；日历权限未授权时无法自动创建日程，导师在飞书页面手动发起
  res.json({ ok: true, link: 'https://vc.feishu.cn/', meetingId: meetingId });
});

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

server.listen(PORT, () => {
  console.log(`Chat server running on http://localhost:${PORT}`);
  console.log(`Serving: ${MENTOR_HTML}`);
});
