# 益志领 AI 导师全流程管理体系

> 基于 PRD《AI 驱动的志愿者导师全流程管理体系》开发的完整全栈系统

## 技术栈

- **后端**: Python Flask + SQLAlchemy + SQLite
- **前端**: React 18 + Vite + Tailwind CSS + ECharts
- **AI**: sentence-transformers (语义匹配) + OpenAI 兼容 LLM (通知文案/匹配理由生成)
- **匹配算法**: 贪心分配 + Gale-Shapley 稳定匹配 (移植自 GMS-AI-Matching)

## 功能模块

| 模块 | 功能 |
|------|------|
| 导师招募与入库 | 3步注册表单 + AI初筛 + 画像生成 + 入库管理 |
| AI 匹配体系 | 8维度评分 + 语义相似度 + 两种匹配算法 + AI匹配理由 |
| 导师评估体系 | 季度自动评估 + 4维度打分 + S/A/B/C/D等级 + 情感分析 |
| 活动筹备与运营 | 活动创建 + AI方案生成 + 报名管理 + 反馈收集 |
| 通知 Agent | 15种通知模板 + AI个性化文案 + 多渠道发送 |
| 运营后台 | 仪表盘 + ECharts可视化 + 全模块管理 |

## 快速启动

### 1. 后端

```bash
cd backend
pip install -r requirements.txt

# 初始化种子数据
python seed_data.py

# 启动服务
python app.py
# API: http://localhost:5000/api
```

### 2. 前端

```bash
cd frontend
npm install
npm run dev
# 打开: http://localhost:3000
```

### 3. 导师注册页

直接访问: http://localhost:3000/register

## 环境变量（可选）

```env
# LLM 配置（配置后启用 AI 文案生成，不配置则降级为模板）
LLM_API_KEY=your-api-key
LLM_BASE_URL=https://api.openai.com/v1
LLM_MODEL=gpt-4o-mini

# 语义匹配（需安装 sentence-transformers）
USE_SEMANTIC=true
SEMANTIC_MODEL=shibing624/text2vec-base-chinese
```

## API 列表

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | /api/health | 健康检查 |
| GET/POST | /api/mentors | 导师列表/注册 |
| GET/PUT | /api/mentors/:id | 导师详情/更新 |
| POST | /api/mentors/:id/approve | 审核通过 |
| GET/POST | /api/students | 学生列表/创建 |
| POST | /api/matching/run | 执行AI匹配 |
| GET | /api/matching/matches | 匹配列表 |
| POST | /api/matching/matches/:id/confirm | 确认匹配 |
| GET/POST | /api/events | 活动列表/创建 |
| POST | /api/events/:id/register | 报名活动 |
| POST | /api/events/:id/feedback | 提交反馈 |
| GET/POST | /api/evaluations | 评估列表/批量评估 |
| GET/POST | /api/notifications | 通知列表/发送 |
| GET | /api/dashboard/stats | 仪表盘数据 |
