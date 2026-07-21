"""
AI 匹配引擎 — 核心模块
移植自 GMS-AI-Matching，改造为中文公益导师匹配场景
纯 Python 实现，无需 pandas 依赖
"""
import json
from datetime import datetime
from typing import List, Dict, Tuple

from semantic_scorer import SemanticScorer
from matching_algos import greedy_assign_with_capacity, gale_shapley_with_capacity

# 评分权重配置
DEFAULT_WEIGHTS = {
    "mentorship_direction": 30,      # 辅导方向匹配 → 语义相似度
    "industry_match": 25,            # 行业匹配 → 语义+规则
    "student_needs": 25,             # 学生需求匹配 → 语义相似度
    "availability_overlap": 20,      # 可用时间重叠 → 时间槽交集
    "city_proximity": 10,            # 城市接近度
    "experience_level": 10,          # 导师经验等级
    "personality_match": 15,         # 性格兼容度
    "language_match": 5,             # 语言匹配
}


def calculate_availability_overlap(mentor_avail: dict, student_avail: dict) -> float:
    """计算可用时间重叠度，返回 0~1"""
    if not mentor_avail or not student_avail:
        return 0.0

    total_slots = 0
    overlap_slots = 0
    days = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
    periods = ['morning', 'afternoon', 'evening', 'night']

    for day in days:
        m_day = mentor_avail.get(day, {})
        s_day = student_avail.get(day, {})
        for period in periods:
            total_slots += 1
            if m_day.get(period) and s_day.get(period):
                overlap_slots += 1

    return overlap_slots / total_slots if total_slots > 0 else 0.0


def compute_score(mentor_dict: dict, student_dict: dict, scorer: SemanticScorer,
                  weights: dict = None) -> Tuple[float, Dict[str, float]]:
    """
    核心评分函数 — 计算导师-学生匹配得分
    返回: (总得分0-100, 各维度得分明细)
    """
    if weights is None:
        weights = DEFAULT_WEIGHTS

    scores = {}

    # 1. 辅导方向匹配（语义）
    mentor_directions = mentor_dict.get('mentorshipDirections', [])
    student_directions = student_dict.get('mentorshipDirections', [])
    if mentor_directions and student_directions:
        scores['mentorship_direction'] = scorer.compute_similarity(
            " ".join(student_directions),
            " ".join(mentor_directions) + " " + (mentor_dict.get('bio') or '')
        ) * weights['mentorship_direction']
    else:
        scores['mentorship_direction'] = 0

    # 2. 行业匹配（语义+规则）
    student_industries = student_dict.get('interestedIndustries', [])
    if student_industries:
        scores['industry_match'] = scorer.compute_similarity(
            " ".join(student_industries),
            f"{mentor_dict.get('industry', '')} {mentor_dict.get('position', '')}"
        ) * weights['industry_match']
    else:
        scores['industry_match'] = 0.5 * weights['industry_match']

    # 3. 学生需求匹配（核心语义）
    student_needs = student_dict.get('needsDescription') or student_dict.get('personalStatement') or ''
    mentor_profile = f"{mentor_dict.get('bio', '')} {mentor_dict.get('teachingPhilosophy', '')}"
    if student_needs and mentor_profile:
        scores['student_needs'] = scorer.compute_similarity(
            student_needs, mentor_profile
        ) * weights['student_needs']
    else:
        scores['student_needs'] = 0

    # 4. 时间可用性重叠
    scores['availability_overlap'] = calculate_availability_overlap(
        mentor_dict.get('availability', {}),
        student_dict.get('availability', {})
    ) * weights['availability_overlap']

    # 5. 城市接近度
    mentor_city = mentor_dict.get('city', '')
    student_city = student_dict.get('city', '')
    if mentor_city and student_city:
        scores['city_proximity'] = (1.0 if mentor_city == student_city else 0.5) * weights['city_proximity']
    else:
        scores['city_proximity'] = 0.5 * weights['city_proximity']

    # 6. 导师经验等级
    years = mentor_dict.get('yearsOfExperience', 0)
    if years >= 10:
        scores['experience_level'] = 1.0 * weights['experience_level']
    elif years >= 5:
        scores['experience_level'] = 0.7 * weights['experience_level']
    elif years >= 3:
        scores['experience_level'] = 0.5 * weights['experience_level']
    else:
        scores['experience_level'] = 0.3 * weights['experience_level']

    # 7. 性格兼容度（基于辅导方向的互补性）
    portrait = mentor_dict.get('portrait', {})
    mentor_tags = portrait.get('tags', []) if isinstance(portrait, dict) else []
    if mentor_tags:
        scores['personality_match'] = scorer.compute_similarity(
            student_needs or " ".join(student_directions),
            " ".join(mentor_tags)
        ) * weights['personality_match']
    else:
        scores['personality_match'] = 0.5 * weights['personality_match']

    # 8. 语言匹配（默认给满分，实际场景可扩展）
    scores['language_match'] = 1.0 * weights['language_match']

    total = sum(scores.values())
    # 归一化到 0-100
    max_possible = sum(weights.values())
    normalized_score = (total / max_possible * 100) if max_possible > 0 else 0

    return normalized_score, scores


