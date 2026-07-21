<template>
  <div class="page">
    <div class="hero">
      <h2>🔐 修改密码</h2>
      <p>修改当前管理员密码（<strong>admin</strong>）</p>
    </div>

    <van-form @submit="onSubmit">
      <van-cell-group inset>
        <van-field
          v-model="oldPassword"
          name="oldPassword"
          label="旧密码"
          placeholder="请输入当前密码"
          :type="showPwd ? 'text' : 'password'"
          :rules="[{ required: true, message: '请输入旧密码' }]"
        />
        <van-field
          v-model="newPassword"
          name="newPassword"
          label="新密码"
          placeholder="请输入新密码（≥6 位）"
          :type="showPwd ? 'text' : 'password'"
          :rules="[
            { required: true, message: '请输入新密码' },
            { validator: (v) => v && v.length >= 6, message: '新密码至少 6 位' },
          ]"
        />
        <van-field
          v-model="confirmPassword"
          name="confirmPassword"
          label="确认新密码"
          placeholder="再次输入新密码"
          :type="showPwd ? 'text' : 'password'"
          :rules="[
            { required: true, message: '请确认新密码' },
            { validator: (v) => v === newPassword, message: '两次输入不一致' },
          ]"
        />
      </van-cell-group>
      <div class="row">
        <van-button size="small" plain @click="showPwd = !showPwd">
          <van-icon :name="showPwd ? 'eye-o' : 'closed-eye'" /> {{ showPwd ? '隐藏' : '显示' }}密码
        </van-button>
      </div>
      <div class="submit">
        <van-button round block type="primary" native-type="submit" :loading="loading" loading-text="提交中...">
          确认修改
        </van-button>
      </div>
    </van-form>

    <div class="meta">
      <p>💡 改密成功后，token 保持有效，无需重新登录。</p>
      <p>📋 修改后请告知其他共同管理员，避免被锁。</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { showToast } from 'vant'
import { adminApi } from '@/api/admin'

const oldPassword = ref('')
const newPassword = ref('')
const confirmPassword = ref('')
const showPwd = ref(false)
const loading = ref(false)

async function onSubmit() {
  if (oldPassword.value === newPassword.value) {
    showToast('新密码不能与旧密码相同')
    return
  }
  loading.value = true
  try {
    await adminApi.changePassword(oldPassword.value, newPassword.value)
    showToast('密码已修改')
    oldPassword.value = ''
    newPassword.value = ''
    confirmPassword.value = ''
  } catch {
    // 错误已由拦截器提示
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.page { padding: 24px 0 40px; min-height: 100vh; background: #f7f8fa; }
.hero { text-align: center; margin-bottom: 16px; padding: 0 16px; }
.hero h2 { font-size: 20px; margin: 0 0 6px; }
.hero p { font-size: 12px; color: #969799; margin: 0; }
.row { padding: 8px 24px; text-align: right; }
.submit { padding: 12px 16px; }
.meta { padding: 12px 24px; font-size: 11px; color: #969799; line-height: 1.6; }
.meta p { margin: 4px 0; }
</style>
