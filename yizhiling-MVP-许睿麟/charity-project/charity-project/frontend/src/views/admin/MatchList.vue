<template>
  <div>
    <div v-if="!list.length" class="empty">
      <van-empty description="暂无数据" />
    </div>
    <div v-else class="list">
      <div v-for="m in list" :key="m.id" class="card">
        <div class="card-head" @click="toggle(m.id)">
          <span class="avatar">{{ m.mentor?.avatar || '🧑‍🏫' }}</span>
          <div class="title">
            <div class="line1">
              <span class="name">{{ m.studentName }}</span>
              <span class="arrow">→</span>
              <span class="name">{{ m.mentorName }}</span>
            </div>
            <div class="line2">
              <span v-if="m.rank" class="rank-badge" :class="rankClass(m.rank)">#{{ m.rank }}</span>
              <van-tag :type="m.score >= 80 ? 'success' : m.score >= 60 ? 'primary' : 'warning'">分 {{ m.score }}</van-tag>
              <!-- V1.9.29 / PRD v2 §7：三级展示（strong/consider/caution） -->
              <van-tag v-if="m.score >= 80" type="success" plain size="mini">强推荐</van-tag>
              <van-tag v-else-if="m.score >= 60" type="primary" plain size="mini">可考虑</van-tag>
              <van-tag v-else type="warning" plain size="mini">不建议</van-tag>
              <span class="reasons-short">{{ m.reasons.slice(0, 2).join(' · ') }}</span>
            </div>
          </div>
          <div class="head-right" @click.stop="$emit('change-status', m.id)">
            <van-button size="mini" type="default" style="margin-right: 6px">改状态</van-button>
            <van-icon :name="expandedId === m.id ? 'arrow-up' : 'arrow-down'" @click.stop="toggle(m.id)" />
          </div>
        </div>

        <div v-if="expandedId === m.id" class="card-body">
          <!-- 9 维特征对比 -->
          <div class="dim-block">
            <div class="dim-title">9 维特征对比</div>
            <div v-for="dim in dims" :key="dim.key" class="dim-row">
              <div class="dim-label">{{ dim.label }}</div>
              <div class="dim-bars">
                <div class="bar student" :title="`案主侧：${formatVal(m.student, dim.key)}`">
                  <div class="bar-fill" :style="{ width: barStudent(m.student, dim.key, m) }"></div>
                  <span class="bar-text">{{ formatVal(m.student, dim.key) }}</span>
                </div>
                <div class="bar mentor" :title="`导师侧：${formatVal(m.mentor, dim.key)}`">
                  <div class="bar-fill" :style="{ width: barMentor(m.student, m.mentor, dim.key, m) }"></div>
                  <span class="bar-text">{{ formatVal(m.mentor, dim.key) }}</span>
                </div>
              </div>
              <div class="dim-status">
                <van-tag v-if="dimStatus(m.student, m.mentor, dim.key, m) === 'good'" type="success">✓</van-tag>
                <van-tag v-else-if="dimStatus(m.student, m.mentor, dim.key, m) === 'bad'" type="danger">✗</van-tag>
                <van-tag v-else type="warning">~</van-tag>
              </div>
            </div>
            <div class="dim-legend">
              <span><span class="dot student"></span>案主侧</span>
              <span><span class="dot mentor"></span>导师侧</span>
              <span class="hint">✓ 对齐 / ✗ 硬条件不通过 / ~ 部分偏差</span>
            </div>
          </div>

          <!-- Alpha 1.9.17：各维度得分明细 -->
          <div v-if="m.dimScores" class="block">
            <div class="block-title">📊 各维度得分</div>
            <div class="dim-score-grid">
              <div v-for="(score, key) in m.dimScores" :key="key" class="ds-item">
                <span class="ds-label">{{ dimLabelMap[key] || key }}</span>
                <span :class="['ds-score', score >= 10 ? 'high' : score >= 5 ? 'mid' : 'low']">{{ score }}</span>
              </div>
            </div>
          </div>

          <!-- 案主需求 vs 导师特征 -->
          <div class="block">
            <div class="block-title">案主需求</div>
            <div class="kv">
              <span class="k">所在地</span><span class="v">{{ m.student?.region || '未指定' }}</span>
              <span class="k">性别</span><span class="v">{{ genderLabel(m.student?.gender) }}</span>
              <span class="k">年级</span><span class="v">{{ m.student?.grade || '—' }}</span>
              <span class="k">性格</span><span class="v">{{ m.student?.personality || '—' }}</span>
              <span class="k">需求类型</span><span class="v">{{ m.student?.needType || '—' }}</span>
              <span class="k">期望时段</span><span class="v">{{ (m.student?.preferredSlots || []).join(' / ') || '未指定' }}</span>
              <span class="k">必需资质</span><span class="v">{{ (m.student?.requiredQualifications || []).join(' / ') || '无特殊要求' }}</span>
              <span class="k">诉求</span><span class="v">{{ m.student?.goal || '—' }}</span>
              <span class="k">兴趣</span><span class="v">{{ (m.student?.interests || []).join(' / ') || '—' }}</span>
            </div>
          </div>

          <div class="block">
            <div class="block-title">导师特征</div>
            <div class="kv">
              <span class="k">服务地域</span><span class="v">{{ m.mentor?.region || '线上' }}</span>
              <span class="k">常住城市</span><span class="v">{{ m.mentor?.city || '—' }}</span>
              <span class="k">性别</span><span class="v">{{ genderLabel(m.mentor?.gender) }}</span>
              <span class="k">已配学生</span><span class="v">{{ m.mentor?.currentStudentCount ?? '—' }}</span>
              <span class="k">可服务时段</span><span class="v">{{ (m.mentor?.availableSlots || []).join(' / ') || '未指定' }}</span>
              <span class="k">资质</span><span class="v">{{ (m.mentor?.qualifications || []).join(' / ') || '无' }}</span>
              <span class="k">评分</span><span class="v">{{ m.mentor?.rating ?? '—' }}</span>
              <span class="k">余量</span><span class="v">{{ m.mentor?.capacity ?? '—' }} / {{ m.mentor?.maxCapacity ?? '—' }}</span>
              <span class="k">领域</span><span class="v">{{ (m.mentor?.domains || []).join(' / ') || '—' }}</span>
              <span class="k">标签</span><span class="v">{{ (m.mentor?.tags || []).join(' / ') || '—' }}</span>
            </div>
          </div>

          <!-- 匹配亮点 -->
          <div class="block">
            <div class="block-title">匹配亮点</div>
            <div class="reasons">
              <van-tag v-for="(r, i) in m.reasons" :key="i" plain type="primary" class="reason">{{ r }}</van-tag>
            </div>
          </div>

          <!-- 状态 -->
          <div class="status-line">
            <van-tag :type="m.status === 'approved' ? 'success' : m.status === 'rejected' ? 'danger' : m.status === 'completed' ? 'primary' : 'warning'">
              {{ m.status === 'approved' ? '已通过' : m.status === 'rejected' ? '已驳回' : m.status === 'completed' ? '已完成' : '待审核' }}
            </van-tag>
            <span v-if="m.status !== 'pending'" class="reviewer">by {{ m.reviewedBy || 'admin' }} · {{ formatTime(m.reviewedAt) }}</span>
          </div>
          <!-- 操作 -->
          <div v-if="showActions" class="actions">
            <van-button size="small" type="success" block @click="$emit('change-status', m.id)">改状态</van-button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import type { AdminMatch, MatchStudent, MatchMentor } from '@/api/admin'

