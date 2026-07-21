<template>
  <div class="page">
    <div class="header-bar">
      <h2>👤 我的</h2>
    </div>

    <div v-if="loading" class="loading"><van-loading size="24" /> 加载中...</div>
    <template v-else>
      <!-- 身份卡 -->
      <div class="profile-card">
        <div class="profile-icon">👑</div>
        <div class="profile-info">
          <div class="profile-name">{{ info?.username || store.adminUser || 'admin' }}</div>
          <div class="profile-role">系统管理员</div>
        </div>
        <van-tag type="primary" plain>Admin</van-tag>
      </div>

      <!-- 我审批过的匹配 -->
      <div class="section">
        <div class="section-title">📋 我审批过的匹配（{{ matches.length }}）</div>
        <div v-if="matchesLoading" class="loading-small">加载中...</div>
        <van-empty v-else-if="!matches.length" description="暂无审批记录" />
        <div v-else class="match-list">
          <div v-for="m in matches" :key="m.id" class="match-card" @click="goMentorView(m.mentorId)">
            <div class="match-head">
              <span class="match-name">{{ m.studentName }} → {{ m.mentorName }}</span>
              <van-tag :type="m.status === 'approved' ? 'success' : 'danger'" plain size="medium">
                {{ m.status === 'approved' ? '已通过' : '已驳回' }}
              </van-tag>
            </div>
            <div class="match-meta">
              <span>评分 {{ m.score }}</span>
              <span v-if="m.reviewedAt">· 审批于 {{ formatTime(m.reviewedAt) }}</span>
            </div>
          </div>
        </div>
      </div>

      <!-- 操作 -->
      <div class="section danger-section">
        <div class="section-title">⚙️ 操作</div>
        <van-cell title="辅导收获存储台" icon="bookmark-o" is-link to="/admin/tutoring">
          <template #value><van-tag type="success" plain size="mini">数据留痕</van-tag></template>
        </van-cell>
        <van-cell title="新手导览" icon="guide-o" is-link @click="showOnb = true">
          <template #value><van-tag type="primary" plain size="mini">6 步</van-tag></template>
        </van-cell>
        <van-cell title="修改密码" icon="lock" is-link to="/admin/change-password" />
        <van-cell title="重置测试数据" icon="delete-o" is-link @click="showReset = true" />
        <van-cell title="退出登录" icon="close" is-link @click="onLogout" />
      </div>
    </template>

    <!-- V1.9.43：重置数据确认弹窗 -->
    <van-dialog
      v-model:show="showReset"
      title="⚠️ 重置所有测试数据"
      show-cancel-button
      @confirm="onReset"
    >
      <div style="padding: 16px;">
        <p style="margin: 0 0 12px; color: #ee0a24; font-size: 14px; font-weight: 600;">
          此操作将清空 13 张表，<strong>不可恢复</strong>！
        </p>
        <p style="margin: 0 0 8px; font-size: 13px; color: #646566;">
          将删除：白名单（除 admin）、匹配、审批记录、反馈、积分、活动、AI 建议、留痕 log 等
        </p>
        <p style="margin: 0 0 12px; font-size: 13px; color: #646566;">
          保留：1 个 admin 账号
        </p>
        <van-field
          v-model="resetPassword"
          label="二次密码"
          type="password"
          placeholder="输入 admin 密码确认"
        />
      </div>
    </van-dialog>

    <OnboardingTour
      v-model:show="showOnb"
      :steps="adminSteps"
      storage-key="onb_admin_v1"
      @finished="onOnbFinished"
    />
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { showToast } from 'vant'
import { useAppStore } from '@/store'
import { adminApi } from '@/api/admin'
import OnboardingTour from '@/components/OnboardingTour.vue'

const store = useAppStore()
const router = useRouter()

const info = ref<any>(null)
const matches = ref<any[]>([])
const loading = ref(true)
const matchesLoading = ref(false)
const showOnb = ref(false)
const showReset = ref(false)
const resetPassword = ref('')

