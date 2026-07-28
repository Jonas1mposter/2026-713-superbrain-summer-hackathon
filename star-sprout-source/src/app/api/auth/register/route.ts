import { NextRequest, NextResponse } from 'next/server';
import { db, generateId, generateToken } from '@/lib/db';
import { hashPassword } from '@/lib/auth';

export async function POST(req: NextRequest) {
  try {
    const { nickname, city, password, phone } = await req.json();
    if (!nickname || !city || !password) return NextResponse.json({ error: '昵称、城市和密码为必填项' }, { status: 400 });
    if (password.length < 6) return NextResponse.json({ error: '密码至少需要6个字符' }, { status: 400 });
    if (phone && phone.length < 11) return NextResponse.json({ error: '请输入正确的手机号' }, { status: 400 });

    // 检查手机号/昵称是否已注册
    if (phone) {
      const existPhone = await db.select('profiles').fields('*').where('phone = ?', [phone]);
      if (existPhone.length > 0) return NextResponse.json({ error: '该手机号已注册' }, { status: 409 });
    }

    const id = generateId();
    const token = generateToken();
    const pwHash = hashPassword(password);

    await db.insert('profiles', {
      id, nickname, city, phone: phone || '', district: '', child_age_range: '',
      child_diagnosis: '', bio: '', contact_preference: '',
      token, password_hash: pwHash, created_at: new Date().toISOString(),
    });

    return NextResponse.json({ profile: { id, nickname, city, token }, token }, { status: 201 });
  } catch (e) {
    console.error('Register:', e);
    return NextResponse.json({ error: '注册失败', detail: (e as Error).message }, { status: 500 });
  }
}
