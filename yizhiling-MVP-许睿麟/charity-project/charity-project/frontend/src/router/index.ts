import { createRouter, createWebHistory } from 'vue-router'
import { useAppStore } from '@/store'
import AdminLayout from '@/layouts/AdminLayout.vue'
import MobileLayout from '@/layouts/MobileLayout.vue'

// V1.9.17 / Alpha1.2：强密码 + secret page 整体废弃
// 保留常量定义仅为兼容老链接（导出但不再用）
const SECRET_PWD_PATH = '/admin-secret-7f3a2b9d8c4e'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    // ===== 公共端（MobileLayout + 底部Tabbar）=====
    {
      path: '/',
      component: MobileLayout,
      children: [
        { path: '', redirect: '/login' },
        { path: 'about', name: 'about', component: () => import('@/views/About.vue') },
      ],
    },

    // ===== 学生端：公共登录 + 匹配查看 + 个人中心 =====
    { path: '/login', name: 'login', component: () => import('@/views/Login.vue') },
    { path: '/match', name: 'match', component: () => import('@/views/Match.vue') },
    { path: '/my', name: 'my', component: () => import('@/views/My.vue') },
    // V1.9.28：站内通知中心
    { path: '/notifications', name: 'notifications', component: () => import('@/views/Notifications.vue') },

    // ===== 管理员端（普通账号密码登录，无强密码/无 secret page）=====
    { path: '/admin/login', name: 'adminLogin', component: () => import('@/views/admin/AdminLogin.vue') },
    {
      path: '/admin',
      component: AdminLayout,
      children: [
        { path: '', redirect: '/admin/matches' },
        { path: 'matches', name: 'adminMatches', component: () => import('@/views/admin/AdminMatches.vue') },
        { path: 'accounts', name: 'adminAccounts', component: () => import('@/views/admin/AdminAccounts.vue') },
        // V1.9.40 / Alpha 1.4.1：活动管理（独立 Tab）
        { path: 'events', name: 'adminEvents', component: () => import('@/views/admin/AdminEvents.vue') },
        { path: 'events/:id', name: 'adminEventDetail', component: () => import('@/views/admin/AdminEventDetail.vue') },
        // V1.9.42 / Alpha 1.5.0：admin "我的"
        { path: 'my', name: 'adminMy', component: () => import('@/views/admin/AdminMy.vue') },
        // V1.9.45 / Alpha 1.6.0：投诉管理
        { path: 'complaints', name: 'adminComplaints', component: () => import('@/views/admin/AdminComplaints.vue') },
        // V2 / Alpha 1.6.3：导师风险评估（仅后台）
        { path: 'mentors/risk', name: 'adminMentorRisk', component: () => import('@/views/admin/AdminMentorRisk.vue') },
        // Alpha 1.9.11：导师工作时长看板
        { path: 'mentors/hours', name: 'adminMentorHours', component: () => import('@/views/admin/AdminMentorHours.vue') },
        // Alpha 1.9.12：数据看板聚合页（取代独立的风险/时长 tab）
        { path: 'dashboard', name: 'adminDashboard', component: () => import('@/views/admin/AdminDashboard.vue') },
        { path: 'suggestions', name: 'adminSuggestions', component: () => import('@/views/admin/AdminSuggestions.vue') },
        // V2 / Alpha 1.7.0：辅导收获存储台（管理员：数据留痕 / 导出）
        { path: 'tutoring', name: 'adminTutoring', component: () => import('@/views/admin/AdminTutoring.vue') },
        // V1.9.17 / Alpha1.2：管理员改密 tab
        { path: 'change-password', name: 'adminChangePassword', component: () => import('@/views/admin/AdminChangePassword.vue') },
        // P4：Agent 提醒引擎 —— 提醒状态
        { path: 'reminders', name: 'adminReminders', component: () => import('@/views/admin/AdminReminders.vue') },
      ],
    },

    // ===== v2 学生端（孤儿友好，独立入口）=====
    // Alpha 1.9.17：统一到公共登录页
    { path: '/student/login', redirect: '/login' },
    { path: '/student/change-password', name: 'studentChangePwd', component: () => import('@/views/student/StudentChangePassword.vue') },
    { path: '/student/home', name: 'studentHome', component: () => import('@/views/student/StudentHome.vue') },
    // V2 / Alpha 1.7.0：辅导收获存储台（学生端）
    { path: '/student/tutoring', name: 'studentTutoring', component: () => import('@/views/student/TutoringRecords.vue') },

    // ===== V1.9.45 导师端（独立登录）=====
    // Alpha 1.9.17：统一到公共登录页
    { path: '/mentor/login', redirect: '/login' },
    { path: '/mentor/my', name: 'mentorMy', component: () => import('@/views/mentor/MentorMy.vue') },
    // V2 / Alpha 1.7.0：辅导收获存储台（导师端：评论补充）
    { path: '/mentor/tutoring', name: 'mentorTutoring', component: () => import('@/views/mentor/TutoringReview.vue') },

    // 404 → 根据登录态兜底跳转到合适页面
    {
      path: '/:pathMatch(.*)*',
      redirect: () => {
        // V1.9.44 bug fix：之前固定 redirect '/' → MobileLayout → /login（学生登录页）
        //   改为按登录态智能跳
        // Alpha 1.9.17：增加 mentor 登录态检测
        const store = useAppStore()
        if (store.isAdminLoggedIn) return '/admin/matches'
        if (store.isMentorLoggedIn) return '/mentor/my'
        if (store.isStudentLoggedIn) return '/match'
        return '/login'
      },
    },
  ],
})

// 公开路由（无需鉴权）
const PUBLIC_PATHS = new Set([
  '/', '/about', '/login',
  '/admin/login',
  '/student/login', '/student/change-password',
  '/mentor/login',
])

// 路由守卫
router.beforeEach((to, _from, next) => {
  const store = useAppStore()

  if (PUBLIC_PATHS.has(to.path)) {
    // V1.9.20 / Alpha 1.1.3：移除"已登录 admin 访问 /admin/login 自动跳走"逻辑
    // 每次进入后台都必须重新验证密码（防 token 泄露 = 永久后门）
    // Alpha 1.9.17：统一登录页，已登录学生/导师跳转对应主页
    if (store.isStudentLoggedIn && to.path === '/login') {
      return next('/match')
    }
    if (store.isMentorLoggedIn && to.path === '/login') {
      return next('/mentor/my')
    }
    return next()
  }

  // 学生端（新公共端）：匹配页 + 我的 → 需要 student token
  if (to.path === '/match' || to.path === '/my') {
    if (!store.isStudentLoggedIn) return next('/login')
    return next()
  }

  // 学生端（v2 独立入口）
  if (to.path.startsWith('/student/')) {
    if (!store.isStudentLoggedIn) return next('/student/login')
    return next()
  }

  // V1.9.45 / Alpha 1.6.0：mentor 端（独立登录）
  if (to.path.startsWith('/mentor/')) {
    if (!store.isMentorLoggedIn) return next('/mentor/login')
    return next()
  }

  // 管理后台路由需要 admin token
  if (!store.isAdminLoggedIn) return next('/admin/login')
  return next()
})

export { SECRET_PWD_PATH }

export default router
