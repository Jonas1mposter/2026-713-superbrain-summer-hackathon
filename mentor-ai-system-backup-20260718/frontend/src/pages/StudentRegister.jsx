import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { studentApi, authApi } from '../api'
import { auth } from '../auth'

const industries = ['科技', '金融', '教育', '医疗', '法律', '艺术', '互联网', '制造业', '媒体', '其他']
const directions = ['职业启蒙', '学业指导', '心理支持', '价值观引导']
const ageGroups = ['小学', '初中', '高中', '大学']
const days = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
const periods = ['morning', 'afternoon', 'evening', 'night']
const dayLabels = { monday: '周一', tuesday: '周二', wednesday: '周三', thursday: '周四', friday: '周五', saturday: '周六', sunday: '周日' }
const periodLabels = { morning: '上午', afternoon: '下午', evening: '晚上', night: '夜间' }

export default function StudentRegister() {
  const navigate = useNavigate()
  const [step, setStep] = useState(1)
  const [submitting, setSubmitting] = useState(false)
  const [done, setDone] = useState(false)
  const [form, setForm] = useState({
    name: '', gender: '男', age: '', grade: '', city: '', school: '', phone: '', username: '', password: '',
    personalStatement: '', needsDescription: '',
    interestedIndustries: [], mentorshipDirections: [], availability: {},
  })

  const toggleArray = (key, val) => {
    const arr = form[key]
    setForm({ ...form, [key]: arr.includes(val) ? arr.filter(v => v !== val) : [...arr, val] })
  }

  const toggleAvailability = (day, period) => {
    const avail = { ...form.availability }
    if (!avail[day]) avail[day] = {}
    avail[day][period] = !avail[day][period]
    if (!Object.values(avail[day]).some(v => v)) delete avail[day]
    setForm({ ...form, availability: avail })
  }

  const handleSubmit = async () => {
    if (!form.name || !form.city || !form.phone) {
      alert('请填写必填项：姓名、城市、联系电话')
      return
    }
    if (!form.username || !form.password) {
      alert('请设置您的登录账户：用户名和密码（用于日后登录查看您的学员空间）')
      return
    }
    setSubmitting(true)
    try {
      await studentApi.create({
        ...form,
        age: form.age ? parseInt(form.age) : null,
      })
      // 注册即开户，自动登录
      try {
        const loginRes = await authApi.login({ username: form.username, password: form.password, role: 'student' })
        auth.setToken(loginRes.data.token)
      } catch (e) { /* 自动登录失败可稍后手动登录 */ }
      setDone(true)
    } catch (e) {
      alert('提交失败：' + (e.response?.data?.error || e.message))
    }
    setSubmitting(false)
  }

  if (done) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-green-50 to-blue-100 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl p-8 max-w-md w-full text-center shadow-lg">
          <div className="text-6xl mb-4">🌟</div>
          <h2 className="text-xl font-bold text-gray-800 mb-2">报名成功！</h2>
          <p className="text-gray-500 text-sm mb-6">
            {form.name}同学，谢谢你愿意迈出这一步！<br />
            AI Agent 已收到你的信息，正在为你智能匹配最合适的导师。<br />
            匹配成功后，导师会主动和你取得联系。
          </p>
          <div className="bg-green-50 rounded-lg p-4 mb-6 text-left">
            <p className="text-xs text-green-600 mb-1">下一步</p>
            <p className="text-sm text-gray-700">AI 会自动为你链接导师，无需你做任何操作，请耐心等待好消息 💌</p>
          </div>
          <div className="flex space-x-3">
            <button onClick={() => navigate('/student-space')} className="flex-1 px-4 py-2 bg-green-500 text-white rounded-lg text-sm hover:bg-green-600">
              进入我的学员空间 →
            </button>
            <button onClick={() => navigate('/')} className="flex-1 px-4 py-2 border border-gray-200 text-gray-600 rounded-lg text-sm hover:bg-gray-50">
              返回首页
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-green-50 to-blue-100 py-8 px-4">
      <div className="max-w-2xl mx-auto">
        {/* 顶部 */}
        <div className="text-center mb-6">
          <h1 className="text-2xl font-bold text-gray-800 mb-2">学员报名</h1>
          <p className="text-gray-500 text-sm">告诉我们你的故事，AI 会为你找到最合适的导师</p>
          <button onClick={() => navigate('/register')} className="mt-3 text-sm text-primary-600 hover:underline">
            我是导师，去注册 →
          </button>
        </div>

        {/* 步骤指示器 */}
        <div className="flex items-center justify-center mb-8">
          {[1, 2, 3].map(s => (
            <React.Fragment key={s}>
              <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-medium ${step >= s ? 'bg-green-500 text-white' : 'bg-gray-200 text-gray-400'}`}>{s}</div>
              {s < 3 && <div className={`w-16 h-0.5 ${step > s ? 'bg-green-500' : 'bg-gray-200'}`} />}
            </React.Fragment>
          ))}
        </div>

        <div className="bg-white rounded-2xl p-6 shadow-lg">
          {/* Step 1: 基本信息 */}
          {step === 1 && (
            <div className="space-y-4">
              <h3 className="font-semibold text-gray-800 mb-3">基本信息</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs text-gray-400">姓名 *</label>
                  <input className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm mt-1" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
                </div>
                <div>
                  <label className="text-xs text-gray-400">性别</label>
                  <select className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm mt-1" value={form.gender} onChange={e => setForm({ ...form, gender: e.target.value })}>
                    <option value="男">男</option>
                    <option value="女">女</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs text-gray-400">年龄</label>
                  <input type="number" min="6" max="25" className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm mt-1" value={form.age} onChange={e => setForm({ ...form, age: e.target.value })} />
                </div>
                <div>
                  <label className="text-xs text-gray-400">年级</label>
                  <input className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm mt-1" value={form.grade} onChange={e => setForm({ ...form, grade: e.target.value })} placeholder="如：高一" />
                </div>
                <div>
                  <label className="text-xs text-gray-400">所在城市 *</label>
                  <input className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm mt-1" value={form.city} onChange={e => setForm({ ...form, city: e.target.value })} />
                </div>
                <div>
                  <label className="text-xs text-gray-400">学校</label>
                  <input className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm mt-1" value={form.school} onChange={e => setForm({ ...form, school: e.target.value })} />
                </div>
                <div>
                  <label className="text-xs text-gray-400">联系电话 *</label>
                  <input className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm mt-1" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} placeholder="手机号或家长联系方式" />
                </div>
                <div>
                  <label className="text-xs text-gray-400">登录用户名 *</label>
                  <input className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm mt-1" value={form.username} onChange={e => setForm({ ...form, username: e.target.value })} placeholder="用于登录学员空间" />
                </div>
                <div>
                  <label className="text-xs text-gray-400">登录密码 *</label>
                  <input type="password" className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm mt-1" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} placeholder="设置登录密码" />
                </div>
              </div>
              <div className="flex justify-end pt-4">
                <button onClick={() => setStep(2)} className="px-6 py-2 bg-green-500 text-white rounded-lg text-sm hover:bg-green-600">下一步</button>
              </div>
            </div>
          )}

          {/* Step 2: 需求信息 */}
          {step === 2 && (
            <div className="space-y-4">
              <h3 className="font-semibold text-gray-800 mb-3">需求信息</h3>
              <div>
                <label className="text-xs text-gray-400">个人陈述（向大家介绍一下自己）</label>
                <textarea className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm mt-1" rows="2" placeholder="我喜欢什么、我的梦想是什么..." value={form.personalStatement} onChange={e => setForm({ ...form, personalStatement: e.target.value })} />
              </div>
              <div>
                <label className="text-xs text-gray-400">我希望获得的帮助</label>
                <textarea className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm mt-1" rows="2" placeholder="我在学习/成长上遇到了什么困惑？" value={form.needsDescription} onChange={e => setForm({ ...form, needsDescription: e.target.value })} />
              </div>
              <div>
                <label className="text-xs text-gray-400 mb-2 block">感兴趣的领域</label>
                <div className="flex flex-wrap gap-2">
                  {industries.map(i => (
                    <button key={i} onClick={() => toggleArray('interestedIndustries', i)} className={`px-3 py-1.5 rounded-lg text-sm ${form.interestedIndustries.includes(i) ? 'bg-green-500 text-white' : 'bg-gray-100 text-gray-600'}`}>{i}</button>
                  ))}
                </div>
              </div>
              <div>
                <label className="text-xs text-gray-400 mb-2 block">希望得到的辅导</label>
                <div className="flex flex-wrap gap-2">
                  {directions.map(d => (
                    <button key={d} onClick={() => toggleArray('mentorshipDirections', d)} className={`px-3 py-1.5 rounded-lg text-sm ${form.mentorshipDirections.includes(d) ? 'bg-green-500 text-white' : 'bg-gray-100 text-gray-600'}`}>{d}</button>
                  ))}
                </div>
              </div>
              <div className="flex justify-between pt-4">
                <button onClick={() => setStep(1)} className="px-6 py-2 border border-gray-200 text-gray-600 rounded-lg text-sm">上一步</button>
                <button onClick={() => setStep(3)} className="px-6 py-2 bg-green-500 text-white rounded-lg text-sm hover:bg-green-600">下一步</button>
              </div>
            </div>
          )}

          {/* Step 3: 可用时间 */}
          {step === 3 && (
            <div className="space-y-4">
              <h3 className="font-semibold text-gray-800 mb-3">可沟通的时间</h3>
              <div className="overflow-x-auto">
                <table className="text-xs">
                  <thead>
                    <tr>
                      <th className="px-2 py-1"></th>
                      {periods.map(p => <th key={p} className="px-2 py-1 text-gray-500">{periodLabels[p]}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {days.map(d => (
                      <tr key={d}>
                        <td className="px-2 py-1 text-gray-500 font-medium">{dayLabels[d]}</td>
                        {periods.map(p => (
                          <td key={p} className="px-1 py-1">
                            <button onClick={() => toggleAvailability(d, p)} className={`w-8 h-8 rounded ${form.availability[d]?.[p] ? 'bg-green-500 text-white' : 'bg-gray-100'}`}>
                              {form.availability[d]?.[p] ? '✓' : ''}
                            </button>
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex justify-between pt-4">
                <button onClick={() => setStep(2)} className="px-6 py-2 border border-gray-200 text-gray-600 rounded-lg text-sm">上一步</button>
                <button onClick={handleSubmit} disabled={submitting} className="px-6 py-2 bg-green-500 text-white rounded-lg text-sm hover:bg-green-600 disabled:opacity-50">
                  {submitting ? '提交中...' : '提交报名'}
                </button>
              </div>
            </div>
          )}
        </div>

        <p className="text-center text-xs text-gray-400 mt-6">
          上海益志领公益基金会 · AI 驱动的志愿者导师全流程管理体系
        </p>
      </div>
    </div>
  )
}
