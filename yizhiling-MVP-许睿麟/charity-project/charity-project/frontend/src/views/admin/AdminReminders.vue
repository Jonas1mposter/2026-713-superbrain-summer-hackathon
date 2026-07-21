<template>
  <div class="page">
    <!-- 顶部操作条 -->
    <div class="toolbar">
      <div class="toolbar-title">提醒状态</div>
      <div class="toolbar-actions">
        <van-button size="small" type="primary" icon="refresh" :loading="loading" @click="load">刷新</van-button>
      </div>
    </div>
    <!-- 状态筛选 -->
    <van-tabs v-model:active="filter" sticky>
      <van-tab title="进行中" name="active" />
      <van-tab title="已确认" name="done" />
      <van-tab title="已升级微信" name="handoff" />
      <van-tab title="全部" name="all" />
    </van-tabs>

    <div v-if="loading" class="loading">加载中…</div>
    <van-empty v-else-if="!list.length" :description="filter === 'all' ? '暂无提醒' : '该状态暂无提醒'" />

    <div v-else class="rem-list">
      <div
        v-for="r in list"
        :key="r.id"
        class="rem-card"
        :class="`st-${r.status}`"
      >
        <div class="rm-head">
          <div class="rm-stage">
            <van-tag :type="stageTag(r.stage)" plain round size="medium">{{ stageLabel(r.stage) }}</van-tag>
            <van-tag :type="r.channel === 'wechat' ? 'warning' : 'success'" plain size="mini">
              {{ channelLabel(r.channel) }}
            </van-tag>
          </div>
          <van-tag :type="statusTag(r.status)" round>{{ statusLabel(r.status) }}</van-tag>
        </div>

        <div class="rm-scenario">{{ r.scenario }}</div>

        <div class="rm-meta">
          <span>匹配 <code>{{ r.matchId }}</code></span>
          <span v-if="r.strikeCount !== undefined">第 {{ r.strikeCount }}/{{ r.maxStrikes }} 次</span>
          <span v-if="nonrespCount[r.mentorId || '']" class="nr-badge">
            累计未响应 {{ nonrespCount[r.mentorId || ''] }} 次
          </span>
        </div>

        <div class="rm-time">
          <span v-if="r.lastSentAt">上次发送：{{ formatTime(r.lastSentAt) }}</span>
          <span v-if="r.status === 'active' && r.nextSendAt">下次：{{ formatTime(r.nextSendAt) }}</span>
          <span v-if="r.doneAt">已确认：{{ formatTime(r.doneAt) }}</span>
        </div>

        <div v-if="r.status === 'active'" class="rm-actions">
          <van-button size="small" type="primary" plain :loading="acting === r.id" @click="onConfirm(r)">确认已沟通</van-button>
          <van-button size="small" type="default" plain :loading="acting === r.id" @click="onSendNow(r)">立即重发</van-button>
          <van-button v-if="r.channel === 'feishu'" size="small" type="warning" plain :loading="acting === r.id" @click="onEscalate(r)">通知管理员</van-button>
        </div>
        <div v-else-if="r.status === 'handoff'" class="rm-note">
          ⚠️ 已通知管理员介入（附带导师微信号，请人工跟进）
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { showToast, showDialog } from 'vant'
import { adminApi, type ReminderState } from '@/api/admin'

type Stage = ReminderState['stage']
type Channel = ReminderState['channel']
type Status = ReminderState['status']

const filter = ref<'active' | 'done' | 'handoff' | 'all'>('active')
const all = ref<ReminderState[]>([])
const loading = ref(false)
const acting = ref<string>('')
// 各导师累计未响应次数（mentorId -> count），用于卡片展示
const nonrespCount = ref<Record<string, number>>({})

const list = computed(() =>
  filter.value === 'all' ? all.value : all.value.filter((r) => r.status === filter.value),
)

function stageLabel(s: Stage): string {
  return s === 'first_comm' ? '首次沟通' : s === 'no_reply' ? '未回复催办' : '季度沟通'
}
function channelLabel(c: Channel): string {
  return c === 'wechat' ? '微信' : '飞书'
}
function statusLabel(s: Status): string {
  return s === 'active' ? '进行中' : s === 'done' ? '已确认' : s === 'handoff' ? '已通知管理员' : '已失效'
}
function stageTag(s: Stage): string {
  return s === 'first_comm' ? 'primary' : s === 'no_reply' ? 'danger' : 'success'
}
function statusTag(s: Status): string {
  return s === 'active' ? 'warning' : s === 'done' ? 'success' : s === 'handoff' ? 'danger' : 'default'
}

