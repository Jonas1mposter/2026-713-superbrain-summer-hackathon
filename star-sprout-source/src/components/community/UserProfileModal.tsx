'use client';
// ===== 用户个人主页弹窗 =====

import { X, MessageCircle, UserPlus, MapPin, User } from 'lucide-react';
import type { ParentProfile } from '@/types/community';

interface UserProfileModalProps {
  profile: ParentProfile | null;
  isOwn?: boolean;
  alreadyFriend?: boolean;
  onClose: () => void;
  onChat: () => void;
  onAddFriend: () => void;
}

export default function UserProfileModal({
  profile, isOwn, alreadyFriend, onClose, onChat, onAddFriend,
}: UserProfileModalProps) {
  if (!profile) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40">
      <div
        className="bg-white rounded-2xl shadow-xl w-full max-w-sm overflow-hidden animate-in"
        onClick={e => e.stopPropagation()}
      >
        {/* 头部背景 */}
        <div className="h-24 bg-gradient-to-r from-emerald-400 to-teal-400 relative">
          <button
            onClick={onClose}
            className="absolute top-3 right-3 p-1.5 rounded-full bg-white/30 text-white hover:bg-white/50 transition-colors"
            type="button"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 头像 */}
        <div className="flex justify-center -mt-10 relative z-10">
          {profile.avatar ? (
            <img
              src={profile.avatar}
              alt={profile.nickname}
              className="w-20 h-20 rounded-full border-4 border-white shadow-md object-cover bg-white"
            />
          ) : (
            <div className="w-20 h-20 rounded-full border-4 border-white shadow-md bg-emerald-100 flex items-center justify-center">
              <User className="w-10 h-10 text-emerald-600" />
            </div>
          )}
        </div>

        {/* 信息区 */}
        <div className="px-6 pt-3 pb-6 text-center">
          <h2 className="text-xl font-bold text-stone-800">{profile.nickname}</h2>
          <p className="text-sm text-stone-400 flex items-center justify-center gap-1 mt-1">
            <MapPin className="w-3.5 h-3.5" />
            {profile.city}{profile.district ? ' · ' + profile.district : ''}
          </p>

          <div className="mt-4 space-y-2 text-left bg-stone-50 rounded-xl p-4">
            <InfoRow label="孩子年龄" value={profile.childAgeRange !== '未填写' ? profile.childAgeRange : ''} />
            <InfoRow label="诊断情况" value={profile.childDiagnosis !== '未填写' ? profile.childDiagnosis : ''} />
            <InfoRow label="联系方式" value={profile.contactPreference || ''} />
            {profile.bio && profile.bio !== '还没有介绍自己' && (
              <div className="pt-2 border-t border-stone-100">
                <p className="text-xs text-stone-400 mb-1">个人简介</p>
                <p className="text-sm text-stone-600 leading-relaxed">{profile.bio}</p>
              </div>
            )}
          </div>

          {/* 操作按钮 */}
          <div className="flex gap-3 mt-5">
            {!isOwn && (
              <>
                <button
                  onClick={onChat}
                  className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-emerald-500 text-white rounded-xl text-sm font-medium hover:bg-emerald-600 transition-colors"
                  type="button"
                >
                  <MessageCircle className="w-4 h-4" />聊天
                </button>
                {!alreadyFriend && (
                  <button
                    onClick={onAddFriend}
                    className="flex-1 flex items-center justify-center gap-2 py-2.5 bg-amber-500 text-white rounded-xl text-sm font-medium hover:bg-amber-600 transition-colors"
                    type="button"
                  >
                    <UserPlus className="w-4 h-4" />加好友
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      <style jsx>{`
        @keyframes anim-in {
          from { opacity: 0; transform: translateY(20px) scale(0.95); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
        .animate-in { animation: anim-in 0.25s ease-out; }
      `}</style>
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  if (!value) return null;
  return (
    <div className="flex justify-between text-sm">
      <span className="text-stone-400">{label}</span>
      <span className="text-stone-600">{value}</span>
    </div>
  );
}
