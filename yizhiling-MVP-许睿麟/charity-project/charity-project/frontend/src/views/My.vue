<template>
  <div class="page">
    <!-- V1.9.8 激励：积分卡 -->
    <div v-if="stats" class="points-card">
      <div class="points-header">
        <div class="level-badge">{{ stats.points.level }}</div>
        <div class="points-num">
          <span class="big">{{ stats.points.points }}</span>
          <span class="unit">积分</span>
        </div>
      </div>
      <div class="points-bar">
        <div class="bar-bg">
          <div class="bar-fill" :style="{ width: nextLevelPct + '%' }"></div>
        </div>
        <div class="bar-text">{{ nextLevelText }}</div>
      </div>
    </div>

    <van-cell-group inset title="我的信息" v-if="store.studentId">
      <van-cell :title="store.studentName || ''" :label="store.studentLoginId || store.studentId || ''">
        <template #icon><span class="avatar">👤</span></template>
        <template #value>
          <van-tag type="primary">学生</van-tag>
        </template>
      </van-cell>
    </van-cell-group>

    <van-cell-group inset title="我之前的匹配" class="mt">
      <div v-if="matchesLoading" class="loading">加载中...</div>
      <van-empty v-else-if="!matches.length" description="暂无匹配记录" />
      <template v-else>
        <van-cell
          v-for="m in matches"
          :key="m.id"
          :title="`${m.mentorName || m.mentorId}`"
          :label="`评分 ${m.score} · 排名 ${m.rank}`"
          :value="statusLabel(m.status)"
          :value-class="statusClass(m.status)"
        >
          <template #icon><span class="match-icon">{{ statusEmoji(m.status) }}</span></template>
          <template #right-icon>
            <van-button size="mini" type="danger" plain @click.stop="showComplain(m)">投诉</van-button>
          </template>
        </van-cell>
      </template>
    </van-cell-group>

    <!-- V1.9.45：我的投诉 -->
    <van-cell-group inset title="我的投诉" class="mt">
      <div v-if="myComplaintsLoading" class="loading">加载中...</div>
      <van-empty v-else-if="!myComplaints.length" description="暂无投诉记录" />
      <template v-else>
        <van-cell
          v-for="c in myComplaints"
          :key="c.id"
          :title="`投诉 ${c.targetRole === 'mentor' ? '导师' : '学生'} ${c.targetId}`"
          :label="`${severityLabel(c.severity)} · ${c.status === 'banned' ? '已封号' : c.status === 'dismissed' ? '已驳回' : '待处理'}`"
          :value="formatTime(c.createdAt)"
        >
          <template #icon><span class="match-icon">{{ severityEmoji(c.severity) }}</span></template>
        </van-cell>
      </template>
    </van-cell-group>

    <van-cell-group inset title="操作" class="mt">
      <van-cell title="辅导收获存储台" icon="bookmark-o" is-link to="/student/tutoring">
        <template #value><van-tag type="success" plain size="mini">沉淀资产</van-tag></template>
      </van-cell>
      <van-cell title="新手导览" icon="guide-o" is-link @click="showOnb = true">
        <template #value><van-tag type="primary" plain size="mini">6 步</van-tag></template>
      </van-cell>
      <van-cell title="修改密码" icon="lock" is-link to="/student/change-password" />
      <van-cell title="退出登录" icon="close" is-link @click="onLogout" />
    </van-cell-group>

    <van-empty v-if="!store.studentId" description="请先登录" />

    <!-- V1.9.45：投诉 mentor 弹窗 -->
    <van-dialog
      v-model:show="complainShow"
      :title="`投诉 ${complainTarget?.name || ''}`"
      show-cancel-button
      @confirm="onComplain"
    >
      <div style="padding: 16px;">
        <p style="margin: 0 0 8px; font-size: 13px; color: #646566;">
          严重事件（违法犯罪/暴力/性骚扰等）将立即通知管理员提起诉讼。
        </p>
        <div class="complain-reason-type">
          <div class="crt-label">举报分类 <span style="color:#ee0a24">*</span></div>
          <van-radio-group v-model="complainReasonType" direction="horizontal">
            <van-radio name="other" shape="square">其他</van-radio>
            <van-radio name="illegal" shape="square">违法犯罪</van-radio>
            <van-radio name="absence" shape="square">无故旷课</van-radio>
            <van-radio name="attitude" shape="square">态度不好</van-radio>
          </van-radio-group>
        </div>
        <van-field
          v-model="complainReason"
          label="投诉原因"
          type="textarea"
          rows="4"
          placeholder="请详细描述发生了什么（必填）"
          maxlength="1000"
          show-word-limit
        />
      </div>
    </van-dialog>

    <!-- V1.9.42：新手导览 -->
    <OnboardingTour
      v-model:show="showOnb"
      :steps="studentSteps"
      storage-key="onb_student_v1"
      @finished="onOnbFinished"
    />
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref, computed } from 'vue'
import { useRouter } from 'vue-router'
import { showToast } from 'vant'
import { useAppStore } from '@/store'
import { studentApi, type PointEvent } from '@/api/student'
import OnboardingTour from '@/components/OnboardingTour.vue'

