<template>
  <div class="page">
    <van-empty v-if="!store.isStudentLoggedIn" description="请先登录" />
    <template v-else>
      <div class="tabs">
        <span :class="{ active: !onlyUnread }" @click="onlyUnread = false">全部</span>
        <span :class="{ active: onlyUnread }" @click="onlyUnread = true">未读</span>
      </div>
      <van-pull-refresh v-model="loading" @refresh="load">
        <div v-if="list.length === 0 && !loading" class="empty-tip">📭 暂无通知</div>
        <div
          v-for="n in list"
          :key="n.id"
          class="notif-card"
          :class="{ unread: !n.isRead }"
          @click="onClick(n)"
        >
          <div class="notif-title">
            <span>{{ n.title }}</span>
            <van-tag v-if="!n.isRead" type="danger" plain size="mini">新</van-tag>
          </div>
          <div class="notif-body">{{ n.body }}</div>
          <div class="notif-time">{{ formatTime(n.createdAt) }}</div>
        </div>
      </van-pull-refresh>
    </template>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import { showToast } from 'vant'
import { studentApi } from '@/api/student'
import { useAppStore } from '@/store'

const store = useAppStore()
const router = useRouter()
const list = ref<any[]>([])
const loading = ref(false)
const onlyUnread = ref(false)

async function load() {
  if (!store.isStudentLoggedIn) return
  loading.value = true
  try {
    const r = await studentApi.getNotifications(onlyUnread.value)
    list.value = r.data.list
  } catch {
    showToast('加载失败')
  } finally {
    loading.value = false
  }
}

async function onClick(n: any) {
  if (!n.isRead) {
    try { await studentApi.markNotificationRead(n.id) } catch { /* */ }
    n.isRead = true
  }
  if (n.relatedUrl) {
    router.push(n.relatedUrl)
  }
}

function formatTime(ts: number) {
  const d = new Date(ts)
  const now = Date.now()
  const diff = (now - ts) / 1000
  if (diff < 60) return '刚刚'
  if (diff < 3600) return `${Math.floor(diff / 60)} 分钟前`
  if (diff < 86400) return `${Math.floor(diff / 3600)} 小时前`
  if (diff < 86400 * 7) return `${Math.floor(diff / 86400)} 天前`
  return d.toLocaleString('zh-CN', { hour12: false })
}

onMounted(() => load())
watch(onlyUnread, () => load())
</script>

<style scoped>
.page { padding: 12px 12px 80px; }
.tabs {
  display: flex;
  gap: 12px;
  padding: 8px 4px 12px;
  font-size: 14px;
  color: #646566;
}
.tabs span {
  padding: 6px 12px;
  border-radius: 16px;
  cursor: pointer;
}
.tabs span.active {
  background: #1989fa;
  color: #fff;
}
.empty-tip {
  text-align: center;
  padding: 60px 0;
  color: #969799;
  font-size: 14px;
}
.notif-card {
  background: #fff;
  border-radius: 8px;
  padding: 12px 14px;
  margin-bottom: 10px;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.04);
  cursor: pointer;
  transition: transform 0.1s;
}
.notif-card:active { transform: scale(0.99); }
.notif-card.unread {
  border-left: 3px solid #1989fa;
  background: #f0f9ff;
}
.notif-title {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 15px;
  font-weight: 600;
  color: #323233;
  margin-bottom: 6px;
}
.notif-body {
  font-size: 13px;
  color: #646566;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
}
.notif-time {
  font-size: 11px;
  color: #969799;
  margin-top: 6px;
  text-align: right;
}
</style>
