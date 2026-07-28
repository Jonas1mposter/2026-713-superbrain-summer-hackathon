import { NextRequest, NextResponse } from 'next/server';
import { db, generateId } from '@/lib/db';

async function getUser(req: NextRequest) {
  const auth = req.headers.get('authorization');
  if (!auth?.startsWith('Bearer ')) return null;
  const rows = await db.select('profiles').fields('*').where('token = ?', [auth.slice(7)]);
  return rows[0] || null;
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: convId } = await params;
  const user = await getUser(req);
  if (!user) return NextResponse.json({ error: '未登录' }, { status: 401 });

  const msgs = await db.select('messages').fields('*').where('conversation_id = ?', [convId]).orderBy('created_at', 'ASC');
  return NextResponse.json({ messages: msgs });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: convId } = await params;
  const user = await getUser(req);
  if (!user) return NextResponse.json({ error: '未登录' }, { status: 401 });

  try {
    const { content } = await req.json();
    if (!content) return NextResponse.json({ error: '消息不能为空' }, { status: 400 });

    const id = generateId();
    await db.insert('messages', {
      id, conversation_id: convId, sender_id: user.id,
      sender_nickname: user.nickname, content: content.trim(),
      created_at: new Date().toISOString(),
    });
    return NextResponse.json({ ok: true, messageId: id }, { status: 201 });
  } catch (e) {
    console.error('POST msg:', e);
    return NextResponse.json({ error: '服务器错误' }, { status: 500 });
  }
}
