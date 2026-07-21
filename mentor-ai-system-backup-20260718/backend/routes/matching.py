"""AI 匹配路由"""
from flask import Blueprint, request, jsonify
from datetime import datetime
from models import db, Mentor, Student, Match
from services.matching_engine import run_matching, generate_match_reason
from services.notification_agent import get_notification_agent
from services.level_system import add_exp, EXP as LS_EXP
from config import Config
import json

matching_bp = Blueprint('matching', __name__, url_prefix='/api/matching')


@matching_bp.route('/run', methods=['POST'])
def run_match():
    """执行 AI 匹配"""
    data = request.get_json() or {}
    algorithm = data.get('algorithm', 'stable')  # greedy / stable
    mentor_ids = data.get('mentorIds')  # 可选：指定导师
    student_ids = data.get('studentIds')  # 可选：指定学生

    # 获取导师列表
    mentor_query = Mentor.query.filter(Mentor.status.in_(['approved', 'active']))
    if mentor_ids:
        mentor_query = mentor_query.filter(Mentor.id.in_(mentor_ids))
    mentors = mentor_query.all()

    # 获取学生列表
    student_query = Student.query.filter(Student.status.in_(['pending', 'matched']))
    if student_ids:
        student_query = student_query.filter(Student.id.in_(student_ids))
    students = student_query.all()

    if not mentors or not students:
        return jsonify({'error': '导师或学生数据不足'}), 400

    # 执行匹配
    result = run_matching(
        [m.to_dict() for m in mentors],
        [s.to_dict() for s in students],
        algorithm=algorithm,
    )

    # 保存匹配结果到数据库
    saved_matches = []
    for assignment in result['assignments']:
        # 检查是否已存在
        existing = Match.query.filter_by(
            mentor_id=assignment['mentorId'],
            student_id=assignment['studentId'],
            status='ai_recommended'
        ).first()

        if existing:
            existing.score = assignment['score']
            existing.score_breakdown = json.dumps(assignment['scoreBreakdown'], ensure_ascii=False)
            saved_matches.append(existing)
        else:
            # 生成匹配理由
            mentor = Mentor.query.get(assignment['mentorId'])
            student = Student.query.get(assignment['studentId'])

            llm_client = None
            if Config.LLM_API_KEY:
                try:
                    from openai import OpenAI
                    llm_client = OpenAI(api_key=Config.LLM_API_KEY, base_url=Config.LLM_BASE_URL)
                except:
                    pass

            reason = generate_match_reason(
                mentor.to_dict(), student.to_dict(),
                assignment['score'], assignment['scoreBreakdown'], llm_client
            )

            match = Match(
                mentor_id=assignment['mentorId'],
                student_id=assignment['studentId'],
                score=assignment['score'],
                score_breakdown=json.dumps(assignment['scoreBreakdown'], ensure_ascii=False),
                reason=reason,
                status='ai_recommended',
            )
            db.session.add(match)
            saved_matches.append(match)

    db.session.commit()

    return jsonify({
        'assignments': [m.to_dict() for m in saved_matches],
        'recommendations': result['recommendations'],
        'stats': result['stats'],
    })


@matching_bp.route('/recommendations/<int:student_id>', methods=['GET'])
def get_recommendations(student_id):
    """获取某学生的 Top-K 推荐（面向学员空间，含导师完整信息和联系方式）"""
    top_k = request.args.get('topK', 5, type=int)

    student = Student.query.get_or_404(student_id)
    mentors = Mentor.query.filter(Mentor.status.in_(['approved', 'active'])).all()

    if not mentors:
        return jsonify({'recommendations': []})

    result = run_matching(
        [m.to_dict() for m in mentors],
        [student.to_dict()],
        algorithm='greedy',
        top_k=top_k,
    )

    # 获取该学生已有的 active 匹配 ID 集合（用于标记"已链接"）
    matched_mentor_ids = set(
        m.mentor_id for m in Match.query.filter_by(student_id=student_id, status='active').all()
    )

    # 补充导师完整信息 + 联系方式
    enriched = []
    for rec in result['recommendations'].get(student_id, []):
        mentor = Mentor.query.get(rec.get('mentorId'))
        if not mentor or mentor.status not in ('approved', 'active'):
            continue
        mentor_info = mentor.to_dict()
        enriched.append({
            'matchScore': rec.get('score'),
            'scoreBreakdown': rec.get('scoreBreakdown', {}),
            'isMatched': mentor.id in matched_mentor_ids,
            'mentor': {
                'id': mentor_info['id'],
                'name': mentor_info['name'],
                'gender': mentor_info.get('gender'),
                'phone': mentor_info.get('phone'),
                'email': mentor_info.get('email'),
                'city': mentor_info.get('city'),
                'industry': mentor_info.get('industry'),
                'company': mentor_info.get('company'),
                'position': mentor_info.get('position'),
                'yearsOfExperience': mentor_info.get('yearsOfExperience'),
                'skills': mentor_info.get('skills', []),
                'bio': mentor_info.get('bio'),
                'teachingPhilosophy': mentor_info.get('teachingPhilosophy'),
                'mentorshipDirections': mentor_info.get('mentorshipDirections', []),
                'targetAgeGroups': mentor_info.get('targetAgeGroups', []),
                'grade': mentor_info.get('grade'),
                'levelInfo': mentor_info.get('levelInfo'),
                'portrait': mentor_info.get('portrait'),
                'status': mentor_info.get('status'),
            },
        })

    return jsonify({
        'studentName': student.name,
        'recommendations': enriched,
    })


