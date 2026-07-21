# Cloudflare ByteDance Gateway Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Provide the Netlify Drop frontend with a public WebSocket gateway that securely proxies the existing ByteDance streaming ASR protocol without depending on the user's Mac.

**Architecture:** A Cloudflare Worker accepts `/asr` and `/caption` WebSocket connections. It forwards the ByteDance binary protocol to the upstream streaming ASR service, stores credentials in Worker Secrets, and exposes only a public `wss://` endpoint. Netlify Drop remains a static frontend and receives only the public gateway URL and optional non-secret gateway token.

**Tech Stack:** Cloudflare Workers, Wrangler, WebSocketPair, Web Crypto, CompressionStream/DecompressionStream, existing Netlify static frontend, ByteDance BigModel ASR.

---

### Task 1: Define the Worker protocol helpers

**Files:**
- Create: `cloudflare-gateway/src/index.js`
- Create: `cloudflare-gateway/wrangler.toml`
- Create: `cloudflare-gateway/package.json`

- [ ] **Step 1: Add protocol helpers and environment contract**

  Implement ByteDance packet framing, gzip compression/decompression, JSON parsing, request headers, and the Worker `Env` contract. Required secrets are `VOLCENGINE_APP_ID`, `VOLCENGINE_ACCESS_TOKEN`, and optional `ASR_GATEWAY_TOKEN`; `VOLCENGINE_RESOURCE_ID` defaults to `volc.bigasr.sauc.duration`.

- [ ] **Step 2: Add `/health` and `/api/config` HTTP routes**

  `/health` returns JSON `{service,status}`. `/api/config` exposes only `gatewayToken` and `liveAsrConfigured`, never ByteDance credentials.

- [ ] **Step 3: Add `/asr` WebSocket bridge**

  Use `WebSocketPair`, connect to the ByteDance WebSocket upstream with server-side headers, forward binary PCM packets, send `ready`, `partial`, `final`, `error`, and `closed` messages, and close both sides on disconnect.

- [ ] **Step 4: Add `/caption` room relay**

  Keep an in-memory room map for connected stage/control clients, authorize optional gateway token, and relay caption JSON without storing it durably.

### Task 2: Add local protocol tests

**Files:**
- Create: `cloudflare-gateway/test/worker.test.js`
- Modify: `cloudflare-gateway/package.json`

- [ ] **Step 1: Test HTTP health and config behavior**

  Assert that `/health` is public and that `/api/config` never contains `VOLCENGINE_APP_ID` or `VOLCENGINE_ACCESS_TOKEN`.

- [ ] **Step 2: Test authentication rejection**

  Assert that a configured `ASR_GATEWAY_TOKEN` rejects a wrong `/asr` start token before any upstream connection.

- [ ] **Step 3: Run the tests and confirm they fail before implementation**

  Run `npm test` in `cloudflare-gateway`; the tests must fail for missing Worker behavior before Task 1 implementation is completed.

- [ ] **Step 4: Run the tests after implementation**

  Run `npm test` and require all tests to pass before deployment.

### Task 3: Connect Netlify Drop to the public gateway

**Files:**
- Modify: `/Users/eason/Desktop/构音障碍程序开发-netlify-drop/netlify-config.js`
- Modify: `/Users/eason/Desktop/构音障碍程序开发-netlify-drop/README.md`

- [ ] **Step 1: Set the deployed Worker `gatewayUrl`**

  Set the exact `wss://` Worker URL after deployment and keep the gateway token limited to the optional relay token.

- [ ] **Step 2: Verify the static package has no `/api/config` dependency**

  Run `rg -n '/api/config|gatewayUrl'` against the Drop package and require no runtime `/api/config` fetches.

### Task 4: Deploy and verify

**Files:**
- No source files; deploy `cloudflare-gateway` with Wrangler.

- [ ] **Step 1: Authenticate Wrangler**

  Run `npx wrangler login` and complete Cloudflare account authorization in the browser.

- [ ] **Step 2: Store ByteDance credentials as Worker Secrets**

  Use `wrangler secret put` for `VOLCENGINE_APP_ID`, `VOLCENGINE_ACCESS_TOKEN`, and optional `ASR_GATEWAY_TOKEN`; never write these values into git or Netlify files.

- [ ] **Step 3: Deploy the Worker**

  Run `npx wrangler deploy` and record the resulting `workers.dev` URL.

- [ ] **Step 4: Verify public health and WebSocket behavior**

  Check `/health`, `/api/config`, WebSocket `ready`, and a real PCM sample through `/asr`. Require a non-empty ByteDance transcript before updating Netlify.

- [ ] **Step 5: Publish the Netlify Drop frontend and verify end to end**

  Update `netlify-config.js`, deploy the Drop folder, then verify the live site loads, connects to `/caption`, starts microphone capture, receives `partial`/`final`, and mirrors text in split-screen mode.
