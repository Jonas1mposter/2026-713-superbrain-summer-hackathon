// P4：Agent 提醒引擎
// 由免费外部定时器（cron-job.org / GitHub Actions）周期性调用 POST /admin/lark/cron/agent-tick 触发，
// 完全免费、无需 Cloudflare Cron Triggers（付费）。
//
// 三阶段：
//   1) first_comm  —— 匹配成功后超过宽限期仍未建立首次沟通
//   2) no_reply    —— 飞书通知发出后超过宽限期仍未回复
//   3) quarterly   —— 匹配满一个季度，提醒保持季度沟通
// 升级策略：飞书连续发送 maxStrikes(默认 3) 次仍未响应 → 通知管理员，并附带导师微信号（accounts.wechat）
// 每次判定未响应都会写入 mentor_nonresponse_log 逐次留痕。

import {
  upsertReminderState,
  getActiveReminder,
  listDueReminders,
  bumpReminderStrike,
  getMatchById,
  listLarkNotificationsByRef,
  insertLarkNotification,
  insertMentorNonresponse,
  type ReminderStage,
} from '../data/db'
import { getAccount } from '../data/mockData'
import {
  notifyFirstCommReminder,
  notifyNoReplyFollowup,
  notifyQuarterlyReminder,
  notifyAdminMentorEscalation,
} from '../feishu/sender'

const DAY = 24 * 3600 * 1000
const FIRST_COMM_GRACE = 3 * DAY // 匹配成功后 3 天内不算未沟通
const NO_REPLY_GRACE = 24 * 3600 * 1000 // 通知发出 24h 未回复则催办
const QUARTER = 90 * DAY // 满一季度触发季度提醒
const FEISHU_INTERVAL = 3 * DAY // 飞书每次间隔 3 天
const MAX_STRIKES = 3

function adminUrl(env: any): string {
  const proto = (env?.PROTO as string) || 'https'
  const host = (env?.HOST as string) || 'charity-frontend-9dx.pages.dev'
  return `${proto}://${host}/admin/matches`
}

export interface TickResult {
  seeded: number
  sent: number
  escalated: number
  expired: number
  errors: string[]
}

/**
 * 运行一次提醒引擎 tick：
 *  - 种子：为符合条件的 approved 匹配生成首次沟通 / 未回复催办 / 季度沟通 提醒
 *  - 处理：发送所有 nextSendAt 已到期的 active 提醒，按飞书×3→微信升级
 */
