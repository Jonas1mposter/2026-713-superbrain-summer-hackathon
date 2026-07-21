"""导师勋章系统 — 等级勋章 + 成就勋章

勋章是导师荣誉的可视化体现：
- 等级勋章：与经验值等级体系（LV1~LV6）对齐，随等级自动解锁。
- 成就勋章：依据导师的真实行为（注册、审核、匹配、辅导完成、学员评价、活动参与等）解锁。

稀有度 tier：common(普通) / rare(稀有) / epic(史诗) / legendary(传说)
"""


# ===== 等级勋章（与 level_system.LEVELS 的等级、配色对齐）=====
LEVEL_MEDALS = [
    {'lv': 1, 'id': 'lv1', 'name': '新晋导师', 'icon': '🌱', 'color': '#9499A0',
     'desc': '初入导师行列，迈出公益第一步'},
    {'lv': 2, 'id': 'lv2', 'name': '成长导师', 'icon': '🌿', 'color': '#00A1D6',
     'desc': '持续投入，能力稳步成长'},
    {'lv': 3, 'id': 'lv3', 'name': '资深导师', 'icon': '🌳', 'color': '#22C55E',
     'desc': '经验丰富，值得学员信赖'},
    {'lv': 4, 'id': 'lv4', 'name': '金牌导师', 'icon': '🏅', 'color': '#FB7299',
     'desc': '金牌品质，公益标杆人物'},
    {'lv': 5, 'id': 'lv5', 'name': '卓越导师', 'icon': '⭐', 'color': '#F97316',
     'desc': '卓越贡献，影响深远'},
    {'lv': 6, 'id': 'lv6', 'name': '传奇导师', 'icon': '👑', 'color': '#EAB308',
     'desc': '传奇人物，熠熠生辉'},
]

# ===== 成就勋章 =====
ACHIEVEMENT_MEDALS = [
    {'id': 'register',    'name': '初心勋章', 'icon': '🤍', 'color': '#94A3B8', 'tier': 'common',
     'desc': '完成导师注册，加入公益行列'},
    {'id': 'approved',    'name': '认证导师', 'icon': '✅', 'color': '#10B981', 'tier': 'rare',
     'desc': '通过审核认证，正式成为志愿导师'},
    {'id': 'first_match', 'name': '初绽光芒', 'icon': '💡', 'color': '#F59E0B', 'tier': 'rare',
     'desc': '完成第一次学员匹配链接'},
    {'id': 'mentor_3',    'name': '桃李芬芳', 'icon': '🌸', 'color': '#EC4899', 'tier': 'epic',
     'desc': '累计辅导 3 名以上学员'},
    {'id': 'mentor_8',    'name': '桃李满园', 'icon': '🌺', 'color': '#DB2777', 'tier': 'legendary',
     'desc': '累计辅导 8 名以上学员'},
    {'id': 'praise_sa',   'name': '好评如潮', 'icon': '💖', 'color': '#EF4444', 'tier': 'epic',
     'desc': '收到 S / A 级学员好评'},
    {'id': 'praise_s',    'name': '完美导师', 'icon': '💎', 'color': '#8B5CF6', 'tier': 'legendary',
     'desc': '收到 S 级（最高）学员评价'},
    {'id': 'activity_1',  'name': '活动先锋', 'icon': '🎯', 'color': '#3B82F6', 'tier': 'common',
     'desc': '参与至少 1 次公益 / 线下活动'},
    {'id': 'activity_3',  'name': '公益达人', 'icon': '🚀', 'color': '#06B6D4', 'tier': 'rare',
     'desc': '参与 3 次以上公益活动'},
    {'id': 'completed',   'name': '全程陪伴', 'icon': '🤝', 'color': '#14B8A6', 'tier': 'epic',
     'desc': '完成至少一段完整辅导陪伴'},
]

TIER_LABEL = {'common': '普通', 'rare': '稀有', 'epic': '史诗', 'legendary': '传说'}
TIER_ORDER = {'common': 0, 'rare': 1, 'epic': 2, 'legendary': 3}


def get_mentor_medals(mentor, ctx: dict) -> list:
    """根据导师数据计算勋章列表（含是否已获得）

    ctx 需要包含：
        level, approved, total_matches, completed_matches,
        has_SA, has_S, activity_count
    """
    result = []

    # —— 等级勋章（随等级自动点亮）——
    for lm in LEVEL_MEDALS:
        result.append({
            **lm,
            'type': 'level',
            'earned': ctx['level'] >= lm['lv'],
            'tierLabel': '等级',
        })

    # —— 成就勋章解锁条件 ——
    checks = {
        'register': True,
        'approved': ctx['approved'],
        'first_match': ctx['total_matches'] >= 1,
        'mentor_3': ctx['total_matches'] >= 3,
        'mentor_8': ctx['total_matches'] >= 8,
        'praise_sa': ctx['has_SA'],
        'praise_s': ctx['has_S'],
        'activity_1': ctx['activity_count'] >= 1,
        'activity_3': ctx['activity_count'] >= 3,
        'completed': ctx['completed_matches'] >= 1,
    }

    for am in ACHIEVEMENT_MEDALS:
        result.append({
            **am,
            'type': 'achievement',
            'earned': checks.get(am['id'], False),
            'tierLabel': TIER_LABEL.get(am['tier'], ''),
        })

    return result
