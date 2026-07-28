# 益志领 · 师生匹配后端 API 调用文档

> 本文档给你同学（学生前端开发者）看。后端数据来自飞书多维表格（导师表 + 学生表），
> 由 Node 服务 `data-server.js` 提供 REST API，**已开启 CORS**，前端可直接 `fetch`，无需自己搭代理。

## 基础地址
- 本地调试：`http://localhost:3002`
- 公网地址：`https://yizhiling.loca.lt` （由 loca.lt 分配，见文末「当前公网地址」）
- 局域网（同 WiFi）：`http://<Hugo本机IP>:3002`

## 接口一览
| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/mentors` | 获取全部导师 |
| GET | `/api/mentors/:id或姓名` | 获取单个导师 |
| GET | `/api/students` | 获取全部学生 |
| GET | `/api/students/:id或姓名` | 获取单个学生 |
| GET | `/api/match?student=姓名或id` | **核心**：获取某学生的匹配导师排行（含打分明细） |

## 1. 获取全部导师 `GET /api/mentors`
返回数组，每位导师含：姓名、性别、常住城市、专精行业、擅长领域[]、擅长授课主题[]、
每月辅导时间(小时)、可辅导学员人数、个人简介、工作经历、教育经历、手机号码、微信号、电子邮箱等。

## 2. 获取全部学生 `GET /api/students`
返回数组，每位学生含：姓名、性别、常住城市、学校、年级、所学专业、意向行业[]、
需求领域[]、期望授课主题[]、期望导师性别、每月可投入时间(小时)、个人简介与需求、报名来源等。

## 3. 师生匹配（核心） `GET /api/match?student=小雨`
`student` 可用**姓名**或**列表索引 id**（0-based，如 `?student=0`）。

返回结构：
```json
{
  "student": { "姓名": "小雨", "意向行业": ["互联网科技"], "常住城市": "上海", "期望导师性别": "男", ... },
  "matches": [
    {
      "mentor": { "姓名": "张明远", "常住城市": "上海", "专精行业": "互联网科技", "擅长领域": [...], ... },
      "score": 96,
      "detail": {
        "industry": true,            // 行业命中（学生意向行业 ⊇ 导师专精行业）
        "city": true,                // 同城
        "gender": true,              // 性别偏好命中
        "fields": ["职业规划","面试技巧"],  // 重叠的需求领域
        "topics": ["职场发展规划","面试技巧"], // 重叠的授课主题
        "timeOk": true,              // 导师每月时间 ≥ 学生可投入时间
        "slots": true                // 导师还有辅导名额
      }
    },
    { "mentor": {...}, "score": 51, "detail": {...} },
    ...
  ]
}
```
`matches` 已按 `score` 从高到低排序，前端直接取前 N 位推荐即可。

## 匹配打分维度（满分 100）
| 维度 | 分值 | 规则 |
|------|------|------|
| 行业匹配 | 30 | 学生意向行业包含导师专精行业 |
| 需求领域重叠 | 最多 24（每项 8） | 学生需求领域 ∩ 导师擅长领域 |
| 授课主题重叠 | 最多 18（每项 6） | 学生期望授课主题 ∩ 导师擅长授课主题 |
| 同城 | 15 | 学生常住城市 == 导师常住城市 |
| 性别偏好 | 13 | 学生指定了特定性别且命中 |
| 时间充足 | 8 | 导师每月辅导时间 ≥ 学生可投入时间 |
| 名额 | 2 | 导师可辅导学员人数 > 0 |

## 前端调用示例（原生 JS）
```js
const BASE = 'https://yizhiling.loca.lt'; // 替换为你拿到的 loca.lt 公网地址

// 1) 拉全部学生，渲染学生列表
const students = await fetch(`${BASE}/api/students`).then(r => r.json());

// 2) 学生点击某个学生后，获取匹配导师
async function getMatches(studentName) {
  const res = await fetch(`${BASE}/api/match?student=${encodeURIComponent(studentName)}`);
  const data = await res.json();
  return data.matches; // 已按匹配度排序
}

// 3) 渲染推荐结果（取前 3 位）
const matches = await getMatches('小雨');
matches.slice(0, 3).forEach(m => {
  console.log(`推荐导师 ${m.mentor.姓名} · 匹配度 ${m.score}`);
  console.log(`行业命中:${m.detail.industry} 同城:${m.detail.city} 重叠领域:${m.detail.fields.join('/')}`);
});
```

> 用 `fetch` 即可，因为服务端已返回 `Access-Control-Allow-Origin: *`。
> 若你的前端框架是 Axios，把上面的 `fetch` 换成 `axios.get(...)` 即可。

## 当前公网地址
- loca.lt：`https://yizhiling.loca.lt`
- 本地：`http://localhost:3002`

## 数据更新方式
后端数据来自飞书多维表格。在飞书里改完导师/学生信息后，Hugo 这边跑一次
`python sync.py` 重新生成 `data/mentors.json` 和 `data/students.json`，再重启
`node data-server.js` 就生效，前端无需改动。

## 文件清单
| 文件 | 作用 |
|------|------|
| `data-server.js` | Node 数据服务（REST API + 匹配引擎） |
| `sync.py` | 从飞书多维表格同步数据到本地 JSON 缓存 |
| `data/mentors.json` | 导师数据缓存（8 位） |
| `data/students.json` | 学生数据缓存（10 位） |
| `student_fields.json` | 飞书学生表字段定义 |
