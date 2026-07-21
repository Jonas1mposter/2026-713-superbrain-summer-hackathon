# 飞书开放平台集成教程 —— 从 Webhook 机器人升级为真正的飞书应用

> 对应 feedback：「希望以后发通知这些都由飞书的 Agent 来完成」
> 适用项目：益志领 AI 志愿者导师管理体系

---

## 一、为什么要升级？

| 当前方案（Webhook 群机器人） | 升级后（开放平台应用） |
|---|---|
| 只能向**群**发消息 | 可向**具体个人**发消息 |
| 不能 @ 某人 | 支持 `@user_id` 精确提醒 |
| 无权限获取用户身份 | 可获取 `open_id` / `user_id` |
| 不可接收事件回调 | 可接收消息/审批等事件推送 |
| 无法读取飞书表格 | 可读写飞书多维表格 |

---

## 二、前置条件

1. **飞书管理员账号**（有权限创建应用的飞书企业管理员）
2. **飞书开发者后台**：https://open.feishu.cn/app（用飞书账号登录）
3. **已备案的公网域名**：你的生产域名 `https://charity-frontend-9dx.pages.dev` 已满足
4. **Node.js 22+** 环境（现有项目已满足）
5. **`crypto` 模块**（Cloudflare Workers 内置，但事件回调签名验证需注意）

---

## 三、创建飞书应用

### 3.1 进入开发者后台

打开 https://open.feishu.cn/app → 点击「创建应用」

### 3.2 填写应用信息

| 字段 | 填写内容 |
|---|---|
| 名称 | `益志领 AI 导师`（或你想要的） |
| 描述 | `公益志愿者导师 AI 匹配管理系统` |
| 图标 | 可用益志领 Logo |

创建后你会得到：

- **App ID**：类似 `cli_xxxxxxxxxxxxxxx`
- **App Secret**：类似 `xxxxxxxxxxxxxxxxxxxxxxxxxxxxxx`

**记录这两个值，后续代码要用**。

### 3.3 安全注意

- **App Secret 永远不要提交到 Git**（当前 `sender.ts` 有硬编码 webhook，若改为 App Secret 必须用环境变量）
- Cloudflare Pages 的 `wrangler.toml` 或 Pages 控制台「环境变量」处存储

---

## 四、配置权限

### 4.1 添加 Bot 能力

进入应用 → **「添加能力」→ 「机器人」** → 开启。

### 4.2 申请权限

进入 **「权限管理」→「权限配置」**，搜索并添加以下权限（按需要选）：

| 权限 scope | 说明 | 必要吗 |
|---|---|---|
| `im:message:send_as_bot` | 以机器人身份发送消息 | ✅ 必须 |
| `im:message:readonly` | 读取用户发给机器人的消息 | 如需接收消息 |
| `im:resource` | 获取消息中的图片/文件 | 暂时不需要 |
| `contact:user.employee_id:readonly` | 读取用户的 employee_id | 如需 @ 具体人 |
| `contact:contact:readonly` | 读取通讯录 | 如需获取用户列表 |
| `drive:drive.readonly` | 读取云文档 | 如需读飞书表格 |
| `drive:drive` | 读写云文档 | 如需写飞书表格 |

**最小必要权限集（满足通知 + @ 人）**：
- `im:message:send_as_bot`
- `contact:user.employee_id:readonly`

### 4.3 发布版本

每次修改权限后，必须在 **「版本管理与发布」** 中创建一个新版本，提交**企业管理员审核**，通过后才会生效。

---

## 五、获取租户访问令牌（Tenant Access Token）

飞书开放 API 使用 **tenant_access_token** 鉴权（有效期 2 小时）。获取方式：

### 5.1 API 请求

```http
POST https://open.feishu.cn/open-apis/auth/v3/tenant_access_token/internal
Content-Type: application/json

{
  "app_id": "cli_xxxxxxxxxxxxxxxx",
  "app_secret": "xxxxxxxxxxxxxxxxxxxxxxxxxxxx"
}
```

### 5.2 响应

```json
{
  "code": 0,
  "msg": "ok",
  "tenant_access_token": "t-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
  "expire": 7200
}
```

### 5.3 后端实现

在项目中新建 `backend/src/feishu/client.ts`：

