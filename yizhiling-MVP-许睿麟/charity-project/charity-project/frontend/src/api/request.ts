import axios from 'axios'
import { showToast } from 'vant'
import { useAppStore } from '@/store'
import router from '@/router'

const baseURL = import.meta.env.VITE_API_BASE || '/api'

const request = axios.create({ baseURL, timeout: 60000 })  // V1.9.38：30s → 60s（regenerate 60+ match 实际需要 15-20s，留余量）

// 请求拦截：自动注入 Authorization（学生 token 优先，回退 admin token）
request.interceptors.request.use((config) => {
  const store = useAppStore()
  if (store.studentToken) {
    config.headers.Authorization = `Bearer ${store.studentToken}`
  } else if (store.adminToken) {
    config.headers.Authorization = `Bearer ${store.adminToken}`
  }
  return config
})

// 把 axios 错误码映射成更友好的中文提示
function friendlyError(error: any): string {
  const data = error?.response?.data
  // 后端返回的业务 message 优先（往往最精确）
  if (data?.message && typeof data.message === 'string') {
    return data.message
  }
  const status = error?.response?.status
  if (status === 401) return '登录已过期，请重新登录'
  if (status === 403) return '没有权限'
  if (status === 404) return '资源不存在'
  if (status === 429) return '请求过于频繁，请稍后重试'
  if (status === 500) return '服务暂不可用，请稍后重试'
  if (status === 502 || status === 503 || status === 504) return '服务维护中，请稍后重试'
  // 网络层错误
  if (error?.code === 'ECONNABORTED' || error?.message?.includes('timeout')) {
    return '请求超时，请稍后重试'
  }
  if (error?.message?.includes('Network')) {
    return '网络连接失败，请检查网络'
  }
  return error?.message || '请求失败'
}

// 响应拦截：剥 axios 包裹 + 统一错误提示 + 401 清 session 跳登录
request.interceptors.response.use(
  (response) => response.data,
  (error) => {
    const data = error?.response?.data
    const code = data?.code
    const status = error?.response?.status
    if (code === 401 || status === 401) {
      const store = useAppStore()
      // 根据当前在哪个区域清不同 session
      if (store.isStudentLoggedIn) {
        store.clearStudentSession()
        router.replace('/student/login')
      } else {
        store.clearAdminSession()
        router.replace('/admin/login')
      }
      showToast('登录已过期，请重新登录')
      return Promise.reject(error)
    }
    showToast(friendlyError(error))
    return Promise.reject(error)
  },
)

export default request
