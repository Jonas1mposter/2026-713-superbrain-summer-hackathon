<template>
  <div class="page">
    <div class="header">
      <div class="user-info">
        <span class="avatar">🧑‍🎓</span>
        <div>
          <div class="name">{{ store.studentName }}</div>
          <div class="login-id">账号：{{ store.studentLoginId }}</div>
        </div>
      </div>
      <van-button size="small" plain type="danger" @click="onLogout">退出</van-button>
    </div>

    <!-- Alpha 1.9.12：我的活动 -->
    <div class="events-section">
      <div class="section-bar" @click="eventsOpen = !eventsOpen">
        <span class="section-bar-title">📅 我的活动</span>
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
          </div>
        </div>
      </template>
    </div>

    <div class="title-bar">
      <span>📋 可反馈的导师</span>
      <span class="hint">每人每天 1 次 / 导师</span>
    </div>

    <div v-if="loading" class="loading"><van-loading size="24" /> 加载中...</div>
    <div v-else-if="mentors.length === 0" class="empty">
      <van-empty description="暂无可反馈的导师" />
    </div>
    <div v-else class="mentor-list">
      <div v-for="m in mentors" :key="m.id" class="mentor-card">
        <div class="mentor-head">
          <span class="avatar">{{ m.avatar || '🧑‍🏫' }}</span>
          <div class="mentor-info">
            <div class="mentor-name">{{ m.name }}</div>
            <div class="mentor-meta">
              <van-tag v-if="m.rating" type="warning" plain>★ {{ m.rating.toFixed(1) }}</van-tag>
              <van-tag v-if="m.region" plain>{{ m.region }}</van-tag>
              <span v-if="m.capacity != null" class="cap">余量 {{ m.capacity }}/{{ m.maxCapacity }}</span>
            </div>
            <div v-if="m.domains?.length || m.tags?.length" class="tags">
              <van-tag v-for="t in [...(m.domains || []), ...(m.tags || [])]" :key="t" type="primary" plain size="medium">{{ t }}</van-tag>
            </div>
          </div>
        </div>
        <van-button size="small" type="primary" block @click="openFeedback(m)">给反馈</van-button>
      </div>
    </div>

    <!-- 反馈弹窗 -->
    <van-dialog
      v-model:show="dialogShow"
      :title="`反馈给 ${currentMentor?.name || ''}`"
      show-cancel-button
      :before-close="onDialogClose"
    >
      <div class="fb-body">
        <div class="fb-row">
          <span class="fb-label">评分</span>
          <van-rate v-model="rating" size="32" :count="5" color="#ffd21e" void-color="#eee" />
        </div>
        <div class="fb-row">
          <van-field
            v-model="comment"
            type="textarea"
            rows="3"
            placeholder="说说你的感受（选填，会脱敏）"
            maxlength="500"
            show-word-limit
          />
        </div>
        <div class="fb-row">
          <van-switch v-model="isAnonymous" size="24" /> <span class="anon-label">匿名提交</span>
        </div>
      </div>
    </van-dialog>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { showToast, showDialog } from 'vant'
import { useAppStore } from '@/store'
import { studentApi, type MentorListItem } from '@/api/student'

const store = useAppStore()
const router = useRouter()
const mentors = ref<MentorListItem[]>([])
const loading = ref(true)

// Alpha 1.9.12：我的活动
const eventsOpen = ref(true)
const eventsLoading = ref(false)
const events = ref<Array<{ id: string; title: string; eventDate: string; eventTime: string; location: string; status: string }>>([])

const dialogShow = ref(false)
const currentMentor = ref<MentorListItem | null>(null)
const rating = ref(5)
const comment = ref('')
const isAnonymous = ref(true)

async function loadMentors() {
  loading.value = true
  try {
    const r = await studentApi.myMentors()
    mentors.value = r.data
  } catch {
    mentors.value = []
  } finally {
    loading.value = false
  }
}

// Alpha 1.9.12：加载我的活动
async function loadEvents() {
  eventsLoading.value = true
  try {
    const r = await studentApi.myEvents()
    events.value = r.data || []
  } catch { events.value = [] }
  finally { eventsLoading.value = false }
}

function openFeedback(m: MentorListItem) {
  currentMentor.value = m
  rating.value = 5
  comment.value = ''
  isAnonymous.value = true
  dialogShow.value = true
}

async function onDialogClose(action: string): Promise<boolean> {
  if (action !== 'confirm') return true
  if (rating.value < 1 || rating.value > 5) {
    showToast('请打分（1-5）')
    return false
  }
  if (!currentMentor.value) return false
  try {
    await studentApi.submitFeedback(
      currentMentor.value.id,
      rating.value,
      comment.value || undefined,
      isAnonymous.value,
    )
    showToast('反馈已收到，感谢支持！')
    return true
  } catch (e: any) {
    const msg = e?.response?.data?.message
    if (msg) showToast(msg)
    return false
  }
}

function onLogout() {
  showDialog({ title: '退出确认', message: '确定退出登录？' })
    .then(() => {
      store.clearStudentSession()
      router.replace('/student/login')
    })
    .catch(() => {})
}

onMounted(() => {
  loadMentors()
  loadEvents()
})
</script>

<style scoped>
.page { padding: 16px; min-height: 100vh; background: #f7f8fa; }
.header {
  display: flex; align-items: center; justify-content: space-between;
  padding: 12px 16px; background: #fff; border-radius: 12px; margin-bottom: 16px;
}
.user-info { display: flex; align-items: center; gap: 10px; }
.user-info .avatar { font-size: 32px; }
.user-info .name { font-size: 16px; font-weight: 600; }
.user-info .login-id { font-size: 12px; color: #969799; }
.title-bar {
  display: flex; justify-content: space-between; align-items: center;
  padding: 8px 4px; font-size: 14px; font-weight: 600;
}
.title-bar .hint { font-size: 12px; color: #969799; font-weight: 400; }
.loading { padding: 40px; text-align: center; color: #969799; }
.empty { padding: 40px 0; }
.mentor-list { display: flex; flex-direction: column; gap: 12px; }
.mentor-card { background: #fff; border-radius: 12px; padding: 14px; }
.mentor-head { display: flex; gap: 12px; margin-bottom: 10px; }
.mentor-head .avatar { font-size: 36px; }
.mentor-info { flex: 1; }
.mentor-name { font-size: 16px; font-weight: 600; margin-bottom: 4px; }
.mentor-meta { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; margin-bottom: 6px; }
.mentor-meta .cap { font-size: 12px; color: #646566; }
.tags { display: flex; gap: 4px; flex-wrap: wrap; }
.fb-body { padding: 16px; }
.fb-row { margin-bottom: 16px; display: flex; align-items: center; gap: 12px; }
.fb-row .fb-label { font-size: 14px; min-width: 40px; }
.anon-label { font-size: 14px; margin-left: 4px; }

/* Alpha 1.9.12：我的活动 */
.events-section {
  background: #fff; border-radius: 12px; margin-bottom: 16px; overflow: hidden;
}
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