```typescript
// 飞书开放平台 API 客户端
// 使用方法：
//   const client = await FeishuClient.create(db)  // db 用于缓存 token
//   const result = await client.sendMessage(openId, '你好！')

interface TokenCache {
  token: string
  expireAt: number  // Date.now() + expire * 1000
}

export class FeishuClient {
  private token: string
  private appId: string
  private appSecret: string

  constructor(token: string, appId: string, appSecret: string) {
    this.token = token
    this.appId = appId
    this.appSecret = appSecret
  }

  /** 获取或刷新 token（带缓存） */
  static async create(db: D1Binding): Promise<FeishuClient> {
    const appId = FEISHU_APP_ID     // 从环境变量读取
    const appSecret = FEISHU_APP_SECRET  // 从环境变量读取
    
    // 从 D1 查缓存
    const cached = await db.prepare(
      'SELECT token, expireAt FROM feishu_token WHERE id = 1'
    ).first() as any
    if (cached && Number(cached.expireAt) > Date.now() + 60000) {
      return new FeishuClient(cached.token, appId, appSecret)
    }

    // 刷新 token
    const r = await fetch(
      'https://open.feishu.cn/open-apis/auth/v3/tenant_access_token/internal',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ app_id: appId, app_secret: appSecret }),
      }
    )
    const data: any = await r.json()
    if (data.code !== 0) throw new Error(`飞书 token 获取失败: ${data.msg}`)

    // 缓存到 D1
    const expireAt = Date.now() + (data.expire - 60) * 1000  // 提前 1 分钟刷新
    await db.prepare(
      'INSERT OR REPLACE INTO feishu_token (id, token, expireAt) VALUES (1, ?, ?)'
    ).bind(data.tenant_access_token, expireAt).run()

    return new FeishuClient(data.tenant_access_token, appId, appSecret)
  }

  /** 公共请求头 */
  private headers(): Record<string, string> {
    return {
      'Authorization': `Bearer ${this.token}`,
      'Content-Type': 'application/json',
    }
  }

  /** 发送消息到指定用户（open_id） */
  async sendMessage(openId: string, content: string): Promise<any> {
    const body = {
      receive_id: openId,
      msg_type: 'text',
      content: JSON.stringify({ text: content }),
    }
    const r = await fetch(
      'https://open.feishu.cn/open-apis/im/v1/messages?receive_id_type=open_id',
      { method: 'POST', headers: this.headers(), body: JSON.stringify(body) }
    )
    return r.json()
  }

  /** 发送卡片消息到指定用户 */
  async sendCard(openId: string, title: string, bodyMd: string): Promise<any> {
    const card = {
      receive_id: openId,
      msg_type: 'interactive',
      content: JSON.stringify({
        header: { title: { tag: 'plain_text', content: title }, template: 'blue' },
        elements: [{ tag: 'div', text: { tag: 'lark_md', content: bodyMd } }],
      }),
    }
    const r = await fetch(
      'https://open.feishu.cn/open-apis/im/v1/messages?receive_id_type=open_id',
      { method: 'POST', headers: this.headers(), body: JSON.stringify(card) }
    )
    return r.json()
  }

  /** 发送 @ 某人的消息（含直接 open_id） */
  async sendMention(openId: string, text: string): Promise<any> {
    // 飞书 @ 语法：<at user_id="ou_xxx">@用户名</at>
    // 注意：这里用的是 open_id，不是 user_id
    const body = {
      receive_id: openId,
      msg_type: 'post',
      content: JSON.stringify({
        zh_cn: {
          title: '',
          content: [[
            { tag: 'at', user_id: openId, user_name: '' },
            { tag: 'text', text: ` ${text}` },
          ]],
        },
      }),
    }
    const r = await fetch(
      'https://open.feishu.cn/open-apis/im/v1/messages?receive_id_type=open_id',
      { method: 'POST', headers: this.headers(), body: JSON.stringify(body) }
    )
    return r.json()
  }
}
```

**注意**：以上代码仅作教程参考，实际集成到项目时需要做适配：
- App ID / Secret 存在 Cloudflare Pages 环境变量中，不要硬编码
- D1 加 `feishu_token` 表（见下方建表）
- 错误重试 + 限流（飞书 API 频率限制：每秒 5 次）

---

## 六、集成到现有项目

### 6.1 新增 D1 表

在 `backend/src/data/db.ts` 的 `SCHEMA_SQL` 中添加：

```sql
CREATE TABLE IF NOT EXISTS feishu_token (
  id INTEGER PRIMARY KEY,
  token TEXT NOT NULL,
  expireAt INTEGER NOT NULL
);

-- 飞书用户 ID 映射表（存 open_id，用于 @）
CREATE TABLE IF NOT EXISTS feishu_users (
  accountId TEXT PRIMARY KEY,       -- 对应 accounts.id
  openId TEXT NOT NULL,             -- 飞书 open_id
  updatedAt INTEGER NOT NULL
);
```

### 6.2 环境变量

在 Cloudflare Pages 控制台 → **项目设置 → 环境变量**：

| 变量名 | 值 |
|---|---|
| `FEISHU_APP_ID` | `cli_xxxxxxxxxxxxx` |
| `FEISHU_APP_SECRET` | `xxxxxxxxxxxxxxxxxx` |

且在 `wrangler.toml` 中（如需本地测试）：

```toml
[vars]
FEISHU_APP_ID = "cli_xxxxxxxxxxxxx"
FEISHU_APP_SECRET = "xxxxxxxxxxxxxxxxxx"
```

### 6.3 替换现有 sender.ts

现有 `sender.ts` 基于 webhook 群发。升级后要**保留 webhook 群发作为备份**，新增个人发送能力：

```typescript
import { FeishuClient } from './client'

/** 向具体导师发送个人消息（含 @） */
export async function notifyMentorPersonal(
  openId: string,
  content: string,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const client = await FeishuClient.create(db) // db 从调用方传入
    const result = await client.sendMention(openId, content)
    if (result.code === 0) return { ok: true }
    return { ok: false, error: `飞书返回: ${result.msg}` }
  } catch (e: any) {
    return { ok: false, error: `发送失败: ${e.message}` }
  }
}
```

