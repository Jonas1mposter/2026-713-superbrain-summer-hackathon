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
    const { searchParams } = new URL(req.url);
    if (searchParams.get('type') === 'requests') {
      const received = await db.select('friend_requests').fields('*').where('to_id = ? AND status = ?', [user.id, 'pending']);
      const sent = await db.select('friend_requests').fields('*').where('from_id = ? AND status = ?', [user.id, 'pending']);
      return NextResponse.json({ received, sent });
    }

    const friendRows = await db.select('friends').fields('*').where('user_id = ?', [user.id]);
    const friendIds = friendRows.map((r: Record<string, unknown>) => r.friend_id);
    const profiles: unknown[] = [];
    for (const fid of friendIds) {
      const p = await db.select('profiles').fields('id', 'nickname', 'city', 'district', 'child_age_range', 'child_diagnosis', 'bio', 'contact_preference').where('id = ?', [fid]);
      if (p.length > 0) profiles.push(p[0]);
    }
    return NextResponse.json({ friends: profiles });
  } catch (e) {
    console.error('GET friends:', e);
    return NextResponse.json({ error: '服务器错误' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const user = await getUser(req);
  if (!user) return NextResponse.json({ error: '未登录' }, { status: 401 });
  try {
    const { toId, toNickname, message } = await req.json();
    if (!toId) return NextResponse.json({ error: '缺少目标用户' }, { status: 400 });
    const existing = await db.select('friends').fields('*').where('user_id = ? AND friend_id = ?', [user.id, toId]);
    if (existing.length > 0) return NextResponse.json({ error: '已经是好友' }, { status: 409 });
    const pending = await db.select('friend_requests').fields('*').where('from_id = ? AND to_id = ? AND status = ?', [user.id, toId, 'pending']);
    if (pending.length > 0) return NextResponse.json({ error: '已发送过请求' }, { status: 409 });

    const id = generateId();
    await db.insert('friend_requests', {
      id, from_id: user.id, from_nickname: user.nickname,
      to_id: toId, to_nickname: toNickname,
      message: message || '', status: 'pending',
      created_at: new Date().toISOString(),
    });
    return NextResponse.json({ ok: true, requestId: id }, { status: 201 });
  } catch (e) {
    console.error('POST friend request:', e);
    return NextResponse.json({ error: '服务器错误' }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  const user = await getUser(req);
  if (!user) return NextResponse.json({ error: '未登录' }, { status: 401 });
  try {
    const { requestId, action } = await req.json();
    const reqs = await db.select('friend_requests').fields('*').where('id = ?', [requestId]);
    if (reqs.length === 0) return NextResponse.json({ error: '请求不存在' }, { status: 404 });
    const fr = reqs[0] as Record<string, unknown>;
    if (fr.to_id !== user.id) return NextResponse.json({ error: '无权操作' }, { status: 403 });

    if (action === 'accept') {
      await db.update('friend_requests', { status: 'accepted' }, 'id = ?', [requestId]);
      await db.insert('friends', { user_id: fr.from_id, friend_id: fr.to_id, created_at: new Date().toISOString() });
      await db.insert('friends', { user_id: fr.to_id, friend_id: fr.from_id, created_at: new Date().toISOString() });
      return NextResponse.json({ ok: true, status: 'accepted' });
    }
    if (action === 'decline') {
      await db.update('friend_requests', { status: 'declined' }, 'id = ?', [requestId]);
      return NextResponse.json({ ok: true, status: 'declined' });
    }
    return NextResponse.json({ error: '无效操作' }, { status: 400 });
  } catch (e) {
    console.error('PUT friend request:', e);
    return NextResponse.json({ error: '服务器错误' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const user = await getUser(req);
  if (!user) return NextResponse.json({ error: '未登录' }, { status: 401 });
  const { searchParams } = new URL(req.url);
  const friendId = searchParams.get('id');
  if (!friendId) return NextResponse.json({ error: '缺少好友ID' }, { status: 400 });
  await db.delete('friends', 'user_id = ? AND friend_id = ?', [user.id, friendId]);
  await db.delete('friends', 'user_id = ? AND friend_id = ?', [friendId, user.id]);
  return NextResponse.json({ ok: true });
}
