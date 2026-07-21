<template>
  <div class="page">
    <!-- 顶部标题 -->
    <div class="header-bar">
      <h2>📊 数据看板</h2>
    </div>

    <van-tabs v-model:active="tab" @change="onTabChange" sticky>
      <!-- ===== Tab 1：运营概览 ===== -->
      <van-tab title="📈 运营概览">
        <div v-if="dashLoading" class="loading"><van-loading size="24" /> 加载中...</div>
        <template v-else>
          <div class="dashboard">
            <div class="dash-card" style="background:#e6f7ff;color:#1890ff" @click="$router.push('/admin/accounts')">
              <div class="dash-num">{{ dash.students }}</div>
              <div class="dash-label">学生数</div>
            </div>
            <div class="dash-card" style="background:#f0f5ff;color:#2f54eb" @click="$router.push('/admin/accounts')">
              <div class="dash-num">{{ dash.mentors }}</div>
              <div class="dash-label">导师数</div>
            </div>
            <div class="dash-card" style="background:#fff7e6;color:#fa8c16" @click="$router.push('/admin/matches')">
              <div class="dash-num">{{ dash.pending }}</div>
              <div class="dash-label">待审核匹配</div>
            </div>
            <div class="dash-card" style="background:#f6ffed;color:#52c41a" @click="$router.push('/admin/events')">
              <div class="dash-num">{{ dash.events }}</div>
              <div class="dash-label">活动数</div>
            </div>
          </div>
          <!-- 快捷入口 -->
          <div class="quick-links">
            <van-cell title="白名单管理" icon="friends-o" is-link to="/admin/accounts" />
            <van-cell title="匹配审核" icon="checked" is-link to="/admin/matches" />
            <van-cell title="活动管理" icon="todo-list-o" is-link to="/admin/events" />
          </div>
        </template>
      </van-tab>

      <!-- ===== Tab 2：导师时长 ===== -->
      <van-tab title="⏱ 导师时长">
        <div class="sub-header">
          <span v-if="!hoursLoading" class="sub-meta">
            共 {{ hoursRows.length }} 位导师 · 累计 {{ totalHoursAll }} 小时
          </span>
          <van-button size="small" icon="refresh" :loading="hoursLoading" @click="loadHours">刷新</van-button>
        </div>

        <div v-if="hoursLoading" class="loading"><van-loading size="24" /> 加载中...</div>
        <van-empty v-else-if="!hoursRows.length" description="暂无导师数据" />

        <div v-else class="list">
          <div v-for="row in hoursRows" :key="row.id" class="hour-card">
            <div class="hc-head">
              <span class="hc-avatar">{{ row.avatar || '🧑‍🏫' }}</span>
              <div class="hc-info">
                <div class="hc-name">{{ row.name }} <span class="hc-city">{{ row.city ? `· ${row.city}` : '' }}</span></div>
                <div class="hc-meta">{{ row.currentStudentCount }}/{{ row.maxCapacity }} 名学生</div>
              </div>
              <div class="hc-hours">
                <div class="hc-hours-num">{{ row.totalHours }}</div>
                <div class="hc-hours-label">小时</div>
              </div>
            </div>

            <div v-if="row.annualHoursCap > 0" class="hc-bar-row">
              <div class="hc-bar-bg">
                <div class="hc-bar-fill" :style="{ width: row.usedPercent + '%', background: barColor(row.usedPercent) }" />
              </div>
              <div class="hc-bar-label">
                <span>{{ row.totalHours }}h / {{ row.annualHoursCap }}h</span>
                <span>{{ row.usedPercent }}%</span>
              </div>
            </div>
            <div v-else class="hc-bar-row hc-bar-row--none">
              <span class="hc-bar-none">时长上限未设置</span>
            </div>
          </div>
        </div>
      </van-tab>

      <!-- ===== Tab 3：导师风险 ===== -->
      <van-tab title="🛡 导师风险">
        <div class="sub-header">
          <div class="legend">
            <span class="lg"><i class="dot low"></i>低</span>
            <span class="lg"><i class="dot medium"></i>中</span>
            <span class="lg"><i class="dot high"></i>高</span>
            <span class="lg"><i class="dot critical"></i>严重</span>
            <span class="lg-tip">评分 = 10×违法 + 5×缺课 + 3×态度 + 1×其他</span>
          </div>
          <div class="sub-actions">
            <van-button size="small" icon="replay" :loading="riskRecomputing" @click="onRiskRecompute">重新计算</van-button>
            <van-button size="small" type="primary" icon="refresh" :loading="riskLoading" @click="loadRisk">刷新</van-button>
          </div>
        </div>

        <div v-if="riskLoading" class="loading">加载中…</div>
        <van-empty v-else-if="!riskList.length" description="暂无导师数据" />

        <div v-else class="risk-list">
          <div v-for="m in riskList" :key="m.id" class="risk-card" :class="`lvl-${m.riskLevel}`">
            <div class="rc-head">
              <span class="rc-avatar">{{ m.avatar || '👤' }}</span>
              <div class="rc-id">
                <div class="rc-name">
                  {{ m.name }}
                  <van-tag :class="`rl-${m.riskLevel}`" round size="medium">{{ riskLabel(m.riskLevel) }}</van-tag>
                </div>
                <div class="rc-sub">{{ m.city || '未知城市' }} · {{ m.id }}</div>
              </div>
              <div class="rc-score">
                <div class="score-num">{{ m.riskScore }}</div>
                <div class="score-text">风险分</div>
              </div>
            </div>

            <div class="rc-breakdown">
              <div class="bd-item" :class="{ active: m.complaintIllegal > 0 }">
                <span class="bd-num">{{ m.complaintIllegal }}</span>
                <span class="bd-label">违法犯罪</span>
              </div>
              <div class="bd-item" :class="{ active: m.complaintAbsence > 0 }">
                <span class="bd-num">{{ m.complaintAbsence }}</span>
                <span class="bd-label">无故旷课</span>
              </div>
              <div class="bd-item" :class="{ active: m.complaintAttitude > 0 }">
                <span class="bd-num">{{ m.complaintAttitude }}</span>
                <span class="bd-label">态度不好</span>
              </div>
              <div class="bd-item" :class="{ active: m.complaintOther > 0 }">
                <span class="bd-num">{{ m.complaintOther }}</span>
                <span class="bd-label">其他</span>
              </div>
            </div>

            <div class="rc-foot">
              <span v-if="m.riskUpdatedAt" class="rc-foot-time">最近评估：{{ riskFormatTime(m.riskUpdatedAt) }}</span>
              <van-button size="mini" type="danger" plain class="rc-ban" @click="onRiskBan(m)">封号处理</van-button>
            </div>
          </div>
        </div>
      </van-tab>

      <!-- ===== Tab 4：权重配置 ===== -->
      <van-tab title="⚙️ 权重配置">
        <AdminWeightConfig />
      </van-tab>
    </van-tabs>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, onMounted } from 'vue'