defineProps<{ list: AdminMatch[]; showActions?: boolean }>()
defineEmits<{ approve: [id: string]; reject: [id: string]; 'change-status': [id: string] }>()

const expandedId = ref<string | null>(null)
function toggle(id: string) {
  expandedId.value = expandedId.value === id ? null : id
}

// 9 维可视化用的维度定义（v3：career/industry/major 合并为 industry，新增 need/service）
const dims: { key: string; label: string }[] = [
  { key: 'industry', label: '行业契合' },
  { key: 'need', label: '需求匹配' },
  { key: 'service', label: '服务匹配' },
  { key: 'personality', label: '性格契合' },
  { key: 'rating', label: '导师评分' },
  { key: 'capacity', label: '带教余量' },
  { key: 'region', label: '地域' },
  { key: 'time', label: '时间' },
  { key: 'qualification', label: '资质' },
]

// Alpha 1.9.17：dimScores 中文标签映射
const dimLabelMap: Record<string, string> = {
  industry: '行业', need: '需求', service: '服务',
  personality: '性格', rating: '评分', capacity: '余量',
  region: '地域', time: '时间', qualification: '资质',
}

// 简单把每维映射成 0-100% 展示
function ratioStudent(s: MatchStudent | undefined, key: string, m: AdminMatch): number {
  // 有真实维度分时：用 dims 中对应值 * 100
  if (m.dimensions) {
    const d = m.dimensions as any
    if (typeof d[key] === 'number') return Math.round(d[key] * 100)
  }
  if (!s) return 0
  return 50
}
function ratioMentor(s: MatchStudent | undefined, mentor: MatchMentor | undefined, key: string, m: AdminMatch): number {
  // 有真实维度分时：用 dims 中对应值 * 100
  if (m.dimensions) {
    const d = m.dimensions as any
    if (typeof d[key] === 'number') return Math.round(d[key] * 100)
  }
  if (!mentor) return 0
  switch (key) {
    case 'rating':
      return Math.max(0, Math.min(100, ((mentor.rating ?? 3) - 3) * 50)) // 3→0, 5→100
    case 'capacity':
      return Math.max(0, Math.min(100, ((mentor.capacity ?? 0) / Math.max(1, mentor.maxCapacity ?? mentor.capacity ?? 3)) * 100))
    case 'region': {
      if (!mentor.region || mentor.region === '线上') return 100
      if (!s?.region) return 50
      return mentor.region === s.region ? 100 : 0
    }
    case 'time': {
      const sSlots = s?.preferredSlots || []
      const mSlots = mentor.availableSlots || []
      if (!sSlots.length || !mSlots.length) return 50
      return sSlots.some((t) => mSlots.includes(t)) ? 100 : 0
    }
    case 'qualification': {
      const req = s?.requiredQualifications || []
      if (!req.length) return 50
      const missing = req.filter((q) => !(mentor.qualifications || []).includes(q)).length
      return missing === 0 ? 100 : 0
    }
    default:
      return 50 // 软维度 4 个没有显式数值，留中性条
  }
}

