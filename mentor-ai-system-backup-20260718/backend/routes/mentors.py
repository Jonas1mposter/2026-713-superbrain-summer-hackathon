"""导师管理路由"""
from flask import Blueprint, request, jsonify
from models import db, Mentor, User, Event, Registration, Match, Evaluation
from services.notification_agent import get_notification_agent
from services.level_system import add_exp, EXP, get_info_by_exp
from services.medal_system import get_mentor_medals
import json

mentors_bp = Blueprint('mentors', __name__, url_prefix='/api/mentors')


@mentors_bp.route('', methods=['GET'])
def list_mentors():
    """获取导师列表"""
    page = request.args.get('page', 1, type=int)
    per_page = request.args.get('perPage', 20, type=int)
    status = request.args.get('status')
    industry = request.args.get('industry')
    city = request.args.get('city')
    grade = request.args.get('grade')
    keyword = request.args.get('keyword')

    query = Mentor.query
    if status:
        query = query.filter(Mentor.status == status)
    if industry:
        query = query.filter(Mentor.industry == industry)
    if city:
        query = query.filter(Mentor.city == city)
    if grade:
        query = query.filter(Mentor.grade == grade)
    if keyword:
        query = query.filter(Mentor.name.contains(keyword))

    total = query.count()
    mentors = query.order_by(Mentor.created_at.desc()).offset((page - 1) * per_page).limit(per_page).all()

    return jsonify({
        'data': [m.to_dict() for m in mentors],
        'total': total,
        'page': page,
        'perPage': per_page,
    })


@mentors_bp.route('/<int:mentor_id>', methods=['GET'])
def get_mentor(mentor_id):
    """获取导师详情"""
    mentor = Mentor.query.get_or_404(mentor_id)
    return jsonify(mentor.to_dict())


