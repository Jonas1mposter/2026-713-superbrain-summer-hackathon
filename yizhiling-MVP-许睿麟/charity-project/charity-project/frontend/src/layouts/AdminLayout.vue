<template>
  <div class="admin-layout">
    <van-nav-bar title="管理后台" fixed placeholder>
      <template #right>
        <van-button type="danger" size="small" @click="onLogout">退出</van-button>
      </template>
    </van-nav-bar>
    <main class="layout-body">
      <router-view />
    </main>
    <van-tabbar route fixed placeholder>
      <van-tabbar-item to="/admin/matches" icon="checked">匹配审核</van-tabbar-item>
      <van-tabbar-item to="/admin/events" icon="todo-list-o">活动</van-tabbar-item>
      <van-tabbar-item to="/admin/complaints" icon="warning-o">投诉</van-tabbar-item>
      <van-tabbar-item to="/admin/dashboard" icon="bar-chart-o">看板</van-tabbar-item>
      <van-tabbar-item to="/admin/reminders" icon="bell">提醒</van-tabbar-item>
      <van-tabbar-item to="/admin/accounts" icon="friends-o">白名单</van-tabbar-item>
      <van-tabbar-item to="/admin/suggestions" icon="bulb-o">AI 建议</van-tabbar-item>
      <van-tabbar-item to="/admin/my" icon="user-o">我的</van-tabbar-item>
    </van-tabbar>
  </div>
</template>

<script setup lang="ts">
import { useRouter } from 'vue-router'
import { showDialog } from 'vant'
import { useAppStore } from '@/store'

const store = useAppStore()
const router = useRouter()

// 重要操作：管理员退出 → 二次确认
function onLogout() {
  showDialog({
    title: '退出管理后台',
    message: '退出后需要重新输入管理员账号密码，确认退出？',
    showCancelButton: true,
    confirmButtonText: '确认退出',
    confirmButtonColor: '#ee0a24',
  })
    .then(() => {
      store.clearAdminSession()
      router.replace('/admin/login')
    })
    .catch(() => { /* 取消 */ })
}
</script>

<style scoped>
.admin-layout { min-height: 100vh; background: #f7f8fa; }
.layout-body { padding: 12px 0; }
/* V1.9.44 bug fix：5 个 tab 文字不换行（"匹配审核" "AI 建议" 等长文字不撑爆） */
:deep(.van-tabbar-item__text) {
  max-width: 100%;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>