import { showToast, showDialog } from 'vant'
import { adminApi } from '@/api/admin'
import AdminWeightConfig from './AdminWeightConfig.vue'

// ===== Tab 控制 =====
const tab = ref(0)
const visited = reactive(new Set<number>())

function onTabChange(idx: number) {
  if (visited.has(idx)) return
  visited.add(idx)
  if (idx === 0) loadDash()
  else if (idx === 1) loadHours()
  else if (idx === 2) loadRisk()
}

// ===== 面板 1：运营概览 =====
const dashLoading = ref(false)
const dash = reactive({ students: 0, mentors: 0, pending: 0, events: 0 })

async function loadDash() {
  dashLoading.value = true
  try {
    const [studentsR, mentorsR, matchesR, eventsR] = await Promise.all([
      adminApi.listAccounts('student'),
      adminApi.listAccounts('mentor'),
      adminApi.listMatches('pending'),
      adminApi.listEvents(),
    ])
    dash.students = Array.isArray(studentsR.data) ? studentsR.data.length : 0
    dash.mentors = Array.isArray(mentorsR.data) ? mentorsR.data.length : 0
    dash.pending = Array.isArray(matchesR.data) ? matchesR.data.filter((m: any) => m.status === 'pending').length : 0
    dash.events = Array.isArray(eventsR.data) ? eventsR.data.length : 0
  } catch { /**/ }
  finally { dashLoading.value = false }
}

