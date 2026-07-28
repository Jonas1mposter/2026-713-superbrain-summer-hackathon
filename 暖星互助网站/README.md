# 暖星互助 · 公益帮扶网站（含后端数据库版）

面向自闭症（孤独症）儿童家长、特教老师的公益无障碍网站。
本版本已接入**后端服务 + SQLite 数据库**：用户账号、金币、作品、社区帖子都存放在服务器数据库中，
**换一台电脑打开、别人也能看到你发布的内容**。

---

## 一、目录结构

```
.
├── index.html              # 前端入口（在浏览器打开）
├── assets/
│   ├── css/style.css       # 样式
│   ├── js/app.js           # 前端逻辑（调用 /api 接口）
│   ├── js/data.js          # 静态内容（科普/素材/机构/应急 数据）
│   └── guides/             # 创作指导 PDF 等
├── server/
│   ├── index.mjs           # Node 后端服务（自带 API + 静态文件 + SQLite）
│   └── data/app.db         # SQLite 数据库文件（自动生成，持久保存所有用户数据）
└── README.md
```

## 二、如何运行（必须启动后端，否则页面打不开数据）

> 需要 Node.js 22+（已内置 `node:sqlite`，无需 `npm install` 任何依赖）。

**方式 A：命令行**
```bash
node server/index.mjs
```
启动后浏览器访问： http://localhost:3000

**方式 B：Windows 一键**
双击 `start.bat`。

启动成功后控制台会显示：
```
暖星互助服务已启动：http://localhost:3000
数据库文件：.../server/data/app.db
演示账号：admin / 123456（管理员）  parent / 123456（家长）
```

> ⚠️ 不能用「双击 index.html」直接打开：那样没有后端服务，`/api` 请求会失败，数据加载不出来。
> 必须通过上面的方式启动服务，再在浏览器访问 `http://localhost:3000`。

## 三、让别人在别的电脑上访问你的网站

### 同一局域网（家里/办公室多台电脑）
1. 在你运行服务的那台电脑上，查本机 IP（Windows：`ipconfig` 看「IPv4 地址」，如 `192.168.1.50`）。
2. 防火墙放行 `3000` 端口（入站规则允许 TCP 3000）。
3. 别人在浏览器打开 `http://192.168.1.50:3000` 即可。
4. 你发布的作品、帖子，别人刷新就能看到（数据都在你这台机器的数据库里）。

### 公网/互联网（任何人都能访问）
把 `server/` 部署到一台有公网 IP 的服务器（云主机、或 WorkBuddy CloudStudio 等），
保持 `node server/index.mjs` 在后台运行，并配置域名/端口转发。
数据库文件 `server/data/app.db` 会随服务器一直保存数据。

## 四、数据说明

- 所有用户数据（账号、金币、作品、帖子、评论、审核状态）都存在 `server/data/app.db`（SQLite）。
- 删除该文件会清空所有数据并重新初始化演示账号；**备份时复制这个文件即可**。
- 静态科普/素材/机构/应急内容仍在前端 `assets/js/data.js`（无需入库）。

## 五、演示账号

| 角色 | 用户名 | 密码 |
|---|---|---|
| 家长 | parent | 123456 |
| 管理员 | admin | 123456 |

管理员登录后，顶部导航出现「管理后台」，可对待审核帖子进行通过/驳回。

## 六、API 一览（前端调用）

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/api/register` | 注册（返回 token） |
| POST | `/api/login` | 登录（返回 token） |
| GET  | `/api/me` | 当前用户信息（需登录） |
| GET  | `/api/posts` | 已审核公开的帖子 + 评论 |
| POST | `/api/posts` | 发帖（需登录，自动审核） |
| POST | `/api/posts/:id/comments` | 评论（需登录） |
| GET  | `/api/works` | 作品广场（公开，无需登录） |
| GET  | `/api/works/:id` | 单个作品（含游戏 html，供「玩一玩」） |
| POST | `/api/works` | 发布作品（需登录，+10 金币） |
| GET  | `/api/profile/posts` | 我的帖子（需登录） |
| GET/POST | `/api/admin/posts[/:id]` | 管理后台审核（需管理员） |

## 七、安全提示（上线前必读）

- 儿童上传的 HTML 游戏通过 `iframe sandbox` 隔离运行；当前 sandbox 含 `allow-same-origin` 以便小游戏用 localStorage。
  若面向陌生用户公开上传，建议二期：① 作品先「待审核」再公开；② 更严格沙箱（去掉同源）；
  ③ 服务端对上传 HTML 做基础净化；④ 管理员后台可下架。
- 展示真实儿童照片需取得家长/监护人授权。
- 本仓库密码哈希使用 scrypt，token 为 HMAC 签名；正式部署请修改 `server/` 下的签名密钥（首次启动自动生成于 `server/data/.secret`）。
