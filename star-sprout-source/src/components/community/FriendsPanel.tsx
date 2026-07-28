'use client';

import { useState, useEffect, useRef } from 'react';
import { User, UserPlus, MessageCircle, Check, X, Send, ArrowLeft, Clock, Users } from 'lucide-react';
import type { ParentProfile, FriendRequest, Conversation, ChatMessage } from '@/types/community';
import {
  getPendingRequests, getSentRequests,
  acceptFriendRequest, declineFriendRequest, getFriends, removeFriend,
  getOrCreateConversation, sendMessage, getMessages, getConversations,
  markConversationRead,
} from '@/lib/community-storage';
import SparkTip from '@/components/SparkTip';

interface FriendsPanelProps {
  myProfile: ParentProfile | null;
}

export default function FriendsPanel({ myProfile }: FriendsPanelProps) {
  const [pendingReqs, setPendingReqs] = useState<FriendRequest[]>([]);
  const [sentReqs, setSentReqs] = useState<FriendRequest[]>([]);
  const [friends, setFriends] = useState<ParentProfile[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeChat, setActiveChat] = useState<string | null>(null); // conversationId
  const [chatFriend, setChatFriend] = useState<ParentProfile | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [newMsg, setNewMsg] = useState('');
  const [view, setView] = useState<'list' | 'chat'>('list');
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!myProfile) return;
    refresh();
    // Poll for new messages every 3 seconds
    const interval = setInterval(refresh, 3000);
    return () => clearInterval(interval);
  }, [myProfile]);

  const refresh = () => {
    if (!myProfile) return;
    setPendingReqs(getPendingRequests().filter(r => r.toId === myProfile.id));
    setSentReqs(getSentRequests());
    setFriends(getFriends());
    setConversations(getConversations());
  };

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages]);

  // ===== 好友操作 =====

  const handleAccept = (req: FriendRequest) => {
    acceptFriendRequest(req.id);
    // Create a conversation automatically when friend is accepted
    getOrCreateConversation(req.fromId, req.fromNickname);
    refresh();
  };

  const handleDecline = (req: FriendRequest) => {
    declineFriendRequest(req.id);
    refresh();
  };

  const handleRemoveFriend = (friendId: string) => {
    removeFriend(friendId);
    refresh();
  };

  // ===== 聊天操作 =====

  const openChat = (friend: ParentProfile) => {
    const conv = getOrCreateConversation(friend.id, friend.nickname);
    markConversationRead(conv.id);
    setActiveChat(conv.id);
    setChatFriend(friend);
    setChatMessages(getMessages(conv.id));
    setView('chat');
    refresh();
  };

  const openConversation = (conv: Conversation) => {
    const friendId = conv.participants.find(p => p !== myProfile?.id) || '';
    const friendName = conv.participantNames.find((_, i) => conv.participants[i] !== myProfile?.id) || '';
    const friend: ParentProfile = friends.find(f => f.id === friendId) || {
      id: friendId, nickname: friendName, city: '', district: '',
      childAgeRange: '', childDiagnosis: '', bio: '', contactPreference: '', avatar: '', createdAt: '',
    };
    markConversationRead(conv.id);
    setActiveChat(conv.id);
    setChatFriend(friend);
    setChatMessages(getMessages(conv.id));
    setView('chat');
    refresh();
  };

  const handleSendMsg = () => {
    if (!newMsg.trim() || !activeChat) return;
    sendMessage(activeChat, newMsg.trim());
    setChatMessages(getMessages(activeChat));
    setNewMsg('');
    refresh();
  };

  // ===== 未读总数 =====
  const totalUnread = conversations.reduce((s, c) => s + (c.unread || 0), 0);

  if (!myProfile) {
    return (
      <div className="text-center py-12">
        <Users className="w-10 h-10 text-stone-200 mx-auto mb-3" />
        <p className="text-stone-400 text-sm">先建立你的档案，才能使用好友功能。</p>
      </div>
    );
  }

  // ===== 聊天视图 =====
  if (view === 'chat' && chatFriend && activeChat) {
    return (
      <div className="space-y-3">
        {/* 聊天头 */}
        <div className="flex items-center gap-3 bg-white rounded-xl border border-stone-100 p-3">
          <button onClick={() => { setView('list'); refresh(); }}
            className="p-1 text-stone-400 hover:text-stone-600" type="button">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="w-9 h-9 rounded-full bg-emerald-100 flex items-center justify-center">
            <User className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="flex-1">
            <p className="font-medium text-stone-800 text-sm">{chatFriend.nickname}</p>
            <p className="text-xs text-stone-400">{chatFriend.city} · {chatFriend.childDiagnosis || chatFriend.bio}</p>
          </div>
        </div>

        {/* 消息列表 */}
        <div className="bg-white rounded-xl border border-stone-100 p-4 min-h-[350px] max-h-[400px] overflow-y-auto space-y-2">
          {chatMessages.length === 0 && (
            <p className="text-center text-xs text-stone-400 py-12">还没有消息，打个招呼吧。</p>
          )}
          {chatMessages.map(msg => {
            const isMe = msg.senderId === myProfile.id;
            return (
              <div key={msg.id} className={`flex ${isMe ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[75%] rounded-2xl px-3.5 py-2.5 text-sm ${
                  isMe
                    ? 'bg-emerald-500 text-white rounded-br-md'
                    : 'bg-stone-100 text-stone-700 rounded-bl-md'
                }`}>
                  <p>{msg.content}</p>
                  <p className={`text-[10px] mt-0.5 ${isMe ? 'text-emerald-100' : 'text-stone-400'}`}>
                    {new Date(msg.createdAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}
                  </p>
                </div>
              </div>
            );
          })}
          <div ref={messagesEndRef} />
        </div>

        {/* 输入框 */}
        <div className="flex gap-2">
          <input
            value={newMsg}
            onChange={e => setNewMsg(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') handleSendMsg(); }}
            placeholder="输入消息…"
            className="flex-1 px-4 py-2.5 rounded-full border border-stone-200 text-sm
                       focus:outline-none focus:ring-2 focus:ring-emerald-200"
            autoFocus
          />
          <button
            onClick={handleSendMsg}
            disabled={!newMsg.trim()}
            className="px-5 py-2.5 bg-emerald-500 text-white rounded-full text-sm font-medium
                       hover:bg-emerald-600 disabled:opacity-30 transition-all"
            type="button"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  // ===== 好友列表视图 =====
  return (
    <div className="space-y-4">
      {/* 星火提示 */}
      <SparkTip
        tipId="friends-how-to-use"
        title="好友系统"
        desc="从「附近家庭」打招呼添加好友，在这里查看请求、和好友聊天。收到新消息时会有红点提示。"
        example="接受好友请求后，点击「发消息」即可开始私聊。"
        trigger={!!myProfile}
      />

      {/* 未读提示 */}
      {totalUnread > 0 && (
        <div className="bg-emerald-50 rounded-2xl border border-emerald-100 p-3 flex items-center justify-between">
          <p className="text-sm text-emerald-700 font-medium">
            📬 {totalUnread} 条未读消息
          </p>
          <span className="text-xs text-emerald-500">{pendingReqs.length} 个好友请求待处理</span>
        </div>
      )}

      {/* 好友请求 — 收到的 */}
      {pendingReqs.length > 0 && (
        <div className="bg-white rounded-xl border border-amber-100 p-4">
          <h4 className="flex items-center gap-2 text-sm font-medium text-amber-700 mb-3">
            <UserPlus className="w-4 h-4" />
            收到的好友请求 ({pendingReqs.length})
          </h4>
          <div className="space-y-2">
            {pendingReqs.map(req => (
              <div key={req.id} className="flex items-center justify-between p-3 bg-amber-50 rounded-xl">
                <div>
                  <p className="text-sm font-medium text-stone-700">{req.fromNickname}</p>
                  <p className="text-xs text-stone-500 mt-0.5">{req.message}</p>
                  <p className="text-xs text-stone-400 mt-0.5 flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    {new Date(req.createdAt).toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' })}
                  </p>
                </div>
                <div className="flex gap-1.5 shrink-0">
                  <button onClick={() => handleAccept(req)}
                    className="p-2 bg-emerald-500 text-white rounded-full hover:bg-emerald-600 transition-colors"
                    type="button" title="接受">
                    <Check className="w-4 h-4" />
                  </button>
                  <button onClick={() => handleDecline(req)}
                    className="p-2 bg-stone-200 text-stone-500 rounded-full hover:bg-stone-300 transition-colors"
                    type="button" title="拒绝">
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 已发送的请求 */}
      {sentReqs.length > 0 && (
        <div className="bg-white rounded-xl border border-stone-100 p-4">
          <h4 className="text-sm font-medium text-stone-500 mb-2">已发送的请求 ({sentReqs.length})</h4>
          <div className="space-y-1">
            {sentReqs.map(req => (
              <div key={req.id} className="flex items-center gap-2 text-sm text-stone-400">
                <Clock className="w-3 h-3" />
                <span>{req.toNickname}</span>
                <span className="text-xs">— 等待回应</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 最近对话 */}
      {conversations.length > 0 && (
        <div className="bg-white rounded-xl border border-stone-100 p-4">
          <h4 className="flex items-center gap-2 text-sm font-medium text-stone-600 mb-3">
            <MessageCircle className="w-4 h-4" />
            最近对话
          </h4>
          <div className="space-y-1">
            {conversations.map(conv => {
              const otherName = conv.participantNames.find((_, i) => conv.participants[i] !== myProfile.id) || '';
              return (
                <button key={conv.id}
                  onClick={() => openConversation(conv)}
                  className="w-full flex items-center justify-between p-3 rounded-xl hover:bg-stone-50 transition-colors text-left"
                  type="button">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-full bg-emerald-100 flex items-center justify-center relative">
                      <User className="w-4 h-4 text-emerald-600" />
                      {conv.unread > 0 && (
                        <span className="absolute -top-1 -right-1 w-4 h-4 bg-red-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center">
                          {conv.unread}
                        </span>
                      )}
                    </div>
                    <div>
                      <p className="text-sm font-medium text-stone-700">{otherName}</p>
                      <p className="text-xs text-stone-400 truncate max-w-[180px]">
                        {conv.lastMessage || '还没有消息'}
                      </p>
                    </div>
                  </div>
                  <span className="text-xs text-stone-400 shrink-0">
                    {new Date(conv.lastMessageAt).toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' })}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 好友列表 */}
      {friends.length > 0 && (
        <div className="bg-white rounded-xl border border-stone-100 p-4">
          <h4 className="flex items-center gap-2 text-sm font-medium text-stone-600 mb-3">
            <Users className="w-4 h-4" />
            我的好友 ({friends.length})
          </h4>
          <div className="space-y-1">
            {friends.map(friend => (
              <div key={friend.id}
                className="flex items-center justify-between p-3 rounded-xl hover:bg-stone-50 transition-colors">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-full bg-emerald-100 flex items-center justify-center">
                    <User className="w-4 h-4 text-emerald-600" />
                  </div>
                  <div>
                    <p className="text-sm font-medium text-stone-700">{friend.nickname}</p>
                    <p className="text-xs text-stone-400">{friend.city} · {friend.childAgeRange}</p>
                  </div>
                </div>
                <div className="flex gap-1">
                  <button onClick={() => openChat(friend)}
                    className="p-2 text-emerald-600 hover:bg-emerald-50 rounded-full transition-colors"
                    type="button" title="发消息">
                    <MessageCircle className="w-4 h-4" />
                  </button>
                  <button onClick={() => handleRemoveFriend(friend.id)}
                    className="p-2 text-stone-300 hover:text-red-400 hover:bg-red-50 rounded-full transition-colors"
                    type="button" title="删除好友">
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {friends.length === 0 && conversations.length === 0 && pendingReqs.length === 0 && (
        <div className="text-center py-16">
          <Users className="w-12 h-12 text-stone-200 mx-auto mb-4" />
          <p className="text-stone-400 text-sm mb-2">还没有好友</p>
          <p className="text-stone-400 text-xs">
            去「附近家庭」找到同城的家长，发送好友请求吧。
          </p>
        </div>
      )}
    </div>
  );
}
