"""评估管理路由"""
from flask import Blueprint, request, jsonify
from models import db, Evaluation, Mentor
from services.evaluation_agent import run_evaluation, run_batch_evaluation
from services.level_system import add_exp, GRADE_EXP

evaluations_bp = Blueprint('evaluations', __name__, url_prefix='/api/evaluations')


@evaluations_bp.route('', methods=['GET'])
def list_evaluations():
    mentor_id = request.args.get('mentorId')
    period = request.args.get('period')
    grade = request.args.get('grade')

    query = Evaluation.query
    if mentor_id:
        query = query.filter(Evaluation.mentor_id == mentor_id)
    if period:
        query = query.filter(Evaluation.period == period)
    if grade:
        query = query.filter(Evaluation.grade == grade)

    evaluations = query.order_by(Evaluation.created_at.desc()).all()
    return jsonify([e.to_dict() for e in evaluations])


@evaluations_bp.route('/<int:eval_id>', methods=['GET'])
def get_evaluation(eval_id):
    evaluation = Evaluation.query.get_or_404(eval_id)
    return jsonify(evaluation.to_dict())


@evaluations_bp.route('/run/<int:mentor_id>', methods=['POST'])
def run_single_evaluation(mentor_id):
    """对单个导师执行评估"""
    data = request.get_json() or {}
    period = data.get('period')
    try:
        result = run_evaluation(mentor_id, period)
        _award_eval_exp(result)
        return jsonify(result.to_dict()), 201
    except ValueError as e:
        return jsonify({'error': str(e)}), 404


@evaluations_bp.route('/run-batch', methods=['POST'])
def run_batch():
    """批量评估所有导师"""
    data = request.get_json() or {}
    period = data.get('period')
    results = run_batch_evaluation(period)
    for r in results:
        _award_eval_exp(r)
    return jsonify({
        'data': [r.to_dict() for r in results],
        'total': len(results),
    })


@evaluations_bp.route('/stats', methods=['GET'])
def evaluation_stats():
    """评估统计"""
    from sqlalchemy import func

    total = Evaluation.query.count()
    grade_dist = db.session.query(
        Evaluation.grade, func.count(Evaluation.id)
    ).group_by(Evaluation.grade).all()

    avg_score = db.session.query(func.avg(Evaluation.total_score)).scalar() or 0

    return jsonify({
        'total': total,
        'avgScore': round(avg_score, 1),
        'gradeDistribution': {g: c for g, c in grade_dist},
    })


def _award_eval_exp(evaluation):
    """评估完成后按等级给导师累加经验值"""
    mentor = Mentor.query.get(evaluation.mentor_id)
    if mentor and evaluation.grade in GRADE_EXP:
        add_exp(mentor, GRADE_EXP[evaluation.grade])
        db.session.commit()
