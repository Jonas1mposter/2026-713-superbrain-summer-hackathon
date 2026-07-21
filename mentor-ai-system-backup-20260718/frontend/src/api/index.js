import axios from 'axios'
import { auth } from '../auth'

const api = axios.create({
  baseURL: '/api',
  timeout: 30000,
})

// 请求拦截器：自动附带登录令牌
api.interceptors.request.use((config) => {
  const token = auth.getToken()
  if (token) {
    config.headers.Authorization = 'Bearer ' + token
  }
  return config
})

// ===== 认证 API =====
export const authApi = {
  login: (data) => api.post('/auth/login', data),
  me: () => api.get('/auth/me'),
  logout: () => api.post('/auth/logout'),
}

// ===== 导师 API =====
export const mentorApi = {
  list: (params) => api.get('/mentors', { params }),
  get: (id) => api.get(`/mentors/${id}`),
  create: (data) => api.post('/mentors', data),
  update: (id, data) => api.put(`/mentors/${id}`, data),
  delete: (id) => api.delete(`/mentors/${id}`),
  approve: (id) => api.post(`/mentors/${id}/approve`),
  reject: (id) => api.post(`/mentors/${id}/reject`),
  evaluations: (id) => api.get(`/mentors/${id}/evaluation`),
  activities: (id) => api.get(`/mentors/${id}/activities`),
  medals: (id) => api.get(`/mentors/${id}/medals`),
}

// ===== 学生 API =====
export const studentApi = {
  list: (params) => api.get('/students', { params }),
  get: (id) => api.get(`/students/${id}`),
  create: (data) => api.post('/students', data),
  update: (id, data) => api.put(`/students/${id}`, data),
  delete: (id) => api.delete(`/students/${id}`),
  activities: (id) => api.get(`/students/${id}/activities`),
}

// ===== 匹配 API =====
export const matchingApi = {
  run: (data) => api.post('/matching/run', data),
  recommendations: (studentId) => api.get(`/matching/recommendations/${studentId}`),
  listMatches: (params) => api.get('/matching/matches', { params }),
  confirm: (matchId) => api.post(`/matching/matches/${matchId}/confirm`),
  reject: (matchId) => api.post(`/matching/matches/${matchId}/reject`),
  apply: (studentId, mentorId) => api.post('/matching/apply', { studentId, mentorId }),
  discoverStudents: (mentorId, params) => api.get(`/matching/discover-students/${mentorId}`, { params }),
  auto: (data) => api.post('/matching/auto', data || {}),
  manualMatch: (data) => api.post('/matching/manual-match', data),
}

// ===== 活动 API =====
export const eventApi = {
  list: (params) => api.get('/events', { params }),
  get: (id) => api.get(`/events/${id}`),
  create: (data) => api.post('/events', data),
  update: (id, data) => api.put(`/events/${id}`, data),
  register: (eventId, data) => api.post(`/events/${eventId}/register`, data),
  confirmReg: (eventId, regId) => api.post(`/events/${eventId}/registrations/${regId}/confirm`),
  submitFeedback: (eventId, data) => api.post(`/events/${eventId}/feedback`, data),
  listFeedbacks: (eventId) => api.get(`/events/${eventId}/feedbacks`),
}

// ===== 评估 API =====
export const evaluationApi = {
  list: (params) => api.get('/evaluations', { params }),
  get: (id) => api.get(`/evaluations/${id}`),
  run: (mentorId, data) => api.post(`/evaluations/run/${mentorId}`, data),
  runBatch: (data) => api.post('/evaluations/run-batch', data),
  stats: () => api.get('/evaluations/stats'),
}

// ===== 通知 API =====
export const notificationApi = {
  list: (params) => api.get('/notifications', { params }),
  send: (data) => api.post('/notifications/send', data),
  templates: () => api.get('/notifications/templates'),
}

// ===== 仪表盘 API =====
export const dashboardApi = {
  stats: () => api.get('/dashboard/stats'),
  gradeDist: () => api.get('/dashboard/mentor-grade-distribution'),
  activityTrend: () => api.get('/dashboard/monthly-activity-trend'),
  matchTrend: () => api.get('/dashboard/match-success-trend'),
  automation: () => api.get('/dashboard/automation-stats'),
}

// ===== 聊天 API =====
export const chatApi = {
  conversations: (type, id) => api.get('/chat/conversations', { params: { type, id } }),
  messages: (type, id, otherType, otherId, params) => api.get('/chat/messages', {
    params: { type, id, otherType, otherId, ...params },
  }),
  send: (data) => api.post('/chat/send', data),
  unreadCount: (type, id) => api.get('/chat/unread-count', { params: { type, id } }),
}

// ===== 课程 API =====
export const courseApi = {
  list: (params) => api.get('/courses', { params }),
  get: (id) => api.get(`/courses/${id}`),
  categories: () => api.get('/courses/categories'),
}

export default api
