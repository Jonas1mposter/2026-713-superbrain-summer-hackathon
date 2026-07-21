<template>
  <div class="mobile-layout">
    <van-nav-bar :title="title" fixed placeholder />
    <main class="layout-body">
      <router-view />
    </main>
    <van-tabbar route fixed placeholder>
      <van-tabbar-item to="/" icon="home-o">首页</van-tabbar-item>
      <van-tabbar-item to="/notifications" icon="comment-o" :badge="unreadCount > 0 ? unreadCount : ''">通知</van-tabbar-item>
      <van-tabbar-item to="/about" icon="info-o">关于</van-tabbar-item>
    </van-tabbar>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, onMounted, onUnmounted } from 'vue'
import { useRoute } from 'vue-router'
import { studentApi } from '@/api/student'
import { useAppStore } from '@/store'

const route = useRoute()
const store = useAppStore()
const title = computed(() => (route.name === 'about' ? '关于我们' : (route.meta.title as string) || '公益项目'))

const unreadCount = ref(0)
let pollTimer: ReturnType<typeof setInterval> | null = null

async function refreshUnread() {
  if (!store.isStudentLoggedIn) {
    unreadCount.value = 0
    return
  }
  try {
    const r = await studentApi.getNotifications(true)
    unreadCount.value = r.data.unreadCount
  } catch { /* 未登录静默 */ }
}

onMounted(() => {
  refreshUnread()
  pollTimer = setInterval(refreshUnread, 30000)  // V1.9.28：30s 轮询未读数
})
onUnmounted(() => {
  if (pollTimer) clearInterval(pollTimer)
})
</script>

<style scoped>
.mobile-layout {
  min-height: 100vh;
  background: #f7f8fa;
}
.layout-body {
  padding: 12px 0 60px;
}
</style>
