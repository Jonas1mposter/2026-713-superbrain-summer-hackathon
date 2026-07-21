import { Hono } from 'hono'
import {
  adminAccount,
  type Match,
  findAccountByPhone,
  getAccount,
  listAccounts,
  addAccount,
  updateAccount,
  deleteAccount,
  regenerateAllMatches,
  deriveWeightsIfNeeded,
  buildStudentMatches,
  addHistoryRecord,
  deleteHistoryRecord,
  clearHistoryRecords,
  getTokenSecret,
  resetHistoryRecords,
  listHistory,
  createAdminToken,
  verifyAdminToken,
  initIfEmpty,
  getMatch,
  updateMatchReview,
  listMatches,
} from '../../data/mockData'
import { requireAdmin } from '../../middleware/auth'
import type { AppVariables } from '../../app'
import {
  getAdminTotp,
  saveAdminTotp,
  deleteAdminTotp,
  updateAdminTotpLastUsed,
  ensureDailyPassword,
  getDailyPassword,
  markDailyPasswordShown,
  rotateDailyPassword,
  findAccountForLogin,
  insertStudentFeedback,
  listAccountsByType,
  hasRecentFeedback,
  listStudentFeedback,
  insertAISuggestion,
  listAISuggestions,
  updateAISuggestionReview,
  applyWeightAdjustment,
  ensureSchema,
  // V1.9.36 数据留痕 helpers
  insertStudentsLog,
  insertMentorsLog,
  insertMatchesLog,
  // V1.9.45 投诉
  insertComplaint,
  listComplaints,
  countComplaintsByTarget,
  updateComplaint,
  // V2 / Alpha 1.6.3：导师风险评估
  getMentorRiskList,
  recomputeAllMentorRisk,
  generateAccountId,
  listPersonalityTags,
  insertPersonalityTag,
  getStudentPoints,
  addPointEvent,
  listPointEvents,
  listEvents,
  getEventById,
  createEvent,
  updateEvent,
  updateEventStatus,
  listEventPairs,
  insertEventPair,
  updateEventPairStatus,
  parseEventRow,
  getAccountById,
  // V2 / Alpha 1.7.0 辅导收获存储台
  insertTutoringRecord,
  getTutoringRecord,
  listTutoringRecordsByStudent,
  listTutoringRecordsByMentor,
  listAllTutoringRecords,
  sumMentorTutoringMinutes,
  commentTutoringRecord,
  // P2：Top-5 选择 + 审核闭环
  insertMatch,
  getMatchById,
  getMatchesByStatus,
  setMatchStatusOnly,
  getMatchesByStudent,
  getMatchConfig,
  setMatchConfig,
  setMatchStatus,
  // P4：Agent 提醒引擎
  getReminderState,
  listReminderStates,
  bumpReminderStrike,
  markReminderDone,
  listLarkNotificationsByRef,
  insertMentorNonresponse,
  listMentorNonresponses,
  summarizeMentorNonresponses,
} from '../../data/db'
import { generateSecret, generateOtpAuthUri, verifyTOTP } from '../../data/totp'
import { deriveAdjustmentSuggestions, deriveWeightAdjustments, type FeedbackInput, extractFeatures, scoreWithWeights, DEFAULT_WEIGHTS, buildReasons, hardFilterMatch, mmrRerank } from '../../match/engine'
import { initFeishuWebhook, getWebhookUrl, notifyMatchApproved, notifyMatchSuccessMentor, notifyMatchSuccessStudent, notifyComplaintToMentor } from '../../feishu/sender'
import { notifyMentorInvited, notifyMentorMatched, notifyEventReminder, notifyInviteConfirm, notifyFirstCommReminder, notifyNoReplyFollowup, notifyFeedbackToMentor, notifyAdminMentorEscalation } from '../../feishu/sender'
import { runAgentTick } from '../../agent/reminderEngine'
import { insertLarkNotification, listLarkNotificationsByRef, insertNotification, listNotifications, markNotificationRead } from '../../data/db'
import { importCsvAccounts, commitCsvImport } from '../../utils/csvImport'

// v4 业务接口：单管理员 + TOTP 动态码 + 学生白名单（admin 管理） + AI 匹配 + 审核 + 历史
// 设计：
//   - 1 个管理员，登录用 TOTP 6 位动态码（RFC 6238）—— 密码不在 API 暴露
//   - 首次部署管理员手机装 Authenticator 扫码绑定，之后每次登录输 6 位码
//   - admin/admin123 应急兜底：强密码 shown=true 等无法恢复时仍可登录
//   - 学生/导师不直接登录，匹配结果由 admin 线下通知
export const v1Route = new Hono<{ Variables: AppVariables }>()

// V1.9.32：每个 v1 请求先确保 schema 就绪（kind / suggestedDelta / customWeights 等增量迁移）
// ensureSchema 内部有 schemaReady 缓存（module scope），只在冷启动执行一次
v1Route.use('*', async (c, next) => {
  const db = (c.env as any)?.DB
  if (db) {
    try { await ensureSchema(db) } catch { /* 静默失败，让具体路由报错 */ }
  }
  await next()
})

// 首次访问建表 + 灌种子（幂等：count>0 就跳过）
v1Route.use('*', async (c, next) => {
  const db = (c.env as any)?.DB
  if (db) {
    try { await initIfEmpty(db) } catch (e) { /* 静默：若 D1 未就绪也不会让登录挂 */ }
  }
  await next()
})

const ok = (c: any, data: unknown) => c.json({ code: 0, message: 'ok', data })

// ───────── 管理员鉴权（双入口：公开强密码登录 + 隐秘密码显示）─────────
// 双入口设计：
//   - 公开 /admin/login：输入 username=admin + 今日强密码（20 位）登录
//   - 隐秘 /admin-secret-7f3a2b9d8c4e：显示今日强密码，0 点重置，只显示 1 次
// 强密码存 D1 daily_password 表；每天首次访问 ensureDailyPassword 自动生成 / 续期

// 高 ROI #X：Keep-alive ping 接口。供前端每 10s 调用，让 Cloudflare Pages Functions
// + D1 client 保持温热。解决"冷启动慢"问题（实测偶发 11-15s 慢响应 → 改善为 < 2s）。
// 设计：做一次轻量 D1 读操作（checkLoginLocked 不修改任何数据），无任何校验（不要求 token/Referer），
// 这样前端任何页面（包括 App.vue 根组件）都能调用。
v1Route.get('/admin/ping', async (c) => {
  const db = (c.env as any)?.DB
  if (db) {
    // 轻量 D1 读：预热 D1 client + connection。SELECT 1 是最轻的纯读查询。
    try { await db.prepare('SELECT 1').first() } catch {}
  }
  return ok(c, { ok: true, ts: Date.now() })
})

// 查询今日强密码（仅允许从隐秘前端页 /admin-secret-* 发起的请求）
// 安全：shown=true 后不返回明文（防刷新泄露）；Referer 校验防止外部直接调用
// V1.9.16：响应加 Cache-Control max-age=60，Cloudflare 边缘节点会缓存（解决 D1 冷启动 2-12s 卡顿）
//          D1 仍是 source of truth（不被前端覆盖）；多人同时打开看到同一密码
v1Route.get('/admin/daily-password', async (c) => {
  const referer = c.req.header('referer') || ''
  const host = c.req.header('host') || ''
  if (!referer.includes(`/admin-secret-`) ||
      !(referer.startsWith(`https://${host}/`) || referer.startsWith(`http://${host}/`))) {
    return c.json({ code: 403, message: 'Forbidden', data: null }, 403)
  }
  const db = (c.env as any)?.DB
  try {
    const pw = await ensureDailyPassword(db)
    if (pw.shown) {
      // 已查看：返回空密码 + 缓存 10s（短缓存：避免 shown 状态锁死影响其他用户）
      c.header('Cache-Control', 'public, max-age=10, s-maxage=10')
      return ok(c, { password: '', shown: true, createdAt: pw.createdAt })
    }
    // 未查看：边缘缓存 60s（D1 5 分钟轮换，60s 缓存对用户体验足够新鲜）
    c.header('Cache-Control', 'public, max-age=60, s-maxage=60')
    return ok(c, { password: pw.password, shown: pw.shown, createdAt: pw.createdAt })
  } catch {
    return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  }
})

// 标记今日强密码已查看（点击复制后调用，同样限制 Referer）
v1Route.post('/admin/daily-password/mark-shown', async (c) => {
  const referer = c.req.header('referer') || ''
  const host = c.req.header('host') || ''
  if (!referer.includes(`/admin-secret-`) ||
      !(referer.startsWith(`https://${host}/`) || referer.startsWith(`http://${host}/`))) {
    return c.json({ code: 403, message: 'Forbidden', data: null }, 403)
  }
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  try {
    await markDailyPasswordShown(db)
    return ok(c, true)
  } catch {
    return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  }
})
// 高 ROI #X：GET 访问 mark-shown 应返回 405 Method Not Allowed，而不是兜底 501
v1Route.get('/admin/daily-password/mark-shown', (c) =>
  c.json({ code: 405, message: 'Method Not Allowed', data: null }, 405)
)

// V1.9.11 内部：keepalive 用的无认证轮换端点（每 5 分钟一次）
// V1.9.15：接受可选 password 字段（前端本地生成 → 立即显示 → 推送后端覆盖 D1）
// 无认证：因为轮换操作本身无害——只是生成/更新新密码，不读取旧密码
v1Route.post('/admin/auto-rotate', async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  try {
    let customPw: string | undefined
    try {
      const body = await c.req.json<{ password?: string }>()
      customPw = body?.password
    } catch { /* 没 body 也行（keepalive 调用） */ }
    const pw = await rotateDailyPassword(db, customPw)
    return ok(c, { password: pw.password, createdAt: pw.createdAt })
  } catch (e: any) {
    return c.json({ code: 500, message: e?.message || '轮换失败', data: null }, 500)
  }
})

// 强制轮换强密码（排除故障用：当密码正确但用户端死活登不上时调用，无鉴权但受 Referer 保护）
v1Route.post('/admin/force-rotate', async (c) => {
  const referer = c.req.header('referer') || ''
  const host = c.req.header('host') || ''
  if (!referer.includes(`/admin-secret-`) ||
      !(referer.startsWith(`https://${host}/`) || referer.startsWith(`http://${host}/`))) {
    return c.json({ code: 403, message: 'Forbidden', data: null }, 403)
  }
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  try {
    const pw = await rotateDailyPassword(db)
    // Bug fix #X：force-rotate 时顺带清空所有失败计数（自助解锁被锁的 IP）。
    // 解决「密码是对的但被 15 分钟锁定挡着登不上」的痛点。
    try { await db.prepare('DELETE FROM login_attempts').run() } catch {}
    return ok(c, { password: pw.password, createdAt: pw.createdAt })
  } catch (e: any) {
    return c.json({ code: 500, message: e?.message || '轮换失败', data: null }, 500)
  }
})

// Alpha 1.9.17：通用登录（自动识别学生/导师，解决公共登录页只能学生登录的 bug）
v1Route.post('/login', async (c) => {
  const { identifier, password } = await c.req.json()
  const db = (c.env as any)?.DB
  if (!identifier || !password) {
    return c.json({ code: 400, message: '账号或密码不能为空', data: null }, 400)
  }
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  try {
    const acc = await findAccountForLogin(db, String(identifier).trim())
    if (!acc) {
      return c.json({ code: 1003, message: '账号不存在，请联系管理员', data: null }, 403)
    }
    if (acc.password !== password) {
      return c.json({ code: 1003, message: '密码错误', data: null }, 403)
    }
    if (acc.type === 'student') {
      // 学生登录：返回 student session
      const token = createStudentToken(acc.id)
      let firstLoginDelta = 0
      try { const r = await addPointEvent(db, acc.id, 'first_login', 10, `fl-${acc.id}`); firstLoginDelta = r.delta } catch {}
      return ok(c, {
        token, studentId: acc.id, studentLoginId: acc.studentId ?? acc.username ?? acc.phone,
        name: acc.name, type: 'student', mustChangePassword: !!acc.mustChangePassword, firstLoginDelta,
      })
    }
    if (acc.type === 'mentor') {
      // 导师登录：返回 mentor session
      const token = createAdminToken(`mentor:${acc.id}`)
      return ok(c, {
        token, mentorId: acc.id, mentorName: acc.name, name: acc.name, type: 'mentor',
        mustChangePassword: !!acc.mustChangePassword,
      })
    }
    return c.json({ code: 1003, message: '账号类型不支持', data: null }, 403)
  } catch {
    return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  }
})

v1Route.post('/admin/login', async (c) => {
  const { username, password } = await c.req.json()
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '数据库未连接', data: null }, 500)
  if (!username || !password) {
    return c.json({ code: 1003, message: '请输入账号和密码', data: null }, 400)
  }

  // V1.9.17 / Alpha1.2：方向调整 —— admin 用普通账号密码登录（不再用强密码轮换）
  // 查 accounts 表（type='admin'）+ 明文密码比对（项目不涉及钱，安全等级可降）
  // 默认种子：id=admin, password=admin123（首次启动时 migrations 自动插入）
  try {
    const r = await db.prepare('SELECT id, password, name FROM accounts WHERE id = ? AND type = ?')
      .bind(username, 'admin').first()
    if (r && r.password === password) {
      const token = createAdminToken(r.id as string)
      return ok(c, { token, username: r.id, name: r.name })
    }
    if (!r) {
      return c.json({ code: 1003, message: '管理员账号不存在', data: null }, 403)
    }
    return c.json({ code: 1003, message: '密码错误', data: null }, 403)
  } catch (e: any) {
    return c.json({ code: 500, message: e?.message || '登录失败', data: null }, 500)
  }
})

// ───────── 管理员：匹配审核（D1） ─────────

// 给每条 match 补全两端画像（案主需求 9 维 + 导师特征 9 维），便于后台对比展示
async function enrichMatch(db: any, m: Match) {
  const s = await getAccount(db, m.studentId)
  const mt = await getAccount(db, m.mentorId)
  // Alpha 1.9.17：解析 dimScores 为对象
  let dimScores: Record<string, number> | undefined
  if ((m as any).dimScores) {
    try { dimScores = typeof (m as any).dimScores === 'string' ? JSON.parse((m as any).dimScores) : (m as any).dimScores }
    catch { dimScores = undefined }
  }
  return {
    ...m,
    dimScores,
    student: s && {
      id: s.id,
      name: s.name,
      avatar: s.avatar,
      region: s.region,
      preferredSlots: s.preferredSlots,
      requiredQualifications: s.requiredQualifications,
      interests: s.interests,
      goal: s.goal,
      // 飞书三表对齐
      gender: s.gender,
      grade: s.grade,
      personality: s.personality,
      needType: s.needType,
      preferredMentorGender: s.preferredMentorGender,
      preferredSameRegion: s.preferredSameRegion,
    },
    mentor: mt && {
      id: mt.id,
      name: mt.name,
      avatar: mt.avatar,
      region: mt.region,
      availableSlots: mt.availableSlots,
      qualifications: mt.qualifications,
      rating: mt.rating,
      capacity: mt.capacity,
      maxCapacity: mt.maxCapacity,
      paused: mt.paused,
      domains: mt.domains,
      tags: mt.tags,
      // 飞书三表对齐
      gender: mt.gender,
      city: mt.city,
      expectedStudentGender: mt.expectedStudentGender,
      monthlyAvailableSlots: mt.monthlyAvailableSlots,
      currentStudentCount: mt.currentStudentCount,
      serviceTypes: mt.serviceTypes,
      industry: mt.industry,
    },
  }
}

v1Route.get('/admin/matches', requireAdmin, async (c) => {
  const status = c.req.query('status') as string | undefined
  const db = (c.env as any)?.DB
  const list = await listMatches(db, status)
  return ok(c, await Promise.all(list.map((m) => enrichMatch(db, m))))
})

// 审核闭环：approve/reject 同时回写历史样本（让 AI 后续判权用上新数据）
// reject 时可附理由，理由会写入 history.studentIntent 后缀，便于 AI 学习被否原因
async function recordReviewOutcome(db: any, match: Match, outcome: 'approved' | 'rejected', reason = '') {
  const s = await getAccount(db, match.studentId)
  const mt = await getAccount(db, match.mentorId)
  if (!s || !mt) return
  const intent = [...(s.interests || []), s.goal || ''].join('/')
  const studentIntent = outcome === 'rejected' && reason ? `${intent} [驳回理由:${reason}]` : intent
  await addHistoryRecord(db, {
    studentId: s.id,
    studentName: s.name,
    mentorId: mt.id,
    mentorName: mt.name,
    studentIntent,
    mentorProfile: [...(mt.domains || []), ...(mt.tags || [])].join('/'),
    outcome,
  })
}

