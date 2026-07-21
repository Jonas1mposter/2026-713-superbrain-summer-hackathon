<template>
  <div>
    <van-cell-group v-if="list.length" inset class="mt">
      <div v-for="a in list" :key="a.id" class="account-row">
        <van-cell :title="a.name" :value="roleTag(a)" class="account-cell" :border="false">
          <template #label>
            <div class="cell-label">
              <span>{{ a.phone }}</span>
              <template v-if="a.type === 'student'">
                <span v-if="a.grade" class="sep">·</span>
                <span v-if="a.grade">{{ a.grade }}</span>
                <span v-if="a.needType" class="sep">·</span>
                <van-tag v-if="a.needType" type="primary" plain>{{ a.needType }}</van-tag>
              </template>
              <template v-if="a.type === 'mentor'">
                <span v-if="a.city" class="sep">·</span>
                <span v-if="a.city">{{ a.city }}</span>
                <span class="sep">·</span>
                <span class="student-count">{{ a.currentStudentCount ?? 0 }} 名学生</span>
                <van-tag
                  v-if="a.riskLevel && a.riskLevel !== 'low'"
                  :class="`rl-${a.riskLevel}`"
                  class="risk-tag"
                  round
                  size="mini"
                >{{ riskLabel(a.riskLevel) }}</van-tag>
              </template>
            </div>
          </template>
        </van-cell>
        <!-- Alpha 1.9.10：始终可见的按钮组（之前是滑动才显示，UI 不可发现） -->
        <div class="account-actions">
          <van-button
            size="mini"
            plain
            type="info"
            @click="showCard(a)"
          >详情</van-button>
          <van-button
            size="mini"
            plain
            type="primary"
            @click="onChangePwd(a.id, a.name)"
          >改密</van-button>
          <van-button
            size="mini"
            plain
            type="danger"
            @click="onDelete(a.id, a.name)"
          >删除</van-button>
        </div>
      </div>
    </van-cell-group>
    <van-empty v-else description="暂无数据" />

    <!-- Alpha 1.9.10：账号详情卡片弹窗（学生/导师通用） -->
    <van-dialog
      v-model:show="showDetail"
      :title="detailAcc ? `📋 ${detailAcc.type === 'mentor' ? '导师' : '学生'}详情 — ${detailAcc.name}` : ''"
      :width="'600px'"
      show-cancel-button
      cancel-button-text="关闭"
      confirm-button-text="复制全部"
      @confirm="copyDetail"
    >
      <div v-if="detailAcc" class="detail-card">
        <!-- 公共字段 -->
        <div class="dc-row"><span class="dc-k">手机号</span><span class="dc-v">{{ detailAcc.phone || '—' }}</span></div>
        <div class="dc-row"><span class="dc-k">姓名</span><span class="dc-v">{{ detailAcc.name || '—' }}</span></div>
        <div class="dc-row"><span class="dc-k">性别</span><span class="dc-v">{{ genderLabel(detailAcc.gender) }}</span></div>
        <div class="dc-row"><span class="dc-k">性格</span><span class="dc-v">{{ detailAcc.personality || '—' }}</span></div>
        <div class="dc-row"><span class="dc-k">微信号</span><span class="dc-v">{{ detailAcc.wechat || '—' }}</span></div>

        <!-- 学生专属字段 -->
        <template v-if="detailAcc.type === 'student'">
          <div class="dc-row"><span class="dc-k">年级</span><span class="dc-v">{{ detailAcc.grade || '—' }}</span></div>
          <div class="dc-row"><span class="dc-k">感兴趣方向</span><span class="dc-v">{{ detailAcc.interests?.join('、') || detailAcc.interests || '—' }}</span></div>
          <div class="dc-row"><span class="dc-k">学校</span><span class="dc-v">{{ detailAcc.school || '—' }}</span></div>
          <div class="dc-row"><span class="dc-k">需求类型</span><span class="dc-v">{{ detailAcc.needType || '—' }}</span></div>
          <div class="dc-row"><span class="dc-k">期望导师性别</span><span class="dc-v">{{ preferredGenderLabel(detailAcc.preferredMentorGender) }}</span></div>
          <div class="dc-row"><span class="dc-k">要求同地区</span><span class="dc-v">{{ detailAcc.preferredSameRegion ? '是' : '否' }}</span></div>
          <div class="dc-row"><span class="dc-k">所在地区</span><span class="dc-v">{{ detailAcc.region || '—' }}</span></div>
          <div class="dc-row"><span class="dc-k">期望时段</span><span class="dc-v">{{ (detailAcc.preferredSlots || []).join('、') || '—' }}</span></div>
          <div class="dc-row"><span class="dc-k">必需资质</span><span class="dc-v">{{ (detailAcc.requiredQualifications || []).join('、') || '—' }}</span></div>
          <div class="dc-row"><span class="dc-k">客服尺码</span><span class="dc-v">{{ detailAcc.tshirtSize || '—' }}</span></div>
          <div class="dc-row"><span class="dc-k">备注</span><span class="dc-v">{{ detailAcc.note || '—' }}</span></div>
        </template>

        <!-- 导师专属字段 -->
        <template v-if="detailAcc.type === 'mentor'">
          <div class="dc-row"><span class="dc-k">常住城市</span><span class="dc-v">{{ detailAcc.city || '—' }}</span></div>
          <div class="dc-row"><span class="dc-k">期望学员性别</span><span class="dc-v">{{ preferredGenderLabel(detailAcc.expectedStudentGender) }}</span></div>
          <div class="dc-row"><span class="dc-k">每月可用档位</span><span class="dc-v">{{ (detailAcc.monthlyAvailableSlots || []).join('、') || '—' }}</span></div>
          <div class="dc-row"><span class="dc-k">所属行业</span><span class="dc-v">{{ detailAcc.industry || '—' }}</span></div>
          <div class="dc-row"><span class="dc-k">可提供服务</span><span class="dc-v">{{ (detailAcc.serviceTypes || []).join('、') || '—' }}</span></div>
          <div class="dc-row"><span class="dc-k">专精领域</span><span class="dc-v">{{ (detailAcc as any).specialty || '—' }}</span></div>
          <div class="dc-row"><span class="dc-k">擅长领域标签</span><span class="dc-v">{{ (detailAcc.tags || []).join('、') || '—' }}</span></div>
          <div class="dc-row"><span class="dc-k">期望辅导区域</span><span class="dc-v">{{ detailAcc.region || '—' }}</span></div>
          <div class="dc-row"><span class="dc-k">可同时辅导</span><span class="dc-v">{{ (detailAcc as any).maxCapacity || '—' }} 人</span></div>
          <div class="dc-row"><span class="dc-k">擅长授课主题</span><span class="dc-v">{{ (detailAcc as any).teachingTopics || '—' }}</span></div>
          <div class="dc-row"><span class="dc-k">资质类型</span><span class="dc-v">{{ (detailAcc as any).qualification || '—' }}</span></div>
          <div class="dc-row"><span class="dc-k">毕业院校</span><span class="dc-v">{{ (detailAcc as any).mentorSchool || '—' }}</span></div>
          <div class="dc-row"><span class="dc-k">工作年限</span><span class="dc-v">{{ (detailAcc as any).workYears ?? '—' }} 年</span></div>
          <div class="dc-row"><span class="dc-k">所在机构</span><span class="dc-v">{{ (detailAcc as any).organization || '—' }}</span></div>
          <div class="dc-row"><span class="dc-k">年度时长上限</span><span class="dc-v">{{ (detailAcc as any).annualHoursCap ?? '—' }}</span></div>
          <div class="dc-row"><span class="dc-k">已带学生</span><span class="dc-v">{{ detailAcc.currentStudentCount ?? 0 }} 名</span></div>
          <div class="dc-row"><span class="dc-k">飞书用户ID</span><span class="dc-v">{{ (detailAcc as any).larkOpenId || '—' }}</span></div>
          <div class="dc-row"><span class="dc-k">客服尺码</span><span class="dc-v">{{ detailAcc.tshirtSize || '—' }}</span></div>
          <div class="dc-row"><span class="dc-k">备注</span><span class="dc-v">{{ detailAcc.note || '—' }}</span></div>
        </template>

        <div class="dc-row"><span class="dc-k">创建时间</span><span class="dc-v">{{ detailAcc.createdAt ? new Date(detailAcc.createdAt).toLocaleString('zh-CN') : '—' }}</span></div>
      </div>
    </van-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { showToast, showDialog } from 'vant'
