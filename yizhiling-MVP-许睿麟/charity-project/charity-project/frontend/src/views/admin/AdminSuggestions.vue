<template>
  <div class="page">
    <div class="header-bar">
      <van-tabs v-model:active="activeTab" @change="onTabChange">
        <van-tab title="评分调整" name="rating" />
        <van-tab title="权重建议" name="weight" />
        <van-tab title="已批准" name="approved" />
        <van-tab title="已拒绝" name="rejected" />
        <van-tab title="学生反馈" name="feedback" />
      </van-tabs>
    </div>

    <!-- 操作栏（仅在评分/权重 tab 显示） -->
    <div v-if="activeTab === 'rating'" class="action-bar">
      <van-button type="primary" size="small" icon="plus" :loading="generating" @click="onGenerate">
        生成 AI 调整建议
      </van-button>
      <span class="ai-rationale">{{ rationale || '点击按钮触发 AI 分析最近反馈' }}</span>
    </div>
    <div v-else-if="activeTab === 'weight'" class="action-bar">
      <van-button type="success" size="small" icon="aim" :loading="generating" @click="onGenerateWeight">
        触发 AI 权重分析
      </van-button>
      <span class="ai-rationale">{{ rationale || '每周一自动跑一次（cron 端点）' }}</span>
    </div>

    <!-- 列表：评分/权重/已批准/已拒绝 建议 -->
    <div v-if="activeTab !== 'feedback'" class="list">
      <div v-if="loading" class="loading"><van-loading size="24" /> 加载中...</div>
      <div v-else-if="suggestions.length === 0" class="empty">
        <van-empty :description="emptyText" />
      </div>
      <div v-for="s in suggestions" :key="s.id" class="card">
        <div class="card-head">
          <div>
            <span class="mentor-name">{{ s.mentorName }}</span>
            <van-tag :type="confidenceType(s.confidence)" plain class="ml-8">{{ confidenceLabel(s.confidence) }}</van-tag>
            <van-tag v-if="s.kind === 'weight'" type="success" plain class="ml-8">权重</van-tag>
            <van-tag v-else type="primary" plain class="ml-8">评分</van-tag>
          </div>
          <span v-if="s.kind !== 'weight'" class="rating-change">
            {{ s.currentRating.toFixed(1) }} → <strong>{{ s.suggestedRating.toFixed(1) }}</strong>
            <span :class="['delta', s.suggestedRating >= s.currentRating ? 'up' : 'down']">
              {{ s.suggestedRating >= s.currentRating ? '↑' : '↓' }}
              {{ Math.abs(s.suggestedRating - s.currentRating).toFixed(1) }}
            </span>
          </span>
          <span v-else class="rating-change weight-tag">
            9 维调整
          </span>
        </div>
        <div class="rationale">💡 {{ s.rationale }}</div>

        <!-- weight 类型：展示 9 维调整明细 -->
        <div v-if="s.kind === 'weight' && s.suggestedDelta" class="weight-grid">
          <div v-for="(v, k) in s.suggestedDelta" :key="k" :class="['weight-cell', v > 0 ? 'up' : v < 0 ? 'down' : 'zero']">
            <span class="weight-key">{{ weightLabel(String(k)) }}</span>
            <span class="weight-val">{{ v > 0 ? '+' : '' }}{{ v.toFixed(2) }}</span>
          </div>
        </div>

        <div v-if="s.status !== 'pending'" class="review-info">
          <span>{{ s.reviewedBy }} · {{ formatTime(s.reviewedAt) }}</span>
          <span v-if="s.reviewerNote">· {{ s.reviewerNote }}</span>
        </div>
        <div v-if="s.status === 'pending'" class="actions">
          <van-button type="primary" size="small" @click="onApprove(s)">批准</van-button>
          <van-button type="danger" size="small" plain @click="onReject(s)">拒绝</van-button>
        </div>
      </div>
    </div>

    <!-- 列表：反馈 -->
    <div v-else class="list">
      <div v-if="loading" class="loading"><van-loading size="24" /> 加载中...</div>
      <div v-else-if="feedback.length === 0" class="empty">
        <van-empty description="暂无学生反馈" />
      </div>
      <div v-for="f in feedback" :key="f.id" class="card">
        <div class="card-head">
          <span class="mentor-name">{{ f.mentorName }}</span>
          <span class="rating-badge">{{ '★'.repeat(f.rating) }}{{ '☆'.repeat(5 - f.rating) }}</span>
        </div>
        <div v-if="f.comment" class="rationale">💬 {{ f.comment }}</div>
        <div class="meta">
          <van-tag v-if="f.isAnonymous" type="warning" plain>匿名</van-tag>
          <span v-else class="anon-label">实名 · {{ f.studentIdAtSubmit }}</span>
          <span class="time">{{ formatTime(f.createdAt) }}</span>
        </div>
      </div>
    </div>

    <!-- 拒绝弹窗 -->
    <van-dialog
      v-model:show="rejectDialogShow"
      title="拒绝该建议"
      show-cancel-button
      @confirm="confirmReject"
    >
      <div style="padding: 16px;">
        <van-field
          v-model="rejectNote"
          type="textarea"
          rows="3"
          placeholder="请填写拒绝理由（必填）"
          maxlength="200"
          show-word-limit
        />
      </div>
    </van-dialog>

    <!-- 批准弹窗 -->
    <van-dialog
      v-model:show="approveDialogShow"
      title="批准该建议"
      show-cancel-button
      @confirm="confirmApprove"
    >
      <div style="padding: 16px;">
        <p v-if="currentSuggestion?.kind !== 'weight'" style="margin: 0 0 8px; font-size: 13px; color: #646566;">
          将把 {{ currentSuggestion?.mentorName }} 的 rating 从
          <strong>{{ currentSuggestion?.currentRating.toFixed(1) }}</strong> 改为
          <strong>{{ currentSuggestion?.suggestedRating.toFixed(1) }}</strong>
        </p>
        <p v-else style="margin: 0 0 8px; font-size: 13px; color: #646566;">
          将把 {{ currentSuggestion?.mentorName }} 的 9 维 weight 按建议合并到
          <strong>match_config.customWeights</strong>
        </p>
        <van-field
          v-model="approveNote"
          type="textarea"
          rows="2"
          placeholder="备注（选填）"
          maxlength="200"
        />
      </div>
    </van-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { showToast, showDialog } from 'vant'
