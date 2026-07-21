import request from './request'

// 案主画像（前端审核页左侧展示用）
export interface MatchStudent {
  id: string
  name: string
  avatar: string
  region?: string
  preferredSlots?: string[]
  requiredQualifications?: string[]
  interests?: string[]
  goal?: string
  // 飞书三表对齐
  gender?: string
  grade?: string
  personality?: string
  needType?: string
  preferredMentorGender?: string
  preferredSameRegion?: boolean
}

// 导师画像（前端审核页右侧展示用）
export interface MatchMentor {
  id: string
  name: string
  avatar: string
  region?: string
  availableSlots?: string[]
  qualifications?: string[]
  rating?: number
  capacity?: number
  maxCapacity?: number
  paused?: boolean
  domains?: string[]
  tags?: string[]
  // 飞书三表对齐
  gender?: string
  city?: string
  expectedStudentGender?: string
  monthlyAvailableSlots?: string[]
  currentStudentCount?: number
  serviceTypes?: string[]
  industry?: string
}

export interface AdminMatch {
  id: string
  studentId: string
  studentName: string
  mentorId: string
  mentorName: string
  score: number
  reasons: string[]
  status: 'pending' | 'approved' | 'rejected' | 'completed'
  createdAt: number
  reviewedAt?: number
  reviewedBy?: string
  // 前端打磨：审核页用，便于对比
  student?: MatchStudent
  mentor?: MatchMentor
  // 飞书三表对齐
  rank?: number
  dimensions?: FeatureVector
  // Alpha 1.9.17：各维度得分（加权后贡献分）
  dimScores?: Record<string, number>
}

// 9 维特征分（与后端 engine.ts v3 一致）
export interface FeatureVector {
  industry: number       // 行业/专业/职业 三合一
  need: number           // 需求-主题契合
  service: number        // 服务类型匹配
  personality: number    // 性格/心理契合
  rating: number         // 导师历史评分
  capacity: number       // 可带教余量
  region: number         // 地域匹配
  time: number           // 时间匹配
  qualification: number  // 资质匹配
}

export interface AdminAccount {
  id: string
  phone: string
  name: string
  type: 'mentor' | 'student'
  avatar: string
  interests?: string[]
  goal?: string
  domains?: string[]
  tags?: string[]
  rating?: number
  capacity?: number
  // 飞书三表对齐
  gender?: string
  city?: string
  grade?: string
  personality?: string
  needType?: string
  preferredMentorGender?: string
  preferredSameRegion?: boolean
  expectedStudentGender?: string
  monthlyAvailableSlots?: string[]
  currentStudentCount?: number
  serviceTypes?: string[]
  industry?: string
  region?: string
  paused?: boolean
  // 2026 暑期营员信息表新增字段
  school?: string
  wechat?: string
  tshirtSize?: string
  note?: string
  // V2 / Alpha 1.6.3：导师风险评估（仅后台可见）
  complaintOther?: number
  complaintIllegal?: number
  complaintAbsence?: number
  complaintAttitude?: number
  riskScore?: number
  riskLevel?: 'low' | 'medium' | 'high' | 'critical'
  riskUpdatedAt?: number
}

export interface AdminFeedback {
  id: string
  mentorId: string
  mentorName: string
  rating: number
  comment?: string
  isAnonymous: boolean
  studentIdAtSubmit?: string
  createdAt: number
}

export interface AdminSuggestion {
  id: string
  mentorId: string
  mentorName: string
  kind?: 'rating' | 'weight'      // V1.9.32：'rating'=评分调整 / 'weight'=权重调整
  currentRating: number
  suggestedRating: number
  suggestedDelta?: Record<string, number>  // kind='weight' 时存 9 维增量
  rationale: string
  confidence: 'high' | 'medium' | 'low'
  status: 'pending' | 'approved' | 'rejected'
  reviewerNote?: string
  reviewedBy?: string
  reviewedAt?: number
  createdAt: number
}

