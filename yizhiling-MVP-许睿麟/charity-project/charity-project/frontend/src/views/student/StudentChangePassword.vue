<template>
  <div class="page">
    <div class="hero">
      <h2>修改密码</h2>
      <p>首次登录必须修改密码后才能使用</p>
    </div>
    <van-form @submit="onSubmit">
      <van-cell-group inset>
        <van-field
          v-model="newPassword"
          name="newPassword"
          label="新密码"
          type="password"
          placeholder="至少 8 位"
          :rules="[
            { required: true, message: '请输入新密码' },
            { validator: (v: string) => v.length >= 8, message: '至少 8 位' },
          ]"
        />
        <van-field
          v-model="confirmPassword"
          name="confirmPassword"
          label="确认密码"
          type="password"
          placeholder="再次输入"
          :rules="[
            { required: true, message: '请确认密码' },
            { validator: (v: string) => v === newPassword, message: '两次密码不一致' },
          ]"
        />
      </van-cell-group>
      <div class="submit">
        <van-button round block type="primary" native-type="submit" :loading="loading">确认修改</van-button>
      </div>
    </van-form>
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
const newPassword = ref('')
const confirmPassword = ref('')
const loading = ref(false)

async function onSubmit() {
  loading.value = true
  try {
    const r = await studentApi.changePassword(newPassword.value)
    store.updateStudentToken(r.data.token)
    showToast('密码已修改，欢迎使用')
    router.replace('/student/home')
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
</style>