function formatTime(ts: number): string {
  if (!ts) return ''
  const d = new Date(ts)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

async function load() {
  loading.value = true
  try {
    const r = await adminApi.listReminders()
    all.value = r.data?.reminders || []
    // 拉取各导师累计未响应次数，附到卡片
    try {
      const s = await adminApi.nonresponseSummary()
      const map: Record<string, number> = {}
      for (const row of s.data?.summary || []) map[row.mentorId] = row.count
      nonrespCount.value = map
    } catch {
      nonrespCount.value = {}
    }
  } catch (e: any) {
    showToast('加载失败：' + (e?.response?.data?.message || e?.message))
    all.value = []
  } finally {
    loading.value = false
  }
}

async function withActing(id: string, fn: () => Promise<any>, okMsg: string) {
  acting.value = id
  try {
    await fn()
    showToast(okMsg)
    await load()
  } catch (e: any) {
    showToast('操作失败：' + (e?.response?.data?.message || e?.message))
  } finally {
    acting.value = ''
  }
}

async function onConfirm(r: ReminderState) {
  try {
    await showDialog({
      title: '确认已沟通',
      message: `将标记「${stageLabel(r.stage)}」为已沟通，停止对该匹配的对应提醒。`,
      showCancelButton: true,
      confirmButtonText: '确认',
    })
  } catch {
    return
  }
  await withActing(r.id, () => adminApi.confirmReminder(r.id), '已确认')
}

function onSendNow(r: ReminderState) {
  withActing(r.id, () => adminApi.sendReminderNow(r.id), '已安排立即重发')
}

async function onEscalate(r: ReminderState) {
  try {
    await showDialog({
      title: '通知管理员',
      message: `将立即通过飞书通知管理员，并附带该导师的微信号（若已填写），请管理员人工介入跟进。`,
      showCancelButton: true,
      confirmButtonText: '确认通知',
      confirmButtonColor: '#ee0a24',
    })
  } catch {
    return
  }
  await withActing(r.id, () => adminApi.escalateReminder(r.id), '已通知管理员')
}

watch(filter, () => { /* 仅前端筛选，无需重新拉取 */ })

onMounted(load)
</script>

<style scoped>
.page { padding-bottom: 24px; }
.toolbar {
  display: flex; align-items: center; justify-content: space-between;
  padding: 12px 16px; background: #fff; border-bottom: 1px solid #ebedf0;
  position: sticky; top: 0; z-index: 10;
}
.toolbar-title { font-size: 16px; font-weight: 600; }
.toolbar-actions { display: flex; gap: 8px; }

.intro {
  margin: 12px; padding: 12px;
  background: #ecf5ff; border-radius: 10px;
  font-size: 12px; line-height: 1.6; color: #2c3e50;
  border: 1px solid #d6e7ff;
}

.rem-list { padding: 12px 12px 0; display: flex; flex-direction: column; gap: 12px; }
.rem-card {
  background: #fff; border-radius: 12px; padding: 14px;
  border-left: 4px solid #ebedf0;
  box-shadow: 0 1px 4px rgba(0,0,0,0.04);
}
.rem-card.st-done { border-left-color: #07c160; }
.rem-card.st-handoff { border-left-color: #ee0a24; background: #fff5f5; }
.rem-card.st-expired { opacity: 0.6; }

.rm-head { display: flex; align-items: center; justify-content: space-between; }
.rm-stage { display: flex; gap: 6px; align-items: center; }
.rm-scenario { font-size: 14px; font-weight: 600; color: #323233; margin-top: 8px; }
.rm-meta {
  margin-top: 8px; display: flex; gap: 12px; flex-wrap: wrap;
  font-size: 12px; color: #646566;
}
.rm-meta code { background: #f7f8fa; padding: 1px 5px; border-radius: 3px; color: #1989fa; }
.nr-badge {
  background: #fff0f0; color: #ee0a24; padding: 1px 7px; border-radius: 10px;
  border: 1px solid #ffd9d9; font-weight: 600;
}
.rm-time {
  margin-top: 6px; display: flex; gap: 12px; flex-wrap: wrap;
  font-size: 11px; color: #969799;
}
.rm-actions { margin-top: 12px; display: flex; gap: 8px; flex-wrap: wrap; }
.rm-note { margin-top: 10px; font-size: 12px; color: #ee0a24; }

.loading { padding: 40px; text-align: center; color: #969799; }
</style>
