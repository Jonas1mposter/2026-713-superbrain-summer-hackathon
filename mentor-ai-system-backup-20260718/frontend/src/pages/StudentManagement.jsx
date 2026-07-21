import React, { useState, useEffect } from 'react'
import { studentApi } from '../api'

export default function StudentManagement() {
  const [students, setStudents] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [keyword, setKeyword] = useState('')

  useEffect(() => { fetchStudents() }, [page, keyword])

  // 静默自动刷新：每 1 秒
  useEffect(() => {
    const timer = setInterval(() => fetchStudents(true), 1000)
    return () => clearInterval(timer)
  }, [page, keyword])

  const fetchStudents = async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      const res = await studentApi.list({ page, perPage: 15, keyword })
      setStudents(res.data.data)
      setTotal(res.data.total)
    } catch (e) { console.error(e) }
    if (!silent) setLoading(false)
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold text-gray-800">学生管理</h2>
        <input
          type="text" placeholder="搜索姓名..." value={keyword}
          onChange={e => setKeyword(e.target.value)}
          className="px-3 py-1.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:border-primary-400"
        />
      </div>

      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-gray-500">
            <tr>
              <th className="px-4 py-3 text-left font-medium">姓名</th>
              <th className="px-4 py-3 text-left font-medium">年级</th>
              <th className="px-4 py-3 text-left font-medium">城市</th>
              <th className="px-4 py-3 text-left font-medium">联系方式</th>
              <th className="px-4 py-3 text-left font-medium">需求方向</th>
              <th className="px-4 py-3 text-left font-medium">感兴趣行业</th>
              <th className="px-4 py-3 text-left font-medium">状态</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {loading ? (
              <tr><td colSpan="7" className="text-center py-8 text-gray-400">加载中...</td></tr>
            ) : students.length === 0 ? (
              <tr><td colSpan="7" className="text-center py-8 text-gray-400">暂无数据</td></tr>
            ) : students.map(s => (
              <tr key={s.id} className="hover:bg-gray-50">
                <td className="px-4 py-3">
                  <div className="font-medium text-gray-800">{s.name}</div>
                  <div className="text-xs text-gray-400">{s.age}岁 · {s.gender}</div>
                </td>
                <td className="px-4 py-3 text-gray-600">{s.grade}</td>
                <td className="px-4 py-3 text-gray-600">{s.city}</td>
                <td className="px-4 py-3 text-gray-600 text-xs">{s.phone || '-'}</td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap gap-1">
                    {(s.mentorshipDirections || []).map((d, i) => (
                      <span key={i} className="px-2 py-0.5 bg-primary-50 text-primary-600 rounded text-xs">{d}</span>
                    ))}
                  </div>
                </td>
                <td className="px-4 py-3 text-gray-600">{(s.interestedIndustries || []).join('、')}</td>
                <td className="px-4 py-3">
                  <span className={`px-2 py-0.5 rounded text-xs ${s.status === 'matched' ? 'bg-green-100 text-green-700' : 'bg-yellow-100 text-yellow-700'}`}>
                    {s.status === 'matched' ? '已匹配' : s.status === 'pending' ? '待匹配' : s.status}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="flex items-center justify-between px-4 py-3 border-t border-gray-100">
          <span className="text-xs text-gray-400">共 {total} 条</span>
          <div className="flex space-x-1">
            <button disabled={page <= 1} onClick={() => setPage(page - 1)} className="px-3 py-1 border border-gray-200 rounded text-sm disabled:opacity-50">上一页</button>
            <span className="px-3 py-1 text-sm text-gray-600">第 {page} 页</span>
            <button disabled={students.length < 15} onClick={() => setPage(page + 1)} className="px-3 py-1 border border-gray-200 rounded text-sm disabled:opacity-50">下一页</button>
          </div>
        </div>
      </div>
    </div>
  )
}
