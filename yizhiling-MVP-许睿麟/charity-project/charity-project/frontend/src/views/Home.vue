<template>
  <div class="page">
    <van-empty description="公益项目 · 建设中" />
    <p class="tip">主题确定后，这里将展示公益内容。</p>
    <van-button type="primary" block round @click="checkBackend">
      测试后端连接
    </van-button>
  </div>
</template>

<script setup lang="ts">
import { showToast } from 'vant'
import request from '@/api/request'

async function checkBackend() {
  try {
    const res = await request.get('/health')
    showToast(`后端正常：${JSON.stringify(res)}`)
  } catch {
    // 错误已由拦截器提示
  }
}
</script>

<style scoped>
.page {
  padding: 24px 16px;
  text-align: center;
}
.tip {
  color: #969799;
  font-size: 13px;
  margin: 8px 0 20px;
}
</style>
