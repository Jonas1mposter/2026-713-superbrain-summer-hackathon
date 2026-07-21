<template>
  <div class="page">
    <van-nav-bar title="活动详情" left-arrow @click-left="goBack" />

    <div v-if="loading" class="loading"><van-loading size="24" /> 加载中...</div>
    <div v-else-if="!event" class="error">活动不存在</div>
    <template v-else>
      <!-- 状态卡 -->
      <div class="status-card" :class="`status-${event.status}`">
        <div class="status-label">当前状态</div>
        <div class="status-text">{{ statusLabel(event.status) }}</div>
        <div v-if="event.status === 'rejected' && event.rejectedReason" class="reject-reason">
          驳回理由：{{ event.rejectedReason }}
        </div>
      </div>

      <!-- 基础信息 -->
      <div class="section">
        <div class="section-title">📅 基础信息</div>
        <van-cell title="活动标题" :value="event.title" />
        <van-cell v-if="event.eventDate" title="活动日期" :value="event.eventDate" />
        <van-cell v-if="event.location" title="活动地点" :value="event.location" />
        <van-cell v-if="event.description" title="活动描述" :value="event.description" />
        <van-cell v-if="event.approvedBy" title="审核人" :value="event.approvedBy" />
        <van-cell v-if="event.approvedAt" title="审核时间" :value="formatTime(event.approvedAt)" />
      </div>

      <!-- 绑定的学生组（已固化，不可变） -->
      <div class="section">
        <div class="section-title">👨‍🎓 绑定学生（{{ event.studentIds?.length || 0 }} 人，创建后不可变）</div>
        <div v-if="!event.studentIds?.length" class="empty">无</div>
        <div v-else class="student-list">
          <div v-for="sid in event.studentIds" :key="sid" class="student-row">
            <span>{{ getStudentName(sid) }}</span>
            <van-tag v-if="event.status === 'pending' || event.status === 'rejected'" size="small" type="warning" plain>待分配导师</van-tag>
            <van-tag v-else-if="event.selectedMentorId" size="small" type="success" plain>
              → {{ getMentorName(event.selectedMentorId) }}
            </van-tag>
          </div>
        </div>
      </div>

      <!-- 已选的导师（approved 状态） -->
      <div v-if="event.selectedMentorId" class="section">
        <div class="section-title">🧑‍🏫 已选定的导师</div>
        <van-cell :title="getMentorName(event.selectedMentorId)" :value="`评分 ${getMentor(event.selectedMentorId)?.rating || '?'}`" />
      </div>

      <!-- 操作按钮（按状态显示） -->
      <div class="action-bar">
        <template v-if="event.status === 'pending'">
          <van-button type="success" block @click="showApprove = true">✅ 审核通过</van-button>
          <van-button type="danger" plain block style="margin-top: 8px;" @click="showReject = true">❌ 审核不通过</van-button>
        </template>
        <template v-else-if="event.status === 'rejected'">
          <van-button type="primary" block @click="showReset = true">🔄 继续修改（重置为待审核）</van-button>
          <div class="hint">已驳回后可改导师 / 日期 / 地点</div>
        </template>
        <template v-else-if="event.status === 'approved'">
          <van-button type="primary" block @click="onComplete">🏁 标为已完成</van-button>
        </template>
        <template v-else-if="event.status === 'completed'">
          <div class="completed">✅ 活动已完成</div>
        </template>
      </div>
    </template>

    <!-- 审批通过弹窗：选导师 -->
    <van-dialog v-model:show="showApprove" title="审核通过 - 选择导师" show-cancel-button @confirm="onApprove" :before-close="onBeforeApprove">
      <div style="padding: 16px;">
        <van-tabs v-model:active="approveTab" sticky>
          <van-tab title="手动选" name="manual" />
          <van-tab title="AI 推荐" name="ai" />
        </van-tabs>
        <!-- 手动选 -->
        <div v-show="approveTab === 'manual'" style="padding: 8px 0;">
          <div v-if="!event?.studentIds?.length" style="color: #969799; font-size: 12px; padding: 8px 0;">该活动未绑定学生</div>
          <div v-else>
            <div style="font-size: 12px; color: #646566; margin-bottom: 6px;">为每个学生选 1 个导师：</div>
            <div v-for="sid in event.studentIds" :key="sid" class="assign-row">
              <span class="assign-student">{{ getStudentName(sid) }}</span>
              <van-radio-group v-model="selected[sid]" direction="horizontal" class="assign-mentor">
                <van-radio v-for="m in mentors.slice(0, 8)" :key="m.id" :name="m.id">{{ m.name }}</van-radio>
              </van-radio-group>
              <van-button size="mini" type="primary" plain @click="onAISuggest(sid)">AI</van-button>
            </div>
          </div>
        </div>
        <!-- AI 推荐 -->
        <div v-show="approveTab === 'ai'" style="padding: 8px 0;">
          <div style="font-size: 12px; color: #646566; margin-bottom: 6px;">选 1 个学生，AI 推 1 个 mentor：</div>
          <van-radio-group v-model="aiStudentId" direction="vertical">
            <van-radio v-for="sid in event?.studentIds || []" :key="sid" :name="sid">{{ getStudentName(sid) }}</van-radio>
          </van-radio-group>
          <div v-if="aiSuggestion" class="ai-result">
            <div class="ai-name">推荐：{{ aiSuggestion.mentorName }}</div>
            <div class="ai-score">评分：{{ aiSuggestion.score }}</div>
            <div class="ai-reasons">
              <div v-for="(r, i) in aiSuggestion.reasons" :key="i">• {{ r }}</div>
            </div>
            <van-button size="small" type="primary" block @click="onApplyAISuggestion">应用此推荐</van-button>
          </div>
        </div>
      </div>
    </van-dialog>

    <!-- 驳回弹窗 -->
    <van-dialog v-model:show="showReject" title="审核不通过" show-cancel-button @confirm="onReject">
      <div style="padding: 16px;">
        <van-field v-model="rejectReason" label="驳回理由" type="textarea" rows="3" placeholder="请填写驳回理由（必填）" maxlength="200" show-word-limit />
      </div>
    </van-dialog>

    <!-- 继续修改弹窗（驳回后调） -->
    <van-dialog v-model:show="showReset" title="继续修改" show-cancel-button @confirm="onReset">
      <div style="padding: 16px;">
        <div style="font-size: 12px; color: #646566; margin-bottom: 8px;">驳回后只能改：日期 / 地点 / 导师。学生已固化不能改。</div>
        <van-field v-model="editForm.eventDate" label="活动日期" type="date" />
        <van-field v-model="editForm.location" label="活动地点" />
        <div v-if="event?.studentIds?.length" style="margin-top: 8px;">
          <div style="font-size: 12px; color: #646566; margin-bottom: 6px;">改每个学生的导师：</div>
          <div v-for="sid in event.studentIds" :key="sid" class="assign-row">
            <span class="assign-student">{{ getStudentName(sid) }}</span>
            <van-radio-group v-model="editSelected[sid]" direction="horizontal" class="assign-mentor">
              <van-radio v-for="m in mentors.slice(0, 8)" :key="m.id" :name="m.id">{{ m.name }}</van-radio>
            </van-radio-group>
          </div>
        </div>
      </div>
    </van-dialog>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { showToast } from 'vant'