def run_matching(mentors: list, students: list, algorithm: str = 'stable',
                 top_k: int = 5) -> dict:
    """
    执行完整匹配流程
    mentors: 导师字典列表
    students: 学生字典列表
    algorithm: 'greedy' 或 'stable'
    top_k: 每个学生保留的前 K 个推荐
    返回: {assignments, recommendations, stats}
    """
    # 初始化评分器
    from config import Config
    mode = 'embed' if Config.USE_SEMANTIC else 'keyword'
    scorer = SemanticScorer(mode=mode, model_name=Config.SEMANTIC_MODEL)

    # 构建全量评分列表
    all_scores = []
    for student in students:
        for mentor in mentors:
            # 硬约束过滤
            if not _passes_hard_constraints(mentor, student):
                continue

            score, breakdown = compute_score(mentor, student, scorer)
            all_scores.append({
                'mentor_id': mentor['id'],
                'mentor_name': mentor['name'],
                'student_id': student['id'],
                'student_name': student['name'],
                'score': score,
                'breakdown': breakdown,
            })

    if not all_scores:
        return {'assignments': [], 'recommendations': {}, 'stats': {'total': len(students), 'matched': 0, 'unmatched': len(students), 'avgScore': 0}}

    # 每个学生的 Top-K 推荐
    recommendations = {}
    for student in students:
        student_scores = [s for s in all_scores if s['student_id'] == student['id']]
        student_scores.sort(key=lambda x: x['score'], reverse=True)
        top_k_list = []
        for item in student_scores[:top_k]:
            top_k_list.append({
                'mentorId': item['mentor_id'],
                'mentorName': item['mentor_name'],
                'studentId': item['student_id'],
                'studentName': item['student_name'],
                'score': round(item['score'], 1),
                'scoreBreakdown': {k: round(v, 1) for k, v in item['breakdown'].items()},
            })
        recommendations[student['id']] = top_k_list

    # 构建导师容量字典
    mentors_capacity = {}
    for m in mentors:
        mentors_capacity[m['name']] = m.get('capacity', 3)

    # 执行匹配算法
    if algorithm == 'greedy':
        assigned = greedy_assign_with_capacity(all_scores, mentors_capacity)
    else:
        assigned = gale_shapley_with_capacity(all_scores, mentors_capacity)

    # 格式化分配结果
    assignments = []
    for item in assigned:
        assignments.append({
            'mentorId': item['mentor_id'],
            'mentorName': item['mentor_name'],
            'studentId': item['student_id'],
            'studentName': item['student_name'],
            'score': round(item['score'], 1),
            'scoreBreakdown': {k: round(v, 1) for k, v in item['breakdown'].items()},
        })

    avg_score = round(sum(a['score'] for a in assignments) / len(assignments), 1) if assignments else 0

    return {
        'assignments': assignments,
        'recommendations': recommendations,
        'stats': {
            'total': len(students),
            'matched': len(assignments),
            'unmatched': len(students) - len(assignments),
            'avgScore': avg_score,
        }
    }


def _passes_hard_constraints(mentor: dict, student: dict) -> bool:
    """硬约束过滤"""
    # 导师状态必须是已审核通过的
    if mentor.get('status') not in ('approved', 'active'):
        return False
    return True


def generate_match_reason(mentor: dict, student: dict, score: float,
                           breakdown: dict, llm_client=None) -> str:
    """用 LLM 生成匹配理由（降级为模板生成）"""
    if llm_client:
        try:
            prompt = f"""你是一个公益组织的导师匹配助手。以下是一对学生和导师的匹配结果：

学生信息：{student.get('name', '')}，{student.get('age', '')}岁，来自{student.get('city', '')}，需求：{student.get('needsDescription', '')}
导师信息：{mentor.get('name', '')}，{mentor.get('industry', '')}行业{mentor.get('position', '')}，擅长{', '.join(mentor.get('mentorshipDirections', []))}
匹配得分：{score}/100
各维度得分：{json.dumps(breakdown, ensure_ascii=False)}

请用温暖、真诚的语气，写一段3-5句话的匹配理由，说明为什么这位导师适合这个学生。
要求：像一个细心的公益运营人员写的，不能像机器生成。引用具体的匹配点。如果得分较低（<50），需坦诚指出不匹配的点。"""
            response = llm_client.chat.completions.create(
                model="gpt-4o-mini",
                messages=[{"role": "user", "content": prompt}],
                max_tokens=200,
                temperature=0.7,
            )
            return response.choices[0].message.content.strip()
        except Exception as e:
            print(f"[MatchReason] LLM 调用失败，降级为模板: {e}")

    # 模板降级
    reasons = []
    if breakdown.get('mentorship_direction', 0) > 15:
        reasons.append("导师的辅导方向与学生的需求高度匹配")
    if breakdown.get('industry_match', 0) > 12:
        reasons.append(f"导师在{mentor.get('industry', '')}行业的丰富经验能很好地回应学生对该领域的兴趣")
    if breakdown.get('student_needs', 0) > 12:
        reasons.append("导师的个人经历和教学理念与学生的成长需求十分契合")
    if breakdown.get('availability_overlap', 0) > 10:
        reasons.append("双方可用时间高度重叠，方便安排定期辅导")
    if breakdown.get('city_proximity', 0) >= 10:
        reasons.append(f"导师和学生同在{mentor.get('city', '')}，便于线下交流")

    if score < 50:
        reasons.append("需要注意的是，双方在某些维度上存在差异，建议初次沟通后评估匹配效果")

    if not reasons:
        reasons.append("导师的综合背景与学生的基本需求有一定匹配度，建议进一步沟通了解")

    return "。".join(reasons) + "。"
