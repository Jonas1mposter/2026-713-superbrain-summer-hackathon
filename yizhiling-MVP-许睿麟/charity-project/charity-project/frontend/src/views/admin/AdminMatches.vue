<template>
  <div class="page">
    <van-tabs v-model:active="tab" sticky>
      <van-tab title="待审核">
        <div v-if="loading" class="skeleton-list">
          <div v-for="i in 3" :key="i" class="skeleton-card"><div class="skel-head"><div class="skel-circle"></div><div class="skel-lines"><div class="skel-line w-60"></div><div class="skel-line w-40"></div></div></div></div>
        </div>
        <EventCardList
          v-else
          :events="filteredByStatus(['pending', 'draft'])"
          @click="openEventStatusDialog"
          @ai="onAIMatch"
        />
      </van-tab>
      <van-tab title="已通过">
        <EventCardList v-if="!loading" :events="filteredByStatus(['approved'])" @click="openEventStatusDialog" @ai="onAIMatch" />
      </van-tab>
      <van-tab title="已完成">
        <EventCardList v-if="!loading" :events="filteredByStatus(['completed'])" @click="openEventStatusDialog" @ai="onAIMatch" />
      </van-tab>
      <van-tab title="已驳回">
        <EventCardList v-if="!loading" :events="filteredByStatus(['rejected'])" @click="openEventStatusDialog" @ai="onAIMatch" />
      </van-tab>
    </van-tabs>

    <!-- 空态 -->
    <div v-if="!loading && tab === 0 && !filteredByStatus(['pending', 'draft']).length" class="empty-tip">
      <van-empty :description="`暂无待审核的活动`">
        <template #image><div style="font-size: 64px;">🤔</div></template>
        <van-button round type="primary" size="small" @click="tab = 1">查看已通过</van-button>
        <div class="empty-hint">已创建的活动默认进入「待审核」，在这里审核并生成 AI 匹配</div>
      </van-empty>
    </div>

    <!-- 全局错误态 -->
    <div v-if="!loading && errorMsg && !events.length" class="error-state">
      <van-empty :description="errorMsg">
        <template #image><div style="font-size: 64px;">😵</div></template>
        <van-button round type="primary" size="small" @click="load">重新加载</van-button>
      </van-empty>
    </div>

    <div class="fab">
      <van-button type="primary" round @click="onRegenerate" :loading="regenerating">重新生成匹配</van-button>
    </div>

    <!-- 活动状态变更弹窗 + AI 智能匹配 -->
    <van-dialog
      v-model:show="eventStatusDialog.show"
      title="编辑活动状态"
      show-cancel-button
      :show-confirm-button="false"
    >
      <div class="status-dialog">
        <p>当前状态：<van-tag :type="eventStatusTagType(eventStatusDialog.currentStatus)">{{ eventStatusLabel(eventStatusDialog.currentStatus) }}</van-tag></p>
        <div class="status-buttons">
          <van-button type="default" block :disabled="eventStatusDialog.currentStatus === 'draft'" @click="onSetEventStatus('draft')">草稿</van-button>
          <van-button type="warning" block :disabled="eventStatusDialog.currentStatus === 'pending'" style="margin-top: 8px" @click="onSetEventStatus('pending')">待审核</van-button>
          <van-button type="success" block :disabled="eventStatusDialog.currentStatus === 'approved'" style="margin-top: 8px" @click="onSetEventStatus('approved')">已通过</van-button>
          <van-button type="danger" block :disabled="eventStatusDialog.currentStatus === 'rejected'" style="margin-top: 8px" @click="onSetEventStatus('rejected')">已驳回</van-button>
          <van-button type="primary" block :disabled="eventStatusDialog.currentStatus === 'completed'" style="margin-top: 8px" @click="onSetEventStatus('completed')">已完成</van-button>
          <van-button type="primary" block plain style="margin-top: 14px" :loading="aiLoading" @click="onAIMatch(eventStatusDialog.eventId)">🤖 生成 AI 智能匹配</van-button>
        </div>
      </div>
    </van-dialog>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { showToast, showDialog } from 'vant'
import { adminApi } from '@/api/admin'
import EventCardList from './EventCardList.vue'

interface Ev {
  eventId: string
  title: string
  eventDate?: string
  location?: string
  status?: string
  createdAt?: number
  studentIds?: string[]
}

const events = ref<Ev[]>([])
const tab = ref(0)
const loading = ref(true)
const errorMsg = ref('')
const regenerating = ref(false)
const aiLoading = ref(false)

// 活动状态变更弹窗状态
const eventStatusDialog = reactive({
  show: false,
  eventId: '',
  title: '',
  currentStatus: '',
})

function eventStatusLabel(status?: string) {
  if (status === 'draft') return '草稿'
  if (status === 'pending') return '待审核'
  if (status === 'approved') return '已通过'
  if (status === 'rejected') return '已驳回'
  if (status === 'completed') return '已完成'
  return status || '已创建'
}
function eventStatusTagType(status?: string): 'primary' | 'success' | 'danger' | 'default' | 'warning' {
  if (status === 'draft') return 'warning'
  if (status === 'pending') return 'warning'
  if (status === 'approved') return 'success'
  if (status === 'rejected') return 'danger'
  if (status === 'completed') return 'primary'
  return 'default'
}