import { adminApi } from '@/api/admin'

const route = useRoute()
const router = useRouter()
const eventId = route.params.id as string

const event = ref<any>(null)
const students = ref<any[]>([])
const mentors = ref<any[]>([])
const loading = ref(true)

const showApprove = ref(false)
const showReject = ref(false)
const showReset = ref(false)
const approveTab = ref<'manual' | 'ai'>('manual')
const rejectReason = ref('')
const selected = reactive<Record<string, string>>({})
const editForm = reactive({ eventDate: '', location: '' })
const editSelected = reactive<Record<string, string>>({})

const aiStudentId = ref('')
const aiSuggestion = ref<{ mentorId: string; mentorName: string; score: number; reasons: string[] } | null>(null)

async function load() {
  loading.value = true
  try {
    const [evR, stR, mtR] = await Promise.all([
      adminApi.getEvent(eventId),
      adminApi.listStudents(),
      adminApi.listAccounts('mentor'),
    ])
    // V1.9.44 bug fix：检查 data.code（防御 501 / 404 等）
    event.value = (evR as any)?.code === 0 ? evR.data : null
    students.value = stR.data || []
    mentors.value = mtR.data || []
    if (event.value) {
      editForm.eventDate = event.value.eventDate || ''
      editForm.location = event.value.location || ''
      if (event.value.selectedMentorId && event.value.studentIds?.length) {
        selected[event.value.studentIds[0]] = event.value.selectedMentorId
      }
    }
  } catch (e: any) {
    showToast('加载失败')
  } finally {
    loading.value = false
  }
}