import { adminApi, type AdminAccount } from '@/api/admin'

defineProps<{ list: AdminAccount[] }>()
const emit = defineEmits<{ refresh: [] }>()

const showDetail = ref(false)
const detailAcc = ref<AdminAccount | null>(null)

function roleTag(a: AdminAccount): string {
  const base = a.type === 'mentor' ? '导师' : '学生'
  const gender = a.gender === 'male' ? '♂' : a.gender === 'female' ? '♀' : ''
  return `${gender} ${base}`
}

function genderLabel(g?: string): string {
  if (g === 'male') return '男'
  if (g === 'female') return '女'
  if (g === 'other') return '其他'
  return g || '—'
}

function preferredGenderLabel(g?: string): string {
  if (g === 'any' || !g) return '不限'
  return genderLabel(g)
}

function riskLabel(l: string): string {
  return l === 'critical' ? '🚨 严重' : l === 'high' ? '🔴 高' : l === 'medium' ? '🟡 中' : '🟢 低'
}

function showCard(a: AdminAccount) {
  detailAcc.value = a
  showDetail.value = true
}

function copyDetail() {
  if (!detailAcc.value) return
  const a = detailAcc.value
  const isMentor = a.type === 'mentor'
  const lines = [
    `📋 ${isMentor ? '导师' : '学生'}详情 — ${a.name}`,
    `━━━━━━━━━━━━━━━━━━━━━`,
    `手机号：${a.phone || '—'}`,
    `姓名：${a.name || '—'}`,
    `性别：${genderLabel(a.gender)}`,
    `性格：${a.personality || '—'}`,
    `微信号：${a.wechat || '—'}`,
  ]
  if (isMentor) {
    lines.push(
      `常住城市：${a.city || '—'}`,
      `期望学员性别：${preferredGenderLabel(a.expectedStudentGender)}`,
      `每月可用档位：${(a.monthlyAvailableSlots || []).join('、') || '—'}`,
      `所属行业：${a.industry || '—'}`,
      `可提供服务：${(a.serviceTypes || []).join('、') || '—'}`,
      `专精领域：${(a as any).specialty || '—'}`,
      `擅长领域标签：${(a.tags || []).join('、') || '—'}`,
      `期望辅导区域：${a.region || '—'}`,
      `可同时辅导：${(a as any).maxCapacity || '—'} 人`,
      `擅长授课主题：${(a as any).teachingTopics || '—'}`,
      `资质类型：${(a as any).qualification || '—'}`,
      `毕业院校：${(a as any).mentorSchool || '—'}`,
      `工作年限：${(a as any).workYears ?? '—'} 年`,
      `所在机构：${(a as any).organization || '—'}`,
      `年度时长上限：${(a as any).annualHoursCap ?? '—'}`,
      `已带学生：${a.currentStudentCount ?? 0} 名`,
      `飞书用户ID：${(a as any).larkOpenId || '—'}`,
      `客服尺码：${a.tshirtSize || '—'}`,
      `备注：${a.note || '—'}`,
    )
  } else {
    lines.push(
      `年级：${a.grade || '—'}`,
      `感兴趣方向：${Array.isArray(a.interests) ? a.interests.join('、') : (a.interests || '—')}`,
      `学校：${a.school || '—'}`,
      `需求类型：${a.needType || '—'}`,
      `期望导师性别：${preferredGenderLabel(a.preferredMentorGender)}`,
      `要求同地区：${a.preferredSameRegion ? '是' : '否'}`,
      `所在地区：${a.region || '—'}`,
      `期望时段：${(a.preferredSlots || []).join('、') || '—'}`,
      `必需资质：${(a.requiredQualifications || []).join('、') || '—'}`,
      `客服尺码：${a.tshirtSize || '—'}`,
      `备注：${a.note || '—'}`,
    )
  }
  lines.push(
    `创建时间：${a.createdAt ? new Date(a.createdAt).toLocaleString('zh-CN') : '—'}`,
    `━━━━━━━━━━━━━━━━━━━━━`,
  )
  navigator.clipboard.writeText(lines.join('\n')).then(
    () => showToast('已复制到剪贴板'),
    () => showToast('复制失败，请手动复制'),
  )
}

