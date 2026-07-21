"""
导师评估 Agent — AI 驱动的自动评估流水线
每季度自动聚合数据 → 情感分析 → 综合打分 → 等级评定 → 生成报告
"""
import json
from datetime import datetime
from typing import List, Dict

from models import db, Evaluation, Mentor, Feedback, Event, Registration, Match
from services.notification_agent import get_notification_agent

# 评估维度权重
EVAL_WEIGHTS = {
    'participation': 40,   # 参与度
    'quality': 35,         # 辅导质量
    'activity': 15,        # 活跃度
    'growth': 10,          # 成长度
}

# 等级阈值
GRADE_THRESHOLDS = [
    (90, 'S'),
    (75, 'A'),
    (60, 'B'),
    (45, 'C'),
    (0, 'D'),
]

# 情感关键词词典
POSITIVE_KEYWORDS = ['耐心', '有帮助', '启发', '感谢', '温暖', '专业', '认真', '负责', '细心', '鼓励', '收获', '进步', '喜欢', '期待', '开心', '信任']
NEGATIVE_KEYWORDS = ['听不懂', '不积极', '联系不上', '敷衍', '迟到', '取消', '无聊', '失望', '困惑', '没有帮助', '太忙', '没空']


def get_grade(score: float) -> str:
    """根据得分获取等级"""
    for threshold, grade in GRADE_THRESHOLDS:
        if score >= threshold:
            return grade
    return 'D'


def analyze_sentiment(text: str) -> dict:
    """
    简易情感分析（关键词匹配降级版）
    实际场景可对接 LLM
    """
    if not text:
        return {'score': 0, 'positive': [], 'negative': [], 'summary': ''}

    positive_found = [kw for kw in POSITIVE_KEYWORDS if kw in text]
    negative_found = [kw for kw in NEGATIVE_KEYWORDS if kw in text]

    pos_count = len(positive_found)
    neg_count = len(negative_found)
    total = pos_count + neg_count

    if total == 0:
        score = 0
    else:
        score = (pos_count - neg_count) / total

    if score > 0.3:
        summary = '整体反馈积极正面'
    elif score < -0.3:
        summary = '存在一些负面反馈，需要关注'
    else:
        summary = '反馈较为中性'

    return {
        'score': round(score, 2),
        'positive': positive_found,
        'negative': negative_found,
        'summary': summary,
    }


