<template>
  <router-view />
</template>

<script setup lang="ts">
import { onMounted, onBeforeUnmount } from 'vue'

// 强制刷新标记：每个构建都不同
const BUILD_TAG = 'v' + Date.now().toString(36)
console.log('[build]', BUILD_TAG)

// Keep-alive：每 10s ping /api/v1/admin/ping，让 Cloudflare Pages Functions + D1 都保持温热。
// 解决"冷启动慢"问题（实测偶发 11-15s 慢响应 → 改善为 < 2s）。
// 该接口做轻量 D1 读（checkLoginLocked），无任何校验，前端任意页面都可调用。
// 用 fetch（不走 axios 拦截器，避免无谓错误提示）。
let keepAliveTimer: number | undefined
onMounted(() => {
  const ping = () => {
    fetch('/api/v1/admin/ping').catch(() => {})
  }
  ping() // 立即触发一次，让用户输入密码前函数已热
  keepAliveTimer = window.setInterval(ping, 10000)
})
onBeforeUnmount(() => {
  if (keepAliveTimer !== undefined) window.clearInterval(keepAliveTimer)
})
</script>