// ===== 面板 2：导师时长 =====
const hoursRows = ref<any[]>([])
const totalHoursAll = ref(0)
const hoursLoading = ref(false)

function barColor(pct: number): string {
  if (pct >= 90) return '#ee0a24'
  if (pct >= 70) return '#ff976a'
  if (pct >= 40) return '#1989fa'
  return '#07c160'
}

async function loadHours() {
  hoursLoading.value = true
  try {
    const r = await adminApi.mentorHours()
    const d = r.data as any
    hoursRows.value = d.rows || []
    totalHoursAll.value = d.totalHoursAll || 0
  } catch (e: any) {
    showToast('加载失败：' + (e?.response?.data?.message || e?.message))
    hoursRows.value = []
  } finally {
    hoursLoading.value = false
  }
}

// ===== 面板 3：导师风险 =====
type RiskLevel = 'low' | 'medium' | 'high' | 'critical'

interface MentorRisk {
  id: string; name: string; avatar: string; city: string
  complaintOther: number; complaintIllegal: number
  complaintAbsence: number; complaintAttitude: number
  riskScore: number; riskLevel: RiskLevel; riskUpdatedAt: number
}

const riskList = ref<MentorRisk[]>([])
const riskLoading = ref(false)
const riskRecomputing = ref(false)

function riskLabel(l: RiskLevel): string {
  return l === 'critical' ? '🚨 严重' : l === 'high' ? '🔴 高' : l === 'medium' ? '🟡 中' : '🟢 低'
}

