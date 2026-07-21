import React, { useState, useEffect } from 'react'
import { eventApi } from '../api'
import dayjs from 'dayjs'

const eventTypeMap = { career: '职业分享', psychology: '心理辅导', study: '学业指导', outdoor: '户外拓展' }
const statusMap = { draft: '草稿', open: '报名中', closed: '已关闭', completed: '已完成' }

export default function EventManagement() {
  const [events, setEvents] = useState([])
  const [loading, setLoading] = useState(true)
  const [showCreate, setShowCreate] = useState(false)
  const [selected, setSelected] = useState(null)

  useEffect(() => { fetchEvents() }, [])

  const fetchEvents = async () => {
    setLoading(true)
    try {
      const res = await eventApi.list({ perPage: 50 })
      setEvents(res.data.data)
    } catch (e) { console.error(e) }
    setLoading(false)
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold text-gray-800">活动管理</h2>
        <button onClick={() => setShowCreate(true)} className="px-4 py-1.5 bg-primary-500 text-white rounded-lg text-sm hover:bg-primary-600">
          + 创建活动
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {loading ? (
          <div className="col-span-full text-center py-8 text-gray-400">加载中...</div>
        ) : events.length === 0 ? (
          <div className="col-span-full text-center py-8 text-gray-400">暂无活动</div>
        ) : events.map(e => (
          <div key={e.id} className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 hover:shadow-md transition-shadow cursor-pointer" onClick={() => setSelected(e)}>
            <div className="flex items-start justify-between mb-2">
              <span className="px-2 py-0.5 bg-primary-50 text-primary-600 rounded text-xs">{eventTypeMap[e.eventType] || e.eventType}</span>
              <span className={`px-2 py-0.5 rounded text-xs ${e.status === 'open' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'}`}>
                {statusMap[e.status] || e.status}
              </span>
            </div>
            <h3 className="font-semibold text-gray-800 mb-1">{e.title}</h3>
            <p className="text-xs text-gray-400 mb-3 line-clamp-2">{e.description}</p>
            <div className="flex items-center justify-between text-xs text-gray-500">
              <span>📅 {e.eventDate ? dayjs(e.eventDate).format('MM-DD HH:mm') : '待定'}</span>
              <span>👥 {e.registrationCount}/{e.maxMentors}</span>
            </div>
            {e.targetAudience && <p className="text-xs text-gray-400 mt-2">目标：{e.targetAudience}</p>}
          </div>
        ))}
      </div>

      {/* 活动详情弹窗 */}
      {selected && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50" onClick={() => setSelected(null)}>
          <div className="bg-white rounded-xl p-6 max-w-2xl w-full mx-4 max-h-[80vh] overflow-y-auto" onClick={ev => ev.stopPropagation()}>
            <div className="flex items-start justify-between mb-4">
              <div>
                <h3 className="text-lg font-semibold">{selected.title}</h3>
                <p className="text-sm text-gray-500">{eventTypeMap[selected.eventType]} · {selected.location}</p>
              </div>
              <button onClick={() => setSelected(null)} className="text-gray-400">✕</button>
            </div>
            <div className="space-y-3 text-sm">
              <p className="text-gray-700">{selected.description}</p>
              <div className="grid grid-cols-3 gap-3">
                <div className="bg-gray-50 rounded-lg p-3 text-center">
                  <p className="text-xs text-gray-400">日期</p>
                  <p className="text-sm font-medium text-gray-700">{selected.eventDate ? dayjs(selected.eventDate).format('YYYY-MM-DD') : '待定'}</p>
                </div>
                <div className="bg-gray-50 rounded-lg p-3 text-center">
                  <p className="text-xs text-gray-400">时间</p>
                  <p className="text-sm font-medium text-gray-700">{selected.startTime} - {selected.endTime}</p>
                </div>
                <div className="bg-gray-50 rounded-lg p-3 text-center">
                  <p className="text-xs text-gray-400">报名</p>
                  <p className="text-sm font-medium text-gray-700">{selected.registrationCount}/{selected.maxMentors}</p>
                </div>
              </div>
              {selected.aiPlan && (
                <div className="bg-primary-50 rounded-lg p-3">
                  <p className="text-xs text-primary-600 mb-1">AI 生成的活动方案</p>
                  <pre className="text-xs text-gray-700 whitespace-pre-wrap">{selected.aiPlan}</pre>
                </div>
              )}
              {selected.registrations?.length > 0 && (
                <div>
                  <p className="text-xs text-gray-400 mb-2">报名导师</p>
                  <div className="space-y-1">
                    {selected.registrations.map(r => (
                      <div key={r.id} className="flex items-center justify-between bg-gray-50 rounded px-3 py-2">
                        <span className="text-sm text-gray-700">{r.mentorName} · {r.mentorIndustry}</span>
                        <span className={`text-xs px-2 py-0.5 rounded ${r.status === 'confirmed' ? 'bg-green-100 text-green-700' : 'bg-yellow-100 text-yellow-700'}`}>
                          {r.status === 'confirmed' ? '已确认' : '待确认'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 创建活动弹窗 */}
      {showCreate && <CreateEventModal onClose={() => setShowCreate(false)} onCreated={() => { setShowCreate(false); fetchEvents() }} />}
    </div>
  )
}

function CreateEventModal({ onClose, onCreated }) {
  const [form, setForm] = useState({
    title: '', eventType: 'career', description: '', location: '',
    eventDate: '', startTime: '09:00', endTime: '12:00',
    maxMentors: 5, maxStudents: 30, targetAudience: '高中生', status: 'open',
  })
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async () => {
    if (!form.title || !form.eventDate) { alert('请填写标题和日期'); return }
    setSubmitting(true)
    try {
      await eventApi.create({ ...form, eventDate: new Date(form.eventDate).toISOString() })
      onCreated()
    } catch (e) { alert('创建失败：' + e.message) }
    setSubmitting(false)
  }

  return (
    <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50" onClick={onClose}>
      <div className="bg-white rounded-xl p-6 max-w-lg w-full mx-4 max-h-[80vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <h3 className="text-lg font-semibold mb-4">创建活动</h3>
        <div className="space-y-3">
          <input className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm" placeholder="活动标题" value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} />
          <div className="grid grid-cols-2 gap-3">
            <select className="px-3 py-2 border border-gray-200 rounded-lg text-sm" value={form.eventType} onChange={e => setForm({ ...form, eventType: e.target.value })}>
              <option value="career">职业分享</option>
              <option value="psychology">心理辅导</option>
              <option value="study">学业指导</option>
              <option value="outdoor">户外拓展</option>
            </select>
            <input className="px-3 py-2 border border-gray-200 rounded-lg text-sm" placeholder="目标受众" value={form.targetAudience} onChange={e => setForm({ ...form, targetAudience: e.target.value })} />
          </div>
          <textarea className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm" placeholder="活动描述" rows="3" value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} />
          <input className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm" placeholder="活动地点" value={form.location} onChange={e => setForm({ ...form, location: e.target.value })} />
          <div className="grid grid-cols-3 gap-3">
            <input type="date" className="px-3 py-2 border border-gray-200 rounded-lg text-sm" value={form.eventDate} onChange={e => setForm({ ...form, eventDate: e.target.value })} />
            <input type="time" className="px-3 py-2 border border-gray-200 rounded-lg text-sm" value={form.startTime} onChange={e => setForm({ ...form, startTime: e.target.value })} />
            <input type="time" className="px-3 py-2 border border-gray-200 rounded-lg text-sm" value={form.endTime} onChange={e => setForm({ ...form, endTime: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-gray-400">导师上限</label>
              <input type="number" className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm" value={form.maxMentors} onChange={e => setForm({ ...form, maxMentors: parseInt(e.target.value) })} />
            </div>
            <div>
              <label className="text-xs text-gray-400">学生上限</label>
              <input type="number" className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm" value={form.maxStudents} onChange={e => setForm({ ...form, maxStudents: parseInt(e.target.value) })} />
            </div>
          </div>
        </div>
        <div className="flex justify-end space-x-2 mt-4">
          <button onClick={onClose} className="px-4 py-2 text-gray-600 text-sm">取消</button>
          <button onClick={handleSubmit} disabled={submitting} className="px-4 py-2 bg-primary-500 text-white rounded-lg text-sm hover:bg-primary-600 disabled:opacity-50">
            {submitting ? '创建中...' : '创建'}
          </button>
        </div>
      </div>
    </div>
  )
}
