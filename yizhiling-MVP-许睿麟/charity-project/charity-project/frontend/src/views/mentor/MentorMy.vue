<template>
  <div class="page">
    <div class="header-bar">
      <h2>🧑‍🏫 我的</h2>
    </div>

    <div v-if="loading" class="loading"><van-loading size="24" /> 加载中...</div>
    <template v-else>
      <div class="profile-card">
        <div class="profile-icon">🧑‍🏫</div>
        <div class="profile-info">
          <div class="profile-name">{{ store.mentorName }}</div>
          <div class="profile-role">导师</div>
        </div>
        <van-tag type="success" plain>Mentor</van-tag>
      </div>

      <!-- Alpha 1.9.12：我带的活动 -->
      <div class="events-section">
        <div class="section-bar" @click="eventsOpen = !eventsOpen">
          <span class="section-bar-title">📅 我带的活动</span>
          <div class="section-bar-right">
            <span class="section-bar-count">{{ events.length }}</span>
            <van-icon :name="eventsOpen ? 'arrow-up' : 'arrow-down'" color="#969799" />
          </div>
        </div>
        <template v-if="eventsOpen">
          <div v-if="eventsLoading" class="loading-small"><van-loading size="16" /> 加载中...</div>
          <van-empty v-else-if="!events.length" description="暂无活动" />
          <div v-else class="event-list">
            <div v-for="e in events" :key="e.id" class="event-card">
              <div class="ec-head">
                <span class="ec-title">{{ e.title }}</span>
                <van-tag v-if="e.status === 'approved'" type="success" plain size="mini">已通过</van-tag>
                <van-tag v-else-if="e.status === 'completed'" type="primary" plain size="mini">已完成</van-tag>
                <van-tag v-else-if="e.status === 'pending'" type="warning" plain size="mini">待审核</van-tag>
                <van-tag v-else-if="e.status === 'rejected'" type="danger" plain size="mini">已驳回</van-tag>
              </div>
              <div class="ec-meta" v-if="e.eventDate || e.eventTime">
                📆 {{ e.eventDate || '日期待定' }}{{ e.eventTime ? ' ' + e.eventTime : '' }}
              </div>
              <div class="ec-meta" v-if="e.location">📍 {{ e.location }}</div>
              <div class="ec-meta" v-if="e.studentIds?.length">👥 {{ e.studentIds.length }} 名学生</div>
            </div>
          </div>
        </template>
      </div>

      <div class="section">
        <div class="section-title">📞 我带的学生（可投诉）</div>
        <div v-if="studentsLoading" class="loading-small">加载中...</div>
        <van-empty v-else-if="!students.length" description="暂无分配学生" />
        <div v-else class="student-list">
          <div v-for="s in students" :key="s.studentId" class="student-row">
            <span class="student-name">{{ s.studentName }}</span>
            <van-button size="mini" type="danger" plain @click="showComplain(s)">投诉</van-button>
          </div>
        </div>
      </div>

      <div class="section">
        <div class="section-title">⚙️ 操作</div>
        <van-cell title="辅导收获 · 我的学员" icon="bookmark-o" is-link to="/mentor/tutoring" />
        <van-cell title="新手导览" icon="guide-o" is-link @click="showOnb = true" />
        <van-cell title="退出登录" icon="close" is-link @click="onLogout" />
      </div>
    </template>

    <!-- 投诉弹窗 -->
    <van-dialog
      v-model:show="complainShow"
      :title="`投诉 ${complainTarget?.studentName || ''}`"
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
          placeholder="请详细描述发生了什么（必填，1000 字内）"
          maxlength="1000"
          show-word-limit
        />
      </div>
    </van-dialog>

    <OnboardingTour
      v-model:show="showOnb"
      :steps="mentorSteps"
      storage-key="onb_mentor_v1"
      @finished="onOnbFinished"
    />
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { showToast } from 'vant'
import { useAppStore } from '@/store'
import { mentorApi } from '@/api/mentor'
import OnboardingTour from '@/components/OnboardingTour.vue'

const router = useRouter()
const store = useAppStore()

const loading = ref(true)
const studentsLoading = ref(false)
const students = ref<Array<{ studentId: string; studentName: string }>>([])
const showOnb = ref(false)
const complainShow = ref(false)
const complainTarget = ref<{ studentId: string; studentName: string } | null>(null)
const complainReason = ref('')
// V2/Alpha1.6.3：举报原因分类（其他/违法犯罪/无故旷课/态度不好）
const complainReasonType = ref<'other' | 'illegal' | 'absence' | 'attitude'>('other')