@mentors_bp.route('', methods=['POST'])
def create_mentor():
    """创建导师（注册）并自动开户

    提交前检查该手机号/邮箱是否已注册过：
    - 若已存在：更新已有记录（状态重置为 pending 重新走审核），返回 isNew=false
    - 若不存在：全新创建，返回 isNew=true
    """
    data = request.get_json()

    # ====== 前置校验 ======
    phone = (data.get('phone') or '').strip()
    email = (data.get('email') or '').strip()
    name = (data.get('name') or '').strip()
    username = (data.get('username') or '').strip()
    password = data.get('password') or ''

    # 必填字段
    required_fields = {
        '姓名': name,
        '手机号': phone,
        '邮箱': email,
        '行业': data.get('industry'),
        '公司名称': data.get('company'),
        '职位': data.get('position'),
        '个人介绍': data.get('bio'),
        '教学理念': data.get('teachingPhilosophy'),
    }
    for label, val in required_fields.items():
        if not val:
            return jsonify({'error': f'请填写必填项：{label}'}), 400

    # 工作年限必须 > 0
    yoe = data.get('yearsOfExperience', 0)
    try: yoe = int(yoe)
    except: yoe = 0
    if yoe <= 0:
        return jsonify({'error': '工作年限必须为正整数'}), 400

    # 可服务年龄段至少选一个
    target_ages = data.get('targetAgeGroups', [])
    if not target_ages or (isinstance(target_ages, list) and len(target_ages) == 0):
        return jsonify({'error': '请至少选择一个可服务的学生年龄段'}), 400

    # 辅导方向至少选一个
    directions = data.get('mentorshipDirections', [])
    if not directions or (isinstance(directions, list) and len(directions) == 0):
        return jsonify({'error': '请至少选择一个擅长的辅导方向'}), 400

    # 手机号：11位纯数字（1开头）
    import re as _re
    if not _re.match(r'^1\d{10}$', phone):
        return jsonify({'error': '手机号必须为11位有效数字（以1开头）'}), 400

    # 邮箱格式校验
    if not _re.match(r'^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$', email.strip().lower()):
        return jsonify({'error': '请输入有效的邮箱地址（格式：xxx@xxx.com）'}), 400

    # 侮辱性词汇检测
    BAD_WORDS = [
        '傻逼','傻b','sb','SB','煞笔','傻比','草泥马','cnm','尼玛','nmb',
        '妈卖批','狗日的','废物','垃圾人','畜生','贱货','婊子','妓女',
        '去死','杀你全家','操你','干你','滚蛋','脑残','弱智',
        'fuck','shit','asshole','bastard','bitch','damn','idiot','moron',
    ]
    def _has_bad_word(text):
        t = (text or '').lower()
        return any(w.lower() in t for w in BAD_WORDS)

    if _has_bad_word(name):
        return jsonify({'error': '姓名包含不当内容，请使用真实合法的姓名'}), 400
    if _has_bad_word(username):
        return jsonify({'error': '用户名包含不当内容，请使用合适的用户名'}), 400

    if len(password) < 4:
        return jsonify({'error': '密码长度不能少于4位'}), 400

    # ====== 查重逻辑 ======

    # 查重：同一手机号或邮箱是否已有导师记录
    existing = None
    if phone:
        existing = Mentor.query.filter_by(phone=phone).first()
    if not existing and email:
        existing = Mentor.query.filter_by(email=email).first()

    is_new = existing is None

    # 账户名校验（导师账户 role='mentor'）
    username = (data.get('username') or '').strip()
    password = data.get('password') or ''
    if username:
        if User.query.filter_by(username=username).first():
            return jsonify({'error': '该用户名已被占用'}), 409
        if not password:
            return jsonify({'error': '请设置登录密码'}), 400

    if not is_new:
        # 已注册过 —— 更新信息，重新提交审核
        mentor = existing
        for field in ['name', 'gender', 'city', 'industry', 'company', 'position',
                      'years_of_experience', 'bio', 'teaching_philosophy', 'capacity']:
            val = data.get(field)
            if val is not None:
                setattr(mentor, field, val)
        if 'skills' in data:
            mentor.skills = json.dumps(data['skills'], ensure_ascii=False)
        if 'targetAgeGroups' in data:
            mentor.target_age_groups = json.dumps(data['targetAgeGroups'], ensure_ascii=False)
        if 'mentorshipDirections' in data:
            mentor.mentorship_directions = json.dumps(data['mentorshipDirections'], ensure_ascii=False)
        if 'availability' in data:
            mentor.availability = json.dumps(data['availability'], ensure_ascii=False)
        # 重置为 pending，重新审核
        old_status = mentor.status
        mentor.status = 'pending'
    else:
        # 全新注册
        mentor = Mentor(
            name=data.get('name'),
            gender=data.get('gender'),
            phone=phone,
            email=email,
            city=data.get('city'),
            industry=data.get('industry'),
            company=data.get('company'),
            position=data.get('position'),
            years_of_experience=data.get('yearsOfExperience', 0),
            skills=json.dumps(data.get('skills', []), ensure_ascii=False),
            bio=data.get('bio'),
            target_age_groups=json.dumps(data.get('targetAgeGroups', []), ensure_ascii=False),
            mentorship_directions=json.dumps(data.get('mentorshipDirections', []), ensure_ascii=False),
            availability=json.dumps(data.get('availability', {}), ensure_ascii=False),
            teaching_philosophy=data.get('teachingPhilosophy'),
            capacity=data.get('capacity', 3),
            status='pending',
        )
        db.session.add(mentor)

    # AI 初筛
    screening_score, screening_notes = _ai_screening(data)
    mentor.ai_screening_score = screening_score
    mentor.ai_screening_notes = screening_notes

    # AI 生成画像
    portrait_summary, portrait_tags = _generate_portrait(data)
    mentor.portrait_summary = portrait_summary
    mentor.portrait_tags = json.dumps(portrait_tags, ensure_ascii=False)

    db.session.commit()

    # 创建登录账户（注册即开户）—— 仅新注册时建账户；若已有用户则跳过
    if username and password:
        existing_user = User.query.filter_by(ref_id=mentor.id, role='mentor').first()
        if not existing_user:
            user = User(username=username, role='mentor', ref_id=mentor.id)
            user.set_password(password)
            db.session.add(user)
            db.session.commit()

    # 发送通知
    agent = get_notification_agent()
    if is_new:
        agent.send_notification(
            template_type='WELCOME',
            recipient_id=mentor.id,
            recipient_type='mentor',
            recipient_name=mentor.name,
            context={'industry': mentor.industry, 'city': mentor.city}
        )
    else:
        agent.send_notification(
            template_type='RE_APPLY',
            recipient_id=mentor.id,
            recipient_type='mentor',
            recipient_name=mentor.name,
            context={'oldStatus': old_status}
        )

    result = mentor.to_dict()
    result['isNew'] = is_new

    status_code = 201 if is_new else 200
    return jsonify(result), status_code


