"""导师等级系统 — 仿 B站经验值等级

根据导师的综合能力（注册质量、辅导成效、评估表现、活跃度）
累计「经验值」，自动映射到 LV1~LV6 等级。
等级越高，代表导师的综合能力与对公益的贡献越强。
"""

# 等级阶梯：min_exp 为进入该等级所需的累计经验值
LEVELS = [
    {'lv': 1, 'name': '新晋导师', 'min_exp': 0,    'color': '#9499A0', 'bg': '#F1F2F3'},
    {'lv': 2, 'name': '成长导师', 'min_exp': 200,  'color': '#00A1D6', 'bg': '#E6F7FD'},
    {'lv': 3, 'name': '资深导师', 'min_exp': 600,  'color': '#22C55E', 'bg': '#E8F9F0'},
    {'lv': 4, 'name': '金牌导师', 'min_exp': 1200, 'color': '#FB7299', 'bg': '#FDEAF1'},
    {'lv': 5, 'name': '卓越导师', 'min_exp': 2200, 'color': '#F97316', 'bg': '#FFF1E6'},
    {'lv': 6, 'name': '传奇导师', 'min_exp': 3600, 'color': '#EAB308', 'bg': '#FEF9E7'},
]

# 评估等级对应的经验值
GRADE_EXP = {'S': 150, 'A': 100, 'B': 60, 'C': 30, 'D': 10}

# 经验值获取规则
EXP = {
    'register_approved': 100,  # 审核通过
    'match_built': 60,         # AI 建立一次匹配并链接
    'match_completed': 40,     # 辅导完成
    'activity_join': 20,        # 参与一次活动
    'student_praise': 15,       # 学生好评
}


def get_info_by_exp(exp: int) -> dict:
    """根据累计经验值返回等级展示信息（含升级进度）"""
    exp = max(0, int(exp or 0))
    cur = LEVELS[0]
    nxt = None
    for i, lv in enumerate(LEVELS):
        if exp >= lv['min_exp']:
            cur = lv
            nxt = LEVELS[i + 1] if i + 1 < len(LEVELS) else None
        else:
            break

    progress = 100
    if nxt:
        span = nxt['min_exp'] - cur['min_exp']
        done = exp - cur['min_exp']
        progress = round(done / span * 100) if span > 0 else 0

    return {
        'level': cur['lv'],
        'name': cur['name'],
        'color': cur['color'],
        'bg': cur['bg'],
        'exp': exp,
        'currentLevelExp': cur['min_exp'],
        'nextLevelExp': nxt['min_exp'] if nxt else None,
        'nextLevelName': nxt['name'] if nxt else None,
        'progress': progress,
        'isMax': nxt is None,
        'toNext': (nxt['min_exp'] - exp) if nxt else 0,
    }


def add_exp(mentor, amount: int):
    """给导师累加经验值并重新定级（就地修改 mentor 对象，调用方负责 commit）"""
    mentor.experience_points = (mentor.experience_points or 0) + amount
    mentor.level = get_info_by_exp(mentor.experience_points)['level']
    return mentor
