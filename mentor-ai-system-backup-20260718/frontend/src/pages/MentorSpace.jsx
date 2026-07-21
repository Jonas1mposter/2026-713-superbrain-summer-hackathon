import React, { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { authApi, matchingApi, mentorApi, eventApi, chatApi, studentApi } from '../api'
import { auth } from '../auth'
import LevelBadge from '../components/LevelBadge'
import ChatPanel from '../components/ChatPanel'

export default function MentorSpace() {
  const navigate = useNavigate()
  const [profile, setProfile] = useState(null)
  const [myStudents, setMyStudents] = useState([])
  const [pendingApps, setPendingApps] = useState([])   // 待处理申请
  const [discoverStudents, setDiscoverStudents] = useState([]) // 可主动联系的学员
  const [discLoading, setDiscLoading] = useState(false)
  const [capacityReached, setCapacityReached] = useState(false) // 学员数已达上限
  const [processingId, setProcessingId] = useState(null)  // 正在处理的 match ID / student ID
  const [contactingId, setContactingId] = useState(null)   // 正在主动联系的学生 ID
  const [chatOpen, setChatOpen] = useState(false)
  const [chatTarget, setChatTarget] = useState(null)       // 聊天目标 {type, id, name}
  const [globalUnread, setGlobalUnread] = useState(0)      // 全局未读数
  const [myActivities, setMyActivities] = useState([])
  const [openEvents, setOpenEvents] = useState([])
  const [medals, setMedals] = useState([])
  const [medalSummary, setMedalSummary] = useState(null)
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState('students')

  // 个人设置弹窗
  const [showSettings, setShowSettings] = useState(false)
  const [settingsForm, setSettingsForm] = useState({})
  const [savingSettings, setSavingSettings] = useState(false)

  // 搜索学员
  const [searchKeyword, setSearchKeyword] = useState('')
  const [searchIndustry, setSearchIndustry] = useState('')
  const [searchResults, setSearchResults] = useState([])
  const [searchLoading, setSearchLoading] = useState(false)
  const [searchTotal, setSearchTotal] = useState(0)

  const INDUSTRIES = ['科技', '金融', '教育', '医疗', '法律']

  useEffect(() => {
    if (!auth.isLoggedIn()) { navigate('/login'); return }
    loadAll()
  }, [])

  /* ---- 未读消息角标静默轮询（1秒）---- */
  useEffect(() => {
    if (!profile?.id) return
    const poll = () => {
      chatApi.unreadCount('mentor', profile.id)
        .then(r => setGlobalUnread(r.data.unreadCount || 0))
        .catch(() => {})
    }
    const timer = setInterval(poll, 1000)
    return () => clearInterval(timer)
  }, [profile?.id])

  useEffect(() => {
    if (activeTab === 'search' && searchResults.length === 0) handleSearchStudents()
  }, [activeTab])

  const loadAll = async () => {
    try {
      const me = await authApi.me()
      const p = me.data.profile
      setProfile(p)
      console.log('[MentorSpace] profile.id =', p.id, 'name =', p.name, 'status =', p.status)
      const m = await matchingApi.listMatches({ mentorId: p.id, status: 'active' })
      console.log('[MentorSpace] listMatches response:', m.data)
      console.log('[MentorSpace] myStudents count:', (m.data.data || []).length)
      setMyStudents(m.data.data || [])
      // 加载待处理申请
      const pend = await matchingApi.listMatches({ mentorId: p.id, status: 'pending' })
      setPendingApps(pend.data.data || [])
      // 加载可发现学员（无导师的学员）
      setDiscLoading(true)
      try {
        const disc = await matchingApi.discoverStudents(p.id)
        setDiscoverStudents(disc.data.students || [])
        setCapacityReached(disc.data.capacityReached || false)
      } catch (e) { console.warn('[MentorSpace] discoverStudents failed:', e.message) }
      finally { setDiscLoading(false) }
      const acts = await mentorApi.activities(p.id)
      setMyActivities(acts.data || [])
      const evs = await eventApi.list({ status: 'open' })
      setOpenEvents(evs.data.data || [])
      const md = await mentorApi.medals(p.id)
      setMedals(md.data.medals || [])
      setMedalSummary(md.data.summary || null)
      // 加载全局未读消息数
      try {
        const ur = await chatApi.unreadCount('mentor', p.id)
        setGlobalUnread(ur.data.unreadCount || 0)
      } catch {}
    } catch (e) {
      console.error('[MentorSpace] loadAll error:', e.message, e.response?.status, e.response?.data)
      if (e.response?.status === 401) { auth.clear(); navigate('/login') }
    } finally { setLoading(false) }
  }

  const handleRegister = async (eventId) => {
    try {
      await eventApi.register(eventId, { mentorId: profile.id })
      loadAll()
    } catch (e) { alert('报名失败：' + (e.response?.data?.error || e.message)) }
  }

  const handleAccept = async (matchId) => {
    setProcessingId(matchId)
    try {
      await matchingApi.confirm(matchId)
      alert('✅ 已接受该学员的申请，已与 TA 建立导师链接！')
      loadAll()
    } catch (e) {
      alert('操作失败：' + (e.response?.data?.error || e.message))
    } finally {
      setProcessingId(null)
    }
  }

  const handleReject = async (matchId) => {
    if (!window.confirm('确定要拒绝这位学员的申请吗？')) return
    setProcessingId(matchId)
    try {
      await matchingApi.reject(matchId)
      alert('已拒绝该申请')
      loadAll()
    } catch (e) {
      alert('操作失败：' + (e.response?.data?.error || e.message))
    } finally {
      setProcessingId(null)
    }
  }

  const handleSearchStudents = async () => {
    setSearchLoading(true)
    try {
      const params = { status: 'active' }
      if (searchKeyword.trim()) params.keyword = searchKeyword.trim()
      if (searchIndustry) params.industry = searchIndustry
      const res = await studentApi.list(params)
      const data = res.data.data || res.data || []
      setSearchResults(data)
      setSearchTotal(res.data.total || data.length)
    } catch {
      setSearchResults([])
      setSearchTotal(0)
    } finally {
      setSearchLoading(false)
    }
  }

  const handleContact = async (studentId, studentName) => {
    if (!window.confirm(`确定要主动向 ${studentName} 发起联系请求吗？TA 将收到你的导师链接邀请。`)) return
    setContactingId(studentId)
    try {
      const res = await matchingApi.apply(studentId, profile.id)
      if (res.data.alreadyLinked) {
        alert(`该学员已有其他导师了，无法重复建立链接。`)
      } else if (res.data.alreadyApplied) {
        alert('你已发送过联系请求，请等待对方回复。')
      } else {
        alert(`✅ 已向 ${studentName} 发送联系请求！`)
      }
      loadAll()
    } catch (e) {
      alert('操作失败：' + (e.response?.data?.error || e.message))
    } finally {
      setContactingId(null)
    }
  }

  const openChat = (type, id, name) => {
    setChatTarget({ type, id, name })
    setChatOpen(true)
  }

  const handleLogout = async () => {
    try { await authApi.logout() } catch (e) { /* ignore */ }
    auth.clear()
    navigate('/')
  }

  const handleSaveSettings = async () => {
    setSavingSettings(true)
    try {
      await mentorApi.update(profile.id, settingsForm)
      alert('✅ 个人设置已保存')
      setShowSettings(false)
      loadAll()
    } catch (e) {
      alert('保存失败：' + (e.response?.data?.error || e.message))
    }
    setSavingSettings(false)
  }

  if (loading) return <div className="min-h-screen flex items-center justify-center text-gray-400">加载中...</div>
  if (!profile) return null

  // 已被删除的导师
  if (profile.status === 'deleted') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center max-w-md px-6">
          <div className="text-6xl mb-4">🗑️</div>
          <h1 className="text-2xl font-bold text-gray-800 mb-3">您的账号已被删除</h1>
          <p className="text-gray-500 mb-6">您的导师账号已被管理员删除，如有疑问请联系平台管理员。</p>
          <button onClick={handleLogout} className="px-6 py-2.5 bg-gray-200 text-gray-700 rounded-lg text-sm hover:bg-gray-300">返回首页</button>
        </div>
      </div>
    )
  }

  const myEventIds = myActivities.map(a => a.id)

  return (
    <div className="min-h-screen bg-gradient-to-br from-primary-50 via-blue-50 to-indigo-100">
      <header className="bg-white shadow-sm px-4 md:px-6 py-3 md:py-4 flex items-center justify-between">
        <div className="flex items-center">
          <span className="text-2xl font-bold text-primary-600">益志领</span>
          <span className="ml-3 text-gray-400">|</span>
          <span className="ml-3 font-medium text-gray-700">导师空间</span>
        </div>
        <div className="flex items-center space-x-4">
          <span className="text-sm text-gray-600">你好，{profile.name} 老师</span>
          {/* 全局消息按钮 */}
          <button
            onClick={() => { setChatTarget(null); setChatOpen(true) }}
            className="relative px-3 py-1.5 text-sm text-gray-500 border border-gray-200 rounded-lg hover:bg-blue-50 hover:border-blue-200 hover:text-blue-600 transition-colors"
            title="消息"
          >
            💬 消息
            {globalUnread > 0 && (
              <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] bg-red-500 text-white rounded-full text-[10px] font-bold flex items-center justify-center px-1 animate-pulse">
                {globalUnread > 99 ? '99+' : globalUnread}
              </span>
            )}
          </button>
          <button
            onClick={() => {
              setSettingsForm({
                industry: profile.industry || '',
                company: profile.company || '',
                position: profile.position || '',
                bio: profile.bio || '',
                teachingPhilosophy: profile.teachingPhilosophy || '',
                capacity: profile.capacity || 3,
              })
              setShowSettings(true)
            }}
            className="px-3 py-1.5 text-sm text-gray-500 border border-gray-200 rounded-lg hover:bg-gray-50"
          >⚙️ 个人设置</button>
          <button onClick={handleLogout} className="px-3 py-1.5 text-sm text-gray-500 border border-gray-200 rounded-lg hover:bg-gray-50">退出登录</button>
        </div>
      </header>

      <div className="max-w-4xl mx-auto px-4 py-8">
        {/* 资料卡片 */}
        <div className="bg-white rounded-2xl p-6 shadow-sm mb-6 flex items-center space-x-4">
          <div className="w-16 h-16 rounded-full bg-primary-100 text-primary-600 flex items-center justify-center text-2xl font-bold">{profile.name?.[0]}</div>
          <div className="flex-1">
            <div className="flex items-center space-x-3">
              <h2 className="text-lg font-bold text-gray-800">{profile.name}</h2>
              {profile.levelInfo && <LevelBadge levelInfo={profile.levelInfo} />}
            </div>
            <p className="text-sm text-gray-500">{profile.industry} · {profile.position} · {profile.city}</p>
            <p className="text-xs text-gray-400 mt-1">{profile.company}</p>
          </div>
          <div className="text-right text-sm text-gray-500">
            <div className={profile.status === 'approved' ? 'text-green-600 font-medium' : profile.status === 'rejected' ? 'text-red-500 font-medium' : 'text-yellow-600 font-medium'}>
              状态：{profile.status === 'approved' ? '✅ 已通过审核' : profile.status === 'rejected' ? '❌ 审核未通过' : '⏳ 待审核'}
            </div>
            <div className="text-xs">AI 初筛：{profile.aiScreening?.score?.toFixed(0)} 分</div>
          </div>
        </div>

        {/* 被拒绝时显示提示 */}
        {profile.status === 'rejected' && (
          <div className="bg-red-50 border border-red-200 rounded-2xl p-8 text-center">
            <div className="text-4xl mb-3">🚫</div>
            <h3 className="text-lg font-bold text-red-700 mb-2">您的导师申请未通过审核</h3>
            <p className="text-sm text-red-600 mb-1">管理员已拒绝了您的注册申请。</p>
            <p className="text-xs text-red-400 mb-4">如有疑问，请联系平台管理员了解详情或重新提交申请。</p>
          </div>
        )}

        {/* Tab —— 仅非拒绝状态可见 */}
        {profile.status !== 'rejected' && (
        <div className="flex flex-wrap gap-2 mb-4">
          {[
            { k: 'students', l: `我的学员 (${myStudents.length})${pendingApps.length > 0 ? ` · ${pendingApps.length} 待处理` : ''}` },
            { k: 'activities', l: `我报名的活动 (${myActivities.length})` },
            { k: 'open', l: `可报名活动 (${openEvents.length})` },
            { k: 'medals', l: `🏅 我的勋章 (${medals.filter(m => m.earned).length}/${medals.length})` },
            { k: 'search', l: '🔍 搜索学员' },
          ].map(t => (
            <button key={t.k} onClick={() => setActiveTab(t.k)}
              className={`px-4 py-2 rounded-lg text-sm font-medium ${activeTab === t.k ? 'bg-primary-500 text-white' : 'bg-white text-gray-600 hover:bg-gray-50'}`}>
              {t.l}
            </button>
          ))}
        </div>
        )}

        {profile.status !== 'rejected' && (
        <div className="bg-white rounded-2xl p-6 shadow-sm">
          {activeTab === 'students' && (
            <>
              {/* ===== 待处理申请（导师审阅） ===== */}
              {pendingApps.length > 0 && (
                <div className="mb-8">
                  <h3 className="text-sm font-semibold text-gray-700 mb-3 flex items-center">
                    <span className="text-base mr-1">📬</span> 待处理申请
                    <span className="ml-2 px-1.5 py-0.5 rounded-full text-[10px] bg-orange-100 text-orange-600 font-medium">
                      {pendingApps.length} 位学员等待你的回复
                    </span>
                  </h3>
                  <div className="space-y-4">
                    {pendingApps.map(app => (
                      <PendingAppCard key={app.id} app={app}
                        onAccept={handleAccept} onReject={handleReject}
                        processing={processingId === app.id}
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* 已链接的学员 */}
              <div className="mb-8">
                <h3 className="text-sm font-semibold text-gray-700 mb-3 flex items-center">
                  <span className="text-base mr-1">🤝</span> 已链接学员
                  <span className="ml-2 text-xs text-gray-400">(共 {myStudents.length} 位{profile.capacity ? ` / 上限 ${profile.capacity} 位` : ''})</span>
                  {capacityReached && (
                    <span className="ml-2 px-2 py-0.5 bg-orange-100 text-orange-600 rounded text-[10px] font-medium">已达上限</span>
                  )}
                </h3>
                {myStudents.length > 0 ? (
                  <div className="space-y-3">
                    {myStudents.map(m => (
                      <div key={m.id} className="border border-green-200 rounded-xl p-4 bg-green-50/30 flex items-center justify-between">
                        <div className="flex items-center space-x-3">
                          <div className="w-10 h-10 rounded-full bg-green-100 text-green-600 flex items-center justify-center font-bold">{m.studentName?.[0]}</div>
                          <div>
                            <p className="font-medium text-gray-800">{m.studentName}</p>
                            <p className="text-xs text-gray-500">匹配得分：{m.score}</p>
                            {m.reason && <p className="text-xs text-gray-400 mt-0.5 line-clamp-1">{m.reason}</p>}
                          </div>
                        </div>
                        <span className="px-3 py-1 bg-green-500 text-white rounded-full text-xs">已链接</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="bg-gray-50 rounded-xl p-4 text-center text-sm text-gray-400">
                    <p>暂无已链接学员</p>
                    <p className="text-xs mt-1 text-gray-300">如已匹配但仍未显示，请刷新页面或联系管理员</p>
                  </div>
                )}
              </div>

              {/* ===== 发现学员（导师主动联系） ===== */}
              {(capacityReached || discoverStudents.length > 0 || !discLoading) && (
                <div>
                  <h3 className="text-sm font-semibold text-gray-700 mb-3 flex items-center">
                    <span className="text-base mr-1">🔍</span> 发现学员
                    {capacityReached ? (
                      <span className="ml-2 px-1.5 py-0.5 rounded-full text-[10px] bg-orange-100 text-orange-600 font-medium">已达上限</span>
                    ) : (
                      <span className="ml-2 px-1.5 py-0.5 rounded-full text-[10px] bg-blue-100 text-blue-600 font-medium">
                        {discLoading ? '加载中...' : `${discoverStudents.length} 位可联系的学员`}
                      </span>
                    )}
                  </h3>
                  {capacityReached ? (
                    <div className="bg-orange-50 border border-orange-200 rounded-xl p-4 text-center text-sm text-orange-600">
                      📋 您的学员数已达上限（{profile.capacity || 3} 人），暂不推送新学员。
                      <br />如需接收更多学员，请在「个人设置」中调整可带学员数量。
                    </div>
                  ) : discLoading ? (
                    <div className="text-center text-gray-400 py-6 text-sm">AI 正在为你匹配合适的学员...</div>
                  ) : discoverStudents.length === 0 ? (
                    <div className="bg-blue-50/40 rounded-xl p-4 text-center text-sm text-gray-500">
                      暂无待匹配学员。所有学员都已找到导师了 🎉
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {discoverStudents.map(stu => (
                        <DiscoverStudentCard key={stu.id} student={stu}
                          onContact={() => handleContact(stu.id, stu.name)}
                          onChat={(type, id, name) => openChat(type, id, name)}
                          contacting={contactingId === stu.id}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}

              {myStudents.length === 0 && pendingApps.length === 0 && discoverStudents.length === 0 && !discLoading && (
                <Empty text="还没有为你匹配的学员，AI 正在为你寻找最合适的学员 💌" />
              )}
            </>
          )}
          {activeTab === 'activities' && (
            myActivities.length === 0 ? <Empty text="你还没有报名任何活动" /> :
            <div className="space-y-3">
              {myActivities.map(a => (
                <div key={a.id} className="border border-gray-100 rounded-xl p-4 flex items-center justify-between">
                  <div>
                    <p className="font-medium text-gray-800">{a.title}</p>
                    <p className="text-xs text-gray-500">{a.location} · {a.eventDate?.slice(0, 10)}</p>
                  </div>
                  <span className={`px-3 py-1 rounded-full text-xs ${a.registrationStatus === 'confirmed' ? 'bg-green-50 text-green-600' : 'bg-yellow-50 text-yellow-600'}`}>
                    {a.registrationStatus === 'confirmed' ? '已确认' : '待确认'}
                  </span>
                </div>
              ))}
            </div>
          )}
          {activeTab === 'open' && (
            openEvents.length === 0 ? <Empty text="暂无开放报名的活动" /> :
            <div className="space-y-3">
              {openEvents.map(a => {
                const joined = myEventIds.includes(a.id)
                return (
                  <div key={a.id} className="border border-gray-100 rounded-xl p-4 flex items-center justify-between">
                    <div>
                      <p className="font-medium text-gray-800">{a.title}</p>
                      <p className="text-xs text-gray-500">{a.location} · {a.eventDate?.slice(0, 10)}</p>
                    </div>
                    {joined ? <span className="px-3 py-1 bg-gray-100 text-gray-400 rounded-full text-xs">已报名</span> :
                      <button onClick={() => handleRegister(a.id)} className="px-3 py-1.5 bg-primary-500 text-white rounded-lg text-xs hover:bg-primary-600">报名</button>}
                  </div>
                )
              })}
            </div>
          )}

          {/* 🏅 我的勋章 Tab */}
          {activeTab === 'medals' && (
            <div>
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center space-x-2">
                  <span className="text-xl">🏆</span>
                  <h3 className="text-lg font-bold text-gray-800">我的勋章</h3>
                </div>
                {medalSummary && (
                  <div className="text-sm text-gray-500">
                    已点亮 <span className="font-bold text-primary-600">{medalSummary.earnedCount}</span> / {medalSummary.totalCount} 枚
                    {medalSummary.nextLevelName && (
                      <span className="ml-2 text-xs text-gray-400">距 {medalSummary.levelName}→{medalSummary.nextLevelName} 还差 {medalSummary.toNext} 经验</span>
                    )}
                  </div>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                {medals.map(md => (
                  <MedalItem key={md.id} medal={md} />
                ))}
              </div>
            </div>
          )}

          {/* ====== 搜索学员 Tab ====== */}
          {activeTab === 'search' && (
            <div>
              <div className="space-y-3 mb-5">
                <div className="flex items-center space-x-2">
                  <input
                    value={searchKeyword}
                    onChange={e => setSearchKeyword(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && handleSearchStudents()}
                    placeholder="🔍 输入学员姓名搜索..."
                    className="flex-1 px-4 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-100"
                  />
                  <button onClick={handleSearchStudents} disabled={searchLoading}
                    className="px-4 py-2.5 bg-green-500 text-white rounded-xl text-sm font-medium hover:bg-green-600 disabled:opacity-50 shrink-0">
                    {searchLoading ? '...' : '搜索'}
                  </button>
                </div>
                <div>
                  <p className="text-xs text-gray-400 mb-1.5">按感兴趣的行业方向筛选：</p>
                  <div className="flex flex-wrap gap-1.5">
                    <button onClick={() => { setSearchIndustry(''); setTimeout(handleSearchStudents, 0) }}
                      className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                        !searchIndustry ? 'bg-green-500 text-white shadow-sm' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                      }`}>全部</button>
                    {INDUSTRIES.map(ind => (
                      <button key={ind} onClick={() => { setSearchIndustry(ind); setTimeout(handleSearchStudents, 0) }}
                        className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                          searchIndustry === ind ? 'bg-green-500 text-white shadow-sm' : 'bg-white text-gray-600 hover:bg-gray-100 border border-gray-200'
                        }`}>{ind}</button>
                    ))}
                  </div>
                </div>
              </div>

              {searchLoading ? (
                <div className="text-center py-12 text-gray-400"><p className="animate-pulse">🔍 正在搜索学员...</p></div>
              ) : searchResults.length === 0 ? (
                <div className="text-center py-12 text-gray-400">
                  <p className="text-3xl mb-2">🔍</p><p className="text-sm">没有找到符合条件的学员</p>
                  <p className="text-[11px] mt-1 text-gray-300">试试换个行业方向或关键词</p>
                </div>
              ) : (
                <div>
                  <p className="text-xs text-gray-400 mb-3">找到 {searchTotal} 位学员</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {searchResults.map(s => {
                      const interests = s.interestedIndustries || []
                      return (
                        <div key={s.id} className="border border-green-100 rounded-xl p-4 bg-gradient-to-br from-green-50/30 to-white hover:shadow-md transition-shadow">
                          <div className="flex items-start justify-between mb-2">
                            <div className="flex items-start space-x-3">
                              <div className="w-10 h-10 rounded-full bg-gradient-to-br from-green-400 to-emerald-500 text-white flex items-center justify-center text-sm font-bold shrink-0 shadow-sm">{s.name?.[0] || '?'}</div>
                              <div>
                                <div className="flex items-center space-x-2">
                                  <p className="font-semibold text-gray-800 text-sm">{s.name}</p>
                                  {s.grade && <span className="px-1.5 py-px bg-green-100 text-green-700 rounded text-[10px] font-medium">{s.grade}</span>}
                                </div>
                                <div className="flex items-center gap-1.5 mt-0.5">
                                  <span className="text-[11px] text-gray-500">{s.age}岁</span>
                                  {s.city && <span className="text-[11px] text-gray-300">· {s.city}</span>}
                                  {s.school && <span className="text-[11px] text-gray-300">· {s.school}</span>}
                                </div>
                              </div>
                            </div>
                          </div>
                          {(s.personalStatement || s.needsDescription) && (
                            <p className="text-xs text-gray-500 line-clamp-2 mt-2 leading-relaxed">{s.personalStatement || s.needsDescription}</p>
                          )}
                          {interests.length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-2">
                              {interests.slice(0, 5).map((it, i) => (
                                <span key={i} className="px-1.5 py-0.5 bg-green-50 text-green-600 rounded text-[10px] border border-green-100">{it}</span>
                              ))}
                              {interests.length > 5 && <span className="px-1.5 py-0.5 bg-gray-50 text-gray-400 rounded text-[10px]">+{interests.length - 5}</span>}
                            </div>
                          )}
                          <div className="flex space-x-2 mt-3 pt-2 border-t border-gray-100">
                            <button onClick={() => setChatTarget({ id: s.id, name: s.name, type: 'student' }) || setChatOpen(true)}
                              className="flex-1 px-3 py-1.5 bg-blue-50 text-blue-600 rounded-lg text-xs font-medium hover:bg-blue-100 transition-colors">💬 发消息</button>
                            <button onClick={() => handleContact(s.id, s.name)}
                              className="flex-1 px-3 py-1.5 bg-green-50 text-green-600 rounded-lg text-xs font-medium hover:bg-green-100 transition-colors">📋 邀请匹配</button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
        )}

        <button onClick={() => navigate('/')} className="mt-6 text-sm text-gray-400 hover:text-gray-600">← 返回首页</button>

        {/* ===== 个人设置弹窗 ===== */}
        {showSettings && (
          <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50" onClick={() => setShowSettings(false)}>
            <div className="bg-white rounded-2xl p-6 max-w-lg w-full mx-4 shadow-xl max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
              <div className="flex items-center justify-between mb-5">
                <h3 className="text-lg font-bold text-gray-800">⚙️ 个人设置</h3>
                <button onClick={() => setShowSettings(false)} className="text-gray-400 hover:text-gray-600 text-xl">✕</button>
              </div>
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs text-gray-400">所属行业</label>
                    <input className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm mt-1" value={settingsForm.industry} onChange={e => setSettingsForm({ ...settingsForm, industry: e.target.value })} />
                  </div>
                  <div>
                    <label className="text-xs text-gray-400">可带学员数量</label>
                    <input type="number" min="1" max="20" className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm mt-1" value={settingsForm.capacity} onChange={e => setSettingsForm({ ...settingsForm, capacity: parseInt(e.target.value) || 1 })} />
                  </div>
                </div>
                <div>
                  <label className="text-xs text-gray-400">公司名称</label>
                  <input className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm mt-1" value={settingsForm.company} onChange={e => setSettingsForm({ ...settingsForm, company: e.target.value })} />
                </div>
                <div>
                  <label className="text-xs text-gray-400">职位</label>
                  <input className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm mt-1" value={settingsForm.position} onChange={e => setSettingsForm({ ...settingsForm, position: e.target.value })} />
                </div>
                <div>
                  <label className="text-xs text-gray-400">个人介绍</label>
                  <textarea rows={3} className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm mt-1 resize-none" value={settingsForm.bio} onChange={e => setSettingsForm({ ...settingsForm, bio: e.target.value })} />
                </div>
                <div>
                  <label className="text-xs text-gray-400">教学理念</label>
                  <textarea rows={3} className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm mt-1 resize-none" value={settingsForm.teachingPhilosophy} onChange={e => setSettingsForm({ ...settingsForm, teachingPhilosophy: e.target.value })} />
                </div>
                <div className="flex space-x-3 pt-2">
                  <button onClick={() => setShowSettings(false)} className="flex-1 px-4 py-2 border border-gray-200 rounded-lg text-sm text-gray-600 hover:bg-gray-50">取消</button>
                  <button onClick={handleSaveSettings} disabled={savingSettings} className="flex-1 px-4 py-2 bg-primary-500 text-white rounded-lg text-sm hover:bg-primary-600 disabled:opacity-50">{savingSettings ? '保存中...' : '✅ 保存'}</button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 聊天面板 */}
        <ChatPanel isOpen={chatOpen} onClose={() => setChatOpen(false)} initialOther={chatTarget} onUnreadChange={setGlobalUnread} />
      </div>
    </div>
  )
}

/* ---------- 待处理申请卡片（导师审阅） ---------- */
function PendingAppCard({ app, onAccept, onReject, processing }) {
  const student = app.student || {}
  const score = app.score || 0

  return (
    <div className="border border-orange-200 rounded-xl p-4 bg-orange-50/30">
      {/* 头部：学员信息 + 匹配分 */}
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-start space-x-3">
          <div className="w-11 h-11 rounded-full bg-orange-100 text-orange-600 flex items-center justify-center text-lg font-bold shrink-0">
            {student.name?.[0] || '?'}
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <p className="font-semibold text-gray-800">{student.name}</p>
              <span className="px-1.5 py-0.5 bg-orange-100 text-orange-700 rounded text-[10px] animate-pulse">待审核</span>
            </div>
            <p className="text-xs text-gray-500 mt-0.5">
              {student.grade} · {student.age}岁 · {student.city}
              {student.school && ` · ${student.school}`}
            </p>
          </div>
        </div>
        <div className="bg-orange-50 px-3 py-1.5 rounded-lg text-right shrink-0 ml-2">
          <p className="text-lg font-bold text-orange-600">{score}</p>
          <p className="text-[10px] text-gray-400">匹配分</p>
        </div>
      </div>

      {/* 学员简介 / 兴趣 */}
      {(student.bio || student.interests?.length > 0) && (
        <div className="mb-3">
          {student.bio && (
            <p className="text-xs text-gray-600 leading-relaxed mb-2 line-clamp-2 bg-white/60 rounded-lg p-2.5">
              💬 {student.bio}
            </p>
          )}
          {student.interests?.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {student.interests.map((int, i) => (
                <span key={i} className="px-2 py-0.5 bg-blue-50 text-blue-600 rounded-full text-[10px]">{int}</span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* AI 匹配理由 */}
      {app.reason && (
        <div className="mb-3 bg-gradient-to-r from-indigo-50 to-purple-50 rounded-lg p-3">
          <p className="text-[10px] text-gray-500 mb-1">🤖 AI 推荐理由：</p>
          <p className="text-xs text-gray-700 leading-relaxed line-clamp-2">{app.reason}</p>
        </div>
      )}

      {/* 联系方式 */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-3">
        {student.phone && (
          <div className="flex items-center space-x-2 bg-blue-50/60 rounded-lg px-3 py-2">
            <span>📱</span>
            <div>
              <p className="text-[10px] text-gray-400">联系电话</p>
              <p className="text-sm font-medium text-gray-700">{student.phone}</p>
            </div>
          </div>
        )}
        {!student.phone && (
          <div className="col-span-2 text-xs text-gray-400 text-center py-1">学员暂未填写联系方式</div>
        )}
      </div>

      {/* 操作按钮 */}
      <div className="border-t border-dashed border-orange-200 pt-3 flex items-center justify-between">
        <p className="text-xs text-gray-400">申请时间：{app.createdAt?.slice(0, 16) || '刚刚'}</p>
        <div className="flex items-center space-x-2">
          <button
            onClick={() => onReject(app.id)}
            disabled={processing}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
              processing
                ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                : 'border border-red-200 text-red-500 hover:bg-red-50'
            }`}
          >
            拒绝
          </button>
          <button
            onClick={() => onAccept(app.id)}
            disabled={processing}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
              processing
                ? 'bg-gray-100 text-gray-400 cursor-not-allowed flex items-center space-x-1'
                : 'bg-gradient-to-r from-green-500 to-emerald-500 text-white hover:from-green-600 hover:to-emerald-600 shadow-sm'
            }`}
          >
            {processing ? (
              <span className="flex items-center space-x-1">
                <svg className="animate-spin h-3.5 w-3.5" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/></svg>
                处理中...
              </span>
            ) : '✅ 接受申请'}
          </button>
        </div>
      </div>
    </div>
  )
}

/* ---------- 发现学员卡片（导师主动联系） ---------- */
function DiscoverStudentCard({ student, onContact, onChat, contacting }) {
  const score = student.matchScore || 0
  const scoreColor = score >= 70 ? 'text-green-600' : score >= 50 ? 'text-blue-600' : 'text-gray-500'
  const scoreBg = score >= 70 ? 'bg-green-50' : score >= 50 ? 'bg-blue-50' : 'bg-gray-50'

  return (
    <div className="border border-blue-200 rounded-xl p-4 bg-white hover:shadow-md transition-shadow">
      {/* 头部：学员信息 + 匹配分 */}
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-start space-x-3">
          <div className="w-12 h-12 rounded-full bg-gradient-to-br from-blue-400 to-blue-600 text-white flex items-center justify-center text-lg font-bold shrink-0 shadow-sm">
            {student.name?.[0] || '?'}
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <p className="font-semibold text-gray-800 text-base">{student.name}</p>
              {student.grade && (
                <span className="px-2 py-0.5 bg-blue-100 text-blue-700 rounded-full text-xs font-medium">{student.grade}</span>
              )}
            </div>
            <p className="text-xs text-gray-500 mt-1">
              {student.age && `${student.age}岁`}
              {student.city && ` · ${student.city}`}
              {student.school && ` · ${student.school}`}
            </p>
          </div>
        </div>

        {/* AI 匹配分 */}
        <div className={`${scoreBg} px-3 py-2 rounded-xl text-right shrink-0 ml-2 border`}>
          <p className={`text-xl font-bold ${scoreColor}`}>{score}</p>
          <p className="text-[10px] text-gray-400">匹配分</p>
        </div>
      </div>

      {/* 📝 自我介绍 / 个人陈述 —— 重点突出 */}
      {student.bio && (
        <div className="mb-3 p-3 bg-gradient-to-r from-amber-50 to-orange-50 rounded-lg border border-amber-100">
          <div className="flex items-start space-x-2">
            <span className="text-base mt-0.5">📝</span>
            <div>
              <p className="text-[11px] font-semibold text-amber-700 mb-1">自我介绍</p>
              <p className="text-xs text-gray-700 leading-relaxed">{student.bio}</p>
            </div>
          </div>
        </div>
      )}

      {/* 🎯 目标 / 需求描述 */}
      {student.needsDescription && (
        <div className="mb-3 p-3 bg-gradient-to-r from-teal-50 to-cyan-50 rounded-lg border border-teal-100">
          <div className="flex items-start space-x-2">
            <span className="text-base mt-0.5">🎯</span>
            <div>
              <p className="text-[11px] font-semibold text-teal-700 mb-1">我的目标与需求</p>
              <p className="text-xs text-gray-700 leading-relaxed">{student.needsDescription}</p>
            </div>
          </div>
        </div>
      )}

      {/* ⭐ 特长 / 兴趣方向标签 */}
      {student.interests?.length > 0 && (
        <div className="mb-3">
          <p className="text-[11px] font-semibold text-purple-600 mb-1.5 flex items-center">
            <span className="mr-1">⭐</span> 特长 & 兴趣方向
          </p>
          <div className="flex flex-wrap gap-1.5">
            {student.interests.map((int, i) => (
              <span key={'int'+i} className="inline-flex items-center px-2.5 py-1 bg-purple-50 text-purple-700 rounded-full text-xs font-medium border border-purple-200 hover:bg-purple-100 transition-colors">
                ✦ {int}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* 📚 辅导方向需求 */}
      {student.mentorshipDirections?.length > 0 && (
        <div className="mb-3">
          <p className="text-[11px] font-semibold text-indigo-500 mb-1.5 flex items-center">
            <span className="mr-1">📚</span> 希望获得的辅导
          </p>
          <div className="flex flex-wrap gap-1.5">
            {Array.isArray(student.mentorshipDirections)
              ? student.mentorshipDirections.map((d, i) => (
                  <span key={'dir'+i} className="px-2 py-0.5 bg-indigo-50 text-indigo-600 rounded-md text-xs border border-indigo-150">
                    {d}
                  </span>
                ))
              : typeof student.mentorshipDirections === 'string'
                ? JSON.parse(student.mentorshipDirections || '[]').map((d, i) => (
                    <span key={'dir'+i} className="px-2 py-0.5 bg-indigo-50 text-indigo-600 rounded-md text-xs border border-indigo-150">
                      {d}
                    </span>
                  ))
                : null
            }
          </div>
        </div>
      )}

      {/* 联系方式 —— 核心需求 */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-3 mt-4 pt-3 border-t border-gray-100">
        {student.phone && (
          <a href={`tel:${student.phone}`} className="flex items-center space-x-2 bg-blue-50/80 rounded-lg px-3 py-2 hover:bg-blue-100/80 transition-colors">
            <span>📱</span>
            <div>
              <p className="text-[10px] text-gray-400">手机（可点击拨打）</p>
              <p className="text-sm font-medium text-blue-700">{student.phone}</p>
            </div>
          </a>
        )}
        {!student.phone && (
          <div className="col-span-2 text-xs text-gray-400 text-center py-1 bg-gray-50 rounded-lg">
            学员暂未填写联系方式
          </div>
        )}
      </div>

      {/* 操作按钮 — 聊天 + 申请链接 */}
      <div className="border-t border-dashed border-blue-200 pt-3 flex items-center justify-between">
        <p className="text-xs text-gray-400">该学员当前没有导师，等待被发掘 ✨</p>
        <div className="flex items-center space-x-2">
          <button
            onClick={() => onChat('student', student.id, student.name)}
            className="px-4 py-2 rounded-lg text-sm font-medium bg-gradient-to-r from-blue-500 to-indigo-500 text-white hover:from-blue-600 hover:to-indigo-600 shadow-sm transition-all"
          >
            💬 发消息
          </button>
          <button
            onClick={() => onContact(student.id, student.name)}
            disabled={contacting}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
              contacting
                ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                : 'border border-green-200 text-green-600 hover:bg-green-50'
            }`}
          >
            {contacting ? (
              <span className="flex items-center space-x-1">
                <svg className="animate-spin h-3.5 w-3.5" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/></svg>
                处理中...
              </span>
            ) : '📨 申请链接'}
          </button>
        </div>
      </div>
    </div>
  )
}

function Empty({ text }) {
  return <div className="text-center text-gray-400 py-10">{text}</div>
}

function MedalItem({ medal }) {
  if (medal.earned) {
    return (
      <div className="rounded-xl p-3 text-center" style={{ background: medal.color + '1A', border: `1px solid ${medal.color}55` }}>
        <div className="text-3xl mb-1">{medal.icon}</div>
        <div className="text-sm font-semibold" style={{ color: medal.color }}>{medal.name}</div>
        <div className="text-[11px] text-gray-500 mt-0.5 leading-tight">{medal.desc}</div>
        <div className="mt-1.5">
          <span className="px-1.5 py-0.5 rounded text-[10px] text-white" style={{ background: medal.color }}>
            {medal.tierLabel}
          </span>
        </div>
      </div>
    )
  }
  return (
    <div className="rounded-xl p-3 text-center bg-gray-50 border border-gray-100 opacity-60">
      <div className="text-3xl mb-1 grayscale">🔒</div>
      <div className="text-sm font-semibold text-gray-400">{medal.name}</div>
      <div className="text-[11px] text-gray-400 mt-0.5 leading-tight">{medal.desc}</div>
      <div className="mt-1.5">
        <span className="px-1.5 py-0.5 rounded text-[10px] bg-gray-200 text-gray-400">
          {medal.tierLabel}
        </span>
      </div>
    </div>
  )
}
