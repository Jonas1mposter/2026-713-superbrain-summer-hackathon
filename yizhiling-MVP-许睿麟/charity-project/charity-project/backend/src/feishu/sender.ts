// 飞书消息发送工具（自定义机器人 webhook，无签名校验）
// webhook URL 获取：飞书群 → 群设置 → 群机器人 → 添加自定义机器人 → 复制 webhook
// ⚠️ 开源版：URL 已脱敏为占位符。部署时请通过环境变量 FEISHU_WEBHOOK 注入，
//    或在下面替换为你自己的 Webhook URL。

let _webhookUrl = 'https://open.feishu.cn/open-apis/bot/v2/hook/YOUR_WEBHOOK_URL_HERE'

/** 设置飞书 webhook URL（路由层启动时调用，传入 env.FEISHU_WEBHOOK） */
export function initFeishuWebhook(url?: string): void {
  if (url) _webhookUrl = url
}

export function getWebhookUrl(): string {
  return _webhookUrl
}

// 飞书卡片消息接口
interface FeishuCardMessage {
  msg_type: 'interactive'
  card: {
    header: { title: { tag: 'plain_text'; content: string }; template: string }
    elements: Array<{
      tag: 'div'
      text: { tag: 'lark_md'; content: string }
    } | {
      tag: 'action'
      actions: Array<{
        tag: 'button'
        text: { tag: 'lark_md'; content: string }
        url: string
        type: string
      }>
    }>
  }
}

// 发送飞书卡片消息（返回是否成功）
// @param mentionOpenId 可选：飞书 open_id，传此参数则先发一条 @ 文本消息通知用户
export async function sendFeishuCard(
  title: string,
  body: string,
  buttons?: Array<{ text: string; url: string }>,
  mentionOpenId?: string,   // Alpha 1.9.11：@ 某人
): Promise<{ ok: boolean; error?: string }> {
  // 先发 @ 通知文本消息（卡片 lark_md 不支持 @，只能用 text 消息）
  if (mentionOpenId) {
    await sendFeishuText(`<at open_id="${mentionOpenId}"> </at>\n${title}`)
  }
  const elements: any[] = [
    { tag: 'div', text: { tag: 'lark_md', content: body } },
  ]
  if (buttons && buttons.length) {
    elements.push({
      tag: 'action',
      actions: buttons.map((b) => ({
        tag: 'button',
        text: { tag: 'lark_md', content: b.text },
        url: b.url,
        type: 'default',
      })),
    })
  }
  const card: FeishuCardMessage = {
    msg_type: 'interactive',
    card: {
      header: {
        title: { tag: 'plain_text', content: title },
        template: 'blue',
      },
      elements,
    },
  }
  try {
    const r = await fetch(getWebhookUrl(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(card),
    })
    const data: any = await r.json()
    if (r.ok && data?.StatusCode === 0) {
      return { ok: true }
    }
    return { ok: false, error: `飞书返回: ${data?.StatusMessage || data?.msg || r.status}` }
  } catch (e: any) {
    return { ok: false, error: `网络错误: ${e?.message || 'unknown'}` }
  }
}

// 发送普通文本消息（降级方案）
export async function sendFeishuText(content: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const r = await fetch(getWebhookUrl(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ msg_type: 'text', content: { text: content } }),
    })
    const data: any = await r.json()
    if (r.ok && data?.StatusCode === 0) {
      return { ok: true }
    }
    return { ok: false, error: `飞书返回: ${data?.StatusMessage || data?.msg || r.status}` }
  } catch (e: any) {
    return { ok: false, error: `网络错误: ${e?.message || 'unknown'}` }
  }
}

// 发送匹配通知（格式：标题 + 正文 + 审核链接按钮）
export async function notifyMatchApproved(
  studentName: string,
  mentorName: string,
  matchHighlights: string,
  adminPagesUrl: string,
): Promise<{ ok: boolean; error?: string }> {
  const title = `🎓 ${mentorName} ← 新推荐学生 ${studentName}`
  const body = `**${studentName}** 与 **${mentorName}** 的匹配已完成审核。\n\n${matchHighlights || '管理员已通过匹配推荐。'}`
  const buttons = [{ text: '查看详情', url: adminPagesUrl }]
  return sendFeishuCard(title, body, buttons)
}

// ───────── v3 多元化通知 ─────────

