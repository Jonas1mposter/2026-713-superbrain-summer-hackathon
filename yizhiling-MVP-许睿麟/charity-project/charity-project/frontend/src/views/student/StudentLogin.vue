<template>
  <div class="page">
    <div class="hero">
      <h2>学生反馈通道</h2>
      <p>对已匹配的导师进行匿名反馈 · 帮助提升匹配质量</p>
    </div>

    <van-form @submit="onSubmit">
      <van-cell-group inset>
        <van-field
          v-model="identifier"
          name="identifier"
          label="账号"
          placeholder="用户名 / 孤儿 ID / 手机号"
          :rules="[{ required: true, message: '请输入账号' }]"
        />
        <van-field
          v-model="password"
          name="password"
          label="密码"
          :type="showPwd ? 'text' : 'password'"
          placeholder="初始密码由管理员提供"
          :rules="[{ required: true, message: '请输入密码' }]"
        >
          <template #right-icon>
            <van-icon
              :name="showPwd ? 'eye-o' : 'closed-eye'"
              @mousedown="showPwd = true"
              @mouseup="showPwd = false"
              @mouseleave="showPwd = false"
              @touchstart.prevent="showPwd = true"
              @touchend.prevent="showPwd = false"
            />
          </template>
        </van-field>
      </van-cell-group>
      <div class="submit">
        <van-button round block type="primary" native-type="submit" :loading="loading">登录</van-button>
      </div>
    </van-form>

    <div class="hint">
      <p class="dim">首次登录后需修改密码才能使用反馈功能。</p>
      <p class="dim">账号或密码问题请联系管理员。</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { showToast } from 'vant'
import { useAppStore } from '@/store'
import { studentApi } from '@/api/student'

const store = useAppStore()
const router = useRouter()
const identifier = ref('')
const password = ref('')
const showPwd = ref(false)
const loading = ref(false)

async function onSubmit() {
  loading.value = true
  try {
    const res = await studentApi.login(identifier.value.trim(), password.value)
    store.setStudentSession(
      res.data.token,
      res.data.studentId,
      res.data.name,
      res.data.studentLoginId,
    )
    if (res.data.mustChangePassword) {
      // 首次登录：跳改密页
      router.replace('/student/change-password')
    } else {
      showToast(`欢迎，${res.data.name}`)
      router.replace('/student/home')
    }
  } catch {
    // 拦截器已提示
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.page { padding: 40px 0; min-height: 100vh; background: #f7f8fa; }
.hero { text-align: center; margin-bottom: 24px; }
.hero h2 { font-size: 22px; margin: 0 0 8px; }
.hero p { font-size: 13px; color: #969799; margin: 0; }
.submit { padding: 20px 16px; }
.hint { padding: 12px 24px; font-size: 12px; color: #969799; text-align: center; }
.hint p { margin: 4px 0; }
.hint .dim { color: #c8c9cc; }
</style>