function barStudent(s: MatchStudent | undefined, key: string, match: AdminMatch) {
  return ratioStudent(s, key, match) + '%'
}
function barMentor(s: MatchStudent | undefined, mentor: MatchMentor | undefined, key: string, match: AdminMatch) {
  return ratioMentor(s, mentor, key, match) + '%'
}

function formatVal(s: MatchStudent | MatchMentor | undefined, _key: string): string {
  if (!s) return '—'
  switch (_key) {
    case 'rating': return ((s as MatchMentor).rating ?? '—').toString()
    case 'capacity': {
      const m = s as MatchMentor
      return `${m.capacity ?? '—'}/${m.maxCapacity ?? '—'}`
    }
    case 'region': {
      const r = (s as MatchStudent | MatchMentor).region
      return r || '未指定'
    }
    case 'time': {
      const v = (s as MatchStudent).preferredSlots || (s as MatchMentor).availableSlots
      return (v || []).join('/') || '未指定'
    }
    case 'qualification': {
      const m = s as MatchMentor
      return (m.qualifications || []).join('/') || '无'
    }
    default: return '—'
  }
}

function dimStatus(s: MatchStudent | undefined, m: MatchMentor | undefined, key: string, match: AdminMatch): 'good' | 'bad' | 'mid' {
  if (!m && !match.dimensions) return 'mid'
  // 有真实维度分
  if (match.dimensions) {
    const d = match.dimensions as any
    const val = typeof d[key] === 'number' ? d[key] : 0.5
    if (val >= 0.8) return 'good'
    if (val <= 0.2) return 'bad'
    return 'mid'
  }
  if (!m) return 'mid'
  if (key === 'region' || key === 'time' || key === 'qualification') {
    const r = ratioMentor(s, m, key, match)
    if (r >= 100) return 'good'
    if (r <= 0) return 'bad'
    return 'mid'
  }
  // 软维度：4 个只看导师条是否 ≥50%
  const r = ratioMentor(s, m, key, match)
  if (r >= 70) return 'good'
  if (r <= 30) return 'bad'
  return 'mid'
}