function onDelete(id: string, name: string) {
  showDialog({
    title: '删除白名单账号',
    message: `确认删除「${name}」？该账号将无法再登录，历史配对记录会保留但显示为已删除账号。`,
    showCancelButton: true,
    confirmButtonText: '确认删除',
    confirmButtonColor: '#ee0a24',
  })
    .then(async () => {
      try {
        await adminApi.deleteAccount(id)
        showToast('已删除')
        emit('refresh')
      } catch { /* */ }
    })
    .catch(() => { /* 取消 */ })
}

async function onChangePwd(id: string, name: string) {
  try {
    const { value } = await showDialog({
      title: `修改「${name}」的密码`,
      message: '',
      showCancelButton: true,
      confirmButtonText: '下一步',
      cancelButtonText: '取消',
      prompt: '',
      beforeClose: async (action) => {
        if (action !== 'confirm') return true
        const v = (document.querySelector('.van-dialog__input') as HTMLInputElement)?.value || ''
        if (!v || v.length < 6) {
          showToast('新密码至少 6 位')
          return false
        }
        try {
          await adminApi.changeAnyPassword(id, v)
          showToast('已修改')
          return true
        } catch {
          return false
        }
      },
    })
  } catch { /* 取消 */ }
}
</script>

<style scoped>
.mt { margin-top: 12px; }

