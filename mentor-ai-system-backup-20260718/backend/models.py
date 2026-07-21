"""数据模型 — SQLAlchemy ORM"""
from datetime import datetime
from flask_sqlalchemy import SQLAlchemy
import json
from werkzeug.security import generate_password_hash, check_password_hash

from services.level_system import get_info_by_exp

db = SQLAlchemy()


class Mentor(db.Model):
    """导师模型"""
    __tablename__ = 'mentors'
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(50), nullable=False)
    gender = db.Column(db.String(10))
    phone = db.Column(db.String(20))
    email = db.Column(db.String(100))
    city = db.Column(db.String(50))
    industry = db.Column(db.String(50))          # 行业
    company = db.Column(db.String(100))
    position = db.Column(db.String(100))          # 职位
    years_of_experience = db.Column(db.Integer, default=0)
    skills = db.Column(db.Text, default='[]')     # JSON 数组
    bio = db.Column(db.Text)                      # 个人介绍
    target_age_groups = db.Column(db.Text, default='[]')  # 可服务年龄段
    mentorship_directions = db.Column(db.Text, default='[]')  # 辅导方向
    availability = db.Column(db.Text, default='{}')  # 可用时间 JSON
    teaching_philosophy = db.Column(db.Text)      # 教学理念
    capacity = db.Column(db.Integer, default=3)   # 可带学生数
    status = db.Column(db.String(20), default='pending')  # pending/approved/rejected
    grade = db.Column(db.String(2), default='B')  # S/A/B/C/D
    experience_points = db.Column(db.Integer, default=0)   # 等级经验值
    level = db.Column(db.Integer, default=1)               # B站式等级 LV1-LV6
    portrait_summary = db.Column(db.Text)         # AI 生成的画像摘要
    portrait_tags = db.Column(db.Text, default='[]')  # AI 生成的标签
    ai_screening_score = db.Column(db.Float, default=0)
    ai_screening_notes = db.Column(db.Text)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    def to_dict(self):
        return {
            'id': self.id,
            'name': self.name,
            'gender': self.gender,
            'phone': self.phone,
            'email': self.email,
            'city': self.city,
            'industry': self.industry,
            'company': self.company,
            'position': self.position,
            'yearsOfExperience': self.years_of_experience,
            'skills': json.loads(self.skills) if self.skills else [],
            'bio': self.bio,
            'targetAgeGroups': json.loads(self.target_age_groups) if self.target_age_groups else [],
            'mentorshipDirections': json.loads(self.mentorship_directions) if self.mentorship_directions else [],
            'availability': json.loads(self.availability) if self.availability else {},
            'teachingPhilosophy': self.teaching_philosophy,
            'capacity': self.capacity,
            'status': self.status,
            'grade': self.grade,
            'level': self.level,
            'levelInfo': get_info_by_exp(self.experience_points or 0),
            'portrait': {
                'summary': self.portrait_summary,
                'tags': json.loads(self.portrait_tags) if self.portrait_tags else [],
            },
            'aiScreening': {
                'score': self.ai_screening_score,
                'notes': self.ai_screening_notes,
            },
            'createdAt': self.created_at.isoformat() if self.created_at else None,
            'updatedAt': self.updated_at.isoformat() if self.updated_at else None,
        }


class Student(db.Model):
    """学生模型"""
    __tablename__ = 'students'
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(50), nullable=False)
    gender = db.Column(db.String(10))
    age = db.Column(db.Integer)
    grade = db.Column(db.String(20))              # 年级
    city = db.Column(db.String(50))
    school = db.Column(db.String(100))
    phone = db.Column(db.String(20))              # 联系电话
    personal_statement = db.Column(db.Text)       # 个人陈述/需求描述
    needs_description = db.Column(db.Text)        # 具体需求
    interested_industries = db.Column(db.Text, default='[]')  # 感兴趣的行业
    mentorship_directions = db.Column(db.Text, default='[]')  # 需要的辅导方向
    availability = db.Column(db.Text, default='{}')  # 可用时间
    background_check = db.Column(db.Boolean, default=False)  # 是否通过背景审查
    status = db.Column(db.String(20), default='pending')  # pending/matched/active
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    def to_dict(self):
        return {
            'id': self.id,
            'name': self.name,
            'gender': self.gender,
            'age': self.age,
            'grade': self.grade,
            'city': self.city,
            'school': self.school,
            'phone': self.phone,
            'personalStatement': self.personal_statement,
            'needsDescription': self.needs_description,
            'interestedIndustries': json.loads(self.interested_industries) if self.interested_industries else [],
            'mentorshipDirections': json.loads(self.mentorship_directions) if self.mentorship_directions else [],
            'availability': json.loads(self.availability) if self.availability else {},
            'backgroundCheck': self.background_check,
            'status': self.status,
            'createdAt': self.created_at.isoformat() if self.created_at else None,
        }