### 6.4 飞书用户 open_id 采集方式

有两种方式获取导师的飞书 `open_id`：

#### 方式 A：飞书多维表单（推荐）
1. 在飞书建一张「导师白名单」多维表格（字段：姓名、手机号、open_id……）
2. 通过飞书开放 API 读取表格数据
3. 写入 accounts 表的 `larkOpenId` 字段（**前端表单已支持录入**）

#### 方式 B：事件订阅
1. 开启飞书应用的事件订阅（机器人接收消息事件）
2. 导师给机器人发消息 → 回调中拿到 `open_id` → 存入 `feishu_users` 表
3. 管理员在后台给导师填补 `larkOpenId`

---

## 七、事件订阅配置（可选，用于接收飞书消息）

如果希望机器人能接收导师发送的消息：

### 7.1 配置回调地址

应用 → **「事件与回调」→ 「回调配置」** → 设置回调地址：

```
https://charity-frontend-9dx.pages.dev/api/v1/feishu/callback
```

### 7.2 加签（Encrypt Key）

在回调配置页可设置 **Encrypt Key** 和 **Verification Token**：
- 回调 POST body 会带 `encrypt` 字段
- 需要用 AES-256-CBC 解密（飞书 SDK 有现成函数）

### 7.3 验证回调

飞书首次配置时有 URL 验证挑战（Challenge）：
```typescript
// backend/src/routes/v1/feishu.ts
app.post('/feishu/callback', async (c) => {
  const body = await c.req.json()
  if (body.type === 'url_verification') {
    return c.json({ challenge: body.challenge })
  }
  // 处理事件…
  return c.json({})
})
```

---

## 八、关键 API 参考

### 8.1 发送消息到具体用户

```http
POST https://open.feishu.cn/open-apis/im/v1/messages?receive_id_type=open_id
Authorization: Bearer t-xxxxxxxxxxxx
Content-Type: application/json

{
  "receive_id": "ou_xxxxxxxxxxxxx",
  "msg_type": "text",
  "content": "{\"text\":\"你好！这是机器人消息。\"}"
}
```

### 8.2 发送 @ 消息

```http
POST https://open.feishu.cn/open-apis/im/v1/messages?receive_id_type=open_id
Content-Type: application/json

{
  "receive_id": "ou_xxxxxxxxxxxxx",
  "msg_type": "post",
  "content": "{\"zh_cn\":{\"title\":\"\",\"content\":[[{\"tag\":\"at\",\"user_id\":\"ou_xxxxxxxxxxxxx\"},{\"tag\":\"text\",\"text\":\" 请查看最新匹配结果\"}]]}}"
}
```

### 8.3 确认发送结果

成功响应：
```json
{
  "code": 0,
  "msg": "success",
  "data": {
    "message_id": "om_xxxxxxxxxxxxxxxx",
    "status": "sent"
  }
}
```
失败常见错误：
| code | 含义 |
|---|---|
| 99991663 | open_id 不存在 |
| 99991668 | 机器人未加入该会话/群 |
| 99991671 | 消息频率超限（限流） |

---

## 九、项目迁移步骤总结

| 步骤 | 操作 | 预估耗时 |
|---|---|---|
| 1 | 飞书开发者后台创建应用，记录 App ID / Secret | 10 min |
| 2 | 开启 Bot 能力，申请 `im:message` + `contact` 权限 | 10 min |
| 3 | 发布版本 → 企业管理员审批 | 1-24h（取决于审批速度） |
| 4 | 后端写 `FeishuClient`（token 管理 + 消息发送） | 1-2h |
| 5 | D1 加 `feishu_token` + `feishu_users` 表 | 10 min |
| 6 | 替换现有 `sender.ts`，保留 webhook 降级 | 30 min |
| 7 | 补录导师 `larkOpenId`（通过飞书表格或事件订阅） | 持续 |
| 8 | 部署测试 | 20 min |
| 9 | 配置事件订阅（如需机器人接收消息） | 30 min |

---

## 十、调试工具

1. **飞书开放 API 调试台**：https://open.feishu.cn/tool/debug → 在页面上直接发送 API 请求试 token 和参数
2. **Open API Explorer**：https://open.feishu.cn/tool/api-explorer → 可视化测试各种 API
3. **飞书开发者文档**：https://open.feishu.cn/document → 查完整 API 参考
4. **常见错误码**：https://open.feishu.cn/document/server-docs/error-code → 排错

---

> 📌 **当前项目状态**
> - ✅ 已有：`larkOpenId` 字段存在 accounts 表，白名单表单支持录入
> - ✅ 已有：飞书群 webhook 可正常发卡片消息
> - ❌ 缺：飞书开放平台应用 + `FeishuClient` + token 管理
> - ❌ 缺：`@` 某人的能力
> 
> 本教程完成后，你只需按步骤操作并**把 App ID / Secret 告诉开发人员**，即可集成。
