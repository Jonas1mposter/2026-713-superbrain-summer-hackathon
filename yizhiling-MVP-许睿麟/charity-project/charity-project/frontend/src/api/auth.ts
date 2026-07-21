import request from './request'

// Alpha 1.9.17：通用登录支持学生/导师双类型
export type LoginResult = {
  token: string
  name: string
  mustChangePassword: boolean
  type: 'student' | 'mentor'
  // 学生特有
  studentId?: string
  studentLoginId?: string
  firstLoginDelta?: number
  // 导师特有
  mentorId?: string
  mentorName?: string
}

export const authApi = {
  /** 通用登录（自动识别学生/导师） */
  login: (identifier: string, password: string) =>
    request.post('/v1/login', { identifier, password }) as Promise<{
      code: number; message: string; data: LoginResult
    }>,

  /** 学生退出登录（前端清 session 即可，无需后端） */
  logout: () =>
    Promise.resolve({ code: 0, data: true } as const),
}
