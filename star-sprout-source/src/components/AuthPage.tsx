'use client';

import { useState } from 'react';
import { LogIn, UserPlus, Eye, EyeOff, Phone, MessageCircle } from 'lucide-react';
import { authApi } from '@/lib/api-client';
import { CHINA_CITIES } from '@/lib/china-cities';

interface AuthPageProps { onSuccess: () => void; }

export default function AuthPage({ onSuccess }: AuthPageProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [phone, setPhone] = useState('');
  const [nickname, setNickname] = useState('');
  const [city, setCity] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    setError('');
    const ph = phone.trim();
    if (!ph || ph.length < 11) { setError('请输入正确的手机号'); return; }
    if (!password || password.length < 6) { setError('密码至少6位'); return; }
    if (mode === 'register') {
      if (!nickname.trim()) { setError('请输入昵称'); return; }
      if (!city.trim()) { setError('请输入城市'); return; }
    }

    setLoading(true);
    try {
      const result = mode === 'login'
        ? await authApi.login({ nickname: ph, password })  // phone 作为 identifier
        : await authApi.register({ nickname: nickname.trim(), city: city.trim(), password, phone: ph });

      if (result.error) { setError(result.error); setLoading(false); return; }
      if (result.data?.token) {
        const { setToken } = await import('@/lib/api-client');
        setToken(result.data.token);
        onSuccess();
      }
    } catch { setError('网络错误'); }
    setLoading(false);
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-stone-50 px-4">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <span className="text-4xl">🌱</span>
          <h1 className="text-2xl font-bold text-stone-900 mt-2">守望社区</h1>
          <p className="text-sm text-stone-400 mt-1">{mode === 'login' ? '手机号登录' : '创建新账号'}</p>
        </div>

        <div className="bg-white rounded-2xl border border-stone-200 p-6 space-y-4 shadow-sm">
          {/* 模式切换 */}
          <div className="flex bg-stone-100 rounded-xl p-1">
            {[
              { key: 'login' as const, label: '登录', icon: LogIn },
              { key: 'register' as const, label: '注册', icon: UserPlus },
            ].map(({ key, label, icon: Icon }) => (
              <button key={key} onClick={() => { setMode(key); setError(''); }}
                className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-sm font-medium transition-all ${mode === key ? 'bg-white text-emerald-700 shadow-sm' : 'text-stone-500'}`}
                type="button">{Icon && <Icon className="w-4 h-4" />}{label}</button>
            ))}
          </div>

          {/* 手机号 */}
          <div>
            <label className="text-xs font-medium text-stone-600 block mb-1">手机号</label>
            <div className="relative">
              <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-400" />
              <input value={phone} onChange={e => setPhone(e.target.value.replace(/\D/g, '').slice(0, 11))}
                placeholder="输入手机号" type="tel" autoComplete="tel"
                className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-stone-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-200" />
            </div>
          </div>

          {/* 昵称 + 城市（仅注册） */}
          {mode === 'register' && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-medium text-stone-600 block mb-1">昵称</label>
                <input value={nickname} onChange={e => setNickname(e.target.value)}
                  placeholder="你的名字" autoComplete="username"
                  className="w-full px-3 py-2.5 rounded-xl border border-stone-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-200" />
              </div>
              <div>
                <label className="text-xs font-medium text-stone-600 block mb-1">城市</label>
                <select value={city} onChange={e => setCity(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-stone-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-200 bg-white">
                  <option value="">请选择</option>
                  {CHINA_CITIES.map(({ province, cities }) => (
                    <optgroup key={province} label={province}>
                      {cities.map(c => <option key={c} value={c}>{c}</option>)}
                    </optgroup>
                  ))}
                </select>
              </div>
            </div>
          )}

          {/* 密码 */}
          <div>
            <label className="text-xs font-medium text-stone-600 block mb-1">密码</label>
            <div className="relative">
              <input type={showPw ? 'text' : 'password'} value={password}
                onChange={e => setPassword(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleSubmit()}
                placeholder="至少6位" autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                className="w-full px-3 py-2.5 pr-10 rounded-xl border border-stone-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-200" />
              <button onClick={() => setShowPw(!showPw)} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400" type="button">
                {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {error && <div className="bg-red-50 rounded-xl border border-red-100 p-3"><p className="text-sm text-red-600">{error}</p></div>}

          <button onClick={handleSubmit} disabled={loading}
            className="w-full py-3 bg-emerald-500 text-white rounded-xl font-medium hover:bg-emerald-600 disabled:opacity-40 transition-all text-sm" type="button">
            {loading ? '请稍候…' : mode === 'login' ? '登录' : '注册'}
          </button>
        </div>

        <p className="text-xs text-stone-400 text-center mt-4">
          {mode === 'register' ? '已有账号？' : '没有账号？'}
          <button onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(''); }}
            className="text-emerald-600 font-medium ml-1" type="button">
            {mode === 'register' ? '去登录' : '去注册'}
          </button>
        </p>
      </div>
    </div>
  );
}
