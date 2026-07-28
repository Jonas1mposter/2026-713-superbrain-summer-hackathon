import { NextRequest, NextResponse } from 'next/server';
import { db, generateId } from '@/lib/db';

async function getUser(req: NextRequest) {
  const auth = req.headers.get('authorization');
  if (!auth?.startsWith('Bearer ')) return null;
  const rows = await db.select('profiles').fields('*').where('token = ?', [auth.slice(7)]);
  return rows[0] || null;
}

export async function GET(req: NextRequest) {
  const user = await getUser(req);
  if (!user) return NextResponse.json({ error: '未登录' }, { status: 401 });
  try {
    const parts = await db.select('conversation_participants').fields('*').where('user_id = ?', [user.id]);
    const results: unknown[] = [];
    for (const p of parts as Array<Record<string, unknown>>) {
      const convs = await db.select('conversations').fields('*').where('id = ?', [p.conversation_id]);
      if (convs.length === 0) continue;
      const participants = await db.select('conversation_participants').fields('*').where('conversation_id = ?', [p.conversation_id]);
      const userIds = participants.map((pp: Record<string, unknown>) => pp.user_id);
      const msgs = await db.select('messages').fields('*').where('conversation_id = ?', [p.conversation_id]).orderBy('created_at', 'DESC').limit(1);
      results.push({
        id: p.conversation_id,
        participants: userIds,
        participantNames: userIds,
        lastMessage: msgs.length > 0 ? (msgs[0] as Record<string, unknown>).content : '',
        lastMessageAt: (msgs.length > 0 ? (msgs[0] as Record<string, unknown>).created_at : (convs[0] as Record<string, unknown>).created_at) || '',
        unread: 0,
      });
    }
    return NextResponse.json({ conversations: results });
  } catch (e) {
    console.error('GET convs:', e);
    return NextResponse.json({ error: '服务器错误' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const user = await getUser(req);
  if (!user) return NextResponse.json({ error: '未登录' }, { status: 401 });
  try {
    const { friendId } = await req.json();
    if (!friendId) return NextResponse.json({ error: '缺少好友ID' }, { status: 400 });
    const myParts = await db.select('conversation_participants').fields('*').where('user_id = ?', [user.id]);
    for (const p of myParts as Array<Record<string, unknown>>) {
      const other = await db.select('conversation_participants').fields('*').where('conversation_id = ? AND user_id = ?', [p.conversation_id, friendId]);
      if (other.length > 0) return NextResponse.json({ conversationId: p.conversation_id });
    }
    const cid = generateId();
    await db.insert('conversations', { id: cid, created_at: new Date().toISOString() });
    await db.insert('conversation_participants', { conversation_id: cid, user_id: user.id });
    await db.insert('conversation_participants', { conversation_id: cid, user_id: friendId });
    return NextResponse.json({ conversationId: cid }, { status: 201 });
  } catch (e) {
    console.error('POST conv:', e);
    return NextResponse.json({ error: '服务器错误' }, { status: 500 });
  }
}
