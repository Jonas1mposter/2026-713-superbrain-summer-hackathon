import request from './request'

const baseURL = import.meta.env.VITE_API_BASE || '/api'

export interface MentorSession {
  token: string
  mentorId: string
  mentorName: string
  type: 'mentor'
  mustChangePassword: boolean
}

// ───── P2：学生端 AI 匹配 + Top-5 选择 ─────
export interface StudentMatchMentor {
  id: string
  name: string
  avatar: string
  domains: string[]
  tags: string[]
  rating: number
  capacity: number
  region: string
  city: string
  industry: string
  serviceTypes: string[]
}
export interface StudentMatchItem {
  mentor: StudentMatchMentor
  score: number
  reasons: string[]
}
export interface StudentMatchVeto {
  mentor: { id: string; name: string; avatar: string; domains: string[] }
  reasons: string[]
}
export interface StudentMatchResult {
  student: {
    id: string
    name: string
    avatar: string
    interests: string[]
    goal: string
    grade: string
    needType: string
    personality: string
  }
  matches: StudentMatchItem[]
  vetoes: StudentMatchVeto[]
  weights: Record<string, number>
  rationale: string
  selectedMentorId: string | null
}

export const mentorApi = {
  login: (identifier: string, password: string) =>
    request.post('/v1/mentor/login', { identifier, password }) as Api<MentorSession>,

  // 学生查看自己的 AI 匹配结果（Top-N 推荐 + 是否已选）
  matches: () =>
    request.get('/v1/matches') as Api<StudentMatchResult>,

  // P2：学生从 Top-N 候选中选 1 位导师
  selectMentor: (mentorId: string) =>
    request.post('/v1/matches/select', { mentorId }) as Api<{ selectedMentorId: string }>,

  // 提交投诉（V2/1.6.3 增加 reasonType 原因分类）
  submitComplaint: (studentId: string, reason: string, reasonType: 'other' | 'illegal' | 'absence' | 'attitude' = 'other') =>
    request.post('/v1/mentor/complaint', { studentId, reason, reasonType }) as Api<{ complaintId: string; severity: string; aiSuggestion: string }>,

  // Alpha 1.9.12：我带的活动
  myEvents: () =>
    request.get('/v1/mentor/my-events') as Api<Array<{
      id: string
      title: string
      eventDate: string
      eventTime: string
      location: string
      status: string
      studentIds: string[]
      createdAt: number
    }>>,
}
