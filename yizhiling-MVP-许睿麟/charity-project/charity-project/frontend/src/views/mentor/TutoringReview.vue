<template>
  <div class="page">
    <div class="header">
      <div class="user-info">
        <span class="avatar">🧑‍🏫</span>
        <div>
          <div class="name">辅导收获 · 我的学员</div>
          <div class="login-id">查看学员记录，并以评论方式补充你的建议</div>
        </div>
      </div>
    </div>

    <div class="stat-bar" v-if="list.length">
      名下 <b>{{ list.length }}</b> 条记录 · 累计服务 <b>{{ (totalMin / 60).toFixed(1) }}</b> 小时
    </div>

    <div v-if="loading" class="loading"><van-loading size="24" /> 加载中...</div>
    <div v-else-if="list.length === 0" class="empty">
      <van-empty description="暂无学员的辅导记录" />
    </div>
    <div v-else class="rec-list">
      <div v-for="r in list" :key="r.id" class="rec-card">
        <div class="rec-head">
          <span class="rec-student">{{ r.studentName }}</span>
          <span class="rec-date">{{ r.recordDate }}</span>
          <van-tag type="primary" plain>{{ r.durationMin }} 分钟</van-tag>
        </div>
        <div v-if="r.topic" class="rec-topic">🏷️ {{ r.topic }}</div>
        <div class="rec-content">{{ r.content }}</div>
        <div v-if="r.harvest" class="rec-harvest">🌱 学员收获：{{ r.harvest }}</div>
        <div v-if="r.mentorComment" class="rec-comment">🧑‍🏫 你的补充：{{ r.mentorComment }}</div>
        <div class="rec-actions">
          <van-button size="small" plain type="primary" @click="openComment(r)">
            {{ r.mentorComment ? '修改补充' : '补充评论' }}
          </van-button>
        </div>
      </div>
    </div>

    <van-dialog
      v-model:show="commentShow"
      :title="`补充评论 · ${current?.studentName}`"
      show-cancel-button
      @confirm="onConfirm"
    >
      <div class="comment-body">
        <van-field
          v-model="commentText"
          type="textarea"
          rows="4"
          placeholder="对学生的辅导内容做补充、纠正或延伸建议（最多 2000 字）"
          maxlength="2000"
          show-word-limit
        />
      </div>
    </van-dialog>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { showToast } from 'vant'
import { getMentorTutoringRecords, commentTutoringRecord, type TutoringRecord } from '@/api/tutoring'

const list = ref<TutoringRecord[]>([])
const totalMin = ref(0)
const loading = ref(true)

const commentShow = ref(false)
const current = ref<TutoringRecord | null>(null)
const commentText = ref('')

async function load() {
  loading.value = true
  try {
    const r = await getMentorTutoringRecords()
    list.value = r.data.list || []
    totalMin.value = r.data.totalMinutes || 0
  } catch {
    list.value = []
  } finally {
    loading.value = false
  }
}

function openComment(r: TutoringRecord) {
  current.value = r
  commentText.value = r.mentorComment || ''
  commentShow.value = true
}

async function onConfirm() {
  if (!current.value) return
  const text = commentText.value.trim()
  if (!text) return showToast('评论内容不能为空')
  try {
    await commentTutoringRecord(current.value.id, text)
    showToast('已补充 ✅')
    await load()
  } catch (e: any) {
    showToast(e?.response?.data?.message || '评论失败')
  }
}

onMounted(load)
</script>

<style scoped>
.page { padding: 16px; min-height: 100vh; background: #f7f8fa; }
.header {
  display: flex; align-items: center; justify-content: space-between;
  padding: 12px 16px; background: #fff; border-radius: 12px; margin-bottom: 16px;
}
.user-info { display: flex; align-items: center; gap: 10px; }
.user-info .avatar { font-size: 30px; }
.user-info .name { font-size: 16px; font-weight: 600; }
.user-info .login-id { font-size: 12px; color: #969799; max-width: 240px; }
.stat-bar { padding: 10px 16px; font-size: 13px; color: #646566; }
.stat-bar b { color: #1989fa; }
.loading { padding: 40px; text-align: center; color: #969799; }
.empty { padding: 40px 0; }
.rec-list { display: flex; flex-direction: column; gap: 12px; padding: 4px 16px 24px; }
.rec-card { background: #fff; border-radius: 12px; padding: 14px; }
.rec-head { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-bottom: 8px; }
.rec-student { font-size: 15px; font-weight: 600; }
.rec-date { font-size: 12px; color: #969799; }
.rec-topic { font-size: 13px; color: #1989fa; margin-bottom: 6px; }
.rec-content { font-size: 14px; line-height: 1.6; color: #323233; white-space: pre-wrap; }
.rec-harvest { font-size: 13px; color: #07c160; margin-top: 8px; white-space: pre-wrap; }
.rec-comment { font-size: 13px; color: #646566; margin-top: 8px; background: #f7f8fa; padding: 8px; border-radius: 8px; white-space: pre-wrap; }
.rec-actions { margin-top: 10px; display: flex; justify-content: flex-end; }
.comment-body { padding: 16px; }
</style>
