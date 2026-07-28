import { NextRequest, NextResponse } from 'next/server';
import { db, generateId, generateToken } from '@/lib/db';

async function getUser(req: NextRequest) {
  const auth = req.headers.get('authorization');
  if (!auth?.startsWith('Bearer ')) return null;
  const token = auth.slice(7);
  const rows = await db.select('profiles').fields('*').where('token = ?', [token]);
  return rows[0] || null;
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const listCity = searchParams.get('city');

  // 列出指定城市的用户（公开，不需要登录）
  if (listCity) {
    const rows = await db.select('profiles').fields('id', 'nickname', 'city', 'district', 'child_age_range', 'child_diagnosis', 'bio', 'contact_preference', 'avatar', 'created_at')
      .where('city = ?', [listCity]).limit(50);
    return NextResponse.json({ profiles: rows });
  }

  const user = await getUser(req);
  if (!user) return NextResponse.json({ error: '未登录' }, { status: 401 });
  return NextResponse.json({ profile: user });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { nickname, city, district, childAgeRange, childDiagnosis, bio, contactPreference, token } = body;
    if (!nickname || !city) return NextResponse.json({ error: '昵称和城市为必填' }, { status: 400 });

    if (token) {
      const existing = await db.select('profiles').fields('*').where('token = ?', [token]);
      if (existing.length > 0) {
        await db.update('profiles', {
          nickname, city, district: district || '', child_age_range: childAgeRange || '',
          child_diagnosis: childDiagnosis || '', bio: bio || '', contact_preference: contactPreference || '',
        }, 'token = ?', [token]);
        const updated = await db.select('profiles').fields('*').where('token = ?', [token]);
        return NextResponse.json({ profile: updated[0] });
      }
    }

    const id = generateId();
    const newToken = generateToken();
    await db.insert('profiles', {
      id, nickname, city, district: district || '', child_age_range: childAgeRange || '',
      child_diagnosis: childDiagnosis || '', bio: bio || '', contact_preference: contactPreference || '',
      token: newToken, password_hash: '', created_at: new Date().toISOString(),
    });
    const created = await db.select('profiles').fields('*').where('id = ?', [id]);
    return NextResponse.json({ profile: created[0] }, { status: 201 });
  } catch (e) {
    console.error('Profile:', e);
    return NextResponse.json({ error: '服务器错误' }, { status: 500 });
  }
}
