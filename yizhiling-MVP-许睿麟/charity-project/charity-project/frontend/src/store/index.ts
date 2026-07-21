import { defineStore } from 'pinia'

export const useAppStore = defineStore('app', {
  state: () => ({
    appName: '志愿者导师 AI 管理体系',
    // 管理员鉴权（v4 起 TOTP 6 位动态码）
    adminToken: (localStorage.getItem('at') || null) as string | null,
    adminUser: (localStorage.getItem('au') || null) as string | null,
    // v2 学生鉴权（孤儿友好：username / studentId / phone 三选一）
    studentToken: (localStorage.getItem('st') || null) as string | null,
    studentId: (localStorage.getItem('si') || null) as string | null,
    studentName: (localStorage.getItem('sn') || null) as string | null,
    studentLoginId: (localStorage.getItem('sl') || null) as string | null,
    // V1.9.45 / Alpha 1.6.0：mentor 独立登录 session
    mentorToken: (localStorage.getItem('mt') || null) as string | null,
    mentorId: (localStorage.getItem('mi') || null) as string | null,
    mentorName: (localStorage.getItem('mn') || null) as string | null,
  }),
  getters: {
    isAdminLoggedIn: (s) => !!s.adminToken && !!s.adminUser,
    isStudentLoggedIn: (s) => !!s.studentToken && !!s.studentId,
    isMentorLoggedIn: (s) => !!s.mentorToken && !!s.mentorId,
    /** 兼容朋友版 studentInfo 对象：从分离字段合成 */
    studentInfo: (s) => s.studentId ? {
      id: s.studentId,
      name: s.studentName || s.studentId,
      phone: s.studentLoginId || s.studentId,
      type: 'student' as const,
      avatar: '👤',
    } : null,
  },
  actions: {
    setAdminSession(token: string, username: string) {
      this.adminToken = token
      this.adminUser = username
      localStorage.setItem('at', token)
      localStorage.setItem('au', username)
    },
    clearAdminSession() {
      this.adminToken = null
      this.adminUser = null
      localStorage.removeItem('at')
      localStorage.removeItem('au')
    },
    setStudentSession(token: string, studentId: string, name: string, loginId: string) {
      this.studentToken = token
      this.studentId = studentId
      this.studentName = name
      this.studentLoginId = loginId
      localStorage.setItem('st', token)
      localStorage.setItem('si', studentId)
      localStorage.setItem('sn', name)
      localStorage.setItem('sl', loginId)
    },
    updateStudentToken(token: string) {
      this.studentToken = token
      localStorage.setItem('st', token)
    },
    clearStudentSession() {
      this.studentToken = null
      this.studentId = null
      this.studentName = null
      this.studentLoginId = null
      localStorage.removeItem('st')
      localStorage.removeItem('si')
      localStorage.removeItem('sn')
      localStorage.removeItem('sl')
    },
    // V1.9.45 / Alpha 1.6.0：mentor 登录
    setMentorSession(token: string, mentorId: string, mentorName: string) {
      this.mentorToken = token
      this.mentorId = mentorId
      this.mentorName = mentorName
      localStorage.setItem('mt', token)
      localStorage.setItem('mi', mentorId)
      localStorage.setItem('mn', mentorName)
    },
    clearMentorSession() {
      this.mentorToken = null
      this.mentorId = null
      this.mentorName = null
      localStorage.removeItem('mt')
      localStorage.removeItem('mi')
      localStorage.removeItem('mn')
    },
  },
})
