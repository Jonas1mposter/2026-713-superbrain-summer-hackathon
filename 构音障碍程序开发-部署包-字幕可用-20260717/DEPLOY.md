# 共鸣部署包

## 字幕可用的主部署方式

将 `web/` 和 `server/` 保持当前目录关系，在一台 Node.js 18+ 服务器上执行：

```sh
cd server
npm ci --omit=dev
cp .env.example .env
# 编辑 .env，填写火山引擎 ASR 凭据和 ASR_GATEWAY_TOKEN
npm run start
```

服务启动后，访问 `http://服务器地址:8787/`。网页端的 `/api/config`、`/asr`、`/caption` 会由同一个服务提供，实时字幕和大屏同步使用同源连接。

生产环境应通过 HTTPS/WSS 反向代理暴露服务，并将 `ASR_GATEWAY_PORT` 设置为代理转发的内部端口。

## 微信小程序

使用微信开发者工具打开包根目录，填写合法的小程序 AppID 后导入。实时字幕前，编辑 `utils/asr-config.js`：

- 开发者工具使用 `devtoolsGatewayUrl`；
- 真机使用公网 `wss://.../asr`，并填写与服务端一致的 `gatewayToken`；
- 不能把火山引擎 App ID、Access Token 或 API Key 写进小程序代码。

## Cloudflare Worker

`cloudflare-gateway/` 是无本机依赖的公网 ASR/字幕网关备选部署：

```sh
cd cloudflare-gateway
npm ci
npx wrangler secret put VOLCENGINE_APP_ID
npx wrangler secret put VOLCENGINE_ACCESS_TOKEN
npx wrangler secret put ASR_GATEWAY_TOKEN
npx wrangler deploy
```

网页静态文件不能单独部署后直接获得实时字幕；若使用 Worker，请把前端与 Worker 放在同一域名，或在前端增加对应的网关地址配置。

## 安全边界

本包不包含本机 `.env`、讯飞密钥、微信私密配置、`node_modules`、虚拟环境、缓存、录音输出或开发调试截图。请只通过服务器环境变量或 Cloudflare Worker Secrets 注入凭据。
