import axios from 'axios'
import request from './request'
import { useAppStore } from '@/store'

const baseURL = import.meta.env.VITE_API_BASE || '/api'

// 导师专用实例：默认拦截器不挂 mentorToken，这里单独挂（与旧 chatHttp 同思路）
const mentorHttp = axios.create({ baseURL, timeout: 60000 })
mentorHttp.interceptors.request.use((config) => {
  const store = useAppStore()
  if (store.mentorToken) config.headers.Authorization = `Bearer ${store.mentorToken}`
  return config
})
mentorHttp.interceptors.response.use((r) => r.data, (e) => Promise.reject(e))

export interface TutoringRecord {
  id: string
  matchId: string | null
  studentId: string
  studentName: string
  mentorId: string
  mentorName: string
  recordDate: string
  durationMin: number
  topic: string
  content: string
  harvest: string
  mentorComment: string | null
  mentorCommentedAt: number | null
  createdAt: number
  updatedAt: number
}

// 学生：新增辅导收获记录
export function createTutoringRecord(payload: {
  matchId?: string
  mentorId?: string
  recordDate: string
  durationMin: number
  topic?: string
  content: string
  harvest?: string
}) {
  return request.post('/v1/tutoring-records', payload) as Promise<{ code: number; data: { record: TutoringRecord } }>
}

// 学生：我的记录 + 累计时长
export function getMyTutoringRecords() {
  return request.get('/v1/tutoring-records/mine') as Promise<{ code: number; data: { list: TutoringRecord[]; totalMinutes: number } }>
}

// 共享收获库（学生视角，沉淀为全体学员共享资产）
export function getSharedTutoringRecords() {
  return request.get('/v1/tutoring-records/shared') as Promise<{ code: number; data: { list: TutoringRecord[]; total: number } }>
}

// 导师：名下学员记录 + 累计服务时长
export function getMentorTutoringRecords() {
  return mentorHttp.get('/v1/tutoring-records/mentor') as Promise<{ code: number; data: { list: TutoringRecord[]; totalMinutes: number } }>
}

// 导师：对记录补充评论
export function commentTutoringRecord(id: string, comment: string) {
  return mentorHttp.post(`/v1/tutoring-records/${id}/comment`, { comment }) as Promise<{ code: number; data: { record: TutoringRecord } }>
}
