import React, { useState, useEffect } from 'react'
import { notificationApi } from '../api'
import dayjs from 'dayjs'

const channelMap = { wechat: '微信', feishu: '飞书', sms: '短信', email: '邮件' }
const templateMap = {
  WELCOME: '新导师欢迎', MATCH_SUCCESS: '匹配成功', FIRST_CONTACT: '首次沟通提醒',
  EVENT_INVITE: '活动邀请', EVENT_REMINDER: '活动提醒', EVENT_FOLLOWUP: '活动反馈',
  EVALUATION: '季度评估', GRADE_CHANGE: '等级变更', INACTIVE_WARN: '不活跃提醒',
  BIRTHDAY: '生日祝福', FESTIVAL: '节日问候', RECRUITMENT: '招募通知',
  INFO_UPDATE: '信息更新', EMERGENCY: '紧急通知',
}

export default function NotificationLog() {
  const [notifications, setNotifications] = useState([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [filterType, setFilterType] = useState('')
  const [selected, setSelected] = useState(null)

  useEffect(() => { fetchNotifications() }, [page, filterType])

  const fetchNotifications = async () => {
    setLoading(true)
    try {
      const res = await notificationApi.list({ page, perPage: 15, type: filterType })
      setNotifications(res.data.data)
      setTotal(res.data.total)
    } catch (e) { console.error(e) }
    setLoading(false)
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold text-gray-800">通知日志</h2>
        <select value={filterType} onChange={e => { setFilterType(e.target.value); setPage(1) }}
          className="px-3 py-1.5 border border-gray-200 rounded-lg text-sm">
          <option value="">全部类型</option>
          {Object.entries(templateMap).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>

      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-gray-500">
            <tr>
              <th className="px-4 py-3 text-left font-medium">类型</th>
              <th className="px-4 py-3 text-left font-medium">接收者</th>
              <th className="px-4 py-3 text-left font-medium">渠道</th>
              <th className="px-4 py-3 text-left font-medium">内容预览</th>
              <th className="px-4 py-3 text-left font-medium">时间</th>
              <th className="px-4 py-3 text-left font-medium">状态</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {loading ? (
              <tr><td colSpan="6" className="text-center py-8 text-gray-400">加载中...</td></tr>
            ) : notifications.length === 0 ? (
              <tr><td colSpan="6" className="text-center py-8 text-gray-400">暂无通知记录</td></tr>
            ) : notifications.map(n => (
              <tr key={n.id} className="hover:bg-gray-50 cursor-pointer" onClick={() => setSelected(n)}>
                <td className="px-4 py-3">
                  <span className="px-2 py-0.5 bg-primary-50 text-primary-600 rounded text-xs">{templateMap[n.templateType] || n.templateType}</span>
                </td>
                <td className="px-4 py-3 text-gray-700">{n.recipientName}</td>
                <td className="px-4 py-3 text-gray-600">{channelMap[n.channel] || n.channel}</td>
                <td className="px-4 py-3 max-w-xs">
                  <p className="text-xs text-gray-500 truncate">{n.content?.substring(0, 50)}...</p>
                </td>
                <td className="px-4 py-3 text-xs text-gray-400">{n.createdAt ? dayjs(n.createdAt).format('MM-DD HH:mm') : '-'}</td>
                <td className="px-4 py-3">
                  <span className="px-2 py-0.5 bg-green-100 text-green-700 rounded text-xs">已发送</span>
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
            <button disabled={notifications.length < 15} onClick={() => setPage(page + 1)} className="px-3 py-1 border border-gray-200 rounded text-sm disabled:opacity-50">下一页</button>
          </div>
        </div>
      </div>

      {/* 通知详情弹窗 */}
      {selected && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50" onClick={() => setSelected(null)}>
          <div className="bg-white rounded-xl p-6 max-w-md w-full mx-4" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold">{selected.subject}</h3>
              <button onClick={() => setSelected(null)} className="text-gray-400">✕</button>
            </div>
            <div className="space-y-3">
              <div className="flex items-center space-x-4 text-sm">
                <span className="text-gray-400">接收者：</span><span className="text-gray-700">{selected.recipientName}</span>
                <span className="text-gray-400">渠道：</span><span className="text-gray-700">{channelMap[selected.channel]}</span>
              </div>
              <div className="bg-gray-50 rounded-lg p-4">
                <p className="text-sm text-gray-700 whitespace-pre-wrap leading-relaxed">{selected.content}</p>
              </div>
              {selected.context && Object.keys(selected.context).length > 0 && (
                <div className="text-xs text-gray-400">
                  <p>上下文：</p>
                  <pre className="bg-gray-50 rounded p-2 mt-1 overflow-x-auto">{JSON.stringify(selected.context, null, 2)}</pre>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