type Api<T> = Promise<{ code: number; data: T; message?: string }>

export const adminApi = {
  // 强密码登录（双入口协同：隐秘 URL 看密码 → 公开页输入密码登录）
  loginWithDailyPassword: (username: string, password: string) =>
    request.post('/v1/admin/login', { username, password }) as Api<{ token: string; username: string }>,

  // 强密码查看（隐秘 URL 调用，无鉴权——URL 路径本身就是凭证）
  getDailyPassword: () =>
    request.get('/v1/admin/daily-password') as Api<{ password: string; shown: boolean; createdAt: number }>,

  // 标记强密码已查看（点击复制后调用，永久隐藏）
  markDailyPasswordShown: () =>
    request.post('/v1/admin/daily-password/mark-shown') as Api<boolean>,

  // V1.9.16：移除 setDailyPassword —— V1.9.15 的"前端覆盖 D1"存在严重竞态/安全漏洞
  // （任意打开 secret page 的人都能覆写 D1 密码 = 任意登录后台）
  // 强密码来源 = 后端 D1 单一权威（公网）；前端只读 + sessionStorage 缓存（仅本地）

  // V1.9.17 / Alpha1.2：管理员修改密码
  // 改自己：POST /v1/admin/change-password  body={oldPassword, newPassword}
  changePassword: (oldPassword: string, newPassword: string) =>
    request.post('/v1/admin/change-password', { oldPassword, newPassword }) as Api<{ ok: true }>,

  // 改任意账号：POST /v1/admin/users/:id/change-password  body={newPassword}
  changeAnyPassword: (userId: string, newPassword: string) =>
    request.post(`/v1/admin/users/${encodeURIComponent(userId)}/change-password`, { newPassword }) as Api<{ ok: true }>,

  listMatches: (status?: string) =>
    request.get('/v1/admin/matches', { params: status ? { status } : {} }) as Api<AdminMatch[]>,

  approve: (id: string) =>
    request.post(`/v1/admin/matches/${id}/approve`) as Api<AdminMatch>,

  // 驳回可附理由（写入历史样本的 studentIntent 后缀，便于 AI 学习）
  reject: (id: string, reason = '') =>
    request.post(`/v1/admin/matches/${id}/reject`, { reason }) as Api<AdminMatch>,

  // 通用状态变更：pending / approved / completed / rejected
  updateMatchStatus: (id: string, status: 'pending' | 'approved' | 'completed' | 'rejected') =>
    request.post(`/v1/admin/matches/${id}/status`, { status }) as Api<AdminMatch>,

  regenerate: () =>
    request.post('/v1/admin/matches/regenerate') as Api<AdminMatch[]>,

  // V1.9.38 / Alpha 1.4.0：新建活动（bug fix - 匹配审核页原本没有"新建活动"入口）
  createEvent: (data: { title: string; description?: string; eventDate?: string; eventTime?: string; location?: string }) =>
    request.post('/v1/admin/events', data) as Api<{ event_id: string; title: string }>,

  // V1.9.39 / Alpha 1.4.1：活动列表（bug fix - 之前只 create 不 list，前端创建后看不到）
  listEvents: () =>
    request.get('/v1/admin/events') as Api<Array<{
      event_id: string
      title: string
      description?: string
      event_date?: string
      event_time?: string
      location?: string
      status?: string
      created_by?: string
      created_at?: number
      selectedMentorId?: string
      approvedAt?: number
      approvedBy?: string
      rejectedReason?: string
      studentIds?: string[]
    }>>,

  // V1.9.43 / Alpha 1.5.1：dev 重置 —— 清空所有测试数据，保留 admin
  resetData: (password: string) =>
    request.post('/v1/admin/dev/reset-data', { confirm: true, password }) as Api<{ cleared: Record<string, number>; kept: { admin: number } }>,

  // Alpha 1.9.11：导师工作时长看板
  mentorHours: () =>
    request.get('/v1/admin/mentors/hours') as Api<{
      rows: Array<{
        id: string; name: string; avatar?: string; gender?: string; city?: string;
        totalMinutes: number; totalHours: number; annualHoursCap: number;
        usedPercent: number; currentStudentCount: number; maxCapacity: number;
      }>
      totalMinutesAll: number; totalHoursAll: number
    }>,

  // V1.9.42 / Alpha 1.5.0：admin "我的"页用
  myInfo: () =>
    request.get('/v1/admin/my-info') as Api<{ username: string; role: string; type: string }>,

  myMatches: () =>
    request.get('/v1/admin/my-matches') as Api<Array<{
      id: string
      studentId: string
      studentName: string
      mentorId: string
      mentorName: string
      score: number
      status: 'pending' | 'approved' | 'rejected' | 'completed'
      reasons: string[]
      rank: number
      reviewedBy?: string
      reviewedAt?: number
      createdAt: number
    }>>,

  mentorView: (mentorId: string) =>
    request.get(`/v1/admin/mentor-view/${mentorId}`) as Api<{
      mentor: { id: string; name: string; avatar: string; rating?: number; organization?: string }
      students: Array<{ studentId: string; studentName: string; score: number; reviewedAt?: number }>
    }>,

  // V1.9.45 / Alpha 1.6.0：投诉管理
  listComplaints: (status?: string, severity?: string) =>
    request.get('/v1/admin/complaints', { params: { ...(status ? { status } : {}), ...(severity ? { severity } : {}) } }) as Api<Array<{
      id: string
      complainantId: string
      complainantRole: 'student' | 'mentor'
      targetId: string
      targetRole: 'student' | 'mentor'
      reason: string
      reasonType?: 'other' | 'illegal' | 'absence' | 'attitude'
      severity: 'pending' | 'low' | 'medium' | 'high' | 'critical'
      aiSuggestion?: string
      status: 'pending' | 'banned' | 'dismissed'
      resolvedBy?: string
      resolvedAt?: number
      resolutionNote?: string
      createdAt: number
    }>>,

  // V1.9.46：白名单"封号"—— 一次删白名单 + 标所有 pending 投诉为 banned
  banWithComplaints: (id: string, note?: string) =>
    request.post(`/v1/admin/accounts/${id}/ban-with-complaints`, { note }) as Api<{ banned: boolean; targetId: string; complaintsResolved: number }>,

  // V1.9.46：拉取某 target 用户的投诉（白名单"封号"弹窗显示）
  listComplaintsByTarget: (id: string, status?: string) =>
    request.get(`/v1/admin/accounts/${id}/complaints`, { params: status ? { status } : {} }) as Api<Array<{
      id: string
      complainantId: string
      complainantRole: 'student' | 'mentor'
      targetId: string
      targetRole: 'student' | 'mentor'
      reason: string
      reasonType?: 'other' | 'illegal' | 'absence' | 'attitude'
      severity: 'pending' | 'low' | 'medium' | 'high' | 'critical'
      aiSuggestion?: string
      status: 'pending' | 'banned' | 'dismissed'
      createdAt: number
    }>>,

  banComplaint: (id: string, note?: string) =>
    request.post(`/v1/admin/complaints/${id}/ban`, { note }) as Api<{ banned: boolean; targetId: string }>,

  dismissComplaint: (id: string, note?: string) =>
    request.post(`/v1/admin/complaints/${id}/dismiss`, { note }) as Api<{ dismissed: boolean }>,

  aiJudgeComplaint: (id: string) =>
    request.post(`/v1/admin/complaints/${id}/ai-judge`, {}) as Api<{ severity: string; aiSuggestion: string }>,

  autoBanCheck: () =>
    request.post('/v1/admin/complaints/auto-ban-check', {}) as Api<{ autoBanned: any[] }>,

  // V2 / Alpha 1.6.3：导师风险评估（仅后台）
  mentorRiskList: () =>
    request.get('/v1/admin/mentors/risk') as Api<{ list: Array<{
      id: string
      name: string
      avatar: string
      city: string
      complaintOther: number
      complaintIllegal: number
      complaintAbsence: number
      complaintAttitude: number
      riskScore: number
      riskLevel: 'low' | 'medium' | 'high' | 'critical'
      riskUpdatedAt: number
    }> }>,

  recomputeMentorRisk: () =>
    request.post('/v1/admin/mentors/risk/recompute', {}) as Api<{ recomputed: number }>,

  // V1.9.40 / Alpha 1.4.1：活动审批 4 个端点 + AI 推
  getEvent: (id: string) =>
    request.get(`/v1/admin/events/${id}`) as Api<any>,

  updateEvent: (id: string, patch: any) =>
    request.patch(`/v1/admin/events/${id}`, patch) as Api<any>,

  approveEvent: (id: string, mentorId: string) =>
    request.post(`/v1/admin/events/${id}/approve`, { mentorId }) as Api<any>,

  rejectEvent: (id: string, reason: string) =>
    request.post(`/v1/admin/events/${id}/reject`, { reason }) as Api<any>,

  resetEvent: (id: string) =>
    request.post(`/v1/admin/events/${id}/reset`, {}) as Api<any>,

  completeEvent: (id: string) =>
    request.post(`/v1/admin/events/${id}/complete`, {}) as Api<any>,

  aiMentorSuggestion: (id: string, studentId: string) =>
    request.post(`/v1/admin/events/${id}/ai-mentor-suggestion`, { studentId }) as Api<{
      suggestion: { mentorId: string; mentorName: string; score: number; reasons: string[] } | null
      reason: string
    }>,

  // V1.9.42 / Alpha 1.9.3：批量 AI 智能匹配（对学生×导师做 9 维评分，写入 event_pairs）
  matchEvent: (id: string) =>
    request.post(`/v1/admin/events/${id}/match`, {}) as Api<{
      pairs: Array<any>; total: number; topN: number; hardFiltered: number
    }>,

  listAccounts: (type?: string) =>
    request.get('/v1/admin/accounts', { params: type ? { type } : {} }) as Api<AdminAccount[]>,

  // 拉取学生白名单（用于"按学生筛选匹配"）
  listStudents: () =>
    request.get('/v1/admin/students') as Api<AdminAccount[]>,

  addAccount: (data: Partial<AdminAccount> & { phone: string; password: string; name: string; type: string }) =>
    request.post('/v1/admin/accounts', data) as Api<AdminAccount>,

  updateAccount: (id: string, data: Partial<AdminAccount>) =>
    request.patch(`/v1/admin/accounts/${id}`, data) as Api<AdminAccount>,

  deleteAccount: (id: string) =>
    request.delete(`/v1/admin/accounts/${id}`) as Api<boolean>,

  // v2 学生反馈 + AI 调整建议
  listFeedback: (mentorId?: string) =>
    request.get('/v1/admin/feedback', { params: mentorId ? { mentorId } : {} }) as Api<AdminFeedback[]>,

  generateSuggestions: () =>
    request.post('/v1/admin/suggestions/generate') as Api<{ count: number; rationale: string; suggestions: AdminSuggestion[] }>,

  listSuggestions: (status?: 'pending' | 'approved' | 'rejected', kind?: 'rating' | 'weight') =>
    request.get('/v1/admin/suggestions', { params: { ...(status ? { status } : {}), ...(kind ? { kind } : {}) } }) as Api<AdminSuggestion[]>,

  approveSuggestion: (id: string, note = '') =>
    request.post(`/v1/admin/suggestions/${id}/approve`, { note }) as Api<AdminSuggestion>,

  rejectSuggestion: (id: string, note: string) =>
    request.post(`/v1/admin/suggestions/${id}/reject`, { note }) as Api<AdminSuggestion>,

  // v3 性格标签库
  listPersonalityTags: () =>
    request.get('/v1/admin/personality-tags') as Api<Array<{ tag_id: string; tag_name: string; category: string }>>,

  // v3 AI 性格标准化
  formatPersonality: (raw: string) =>
    request.post('/v1/admin/ai/format-personality', { raw }) as Api<{
      tags: string[]
      summary: string
      formatted: string
      fallback?: 'ai' | 'keyword_match'
      needManualPick?: boolean
      candidateTags?: string[]
    }>,

  // P4：Agent 提醒引擎 —— 提醒状态
  listReminders: (status?: string, stage?: string) =>
    request.get('/v1/admin/reminders', {
      params: { ...(status ? { status } : {}), ...(stage ? { stage } : {}) },
    }) as Api<{ total: number; reminders: ReminderState[] }>,

  confirmReminder: (id: string) =>
    request.post(`/v1/admin/reminders/${id}/confirm`) as Api<{ ok: true }>,

  escalateReminder: (id: string) =>
    request.post(`/v1/admin/reminders/${id}/escalate`) as Api<{ ok: boolean; error?: string }>,

  sendReminderNow: (id: string) =>
    request.post(`/v1/admin/reminders/${id}/send-now`) as Api<{ ok: true }>,

  // P4 增强：导师飞书未响应逐次记录
  listNonresponses: (mentorId?: string) =>
    request.get('/v1/admin/reminders/nonresponses', {
      params: mentorId ? { mentorId } : {},
    }) as Api<{ total: number; logs: ReminderNonresponseLog[] }>,

  // P4 增强：各导师未响应次数聚合
  nonresponseSummary: () =>
    request.get('/v1/admin/reminders/nonresponses', {
      params: { summary: '1' },
    }) as Api<{ total: number; summary: { mentorId: string; count: number }[] }>,

  // Alpha 1.9.10 / CSV 批量导入
  csvImport: (data: { type: 'student' | 'mentor'; csv: string }) =>
    request.post('/v1/admin/csv/import', data) as Api<{
      batchId: string; type: string; total: number; validCount: number; invalidCount: number;
      rows: Array<{ rowIndex: number; fields: Record<string, any>; errors: string[]; valid: boolean }>
    }>,

  csvCommit: (batchId: string) =>
    request.post(`/v1/admin/csv/import/${batchId}/commit`) as Api<{
      ok: boolean; imported: number; skipped: number; failed: number; details: string[]
    }>,

  // Alpha 1.9.15：权重配置
  getMatchConfig: () =>
    request.get('/v1/admin/match-config') as Api<{ weights: Record<string, number>; usingDefault: boolean; strongMin: number; cautionMax: number; topN: number }>,

  setMatchConfig: (weights: Record<string, number>) =>
    request.put('/v1/admin/match-config', { weights }) as Api<{ before: Record<string, number>; after: Record<string, number>; strongMin: number; cautionMax: number }>,

  // Alpha 1.9.15：触发 AI 权重分析
  triggerWeightAnalysis: () =>
    request.post('/v1/admin/lark/cron/weekly-weight-analysis') as Api<{ saved: number; total: number; rationale: string }>,
}

// P4：提醒状态（Agent 提醒引擎）
export interface ReminderState {
  id: string
  matchId: string
  studentId: string | null
  mentorId: string | null
  stage: 'first_comm' | 'no_reply' | 'quarterly'
  scenario: string
  channel: 'feishu' | 'wechat'
  strikeCount: number
  maxStrikes: number
  status: 'active' | 'done' | 'handoff' | 'expired'
  lastSentAt: number | null
  nextSendAt: number | null
  doneAt: number | null
  createdAt: number
  updatedAt: number
}

// P4 增强：导师飞书未响应逐次记录
export interface ReminderNonresponseLog {
  id: string
  mentorId: string | null
  matchId: string | null
  studentId: string | null
  stage: 'first_comm' | 'no_reply' | 'quarterly'
  strikeIndex: number
  reminderId: string | null
  detectedAt: number
  createdAt: number
}
