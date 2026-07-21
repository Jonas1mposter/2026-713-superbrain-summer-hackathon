<template>
  <div class="page">
    <div class="header-bar">
      <h2>活动管理</h2>
      <van-button type="primary" size="small" @click="showCreate = true">+ 新建活动</van-button>
    </div>

    <div v-if="loading" class="skeleton"><van-loading size="24" /> 加载中...</div>
    <div v-else-if="errorMsg" class="error-state">
      <van-empty :description="errorMsg">
        <van-button round type="primary" size="small" @click="load">重新加载</van-button>
      </van-empty>
    </div>
    <div v-else-if="!events.length" class="empty-tip">
      <van-empty description="暂无活动">
        <template #image><div style="font-size: 64px;">📅</div></template>
        <div class="empty-hint">点右上"+ 新建活动"创建第一个</div>
      </van-empty>
    </div>
    <div v-else class="event-list">
      <div v-for="ev in events" :key="ev.event_id" class="event-card" @click="goDetail(ev.event_id)">
        <div class="event-head">
          <span class="event-title">{{ ev.title }}</span>
          <van-tag :type="statusType(ev.status)" plain size="medium">{{ statusLabel(ev.status) }}</van-tag>
        </div>
        <div class="event-meta">
          <span v-if="ev.event_date">📆 {{ ev.event_date }}</span>
          <span v-if="ev.location">· 📍 {{ ev.location }}</span>
          <span v-if="ev.studentIds?.length">· 👨‍🎓 {{ ev.studentIds.length }} 学生</span>
          <span v-if="ev.selectedMentorId">· 🧑‍🏫 导师 {{ getMentorName(ev.selectedMentorId) }}</span>
        </div>
        <div v-if="ev.rejectedReason" class="event-reject">驳回：{{ ev.rejectedReason }}</div>
        <div class="event-time">创建于 {{ formatTime(ev.created_at) }}</div>
      </div>
    </div>

    <!-- 新建活动弹窗 -->
    <van-dialog v-model:show="showCreate" title="新建活动" show-cancel-button @confirm="onCreate">
      <div style="padding: 16px;">
        <van-field v-model="newEvent.title" label="活动标题" placeholder="如：2026 暑期公益营" />
        <van-field v-model="newEvent.eventDate" label="活动日期" type="date" placeholder="选择日期" />
        <van-field v-model="newEvent.location" label="活动地点" placeholder="如：北京" />
        <van-field v-model="newEvent.description" label="活动描述" type="textarea" rows="2" placeholder="选填" />
        <div style="margin-top: 12px;">
          <div style="font-size: 13px; color: #646566; margin-bottom: 6px;">绑定学生（必选，创建后不可变）：</div>
          <div v-if="students.length === 0" style="color: #969799; font-size: 12px;">暂无学生，请先在「白名单」录入</div>
          <van-checkbox-group v-model="newEvent.studentIds" :max="20">
            <van-checkbox v-for="s in students" :key="s.id" :name="s.id">
              {{ s.name }} <span style="color: #969799; font-size: 11px;">({{ s.phone }})</span>
            </van-checkbox>
          </van-checkbox-group>
        </div>
      </div>
    </van-dialog>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { showToast } from 'vant'
import { adminApi } from '@/api/admin'

const router = useRouter()

const events = ref<any[]>([])
const students = ref<any[]>([])
const mentors = ref<any[]>([])
const loading = ref(true)
const errorMsg = ref('')
const showCreate = ref(false)
const newEvent = reactive({ title: '', eventDate: '', location: '', description: '', studentIds: [] as string[] })

async function load() {
  loading.value = true
  errorMsg.value = ''
  try {
    const [evR, stR, mtR] = await Promise.all([
      adminApi.listEvents(),
      adminApi.listStudents(),
      adminApi.listAccounts('mentor'),
    ])
    events.value = evR.data || []
    students.value = stR.data || []
    mentors.value = mtR.data || []
  } catch (e: any) {
    errorMsg.value = '加载失败'
  } finally {
    loading.value = false
  }
}

async function onCreate() {
  if (!newEvent.title.trim()) { showToast('请填写活动标题'); return false }
  if (newEvent.studentIds.length === 0) { showToast('请至少选 1 个学生'); return false }
  try {
    await adminApi.createEvent({
      title: newEvent.title.trim(),
      eventDate: newEvent.eventDate || undefined,
      location: newEvent.location || undefined,
      description: newEvent.description || undefined,
      studentIds: newEvent.studentIds,
    } as any)
    showToast('已创建活动')
    newEvent.title = ''
    newEvent.eventDate = ''
    newEvent.location = ''
    newEvent.description = ''
    newEvent.studentIds = []
    showCreate.value = false
    await load()
  } catch (e: any) {
    showToast('创建失败：' + (e?.response?.data?.message || e?.message || e))
  }
  return true
}

function goDetail(id: string) { router.push(`/admin/events/${id}`) }
function getMentorName(id: string) { return mentors.value.find(m => m.id === id)?.name || id }

function statusType(s?: string): 'primary' | 'success' | 'danger' | 'default' | 'warning' {
  if (s === 'pending') return 'primary'
  if (s === 'approved') return 'success'
  if (s === 'rejected') return 'danger'
  if (s === 'completed') return 'default'
  return 'warning'
}
function statusLabel(s?: string) {
  if (s === 'pending') return '待审核'
  if (s === 'approved') return '已通过'
  if (s === 'rejected') return '已驳回'
  if (s === 'completed') return '已完成'
  return s || '未知'
}
function formatTime(ts?: number) { if (!ts) return ''; return new Date(ts).toLocaleString('zh-CN', { hour12: false }) }

onMounted(load)
</script>

<style scoped>
.page { padding: 0 0 80px 0; min-height: 100vh; background: #f7f8fa; }
.header-bar {
  display: flex; align-items: center; justify-content: space-between;
  padding: 16px; background: #fff; border-bottom: 1px solid #ebedf0;
  position: sticky; top: 0; z-index: 10;
}
.header-bar h2 { margin: 0; font-size: 18px; }
.skeleton { padding: 40px; text-align: center; color: #969799; }
.empty-tip { padding: 40px 16px; }
.empty-hint { font-size: 12px; color: #969799; margin-top: 8px; }
.event-list { padding: 12px 16px; display: flex; flex-direction: column; gap: 10px; }
.event-card { background: #fff; border-radius: 10px; padding: 14px; }
.event-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 6px; }
.event-title { font-size: 15px; font-weight: 600; color: #323233; flex: 1; min-width: 0; }
.event-meta { font-size: 12px; color: #646566; display: flex; flex-wrap: wrap; gap: 6px; }
.event-reject { font-size: 12px; color: #ee0a24; background: #fff7e8; padding: 4px 8px; border-radius: 4px; margin-top: 4px; }
.event-time { font-size: 11px; color: #c8c9cc; margin-top: 4px; }
</style>
