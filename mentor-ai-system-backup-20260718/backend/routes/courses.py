"""课程相关 API"""
from flask import Blueprint, request, jsonify
from models import db, Course, Mentor
import json

courses_bp = Blueprint('courses', __name__, url_prefix='/api/courses')


@courses_bp.route('', methods=['GET'])
def list_courses():
    """列出课程（支持按分类/导师/难度筛选）"""
    category = request.args.get('category', '')
    mentor_id = request.args.get('mentorId', '')
    difficulty = request.args.get('difficulty', '')
    keyword = request.args.get('keyword', '')
    status = request.args.get('status', 'published')
    page = int(request.args.get('page', 1))
    per_page = int(request.args.get('perPage', 20))

    q = Course.query.filter_by(status=status)

    if category:
        q = q.filter(Course.category == category)
    if mentor_id:
        q = q.filter(Course.mentor_id == int(mentor_id))
    if difficulty:
        q = q.filter(Course.difficulty == difficulty)
    if keyword:
        kw = f'%{keyword}%'
        q = q.filter(Course.title.like(kw) | Course.description.like(kw))

    total = q.count()
    items = q.order_by(Course.created_at.desc()).offset((page - 1) * per_page).limit(per_page).all()

    return jsonify({
        'data': [c.to_dict() for c in items],
        'total': total,
        'page': page,
        'perPage': per_page,
    })


@courses_bp.route('/<int:course_id>', methods=['GET'])
def get_course(course_id):
    """获取课程详情（增加浏览量）"""
    course = Course.query.get_or_404(course_id)
    course.view_count = (course.view_count or 0) + 1
    db.session.commit()
    return jsonify(course.to_dict())


@courses_bp.route('/categories', methods=['GET'])
def list_categories():
    """获取课程分类列表及各分类数量"""
    cats = db.session.query(
        Course.category,
        db.func.count(Course.id).label('cnt')
    ).filter(Course.status == 'published').group_by(Course.category).all()
    categories = [{'name': c[0] or '通用', 'count': c[1]} for c in cats]
    return jsonify({'categories': categories})
