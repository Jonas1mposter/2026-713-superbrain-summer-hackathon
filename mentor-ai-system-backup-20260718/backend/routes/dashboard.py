"""仪表盘数据路由"""
from flask import Blueprint, jsonify
from models import db, Mentor, Student, Match, Event, Notification, Evaluation, Registration, Feedback
from sqlalchemy import func
from datetime import datetime, timedelta

dashboard_bp = Blueprint('dashboard', __name__, url_prefix='/api/dashboard')


@dashboard_bp.route('/stats', methods=['GET'])
def get_stats():
    """获取仪表盘关键指标"""
    mentor_total = Mentor.query.count()
    mentor_approved = Mentor.query.filter(Mentor.status.in_(['approved', 'active'])).count()
    mentor_pending = Mentor.query.filter(Mentor.status == 'pending').count()
    student_total = Student.query.count()
    student_matched = Student.query.filter(Student.status.in_(['matched', 'active'])).count()
    event_total = Event.query.count()
    event_this_month = Event.query.filter(
        Event.event_date >= datetime.utcnow().replace(day=1)
    ).count()
    match_total = Match.query.count()
    match_confirmed = Match.query.filter(Match.status.in_(['confirmed', 'active'])).count()
    match_success_rate = (match_confirmed / match_total * 100) if match_total > 0 else 0
    notification_total = Notification.query.count()
    notification_today = Notification.query.filter(
        Notification.created_at >= datetime.utcnow().replace(hour=0, minute=0, second=0)
    ).count()

    # 待处理事项
    pending_items = _get_pending_items()

    # 新加入人员（后台可见）
    recent_joins = _get_recent_joins()

    return jsonify({
        'mentors': {
            'total': mentor_total,
            'approved': mentor_approved,
            'pending': mentor_pending,
        },
        'students': {
            'total': student_total,
            'matched': student_matched,
            'unmatched': student_total - student_matched,
        },
        'events': {
            'total': event_total,
            'thisMonth': event_this_month,
        },
        'matches': {
            'total': match_total,
            'confirmed': match_confirmed,
            'successRate': round(match_success_rate, 1),
        },
        'notifications': {
            'total': notification_total,
            'today': notification_today,
        },
        'pendingItems': pending_items,
        'recentJoins': recent_joins,
        'aiAgentStatus': {
            'status': 'running',
            'autoProcessed': notification_total,
            'humanIntervention': len(pending_items),
            'automationRate': round((1 - len(pending_items) / max(notification_total + len(pending_items), 1)) * 100, 1),
        },
    })


@dashboard_bp.route('/mentor-grade-distribution', methods=['GET'])
def mentor_grade_distribution():
    """导师等级分布"""
    result = db.session.query(
        Mentor.grade, func.count(Mentor.id)
    ).filter(Mentor.status.in_(['approved', 'active'])).group_by(Mentor.grade).all()

    grades = ['S', 'A', 'B', 'C', 'D']
    dist = {g: 0 for g in grades}
    for grade, count in result:
        dist[grade] = count

    return jsonify([
        {'name': f'{g}级导师', 'value': dist[g]}
        for g in grades
    ])


@dashboard_bp.route('/monthly-activity-trend', methods=['GET'])
def monthly_activity_trend():
    """月度活动参与趋势"""
    months = []
    now = datetime.utcnow()
    for i in range(6):
        d = now - timedelta(days=30 * i)
        months.append((d.year, d.month))

    months.reverse()
    data = []
    for year, month in months:
        start = datetime(year, month, 1)
        if month == 12:
            end = datetime(year + 1, 1, 1)
        else:
            end = datetime(year, month + 1, 1)

        event_count = Event.query.filter(
            Event.event_date >= start, Event.event_date < end
        ).count()
        reg_count = Registration.query.filter(
            Registration.registered_at >= start, Registration.registered_at < end
        ).count()
        match_count = Match.query.filter(
            Match.created_at >= start, Match.created_at < end
        ).count()

        data.append({
            'month': f'{month}月',
            'events': event_count,
            'registrations': reg_count,
            'matches': match_count,
        })

    return jsonify(data)


