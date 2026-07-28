# 暖星互助 · 迁移到 Supabase（免服务器、跨设备同步）

目标：不再需要你自己电脑上跑 Node 服务，账号与帖子/作品数据存在云端，**任何电脑/手机打开链接即同步**。

---

## 一、你需要做的两件事（都免费、不绑卡）

### 1. 建一个免费 Supabase 项目，拿到两个值
1. 打开 https://supabase.com → 注册 / 登录（邮箱即可）。
2. 新建 Project（地区随便选，免费层足够演示）→ 等它初始化完成。
3. 左侧 **Project Settings → API**：
   - 复制 **Project URL**（形如 `https://xxxx.supabase.co`）
   - 复制 **anon / public key**（一长串 `eyJ...`）
4. 把这两个值填进 `assets/js/supabase-config.js`：
   ```js
   window.SUPABASE_CONFIG = {
     url: 'https://你的项目.supabase.co',   // 粘贴 Project URL
     anonKey: 'eyJ你的anonKey...',          // 粘贴 anon key
   };
   ```
   > anon key 本就设计为可放前端，安全；**service_role 密钥不要写在这里、不要进前端**。

### 2. 跑一次数据库结构 + 建演示账号（**分两个文件，按顺序跑**）
1. 左侧 **SQL Editor → New query**。
2. 打开本目录的 `supabase-schema.sql`，全选复制，粘进编辑器 → **Run**。
   → 建好 4 张表、权限规则、触发器（网站核心功能可用）。
3. 再 **New query**（或清空重来），打开 `supabase-demo.sql`，全选复制，粘进编辑器 → **Run**。
   → 建好 3 个演示账号（admin / parent / 官方）和一条欢迎帖。

> 若 `supabase-demo.sql` 执行报错（不同 Supabase 版本 auth 表结构略有差异），不影响第 2 步的表：
> 改用后台 **Authentication → Add user** 手动建 3 个，再跑 demo 文件里的「修正角色」那段即可：
> | 邮箱 | 密码 | 用户名(metadata) | 角色 |
> |---|---|---|---|
> | admin@nuansing.local | 123456 | admin | admin |
> | parent@nuansing.local | 123456 | 家长演示 | parent |
> | official@nuansing.local | 909625 | 官方 | official |
> 建的时候在 "User Metadata" 里填 `{"username":"admin","nick":"管理员","role":"admin"}` 这类（官方账号 role 填 official）。

### 3.（必做）关闭注册邮件确认
后台 **Authentication → Providers → Email** → 关闭 **Confirm email**。
否则新注册用户收不到确认邮件（@nuansing.local 收不到信），无法登录。

---

## 二、本地预览 / 部署

配置好上面两步后，前端就完全不依赖本地服务器了。

- **本地预览**：用任意静态服务器打开 `index.html` 即可（例如 `npx serve` 或直接丢到任意静态托管）。
- **给别人用（点链接即用）**：把整个文件夹部署到免费静态托管：
  - CloudStudio / Vercel / Netlify / GitHub Pages 任选，上传即生成可分享网址。
  - 部署后别人打开网址，用演示账号登录，数据全部云端同步。

> 未填 Supabase 配置时，前端会自动回退到原来的本地 Node 服务（`/api`），老用法照常可用。

---

## 三、演示账号

| 用户名 | 密码 | 角色 | 权限 |
|---|---|---|---|
| admin | 123456 | 管理员 | 全部 + 删除作品 |
| parent | 123456 | 家长 | 发帖/评论/发布作品 |
| 官方 | 909625 | 官方(审核员) | 审核帖子 |

> 注意：登录时**用户名**仍是 `admin` / `parent` / `官方`，内部已自动映射到 `@nuansing.local` 邮箱，对你无感。

---

## 四、功能对照（已迁移）

- ✅ 账号注册 / 登录 / 会话保持（Supabase Auth）
- ✅ 社区发帖 + 评论（发帖进审核，命中禁用词自动拒）
- ✅ 作品广场：发布游戏/画作/故事、试玩、管理员删除（发布 +10 金币）
- ✅ 官方审核帖子、管理员删除作品（角色权限用 RLS 保证）
- ✅ 个人中心：我的帖子、金币

---

## 五、常见排查

- **登录提示 email 未确认**：没关 "Confirm email"（见步骤 3）。
- **新注册后登不进 / 没资料**：确认关闭了邮件确认；注册成功后会自动建 profiles。
- **点头像/作品 403**：RLS 权限问题，确认 `supabase-schema.sql` 整段都 Run 成功（含第 4、5 段）。
- **还是连不上**：确认 `supabase-config.js` 的两个值没写反、没带多余空格；浏览器 Ctrl+Shift+R 硬刷新。