// tab 顺序：待审核 / 已通过 / 已完成 / 已驳回
function statusToTab(status?: string): number {
  if (status === 'approved') return 1
  if (status === 'completed') return 2
  if (status === 'rejected') return 3
  return 0 // pending / draft
}

function filteredByStatus(statuses: string[]) {
  return events.value.filter((e) => statuses.includes(e.status || 'pending'))
}

async function load() {
  loading.value = true
  errorMsg.value = ''
  try {
    const r = await adminApi.listEvents()
    events.value = (r.data || []).map((e: any) => ({
      eventId: e.eventId || e.event_id,
      title: e.title,
      eventDate: e.eventDate || e.event_date,
      location: e.location,
      status: e.status,
      createdAt: e.createdAt || e.created_at,
      studentIds: e.studentIds || [],
    }))
  } catch (e: any) {
    errorMsg.value = '加载失败，请稍后重试'
  } finally {
    loading.value = false
  }
}

function openEventStatusDialog(ev: Ev) {
  eventStatusDialog.eventId = ev.eventId
  eventStatusDialog.title = ev.title
  eventStatusDialog.currentStatus = ev.status || 'pending'
  eventStatusDialog.show = true
}

async function onSetEventStatus(status: string) {
  if (status === eventStatusDialog.currentStatus) {
    eventStatusDialog.show = false
    return
  }
  try {
    await adminApi.updateEvent(eventStatusDialog.eventId, { status })
    const ev = events.value.find((x) => x.eventId === eventStatusDialog.eventId)
    if (ev) ev.status = status
    showToast('活动状态已更新')
    // 状态变更完成 → 立即跳转到对应 tab（匹配进入对应页面）
    tab.value = statusToTab(status)
  } catch (e: any) {
    showToast('更新失败：' + (e?.response?.data?.message || e?.message || e))
  }
  eventStatusDialog.show = false
}

async function onAIMatch(eventId: string) {
  if (!eventId) return
  aiLoading.value = true
  try {
    const r = await adminApi.matchEvent(eventId)
    const total = r.data?.topN ?? r.data?.pairs?.length ?? 0
    showToast(`已生成 ${total} 对 AI 智能匹配`)
    await load()
  } catch (e: any) {
    showToast('AI 匹配失败：' + (e?.response?.data?.message || e?.message || e))
  } finally {
    aiLoading.value = false
  }
}

function onRegenerate() {
  showDialog({
    title: '重新生成匹配',
    message: `将清空所有当前匹配记录（含已通过/已驳回），并基于最新 AI 权重重新生成匹配。此操作不可恢复。`,
    showCancelButton: true,
    confirmButtonText: '确认重新生成',
    confirmButtonColor: '#ee0a24',
  })
    .then(async () => {
      regenerating.value = true
      try {
        const r = await adminApi.regenerate()
        showToast(`已重新生成 ${r.data.length} 条匹配`)
      } catch { /* */ }
      finally { regenerating.value = false }
    })
    .catch(() => { /* 取消 */ })
}

onMounted(load)
</script>

<style scoped>
.page { padding-bottom: 80px; min-width: 320px; }
.fab { position: fixed; bottom: 60px; left: 16px; right: 16px; z-index: 10; }

.events-list { padding: 12px 16px 0; display: flex; flex-direction: column; gap: 10px; }
.event-card {
  background: #fff; border: 1px solid #ebedf0; border-radius: 8px;
  padding: 12px 14px; cursor: pointer; transition: background 0.15s;
}
.event-card:active { background: #f7f8fa; }
.event-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 4px; }
.event-title { font-size: 14px; font-weight: 600; color: #323233; flex: 1; min-width: 0; }
.event-meta { font-size: 12px; color: #646566; display: flex; gap: 8px; flex-wrap: wrap; }
.event-actions { margin-top: 8px; display: flex; justify-content: flex-end; }

.error-state { padding: 32px 16px; }
.empty-tip { padding: 16px; }
.empty-hint { font-size: 12px; color: #969799; margin-top: 8px; }

.skeleton-list { padding: 8px 12px; }
.skeleton-card { background: #fff; border-radius: 8px; margin-bottom: 10px; padding: 12px 14px; }
.skel-head { display: flex; gap: 10px; align-items: center; }
.skel-circle { width: 36px; height: 36px; border-radius: 50%; background: linear-gradient(90deg, #f2f3f5 25%, #e8e8e8 50%, #f2f3f5 75%); background-size: 200% 100%; animation: shimmer 1.4s infinite; }
.skel-lines { flex: 1; }
.skel-line { height: 12px; border-radius: 3px; margin: 4px 0; background: linear-gradient(90deg, #f2f3f5 25%, #e8e8e8 50%, #f2f3f5 75%); background-size: 200% 100%; animation: shimmer 1.4s infinite; }
.skel-line.w-60 { width: 60%; }
.skel-line.w-40 { width: 40%; height: 10px; }
@keyframes shimmer { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }

.status-dialog { padding: 16px; }
.status-dialog p { margin: 0 0 12px; font-size: 14px; color: #323233; }
.status-buttons { display: flex; flex-direction: column; }

@media (max-width: 375px) {
  .fab { bottom: 56px; left: 12px; right: 12px; }
}
</style>