function riskFormatTime(ts: number): string {
  if (!ts) return ''
  const d = new Date(ts)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

async function loadRisk() {
  riskLoading.value = true
  try {
    const r = await adminApi.mentorRiskList()
    riskList.value = r.data?.list || []
  } catch { riskList.value = [] }
  finally { riskLoading.value = false }
}

async function onRiskRecompute() {
  riskRecomputing.value = true
  try {
    const r = await adminApi.recomputeMentorRisk()
    showToast(`已重算 ${r.data?.recomputed ?? 0} 位导师`)
    await loadRisk()
  } catch (e: any) {
    showToast('重算失败：' + (e?.response?.data?.message || e?.message))
  } finally { riskRecomputing.value = false }
}

async function onRiskBan(m: MentorRisk) {
  try {
    await showDialog({
      title: `封禁 ${m.name}`,
      message: `确认将该导师移出白名单？其未处理的投诉将一并标记为已封号。`,
      showCancelButton: true, confirmButtonText: '确认封禁', confirmButtonColor: '#ee0a24',
    })
  } catch { return }
  try {
    await adminApi.banWithComplaints(m.id)
    showToast('已封禁并归档投诉')
    await loadRisk()
  } catch (e: any) {
    showToast('操作失败：' + (e?.response?.data?.message || e?.message))
  }
}

// ===== 首次加载 Tab 0 =====
onMounted(() => {
  visited.add(0)
  loadDash()
})
</script>

<style scoped>
.page { padding: 0 0 16px; min-height: 100vh; background: #f7f8fa; }
.header-bar { padding: 16px; background: #fff; border-bottom: 1px solid #ebedf0; }
.header-bar h2 { margin: 0; font-size: 18px; }
.loading { padding: 40px; text-align: center; color: #969799; }

/* ===== 运营概览 ===== */
.dashboard {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  padding: 12px 16px 0;
}
.dash-card {
  border-radius: 10px; padding: 14px; cursor: pointer;
  box-shadow: 0 1px 4px rgba(0,0,0,0.06);
  transition: transform .15s;
}
.dash-card:active { transform: scale(0.96); }
.dash-num { font-size: 26px; font-weight: 700; }
.dash-label { font-size: 12px; margin-top: 2px; opacity: .75; }

.quick-links { margin: 12px 16px 0; background: #fff; border-radius: 10px; overflow: hidden; }

/* ===== 导师时长 ===== */
.sub-header {
  display: flex; align-items: center; justify-content: space-between;
  padding: 10px 16px; flex-wrap: wrap; gap: 8px;
}
.sub-meta { font-size: 12px; color: #969799; }
.sub-actions { display: flex; gap: 8px; }
.list { padding: 0 12px; display: flex; flex-direction: column; gap: 10px; }

.hour-card {
  background: #fff; border-radius: 10px; padding: 14px;
  box-shadow: 0 1px 4px rgba(0,0,0,0.04);
}
.hc-head { display: flex; align-items: center; gap: 10px; }
.hc-avatar { font-size: 28px; }
.hc-info { flex: 1; min-width: 0; }
.hc-name { font-size: 15px; font-weight: 600; color: #323233; }
.hc-city { font-size: 12px; color: #969799; font-weight: 400; }
.hc-meta { font-size: 12px; color: #969799; margin-top: 2px; }
.hc-hours { text-align: center; }
.hc-hours-num { font-size: 22px; font-weight: 700; color: #323233; }
.hc-hours-label { font-size: 11px; color: #969799; }
.hc-bar-row { margin-top: 10px; }
.hc-bar-row--none { text-align: center; }
.hc-bar-none { font-size: 12px; color: #c8c9cc; }
.hc-bar-bg { height: 8px; background: #f2f3f5; border-radius: 4px; overflow: hidden; }
.hc-bar-fill { height: 100%; border-radius: 4px; transition: width .4s ease; }
.hc-bar-label { display: flex; justify-content: space-between; font-size: 11px; color: #969799; margin-top: 4px; }

/* ===== 导师风险 ===== */
.legend {
  display: flex; flex-wrap: wrap; align-items: center; gap: 12px;
  font-size: 12px; color: #646566;
}
.lg { display: inline-flex; align-items: center; gap: 4px; }
.dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; }
.dot.low { background: #07c160; }
.dot.medium { background: #ff976a; }
.dot.high { background: #ee0a24; }
.dot.critical { background: #000; }
.lg-tip { color: #969799; }

.risk-list { padding: 0 12px 12px; display: flex; flex-direction: column; gap: 12px; }
.risk-card {
  background: #fff; border-radius: 12px; padding: 14px;
  border-left: 4px solid #ebedf0;
  box-shadow: 0 1px 4px rgba(0,0,0,0.04);
}
.risk-card.lvl-medium { border-left-color: #ff976a; }
.risk-card.lvl-high { border-left-color: #ee0a24; }
.risk-card.lvl-critical { border-left-color: #000; background: #fff5f5; }
.rc-head { display: flex; align-items: center; gap: 12px; }
.rc-avatar { font-size: 30px; }
.rc-id { flex: 1; min-width: 0; }
.rc-name { font-size: 15px; font-weight: 600; display: flex; align-items: center; gap: 8px; }
.rc-sub { font-size: 12px; color: #969799; margin-top: 2px; }
.rc-score { text-align: center; }
.score-num { font-size: 22px; font-weight: 700; color: #323233; }
.score-text { font-size: 11px; color: #969799; }
.rc-breakdown { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-top: 14px; }
.bd-item { background: #f7f8fa; border-radius: 8px; padding: 8px 4px; text-align: center; opacity: 0.55; }
.bd-item.active { opacity: 1; background: #fff7e8; }
.bd-num { display: block; font-size: 18px; font-weight: 700; color: #323233; }
.bd-label { font-size: 11px; color: #646566; }
.rc-foot { margin-top: 12px; padding-top: 10px; border-top: 1px solid #f2f3f5; font-size: 12px; color: #969799; display: flex; align-items: center; }
.rc-foot-time { flex: 1; }
.rc-ban { margin-left: auto; }

:deep(.rl-low.van-tag) { background: #07c160; color: #fff; border-color: #07c160; }
:deep(.rl-medium.van-tag) { background: #ff976a; color: #fff; border-color: #ff976a; }
:deep(.rl-high.van-tag) { background: #ee0a24; color: #fff; border-color: #ee0a24; }
:deep(.rl-critical.van-tag) { background: #000; color: #fff; border-color: #000; }
</style>
