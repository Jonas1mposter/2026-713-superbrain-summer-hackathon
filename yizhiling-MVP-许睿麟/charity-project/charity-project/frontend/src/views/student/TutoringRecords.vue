<template>
  <div class="page">
    <div class="header">
      <div class="user-info">
        <span class="avatar">📚</span>
        <div>
          <div class="name">辅导收获存储台</div>
          <div class="login-id">把每次辅导的收获沉淀下来，成为全体同学的资产</div>
        </div>
      </div>
      <van-button size="small" type="primary" @click="openAdd">＋ 记录</van-button>
    </div>

    <van-tabs v-model:active="tab" sticky>
      <van-tab title="我的记录">
        <div class="stat-bar" v-if="mine.length">
          已记录 <b>{{ mine.length }}</b> 次 · 累计辅导 <b>{{ (totalMin / 60).toFixed(1) }}</b> 小时
        </div>
        <div v-if="loadingMine" class="loading"><van-loading size="24" /> 加载中...</div>
        <div v-else-if="mine.length === 0" class="empty">
          <van-empty description="还没有记录，点右上角「记录」开始" />
        </div>
        <div v-else class="rec-list">
          <div v-for="r in mine" :key="r.id" class="rec-card">
            <div class="rec-head">
              <span class="rec-date">{{ r.recordDate }}</span>
              <van-tag type="primary" plain>{{ r.durationMin }} 分钟</van-tag>
              <span class="rec-mentor">与 {{ r.mentorName }} 导师</span>
            </div>
            <div v-if="r.topic" class="rec-topic">🏷️ {{ r.topic }}</div>
            <div class="rec-content">{{ r.content }}</div>
            <div v-if="r.harvest" class="rec-harvest">🌱 收获：{{ r.harvest }}</div>
            <div v-if="r.mentorComment" class="rec-comment">🧑‍🏫 导师补充：{{ r.mentorComment }}</div>
          </div>
        </div>
      </van-tab>

      <van-tab title="共享收获">
        <div class="stat-bar" v-if="shared.length">
          全平台已沉淀 <b>{{ shared.length }}</b> 条辅导收获
        </div>
        <div v-if="loadingShared" class="loading"><van-loading size="24" /> 加载中...</div>
        <div v-else-if="shared.length === 0" class="empty">
          <van-empty description="暂无共享收获" />
        </div>
        <div v-else class="rec-list">
          <div v-for="r in shared" :key="r.id" class="rec-card shared">
            <div class="rec-head">
              <span class="rec-date">{{ r.recordDate }}</span>
              <van-tag type="success" plain>{{ r.studentName }}</van-tag>
              <span class="rec-mentor">× {{ r.mentorName }}</span>
            </div>
            <div v-if="r.topic" class="rec-topic">🏷️ {{ r.topic }}</div>
            <div class="rec-content">{{ r.content }}</div>
            <div v-if="r.harvest" class="rec-harvest">🌱 收获：{{ r.harvest }}</div>
            <div v-if="r.mentorComment" class="rec-comment">🧑‍🏫 导师补充：{{ r.mentorComment }}</div>
          </div>
        </div>
      </van-tab>
    </van-tabs>

    <!-- 新增记录弹窗 -->
    <van-popup v-model:show="addShow" position="bottom" round :style="{ height: '88%' }">
      <div class="sheet">
        <div class="sheet-title">记录一次辅导收获</div>
        <van-form @submit="onSubmit">
          <van-cell-group inset>
            <van-field
              v-model="form.recordDate"
              label="辅导日期"
              placeholder="选择日期"
              readonly
              is-link
              @click="showDate = true"
              :rules="[{ required: true, message: '请选择日期' }]"
            />
            <van-field
              v-model="durationText"
              label="辅导时长"
              type="digit"
              placeholder="分钟，如 60"
              @update:model-value="onDurationInput"
            >
              <template #right-icon>分钟</template>
            </van-field>
            <van-field
              v-model="mentorText"
              label="辅导导师"
              placeholder="选择导师"
              readonly
              is-link
              @click="showMentor = true"
              :rules="[{ required: true, message: '请选择导师' }]"
            />
            <van-field v-model="form.topic" label="主题" placeholder="如：升学规划 / 简历修改（选填）" maxlength="200" />
            <van-field
              v-model="form.content"
              label="辅导内容"
              type="textarea"
              rows="4"
              placeholder="这次辅导具体聊了什么？"
              maxlength="5000"
              show-word-limit
              :rules="[{ required: true, message: '请填写辅导内容' }]"
            />
            <van-field
              v-model="form.harvest"
              label="我的收获"
              type="textarea"
              rows="3"
              placeholder="我学到了什么 / 有什么改变？（选填）"
              maxlength="5000"
              show-word-limit
            />
          </van-cell-group>
          <div class="sheet-actions">
            <van-button block plain @click="addShow = false">取消</van-button>
            <van-button block type="primary" native-type="submit" :loading="submitting">保存</van-button>
          </div>
        </van-form>
      </div>
    </van-popup>

    <van-popup v-model:show="showDate" position="bottom" round>
      <van-date-picker
        v-model="datePick"
        title="选择日期"
        :min-date="minDate"
        :max-date="maxDate"
        @confirm="onDateConfirm"
        @cancel="showDate = false"
      />
    </van-popup>

    <van-popup v-model:show="showMentor" position="bottom" round>
      <van-picker
        :columns="mentorColumns"
        @confirm="onMentorConfirm"
        @cancel="showMentor = false"
        show-toolbar
        title="选择导师"
      />
    </van-popup>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref, computed } from 'vue'