v1Route.post('/admin/matches/:id/approve', requireAdmin, async (c) => {
  const id = c.req.param('id')
  const db = (c.env as any)?.DB
  const m = await getMatch(db, id)
  if (!m) return c.json({ code: 404, message: '匹配记录不存在', data: null }, 404)
  const updated = await updateMatchReview(db, id, 'approved', c.get('adminUser'))
  if (updated) {
    await recordReviewOutcome(db, updated, 'approved')
    // V1.9.36：数据留痕 — 匹配批准时写一行到 matches_log
    await insertMatchesLog(db, {
      matchId: updated.matchId || updated.id || id,
      studentId: updated.studentId,
      mentorId: updated.mentorId,
      totalScore: updated.score ?? (updated as any).totalScore,
      dimScores: JSON.stringify(updated.dimScores || (updated as any).dimScores || {}),
      rank: updated.rank ?? (updated as any).rank,
      reason: (updated as any).reasons?.slice(0, 2).join('；') || '',
      status: 'approved',
      matchDate: new Date().toISOString().replace('T', ' ').slice(0, 19),
      dimIndustry: (updated as any).dimIndustry,
      dimNeed: (updated as any).dimNeed,
      dimService: (updated as any).dimService,
      dimRegion: (updated as any).dimRegion,
      dimPersonality: (updated as any).dimPersonality,
      dimPortrait: (updated as any).dimPortrait,
      eventType: 'approved',
      createdAt: Date.now(),
    })
    // 飞书三表对齐：导师已配学生数 +1
    const mentor = await getAccount(db, updated.mentorId)
    const student = await getAccount(db, updated.studentId)
    if (mentor) {
      await updateAccount(db, updated.mentorId, {
        currentStudentCount: (mentor.currentStudentCount ?? 0) + 1,
      } as any)
    }
    // V1.9.26 / 通知 Agent：匹配成功 → 飞书双发（导师侧 + 学生侧）+ 触发记录
    // 改为同步 await 以便排查错误（性能：飞书 fetch + INSERT 合计 < 200ms 可接受）
    const proto = (c.req as any)?.raw?.headers?.get?.('x-forwarded-proto') || 'https'
    const host = (c.req as any)?.raw?.headers?.get?.('host') || 'master.charity-frontend-9dx.pages.dev'
    const adminUrl = `${proto}://${host}/admin/matches`
    const now = Date.now()
    const expiresAt = now + 48 * 3600 * 1000  // 48h 过期（未回复催办判断依据）
    const matchScore = updated.score ?? (updated as any).totalScore ?? 0
    const dimScores = (updated as any).dimScores || {}
    const dimText = Object.keys(dimScores).length
      ? `\n📊 **各维度评分**：${Object.entries(dimScores).map(([k, v]) => `${k} ${v}`).join(' · ')}`
      : ''
    const reasons = `🏆 **匹配评分**：${matchScore}分${dimText}\n${updated.reasons?.slice(0, 2).join('；') || '管理员已通过匹配推荐'}`

    // V1.9.27：学生联系方式（手机/微信拼接）— admin 看到后人工转发
    const studentContact = [student?.phone, student?.wechat].filter(Boolean).join(' / ') || ''

    // V1.9.28 通知架构纠正：导师走飞书，学生走站内通知中心
    // 导师侧通知（飞书卡片）—— 保留不变
    try {
      const r = await notifyMatchSuccessMentor(
        mentor?.name || updated.mentorName,
        student?.name || updated.studentName,
        student?.grade || '',
        student?.needType || '',
        reasons,
        studentContact,
        adminUrl,
        mentor?.larkOpenId,        // Alpha 1.9.11：传入飞书 open_id 以便 @ 导师
      )
      await insertLarkNotification(db, {
        scenario: 'match_success_mentor',
        refType: 'match', refId: id,
        recipientId: updated.mentorId, recipientRole: 'mentor',
        payload: JSON.stringify({ reasons, adminUrl, studentContact }),
        status: r.ok ? 'sent' : 'failed',
        sentAt: now, expiresAt,
        errorMsg: r.error || null,
      })
    } catch (e: any) {
      console.error('[notify mentor] failed:', e?.message || e)
    }

    // Alpha 1.9.12：学生侧飞书通知（群内提醒 admin 联系学生）
    try {
      const mentorIndustry = mentor?.industry || ''
      const mentorServiceTypes = (mentor?.serviceTypes || []).join(' / ')
      await notifyMatchSuccessStudent(
        student?.name || updated.studentName,
        mentor?.name || updated.mentorName,
        mentorIndustry,
        mentorServiceTypes,
        studentContact,
        adminUrl,
      )
    } catch { /* fire-and-forget */ }

    // 学生侧通知（V1.9.28：改为站内通知中心，不发飞书）
    try {
      await insertNotification(db, {
        userId: updated.studentId,
        userRole: 'student',
        type: 'match_success',
        title: '🎓 找到你的导师',
        body: `为你匹配了一位导师：**${mentor?.name || updated.mentorName}** 老师\n\n${mentor?.industry ? `💼 ${mentor.industry}\n` : ''}${(mentor?.serviceTypes || []).length ? `🤝 服务：${mentor.serviceTypes.join(' / ')}\n` : ''}${studentContact ? `📞 导师联系方式将由运营老师转达给你\n` : ''}\n请保持手机畅通，导师会尽快与你联系。`,
        relatedUrl: '/student/home',
        refType: 'match',
        refId: id,
        createdAt: now,
      })
    } catch (e: any) {
      console.error('[insert student notification] failed:', e?.message || e)
    }
  }
  return ok(c, updated ? await enrichMatch(db, updated) : null)
})

v1Route.post('/admin/matches/:id/reject', requireAdmin, async (c) => {
  const id = c.req.param('id')
  const db = (c.env as any)?.DB
  const m = await getMatch(db, id)
  if (!m) return c.json({ code: 404, message: '匹配记录不存在', data: null }, 404)
  // 驳回理由（前端二次确认弹窗里输入，可选）
  let reason = ''
  try {
    const body = await c.req.json().catch(() => ({}))
    if (body && typeof body.reason === 'string') reason = body.reason.trim()
  } catch { /* 没 body 也行 */ }
  const updated = await updateMatchReview(db, id, 'rejected', c.get('adminUser'))
  if (updated) await recordReviewOutcome(db, updated, 'rejected', reason)
  return ok(c, updated ? await enrichMatch(db, updated) : null)
})

// 通用状态变更（无终审概念）：pending / approved / completed / rejected 任意改
// 通过/驳回走原 approve/reject 逻辑（含通知、留痕）；pending/completed 仅改状态字段
v1Route.post('/admin/matches/:id/status', requireAdmin, async (c) => {
  const id = c.req.param('id')
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  const m = await getMatch(db, id)
  if (!m) return c.json({ code: 404, message: '匹配记录不存在', data: null }, 404)
  const { status } = await c.req.json().catch(() => ({}))
  const validStatuses = ['pending', 'approved', 'completed', 'rejected']
  if (!validStatuses.includes(status)) {
    return c.json({ code: 400, message: '无效状态', data: null }, 400)
  }
  if (m.status === status) {
    return ok(c, await enrichMatch(db, m))
  }
  let updated: Match | null = null
  // 目标为 approved/rejected 时��原流程；目标为 pending/completed 时仅改状态
  if (status === 'approved') {
    updated = await updateMatchReview(db, id, 'approved', c.get('adminUser'))
    if (updated) {
      await recordReviewOutcome(db, updated, 'approved')
      // V1.9.36：数据留痕
      await insertMatchesLog(db, {
        matchId: updated.matchId || updated.id || id,
        studentId: updated.studentId,
        mentorId: updated.mentorId,
        totalScore: updated.score ?? (updated as any).totalScore,
        dimScores: JSON.stringify(updated.dimScores || (updated as any).dimScores || {}),
        rank: updated.rank ?? (updated as any).rank,
        reason: (updated as any).reasons?.slice(0, 2).join('；') || '',
        status: 'approved',
        matchDate: new Date().toISOString().replace('T', ' ').slice(0, 19),
        dimIndustry: (updated as any).dimIndustry,
        dimNeed: (updated as any).dimNeed,
        dimService: (updated as any).dimService,
        dimRegion: (updated as any).dimRegion,
        dimPersonality: (updated as any).dimPersonality,
        dimPortrait: (updated as any).dimPortrait,
        eventType: 'approved',
        createdAt: Date.now(),
      })
      const mentor = await getAccount(db, updated.mentorId)
      const student = await getAccount(db, updated.studentId)
      if (mentor) {
        await updateAccount(db, updated.mentorId, {
          currentStudentCount: (mentor.currentStudentCount ?? 0) + 1,
        } as any)
      }
      // 通知 Agent：匹配成功
      const proto = (c.req as any)?.raw?.headers?.get?.('x-forwarded-proto') || 'https'
      const host = (c.req as any)?.raw?.headers?.get?.('host') || 'master.charity-frontend-9dx.pages.dev'
      const adminUrl = `${proto}://${host}/admin/matches`
      const now = Date.now()
      const expiresAt = now + 48 * 3600 * 1000
      const matchScore = updated.score ?? (updated as any).totalScore ?? 0
      const dimScores = (updated as any).dimScores || {}
      const dimText = Object.keys(dimScores).length
        ? `\n📊 **各维度评分**：${Object.entries(dimScores).map(([k, v]) => `${k} ${v}`).join(' · ')}`
        : ''
      const reasons = `🏆 **匹配评分**：${matchScore}分${dimText}\n${updated.reasons?.slice(0, 2).join('；') || '管理员已通过匹配推荐'}`
      const studentContact = [student?.phone, student?.wechat].filter(Boolean).join(' / ') || ''
      try {
        const r = await notifyMatchSuccessMentor(
          mentor?.name || updated.mentorName,
          student?.name || updated.studentName,
          student?.grade || '',
          student?.needType || '',
          reasons,
          studentContact,
          adminUrl,
          mentor?.larkOpenId,      // Alpha 1.9.11
        )
        await insertLarkNotification(db, {
          scenario: 'match_success_mentor',
          refType: 'match', refId: id,
          recipientId: updated.mentorId, recipientRole: 'mentor',
          payload: JSON.stringify({ reasons, adminUrl, studentContact }),
          status: r.ok ? 'sent' : 'failed',
          sentAt: now, expiresAt,
          errorMsg: r.error || null,
        })
      } catch (e: any) {
        console.error('[notify mentor] failed:', e?.message || e)
      }
      // Alpha 1.9.12：学生侧飞书通知
      try {
        const mentorIndustry = mentor?.industry || ''
        const mentorServiceTypes = (mentor?.serviceTypes || []).join(' / ')
        await notifyMatchSuccessStudent(
          student?.name || updated.studentName,
          mentor?.name || updated.mentorName,
          mentorIndustry,
          mentorServiceTypes,
          studentContact,
          adminUrl,
        )
      } catch { /* fire-and-forget */ }
      try {
        await insertNotification(db, {
          userId: updated.studentId,
          userRole: 'student',
          type: 'match_success',
          title: '🎓 找到你的导师',
          body: `为你匹配了一位导师：**${mentor?.name || updated.mentorName}** 老师\n\n${mentor?.industry ? `💼 ${mentor.industry}\n` : ''}${(mentor?.serviceTypes || []).length ? `🤝 服务：${mentor.serviceTypes.join(' / ')}\n` : ''}${studentContact ? `📞 导师联系方式将由运营老师转达给你\n` : ''}\n请保持手机畅通，导师会尽快与你联系。`,
          relatedUrl: '/student/home',
          refType: 'match',
          refId: id,
          createdAt: now,
        })
      } catch (e: any) {
        console.error('[insert student notification] failed:', e?.message || e)
      }
    }
  } else if (status === 'rejected') {
    updated = await updateMatchReview(db, id, 'rejected', c.get('adminUser'))
    if (updated) await recordReviewOutcome(db, updated, 'rejected')
  } else {
    updated = await setMatchStatus(db, id, status)
  }
  return ok(c, updated ? await enrichMatch(db, updated) : null)
})

v1Route.post('/admin/matches/regenerate', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  // V1.9.38 / Alpha 1.4.0：bug fix - 跳过 AI 权重推断
  //   30B 模型推理 5-15s + 60+ 次 D1 写 = 30-50s 超过前端 axios 30s timeout
  //   现在 regenerate 直接用缓存权重（上次 AI 跑过 / 默认权重）
  //   用户想调权重走 /admin/lark/cron/weekly-weight-analysis 或 AI 建议审批
  const list = await regenerateAllMatches(db)
  return ok(c, await Promise.all(list.map((m) => enrichMatch(db, m))))
})

// Alpha 1.9.17：AI 自动审批 — 将强推荐（score ≥ strongMin）的 pending 匹配自动通过
v1Route.post('/admin/matches/auto', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  try {
    const pending = await getMatchesByStatus(db, 'pending')
    if (!pending.length) return ok(c, { approved: 0, skipped: 0, message: '无待审核匹配' })
    const cfg = await getMatchConfig(db)
    const threshold = cfg.strongMin ?? 80
    const toApprove = pending.filter((m) => (m.score ?? 0) >= threshold)
    let approved = 0
    let skipped = 0
    for (const m of toApprove) {
      try {
        await updateMatchReview(db, m.id, 'approved', 'auto-ai')
        await recordReviewOutcome(db, m, 'approved')
        const mentor = await getAccount(db, m.mentorId)
        const student = await getAccount(db, m.studentId)
        if (mentor) {
          await updateAccount(db, m.mentorId, { currentStudentCount: (mentor.currentStudentCount ?? 0) + 1 } as any)
        }
        // 发飞书通知
        const proto = (c.req as any)?.raw?.headers?.get?.('x-forwarded-proto') || 'https'
        const host = (c.req as any)?.raw?.headers?.get?.('host') || 'charity-frontend-9dx.pages.dev'
        const adminUrl = `${proto}://${host}/admin/matches`
        const now = Date.now()
        const reasons = m.reasons?.slice(0, 2).join('；') || ''
        const studentContact = [student?.phone, student?.wechat].filter(Boolean).join(' / ') || ''
        await notifyMatchSuccessMentor(
          mentor?.name || m.mentorName, student?.name || m.studentName,
          student?.grade || '', student?.needType || '',
          reasons, studentContact, adminUrl, mentor?.larkOpenId,
        ).catch(() => {})
        // 学生站内通知
        await insertNotification(db, {
          userId: m.studentId, userRole: 'student', type: 'match_success',
          title: '🎓 找到你的导师',
          body: `为你匹配了一位导师：**${mentor?.name || m.mentorName}** 老师`,
          relatedUrl: '/student/home', refType: 'match', refId: m.id, createdAt: now,
        }).catch(() => {})
        approved++
      } catch { skipped++ }
    }
    return ok(c, { approved, skipped, total: pending.length, threshold })
  } catch (e: any) {
    return c.json({ code: 500, message: '自动审批失败：' + (e?.message || e), data: null }, 500)
  }
})

// V1.9.43 / Alpha 1.5.1：dev 重置 —— 清空所有测试数据，保留 admin 账号
//   场景：演示前清场
//   二次确认：需要 confirm=true + password='admin123'
v1Route.post('/admin/dev/reset-data', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  const body = await c.req.json().catch(() => ({} as any))
  if (body?.confirm !== true) {
    return c.json({ code: 1001, message: '请传 confirm=true 以确认重置', data: null }, 400)
  }
  if (body?.password !== 'admin123') {
    return c.json({ code: 1002, message: '二次密码错误', data: null }, 403)
  }
  try {
    // 按 FK 依赖倒序删除（先子后父）
    const tables = [
      'event_pairs', 'events',
      'student_feedback', 'ai_adjustment_suggestions',
      'point_events', 'student_points',
      'lark_notifications', 'notifications',
      'matches', 'matches_log', 'mentors_log', 'students_log',
      'history',
    ]
    const result: Record<string, number> = {}
    for (const t of tables) {
      const r = await db.prepare(`DELETE FROM ${t}`).run()
      result[t] = Number((r as any)?.meta?.changes ?? 0)
    }
    // accounts 删非 admin
    const r = await db.prepare("DELETE FROM accounts WHERE type != 'admin'").run()
    result['accounts_non_admin'] = Number((r as any)?.meta?.changes ?? 0)
    // 清内存缓存
    const { loadAccountsFromDB } = await import('../../data/mockData')
    await loadAccountsFromDB(db)
    return ok(c, { cleared: result, kept: { admin: 1 } })
  } catch (e: any) {
    return c.json({ code: 500, message: '重置失败：' + (e?.message || e), data: null }, 500)
  }
})

// ───────── 管理员：历史配对样本（D1，合成样本可删除） ─────────

v1Route.get('/admin/history', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  return ok(c, await listHistory(db))
})

v1Route.delete('/admin/history/:id', requireAdmin, async (c) => {
  const id = c.req.param('id')
  const db = (c.env as any)?.DB
  const okDel = await deleteHistoryRecord(db, id)
  if (!okDel) return c.json({ code: 404, message: '历史样本不存在', data: null }, 404)
  return ok(c, true)
})

v1Route.delete('/admin/history', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  await clearHistoryRecords(db)
  return ok(c, true)
})

// 重新灌入合成样本（清空后可由管理员触发恢复演示数据）
v1Route.post('/admin/history/seed', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  const list = await resetHistoryRecords(db)
  return ok(c, list)
})

// ───────── 管理员：学生白名单（按学生筛选匹配时用） ─────────

v1Route.get('/admin/students', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  const list = await listAccounts(db, 'student')
  return ok(c, list.map(({ password, ...rest }) => rest))
})

// ───────── 管理员：白名单 CRUD（仍在内存，跟着部署） ─────────

v1Route.get('/admin/accounts', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  const type = c.req.query('type') as 'mentor' | 'student' | undefined
  const list = await listAccounts(db, type)
  return ok(c, list.map(({ password, ...rest }) => rest))
})

