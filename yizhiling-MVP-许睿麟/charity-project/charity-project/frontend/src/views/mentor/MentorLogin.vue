<template>
  <div class="page">
    <van-nav-bar title="导师登录" left-arrow @click-left="goBack" />
    <div class="login-card">
      <h2>🧑‍🏫 导师登录</h2>
      <p class="hint">益志领公益集团 · 导师端</p>
      <van-field v-model="identifier" label="账号" placeholder="手机号 / 登录名" />
      <van-field v-model="password" type="password" label="密码" placeholder="初始密码 yizhiling2026" />
      <van-button type="primary" block :loading="loading" @click="onLogin">登录</van-button>
      <div class="footer-hint">
        <p>💡 账号未在管理员白名单中，将无法登录</p>
        <p>登录后可在"我的"中投诉学生</p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { showToast } from 'vant'
import { mentorApi } from '@/api/mentor'
import { useAppStore } from '@/store'

const router = useRouter()
const store = useAppStore()
const identifier = ref('')
const password = ref('')
const loading = ref(false)

async function onLogin() {
  if (!identifier.value.trim() || !password.value) {
    showToast('请填写账号和密码')
    return
  }
  loading.value = true
  try {
    const r = await mentorApi.login(identifier.value.trim(), password.value)
    store.setMentorSession(r.data.token, r.data.mentorId, r.data.mentorName)
    showToast(`欢迎，${r.data.mentorName}`)
    router.replace('/mentor/my')
  } catch (e: any) {
    showToast(e?.response?.data?.message || '登录失败')
  } finally {
    loading.value = false
  }
}

function goBack() { router.replace('/') }
</script>

<style scoped>
.page { padding: 0; min-height: 100vh; background: #f7f8fa; }
.login-card {
  margin: 32px 24px; padding: 24px;
  background: #fff; border-radius: 12px;
  box-shadow: 0 4px 12px rgba(0,0,0,0.06);
}
.login-card h2 { margin: 0 0 8px; font-size: 22px; }
.hint { margin: 0 0 16px; color: #969799; font-size: 13px; }
.van-field { margin-bottom: 8px; }
.footer-hint { margin-top: 16px; padding-top: 12px; border-top: 1px dashed #ebedf0; }
.footer-hint p { margin: 4px 0; font-size: 12px; color: #969799; }
</style>
