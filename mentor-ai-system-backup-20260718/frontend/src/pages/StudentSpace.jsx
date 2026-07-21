import React, { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { authApi, matchingApi, studentApi, eventApi, chatApi, mentorApi, courseApi } from '../api'
import { auth } from '../auth'
import ChatPanel from '../components/ChatPanel'

export default function StudentSpace() {
  const navigate = useNavigate()
  const [profile, setProfile] = useState(null)
  const [myMentors, setMyMentors] = useState([])
  const [recommendations, setRecommendations] = useState([])
  const [recLoading, setRecLoading] = useState(false)
  const [applyingId, setApplyingId] = useState(null)  // 正在申请的导师ID
  const [myActivities, setMyActivities] = useState([])
  const [openEvents, setOpenEvents] = useState([])
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState('mentors')
  const [chatOpen, setChatOpen] = useState(false)
  const [chatTarget, setChatTarget] = useState(null)
  const [globalUnread, setGlobalUnread] = useState(0)      // 全局未读数

  /* 个人设置弹窗 */
  const [showSettings, setShowSettings] = useState(false)
  const [settingsForm, setSettingsForm] = useState({})
  const [savingSettings, setSavingSettings] = useState(false)

  /* 活动详情弹窗 */
  const [detailEvent, setDetailEvent] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)

  /* ====== 搜索导师 ====== */
  const [searchKeyword, setSearchKeyword] = useState('')
  const [searchIndustry, setSearchIndustry] = useState('')
  const [searchResults, setSearchResults] = useState([])
  const [searchLoading, setSearchLoading] = useState(false)
  const [searchTotal, setSearchTotal] = useState(0)

  // 行业方向选项
  const INDUSTRIES = ['科技', '金融', '教育', '医疗', '法律']

  /* ====== 我的课程 ====== */
  const [courses, setCourses] = useState([])
  const [courseLoading, setCourseLoading] = useState(false)
  const [courseCategory, setCourseCategory] = useState('')
  const [courseCategories, setCourseCategories] = useState([])

  useEffect(() => {
    if (!auth.isLoggedIn()) { navigate('/login'); return }
    loadAll()
  }, [])

  /* ---- 未读消息角标静默轮询（1秒）---- */
  useEffect(() => {
    if (!profile?.id) return
    const poll = () => {
      chatApi.unreadCount('student', profile.id)
        .then(r => setGlobalUnread(r.data.unreadCount || 0))
        .catch(() => {})
    }
    const timer = setInterval(poll, 1000)
    return () => clearInterval(timer)
  }, [profile?.id])

  const loadAll = async () => {
    try {
      const me = await authApi.me()
      const p = me.data.profile
      setProfile(p)
      const m = await matchingApi.listMatches({ studentId: p.id, status: 'active' })
      setMyMentors(m.data.data || [])
      const acts = await studentApi.activities(p.id)
      setMyActivities(acts.data || [])
      const evs = await eventApi.list({ status: 'open' })
      setOpenEvents(evs.data.data || [])
      // 加载 AI 推荐导师
      await loadRecommendations(p.id)
      // 加载全局未读消息数
      try {
        const ur = await chatApi.unreadCount('student', p.id)
        setGlobalUnread(ur.data.unreadCount || 0)
      } catch {}
    } catch (e) {
      if (e.response?.status === 401) { auth.clear(); navigate('/login') }
    } finally { setLoading(false) }
  }

  const loadRecommendations = async (studentId) => {
    setRecLoading(true)
    try {
      const res = await matchingApi.recommendations(studentId)
      setRecommendations(res.data.recommendations || [])
    } catch (e) { /* 静默失败 */ }
    finally { setRecLoading(false) }
  }

  /* ====== 搜索导师 ====== */
  const handleSearchMentors = async () => {
    setSearchLoading(true)
    try {
      const params = { status: 'approved', perPage: 50 }
      if (searchIndustry) params.industry = searchIndustry
      if (searchKeyword.trim()) params.keyword = searchKeyword.trim()
      const res = await mentorApi.list(params)
      setSearchResults(res.data.data || [])
      setSearchTotal(res.data.total || 0)
    } catch (e) { console.error('搜索导师失败', e) }
    finally { setSearchLoading(false) }
  }

  // 切换到搜索 Tab 时自动加载
  useEffect(() => {
    if (activeTab === 'search' && searchResults.length === 0 && !searchLoading) {
      handleSearchMentors()
    }
  }, [activeTab])

  const loadCourses = async (cat = '') => {
    setCourseLoading(true)
    try {
      const params = { perPage: 50 }
      if (cat) params.category = cat
      const res = await courseApi.list(params)
      setCourses(res.data.data || [])
    } catch (e) { console.error('加载课程失败', e) }
    finally { setCourseLoading(false) }
  }

  // 加载课程分类 + 切换到课程 Tab 时自动加载
  useEffect(() => {
    if (activeTab === 'courses' && courses.length === 0 && !courseLoading) {
      courseApi.categories().then(r => setCourseCategories(r.data.categories || [])).catch(() => {})
      loadCourses()
    }
  }, [activeTab])

  const openEventDetail = async (eventId) => {
    setDetailEvent(null)
    setDetailLoading(true)
    try {
      const res = await eventApi.get(eventId)
      setDetailEvent(res.data)
    } catch (e) {
      alert('加载活动详情失败')
    } finally {
      setDetailLoading(false)
    }
  }

  const handleRegister = async (eventId) => {
    try {
      await eventApi.register(eventId, { studentId: profile.id })
      loadAll()
    } catch (e) { alert('报名失败：' + (e.response?.data?.error || e.message)) }
  }

  const handleApply = async (mentorId) => {
    setApplyingId(mentorId)
    try {
      const res = await matchingApi.apply(profile.id, mentorId)
      if (res.data.alreadyLinked) {
        alert('已经与该导师建立链接了！')
      } else if (res.data.alreadyApplied) {
        alert(res.data.message || '已提交过申请，请等待导师确认')
      } else {
        alert(`✅ ${res.data.message}`)
      }
      // 刷新推荐列表（更新 isMatched 状态）
      await loadRecommendations(profile.id)
      // 同时刷新已链接导师列表
      const m = await matchingApi.listMatches({ studentId: profile.id, status: 'active' })
      setMyMentors(m.data.data || [])
    } catch (e) {
      alert('申请失败：' + (e.response?.data?.error || e.message))
    } finally {
      setApplyingId(null)
    }
  }

  const handleLogout = async () => {
    try { await authApi.logout() } catch (e) { /* ignore */ }
    auth.clear()
    navigate('/')
  }

  const handleSaveSettings = async () => {
    setSavingSettings(true)
    try {
      await studentApi.update(profile.id, settingsForm)
      alert('✅ 个人设置已保存')
      setShowSettings(false)
      loadAll()
    } catch (e) {
      alert('保存失败：' + (e.response?.data?.error || e.message))
    }
    setSavingSettings(false)
  }

  const openChat = (type, id, name) => {
    setChatTarget({ type, id, name })
    setChatOpen(true)
  }

  if (loading) return <div className="min-h-screen flex items-center justify-center text-gray-400">加载中...</div>
  if (!profile) return null

  const myEventIds = myActivities.map(a => a.id)

  return (
    <div className="min-h-screen bg-gradient-to-br from-green-50 via-blue-50 to-indigo-100">
      <header className="bg-white shadow-sm px-4 md:px-6 py-3 md:py-4 flex items-center justify-between">
        <div className="flex items-center">
          <span className="text-2xl font-bold text-green-600">益志领</span>
          <span className="ml-3 text-gray-400">|</span>
          <span className="ml-3 font-medium text-gray-700">学员空间</span>
        </div>
        <div className="flex items-center space-x-4">
          <span className="text-sm text-gray-600">你好，{profile.name}</span>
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
                city: profile.city || '',
                school: profile.school || '',
                grade: profile.grade || '',
                personalStatement: profile.personalStatement || '',
                needsDescription: profile.needsDescription || '',
                interestedIndustries: profile.interestedIndustries || [],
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
          <div className="w-16 h-16 rounded-full bg-green-100 text-green-600 flex items-center justify-center text-2xl font-bold">{profile.name?.[0]}</div>
          <div className="flex-1">
            <h2 className="text-lg font-bold text-gray-800">{profile.name}</h2>
            <p className="text-sm text-gray-500">{profile.grade} · {profile.city} · {profile.school}</p>
            <p className="text-xs text-gray-400 mt-1">联系电话：{profile.phone}</p>
          </div>
          <div className="right text-sm text-gray-500">
            <div>状态：{profile.status === 'active' ? '已匹配导师' : (profile.status === 'matched' ? '匹配中' : '待匹配')}</div>
          </div>
        </div>

        {/* Tab */}
        <div className="flex flex-wrap gap-2 mb-4">
          {[
            { k: 'mentors', l: `我的导师 (${myMentors.length})` },
            { k: 'activities', l: `我报名的活动 (${myActivities.length})` },
            { k: 'open', l: `可报名活动 (${openEvents.length})` },
            { k: 'search', l: '🔍 搜索导师' },
            { k: 'courses', l: '📚 我的课程' },
          ].map(t => (
            <button key={t.k} onClick={() => setActiveTab(t.k)}
              className={`px-4 py-2 rounded-lg text-sm font-medium ${activeTab === t.k ? 'bg-green-500 text-white' : 'bg-white text-gray-600 hover:bg-gray-50'}`}>
              {t.l}
            </button>
          ))}
        </div>

        <div className="bg-white rounded-2xl p-6 shadow-sm">
          {activeTab === 'mentors' && (
            <>
              {/* ===== 已链接的导师 ===== */}
              {myMentors.length > 0 && (
                <div className="mb-8">
                  <h3 className="text-sm font-semibold text-gray-700 mb-3 flex items-center">
                    <span className="text-base mr-1">🤝</span> 我的导师 ({myMentors.length})
                  </h3>
                  <div className="space-y-3">
                    {myMentors.map(m => (
                      <MatchedMentorCard key={m.id} match={m} />
                    ))}
                  </div>
                </div>
              )}

              {/* ===== AI 推荐导师 ===== */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-semibold text-gray-700 flex items-center">
                    <span className="text-base mr-1">🤖</span> AI 为你推荐
                    {recommendations.length > 0 && (
                      <span className="ml-1.5 px-1.5 py-0.5 rounded-full text-[10px] bg-blue-50 text-blue-600">
                        {recommendations.filter(r => !r.isMatched).length} 位可申请
                      </span>
                    )}
                  </h3>
                  {recommendations.length > 0 && (
                    <button onClick={() => loadRecommendations(profile.id)}
                      disabled={recLoading}
                      className="text-xs text-blue-500 hover:text-blue-700 disabled:opacity-50">
                      {recLoading ? '分析中...' : '🔄 刷新推荐'}
                    </button>
                  )}
                </div>

                {recLoading ? (
                  <div className="text-center text-gray-400 py-10">
                    <p className="animate-pulse">🔍 AI 正在为你匹配最适合的导师...</p>
                  </div>
                ) : recommendations.length === 0 ? (
                  <Empty text="暂无推荐导师，AI 正在寻找与你最匹配的导师 🎯" />
                ) : (
                  <div className="space-y-4">
                    {recommendations.map((rec, idx) => (
                      <RecommendCard key={rec.mentor.id || idx} rec={rec} rank={idx + 1}
                        onApply={handleApply} applyingId={applyingId}
                        onChat={(type, id, name) => openChat(type, id, name)}
                      />
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
          {activeTab === 'activities' && (
            myActivities.length === 0 ? <Empty text="你还没有报名任何活动" /> :
            <div className="space-y-3">
              {myActivities.map(a => (
                <ActivityCard key={a.id} event={a} onClick={() => openEventDetail(a.id)} />
              ))}
            </div>
          )}
          {activeTab === 'open' && (
            openEvents.length === 0 ? <Empty text="暂无开放报名的活动" /> :
            <div className="space-y-3">
              {openEvents.map(a => {
                const joined = myEventIds.includes(a.id)
                return (
                  <div key={a.id}>
                    <ActivityCard event={a} onClick={() => openEventDetail(a.id)} />
                    {!joined && (
                      <button onClick={(e) => { e.stopPropagation(); handleRegister(a.id) }}
                        className="mt-2 ml-2 px-3 py-1.5 bg-green-500 text-white rounded-lg text-xs hover:bg-green-600">
                        报名参加
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          )}

          {/* ====== 搜索导师 Tab ====== */}
          {activeTab === 'search' && (
            <div>
              {/* 搜索栏 */}
              <div className="space-y-3 mb-5">
                {/* 关键词搜索 */}
                <div className="flex items-center space-x-2">
                  <input
                    value={searchKeyword}
                    onChange={e => setSearchKeyword(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && handleSearchMentors()}
                    placeholder="🔍 输入导师姓名搜索..."
                    className="flex-1 px-4 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:border-blue-400 focus:ring-1 focus:ring-blue-100"
                  />
                  <button
                    onClick={handleSearchMentors}
                    disabled={searchLoading}
                    className="px-4 py-2.5 bg-blue-500 text-white rounded-xl text-sm font-medium hover:bg-blue-600 disabled:opacity-50 shrink-0"
                  >
                    {searchLoading ? '...' : '搜索'}
                  </button>
                </div>

                {/* 行业方向筛选 */}
                <div>
                  <p className="text-xs text-gray-400 mb-1.5">按行业方向筛选：</p>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      onClick={() => { setSearchIndustry(''); setTimeout(handleSearchMentors, 0) }}
                      className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                        !searchIndustry ? 'bg-blue-500 text-white shadow-sm' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                      }`}
                    >全部</button>
                    {INDUSTRIES.map(ind => (
                      <button
                        key={ind}
                        onClick={() => { setSearchIndustry(ind); setTimeout(handleSearchMentors, 0) }}
                        className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                          searchIndustry === ind ? 'bg-blue-500 text-white shadow-sm' : 'bg-white text-gray-600 hover:bg-gray-100 border border-gray-200'
                        }`}
                      >{ind}</button>
                    ))}
                  </div>
                </div>
              </div>

              {/* 搜索结果 */}
              {searchLoading ? (
                <div className="text-center py-12 text-gray-400">
                  <p className="animate-pulse">🔍 正在搜索导师...</p>
                </div>
              ) : searchResults.length === 0 ? (
                <div className="text-center py-12 text-gray-400">
                  <p className="text-3xl mb-2">🔍</p>
                  <p className="text-sm">没有找到符合条件的导师</p>
                  <p className="text-[11px] mt-1 text-gray-300">试试换个行业方向或关键词</p>
                </div>
              ) : (
                <div>
                  <p className="text-xs text-gray-400 mb-3">找到 {searchTotal} 位导师</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {searchResults.map(mentor => {
                      const skills = mentor.skills ? (typeof mentor.skills === 'string' ? JSON.parse(mentor.skills) : mentor.skills) : []
                      return (
                        <div key={mentor.id} className="border border-blue-100 rounded-xl p-4 bg-gradient-to-br from-blue-50/30 to-white hover:shadow-md transition-shadow">
                          {/* 导师头部 */}
                          <div className="flex items-start justify-between mb-3">
                            <div className="flex items-start space-x-3">
                              <div className="w-11 h-11 rounded-full bg-gradient-to-br from-blue-400 to-indigo-500 text-white flex items-center justify-center text-base font-bold shrink-0 shadow-sm">
                                {mentor.name?.[0] || '?'}
                              </div>
                              <div>
                                <div className="flex items-center space-x-2">
                                  <p className="font-semibold text-gray-800 text-sm">{mentor.name}</p>
                                  {mentor.grade && (
                                    <span className={`px-1.5 py-px rounded text-[9px] font-bold ${
                                      mentor.grade === 'S' ? 'bg-yellow-100 text-yellow-700' : mentor.grade === 'A' ? 'bg-green-100 text-green-700' : 'bg-blue-100 text-blue-700'
                                    }`}>{mentor.grade}级</span>
                                  )}
                                </div>
                                <div className="flex items-center gap-1.5 mt-0.5">
                                  <span className="px-1.5 py-0.5 bg-indigo-50 text-indigo-600 rounded text-[10px] font-medium">{mentor.industry || '未填行业'}</span>
                                  {mentor.city && <span className="text-[10px] text-gray-400">{mentor.city}</span>}
                                  {mentor.position && <span className="text-[10px] text-gray-300">· {mentor.position}</span>}
                                </div>
                              </div>
                            </div>
                          </div>

                          {/* 简介 / 教学理念 */}
                          {(mentor.bio || mentor.teachingPhilosophy) && (
                            <p className="text-xs text-gray-500 leading-relaxed line-clamp-2 mb-2.5 bg-gray-50 rounded-lg p-2">
                              {mentor.bio || mentor.teachingPhilosophy || ''}
                            </p>
                          )}

                          {/* 特长技能标签 */}
                          {skills.length > 0 && (
                            <div className="flex flex-wrap gap-1 mb-3">
                              {skills.slice(0, 6).map((s, i) => (
                                <span key={i} className="px-2 py-0.5 bg-purple-50 text-purple-600 rounded-full text-[10px] font-medium border border-purple-100">
                                  {s}
                                </span>
                              ))}
                              {skills.length > 6 && (
                                <span className="px-2 py-0.5 bg-gray-50 text-gray-400 rounded-full text-[10px]">+{skills.length - 6}</span>
                              )}
                            </div>
                          )}

                          {/* 操作按钮 */}
                          <div className="flex items-center gap-2 pt-2 border-t border-dashed border-gray-100">
                            <button
                              onClick={() => {
                                setChatTarget({ type: 'mentor', id: mentor.id, name: mentor.name, avatar: mentor.name?.[0] })
                                setChatOpen(true)
                              }}
                              className="flex-1 py-2 border border-blue-200 text-blue-600 rounded-lg text-xs font-medium hover:bg-blue-50 active:scale-[0.98]"
                            >💬 发消息</button>
                            <button
                              onClick={() => {
                                setApplyingId(mentor.id)
                                matchingApi.apply({ studentId: profile.id, mentorId: mentor.id })
                                  .then(() => alert(`已向 ${mentor.name} 老师提交申请！`))
                                  .catch(() => alert('申请失败，请稍后重试'))
                                  .finally(() => setApplyingId(null))
                              }}
                              disabled={applyingId === mentor.id}
                              className="flex-1 py-2 bg-gradient-to-r from-blue-500 to-indigo-500 text-white rounded-lg text-xs font-medium hover:from-blue-600 hover:to-indigo-600 disabled:opacity-50 active:scale-[0.98] shadow-sm"
                            >
                              {applyingId === mentor.id ? '申请中...' : '📋 申请匹配'}
                            </button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ===== 我的课程 ===== */}
          {activeTab === 'courses' && (
            <div>
              {/* 分类筛选 */}
              <div className="flex flex-wrap items-center gap-2 mb-4">
                <span className="text-xs text-gray-400">课程分类：</span>
                <button
                  onClick={() => { setCourseCategory(''); loadCourses('') }}
                  className={`px-3 py-1 rounded-full text-xs font-medium ${!courseCategory ? 'bg-indigo-500 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
                >全部</button>
                {(courseCategories.length > 0 ? courseCategories : ['科技', '金融', '教育', '医疗', '法律', '职业发展', '通用']).map(cat => {
                  const name = typeof cat === 'string' ? cat : cat.name
                  return (
                    <button key={name} onClick={() => { setCourseCategory(name); loadCourses(name) }}
                      className={`px-3 py-1 rounded-full text-xs font-medium ${courseCategory === name ? 'bg-indigo-500 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
                    >
                      {name} {typeof cat !== 'string' && <span className="text-[10px] opacity-70 ml-0.5">({cat.count})</span>}
                    </button>
                  )
                })}
              </div>

              {/* 加载中 */}
              {courseLoading && (
                <div className="text-center py-12 text-gray-400">
                  <p className="animate-pulse">📚 正在加载课程...</p>
                </div>
              )}

              {/* 空状态 */}
              {!courseLoading && courses.length === 0 && (
                <div className="text-center py-12 text-gray-400">
                  <p className="text-3xl mb-2">📚</p>
                  <p className="text-sm">暂无可用课程</p>
                  <p className="text-[11px] mt-1 text-gray-300">导师发布新课程后会在这里显示</p>
                </div>
              )}

              {/* 课程卡片网格 */}
              {!courseLoading && courses.length > 0 && (
                <>
                  <p className="text-xs text-gray-400 mb-3">共 {courses.length} 门课程</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {courses.map(course => (
                      <div key={course.id}
                        className="border border-indigo-100 rounded-xl p-5 bg-gradient-to-br from-indigo-50/40 to-white hover:shadow-md transition-shadow cursor-pointer"
                        onClick={() => courseApi.get(course.id).then(r => alert(`📖 ${r.data.title}\n\n${r.data.description || '暂无详细介绍'}\n\n授课导师：${r.data.mentorName}\n分类：${r.data.category} · 难度：${r.data.difficulty}`)).catch(() => {})}
                      >
                        {/* 头部：封面 + 导师 */}
                        <div className="flex items-start justify-between mb-3">
                          <div className="flex items-center space-x-3">
                            <span className="text-3xl">{course.coverImage || '📚'}</span>
                            <div>
                              <h3 className="font-semibold text-gray-800 text-sm leading-snug">{course.title}</h3>
                              <div className="flex items-center gap-1.5 mt-1">
                                <span className="w-5 h-5 rounded-full bg-indigo-100 text-indigo-600 flex items-center justify-center text-[10px] font-bold">{course.mentorAvatar}</span>
                                <span className="text-[11px] text-gray-500">{course.mentorName}导师</span>
                                {course.mentorIndustry && (
                                  <span className="px-1.5 py-0.5 bg-blue-50 text-blue-600 rounded text-[10px]">{course.mentorIndustry}</span>
                                )}
                              </div>
                            </div>
                          </div>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-medium shrink-0 ${
                            course.difficulty === '高级' ? 'bg-red-50 text-red-600' :
                            course.difficulty === '进阶' ? 'bg-orange-50 text-orange-600' :
                            'bg-green-50 text-green-600'
                          }`}>{course.difficulty}</span>
                        </div>

                        {/* 描述 */}
                        <p className="text-xs text-gray-500 leading-relaxed line-clamp-2 mb-3 bg-gray-50 rounded-lg p-2">
                          {course.description || '暂无介绍'}
                        </p>

                        {/* 标签 */}
                        {course.tags && course.tags.length > 0 && (
                          <div className="flex flex-wrap gap-1 mb-3">
                            {course.tags.slice(0, 5).map((tag, i) => (
                              <span key={i} className="px-2 py-0.5 bg-purple-50 text-purple-600 rounded-full text-[10px] border border-purple-100">{tag}</span>
                            ))}
                            {course.tags.length > 5 && (
                              <span className="px-2 py-0.5 bg-gray-50 text-gray-400 rounded-full text-[10px]">+{course.tags.length - 5}</span>
                            )}
                          </div>
                        )}

                        {/* 底部信息条 */}
                        <div className="flex items-center justify-between pt-2 border-t border-dashed border-gray-100">
                          <div className="flex items-center gap-3 text-[10px] text-gray-400">
                            <span>📂 {course.category}</span>
                            <span>⏱ {course.durationHours}课时</span>
                            <span>👁 {course.viewCount}</span>
                          </div>
                          <span className="px-2.5 py-1 bg-gradient-to-r from-indigo-500 to-purple-500 text-white rounded-lg text-[10px] font-medium shadow-sm">
                            查看详情 →
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        <button onClick={() => navigate('/')} className="mt-6 text-sm text-gray-400 hover:text-gray-600">← 返回首页</button>
      </div>

      {/* 活动详情弹窗 */}
      {detailEvent && (
        <EventDetailModal event={detailEvent} loading={detailLoading} onClose={() => setDetailEvent(null)} />
      )}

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
                  <label className="text-xs text-gray-400">所在城市</label>
                  <input className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm mt-1" value={settingsForm.city} onChange={e => setSettingsForm({ ...settingsForm, city: e.target.value })} />
                </div>
                <div>
                  <label className="text-xs text-gray-400">年级</label>
                  <input className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm mt-1" value={settingsForm.grade} onChange={e => setSettingsForm({ ...settingsForm, grade: e.target.value })} />
                </div>
              </div>
              <div>
                <label className="text-xs text-gray-400">学校</label>
                <input className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm mt-1" value={settingsForm.school} onChange={e => setSettingsForm({ ...settingsForm, school: e.target.value })} />
              </div>
              <div>
                <label className="text-xs text-gray-400">个人介绍</label>
                <textarea rows={3} className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm mt-1 resize-none" value={settingsForm.personalStatement} onChange={e => setSettingsForm({ ...settingsForm, personalStatement: e.target.value })} />
              </div>
              <div>
                <label className="text-xs text-gray-400">需求描述</label>
                <textarea rows={3} className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm mt-1 resize-none" value={settingsForm.needsDescription} onChange={e => setSettingsForm({ ...settingsForm, needsDescription: e.target.value })} />
              </div>
              <div>
                <label className="text-xs text-gray-400">感兴趣的行业（逗号分隔）</label>
                <input className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm mt-1" value={Array.isArray(settingsForm.interestedIndustries) ? settingsForm.interestedIndustries.join(', ') : settingsForm.interestedIndustries} onChange={e => setSettingsForm({ ...settingsForm, interestedIndustries: e.target.value.split(',').map(s => s.trim()).filter(Boolean) })} />
              </div>
              <div className="flex space-x-3 pt-2">
                <button onClick={() => setShowSettings(false)} className="flex-1 px-4 py-2 border border-gray-200 rounded-lg text-sm text-gray-600 hover:bg-gray-50">取消</button>
                <button onClick={handleSaveSettings} disabled={savingSettings} className="flex-1 px-4 py-2 bg-green-500 text-white rounded-lg text-sm hover:bg-green-600 disabled:opacity-50">{savingSettings ? '保存中...' : '✅ 保存'}</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 聊天面板 */}
      <ChatPanel isOpen={chatOpen} onClose={() => setChatOpen(false)} initialOther={chatTarget} onUnreadChange={setGlobalUnread} />
    </div>
  )
}

/* ---------- 可点击的活动卡片 ---------- */
function ActivityCard({ event, onClick }) {
  return (
    <div onClick={onClick}
      className="border border-gray-100 rounded-xl p-4 flex items-center justify-between cursor-pointer hover:border-green-300 hover:bg-green-50/30 transition-colors">
      <div>
        <p className="font-medium text-gray-800">{event.title}</p>
        <p className="text-xs text-gray-500 mt-0.5">
          📍 {event.location} · 📅 {event.eventDate?.slice(0, 10)} · ⏰ {event.startTime}-{event.endTime}
        </p>
      </div>
      <span className={`px-3 py-1 rounded-full text-xs shrink-0 ${
        event.registrationStatus === 'confirmed' ? 'bg-green-50 text-green-600' :
        event.registrationStatus === 'pending' ? 'bg-yellow-50 text-yellow-600' :
        'bg-blue-50 text-blue-600'
      }`}>
        {event.registrationStatus === 'confirmed' ? '已确认' : event.registrationStatus === 'pending' ? '待确认' : '查看详情 →'}
      </span>
    </div>
  )
}

/* ---------- 活动详情弹窗（含地图） ---------- */
function EventDetailModal({ event, loading, onClose }) {
  const isOnline = !event.latitude && !event.longitude && (event.location || '').includes('线上')
  const hasMap = event.latitude && event.longitude

  /* 高德地图 iframe URL（无需 API Key 即可使用静态展示） */
  const amapUrl = hasMap
    ? `https://uri.amap.com/marker?position=${event.longitude},${event.latitude}&name=${encodeURIComponent(event.location || '活动地点')}&coordinate=gaode&callnative=0`
    : null

  /* 活动类型中文标签 */
  const typeLabel = {
    career: '职业启蒙',
    psychology: '心理成长',
    study: '学业指导',
    outdoor: '户外拓展',
  }[event.eventType] || event.eventType

  /* 状态标签 */
  const statusLabel = {
    draft: '草稿',
    open: '报名中',
    closed: '已截止',
    completed: '已结束',
  }[event.status] || event.status

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl w-full max-w-2xl max-h-[85vh] overflow-y-auto shadow-xl"
           onClick={e => e.stopPropagation()}>

        {/* 弹窗头部 */}
        <div className="sticky top-0 bg-white border-b border-gray-100 px-6 py-4 flex items-center justify-between rounded-t-2xl">
          <div className="flex items-center space-x-2">
            <span className="text-lg">📋</span>
            <h3 className="text-lg font-bold text-gray-800 truncate max-w-[200px] sm:max-w-[280px]">{event.title}</h3>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 text-xl leading-none">&times;</button>
        </div>

        <div className="px-6 pb-6 pt-4 space-y-5">

          {/* 标签行 */}
          <div className="flex flex-wrap gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-50 text-blue-600">{typeLabel}</span>
            <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${
              event.status === 'open' ? 'bg-green-50 text-green-600' : 'bg-gray-100 text-gray-500'
            }`}>{statusLabel}</span>
            {isOnline && <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-purple-50 text-purple-600">🖥 线上活动</span>}
            {!isOnline && hasMap && <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-orange-50 text-orange-600">📍 线下活动</span>}
          </div>

          {/* 活动描述 */}
          <div>
            <h4 className="text-sm font-semibold text-gray-700 mb-1">活动介绍</h4>
            <p className="text-sm text-gray-600 leading-relaxed whitespace-pre-wrap">{event.description || '暂无详细介绍'}</p>
          </div>

          {/* 时间 & 地点信息卡片 */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="bg-gray-50 rounded-xl p-4">
              <p className="text-xs text-gray-400 mb-1">⏰ 时间安排</p>
              <p className="text-sm font-medium text-gray-800">{event.eventDate?.slice(0, 10)}</p>
              <p className="text-xs text-gray-500 mt-0.5">{event.startTime} — {event.endTime}</p>
            </div>
            <div className="bg-gray-50 rounded-xl p-4">
              <p className="text-xs text-gray-400 mb-1">📍 活动地点</p>
              <p className="text-sm font-medium text-gray-800">{event.location || '待定'}</p>
              {isOnline && <p className="text-xs text-purple-500 mt-0.5">将通过线上会议形式进行</p>}
            </div>
          </div>

          {/* 目标受众 & 容量 */}
          {(event.targetAudience || event.maxStudents) && (
            <div className="grid grid-cols-2 gap-3">
              {event.targetAudience && (
                <div className="bg-blue-50/50 rounded-xl p-3">
                  <p className="text-xs text-gray-400">👥 目标对象</p>
                  <p className="text-sm font-medium text-gray-700">{event.targetAudience}</p>
                </div>
              )}
              {event.maxStudents && (
                <div className="bg-green-50/50 rounded-xl p-3">
                  <p className="text-xs text-gray-400">🎟 名额上限</p>
                  <p className="text-sm font-medium text-gray-700">学员 {event.maxStudents} 人 / 导师 {event.maxMentors || '-'} 人</p>
                </div>
              )}
            </div>
          )}

          {/* 地图区域 */}
          {hasMap && amapUrl && (
            <div>
              <h4 className="text-sm font-semibold text-gray-700 mb-2">🗺 地图导航</h4>
              <div className="rounded-xl overflow-hidden border border-gray-200">
                <iframe
                  src={amapUrl}
                  width="100%"
                  height="260"
                  frameBorder="0"
                  scrolling="no"
                  title="活动地点地图"
                  className="w-full"
                  style={{ minHeight: 260 }}
                />
              </div>
              <p className="text-xs text-gray-400 mt-1.5 text-center">
                地图数据来源：高德地图 · 点击可跳转至高德 APP 导航
              </p>
            </div>
          )}

          {isOnline && (
            <div className="rounded-xl border border-dashed border-purple-200 bg-purple-50/30 p-6 text-center">
              <p className="text-2xl mb-1">💻</p>
              <p className="text-sm font-medium text-purple-700">线上活动</p>
              <p className="text-xs text-purple-500 mt-1">本活动将通过线上方式进行，请留意后续通知获取会议链接。</p>
            </div>
          )}

          {!hasMap && !isOnline && (
            <div className="rounded-xl border border-dashed border-gray-200 bg-gray-50 p-6 text-center">
              <p className="text-2xl mb-1">📍</p>
              <p className="text-sm font-medium text-gray-500">地点信息待补充</p>
              <p className="text-xs text-gray-400 mt-1">具体地点请关注活动通知或联系主办方。</p>
            </div>
          )}

          {/* AI 活动方案（如果有） */}
          {event.aiPlan && (
            <div>
              <h4 className="text-sm font-semibold text-gray-700 mb-1">🤖 AI 推荐方案</h4>
              <div className="bg-gradient-to-r from-indigo-50 to-purple-50 rounded-xl p-4">
                <p className="text-xs text-gray-600 leading-relaxed whitespace-pre-wrap">{event.aiPlan}</p>
              方案由 AI 根据活动类型自动生成，供参考。
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

/* ---------- 已链接导师卡片（含联系方式） ---------- */
function MatchedMentorCard({ match }) {
  return (
    <div className="border border-green-200 rounded-xl p-4 bg-green-50/30">
      <div className="flex items-start justify-between">
        <div className="flex items-start space-x-3">
          <div className="w-11 h-11 rounded-full bg-green-100 text-green-600 flex items-center justify-center text-lg font-bold shrink-0">
            {match.mentorName?.[0]}
          </div>
          <div>
            <p className="font-semibold text-gray-800">{match.mentorName}</p>
            <p className="text-xs text-gray-500 mt-0.5">匹配得分：{match.score} 分</p>
            {match.reason && (
              <p className="text-xs text-gray-500 mt-1 leading-relaxed line-clamp-2">{match.reason}</p>
            )}
          </div>
        </div>
        <span className="px-2.5 py-1 bg-green-500 text-white rounded-full text-[10px] font-medium shrink-0 mt-1">
          已链接
        </span>
      </div>
    </div>
  )
}

/* ---------- AI 推荐导师卡片（含联系方式 + 匹配分析 + 申请按钮） ---------- */
function RecommendCard({ rec, rank, onApply, applyingId, onChat }) {
  const mentor = rec.mentor || {}
  const score = rec.matchScore || 0
  const breakdown = rec.scoreBreakdown || {}
  const isApplying = applyingId === mentor.id

  /* 匹配分数颜色 */
  const scoreColor = score >= 75 ? 'text-green-600' : score >= 55 ? 'text-blue-600' : 'text-orange-600'
  const scoreBg = score >= 75 ? 'bg-green-50' : score >= 55 ? 'bg-blue-50' : 'bg-orange-50'

  /* 排名徽章 */
  const rankColors = ['bg-yellow-400', 'bg-gray-300', 'bg-orange-300']

  return (
    <div className={`border ${rec.isMatched ? 'border-green-200 bg-green-50/20' : 'border-gray-100'} rounded-xl p-4`}>
      {/* 头部：排名 + 名字 + 得分 */}
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-start space-x-3">
          {/* 排名 */}
          <span className={`${rank <= 3 ? rankColors[rank - 1] || 'bg-gray-100' : 'bg-gray-100'}
            w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0`}>
            {rank}
          </span>
          {/* 头像 + 基本信息 */}
          <div className="w-10 h-10 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center text-base font-bold shrink-0">
            {mentor.name?.[0] || '?'}
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <p className="font-semibold text-gray-800">{mentor.name}</p>
              {rec.isMatched && (
                <span className="px-1.5 py-0.5 bg-green-100 text-green-700 rounded text-[10px]">已链接</span>
              )}
              {mentor.grade === 'S' && <span className="px-1.5 py-0.5 bg-yellow-100 text-yellow-700 rounded text-[10px]">S级</span>}
            </div>
            <p className="text-xs text-gray-500 mt-0.5">
              {mentor.industry} · {mentor.position}
              {mentor.city && ` · ${mentor.city}`}
              {mentor.yearsOfExperience && ` · ${mentor.yearsOfExperience}年经验`}
            </p>
          </div>
        </div>

        {/* AI 匹配得分 */}
        <div className={`${scoreBg} px-3 py-1.5 rounded-lg text-right shrink-0 ml-2`}>
          <p className={`text-lg font-bold ${scoreColor}`}>{score}</p>
          <p className="text-[10px] text-gray-400">匹配分</p>
        </div>
      </div>

      {/* 简介 / 教学理念 */}
      {mentor.bio && (
        <p className="text-xs text-gray-600 leading-relaxed mb-3 line-clamp-2 bg-gray-50 rounded-lg p-2.5">
          💬 {mentor.bio}
        </p>
      )}

      {/* 辅导方向标签 */}
      {(mentor.mentorshipDirections?.length > 0) && (
        <div className="flex flex-wrap gap-1 mb-3">
          {mentor.mentorshipDirections.map((d, i) => (
            <span key={i} className="px-2 py-0.5 bg-indigo-50 text-indigo-600 rounded-full text-[10px]">
              {d}
            </span>
          ))}
          {mentor.targetAgeGroups?.length > 0 && mentor.targetAgeGroups.map((g, i) => (
            <span key={'g'+i} className="px-2 py-0.5 bg-teal-50 text-teal-600 rounded-full text-[10px]">
              适合{g}
            </span>
          ))}
        </div>
      )}

      {/* 联系方式 — 核心需求 */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-3">
        {mentor.phone && (
          <div className="flex items-center space-x-2 bg-blue-50/60 rounded-lg px-3 py-2">
            <span className="text-sm">📱</span>
            <div>
              <p className="text-[10px] text-gray-400">手机</p>
              <p className="text-sm font-medium text-gray-700">{mentor.phone}</p>
            </div>
          </div>
        )}
        {mentor.email && (
          <div className="flex items-center space-x-2 bg-purple-50/60 rounded-lg px-3 py-2">
            <span className="text-sm">📧</span>
            <div>
              <p className="text-[10px] text-gray-400">邮箱</p>
              <p className="text-sm font-medium text-gray-700 truncate max-w-[120px] sm:max-w-[180px]" title={mentor.email}>{mentor.email}</p>
            </div>
          </div>
        )}
        {!mentor.phone && !mentor.email && (
          <div className="col-span-2 text-xs text-gray-400 text-center py-1">联系方式暂未公开</div>
        )}
      </div>

      {/* 公司信息 */}
      {mentor.company && (
        <p className="text-xs text-gray-400 mb-2">🏢 {mentor.company}</p>
      )}

      {/* 匹配维度雷达（简化版） */}
      {Object.keys(breakdown).length > 0 && (
        <div className="border-t border-dashed border-gray-100 pt-3 mt-1">
          <p className="text-[10px] text-gray-400 mb-1.5">AI 匹配维度分析：</p>
          <div className="space-y-1">
            {Object.entries(breakdown)
              .sort((a, b) => b[1] - a[1])
              .slice(0, 4)
              .map(([key, val]) => {
                const labels = {
                  mentorship_direction: '辅导方向',
                  industry_match: '行业匹配',
                  student_needs: '需求匹配',
                  availability_overlap: '时间吻合',
                  city_proximity: '同城优先',
                  experience_level: '导师经验',
                  personality_match: '性格兼容',
                }
                const pct = Math.min(100, (val / (DEFAULT_WEIGHTS[key] || 25)) * 100)
                return (
                  <div key={key} className="flex items-center gap-2">
                    <span className="text-[10px] text-gray-500 w-16 shrink-0">{labels[key] || key}</span>
                    <div className="flex-1 h-1.5 bg-gray-100 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-blue-400 to-purple-400"
                        style={{ width: `${pct}%`, minWidth: pct > 0 ? 4 : 0 }}
                      />
                    </div>
                    <span className="text-[10px] text-gray-400 w-6 text-right">{Math.round(val)}</span>
                  </div>
                )
              })}
          </div>
        </div>
      )}

      {/* ===== 操作按钮（发消息 + 申请链接） ===== */}
      <div className="border-t border-dashed border-gray-100 mt-3 pt-3 flex items-center justify-between">
        <p className="text-xs text-gray-400">{rec.isMatched ? '已建立链接，可以继续聊天' : '想和这位导师联系？'}</p>
        <div className="flex items-center space-x-2">
          {onChat && (
            <button
              onClick={() => onChat('mentor', mentor.id, mentor.name)}
              className="px-4 py-2 rounded-lg text-sm font-medium bg-gradient-to-r from-blue-500 to-indigo-500 text-white hover:from-blue-600 hover:to-indigo-600 shadow-sm transition-all"
            >
              💬 发消息
            </button>
          )}
          {!rec.isMatched && onApply && (
            <button
              onClick={() => onApply(mentor.id)}
              disabled={isApplying}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                isApplying
                  ? 'bg-gray-100 text-gray-400 cursor-not-allowed'
                  : 'bg-gradient-to-r from-green-500 to-emerald-500 text-white hover:from-green-600 hover:to-emerald-600 shadow-sm hover:shadow-md'
              }`}
            >
              {isApplying ? (
              <span className="flex items-center space-x-1">
                <svg className="animate-spin h-3.5 w-3.5" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/></svg>
                提交中...
              </span>
            ) : '✉ 申请链接'}
          </button>
          )}
        </div>
      </div>

      {/* 已申请/已链接提示（非交互态时显示） */}
      {rec.isMatched && (
        <div className="border-t border-green-100 mt-3 pt-3 flex items-center justify-between">
          <p className="text-xs text-green-500">你们已经是导师与学员的关系了 ✨</p>
          <span className="px-3 py-1 bg-green-100 text-green-600 rounded-lg text-xs font-medium">正在链接中</span>
        </div>
      )}
    </div>
  )
}

const DEFAULT_WEIGHTS = {
  mentorship_direction: 30,
  industry_match: 25,
  student_needs: 25,
  availability_overlap: 20,
  city_proximity: 10,
  experience_level: 10,
  personality_match: 15,
  language_match: 5,
}

function Empty({ text }) {
  return <div className="text-center text-gray-400 py-10">{text}</div>
}
