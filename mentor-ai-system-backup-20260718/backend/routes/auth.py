"""用户认证路由 — 登录 / 当前用户 / 退出"""
import uuid
import datetime

from flask import Blueprint, request, jsonify
from models import db, User, Mentor, Student

auth_bp = Blueprint('auth', __name__, url_prefix='/api/auth')


def _generate_token():
    return uuid.uuid4().hex + uuid.uuid4().hex  # 64 位令牌


def _get_token_from_header():
    auth_header = request.headers.get('Authorization', '')
    if auth_header.startswith('Bearer '):
        return auth_header[7:].strip()
    return request.headers.get('X-Auth-Token')


@auth_bp.route('/login', methods=['POST'])
def login():
    """登录：用户名 + 密码，返回令牌（自动识别角色，不强制要求 role 参数）"""
    data = request.get_json() or {}
    username = (data.get('username') or '').strip()
    password = data.get('password') or ''
    role = data.get('role')  # 可选，不传则自动识别

    if not username or not password:
        return jsonify({'error': '请输入用户名和密码'}), 400

    # 先按用户名查找用户（不限定 role）
    user = User.query.filter_by(username=username).first()
    if not user or not user.check_password(password):
        return jsonify({'error': '用户名或密码错误'}), 401

    # 如果前端传了 role 但与实际不符，返回友好提示
    if role and user.role != role:
        role_label = '导师' if user.role == 'mentor' else '学员'
        return jsonify({
            'error': f'该账号是{role_label}身份，请切换到{role_label}登录',
            'correctRole': user.role,
        }), 403

    token = _generate_token()
    user.auth_token = token
    user.token_expires = datetime.datetime.utcnow() + datetime.timedelta(days=30)
    user.last_login = datetime.datetime.utcnow()
    db.session.commit()

    return jsonify({
        'token': token,
        'user': user.to_dict(),
        'role': user.role,
    })


@auth_bp.route('/me', methods=['GET'])
def me():
    """根据令牌返回当前用户及其关联档案"""
    token = _get_token_from_header()
    if not token:
        return jsonify({'error': '未登录'}), 401

    user = User.query.filter_by(auth_token=token).first()
    if not user or (user.token_expires and user.token_expires < datetime.datetime.utcnow()):
        return jsonify({'error': '登录已过期，请重新登录'}), 401

    profile = None
    if user.role == 'mentor' and user.ref_id:
        mentor = Mentor.query.get(user.ref_id)
        profile = mentor.to_dict() if mentor else None
    elif user.role == 'student' and user.ref_id:
        student = Student.query.get(user.ref_id)
        profile = student.to_dict() if student else None

    return jsonify({
        'user': user.to_dict(),
        'role': user.role,
        'profile': profile,
    })


@auth_bp.route('/logout', methods=['POST'])
def logout():
    """退出登录：清除令牌"""
    token = _get_token_from_header()
    if token:
        user = User.query.filter_by(auth_token=token).first()
        if user:
            user.auth_token = None
            user.token_expires = None
            db.session.commit()
    return jsonify({'message': '已退出登录'})
