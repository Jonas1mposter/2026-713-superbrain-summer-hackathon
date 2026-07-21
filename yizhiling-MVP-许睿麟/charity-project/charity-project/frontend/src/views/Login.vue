<template>
  <div class="page">
    <div class="hero">
      <h2>益志领公益集团项目</h2>
      <p>输入账号登录，系统将为你智能匹配导师</p>
    </div>

    <van-form @submit="onSubmit">
      <van-cell-group inset>
        <van-field
          v-model="identifier"
          name="identifier"
          label="账号"
          placeholder="手机号 / 用户名 / 孤儿ID"
          :rules="[{ required: true, message: '请输入账号' }]"
        />
        <van-field
          v-model="password"
          name="password"
          label="密码"
          placeholder="请输入密码"
          :type="showPwd ? 'text' : 'password'"
          :rules="[{ required: true, message: '请输入密码' }]"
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
      <van-button
        round
        block
        type="primary"
        native-type="submit"
        :loading="loading"
        loading-text="登录中..."
      >登录</van-button>
    </div>

    <!-- Alpha 1.6.2：管理员入口（强化可见性，mobile 也要一眼能找到）
         —— 上移到登录按钮正下方，加粗加描边，admin 不再被卡片底部遮挡 -->
    <div class="admin-entry">
      <van-button
        type="primary"
        size="normal"
        icon="manager-o"
        @click="goAdmin"
        class="admin-btn"
        round
        block
      >
        🔐 管理员入口
      </van-button>
    </div>
  </van-form>

  <div class="hint">
    <van-divider>说明</van-divider>
    <p>本系统采用<strong>白名单机制</strong>。若账号未在管理员白名单中，将无法登录。</p>
  </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { showToast } from 'vant'
import { useAppStore } from '@/store'
import { authApi } from '@/api/auth'

const store = useAppStore()
const router = useRouter()

const identifier = ref('')
const password = ref('')
const loading = ref(false)
const showPwd = ref(false)

// V1.9.14：跳转到管理员登录页（强密码入口）
function goAdmin() {
  router.push('/admin/login')
}

async function onSubmit() {
  loading.value = true
  try {
    const res = await authApi.login(identifier.value, password.value)
    const d = res.data
    if (d.type === 'student') {
      store.setStudentSession(d.token, d.studentId!, d.name, d.studentLoginId!)
      showToast(`欢迎，${d.name}`)
      router.replace('/match')
    } else if (d.type === 'mentor') {
      store.setMentorSession(d.token, d.mentorId!, d.mentorName!)
      showToast(`欢迎，${d.name}`)
      router.replace('/mentor/my')
    }
  } catch {
    // 错误已由拦截器提示
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.page {
  padding: 40px 0;
  min-height: 100vh;
  background: #f7f8fa;
}
.hero {
  text-align: center;
  margin-bottom: 24px;
}
.hero h2 {
  font-size: 22px;
  margin: 0 0 8px;
}
.hero p {
  font-size: 13px;
  color: #969799;
  margin: 0;
}
.submit {
  padding: 20px 16px;
}
.hint {
  padding: 12px 24px;
  font-size: 12px;
  color: #969799;
}
.hint p {
  margin: 4px 0;
}
.hint code {
  background: #f0f0f0;
  padding: 1px 5px;
  border-radius: 3px;
  font-size: 12px;
}

/* V1.9.14：管理员入口（低调放底部，admin 易找、外人忽略） */
.admin-entry {
  padding: 0 16px 16px;
  text-align: center;
}
.admin-btn {
  min-width: 140px;
}
/* Alpha 1.6.2：强化 admin 入口视觉，让 mobile 用户一眼能找到（之前是 small plain 容易被忽略） */
.admin-btn.van-button--normal {
  font-weight: 600;
  letter-spacing: 0.5px;
  box-shadow: 0 2px 8px rgba(25, 137, 250, 0.25);
}
</style>