class Match(db.Model):
    """匹配记录"""
    __tablename__ = 'matches'
    id = db.Column(db.Integer, primary_key=True)
    mentor_id = db.Column(db.Integer, db.ForeignKey('mentors.id'), nullable=False)
    student_id = db.Column(db.Integer, db.ForeignKey('students.id'), nullable=False)
    score = db.Column(db.Float, default=0)
    score_breakdown = db.Column(db.Text, default='{}')  # JSON 各维度得分
    reason = db.Column(db.Text)                  # AI 生成的匹配理由
    status = db.Column(db.String(20), default='ai_recommended')  # ai_recommended/confirmed/rejected/active/ended
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    confirmed_at = db.Column(db.DateTime)
    ended_at = db.Column(db.DateTime)

    mentor = db.relationship('Mentor', backref='matches')
    student = db.relationship('Student', backref='matches')

    def to_dict(self):
        return {
            'id': self.id,
            'mentorId': self.mentor_id,
            'studentId': self.student_id,
            'mentorName': self.mentor.name if self.mentor else '',
            'studentName': self.student.name if self.student else '',
            'score': round(self.score, 1),
            'scoreBreakdown': json.loads(self.score_breakdown) if self.score_breakdown else {},
            'reason': self.reason,
            'status': self.status,
            'createdAt': self.created_at.isoformat() if self.created_at else None,
            'confirmedAt': self.confirmed_at.isoformat() if self.confirmed_at else None,
        }


class Event(db.Model):
    """活动模型"""
    __tablename__ = 'events'
    id = db.Column(db.Integer, primary_key=True)
    title = db.Column(db.String(200), nullable=False)
    description = db.Column(db.Text)
    event_type = db.Column(db.String(50))        # career/psychology/study/outdoor
    location = db.Column(db.String(200))
    latitude = db.Column(db.Float)                 # 地点纬度（用于地图定位）
    longitude = db.Column(db.Float)                # 地点经度
    event_date = db.Column(db.DateTime)
    start_time = db.Column(db.String(10))
    end_time = db.Column(db.String(10))
    max_mentors = db.Column(db.Integer, default=10)
    max_students = db.Column(db.Integer, default=30)
    status = db.Column(db.String(20), default='draft')  # draft/open/closed/completed
    ai_plan = db.Column(db.Text)                 # AI 生成的活动方案
    target_audience = db.Column(db.String(100))  # 目标受众
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    registrations = db.relationship('Registration', backref='event', cascade='all, delete-orphan')
    feedbacks = db.relationship('Feedback', backref='event', cascade='all, delete-orphan')

    def to_dict(self):
        return {
            'id': self.id,
            'title': self.title,
            'description': self.description,
            'eventType': self.event_type,
            'location': self.location,
            'latitude': self.latitude,
            'longitude': self.longitude,
            'eventDate': self.event_date.isoformat() if self.event_date else None,
            'startTime': self.start_time,
            'endTime': self.end_time,
            'maxMentors': self.max_mentors,
            'maxStudents': self.max_students,
            'status': self.status,
            'aiPlan': self.ai_plan,
            'targetAudience': self.target_audience,
            'registrationCount': len(self.registrations),
            'feedbackCount': len(self.feedbacks),
            'createdAt': self.created_at.isoformat() if self.created_at else None,
        }


class Registration(db.Model):
    """活动报名"""
    __tablename__ = 'registrations'
    id = db.Column(db.Integer, primary_key=True)
    event_id = db.Column(db.Integer, db.ForeignKey('events.id'), nullable=False)
    mentor_id = db.Column(db.Integer, db.ForeignKey('mentors.id'))
    student_id = db.Column(db.Integer, db.ForeignKey('students.id'))
    role = db.Column(db.String(50), default='mentor')  # mentor/speaker/assistant/student
    status = db.Column(db.String(20), default='pending')  # pending/confirmed/cancelled
    token = db.Column(db.String(64), unique=True)
    registered_at = db.Column(db.DateTime, default=datetime.utcnow)

    mentor = db.relationship('Mentor')
    student = db.relationship('Student')

    def to_dict(self):
        return {
            'id': self.id,
            'eventId': self.event_id,
            'mentorId': self.mentor_id,
            'mentorName': self.mentor.name if self.mentor else '',
            'mentorIndustry': self.mentor.industry if self.mentor else '',
            'studentId': self.student_id,
            'studentName': self.student.name if self.student else '',
            'role': self.role,
            'status': self.status,
            'registeredAt': self.registered_at.isoformat() if self.registered_at else None,
        }


