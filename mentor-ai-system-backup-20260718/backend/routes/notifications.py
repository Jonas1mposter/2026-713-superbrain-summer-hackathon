"""通知管理路由"""
from flask import Blueprint, request, jsonify
from models import db, Notification, Mentor, Student
from services.notification_agent import get_notification_agent
import json

notifications_bp = Blueprint('notifications', __name__, url_prefix='/api/notifications')


@notifications_bp.route('', methods=['GET'])
def list_notifications():
    page = request.args.get('page', 1, type=int)
    per_page = request.args.get('perPage', 20, type=int)
    template_type = request.args.get('type')
    recipient_type = request.args.get('recipientType')

    query = Notification.query
    if template_type:
        query = query.filter(Notification.template_type == template_type)
    if recipient_type:
        query = query.filter(Notification.recipient_type == recipient_type)

    total = query.count()
    notifications = query.order_by(Notification.created_at.desc()).offset((page - 1) * per_page).limit(per_page).all()

    return jsonify({
        'data': [n.to_dict() for n in notifications],
        'total': total,
        'page': page,
        'perPage': per_page,
    })


@notifications_bp.route('/send', methods=['POST'])
def send_notification():
    """手动发送通知"""
    data = request.get_json()
    template_type = data.get('templateType')
    recipient_id = data.get('recipientId')
    recipient_type = data.get('recipientType', 'mentor')
    context = data.get('context', {})

    # 获取接收者名称
    recipient_name = ''
    if recipient_type == 'mentor':
        mentor = Mentor.query.get(recipient_id)
        recipient_name = mentor.name if mentor else '未知'
    elif recipient_type == 'student':
        student = Student.query.get(recipient_id)
        recipient_name = student.name if student else '未知'

    agent = get_notification_agent()
    notification = agent.send_notification(
        template_type=template_type,
        recipient_id=recipient_id,
        recipient_type=recipient_type,
        recipient_name=recipient_name,
        context=context,
    )

    return jsonify(notification.to_dict()), 201


@notifications_bp.route('/templates', methods=['GET'])
def list_templates():
    """获取所有通知模板类型"""
    return jsonify([
        {'id': 'WELCOME', 'name': '新导师欢迎', 'auto': True},
        {'id': 'MATCH_SUCCESS', 'name': '匹配成功通知', 'auto': True},
        {'id': 'FIRST_CONTACT', 'name': '首次沟通提醒', 'auto': True},
        {'id': 'EVENT_INVITE', 'name': '活动邀请', 'auto': True},
        {'id': 'EVENT_REMINDER', 'name': '活动提醒', 'auto': True},
        {'id': 'EVENT_FOLLOWUP', 'name': '活动后反馈', 'auto': True},
        {'id': 'EVALUATION', 'name': '季度评估报告', 'auto': True},
        {'id': 'GRADE_CHANGE', 'name': '等级变更通知', 'auto': True},
        {'id': 'INACTIVE_WARN', 'name': '不活跃提醒', 'auto': True},
        {'id': 'BIRTHDAY', 'name': '生日祝福', 'auto': True},
        {'id': 'FESTIVAL', 'name': '节日问候', 'auto': True},
        {'id': 'YEARLY_THANKS', 'name': '年度感谢信', 'auto': False},
        {'id': 'RECRUITMENT', 'name': '招募通知', 'auto': True},
        {'id': 'INFO_UPDATE', 'name': '信息更新提醒', 'auto': True},
        {'id': 'EMERGENCY', 'name': '紧急通知', 'auto': False},
    ])
