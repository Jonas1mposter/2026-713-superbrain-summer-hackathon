import { NextRequest, NextResponse } from 'next/server';
import { db, generateToken } from '@/lib/db';
import { verifyPassword } from '@/lib/auth';

export async function POST(req: NextRequest) {
  try {
    const { nickname, password } = await req.json();
    if (!nickname || !password) return NextResponse.json({ error: '请输入手机号和密码' }, { status: 400 });

    // 支持手机号或昵称登录
    const byPhone = await db.select('profiles').fields('*').where('phone = ?', [nickname]);
    const byName = byPhone.length === 0 ? await db.select('profiles').fields('*').where('nickname = ?', [nickname]) : [];
    const result = byPhone.length > 0 ? byPhone : byName;
    if (result.length === 0) return NextResponse.json({ error: '账号或密码不正确' }, { status: 401 });

    const user = result[0];
    if (!user.password_hash) return NextResponse.json({ error: '该账号未设置密码' }, { status: 401 });
    if (!verifyPassword(password, user.password_hash as string)) return NextResponse.json({ error: '昵称或密码不正确' }, { status: 401 });

    const token = generateToken();
    await db.update('profiles', { token }, 'id = ?', [user.id]);

    return NextResponse.json({
      profile: { id: user.id, nickname: user.nickname, city: user.city, token },
      token,
    });
  } catch (e) {
    console.error('Login:', e);
    return NextResponse.json({ error: '登录失败' }, { status: 500 });
  }
}