@matching_bp.route('/matches', methods=['GET'])
def list_matches():
    """获取匹配列表（导师视角时补充学员完整信息）"""
    status = request.args.get('status')
    page = request.args.get('page', 1, type=int)
    per_page = request.args.get('perPage', 20, type=int)

    query = Match.query
    student_id = request.args.get('studentId', type=int)
    mentor_id = request.args.get('mentorId', type=int)
    if student_id:
        query = query.filter(Match.student_id == student_id)
    if mentor_id:
        query = query.filter(Match.mentor_id == mentor_id)
    if status:
        # 支持逗号分隔多状态查询，如 status=active,confirmed
        if ',' in status:
            statuses = [s.strip() for s in status.split(',') if s.strip()]
            query = query.filter(Match.status.in_(statuses))
        else:
            query = query.filter(Match.status == status)

    total = query.count()
    matches = query.order_by(Match.created_at.desc()).offset((page - 1) * per_page).limit(per_page).all()

    # 导师视角：补充学员完整信息（联系方式、学校、简介等）
    result = []
    for m in matches:
        d = m.to_dict()
        if m.student:
            s = m.student
            d['student'] = {
                'id': s.id,
                'name': s.name,
                'gender': getattr(s, 'gender', None),
                'age': s.age,
                'grade': s.grade,
                'school': s.school,
                'city': s.city,
                'phone': getattr(s, 'phone', None),
                'interests': s.to_dict().get('interestedIndustries', []),
                'goals': [s.to_dict().get('needsDescription')] if s.to_dict().get('needsDescription') else [],
                'status': s.status,
                'bio': getattr(s, 'personal_statement', None),
            }
        result.append(d)

    return jsonify({
        'data': result,
        'total': total,
        'page': page,
        'perPage': per_page,
    })


@matching_bp.route('/matches/<int:match_id>/confirm', methods=['POST'])
def confirm_match(match_id):
    """确认匹配（导师接受学员申请）"""
    match = Match.query.get_or_404(match_id)
    match.status = 'active'
    match.confirmed_at = db.func.now()

    # 更新学生状态
    student = Student.query.get(match.student_id)
    if student:
        student.status = 'active'

    # 导师获得匹配经验
    mentor = Mentor.query.get(match.mentor_id)
    if mentor:
        add_exp(mentor, LS_EXP['match_built'])

    db.session.commit()

    # 发通知给双方
    agent = get_notification_agent()
    mentor = Mentor.query.get(match.mentor_id)
    agent.send_notification(
        template_type='MATCH_SUCCESS',
        recipient_id=mentor.id, recipient_type='mentor',
        recipient_name=mentor.name,
        context={
            'studentName': student.name,
            'studentInfo': f"{student.age}岁，来自{student.city}，{student.school}",
        }
    )
    # 通知学员：导师已接受你的申请
    agent.send_notification(
        template_type='MATCH_ACCEPTED',
        recipient_id=student.id, recipient_type='student',
        recipient_name=student.name,
        context={'mentorName': mentor.name, 'mentorInfo': f"{mentor.industry}行业{mentor.position}"}
    )

    return jsonify(match.to_dict())


@matching_bp.route('/matches/<int:match_id>/reject', methods=['POST'])
def reject_match(match_id):
    """拒绝匹配"""
    match = Match.query.get_or_404(match_id)
    match.status = 'rejected'
    db.session.commit()
    return jsonify(match.to_dict())


