import React, { useState, useEffect } from 'react'
import { mentorApi } from '../api'
import LevelBadge from '../components/LevelBadge'

const gradeColors = { S: 'bg-red-100 text-red-700', A: 'bg-orange-100 text-orange-700', B: 'bg-yellow-100 text-yellow-700', C: 'bg-blue-100 text-blue-700', D: 'bg-gray-100 text-gray-700' }
const statusColors = { approved: 'bg-green-100 text-green-700', pending: 'bg-yellow-100 text-yellow-700', rejected: 'bg-red-100 text-red-700', active: 'bg-green-100 text-green-700', deleted: 'bg-gray-200 text-gray-500' }

export default function MentorManagement() {
  const [mentors, setMentors] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [filters, setFilters] = useState({ status: '', industry: '', keyword: '' })
  const [selected, setSelected] = useState(null)

  useEffect(() => { fetchMentors() }, [page, filters])

  // 静默自动刷新：每 1 秒拉取最新数据（不显示 loading）
  useEffect(() => {
    const timer = setInterval(() => fetchMentors(true), 1000)
    return () => clearInterval(timer)
  }, [page, filters])

  const fetchMentors = async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      const res = await mentorApi.list({ page, perPage: 15, ...filters })
      setMentors(res.data.data)
      setTotal(res.data.total)
    } catch (e) { console.error(e) }
    setLoading(false)
  }

  const handleApprove = async (id) => {
    await mentorApi.approve(id)
    fetchMentors()
  }

  const handleReject = async (id) => {
    await mentorApi.reject(id)
    fetchMentors()
  }

  const handleDelete = async (id, name) => {
    if (!confirm(`⚠️ 确定要删除导师「${name}」吗？\n\n删除后：\n• 该导师将被强制下线\n• 所有匹配关系将被解除\n• 该导师登录后将看到「已被删除」提示\n\n此操作不可撤销！`)) return
    try {
      await mentorApi.delete(id)
      alert('✅ 已删除')
      fetchMentors()
      if (selected?.id === id) setSelected(null)
    } catch (e) {
      alert('删除失败：' + (e.response?.data?.error || e.message))
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold text-gray-800">导师管理</h2>
        <div className="flex items-center space-x-2">
          <input
            type="text" placeholder="搜索姓名..." value={filters.keyword}
            onChange={e => setFilters({ ...filters, keyword: e.target.value })}
            className="px-3 py-1.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:border-primary-400"
          />
          <select value={filters.status} onChange={e => setFilters({ ...filters, status: e.target.value })}
            className="px-3 py-1.5 border border-gray-200 rounded-lg text-sm">
            <option value="">全部状态</option>
            <option value="pending">待审核</option>
            <option value="approved">已通过</option>
            <option value="rejected">已拒绝</option>
          </select>
          <select value={filters.industry} onChange={e => setFilters({ ...filters, industry: e.target.value })}
            className="px-3 py-1.5 border border-gray-200 rounded-lg text-sm">
            <option value="">全部行业</option>
            <option value="科技">科技</option>
            <option value="金融">金融</option>
            <option value="教育">教育</option>
            <option value="医疗">医疗</option>
            <option value="法律">法律</option>
          </select>
          <button onClick={fetchMentors} className="px-3 py-1.5 bg-primary-50 text-primary-600 rounded-lg text-sm hover:bg-primary-100 flex items-center gap-1">
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2"><path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>
            刷新
          </button>
        </div>
      </div>

      {/* 表格 */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-gray-500">
            <tr>
              <th className="px-4 py-3 text-left font-medium">姓名</th>
              <th className="px-4 py-3 text-left font-medium">行业/职位</th>
              <th className="px-4 py-3 text-left font-medium">城市</th>
              <th className="px-4 py-3 text-left font-medium">联系方式</th>
              <th className="px-4 py-3 text-left font-medium">辅导方向</th>
              <th className="px-4 py-3 text-left font-medium">AI初筛</th>
              <th className="px-4 py-3 text-left font-medium">等级</th>
              <th className="px-4 py-3 text-left font-medium">状态</th>
              <th className="px-4 py-3 text-left font-medium">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {loading ? (
              <tr><td colSpan="9" className="text-center py-8 text-gray-400">加载中...</td></tr>
            ) : mentors.length === 0 ? (
              <tr><td colSpan="9" className="text-center py-8 text-gray-400">暂无数据</td></tr>
            ) : mentors.map(m => (
              <tr key={m.id} className="hover:bg-gray-50 cursor-pointer" onClick={() => setSelected(m)}>
                <td className="px-4 py-3">
                  <div className="font-medium text-gray-800">{m.name}</div>
                  <div className="text-xs text-gray-400">{m.yearsOfExperience}年经验</div>
                </td>
                <td className="px-4 py-3">
                  <div className="text-gray-700">{m.industry}</div>
                  <div className="text-xs text-gray-400">{m.position}</div>
                </td>
                <td className="px-4 py-3 text-gray-600">{m.city}</td>
                <td className="px-4 py-3">
                  <div className="text-gray-700 text-xs">{m.phone || '-'}</div>
                  <div className="text-gray-400 text-xs">{m.email || '-'}</div>
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap gap-1">
                    {(m.mentorshipDirections || []).slice(0, 2).map((d, i) => (
                      <span key={i} className="px-2 py-0.5 bg-primary-50 text-primary-600 rounded text-xs">{d}</span>
                    ))}
                  </div>
                </td>
                <td className="px-4 py-3">
                  <span className={`font-semibold ${m.aiScreening?.score >= 70 ? 'text-green-600' : m.aiScreening?.score >= 50 ? 'text-yellow-600' : 'text-red-500'}`}>
                    {m.aiScreening?.score?.toFixed(0) || '-'}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <LevelBadge levelInfo={m.levelInfo} />
                </td>
                <td className="px-4 py-3">
                  <span className={`px-2 py-0.5 rounded text-xs ${statusColors[m.status] || 'bg-gray-100'}`}>
                    {m.status === 'pending' ? '待审核' : m.status === 'approved' ? '已通过' : m.status === 'rejected' ? '已拒绝' : m.status === 'deleted' ? '已删除' : m.status}
                  </span>
                </td>
                <td className="px-4 py-3" onClick={e => e.stopPropagation()}>
                  <div className="flex space-x-1">
                    {m.status === 'pending' && (
                      <>
                        <button onClick={() => handleApprove(m.id)} className="px-2 py-1 bg-green-500 text-white rounded text-xs hover:bg-green-600">通过</button>
                        <button onClick={() => handleReject(m.id)} className="px-2 py-1 bg-gray-200 text-gray-600 rounded text-xs hover:bg-gray-300">拒绝</button>
                      </>
                    )}
                    {m.status !== 'deleted' && (
                      <button onClick={() => handleDelete(m.id, m.name)} className="px-2 py-1 bg-red-50 text-red-500 rounded text-xs hover:bg-red-100 border border-red-200">删除</button>
                    )}
                  </div>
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
            <button disabled={mentors.length < 15} onClick={() => setPage(page + 1)} className="px-3 py-1 border border-gray-200 rounded text-sm disabled:opacity-50">下一页</button>
          </div>
        </div>
      </div>

      {/* 详情弹窗 */}
      {selected && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50" onClick={() => setSelected(null)}>
          <div className="bg-white rounded-xl p-6 max-w-2xl w-full mx-4 max-h-[80vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex items-start justify-between mb-4">
              <div>
                <h3 className="text-lg font-semibold text-gray-800">{selected.name}</h3>
                <p className="text-sm text-gray-500">{selected.industry} · {selected.position} · {selected.city}</p>
              </div>
              <button onClick={() => setSelected(null)} className="text-gray-400 hover:text-gray-600">✕</button>
            </div>
            <div className="space-y-3 text-sm">
              <div className="bg-blue-50 rounded-lg p-3">
                <p className="text-blue-600 text-xs mb-1">联系方式</p>
                <div className="text-gray-700">
                  <span className="text-gray-400">手机：</span>{selected.phone || '未填写'}　
                  <span className="text-gray-400">邮箱：</span>{selected.email || '未填写'}
                </div>
              </div>
              <div><span className="text-gray-400">公司：</span><span className="text-gray-700">{selected.company}</span></div>
              <div><span className="text-gray-400">工作年限：</span><span className="text-gray-700">{selected.yearsOfExperience} 年</span></div>
              <div><span className="text-gray-400">可带学生数：</span><span className="text-gray-700">{selected.capacity} 人</span></div>
              <div><span className="text-gray-400">技能：</span><span className="text-gray-700">{(selected.skills || []).join('、')}</span></div>
              <div><span className="text-gray-400">辅导方向：</span><span className="text-gray-700">{(selected.mentorshipDirections || []).join('、')}</span></div>
              <div><span className="text-gray-400">可服务年龄段：</span><span className="text-gray-700">{(selected.targetAgeGroups || []).join('、')}</span></div>
              <div className="bg-gray-50 rounded-lg p-3">
                <p className="text-gray-400 text-xs mb-1">个人介绍</p>
                <p className="text-gray-700">{selected.bio}</p>
              </div>
              <div className="bg-primary-50 rounded-lg p-3">
                <p className="text-primary-600 text-xs mb-1">AI 生成的导师画像</p>
                <p className="text-gray-700 text-sm">{selected.portrait?.summary}</p>
                <div className="flex flex-wrap gap-1 mt-2">
                  {(selected.portrait?.tags || []).map((tag, i) => (
                    <span key={i} className="px-2 py-0.5 bg-white text-primary-600 rounded text-xs">{tag}</span>
                  ))}
                </div>
              </div>
              <div className="bg-amber-50 rounded-lg p-3">
                <p className="text-amber-600 text-xs mb-1">AI 初筛结果</p>
                <p className="text-gray-700"><span className="font-semibold">{selected.aiScreening?.score?.toFixed(0)}分</span> · {selected.aiScreening?.notes}</p>
              </div>
              <div><span className="text-gray-400">教学理念：</span><span className="text-gray-700">{selected.teachingPhilosophy}</span></div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
