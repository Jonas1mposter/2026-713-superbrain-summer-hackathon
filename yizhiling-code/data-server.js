/**
 * 益志领 · 师生匹配数据服务
 * 读取 data/mentors.json + data/students.json（由 sync.py 从飞书多维表格同步），
 * 提供 REST API（已开启 CORS），供同学的前端跨域调用。
 *
 * 端点：
 *   GET /api/mentors                  所有导师
 *   GET /api/mentors/:id_or_name     单个导师
 *   GET /api/students                所有学生
 *   GET /api/students/:id_or_name    单个学生
 *   GET /api/match?student=姓名或id  返回该学生的匹配导师列表（含打分明细）
 */
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3002;
const DATA_DIR = path.join(__dirname, 'data');

function load(name) {
  const arr = JSON.parse(fs.readFileSync(path.join(DATA_DIR, name), 'utf-8'));
  return arr.map((o, i) => ({ id: String(i), ...o }));
}

const MENTORS = load('mentors.json');
const STUDENTS = load('students.json');

// 安全取交集（兼容 null / 非数组）
function intersect(a, b) {
  const setB = new Set(Array.isArray(b) ? b : (b == null ? [] : [b]));
  return (Array.isArray(a) ? a : (a == null ? [] : [a])).filter(x => setB.has(x));
}
function num(v) { return Number(v || 0); }

// 单个学生 × 单个导师的匹配打分
function matchOne(student, mentor) {
  let score = 0;
  const detail = {};

  // 1) 行业：学生意向行业 ⊇ 导师专精行业
  const industries = Array.isArray(student['意向行业']) ? student['意向行业'] : [student['意向行业']];
  detail.industry = industries.includes(mentor['专精行业']);
  if (detail.industry) score += 30;

  // 2) 领域重叠
  const fields = intersect(student['需求领域'], mentor['擅长领域']);
  detail.fields = fields;
  score += Math.min(fields.length * 8, 24);

  // 3) 授课主题重叠
  const topics = intersect(student['期望授课主题'], mentor['擅长授课主题']);
  detail.topics = topics;
  score += Math.min(topics.length * 6, 18);

  // 4) 城市相同
  detail.city = student['常住城市'] === mentor['常住城市'];
  if (detail.city) score += 15;

  // 5) 性别偏好命中（学生要求特定性别且命中）
  const exp = student['期望导师性别'];
  detail.gender = !!(exp && exp !== '不限' && exp === mentor['性别']);
  if (detail.gender) score += 13;

  // 6) 导师时间充足
  detail.timeOk = num(mentor['每月辅导时间(小时)']) >= num(student['每月可投入时间(小时)']);
  if (detail.timeOk) score += 8;

  // 7) 导师还有名额
  detail.slots = num(mentor['可辅导学员人数']) > 0;
  if (detail.slots) score += 2;

  score = Math.min(100, score);
  return { mentor, score, detail };
}

function matchStudent(student) {
  return MENTORS.map(m => matchOne(student, m)).sort((a, b) => b.score - a.score);
}

const server = http.createServer((req, res) => {
  // CORS（允许同学前端跨域调用）
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }

  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;
  const send = (code, obj) => {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(obj, null, 2));
  };

  try {
    if (p === '/api/mentors') return send(200, MENTORS);
    if (p === '/api/students') return send(200, STUDENTS);

    let m;
    if ((m = p.match(/^\/api\/mentors\/(.+)$/))) {
      const key = decodeURIComponent(m[1]);
      const x = MENTORS.find(x => x.id === key || x['姓名'] === key);
      return x ? send(200, x) : send(404, { error: 'mentor not found' });
    }
    if ((m = p.match(/^\/api\/students\/(.+)$/))) {
      const key = decodeURIComponent(m[1]);
      const x = STUDENTS.find(x => x.id === key || x['姓名'] === key);
      return x ? send(200, x) : send(404, { error: 'student not found' });
    }
    if (p === '/api/match') {
      const q = url.searchParams.get('student');
      if (!q) return send(400, { error: 'missing ?student=姓名或id' });
      const stu = STUDENTS.find(s => s.id === q || s['姓名'] === decodeURIComponent(q));
      if (!stu) return send(404, { error: 'student not found: ' + q });
      return send(200, { student: stu, matches: matchStudent(stu) });
    }
    if (p === '/') {
      return send(200, {
        service: '益志领师生匹配 API',
        endpoints: ['/api/mentors', '/api/students', '/api/match?student=姓名或id'],
        counts: { mentors: MENTORS.length, students: STUDENTS.length }
      });
    }
    return send(404, { error: 'unknown endpoint' });
  } catch (e) {
    return send(500, { error: String(e) });
  }
});

server.listen(PORT, () => console.log('[data-server] running on http://localhost:' + PORT));