v1Route.post('/admin/accounts', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  const body = await c.req.json()
  if (!body.phone || !body.password || !body.name || !body.type) {
    return c.json({ code: 400, message: '缺少必填字段 phone/password/name/type', data: null }, 400)
  }
  // Alpha 1.9.6：导师白名单微信号必填（三振升级通知管理员时需要此联系方式）
  if (body.type === 'mentor' && !body.wechat) {
    return c.json({ code: 400, message: '导师微信号为必填项', data: null }, 400)
  }
  if (await findAccountByPhone(db, body.phone)) {
    return c.json({ code: 1004, message: '该手机号已在白名单中', data: null }, 409)
  }
  const acc = await addAccount(db, {
    id: await generateAccountId(db, body.type),
    phone: body.phone,
    password: body.password,
    name: body.name,
    type: body.type,
    avatar: body.type === 'mentor' ? '🧑‍🏫' : '👤',
    interests: body.interests || [],
    goal: body.goal || '',
    domains: body.domains || [],
    tags: body.tags || [],
    rating: body.rating,
    capacity: body.capacity ?? body.maxCapacity ?? 1, // Alpha 1.9.10：修复真实导师被「名额已满」误杀（表单只发 maxCapacity）
    maxCapacity: body.maxCapacity ?? body.capacity,
    // Alpha 1.9.10：字段接线修正——表单/路由存的是 preferredRegion/monthlyAvailableSlots/qualification，
    // 而匹配引擎读取的是 region/availableSlots/qualifications，原先错位导致这三维对真实导师恒默认。
    region: body.region || body.preferredRegion || undefined,
    availableSlots: body.availableSlots || body.monthlyAvailableSlots || [],
    qualifications: body.qualifications || (body.qualification ? [body.qualification] : []),
    paused: body.paused ?? false,
    // 飞书三表对齐
    gender: body.gender || undefined,
    city: body.city || undefined,
    grade: body.grade || undefined,
    personality: body.personality || undefined,
    needType: body.needType || undefined,
    preferredMentorGender: body.preferredMentorGender || 'any',
    preferredSameRegion: !!body.preferredSameRegion,
    // Alpha 1.9.10 修复：前端表单/CVS 传入的这两个字段一直被静默丢弃，导致匹配 region/时间/资质维度对表单创建的学生恒默认
    preferredSlots: body.preferredSlots || [],
    requiredQualifications: body.requiredQualifications || [],
    urgency: body.urgency ?? 3,
    expectedStudentGender: body.expectedStudentGender || 'any',
    monthlyAvailableSlots: body.monthlyAvailableSlots || [],
    currentStudentCount: body.currentStudentCount ?? 0,
    serviceTypes: body.serviceTypes || [],
    industry: body.industry || undefined,
    // V1.9.36：导师 CSV 留痕字段（写到 accounts 表，方便后续 match 引擎读）
    specialty: body.specialty || undefined,
    preferredRegion: body.preferredRegion || undefined,
    maxCapacity: body.maxCapacity ?? body.capacity ?? 1,
    teachingTopics: body.teachingTopics || undefined,
    qualification: body.qualification || undefined,
    mentorSchool: body.mentorSchool || undefined,
    workYears: body.workYears,
    organization: body.organization || undefined,
    annualHoursCap: body.annualHoursCap,
    // V1.9.36：学生 CSV 留痕字段
    interests: body.interests || undefined,  // 学生感兴趣方向（导师 interests 是数组，区分）
    // v2 学生独立账号
    username: body.username || undefined,
    studentId: body.studentId || undefined,
    mustChangePassword: body.mustChangePassword ?? false,
    // 2026 暑期营员信息表新增字段
    school: body.school || undefined,
    wechat: body.wechat || undefined,
    larkOpenId: body.larkOpenId || undefined,
    tshirtSize: body.tshirtSize || undefined,
    note: body.note || undefined,
    createdAt: Date.now(),
  })
  // V1.9.36：数据留痕 — 白名单新增时追加一行到对应 log 表（直接用 body 字段，不依赖 acc）
  const now = Date.now()
  if (acc.type === 'student') {
    await insertStudentsLog(db, {
      studentId: acc.id,
      grade: acc.grade, region: body.region, gender: acc.gender,
      interests: body.interests, needType: acc.needType, personality: acc.personality,
      preferredSameGender: acc.preferredMentorGender, preferredSameRegion: acc.preferredSameRegion ? '是' : '否',
      urgency: acc.urgency, status: '待匹配',
      eventType: 'created', createdAt: now,
    })
  } else if (acc.type === 'mentor') {
    await insertMentorsLog(db, {
      mentorId: acc.id, gender: acc.gender, city: acc.city, industry: acc.industry,
      specialty: body.specialty, preferredRegion: body.preferredRegion,
      preferredStudentGender: acc.expectedStudentGender,
      monthlyAvailableHours: undefined, maxCapacity: body.maxCapacity ?? acc.maxCapacity,
      teachingTopics: body.teachingTopics, serviceTypes: acc.serviceTypes?.join('、'),
      tags: acc.tags?.join('、'), currentStudentCount: acc.currentStudentCount,
      usedHours: undefined, rating: acc.rating,
      qualification: body.qualification, school: body.mentorSchool,
      workYears: body.workYears, serviceStatus: undefined,
      mentorLevel: undefined, organization: body.organization,
      annualHoursCap: body.annualHoursCap,
      eventType: 'created', createdAt: now,
    })
  }
  const { password: _p, ...safeAcc } = acc
  return ok(c, safeAcc)
})

v1Route.patch('/admin/accounts/:id', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  const id = c.req.param('id')
  const body = await c.req.json()
  const updated = await updateAccount(db, id, body)
  if (!updated) return c.json({ code: 404, message: '账号不存在', data: null }, 404)
  // V1.9.36：数据留痕 — 白名单修改时追加一行 eventType=updated（直接用 body 字段）
  const now = Date.now()
  if (updated.type === 'student') {
    await insertStudentsLog(db, {
      studentId: updated.id, grade: updated.grade, region: body.region, gender: updated.gender,
      interests: body.interests, needType: updated.needType, personality: updated.personality,
      preferredSameGender: updated.preferredMentorGender, preferredSameRegion: updated.preferredSameRegion ? '是' : '否',
      urgency: updated.urgency, status: '待匹配',
      eventType: 'updated', createdAt: now,
    })
  } else if (updated.type === 'mentor') {
    await insertMentorsLog(db, {
      mentorId: updated.id, gender: updated.gender, city: updated.city, industry: updated.industry,
      specialty: body.specialty, preferredRegion: body.preferredRegion,
      preferredStudentGender: updated.expectedStudentGender,
      maxCapacity: body.maxCapacity ?? updated.maxCapacity,
      teachingTopics: body.teachingTopics, serviceTypes: updated.serviceTypes?.join('、'),
      tags: updated.tags?.join('、'), currentStudentCount: updated.currentStudentCount,
      rating: updated.rating,
      qualification: body.qualification, school: body.mentorSchool,
      workYears: body.workYears,
      organization: body.organization, annualHoursCap: body.annualHoursCap,
      eventType: 'updated', createdAt: now,
    })
  }
  const { password: _pu, ...safeUpdated } = updated
  return ok(c, safeUpdated)
})

v1Route.delete('/admin/accounts/:id', requireAdmin, async (c) => {
  const id = c.req.param('id')
  const db = (c.env as any)?.DB
  const removed = await deleteAccount(db, id)
  if (!removed) return c.json({ code: 404, message: '账号不存在', data: null }, 404)
  return ok(c, true)
})

// ───────── v2 学生端 API（孤儿友好，无手机号可登录）─────────

// 简单的学生 token（自包含 + 签名，复用 admin 的签发器）
function createStudentToken(studentId: string): string {
  const TOKEN_SECRET = getTokenSecret()
  const TOKEN_TTL = 24 * 3600 * 1000
  const body = JSON.stringify({ sub: studentId, role: 'student', exp: Date.now() + TOKEN_TTL })
  let bin = ''
  const bytes = new TextEncoder().encode(body)
  for (const b of bytes) bin += String.fromCharCode(b)
  const b64 = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  // 简单 FNV-1a 签名（与 admin token 同算法）
  let h = 0x811c9dc5
  const s = b64 + TOKEN_SECRET
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) }
  return b64 + '.' + (h >>> 0).toString(36)
}

function verifyStudentToken(token: string): { sub: string } | null {
  const idx = token.lastIndexOf('.')
  if (idx < 0) return null
  const b64 = token.slice(0, idx)
  const sig = token.slice(idx + 1)
  const TOKEN_SECRET = getTokenSecret()
  let h = 0x811c9dc5
  const s = b64 + TOKEN_SECRET
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) }
  if ((h >>> 0).toString(36) !== sig) return null
  try {
    const bin = atob(b64.replace(/-/g, '+').replace(/_/g, '/'))
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    const p = JSON.parse(new TextDecoder().decode(bytes))
    if (p.exp < Date.now() || p.role !== 'student') return null
    return { sub: p.sub }
  } catch { return null }
}

function requireStudent(c: any): any {
  const auth = c.req.header('Authorization') || ''
  const token = auth.replace(/^Bearer\s+/, '')
  const p = verifyStudentToken(token)
  if (!p) return null
  return p.sub
}

// V2 / Alpha 1.7.0：解析任意登录态（学生 / 导师 / 管理员），用于共享收获库等跨角色只读接口
function resolveAuthUser(c: any): { id: string; role: 'student' | 'mentor' | 'admin' } | null {
  const auth = c.req.header('Authorization') || ''
  const token = auth.replace(/^Bearer\s+/i, '')
  if (!token) return null
  const stu = verifyStudentToken(token)
  if (stu) return { id: stu.sub, role: 'student' }
  const sub = verifyAdminToken(token)
  if (sub) {
    if (sub === 'admin') return { id: 'admin', role: 'admin' }
    if (sub.startsWith('mentor:')) return { id: sub.slice(7), role: 'mentor' }
    return { id: sub, role: 'admin' }
  }
  return null
}

// 学生登录（username / studentId / phone 三选一）
v1Route.post('/student/login', async (c) => {
  const { identifier, password } = await c.req.json()
  const db = (c.env as any)?.DB
  if (!identifier || !password) {
    return c.json({ code: 400, message: '账号或密码不能为空', data: null }, 400)
  }
  // Bug fix #X：移除登录锁定机制（用户要求）
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  try {
    const acc = await findAccountForLogin(db, String(identifier).trim())
    if (!acc) {
      return c.json({ code: 1003, message: '账号不存在，请联系管理员', data: null }, 403)
    }
    if (acc.type !== 'student') {
      return c.json({ code: 1003, message: '请使用正确的登录入口（学生/导师）', data: null }, 403)
    }
    if (acc.password !== password) {
      return c.json({ code: 1003, message: '密码错误', data: null }, 403)
    }
    const token = createStudentToken(acc.id)
    // V1.9.8 激励：首次登录 +10 积分
    let firstLoginDelta = 0
    try { const r = await addPointEvent(db, acc.id, 'first_login', 10, `fl-${acc.id}`); firstLoginDelta = r.delta } catch {}
    return ok(c, {
      token,
      studentId: acc.id,
      studentLoginId: acc.studentId ?? acc.username ?? acc.phone,
      name: acc.name,
      mustChangePassword: !!acc.mustChangePassword,
      firstLoginDelta,
    })
  } catch {
    return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  }
})

// V1.9.46 / Alpha 1.6.0：bug fix #3 - 白名单"封号"功能（一次封号 + 关联投诉自动标 banned）
//   在白名单页面弹窗：选封号 → 删白名单 + 该用户所有 pending 投诉标 banned
v1Route.post('/admin/accounts/:id/ban-with-complaints', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  const id = c.req.param('id')
  const body = await c.req.json().catch(() => ({} as any))
  const note = body?.note || '管理员在白名单执行封号'
  try {
    // 1) 删白名单
    const removed = await deleteAccount(db, id)
    // 2) 该用户所有 pending 投诉标 banned
    const all = await listComplaints(db, { targetId: id })
    const pending = all.filter((c: any) => c.status === 'pending')
    const now = Date.now()
    const admin = c.get('adminUser') || ''
    for (const c of pending) {
      await updateComplaint(db, c.id, {
        status: 'banned',
        resolvedBy: admin,
        resolvedAt: now,
        resolutionNote: `封号时连带处理：${note}`,
      })
    }
    return ok(c, { banned: !!removed, targetId: id, complaintsResolved: pending.length })
  } catch (e: any) {
    return c.json({ code: 500, message: '封号失败：' + (e?.message || e), data: null }, 500)
  }
})

// V1.9.46 / Alpha 1.6.0：拉取某 target 用户的投诉列表（白名单"封号"弹窗用）
v1Route.get('/admin/accounts/:id/complaints', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  const id = c.req.param('id')
  const status = c.req.query('status')
  try {
    const list = await listComplaints(db, { targetId: id, status })
    return ok(c, list)
  } catch {
    return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  }
})

// ========== Alpha 1.9.11 / 导师工作时长看板 ==========
v1Route.get('/admin/mentors/hours', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  try {
    const mentors = await listAccountsByType(db, 'mentor')
    const rows = await Promise.all(mentors.map(async (m) => {
      const totalMinutes = await sumMentorTutoringMinutes(db, m.id)
      return {
        id: m.id,
        name: m.name,
        avatar: m.avatar,
        gender: m.gender,
        city: m.city,
        totalMinutes,
        totalHours: Math.round(totalMinutes / 60 * 10) / 10,
        annualHoursCap: (m as any).annualHoursCap ?? 0,
        usedPercent: (m as any).annualHoursCap > 0
          ? Math.min(100, Math.round(totalMinutes / 60 / (m as any).annualHoursCap * 100))
          : 0,
        currentStudentCount: m.currentStudentCount ?? 0,
        maxCapacity: (m as any).maxCapacity ?? 1,
      }
    }))
    rows.sort((a, b) => b.totalMinutes - a.totalMinutes)
    const totalAll = rows.reduce((s, r) => s + r.totalMinutes, 0)
    return ok(c, { rows, totalMinutesAll: totalAll, totalHoursAll: Math.round(totalAll / 60 * 10) / 10 })
  } catch (e: any) {
    return c.json({ code: 500, message: '获取导师时长失败：' + (e?.message || e), data: null }, 500)
  }
})

// ========== Alpha 1.9.10 / CSV 批量导入 ==========
v1Route.post('/admin/csv/import', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  const { type, csv } = await c.req.json()
  if (type !== 'student' && type !== 'mentor') {
    return c.json({ code: 400, message: 'type 必须为 student 或 mentor', data: null }, 400)
  }
  if (!csv || typeof csv !== 'string' || csv.trim().length === 0) {
    return c.json({ code: 400, message: 'CSV 内容不能为空', data: null }, 400)
  }
  try {
    const result = await importCsvAccounts(db, type, csv)
    if (!result.ok) return c.json({ code: 400, message: result.message, data: null }, 400)
    return ok(c, result.data)
  } catch (e: any) {
    return c.json({ code: 500, message: 'CSV 解析失败：' + (e?.message || e), data: null }, 500)
  }
})

v1Route.post('/admin/csv/import/:batchId/commit', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  const batchId = c.req.param('batchId')
  try {
    const result = await commitCsvImport(db, batchId)
    if (!result.ok) return c.json({ code: 400, message: result.message, data: null }, 400)
    return ok(c, result)
  } catch (e: any) {
    return c.json({ code: 500, message: '提交失败：' + (e?.message || e), data: null }, 500)
  }
})

// V1.9.45 / Alpha 1.6.0：mentor 独立登录入口（导师之前没登录端，由 admin 代管；现在导师能登录 + 投诉学生）
v1Route.post('/mentor/login', async (c) => {
  const { identifier, password } = await c.req.json()
  const db = (c.env as any)?.DB
  if (!identifier || !password) {
    return c.json({ code: 400, message: '账号或密码不能为空', data: null }, 400)
  }
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  try {
    const acc = await findAccountForLogin(db, String(identifier).trim())
    if (!acc) {
      return c.json({ code: 1003, message: '账号不存在，请联系管理员', data: null }, 403)
    }
    if (acc.type !== 'mentor') {
      return c.json({ code: 1003, message: '请使用正确的登录入口（学生/导师）', data: null }, 403)
    }
    if (acc.password !== password) {
      return c.json({ code: 1003, message: '密码错误', data: null }, 403)
    }
    const token = createAdminToken(`mentor:${acc.id}`)  // 复用 admin token 机制（role='admin' 但 sub 是 mentorId）
    return ok(c, {
      token,
      mentorId: acc.id,
      mentorName: acc.name,
      type: 'mentor',
      mustChangePassword: !!acc.mustChangePassword,
    })
  } catch {
    return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  }
})

// 学生查看自己的 AI 匹配结果（移植自朋友版公共学生端）
v1Route.get('/matches', async (c) => {
  const sub = requireStudent(c)
  if (!sub) return c.json({ code: 401, message: '请先登录', data: null }, 401)
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  try {
    await initIfEmpty(db)
    const history = await listHistory(db)
    const { weights, rationale } = await deriveWeightsIfNeeded(history, (c.env as any)?.AI)
    const { student, matches, vetoes, weights: w } = buildStudentMatches(sub, weights, rationale)
    // P2：只展示 AI 推荐的前 5 位，不暴露全量候选列表
    const topN = (await getMatchConfig(db)).topN || 5
    const topMatches = matches.slice(0, topN)
    // P2：回传学生是否已选（选中后写入 D1，用确定性 id select-${studentId} 表示）
    const sel = await getMatchById(db, `select-${sub}`)
    return ok(c, {
      student: {
        id: student.id, name: student.name, avatar: student.avatar,
        interests: student.interests, goal: student.goal,
        grade: student.grade, needType: student.needType, personality: student.personality,
      },
      matches: topMatches.map((m) => ({
        mentor: {
          id: m.mentor.id, name: m.mentor.name, avatar: m.mentor.avatar,
          domains: m.mentor.domains, tags: m.mentor.tags,
          rating: m.mentor.rating, capacity: m.mentor.capacity,
          region: m.mentor.region, city: m.mentor.city,
          industry: m.mentor.industry, serviceTypes: m.mentor.serviceTypes,
        },
        score: m.score, reasons: m.reasons,
      })),
      vetoes: vetoes.map((v) => ({
        mentor: { id: v.mentor.id, name: v.mentor.name, avatar: v.mentor.avatar, domains: v.mentor.domains },
        reasons: v.reasons,
      })),
      weights: Object.fromEntries(Object.entries(w).map(([k, v]) => [k, Math.round(v * 100) / 100])),
      rationale,
      selectedMentorId: sel ? sel.mentorId : null,
    })
  } catch (e) {
    if ((e as any)?.message === 'student_not_found') {
      return c.json({ code: 404, message: '未找到学生账号', data: null }, 404)
    }
    return c.json({ code: 500, message: '匹配计算失败：' + (e as any)?.message, data: null }, 500)
  }
})

