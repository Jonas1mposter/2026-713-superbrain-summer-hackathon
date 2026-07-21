import React, { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import ReactECharts from 'echarts-for-react'
import { dashboardApi } from '../api'

export default function Dashboard() {
  const [stats, setStats] = useState(null)
  const [gradeDist, setGradeDist] = useState([])
  const [activityTrend, setActivityTrend] = useState([])
  const [matchTrend, setMatchTrend] = useState([])
  const [automation, setAutomation] = useState(null)
  const [loading, setLoading] = useState(true)
  const navigate = useNavigate()

  useEffect(() => {
    Promise.all([
      dashboardApi.stats(),
      dashboardApi.gradeDist(),
      dashboardApi.activityTrend(),
      dashboardApi.matchTrend(),
      dashboardApi.automation(),
    ]).then(([s, g, a, m, auto]) => {
      setStats(s.data)
      setGradeDist(g.data)
      setActivityTrend(a.data)
      setMatchTrend(m.data)
      setAutomation(auto.data)
      setLoading(false)
    }).catch(err => {
      console.error('Dashboard data error:', err)
      setLoading(false)
    })
  }, [])

  if (loading) return <div className="flex items-center justify-center h-full text-gray-400">加载中...</div>

  const statCards = [
    { label: '导师总数', value: stats?.mentors?.total || 0, sub: `待审核 ${stats?.mentors?.pending || 0}`, color: 'blue' },
    { label: '学生总数', value: stats?.students?.total || 0, sub: `已匹配 ${stats?.students?.matched || 0}`, color: 'green' },
    { label: '本月活动', value: stats?.events?.thisMonth || 0, sub: `总计 ${stats?.events?.total || 0}`, color: 'purple' },
    { label: '匹配成功率', value: `${stats?.matches?.successRate || 0}%`, sub: `已确认 ${stats?.matches?.confirmed || 0}`, color: 'orange' },
    { label: '今日通知', value: stats?.notifications?.today || 0, sub: `总计 ${stats?.notifications?.total || 0}`, color: 'teal' },
    { label: '自动化率', value: `${stats?.aiAgentStatus?.automationRate || 0}%`, sub: `AI自动处理`, color: 'indigo' },
  ]

  const colorMap = {
    blue: 'bg-blue-50 text-blue-600',
    green: 'bg-green-50 text-green-600',
    purple: 'bg-purple-50 text-purple-600',
    orange: 'bg-orange-50 text-orange-600',
    teal: 'bg-teal-50 text-teal-600',
    indigo: 'bg-indigo-50 text-indigo-600',
  }

  // 导师等级分布饼图
  const gradeChartOption = {
    tooltip: { trigger: 'item' },
    legend: { bottom: 0 },
    series: [{
      type: 'pie',
      radius: ['40%', '70%'],
      avoidLabelOverlap: false,
      label: { show: true, formatter: '{b}: {c}' },
      data: gradeDist,
      color: ['#ef4444', '#f97316', '#eab308', '#22c55e', '#3b82f6'],
    }],
  }

  // 月度活动趋势
  const activityChartOption = {
    tooltip: { trigger: 'axis' },
    legend: { data: ['活动数', '报名数', '匹配数'] },
    xAxis: { type: 'category', data: activityTrend.map(d => d.month) },
    yAxis: { type: 'value' },
    series: [
      { name: '活动数', type: 'line', smooth: true, data: activityTrend.map(d => d.events), itemStyle: { color: '#3b82f6' } },
      { name: '报名数', type: 'line', smooth: true, data: activityTrend.map(d => d.registrations), itemStyle: { color: '#22c55e' } },
      { name: '匹配数', type: 'line', smooth: true, data: activityTrend.map(d => d.matches), itemStyle: { color: '#f97316' } },
    ],
  }

  // 匹配成功率趋势
  const matchChartOption = {
    tooltip: { trigger: 'axis', formatter: '{b}: {c}%' },
    xAxis: { type: 'category', data: matchTrend.map(d => d.month) },
    yAxis: { type: 'value', max: 100, axisLabel: { formatter: '{value}%' } },
    series: [{
      type: 'bar',
      data: matchTrend.map(d => d.rate),
      itemStyle: { color: '#22c55e', borderRadius: [4, 4, 0, 0] },
      label: { show: true, position: 'top', formatter: '{c}%' },
    }],
  }

  return (
    <div className="space-y-6">
      {/* 今日待确认 */}
      {stats?.pendingItems?.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
          <h3 className="text-sm font-semibold text-amber-800 mb-2 flex items-center">
            <span className="mr-2">🎯</span> 今日待确认事项（{stats.pendingItems.length}件）
          </h3>
          <div className="space-y-2">
            {stats.pendingItems.map((item, i) => (
              <div key={i} className="flex items-center justify-between bg-white rounded-lg px-3 py-2">
                <span className="text-sm text-gray-700">{item.message}</span>
                <span className="text-xs text-gray-400">{item.type}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 新加入人员（后台可见：新导师 / 新学员 / AI 自动链接） */}
      {stats?.recentJoins && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* 待审核导师 */}
          <div className="bg-white rounded-xl p-5 border border-gray-100 shadow-sm">
            <h3 className="text-sm font-semibold text-gray-700 mb-3 flex items-center">👥 待审核导师 ({stats.recentJoins.counts.pendingMentors})</h3>
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {stats.recentJoins.pendingMentors.length === 0 ? <p className="text-xs text-gray-400">暂无待审核</p> :
                stats.recentJoins.pendingMentors.map(m => (
                  <div key={m.id} className="flex items-center justify-between bg-amber-50 rounded-lg px-3 py-2">
                    <div className="min-w-0">
                      <p className="text-sm text-gray-800 truncate">{m.name}</p>
                      <p className="text-xs text-gray-400">{m.industry} · {m.city}</p>
                    </div>
                    <button onClick={() => navigate('/dashboard/mentors')} className="text-xs text-primary-600 whitespace-nowrap ml-2">去审核 →</button>
                  </div>
                ))}
            </div>
          </div>
          {/* 新报名学员 */}
          <div className="bg-white rounded-xl p-5 border border-gray-100 shadow-sm">
            <h3 className="text-sm font-semibold text-gray-700 mb-3 flex items-center">🎓 新报名学员 ({stats.recentJoins.counts.newStudents})</h3>
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {stats.recentJoins.newStudents.length === 0 ? <p className="text-xs text-gray-400">暂无新学员</p> :
                stats.recentJoins.newStudents.map(s => (
                  <div key={s.id} className="flex items-center justify-between bg-green-50 rounded-lg px-3 py-2">
                    <div className="min-w-0">
                      <p className="text-sm text-gray-800 truncate">{s.name}{s.age ? ` · ${s.age}岁` : ''}</p>
                      <p className="text-xs text-gray-400">{s.city} · {s.status === 'pending' ? '待匹配' : s.status}</p>
                    </div>
                    <button onClick={() => navigate('/dashboard/matching')} className="text-xs text-primary-600 whitespace-nowrap ml-2">去匹配 →</button>
                  </div>
                ))}
            </div>
          </div>
          {/* 最近 AI 自动链接 */}
          <div className="bg-white rounded-xl p-5 border border-gray-100 shadow-sm">
            <h3 className="text-sm font-semibold text-gray-700 mb-3 flex items-center">🤖 最近 AI 自动链接</h3>
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {stats.recentJoins.recentAutoMatches.length === 0 ? <p className="text-xs text-gray-400">暂无自动链接，去匹配中心试试</p> :
                stats.recentJoins.recentAutoMatches.map(mt => (
                  <div key={mt.id} className="flex items-center justify-between bg-primary-50 rounded-lg px-3 py-2">
                    <div className="min-w-0">
                      <p className="text-sm text-gray-800 truncate">{mt.mentorName} ↔ {mt.studentName}</p>
                      <p className="text-xs text-gray-400">匹配得分 {mt.score}</p>
                    </div>
                    <span className="text-xs text-green-600 ml-2 whitespace-nowrap">已链接</span>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* 指标卡片 */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        {statCards.map((card, i) => (
          <div key={i} className="bg-white rounded-xl p-4 border border-gray-100 shadow-sm">
            <div className={`w-10 h-10 rounded-lg ${colorMap[card.color]} flex items-center justify-center mb-3`}>
              <span className="text-lg font-bold">{card.value}</span>
            </div>
            <p className="text-sm text-gray-600">{card.label}</p>
            <p className="text-xs text-gray-400 mt-1">{card.sub}</p>
          </div>
        ))}
      </div>

      {/* 图表区域 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl p-5 border border-gray-100 shadow-sm">
          <h3 className="text-sm font-semibold text-gray-700 mb-4">导师等级分布</h3>
          <ReactECharts option={gradeChartOption} style={{ height: '280px' }} />
        </div>
        <div className="bg-white rounded-xl p-5 border border-gray-100 shadow-sm">
          <h3 className="text-sm font-semibold text-gray-700 mb-4">月度活动参与趋势</h3>
          <ReactECharts option={activityChartOption} style={{ height: '280px' }} />
        </div>
        <div className="bg-white rounded-xl p-5 border border-gray-100 shadow-sm">
          <h3 className="text-sm font-semibold text-gray-700 mb-4">匹配成功率趋势</h3>
          <ReactECharts option={matchChartOption} style={{ height: '280px' }} />
        </div>
        <div className="bg-white rounded-xl p-5 border border-gray-100 shadow-sm">
          <h3 className="text-sm font-semibold text-gray-700 mb-4">AI Agent 自动化统计</h3>
          {automation && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-sm text-gray-600">AI 自动处理</span>
                <span className="text-lg font-bold text-green-600">{automation.autoProcessed}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-gray-600">需人工介入</span>
                <span className="text-lg font-bold text-orange-500">{automation.humanIntervention}</span>
              </div>
              <div className="w-full bg-gray-100 rounded-full h-3">
                <div className="bg-green-500 h-3 rounded-full" style={{ width: `${automation.automationRate}%` }}></div>
              </div>
              <p className="text-center text-2xl font-bold text-green-600">{automation.automationRate}%</p>
              <p className="text-center text-xs text-gray-400">自动化率</p>
              {automation.details && (
                <div className="grid grid-cols-2 gap-3 pt-3 border-t border-gray-100">
                  <div className="text-center">
                    <p className="text-xs text-gray-400">通知发送</p>
                    <p className="text-sm font-semibold text-gray-700">{automation.details.notificationsSent}</p>
                  </div>
                  <div className="text-center">
                    <p className="text-xs text-gray-400">评估生成</p>
                    <p className="text-sm font-semibold text-gray-700">{automation.details.evaluationsGenerated}</p>
                  </div>
                  <div className="text-center">
                    <p className="text-xs text-gray-400">待审核匹配</p>
                    <p className="text-sm font-semibold text-gray-700">{automation.details.matchesPendingReview}</p>
                  </div>
                  <div className="text-center">
                    <p className="text-xs text-gray-400">已确认匹配</p>
                    <p className="text-sm font-semibold text-gray-700">{automation.details.matchesConfirmed}</p>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
