# 守望社区多用户联动 — 实现方案 A

## 目标

让不同设备的注册用户之间真正互动：
- 附近推荐中看到同城真实用户
- 发送好友请求 → 对方收到通知
- 聊天消息跨设备可见（准实时，1.5s 轮询）
- 帖子/评论跨用户可见

## 当前状态

| 模块 | 存储 | 问题 |
|------|------|------|
| 帖子 (posts) | localStorage | 只有本机能看到 |
| 评论 (comments) | localStorage | 同上 |
| 好友请求 (friendRequests) | localStorage | 同上 |
| 好友列表 (friends) | localStorage | 同上 |
| 对话 (conversations) | localStorage | 同上 |
| 消息 (messages) | localStorage | 同上 |
| 用户档案 (profiles) | Turso + localStorage | 两套数据，不同步 |

## 修改方案

### 步骤 1：确保 Turso 表结构完整

已有表：`profiles`, `posts`, `comments`, `friend_requests`, `friends`, `conversations`, `conversation_participants`, `messages`

需要确认这些表都已存在于 Turso 云端。

### 步骤 2：创建社区数据 API 端点

| API | 方法 | 说明 |
|-----|------|------|
| `/api/community/posts` | GET/POST | 帖子列表/发帖 |
| `/api/community/posts?id=` | DELETE | 删帖 |
| `/api/community/comments` | POST | 添加评论 |
| `/api/community/friends/requests` | GET/POST | 请求列表/发送 |
| `/api/community/friends/requests` | PUT | 接受/拒绝 |
| `/api/community/friends` | GET/DELETE | 好友列表/删除 |
| `/api/community/conversations` | GET/POST | 对话列表/创建 |
| `/api/community/messages` | GET/POST | 消息列表/发送 |

### 步骤 3：前端 API 客户端封装

在 `src/lib/api-client.ts` 中添加 `communityApi` 对象，封装所有上述 API 调用。

### 步骤 4：改造社区子组件

- `NearbyFamilies`：从 `/api/community/profiles?city=xxx` 加载真实同城用户
- `DiscussionBoard`：帖子/评论改为 API 读写
- `ChatSystem`：消息改为 API 读写，轮询间隔 3s → 1.5s
- `FriendsPanel`（如仍在使用）：好友请求改为 API 读写

### 步骤 5：测试与部署

- 本地构建验证
- Netlify 服务端构建部署
- 两个浏览器/设备测试跨用户交互

## 不改变的内容

- UI 组件结构（只改数据层）
- 用户档案 API（已工作）
- Turso 数据库配置
- 页面布局和样式

## 风险

- Turso 免费额度：每月 500 万次读取，初期足够
- localStorage 作为离线缓存仍保留，API 失败时降级使用

## 预期效果

- 用户 A 在「附近家庭」看到同城的用户 B
- A 发送好友请求 → B 1.5 秒内看到
- A 和 B 聊天 → 消息 1.5 秒内同步
- A 在分享广场发帖 → B 能看到并评论