const store = useAppStore()
const router = useRouter()

const stats = ref<{ points: { points: number; level: string }; events: PointEvent[] } | null>(null)
const matches = ref<any[]>([])
const myComplaints = ref<any[]>([])
const myComplaintsLoading = ref(false)
const complainShow = ref(false)
const complainTarget = ref<{ id: string; name: string; role: 'mentor' | 'student' } | null>(null)
const complainReason = ref('')
// V2/Alpha1.6.3：举报原因分类（其他/违法犯罪/无故旷课/态度不好）
const complainReasonType = ref<'other' | 'illegal' | 'absence' | 'attitude'>('other')
const matchesLoading = ref(false)
const showOnb = ref(false)
const onbSeen = ref(false)

// V1.9.42：学生端 6 步导览
const studentSteps = [
  { selector: '.points-card', emoji: '🌟', title: '欢迎来到「我的」', desc: '这是你的个人中心。积分越多，等级越高，每周解锁新权益。' },
  { selector: '.van-cell-group', emoji: '👤', title: '查看你的 ID', desc: '在「我的信息」里能看到你的学生 ID 和登录名，可截图给导师。' },
  { selector: '.van-tabbar-item:nth-child(2)', emoji: '💝', title: '查看匹配', desc: '点底部「匹配」可看 AI 给你推荐的导师，可直接发消息。' },
  { selector: '.van-tabbar-item:nth-child(3)', emoji: '✍️', title: '提交反馈', desc: '在「我的」里给导师评分或留言，帮助其他同学找到合适导师。' },
  { selector: '.van-cell[icon="lock"]', emoji: '🔒', title: '修改密码', desc: '点这里随时改密码。默认密码 yizhiling2026，建议尽快改。' },
  { selector: '.van-cell[icon="close"]', emoji: '👋', title: '退出登录', desc: '完成后点这里退出。下次登录用你的手机号 + 新密码。' },
]

async function loadStats() {
  if (!store.studentId) return
  try {
    const r = await studentApi.getMyStats()
    stats.value = { points: r.data.points, events: r.data.events }
  } catch { /* 静默 */ }
}

async function loadMatches() {
  if (!store.studentId) return
  matchesLoading.value = true
  try {
    const r = await studentApi.myMatches()
    matches.value = r.data || []
  } catch { matches.value = [] }
  finally { matchesLoading.value = false }
}

function statusLabel(s: string) {
  if (s === 'approved') return '已通过'
  if (s === 'rejected') return '已驳回'
  if (s === 'pending') return '待审核'
  return s
}
function statusClass(s: string) { return s === 'approved' ? 'm-approved' : s === 'rejected' ? 'm-rejected' : 'm-pending' }
function statusEmoji(s: string) { return s === 'approved' ? '✅' : s === 'rejected' ? '❌' : '⏳' }

function onOnbFinished() { onbSeen.value = true; showToast('完成新手导览') }

onMounted(() => {
  loadStats()
  loadMatches()
  loadMyComplaints()
  // 首次自动弹
  if (!onbSeen.value && !localStorage.getItem('onb_student_v1')) {
    setTimeout(() => { showOnb.value = true }, 800)
  }
})

const nextLevelText = computed(() => {
  if (!stats.value) return ''
  const pts = stats.value.points.points
  if (pts < 50) return `再得 ${50 - pts} 积分升级为「探索之星」`
  if (pts < 150) return `再得 ${150 - pts} 积分升级为「资深营员」`
  if (pts < 300) return `再得 ${300 - pts} 积分升级为「灯塔榜样」`
  return '已达成最高等级！'
})