function getStudentName(id: string) { return students.value.find(s => s.id === id)?.name || id }
function getMentorName(id: string) { return mentors.value.find(m => m.id === id)?.name || id }
function getMentor(id: string) { return mentors.value.find(m => m.id === id) }
function statusLabel(s: string) {
  if (s === 'pending') return '⏳ 待审核'
  if (s === 'approved') return '✅ 已通过'
  if (s === 'rejected') return '❌ 已驳回'
  if (s === 'completed') return '🏁 已完成'
  return s
}
function formatTime(ts?: number) { if (!ts) return ''; return new Date(ts).toLocaleString('zh-CN', { hour12: false }) }
function goBack() { router.push('/admin/events') }

async function onBeforeApprove(action: string): Promise<boolean> {
  if (action !== 'confirm') return true
  // 找到所有学生中第一个被分配了 mentor 的（多学生场景取第 1 个）
  const assignedEntries = Object.entries(selected).filter(([_, mid]) => !!mid)
  if (assignedEntries.length === 0) {
    showToast('请至少为 1 个学生选 1 个导师')
    return false
  }
  // 用第一个被分配的（多学生场景下，目前流程是单选审批第一个）
  const [firstSid, firstMid] = assignedEntries[0]
  try {
    const r = await adminApi.approveEvent(eventId, firstMid)
    showToast('已通过：' + r.data.title)
    showApprove.value = false
    await load()
  } catch (e: any) {
    showToast('通过失败：' + (e?.response?.data?.message || e?.message || e))
  }
  return false  // 阻止自动关闭（手动关）
}

async function onAISuggest(studentId: string) {
  try {
    const r = await adminApi.aiMentorSuggestion(eventId, studentId)
    if (r.data.suggestion) {
      selected[studentId] = r.data.suggestion.mentorId
      showToast(`AI 推荐：${r.data.suggestion.mentorName}`)
    } else {
      showToast(r.data.reason || 'AI 无推荐')
    }
  } catch (e: any) {
    showToast('AI 推失败：' + (e?.response?.data?.message || e?.message || e))
  }
}

async function onSuggestForAI() {
  if (!aiStudentId.value) { showToast('请先选学生'); return }
  try {
    const r = await adminApi.aiMentorSuggestion(eventId, aiStudentId.value)
    aiSuggestion.value = r.data.suggestion
  } catch (e: any) {
    showToast('AI 推失败')
  }
}
async function onApplyAISuggestion() {
  if (!aiSuggestion.value) return
  selected[aiStudentId.value] = aiSuggestion.value.mentorId
  approveTab.value = 'manual'
  showToast('已应用 AI 推荐')
}

watch(approveTab, (v) => { if (v === 'ai') aiSuggestion.value = null })

async function onReject() {
  if (!rejectReason.value.trim()) {
    showToast('请填写驳回理由')
    return false
  }
  try {
    await adminApi.rejectEvent(eventId, rejectReason.value.trim())
    showToast('已驳回')
    rejectReason.value = ''
    showReject.value = false
    await load()
  } catch (e: any) {
    showToast('驳回失败')
  }
  return false
}

