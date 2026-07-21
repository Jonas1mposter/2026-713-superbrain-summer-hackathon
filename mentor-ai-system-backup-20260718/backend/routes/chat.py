"""站内即时通讯路由 — 微信风格聊天"""
from flask import Blueprint, request, jsonify
from models import db, Message, Mentor, Student, Match
from datetime import datetime
from sqlalchemy import func

chat_bp = Blueprint('chat', __name__, url_prefix='/api/chat')


def _get_user_info(user_type, user_id):
    """获取用户显示信息（名字+头像首字）"""
    if user_type == 'mentor':
        m = Mentor.query.get(user_id)
        return {'id': m.id, 'name': m.name, 'type': 'mentor', 'avatar': (m.name or '?')[0]} if m else None
    elif user_type == 'student':
        s = Student.query.get(user_id)
        return {'id': s.id, 'name': s.name, 'type': 'student', 'avatar': (s.name or '?')[0]} if s else None
    return None


@chat_bp.route('/conversations', methods=['GET'])
def get_conversations():
    """获取当前用户的会话列表（最近消息 + 未读数）"""
    utype = request.args.get('type')       # 'mentor' / 'student'
    uid = request.args.get('id', type=int)

    if not utype or not uid:
        return jsonify({'error': '缺少 type 或 id 参数'}), 400

    # 获取所有与当前用户相关的消息
    sent_ids = db.session.query(Message.id).filter(
        Message.sender_type == utype, Message.sender_id == uid
    ).all()
    recv_ids = db.session.query(Message.id).filter(
        Message.receiver_type == utype, Message.receiver_id == uid
    ).all()
    all_msg_ids = set(r[0] for r in sent_ids) | set(r[0] for r in recv_ids)

    # 按对方分组：取每个对方最新的消息
    seen_pairs = {}
    conversations = []

    if all_msg_ids:
        # 取所有相关消息，按时间倒序
        all_msgs = Message.query.filter(Message.id.in_(list(all_msg_ids)))\
            .order_by(Message.created_at.desc()).limit(500).all()

        for msg in all_msgs:
            if msg.sender_type == utype and msg.sender_id == uid:
                other_type, other_id = msg.receiver_type, msg.receiver_id
            else:
                other_type, other_id = msg.sender_type, msg.sender_id

            pair_key = f"{other_type}:{other_id}"
            if pair_key in seen_pairs:
                continue
            seen_pairs[pair_key] = True

            other = _get_user_info(other_type, other_id)
            if not other:
                continue

            conversations.append({
                'other': other,
                'lastMessage': {
                    'id': msg.id,
                    'content': msg.content[:60],
                    'createdAt': msg.created_at.isoformat() if msg.created_at else None,
                    'isMine': (msg.sender_type == utype and msg.sender_id == uid),
                },
                'unreadCount': 0,  # 下面统一计算
            })

    # 统计每个对方的未读数
    unread_rows = db.session.query(
        Message.sender_type, Message.sender_id,
        func.count(Message.id).label('cnt')
    ).filter(
        Message.receiver_type == utype,
        Message.receiver_id == uid,
        Message.is_read == False,
    ).group_by(Message.sender_type, Message.sender_id).all()

    unread_map = {}
    for r in unread_rows:
        unread_map[f"{r.sender_type}:{r.sender_id}"] = r.cnt

    for conv in conversations:
        key = f"{conv['other']['type']}:{conv['other']['id']}"
        conv['unreadCount'] = unread_map.get(key, 0)

    # ===== 补充 Match 表中的匹配关系（优先置顶）=====
    # 查找当前用户的所有已确认/活跃匹配，把未出现在会话列表中的对方作为"空会话"插入
    matched_pairs = set(f"{c['other']['type']}:{c['other']['id']}" for c in conversations)

    if utype == 'mentor':
        match_query = Match.query.filter(
            Match.mentor_id == uid,
            Match.status.in_(['active', 'confirmed']),
        ).all()
        for mt in match_query:
            if mt.student:
                pair_key = f"student:{mt.student.id}"
                if pair_key not in matched_pairs:
                    s = mt.student
                    other_info = {'id': s.id, 'name': s.name, 'type': 'student', 'avatar': (s.name or '?')[0]}
                    conversations.insert(0, {
                        'other': other_info,
                        'lastMessage': None,
                        'unreadCount': 0,
                        'isMatched': True,  # 标记为匹配关系（无消息记录）
                    })
                    matched_pairs.add(pair_key)
    elif utype == 'student':
        match_query = Match.query.filter(
            Match.student_id == uid,
            Match.status.in_(['active', 'confirmed']),
        ).all()
        for mt in match_query:
            if mt.mentor:
                pair_key = f"mentor:{mt.mentor.id}"
                if pair_key not in matched_pairs:
                    m = mt.mentor
                    other_info = {'id': m.id, 'name': m.name, 'type': 'mentor', 'avatar': (m.name or '?')[0]}
                    conversations.insert(0, {
                        'other': other_info,
                        'lastMessage': None,
                        'unreadCount': 0,
                        'isMatched': True,
                    })
                    matched_pairs.add(pair_key)

    # 对已有消息的会话也标记 isMatched，并按 匹配关系 > 有消息时间 排序
    for conv in conversations:
        key = f"{conv['other']['type']}:{conv['other']['id']}"
        if key in matched_pairs and 'isMatched' not in conv:
            conv['isMatched'] = True

    # 排序：匹配关系在前，其次按最近消息时间倒序
    def sort_key(c):
        has_msg = 1 if c.get('lastMessage') else 0
        ts = c.get('lastMessage', {}).get('createdAt') or ''
        return (has_msg, ts)  # 无消息(has_msg=0)排前面，同类型按时间降序

    conversations.sort(key=lambda c: (
        0 if c.get('isMatched') else 1,
        (c.get('lastMessage') or {}).get('createdAt') or ''
    ), reverse=True)

    return jsonify({'conversations': conversations})


