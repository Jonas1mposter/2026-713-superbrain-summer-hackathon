<template>
  <div class="page">
    <div class="toolbar">
      <div class="toolbar-title">辅导收获存储台 · 数据留痕</div>
      <div class="toolbar-actions">
        <van-button size="small" type="primary" icon="refresh" :loading="loading" @click="load">刷新</van-button>
      </div>
    </div>

    <div class="stat-cards">
      <div class="stat-card">
        <div class="stat-num">{{ list.length }}</div>
        <div class="stat-label">记录条数</div>
      </div>
      <div class="stat-card">
        <div class="stat-num">{{ (totalMin / 60).toFixed(1) }}</div>
        <div class="stat-label">累计辅导(小时)</div>
      </div>
    </div>

    <div v-if="loading" class="loading">加载中…</div>
    <van-empty v-else-if="!list.length" description="暂无辅导收获记录" />

    <div v-else class="rec-list">
      <div v-for="r in list" :key="r.id" class="rec-card">
        <div class="rec-head">
          <span class="rec-pair">{{ r.studentName }} × {{ r.mentorName }}</span>
          <span class="rec-date">{{ r.recordDate }}</span>
          <van-tag type="primary" plain>{{ r.durationMin }} 分钟</van-tag>
        </div>
        <div v-if="r.topic" class="rec-topic">🏷️ {{ r.topic }}</div>
        <div class="rec-content">{{ r.content }}</div>
        <div v-if="r.harvest" class="rec-harvest">🌱 收获：{{ r.harvest }}</div>
        <div v-if="r.mentorComment" class="rec-comment">🧑‍🏫 导师补充：{{ r.mentorComment }}</div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import request from '@/api/request'

const list = ref<any[]>([])
const totalMin = ref(0)
const loading = ref(true)

interface AdminTutoringResp {
  code: number
  data: { list: any[]; totalRecords: number; totalMinutes: number }
}

async function load() {
  loading.value = true
  try {
    const r = (await request.get('/v1/admin/tutoring-records')) as AdminTutoringResp
    list.value = r.data.list || []
    totalMin.value = r.data.totalMinutes || 0
  } catch {
    list.value = []
  } finally {
    loading.value = false
  }
}

onMounted(load)
</script>

<style scoped>
.page { padding: 16px; min-height: 100vh; background: #f7f8fa; }
.toolbar { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; }
.toolbar-title { font-size: 16px; font-weight: 600; }
.stat-cards { display: flex; gap: 12px; margin-bottom: 12px; }
.stat-card { flex: 1; background: #fff; border-radius: 12px; padding: 14px; text-align: center; }
.stat-num { font-size: 22px; font-weight: 700; color: #1989fa; }
.stat-label { font-size: 12px; color: #969799; margin-top: 4px; }
.loading { padding: 40px; text-align: center; color: #969799; }
.rec-list { display: flex; flex-direction: column; gap: 12px; }
.rec-card { background: #fff; border-radius: 12px; padding: 14px; }
.rec-head { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-bottom: 8px; }
.rec-pair { font-size: 15px; font-weight: 600; }
.rec-date { font-size: 12px; color: #969799; }
.rec-topic { font-size: 13px; color: #1989fa; margin-bottom: 6px; }
.rec-content { font-size: 14px; line-height: 1.6; color: #323233; white-space: pre-wrap; }
.rec-harvest { font-size: 13px; color: #07c160; margin-top: 8px; white-space: pre-wrap; }
.rec-comment { font-size: 13px; color: #646566; margin-top: 8px; background: #f7f8fa; padding: 8px; border-radius: 8px; white-space: pre-wrap; }
</style>