import request from '@/api/request'
import { adminApi, type AdminSuggestion, type AdminFeedback } from '@/api/admin'

const activeTab = ref<'rating' | 'weight' | 'approved' | 'rejected' | 'feedback'>('rating')
const suggestions = ref<AdminSuggestion[]>([])
const feedback = ref<AdminFeedback[]>([])
const loading = ref(false)
const generating = ref(false)
const rationale = ref('')

const rejectDialogShow = ref(false)
const approveDialogShow = ref(false)
const currentSuggestion = ref<AdminSuggestion | null>(null)
const rejectNote = ref('')
const approveNote = ref('')

// 9 维 weight 标签映射
const WEIGHT_LABELS: Record<string, string> = {
  industry: '行业', need: '需求', service: '服务', personality: '性格',
  rating: '评分', capacity: '容量', region: '地域', time: '时段', qualification: '资质',
}
function weightLabel(k: string) { return WEIGHT_LABELS[k] || k }

async function loadSuggestions() {
  loading.value = true
  try {
    const t = activeTab.value
    if (t === 'feedback') {
      const r = await adminApi.listFeedback()
      feedback.value = r.data
    } else {
      const kind = t === 'rating' ? 'rating' : t === 'weight' ? 'weight' : undefined
      const status = t === 'approved' ? 'approved' : t === 'rejected' ? 'rejected' : 'pending'
      const r = await adminApi.listSuggestions(status, kind)
      suggestions.value = r.data
    }
  } catch {
    if (activeTab.value === 'feedback') feedback.value = []
    else suggestions.value = []
  } finally {
    loading.value = false
  }
}

// 兼容旧 loadFeedback 逻辑
async function loadFeedback() {
  loading.value = true
  try {
    const r = await adminApi.listFeedback()
    feedback.value = r.data
  } catch {
    feedback.value = []
  } finally {
    loading.value = false
  }
}

const emptyText = computed(() => {
  const t = activeTab.value
  if (t === 'rating') return '暂无待审核评分建议（点上方按钮生成）'
  if (t === 'weight') return '暂无待审核权重建议（点上方按钮触发）'
  if (t === 'approved') return '暂无已批准记录'
  if (t === 'rejected') return '暂无已拒绝记录'
  return '暂无记录'
})

function onTabChange(name: string | number) {
  const t = String(name) as any
  activeTab.value = t
  loadSuggestions()
}

async function onGenerate() {
  generating.value = true
  try {
    const r = await adminApi.generateSuggestions()
    rationale.value = r.data.rationale
    showToast(`AI 生成 ${r.data.count} 条评分建议`)
    if (activeTab.value === 'rating') await loadSuggestions()
  } catch (e: any) {
    const msg = e?.response?.data?.message || '生成失败'
    showDialog({ title: '生成失败', message: msg })
  } finally {
    generating.value = false
  }
}

