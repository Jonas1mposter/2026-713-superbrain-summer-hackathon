"""活动管理路由"""
from flask import Blueprint, request, jsonify
from models import db, Event, Registration, Feedback, Mentor
from services.notification_agent import get_notification_agent
import json
import uuid
from datetime import datetime

events_bp = Blueprint('events', __name__, url_prefix='/api/events')


@events_bp.route('', methods=['GET'])
def list_events():
    status = request.args.get('status')
    page = request.args.get('page', 1, type=int)
    per_page = request.args.get('perPage', 20, type=int)

    query = Event.query
    if status:
        query = query.filter(Event.status == status)

    total = query.count()
    events = query.order_by(Event.event_date.desc().nullslast()).offset((page - 1) * per_page).limit(per_page).all()

    return jsonify({
        'data': [e.to_dict() for e in events],
        'total': total,
        'page': page,
        'perPage': per_page,
    })


@events_bp.route('/<int:event_id>', methods=['GET'])
def get_event(event_id):
    event = Event.query.get_or_404(event_id)
    data = event.to_dict()
    data['registrations'] = [r.to_dict() for r in event.registrations]
    data['feedbacks'] = [f.to_dict() for f in event.feedbacks]
    return jsonify(data)


@events_bp.route('', methods=['POST'])
def create_event():
    data = request.get_json()
    event = Event(
        title=data.get('title'),
        description=data.get('description'),
        event_type=data.get('eventType'),
        location=data.get('location'),
        event_date=datetime.fromisoformat(data['eventDate']) if data.get('eventDate') else None,
        start_time=data.get('startTime'),
        end_time=data.get('endTime'),
        max_mentors=data.get('maxMentors', 10),
        max_students=data.get('maxStudents', 30),
        status=data.get('status', 'draft'),
        target_audience=data.get('targetAudience'),
    )

    # AI 生成活动方案（降级为模板）
    event.ai_plan = _generate_event_plan(data)

    db.session.add(event)
    db.session.commit()
    return jsonify(event.to_dict()), 201


@events_bp.route('/<int:event_id>', methods=['PUT'])
def update_event(event_id):
    event = Event.query.get_or_404(event_id)
    data = request.get_json()

    for field in ['title', 'description', 'event_type', 'location', 'start_time',
                  'end_time', 'max_mentors', 'max_students', 'status', 'target_audience']:
        if field in data:
            setattr(event, field, data[field])
    if 'eventDate' in data:
        event.event_date = datetime.fromisoformat(data['eventDate']) if data['eventDate'] else None

    db.session.commit()
    return jsonify(event.to_dict())


@events_bp.route('/<int:event_id>/register', methods=['POST'])
def register_event(event_id):
    """导师报名活动"""
    event = Event.query.get_or_404(event_id)
    data = request.get_json()
    mentor_id = data.get('mentorId')
    student_id = data.get('studentId')

    if mentor_id:
        existing = Registration.query.filter_by(event_id=event_id, mentor_id=mentor_id).first()
        registration = Registration(
            event_id=event_id,
            mentor_id=mentor_id,
            role=data.get('role', 'mentor'),
            status='pending',
            token=uuid.uuid4().hex,
        )
    elif student_id:
        existing = Registration.query.filter_by(event_id=event_id, student_id=student_id).first()
        registration = Registration(
            event_id=event_id,
            student_id=student_id,
            role='student',
            status='pending',
            token=uuid.uuid4().hex,
        )
    else:
        return jsonify({'error': '缺少 mentorId 或 studentId'}), 400

    if existing:
        return jsonify({'error': '已报名'}), 400

    db.session.add(registration)
    db.session.commit()
    return jsonify(registration.to_dict()), 201


@events_bp.route('/<int:event_id>/registrations/<int:reg_id>/confirm', methods=['POST'])
def confirm_registration(event_id, reg_id):
    """确认报名"""
    reg = Registration.query.get_or_404(reg_id)
    reg.status = 'confirmed'
    db.session.commit()

    # 发送活动确认通知
    agent = get_notification_agent()
    event = Event.query.get(event_id)
    mentor = Mentor.query.get(reg.mentor_id)
    if event and mentor:
        agent.send_notification(
            template_type='EVENT_INVITE',
            recipient_id=mentor.id,
            recipient_type='mentor',
            recipient_name=mentor.name,
            context={
                'eventTitle': event.title,
                'eventDate': event.event_date.strftime('%Y-%m-%d') if event.event_date else '',
                'eventType': event.event_type,
                'location': event.location,
            }
        )

    return jsonify(reg.to_dict())


@events_bp.route('/<int:event_id>/feedback', methods=['POST'])
def submit_feedback(event_id):
    """提交活动反馈"""
    data = request.get_json()
    from services.evaluation_agent import analyze_sentiment

    content = data.get('content', '')
    analysis = analyze_sentiment(content)

    feedback = Feedback(
        event_id=event_id,
        from_type=data.get('fromType', 'student'),
        from_name=data.get('fromName', ''),
        rating=data.get('rating', 3),
        content=content,
        sentiment_score=analysis['score'],
        keywords=json.dumps(analysis['positive'] + analysis['negative'], ensure_ascii=False),
    )
    db.session.add(feedback)
    db.session.commit()
    return jsonify(feedback.to_dict()), 201


@events_bp.route('/<int:event_id>/feedbacks', methods=['GET'])
def list_feedbacks(event_id):
    event = Event.query.get_or_404(event_id)
    return jsonify([f.to_dict() for f in event.feedbacks])


def _generate_event_plan(data):
    """AI 生成活动方案（模板降级）"""
    event_type = data.get('eventType', '')
    title = data.get('title', '')
    audience = data.get('targetAudience', '学生')

    plans = {
        'career': f"【活动方案】{title}\n\n目标：帮助{audience}了解真实的职业世界，拓宽视野。\n议程：\n1. 开场破冰（15分钟）\n2. 导师职业分享（每人10分钟，3-4位导师）\n3. 互动问答（30分钟）\n4. 分组交流（20分钟）\n5. 总结与合影（10分钟）\n\n物料：投影仪、白板、名牌、小礼物\n注意事项：注意学生的安全问题，活动后收集反馈。",
        'psychology': f"【活动方案】{title}\n\n目标：为{audience}提供心理支持和情感关怀。\n议程：\n1. 暖场游戏（15分钟）\n2. 主题分享（20分钟）\n3. 一对一/小组深度交流（40分钟）\n4. 总结与鼓励（10分钟）\n\n注意事项：保护学生隐私，不强迫分享，准备安静的空间。",
        'study': f"【活动方案】{title}\n\n目标：帮助{audience}掌握学习方法，提升学业信心。\n议程：\n1. 学习方法分享（20分钟）\n2. 学科答疑（30分钟）\n3. 学习计划制定（20分钟）\n4. 互动游戏（10分钟）\n\n物料：文具、练习册、白板",
        'outdoor': f"【活动方案】{title}\n\n目标：通过户外活动培养{audience}的团队协作和自信心。\n议程：\n1. 集合与安全须知（10分钟）\n2. 团队建设游戏（30分钟）\n3. 探索活动（60分钟）\n4. 分享与总结（20分钟）\n\n注意事项：确认天气，准备急救包，1:5的师生比。",
    }

    return plans.get(event_type, f"【活动方案】{title}\n\n目标：为{audience}提供成长支持。\n议程：开场 → 主题分享 → 互动交流 → 总结\n物料：根据活动内容准备")
