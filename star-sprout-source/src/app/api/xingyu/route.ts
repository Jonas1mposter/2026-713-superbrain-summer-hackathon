import { NextRequest, NextResponse } from 'next/server';
import { db, generateId } from '@/lib/db';

async function getUser(req: NextRequest) {
  const auth = req.headers.get('authorization');
  if (!auth?.startsWith('Bearer ')) return null;
  const token = auth.slice(7);
  const rows = await db.select('profiles').fields('*').where('token = ?', [token]);
  return rows[0] || null;
}

const VALID_KINDS = ['glimmer', 'sensory', 'connection', 'goodday'];

// GET /api/xingyu?kind=glimmer  -> 该用户此类记录，按创建时间倒序
export async function GET(req: NextRequest) {
  const user = await getUser(req);
  if (!user) return NextResponse.json({ error: '未登录' }, { status: 401 });

  const kind = req.nextUrl.searchParams.get('kind');
  if (!kind || !VALID_KINDS.includes(kind)) {
    return NextResponse.json({ error: '无效的类型' }, { status: 400 });
  }

  const rows = await db.select('xingyu_records').fields('*')
    .where('user_id = ? AND kind = ?', [user.id as string, kind])
    .orderBy('created_at', 'DESC');

  const records = rows.map(r => ({ ...JSON.parse(r.data as string), id: r.id }));
  return NextResponse.json({ records });
}

// POST /api/xingyu { kind, record } -> 新建一条记录
export async function POST(req: NextRequest) {
  const user = await getUser(req);
  if (!user) return NextResponse.json({ error: '未登录' }, { status: 401 });

  try {
    const body = await req.json();
    const { kind, record } = body;
    if (!kind || !VALID_KINDS.includes(kind) || !record) {
      return NextResponse.json({ error: '参数错误' }, { status: 400 });
    }

    const id = record.id || generateId();
    const createdAt = record.createdAt || new Date().toISOString();
    const toStore = { ...record, id };

    await db.insert('xingyu_records', {
      id,
      user_id: user.id as string,
      kind,
      data: JSON.stringify(toStore),
      created_at: createdAt,
      updated_at: new Date().toISOString(),
    });

    return NextResponse.json({ record: toStore }, { status: 201 });
  } catch (e) {
    console.error('Xingyu POST:', e);
    return NextResponse.json({ error: '服务器错误' }, { status: 500 });
  }
}

// PUT /api/xingyu { kind, id, updates } -> 更新一条记录（如 connection 的确定度）
export async function PUT(req: NextRequest) {
  const user = await getUser(req);
  if (!user) return NextResponse.json({ error: '未登录' }, { status: 401 });

  try {
    const body = await req.json();
    const { kind, id, updates } = body;
    if (!kind || !id || !updates) {
      return NextResponse.json({ error: '参数错误' }, { status: 400 });
    }

    const rows = await db.select('xingyu_records').fields('*')
      .where('id = ? AND user_id = ?', [id, user.id as string]);
    if (rows.length === 0) return NextResponse.json({ error: '记录不存在' }, { status: 404 });

    const current = JSON.parse(rows[0].data as string);
    const merged = { ...current, ...updates, updatedAt: new Date().toISOString() };

    await db.update('xingyu_records', {
      data: JSON.stringify(merged),
      updated_at: new Date().toISOString(),
    }, 'id = ? AND user_id = ?', [id, user.id as string]);

    return NextResponse.json({ record: merged });
  } catch (e) {
    console.error('Xingyu PUT:', e);
    return NextResponse.json({ error: '服务器错误' }, { status: 500 });
  }
}

// DELETE /api/xingyu?id=xxx
export async function DELETE(req: NextRequest) {
  const user = await getUser(req);
  if (!user) return NextResponse.json({ error: '未登录' }, { status: 401 });

  const id = req.nextUrl.searchParams.get('id');
  if (!id) return NextResponse.json({ error: '缺少 id' }, { status: 400 });

  await db.delete('xingyu_records', 'id = ? AND user_id = ?', [id, user.id as string]);
  return NextResponse.json({ success: true });
}
