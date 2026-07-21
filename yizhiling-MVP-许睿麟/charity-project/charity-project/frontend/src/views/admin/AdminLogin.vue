<template>
  <div class="page">
    <div class="hero">
      <h2>{{ store.isAdminLoggedIn ? '🔐 重新验证密码' : '管理员登录' }}</h2>
      <p>{{ store.isAdminLoggedIn ? '会话已建立 · 请再次输入密码以进入后台' : '益志领公益集团 · 后台管理系统' }}</p>
    </div>

    <van-form @submit="onSubmit">
      <van-cell-group inset>
        <van-field
          v-model="username"
          name="username"
          label="账号"
          placeholder="admin"
          :rules="[{ required: true, message: '请输入账号' }]"
        />
        <van-field
          v-model="password"
          name="password"
          label="密码"
          placeholder="请输入密码"
          :type="showPwd ? 'text' : 'password'"
          :rules="[{ required: true, message: '请输入密码' }]"
          autocomplete="current-password"
        >
          <template #right-icon>
            <van-icon
              :name="showPwd ? 'eye-o' : 'closed-eye'"
              @click="showPwd = !showPwd"
              style="cursor: pointer; font-size: 18px;"
            />
          </template>
        </van-field>
      </van-cell-group>
      <div class="submit">
        <van-button round block type="primary" native-type="submit" :loading="loading" loading-text="验证中...">
          {{ store.isAdminLoggedIn ? '验证并进入' : '登录' }}
        </van-button>
      </div>
    </van-form>

    <div class="meta">
      <p v-if="store.isAdminLoggedIn">
        🛡️ <strong>安全策略：</strong>每次进入后台都需要重新验证密码，防止 token 泄露后被直接利用。
      </p>
      <p v-else>💡 默认账号：<code>admin</code></p>
      <p v-if="!store.isAdminLoggedIn">🔐 首次登录后请在底部「改密」tab 修改密码。</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { showToast } from 'vant'
import { useAppStore } from '@/store'
import { adminApi } from '@/api/admin'

const store = useAppStore()
const router = useRouter()

const username = ref('admin')
const password = ref('')
const showPwd = ref(false)
const loading = ref(false)

async function onSubmit() {
  if (loading.value) return
  loading.value = true
  try {
    const res = await adminApi.loginWithDailyPassword(username.value.trim(), password.value.trim())
    store.setAdminSession(res.data.token, res.data.username)
    showToast(store.isAdminLoggedIn ? '验证通过' : '登录成功')
    router.replace('/admin/matches')
  } catch (e: any) {
    console.error('[admin login failed]', e?.response?.status, e?.response?.data)
    // V1.9.19：失败后强制清空密码（防浏览器记住）
    password.value = ''
  } finally {
    loading.value = false
  }
}

// V1.9.19 / Alpha1.4：去掉"已登录自动跳走"逻辑 —— 每次进入后台都必须重新输密码
// 防止 token 泄露后被直接利用（弱密码场景下的关键防线）
</script>

<style scoped>
.page { padding: 40px 0; min-height: 100vh; background: #f7f8fa; }
.hero { text-align: center; margin-bottom: 24px; }
.hero h2 { font-size: 22px; margin: 0 0 8px; }
.hero p { font-size: 13px; color: #969799; margin: 0; }
.submit { padding: 20px 16px; }
.meta {
  padding: 8px 24px;
  text-align: center;
  font-size: 11px;
  color: #c8c9cc;
  line-height: 1.6;
}
.meta p { margin: 4px 0; }
.meta code { background: #f0f0f0; padding: 1px 5px; border-radius: 3px; font-size: 12px; }
</style>
