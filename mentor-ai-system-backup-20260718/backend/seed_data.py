"""种子数据 — 初始化测试数据"""
import sys
import os
import json

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'services'))

from app import create_app
from models import db, Mentor, Student, Event, Match, Notification, Registration, Feedback, User
from services.level_system import get_info_by_exp


def seed():
    app = create_app()
    with app.app_context():
        db.drop_all()
        db.create_all()

        print("正在创建种子数据...")

        # ===== 导师数据 =====
        mentors_data = [
            {
                'name': '李明轩', 'gender': '男', 'phone': '13800138001', 'email': 'limingxuan@example.com',
                'city': '上海', 'industry': '科技', 'company': '腾讯', 'position': '产品总监',
                'years_of_experience': 12, 'skills': ['产品设计', '团队管理', '互联网运营'],
                'bio': '在互联网行业工作12年，从产品经理做到产品总监。坚信每个孩子都值得看到更大的世界。',
                'targetAgeGroups': ['高中', '大学'],
                'mentorshipDirections': ['职业启蒙', '学业指导'],
                'availability': {'saturday': {'morning': True, 'afternoon': True}, 'sunday': {'morning': True}},
                'teachingPhilosophy': '用真实的故事启发孩子，让她们看到职业的多种可能。',
                'capacity': 3, 'status': 'approved', 'grade': 'A',
            },
            {
                'name': '王雅琪', 'gender': '女', 'phone': '13900139002', 'email': 'wangyaqi@example.com',
                'city': '北京', 'industry': '金融', 'company': '中金公司', 'position': '投资经理',
                'years_of_experience': 8, 'skills': ['金融分析', '职业规划', '面试辅导'],
                'bio': '金融行业从业8年，愿意用自己的经验帮助困境中的孩子找到方向。',
                'targetAgeGroups': ['高中', '大学'],
                'mentorshipDirections': ['职业启蒙', '价值观引导'],
                'availability': {'saturday': {'afternoon': True, 'evening': True}},
                'teachingPhilosophy': '帮助孩子建立正确的金钱观和职业观。',
                'capacity': 2, 'status': 'approved', 'grade': 'A',
            },
            {
                'name': '张浩然', 'gender': '男', 'phone': '13700137003', 'email': 'zhanghaoran@example.com',
                'city': '深圳', 'industry': '科技', 'company': '华为', 'position': '高级工程师',
                'years_of_experience': 10, 'skills': ['编程', '技术架构', '逻辑思维'],
                'bio': '技术出身，相信科技改变命运。愿意陪伴对技术感兴趣的孩子成长。',
                'targetAgeGroups': ['初中', '高中'],
                'mentorshipDirections': ['学业指导', '职业启蒙'],
                'availability': {'sunday': {'morning': True, 'afternoon': True}},
                'teachingPhilosophy': '用编程的思维方式帮助孩子解决生活中的问题。',
                'capacity': 3, 'status': 'approved', 'grade': 'S',
            },
            {
                'name': '陈思雨', 'gender': '女', 'phone': '13600136004', 'email': 'chensiyu@example.com',
                'city': '上海', 'industry': '医疗', 'company': '瑞金医院', 'position': '心理咨询师',
                'years_of_experience': 7, 'skills': ['心理咨询', '情绪管理', '沟通技巧'],
                'bio': '专业心理咨询师，希望用专业知识帮助需要情感支持的青少年。',
                'targetAgeGroups': ['初中', '高中', '大学'],
                'mentorshipDirections': ['心理支持', '价值观引导'],
                'availability': {'saturday': {'morning': True, 'afternoon': True, 'evening': True}},
                'teachingPhilosophy': '倾听比建议更重要，陪伴比指导更有力量。',
                'capacity': 4, 'status': 'approved', 'grade': 'S',
            },
            {
                'name': '刘建国', 'gender': '男', 'phone': '13500135005', 'email': 'liujianguo@example.com',
                'city': '杭州', 'industry': '教育', 'company': '学而思', 'position': '教学主管',
                'years_of_experience': 15, 'skills': ['教学方法', '课程设计', '学习规划'],
                'bio': '教育行业15年，擅长帮助学生制定学习计划和提升学习效率。',
                'targetAgeGroups': ['小学', '初中', '高中'],
                'mentorshipDirections': ['学业指导', '心理支持'],
                'availability': {'saturday': {'morning': True}, 'sunday': {'morning': True}},
                'teachingPhilosophy': '每个孩子都有自己的节奏，关键是找到适合的方法。',
                'capacity': 3, 'status': 'approved', 'grade': 'B',
            },
            {
                'name': '赵晓琳', 'gender': '女', 'phone': '13400134006', 'email': 'zhaoxiaolin@example.com',
                'city': '广州', 'industry': '法律', 'company': '金杜律所', 'position': '合伙人',
                'years_of_experience': 14, 'skills': ['法律咨询', '逻辑思维', '辩论'],
                'bio': '律师合伙人，愿意帮助对法律和社会公平感兴趣的年轻人。',
                'targetAgeGroups': ['高中', '大学'],
                'mentorshipDirections': ['职业启蒙', '价值观引导'],
                'availability': {'saturday': {'afternoon': True}},
                'teachingPhilosophy': '教会孩子用法律思维看待世界，用理性守护正义。',
                'capacity': 2, 'status': 'approved', 'grade': 'B',
            },
            {
                'name': '孙伟杰', 'gender': '男', 'phone': '13300133007', 'email': 'sunweijie@example.com',
                'city': '上海', 'industry': '科技', 'company': '字节跳动', 'position': '技术经理',
                'years_of_experience': 9, 'skills': ['人工智能', '数据分析', '项目管理'],
                'bio': 'AI领域从业者，愿意带对科技感兴趣的孩子了解前沿技术。',
                'targetAgeGroups': ['高中', '大学'],
                'mentorshipDirections': ['职业启蒙', '学业指导'],
                'availability': {'sunday': {'afternoon': True, 'evening': True}},
                'teachingPhilosophy': '技术是工具，重要的是培养解决问题的能力。',
                'capacity': 3, 'status': 'pending', 'grade': 'B',
            },
        ]

        exp_map = {'S': 1300, 'A': 700, 'B': 420, 'C': 200, 'D': 100}
        mentor_usernames = ['limingxuan', 'wangyaqi', 'zhanghaoran', 'chensiyu', 'liujianguo', 'zhaoxiaolin', 'sunweijie']
        for i, m_data in enumerate(mentors_data):
            exp = 0 if m_data.get('status') == 'pending' else exp_map.get(m_data.get('grade', 'B'), 200)
            mentor = Mentor(
                name=m_data['name'], gender=m_data['gender'], phone=m_data['phone'], email=m_data['email'],
                city=m_data['city'], industry=m_data['industry'], company=m_data['company'],
                position=m_data['position'], years_of_experience=m_data['years_of_experience'],
                skills=json.dumps(m_data['skills'], ensure_ascii=False),
                bio=m_data['bio'],
                target_age_groups=json.dumps(m_data['targetAgeGroups'], ensure_ascii=False),
                mentorship_directions=json.dumps(m_data['mentorshipDirections'], ensure_ascii=False),
                availability=json.dumps(m_data['availability'], ensure_ascii=False),
                teaching_philosophy=m_data['teachingPhilosophy'],
                capacity=m_data['capacity'], status=m_data['status'], grade=m_data['grade'],
                experience_points=exp, level=get_info_by_exp(exp)['level'],
                portrait_summary=f"{m_data['industry']}行业{m_data['position']}，{m_data['years_of_experience']}年工作经验。",
                portrait_tags=json.dumps([f"{m_data['industry']}行业", m_data['position']], ensure_ascii=False),
                ai_screening_score=75.0,
                ai_screening_notes="信息完整，服务意愿明确。",
            )
            db.session.add(mentor)
            db.session.flush()
            user = User(username=mentor_usernames[i], role='mentor', ref_id=mentor.id)
            user.set_password('123456')
            db.session.add(user)

        # ===== 学生数据 =====
        students_data = [
            {
                'name': '小雨', 'gender': '女', 'age': 16, 'grade': '高一', 'city': '上海',
                'school': '上海某中学', 'phone': '13800001001',
                'personal_statement': '我想了解外面的世界，想知道大学有什么专业。',
                'needs_description': '对互联网和科技行业很感兴趣，想找一个在科技公司工作的导师，了解真实的职业世界。',
                'interestedIndustries': ['科技', '互联网'],
                'mentorshipDirections': ['职业启蒙', '学业指导'],
                'availability': {'saturday': {'morning': True, 'afternoon': True}},
                'status': 'pending',
            },
            {
                'name': '小明', 'gender': '男', 'age': 17, 'grade': '高二', 'city': '上海',
                'school': '上海某中学', 'phone': '13800001002',
                'personal_statement': '成绩一般但很想进步，不知道该怎么学习。',
                'needs_description': '学习遇到瓶颈，需要有人指导学习方法，帮我制定学习计划。',
                'interestedIndustries': ['教育'],
                'mentorshipDirections': ['学业指导', '心理支持'],
                'availability': {'sunday': {'morning': True, 'afternoon': True}},
                'status': 'pending',
            },
            {
                'name': '小芳', 'gender': '女', 'age': 15, 'grade': '初三', 'city': '北京',
                'school': '北京某中学', 'phone': '13800001003',
                'personal_statement': '最近压力很大，经常感到焦虑和孤独。',
                'needs_description': '需要一个能倾听我心声的人，帮我处理情绪问题，给我一些心理支持。',
                'interestedIndustries': ['医疗'],
                'mentorshipDirections': ['心理支持'],
                'availability': {'saturday': {'afternoon': True, 'evening': True}},
                'status': 'pending',
            },
            {
                'name': '小杰', 'gender': '男', 'age': 16, 'grade': '高一', 'city': '深圳',
                'school': '深圳某中学', 'phone': '13800001004',
                'personal_statement': '对编程和人工智能很感兴趣，想学计算机。',
                'needs_description': '想找一位懂技术的导师，带我了解编程和AI，指导我未来的学习方向。',
                'interestedIndustries': ['科技', '互联网'],
                'mentorshipDirections': ['职业启蒙', '学业指导'],
                'availability': {'saturday': {'morning': True}, 'sunday': {'afternoon': True}},
                'status': 'pending',
            },
            {
                'name': '小琳', 'gender': '女', 'age': 17, 'grade': '高二', 'city': '杭州',
                'school': '杭州某中学', 'phone': '13800001005',
                'personal_statement': '想学法律，将来做一个维护正义的律师。',
                'needs_description': '对法律专业感兴趣，想了解法律行业真实的工作内容和职业发展路径。',
                'interestedIndustries': ['法律'],
                'mentorshipDirections': ['职业启蒙', '价值观引导'],
                'availability': {'saturday': {'afternoon': True}},
                'status': 'pending',
            },
        ]

        student_usernames = ['xiaoyu', 'xiaoming', 'xiaofang', 'xiaojie', 'xiaolin']
        for i, s_data in enumerate(students_data):
            student = Student(
                name=s_data['name'], gender=s_data['gender'], age=s_data['age'],
                grade=s_data['grade'], city=s_data['city'], school=s_data['school'],
                phone=s_data.get('phone'),
                personal_statement=s_data['personal_statement'],
                needs_description=s_data['needs_description'],
                interested_industries=json.dumps(s_data['interestedIndustries'], ensure_ascii=False),
                mentorship_directions=json.dumps(s_data['mentorshipDirections'], ensure_ascii=False),
                availability=json.dumps(s_data['availability'], ensure_ascii=False),
                status=s_data['status'],
            )
            db.session.add(student)
            db.session.flush()
            user = User(username=student_usernames[i], role='student', ref_id=student.id)
            user.set_password('123456')
            db.session.add(user)

        # ===== 活动数据 =====
        from datetime import datetime, timedelta
        events_data = [
            {
                'title': '科技职业分享日', 'event_type': 'career', 'location': '上海市浦东新区青少年活动中心',
                'latitude': 31.2304, 'longitude': 121.5474,
                'event_date': datetime.utcnow() + timedelta(days=15),
                'start_time': '09:00', 'end_time': '12:00', 'status': 'open',
                'description': '邀请科技行业导师分享真实职业故事，帮助高中生了解互联网、AI等前沿领域。活动将在浦东新区青少年活动中心举行，现场设有互动问答环节和分组交流，让同学们近距离接触科技行业的真实工作场景。',
                'target_audience': '高中生', 'max_mentors': 5, 'max_students': 30,
            },
            {
                'title': '心灵成长工作坊', 'event_type': 'psychology', 'location': '线上（腾讯会议）',
                'event_date': datetime.utcnow() + timedelta(days=7),
                'start_time': '14:00', 'end_time': '16:00', 'status': 'open',
                'description': '由专业心理咨询师陈思雨老师带领，帮助同学们学习情绪管理技巧、建立积极心态。通过暖场游戏、主题分享和小组深度交流的形式，让大家在安全的环境中表达自己、理解他人。',
                'target_audience': '初高中生', 'max_mentors': 3, 'max_students': 20,
            },
        ]

        for e_data in events_data:
            event = Event(**e_data)
            event.ai_plan = f"【活动方案】{e_data['title']}\n目标：为{e_data['target_audience']}提供成长支持。"
            db.session.add(event)

        # ===== 通知记录 =====
        notif = Notification(
            template_type='WELCOME', recipient_id=1, recipient_type='mentor', recipient_name='李明轩',
            channel='wechat', subject='欢迎加入益志领导师大家庭',
            content='李明轩老师好！欢迎加入益志领导师大家庭。我们已经收到您的报名信息，审核通过后会尽快与您联系。',
            status='sent', context='{}',
        )
        db.session.add(notif)

        db.session.commit()
        print(f"种子数据创建完成！")
        print(f"  导师: {Mentor.query.count()} 人")
        print(f"  学生: {Student.query.count()} 人")
        print(f"  活动: {Event.query.count()} 个")
        print(f"  通知: {Notification.query.count()} 条")


if __name__ == '__main__':
    seed()
