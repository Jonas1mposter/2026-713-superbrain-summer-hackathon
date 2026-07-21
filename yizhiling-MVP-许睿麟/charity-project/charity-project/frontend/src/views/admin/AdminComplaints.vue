<template>
  <div class="page">
    <div class="header-bar">
      <h2>📞 投诉管理</h2>
      <van-button size="small" type="primary" @click="autoBanCheck" :loading="autoBanLoading">
        🔁 自动封号检查
      </van-button>
    </div>

    <div class="filter-bar">
      <span class="filter-label">状态：</span>
      <van-dropdown-menu active-color="#1989fa">
        <van-dropdown-item v-model="statusFilter" :options="statusOptions" @change="load" />
      </van-dropdown-menu>
      <span class="filter-label">严重：</span>
      <van-dropdown-menu active-color="#1989fa">
        <van-dropdown-item v-model="severityFilter" :options="severityOptions" @change="load" />
      </van-dropdown-menu>
    </div>

    <div v-if="loading" class="loading"><van-loading size="24" /> 加载中...</div>
    <van-empty v-else-if="!complaints.length" description="暂无投诉" />
    <div v-else class="complaint-list">
      <div v-for="c in complaints" :key="c.id" class="complaint-card">
        <div class="complaint-head">
          <span class="complaint-title">
            {{ c.complainantRole === 'student' ? '👤 学生' : '🧑‍🏫 导师' }}
            <span class="dim">投诉</span>
            {{ c.targetRole === 'mentor' ? '🧑‍🏫 导师' : '👤 学生' }}
          </span>
          <van-tag :type="severityType(c.severity)" plain size="medium">
            {{ severityLabel(c.severity) }}
          </van-tag>
          <van-tag v-if="c.reasonType && c.reasonType !== 'other'" class="rt-tag" size="medium">
            {{ reasonTypeLabel(c.reasonType) }}
          </van-tag>
        </div>
        <div class="complaint-meta">
          <span>投诉人: {{ c.complainantId }}</span>
          <span>被投诉: {{ c.targetId }}</span>
          <span>时间: {{ formatTime(c.createdAt) }}</span>
        </div>
        <div class="complaint-reason">📝 {{ c.reason }}</div>
        <div v-if="c.aiSuggestion" class="ai-suggestion">🤖 AI 研判：{{ c.aiSuggestion }}</div>
        <div v-if="c.status !== 'pending'" class="resolution">
          ✅ {{ c.status === 'banned' ? '已封号' : '已驳回' }} by {{ c.resolvedBy }} · {{ c.resolutionNote }}
        </div>
        <div v-if="c.status === 'pending'" class="action-row">
          <van-button size="small" type="danger" @click="onBan(c)">🚫 封号</van-button>
          <van-button size="small" type="primary" plain @click="onAiJudge(c)">🤖 重新研判</van-button>
          <van-button size="small" type="default" plain @click="onDismiss(c)">驳回</van-button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { showDialog, showToast } from 'vant'
import { adminApi } from '@/api/admin'

const complaints = ref<any[]>([])
const loading = ref(true)
const statusFilter = ref('pending')
const severityFilter = ref('')
const autoBanLoading = ref(false)

const statusOptions = [
  { text: '全部', value: '' },
  { text: '待处理', value: 'pending' },
  { text: '已封号', value: 'banned' },
  { text: '已驳回', value: 'dismissed' },
]
const severityOptions = [
  { text: '全部', value: '' },
  { text: '🚨 严重 (critical)', value: 'critical' },
  { text: '⚠️ 高 (high)', value: 'high' },
  { text: '🟡 中 (medium)', value: 'medium' },
  { text: '🟢 低 (low)', value: 'low' },
  { text: '⏳ 待研判 (pending)', value: 'pending' },
]

async function load() {
  loading.value = true
  try {
    const r = await adminApi.listComplaints(statusFilter.value || undefined, severityFilter.value || undefined)
    complaints.value = r.data || []
  } catch { complaints.value = [] }
  finally { loading.value = false }
}