/* Alpha 1.9.10：白名单每条记录 = 信息 cell + 右侧固定按钮组（始终可见） */
.account-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 12px;
  border-bottom: 1px solid #ebedf0;
}
.account-row:last-child { border-bottom: none; }
.account-cell {
  flex: 1;
  min-width: 0;
  padding: 8px 0;
  background: transparent;
}
.account-cell :deep(.van-cell__title) {
  flex: 0 0 auto;
  margin-right: 8px;
  font-weight: 500;
}
.account-actions {
  display: flex;
  gap: 4px;
  flex-shrink: 0;
}

.cell-label {
  font-size: 12px;
  color: #969799;
  display: flex;
  align-items: center;
  gap: 2px;
  flex-wrap: wrap;
}
.cell-label .sep { color: #c8c9cc; }
.cell-label .student-count { color: #1989fa; }
.risk-tag { margin-left: 6px; }
:deep(.rl-medium.van-tag) { background: #ff976a; color: #fff; border: none; }
:deep(.rl-high.van-tag) { background: #ee0a24; color: #fff; border: none; }
:deep(.rl-critical.van-tag) { background: #000; color: #fff; border: none; }

/* Alpha 1.9.10：学生详情卡片 */
.detail-card {
  padding: 12px 20px 20px;
  max-height: 60vh;
  overflow-y: auto;
}
.dc-row {
  display: flex;
  align-items: flex-start;
  padding: 6px 0;
  border-bottom: 1px dashed #f2f2f2;
  font-size: 13px;
  line-height: 1.5;
}
.dc-row:last-child { border-bottom: none; }
.dc-k {
  min-width: 80px;
  color: #999;
  flex-shrink: 0;
}
.dc-v { color: #333; word-break: break-all; }

/* 移动端按钮组更紧凑 */
@media (max-width: 640px) {
  .account-row { gap: 4px; padding: 4px 8px; }
  .account-actions { gap: 2px; }
}
</style>
