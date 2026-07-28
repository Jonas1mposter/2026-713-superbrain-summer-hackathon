# 🌱 星芽 (Star Sprout)

> 不是评估，不是诊断。只是一个帮助家长发现孩子身上独特可能性的温暖工具。

## 理念

传统的评估体系测量的是"孩子离正常有多远"。
星芽想做的是"孩子身上有什么在生长"。

**孩子什么都不需要做。** 不需要配合测试、不需要完成指令。
家长记录日常观察，AI 帮助发现那些容易被忽略的能力线索。

## 技术栈

- **前端**: Next.js 16 + React 19 + TypeScript
- **样式**: Tailwind CSS 4
- **图表**: Recharts
- **AI**: Claude API (Anthropic)
- **存储**: 浏览器 localStorage（数据完全本地化）

## 快速开始

### 1. 安装依赖

```bash
npm install
```

### 2. 配置 Claude API Key

编辑 `.env.local`，将 `your_api_key_here` 替换为你的 Anthropic API 密钥：

```
ANTHROPIC_API_KEY=sk-ant-xxxxx
```

获取 API Key: https://console.anthropic.com/

### 3. 启动开发服务器

```bash
npm run dev
```

打开 http://localhost:3000

### 4. 构建生产版本

```bash
npm run build
npm start
```

## 项目结构

```
src/
├── app/
│   ├── api/analyze/route.ts   # Claude API 分析端点
│   ├── diary/page.tsx          # 观察日记页
│   ├── insights/page.tsx       # 可能性地图页
│   ├── layout.tsx              # 根布局
│   └── page.tsx                # 首页
├── components/
│   ├── InsightPanel.tsx        # 洞察面板（含雷达图/主题/下一步）
│   ├── Navbar.tsx              # 导航栏
│   ├── ObservationCard.tsx     # 观察记录卡片 + AI 分析折叠
│   ├── ObservationForm.tsx     # 观察输入表单（文字+语音）
│   └── TalentRadar.tsx         # 才艺雷达图
├── lib/
│   ├── claude.ts               # Claude API 客户端
│   ├── prompts.ts              # 系统提示词和能力维度定义
│   └── storage.ts              # 本地存储工具
└── types/
    └── index.ts                # TypeScript 类型定义
```

## 设计原则

1. **孩子什么都不需要做** — 不需要配合、不需要完成指令
2. **AI 不诊断，只启发** — 每一条分析都是"可能性"，不是"确定性"
3. **数据只在你的设备上** — 所有记录保存在 localStorage
4. **尊重神经多样性** — 不使用病理化语言

## 许可证

MIT
