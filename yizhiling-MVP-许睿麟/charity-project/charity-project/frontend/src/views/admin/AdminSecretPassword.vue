<template>
  <div class="page">
    <div class="hero">
      <h2>🔐 内部凭证页</h2>
      <p>内部员工专用 · <strong style="color: #ee0a24;">每 5 分钟自动轮换</strong></p>
    </div>

    <!-- 凭证卡片（未查看时显示） -->
    <div v-if="showPasswordCard" class="password-card">
      <div class="pw-title">
        <span class="lock">🔑</span>
        <span>今日凭证</span>
        <van-tag type="warning" plain class="first-tag">仅显示 1 次</van-tag>
        <van-tag v-if="staleWarning" type="danger" plain class="stale-tag">⚠️ 已轮换</van-tag>
        <van-tag type="primary" plain class="source-tag">📡 公网 D1</van-tag>
      </div>
      <div class="pw-value">
        <code>{{ dailyPassword }}</code>
        <van-button
          type="primary"
          size="small"
          class="copy-btn"
          @click="copyPassword"
        >
          <van-icon name="description" /> 复制
        </van-button>
      </div>
      <div class="pw-tip">
        <p v-if="staleWarning" style="color: #ee0a24; font-weight: 500;">
          ⚠️ 此密码已过时（生成时间：{{ formatTime(createdAt) }}，当前已 {{ Math.floor((Date.now() - loadedAt) / 60000) }} 分钟前）。请刷新页面获取最新密码！
        </p>
        <p>⚠️ 复制后此凭证将永久隐藏，无法再次查看。</p>
        <p><strong style="color: #ee0a24;">每 5 分钟自动轮换</strong>（公网 D1，由 keepalive 强制）。</p>
        <p>📋 复制后请前往 <code>/admin/login</code> 粘贴到「强密码」框提交。</p>
        <p class="arch-note">
          🏛️ <strong>架构说明（V1.9.16）</strong>：密码来源 = 后端 D1（<strong>公网唯一权威</strong>，多人共享同一密码）。
          浏览器仅做 <strong>本地 4 分钟缓存</strong>（<code>sessionStorage</code>，关闭即清空），不覆盖 D1。
        </p>
      </div>
    </div>

    <!-- 已查看提示（永久，无任何恢复途径） -->
    <div v-else-if="passwordChecked" class="password-seen">
      <van-icon name="passed" color="#07c160" />
      <span>今日凭证已复制 · 不可再次查看</span>
      <p class="lock-tip">⚠️ 没有「再次显示」或「重置」入口。</p>
      <p class="countdown" v-if="countdown">⏰ {{ countdown }}（每 5 分钟自动）</p>
    </div>

    <!-- 加载态 -->
    <div v-else class="loading">
      <van-loading size="24" /> 正在获取今日密码...
    </div>

    <div class="meta" v-if="createdAt">
      <div>上次生成时间：{{ formatTime(createdAt) }}</div>
      <div>当前页面加载时间：{{ formatTime(loadedAt) }}</div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref, onUnmounted, computed } from 'vue'
import { showToast, showDialog, showConfirmDialog } from 'vant'
import request from '@/api/request'
import { adminApi } from '@/api/admin'

const dailyPassword = ref('')
const showPasswordCard = ref(false)
const passwordChecked = ref(false)
const loading = ref(true)
const createdAt = ref(0)
const loadedAt = ref(0)
const countdown = ref('')
let countdownTimer: ReturnType<typeof setInterval> | null = null
let refreshTimer: ReturnType<typeof setInterval> | null = null

// V1.9.11：5 分钟周期 + 4 分钟 buffer 警告
const staleWarning = computed(() => {
  if (loadedAt.value === 0 || createdAt.value === 0) return false
  if (createdAt.value > loadedAt.value) return true
  return Date.now() - loadedAt.value > 4 * 60 * 1000
})

// V1.9.16：本地缓存（仅本浏览器内，关闭即清空）—— 4 分钟内复用，避免每次都打 D1
// 公网权威仍是后端 D1：多人同时打开会看到同一密码
const LOCAL_CACHE_KEY = 'admin_daily_pw_v1916'
const LOCAL_CACHE_TTL = 4 * 60 * 1000  // 4 分钟（比 D1 5 分钟轮换稍短，留 1 分钟 buffer）

function readLocalCache(): { password: string; shown: boolean; createdAt: number; ts: number } | null {
  try {
    const raw = sessionStorage.getItem(LOCAL_CACHE_KEY)
    if (!raw) return null
    const obj = JSON.parse(raw)
    if (!obj || Date.now() - obj.ts > LOCAL_CACHE_TTL) return null
    return obj
  } catch { return null }
}

function writeLocalCache(pw: string, shown: boolean, createdAt: number) {
  try {
    sessionStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify({ password: pw, shown, createdAt, ts: Date.now() }))
  } catch { /* 容量满，忽略 */ }
}

