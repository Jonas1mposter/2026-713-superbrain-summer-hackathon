<template>
  <!-- 全屏遮罩 + 高亮目标元素 -->
  <!-- Alpha 1.9.14 bug fix：移除 Vant 自带 overlay（与 SVG 遮罩冲突）+ position="top" 避免 transform 导致 fixed 定位失效 -->
  <van-popup
    :show="show"
    @update:show="onClose"
    :overlay="false"
    position="top"
    :close-on-click-overlay="false"
    :close-on-popstate="false"
    teleport="body"
    style="background: transparent; width: 100%; height: 100%;"
  >
    <div v-if="currentStep" class="onb-root">
      <!-- 背景遮罩 + 镂空高亮 -->
      <svg
        class="onb-mask"
        :width="vw"
        :height="vh"
        @click="onMaskClick"
      >
        <defs>
          <mask id="cutout">
            <rect width="100%" height="100%" fill="white" />
            <rect
              v-if="targetRect"
              :x="targetRect.x - 8"
              :y="targetRect.y - 8"
              :width="targetRect.width + 16"
              :height="targetRect.height + 16"
              rx="10"
              fill="black"
            />
          </mask>
        </defs>
        <rect width="100%" height="100%" fill="rgba(0,0,0,0.78)" mask="url(#cutout)" />
        <rect
          v-if="targetRect"
          :x="targetRect.x - 8"
          :y="targetRect.y - 8"
          :width="targetRect.width + 16"
          :height="targetRect.height + 16"
          rx="10"
          fill="none"
          stroke="#1989fa"
          stroke-width="3"
        >
          <animate attributeName="stroke-opacity" values="1;0.3;1" dur="1.4s" repeatCount="indefinite" />
        </rect>
      </svg>

      <!-- 高亮标签 + 描述卡 -->
      <div
        v-if="targetRect"
        class="onb-callout"
        :style="calloutStyle"
      >
        <div class="onb-emoji">{{ currentStep.emoji }}</div>
        <div class="onb-title">{{ currentStep.title }}</div>
        <div class="onb-desc">{{ currentStep.desc }}</div>
        <div class="onb-progress">
          <span v-for="(_, i) in steps" :key="i" :class="['dot', { active: i <= stepIndex }]" />
          <span class="counter">{{ stepIndex + 1 }} / {{ steps.length }}</span>
        </div>
        <div class="onb-actions">
          <van-button v-if="!isLast" type="default" size="small" @click="skipAll">跳过</van-button>
          <van-button v-if="stepIndex > 0" type="default" size="small" plain @click="prev">上一步</van-button>
          <van-button type="primary" size="small" @click="next">
            {{ isLast ? '完成' : '下一步' }}
          </van-button>
        </div>
      </div>

      <!-- 当没有 targetRect（目标元素不在当前页）时显示居中卡 -->
      <div v-else class="onb-center">
        <div class="onb-emoji">{{ currentStep.emoji }}</div>
        <div class="onb-title">{{ currentStep.title }}</div>
        <div class="onb-desc">{{ currentStep.desc }}</div>
        <div class="onb-progress">
          <span v-for="(_, i) in steps" :key="i" :class="['dot', { active: i <= stepIndex }]" />
          <span class="counter">{{ stepIndex + 1 }} / {{ steps.length }}</span>
        </div>
        <div class="onb-actions">
          <van-button v-if="!isLast" type="default" size="small" @click="skipAll">跳过</van-button>
          <van-button v-if="stepIndex > 0" type="default" size="small" plain @click="prev">上一步</van-button>
          <van-button type="primary" size="small" @click="next">
            {{ isLast ? '完成' : '下一步' }}
          </van-button>
        </div>
      </div>
    </div>
  </van-popup>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'

interface Step {
  selector?: string
  title: string
  desc: string
  emoji: string
  position?: 'top' | 'bottom' | 'left' | 'right'
}

const props = defineProps<{
  show: boolean
  steps: Step[]
  storageKey: string
}>()

const emit = defineEmits<{ (e: 'update:show', v: boolean): void; (e: 'finished'): void }>()

const stepIndex = ref(0)
const vw = ref(window.innerWidth)
const vh = ref(window.innerHeight)
const targetRect = ref<{ x: number; y: number; width: number; height: number } | null>(null)