/** 活动邀请：通知导师某个活动在招募，请确认是否有空 */
export async function notifyMentorInvited(
  mentorName: string,
  studentName: string,
  eventTitle: string,
  eventTime: string,
  eventLocation: string,
  adminUrl: string,
): Promise<{ ok: boolean; error?: string }> {
  const title = `📋 活动邀请 · ${eventTitle}`
  const body = [
    `**${mentorName}** 老师你好！`,
    '',
    `你被推荐与 **${studentName}** 参与活动 **${eventTitle}**。`,
    '',
    `📅 时间：${eventTime}`,
    `📍 地点：${eventLocation || '线上'}`,
    '',
    `请确认是否有空参加。`,
  ].join('\n')
  return sendFeishuCard(title, body, [{ text: '查看详情', url: adminUrl }])
}

/** 匹配成功：通知导师已正式和某学生匹配 */
export async function notifyMentorMatched(
  mentorName: string,
  studentName: string,
  studentGrade: string,
  studentNeedType: string,
  adminUrl: string,
  larkOpenId?: string,           // Alpha 1.9.11：@ 该导师
): Promise<{ ok: boolean; error?: string }> {
  const title = `✅ 匹配成功 · ${mentorName} ↔ ${studentName}`
  const detail = [
    studentGrade ? `🎒 ${studentGrade}` : '',
    studentNeedType ? `📌 需求：${studentNeedType}` : '',
  ].filter(Boolean).join(' | ')
  const body = [
    `**${mentorName}** 老师，恭喜！`,
    '',
    `你已正式与 **${studentName}** 匹配。${detail ? `\n${detail}` : ''}`,
    '',
    '请尽快和学员建立联系，开始你们的陪伴之旅 🌟',
  ].join('\n')
  return sendFeishuCard(title, body, [{ text: '管理后台', url: adminUrl }], larkOpenId)
}

/** 活动提醒：活动即将开始时发送（支持发给导师和学生双端）
 *  Alpha 1.9.12：重构为接受 event 记录数据 + adminUrl，发送更丰富的卡片 */
export async function notifyEventReminder(
  eventTitle: string,
  eventDate: string,
  eventTime: string,
  eventLocation: string,
  mentorName: string,
  studentName: string,
  adminUrl: string,
): Promise<{ ok: boolean; error?: string }> {
  const title = `⏰ 活动即将开始 · ${eventTitle}`
  const body = [
    `**活动名称**：${eventTitle}`,
    '',
    `📅 时间：${eventDate || '日期待定'}${eventTime ? ' ' + eventTime : ''}`,
    `📍 地点：${eventLocation || '线上'}`,
    `🧑‍🏫 导师：**${mentorName}**`,
    `👤 学员：**${studentName}**`,
    '',
    '活动即将开始，请双方做好准备！',
  ].join('\n')
  return sendFeishuCard(title, body, [{ text: '查看详情', url: adminUrl }])
}

// ───────── V1.9.26 通知 Agent：5 个 MVP 模板（PRD v2 §10）─────────

/** 模板 1：匹配成功（导师侧）— admin approve 触发
 *  V1.9.27：加学生联系方式（手机/微信）—— admin 看到后可人工转发给导师 */
export async function notifyMatchSuccessMentor(
  mentorName: string,
  studentName: string,
  studentGrade: string,
  studentNeedType: string,
  matchReason: string,
  studentContact: string,        // V1.9.27：学生手机/微信（"1380000XXXX / wx_abc"）
  adminUrl: string,
  larkOpenId?: string,           // Alpha 1.9.11：@ 该导师
): Promise<{ ok: boolean; error?: string }> {
  const title = `✅ 匹配成功 · ${mentorName} 老师`
  const detail = [
    studentGrade ? `🎒 ${studentGrade}` : '',
    studentNeedType ? `📌 需求：${studentNeedType}` : '',
  ].filter(Boolean).join(' | ')
  const contactLine = studentContact ? `\n📞 学员联系方式：${studentContact}\n_（admin 可在群里转发给导师）_` : ''
  const body = [
    `**${mentorName}** 老师，恭喜！`,
    '',
    `你已正式与 **${studentName}** 学员匹配。`,
    detail ? `\n${detail}` : '',
    '',
    matchReason ? `**匹配理由**：\n${matchReason}` : '',
    contactLine,
    '',
    '请尽快和学员建立联系，开启你们的陪伴之旅 🌟',
  ].filter(Boolean).join('\n')
  return sendFeishuCard(title, body, [{ text: '管理后台', url: adminUrl }], larkOpenId)
}

/** 模板 2：匹配成功（学生侧）— admin approve 触发
 *  V1.9.27：因学生大概率无账号，改为"给 admin 看的提醒"——让 admin 人工电话/微信通知学生 */
