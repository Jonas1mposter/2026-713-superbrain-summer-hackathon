<template>
  <div class="weight-config">
    <!-- 顶部操作栏 -->
    <div class="weight-header">
      <div class="weight-summary">
        <span class="wc-mode">模式：{{ usingDefault ? '默认权重' : '自定义权重' }}</span>
        <span class="wc-sum">总和：<strong>{{ total.toFixed(4) }}</strong></span>
        <span :class="['wc-badge', sumValid ? 'valid' : 'invalid']">
          {{ sumValid ? '✓ 归一' : '✗ 偏离' }}
        </span>
        <span class="wc-threshold">阈值：强推≥<strong>{{ strongMin }}</strong> / 谨慎≤<strong>{{ cautionMax }}</strong></span>
      </div>
      <div class="weight-actions">
        <van-button size="small" icon="aim" type="primary" plain :loading="aiLoading" @click="onAIAnalysis">
          AI 分析
        </van-button>
        <van-button size="small" icon="refresh" :loading="loading" @click="loadConfig">刷新</van-button>
      </div>
    </div>

    <!-- 加载中 -->
    <div v-if="loading" class="loading"><van-loading size="24" /> 加载中...</div>

    <!-- 9 维权重滑条 -->
    <div v-else class="weight-list">
      <div v-for="dim in dimOrder" :key="dim" class="weight-item">
        <div class="wi-top">
          <span class="wi-label">{{ dimLabels[dim] }}</span>
          <span class="wi-key">{{ dim }}</span>
          <van-stepper
            v-model="weights[dim]"
            :min="0"
            :max="1"
            :step="0.01"
            :decimal-length="2"
            input-width="64px"
            @change="onWeightChange(dim)"
          />
        </div>
        <van-slider
          v-model="weights[dim]"
          :min="0"
          :max="1"
          :step="0.01"
          bar-color="#1989fa"
          @change="onWeightChange(dim)"
        />
      </div>
    </div>

    <!-- 保存按钮 -->
    <div v-if="!loading" class="save-bar">
      <van-button
        type="primary"
        block
        round
        :disabled="!hasChanged"
        :loading="saving"
        @click="onSave"
      >
        保存权重配置
      </van-button>
    </div>

    <!-- 二次确认弹窗 -->
    <van-dialog
      v-model:show="confirmShow"
      title="确认更新权重配置"
      show-cancel-button
      confirm-button-text="确认保存"
      @confirm="onConfirmSave"
    >
      <div class="confirm-body">
        <p class="confirm-hint">以下为权重变更对比，请确认：</p>
        <table class="wt-table">
          <thead>
            <tr><th>维度</th><th>当前值</th><th>新值</th><th>变动</th></tr>
          </thead>
          <tbody>
            <tr v-for="dim in dimOrder" :key="dim">
              <td>{{ dimLabels[dim] }}</td>
              <td class="val-old">{{ originalWeights[dim]?.toFixed(2) ?? '-' }}</td>
              <td class="val-new">{{ weights[dim].toFixed(2) }}</td>
              <td :class="deltaClass(dim)">
                {{ deltaSign(dim) }}{{ Math.abs((weights[dim] - (originalWeights[dim] ?? 0))).toFixed(2) }}
              </td>
            </tr>
          </tbody>
          <tfoot>
            <tr>
              <td><strong>总和</strong></td>
              <td>{{ originalSum.toFixed(2) }}</td>
              <td>{{ total.toFixed(2) }}</td>
              <td>-</td>
            </tr>
          </tfoot>
        </table>
        <p class="confirm-note">此操作会将自定义权重写入匹配引擎，影响后续所有 AI 匹配评分。</p>
      </div>
    </van-dialog>
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted } from 'vue'
import { showToast, showConfirmDialog } from 'vant'
import { adminApi } from '@/api/admin'

const DIM_ORDER = ['industry', 'need', 'service', 'personality', 'rating', 'capacity', 'region', 'time', 'qualification'] as const
type Dim = typeof DIM_ORDER[number]

