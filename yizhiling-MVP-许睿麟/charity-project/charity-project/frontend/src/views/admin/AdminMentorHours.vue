<template>
  <div class="page">
    <div class="header-bar">
      <div class="header-left">
        <h2>⏱ 导师工作时长</h2>
        <span v-if="!loading" class="header-meta">
          共 {{ rows.length }} 位导师 · 累计 {{ totalHoursAll }} 小时
        </span>
      </div>
      <van-button size="small" icon="refresh" :loading="loading" @click="load">刷新</van-button>
    </div>

    <div v-if="loading" class="loading"><van-loading size="24" /> 加载中...</div>
    <van-empty v-else-if="!rows.length" description="暂无导师数据" />

    <div v-else class="list">
      <div v-for="row in rows" :key="row.id" class="hour-card">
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

        <!-- 进度条：已用时长 / 年度上限 -->
        <div v-if="row.annualHoursCap > 0" class="hc-bar-row">
          <div class="hc-bar-bg">
            <div
              class="hc-bar-fill"
              :style="{ width: row.usedPercent + '%', background: barColor(row.usedPercent) }"
            />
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
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { showToast } from 'vant'
import { adminApi } from '@/api/admin'

const rows = ref<any[]>([])
const totalHoursAll = ref(0)
const loading = ref(false)

function barColor(pct: number): string {
  if (pct >= 90) return '#ee0a24'
  if (pct >= 70) return '#ff976a'
  if (pct >= 40) return '#1989fa'
  return '#07c160'
}

async function load() {
  loading.value = true
  try {
    const r = await adminApi.mentorHours()
    const d = r.data as any
    rows.value = d.rows || []
    totalHoursAll.value = d.totalHoursAll || 0
  } catch (e: any) {
    showToast('加载失败：' + (e?.response?.data?.message || e?.message))
    rows.value = []
  } finally {
    loading.value = false
  }
}

onMounted(load)
</script>

<style scoped>
.page { padding: 0 0 16px; min-height: 100vh; background: #f7f8fa; }
.header-bar {
  display: flex; align-items: center; justify-content: space-between;
  padding: 12px 16px; background: #fff; border-bottom: 1px solid #ebedf0;
  position: sticky; top: 0; z-index: 10;
}
.header-left { display: flex; align-items: baseline; gap: 8px; }
.header-bar h2 { margin: 0; font-size: 16px; font-weight: 600; }
.header-meta { font-size: 12px; color: #969799; }
.loading { padding: 40px; text-align: center; color: #969799; }
.list { padding: 12px; display: flex; flex-direction: column; gap: 10px; }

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
.hc-bar-bg {
  height: 8px; background: #f2f3f5; border-radius: 4px; overflow: hidden;
}
.hc-bar-fill {
  height: 100%; border-radius: 4px;
  transition: width .4s ease;
}
.hc-bar-label {
  display: flex; justify-content: space-between;
  font-size: 11px; color: #969799; margin-top: 4px;
}
</style>