// P2：学生从 Top-N 候选中选 1 位导师 → 写入审核队列（status='pending'），管理员可任意改状态
// 设计要点：
//   - 仅允许选入当前 Top-N 名单内的导师（用实时计算校验，并顺带取 score/reasons/rank）
//   - 用确定性 id `select-${studentId}` 保证每生只有一条 selection（重复选择即覆盖）
//   - 若已被管理员审核（approved/rejected/completed）则禁止改选
v1Route.post('/matches/select', async (c) => {
  const sub = requireStudent(c)
  if (!sub) return c.json({ code: 401, message: '请先登录', data: null }, 401)
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  const { mentorId } = await c.req.json().catch(() => ({}))
  if (!mentorId) return c.json({ code: 400, message: '缺少 mentorId', data: null }, 400)
  try {
    await initIfEmpty(db)
    // 已审核的不能再改选
    const existing = await getMatchesByStudent(db, sub, ['approved', 'rejected', 'completed'])
    if (existing.length) {
      return c.json({ code: 400, message: '该匹配已被管理员审核，无法更改选择', data: null }, 400)
    }
    // 校验 mentorId 在 Top-N 候选内，并取得其特征分
    const { student, matches } = buildStudentMatches(sub)
    const topN = (await getMatchConfig(db)).topN || 5
    const top = matches.slice(0, topN)
    const idx = top.findIndex((m) => m.mentor.id === mentorId)
    if (idx < 0) return c.json({ code: 400, message: '该导师不在当前推荐名单内', data: null }, 400)
    const cand = top[idx]
    const id = `select-${sub}`
    const prev = await getMatchById(db, id)
    const match: Match = {
      id,
      studentId: sub,
      studentName: student?.name || '',
      mentorId: cand.mentor.id,
      mentorName: cand.mentor.name,
      score: cand.score,
      reasons: cand.reasons,
      status: 'pending',
      createdAt: prev?.createdAt ?? Date.now(),
      reviewedAt: undefined,
      reviewedBy: undefined,
      rank: idx + 1,
      dimensions: cand.features,
    }
    await insertMatch(db, match)
    return ok(c, { selectedMentorId: mentorId })
  } catch (e) {
    return c.json({ code: 500, message: '选择失败：' + (e as any)?.message, data: null }, 500)
  }
})

// 学生改密（首次登录强制改密时调用）
v1Route.post('/student/change-password', async (c) => {
  const sub = requireStudent(c)
  if (!sub) return c.json({ code: 401, message: '请先登录', data: null }, 401)
  const { newPassword } = await c.req.json()
  if (!newPassword || newPassword.length < 8) {
    return c.json({ code: 400, message: '新密码至少 8 位', data: null }, 400)
  }
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  try {
    await db.prepare('UPDATE accounts SET password = ?, mustChangePassword = 0 WHERE id = ?')
      .bind(newPassword, sub).run()
    const token = createStudentToken(sub)
    return ok(c, { token, mustChangePassword: false })
  } catch {
    return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  }
})

// V1.9.28：学生端站内通知中心
// GET 查自己的通知（默认 50 条；?onlyUnread=1 只查未读）
v1Route.get('/student/notifications', async (c) => {
  const sub = requireStudent(c)
  if (!sub) return c.json({ code: 401, message: '请先登录', data: null }, 401)
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  const onlyUnread = c.req.query('onlyUnread') === '1'
  try {
    const list = await listNotifications(db, sub, { onlyUnread, limit: 50 })
    const unreadCount = (await listNotifications(db, sub, { onlyUnread: true, limit: 999 })).length
    return ok(c, { list, unreadCount })
  } catch {
    return c.json({ code: 500, message: '查询失败', data: null }, 500)
  }
})

// V1.9.28：admin 查 notifications（任意 userId）—— 调试用
v1Route.get('/admin/notifications', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '数据库未连接', data: null }, 500)
  try {
    const { results } = await db.prepare(
      'SELECT * FROM notifications ORDER BY createdAt DESC LIMIT 20'
    ).all()
    return ok(c, { total: (results || []).length, records: results || [] })
  } catch (e: any) {
    return c.json({ code: 500, message: e?.message || '查询失败', data: null }, 500)
  }
})

// V1.9.28：标记通知为已读
v1Route.post('/student/notifications/:id/read', async (c) => {
  const sub = requireStudent(c)
  if (!sub) return c.json({ code: 401, message: '请先登录', data: null }, 401)
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  const id = c.req.param('id')
  try {
    const marked = await markNotificationRead(db, id, sub)
    return marked ? ok(c, { read: true }) : c.json({ code: 404, message: '通知不存在', data: null }, 404)
  } catch {
    return c.json({ code: 500, message: '标记失败', data: null }, 500)
  }
})

// V1.9.8 学生积分查询
v1Route.get('/student/me/stats', async (c) => {
  const sub = requireStudent(c)
  if (!sub) return c.json({ code: 401, message: '请先登录', data: null }, 401)
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  try {
    const points = await getStudentPoints(db, sub)
    const events = await listPointEvents(db, sub, 20)
    return ok(c, { points, events })
  } catch {
    return c.json({ code: 500, message: '查询失败', data: null }, 500)
  }
})

// 学生查看可反馈的 mentor 列表
v1Route.get('/student/my-mentors', async (c) => {
  const sub = requireStudent(c)
  if (!sub) return c.json({ code: 401, message: '请先登录', data: null }, 401)
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  try {
    const all = await listAccountsByType(db, 'mentor')
    // 过滤：暂停 / 满员的不显示
    const list = all
      .filter((m) => !m.paused && (m.capacity ?? 0) > 0)
      .map((m) => ({
        id: m.id, name: m.name, avatar: m.avatar,
        rating: m.rating, capacity: m.capacity, maxCapacity: m.maxCapacity,
        domains: m.domains, tags: m.tags, region: m.region,
      }))
    return ok(c, list)
  } catch {
    return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  }
})

// Alpha 1.9.12：学生查看自己的活动
v1Route.get('/student/my-events', async (c) => {
  const sub = requireStudent(c)
  if (!sub) return c.json({ code: 401, message: '请先登录', data: null }, 401)
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  try {
    const studentId = String(sub)
    const r = await db.prepare(
      "SELECT * FROM events WHERE studentIds IS NOT NULL AND studentIds LIKE ? ORDER BY created_at DESC",
    ).bind(`%"${studentId}"%`).all()
    const list = (r.results || []).map((row: any) => {
      const evt = parseEventRow(row)
      return {
        id: evt.event_id,
        title: evt.title,
        eventDate: evt.event_date,
        eventTime: evt.event_time,
        location: evt.location,
        status: evt.status,
        mentorId: evt.selectedMentorId || undefined,
        createdAt: evt.created_at,
      }
    })
    return ok(c, list)
  } catch {
    return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  }
})

// V1.9.42 / Alpha 1.5.0：「我的」页用 - 学生之前的匹配记录
v1Route.get('/student/my-matches', async (c) => {
  const sub = requireStudent(c)
  if (!sub) return c.json({ code: 401, message: '请先登录', data: null }, 401)
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  try {
    const studentId = String(sub)
    const r = await db.prepare(
      'SELECT * FROM matches WHERE studentId = ? ORDER BY createdAt DESC LIMIT 100',
    ).bind(studentId).all()
    const list = (r.results || []).map((m: any) => ({
      id: m.id,
      mentorId: m.mentorId,
      mentorName: m.mentorName,
      score: Number(m.score ?? 0),
      status: m.status,
      reasons: typeof m.reasons === 'string' ? JSON.parse(m.reasons || '[]') : (m.reasons || []),
      rank: Number(m.rank ?? 0),
      reviewedBy: m.reviewedBy,
      reviewedAt: m.reviewedAt != null ? Number(m.reviewedAt) : undefined,
      createdAt: Number(m.createdAt),
    }))
    return ok(c, list)
  } catch {
    return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  }
})

// V1.9.42 / Alpha 1.5.0：「我的」页用 - admin 自己的信息（ID + 角色）
v1Route.get('/admin/my-info', requireAdmin, async (c) => {
  const username = c.get('adminUser') || ''
  return ok(c, { username, role: 'admin', type: 'admin' })
})

// V1.9.42 / Alpha 1.5.0：「我的」页用 - admin 之前审批过的匹配记录
v1Route.get('/admin/my-matches', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  const username = c.get('adminUser') || ''
  try {
    const r = await db.prepare(
      "SELECT * FROM matches WHERE reviewedBy = ? AND status IN ('approved','rejected') ORDER BY reviewedAt DESC LIMIT 100",
    ).bind(username).all()
    const list = (r.results || []).map((m: any) => ({
      id: m.id,
      studentId: m.studentId,
      studentName: m.studentName,
      mentorId: m.mentorId,
      mentorName: m.mentorName,
      score: Number(m.score ?? 0),
      status: m.status,
      reasons: typeof m.reasons === 'string' ? JSON.parse(m.reasons || '[]') : (m.reasons || []),
      rank: Number(m.rank ?? 0),
      reviewedBy: m.reviewedBy,
      reviewedAt: m.reviewedAt != null ? Number(m.reviewedAt) : undefined,
      createdAt: Number(m.createdAt),
    }))
    return ok(c, list)
  } catch {
    return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  }
})

// ========== V1.9.45 / Alpha 1.6.0：投诉系统 ==========
//  AI 研判 + 严重事件识别 + 飞书通知 + 分级封号

/** 严重事件关键词词典（不需要 AI，本地快速识别） */
const SEVERE_KEYWORDS = {
  critical: ['违法犯罪', '犯罪', '报警', '110', '警察', '法院', '诉讼', '自残', '自杀', '威胁生命', '猥亵', '性骚扰', '强奸', '诱奸', '性侵', '拐卖', '绑架', '暴力殴打', '人身伤害', '非法拘禁', '敲诈勒索', '毒品', '贩毒'],
  high: ['多次', '持续', '反复', '经常', '总是', '严重', '恶劣', '暴力', '辱骂', '恐吓', '骚扰', '敲诈', '索要财物', '借钱不还', '态度恶劣', '不专业', '误导', '不负责任', '迟到', '缺席', '违约'],
  medium: ['不满意', '不太好', '不靠谱', '没帮上忙', '浪费时间', '效果差', '期望不符', '沟通困难', '不回复', '敷衍'],
}

/** 紧急联系人：所有 admin（站内通知） + 飞书群（webhook） */
async function notifyAdminsUrgent(db: any, env: any, payload: { title: string; content: string; level: 'critical' | 'high' | 'medium' }) {
  // V1.9.45 bug fix：解构 level（之前函数体用裸 level 变量，导致 ReferenceError）
  const { title, content, level } = payload
  // 1) 站内通知：所有 admin 账号
  const admins = await db.prepare("SELECT id FROM accounts WHERE type = 'admin'").all()
  for (const a of (admins?.results || [])) {
    try {
      await insertNotification(db, {
        userId: a.id, userRole: 'admin', type: 'urgent_complaint',
        title, body: content, relatedUrl: '/admin/complaints',
        isRead: 0, createdAt: Date.now(),
      })
    } catch {}
  }
  // 2) 飞书 webhook
  const webhook = getWebhookUrl()
  const color = level === 'critical' ? 'red' : level === 'high' ? 'orange' : 'blue'
  try {
    await fetch(webhook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        msg_type: 'interactive',
        card: {
          header: { title: { tag: 'plain_text', content: title }, template: color },
          elements: [
            { tag: 'div', text: { tag: 'lark_md', content } },
            { tag: 'note', text: { tag: 'lark_md', content: '🔔 登录系统查看详情并处理 →' } },
          ],
        },
      }),
    })
  } catch {}
}

/** AI 研判：基于 reason 关键词 + 调 Cloudflare Workers AI 推断 severity */
async function aiJudgeComplaint(db: any, reason: string, AI: any): Promise<{ severity: 'low' | 'medium' | 'high' | 'critical'; suggestion: string; isSevere: boolean }> {
  const text = reason.toLowerCase()
  // 1) 关键事件检测（最高优先级）
  for (const kw of SEVERE_KEYWORDS.critical) {
    if (text.includes(kw.toLowerCase())) {
      return { severity: 'critical', suggestion: `检测到严重事件关键词"${kw}"，建议立即封号 + 提起诉讼`, isSevere: true }
    }
  }
  // 2) 高严重度关键词
  for (const kw of SEVERE_KEYWORDS.high) {
    if (text.includes(kw.toLowerCase())) {
      return { severity: 'high', suggestion: `检测到关键词"${kw}"，建议封号`, isSevere: true }
    }
  }
  // 3) 中等严重度
  for (const kw of SEVERE_KEYWORDS.medium) {
    if (text.includes(kw.toLowerCase())) {
      return { severity: 'medium', suggestion: `检测到关键词"${kw}"，建议警告`, isSevere: false }
    }
  }
  // 4) 调 AI 推断（如果可用）
  if (AI && typeof AI.run === 'function') {
    try {
      const r: any = await AI.run('@cf/qwen/qwen3-30b-a3b-fp8', {
        prompt: `你是 AI 投诉研判助手。分析以下投诉内容，输出一个 JSON：{"severity": "low|medium|high|critical", "reason": "一句话理由"}。
投诉内容：${reason.slice(0, 500)}
只输出 JSON。`,
      })
      const text2 = r?.response || ''
      const m = text2.match(/\{[\s\S]*?\}/)
      if (m) {
        const j = JSON.parse(m[0])
        if (['low', 'medium', 'high', 'critical'].includes(j.severity)) {
          return { severity: j.severity, suggestion: j.reason || 'AI 推断', isSevere: ['high', 'critical'].includes(j.severity) }
        }
      }
    } catch {}
  }
  return { severity: 'low', suggestion: '无明显严重关键词，AI 不可用，默认 low', isSevere: false }
}

// 1) 学生投诉 mentor
v1Route.post('/student/complaint', async (c) => {
  const sub = requireStudent(c)
  if (!sub) return c.json({ code: 401, message: '请先登录', data: null }, 401)
  const { mentorId, reason, reasonType } = await c.req.json()
  if (!mentorId || !reason || !reason.trim()) {
    return c.json({ code: 400, message: '请填写 mentorId 和投诉原因', data: null }, 400)
  }
  if (reason.length > 1000) {
    return c.json({ code: 400, message: '投诉原因不超过 1000 字', data: null }, 400)
  }
  const validReasonTypes = ['other', 'illegal', 'absence', 'attitude']
  const reasonTypeNorm = validReasonTypes.includes(reasonType) ? reasonType : 'other'
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  try {
    const mentor = await getAccount(db, mentorId)
    if (!mentor || mentor.type !== 'mentor') {
      return c.json({ code: 404, message: '导师不存在', data: null }, 404)
    }
    // AI 研判
    const judge = await aiJudgeComplaint(db, reason, (c.env as any)?.AI)
    const cid = await insertComplaint(db, {
      complainantId: String(sub),
      complainantRole: 'student',
      targetId: mentorId,
      targetRole: 'mentor',
      reason: reason.trim(),
      reasonType: reasonTypeNorm,
      severity: judge.severity,
      aiSuggestion: judge.suggestion,
      status: 'pending',
      createdAt: Date.now(),
    })
    // 严重事件立即通知 admin
    if (judge.isSevere) {
      await notifyAdminsUrgent(db, c.env, {
        title: judge.severity === 'critical' ? '🚨 严重事件！请立即处理' : '⚠️ 严重投诉',
        content: `**学生** 投诉 **导师** [${mentor.name}]\n\n**原因**：${reason.slice(0, 200)}\n\n**AI 研判**：${judge.severity.toUpperCase()}\n${judge.suggestion}`,
        level: judge.severity as any,
      })
    }
    // Alpha 1.9.12：通知被投诉的导师
    const reasonTypeLabels: Record<string, string> = { illegal: '违法犯罪', absence: '无故旷课', attitude: '态度不好', other: '其他' }
    const proto = (c.req as any)?.raw?.headers?.get?.('x-forwarded-proto') || 'https'
    const host = (c.req as any)?.raw?.headers?.get?.('host') || 'charity-frontend-9dx.pages.dev'
    notifyComplaintToMentor(mentor.name, 'mentor', reasonTypeLabels[reasonTypeNorm] || '其他', judge.severity, reason, `${proto}://${host}/admin/complaints`).catch(() => {})
    return ok(c, { complaintId: cid, severity: judge.severity, aiSuggestion: judge.suggestion })
  } catch (e: any) {
    return c.json({ code: 500, message: '提交失败：' + (e?.message || e), data: null }, 500)
  }
})

// Alpha 1.9.12：导师查看自己的活动
v1Route.get('/mentor/my-events', async (c) => {
  const { verifyAdminToken } = await import('../../data/mockData')
  const auth = (c.req as any)?.raw?.headers?.get?.('authorization') || ''
  const token = auth.replace(/^Bearer\s+/i, '')
  const sub = verifyAdminToken(token)
  if (!sub || !sub.startsWith('mentor:')) {
    return c.json({ code: 401, message: '请先以 mentor 身份登录', data: null }, 401)
  }
  const mentorId = sub.slice(7)
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  try {
    const r = await db.prepare(
      'SELECT * FROM events WHERE selectedMentorId = ? ORDER BY created_at DESC',
    ).bind(mentorId).all()
    const list = (r.results || []).map((row: any) => {
      const evt = parseEventRow(row)
      return {
        id: evt.event_id,
        title: evt.title,
        eventDate: evt.event_date,
        eventTime: evt.event_time,
        location: evt.location,
        status: evt.status,
        studentIds: evt.studentIds || [],
        createdAt: evt.created_at,
      }
    })
    return ok(c, list)
  } catch {
    return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  }
})

