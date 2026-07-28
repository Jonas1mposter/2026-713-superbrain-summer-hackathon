import { NextRequest, NextResponse } from 'next/server';
import { db, generateId } from '@/lib/db';

async function getUser(req: NextRequest) {
  const auth = req.headers.get('authorization');
  if (!auth?.startsWith('Bearer ')) return null;
  const token = auth.slice(7);
  const rows = await db.select('profiles').fields('*').where('token = ?', [token]);
  return rows[0] || null;
}

export async function GET(req: NextRequest) {
  const user = await getUser(req);
  if (!user) return NextResponse.json({ error: '未登录' }, { status: 401 });

  const rows = await db.select('observations').fields('*').where('user_id = ?', [user.id]).orderBy('created_at', 'DESC');
  const observations = rows.map(r => ({
    id: r.id,
    content: r.content,
    createdAt: r.created_at,
    tags: r.tags ? JSON.parse(r.tags as string) : [],
    aiAnalysis: r.ai_analysis ? JSON.parse(r.ai_analysis as string) : undefined,
    isAnalyzing: !!r.is_analyzing,
  }));
  return NextResponse.json({ observations });
}

export async function POST(req: NextRequest) {
  const user = await getUser(req);
  if (!user) return NextResponse.json({ error: '未登录' }, { status: 401 });

  const body = await req.json();
  const { content } = body;
  if (!content || !content.trim()) return NextResponse.json({ error: '内容不能为空' }, { status: 400 });

  const id = generateId();
  const createdAt = new Date().toISOString();
  await db.insert('observations', {
    id, user_id: user.id, content, created_at: createdAt, tags: JSON.stringify([]), ai_analysis: null, is_analyzing: 1,
  });

  return NextResponse.json({
    observation: { id, content, createdAt, tags: [], isAnalyzing: true },
  }, { status: 201 });
}

export async function PUT(req: NextRequest) {
  const user = await getUser(req);
  if (!user) return NextResponse.json({ error: '未登录' }, { status: 401 });

  const body = await req.json();
  const { id, aiAnalysis } = body;
  if (!id) return NextResponse.json({ error: '缺少 id' }, { status: 400 });

  await db.update('observations', {
    ai_analysis: JSON.stringify(aiAnalysis), is_analyzing: 0,
  }, 'id = ? AND user_id = ?', [id, user.id]);

  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const user = await getUser(req);
  if (!user) return NextResponse.json({ error: '未登录' }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');
  if (!id) return NextResponse.json({ error: '缺少 id' }, { status: 400 });

  await db.delete('observations', 'id = ? AND user_id = ?', [id, user.id]);
  return NextResponse.json({ ok: true });
}