const adminSteps = [
  { selector: '.profile-card', emoji: '👑', title: '欢迎管理员', desc: '这是你的管理后台「我的」页，能看到你的 ID 和审批记录。' },
  { selector: '.match-list', emoji: '📋', title: '你的审批记录', desc: '点任一条匹配可代查看该导师的"我的"页（导师没有独立登录）。' },
  { selector: '.van-tabbar-item:nth-child(1)', emoji: '✅', title: '匹配审核', desc: '点这里进入匹配审核页：审批/驳回 AI 生成的匹配。' },
  { selector: '.van-tabbar-item:nth-child(2)', emoji: '📅', title: '活动', desc: '活动是已固化的学生组。新建后学生不可变，但导师/日期/地点可改。' },
  { selector: '.van-tabbar-item:nth-child(6)', emoji: '👥', title: '白名单', desc: '录入学生/导师的入口。录入后 AI 才能匹配。' },
  { selector: '.van-cell[icon="lock"]', emoji: '🔒', title: '改密', desc: '改自己的密码（也可在「我的」里改）。' },
]

async function load() {
  loading.value = true
  await loadMatches()
  try {
    const r = await adminApi.myInfo()
    info.value = r.data
  } catch { /* */ }
  await loadMatches()
  loading.value = false
}

async function loadMatches() {
  matchesLoading.value = true
  try {
    const r = await adminApi.myMatches()
    matches.value = r.data || []
  } catch { matches.value = [] }
  finally { matchesLoading.value = false }
}

function goMentorView(mentorId: string) {
  // 用 admin 端"代查看"导师
  showDialog(mentorId)
}

async function showDialog(mentorId: string) {
  const { showDialog: d } = await import('vant')
  d({ title: '代查看导师', message: `输入 mentorId 代查看：${mentorId}`, showCancelButton: false })
}

function formatTime(ts?: number) { if (!ts) return ''; return new Date(ts).toLocaleString('zh-CN', { hour12: false }) }

function onOnbFinished() { showToast('完成新手导览') }
function onLogout() {
  store.clearAdminSession()
  showToast('已退出')
  router.replace('/admin/login')
}

// V1.9.43：重置数据
async function onReset() {
  if (!resetPassword.value) {
    showToast('请输入密码')
    return false
  }
  try {
    const r = await adminApi.resetData(resetPassword.value)
    const cleared = r.data.cleared || {}
    const total = Object.values(cleared).reduce((s: number, v: any) => s + Number(v || 0), 0)
    showToast(`已清空 ${total} 条数据，保留 ${r.data.kept?.admin || 0} 个 admin`)
    resetPassword.value = ''
    showReset.value = false
    await load()
  } catch (e: any) {
    const msg = e?.response?.data?.message || e?.message || '重置失败'
    showToast(msg)
  }
  return false  // 阻止自动关闭
}

onMounted(() => {
  load()
  // Alpha 1.9.13：移除自动触发新手导览（之前用 78% 黑罩盖住屏幕，用户感觉是 bug）
  // 用户想看导览可手动点页面里的「新手导览」按钮
})
</script>

<style scoped>
.page { padding: 0 0 100px 0; min-height: 100vh; background: #f7f8fa; }
.header-bar { padding: 16px; background: #fff; border-bottom: 1px solid #ebedf0; }
.header-bar h2 { margin: 0; font-size: 18px; }
.loading { padding: 40px; text-align: center; color: #969799; }
.loading-small { padding: 20px; text-align: center; color: #969799; font-size: 13px; }

.profile-card {
  margin: 12px 16px 0; padding: 16px;
  background: linear-gradient(135deg, #1989fa 0%, #4facfe 100%);
  border-radius: 12px; color: #fff;
  display: flex; align-items: center; gap: 12px;
  box-shadow: 0 4px 12px rgba(25, 137, 250, 0.3);
}
.profile-icon { font-size: 40px; }
.profile-info { flex: 1; }
.profile-name { font-size: 18px; font-weight: 700; }
.profile-role { font-size: 12px; opacity: 0.85; margin-top: 2px; }

.section { margin: 12px 16px 0; background: #fff; border-radius: 10px; padding: 12px 0; }
.section-title { font-size: 14px; font-weight: 600; color: #323233; padding: 0 16px 8px; }
.danger-section :deep(.van-cell[icon="delete-o"]) .van-cell__title { color: #ee0a24; }
.match-list { padding: 0 12px; }
.match-card { background: #f7f8fa; border-radius: 8px; padding: 10px 12px; margin-bottom: 8px; cursor: pointer; }
.match-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 4px; }
.match-name { font-size: 14px; color: #323233; font-weight: 500; flex: 1; min-width: 0; }
.match-meta { font-size: 12px; color: #646566; }

</style>
