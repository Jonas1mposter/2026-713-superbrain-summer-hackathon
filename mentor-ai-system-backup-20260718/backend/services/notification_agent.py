"""
通知 Agent — AI 驱动的多渠道通知系统
负责生成个性化通知文案并发送到多个渠道
"""
import json
from datetime import datetime
from typing import Optional

from config import Config
from models import db, Notification, Mentor, Student, Event, Match


class NotificationAgent:
    """AI 通知智能体"""

    def __init__(self):
        self.llm_client = None
        self._init_llm()

    def _init_llm(self):
        """初始化 LLM 客户端"""
        if Config.LLM_API_KEY:
            try:
                from openai import OpenAI
                self.llm_client = OpenAI(
                    api_key=Config.LLM_API_KEY,
                    base_url=Config.LLM_BASE_URL,
                )
            except Exception as e:
                print(f"[NotificationAgent] LLM 初始化失败: {e}")

    def generate_personalized_message(self, template_type: str, recipient_name: str,
                                       recipient_role: str, context: dict) -> dict:
        """
        生成个性化通知消息
        返回: {'subject': str, 'content': str, 'channel': str}
        """
        if self.llm_client:
            try:
                prompt = self._build_prompt(template_type, recipient_name, recipient_role, context)
                response = self.llm_client.chat.completions.create(
                    model=Config.LLM_MODEL,
                    messages=[{"role": "user", "content": prompt}],
                    max_tokens=300,
                    temperature=0.7,
                )
                content = response.choices[0].message.content.strip()
                return {
                    'subject': self._get_subject(template_type, context),
                    'content': content,
                    'channel': self._decide_channel(template_type),
                }
            except Exception as e:
                print(f"[NotificationAgent] LLM 调用失败，降级为模板: {e}")

        # 模板降级
        return self._template_generate(template_type, recipient_name, recipient_role, context)

    def _build_prompt(self, template_type: str, name: str, role: str, ctx: dict) -> str:
        """构建 LLM prompt"""
        style_guide = """写作要求：
1. 语气温暖真诚，像一个细心的公益伙伴在说话，不是冷冰冰的机器通知
2. 如果提到具体的活动或学生，要个性化（不能是通用模板）
3. 适当简短，微信消息控制在200字以内
4. 如果需要回复/行动，给出明确的指引
5. 尊重接收者，永远不说"你必须""你应该"
6. 称呼用"XX老师"而非"尊敬的XX"
7. 结尾用"期待""感谢"等温暖词，不要用"请知悉""祝工作顺利"等公文用语"""

        ctx_str = json.dumps(ctx, ensure_ascii=False, indent=2)
        return f"""你是益志领公益基金会的通知助手。请为以下场景生成一条通知消息。

通知类型：{template_type}
接收者：{name}，角色：{role}
上下文信息：
{ctx_str}

{style_guide}

请直接输出通知正文（不要加标题），像微信消息一样自然。"""

    def _get_subject(self, template_type: str, ctx: dict) -> str:
        """获取通知主题"""
        subjects = {
            'WELCOME': '欢迎加入益志领导师大家庭',
            'MATCH_SUCCESS': '匹配成功通知',
            'MATCH_SUCCESS_STUDENT': '匹配成功通知',
            'FIRST_CONTACT': '首次沟通提醒',
            'EVENT_INVITE': '活动邀请',
            'EVENT_REMINDER': '活动提醒',
            'EVENT_FOLLOWUP': '活动反馈邀请',
            'EVALUATION': '季度评估报告',
            'GRADE_CHANGE': '导师等级变更通知',
            'INACTIVE_WARN': '好久不见',
            'BIRTHDAY': '生日快乐',
            'FESTIVAL': '节日问候',
            'RECRUITMENT': '新导师招募',
            'INFO_UPDATE': '信息更新提醒',
            'EMERGENCY': '紧急通知',
        }
        return subjects.get(template_type, '系统通知')

    def _decide_channel(self, template_type: str) -> str:
        """决策发送渠道"""
        if template_type in ('EMERGENCY',):
            return 'sms'
        elif template_type in ('EVALUATION', 'GRADE_CHANGE', 'YEARLY_THANKS'):
            return 'email'
        else:
            return 'wechat'

    def _template_generate(self, template_type: str, name: str, role: str, ctx: dict) -> dict:
        """模板降级生成"""

        templates = {
            'WELCOME': f"{name}老师好！欢迎加入益志领导师大家庭。我们已经收到您的报名信息，审核通过后会尽快与您联系。期待和您一起，为孩子们的成长贡献力量。",
            'MATCH_SUCCESS': f"{name}老师好！系统为您匹配了一位学生——{ctx.get('studentName', '')}。{ctx.get('studentInfo', '')}您可以尽快和孩子取得联系，开启这段美好的师生缘分。",
            'MATCH_SUCCESS_STUDENT': f"{name}同学你好！我们为你匹配了一位志愿导师——{ctx.get('mentorName', '')}（{ctx.get('mentorInfo', '')}）。TA 很期待认识你，你可以主动和 TA 打个招呼~",
            'FIRST_CONTACT': f"{name}老师，提醒一下，您匹配的学生{ctx.get('studentName', '')}还在等您的第一次联系。孩子很期待，希望您有空的时候和孩子打个招呼~",
            'EVENT_INVITE': f"{name}老师好！我们计划在{ctx.get('eventDate', '')}举办一场{ctx.get('eventType', '')}活动，主题是「{ctx.get('eventTitle', '')}」。看到您的背景特别适合，诚邀您参加~",
            'EVENT_REMINDER': f"{name}老师提醒您，{ctx.get('eventDate', '')}的{ctx.get('eventTitle', '')}活动即将开始。地点在{ctx.get('location', '')}，期待见到您！",
            'EVENT_FOLLOWUP': f"{name}老师好！感谢您参加{ctx.get('eventTitle', '')}活动。想邀请您花2分钟分享感受，帮助我们做得更好。",
            'EVALUATION': f"{name}老师，这是您本季度的导师评估报告。综合得分{ctx.get('score', '')}分，等级{ctx.get('grade', '')}。感谢您一直以来的付出！",
            'GRADE_CHANGE': f"{name}老师好！根据本季度评估，您的导师等级已调整为{ctx.get('newGrade', '')}级。{ctx.get('message', '')}",
            'INACTIVE_WARN': f"{name}老师，好久不见！注意到您最近三个月没有参与活动。一切都好吗？如果有任何需要我们支持的地方，随时联系。",
            'BIRTHDAY': f"{name}老师，生日快乐！感谢您用善意温暖着每一个孩子的心。愿新的一年里，您也被世界温柔以待。",
            'FESTIVAL': f"{name}老师，{ctx.get('festivalName', '')}快乐！感谢您在公益路上的坚持，每一份付出都让世界更美好。",
            'RECRUITMENT': f"新一批导师招募开始啦！如果您身边有适合的朋友，欢迎推荐给我们。让更多有爱的人加入，帮助更多需要陪伴的孩子。",
            'INFO_UPDATE': f"{name}老师好，注意到您的信息已经有一段时间没更新了。如果最近有工作变动或联系方式变化，方便更新一下吗？",
            'EMERGENCY': f"{name}老师，关于{ctx.get('eventTitle', '')}活动有紧急变更：{ctx.get('message', '')}。给您带来不便，深感抱歉。",
        }

        content = templates.get(template_type, f"{name}老师好，您有一条新的系统通知。")
        return {
            'subject': self._get_subject(template_type, ctx),
            'content': content,
            'channel': self._decide_channel(template_type),
        }

    def send_notification(self, template_type: str, recipient_id: int, recipient_type: str,
                          recipient_name: str, context: dict = None) -> Notification:
        """发送通知（实际场景对接各渠道，这里记录到数据库）"""
        if context is None:
            context = {}

        msg = self.generate_personalized_message(template_type, recipient_name, recipient_type, context)

        notification = Notification(
            template_type=template_type,
            recipient_id=recipient_id,
            recipient_type=recipient_type,
            recipient_name=recipient_name,
            channel=msg['channel'],
            subject=msg['subject'],
            content=msg['content'],
            status='sent',
            context=json.dumps(context, ensure_ascii=False),
        )
        db.session.add(notification)
        db.session.commit()

        # 实际发送逻辑（根据渠道）
        self._dispatch(msg['channel'], recipient_name, msg['subject'], msg['content'])

        return notification

    def _dispatch(self, channel: str, name: str, subject: str, content: str):
        """实际发送到各渠道（MVP 阶段只打印日志）"""
        print(f"[Notification] 渠道={channel} 接收者={name} 主题={subject}")
        print(f"[Notification] 内容: {content[:100]}...")


# 全局单例
_notification_agent = None

def get_notification_agent() -> NotificationAgent:
    global _notification_agent
    if _notification_agent is None:
        _notification_agent = NotificationAgent()
    return _notification_agent