// 2) mentor 投诉学生
v1Route.post('/mentor/complaint', async (c) => {
  // V1.9.45 bug fix：使用后端 verifyAdminToken 验证（之前手动解 JWT 但 token 是 b64.sig 2 段格式不是 JWT 3 段）
  const { verifyAdminToken } = await import('../../data/mockData')
  const auth = (c.req as any)?.raw?.headers?.get?.('authorization') || ''
  const token = auth.replace(/^Bearer\s+/i, '')
  const sub = verifyAdminToken(token)
  if (!sub || !sub.startsWith('mentor:')) {
    return c.json({ code: 401, message: '请先以 mentor 身份登录', data: null }, 401)
  }
  const mentorId = sub.slice(7)
  const { studentId, reason, reasonType } = await c.req.json()
  if (!studentId || !reason?.trim()) return c.json({ code: 400, message: '请填写 studentId 和投诉原因', data: null }, 400)
  if (reason.length > 1000) return c.json({ code: 400, message: '投诉原因不超过 1000 字', data: null }, 400)
  const validReasonTypes = ['other', 'illegal', 'absence', 'attitude']
  const reasonTypeNorm = validReasonTypes.includes(reasonType) ? reasonType : 'other'
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  try {
    const student = await getAccount(db, studentId)
    if (!student || student.type !== 'student') {
      return c.json({ code: 404, message: '学生不存在', data: null }, 404)
    }
    const judge = await aiJudgeComplaint(db, reason, (c.env as any)?.AI)
    const cid = await insertComplaint(db, {
      complainantId: mentorId,
      complainantRole: 'mentor',
      targetId: studentId,
      targetRole: 'student',
      reason: reason.trim(),
      reasonType: reasonTypeNorm,
      severity: judge.severity,
      aiSuggestion: judge.suggestion,
      status: 'pending',
      createdAt: Date.now(),
    })
    if (judge.isSevere) {
      await notifyAdminsUrgent(db, c.env, {
        title: judge.severity === 'critical' ? '🚨 严重事件！请立即处理' : '⚠️ 严重投诉',
        content: `**导师** 投诉 **学生** [${student.name}]\n\n**原因**：${reason.slice(0, 200)}\n\n**AI 研判**：${judge.severity.toUpperCase()}\n${judge.suggestion}`,
        level: judge.severity as any,
      })
    }
    // Alpha 1.9.12：通知被投诉的学生（走飞书群通知管理员，由管理员联系学生）
    const reasonTypeLabels2: Record<string, string> = { illegal: '违法犯罪', absence: '无故旷课', attitude: '态度不好', other: '其他' }
    const admProto = (c.req as any)?.raw?.headers?.get?.('x-forwarded-proto') || 'https'
    const admHost = (c.req as any)?.raw?.headers?.get?.('host') || 'charity-frontend-9dx.pages.dev'
    notifyComplaintToMentor(student.name, 'student', reasonTypeLabels2[reasonTypeNorm] || '其他', judge.severity, reason, `${admProto}://${admHost}/admin/complaints`).catch(() => {})
    return ok(c, { complaintId: cid, severity: judge.severity, aiSuggestion: judge.suggestion })
  } catch (e: any) {
    return c.json({ code: 500, message: '提交失败：' + (e?.message || e), data: null }, 500)
  }
})

// ================= V2 / Alpha 1.7.0：辅导收获存储台 =================
// 替代实时聊天：学生记录辅导收获，导师评论补充，内容沉淀为全体学员共享资产

// 1) 学生新增一条辅导收获记录
v1Route.post('/tutoring-records', async (c) => {
  const sub = requireStudent(c)
  if (!sub) return c.json({ code: 401, message: '请先登录', data: null }, 401)
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  try {
    const body = await c.req.json().catch(() => ({} as any))
    const { matchId, mentorId, recordDate, durationMin, topic, content, harvest } = body
    const student = await getAccountById(db, sub)
    if (!student) return c.json({ code: 404, message: '学生不存在', data: null }, 404)
    // 解析关联的导师：优先用匹配，否则显式指定导师
    let mentor: any
    let resolvedMatchId: string | null = matchId || null
    if (matchId) {
      const m = await getMatch(db, String(matchId))
      if (!m || m.studentId !== sub) return c.json({ code: 403, message: '该匹配不属于你', data: null }, 403)
      mentor = await getAccountById(db, m.mentorId)
    } else if (mentorId) {
      mentor = await getAccountById(db, String(mentorId))
    } else {
      return c.json({ code: 400, message: '请选择关联匹配或导师', data: null }, 400)
    }
    if (!mentor || mentor.type !== 'mentor') return c.json({ code: 404, message: '导师不存在', data: null }, 404)
    const dateStr = (recordDate || '').toString().trim()
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return c.json({ code: 400, message: '请填写有效辅导日期（YYYY-MM-DD）', data: null }, 400)
    const dur = Math.max(0, Math.min(600, Math.floor(Number(durationMin) || 0)))
    const t = (topic || '').toString().trim().slice(0, 200)
    const ct = (content || '').toString().trim()
    const hv = (harvest || '').toString().trim()
    if (!ct) return c.json({ code: 400, message: '请填写辅导内容', data: null }, 400)
    if (ct.length > 5000) return c.json({ code: 400, message: '辅导内容不超过 5000 字', data: null }, 400)
    if (hv.length > 5000) return c.json({ code: 400, message: '收获不超过 5000 字', data: null }, 400)
    const rec = await insertTutoringRecord(db, {
      matchId: resolvedMatchId,
      studentId: student.id,
      studentName: student.name,
      mentorId: mentor.id,
      mentorName: mentor.name,
      recordDate: dateStr,
      durationMin: dur,
      topic: t,
      content: ct,
      harvest: hv,
    })
    return ok(c, { record: rec })
  } catch (e: any) {
    return c.json({ code: 500, message: '保存失败：' + (e?.message || e), data: null }, 500)
  }
})

// 2) 学生查看自己的辅导收获记录 + 累计时长
v1Route.get('/tutoring-records/mine', async (c) => {
  const sub = requireStudent(c)
  if (!sub) return c.json({ code: 401, message: '请先登录', data: null }, 401)
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  const list = await listTutoringRecordsByStudent(db, sub)
  const totalMinutes = list.reduce((s, r) => s + (r.durationMin || 0), 0)
  return ok(c, { list, totalMinutes })
})

// 3) 导师查看名下学员的辅导收获记录 + 累计服务时长
v1Route.get('/tutoring-records/mentor', async (c) => {
  const sub = verifyAdminToken((c.req.header('Authorization') || '').replace(/^Bearer\s+/i, ''))
  if (!sub || !sub.startsWith('mentor:')) return c.json({ code: 401, message: '请先以导师身份登录', data: null }, 401)
  const mentorId = sub.slice(7)
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  const list = await listTutoringRecordsByMentor(db, mentorId)
  const totalMinutes = await sumMentorTutoringMinutes(db, mentorId)
  return ok(c, { list, totalMinutes })
})

// 4) 导师对一条记录补充评论
v1Route.post('/tutoring-records/:id/comment', async (c) => {
  const sub = verifyAdminToken((c.req.header('Authorization') || '').replace(/^Bearer\s+/i, ''))
  if (!sub || !sub.startsWith('mentor:')) return c.json({ code: 401, message: '请先以导师身份登录', data: null }, 401)
  const mentorId = sub.slice(7)
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  const id = c.req.param('id')
  const { comment } = await c.req.json().catch(() => ({} as any))
  const text = (comment || '').toString().trim()
  if (!text) return c.json({ code: 400, message: '评论内容不能为空', data: null }, 400)
  if (text.length > 2000) return c.json({ code: 400, message: '评论不超过 2000 字', data: null }, 400)
  try {
    const rec = await getTutoringRecord(db, id)
    if (!rec) return c.json({ code: 404, message: '记录不存在', data: null }, 404)
    if (rec.mentorId !== mentorId) return c.json({ code: 403, message: '只能评论你名下的记录', data: null }, 403)
    const updated = await commentTutoringRecord(db, id, text)
    return ok(c, { record: updated })
  } catch (e: any) {
    return c.json({ code: 500, message: '评论失败：' + (e?.message || e), data: null }, 500)
  }
})

// 5) 共享收获库：任意登录用户可看全部记录（沉淀为全体学员共享资产）
v1Route.get('/tutoring-records/shared', async (c) => {
  const u = resolveAuthUser(c)
  if (!u) return c.json({ code: 401, message: '请先登录', data: null }, 401)
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  const list = await listAllTutoringRecords(db, 500)
  return ok(c, { list, total: list.length })
})

// 6) 管理员：全部辅导收获记录（数据留痕 / 导出）
v1Route.get('/admin/tutoring-records', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  const list = await listAllTutoringRecords(db, 5000)
  const totalMinutes = list.reduce((s, r) => s + (r.durationMin || 0), 0)
  return ok(c, { list, totalRecords: list.length, totalMinutes })
})

// 3) admin 看投诉列表
v1Route.get('/admin/complaints', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  const status = c.req.query('status')
  const severity = c.req.query('severity')
  try {
    const list = await listComplaints(db, { status, severity })
    return ok(c, list)
  } catch (e: any) {
    return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  }
})

// 4) admin 处理：ban 目标人（封号 = 删白名单） + 标记投诉 resolved
v1Route.post('/admin/complaints/:id/ban', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  const id = c.req.param('id')
  const body = await c.req.json().catch(() => ({} as any))
  try {
    // 拿投诉
    const all = await listComplaints(db, {})
    const complaint = all.find((c: any) => c.id === id)
    if (!complaint) return c.json({ code: 404, message: '投诉不存在', data: null }, 404)
    // 删白名单（封号）
    const removed = await deleteAccount(db, complaint.targetId)
    // 更新投诉状态
    await updateComplaint(db, id, {
      status: 'banned',
      resolvedBy: c.get('adminUser') || '',
      resolvedAt: Date.now(),
      resolutionNote: body?.note || '已封号',
    })
    return ok(c, { banned: !!removed, targetId: complaint.targetId })
  } catch (e: any) {
    return c.json({ code: 500, message: '处理失败：' + (e?.message || e), data: null }, 500)
  }
})

// 5) admin 驳回（误报）
v1Route.post('/admin/complaints/:id/dismiss', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  const id = c.req.param('id')
  const body = await c.req.json().catch(() => ({} as any))
  try {
    await updateComplaint(db, id, {
      status: 'dismissed',
      resolvedBy: c.get('adminUser') || '',
      resolvedAt: Date.now(),
      resolutionNote: body?.note || '驳回',
    })
    return ok(c, { dismissed: true })
  } catch (e: any) {
    return c.json({ code: 500, message: '处理失败：' + (e?.message || e), data: null }, 500)
  }
})

// 6) admin 重新 AI 研判（手动触发）
v1Route.post('/admin/complaints/:id/ai-judge', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  const id = c.req.param('id')
  try {
    const all = await listComplaints(db, {})
    const complaint = all.find((c: any) => c.id === id)
    if (!complaint) return c.json({ code: 404, message: '投诉不存在', data: null }, 404)
    const judge = await aiJudgeComplaint(db, complaint.reason, (c.env as any)?.AI)
    const updated = await updateComplaint(db, id, {
      severity: judge.severity,
      aiSuggestion: judge.suggestion,
    })
    return ok(c, { severity: judge.severity, aiSuggestion: judge.suggestion, complaint: updated })
  } catch (e: any) {
    return c.json({ code: 500, message: 'AI 研判失败：' + (e?.message || e), data: null }, 500)
  }
})

// 7) 学生看自己提交的投诉
v1Route.get('/student/my-complaints', async (c) => {
  const sub = requireStudent(c)
  if (!sub) return c.json({ code: 401, message: '请先登录', data: null }, 401)
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  try {
    const list = await listComplaints(db, {})
    return ok(c, list.filter((c: any) => c.complainantId === String(sub)))
  } catch (e: any) {
    return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  }
})

// 8) 累计 3 次 medium/high 自动 ban（用户在创建时 + 已有 pending 时累计检查）
v1Route.post('/admin/complaints/auto-ban-check', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  try {
    const all = await listComplaints(db, {})
    const groups: Record<string, { targetId: string; targetRole: string; count: number; severities: Set<string> }> = {}
    for (const c of all) {
      if (['dismissed', 'banned'].includes(c.status)) continue
      if (!['medium', 'high', 'critical'].includes(c.severity)) continue
      const k = `${c.targetRole}:${c.targetId}`
      if (!groups[k]) groups[k] = { targetId: c.targetId, targetRole: c.targetRole, count: 0, severities: new Set() }
      groups[k].count++
      groups[k].severities.add(c.severity)
    }
    const autoBanned: any[] = []
    for (const g of Object.values(groups)) {
      if (g.count >= 3) {
        const removed = await deleteAccount(db, g.targetId)
        // 把这 3 条 + 关联的 pending 投诉都标 banned
        const related = all.filter((c: any) => c.targetId === g.targetId && c.status === 'pending')
        for (const r of related) {
          await updateComplaint(db, r.id, { status: 'banned', resolvedBy: 'auto-ban-system', resolvedAt: Date.now(), resolutionNote: `累计 ${g.count} 次 ${[...g.severities].join('/')} 投诉自动封号` })
        }
        autoBanned.push({ targetId: g.targetId, targetRole: g.targetRole, complaintCount: g.count, removed })
        await notifyAdminsUrgent(db, c.env, {
          title: '🔁 自动封号',
          content: `${g.targetRole} [${g.targetId}] 累计 ${g.count} 次 medium/high 投诉，已自动踢出白名单。`,
          level: 'high',
        })
      }
    }
    return ok(c, { autoBanned })
  } catch (e: any) {
    return c.json({ code: 500, message: '自动封号检查失败：' + (e?.message || e), data: null }, 500)
  }
})

// V2 / Alpha 1.6.3：导师风险评估（仅管理员）—— 只读聚合，不向学生展示
v1Route.get('/admin/mentors/risk', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  try {
    const list = await getMentorRiskList(db)
    return ok(c, { list })
  } catch (e: any) {
    return c.json({ code: 500, message: '查询失败：' + (e?.message || e), data: null }, 500)
  }
})

// V2 / Alpha 1.6.3：全量重算导师风险（数据回填 / 修数）
v1Route.post('/admin/mentors/risk/recompute', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  try {
    const n = await recomputeAllMentorRisk(db)
    return ok(c, { recomputed: n })
  } catch (e: any) {
    return c.json({ code: 500, message: '重算失败：' + (e?.message || e), data: null }, 500)
  }
})

// V1.9.42 / Alpha 1.5.0：「我的」页用 - admin 代查看某导师的"我的"（该导师带的学生）
v1Route.get('/admin/mentor-view/:mentorId', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  const mentorId = c.req.param('mentorId')
  try {
    const mentor = await getAccount(db, mentorId)
    if (!mentor || mentor.type !== 'mentor') {
      return c.json({ code: 404, message: '导师不存在', data: null }, 404)
    }
    const r = await db.prepare(
      "SELECT DISTINCT m.studentId, m.studentName, m.score, m.status, m.reviewedAt FROM matches m WHERE m.mentorId = ? AND m.status = 'approved' ORDER BY m.reviewedAt DESC",
    ).bind(mentorId).all()
    return ok(c, {
      mentor: { id: mentor.id, name: mentor.name, avatar: mentor.avatar, rating: mentor.rating, organization: mentor.organization },
      students: (r.results || []).map((m: any) => ({
        studentId: m.studentId,
        studentName: m.studentName,
        score: Number(m.score ?? 0),
        reviewedAt: m.reviewedAt != null ? Number(m.reviewedAt) : undefined,
      })),
    })
  } catch {
    return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  }
})

