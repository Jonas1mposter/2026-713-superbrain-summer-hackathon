<template>
  <div class="events-list">
    <div v-if="!events.length" class="events-empty">该状态下暂无活动</div>
    <div
      v-for="ev in events"
      :key="ev.event_id"
      class="event-card"
      @click="$emit('click', ev)"
    >
      <div class="event-head">
        <span class="event-title">{{ ev.title }}</span>
        <van-tag :type="tagType(ev.status)" plain size="medium">{{ label(ev.status) }}</van-tag>
      </div>
      <div class="event-meta">
        <span v-if="ev.event_date">📆 {{ ev.event_date }}</span>
        <span v-if="ev.location">· 📍 {{ ev.location }}</span>
        <span v-if="ev.studentIds?.length">· 👨‍🎓 {{ ev.studentIds.length }} 学生</span>
      </div>
      <div class="event-actions">
        <van-button size="mini" type="primary" plain @click.stop="$emit('ai', ev.event_id)">🤖 AI 匹配</van-button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
interface Ev {
  event_id: string
  title: string
  event_date?: string
  location?: string
  status?: string
  studentIds?: string[]
}
defineProps<{ events: Ev[] }>()
defineEmits<{ (e: 'click', ev: Ev): void; (e: 'ai', eventId: string): void }>()

function label(status?: string) {
  if (status === 'draft') return '草稿'
  if (status === 'pending') return '待审核'
  if (status === 'approved') return '已通过'
  if (status === 'rejected') return '已驳回'
  if (status === 'completed') return '已完成'
  return status || '已创建'
}
function tagType(status?: string): 'primary' | 'success' | 'danger' | 'default' | 'warning' {
  if (status === 'draft') return 'warning'
  if (status === 'pending') return 'warning'
  if (status === 'approved') return 'success'
  if (status === 'rejected') return 'danger'
  if (status === 'completed') return 'primary'
  return 'default'
}
</script>

<style scoped>
.events-list { padding: 12px 16px 0; display: flex; flex-direction: column; gap: 10px; }
.events-empty { padding: 24px 16px; text-align: center; color: #969799; font-size: 13px; background: #f7f8fa; border-radius: 8px; border: 1px dashed #dcdee0; }
.event-card { background: #fff; border: 1px solid #ebedf0; border-radius: 8px; padding: 12px 14px; cursor: pointer; transition: background 0.15s; }
.event-card:active { background: #f7f8fa; }
.event-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 4px; }
.event-title { font-size: 14px; font-weight: 600; color: #323233; flex: 1; min-width: 0; }
.event-meta { font-size: 12px; color: #646566; display: flex; gap: 8px; flex-wrap: wrap; }
.event-actions { margin-top: 8px; display: flex; justify-content: flex-end; }
</style>