const mentorSteps = [
  { selector: '.profile-card', emoji: '🧑‍🏫', title: '欢迎导师', desc: '这是你的导师端"我的"页，能看到分配给你的学生。' },
  { selector: '.student-list', emoji: '📞', title: '你的学生', desc: '点"投诉"按钮可提交投诉，严重事件会立刻通知管理员。' },
  { selector: '.van-cell[icon="guide-o"]', emoji: '🆘', title: '新手导览', desc: '点这里随时回看导览。' },
  { selector: '.van-cell[icon="close"]', emoji: '👋', title: '退出', desc: '退出后用账号密码重新登录。' },
]

async function load() {
  loading.value = true
  try {
    // 通过 admin 端 mentor-view API 拿自己带的学生
    const token = store.mentorToken
    const r = await fetch('/api/v1/admin/mentor-view/' + store.mentorId, {
      headers: { Authorization: `Bearer ${token}` }
    })
    const data = await r.json()
    students.value = (data.data?.students || []).map((s: any) => ({
      studentId: s.studentId,
      studentName: s.studentName,
    }))
  } catch { students.value = [] }
  finally { loading.value = false }
}

function showComplain(s: any) {
  complainTarget.value = s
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
    const r = await mentorApi.submitComplaint(complainTarget.value.studentId, complainReason.value.trim(), complainReasonType.value)
    showToast(`已提交投诉，AI 研判：${r.data.severity}`)
    if (r.data.severity === 'critical' || r.data.severity === 'high') {
      showToast('严重事件！已通知管理员')
    }
    complainShow.value = false
    complainReason.value = ''
  } catch (e: any) {
    showToast('提交失败：' + (e?.response?.data?.message || e?.message))
  }
  return false
}

function onOnbFinished() { showToast('完成新手导览') }

function onLogout() {
  store.clearMentorSession()
  showToast('已退出')
  router.replace('/mentor/login')
}

onMounted(() => {
  load()
  loadEvents()
  if (!localStorage.getItem('onb_mentor_v1')) {
    setTimeout(() => { showOnb.value = true }, 800)
  }
})
</script>

<style scoped>
.page { padding: 0 0 100px 0; min-height: 100vh; background: #f7f8fa; }
.header-bar { padding: 16px; background: #fff; border-bottom: 1px solid #ebedf0; }
/* V2/Alpha1.6.3：举报原因分类选择器 */
.complain-reason-type { margin-bottom: 12px; }
.crt-label { font-size: 14px; font-weight: 500; color: #323233; margin-bottom: 8px; }
.complain-reason-type :deep(.van-radio-group) { flex-wrap: wrap; gap: 8px 16px; }
.complain-reason-type :deep(.van-radio) { margin-bottom: 4px; }
.header-bar h2 { margin: 0; font-size: 18px; }
.loading { padding: 40px; text-align: center; color: #969799; }
.loading-small { padding: 20px; text-align: center; color: #969799; font-size: 13px; }
.profile-card {
  margin: 12px 16px 0; padding: 16px;
  background: linear-gradient(135deg, #07c160 0%, #4facfe 100%);
  border-radius: 12px; color: #fff;
  display: flex; align-items: center; gap: 12px;
  box-shadow: 0 4px 12px rgba(7, 193, 96, 0.3);
}
.profile-icon { font-size: 40px; }
.profile-info { flex: 1; }
.profile-name { font-size: 18px; font-weight: 700; }
.profile-role { font-size: 12px; opacity: 0.85; margin-top: 2px; }
.section { margin: 12px 16px 0; background: #fff; border-radius: 10px; padding: 12px 0; }
.section-title { font-size: 14px; font-weight: 600; color: #323233; padding: 0 16px 8px; }
.student-list { padding: 0 12px; }
.student-row { display: flex; align-items: center; justify-content: space-between; padding: 8px 4px; border-bottom: 1px dashed #f0f0f0; }
.student-row:last-child { border-bottom: none; }
.student-name { font-size: 14px; color: #323233; }

/* Alpha 1.9.12：我带的活动 */
.events-section { margin: 12px 16px 0; background: #fff; border-radius: 10px; overflow: hidden; }
.section-bar {
  display: flex; align-items: center; justify-content: space-between;
  padding: 12px 16px; cursor: pointer;
}
.section-bar-title { font-size: 14px; font-weight: 600; }
.section-bar-right { display: flex; align-items: center; gap: 6px; }
.section-bar-count {
  font-size: 12px; color: #969799; background: #f2f3f5;
  padding: 0 8px; border-radius: 10px; line-height: 20px;
}
.event-list { padding: 0 12px 12px; display: flex; flex-direction: column; gap: 8px; }
.event-card {
  background: #f7f8fa; border-radius: 8px; padding: 10px 12px;
}
.ec-head { display: flex; align-items: center; gap: 6px; margin-bottom: 4px; }
.ec-title { font-size: 14px; font-weight: 500; color: #323233; flex: 1; }
.ec-meta { font-size: 12px; color: #646566; margin-top: 2px; }
.loading-small { padding: 16px; text-align: center; color: #969799; font-size: 13px; }
</style>