@chat_bp.route('/messages', methods=['GET'])
def get_messages():
    """获取与某人的聊天记录

    Query params:
      - type: 当前用户类型 mentor/student
      - id: 当前用户 ID
      - otherType: 对方类型 mentor/student
      - otherId: 对方 ID
      - page / perPage: 分页（默认 50）
      - sinceId: 只返回该 ID 之后的消息（用于增量拉取）
    """
    utype = request.args.get('type')
    uid = request.args.get('id', type=int)
    other_type = request.args.get('otherType')
    other_id = request.args.get('otherId', type=int)
    page = request.args.get('page', 1, type=int)
    per_page = request.args.get('perPage', 50, type=int)
    since_id = request.args.get('sinceId', type=int)

    if not all([utype, uid, other_type, other_id]):
        return jsonify({'error': '缺少参数'}), 400

    query = Message.query.filter(
        db.or_(
            db.and_(Message.sender_type == utype, Message.sender_id == uid,
                    Message.receiver_type == other_type, Message.receiver_id == other_id),
            db.and_(Message.sender_type == other_type, Message.sender_id == other_id,
                    Message.receiver_type == utype, Message.receiver_id == uid),
        )
    )

    if since_id:
        query = query.filter(Message.id > since_id)

    total = query.count()
    msgs = query.order_by(Message.created_at.asc()).offset((page - 1) * per_page).limit(per_page).all()

    # 将对方发的消息标记为已读
    db.session.query(Message).filter(
        Message.sender_type == other_type, Message.sender_id == other_id,
        Message.receiver_type == utype, Message.receiver_id == uid,
        Message.is_read == False,
    ).update({'is_read': True}, synchronize_session='fetch')
    db.session.commit()

    result = []
    for m in msgs:
        is_mine = (m.sender_type == utype and m.sender_id == uid)
        sender = _get_user_info(m.sender_type, m.sender_id) if not is_mine else None
        result.append({
            **m.to_dict(),
            'isMine': is_mine,
            'senderName': sender['name'] if sender else None,
        })

    return jsonify({
        'messages': result,
        'total': total,
        'page': page,
        'perPage': per_page,
    })


@chat_bp.route('/send', methods=['POST'])
def send_message():
    """发送消息

    Body JSON:
      - senderType / senderId: 发送者
      - receiverType / receiverId: 接收者
      - content: 消息内容
      - msgType: 类型（默认 text）
    """
    data = request.get_json() or {}
    content = data.get('content', '').strip()

    # 调试日志：打印发送参数
    print(f'[CHAT SEND] sender={data.get("senderType")}:{data.get("senderId")} -> receiver={data.get("receiverType")}:{data.get("receiverId")} content="{content[:30]}"')

    if not content:
        return jsonify({'error': '消息不能为空'}), 400

    msg = Message(
        sender_type=data.get('senderType'),
        sender_id=data.get('senderId'),
        receiver_type=data.get('receiverType'),
        receiver_id=data.get('receiverId'),
        content=content,
        msg_type=data.get('msgType', 'text'),
    )

    # 验证发送者和接收者存在
    if not _get_user_info(msg.sender_type, msg.sender_id):
        return jsonify({'error': '发送者不存在'}), 404
    if not _get_user_info(msg.receiver_type, msg.receiver_id):
        return jsonify({'error': '接收者不存在'}), 404

    db.session.add(msg)
    db.session.commit()

    return jsonify(msg.to_dict()), 201


@chat_bp.route('/unread-count', methods=['GET'])
def unread_count():
    """未读消息数量

    Query params: type, id
    """
    utype = request.args.get('type')
    uid = request.args.get('id', type=int)

    count = Message.query.filter(
        Message.receiver_type == utype,
        Message.receiver_id == uid,
        Message.is_read == False,
    ).count()

    return jsonify({'unreadCount': count})