const dimLabels: Record<string, string> = {
  industry: '行业契合', need: '需求匹配', service: '服务匹配',
  personality: '性格契合', rating: '导师评分', capacity: '带教余量',
  region: '地域匹配', time: '时间匹配', qualification: '资质匹配',
}

// 状态
const loading = ref(true)
const saving = ref(false)
const aiLoading = ref(false)
const usingDefault = ref(true)
const strongMin = ref(80)
const cautionMax = ref(60)
const weights = reactive<Record<string, number>>({})
const originalWeights = ref<Record<string, number>>({})
const dimOrder = DIM_ORDER as unknown as string[]
const confirmShow = ref(false)

// 计算属性
const total = computed(() => dimOrder.reduce((s, k) => s + (weights[k] ?? 0), 0))
const sumValid = computed(() => Math.abs(total.value - 1.0) < 0.005)
const hasChanged = computed(() => {
  return dimOrder.some((k) => Math.abs((weights[k] ?? 0) - (originalWeights.value[k] ?? 0)) > 0.001)
})
const originalSum = computed(() => dimOrder.reduce((s, k) => s + (originalWeights.value[k] ?? 0), 0))

// 加载
async function loadConfig() {
  loading.value = true
  try {
    const r = await adminApi.getMatchConfig()
    const w = r.data.weights
    usingDefault.value = r.data.usingDefault
    strongMin.value = r.data.strongMin
    cautionMax.value = r.data.cautionMax
    for (const k of dimOrder) {
      weights[k] = w[k] ?? 0
    }
    originalWeights.value = { ...weights }
  } catch (e: any) {
    showToast('加载失败：' + (e?.response?.data?.message || e?.message))
  } finally {
    loading.value = false
  }
}

// 归一化：当用户调整某个维度时，其他维度按比例分摊差值
function onWeightChange(changedDim: string) {
  const newSum = dimOrder.reduce((s, k) => s + (weights[k] ?? 0), 0)
  const diff = newSum - 1.0
  if (Math.abs(diff) < 0.0001) return  // 无需归一

  const others = dimOrder.filter((k) => k !== changedDim)
  const otherSum = others.reduce((s, k) => s + Math.max(0, weights[k] ?? 0), 0)

  if (otherSum > 0) {
    // 按比例从其他维度减去 diff
    for (const k of others) {
      let v = (weights[k] ?? 0) - diff * (Math.max(0, weights[k] ?? 0) / otherSum)
      weights[k] = Math.max(0, Math.round(v * 100) / 100)
    }
    // 处理负值溢出：如果某维度被钳到0，超出的部分再分配给其他正维度
    const afterOtherSum = others.reduce((s, k) => s + (weights[k] ?? 0), 0)
    if (Math.abs(1.0 - afterOtherSum - (weights[changedDim] ?? 0)) > 0.01) {
      const remaining = 1.0 - (weights[changedDim] ?? 0)
      const positiveOthers = others.filter((k) => (weights[k] ?? 0) > 0)
      const posSum = positiveOthers.reduce((s, k) => s + (weights[k] ?? 0), 0)
      if (posSum > 0) {
        for (const k of positiveOthers) {
          weights[k] = Math.round((remaining * (weights[k] ?? 0) / posSum) * 100) / 100
        }
      }
    }
  } else {
    // 其他维度全是0，平均分配
    const each = Math.round((1.0 - (weights[changedDim] ?? 0)) / others.length * 100) / 100
    for (const k of others) {
      weights[k] = each
    }
  }
}

// 二次确认弹窗
function onSave() {
  confirmShow.value = true
}

async function onConfirmSave() {
  saving.value = true
  try {
    const payload: Record<string, number> = {}
    for (const k of dimOrder) {
      payload[k] = weights[k] ?? 0
    }
    const r = await adminApi.setMatchConfig(payload)
    const { before, after } = r.data
    originalWeights.value = { ...weights }
    showToast('权重配置已保存')
  } catch (e: any) {
    showToast('保存失败：' + (e?.response?.data?.message || e?.message))
  } finally {
    saving.value = false
    confirmShow.value = false
  }
}