// 学生提交反馈（24h 内同一 mentor 仅 1 次）
v1Route.post('/student/feedback', async (c) => {
  const sub = requireStudent(c)
  if (!sub) return c.json({ code: 401, message: '请先登录', data: null }, 401)
  const { mentorId, rating, comment, isAnonymous } = await c.req.json()
  if (!mentorId || typeof rating !== 'number' || rating < 1 || rating > 5) {
    return c.json({ code: 400, message: '参数缺失或评分非法（1-5）', data: null }, 400)
  }
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  try {
    // 24h 内防刷
    const exists = await hasRecentFeedback(db, sub, mentorId, 24 * 3600 * 1000)
    if (exists) {
      return c.json({ code: 1010, message: '24 小时内已对该导师提交过反馈', data: null }, 429)
    }
    const mentors = await listAccountsByType(db, 'mentor')
    const mentor = mentors.find((m) => m.id === mentorId)
    if (!mentor) return c.json({ code: 404, message: '导师不存在', data: null }, 404)
    // 脱敏评论
    const { sanitizeText } = await import('../../data/mockData')
    const safeComment = comment ? sanitizeText(String(comment).slice(0, 500)) : undefined
    const id = await insertStudentFeedback(db, {
      mentorId,
      mentorName: mentor.name,
      rating: Math.round(rating),
      comment: safeComment,
      isAnonymous: !!isAnonymous,
      studentIdAtSubmit: isAnonymous ? undefined : sub,
      createdAt: Date.now(),
    })
    // V1.9.36：数据留痕 — 学生反馈同时写 students_log + mentors_log
    try {
      const now2 = Date.now()
      const finalRating = Math.round(rating)
      // 学生侧：feedback 事件
      await insertStudentsLog(db, {
        studentId: sub,
        status: '已反馈',
        eventType: 'feedback',
        rating: finalRating,
        feedbackComment: safeComment,
        createdAt: now2,
      })
      // 导师侧：rating_changed 事件
      const oldRating = Number(mentor.rating ?? 0)
      const newRating = oldRating > 0
        ? Math.round((oldRating * 0.7 + finalRating * 0.3) * 10) / 10
        : finalRating
      await insertMentorsLog(db, {
        mentorId,
        rating: newRating,
        serviceStatus: mentor.serviceStatus,
        eventType: 'rating_changed',
        eventDetail: `rating ${oldRating} → ${newRating} (student ${sub} submitted ${finalRating}★)`,
        createdAt: now2,
      })
    } catch (e: any) { console.error('[feedback log] failed:', e?.message) }
    // V1.9.8 激励：提交反馈 +30 积分（refId=feedback.id 幂等）
    let pointDelta = 0
    let totalPoints = 0
    let level = '萌新营员'
    try {
      const r = await addPointEvent(db, sub, 'feedback_submit', 30, id)
      pointDelta = r.delta
      totalPoints = r.points
      level = r.level
    } catch {}

    // V1.9.30：评价后自动更新 mentor.rating（按加权平均：新评分占 30%，历史占 70%）
    try {
      const oldRating = Number(mentor.rating ?? 0)
      const newRating = oldRating > 0
        ? Math.round((oldRating * 0.7 + Math.round(rating) * 0.3) * 10) / 10
        : Math.round(rating)
      await updateAccount(db, mentorId, { rating: newRating } as any)
    } catch (e: any) { console.error('[update mentor rating] failed:', e?.message) }

    // V1.9.30：评价后通知导师（飞书）+ 通知学生（站内"感谢反馈"）
    const proto = (c.req as any)?.raw?.headers?.get?.('x-forwarded-proto') || 'https'
    const host = (c.req as any)?.raw?.headers?.get?.('host') || 'charity-frontend-9dx.pages.dev'
    const adminUrl = `${proto}://${host}/admin/feedback`
    try {
      await notifyFeedbackToMentor(mentor.name, Math.round(rating), safeComment || '（无文字评论）', adminUrl)
    } catch (e: any) { console.error('[notify mentor feedback] failed:', e?.message) }
    try {
      await insertNotification(db, {
        userId: sub, userRole: 'student', type: 'feedback_thanks',
        title: '✅ 评价已收到',
        body: `感谢你对 **${mentor.name}** 老师的 ${Math.round(rating)}⭐ 评价！\n\n你的反馈将帮助我们改进导师匹配 ✨\n_（导师评分已根据你的评价更新）_`,
        relatedUrl: '/my', refType: 'feedback', refId: id, createdAt: Date.now(),
      })
    } catch (e: any) { console.error('[insert feedback thanks] failed:', e?.message) }

    return ok(c, { id, message: '反馈已收到，感谢支持', pointDelta, totalPoints, level })
  } catch {
    return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  }
})

// ───────── v2 管理员：学生反馈查看 + AI 建议 ─────────

// 列出所有学生反馈（可按 mentor 筛选）
v1Route.get('/admin/feedback', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  const mentorId = c.req.query('mentorId')
  try {
    const list = await listStudentFeedback(db, { mentorId, limit: 200 })
    return ok(c, list)
  } catch {
    return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  }
})

// 触发 AI 生成调整建议
v1Route.post('/admin/suggestions/generate', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  try {
    const feedback = await listStudentFeedback(db, { limit: 50 })
    const mentors = await listAccountsByType(db, 'mentor')
    const fbInput: FeedbackInput[] = feedback.map((f) => ({
      mentorId: f.mentorId, mentorName: f.mentorName,
      rating: f.rating, comment: f.comment, createdAt: f.createdAt,
    }))
    const mentorInput = mentors.map((m) => ({ id: m.id, name: m.name, rating: m.rating }))
    const { suggestions, rationale } = await deriveAdjustmentSuggestions(
      fbInput, mentorInput, (c.env as any)?.AI,
    )
    // 写入 ai_adjustment_suggestions 表（pending，kind='rating'）
    const now = Date.now()
    const ids: string[] = []
    for (const s of suggestions) {
      const id = await insertAISuggestion(db, {
        mentorId: s.mentorId, mentorName: s.mentorName,
        kind: 'rating',
        currentRating: s.currentRating, suggestedRating: s.suggestedRating,
        rationale: s.rationale, confidence: s.confidence,
        status: 'pending', createdAt: now,
      })
      ids.push(id)
    }
    return ok(c, { count: ids.length, rationale, suggestions })
  } catch (e) {
    return c.json({ code: 500, message: '生成建议失败：' + (e as any)?.message, data: null }, 500)
  }
})

// 列出建议（按状态）
v1Route.get('/admin/suggestions', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  const status = c.req.query('status') as 'pending' | 'approved' | 'rejected' | undefined
  const kind = c.req.query('kind') as 'rating' | 'weight' | undefined
  try {
    const list = await listAISuggestions(db, status, kind)
    return ok(c, list)
  } catch {
    return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  }
})

// 批准：按 kind 分支
//   - kind='rating'：改 mentor.rating + 写 history
//   - kind='weight'：把 suggestedDelta 合并到 match_config.customWeights
v1Route.post('/admin/suggestions/:id/approve', requireAdmin, async (c) => {
  const id = c.req.param('id')
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  let body: any = {}
  try { body = await c.req.json() } catch {}
  const note = String(body?.note ?? '').trim()
  try {
    // 先查建议拿到 mentorId + kind
    const all = await listAISuggestions(db)
    const sug = all.find((s) => s.id === id)
    if (!sug) return c.json({ code: 404, message: '建议不存在', data: null }, 404)
    if (sug.status !== 'pending') {
      return c.json({ code: 1011, message: '该建议已处理', data: null }, 400)
    }
    if (sug.kind === 'weight') {
      // kind='weight'：合并到 match_config.customWeights
      if (!sug.suggestedDelta || Object.keys(sug.suggestedDelta).length === 0) {
        return c.json({ code: 400, message: '该权重建议没有具体调整量', data: null }, 400)
      }
      const { before, after } = await applyWeightAdjustment(db, sug.suggestedDelta)
      // 写 history（outcome=rated, 备注里记录 weight 调整）
      const { addHistoryRecord } = await import('../../data/mockData')
      const mentors = await listAccountsByType(db, 'mentor')
      const m = mentors.find((x) => x.id === sug.mentorId)
      if (m) {
        const deltaStr = Object.entries(sug.suggestedDelta)
          .filter(([, v]) => v !== 0)
          .map(([k, v]) => `${k}${v > 0 ? '+' : ''}${v.toFixed(2)}`)
          .join(', ')
        await addHistoryRecord(db, {
          studentId: '__admin_weight__',
          studentName: '管理员',
          mentorId: m.id,
          mentorName: m.name,
          studentIntent: `AI 权重调整：${deltaStr || '无变化'}${note ? ' [' + note + ']' : ''}`,
          mentorProfile: [...(m.domains || []), ...(m.tags || [])].join('/'),
          outcome: 'rated',
          rating: m.rating ?? 0,
          synthetic: false,
        })
      }
      const updated = await updateAISuggestionReview(db, id, 'approved', c.get('adminUser'), note)
      return ok(c, { ...(updated || {}), weightBefore: before, weightAfter: after })
    }
    // kind='rating' 或 缺省：改 mentor.rating（保持原行为）
    await db.prepare('UPDATE accounts SET rating = ? WHERE id = ? AND type = ?')
      .bind(sug.suggestedRating, sug.mentorId, 'mentor').run()
    // 写 history（outcome=rated，rating=suggestedRating）
    const { addHistoryRecord } = await import('../../data/mockData')
    const mentors = await listAccountsByType(db, 'mentor')
    const m = mentors.find((x) => x.id === sug.mentorId)
    if (m) {
      await addHistoryRecord(db, {
        studentId: '__admin_rating__',
        studentName: '管理员',
        mentorId: m.id,
        mentorName: m.name,
        studentIntent: `AI 评分调整：${sug.currentRating} → ${sug.suggestedRating}${note ? ' [' + note + ']' : ''}`,
        mentorProfile: [...(m.domains || []), ...(m.tags || [])].join('/'),
        outcome: 'rated',
        rating: sug.suggestedRating,
        synthetic: false,
      })
    }
    const updated = await updateAISuggestionReview(db, id, 'approved', c.get('adminUser'), note)
    return ok(c, updated)
  } catch (e) {
    return c.json({ code: 500, message: '批准失败：' + (e as any)?.message, data: null }, 500)
  }
})

// 拒绝：写 reviewerNote
v1Route.post('/admin/suggestions/:id/reject', requireAdmin, async (c) => {
  const id = c.req.param('id')
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  let body: any = {}
  try { body = await c.req.json() } catch {}
  const note = String(body?.note ?? '').trim()
  if (!note) return c.json({ code: 400, message: '请填写拒绝理由', data: null }, 400)
  try {
    const updated = await updateAISuggestionReview(db, id, 'rejected', c.get('adminUser'), note)
    if (!updated) return c.json({ code: 404, message: '建议不存在', data: null }, 404)
    return ok(c, updated)
  } catch {
    return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  }
})

// ───────── 数据导出（CSV） ─────────

/** 将对象数组转 CSV 字符串 */
function toCSV(rows: any[], headers: string[]): string {
  const esc = (v: any) => {
    const s = v == null ? '' : String(v)
    if (s.includes(',') || s.includes('"') || s.includes('\n')) return '"' + s.replace(/"/g, '""') + '"'
    return s
  }
  return [headers.map(esc).join(','), ...rows.map((r) => headers.map((h) => esc(r[h])).join(','))].join('\n')
}

v1Route.get('/admin/export', requireAdmin, async (c) => {
  const type = c.req.query('type') as string
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  let rows: any[] = []
  let fn = 'export.csv'
  let headers: string[] = []
  const d = new Date().toISOString().slice(0, 10)
  if (type === 'accounts') {
    const raw = await listAccounts(db)
    rows = raw.map(({ password, ...rest }: any) => rest) // 安全：剥离密码
    fn = `accounts_${d}.csv`
    headers = Object.keys(rows[0] || {})
  } else if (type === 'history') {
    rows = await listHistory(db)
    fn = `history_${d}.csv`
    headers = Object.keys(rows[0] || {})
  } else {
    rows = await listMatches(db)
    fn = `matches_${d}.csv`
    headers = Object.keys(rows[0] || {})
  }
  if (!rows.length) return c.text('无数据', { headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
  const csv = toCSV(rows, headers)
  return c.text(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${fn}"`,
    },
  })
})

// V1.9.36 / Alpha 1.3.2：数据留痕 — 3 个 log 表 CSV 导出 endpoint
//   GET /admin/export/students-log → students_log → students_数据表.csv
//   GET /admin/export/mentors-log  → mentors_log  → mentors_数据表.csv
//   GET /admin/export/matches-log  → matches_log  → matches_template_数据表.csv
function logToCSV(rows: any[], headerPairs: { label: string; key: string }[]): string {
  // V1.9.37 bug fix：传 [{label, key}] 而非 string[]，避免中文 header 找不到英文 key
  const esc = (v: any) => {
    if (v === null || v === undefined) return ''
    const s = String(v)
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`
    }
    return s
  }
  const lines = [headerPairs.map((p) => esc(p.label)).join(',')]
  for (const r of rows) {
    lines.push(headerPairs.map((p) => esc((r as any)[p.key])).join(','))
  }
  return '\uFEFF' + lines.join('\n')  // 加 BOM 让 Excel 识别 UTF-8
}

v1Route.get('/admin/export/students-log', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  const { listStudentsLog } = await import('../../data/db')
  const rows = await listStudentsLog(db)
  const headers = [
    { label: '学生ID', key: 'studentId' },
    { label: '年级', key: 'grade' },
    { label: '地区', key: 'region' },
    { label: '性别', key: 'gender' },
    { label: '感兴趣方向', key: 'interests' },
    { label: '需求类型', key: 'needType' },
    { label: '性格', key: 'personality' },
    { label: '要求同性别', key: 'preferredSameGender' },
    { label: '要求同地区', key: 'preferredSameRegion' },
    { label: '状态', key: 'status' },
    { label: 'eventType', key: 'eventType' },
    { label: 'rating', key: 'rating' },
    { label: 'feedbackComment', key: 'feedbackComment' },
    { label: 'createdAt', key: 'createdAt' },
  ]
  const d = new Date().toISOString().slice(0, 10)
  if (!rows.length) return c.text('无数据', { headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
  return c.text(logToCSV(rows, headers), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="students_数据表_${d}.csv"`,
    },
  })
})

v1Route.get('/admin/export/mentors-log', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  const { listMentorsLog } = await import('../../data/db')
  const rows = await listMentorsLog(db)
  const headers = [
    { label: '导师ID', key: 'mentorId' },
    { label: '性别', key: 'gender' },
    { label: '常住城市', key: 'city' },
    { label: '行业', key: 'industry' },
    { label: '专精领域', key: 'specialty' },
    { label: '期望辅导区域', key: 'preferredRegion' },
    { label: '期望学员性别', key: 'preferredStudentGender' },
    { label: '每月可用时长', key: 'monthlyAvailableHours' },
    { label: '可同时辅导人数', key: 'maxCapacity' },
    { label: '擅长授课主题', key: 'teachingTopics' },
    { label: '可提供服务', key: 'serviceTypes' },
    { label: '画像标签', key: 'tags' },
    { label: '已配学生数', key: 'currentStudentCount' },
    { label: '已用时长', key: 'usedHours' },
    { label: '累计服务时长', key: 'totalServiceHours' },
    { label: '累计服务学生数', key: 'totalStudentsServed' },
    { label: '好评率', key: 'rating' },
    { label: '组织贡献分', key: 'contributionScore' },
    { label: '当前星级', key: 'starLevel' },
    { label: '资质类型', key: 'qualification' },
    { label: '毕业院校', key: 'school' },
    { label: '工作年限', key: 'workYears' },
    { label: '服务状态', key: 'serviceStatus' },
    { label: '导师级别', key: 'mentorLevel' },
    { label: '所在机构', key: 'organization' },
    { label: '年度时长上限', key: 'annualHoursCap' },
    { label: 'eventType', key: 'eventType' },
    { label: 'eventDetail', key: 'eventDetail' },
    { label: 'createdAt', key: 'createdAt' },
  ]
  const d = new Date().toISOString().slice(0, 10)
  if (!rows.length) return c.text('无数据', { headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
  return c.text(logToCSV(rows, headers), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="mentors_数据表_${d}.csv"`,
    },
  })
})

v1Route.get('/admin/export/matches-log', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  const { listMatchesLog } = await import('../../data/db')
  const rows = await listMatchesLog(db)
  const headers = [
    { label: '匹配ID', key: 'matchId' },
    { label: '学生ID', key: 'studentId' },
    { label: '导师ID', key: 'mentorId' },
    { label: '综合得分', key: 'totalScore' },
    { label: '各维度得分', key: 'dimScores' },
    { label: '排名', key: 'rank' },
    { label: '匹配理由', key: 'reason' },
    { label: '状态', key: 'status' },
    { label: '时间', key: 'matchDate' },
    { label: '行业得分', key: 'dimIndustry' },
    { label: '需求得分', key: 'dimNeed' },
    { label: '服务得分', key: 'dimService' },
    { label: '地区得分', key: 'dimRegion' },
    { label: '性格得分', key: 'dimPersonality' },
    { label: '画像得分', key: 'dimPortrait' },
    { label: 'eventType', key: 'eventType' },
    { label: 'createdAt', key: 'createdAt' },
  ]
  const d = new Date().toISOString().slice(0, 10)
  if (!rows.length) return c.text('无数据', { headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
  return c.text(logToCSV(rows, headers), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="matches_数据表_${d}.csv"`,
    },
  })
})

// ───────── v3 活动管理 ─────────

// 列出活动（可按 status 筛）
v1Route.get('/admin/events', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  const status = c.req.query('status')
  try {
    const list = await listEvents(db, status || undefined)
    return ok(c, list)
  } catch {
    return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  }
})

// 创建活动
v1Route.post('/admin/events', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  const body = await c.req.json()
  if (!body.title) return c.json({ code: 400, message: '活动标题不能为空', data: null }, 400)
  if (!Array.isArray(body.studentIds) || body.studentIds.length === 0) {
    return c.json({ code: 400, message: '至少绑定 1 个学生', data: null }, 400)
  }
  try {
    const evt = await createEvent(db, {
      title: body.title,
      description: body.description || '',
      event_date: body.eventDate || '',
      event_time: body.eventTime || '',
      location: body.location || '',
      // V1.9.40：新建活动默认 pending（待审核），活动=已固化的学生组
      status: 'pending',
      created_by: c.get('adminUser') || '',
      studentIds: body.studentIds,
    })
    return ok(c, evt)
  } catch {
    return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  }
})

// V1.9.44 / Alpha 1.5.2：bug fix - 详情页 GET /admin/events/:id endpoint 缺失
v1Route.get('/admin/events/:id', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  const id = c.req.param('id')
  const evt = await getEventById(db, id)
  if (!evt) return c.json({ code: 404, message: '活动不存在', data: null }, 404)
  return ok(c, evt)
})

// 更新活动状态/信息
v1Route.patch('/admin/events/:id', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  const id = c.req.param('id')
  const body = await c.req.json()
  try {
    const updated = await updateEvent(db, id, body)
    if (!updated) return c.json({ code: 404, message: '活动不存在', data: null }, 404)
    return ok(c, updated)
  } catch {
    return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  }
})

// V1.9.40 / Alpha 1.4.1：4 个状态机端点
//   1) /admin/events/:id/approve  → pending → approved
//   2) /admin/events/:id/reject   → pending → rejected（需 reason）
//   3) /admin/events/:id/reset    → rejected → pending（继续修改）
//   4) /admin/events/:id/complete → approved → completed
//   5) /admin/events/:id/ai-mentor-suggestion → AI 推 1 个 mentor（建议，最终 admin 手动选）