@mentors_bp.route('/<int:mentor_id>', methods=['PUT'])
def update_mentor(mentor_id):
    """更新导师信息"""
    mentor = Mentor.query.get_or_404(mentor_id)
    data = request.get_json()

    for field in ['name', 'gender', 'phone', 'email', 'city', 'industry', 'company',
                  'position', 'years_of_experience', 'bio', 'teaching_philosophy', 'capacity']:
        if field in data:
            setattr(mentor, field, data[field])

    if 'skills' in data:
        mentor.skills = json.dumps(data['skills'], ensure_ascii=False)
    if 'targetAgeGroups' in data:
        mentor.target_age_groups = json.dumps(data['targetAgeGroups'], ensure_ascii=False)
    if 'mentorshipDirections' in data:
        mentor.mentorship_directions = json.dumps(data['mentorshipDirections'], ensure_ascii=False)
    if 'availability' in data:
        mentor.availability = json.dumps(data['availability'], ensure_ascii=False)

    db.session.commit()
    return jsonify(mentor.to_dict())


@mentors_bp.route('/<int:mentor_id>/approve', methods=['POST'])
def approve_mentor(mentor_id):
    """审核通过导师"""
    mentor = Mentor.query.get_or_404(mentor_id)
    mentor.status = 'approved'
    add_exp(mentor, EXP['register_approved'])  # 审核通过累加经验并定级
    db.session.commit()

    # 发送录用通知
    agent = get_notification_agent()
    agent.send_notification(
        template_type='WELCOME',
        recipient_id=mentor.id,
        recipient_type='mentor',
        recipient_name=mentor.name,
        context={'industry': mentor.industry, 'city': mentor.city}
    )

    return jsonify(mentor.to_dict())


@mentors_bp.route('/<int:mentor_id>/reject', methods=['POST'])
def reject_mentor(mentor_id):
    """拒绝导师"""
    mentor = Mentor.query.get_or_404(mentor_id)
    mentor.status = 'rejected'
    db.session.commit()
    return jsonify(mentor.to_dict())


@mentors_bp.route('/<int:mentor_id>', methods=['DELETE'])
def delete_mentor(mentor_id):
    """删除导师（软删除：标记状态为 deleted，清除登录令牌，解除匹配关系）

    - 导师记录保留（审计用），status 设为 'deleted'
    - 关联 User 账号的 auth_token 清除（强制下线）
    - 关联 Match 记录状态设为 'ended'
    """
    from models import User, Match, Message
    mentor = Mentor.query.get_or_404(mentor_id)

    # 标记为已删除
    mentor.status = 'deleted'

    # 清除登录令牌（强制下线）
    user = User.query.filter_by(ref_id=mentor_id, role='mentor').first()
    if user:
        user.auth_token = None
        user.token_expires = None

    # 解除所有匹配关系
    matches = Match.query.filter_by(mentor_id=mentor_id).filter(
        Match.status.in_(['active', 'confirmed', 'pending', 'ai_recommended'])
    ).all()
    for m in matches:
        m.status = 'ended'

    db.session.commit()
    return jsonify({'message': f'已删除导师 {mentor.name}', 'mentor': mentor.to_dict()})


@mentors_bp.route('/<int:mentor_id>/evaluation', methods=['GET'])
def get_mentor_evaluations(mentor_id):
    """获取导师的评估历史"""
    from models import Evaluation
    evaluations = Evaluation.query.filter_by(mentor_id=mentor_id).order_by(Evaluation.created_at.desc()).all()
    return jsonify([e.to_dict() for e in evaluations])