async function onReset() {
  try {
    // 1) 先更新 eventDate / location（如果改了）
    if (editForm.eventDate !== event.value?.eventDate || editForm.location !== event.value?.location) {
      await adminApi.updateEvent(eventId, {
        eventDate: editForm.eventDate,
        location: editForm.location,
      })
    }
    // 2) 找第一个被分配了 mentor 的学生
    const assigned = Object.entries(editSelected).filter(([_, mid]) => !!mid)
    if (assigned.length > 0) {
      const [sid, mid] = assigned[0]
      // 先 PATCH 把 selectedMentorId 改了
      await adminApi.updateEvent(eventId, { selectedMentorId: mid })
    }
    // 3) 重置为 pending
    await adminApi.resetEvent(eventId)
    showToast('已重置为待审核')
    showReset.value = false
    await load()
  } catch (e: any) {
    showToast('操作失败')
  }
  return false
}

async function onComplete() {
  try {
    await adminApi.completeEvent(eventId)
    showToast('已标为已完成')
    await load()
  } catch (e: any) {
    showToast('操作失败：' + (e?.response?.data?.message || e?.message || e))
  }
}

onMounted(load)
</script>

<style scoped>
.page { padding: 0 0 100px 0; min-height: 100vh; background: #f7f8fa; }
.loading { padding: 60px; text-align: center; color: #969799; }
.error { padding: 60px; text-align: center; color: #ee0a24; }
.status-card {
  margin: 12px 16px 0; padding: 16px;
  background: #fff; border-radius: 10px;
  border-left: 4px solid #1989fa;
}
.status-card.status-pending { border-left-color: #1989fa; }
.status-card.status-approved { border-left-color: #07c160; }
.status-card.status-rejected { border-left-color: #ee0a24; }
.status-card.status-completed { border-left-color: #969799; }
.status-label { font-size: 12px; color: #969799; }
.status-text { font-size: 22px; font-weight: 700; color: #323233; margin-top: 4px; }
.reject-reason { font-size: 12px; color: #ee0a24; background: #fff7e8; padding: 6px 8px; border-radius: 4px; margin-top: 8px; }
.section { margin: 12px 16px 0; background: #fff; border-radius: 10px; overflow: hidden; }
.section-title { font-size: 14px; font-weight: 600; color: #323233; padding: 12px 16px 8px; }
.empty { padding: 12px 16px; color: #969799; font-size: 13px; }
.student-list { padding: 0 8px 8px; }
.student-row { display: flex; align-items: center; justify-content: space-between; padding: 6px 8px; border-bottom: 1px dashed #ebedf0; }
.student-row:last-child { border-bottom: none; }
.action-bar { position: fixed; left: 16px; right: 16px; bottom: 60px; background: #fff; padding: 12px; border-radius: 10px; box-shadow: 0 -2px 8px rgba(0,0,0,0.05); }
.hint { font-size: 11px; color: #969799; margin-top: 6px; text-align: center; }
.completed { padding: 16px; text-align: center; color: #07c160; font-weight: 600; font-size: 16px; }
.assign-row { display: flex; align-items: center; gap: 8px; padding: 6px 0; border-bottom: 1px dashed #f0f0f0; flex-wrap: wrap; }
.assign-row:last-child { border-bottom: none; }
.assign-student { font-size: 13px; color: #323233; min-width: 60px; }
.assign-mentor { flex: 1; min-width: 0; }
.ai-result { background: #e3f2fd; padding: 10px; border-radius: 8px; margin-top: 8px; }
.ai-name { font-size: 14px; font-weight: 600; color: #1989fa; }
.ai-score { font-size: 12px; color: #646566; margin-top: 2px; }
.ai-reasons { font-size: 12px; color: #646566; margin: 6px 0; line-height: 1.5; }
</style>