def run_evaluation(mentor_id: int, period: str = None) -> Evaluation:
    """
    执行单次导师评估
    """
    if period is None:
        now = datetime.utcnow()
        period = f"{now.year}-Q{(now.month - 1) // 3 + 1}"

    mentor = Mentor.query.get(mentor_id)
    if not mentor:
        raise ValueError(f"导师不存在: {mentor_id}")

    # Step 1: 数据聚合
    # 活动参与记录
    registrations = Registration.query.filter_by(mentor_id=mentor_id, status='confirmed').all()
    event_count = len(registrations)
    attended_events = [r for r in registrations if r.event and r.event.status == 'completed']
    attended_count = len(attended_events)
    attendance_rate = attended_count / event_count if event_count > 0 else 0

    # 学生反馈
    feedbacks = Feedback.query.filter_by(from_type='student').all()
    mentor_feedbacks = []
    for fb in feedbacks:
        # 简化：取所有学生反馈（实际应关联到该导师的学生）
        mentor_feedbacks.append(fb)

    # 匹配记录
    active_matches = Match.query.filter_by(mentor_id=mentor_id, status='active').count()
    total_matches = Match.query.filter_by(mentor_id=mentor_id).count()

    # Step 2: 各维度打分
    # 参与度（40分）：活动参与次数 + 出勤率 + 响应率
    participation_raw = min(1.0, event_count / 4) * 0.4 + attendance_rate * 0.4 + 0.2  # 响应率暂给满分
    participation_score = participation_raw * EVAL_WEIGHTS['participation']

    # 辅导质量（35分）：学生反馈评分 + 情感分析
    avg_rating = 0
    sentiment_scores = []
    all_positive_kw = set()
    all_negative_kw = set()
    feedback_summaries = []

    if mentor_feedbacks:
        avg_rating = sum(f.rating for f in mentor_feedbacks if f.rating) / len(mentor_feedbacks)
        for fb in mentor_feedbacks:
            if fb.content:
                analysis = analyze_sentiment(fb.content)
                sentiment_scores.append(analysis['score'])
                all_positive_kw.update(analysis['positive'])
                all_negative_kw.update(analysis['negative'])
                feedback_summaries.append(analysis['summary'])

    quality_raw = (avg_rating / 5.0) * 0.6 + (sum(sentiment_scores) / len(sentiment_scores) + 1) / 2 * 0.4 if sentiment_scores else 0.5
    quality_score = quality_raw * EVAL_WEIGHTS['quality']

    # 活跃度（15分）：最近参与频率
    activity_raw = min(1.0, event_count / 3)
    activity_score = activity_raw * EVAL_WEIGHTS['activity']

    # 成长度（10分）：暂给基础分
    growth_score = 0.6 * EVAL_WEIGHTS['growth']

    # Step 3: 综合打分
    total_score = participation_score + quality_score + activity_score + growth_score

    # Step 4: 等级评定
    grade = get_grade(total_score)

    # Step 5: 生成评估报告
    sentiment_avg = sum(sentiment_scores) / len(sentiment_scores) if sentiment_scores else 0
    summary = f"本季度共参与{event_count}场活动，出勤率{attendance_rate*100:.0f}%。"
    if feedback_summaries:
        summary += f"学生反馈{feedback_summaries[0]}。"
    if grade in ('S', 'A'):
        summary += "整体表现优秀，是孩子们值得信赖的导师。"
    elif grade == 'B':
        summary += "整体表现合格，还有提升空间。"
    else:
        summary += "需要更多关注和支持。"

    recommendation = _generate_recommendation(grade, participation_score, quality_score, all_positive_kw, all_negative_kw)

    # 保存评估记录
    evaluation = Evaluation(
        mentor_id=mentor_id,
        period=period,
        participation_score=round(participation_score, 1),
        quality_score=round(quality_score, 1),
        activity_score=round(activity_score, 1),
        growth_score=round(growth_score, 1),
        total_score=round(total_score, 1),
        grade=grade,
        positive_keywords=json.dumps(list(all_positive_kw), ensure_ascii=False),
        negative_keywords=json.dumps(list(all_negative_kw), ensure_ascii=False),
        sentiment_score=round(sentiment_avg, 2),
        summary=summary,
        recommendation=recommendation,
    )
    db.session.add(evaluation)

    # 更新导师等级
    mentor.grade = grade
    db.session.commit()

    # Step 6: 发送评估结果通知
    agent = get_notification_agent()
    agent.send_notification(
        template_type='EVALUATION',
        recipient_id=mentor_id,
        recipient_type='mentor',
        recipient_name=mentor.name,
        context={
            'score': round(total_score, 1),
            'grade': grade,
            'period': period,
            'eventCount': event_count,
            'summary': summary,
        }
    )

    # 等级变更通知
    agent.send_notification(
        template_type='GRADE_CHANGE',
        recipient_id=mentor_id,
        recipient_type='mentor',
        recipient_name=mentor.name,
        context={
            'newGrade': grade,
            'score': round(total_score, 1),
            'message': '感谢您一直以来的付出！' if grade in ('S', 'A') else '希望您继续加油，我们一直在这里支持您。',
        }
    )

    return evaluation


def _generate_recommendation(grade: str, participation: float, quality: float,
                              positive_kw: set, negative_kw: set) -> str:
    """生成 AI 改进建议"""
    recs = []

    if grade in ('S', 'A'):
        recs.append("保持优秀的辅导状态，可以考虑担任新导师的带教导师。")
    elif grade == 'B':
        if participation < 20:
            recs.append("建议增加活动参与频率，多和孩子互动。")
        if quality < 20:
            recs.append("可以参加导师培训，提升辅导技巧。")
    else:
        recs.append("建议与运营人员沟通，了解目前遇到的困难。")
        recs.append("可以暂时降低匹配频率，调整状态后再继续。")

    if negative_kw:
        recs.append(f"关注学生反馈中的关键词：{', '.join(list(negative_kw)[:3])}，针对性改进。")

    if positive_kw:
        recs.append(f"继续保持学生认可的优点：{', '.join(list(positive_kw)[:3])}。")

    return " ".join(recs)


def run_batch_evaluation(period: str = None) -> List[Evaluation]:
    """批量评估所有已审核导师"""
    mentors = Mentor.query.filter(Mentor.status.in_(['approved', 'active'])).all()
    results = []
    for mentor in mentors:
        try:
            eval_result = run_evaluation(mentor.id, period)
            results.append(eval_result)
        except Exception as e:
            print(f"[Evaluation] 导师 {mentor.name} 评估失败: {e}")
    return results
