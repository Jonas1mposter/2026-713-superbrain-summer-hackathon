"""向现有数据库插入种子课程数据"""
import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from app import create_app
from models import db, Course, Mentor

app = create_app()
with app.app_context():
    existing = Course.query.count()
    if existing > 0:
        print(f'已有 {existing} 门课程，跳过插入')
    else:
        mentors = Mentor.query.filter_by(status='approved').all()
        if not mentors:
            print('没有已审核导师，无法创建课程')
        else:
            def m(i):
                return mentors[i].id if i < len(mentors) else mentors[0].id

            courses_data = [
                {
                    'mentor_id': m(0),
                    'title': '互联网产品思维入门',
                    'description': '从零开始学习产品经理的核心思维方法，包括需求分析、用户研究、原型设计等实用技能。适合对互联网行业感兴趣的高中生和大学生。',
                    'category': '科技', 'difficulty': '入门', 'duration_hours': 8,
                    'cover_image': '💡',
                    'tags': json.dumps(['产品思维', '用户体验', '互联网']),
                    'outline': json.dumps([
                        {'title': '什么是产品思维', 'content': '从用户角度思考问题'},
                        {'title': '需求分析方法', 'content': '如何发现真实需求'},
                        {'title': '原型设计实战', 'content': '用工具画出你的第一个原型'},
                    ]),
                },
                {
                    'mentor_id': m(0),
                    'title': '职业规划：找到你的方向',
                    'description': '系统性地帮助你了解自己的优势、兴趣和价值观，制定清晰的职业发展路径。涵盖自我认知、行业探索、目标设定三大模块。',
                    'category': '职业发展', 'difficulty': '入门', 'duration_hours': 6,
                    'cover_image': '🎯',
                    'tags': json.dumps(['职业规划', '自我认知', '目标管理']),
                    'outline': json.dumps([
                        {'title': '认识你自己', 'content': '优势与兴趣测评'},
                        {'title': '行业全景图', 'content': '各行业发展前景'},
                        {'title': '制定你的路线图', 'content': '短期与长期目标'},
                    ]),
                },
                {
                    'mentor_id': m(1),
                    'title': 'Python 编程零基础到实战',
                    'description': '无需任何编程基础，从 Hello World 开始，逐步掌握 Python 基础语法、数据处理、自动化脚本编写。每节课都有动手练习。',
                    'category': '科技', 'difficulty': '入门', 'duration_hours': 12,
                    'cover_image': '🐍',
                    'tags': json.dumps(['Python', '编程', '数据分析']),
                    'outline': json.dumps([
                        {'title': '环境搭建与Hello World', 'content': '写出第一行代码'},
                        {'title': '数据类型与控制流', 'content': '变量、循环、条件判断'},
                        {'title': '实战小项目', 'content': '做一个实用的小工具'},
                    ]),
                },
                {
                    'mentor_id': m(1),
                    'title': '算法与逻辑思维训练',
                    'description': '通过有趣的问题和游戏，训练逻辑思维能力和算法思维。不需要数学天赋，只需要好奇心和耐心。',
                    'category': '科技', 'difficulty': '进阶', 'duration_hours': 10,
                    'cover_image': '🧠',
                    'tags': json.dumps(['算法', '逻辑思维', '问题解决']),
                    'outline': json.dumps([
                        {'title': '什么是算法', 'content': '生活中的算法'},
                        {'title': '经典问题拆解', 'content': '排序、搜索、递归'},
                        {'title': '编程竞赛入门', 'content': '从简单题开始'},
                    ]),
                },
                {
                    'mentor_id': m(2),
                    'title': '青少年财商启蒙课',
                    'description': '学会管理金钱是人生重要的一课。本课程通过案例分析和模拟投资，帮助建立正确的金钱观和理财意识。',
                    'category': '金融', 'difficulty': '入门', 'duration_hours': 5,
                    'cover_image': '💰',
                    'tags': json.dumps(['财商', '理财', '金融基础']),
                    'outline': json.dumps([
                        {'title': '钱从哪里来', 'content': '收入与价值'},
                        {'title': '消费与储蓄', 'content': '理性消费习惯'},
                        {'title': '模拟投资游戏', 'content': '体验市场波动'},
                    ]),
                },
                {
                    'mentor_id': m(2),
                    'title': '金融市场入门指南',
                    'description': '了解股票、基金、债券等基本金融工具的运作原理，培养基本的财经素养和风险意识。',
                    'category': '金融', 'difficulty': '进阶', 'duration_hours': 8,
                    'cover_image': '📈',
                    'tags': json.dumps(['股票', '基金', '风险管理']),
                    'outline': json.dumps([
                        {'title': '金融市场概览', 'content': '主要参与者和工具'},
                        {'title': '读懂财报', 'content': '关键指标解析'},
                        {'title': '投资组合入门', 'content': '分散风险策略'},
                    ]),
                },
                {
                    'mentor_id': m(3),
                    'title': '高效学习方法论',
                    'description': '不是你不够聪明，而是你没找对方法。本课程分享费曼学习法、间隔重复、主动回忆等科学验证的学习技巧。',
                    'category': '教育', 'difficulty': '入门', 'duration_hours': 4,
                    'cover_image': '📖',
                    'tags': json.dumps(['学习方法', '效率', '记忆']),
                    'outline': json.dumps([
                        {'title': '大脑如何学习', 'content': '认知科学基础'},
                        {'title': '费曼学习法', 'content': '以教代学'},
                        {'title': '记忆宫殿与间隔重复', 'content': '科学记忆术'},
                    ]),
                },
                {
                    'mentor_id': m(4),
                    'title': '心理健康与情绪管理',
                    'description': '青春期情绪起伏是正常的，但学会管理它会让生活更轻松。课程涵盖压力应对、情绪识别、人际沟通等内容。',
                    'category': '医疗', 'difficulty': '入门', 'duration_hours': 6,
                    'cover_image': '❤️',
                    'tags': json.dumps(['心理健康', '情绪管理', '抗压']),
                    'outline': json.dumps([
                        {'title': '认识你的情绪', 'content': '情绪的种类与功能'},
                        {'title': '压力应对策略', 'content': '减压技巧'},
                        {'title': '建立支持系统', 'content': '人际关系与健康'},
                    ]),
                },
            ]

            for c in courses_data:
                course = Course(**c)
                db.session.add(course)
            db.session.commit()
            print(f'成功插入 {len(courses_data)} 门课程')

            # 验证
            all_courses = Course.query.all()
            for c in all_courses:
                print(f'  - [{c.category}] {c.title} ({c.difficulty}) by {c.mentor.name}')