class Feedback(db.Model):
    """活动反馈"""
    __tablename__ = 'feedbacks'
    id = db.Column(db.Integer, primary_key=True)
    event_id = db.Column(db.Integer, db.ForeignKey('events.id'), nullable=False)
    from_type = db.Column(db.String(20))  # student/mentor
    from_name = db.Column(db.String(50))
    rating = db.Column(db.Integer)             # 1-5
    content = db.Column(db.Text)
    sentiment_score = db.Column(db.Float, default=0)  # AI 情感分析得分 -1~1
    keywords = db.Column(db.Text, default='[]')  # AI 提取的关键词
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    def to_dict(self):
        return {
            'id': self.id,
            'eventId': self.event_id,
            'fromType': self.from_type,
            'fromName': self.from_name,
            'rating': self.rating,
            'content': self.content,
            'sentimentScore': self.sentiment_score,
            'keywords': json.loads(self.keywords) if self.keywords else [],
            'createdAt': self.created_at.isoformat() if self.created_at else None,
        }


class Evaluation(db.Model):
    """导师评估记录"""
    __tablename__ = 'evaluations'
    id = db.Column(db.Integer, primary_key=True)
    mentor_id = db.Column(db.Integer, db.ForeignKey('mentors.id'), nullable=False)
    period = db.Column(db.String(20))           # "2026-Q3"
    participation_score = db.Column(db.Float, default=0)  # 参与度 40
    quality_score = db.Column(db.Float, default=0)        # 辅导质量 35
    activity_score = db.Column(db.Float, default=0)       # 活跃度 15
    growth_score = db.Column(db.Float, default=0)         # 成长度 10
    total_score = db.Column(db.Float, default=0)
    grade = db.Column(db.String(2), default='B')  # S/A/B/C/D
    positive_keywords = db.Column(db.Text, default='[]')
    negative_keywords = db.Column(db.Text, default='[]')
    sentiment_score = db.Column(db.Float, default=0)
    summary = db.Column(db.Text)
    recommendation = db.Column(db.Text)         # AI 改进建议
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    mentor = db.relationship('Mentor')

    def to_dict(self):
        return {
            'id': self.id,
            'mentorId': self.mentor_id,
            'mentorName': self.mentor.name if self.mentor else '',
            'period': self.period,
            'scores': {
                'participation': self.participation_score,
                'quality': self.quality_score,
                'activity': self.activity_score,
                'growth': self.growth_score,
            },
            'totalScore': round(self.total_score, 1),
            'grade': self.grade,
            'feedbackAnalysis': {
                'positiveKeywords': json.loads(self.positive_keywords) if self.positive_keywords else [],
                'negativeKeywords': json.loads(self.negative_keywords) if self.negative_keywords else [],
                'sentimentScore': self.sentiment_score,
                'summary': self.summary,
            },
            'recommendation': self.recommendation,
            'createdAt': self.created_at.isoformat() if self.created_at else None,
        }


class Notification(db.Model):
    """通知记录"""
    __tablename__ = 'notifications'
    id = db.Column(db.Integer, primary_key=True)
    template_type = db.Column(db.String(50))    # WELCOME/MATCH_SUCCESS/EVENT_INVITE...
    recipient_id = db.Column(db.Integer)
    recipient_type = db.Column(db.String(20))   # mentor/student/admin
    recipient_name = db.Column(db.String(50))
    channel = db.Column(db.String(20))          # wechat/feishu/sms/email
    subject = db.Column(db.String(200))
    content = db.Column(db.Text)
    status = db.Column(db.String(20), default='sent')  # sent/failed/pending
    context = db.Column(db.Text, default='{}')  # JSON 上下文信息
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    def to_dict(self):
        return {
            'id': self.id,
            'templateType': self.template_type,
            'recipientId': self.recipient_id,
            'recipientType': self.recipient_type,
            'recipientName': self.recipient_name,
            'channel': self.channel,
            'subject': self.subject,
            'content': self.content,
            'status': self.status,
            'context': json.loads(self.context) if self.context else {},
            'createdAt': self.created_at.isoformat() if self.created_at else None,
        }


