import React, { useState, useEffect } from 'react'
import { matchingApi, mentorApi, studentApi } from '../api'

export default function MatchingCenter() {
  const [matches, setMatches] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [running, setRunning] = useState(false)
  const [runResult, setRunResult] = useState(null)
  const [autoMsg, setAutoMsg] = useState(null)
  const [statusFilter, setStatusFilter] = useState('')
  const [selected, setSelected] = useState(null)

  // 手动匹配弹窗
  const [showManual, setShowManual] = useState(false)
  const [manualMentors, setManualMentors] = useState([])
  const [manualStudents, setManualStudents] = useState([])
  const [manualLoading, setManualLoading] = useState(false)
  const [manualSubmitting, setManualSubmitting] = useState(false)
  const [formMentorId, setFormMentorId] = useState('')
  const [formStudentId, setFormStudentId] = useState('')
  const [formReason, setFormReason] = useState('')

  useEffect(() => { fetchMatches() }, [page, statusFilter])

  // 静默自动刷新：每 1 秒
  useEffect(() => {
    const timer = setInterval(() => fetchMatches(true), 1000)
    return () => clearInterval(timer)
  }, [page, statusFilter])

  const fetchMatches = async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      const res = await matchingApi.listMatches({ page, perPage: 15, status: statusFilter })
      setMatches(res.data.data)
      setTotal(res.data.total)
    } catch (e) { console.error(e) }
    if (!silent) setLoading(false)
  }

  const handleRun = async () => {
    setRunning(true)
    setRunResult(null)
    try {
      const res = await matchingApi.run({ algorithm: 'stable' })
      setRunResult(res.data)
      fetchMatches()
    } catch (e) {
      alert('匹配失败：' + (e.response?.data?.error || e.message))
    }
    setRunning(false)
  }

  const handleAuto = async () => {
    setRunning(true)
    setRunResult(null)
    setAutoMsg(null)
    try {
      const res = await matchingApi.auto({ algorithm: 'stable' })
      setRunResult(res.data)
      setAutoMsg(res.data.message)
      fetchMatches()
    } catch (e) {
      alert('自动链接失败：' + (e.response?.data?.error || e.message))
    }
    setRunning(false)
  }

  const handleConfirm = async (id) => {
    await matchingApi.confirm(id)
    fetchMatches()
  }

  const handleReject = async (id) => {
    await matchingApi.reject(id)
    fetchMatches()
  }

  // ===== 手动匹配 =====
  const openManual = async () => {
    setShowManual(true)
    setFormMentorId('')
    setFormStudentId('')
    setFormReason('管理员手动匹配')
    setManualLoading(true)
    try {
      const [mRes, sRes] = await Promise.all([
        mentorApi.list({ status: 'approved', perPage: 500 }),
        studentApi.list({ perPage: 500 }),
      ])
      setManualMentors(mRes.data.data || mRes.data || [])
      setManualStudents(sRes.data.data || sRes.data || [])
    } catch (e) { console.error(e) }
    setManualLoading(false)
  }

  const handleManualSubmit = async () => {
    if (!formMentorId || !formStudentId) { alert('请选择导师和学员'); return }
    setManualSubmitting(true)
    try {
      const res = await matchingApi.manualMatch({
        mentorId: Number(formMentorId),
        studentId: Number(formStudentId),
        reason: formReason || '管理员手动匹配',
      })
      alert(res.data.message || '匹配成功！')
      setShowManual(false)
      fetchMatches()
    } catch (e) {
      const msg = e.response?.data?.error || e.message
      if (e.response?.status === 409 && e.response?.data?.existingMatch) {
        alert(msg + '\n\n已有记录，无需重复创建。')
      } else {
        alert('匹配失败：' + msg)
      }
    }
    setManualSubmitting(false)
  }

  const statusMap = {
    ai_recommended: { label: 'AI推荐', color: 'bg-blue-100 text-blue-700' },
    confirmed: { label: '已确认', color: 'bg-green-100 text-green-700' },
    rejected: { label: '已拒绝', color: 'bg-red-100 text-red-700' },
    active: { label: '进行中', color: 'bg-green-100 text-green-700' },
    ended: { label: '已结束', color: 'bg-gray-100 text-gray-700' },
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold text-gray-800">匹配中心</h2>
        <div className="flex items-center space-x-2">
          <select value={statusFilter} onChange={e => { setStatusFilter(e.target.value); setPage(1) }}
            className="px-3 py-1.5 border border-gray-200 rounded-lg text-sm">
            <option value="">全部状态</option>
            <option value="ai_recommended">AI推荐</option>
            <option value="confirmed">已确认</option>
            <option value="rejected">已拒绝</option>
          </select>
          <button
            onClick={handleAuto}
            disabled={running}
            className="px-4 py-1.5 bg-green-500 text-white rounded-lg text-sm hover:bg-green-600 disabled:opacity-50 flex items-center"
          >
            {running ? (
              <><span className="animate-spin mr-1">⟳</span> 链接中...</>
            ) : (
              <>🤖 AI 自动链接</>
            )}
          </button>
          <button
            onClick={handleRun}
            disabled={running}
            className="px-4 py-1.5 bg-primary-500 text-white rounded-lg text-sm hover:bg-primary-600 disabled:opacity-50 flex items-center"
          >
            {running ? (
              <><span className="animate-spin mr-1">⟳</span> AI 匹配中...</>
            ) : (
              <>🤖 执行 AI 匹配</>
            )}
          </button>
          <button
            onClick={openManual}
            className="px-4 py-1.5 bg-orange-500 text-white rounded-lg text-sm hover:bg-orange-600 flex items-center"
          >
            ✋ 手动匹配
          </button>
        </div>
      </div>

      {/* 匹配结果统计 */}
      {runResult && (
        <div className="bg-green-50 border border-green-200 rounded-xl p-4">
          <h3 className="text-sm font-semibold text-green-800 mb-2">✅ AI 匹配完成</h3>
          {autoMsg && <p className="text-sm text-green-700 mb-2">🤖 {autoMsg}</p>}
          <div className="flex space-x-6 text-sm">
            <span>匹配学生：<b>{runResult.stats.total}</b></span>
            <span>成功配对：<b className="text-green-600">{runResult.stats.matched}</b></span>
            <span>未匹配：<b className="text-orange-500">{runResult.stats.unmatched}</b></span>
            <span>平均得分：<b>{runResult.stats.avgScore}</b></span>
          </div>
        </div>
      )}

      {/* 匹配列表 */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        {/* ===== 移动端：卡片列表视图 ===== */}
        <div className="md:hidden">
          {loading ? (
            <div className="text-center py-8 text-gray-400 text-sm">加载中...</div>
          ) : matches.length === 0 ? (
            <div className="text-center py-10 text-gray-400 text-sm px-6">暂无匹配记录</div>
          ) : (
            <div className="divide-y divide-gray-50">
              {matches.map(m => (
                <div key={m.id} className="p-4 space-y-2.5">
                  {/* 导师 ↔ 学员 */}
                  <div className="flex items-center justify-between">
                    <div className="min-w-0 flex-1 pr-3">
                      <p className="text-[11px] text-gray-400 mb-0.5">导师</p>
                      <p className="text-sm font-semibold text-gray-800 truncate">{m.mentorName}</p>
                    </div>
                    <span className="text-lg text-primary-300 shrink-0">↔</span>
                    <div className="min-w-0 flex-1 pl-3">
                      <p className="text-[11px] text-gray-400 mb-0.5">学员</p>
                      <p className="text-sm font-semibold text-gray-800 truncate">{m.studentName}</p>
                    </div>
                  </div>

                  {/* 得分 + 状态 */}
                  <div className="flex items-center justify-between">
                    <span className={`font-bold text-base ${m.score >= 70 ? 'text-green-600' : m.score >= 50 ? 'text-yellow-600' : 'text-red-500'}`}>
                      {m.score}<span className="text-xs text-gray-400 font-normal">/100</span>
                    </span>
                    <span className={`px-2 py-0.5 rounded text-xs ${(statusMap[m.status] || {}).color || 'bg-gray-100'}`}>
                      {(statusMap[m.status] || {}).label || m.status}
                    </span>
                  </div>

                  {/* 理由 */}
                  <p className={`text-xs text-gray-500 ${m.reason ? '' : 'italic'}`}
                     onClick={() => m.reason && setSelected(m)}>
                    {m.reason || '无匹配理由'}
                  </p>

                  {/* 操作按钮 */}
                  {m.status === 'ai_recommended' && (
                    <div className="flex space-x-2 pt-1">
                      <button onClick={() => handleConfirm(m.id)} className="flex-1 py-2 bg-green-500 text-white rounded-lg text-xs font-medium hover:bg-green-600 active:scale-[0.98]">✅ 确认</button>
                      <button onClick={() => handleReject(m.id)} className="flex-1 py-2 bg-gray-200 text-gray-600 rounded-lg text-xs font-medium hover:bg-gray-300 active:scale-[0.98]">❌ 拒绝</button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
          {/* 分页 */}
          <div className="flex items-center justify-between px-4 py-3 border-t border-gray-100">
            <span className="text-xs text-gray-400">共 {total} 条</span>
            <div className="flex space-x-1">
              <button disabled={page <= 1} onClick={() => setPage(page - 1)} className="px-3 py-1.5 border border-gray-200 rounded-lg text-sm disabled:opacity-50">上一页</button>
            <span className="px-3 py-1 text-sm text-gray-600">第 {page} 页</span>
            <button disabled={matches.length < 15} onClick={() => setPage(page + 1)} className="px-3 py-1 border border-gray-200 rounded text-sm disabled:opacity-50">下一页</button>
          </div>
        </div>
      </div> {/* end md:hidden */}

        {/* ===== 桌面端：表格视图 ===== */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm min-w-[720px]">
            <thead className="bg-gray-50 text-gray-500">
              <tr>
                <th className="px-4 py-3 text-left font-medium">导师</th>
                <th className="px-4 py-3 text-left font-medium">学生</th>
                <th className="px-4 py-3 text-left font-medium">匹配得分</th>
                <th className="px-4 py-3 text-left font-medium">匹配理由</th>
                <th className="px-4 py-3 text-left font-medium">状态</th>
                <th className="px-4 py-3 text-left font-medium">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {loading ? (
                <tr><td colSpan="6" className="text-center py-8 text-gray-400">加载中...</td></tr>
              ) : matches.length === 0 ? (
                <tr><td colSpan="6" className="text-center py-8 text-gray-400">暂无匹配记录，点击「执行 AI 匹配」开始</td></tr>
              ) : matches.map(m => (
                <tr key={m.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 font-medium text-gray-800">{m.mentorName}</td>
                  <td className="px-4 py-3 font-medium text-gray-800">{m.studentName}</td>
                  <td className="px-4 py-3">
                    <span className={`font-bold text-lg ${m.score >= 70 ? 'text-green-600' : m.score >= 50 ? 'text-yellow-600' : 'text-red-500'}`}>
                      {m.score}
                    </span>
                    <span className="text-xs text-gray-400">/100</span>
                  </td>
                  <td className="px-4 py-3 max-w-xs">
                    <p className="text-gray-600 text-xs truncate cursor-pointer hover:text-primary-600" onClick={() => setSelected(m)}>
                      {m.reason || '点击查看详情'}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded text-xs ${(statusMap[m.status] || {}).color || 'bg-gray-100'}`}>
                      {(statusMap[m.status] || {}).label || m.status}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {m.status === 'ai_recommended' && (
                      <div className="flex space-x-1">
                        <button onClick={() => handleConfirm(m.id)} className="px-2 py-1 bg-green-500 text-white rounded text-xs hover:bg-green-600">确认</button>
                        <button onClick={() => handleReject(m.id)} className="px-2 py-1 bg-gray-200 text-gray-600 rounded text-xs hover:bg-gray-300">拒绝</button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {/* 分页 */}
          <div className="flex items-center justify-between px-4 py-3 border-t border-gray-100">
            <span className="text-xs text-gray-400">共 {total} 条</span>
            <div className="flex space-x-1">
              <button disabled={page <= 1} onClick={() => setPage(page - 1)} className="px-3 py-1 border border-gray-200 rounded text-sm disabled:opacity-50">上一页</button>
              <span className="px-3 py-1 text-sm text-gray-600">第 {page} 页</span>
              <button disabled={matches.length < 15} onClick={() => setPage(page + 1)} className="px-3 py-1 border border-gray-200 rounded text-sm disabled:opacity-50">下一页</button>
            </div>
          </div>
        </div>
      </div>

      {/* 匹配详情弹窗 */}
      {selected && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50" onClick={() => setSelected(null)}>
          <div className="bg-white rounded-xl p-6 max-w-lg w-full mx-4" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold">匹配详情</h3>
              <button onClick={() => setSelected(null)} className="text-gray-400">✕</button>
            </div>
            <div className="space-y-4">
              <div className="flex items-center justify-center space-x-4">
                <div className="text-center">
                  <p className="text-xs text-gray-400">导师</p>
                  <p className="font-semibold text-gray-800">{selected.mentorName}</p>
                </div>
                <span className="text-2xl text-primary-500">↔</span>
                <div className="text-center">
                  <p className="text-xs text-gray-400">学生</p>
                  <p className="font-semibold text-gray-800">{selected.studentName}</p>
                </div>
                <span className="text-2xl font-bold text-green-600 ml-4">{selected.score}</span>
              </div>
              <div className="bg-gray-50 rounded-lg p-4">
                <p className="text-xs text-gray-400 mb-2">各维度得分</p>
                <div className="space-y-2">
                  {Object.entries(selected.scoreBreakdown || {}).map(([key, val]) => (
                    <div key={key} className="flex items-center">
                      <span className="text-xs text-gray-600 w-32">{key}</span>
                      <div className="flex-1 bg-gray-200 rounded-full h-2 mx-2">
                        <div className="bg-primary-500 h-2 rounded-full" style={{ width: `${Math.min(val, 100)}%` }}></div>
                      </div>
                      <span className="text-xs text-gray-700 w-8 text-right">{val}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="bg-primary-50 rounded-lg p-4">
                <p className="text-xs text-primary-600 mb-1">AI 生成的匹配理由</p>
                <p className="text-sm text-gray-700">{selected.reason}</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===== 手动匹配弹窗 ===== */}
      {showManual && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50" onClick={() => setShowManual(false)}>
          <div className="bg-white rounded-2xl p-6 max-w-md w-full mx-4 shadow-xl" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-lg font-bold text-gray-800">✋ 手动匹配导师与学员</h3>
              <button onClick={() => setShowManual(false)} className="text-gray-400 hover:text-gray-600 text-xl">✕</button>
            </div>

            {manualLoading ? (
              <div className="text-center py-8 text-gray-400 text-sm">加载导师和学员列表...</div>
            ) : (
              <div className="space-y-4">
                {/* 导师选择 */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">选择导师 *</label>
                  <select
                    value={formMentorId}
                    onChange={e => setFormMentorId(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-orange-200 focus:border-orange-400 outline-none"
                  >
                    <option value="">— 请选择导师 —</option>
                    {manualMentors.filter(m => m.status === 'approved').map(m => (
                      <option key={m.id} value={m.id}>
                        {m.name}（{m.industry || ''} · {m.city || ''}）
                      </option>
                    ))}
                  </select>
                  <p className="text-xs text-gray-400 mt-0.5">仅显示已审核通过的导师，共 {manualMentors.filter(m => m.status === 'approved').length} 位</p>
                </div>

                {/* 学员选择 */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">选择学员 *</label>
                  <select
                    value={formStudentId}
                    onChange={e => setFormStudentId(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-orange-200 focus:border-orange-400 outline-none"
                  >
                    <option value="">— 请选择学员 —</option>
                    {manualStudents.map(s => (
                      <option key={s.id} value={s.id}>
                        {s.name}（{s.age || '?'}岁 · {s.city || ''}）
                      </option>
                    ))}
                  </select>
                  <p className="text-xs text-gray-400 mt-0.5">共 {manualStudents.length} 位学员</p>
                </div>

                {/* 匹配理由 */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">匹配备注（可选）</label>
                  <input
                    type="text"
                    value={formReason}
                    onChange={e => setFormReason(e.target.value)}
                    placeholder="如：该学员专业方向与导师高度契合"
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:ring-2 focus:ring-orange-200 focus:border-orange-400 outline-none"
                  />
                </div>

                {/* 提示信息 */}
                <div className="bg-orange-50 border border-orange-200 rounded-lg p-3 text-xs text-orange-700">
                  ⚠️ 手动匹配将直接建立<strong>已确认</strong>的导师关系，无需再经 AI 推荐或人工确认步骤。
                </div>

                {/* 按钮 */}
                <div className="flex space-x-3 pt-1">
                  <button
                    onClick={() => setShowManual(false)}
                    className="flex-1 px-4 py-2 border border-gray-200 rounded-lg text-sm text-gray-600 hover:bg-gray-50"
                  >
                    取消
                  </button>
                  <button
                    onClick={handleManualSubmit}
                    disabled={manualSubmitting || !formMentorId || !formStudentId}
                    className="flex-1 px-4 py-2 bg-orange-500 text-white rounded-lg text-sm hover:bg-orange-600 disabled:opacity-50 flex items-center justify-center"
                  >
                    {manualSubmitting ? (
                      <><span className="animate-spin mr-1">⟳</span> 提交中...</>
                    ) : (
                      '✅ 确认手动匹配'
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
