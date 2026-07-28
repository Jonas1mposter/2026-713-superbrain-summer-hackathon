'use client';

import { useState, useEffect } from 'react';
import { MapPin, User, MessageCircle, Filter } from 'lucide-react';
import type { ParentProfile } from '@/types/community';
import { sendFriendRequest, acceptFriendRequest, getOrCreateConversation, getPendingRequests, sendMessage, getFriends as getLocalFriends, DEMO_PROFILES } from '@/lib/community-storage';
import { profileApi } from '@/lib/api-client';
import SparkTip from '@/components/SparkTip';
import UserProfileModal from './UserProfileModal';

interface NearbyFamiliesProps {
  myProfile: ParentProfile | null;
  onStartChat?: (friend: ParentProfile) => void;
}

export default function NearbyFamilies({ myProfile, onStartChat }: NearbyFamiliesProps) {
  const [nearby, setNearby] = useState<ParentProfile[]>([]);
  const [filterCity, setFilterCity] = useState('');
  const [showConnect, setShowConnect] = useState<string | null>(null);
  const [connectMsg, setConnectMsg] = useState('');
  const [viewProfile, setViewProfile] = useState<ParentProfile | null>(null);

  // 加载同城用户（优先 API，降级用演示数据）
  useEffect(() => {
    (async () => {
      if (myProfile && myProfile.city) {
        setFilterCity(myProfile.city);
        const res = await profileApi.listByCity(myProfile.city);
        if (res.data?.profiles && (res.data.profiles as unknown[]).length > 0) {
          const profiles = (res.data.profiles as unknown[]).map((p: unknown) => {
            const r = p as Record<string, string>;
            return {
              id: r.id, nickname: r.nickname, city: r.city, district: r.district || '',
              childAgeRange: r.child_age_range || '', childDiagnosis: r.child_diagnosis || '',
              bio: r.bio || '', contactPreference: r.contact_preference || '',
              avatar: r.avatar || '', createdAt: r.created_at || '',
            } as ParentProfile;
          }).filter(p => p.id !== myProfile.id);
          setNearby(profiles);
          return;
        }
      }
      // 降级：演示数据
      setNearby(DEMO_PROFILES.filter(p => !myProfile || p.id !== myProfile.id));
    })();
  }, [myProfile]);

  const handleFilter = async (city: string) => {
    setFilterCity(city);
    if (!city) {
      // 全部城市：重新加载当前用户的同城
      if (myProfile?.city) {
        const res = await profileApi.listByCity(myProfile.city);
        if (res.data?.profiles) setNearby((res.data.profiles as ParentProfile[]).filter(p => p.id !== myProfile?.id));
      } else {
        setNearby(DEMO_PROFILES);
      }
    } else {
      const res = await profileApi.listByCity(city);
      if (res.data?.profiles) setNearby((res.data.profiles as ParentProfile[]).filter(p => p.id !== myProfile?.id));
      else setNearby(DEMO_PROFILES.filter(p => p.city === city));
    }
  };

  // 城市列表
  const cities = [...new Set(nearby.map(p => p.city))].sort();

  // 年龄段颜色
  const ageColor = (range: string) => {
    if (range.includes('2-4')) return 'bg-pink-50 text-pink-700';
    if (range.includes('4-6')) return 'bg-purple-50 text-purple-700';
    if (range.includes('6-8')) return 'bg-blue-50 text-blue-700';
    if (range.includes('8-12')) return 'bg-green-50 text-green-700';
    if (range.includes('12-16')) return 'bg-amber-50 text-amber-700';
    return 'bg-stone-50 text-stone-600';
  };

  return (
    <div className="space-y-4">
      {/* 未设置档案提示 */}
      {!myProfile && (
        <div className="bg-amber-50 rounded-2xl border border-amber-100 p-3">
          <p className="text-sm text-amber-700">💡 先在上方建立你的档案，才能看到附近和你同城的家庭。</p>
        </div>
      )}

      <SparkTip
        tipId="nearby-how-to-connect"
        title="找到同城家长"
        desc="这些是和你在同一座城市的家长。点击「打招呼」发送好友请求，对方接受后就能私聊了。"
        example="你好！我也在北京朝阳区，孩子年龄也差不多，希望可以认识一下~"
        trigger={nearby.length > 0}
      />

      {/* 城市筛选 */}
      {cities.length > 1 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <Filter className="w-4 h-4 text-stone-400 shrink-0" />
          {['全部', ...cities].map(city => (
            <button
              key={city}
              onClick={() => handleFilter(city === '全部' ? '' : city)}
              className={`px-3 py-1 rounded-full text-xs whitespace-nowrap transition-all ${
                (city === '全部' && !filterCity) || city === filterCity
                  ? 'bg-emerald-500 text-white'
                  : 'bg-stone-100 text-stone-500 hover:bg-stone-200'
              }`}
              type="button"
            >
              {city}
            </button>
          ))}
        </div>
      )}

      {/* 家庭列表 */}
      <div className="space-y-3">
        {nearby.length === 0 && (
          <div className="text-center py-12">
            <MapPin className="w-10 h-10 text-stone-200 mx-auto mb-3" />
            <p className="text-stone-400 text-sm">这个城市还没有其他家庭。分享链接，邀请更多家长加入。</p>
          </div>
        )}

        {nearby.map(profile => (
          <div key={profile.id} className="bg-white rounded-xl border border-stone-100 p-4
                                          hover:border-emerald-200 transition-colors">
            <div className="flex items-start justify-between mb-2">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setViewProfile(profile)}
                  className="w-9 h-9 rounded-full bg-emerald-100 flex items-center justify-center hover:ring-2 ring-emerald-300 transition-all shrink-0 overflow-hidden"
                  type="button" title={`查看 ${profile.nickname} 的主页`}
                >
                  {profile.avatar ? (
                    <img src={profile.avatar} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <User className="w-4 h-4 text-emerald-600" />
                  )}
                </button>
                <div>
                  <button onClick={() => setViewProfile(profile)} className="hover:text-emerald-600 transition-colors" type="button">
                    <p className="font-medium text-stone-800 text-sm">{profile.nickname}</p>
                  </button>
                  <p className="text-xs text-stone-400 flex items-center gap-1">
                    <MapPin className="w-3 h-3" />
                    {profile.city} · {profile.district}
                  </p>
                </div>
              </div>
              <span className={`text-xs px-2 py-0.5 rounded-full ${ageColor(profile.childAgeRange)}`}>
                {profile.childAgeRange}
              </span>
            </div>

            <p className="text-sm text-stone-600 mb-2">{profile.bio}</p>

            <div className="flex items-center justify-between">
              <span className="text-xs text-stone-400">
                {profile.childDiagnosis} · {profile.contactPreference}
              </span>

              {myProfile && profile.id !== myProfile.id && (
                <button
                  onClick={() => setShowConnect(showConnect === profile.id ? null : profile.id)}
                  className="flex items-center gap-1 px-3 py-1.5 bg-emerald-500 text-white rounded-full
                             text-xs hover:bg-emerald-600 transition-all"
                  type="button"
                >
                  <MessageCircle className="w-3 h-3" />
                  打招呼
                </button>
              )}
            </div>

            {/* 连接消息 */}
            {showConnect === profile.id && (
              <div className="mt-3 pt-3 border-t border-stone-100 space-y-2">
                <textarea
                  value={connectMsg}
                  onChange={e => setConnectMsg(e.target.value)}
                  placeholder={`给${profile.nickname}发一条消息…`}
                  className="w-full min-h-[50px] p-2.5 rounded-lg border border-stone-200 text-sm resize-none
                             focus:outline-none focus:ring-2 focus:ring-emerald-200"
                />

                {/* 打招呼示例 */}
                <div className="space-y-1">
                  <p className="text-[10px] text-stone-400">不知道怎么开头？试试这些：</p>
                  {[
                    `你好，我也在${profile.city}，孩子年龄也差不多。想认识一下~`,
                    `看到你的介绍很感动。我家孩子也是${profile.childDiagnosis || '类似情况'}，如果有空可以聊聊吗？`,
                    `你好！我刚搬到${profile.city}，在找同城的家长朋友。可以认识你吗？`,
                  ].map((tpl, i) => (
                    <button
                      key={i}
                      onClick={() => setConnectMsg(tpl)}
                      className="block w-full text-left text-xs text-stone-500 hover:text-emerald-600
                                 bg-stone-50 hover:bg-emerald-50 rounded-lg px-2.5 py-1.5
                                 transition-colors border border-transparent hover:border-emerald-100"
                      type="button"
                    >
                      💬 {tpl}
                    </button>
                  ))}
                </div>

                <div className="flex gap-2">
                  <button
                    onClick={() => { setShowConnect(null); setConnectMsg(''); }}
                    className="flex-1 py-1.5 text-xs text-stone-500 hover:bg-stone-50 rounded-lg"
                    type="button"
                  >
                    取消
                  </button>
                  <button
                    onClick={() => {
                      if (!connectMsg.trim() || !myProfile) return;
                      const msg = connectMsg.trim();
                      // 发送好友请求
                      sendFriendRequest(myProfile.id, myProfile.nickname, profile.id, profile.nickname, msg);
                      // 自动接受（己方）+ 创建对话 + 把打招呼作为首条聊天消息
                      const pending = getPendingRequests().find(r => r.fromId === myProfile.id && r.toId === profile.id);
                      if (pending) {
                        acceptFriendRequest(pending.id);
                        const conv = getOrCreateConversation(profile.id, profile.nickname, myProfile.id, myProfile.nickname);
                        sendMessage(conv.id, msg, myProfile.id, myProfile.nickname);
                      }
                      setShowConnect(null); setConnectMsg('');
                    }}
                    disabled={!connectMsg.trim()}
                    className="flex-1 py-1.5 bg-emerald-500 text-white text-xs rounded-lg
                               hover:bg-emerald-600 disabled:opacity-30 transition-all"
                    type="button"
                  >
                    发送
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* 用户主页弹窗 */}
      {viewProfile && (
        <UserProfileModal
          profile={viewProfile}
          alreadyFriend={myProfile ? getLocalFriends().some(f => f.id === viewProfile.id) : false}
          onClose={() => setViewProfile(null)}
          onChat={() => {
            if (!myProfile) return;
            const greeting = '你好！通过守望认识你~';
            // 如果已经是好友，直接打开聊天
            if (getLocalFriends().some(f => f.id === viewProfile.id)) {
              onStartChat?.(viewProfile);
            } else {
              // 自动发送+接受好友请求，发送首条消息，然后打开聊天
              sendFriendRequest(myProfile.id, myProfile.nickname, viewProfile.id, viewProfile.nickname, greeting);
              const pending = getPendingRequests().find(r => r.fromId === myProfile.id && r.toId === viewProfile.id);
              if (pending) {
                acceptFriendRequest(pending.id);
                const conv = getOrCreateConversation(viewProfile.id, viewProfile.nickname, myProfile.id, myProfile.nickname);
                sendMessage(conv.id, greeting, myProfile.id, myProfile.nickname);
              }
              onStartChat?.(viewProfile);
            }
            setViewProfile(null);
          }}
          onAddFriend={() => {
            if (myProfile) {
              sendFriendRequest(myProfile.id, myProfile.nickname, viewProfile.id, viewProfile.nickname, '你好，想认识你！');
            }
            setViewProfile(null);
          }}
        />
      )}
    </div>
  );
}
