import React from 'react'
import { useNavigate } from 'react-router-dom'

export default function Landing() {
  const navigate = useNavigate()
  return (
    <div className="min-h-screen bg-gradient-to-br from-primary-50 via-blue-50 to-indigo-100">
      <div className="max-w-5xl mx-auto px-4 py-16">
        {/* 品牌区 */}
        <div className="text-center mb-12">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-primary-500 text-white text-3xl font-bold mb-4 shadow-lg">益</div>
          <h1 className="text-3xl md:text-4xl font-bold text-gray-800">益志领 · AI 导师全流程管理体系</h1>
          <p className="text-gray-500 mt-3 max-w-2xl mx-auto">
            用 AI Agent 把每一份善意，高效、温暖地传递给困境中的青少年。<br />
            请选择您最合适的方式加入我们。
          </p>
        </div>

        {/* 双入口 */}
        <div className="grid md:grid-cols-2 gap-6">
          {/* 导师注册 */}
          <div className="bg-white rounded-3xl p-8 shadow-xl hover:shadow-2xl transition-shadow border-t-4 border-primary-500">
            <div className="text-5xl mb-4">🧑‍🏫</div>
            <h2 className="text-2xl font-bold text-gray-800 mb-2">我是志愿导师</h2>
            <p className="text-gray-500 text-sm mb-6 leading-relaxed">
              用您的经验与陪伴，点亮一个孩子的未来。AI 会为您的综合能力评定等级（LV1~LV6），并智能匹配最适合您的学生。
            </p>
            <ul className="text-sm text-gray-600 space-y-2 mb-8">
              <li>✓ AI 自动初筛与画像生成</li>
              <li>✓ 综合能力等级（LV1~LV6）</li>
              <li>✓ AI 智能匹配专属学生</li>
            </ul>
            <button
              onClick={() => navigate('/register')}
              className="w-full py-3 bg-primary-500 text-white rounded-xl font-medium hover:bg-primary-600 transition-colors"
            >
              成为志愿导师 →
            </button>
          </div>

          {/* 学员注册 */}
          <div className="bg-white rounded-3xl p-8 shadow-xl hover:shadow-2xl transition-shadow border-t-4 border-green-500">
            <div className="text-5xl mb-4">🎓</div>
            <h2 className="text-2xl font-bold text-gray-800 mb-2">我是学员</h2>
            <p className="text-gray-500 text-sm mb-6 leading-relaxed">
              告诉我们你的兴趣与困惑，AI 会为你找到最懂你、愿意陪伴你的导师，开启一段温暖的缘分。
            </p>
            <ul className="text-sm text-gray-600 space-y-2 mb-8">
              <li>✓ 填写兴趣与成长需求</li>
              <li>✓ AI 智能匹配专属导师</li>
              <li>✓ 温暖、安全的成长陪伴</li>
            </ul>
            <button
              onClick={() => navigate('/student-register')}
              className="w-full py-3 bg-green-500 text-white rounded-xl font-medium hover:bg-green-600 transition-colors"
            >
              我要报名 →
            </button>
          </div>
        </div>

        {/* 已有账户登录 */}
        <div className="text-center mt-8">
          <p className="text-gray-500 text-sm mb-3">已经是成员？</p>
          <button
            onClick={() => navigate('/login')}
            className="px-6 py-2.5 bg-white border border-primary-200 text-primary-600 rounded-xl font-medium hover:bg-primary-50 transition-colors"
          >
            登录我的账户 →
          </button>
        </div>

        <p className="text-center text-xs text-gray-400 mt-12">
          上海益志领公益基金会 · AI 驱动的志愿者导师全流程管理体系
        </p>
      </div>
    </div>
  )
}
