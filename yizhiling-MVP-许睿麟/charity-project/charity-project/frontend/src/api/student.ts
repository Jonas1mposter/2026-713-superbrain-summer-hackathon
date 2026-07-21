// 学生端 API（孤儿友好：username / studentId / phone 三选一登录）

export interface StudentSession {
  token: string
  studentId: string           // 内部 id（accounts.id）
  studentLoginId: string      // 外部显示用（studentId 或 username 或 phone）
  name: string
  mustChangePassword: boolean
}

export interface MentorListItem {
  id: string
  name: string
  avatar: string
  rating?: number
  capacity?: number
  maxCapacity?: number
  domains?: string[]
  tags?: string[]
  region?: string
  // 飞书三表对齐
  gender?: string
  city?: string
  currentStudentCount?: number
}

export interface FeedbackResult {
  id: string
  message: string
  // V1.9.8 激励
  pointDelta?: number
  totalPoints?: number
  level?: string
}

// V1.9.45 / Alpha 1.6.0：投诉
export interface Complaint {
  id: string
  complainantId: string
  complainantRole: 'student' | 'mentor'
  targetId: string
  targetRole: 'student' | 'mentor'
  reason: string
  severity: 'pending' | 'low' | 'medium' | 'high' | 'critical'
  aiSuggestion?: string
  status: 'pending' | 'banned' | 'dismissed'
  resolvedBy?: string
  resolvedAt?: number
  resolutionNote?: string
  createdAt: number
}

// V1.9.8 激励
export interface StudentPoints {
  studentId: string
  points: number
  level: string
  updatedAt: number
}
export interface PointEvent {
  id: string
  studentId: string
  event: string
  delta: number
  refId?: string
  createdAt: number
}

import request from './request'

type Api<T> = Promise<{ code: number; data: T; message?: string }>

export const studentApi = {
  login: (identifier: string, password: string) =>
    request.post('/v1/student/login', { identifier, password }) as Api<StudentSession>,

  changePassword: (newPassword: string) =>
    request.post('/v1/student/change-password', { newPassword }) as Api<{ token: string; mustChangePassword: boolean }>,

  myMentors: () =>
    request.get('/v1/student/my-mentors') as Api<MentorListItem[]>,

  submitFeedback: (mentorId: string, rating: number, comment?: string, isAnonymous = false) =>
    request.post('/v1/student/feedback', { mentorId, rating, comment, isAnonymous }) as Api<FeedbackResult>,

  // V1.9.45 / Alpha 1.6.0：投诉（V2/1.6.3 增加 reasonType 原因分类）
  submitComplaint: (mentorId: string, reason: string, reasonType: 'other' | 'illegal' | 'absence' | 'attitude' = 'other') =>
    request.post('/v1/student/complaint', { mentorId, reason, reasonType }) as Api<{ complaintId: string; severity: string; aiSuggestion: string }>,

  myComplaints: () =>
    request.get('/v1/student/my-complaints') as Api<Complaint[]>,

  // V1.9.8 激励：积分 + 事件
  getMyStats: () =>
    request.get('/v1/student/me/stats') as Api<{ points: StudentPoints; events: PointEvent[] }>,

  // V1.9.42 / Alpha 1.5.0：「我的」页用 - 学生之前的匹配记录
  myMatches: () =>
    request.get('/v1/student/my-matches') as Api<Array<{
      id: string
      mentorId: string
      mentorName: string
      score: number
      status: 'pending' | 'approved' | 'rejected'
      reasons: string[]
      rank: number
      reviewedBy?: string
      reviewedAt?: number
      createdAt: number
    }>>,

  // Alpha 1.9.12：我的活动
  myEvents: () =>
    request.get('/v1/student/my-events') as Api<Array<{
      id: string
      title: string
      eventDate: string
      eventTime: string
      location: string
      status: string
      mentorId?: string
      createdAt: number
    }>>,

  // V1.9.28 站内通知中心
  getNotifications: (onlyUnread = false) =>
    request.get('/v1/student/notifications', { params: onlyUnread ? { onlyUnread: 1 } : {} }) as Api<{
      list: Array<{ id: string; type: string; title: string; body: string; relatedUrl: string | null; isRead: boolean; createdAt: number; readAt: number | null }>
      unreadCount: number
    }>,
  markNotificationRead: (id: string) =>
    request.post(`/v1/student/notifications/${id}/read`) as Api<{ read: true }>,
}
