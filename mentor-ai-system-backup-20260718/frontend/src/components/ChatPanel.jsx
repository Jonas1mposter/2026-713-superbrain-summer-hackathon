import React, { useState, useEffect, useRef } from 'react'
import { chatApi, authApi } from '../api'
import { auth } from '../auth'

/* ============================================================
   ChatPanel — 微信风格站内即时通讯面板（移动端适配）

   Props:
     isOpen          — 控制显示/隐藏
     onClose         — 关闭回调
     initialOther    — { type:'mentor'|'student', id, name } 初始联系人
   ============================================================ */

const useIsMobile = () => {
  const [isMobile, setIsMobile] = useState(typeof window !== 'undefined' ? window.innerWidth < 768 : false)
  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 768)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return isMobile
}

export default function ChatPanel({ isOpen, onClose, initialOther, onUnreadChange }) {
  const [profile, setProfile] = useState(null)
  const [myRole, setMyRole] = useState(null)
  const [myId, setMyId] = useState(null)
  const [conversations, setConversations] = useState([])
  const [messages, setMessages] = useState([])
  const [activeConv, setActiveConv] = useState(initialOther || null)
  const [inputText, setInputText] = useState('')
  const [sending, setSending] = useState(false)
  const [loadingConv, setLoadingConv] = useState(false)
  const [loadingMsg, setLoadingMsg] = useState(false)
  const [unreadTotal, setUnreadTotal] = useState(0)
  const messagesEndRef = useRef(null)
  const pollRef = useRef(null)

  // 响应式检测
  const isMobile = useIsMobile()

  /* ---- 加载当前用户信息 ---- */
  useEffect(() => {
    if (!isOpen) return
    authApi.me().then(r => {
      setProfile(r.data.profile || {})
      setMyRole(r.data.role)
      setMyId((r.data.profile || {}).id)
    }).catch(() => {})
  }, [isOpen])

  /* ---- 消息轮询（1秒，静默）---- */
  useEffect(() => {
    if (!isOpen) return
    const poll = () => {
      if (myRole && myId && activeConv) {
        const lastId = messages.length > 0 ? Math.max(...messages.map(m => m.id)) : 0
        if (lastId > 0) {
          chatApi.messages(myRole, myId,
            activeConv.type, activeConv.id, { sinceId: lastId })
            .then(r => {
              if (r.data.messages?.length > 0) {
                setMessages(prev => [...prev, ...r.data.messages])
              }
            }).catch(() => {})
        }
      }
    }
    pollRef.current = setInterval(poll, 1000)
    return () => clearInterval(pollRef.current)
  }, [isOpen, myRole, myId, activeConv, messages.length])

  useEffect(() => {
    if (initialOther && (!activeConv || activeConv.id !== initialOther.id)) {
      setActiveConv(initialOther)
    }
  }, [initialOther])

  useEffect(() => {
    if (!myRole || !myId || !activeConv) return
    loadMessages()
  }, [myRole, myId, activeConv])

  useEffect(() => {
    if (!myRole || !myId) return
    loadConversations()
    loadUnread()
  }, [myRole, myId])

  /* ---- 会话列表 + 未读数 静默轮询（1秒）---- */
  useEffect(() => {
    if (!isOpen || !myRole || !myId) return
    const silentRefresh = () => {
      chatApi.conversations(myRole, myId)
        .then(r => setConversations(r.data.conversations || []))
        .catch(() => {})
      chatApi.unreadCount(myRole, myId)
        .then(r => {
          const count = r.data.unreadCount || 0
          setUnreadTotal(count)
          if (onUnreadChange) onUnreadChange(count)
        })
        .catch(() => {})
    }
    const timer = setInterval(silentRefresh, 1000)
    return () => clearInterval(timer)
  }, [isOpen, myRole, myId])

  const loadConversations = async () => {
    setLoadingConv(true)
    try {
      const r = await chatApi.conversations(myRole, myId)
      setConversations(r.data.conversations || [])
    } catch (e) { console.error('加载会话失败', e) }
    finally { setLoadingConv(false) }
  }

  const loadUnread = async () => {
    try {
      const r = await chatApi.unreadCount(myRole, myId)
      const count = r.data.unreadCount || 0
      setUnreadTotal(count)
      if (onUnreadChange) onUnreadChange(count)
    } catch {}
  }

  const loadMessages = async () => {
    if (!activeConv) return
    setLoadingMsg(true)
    try {
      const r = await chatApi.messages(myRole, myId,
        activeConv.type, activeConv.id, { perPage: 100 })
      setMessages(r.data.messages || [])
      // 查看消息后后端已标记已读，立即刷新会话列表和未读数
      loadConversations()
      loadUnread()
    } catch (e) { console.error('加载消息失败', e) }
    finally { setLoadingMsg(false) }
  }

  const handleSend = async () => {
    const text = inputText.trim()
    if (!text || !myRole || !myId || !activeConv || sending) return
    setSending(true)
    try {
      await chatApi.send({
        senderType: myRole,
        senderId: myId,
        receiverType: activeConv.type,
        receiverId: activeConv.id,
        content: text,
      })
      setInputText('')
      // 重新加载消息（用真实ID替换fakeMsg，避免sinceId被Date.now()污染导致收不到新消息）
      loadMessages()
    } catch (e) {
      alert('发送失败：' + (e.response?.data?.error || e.message))
    } finally {
      setSending(false)
    }
  }

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const handleSelectConv = (conv) => {
    setActiveConv(conv.other)
    loadMessages()
  }

  const goBackToList = () => {
    setActiveConv(null)
  }

  if (!isOpen) return null

  /* =========================================================
     移动端渲染：全屏覆盖 + 列表 / 对话 切换视图
     ========================================================= */
  if (isMobile) {
    return (
      <div className="fixed inset-0 z-50 bg-white flex flex-col">
        {/* ===== 会话列表视图（无活跃对话时） ===== */}
        {!activeConv ? (
          <>
            {/* 头部 */}
            <header className="h-12 shrink-0 border-b border-gray-100 bg-white flex items-center justify-between px-4">
              <div className="flex items-center">
                <p className="text-sm font-bold text-gray-800">💬 消息</p>
                {unreadTotal > 0 && (
                  <span className="ml-2 px-1.5 py-0.5 bg-red-500 text-white rounded-full text-[10px] font-bold min-w-[18px] text-center">
                    {unreadTotal}
                  </span>
                )}
              </div>
              <button onClick={onClose} className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-gray-100 text-gray-400 text-lg">✕</button>
            </header>

            {/* 用户身份提示 */}
            {profile && (
              <div className="px-4 pt-2 pb-1">
                <p className="text-[11px] text-gray-400">{myRole === 'mentor' ? '导师' : '学员'} · {profile.name}</p>
              </div>
            )}

            {/* 会话列表 */}
            <div className="flex-1 overflow-y-auto">
              {loadingConv ? (
                <div className="text-center text-gray-400 text-xs py-8">加载中...</div>
              ) : conversations.length === 0 ? (
                <div className="text-center text-gray-400 text-sm py-16 px-6">
                  <p className="text-3xl mb-2">📭</p>
                  <p>暂无聊天记录</p>
                  <p className="text-[11px] mt-1 text-gray-300">去发现学员/推荐导师开始聊天吧</p>
                </div>
              ) : (
                conversations.map((conv, idx) => {
                  const other = conv.other
                  return (
                    <button key={`${other.type}-${other.id}-${idx}`}
                      onClick={() => handleSelectConv(conv)}
                      className={`w-full text-left px-4 py-3 border-b border-gray-50 hover:bg-blue-50/60 transition-colors ${
                        activeConv && activeConv.id === other.id ? 'bg-blue-50' : ''
                      }`}
                    >
                      <div className="flex items-center space-x-3">
                        <div className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold shrink-0 ${
                          other.type === 'mentor' ? 'bg-blue-100 text-blue-600' : 'bg-green-100 text-green-600'
                        }`}>
                          {other.avatar}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center">
                            <p className="text-sm font-medium text-gray-800 truncate">{other.name}</p>
                            <span className={`ml-2 text-[9px] px-1.5 py-px rounded ${
                              other.type === 'mentor' ? 'bg-blue-100 text-blue-600' : 'bg-green-100 text-green-600'
                            }`}>
                              {other.type === 'mentor' ? '导师' : '学员'}
                            </span>
                            {conv.unreadCount > 0 && (
                              <span className="ml-auto w-5 h-5 bg-red-500 text-white rounded-full text-[10px] font-bold flex items-center justify-center shrink-0">
                                {conv.unreadCount > 99 ? '99+' : conv.unreadCount}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-gray-400 truncate mt-0.5">
                            {conv.isMatched && !conv.lastMessage
                              ? '🔗 已建立导师关系，开始聊天吧'
                              : (conv.lastMessage?.isMine ? '你: ' : '') + (conv.lastMessage?.content || '')
                            }
                          </p>
                          {conv.isMatched && (
                            <span className="inline-block mt-0.5 text-[9px] px-1.5 py-px bg-green-100 text-green-600 rounded font-medium">
                              ✓ 匹配
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  )
                })
              )}
            </div>
          </>
        ) : (
          <>
            {/* ===== 对话视图 ===== */}
            {/* 头部 + 返回按钮 */}
            <header className="h-12 shrink-0 border-b border-gray-100 bg-white flex items-center px-2 space-x-2">
              <button onClick={goBackToList} className="w-9 h-9 flex items-center justify-center rounded-full hover:bg-gray-100 text-gray-500 shrink-0">
                ← 返回
              </button>
              <div className="flex items-center space-x-2 min-w-0">
                <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                  activeConv.type === 'mentor' ? 'bg-blue-100 text-blue-600' : 'bg-green-100 text-green-600'
                }`}>
                  {activeConv.avatar || activeConv.name?.[0]}
                </div>
                <div className="min-w-0">
                  <p className="font-semibold text-sm text-gray-800 truncate">{activeConv.name}</p>
                  <p className="text-[9px] text-gray-400">{activeConv.type === 'mentor' ? '导师' : '学员'}</p>
                </div>
              </div>
              <button onClick={onClose} className="ml-auto w-8 h-8 flex items-center justify-center rounded-full hover:bg-gray-100 text-gray-400 text-base shrink-0">✕</button>
            </header>

            {/* 消息列表 */}
            <div className="flex-1 overflow-y-auto px-3 py-3 space-y-2.5 bg-gray-50/30">
              {loadingMsg ? (
                <div className="text-center text-gray-400 text-sm py-12">加载消息中...</div>
              ) : messages.length === 0 ? (
                <div className="text-center text-gray-400 text-sm pt-16 px-4">
                  <p>👋 还没有聊天记录</p>
                  <p className="text-xs mt-1 text-gray-300">发一条消息打个招呼吧~</p>
                </div>
              ) : (
                messages.map(msg => (
                  <div key={msg.id} className={`flex items-start ${msg.isMine ? 'justify-end' : 'justify-start'}`}>
                    {/* 对方头像（左） */}
                    {!msg.isMine && (
                      <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold shrink-0 mr-2 mt-1 ${
                        activeConv.type === 'mentor' ? 'bg-blue-100 text-blue-600' : 'bg-green-100 text-green-600'
                      }`}>
                        {activeConv.avatar || activeConv.name?.[0]}
                      </div>
                    )}
                    <div className={`max-w-[70%]`}>
                      {!msg.isMine && (
                        <p className="text-[10px] text-gray-400 mb-0.5">{msg.senderName}</p>
                      )}
                      <div className={`rounded-2xl px-3.5 py-2 shadow-sm ${
                        msg.isMine
                          ? 'bg-[#95EC69] text-gray-900 rounded-tr-sm'
                          : 'bg-white text-gray-800 border border-gray-100 rounded-tl-sm'
                      }`}>
                        <p className="text-[13px] leading-relaxed break-words whitespace-pre-wrap">{msg.content}</p>
                      </div>
                      <p className={`text-[9px] text-gray-300 mt-0.5 ${msg.isMine ? 'text-right' : ''}`}>
                        {msg.createdAt?.slice(11, 16)}
                      </p>
                    </div>
                    {/* 自己头像（右） */}
                    {msg.isMine && (
                      <div className="w-8 h-8 rounded-full bg-primary-100 text-primary-600 flex items-center justify-center text-sm font-bold shrink-0 ml-2 mt-1">
                        {profile?.name?.[0] || '我'}
                      </div>
                    )}
                  </div>
                ))
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* 输入框 */}
            <div className="shrink-0 px-3 py-2.5 border-t border-gray-100 bg-white safe-area-bottom">
              <div className="flex items-end space-x-2">
                <textarea
                  value={inputText}
                  onChange={e => setInputText(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend() } }}
                  placeholder={`给 ${activeConv.name} 发消息...`}
                  rows={1}
                  className="flex-1 resize-none rounded-xl border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-100 max-h-20"
                />
                <button
                  onClick={handleSend}
                  disabled={sending || !inputText.trim()}
                  className={`shrink-0 px-3.5 py-2 rounded-xl text-sm font-medium transition-all ${
                    sending || !inputText.trim()
                      ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                      : 'bg-gradient-to-r from-blue-500 to-indigo-500 text-white shadow-sm active:scale-95'
                  }`}
                >
                  {sending ? '...' : '发送'}
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    )
  }

  /* =========================================================
     桌面端渲染：保持原有左右布局
     ========================================================= */
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm p-4">
      <div className="w-full max-w-4xl h-[600px] bg-white rounded-2xl shadow-2xl flex overflow-hidden animate-in fade-in zoom-95 duration-200">
        {/* ========== 左侧：会话列表 ========== */}
        <div className="w-72 border-r border-gray-100 flex flex-col bg-gray-50/50 shrink-0 hidden sm:flex flex-col">
          {/* 头部 */}
          <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between bg-white">
            <div>
              <p className="text-sm font-bold text-gray-800">💬 消息</p>
              <p className="text-[10px] text-gray-400">{myRole === 'mentor' ? '导师' : '学员'} · {profile?.name}</p>
            </div>
            <div className="flex items-center space-x-2">
              {unreadTotal > 0 && (
                <span className="px-1.5 py-0.5 bg-red-500 text-white rounded-full text-[10px] font-bold min-w-[18px] text-center">
                  {unreadTotal}
                </span>
              )}
              <button onClick={onClose} className="text-gray-400 hover:text-gray-600 p-1" title="关闭">×</button>
            </div>
          </div>

          {/* 会话列表 */}
          <div className="flex-1 overflow-y-auto">
            {loadingConv ? (
              <div className="text-center text-gray-400 text-xs py-8">加载中...</div>
            ) : conversations.length === 0 ? (
              <div className="text-center text-gray-400 text-sm py-12 px-4">
                <p className="text-2xl mb-2">📭</p>
                <p>暂无聊天记录</p>
                <p className="text-[11px] mt-1">去发现学员/推荐导师开始聊天吧</p>
              </div>
            ) : (
              conversations.map((conv, idx) => {
                const other = conv.other
                const isActive = activeConv && activeConv.id === other.id && activeConv.type === other.type
                return (
                  <button key={`${other.type}-${other.id}-${idx}`}
                    onClick={() => handleSelectConv(conv)}
                    className={`w-full text-left px-3 py-2.5 border-b border-gray-50 hover:bg-blue-50/60 transition-colors ${
                      isActive ? 'bg-blue-50 border-l-4 border-l-blue-500' : 'border-l-4 border-l-transparent'
                    }`}
                  >
                    <div className="flex items-start space-x-2.5">
                      <div className={`w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold shrink-0 ${
                        other.type === 'mentor' ? 'bg-blue-100 text-blue-600' : 'bg-green-100 text-green-600'
                      }`}>
                        {other.avatar}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between">
                          <p className={`text-sm font-medium truncate ${isActive ? 'text-blue-700' : 'text-gray-700'}`}>
                            {other.name}
                            <span className={`ml-1.5 text-[9px] px-1 py-px rounded ${
                              other.type === 'mentor' ? 'bg-blue-100 text-blue-600' : 'bg-green-100 text-green-600'
                            }`}>
                              {other.type === 'mentor' ? '导师' : '学员'}
                            </span>
                          </p>
                          <span className="text-[10px] text-gray-300 shrink-0 ml-1">
                            {conv.lastMessage?.createdAt?.slice(11, 16)}
                          </span>
                        </div>
                        <p className="text-xs text-gray-400 truncate mt-0.5">
                          {conv.isMatched && !conv.lastMessage
                            ? '🔗 已建立导师关系，开始聊天吧'
                            : (conv.lastMessage?.isMine ? '你: ' : '') + (conv.lastMessage?.content || '')
                          }
                        </p>
                        {conv.isMatched && (
                          <span className="inline-block mt-0.5 text-[9px] px-1.5 py-px bg-green-100 text-green-600 rounded font-medium">
                            ✓ 匹配
                          </span>
                        )}
                      </div>
                      {conv.unreadCount > 0 && (
                        <span className="mt-1 w-5 h-5 bg-red-500 text-white rounded-full text-[10px] font-bold flex items-center justify-center shrink-0">
                          {conv.unreadCount > 99 ? '99+' : conv.unreadCount}
                        </span>
                      )}
                    </div>
                  </button>
                )
              })
            )}
          </div>
        </div>

        {/* ========== 右侧：对话区域 ========== */}
        <div className="flex-1 flex flex-col">
          {!activeConv ? (
            <div className="flex-1 flex items-center justify-center bg-gradient-to-br from-gray-50 to-blue-50/30">
              <div className="text-center">
                <p className="text-4xl mb-3">💬</p>
                <p className="text-gray-500 font-medium">选择一个对话开始聊天</p>
                <p className="text-xs text-gray-400 mt-1">从左侧列表选择，或从学员/导师卡片发起</p>
              </div>
            </div>
          ) : (
            <>
              <div className="px-5 py-3 border-b border-gray-100 flex items-center justify-between bg-white">
                <div className="flex items-center space-x-3">
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold ${
                    activeConv.type === 'mentor' ? 'bg-blue-100 text-blue-600' : 'bg-green-100 text-green-600'
                  }`}>
                    {activeConv.avatar || activeConv.name?.[0]}
                  </div>
                  <div>
                    <p className="font-semibold text-gray-800 text-sm">{activeConv.name}</p>
                    <p className="text-[10px] text-gray-400">{activeConv.type === 'mentor' ? '导师' : '学员'} · 点击可查看资料</p>
                  </div>
                </div>
                <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-lg" title="关闭">×</button>
              </div>

              <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3 bg-gray-50/30">
                {loadingMsg ? (
                  <div className="text-center text-gray-400 text-sm py-12">加载消息中...</div>
                ) : messages.length === 0 ? (
                  <div className="text-center text-gray-400 text-sm pt-16">
                    <p>👋 还没有聊天记录</p>
                    <p className="text-xs mt-1">发一条消息打个招呼吧~</p>
                  </div>
                ) : (
                  messages.map(msg => (
                    <div key={msg.id} className={`flex items-start ${msg.isMine ? 'justify-end' : 'justify-start'}`}>
                      {/* 对方头像（左） */}
                      {!msg.isMine && (
                        <div className={`w-9 h-9 rounded-full flex items-center justify-center text-sm font-bold shrink-0 mr-2.5 mt-1 ${
                          activeConv.type === 'mentor' ? 'bg-blue-100 text-blue-600' : 'bg-green-100 text-green-600'
                        }`}>
                          {activeConv.avatar || activeConv.name?.[0]}
                        </div>
                      )}
                      <div className={`max-w-[65%]`}>
                        {!msg.isMine && (
                          <p className="text-[10px] text-gray-400 mb-1">{msg.senderName}</p>
                        )}
                        <div className={`rounded-2xl px-4 py-2.5 shadow-sm ${
                          msg.isMine
                            ? 'bg-[#95EC69] text-gray-900 rounded-tr-sm'
                            : 'bg-white text-gray-800 border border-gray-100 rounded-tl-sm'
                        }`}>
                          <p className="text-sm leading-relaxed break-words whitespace-pre-wrap">{msg.content}</p>
                        </div>
                        <p className={`text-[10px] text-gray-300 mt-1 ${msg.isMine ? 'text-right' : ''}`}>
                          {msg.createdAt?.slice(11, 16)}
                        </p>
                      </div>
                      {/* 自己头像（右） */}
                      {msg.isMine && (
                        <div className="w-9 h-9 rounded-full bg-primary-100 text-primary-600 flex items-center justify-center text-sm font-bold shrink-0 ml-2.5 mt-1">
                          {profile?.name?.[0] || '我'}
                        </div>
                      )}
                    </div>
                  ))
                )}
                <div ref={messagesEndRef} />
              </div>

              <div className="px-4 py-3 border-t border-gray-100 bg-white">
                <div className="flex items-end space-x-2">
                  <textarea
                    value={inputText}
                    onChange={e => setInputText(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend() } }}
                    placeholder={`给 ${activeConv.name} 发消息...`}
                    rows={1}
                    className="flex-1 resize-none rounded-xl border border-gray-200 px-4 py-2.5 text-sm focus:outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-100 max-h-24"
                  />
                  <button
                    onClick={handleSend}
                    disabled={sending || !inputText.trim()}
                    className={`shrink-0 px-4 py-2.5 rounded-xl text-sm font-medium transition-all ${
                      sending || !inputText.trim()
                        ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                        : 'bg-gradient-to-r from-blue-500 to-indigo-500 text-white hover:from-blue-600 hover:to-indigo-600 shadow-sm active:scale-95'
                    }`}
                  >
                    {sending ? '...' : '发送'}
                  </button>
                </div>
                <p className="text-[9px] text-gray-300 mt-1.5 pl-1">按 Enter 发送 · Shift+Enter 换行</p>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