def _ai_screening(data: dict):
    """AI 初筛（规则降级版）"""
    score = 50  # 基础分
    notes = []

    # 信息完整度
    required_fields = ['name', 'phone', 'email', 'industry', 'bio', 'mentorshipDirections']
    filled = sum(1 for f in required_fields if data.get(f))
    completeness = filled / len(required_fields)
    score += completeness * 20
    if completeness < 0.6:
        notes.append("信息填写不够完整")

    # 行业匹配度（有行业且填写了辅导方向）
    if data.get('industry') and data.get('mentorshipDirections'):
        score += 10
        notes.append("行业背景明确，辅导方向清晰")
    else:
        notes.append("建议补充行业和辅导方向信息")

    # 服务意愿（有空余时间）
    availability = data.get('availability', {})
    if availability and any(availability.values()):
        score += 10
        notes.append("有空余时间，服务意愿良好")
    else:
        score -= 10
        notes.append("未填写可用时间，需要确认")

    # 工作经验
    years = data.get('yearsOfExperience', 0)
    if years >= 10:
        score += 10
        notes.append("工作经验丰富，能给学生提供高质量指导")
    elif years >= 5:
        score += 5

    score = max(0, min(100, score))
    return score, "；".join(notes) if notes else "初筛通过"


def _generate_portrait(data: dict):
    """AI 生成导师画像（规则降级版）"""
    tags = []
    industry = data.get('industry', '')
    position = data.get('position', '')
    years = data.get('yearsOfExperience', 0)
    directions = data.get('mentorshipDirections', [])

    # 生成标签
    if industry:
        tags.append(f"{industry}行业")
    if years >= 10:
        tags.append("资深从业者")
    elif years >= 5:
        tags.append("经验丰富")
    if 'career' in directions or '职业启蒙' in directions:
        tags.append("职业导师")
    if 'psychology' in directions or '心理支持' in directions:
        tags.append("心理关怀")
    if 'study' in directions or '学业指导' in directions:
        tags.append("学业辅导")
    if data.get('city'):
        tags.append(f"{data['city']}导师")

    # 生成摘要
    summary_parts = []
    if industry and position:
        summary_parts.append(f"来自{industry}行业的{position}")
    if years:
        summary_parts.append(f"拥有{years}年工作经验")
    if directions:
        summary_parts.append(f"擅长{'、'.join(directions)}")
    if data.get('bio'):
        summary_parts.append(data['bio'][:50])

    summary = "，".join(summary_parts) + "。" if summary_parts else "一位热心的志愿导师。"

    return summary, tags


@mentors_bp.route('/<int:mentor_id>/activities', methods=['GET'])
def mentor_activities(mentor_id):
    """获取某导师报名的活动（含报名状态）"""
    Mentor.query.get_or_404(mentor_id)
    regs = Registration.query.filter_by(mentor_id=mentor_id).all()
    result = []
    for r in regs:
        event = Event.query.get(r.event_id)
        if event:
            d = event.to_dict()
            d['registrationStatus'] = r.status
            d['registrationId'] = r.id
            result.append(d)
    return jsonify(result)


@mentors_bp.route('/<int:mentor_id>/medals', methods=['GET'])
def mentor_medals(mentor_id):
    """获取导师的勋章（等级勋章 + 成就勋章）"""
    mentor = Mentor.query.get_or_404(mentor_id)
    level_info = get_info_by_exp(mentor.experience_points or 0)
    level = level_info['level']

    matches = Match.query.filter_by(mentor_id=mentor_id).all()
    total_matches = len(matches)
    completed_matches = sum(1 for m in matches if m.status == 'completed')

    evals = Evaluation.query.filter_by(mentor_id=mentor_id).all()
    grades = [e.grade for e in evals if e.grade]
    has_SA = any(g in ('S', 'A') for g in grades)
    has_S = 'S' in grades

    activity_count = Registration.query.filter_by(mentor_id=mentor_id).count()

    ctx = {
        'level': level,
        'approved': mentor.status == 'approved',
        'total_matches': total_matches,
        'completed_matches': completed_matches,
        'has_SA': has_SA,
        'has_S': has_S,
        'activity_count': activity_count,
    }
    medals = get_mentor_medals(mentor, ctx)
    summary = {
        'earnedCount': sum(1 for m in medals if m['earned']),
        'totalCount': len(medals),
        'level': level,
        'levelName': level_info['name'],
        'nextLevelName': level_info['nextLevelName'],
        'toNext': level_info['toNext'],
    }
    return jsonify({'medals': medals, 'summary': summary})