// 比较辅助
function deltaClass(dim: string): string {
  const diff = (weights[dim] ?? 0) - (originalWeights.value[dim] ?? 0)
  if (Math.abs(diff) < 0.001) return 'delta-zero'
  return diff > 0 ? 'delta-up' : 'delta-down'
}
function deltaSign(dim: string): string {
  const diff = (weights[dim] ?? 0) - (originalWeights.value[dim] ?? 0)
  if (Math.abs(diff) < 0.001) return ''
  return diff > 0 ? '+' : ''
}

// AI 分析建议
async function onAIAnalysis() {
  aiLoading.value = true
  try {
    // 先检查是否有待处理的权重建议
    const pending = await adminApi.listSuggestions('pending', 'weight')
    if (pending.data?.length > 0) {
      try {
        await showConfirmDialog({
          title: '已有待审批建议',
          message: `已有 ${pending.data.length} 条待处理的权重建议，是否跳转到 AI 建议页审批？`,
          confirmButtonText: '跳转',
          cancelButtonText: '重新分析',
        })
        window.location.href = '/admin/suggestions'
        return
      } catch {
        // 用户选"重新分析"，继续
      }
    }
    const r = await adminApi.triggerWeightAnalysis()
    showToast(`分析完成：${r.data?.saved ?? 0} 条建议`)
    try {
      await showConfirmDialog({
        title: '分析完成',
        message: `AI 已生成 ${r.data?.saved ?? 0} 条权重调整建议，是否立即查看？`,
        confirmButtonText: '查看建议',
        cancelButtonText: '稍后处理',
      })
      window.location.href = '/admin/suggestions'
    } catch { /* 用户选稍后 */ }
  } catch (e: any) {
    showToast('AI 分析失败：' + (e?.response?.data?.message || e?.message))
  } finally {
    aiLoading.value = false
  }
}

onMounted(loadConfig)
</script>

<style scoped>
.weight-config { padding: 0 0 80px; }
.weight-header {
  display: flex; align-items: center; justify-content: space-between;
  padding: 12px 16px; flex-wrap: wrap; gap: 8px;
}
.weight-summary { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.wc-mode { font-size: 13px; color: #323233; }
.wc-sum { font-size: 12px; color: #646566; }
.wc-threshold { font-size: 12px; color: #1989fa; background: #f0f5ff; padding: 0 8px; border-radius: 8px; line-height: 18px; }
.wc-badge { font-size: 11px; padding: 0 6px; border-radius: 8px; line-height: 18px; }
.wc-badge.valid { background: #f0f9eb; color: #07c160; }
.wc-badge.invalid { background: #fff2f0; color: #ee0a24; }
.weight-actions { display: flex; gap: 8px; }
.loading { padding: 40px; text-align: center; color: #969799; }

.weight-list { padding: 0 16px; display: flex; flex-direction: column; gap: 14px; }
.weight-item { background: #fff; border-radius: 10px; padding: 12px 14px; box-shadow: 0 1px 4px rgba(0,0,0,0.04); }
.wi-top { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
.wi-label { font-size: 14px; font-weight: 600; color: #323233; min-width: 60px; }
.wi-key { font-size: 11px; color: #c8c9cc; flex: 1; }

.save-bar { padding: 20px 16px; }

/* 二次确认弹窗 */
.confirm-body { padding: 12px 16px; }
.confirm-hint { font-size: 13px; color: #646566; margin: 0 0 12px; }
.confirm-note { font-size: 12px; color: #969799; margin: 12px 0 0; }
.wt-table { width: 100%; border-collapse: collapse; font-size: 13px; }
.wt-table th, .wt-table td { padding: 6px 8px; text-align: center; border-bottom: 1px solid #f2f3f5; }
.wt-table th { background: #f7f8fa; color: #646566; font-weight: 500; }
.wt-table tfoot td { background: #f7f8fa; font-weight: 500; }
.val-old { color: #969799; }
.val-new { color: #323233; font-weight: 600; }
.delta-up { color: #ee0a24; }
.delta-down { color: #07c160; }
.delta-zero { color: #c8c9cc; }
</style>
