<template>
  <div class="page">
    <!-- 顶部操作条 -->
    <div class="toolbar">
      <div class="toolbar-title">导师风险评估</div>
      <div class="toolbar-actions">
        <van-button size="small" icon="replay" :loading="recomputing" @click="onRecompute">重新计算</van-button>
        <van-button size="small" type="primary" icon="refresh" :loading="loading" @click="load">刷新</van-button>
      </div>
    </div>

    <!-- 图例 -->
    <div class="legend">
      <span class="lg"><i class="dot low"></i>低</span>
      <span class="lg"><i class="dot medium"></i>中</span>
      <span class="lg"><i class="dot high"></i>高</span>
      <span class="lg"><i class="dot critical"></i>严重</span>
      <span class="lg-tip">评分 = 10×违法 + 5×缺课 + 3×态度 + 1×其他</span>
    </div>

    <div v-if="loading" class="loading">加载中…</div>
    <van-empty v-else-if="!list.length" description="暂无导师数据" />

    <div v-else class="risk-list">
      <div
        v-for="m in list"
        :key="m.id"
        class="risk-card"
        :class="`lvl-${m.riskLevel}`"
      >
        <div class="rc-head">
          <span class="rc-avatar">{{ m.avatar || '👤' }}</span>
          <div class="rc-id">
            <div class="rc-name">
              {{ m.name }}
              <van-tag :class="`rl-${m.riskLevel}`" round size="medium">
                {{ riskLabel(m.riskLevel) }}
              </van-tag>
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
          <span v-if="m.riskUpdatedAt" class="rc-foot-time">最近评估：{{ formatTime(m.riskUpdatedAt) }}</span>
          <!-- Alpha 1.9.10 修复：封号按钮与"评估时间"解耦，所有导师都应可见（之前被 v-if 包住，未评估的导师按钮消失） -->
          <van-button
            size="mini"
            type="danger"
            plain
            class="rc-ban"
            @click="onBan(m)"
          >封号处理</van-button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { showToast, showDialog } from 'vant'
import { adminApi } from '@/api/admin'

type RiskLevel = 'low' | 'medium' | 'high' | 'critical'

interface MentorRisk {
  id: string
  name: string
  avatar: string
  city: string
  complaintOther: number
  complaintIllegal: number
  complaintAbsence: number
  complaintAttitude: number
  riskScore: number
  riskLevel: RiskLevel
  riskUpdatedAt: number
}

const list = ref<MentorRisk[]>([])
const loading = ref(false)
const recomputing = ref(false)

function riskLabel(l: RiskLevel): string {
  return l === 'critical' ? '🚨 严重' : l === 'high' ? '🔴 高' : l === 'medium' ? '🟡 中' : '🟢 低'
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
    const r = await adminApi.mentorRiskList()
    list.value = r.data?.list || []
  } catch {
    list.value = []
  } finally {
    loading.value = false
  }
}

async function onRecompute() {
  recomputing.value = true
  try {
    const r = await adminApi.recomputeMentorRisk()
    showToast(`已重算 ${r.data?.recomputed ?? 0} 位导师`)
    await load()
  } catch (e: any) {
    showToast('重算失败：' + (e?.response?.data?.message || e?.message))
  } finally {
    recomputing.value = false
  }
}

async function onBan(m: MentorRisk) {
  try {
    await showDialog({
      title: `封禁 ${m.name}`,
      message: `确认将该导师移出白名单？其未处理的投诉将一并标记为已封号。`,
      showCancelButton: true,
      confirmButtonText: '确认封禁',
      confirmButtonColor: '#ee0a24',
    })
  } catch {
    return
  }
  try {
    await adminApi.banWithComplaints(m.id)
    showToast('已封禁并归档投诉')
    await load()
  } catch (e: any) {
    showToast('操作失败：' + (e?.response?.data?.message || e?.message))
  }
}

onMounted(load)
</script>

<style scoped>
.page { padding-bottom: 16px; }
.toolbar {
  display: flex; align-items: center; justify-content: space-between;
  padding: 12px 16px; background: #fff; border-bottom: 1px solid #ebedf0;
  position: sticky; top: 0; z-index: 10;
}
.toolbar-title { font-size: 16px; font-weight: 600; }
.toolbar-actions { display: flex; gap: 8px; }
.legend {
  display: flex; flex-wrap: wrap; align-items: center; gap: 12px;
  padding: 10px 16px; font-size: 12px; color: #646566; background: #f7f8fa;
}
.lg { display: inline-flex; align-items: center; gap: 4px; }
.dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; }
.dot.low { background: #07c160; }
.dot.medium { background: #ff976a; }
.dot.high { background: #ee0a24; }
.dot.critical { background: #000; }
.lg-tip { color: #969799; }

.risk-list { padding: 12px 12px 0; display: flex; flex-direction: column; gap: 12px; }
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

.rc-breakdown {
  display: grid; grid-template-columns: repeat(4, 1fr);
  gap: 8px; margin-top: 14px;
}
.bd-item {
  background: #f7f8fa; border-radius: 8px; padding: 8px 4px;
  text-align: center; opacity: 0.55;
}
.bd-item.active { opacity: 1; background: #fff7e8; }
.bd-num { display: block; font-size: 18px; font-weight: 700; color: #323233; }
.bd-label { font-size: 11px; color: #646566; }

.rc-foot {
  margin-top: 12px; padding-top: 10px; border-top: 1px solid #f2f3f5;
  font-size: 12px; color: #969799; display: flex; align-items: center;
}
.rc-foot-time { flex: 1; }
.rc-ban { margin-left: auto; }

/* 风险等级 tag 配色 */
:deep(.rl-low.van-tag) { background: #07c160; color: #fff; border-color: #07c160; }
:deep(.rl-medium.van-tag) { background: #ff976a; color: #fff; border-color: #ff976a; }
:deep(.rl-high.van-tag) { background: #ee0a24; color: #fff; border-color: #ee0a24; }
:deep(.rl-critical.van-tag) { background: #000; color: #fff; border-color: #000; }

.loading { padding: 40px; text-align: center; color: #969799; }
</style>