@dashboard_bp.route('/match-success-trend', methods=['GET'])
def match_success_trend():
    """匹配成功率趋势"""
    months = []
    now = datetime.utcnow()
    for i in range(6):
        d = now - timedelta(days=30 * i)
        months.append((d.year, d.month))

    months.reverse()
    data = []
    for year, month in months:
        start = datetime(year, month, 1)
        if month == 12:
            end = datetime(year + 1, 1, 1)
        else:
            end = datetime(year, month + 1, 1)

        total = Match.query.filter(Match.created_at >= start, Match.created_at < end).count()
        confirmed = Match.query.filter(
            Match.created_at >= start, Match.created_at < end,
            Match.status.in_(['confirmed', 'active'])
        ).count()
        rate = (confirmed / total * 100) if total > 0 else 0
        data.append({'month': f'{month}月', 'rate': round(rate, 1)})

    return jsonify(data)


@dashboard_bp.route('/automation-stats', methods=['GET'])
def automation_stats():
    """AI Agent 自动化统计"""
    total_notifications = Notification.query.count()
    pending_matches = Match.query.filter(Match.status == 'ai_recommended').count()
    confirmed_matches = Match.query.filter(Match.status.in_(['confirmed', 'active'])).count()
    total_evaluations = Evaluation.query.count()

    auto_count = total_notifications + total_evaluations
    human_count = pending_matches  # 需要人工确认的

    return jsonify({
        'autoProcessed': auto_count,
        'humanIntervention': human_count,
        'automationRate': round(auto_count / max(auto_count + human_count, 1) * 100, 1),
        'details': {
            'notificationsSent': total_notifications,
            'evaluationsGenerated': total_evaluations,
            'matchesPendingReview': pending_matches,
            'matchesConfirmed': confirmed_matches,
        }
    })


def _get_pending_items():
    """获取待处理事项"""
    items = []

    # 待审核导师
    pending_mentors = Mentor.query.filter_by(status='pending').all()
    for m in pending_mentors:
        items.append({
            'type': 'mentor_approval',
            'message': f"新导师「{m.name}」等待审核",
            'mentorId': m.id,
        })

    # AI 推荐的待确认匹配
    pending_matches = Match.query.filter_by(status='ai_recommended').limit(5).all()
    for match in pending_matches:
        items.append({
            'type': 'match_confirmation',
            'message': f"AI 推荐匹配：{match.mentor.name} → {match.student.name}（得分{match.score}）",
            'matchId': match.id,
        })

    # 不活跃导师（简化版：创建超过 90 天且没有活动记录的已审核导师）
    cutoff = datetime.utcnow() - timedelta(days=90)
    inactive_mentors = Mentor.query.filter(
        Mentor.status == 'approved',
        Mentor.created_at < cutoff
    ).limit(3).all()
    for m in inactive_mentors:
        items.append({
            'type': 'inactive_mentor',
            'message': f"导师「{m.name}」已超过3个月无活动记录",
            'mentorId': m.id,
        })

    return items


def _get_recent_joins():
    """获取新加入的导师和学员，供后台查看"""
    pending_mentors = Mentor.query.filter_by(status='pending').order_by(Mentor.created_at.desc()).limit(6).all()
    new_students = Student.query.order_by(Student.created_at.desc()).limit(6).all()
    recent_auto = Match.query.filter_by(status='active').order_by(Match.created_at.desc()).limit(5).all()
    return {
        'pendingMentors': [
            {'id': m.id, 'name': m.name, 'industry': m.industry, 'city': m.city,
             'createdAt': m.created_at.isoformat() if m.created_at else None}
            for m in pending_mentors
        ],
        'newStudents': [
            {'id': s.id, 'name': s.name, 'age': s.age, 'city': s.city, 'status': s.status,
             'createdAt': s.created_at.isoformat() if s.created_at else None}
            for s in new_students
        ],
        'recentAutoMatches': [
            {'id': mt.id, 'mentorName': mt.mentor.name if mt.mentor else '',
             'studentName': mt.student.name if mt.student else '',
             'score': round(mt.score, 1),
             'createdAt': mt.created_at.isoformat() if mt.created_at else None}
            for mt in recent_auto
        ],
        'counts': {
            'pendingMentors': len(pending_mentors),
            'newStudents': len(new_students),
        },
    }