export async function notifyMatchSuccessStudent(
  studentName: string,
  mentorName: string,
  mentorIndustry: string,
  mentorServiceType: string,
  studentContact: string,        // V1.9.27：学生手机/微信（admin 看后打电话）
  adminUrl: string,
): Promise<{ ok: boolean; error?: string }> {
  const title = `📞 待通知学生 · ${studentName}`
  const detail = [
    mentorIndustry ? `💼 ${mentorIndustry}` : '',
    mentorServiceType ? `🤝 服务：${mentorServiceType}` : '',
  ].filter(Boolean).join(' | ')
  const contactLine = studentContact ? `\n📞 学生联系方式：${studentContact}` : '\n⚠️ 学生联系方式为空，需 admin 查询后人工联系'
  const body = [
    `**匹配成功 · 待通知学生**`,
    '',
    `学员：**${studentName}**`,
    `导师：**${mentorName}** 老师`,
    detail ? `\n${detail}` : '',
    contactLine,
    '',
    '**📋 admin 操作**：',
    '1. 打电话/加微信告诉学生"你有一位导师了"',
    '2. 通知导师学员联系方式',
    '3. 鼓励双方本周建立首次沟通',
  ].filter(Boolean).join('\n')
  return sendFeishuCard(title, body, [{ text: '管理后台', url: adminUrl }])
}

/** 模板 3：邀请确认（活动匹配后通知导师确认）— admin 确认匹配对触发 */
export async function notifyInviteConfirm(
  mentorName: string,
  studentName: string,
  eventTitle: string,
  eventTime: string,
  eventLocation: string,
  adminUrl: string,
): Promise<{ ok: boolean; error?: string }> {
  const title = `📋 活动邀请 · ${eventTitle}`
  const body = [
    `**${mentorName}** 老师你好！`,
    '',
    `你被推荐与 **${studentName}** 参与活动 **${eventTitle}**。`,
    '',
    `📅 时间：${eventTime}`,
    `📍 地点：${eventLocation || '线上'}`,
    '',
    `请确认是否有空参加。`,
  ].join('\n')
  return sendFeishuCard(title, body, [
    { text: '✅ 接受', url: `${adminUrl}?action=accept` },
    { text: '❌ 暂缓', url: `${adminUrl}?action=decline` },
  ])
}

/** 模板 4：首次沟通提醒 — 匹配成功 N 天后还未联系 */
export async function notifyFirstCommReminder(
  mentorName: string,
  studentName: string,
  daysSinceMatch: number,
  adminUrl: string,
): Promise<{ ok: boolean; error?: string }> {
  const title = `💬 首次沟通提醒 · ${mentorName} 老师`
  const body = [
    `**${mentorName}** 老师你好！`,
    '',
    `你与 **${studentName}** 学员已匹配 **${daysSinceMatch} 天**，但还未建立首次沟通。`,
    '',
    '请尽快联系学员，开始你们的陪伴之旅 🌟',
    '',
    '_（此为自动提醒，如有特殊情况请联系运营）_',
  ].join('\n')
  return sendFeishuCard(title, body, [{ text: '管理后台', url: adminUrl }])
}

/** 模板 5：未回复催办 — 通知发出后 24h 仍未回复 */
export async function notifyNoReplyFollowup(
  recipientName: string,
  recipientRole: 'mentor' | 'student',
  originalScenario: string,
  hoursSinceSent: number,
  adminUrl: string,
): Promise<{ ok: boolean; error?: string }> {
  const title = `⏰ 提醒 · 请尽快处理`
  const roleText = recipientRole === 'mentor' ? '老师' : '同学'
  const body = [
    `**${recipientName}** ${roleText}你好！`,
    '',
    `你之前收到的 **${originalScenario}** 通知已过去 **${hoursSinceSent} 小时**，仍未收到你的处理。`,
    '',
    '请尽快在管理后台查看并处理。',
  ].join('\n')
  return sendFeishuCard(title, body, [{ text: '立即处理', url: adminUrl }])
}

// V1.9.30 / Alpha 1.3.0：模板 6 学生评价通知（飞书群发给 admin/同事）—— 反馈完成后同步给群
export async function notifyFeedbackToMentor(
  mentorName: string,
  rating: number,
  comment: string,
  adminUrl: string,
): Promise<{ ok: boolean; error?: string }> {
  const stars = '⭐'.repeat(Math.max(1, Math.min(5, rating)))
  const title = `📝 导师评价 · ${mentorName} · ${stars}`
  const body = [
    `**${mentorName}** 老师收到一条新评价：${stars}（${rating}/5）`,
    '',
    `💬 **学员反馈**：${comment ? `\n> ${comment}` : '（无文字评论）'}`,
    '',
    '_（注：导师总体评分已根据本次评价自动更新，新评分为加权平均）_',
  ].join('\n')
  return sendFeishuCard(title, body, [{ text: '查看反馈', url: adminUrl }])
}