// V1.9.16：从后端 D1（公网唯一权威）获取强密码；加本地 4 分钟缓存避免重复请求
async function loadDailyPassword() {
  loading.value = true

  // 1. 优先读本地 4 分钟缓存（秒回）
  const cached = readLocalCache()
  if (cached) {
    dailyPassword.value = cached.password
    passwordChecked.value = cached.shown
    showPasswordCard.value = !cached.shown && !!cached.password
    createdAt.value = cached.createdAt
    loadedAt.value = Date.now()
    loading.value = false
    return
  }

  // 2. 缓存未命中 / 过期 → 调后端 GET（D1 + 边缘缓存 60s 兜底）
  try {
    const r = await request.get('/v1/admin/daily-password')
    dailyPassword.value = r.data.password
    passwordChecked.value = r.data.shown
    showPasswordCard.value = !r.data.shown && !!r.data.password
    createdAt.value = r.data.createdAt
    loadedAt.value = Date.now()
    writeLocalCache(r.data.password, r.data.shown, r.data.createdAt)
  } catch {
    showPasswordCard.value = false
    passwordChecked.value = false
    showToast('网络异常，请稍后重试')
  } finally {
    loading.value = false
  }
}

async function copyPassword() {
  try {
    await navigator.clipboard.writeText(dailyPassword.value)
    showToast('已复制到剪贴板')
  } catch {
    showDialog({ title: '请手动复制', message: `今日凭证：${dailyPassword.value}` })
  }
  try {
    await showConfirmDialog({
      title: '确认已保存密码？',
      message: '点击「确定」后此凭证将永久隐藏，无法再次查看。请确保已复制或记下密码。',
      confirmButtonText: '确定',
      cancelButtonText: '我再看看',
    })
  } catch {
    return
  }
  try {
    await request.post('/v1/admin/daily-password/mark-shown')
    showPasswordCard.value = false
    passwordChecked.value = true
    dailyPassword.value = ''
  } catch {
    showToast('网络异常，密码未标记已查看，可重试')
  }
}

function formatTime(ts: number) {
  return new Date(ts).toLocaleString('zh-CN', { hour12: false })
}

function updateCountdown() {
  if (passwordChecked.value && createdAt.value) {
    const FIVE_MIN = 5 * 60 * 1000
    const rotateAt = createdAt.value + FIVE_MIN
    const remain = rotateAt - Date.now()
    if (remain <= 0) {
      countdown.value = '即将轮换...'
      loadDailyPassword()
      return
    }
    const m = Math.floor(remain / 60000)
    const s = Math.floor((remain % 60000) / 1000)
    countdown.value = `${m} 分 ${s} 秒`
  }
}

function onVisibilityChange() {
  if (!document.hidden) loadDailyPassword()
}

onMounted(() => {
  loadDailyPassword()
  countdownTimer = setInterval(updateCountdown, 5000)
  // V1.9.16：4 分钟刷新（与本地缓存 TTL 对齐，比 D1 5 分钟轮换短 1 分钟）
  refreshTimer = setInterval(loadDailyPassword, 4 * 60 * 1000)
  document.addEventListener('visibilitychange', onVisibilityChange)
})

onUnmounted(() => {
  if (countdownTimer) clearInterval(countdownTimer)
  if (refreshTimer) clearInterval(refreshTimer)
  document.removeEventListener('visibilitychange', onVisibilityChange)
})
</script>

<style scoped>
.page { padding: 24px 0 40px; min-height: 100vh; background: #f7f8fa; }
.hero { text-align: center; margin-bottom: 20px; padding: 0 16px; }
.hero h2 { font-size: 22px; margin: 0 0 8px; }
.hero p { font-size: 13px; color: #969799; margin: 0; }

.password-card {
  margin: 0 16px 16px;
  padding: 16px;
  background: linear-gradient(180deg, #e8f8ee 0%, #ffffff 100%);
  border: 1px solid #07c160;
  border-radius: 12px;
  box-shadow: 0 2px 8px rgba(7, 193, 96, 0.1);
}
.pw-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  font-weight: 600;
  color: #323233;
  margin-bottom: 10px;
}
.lock { font-size: 20px; }
.first-tag { flex-shrink: 0; }
.stale-tag { flex-shrink: 0; }
.source-tag { flex-shrink: 0; }
.pw-value {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 10px;
}
.pw-value code {
  flex: 1;
  word-break: break-all;
  padding: 12px;
  background: #fff;
  border: 1px dashed #07c160;
  border-radius: 6px;
  font-size: 18px;
  color: #07c160;
  font-family: ui-monospace, monospace;
  letter-spacing: 1px;
}
.copy-btn { flex-shrink: 0; }
.pw-tip { font-size: 12px; color: #646566; line-height: 1.5; }
.pw-tip p { margin: 2px 0; }
.pw-tip code { background: #f0f0f0; padding: 1px 4px; border-radius: 3px; }
.arch-note {
  margin-top: 8px !important;
  padding: 8px 10px;
  background: #f0f9ff;
  border-left: 3px solid #1989fa;
  border-radius: 4px;
  font-size: 11px !important;
  color: #323233 !important;
  line-height: 1.6 !important;
}

.password-seen {
  margin: 0 16px 16px;
  padding: 14px 16px;
  background: #fff;
  border-radius: 8px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  color: #323233;
  border: 1px solid #07c160;
}
.lock-tip {
  margin: 4px 0 0;
  font-size: 12px;
  color: #969799;
  text-align: center;
  line-height: 1.5;
}
.countdown {
  margin: 6px 0 0;
  font-size: 13px;
  color: #1989fa;
  text-align: center;
  font-weight: 500;
}

.loading { padding: 24px; text-align: center; color: #969799; font-size: 13px; }

.meta { padding: 8px 24px; font-size: 12px; color: #c8c9cc; text-align: center; line-height: 1.6; }

@media (max-width: 375px) {
  .pw-value { flex-direction: column; align-items: stretch; }
  .copy-btn { align-self: flex-end; }
}
</style>