@matching_bp.route('/apply', methods=['POST'])
def apply_mentor():
    """学员主动申请与某导师建立链接

    接收 studentId + mentorId，创建一条 status=pending 的 Match 记录。
    如果已有 active 链接则返回提示；如果已有 ai_recommended/pending 记录也返回提示避免重复。
    """
    data = request.get_json() or {}
    student_id = data.get('studentId')
    mentor_id = data.get('mentorId')

    if not student_id or not mentor_id:
        return jsonify({'error': '缺少 studentId 或 mentorId'}), 400

    student = Student.query.get(student_id)
    mentor = Mentor.query.get(mentor_id)
    if not student or not mentor:
        return jsonify({'error': '学员或导师不存在'}), 404
    if mentor.status not in ('approved', 'active'):
        return jsonify({'error': '该导师当前不可申请'}), 400

    # 检查导师学员数量上限
    current_count = Match.query.filter_by(mentor_id=mentor_id, status='active').count()
    capacity = mentor.capacity or 3
    if current_count >= capacity:
        return jsonify({'error': f'该导师学员已达上限（{capacity}人），暂无法申请'}), 400

    # 检查是否已存在 active 链接
    existing_active = Match.query.filter_by(
        student_id=student_id, mentor_id=mentor_id, status='active'
    ).first()
    if existing_active:
        return jsonify({'message': '已经与该导师建立链接了', 'alreadyLinked': True}), 200

    # 检查是否已有待处理申请（避免重复申请）
    existing_pending = Match.query.filter(
        Match.student_id == student_id,
        Match.mentor_id == mentor_id,
        Match.status.in_(['pending', 'ai_recommended']),
    ).first()
    if existing_pending:
        return jsonify({'message': '已提交过申请，请等待导师确认', 'alreadyApplied': True}), 200

    # 运行匹配引擎获取分数和理由
    result = run_matching(
        [mentor.to_dict()], [student.to_dict()],
        algorithm='greedy', top_k=1,
    )
    recs = result['recommendations'].get(student_id, [])
    score = recs[0]['score'] if recs else 0
    breakdown = recs[0].get('scoreBreakdown', {}) if recs else {}

    llm_client = None
    if Config.LLM_API_KEY:
        try:
            from openai import OpenAI
            llm_client = OpenAI(api_key=Config.LLM_API_KEY, base_url=Config.LLM_BASE_URL)
        except Exception:
            pass

    reason = generate_match_reason(
        mentor.to_dict(), student.to_dict(), score, breakdown, llm_client
    )

    match = Match(
        mentor_id=mentor_id,
        student_id=student_id,
        score=score,
        score_breakdown=json.dumps(breakdown, ensure_ascii=False),
        reason=reason,
        status='pending',
    )
    db.session.add(match)
    db.session.commit()

    # 发通知给导师
    agent = get_notification_agent()
    agent.send_notification(
        template_type='NEW_APPLICATION',
        recipient_id=mentor.id, recipient_type='mentor',
        recipient_name=mentor.name,
        context={'studentName': student.name, 'studentInfo': f"{student.age}岁，来自{student.city}"},
    )

    return jsonify({
        'message': f'已向 {mentor.name} 提交申请',
        'match': match.to_dict(),
    }), 201


