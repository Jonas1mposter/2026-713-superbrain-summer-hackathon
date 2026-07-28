'use client';

import { useState, useEffect } from 'react';
import { Users, MessageCircle, MapPin, User, Heart, LogOut } from 'lucide-react';
import type { ParentProfile } from '@/types/community';
import { authApi, profileApi } from '@/lib/api-client';
import { saveProfile as syncLocalProfile, getMyProfile } from '@/lib/community-storage';
import { CHINA_CITIES } from '@/lib/china-cities';
import AuthPage from '@/components/AuthPage';
import NearbyFamilies from '@/components/community/NearbyFamilies';
import DiscussionBoard from '@/components/community/DiscussionBoard';
import ChatSystem from '@/components/community/ChatSystem';

type Tab = 'nearby' | 'discussion' | 'friends';

export default function CommunityPage() {
  const [activeTab, setActiveTab] = useState<Tab>('nearby');
  const [myProfile, setMyProfile] = useState<ParentProfile | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [showSetup, setShowSetup] = useState(false);
  const [nickname, setNickname] = useState('');
  const [city, setCity] = useState('');
  const [district, setDistrict] = useState('');
  const [childAgeRange, setChildAgeRange] = useState('');
  const [childDiagnosis, setChildDiagnosis] = useState('');
  const [bio, setBio] = useState('');
  const [contactPref, setContactPref] = useState('');
  const [avatar, setAvatar] = useState('');
  const [pendingChatFriend, setPendingChatFriend] = useState<ParentProfile | null>(null);

  const loadProfile = async () => {
    const res = await profileApi.get();
    if (res.data?.profile) {
      const p = res.data.profile as Record<string, string>;
      const profile: ParentProfile = {
        id: p.id, nickname: p.nickname, city: p.city, district: p.district || '',
        childAgeRange: p.child_age_range || '未填写', childDiagnosis: p.child_diagnosis || '未填写',
        bio: p.bio || '还没有介绍自己', contactPreference: p.contact_preference || '平台聊天',
        avatar: p.avatar || '', createdAt: p.created_at,
      };
      setMyProfile(profile);
      setAvatar(p.avatar || '');
      syncLocalProfile(profile);
      if (!p.nickname || !p.city) setShowSetup(true);
    }
  };

  useEffect(() => {
    const loggedIn = authApi.isLoggedIn();
    setIsAuthenticated(loggedIn);
    if (loggedIn) {
      // 先从 localStorage 同步读取（立即显示，不等待网络）
      const localProfile = getMyProfile();
      if (localProfile) {
        setMyProfile(localProfile);
        setNickname(localProfile.nickname);
        setCity(localProfile.city);
        setAvatar(localProfile.avatar || '');
      }
      // 再从 API 异步更新
      loadProfile();
    }
    setAuthChecked(true);
  }, []);

  const handleAuthSuccess = () => {
    setIsAuthenticated(true);
    loadProfile();
  };

  const handleLogout = () => {
    authApi.logout();
    setIsAuthenticated(false);
    setMyProfile(null);
  };

  const handleSaveProfile = async () => {
    if (!nickname.trim() || !city.trim()) return;
    const storedToken = typeof window !== 'undefined' ? localStorage.getItem('resonance_token') : null;
    const res = await profileApi.save({
      nickname: nickname.trim(), city: city.trim(), district: district.trim(),
      childAgeRange: childAgeRange || '未填写', childDiagnosis: childDiagnosis || '未填写',
      bio: bio.trim() || '还没有介绍自己', contactPreference: contactPref || '平台聊天',
      token: storedToken || '',
    });
    if (res.data?.profile) {
      const p = res.data.profile as Record<string, string>;
      const synced: ParentProfile = {
        id: p.id, nickname: p.nickname, city: p.city, district: p.district || '',
        childAgeRange: p.child_age_range || '未填写', childDiagnosis: p.child_diagnosis || '未填写',
        bio: p.bio || '还没有介绍自己', contactPreference: p.contact_preference || '平台聊天',
        avatar: avatar || '', createdAt: p.created_at,
      };
      setMyProfile(synced);
      // 同步到 localStorage 确保子组件能找到档案
      syncLocalProfile(synced);
      setShowSetup(false);
    }
  };

  if (!authChecked) {
    return <div className="max-w-2xl mx-auto px-4 py-16 text-center text-stone-400">加载中…</div>;
  }

  if (!isAuthenticated) {
    return <AuthPage onSuccess={handleAuthSuccess} />;
  }

  const ageRanges = ['2-4岁', '4-6岁', '6-8岁', '8-12岁', '12-16岁', '16岁以上'];

  const tabs: { key: Tab; label: string; icon: React.ElementType; emoji: string }[] = [
    { key: 'nearby', label: '附近家庭', icon: Users, emoji: '🏘️' },
    { key: 'discussion', label: '分享广场', icon: MessageCircle, emoji: '💬' },
    { key: 'friends', label: '消息', icon: Users, emoji: '💬' },
  ];

  return (
    <div className="max-w-2xl mx-auto px-4 py-6 sm:py-10">
      <h1 className="text-2xl font-bold text-stone-900 mb-1">守望</h1>
      <p className="text-sm text-stone-400 mb-4">找到身边的同行者，你不是一个人在路上。</p>

      <div className="bg-sky-50 rounded-2xl border border-sky-100 p-3 mb-6">
        <p className="text-sm text-sky-700">💡 使用说明：这里需要手机号登录才能使用。登录后你的资料、帖子、好友和聊天记录都会云端保存，换设备登录同一账号也能找回。「附近家庭」找同城家长，「分享广场」发帖交流，「好友」私聊。</p>
      </div>

      <div className="bg-gradient-to-br from-emerald-50 to-teal-50 rounded-2xl border border-emerald-100 p-4 mb-6">
        <p className="text-xs text-emerald-600 font-medium mb-2">🌐 在我们的身边</p>
        <div className="grid sm:grid-cols-2 gap-3">
          <div className="bg-white/70 rounded-xl p-3">
            <p className="text-sm text-stone-700 leading-relaxed">
              <span className="font-medium text-emerald-700">上海的"星妈下午茶"</span>
              <br /><span className="text-xs text-stone-500">四位自闭症妈妈从微信群相识，现在每周末轮流在家办下午茶，孩子一起玩，大人一起聊。三年了。</span>
            </p>
          </div>
          <div className="bg-white/70 rounded-xl p-3">
            <p className="text-sm text-stone-700 leading-relaxed">
              <span className="font-medium text-emerald-700">北京的"爸爸群"</span>
              <br /><span className="text-xs text-stone-500">十几个自闭症儿童的父亲，每月一次深夜烧烤摊聚会。不谈干预方法，只谈"你今天过得怎么样"。</span>
            </p>
          </div>
        </div>
        <p className="text-xs text-emerald-500 mt-3 italic">这些故事都从"你好，我也在这个城市"开始。</p>
      </div>

      {myProfile && !showSetup && (
        <div className="bg-white rounded-2xl border border-stone-200 p-4 mb-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-emerald-100 flex items-center justify-center overflow-hidden shrink-0">
                {myProfile.avatar ? (
                  <img src={myProfile.avatar} alt="" className="w-full h-full object-cover" />
                ) : (
                  <User className="w-5 h-5 text-emerald-600" />
                )}
              </div>
              <div>
                <p className="font-medium text-stone-800">{myProfile.nickname}</p>
                <p className="text-xs text-stone-400 flex items-center gap-1">
                  <MapPin className="w-3 h-3" />{myProfile.city}{myProfile.district ? ' · ' + myProfile.district : ''}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <button onClick={() => { setNickname(myProfile.nickname); setCity(myProfile.city); setDistrict(myProfile.district); setChildAgeRange(myProfile.childAgeRange); setChildDiagnosis(myProfile.childDiagnosis); setBio(myProfile.bio); setContactPref(myProfile.contactPreference); setAvatar(myProfile.avatar || ''); setShowSetup(true); }}
                className="text-xs text-stone-400 hover:text-emerald-600 transition-colors" type="button">编辑</button>
              <button onClick={() => { authApi.logout(); setIsAuthenticated(false); setMyProfile(null); }}
                className="text-xs text-stone-400 hover:text-red-500 transition-colors" type="button">退出登录</button>
            </div>
          </div>
        </div>
      )}

      {showSetup && (
        <div className="bg-white rounded-2xl border border-emerald-200 p-4 mb-6 space-y-3">
          <h3 className="font-bold text-stone-800 flex items-center gap-2">
            <Heart className="w-4 h-4 text-emerald-500" />{myProfile ? '编辑我的档案' : '建立我的档案'}
          </h3>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-stone-500 block mb-1">昵称 *</label>
              <input value={nickname} onChange={e => setNickname(e.target.value)} placeholder="怎么称呼你？" className="w-full px-3 py-2 rounded-lg border border-stone-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-200" />
            </div>
            <div>
              <label className="text-xs text-stone-500 block mb-1">孩子年龄</label>
              <select value={childAgeRange} onChange={e => setChildAgeRange(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-stone-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-200 bg-white">
                <option value="">请选择</option>
                {ageRanges.map(r => <option key={r} value={r}>{r}</option>)}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-stone-500 block mb-1">城市 *</label>
              <select value={city} onChange={e => setCity(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-stone-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-200 bg-white">
                <option value="">请选择</option>
                {CHINA_CITIES.map(g => (
                  <optgroup key={g.province} label={g.province}>
                    {g.cities.map(c => <option key={c} value={c}>{c}</option>)}
                  </optgroup>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs text-stone-500 block mb-1">区/县</label>
              <input value={district} onChange={e => setDistrict(e.target.value)} placeholder="如：朝阳区" className="w-full px-3 py-2 rounded-lg border border-stone-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-200" />
            </div>
          </div>
          {/* 头像上传 */}
          <div>
            <label className="text-xs text-stone-500 block mb-2">头像照片</label>
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-full bg-emerald-100 flex items-center justify-center overflow-hidden shrink-0 border-2 border-stone-200">
                {avatar ? (
                  <img src={avatar} alt="" className="w-full h-full object-cover" />
                ) : (
                  <User className="w-7 h-7 text-emerald-600" />
                )}
              </div>
              <div className="flex-1">
                <label className="block w-full">
                  <span className="block text-xs text-emerald-600 font-medium cursor-pointer hover:text-emerald-700 border border-emerald-200 rounded-lg px-3 py-1.5 text-center">
                    {avatar ? '更换照片' : '上传照片'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={e => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () => setAvatar(reader.result as string);
                      reader.readAsDataURL(file);
                    }}
                  />
                </label>
                <p className="text-xs text-stone-400 mt-1">支持 jpg/png，照片仅自己可见</p>
              </div>
            </div>
          </div>

          <div>
            <label className="text-xs text-stone-500 block mb-1">诊断情况（可选）</label>
            <input value={childDiagnosis} onChange={e => setChildDiagnosis(e.target.value)} placeholder='如：中度自闭症，或"还在评估中"' className="w-full px-3 py-2 rounded-lg border border-stone-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-200" />
          </div>
          <div>
            <label className="text-xs text-stone-500 block mb-1">一句话介绍</label>
            <textarea value={bio} onChange={e => setBio(e.target.value)} placeholder="让大家了解你和孩子…" className="w-full min-h-[50px] p-3 rounded-lg border border-stone-200 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-emerald-200" />
            <p className="text-xs text-stone-400 mt-1">💡 例如：<span className="text-stone-500">"孩子四岁，刚确诊两个月，希望能和有经验的家长聊聊。"</span></p>
          </div>
          <div>
            <label className="text-xs text-stone-500 block mb-1">愿意怎样被联系？</label>
            <div className="flex gap-1.5 flex-wrap">
              {['平台聊天', '先平台后加微信', '线下见面', '先线上熟悉再说'].map(opt => (
                <button key={opt} onClick={() => setContactPref(opt)} className={`px-3 py-1.5 rounded-full text-xs border transition-all ${contactPref === opt ? 'bg-emerald-50 border-emerald-300 text-emerald-700' : 'bg-stone-50 border-transparent text-stone-400 hover:bg-stone-100'}`} type="button">{opt}</button>
              ))}
            </div>
          </div>
          <div className="flex gap-2 pt-1">
            {myProfile && <button onClick={() => setShowSetup(false)} className="flex-1 py-2 text-sm text-stone-500 hover:bg-stone-50 rounded-xl" type="button">取消</button>}
            <button onClick={handleSaveProfile} disabled={!nickname.trim() || !city.trim()} className="flex-1 py-2.5 bg-emerald-500 text-white text-sm font-medium rounded-xl hover:bg-emerald-600 disabled:opacity-30 transition-all" type="button">保存</button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-3 gap-2.5 mb-8">
        {tabs.map(({ key, label, emoji }) => (
          <button key={key} onClick={() => setActiveTab(key)}
            className={`flex flex-col items-center gap-1 p-4 rounded-2xl border-2 text-sm font-bold transition-all active:scale-95 ${activeTab === key ? 'border-emerald-300 bg-emerald-50 text-emerald-700 shadow-sm' : 'border-transparent bg-stone-100 text-stone-400 hover:bg-stone-200'}`}
            type="button"><span className="text-2xl">{emoji}</span><span>{label}</span></button>
        ))}
      </div>

      {activeTab === 'nearby' && <NearbyFamilies myProfile={myProfile} onStartChat={(friend) => { setPendingChatFriend(friend); setActiveTab('friends'); }} />}
      {activeTab === 'discussion' && <DiscussionBoard myProfile={myProfile} />}
      {activeTab === 'friends' && <ChatSystem myProfile={myProfile} startChatWith={pendingChatFriend} onChatStarted={() => setPendingChatFriend(null)} />}
    </div>
  );
}