const currentStep = computed(() => props.steps[stepIndex.value] || null)
const isLast = computed(() => stepIndex.value === props.steps.length - 1)

const calloutStyle = computed(() => {
  if (!targetRect.value) return {}
  const step = currentStep.value
  const pos = step?.position || 'bottom'
  const r = targetRect.value
  const calloutW = Math.min(320, vw.value - 32)
  const calloutH = 200
  let top = 0, left = 0
  if (pos === 'top') {
    top = Math.max(16, r.y - calloutH - 16)
    left = Math.max(16, Math.min(vw.value - calloutW - 16, r.x + r.width / 2 - calloutW / 2))
  } else if (pos === 'bottom') {
    top = Math.min(vh.value - calloutH - 16, r.y + r.height + 16)
    left = Math.max(16, Math.min(vw.value - calloutW - 16, r.x + r.width / 2 - calloutW / 2))
  } else if (pos === 'left') {
    top = Math.max(16, r.y + r.height / 2 - calloutH / 2)
    left = Math.max(16, r.x - calloutW - 16)
  } else {
    top = Math.max(16, r.y + r.height / 2 - calloutH / 2)
    left = Math.min(vw.value - calloutW - 16, r.x + r.width + 16)
  }
  return { top: `${top}px`, left: `${left}px`, width: `${calloutW}px` }
})

async function refreshTarget() {
  if (!currentStep.value?.selector) {
    targetRect.value = null
    return
  }
  await nextTick()
  const el = document.querySelector(currentStep.value.selector) as HTMLElement | null
  if (el) {
    el.scrollIntoView({ block: 'center', behavior: 'smooth' })
    await new Promise((r) => setTimeout(r, 400))
    const rect = el.getBoundingClientRect()
    targetRect.value = { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
  } else {
    targetRect.value = null
  }
}

function next() {
  if (isLast.value) {
    finish()
  } else {
    stepIndex.value++
    refreshTarget()
  }
}
function prev() {
  if (stepIndex.value > 0) {
    stepIndex.value--
    refreshTarget()
  }
}
function skipAll() {
  finish()
}
function finish() {
  try { localStorage.setItem(props.storageKey, '1') } catch {}
  emit('update:show', false)
  emit('finished')
}
function onMaskClick(e: MouseEvent) {
  e.stopPropagation()
  // 不响应遮罩点击，避免误关闭
}
function onClose(v: boolean) {
  if (!v) finish()
}

function onResize() {
  vw.value = window.innerWidth
  vh.value = window.innerHeight
  refreshTarget()
}

onMounted(() => {
  window.addEventListener('resize', onResize)
})

watch(() => props.show, (v) => {
  if (v) {
    stepIndex.value = 0
    refreshTarget()
  }
})
</script>

<style scoped>
.onb-root { position: fixed; inset: 0; pointer-events: none; z-index: 9999; }
.onb-mask { position: absolute; top: 0; left: 0; pointer-events: auto; }
.onb-callout, .onb-center {
  position: absolute;
  background: #fff; border-radius: 12px; padding: 16px;
  box-shadow: 0 8px 24px rgba(0,0,0,0.3);
  pointer-events: auto;
  z-index: 10000;
  animation: onb-fadein 0.3s ease;
}
.onb-center { top: 50%; left: 50%; transform: translate(-50%, -50%); width: 320px; max-width: calc(100vw - 32px); }
.onb-emoji { font-size: 40px; text-align: center; margin-bottom: 8px; }
.onb-title { font-size: 16px; font-weight: 700; color: #323233; margin-bottom: 6px; text-align: center; }
.onb-desc { font-size: 13px; color: #646566; line-height: 1.6; margin-bottom: 12px; }
.onb-progress { display: flex; align-items: center; justify-content: center; gap: 4px; margin-bottom: 12px; }
.dot { width: 6px; height: 6px; border-radius: 50%; background: #ebedf0; }
.dot.active { background: #1989fa; width: 16px; transition: all 0.3s; }
.counter { font-size: 11px; color: #969799; margin-left: 8px; }
.onb-actions { display: flex; gap: 8px; justify-content: center; }
.onb-actions .van-button { flex: 1; }
@keyframes onb-fadein { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }
</style>