// 1) 通过：需选 mentor
v1Route.post('/admin/events/:id/approve', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  const id = c.req.param('id')
  const body = await c.req.json()
  if (!body.mentorId) return c.json({ code: 400, message: '请选择导师', data: null }, 400)
  const evt = await getEventById(db, id)
  if (!evt) return c.json({ code: 404, message: '活动不存在', data: null }, 404)
  if (evt.status !== 'pending' && evt.status !== 'rejected') {
    return c.json({ code: 1011, message: '只能审批待审核或已驳回的活动', data: null }, 400)
  }
  const updated = await updateEventStatus(db, id, 'approved', {
    selectedMentorId: body.mentorId,
    approvedAt: Date.now(),
    approvedBy: c.get('adminUser') || '',
    rejectedReason: null,  // 清除驳回理由
  })
  return ok(c, updated)
})

// 2) 驳回：需 reason
v1Route.post('/admin/events/:id/reject', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  const id = c.req.param('id')
  const body = await c.req.json()
  if (!body.reason || !body.reason.trim()) {
    return c.json({ code: 400, message: '请填写驳回理由', data: null }, 400)
  }
  const evt = await getEventById(db, id)
  if (!evt) return c.json({ code: 404, message: '活动不存在', data: null }, 404)
  if (evt.status !== 'pending') {
    return c.json({ code: 1011, message: '只能驳回待审核的活动', data: null }, 400)
  }
  const updated = await updateEventStatus(db, id, 'rejected', {
    rejectedReason: body.reason.trim(),
  })
  return ok(c, updated)
})

// 3) 重置回 pending（驳回后改 mentor / 日期 / 地点后再审）
v1Route.post('/admin/events/:id/reset', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  const id = c.req.param('id')
  const evt = await getEventById(db, id)
  if (!evt) return c.json({ code: 404, message: '活动不存在', data: null }, 404)
  if (evt.status !== 'rejected') {
    return c.json({ code: 1011, message: '只能重置已驳回的活动', data: null }, 400)
  }
  // 保留 rejectedReason 作为历史（不删）
  const updated = await updateEventStatus(db, id, 'pending', {})
  return ok(c, updated)
})

// 4) 标为已完成
v1Route.post('/admin/events/:id/complete', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  const id = c.req.param('id')
  const evt = await getEventById(db, id)
  if (!evt) return c.json({ code: 404, message: '活动不存在', data: null }, 404)
  if (evt.status !== 'approved') {
    return c.json({ code: 1011, message: '只能将已通过的活动标为已完成', data: null }, 400)
  }
  const updated = await updateEventStatus(db, id, 'completed', {})
  return ok(c, updated)
})

// 5) AI 推 1 个 mentor（建议，不直接 approve）
//    body: { studentId }
//    返回 1 个 mentor 的 id + name + 推荐理由
v1Route.post('/admin/events/:id/ai-mentor-suggestion', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  const id = c.req.param('id')
  const body = await c.req.json()
  const studentId = body.studentId
  if (!studentId) return c.json({ code: 400, message: '请提供 studentId', data: null }, 400)
  try {
    // 加载学生 + 导师
    const student = await getAccount(db, studentId)
    if (!student) return c.json({ code: 404, message: '学生不存在', data: null }, 404)
    const mentors = await listAccountsByType(db, 'mentor')
    if (!mentors.length) return c.json({ code: 500, message: '暂无导师', data: null }, 500)

    // 用 buildStudentMatches（已 export）取 top 1 个 mentor
    // V1.9.41 bug fix：之前 import matchStudentsWithWeights（内部函数，未 export）失败
    const { buildStudentMatches } = await import('../../data/mockData')
    const { matches } = buildStudentMatches(studentId, undefined, { strongMin: 80, cautionMax: 60 })
    if (!matches.length) {
      return ok(c, { suggestion: null, reason: '该学生硬条件全部不满足' })
    }
    const top = matches[0]
    return ok(c, {
      suggestion: {
        mentorId: top.mentor.id,
        mentorName: top.mentor.name,
        score: top.score,
        reasons: top.reasons?.slice(0, 3) || [],
      },
      reason: '基于 9 维特征 + 硬条件筛选，AI 推荐分数最高的导师',
    })
  } catch (e: any) {
    return c.json({ code: 500, message: 'AI 推失败：' + (e?.message || e), data: null }, 500)
  }
})

// 查看活动的匹配对列表
v1Route.get('/admin/events/:id/pairs', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  try {
    const pairs = await listEventPairs(db, c.req.param('id'))
    // V1.9.29 / Alpha 1.2.4 BUG 修复：D1 表无 tier 列，端点从 score 实时计算（避免前端看不到 tier 标签）
    const tier = (s: number): 'strong' | 'consider' | 'caution' =>
      s >= 80 ? 'strong' : s >= 60 ? 'consider' : 'caution'
    const withTier = pairs.map((p: any) => ({ ...p, tier: tier(p.score) }))
    return ok(c, withTier)
  } catch {
    return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  }
})

// AI 匹配：对学生和导师候选人进行 9 维评分，返回 Top-N 推荐列表
v1Route.post('/admin/events/:id/match', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  const eventId = c.req.param('id')
  const evt = await getEventById(db, eventId)
  if (!evt) return c.json({ code: 404, message: '活动不存在', data: null }, 404)
  try {
    // 拉取所有未被暂停且有容量的导师，和所有学生
    const [allStudents, allMentors] = await Promise.all([
      listAccountsByType(db, 'student'),
      listAccountsByType(db, 'mentor'),
    ])
    const mentors = allMentors.filter((m) => !m.paused && (m.capacity ?? 0) > 0)
    const students = allStudents
    if (!mentors.length || !students.length) {
      return ok(c, { pairs: [], message: '没有可用的导师或学生' })
    }
    // 对每对学生-导师做 9 维打分
    const results: Array<{
      student: any; mentor: any; score: number; reasons: string[]
    }> = []
    const hardFiltered: Array<{ student: any; mentor: any; reason: string }> = []
    for (const s of students) {
      for (const m of mentors) {
        // V1.9.29 / PRD v2 §6：5 类硬条件一票否决
        const hard = hardFilterMatch(s, m)
        if (!hard.ok) {
          hardFiltered.push({ student: s, mentor: m, reason: hard.reason! })
          continue
        }
        const fv = extractFeatures(s, m)
        const score = scoreWithWeights(fv, DEFAULT_WEIGHTS)
        const reasons = buildReasons(fv, m, DEFAULT_WEIGHTS)
        results.push({ student: s, mentor: m, score, reasons })
      }
    }
    // V1.9.29 / PRD v2 §6：MMR 多样性重排（Top-20，每个 mentor 最多给 2 个学生推荐）
    const mmrTop = mmrRerank(results, { topK: 20, perMentorCap: 2 })
    // V1.9.29 / PRD v2 §6：三级分类 strong/consider/caution（基于 score 阈值 80/60/3）
    const tier = (s: number): 'strong' | 'consider' | 'caution' =>
      s >= 80 ? 'strong' : s >= 60 ? 'consider' : 'caution'
    results.sort((a, b) => b.score - a.score)
    const topN = mmrTop  // V1.9.29：用 MMR 重排结果替代 slice
    // 写入 event_pairs（candidate）
    const createdPairs = []
    // V1.9.29：返回前给每对加 tier 标签
    const pairsWithTier = topN.map((r) => ({ ...r, tier: tier(r.score) }))
    for (const r of pairsWithTier) {
      const pair = await insertEventPair(db, {
        event_id: eventId,
        student_id: r.student.id, student_name: r.student.name,
        mentor_id: r.mentor.id, mentor_name: r.mentor.name,
        score: r.score, reasons: JSON.stringify(r.reasons),
        mentor_status: 'pending', student_status: 'pending',
      })
      createdPairs.push({ ...pair, tier: r.tier })
    }
    // 更新活动状态为 matching
    await updateEvent(db, eventId, { status: 'matching' } as any)
    return ok(c, { pairs: createdPairs, total: results.length, topN: createdPairs.length, hardFiltered: hardFiltered.length })
  } catch (e) {
    return c.json({ code: 500, message: '匹配计算失败：' + (e as any)?.message, data: null }, 500)
  }
})

// 确认一对匹配 + 飞书通知导师
v1Route.post('/admin/events/:id/confirm-pair', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  const eventId = c.req.param('id')
  const { pairId } = await c.req.json()
  if (!pairId) return c.json({ code: 400, message: '缺少 pairId', data: null }, 400)
  try {
    const evt = await getEventById(db, eventId)
    if (!evt) return c.json({ code: 404, message: '活动不存在', data: null }, 404)
    const pair = await updateEventPairStatus(db, pairId, 'mentor_status', 'invited')
    if (!pair) return c.json({ code: 404, message: '匹配对不存在', data: null }, 404)
    // V1.9.27：模板 3 邀请确认（飞书双发：admin 看 + 触发记录）
    const proto = (c.req as any)?.raw?.headers?.get?.('x-forwarded-proto') || 'https'
    const host = (c.req as any)?.raw?.headers?.get?.('host') || 'charity-frontend-9dx.pages.dev'
    const adminUrl = `${proto}://${host}/admin/matches`
    const eventTime = [evt.event_date, evt.event_time].filter(Boolean).join(' ')
    const student = (await listAccountsByType(db, 'student').then((xs) => xs.filter((x) => x.id === pair.student_id)))[0]
    const studentContact = [student?.phone, student?.wechat].filter(Boolean).join(' / ') || ''
    const now = Date.now()
    const expiresAt = now + 48 * 3600 * 1000
    try {
      const r = await notifyInviteConfirm(
        pair.mentor_name, pair.student_name, evt.title,
        eventTime, evt.location, adminUrl,
      )
      await insertLarkNotification(db, {
        scenario: 'invite_confirm', refType: 'event_pair', refId: pairId,
        recipientId: pair.mentor_id, recipientRole: 'mentor',
        payload: JSON.stringify({ eventTitle: evt.title, eventTime, adminUrl }),
        status: r.ok ? 'sent' : 'failed',
        sentAt: now, expiresAt,
        errorMsg: r.error || null,
      })
    } catch (e: any) { console.error('[notify invite] failed:', e?.message || e) }
    // 兼容旧代码（不删除）
    notifyMentorInvited(
      pair.mentor_name, pair.student_name, evt.title,
      eventTime, evt.location, adminUrl,
    ).catch(() => {})
    return ok(c, pair)
  } catch (e) {
    return c.json({ code: 500, message: '确认失败：' + (e as any)?.message, data: null }, 500)
  }
})

// 标记匹配对导师/学生已确认
v1Route.patch('/admin/events/:eid/pairs/:pid', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  const pid = c.req.param('pid')
  const eid = c.req.param('eid')
  const { field, value } = await c.req.json()
  try {
    const pair = await updateEventPairStatus(db, pid, field, value)
    if (!pair) return c.json({ code: 404, message: '匹配对不存在', data: null }, 404)
    // 导师确认时再发一条匹配成功通知
    if (field === 'mentor_status' && value === 'confirmed') {
      const [[student], evt] = await Promise.all([
        listAccountsByType(db, 'student').then((xs) => xs.filter((x) => x.id === pair.student_id)),
        getEventById(db, pair.event_id),
      ])
      const s = student || { grade: '', needType: '' }
      const proto = (c.req as any)?.raw?.headers?.get?.('x-forwarded-proto') || 'https'
      const host = (c.req as any)?.raw?.headers?.get?.('host') || 'charity-frontend-9dx.pages.dev'
      const adminUrl = `${proto}://${host}/admin/matches`
      notifyMentorMatched(
        pair.mentor_name, pair.student_name,
        (s as any).grade || '', (s as any).needType || '', adminUrl,
      ).catch(() => {})
    }
    return ok(c, pair)
  } catch {
    return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  }
})

// Alpha 1.9.12：活动即将开始提醒扫描（可手动触发 / 定时调）
v1Route.post('/admin/events/tick-reminders', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  const { notifyEventReminder } = await import('../../feishu/sender')
  const proto = (c.req as any)?.raw?.headers?.get?.('x-forwarded-proto') || 'https'
  const host = (c.req as any)?.raw?.headers?.get?.('host') || 'charity-frontend-9dx.pages.dev'
  const adminUrl = `${proto}://${host}/admin/events`
  try {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const todayStr = today.toISOString().slice(0, 10)  // yyyy-mm-dd
    const threeDaysLater = new Date(today)
    threeDaysLater.setDate(threeDaysLater.getDate() + 3)
    const untilStr = threeDaysLater.toISOString().slice(0, 10)

    // 查所有 approved 事件，JS 过滤日期范围
    const evts = await listEvents(db, 'approved')
    const upcoming = evts.filter((e) => e.event_date >= todayStr && e.event_date <= untilStr)

    const allAccounts = await listAccountsByType(db, 'student')
    let sent = 0
    let failed = 0

    for (const evt of upcoming) {
      // 获取导师名
      let mentorName = ''
      if (evt.selectedMentorId) {
        const mentors = await listAccountsByType(db, 'mentor')
        const m = mentors.find((x) => x.id === evt.selectedMentorId)
        mentorName = m?.name || '已删除'
      }

      // 获取学生名（取第一个）
      let studentName = ''
      const ids = evt.studentIds
      if (ids && ids.length) {
        const s = allAccounts.find((x) => x.id === ids[0])
        studentName = s?.name || '已删除'
      }

      if (!mentorName && !studentName) continue  // 无有效参与方，跳过

      const r = await notifyEventReminder(
        evt.title, evt.event_date, evt.event_time, evt.location,
        mentorName, studentName, adminUrl,
      )

      if (r.ok) sent++; else failed++
    }

    return ok(c, { sent, failed, total: upcoming.length })
  } catch (e) {
    return c.json({ code: 500, message: '提醒发送失败：' + (e as any)?.message, data: null }, 500)
  }
})

// ───────── v3 性格标签库 & AI 标准化 ─────────

// AI 模型名（与 match/engine.ts 一致）
const CHARITY_AI_MODEL = '@cf/qwen/qwen3-30b-a3b-fp8'

// 列出所有性格标签（admin 可用）
v1Route.get('/admin/personality-tags', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  try {
    const tags = await listPersonalityTags(db)
    return ok(c, tags)
  } catch {
    return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  }
})

// AI 性格标准化：输入原始描述 → 从标签库匹配标签 + 生成总结
v1Route.post('/admin/ai/format-personality', requireAdmin, async (c) => {
  const { raw } = await c.req.json()
  if (!raw || typeof raw !== 'string' || raw.trim().length === 0) {
    return c.json({ code: 400, message: '请输入性格描述', data: null }, 400)
  }
  const AI = (c.env as any)?.AI
  if (!AI || typeof AI.run !== 'function') {
    return ok(c, { mbti: '', tags: [], summary: raw, formatted: raw })
  }
  if (raw.trim().length < 4) {
    return ok(c, { mbti: '', tags: [], summary: raw.trim(), formatted: raw.trim() })
  }
  // Alpha 1.9.18：改为 MBTI 推断
  const prompt = [
    '你是性格分析助手。任务是：阅读给定的中文性格描述，推断其 MBTI 人格类型。',
    '规则：',
    '1. 从 16 种 MBTI 类型中选择最匹配的一个：INFJ、ENFP、INTJ、ENTP、INFP、ENFJ、ISTJ、ISFJ、ESTJ、ESFJ、ISTP、ESTP、ISFP、ESFP、INTP、ENTJ',
    '2. 输出格式必须是且仅是一个 JSON 对象，不要有任何前后文字。',
    '3. 同时写一句简短的中文总结（<30字），概括核心性格特征。',
    '形如：{"mbti":"INFJ","summary":"有同理心且善于规划的理想主义者"}',
    '',
    `原始描述："${raw.trim()}"`,
  ].join('\n')
  async function tryAICall(promptText: string): Promise<{ mbti: string; summary: string } | null> {
    try {
      const r: any = await AI.run(CHARITY_AI_MODEL, {
        prompt: promptText,
        max_tokens: 200,
        temperature: 0.1,
      })
      const t: string = (r?.response || '').trim()
      const m = t.match(/\{[^}]+\}/)
      if (m) {
        const obj = JSON.parse(m[0])
        if (typeof obj.mbti === 'string' && obj.mbti.length >= 3 && obj.mbti.length <= 5) {
          return { mbti: obj.mbti.toUpperCase(), summary: String(obj.summary || '').slice(0, 30) }
        }
      }
      return null
    } catch { return null }
  }
  let aiResult = await tryAICall(prompt)
  if (!aiResult) {
    // 重试：更简洁的 prompt
    const retryPrompt = `从描述推断 MBTI 类型（仅返回 JSON）：\n描述："${raw.trim()}"\n{"mbti":"类型","summary":"总结"}`
    aiResult = await tryAICall(retryPrompt)
  }
  if (aiResult && aiResult.mbti) {
    const mbti = aiResult.mbti
    const summary = aiResult.summary || ''
    return ok(c, {
      mbti,
      tags: [mbti],
      summary,
      formatted: `${mbti}|${summary}`,
    })
  }
  // AI 失败 → 返回空
  return ok(c, { mbti: '', tags: [], summary: raw.trim(), formatted: '' })
})