async function onBan(c: any) {
  try {
    await showDialog({
      title: '⚠️ 确认封号',
      message: `将永久删除 "${c.targetId}" 的白名单账号。此操作不可恢复！`,
      showCancelButton: true,
      confirmButtonText: '确认封号',
      confirmButtonColor: '#ee0a24',
    })
  } catch { return }
  try {
    const r = await adminApi.banComplaint(c.id, '管理员手动封号')
    showToast(r.data.banned ? '已封号' : '封号失败（账号不存在）')
    load()
  } catch (e: any) {
    showToast('操作失败')
  }
}

async function onDismiss(c: any) {
  try {
    const r = await adminApi.dismissComplaint(c.id, '误报')
    showToast('已驳回')
    load()
  } catch { showToast('操作失败') }
}

async function onAiJudge(c: any) {
  try {
    const r = await adminApi.aiJudgeComplaint(c.id)
    showToast(`重新研判：${r.data.severity}`)
    load()
  } catch (e: any) {
    showToast('AI 研判失败：' + (e?.response?.data?.message || e?.message))
  }
}

async function autoBanCheck() {
  autoBanLoading.value = true
  try {
    const r = await adminApi.autoBanCheck()
    const n = r.data?.autoBanned?.length || 0
    showToast(n > 0 ? `已自动封号 ${n} 个账号` : '没有达到封号阈值的账号')
    load()
  } catch (e: any) {
    showToast('检查失败')
  } finally {
    autoBanLoading.value = false
  }
}

function severityType(s: string): 'danger' | 'warning' | 'success' | 'primary' | 'default' {
  if (s === 'critical') return 'danger'
  if (s === 'high') return 'warning'
  if (s === 'medium') return 'primary'
  if (s === 'low') return 'success'
  return 'default'
}
function severityLabel(s: string) {
  if (s === 'critical') return '🚨 严重'
  if (s === 'high') return '⚠️ 高'
  if (s === 'medium') return '🟡 中'
  if (s === 'low') return '🟢 低'
  if (s === 'pending') return '⏳ 待研判'
  return s
}
// V2/Alpha1.6.3：举报原因分类文案
function reasonTypeLabel(t: string): string {
  return t === 'illegal' ? '违法犯罪' : t === 'absence' ? '无故旷课' : t === 'attitude' ? '态度不好' : '其他'
}
function formatTime(ts?: number) { if (!ts) return ''; return new Date(ts).toLocaleString('zh-CN', { hour12: false }) }

onMounted(load)
</script>

<style scoped>
.page { padding: 0 0 100px 0; min-height: 100vh; background: #f7f8fa; }
.header-bar {
  display: flex; align-items: center; justify-content: space-between;
  padding: 16px; background: #fff; border-bottom: 1px solid #ebedf0;
  position: sticky; top: 0; z-index: 10;
}
.header-bar h2 { margin: 0; font-size: 18px; }
.filter-bar {
  display: flex; align-items: center; gap: 8px;
  padding: 8px 12px; background: #fff; border-bottom: 1px solid #ebedf0;
}
.filter-label { font-size: 13px; color: #646566; }
.loading { padding: 40px; text-align: center; color: #969799; }
.complaint-list { padding: 12px 16px; display: flex; flex-direction: column; gap: 12px; }
.complaint-card { background: #fff; border-radius: 10px; padding: 14px; border: 1px solid #ebedf0; }
.complaint-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; }
.complaint-title { font-size: 14px; color: #323233; font-weight: 500; }
.complaint-title .dim { color: #969799; font-weight: normal; margin: 0 4px; }
.rt-tag { background: #ffecec; color: #ee0a24; border: none; margin-left: 6px; }
.complaint-meta { display: flex; flex-direction: column; gap: 2px; font-size: 12px; color: #646566; margin-bottom: 8px; }
.complaint-reason { background: #f7f8fa; padding: 8px 10px; border-radius: 6px; font-size: 13px; color: #323233; line-height: 1.5; }
.ai-suggestion { margin-top: 8px; background: #e3f2fd; padding: 6px 10px; border-radius: 6px; font-size: 12px; color: #1989fa; }
.resolution { margin-top: 8px; background: #f0f9eb; padding: 6px 10px; border-radius: 6px; font-size: 12px; color: #07c160; }
.action-row { display: flex; gap: 6px; margin-top: 10px; }
.action-row .van-button { flex: 1; }
</style>
