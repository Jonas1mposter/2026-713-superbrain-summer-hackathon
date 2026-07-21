"""
匹配算法 — 移植自 GMS-AI-Matching (matching_algos.py)
纯 Python 实现，无需 pandas 依赖
包含：贪心分配 + Gale-Shapley 稳定匹配（支持导师容量约束）
"""
import math


def greedy_assign_with_capacity(scores, mentors_capacity):
    """
    贪心分配：按得分从高到低分配，尊重导师容量约束。
    scores: list of dict, 含 mentor_id, mentor_name, student_id, student_name, score
    mentors_capacity: dict {mentor_name: capacity}
    返回: list of dict 分配结果
    """
    mentor_assigned_count = {m: 0 for m in mentors_capacity}
    used_students = set()
    assigned = []

    # 按得分降序排列
    sorted_scores = sorted(scores, key=lambda x: x['score'], reverse=True)

    for item in sorted_scores:
        mentor = item['mentor_name']
        student = item['student_name']

        if student in used_students:
            continue
        if mentor not in mentors_capacity:
            continue
        if mentor_assigned_count[mentor] < mentors_capacity[mentor]:
            assigned.append(item)
            mentor_assigned_count[mentor] += 1
            used_students.add(student)

    return assigned


def gale_shapley_with_capacity(scores, mentors_capacity):
    """
    Gale-Shapley 稳定匹配（医院/居民变体），支持导师容量。
    保证数学上稳定的匹配——不存在一对导师-学生，他们更倾向于彼此而非当前匹配。
    """
    # 构建偏好列表
    mentee_prefs = {}  # {student_name: [mentor_name, ...] sorted by score desc}
    mentor_prefs = {}  # {mentor_name: [student_name, ...] sorted by score desc}

    for item in scores:
        s = item['student_name']
        m = item['mentor_name']
        if s not in mentee_prefs:
            mentee_prefs[s] = []
        mentee_prefs[s].append(item)
        if m not in mentor_prefs:
            mentor_prefs[m] = []
        mentor_prefs[m].append(item)

    # 排序偏好
    for s in mentee_prefs:
        mentee_prefs[s].sort(key=lambda x: x['score'], reverse=True)
        mentee_prefs[s] = [x['mentor_name'] for x in mentee_prefs[s]]

    for m in mentor_prefs:
        mentor_prefs[m].sort(key=lambda x: x['score'], reverse=True)
        mentor_prefs[m] = [x['student_name'] for x in mentor_prefs[m]]

    # 导师排名（用于判断导师是否更偏好新学生）
    mentor_rank = {}
    for m, prefs in mentor_prefs.items():
        mentor_rank[m] = {s: r for r, s in enumerate(prefs)}

    # 匹配
    matches = {m: [] for m in mentors_capacity}
    free_students = list(mentee_prefs.keys())
    next_idx = {s: 0 for s in free_students}

    while free_students:
        student = free_students.pop(0)
        prefs = mentee_prefs.get(student, [])
        if next_idx[student] >= len(prefs):
            continue
        mentor = prefs[next_idx[student]]
        next_idx[student] += 1

        if mentor not in mentors_capacity:
            continue

        if len(matches[mentor]) < mentors_capacity[mentor]:
            matches[mentor].append(student)
        else:
            # 导师已满 → 检查是否比最差匹配更好
            worst = max(matches[mentor], key=lambda x: mentor_rank.get(mentor, {}).get(x, float('inf')))
            if mentor_rank.get(mentor, {}).get(student, float('inf')) < mentor_rank.get(mentor, {}).get(worst, float('inf')):
                matches[mentor].remove(worst)
                matches[mentor].append(student)
                free_students.append(worst)
            else:
                free_students.append(student)

    # 转换为结果列表
    score_lookup = {}
    for item in scores:
        key = (item['mentor_name'], item['student_name'])
        score_lookup[key] = item

    pairs = []
    for mentor, students in matches.items():
        for student in students:
            key = (mentor, student)
            if key in score_lookup:
                pairs.append(score_lookup[key])

    return pairs