// ───────── P4：Agent 提醒引擎扩展模板 ─────────

/** 三振升级（飞书连续 3 次未响应时触发）—— 通知管理员，并附带导师微信号（如有）
 *  adminUrl: 管理后台地址（部署时由 HOST/PROTO 推导）
 *  mentorWechat: 导师微信号（来自 accounts.wechat，可能为空） */
export async function notifyAdminMentorEscalation(
  mentorName: string,
  mentorWechat: string,
  studentName: string,
  stage: 'first_comm' | 'no_reply' | 'quarterly',
  adminUrl: string,
): Promise<{ ok: boolean; error?: string }> {
  const stageText =
    stage === 'first_comm' ? '首次沟通' : stage === 'no_reply' ? '未回复催办' : '季度沟通'
  const wechatLine = mentorWechat
    ? `💬 **导师微信号**：${mentorWechat}`
    : '⚠️ 该导师**未提供微信号**，请通过手机号或其他渠道联系'
  const title = `🚨 导师连续 3 次未响应 · 需管理员介入`
  const body = [
    `**${mentorName}** 老师在「${stageText}」场景中，飞书已连续发送 3 次提醒仍未响应。`,
    '',
    `👤 **关联学员**：**${studentName}**`,
    wechatLine,
    '',
    '请管理员尽快介入跟进，避免辅导关系冷却。',
  ].filter(Boolean).join('\n')
  return sendFeishuCard(title, body, [{ text: '前往管理后台', url: adminUrl }])
}

/** Alpha 1.9.12：投诉 AI 研判通知被投诉方（当 AI 研判为严重时通知导师/学生）
 *  recipientName: 被投诉人姓名
 *  recipientRole: 'mentor' | 'student'
 *  complaintType: 投诉分类（违法犯罪/无故旷课/态度不好/其他）
 *  severity:      AI 研判严重等级
 *  reason:        投诉原因简述
 *  adminUrl:      管理后台链接 */
export async function notifyComplaintToMentor(
  recipientName: string,
  recipientRole: 'mentor' | 'student',
  complaintType: string,
  severity: string,
  reason: string,
  adminUrl: string,
): Promise<{ ok: boolean; error?: string }> {
  const roleLabel = recipientRole === 'mentor' ? '导师' : '学生'
  const sevEmoji = severity === 'critical' || severity === 'high' ? '🚨' : severity === 'medium' ? '🟡' : '🟢'
  const title = `${sevEmoji} 投诉通知 · ${recipientName}`
  const body = [
    `**${recipientName}** ${roleLabel}，你好！`,
    '',
    `你收到一条新的投诉：`,
    `📋 **投诉类型**：${complaintType}`,
    `🔍 **AI 研判**：${severity === 'pending' ? '待评估' : severity === 'low' ? '低风险' : severity === 'medium' ? '中风险' : severity === 'high' ? '高风险' : '严重'}`,
    `💬 **投诉原因**：${reason ? `\n> ${reason}` : '（无详细描述）'}`,
    '',
    severity === 'critical' || severity === 'high'
      ? '**⚠️ 该事件已被标记为严重，管理员将在近期与你联系。**'
      : '如有疑问，请联系运营团队。',
  ].join('\n')
  return sendFeishuCard(title, body, [{ text: '管理后台', url: adminUrl }])
}

/** 季度沟通提醒 —— 每季度一次，提醒导师与学员保持沟通 */
export async function notifyQuarterlyReminder(
  mentorName: string,
  studentName: string,
  adminUrl: string,
): Promise<{ ok: boolean; error?: string }> {
  const title = `🗓️ 季度沟通提醒 · ${mentorName} 老师`
  const body = [
    `**${mentorName}** 老师你好！`,
    '',
    `你与 **${studentName}** 学员的陪伴已持续一个季度，感谢你的付出 💛`,
    '',
    '请在本周内与学员完成一次季度沟通，回顾进展、聊聊接下来的目标。',
    '',
    '_（此为自动提醒，如有特殊情况请联系运营）_',
  ].join('\n')
  return sendFeishuCard(title, body, [{ text: '管理后台', url: adminUrl }])
}