export async function runAgentTick(db: any, env: any): Promise<TickResult> {
  const now = Date.now()
  const baseUrl = adminUrl(env)
  const res: TickResult = { seeded: 0, sent: 0, escalated: 0, expired: 0, errors: [] }

  // ---------- 1) 种子：生成提醒 ----------
  const { results: approved } = await db.prepare(
    "SELECT * FROM matches WHERE status = 'approved'",
  ).all()
  for (const m of (approved as any[]) || []) {
    const createdAt = Number(m.createdAt) || now
    // 首次沟通：超过宽限期且无 active 首通提醒 → 种子
    if (now - createdAt >= FIRST_COMM_GRACE) {
      if (!(await getActiveReminder(db, m.id, 'first_comm'))) {
        await upsertReminderState(db, {
          matchId: m.id, studentId: m.studentId, mentorId: m.mentorId,
          stage: 'first_comm', scenario: '首次沟通提醒', channel: 'feishu',
          strikeCount: 0, maxStrikes: MAX_STRIKES, status: 'active', nextSendAt: now,
        })
        res.seeded++
      }
    }
    // 未回复催办：存在已发送(sent)的飞书通知且超过宽限期、无 active 催办 → 种子
    if (now - createdAt >= NO_REPLY_GRACE) {
      if (!(await getActiveReminder(db, m.id, 'no_reply'))) {
        const notifs = await listLarkNotificationsByRef(db, 'match', m.id)
        const hasSent = (notifs || []).some(
          (n: any) => n.status === 'sent' && now - Number(n.sentAt) >= NO_REPLY_GRACE,
        )
        if (hasSent) {
          await upsertReminderState(db, {
            matchId: m.id, studentId: m.studentId, mentorId: m.mentorId,
            stage: 'no_reply', scenario: '未回复催办', channel: 'feishu',
            strikeCount: 0, maxStrikes: MAX_STRIKES, status: 'active', nextSendAt: now,
          })
          res.seeded++
        }
      }
    }
    // 季度沟通：匹配满一季度且无 active 季度提醒 → 种子
    if (now - createdAt >= QUARTER) {
      if (!(await getActiveReminder(db, m.id, 'quarterly'))) {
        await upsertReminderState(db, {
          matchId: m.id, studentId: m.studentId, mentorId: m.mentorId,
          stage: 'quarterly', scenario: '季度沟通提醒', channel: 'feishu',
          strikeCount: 0, maxStrikes: MAX_STRIKES, status: 'active', nextSendAt: now,
        })
        res.seeded++
      }
    }
  }

  // ---------- 2) 处理到期提醒 ----------
  const due = await listDueReminders(db, now)
  for (const r of due) {
    try {
      const m = await getMatchById(db, r.matchId)
      if (!m) {
        await bumpReminderStrike(db, r.id, { status: 'expired' })
        res.expired++
        continue
      }
      const mentor = r.mentorId ? await getAccount(db, r.mentorId) : null
      const student = r.studentId ? await getAccount(db, r.studentId) : null
      const mentorName = mentor?.name || m.mentorName
      const studentName = student?.name || m.studentName

      if (r.channel === 'feishu') {
        let send: { ok: boolean; error?: string }
        if (r.stage === 'first_comm') {
          const days = Math.floor((now - Number(m.createdAt)) / DAY)
          send = await notifyFirstCommReminder(mentorName, studentName, days, baseUrl)
        } else if (r.stage === 'no_reply') {
          send = await notifyNoReplyFollowup(mentorName, 'mentor', r.scenario, NO_REPLY_GRACE / 3600000, baseUrl)
        } else {
          send = await notifyQuarterlyReminder(mentorName, studentName, baseUrl)
        }
        await insertLarkNotification(db, {
          scenario: `reminder_${r.stage}`, refType: 'match', refId: r.matchId,
          recipientId: r.mentorId, recipientRole: 'mentor',
          payload: JSON.stringify({ stage: r.stage, channel: 'feishu', strike: r.strikeCount + 1 }),
          status: send.ok ? 'sent' : 'failed',
          sentAt: now, expiresAt: now + 48 * 3600 * 1000, errorMsg: send.error || null,
        })
        const next = r.strikeCount + 1
        // 需求1：每次飞书未响应都逐次留痕（到期即代表上一轮提醒未获回复）
        await insertMentorNonresponse(db, {
          mentorId: r.mentorId, matchId: r.matchId, studentId: r.studentId,
          stage: r.stage, strikeIndex: next, reminderId: r.id, detectedAt: now,
        })
        if (next >= r.maxStrikes) {
          // 需求2：飞书连续 3 次未响应 → 通知管理员，并附带导师微信号（accounts.wechat）
          const wx = await notifyAdminMentorEscalation(
            mentorName, mentor?.wechat || '', studentName, r.stage as ReminderStage, baseUrl,
          )
          await bumpReminderStrike(db, r.id, {
            strikeCount: next, status: 'handoff',
            lastSentAt: now, nextSendAt: null,
          })
          res.escalated++
          if (!wx.ok) res.errors.push(`管理员升级通知失败(${r.id}): ${wx.error}`)
        } else {
          await bumpReminderStrike(db, r.id, {
            strikeCount: next, lastSentAt: now, nextSendAt: now + FEISHU_INTERVAL,
          })
          res.sent++
        }
      } else {
        // 已在微信渠道：交由运营人工跟进，标记 handoff，停止自动发送
        await bumpReminderStrike(db, r.id, { status: 'handoff' })
        res.escalated++
      }
    } catch (e: any) {
      res.errors.push(`reminder ${r.id}: ${e?.message || e}`)
    }
  }

  return res
}