@matching_bp.route('/discover-students/<int:mentor_id>', methods=['GET'])
def discover_students(mentor_id):
    """导师主动发现可联系学员

    返回所有「没有已建立 active 导师链接」的学员列表，
    每位学员附带完整资料（含联系方式）和 AI 匹配得分。
    排除：已有 active 链接的学员、与当前导师已有 pending/active 记录的学员。
    """
    top_k = request.args.get('topK', 10, type=int)
    mentor = Mentor.query.get_or_404(mentor_id)

    # ===== 检查导师学员数量上限 =====
    current_count = Match.query.filter_by(mentor_id=mentor_id, status='active').count()
    capacity = mentor.capacity or 3
    if current_count >= capacity:
        return jsonify({
            'students': [],
            'total': 0,
            'capacityReached': True,
            'current': current_count,
            'capacity': capacity,
        })

    # 找出所有已有 active 链接的学员 ID
    matched_student_ids = set(
        m.student_id for m in Match.query.filter_by(status='active').all()
    )

    # 找出当前导师已有的（pending / active / rejected）记录中的学员 ID
    existing_student_ids = set(
        m.student_id for m in Match.query.filter_by(mentor_id=mentor_id).all()
    )

    # 候选学员：未被任何导师 active 匹配 + 未与当前导师有过往记录
    candidates = Student.query.filter(
        Student.id.notin_(matched_student_ids),
        Student.id.notin_(existing_student_ids),
    ).all()

    if not candidates:
        return jsonify({'students': [], 'total': 0})

    # 用匹配引擎打分排序
    result = run_matching(
        [mentor.to_dict()],
        [s.to_dict() for s in candidates],
        algorithm='greedy',
        top_k=len(candidates),
    )

    rec_map = result['recommendations'].get('all', {})
    # 尝试按学生 ID 取分
    score_map = {}
    if not rec_map:
        # greedy 可能返回 student_id 为 key
        for sid_str, recs in result['recommendations'].items():
            for r in recs:
                score_map[r.get('studentId', 0)] = r.get('score', 0)
                score_map[str(r.get('studentId', 0))] = r.get('score', 0)

    enriched = []
    for s in candidates:
        sd = s.to_dict()
        # 从匹配结果取分数
        score = score_map.get(s.id) or score_map.get(str(s.id)) or 0
        # to_dict() 已返回驼峰字段名且 JSON 已解析为列表
        enriched.append({
            'id': sd['id'],
            'name': sd['name'],
            'gender': sd.get('gender'),
            'age': sd.get('age'),
            'grade': sd.get('grade'),
            'school': sd.get('school'),
            'city': sd.get('city'),
            'phone': getattr(s, 'phone', None),
            # 自我介绍 / 个人陈述
            'bio': sd.get('personalStatement') or getattr(s, 'personal_statement', None),
            # 特长 / 兴趣方向（to_dict 已解析为 list）
            'interests': sd.get('interestedIndustries') or [],
            # 目标 / 需求描述
            'goals': [sd.get('needsDescription')] if sd.get('needsDescription') else [],
            # 额外信息
            'needsDescription': sd.get('needsDescription') or getattr(s, 'needs_description', None),
            'mentorshipDirections': sd.get('mentorshipDirections') or [],
            'status': sd.get('status'),
            'matchScore': round(score, 1),
        })

    # 按匹配分降序，取 top_k
    enriched.sort(key=lambda x: x['matchScore'], reverse=True)
    enriched = enriched[:top_k]

    return jsonify({
        'students': enriched,
        'total': len(candidates),
    })


@matching_bp.route('/auto', methods=['POST'])
def auto_link():
    """AI 自动决策：匹配导师与学员并直接建立链接（无需人工确认）

    与 /run 的区别：/run 产生 ai_recommended 待人工确认；
    本端点由 AI 直接决策，建立 active 链接并通知双方，导师获得匹配经验。
    """
    data = request.get_json() or {}
    algorithm = data.get('algorithm', 'stable')
    mentor_ids = data.get('mentorIds')
    student_ids = data.get('studentIds')

    mentor_query = Mentor.query.filter(Mentor.status.in_(['approved', 'active']))
    if mentor_ids:
        mentor_query = mentor_query.filter(Mentor.id.in_(mentor_ids))
    mentors = mentor_query.all()

    student_query = Student.query.filter(Student.status.in_(['pending', 'matched']))
    if student_ids:
        student_query = student_query.filter(Student.id.in_(student_ids))
    students = student_query.all()

    if not mentors or not students:
        return jsonify({'error': '导师或学生数据不足'}), 400

    result = run_matching(
        [m.to_dict() for m in mentors],
        [s.to_dict() for s in students],
        algorithm=algorithm,
    )

    llm_client = None
    if Config.LLM_API_KEY:
        try:
            from openai import OpenAI
            llm_client = OpenAI(api_key=Config.LLM_API_KEY, base_url=Config.LLM_BASE_URL)
        except Exception:
            pass

    saved = []
    for assignment in result['assignments']:
        # 清除该学生旧的待确认推荐，避免重复链接
        Match.query.filter_by(student_id=assignment['studentId'], status='ai_recommended').delete()
        mentor = Mentor.query.get(assignment['mentorId'])
        student = Student.query.get(assignment['studentId'])
        reason = generate_match_reason(
            mentor.to_dict(), student.to_dict(),
            assignment['score'], assignment['scoreBreakdown'], llm_client
        )
        match = Match(
            mentor_id=assignment['mentorId'],
            student_id=assignment['studentId'],
            score=assignment['score'],
            score_breakdown=json.dumps(assignment['scoreBreakdown'], ensure_ascii=False),
            reason=reason,
            status='active',
            confirmed_at=db.func.now(),
        )
        db.session.add(match)
        saved.append(match)

        # 学生状态置为已链接
        student.status = 'active'
        # 导师获得匹配经验
        add_exp(mentor, LS_EXP['match_built'])

    db.session.commit()

    # 发送通知给双方
    agent = get_notification_agent()
    for m in saved:
        mentor = Mentor.query.get(m.mentor_id)
        student = Student.query.get(m.student_id)
        agent.send_notification(
            template_type='MATCH_SUCCESS', recipient_id=mentor.id, recipient_type='mentor',
            recipient_name=mentor.name,
            context={'studentName': student.name, 'studentInfo': f"{student.age}岁，来自{student.city}"},
        )
        agent.send_notification(
            template_type='MATCH_SUCCESS_STUDENT', recipient_id=student.id, recipient_type='student',
            recipient_name=student.name,
            context={'mentorName': mentor.name, 'mentorInfo': f"{mentor.industry}行业{mentor.position}"},
        )

    return jsonify({
        'auto': True,
        'assignments': [m.to_dict() for m in saved],
        'stats': result['stats'],
        'message': f"AI 已自动为 {len(saved)} 名学生建立导师链接",
    })


