'use client';
// ===== 聊天系统 — 微信风格布局 =====

import { useState, useEffect, useRef } from 'react';
import {
  User, MessageCircle, Send, Search, ChevronLeft,
  UserPlus, Check, X, Clock,
} from 'lucide-react';
import type { ParentProfile, FriendRequest, Conversation, ChatMessage } from '@/types/community';
import {
  getPendingRequests, getSentRequests,
  acceptFriendRequest, declineFriendRequest, getFriends, removeFriend,
  getOrCreateConversation, sendMessage, getMessages, getConversations, markConversationRead,
} from '@/lib/community-storage';
import { friendsApi, conversationsApi } from '@/lib/api-client';
import SparkTip from '@/components/SparkTip';

interface ChatSystemProps {
  myProfile: ParentProfile | null;
  startChatWith?: ParentProfile | null;
  onChatStarted?: () => void;
}

type View = 'list' | 'chat' | 'requests';

export default function ChatSystem({ myProfile, startChatWith, onChatStarted }: ChatSystemProps) {
  const [friends, setFriends] = useState<ParentProfile[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeChat, setActiveChat] = useState<Conversation | null>(null);
  const [activeFriend, setActiveFriend] = useState<ParentProfile | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [newMsg, setNewMsg] = useState('');
  const [view, setView] = useState<View>('list');
  const [searchTerm, setSearchTerm] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // 好友请求
  const [pendingReqs, setPendingReqs] = useState<FriendRequest[]>([]);
  const [sentReqs, setSentReqs] = useState<FriendRequest[]>([]);

  useEffect(() => {
    if (!myProfile) return;
    refresh();
    // 1.5s 轮询（准实时同步）
    const interval = setInterval(refresh, 1500);
    return () => clearInterval(interval);
  }, [myProfile]);

  // 从主页跳转过来时自动打开聊天
  useEffect(() => {
    if (startChatWith && myProfile) {
      openChat(startChatWith);
      onChatStarted?.();
    }
  }, [startChatWith, myProfile]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages]);

  const refresh = async () => {
    if (!myProfile) return;
    // 优先 API，降级 localStorage
    try {
      const [frRes, cvRes] = await Promise.all([
        friendsApi.getRequests(),
        conversationsApi.list(),
      ]);
      if (frRes.data?.received) setPendingReqs((frRes.data.received as FriendRequest[]).filter(r => r.toId === myProfile.id));
      if (frRes.data?.sent) setSentReqs(frRes.data.sent as FriendRequest[]);
      if (cvRes.data?.conversations) setConversations(cvRes.data.conversations as Conversation[]);

      const fRes = await friendsApi.list();
      if (fRes.data?.friends) setFriends(fRes.data.friends as ParentProfile[]);
    } catch {
      // fallback to localStorage
      setPendingReqs(getPendingRequests().filter(r => r.toId === myProfile.id));
      setSentReqs(getSentRequests());
      setFriends(getFriends());
      setConversations(getConversations(myProfile?.id));
    }
  };

  // ===== 好友请求 =====
  const handleAccept = (req: FriendRequest) => {
    acceptFriendRequest(req.id);
    getOrCreateConversation(req.fromId, req.fromNickname, myProfile!.id, myProfile!.nickname);
    refresh();
  };

  const handleDecline = (req: FriendRequest) => {
    declineFriendRequest(req.id);
    refresh();
  };

  // ===== 聊天 =====
  const openChat = (friend: ParentProfile) => {
    const conv = getOrCreateConversation(friend.id, friend.nickname, myProfile!.id, myProfile!.nickname);
    if (myProfile) markConversationRead(conv.id, myProfile.id);
    setActiveChat(conv);
    setActiveFriend(friend);
    setChatMessages(getMessages(conv.id));
    setView('chat');
  };

  const openConvFromList = (conv: Conversation) => {
    const fid = conv.participants.find(p => p !== myProfile?.id) || '';
    const fname = conv.participantNames.find((_, i) => conv.participants[i] !== myProfile?.id) || '';
    const friend = friends.find(f => f.id === fid) || {
      id: fid, nickname: fname, city: '', district: '', childAgeRange: '', childDiagnosis: '', bio: '', contactPreference: '', avatar: '', createdAt: '',
    } as ParentProfile;
    // 标记已读
    if (myProfile) markConversationRead(conv.id, myProfile.id);
    setActiveChat(conv);
    setActiveFriend(friend);
    setChatMessages(getMessages(conv.id));
    setView('chat');
  };

  const handleSend = async () => {
    if (!newMsg.trim() || !activeChat || !myProfile) return;
    const msg = {
      id: 'm_' + Date.now().toString(36),
      conversationId: activeChat.id,
      senderId: myProfile.id,
      senderNickname: myProfile.nickname,
      content: newMsg.trim(),
      createdAt: new Date().toISOString(),
    };
    // 同时写 localStorage + API
    sendMessage(activeChat.id, newMsg.trim(), myProfile.id, myProfile.nickname);
    try { await conversationsApi.sendMessage(activeChat.id, newMsg.trim()); } catch { /* API fail, localStorage works */ }
    setChatMessages(prev => [...prev, msg]);
    setNewMsg('');
    refresh();
  };

  const goBack = () => {
    setView('list');
    setActiveChat(null);
    setActiveFriend(null);
    refresh();
  };

  if (!myProfile) return <div className="text-center py-12 text-stone-400">请先完善档案</div>;

  // ===== 聊天视图 =====
  if (view === 'chat' && activeFriend && activeChat) {
    return (
      <div className="flex flex-col h-[70vh] sm:h-[600px] bg-white rounded-2xl border border-stone-200 overflow-hidden">
        {/* 聊天头部 */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-stone-100 bg-white shrink-0">
          <button onClick={goBack} className="p-1 -ml-1 text-stone-400 hover:text-stone-600 sm:hidden" type="button">
            <ChevronLeft className="w-5 h-5" />
          </button>
          <div className="w-9 h-9 rounded-full bg-emerald-100 flex items-center justify-center shrink-0">
            <User className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-stone-800 truncate">{activeFriend.nickname}</p>
            <p className="text-xs text-stone-400 truncate">{activeFriend.city} · {activeFriend.childAgeRange}</p>
          </div>
          <button onClick={goBack} className="hidden sm:block text-xs text-stone-400 hover:text-stone-600" type="button">
            返回列表
          </button>
        </div>

        {/* 消息列表 */}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3 bg-stone-50">
          {chatMessages.length === 0 && (
            <div className="text-center py-16 text-stone-400">
              <MessageCircle className="w-10 h-10 mx-auto mb-3 opacity-30" />
              <p className="text-sm">还没有消息</p>
              <p className="text-xs mt-1">发一条消息打个招呼吧</p>
            </div>
          )}
          {chatMessages.map((msg, i) => {
            const isMe = msg.senderId === myProfile.id;
            const showTime = i === 0 ||
              new Date(msg.createdAt).getTime() - new Date(chatMessages[i - 1].createdAt).getTime() > 300000;

            return (
              <div key={msg.id}>
                {showTime && (
                  <p className="text-center text-xs text-stone-400 mb-2 mt-1">
                    {new Date(msg.createdAt).toLocaleString('zh-CN', {
                      month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
                    })}
                  </p>
                )}
                <div className={`flex ${isMe ? 'justify-end' : 'justify-start'}`}>
                  {!isMe && (
                    <div className="w-7 h-7 rounded-full bg-emerald-100 flex items-center justify-center shrink-0 mr-2 self-end">
                      <User className="w-3.5 h-3.5 text-emerald-600" />
                    </div>
                  )}
                  <div className={`max-w-[75%] sm:max-w-[65%] px-3.5 py-2.5 text-sm leading-relaxed ${
                    isMe
                      ? 'bg-emerald-500 text-white rounded-2xl rounded-br-md'
                      : 'bg-white text-stone-700 rounded-2xl rounded-bl-md shadow-sm'
                  }`}>
                    <p className="break-words">{msg.content}</p>
                  </div>
                  {isMe && (
                    <div className="w-7 h-7 rounded-full bg-amber-100 flex items-center justify-center shrink-0 ml-2 self-end">
                      <User className="w-3.5 h-3.5 text-amber-600" />
                    </div>
                  )}
                </div>
              </div>
            );
          })}
          <div ref={messagesEndRef} />
        </div>

        {/* 输入栏 */}
        <div className="flex items-center gap-2 px-4 py-3 border-t border-stone-100 bg-white shrink-0">
          <input
            value={newMsg}
            onChange={e => setNewMsg(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') handleSend(); }}
            placeholder="输入消息…"
            className="flex-1 px-4 py-2.5 bg-stone-50 rounded-full border border-stone-200 text-sm
                       focus:outline-none focus:ring-2 focus:ring-emerald-200"
          />
          <button
            onClick={handleSend}
            disabled={!newMsg.trim()}
            className="p-2.5 bg-emerald-500 text-white rounded-full hover:bg-emerald-600 disabled:opacity-30 transition-all shrink-0"
            type="button"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  // ===== 好友请求视图 =====
  if (view === 'requests') {
    return (
      <div className="bg-white rounded-2xl border border-stone-200 overflow-hidden">
        <div className="flex items-center gap-3 px-4 py-3 border-b border-stone-100">
          <button onClick={() => setView('list')} className="p-1 -ml-1 text-stone-400 hover:text-stone-600" type="button">
            <ChevronLeft className="w-5 h-5" />
          </button>
          <h3 className="text-sm font-semibold text-stone-700">好友请求</h3>
          {pendingReqs.length > 0 && (
            <span className="w-5 h-5 bg-red-500 text-white text-xs rounded-full flex items-center justify-center">{pendingReqs.length}</span>
          )}
        </div>

        <div className="divide-y divide-stone-50 max-h-[500px] overflow-y-auto">
          {pendingReqs.length === 0 && sentReqs.length === 0 && (
            <div className="text-center py-16 text-stone-400">
              <UserPlus className="w-10 h-10 mx-auto mb-3 opacity-30" />
              <p className="text-sm">暂无好友请求</p>
            </div>
          )}

          {pendingReqs.map(req => (
            <div key={req.id} className="flex items-center justify-between px-4 py-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-amber-50 flex items-center justify-center">
                  <User className="w-5 h-5 text-amber-500" />
                </div>
                <div>
                  <p className="text-sm font-medium text-stone-700">{req.fromNickname}</p>
                  <p className="text-xs text-stone-400 mt-0.5">{req.message || '请求添加你为好友'}</p>
                </div>
              </div>
              <div className="flex gap-2 shrink-0">
                <button onClick={() => handleAccept(req)} className="px-3 py-1.5 bg-emerald-500 text-white text-xs rounded-full hover:bg-emerald-600" type="button">接受</button>
                <button onClick={() => handleDecline(req)} className="px-3 py-1.5 bg-stone-100 text-stone-500 text-xs rounded-full hover:bg-stone-200" type="button">拒绝</button>
              </div>
            </div>
          ))}

          {sentReqs.map(req => (
            <div key={req.id} className="flex items-center gap-3 px-4 py-3">
              <div className="w-10 h-10 rounded-full bg-stone-50 flex items-center justify-center">
                <Clock className="w-5 h-5 text-stone-300" />
              </div>
              <div>
                <p className="text-sm text-stone-500">{req.toNickname}</p>
                <p className="text-xs text-stone-400">等待回应…</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // ===== 好友列表（主视图）=====
  const filteredFriends = searchTerm
    ? friends.filter(f => f.nickname.includes(searchTerm) || f.city.includes(searchTerm))
    : friends;

  const requestCount = pendingReqs.length;

  return (
    <div className="space-y-3">
      <SparkTip
        tipId="chat-how-to-use"
        title="聊天系统"
        desc="从「附近家庭」打招呼添加好友后，在这里和他们聊天。收到新消息会有红点提示。"
        example="点击好友即可进入聊天窗口，消息会自动保存。"
        trigger={!!myProfile}
      />

      {/* 统计行 */}
      <div className="flex items-center gap-3">
        <div className="flex-1 relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-400" />
          <input
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            placeholder="搜索好友…"
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-stone-200 text-sm bg-white
                       focus:outline-none focus:ring-2 focus:ring-emerald-200"
          />
        </div>
        <button
          onClick={() => setView('requests')}
          className="relative px-4 py-2.5 rounded-xl border border-stone-200 bg-white text-sm text-stone-600 hover:bg-stone-50 transition-colors shrink-0"
          type="button"
        >
          <UserPlus className="w-4 h-4" />
          {requestCount > 0 && (
            <span className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-red-500 text-white text-xs rounded-full flex items-center justify-center">
              {requestCount}
            </span>
          )}
        </button>
      </div>

      {/* 对话列表 */}
      <div className="bg-white rounded-2xl border border-stone-200 overflow-hidden divide-y divide-stone-50">
        {conversations.length === 0 && friends.length === 0 && (
          <div className="text-center py-16 text-stone-400">
            <MessageCircle className="w-12 h-12 mx-auto mb-4 opacity-30" />
            <p className="text-sm mb-1">还没有好友或对话</p>
            <p className="text-xs">去「附近家庭」找到同城家长，发送好友请求吧</p>
          </div>
        )}

        {conversations.map(conv => {
          const otherId = conv.participants.find(p => p !== myProfile.id) || '';
          const otherName = conv.participantNames.find((_, i) => conv.participants[i] !== myProfile.id) || '好友';
          const friend = friends.find(f => f.id === otherId);
          return (
            <button
              key={conv.id}
              onClick={() => openConvFromList(conv)}
              className="w-full flex items-center gap-3 px-4 py-3 hover:bg-stone-50 transition-colors text-left"
              type="button"
            >
              <div className="relative shrink-0">
                <div className="w-11 h-11 rounded-full bg-emerald-100 flex items-center justify-center">
                  <User className="w-5 h-5 text-emerald-600" />
                </div>
                {conv.unread > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 w-5 h-5 bg-red-500 text-white text-[10px] rounded-full flex items-center justify-center">
                    {conv.unread}
                  </span>
                )}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium text-stone-700 truncate">{otherName}</p>
                  <span className="text-xs text-stone-400 shrink-0 ml-2">
                    {conv.lastMessageAt ? new Date(conv.lastMessageAt).toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' }) : ''}
                  </span>
                </div>
                <p className="text-xs text-stone-400 truncate mt-0.5">{conv.lastMessage || '还没有消息'}</p>
                {friend && <p className="text-xs text-stone-400 truncate mt-0.5">{friend.city} · {friend.childAgeRange}</p>}
              </div>
            </button>
          );
        })}

        {/* 有好友但没有对话的 */}
        {friends.filter(f => !conversations.some(c => c.participants.includes(f.id))).map(friend => (
          <button
            key={friend.id}
            onClick={() => openChat(friend)}
            className="w-full flex items-center gap-3 px-4 py-3 hover:bg-stone-50 transition-colors text-left"
            type="button"
          >
            <div className="w-11 h-11 rounded-full bg-stone-100 flex items-center justify-center shrink-0">
              <User className="w-5 h-5 text-stone-400" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-stone-700 truncate">{friend.nickname}</p>
              <p className="text-xs text-stone-400 truncate mt-0.5">{friend.city} · 发消息开始聊天</p>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