class User(db.Model):
    """用户账户（导师/学员登录）"""
    __tablename__ = 'users'
    id = db.Column(db.Integer, primary_key=True)
    username = db.Column(db.String(50), unique=True, nullable=False, index=True)
    password_hash = db.Column(db.String(255), nullable=False)
    role = db.Column(db.String(20), nullable=False)   # 'mentor' / 'student'
    ref_id = db.Column(db.Integer)                     # 关联的 mentor.id 或 student.id
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    last_login = db.Column(db.DateTime)
    auth_token = db.Column(db.String(120))             # 当前登录令牌
    token_expires = db.Column(db.DateTime)

    def set_password(self, password: str):
        self.password_hash = generate_password_hash(password)

    def check_password(self, password: str) -> bool:
        return check_password_hash(self.password_hash, password)

    def to_dict(self):
        return {
            'id': self.id,
            'username': self.username,
            'role': self.role,
            'refId': self.ref_id,
            'createdAt': self.created_at.isoformat() if self.created_at else None,
            'lastLogin': self.last_login.isoformat() if self.last_login else None,
        }


class Message(db.Model):
    """站内聊天消息 — 导师与学员之间的即时通讯"""
    __tablename__ = 'messages'
    id = db.Column(db.Integer, primary_key=True)
    sender_type = db.Column(db.String(20), nullable=False)   # 'mentor' / 'student'
    sender_id = db.Column(db.Integer, nullable=False)         # 发送者 mentor.id 或 student.id
    receiver_type = db.Column(db.String(20), nullable=False)  # 'mentor' / 'student'
    receiver_id = db.Column(db.Integer, nullable=False)        # 接收者 id
    content = db.Column(db.Text, nullable=False)
    msg_type = db.Column(db.String(20), default='text')       # text / image / system
    is_read = db.Column(db.Boolean, default=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    def to_dict(self):
        return {
            'id': self.id,
            'senderType': self.sender_type,
            'senderId': self.sender_id,
            'receiverType': self.receiver_type,
            'receiverId': self.receiver_id,
            'content': self.content,
            'msgType': self.msg_type,
            'isRead': self.is_read,
            'createdAt': self.created_at.isoformat() if self.created_at else None,
        }


class Course(db.Model):
    """课程模型 — 导师发布的课程内容"""
    __tablename__ = 'courses'
    id = db.Column(db.Integer, primary_key=True)
    mentor_id = db.Column(db.Integer, db.ForeignKey('mentors.id'), nullable=False)
    title = db.Column(db.String(200), nullable=False)
    description = db.Column(db.Text)               # 课程介绍
    category = db.Column(db.String(50))             # 分类：科技/金融/教育/医疗/法律/职业发展/通用
    difficulty = db.Column(db.String(20), default='入门')  # 入门/进阶/高级
    duration_hours = db.Column(db.Integer, default=1) # 预计课时（小时）
    cover_image = db.Column(db.Text)                # 封面图 URL 或 emoji
    tags = db.Column(db.Text, default='[]')         # JSON 标签数组
    outline = db.Column(db.Text, default='[]')      # JSON 课程大纲 [{title,content}]
    status = db.Column(db.String(20), default='published')  # draft/published/archived
    view_count = db.Column(db.Integer, default=0)   # 浏览量
    student_count = db.Column(db.Integer, default=0) # 报名学员数
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    mentor = db.relationship('Mentor', backref='courses')

    def to_dict(self):
        return {
            'id': self.id,
            'mentorId': self.mentor_id,
            'mentorName': self.mentor.name if self.mentor else '',
            'mentorIndustry': self.mentor.industry if self.mentor else '',
            'mentorAvatar': (self.mentor.name or '?')[0] if self.mentor else '?',
            'title': self.title,
            'description': self.description,
            'category': self.category or '通用',
            'difficulty': self.difficulty or '入门',
            'durationHours': self.duration_hours,
            'coverImage': self.cover_image or '📚',
            'tags': json.loads(self.tags) if self.tags else [],
            'outline': json.loads(self.outline) if self.outline else [],
            'status': self.status,
            'viewCount': self.view_count,
            'studentCount': self.student_count,
            'createdAt': self.created_at.isoformat() if self.created_at else None,
        }