import { showToast } from 'vant'
import {
  getMyTutoringRecords,
  getSharedTutoringRecords,
  createTutoringRecord,
  type TutoringRecord,
} from '@/api/tutoring'
import { studentApi, type MentorListItem } from '@/api/student'

const tab = ref(0)

const mine = ref<TutoringRecord[]>([])
const totalMin = ref(0)
const loadingMine = ref(true)

const shared = ref<TutoringRecord[]>([])
const loadingShared = ref(true)

async function loadMine() {
  loadingMine.value = true
  try {
    const r = await getMyTutoringRecords()
    mine.value = r.data.list || []
    totalMin.value = r.data.totalMinutes || 0
  } catch {
    mine.value = []
  } finally {
    loadingMine.value = false
  }
}

async function loadShared() {
  loadingShared.value = true
  try {
    const r = await getSharedTutoringRecords()
    shared.value = r.data.list || []
  } catch {
    shared.value = []
  } finally {
    loadingShared.value = false
  }
}

// ---- 新增表单 ----
const addShow = ref(false)
const submitting = ref(false)
const mentors = ref<MentorListItem[]>([])
const mentorText = ref('')
const durationText = ref('')
const showDate = ref(false)
const showMentor = ref(false)
const minDate = new Date(2024, 0, 1)
const maxDate = new Date()
const datePick = ref([String(new Date().getFullYear()), String(new Date().getMonth() + 1).padStart(2, '0'), String(new Date().getDate()).padStart(2, '0')])

const form = ref({
  recordDate: '',
  durationMin: 0,
  mentorId: '',
  topic: '',
  content: '',
  harvest: '',
})

const mentorColumns = computed(() =>
  mentors.value.map((m) => ({ text: m.name, value: m.id })),
)

function openAdd() {
  form.value = { recordDate: '', durationMin: 0, mentorId: '', topic: '', content: '', harvest: '' }
  durationText.value = ''
  mentorText.value = ''
  addShow.value = true
}

function onDurationInput(v: string) {
  form.value.durationMin = Math.max(0, Math.min(600, Math.floor(Number(v) || 0)))
}

function onDateConfirm() {
  const [y, m, d] = datePick.value
  form.value.recordDate = `${y}-${m}-${d}`
  showDate.value = false
}

function onMentorConfirm(v: any) {
  form.value.mentorId = v.selectedValues?.[0] ?? v.value ?? v
  const mt = mentors.value.find((x) => x.id === form.value.mentorId)
  mentorText.value = mt?.name || ''
  showMentor.value = false
}

async function onSubmit() {
  if (!form.value.recordDate) return showToast('请选择辅导日期')
  if (!form.value.mentorId) return showToast('请选择导师')
  if (!form.value.content.trim()) return showToast('请填写辅导内容')
  submitting.value = true
  try {
    await createTutoringRecord({
      mentorId: form.value.mentorId,
      recordDate: form.value.recordDate,
      durationMin: form.value.durationMin,
      topic: form.value.topic,
      content: form.value.content,
      harvest: form.value.harvest,
    })
    showToast('已保存，感谢沉淀 🌱')
    addShow.value = false
    await loadMine()
  } catch (e: any) {
    const msg = e?.response?.data?.message
    showToast(msg || '保存失败')
  } finally {
    submitting.value = false
  }
}

onMounted(async () => {
  await Promise.all([loadMine(), loadShared()])
  try {
    const r = await studentApi.myMentors()
    mentors.value = r.data || []
  } catch {
    mentors.value = []
  }
})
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
.user-info .login-id { font-size: 12px; color: #969799; max-width: 220px; }
.stat-bar { padding: 10px 16px; font-size: 13px; color: #646566; }
.stat-bar b { color: #1989fa; }
.loading { padding: 40px; text-align: center; color: #969799; }
.empty { padding: 40px 0; }
.rec-list { display: flex; flex-direction: column; gap: 12px; padding: 4px 16px 24px; }
.rec-card { background: #fff; border-radius: 12px; padding: 14px; }
.rec-card.shared { border-left: 3px solid #07c160; }
.rec-head { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-bottom: 8px; }
.rec-date { font-size: 15px; font-weight: 600; }
.rec-mentor { font-size: 12px; color: #969799; }
.rec-topic { font-size: 13px; color: #1989fa; margin-bottom: 6px; }
.rec-content { font-size: 14px; line-height: 1.6; color: #323233; white-space: pre-wrap; }
.rec-harvest { font-size: 13px; color: #07c160; margin-top: 8px; white-space: pre-wrap; }
.rec-comment { font-size: 13px; color: #646566; margin-top: 8px; background: #f7f8fa; padding: 8px; border-radius: 8px; white-space: pre-wrap; }
.sheet { height: 100%; overflow-y: auto; padding: 16px; }
.sheet-title { font-size: 16px; font-weight: 600; margin-bottom: 12px; }
.sheet-actions { display: flex; gap: 12px; padding: 16px; }
</style>