async function onGenerateWeight() {
  generating.value = true
  try {
    const r = await request.post('/v1/admin/lark/cron/weekly-weight-analysis', {}) as any
    if (r?.data?.skipped) {
      showDialog({ title: '跳过', message: r.data.reason || '反馈数不足' })
    } else {
      rationale.value = r?.data?.rationale || ''
      showToast(`AI 生成 ${r?.data?.saved ?? 0} 条权重建议`)
    }
    if (activeTab.value === 'weight') await loadSuggestions()
  } catch (e: any) {
    const msg = e?.response?.data?.message || '生成失败'
    showDialog({ title: '生成失败', message: msg })
  } finally {
    generating.value = false
  }
}

function onApprove(s: AdminSuggestion) {
  currentSuggestion.value = s
  approveNote.value = ''
  approveDialogShow.value = true
}

async function confirmApprove() {
  if (!currentSuggestion.value) return
  try {
    await adminApi.approveSuggestion(currentSuggestion.value.id, approveNote.value)
    showToast('已批准，rating 已更新')
    await loadSuggestions()
  } catch {
    // 拦截器已提示
  }
}

function onReject(s: AdminSuggestion) {
  currentSuggestion.value = s
  rejectNote.value = ''
  rejectDialogShow.value = true
}

async function confirmReject() {
  if (!currentSuggestion.value) return
  if (!rejectNote.value.trim()) {
    showToast('请填写拒绝理由')
    return Promise.reject(false)
  }
  try {
    await adminApi.rejectSuggestion(currentSuggestion.value.id, rejectNote.value.trim())
    showToast('已拒绝')
    await loadSuggestions()
  } catch {
    return Promise.reject(false)
  }
}

function confidenceType(c: string) {
  if (c === 'high') return 'success'
  if (c === 'medium') return 'primary'
  return 'default'
}
function confidenceLabel(c: string) {
  if (c === 'high') return '高置信'
  if (c === 'medium') return '中置信'
  return '低置信'
}
function formatTime(ts?: number) {
  if (!ts) return ''
  return new Date(ts).toLocaleString('zh-CN', { hour12: false })
}

onMounted(loadSuggestions)
</script>

<style scoped>
.page { padding: 0; min-height: 100vh; background: #f7f8fa; }
.header-bar { background: #fff; }
.action-bar {
  display: flex; align-items: center; gap: 12px; padding: 12px 16px;
  background: #fff; border-bottom: 1px solid #ebedf0;
}
.action-bar .ai-rationale { font-size: 12px; color: #969799; flex: 1; }
.list { padding: 12px 16px; display: flex; flex-direction: column; gap: 12px; }
.loading, .empty { padding: 40px 16px; text-align: center; color: #969799; }
.card { background: #fff; border-radius: 12px; padding: 14px; }
.card-head {
  display: flex; align-items: center; justify-content: space-between;
  margin-bottom: 8px;
}
.mentor-name { font-size: 16px; font-weight: 600; }
.ml-8 { margin-left: 8px; }
.rating-change { font-size: 14px; color: #323233; }
.rating-change strong { color: #1989fa; font-size: 16px; }
.rating-change .delta { font-size: 12px; margin-left: 4px; }
.rating-change .delta.up { color: #f56c6c; }
.rating-change .delta.down { color: #67c23a; }
.rationale { font-size: 13px; color: #646566; line-height: 1.5; margin: 6px 0; }
.review-info { font-size: 12px; color: #969799; margin-top: 6px; padding-top: 6px; border-top: 1px dashed #ebedf0; }
.actions { display: flex; gap: 8px; margin-top: 10px; }
.rating-badge { color: #ff976a; font-size: 16px; letter-spacing: 2px; }
.meta { display: flex; align-items: center; gap: 8px; margin-top: 6px; }
.anon-label { font-size: 12px; color: #646566; }
.time { font-size: 12px; color: #c8c9cc; margin-left: auto; }
.weight-tag { font-size: 12px; color: #67c23a; font-weight: 600; }
.weight-grid {
  display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px;
  margin: 10px 0; padding: 8px; background: #f7f8fa; border-radius: 8px;
}
.weight-cell {
  display: flex; flex-direction: column; align-items: center;
  padding: 6px 4px; background: #fff; border-radius: 6px; min-width: 0;
}
.weight-cell .weight-key { font-size: 11px; color: #969799; margin-bottom: 2px; }
.weight-cell .weight-val { font-size: 13px; font-weight: 600; }
.weight-cell.up .weight-val { color: #f56c6c; }
.weight-cell.down .weight-val { color: #67c23a; }
.weight-cell.zero .weight-val { color: #c8c9cc; }
</style>