// V1.9.30 / Alpha 1.3.0：cron 端点 —— 14 天未评价提醒
v1Route.post('/admin/lark/cron/feedback-reminder', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '数据库未连接', data: null }, 500)
  try {
    // 找出所有 approved 的 match，距离 createdAt > 14 天且没有 feedback 的学生
    const FOURTEEN_DAYS = 14 * 24 * 3600 * 1000
    const cutoff = Date.now() - FOURTEEN_DAYS
    const matches = await db.prepare(
      'SELECT * FROM matches WHERE status = ? AND createdAt < ?',
    ).bind('approved', cutoff).all()
    let count = 0
    for (const m of (matches as any).results || []) {
      const fb = await db.prepare(
        'SELECT 1 FROM student_feedback WHERE mentorId = ? AND studentIdAtSubmit = ? LIMIT 1',
      ).bind(m.mentorId, m.studentId).first()
      if (fb) continue
      // 写站内通知
      await insertNotification(db, {
        userId: m.studentId, userRole: 'student', type: 'feedback_request',
        title: '⏰ 请尽快评价你的导师',
        body: `你与 **${m.mentorName}** 老师的匹配已超过 14 天，还未提交评价。\n\n请尽快反馈，这会帮助我们改进导师匹配 ✨\n_（每周一 AI 会自动分析评分趋势）_`,
        relatedUrl: '/my', refType: 'match', refId: m.id, createdAt: Date.now(),
      })
      count++
    }
    return ok(c, { reminded: count, total: (matches as any).results?.length || 0 })
  } catch (e: any) {
    return c.json({ code: 500, message: e?.message || 'cron 失败', data: null }, 500)
  }
})

// V1.9.30 / Alpha 1.3.0：cron 端点 —— 每周一权重分析（AI 评分 → 权重建议）
v1Route.post('/admin/lark/cron/weekly-weight-analysis', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '数据库未连接', data: null }, 500)
  const AI = (c.env as any)?.AI
  try {
    // 拿最近 8 周的 feedback
    const EIGHT_WEEKS = 56 * 24 * 3600 * 1000
    const since = Date.now() - EIGHT_WEEKS
    const fbRows = await db.prepare(
      'SELECT * FROM student_feedback WHERE createdAt >= ? ORDER BY createdAt ASC',
    ).bind(since).all()
    const feedbacks = (fbRows as any).results || []
    if (feedbacks.length < 3) {
      return ok(c, { skipped: true, reason: `反馈数 ${feedbacks.length} < 3，不足以分析` })
    }
    // 调用 AI 生成权重调整建议
    const mentors = await listAccountsByType(db, 'mentor')
    const { suggestions, rationale } = await deriveWeightAdjustments(feedbacks, mentors, AI)
    // 写 ai_adjustment_suggestions 表（kind='weight'，存 9 维 suggestedDelta JSON）
    let saved = 0
    for (const s of suggestions) {
      await insertAISuggestion(db, {
        mentorId: s.mentorId, mentorName: s.mentorName,
        kind: 'weight',
        currentRating: 0, suggestedRating: 0,
        suggestedDelta: s.suggestedDelta as any,
        rationale: s.rationale, confidence: s.confidence,
        status: 'pending', createdAt: Date.now(),
      } as any)
      saved++
    }
    return ok(c, { saved, total: suggestions.length, rationale })
  } catch (e: any) {
    return c.json({ code: 500, message: e?.message || 'AI 分析失败', data: null }, 500)
  }
})

// ===== Alpha 1.9.15：权重配置管理 =====

// GET /admin/match-config - 获取当前权重配置
v1Route.get('/admin/match-config', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  try {
    const cfg = await getMatchConfig(db)
    const weights = cfg.customWeights || { ...DEFAULT_WEIGHTS }
    return ok(c, { weights, usingDefault: !cfg.customWeights, strongMin: cfg.strongMin, cautionMax: cfg.cautionMax, topN: cfg.topN })
  } catch (e: any) {
    return c.json({ code: 500, message: e?.message || '获取权重配置失败', data: null }, 500)
  }
})

// PUT /admin/match-config - 手动设置权重（全量替换）
v1Route.put('/admin/match-config', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  let body: any
  try { body = await c.req.json() } catch {
    return c.json({ code: 400, message: '请求体格式错误', data: null }, 400)
  }
  const weights = body?.weights
  if (!weights || typeof weights !== 'object') {
    return c.json({ code: 400, message: '缺少 weights 对象', data: null }, 400)
  }
  const requiredKeys = ['industry', 'need', 'service', 'personality', 'rating', 'capacity', 'region', 'time', 'qualification']
  for (const k of requiredKeys) {
    if (typeof weights[k] !== 'number' || isNaN(weights[k])) {
      return c.json({ code: 400, message: `维度 ${k} 缺失或非数字`, data: null }, 400)
    }
  }
  const sum = requiredKeys.reduce((s, k) => s + weights[k], 0)
  if (Math.abs(sum - 1.0) > 0.02) {
    return c.json({ code: 400, message: `权重总和 ${sum.toFixed(4)} 偏离1.0超过允许范围`, data: null }, 400)
  }
  try {
    const oldCfg = await getMatchConfig(db)
    const oldWeights = oldCfg.customWeights || { ...DEFAULT_WEIGHTS }
    const patch: any = { customWeights: weights }
    // Alpha 1.9.17：同时支持阈值调整
    if (body.strongMin !== undefined) patch.strongMin = body.strongMin
    if (body.cautionMax !== undefined) patch.cautionMax = body.cautionMax
    if (body.topN !== undefined) patch.topN = body.topN
    const newCfg = await setMatchConfig(db, patch)
    return ok(c, { before: oldWeights, after: newCfg.customWeights, strongMin: newCfg.strongMin, cautionMax: newCfg.cautionMax })
  } catch (e: any) {
    return c.json({ code: 500, message: e?.message || '保存权重配置失败', data: null }, 500)
  }
})

// V1.9.26 / Alpha 1.2.0：通知 Agent 调试端点 — 查看最近 20 条飞书通知记录
v1Route.get('/admin/lark-notifications', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '数据库未连接', data: null }, 500)
  try {
    // 先看表是否存在 + 记录数
    const count = await db.prepare('SELECT COUNT(*) as cnt FROM lark_notifications').first()
    const { results } = await db.prepare(
      'SELECT * FROM lark_notifications ORDER BY sentAt DESC LIMIT 20'
    ).all()
    return ok(c, { total: count?.cnt ?? 0, records: results || [] })
  } catch (e: any) {
    return c.json({ code: 500, message: e?.message || '查询失败', data: null }, 500)
  }
})

// V1.9.27：手动触发"首次沟通提醒"（模板 4）—— admin 后台按钮
v1Route.post('/admin/lark/trigger-first-comm', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '数据库未连接', data: null }, 500)
  const { matchId } = await c.req.json()
  if (!matchId) return c.json({ code: 400, message: '缺少 matchId', data: null }, 400)
  try {
    const m = await getMatch(db, matchId)
    if (!m) return c.json({ code: 404, message: '匹配不存在', data: null }, 404)
    const [mentor, student] = await Promise.all([
      getAccount(db, m.mentorId),
      getAccount(db, m.studentId),
    ])
    const proto = (c.req as any)?.raw?.headers?.get?.('x-forwarded-proto') || 'https'
    const host = (c.req as any)?.raw?.headers?.get?.('host') || 'charity-frontend-9dx.pages.dev'
    const adminUrl = `${proto}://${host}/admin/matches`
    const daysSinceMatch = Math.floor((Date.now() - m.createdAt) / 86400000)
    const r = await notifyFirstCommReminder(
      mentor?.name || m.mentorName,
      student?.name || m.studentName,
      daysSinceMatch,
      adminUrl,
    )
    await insertLarkNotification(db, {
      scenario: 'first_comm_reminder', refType: 'match', refId: matchId,
      recipientId: m.mentorId, recipientRole: 'mentor',
      payload: JSON.stringify({ daysSinceMatch, adminUrl }),
      status: r.ok ? 'sent' : 'failed',
      sentAt: Date.now(),
      expiresAt: Date.now() + 48 * 3600 * 1000,
      errorMsg: r.error || null,
    })
    return ok(c, { sent: r.ok, error: r.error })
  } catch (e: any) {
    return c.json({ code: 500, message: e?.message || '触发失败', data: null }, 500)
  }
})

// V1.9.27：手动触发"未回复催办"（模板 5）—— admin 后台按钮
v1Route.post('/admin/lark/trigger-no-reply', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '数据库未连接', data: null }, 500)
  const { notificationId, hoursSinceSent } = await c.req.json()
  if (!notificationId) return c.json({ code: 400, message: '缺少 notificationId', data: null }, 400)
  try {
    const n = await db.prepare('SELECT * FROM lark_notifications WHERE id = ?').bind(notificationId).first()
    if (!n) return c.json({ code: 404, message: '通知记录不存在', data: null }, 404)
    const proto = (c.req as any)?.raw?.headers?.get?.('x-forwarded-proto') || 'https'
    const host = (c.req as any)?.raw?.headers?.get?.('host') || 'charity-frontend-9dx.pages.dev'
    const adminUrl = `${proto}://${host}/admin/matches`
    const hours = hoursSinceSent || Math.floor((Date.now() - Number(n.sentAt)) / 3600000)
    const r = await notifyNoReplyFollowup(
      String(n.recipientId || ''),
      (n.recipientRole === 'mentor' || n.recipientRole === 'student') ? n.recipientRole : 'mentor',
      String(n.scenario || '通知'),
      hours,
      adminUrl,
    )
    await insertLarkNotification(db, {
      scenario: 'no_reply_followup', refType: String(n.refType), refId: String(n.refId),
      recipientId: String(n.recipientId), recipientRole: String(n.recipientRole),
      payload: JSON.stringify({ originalNotification: notificationId, hours, adminUrl }),
      status: r.ok ? 'sent' : 'failed',
      sentAt: Date.now(),
      expiresAt: Date.now() + 48 * 3600 * 1000,
      errorMsg: r.error || null,
    })
    return ok(c, { sent: r.ok, error: r.error })
  } catch (e: any) {
    return c.json({ code: 500, message: e?.message || '触发失败', data: null }, 500)
  }
})

// 调试端点：直接尝试插入一条 lark_notifications（看是否报错）
v1Route.post('/admin/lark-notifications/test-insert', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '数据库未连接', data: null }, 500)
  try {
    const id = `test-${Date.now()}`
    await db.prepare(
      `INSERT INTO lark_notifications (id, scenario, refType, refId, recipientId, recipientRole, payload, status, sentAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(id, 'test', 'manual', id, 'test-user', 'admin', '{}', 'sent', Date.now()).run()
    return ok(c, { id, ok: true })
  } catch (e: any) {
    return c.json({ code: 500, message: e?.message || '插入失败', data: null }, 500)
  }
})

// ========== P4：Agent 提醒引擎 ==========

// P4：cron 入口 —— 由免费外部定时器（cron-job.org / GitHub Actions）周期性调用。
// 用独立密钥 x-cron-secret 鉴权（读取环境变量 CRON_SECRET），与 admin JWT 解耦，
// 这样无需把管理员 token 暴露给第三方定时服务。
v1Route.post('/admin/lark/cron/agent-tick', async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '数据库未连接', data: null }, 500)
  const secret = (c.env as any)?.CRON_SECRET
  const provided = c.req.header('x-cron-secret')
  if (!secret || provided !== secret) {
    return c.json({ code: 401, message: '未授权', data: null }, 401)
  }
  try {
    const res = await runAgentTick(db, c.env)
    return ok(c, res)
  } catch (e: any) {
    return c.json({ code: 500, message: e?.message || 'agent-tick 失败', data: null }, 500)
  }
})

// P4：提醒状态列表（管理后台"提醒状态"页）
v1Route.get('/admin/reminders', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '数据库未连接', data: null }, 500)
  try {
    const status = c.req.query('status') as string | undefined
    const stage = c.req.query('stage') as string | undefined
    const list = await listReminderStates(db, {
      ...(status ? { status: status as any } : {}),
      ...(stage ? { stage: stage as any } : {}),
    })
    return ok(c, { total: list.length, reminders: list })
  } catch (e: any) {
    return c.json({ code: 500, message: e?.message || '查询失败', data: null }, 500)
  }
})

// P4：确认已沟通 —— 标记 done，停止对该匹配的对应阶段提醒
v1Route.post('/admin/reminders/:id/confirm', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '数据库未连接', data: null }, 500)
  try {
    const r = await getReminderState(db, c.req.param('id'))
    if (!r) return c.json({ code: 404, message: '提醒不存在', data: null }, 404)
    await markReminderDone(db, r.id)
    return ok(c, { ok: true })
  } catch (e: any) {
    return c.json({ code: 500, message: e?.message || '操作失败', data: null }, 500)
  }
})

// P4 增强：手动升级 —— 立即通知管理员，并附带导师微信号（accounts.wechat）
v1Route.post('/admin/reminders/:id/escalate', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '数据库未连接', data: null }, 500)
  try {
    const r = await getReminderState(db, c.req.param('id'))
    if (!r) return c.json({ code: 404, message: '提醒不存在', data: null }, 404)
    const mentor = r.mentorId ? await getAccount(db, r.mentorId) : null
    const student = r.studentId ? await getAccount(db, r.studentId) : null
    const mentorName = mentor?.name || '导师'
    const studentName = student?.name || '学员'
    const proto = (c.req as any)?.raw?.headers?.get?.('x-forwarded-proto') || 'https'
    const host = (c.req as any)?.raw?.headers?.get?.('host') || 'charity-frontend-9dx.pages.dev'
    const adminUrl = `${proto}://${host}/admin/matches`
    const wx = await notifyAdminMentorEscalation(
      mentorName, mentor?.wechat || '', studentName, r.stage as any, adminUrl,
    )
    await bumpReminderStrike(db, r.id, {
      status: 'handoff', lastSentAt: Date.now(), nextSendAt: null,
    })
    return ok(c, { ok: wx.ok, error: wx.error || null })
  } catch (e: any) {
    return c.json({ code: 500, message: e?.message || '操作失败', data: null }, 500)
  }
})

// P4 增强：查询导师「飞书未响应」逐次记录（需求1 的留痕可视化）
//   ?mentorId=xxx  按导师过滤
//   ?summary=1     返回每位导师的累计未响应次数 [{mentorId,count}]
v1Route.get('/admin/reminders/nonresponses', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '数据库未连接', data: null }, 500)
  try {
    const mentorId = c.req.query('mentorId') as string | undefined
    const summary = c.req.query('summary') === '1'
    if (summary) {
      const rows = await summarizeMentorNonresponses(db)
      return ok(c, { total: rows.length, summary: rows })
    }
    const list = await listMentorNonresponses(db, { mentorId })
    return ok(c, { total: list.length, logs: list })
  } catch (e: any) {
    return c.json({ code: 500, message: e?.message || '查询失败', data: null }, 500)
  }
})

// P4：手动重发 —— 重置为飞书渠道、active、立即到期，下一轮 tick 即发送
v1Route.post('/admin/reminders/:id/send-now', requireAdmin, async (c) => {
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '数据库未连接', data: null }, 500)
  try {
    const r = await getReminderState(db, c.req.param('id'))
    if (!r) return c.json({ code: 404, message: '提醒不存在', data: null }, 404)
    await bumpReminderStrike(db, r.id, {
      channel: 'feishu', status: 'active', strikeCount: 0, nextSendAt: Date.now(),
    })
    return ok(c, { ok: true })
  } catch (e: any) {
    return c.json({ code: 500, message: e?.message || '操作失败', data: null }, 500)
  }
})

// ========== V1.9.17 / Alpha1.2：管理员修改密码 ==========

// admin 改自己密码（用 requireAdmin 鉴权）
v1Route.post('/admin/change-password', requireAdmin, async (c) => {
  const { oldPassword, newPassword } = await c.req.json()
  if (!oldPassword || !newPassword) {
    return c.json({ code: 400, message: '请输入旧密码和新密码', data: null }, 400)
  }
  if (newPassword.length < 6) {
    return c.json({ code: 400, message: '新密码至少 6 位', data: null }, 400)
  }
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  try {
    // 从 JWT 拿当前 admin id
    const auth = c.req.header('authorization') || ''
    const token = auth.replace(/^Bearer\s+/i, '')
    const sub = (c as any).get('adminSub') || 'admin'  // requireAdmin 已验证
    const r = await db.prepare('SELECT password FROM accounts WHERE id = ? AND type = ?')
      .bind(sub, 'admin').first()
    if (!r) return c.json({ code: 404, message: '账号不存在', data: null }, 404)
    if (r.password !== oldPassword) {
      return c.json({ code: 1003, message: '旧密码错误', data: null }, 403)
    }
    await db.prepare('UPDATE accounts SET password = ? WHERE id = ?')
      .bind(newPassword, sub).run()
    return ok(c, { ok: true })
  } catch (e: any) {
    return c.json({ code: 500, message: e?.message || '改密失败', data: null }, 500)
  }
})

// admin 改任意账号密码（导师/学生/admin 都可以，admin 用此功能重置别人密码）
v1Route.post('/admin/users/:id/change-password', requireAdmin, async (c) => {
  const targetId = c.req.param('id')
  const { newPassword } = await c.req.json()
  if (!newPassword || newPassword.length < 6) {
    return c.json({ code: 400, message: '新密码至少 6 位', data: null }, 400)
  }
  const db = (c.env as any)?.DB
  if (!db) return c.json({ code: 500, message: '服务暂不可用', data: null }, 500)
  try {
    const r = await db.prepare('SELECT id FROM accounts WHERE id = ?').bind(targetId).first()
    if (!r) return c.json({ code: 404, message: '账号不存在', data: null }, 404)
    await db.prepare('UPDATE accounts SET password = ?, mustChangePassword = 0 WHERE id = ?')
      .bind(newPassword, targetId).run()
    return ok(c, { ok: true })
  } catch (e: any) {
    return c.json({ code: 500, message: e?.message || '改密失败', data: null }, 500)
  }
})

// ───────── 未实现兜底 ─────────

v1Route.all('*', (c) =>
  c.json({ code: 501, message: '接口尚未实现', data: null }, 501),
)
