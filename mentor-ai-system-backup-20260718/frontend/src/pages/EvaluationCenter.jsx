import React, { useState, useEffect } from 'react'
import { evaluationApi } from '../api'

const gradeColors = { S: 'bg-red-100 text-red-700', A: 'bg-orange-100 text-orange-700', B: 'bg-yellow-100 text-yellow-700', C: 'bg-blue-100 text-blue-700', D: 'bg-gray-100 text-gray-700' }

export default function EvaluationCenter() {
  const [evaluations, setEvaluations] = useState([])
  const [stats, setStats] = useState(null)
  const [loading, setLoading] = useState(true)
  const [batchRunning, setBatchRunning] = useState(false)
  const [selected, setSelected] = useState(null)

  useEffect(() => { fetchAll() }, [])

  const fetchAll = async () => {
    setLoading(true)
    try {
      const [evalRes, statsRes] = await Promise.all([evaluationApi.list(), evaluationApi.stats()])
      setEvaluations(evalRes.data)
      setStats(statsRes.data)
    } catch (e) { console.error(e) }
    setLoading(false)
  }

  const handleBatch = async () => {
    setBatchRunning(true)
    try {
      await evaluationApi.runBatch({})
      fetchAll()
    } catch (e) { alert('批量评估失败') }
    setBatchRunning(false)
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold text-gray-800">评估中心</h2>
        <button onClick={handleBatch} disabled={batchRunning} className="px-4 py-1.5 bg-primary-500 text-white rounded-lg text-sm hover:bg-primary-600 disabled:opacity-50">
          {batchRunning ? '🤖 AI 评估中...' : '🤖 执行季度评估'}
        </button>
      </div>

      {/* 统计卡片 */}
      {stats && (
        <div className="grid grid-cols-3 gap-4">
          <div className="bg-white rounded-xl p-4 border border-gray-100 shadow-sm">
            <p className="text-xs text-gray-400">评估总数</p>
            <p className="text-2xl font-bold text-gray-800">{stats.total}</p>
          </div>
          <div className="bg-white rounded-xl p-4 border border-gray-100 shadow-sm">
            <p className="text-xs text-gray-400">平均得分</p>
            <p className="text-2xl font-bold text-green-600">{stats.avgScore}</p>
          </div>
          <div className="bg-white rounded-xl p-4 border border-gray-100 shadow-sm">
            <p className="text-xs text-gray-400 mb-2">等级分布</p>
            <div className="flex space-x-2">
              {Object.entries(stats.gradeDistribution || {}).map(([g, c]) => (
                <span key={g} className={`px-2 py-0.5 rounded text-xs ${gradeColors[g] || ''}`}>{g}: {c}</span>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 评估列表 */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-gray-500">
            <tr>
              <th className="px-4 py-3 text-left font-medium">导师</th>
              <th className="px-4 py-3 text-left font-medium">评估周期</th>
              <th className="px-4 py-3 text-left font-medium">参与度</th>
              <th className="px-4 py-3 text-left font-medium">辅导质量</th>
              <th className="px-4 py-3 text-left font-medium">活跃度</th>
              <th className="px-4 py-3 text-left font-medium">成长度</th>
              <th className="px-4 py-3 text-left font-medium">总分</th>
              <th className="px-4 py-3 text-left font-medium">等级</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {loading ? (
              <tr><td colSpan="8" className="text-center py-8 text-gray-400">加载中...</td></tr>
            ) : evaluations.length === 0 ? (
              <tr><td colSpan="8" className="text-center py-8 text-gray-400">暂无评估记录，点击「执行季度评估」开始</td></tr>
            ) : evaluations.map(e => (
              <tr key={e.id} className="hover:bg-gray-50 cursor-pointer" onClick={() => setSelected(e)}>
                <td className="px-4 py-3 font-medium text-gray-800">{e.mentorName}</td>
                <td className="px-4 py-3 text-gray-600">{e.period}</td>
                <td className="px-4 py-3 text-gray-600">{e.scores.participation?.toFixed(0)}</td>
                <td className="px-4 py-3 text-gray-600">{e.scores.quality?.toFixed(0)}</td>
                <td className="px-4 py-3 text-gray-600">{e.scores.activity?.toFixed(0)}</td>
                <td className="px-4 py-3 text-gray-600">{e.scores.growth?.toFixed(0)}</td>
                <td className="px-4 py-3">
                  <span className={`font-bold ${e.totalScore >= 75 ? 'text-green-600' : e.totalScore >= 60 ? 'text-yellow-600' : 'text-red-500'}`}>{e.totalScore}</span>
                </td>
                <td className="px-4 py-3">
                  <span className={`px-2 py-0.5 rounded text-xs font-medium ${gradeColors[e.grade]}`}>{e.grade}级</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* 评估详情弹窗 */}
      {selected && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50" onClick={() => setSelected(null)}>
          <div className="bg-white rounded-xl p-6 max-w-2xl w-full mx-4 max-h-[80vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-lg font-semibold">{selected.mentorName} - {selected.period} 评估报告</h3>
                <span className={`px-2 py-0.5 rounded text-xs font-medium ${gradeColors[selected.grade]}`}>{selected.grade}级 · {selected.totalScore}分</span>
              </div>
              <button onClick={() => setSelected(null)} className="text-gray-400">✕</button>
            </div>
            <div className="space-y-4">
              {/* 得分明细 */}
              <div className="grid grid-cols-4 gap-3">
                {Object.entries(selected.scores || {}).map(([key, val]) => (
                  <div key={key} className="bg-gray-50 rounded-lg p-3 text-center">
                    <p className="text-xs text-gray-400">{({participation:'参与度',quality:'辅导质量',activity:'活跃度',growth:'成长度'})[key]}</p>
                    <p className="text-lg font-bold text-gray-700">{val?.toFixed(0)}</p>
                  </div>
                ))}
              </div>
              {/* 评估摘要 */}
              <div className="bg-blue-50 rounded-lg p-4">
                <p className="text-xs text-blue-600 mb-1">评估摘要</p>
                <p className="text-sm text-gray-700">{selected.summary}</p>
              </div>
              {/* 反馈分析 */}
              {selected.feedbackAnalysis && (
                <div className="bg-gray-50 rounded-lg p-4">
                  <p className="text-xs text-gray-400 mb-2">学生反馈 AI 分析</p>
                  <div className="flex flex-wrap gap-2 mb-2">
                    {(selected.feedbackAnalysis.positiveKeywords || []).map((kw, i) => (
                      <span key={i} className="px-2 py-0.5 bg-green-100 text-green-700 rounded text-xs">{kw}</span>
                    ))}
                    {(selected.feedbackAnalysis.negativeKeywords || []).map((kw, i) => (
                      <span key={i} className="px-2 py-0.5 bg-red-100 text-red-700 rounded text-xs">{kw}</span>
                    ))}
                  </div>
                  <p className="text-sm text-gray-600">{selected.feedbackAnalysis.summary}</p>
                </div>
              )}
              {/* AI 建议 */}
              {selected.recommendation && (
                <div className="bg-primary-50 rounded-lg p-4">
                  <p className="text-xs text-primary-600 mb-1">AI 改进建议</p>
                  <p className="text-sm text-gray-700">{selected.recommendation}</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
