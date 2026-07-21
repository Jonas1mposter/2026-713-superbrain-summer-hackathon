<template>
  <div class="page">
    <van-notice-bar v-if="result" :text="`${result.student.name}，AI 为你精选了前 ${result.matches.length} 位导师，请从中选择 1 位${result.vetoes?.length ? `（另有 ${result.vetoes.length} 位因硬条件被一票否决）` : ''}`" />

    <van-cell-group v-if="result" inset title="你的档案" class="mt">
      <van-cell :title="result.student.name" :label="result.student.goal">
        <template #icon><span class="avatar">{{ result.student.avatar }}</span></template>
        <template #value>
          <van-tag v-for="t in result.student.interests" :key="t" plain type="primary" style="margin-left:4px">{{ t }}</van-tag>
        </template>
        <template #label>
          <div class="meta">
            <span v-if="result.student.grade">{{ result.student.grade }}</span>
            <span v-if="result.student.needType" class="sep">·</span>
            <van-tag v-if="result.student.needType" plain type="primary">{{ result.student.needType }}</van-tag>
            <span v-if="result.student.personality" class="sep">·</span>
            <span v-if="result.student.personality" style="color:#969799">{{ result.student.personality }}</span>
          </div>
        </template>
      </van-cell>
    </van-cell-group>

    <van-cell-group v-if="result && result.rationale" inset title="AI 动态权重（基于历史样本实时推导）" class="mt">
      <van-cell :title="result.rationale" label="Weights">
        <template #label>
          <div class="reasons">
            <van-tag v-for="(val, key) in result.weights" :key="key" plain type="success" class="reason">
              {{ labelOf(key) }} {{ Math.round(val * 100) }}
            </van-tag>
          </div>
        </template>
      </van-cell>
    </van-cell-group>

    <van-cell-group v-if="result && result.matches.length" inset title="AI 匹配推荐 · 请从中选择 1 位导师" class="mt">
      <van-cell
        v-for="m in result.matches"
        :key="m.mentor.id"
        :title="m.mentor.name"
        :label="(m.mentor.domains || []).join(' · ')"
      >
        <template #icon><span class="avatar">{{ m.mentor.avatar }}</span></template>
        <template #value>
          <van-tag :type="m.score >= 90 ? 'success' : m.score >= 80 ? 'primary' : 'warning'">
            {{ m.score }}
          </van-tag>
        </template>
        <template #label>
          <div class="reasons">
            <van-tag v-for="(r, i) in m.reasons" :key="i" plain type="primary" class="reason">{{ r }}</van-tag>
          </div>
          <div class="meta" style="margin-top:4px">
            <span v-if="m.mentor.industry" style="color:#1989fa">{{ m.mentor.industry }}</span>
            <span v-if="m.mentor.city" class="sep">·</span>
            <span v-if="m.mentor.city" style="color:#969799">{{ m.mentor.city }}</span>
            <span v-if="(m.mentor.serviceTypes || []).length" class="sep">·</span>
            <span v-if="(m.mentor.serviceTypes || []).length" style="color:#07c160">{{ (m.mentor.serviceTypes || []).join(' / ') }}</span>
          </div>
          <div class="select-row">
            <van-button
              size="small"
              :type="selectedMentorId === m.mentor.id ? 'default' : 'primary'"
              :disabled="selectedMentorId !== null && selectedMentorId !== m.mentor.id"
              @click="onSelect(m.mentor.id)"
            >
              {{ selectedMentorId === m.mentor.id ? '✓ 已选择' : '选择这位导师' }}
            </van-button>
          </div>
        </template>
      </van-cell>
    </van-cell-group>

    <van-cell-group v-if="result && selectedMentorId" inset class="mt">
      <van-cell title="已选导师" :label="`等待管理员审核确认中，审核通过后导师会与你联系`">
        <template #value>
          <van-tag type="success">审核中</van-tag>
        </template>
      </van-cell>
    </van-cell-group>

    <van-cell-group v-if="result && result.vetoes && result.vetoes.length" inset title="被一票否决的导师（硬条件不满足）" class="mt">
      <van-cell
        v-for="v in result.vetoes"
        :key="v.mentor.id"
        :title="v.mentor.name"
        :label="(v.mentor.domains || []).join(' · ')"
      >
        <template #icon><span class="avatar">{{ v.mentor.avatar }}</span></template>
        <template #value>
          <van-tag type="danger">一票否决</van-tag>
        </template>
        <template #label>
          <div class="reasons">
            <van-tag v-for="(r, i) in v.reasons" :key="i" plain type="danger" class="reason">{{ r }}</van-tag>
          </div>
        </template>
      </van-cell>
    </van-cell-group>

    <van-empty v-if="!loading && !result" description="暂无匹配数据" />
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { showConfirmDialog, showToast } from 'vant'
import { mentorApi, type StudentMatchResult } from '@/api/mentor'

const result = ref<StudentMatchResult | null>(null)
const loading = ref(true)
const selecting = ref(false)
const selectedMentorId = ref<string | null>(null)

// v3 维度标签
const WEIGHT_LABELS: Record<string, string> = {
  industry: '行业契合',
  need: '需求匹配',
  service: '服务匹配',
  personality: '性格契合',
  rating: '导师评分',
  capacity: '带教余量',
  region: '地域匹配',
  time: '时间匹配',
  qualification: '资质匹配',
}
function labelOf(key: string): string {
  return WEIGHT_LABELS[key] || key
}

async function onSelect(mentorId: string) {
  if (selecting.value) return
  try {
    await showConfirmDialog({
      title: '确认选择这位导师？',
      message: '选择后需等待管理员审核确认，审核通过导师才会与你联系。',
      confirmButtonText: '确认选择',
      cancelButtonText: '再看看',
    })
  } catch {
    return // 用户取消
  }
  selecting.value = true
  try {
    const r = await mentorApi.selectMentor(mentorId)
    selectedMentorId.value = r.data.selectedMentorId
    showToast('已选择，等待管理员审核')
  } catch (e: any) {
    showToast('选择失败：' + (e?.response?.data?.message || e?.message || e))
  } finally {
    selecting.value = false
  }
}

async function load() {
  try {
    const r = await mentorApi.matches()
    result.value = r.data
    selectedMentorId.value = r.data.selectedMentorId || null
  } catch {
    // 401 → 路由守卫会跳登录
  } finally {
    loading.value = false
  }
}
onMounted(load)
</script>

<style scoped>
.page { padding-bottom: 12px; }
.mt { margin-top: 12px; }
.avatar { font-size: 28px; margin-right: 10px; align-self: center; }
.reasons { margin-top: 6px; display: flex; flex-wrap: wrap; gap: 4px; }
.reason { margin: 0; }
.meta { display: flex; align-items: center; flex-wrap: wrap; gap: 2px; font-size: 12px; }
.meta .sep { color: #c8c9cc; }
.select-row { margin-top: 10px; }
</style>