@matching_bp.route('/manual-match', methods=['POST'])
def manual_match():
    """管理端人工手动匹配

    管理员手动指定一名导师与一名学员配对，直接创建 status=confirmed 的匹配记录。
    可选填匹配理由，不运行 AI 匹配引擎（由人工决策）。
    """
    data = request.get_json() or {}
    mentor_id = data.get('mentorId')
    student_id = data.get('studentId')
    reason = data.get('reason', '管理员手动匹配')

    if not mentor_id or not student_id:
        return jsonify({'error': '缺少 mentorId 或 studentId'}), 400

    mentor = Mentor.query.get(mentor_id)
    student = Student.query.get(student_id)
    if not mentor:
        return jsonify({'error': '导师不存在'}), 404
    if not student:
        return jsonify({'error': '学员不存在'}), 404
    if mentor.status not in ('approved', 'active'):
        return jsonify({'error': '该导师当前不可用（状态：' + mentor.status + '）'}), 400

    # 检查导师学员数量上限
    current_count = Match.query.filter_by(mentor_id=mentor_id, status='active').count()
    capacity = mentor.capacity or 3
    if current_count >= capacity:
        return jsonify({'error': f'该导师学员已达上限（{capacity}人），无法继续匹配'}), 400

    # 检查是否已存在 active 链接或待确认记录
    existing = Match.query.filter(
        Match.mentor_id == mentor_id,
        Match.student_id == student_id,
        Match.status.in_(['active', 'confirmed', 'ai_recommended', 'pending']),
    ).first()
    if existing:
        status_label = {
            'active': '已有活跃链接',
            'confirmed': '已确认',
            'ai_recommended': 'AI 已推荐此对',
            'pending': '有待处理申请',
        }.get(existing.status, '已有相关记录')
        return jsonify({
            'error': f'该导师与该学员{status_label}，请勿重复创建',
            'existingMatch': existing.to_dict(),
        }), 409

    # 创建 active 状态的匹配（人工确认 = 直接建立活跃导师关系，与 AI 自动链接一致）
    match = Match(
        mentor_id=mentor_id,
        student_id=student_id,
        score=data.get('score', 80),   # 人工匹配给默认高分
        score_breakdown=json.dumps({}),
        reason=reason,
        status='active',
        created_at=datetime.utcnow(),
        confirmed_at=datetime.utcnow(),
    )
    db.session.add(match)

    # 学员状态更新为 active（与自动匹配一致）
    student.status = 'active'

    db.session.commit()

    # 发送通知
    try:
        agent = get_notification_agent()
        agent.send_notification(
            template_type='MATCH_SUCCESS', recipient_id=mentor.id, recipient_type='mentor',
            recipient_name=mentor.name,
            context={'studentName': student.name, 'studentInfo': f"{student.age}岁，来自{student.city}"},
        )
        agent.send_notification(
            template_type='MATCH_SUCCESS_STUDENT', recipient_id=student.id, recipient_type='student',
            recipient_name=student.name,
            context={'mentorName': mentor.name, 'mentorInfo': f"{mentor.industry}行业{mentor.position}"},
        )
    except Exception as e:
        print(f'[manual_match] 通知发送失败: {e}')

    return jsonify({
        'match': match.to_dict(),
        'message': f'已成功为 {mentor.name} 和 {student.name} 建立匹配关系',
    }), 201