function formatTime(ts?: number): string {
  if (!ts) return ''
  const d = new Date(ts)
  const pad = (n: number) => n.toString().padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function rankClass(rank: number): string {
  if (rank === 1) return 'rank-1'
  if (rank === 2) return 'rank-2'
  if (rank === 3) return 'rank-3'
  return ''
}

function genderLabel(g?: string): string {
  if (g === 'male') return '男'
  if (g === 'female') return '女'
  if (g === 'other') return '其他'
  return '—'
}
</script>

<style scoped>
.empty { padding-top: 32px; }
.list { padding: 8px 12px 80px; }
.card {
  background: #fff;
  border-radius: 8px;
  margin-bottom: 10px;
  overflow: hidden;
}
.card-head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 14px;
  cursor: pointer;
}
.avatar { font-size: 28px; }
.title { flex: 1; min-width: 0; }
.line1 { font-size: 15px; font-weight: 600; color: #323233; }
.line1 .arrow { margin: 0 4px; color: #969799; font-weight: 400; }
.line2 { margin-top: 4px; display: flex; align-items: center; gap: 6px; }
.reasons-short { font-size: 12px; color: #969799; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rank-badge {
  display: inline-block;
  font-size: 11px;
  font-weight: 700;
  padding: 0 5px;
  border-radius: 4px;
  line-height: 18px;
}
.rank-badge.rank-1 { background: #ffe082; color: #e6a800; }
.rank-badge.rank-2 { background: #e0e0e0; color: #757575; }
.rank-badge.rank-3 { background: #ffe0b2; color: #e65100; }
.head-right { color: #969799; }

.card-body {
  padding: 0 14px 14px;
  border-top: 1px solid #f2f3f5;
}

/* 9 维 */
.dim-block {
  margin: 12px 0;
  padding: 10px;
  background: #f7f8fa;
  border-radius: 6px;
}
.dim-title { font-size: 13px; font-weight: 600; color: #323233; margin-bottom: 8px; }
.dim-row {
  display: grid;
  grid-template-columns: 70px 1fr 28px;
  gap: 6px;
  align-items: center;
  margin: 4px 0;
}
.dim-label { font-size: 12px; color: #646566; }
.dim-bars { display: flex; flex-direction: column; gap: 2px; }
.bar {
  position: relative;
  height: 14px;
  background: #ebedf0;
  border-radius: 3px;
  overflow: hidden;
}
.bar-fill {
  height: 100%;
  border-radius: 3px;
  transition: width 0.3s ease;
}
.bar.student .bar-fill { background: #1989fa; }
.bar.mentor .bar-fill { background: #07c160; }
.bar-text {
  position: absolute;
  top: 0; left: 4px; right: 4px;
  font-size: 10px;
  line-height: 14px;
  color: #fff;
  text-shadow: 0 0 2px rgba(0,0,0,0.3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.dim-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  font-size: 11px;
  color: #969799;
  margin-top: 6px;
  padding-top: 6px;
  border-top: 1px dashed #ebedf0;
}
.dim-legend .dot {
  display: inline-block;
  width: 8px; height: 8px;
  border-radius: 50%;
  margin-right: 3px;
  vertical-align: middle;
}
.dim-legend .dot.student { background: #1989fa; }
.dim-legend .dot.mentor { background: #07c160; }
.dim-legend .hint { flex: 1 0 100%; }

/* 案主/导师 kv */
.block { margin-top: 12px; }
.block-title { font-size: 13px; font-weight: 600; color: #323233; margin-bottom: 6px; }
.kv {
  display: grid;
  grid-template-columns: 70px 1fr;
  gap: 4px 8px;
  font-size: 12px;
  line-height: 1.6;
}
.kv .k { color: #969799; }
.kv .v { color: #323233; word-break: break-all; }

/* Alpha 1.9.17：各维度得分网格 */
.dim-score-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
}
.ds-item {
  background: #f7f8fa;
  border-radius: 6px;
  padding: 6px 8px;
  text-align: center;
}
.ds-label { display: block; font-size: 11px; color: #969799; margin-bottom: 2px; }
.ds-score { font-size: 16px; font-weight: 700; }
.ds-score.high { color: #07c160; }
.ds-score.mid { color: #ff976a; }
.ds-score.low { color: #ee0a24; }

/* 匹配亮点 */
.reasons { display: flex; flex-wrap: wrap; gap: 4px; }
.reason { margin: 0; }

/* 操作 */
.actions { margin-top: 14px; }

.status-line {
  margin-top: 10px;
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  color: #969799;
}
.reviewer { color: #969799; }

/* 移动端 */
@media (max-width: 375px) {
  .list { padding: 8px 8px 80px; }
  .card-head { padding: 10px 12px; gap: 8px; }
  .card-body { padding: 0 12px 12px; }
  .dim-row { grid-template-columns: 56px 1fr 24px; }
  .kv { grid-template-columns: 56px 1fr; }
  .dim-label { font-size: 11px; }
  .line1 { font-size: 14px; }
  .avatar { font-size: 24px; }
}
</style>
