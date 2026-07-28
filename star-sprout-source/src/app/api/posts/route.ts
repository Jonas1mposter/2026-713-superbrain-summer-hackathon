import { NextRequest, NextResponse } from 'next/server';
import { db, generateId } from '@/lib/db';

async function getUser(req: NextRequest) {
  const auth = req.headers.get('authorization');
  if (!auth?.startsWith('Bearer ')) return null;
  const rows = await db.select('profiles').fields('*').where('token = ?', [auth.slice(7)]);
  return rows[0] || null;
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const tag = searchParams.get('tag');
    const city = searchParams.get('city');
    let posts = await db.select('posts').fields('*').orderBy('created_at', 'DESC').limit(50);

    if (tag && tag !== '全部') posts = posts.filter((p: Record<string, unknown>) => p.tag === tag);
    if (city && city !== '全部') posts = posts.filter((p: Record<string, unknown>) => p.city === city);

    const result = await Promise.all(posts.map(async (post: Record<string, unknown>) => {
      const cmts = await db.select('comments').fields('*').where('post_id = ?', [post.id]);
      return { ...post, comments: cmts };
    }));

    return NextResponse.json({ posts: result });
  } catch (e) {
    console.error('GET posts:', e);
    return NextResponse.json({ error: '服务器错误' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const user = await getUser(req);
  if (!user) return NextResponse.json({ error: '请先创建档案' }, { status: 401 });
  try {
    const { content, tag } = await req.json();
    if (!content || !tag) return NextResponse.json({ error: '内容和标签不能为空' }, { status: 400 });
    const id = generateId();
    await db.insert('posts', {
      id, author_id: user.id, author_nickname: user.nickname,
      content, tag, city: user.city, created_at: new Date().toISOString(),
    });
    const rows = await db.select('posts').fields('*').where('id = ?', [id]);
    return NextResponse.json({ post: { ...rows[0], comments: [] } }, { status: 201 });
  } catch (e) {
    console.error('POST post:', e);
    return NextResponse.json({ error: '服务器错误' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const user = await getUser(req);
  if (!user) return NextResponse.json({ error: '请先登录' }, { status: 401 });
  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');
  if (!id) return NextResponse.json({ error: '缺少帖子ID' }, { status: 400 });
  const rows = await db.select('posts').fields('*').where('id = ? AND author_id = ?', [id, user.id]);
  if (rows.length === 0) return NextResponse.json({ error: '帖子不存在或无权删除' }, { status: 403 });
  await db.delete('comments', 'post_id = ?', [id]);
  await db.delete('posts', 'id = ?', [id]);
  return NextResponse.json({ ok: true });
}