const nextLevelPct = computed(() => {
  if (!stats.value) return 0
  const pts = stats.value.points.points
  if (pts < 50) return (pts / 50) * 100
  if (pts < 150) return ((pts - 50) / 100) * 100
  if (pts < 300) return ((pts - 150) / 150) * 100
  return 100
})

function eventLabel(e: string): string {
  return ({ first_login: '🎉 首次登录', feedback_submit: '📝 提交反馈', personality_set: '🏷️ 完善画像' } as any)[e] || e
}

function formatTime(ts: number): string {
  const d = new Date(ts)
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

// V1.9.45 / Alpha 1.6.0：投诉
async function loadMyComplaints() {
  if (!store.studentId) return
  myComplaintsLoading.value = true
  try {
    const r = await studentApi.myComplaints()
    myComplaints.value = r.data || []
  } catch { myComplaints.value = [] }
  finally { myComplaintsLoading.value = false }
}

function showComplain(m: any) {
  complainTarget.value = { id: m.mentorId, name: m.mentorName || m.mentorId, role: 'mentor' }
  complainReason.value = ''
  complainReasonType.value = 'other'
  complainShow.value = true
}

async function onComplain() {
  if (!complainTarget.value) return false
  if (!complainReason.value.trim()) {
    showToast('请填写投诉原因')
    return false
  }
  try {
    const r = await studentApi.submitComplaint(complainTarget.value.id, complainReason.value.trim(), complainReasonType.value)
    showToast(`已提交，AI 研判：${r.data.severity}`)
    if (r.data.severity === 'critical' || r.data.severity === 'high') {
      showToast('严重事件！已通知管理员')
    }
    complainShow.value = false
    complainReason.value = ''
    loadMyComplaints()
  } catch (e: any) {
    showToast('提交失败：' + (e?.response?.data?.message || e?.message))
  }
  return false
}

function severityLabel(s: string) {
  if (s === 'critical') return '🚨 严重'
  if (s === 'high') return '⚠️ 高'
  if (s === 'medium') return '🟡 中'
  if (s === 'low') return '🟢 低'
  return s
}
function severityEmoji(s: string) {
  if (s === 'critical') return '🚨'
  if (s === 'high') return '⚠️'
  if (s === 'medium') return '🟡'
  if (s === 'low') return '🟢'
  return '⏳'
}

function onLogout() {
  store.clearStudentSession()
  showToast('已退出')
  router.replace('/login')
}
</script>

<style scoped>
.page { padding-bottom: 12px; }
.mt { margin-top: 12px; }
.avatar { font-size: 30px; margin-right: 10px; align-self: center; }
.match-icon { font-size: 20px; margin-right: 8px; }
.loading { padding: 20px; text-align: center; color: #969799; font-size: 13px; }

/* V2/Alpha1.6.3：举报原因分类选择器 */
.complain-reason-type { margin-bottom: 12px; }
.crt-label { font-size: 14px; font-weight: 500; color: #323233; margin-bottom: 8px; }
.complain-reason-type :deep(.van-radio-group) { flex-wrap: wrap; gap: 8px 16px; }
.complain-reason-type :deep(.van-radio) { margin-bottom: 4px; }

/* V1.9.8 积分卡样式 */
.points-card {
  margin: 12px 16px 0;
  padding: 16px;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  border-radius: 12px;
  color: #fff;
  box-shadow: 0 4px 12px rgba(102, 126, 234, 0.3);
}
.points-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
}
.level-badge {
  background: rgba(255, 255, 255, 0.25);
  padding: 4px 12px;
  border-radius: 12px;
  font-size: 13px;
  font-weight: 600;
}
.points-num .big {
  font-size: 32px;
  font-weight: 700;
  margin-right: 4px;
}
.points-num .unit {
  font-size: 13px;
  opacity: 0.9;
}
.bar-bg {
  height: 8px;
  background: rgba(255, 255, 255, 0.25);
  border-radius: 4px;
  overflow: hidden;
}
.bar-fill {
  height: 100%;
  background: linear-gradient(90deg, #ffd700, #ffa500);
  transition: width 0.3s ease;
}
.bar-text {
  font-size: 12px;
  margin-top: 6px;
  opacity: 0.9;
}
:deep(.ev-plus) { color: #07c160; font-weight: 600; }
:deep(.ev-minus) { color: #ee0a24; font-weight: 600; }
:deep(.m-approved) { color: #07c160; font-weight: 600; }
:deep(.m-rejected) { color: #ee0a24; font-weight: 600; }
:deep(.m-pending) { color: #1989fa; font-weight: 600; }
</style>
