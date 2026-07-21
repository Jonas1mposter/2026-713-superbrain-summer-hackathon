"""学生管理路由"""
from flask import Blueprint, request, jsonify
from models import db, Student, User, Event, Registration
import json

students_bp = Blueprint('students', __name__, url_prefix='/api/students')


@students_bp.route('', methods=['GET'])
def list_students():
    page = request.args.get('page', 1, type=int)
    per_page = request.args.get('perPage', 20, type=int)
    status = request.args.get('status')
    keyword = request.args.get('keyword')

    query = Student.query
    if status:
        query = query.filter(Student.status == status)
    if keyword:
        query = query.filter(Student.name.contains(keyword))

    total = query.count()
    students = query.order_by(Student.created_at.desc()).offset((page - 1) * per_page).limit(per_page).all()

    return jsonify({
        'data': [s.to_dict() for s in students],
        'total': total,
        'page': page,
        'perPage': per_page,
    })


@students_bp.route('/<int:student_id>', methods=['GET'])
def get_student(student_id):
    student = Student.query.get_or_404(student_id)
    return jsonify(student.to_dict())


@students_bp.route('', methods=['POST'])
def create_student():
    data = request.get_json()

    # 账户名校验（学员账户 role='student'）
    username = (data.get('username') or '').strip()
    password = data.get('password') or ''
    if username:
        if User.query.filter_by(username=username).first():
            return jsonify({'error': '该用户名已被占用'}), 409
        if not password:
            return jsonify({'error': '请设置登录密码'}), 400

    student = Student(
        name=data.get('name'),
        gender=data.get('gender'),
        age=data.get('age'),
        grade=data.get('grade'),
        city=data.get('city'),
        school=data.get('school'),
        phone=data.get('phone'),
        personal_statement=data.get('personalStatement'),
        needs_description=data.get('needsDescription'),
        interested_industries=json.dumps(data.get('interestedIndustries', []), ensure_ascii=False),
        mentorship_directions=json.dumps(data.get('mentorshipDirections', []), ensure_ascii=False),
        availability=json.dumps(data.get('availability', {}), ensure_ascii=False),
        status='pending',
    )
    db.session.add(student)
    db.session.commit()

    # 创建登录账户（注册即开户）
    if username and password:
        user = User(username=username, role='student', ref_id=student.id)
        user.set_password(password)
        db.session.add(user)
        db.session.commit()

    return jsonify(student.to_dict()), 201


@students_bp.route('/<int:student_id>', methods=['PUT'])
def update_student(student_id):
    student = Student.query.get_or_404(student_id)
    data = request.get_json()

    for field in ['name', 'gender', 'age', 'grade', 'city', 'school', 'phone',
                  'personal_statement', 'needs_description', 'status']:
        if field in data:
            setattr(student, field, data[field])
    if 'interestedIndustries' in data:
        student.interested_industries = json.dumps(data['interestedIndustries'], ensure_ascii=False)
    if 'mentorshipDirections' in data:
        student.mentorship_directions = json.dumps(data['mentorshipDirections'], ensure_ascii=False)
    if 'availability' in data:
        student.availability = json.dumps(data['availability'], ensure_ascii=False)

    db.session.commit()
    return jsonify(student.to_dict())


@students_bp.route('/<int:student_id>', methods=['DELETE'])
def delete_student(student_id):
    student = Student.query.get_or_404(student_id)
    db.session.delete(student)
    db.session.commit()
    return jsonify({'message': '已删除'})


@students_bp.route('/<int:student_id>/activities', methods=['GET'])
def student_activities(student_id):
    """获取某学员报名的活动（含报名状态）"""
    Student.query.get_or_404(student_id)
    regs = Registration.query.filter_by(student_id=student_id).all()
    result = []
    for r in regs:
        event = Event.query.get(r.event_id)
        if event:
            d = event.to_dict()
            d['registrationStatus'] = r.status
            d['registrationId'] = r.id
            result.append(d)
    return jsonify(result)
