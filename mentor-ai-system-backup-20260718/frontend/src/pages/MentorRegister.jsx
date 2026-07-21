import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { mentorApi, authApi } from '../api'
import { auth } from '../auth'
import LevelBadge from '../components/LevelBadge'

const industries = ['科技', '金融', '教育', '医疗', '法律', '艺术', '互联网', '制造业', '媒体', '其他']
const directions = ['职业启蒙', '学业指导', '心理支持', '价值观引导']
const ageGroups = ['小学', '初中', '高中', '大学']
const days = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
const periods = ['morning', 'afternoon', 'evening', 'night']
const dayLabels = { monday: '周一', tuesday: '周二', wednesday: '周三', thursday: '周四', friday: '周五', saturday: '周六', sunday: '周日' }
const periodLabels = { morning: '上午', afternoon: '下午', evening: '晚上', night: '夜间' }

// 侮辱性/不当词汇库（可按需扩展）
const BAD_WORDS = [
  // 中文常见侮辱词
  '傻逼','傻b','sb','SB','煞笔','傻比','草泥马','cnm','尼玛','nmb',
  '妈卖批','狗日的','废物','垃圾人','畜生','贱货','婊子','妓女',
  '去死','杀你全家','操你','干你','滚蛋','脑残','弱智',
  // 英文常见脏话（小写匹配）
  'fuck','shit','asshole','bastard','bitch','damn','idiot','moron',
]

export default function MentorRegister() {
  const navigate = useNavigate()
  const [step, setStep] = useState(1)
  const [submitting, setSubmitting] = useState(false)
  const [done, setDone] = useState(false)
  const [created, setCreated] = useState(null)
  const [isNew, setIsNew] = useState(true)  // 是否首次注册（false = 已注册过）
  const [form, setForm] = useState({
    name: '', gender: '男', phone: '', email: '', city: '', username: '', password: '',
    industry: '', company: '', position: '', yearsOfExperience: 0,
    skills: [], bio: '', teachingPhilosophy: '',
    targetAgeGroups: [], mentorshipDirections: [],
    availability: {}, capacity: 3,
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

  const containsBadWord = (text) => {
    const t = (text || '').toLowerCase()
    return BAD_WORDS.some(w => t.includes(w.toLowerCase()))
  }

  const validate = () => {
    // ---- 必填检查 ----
    const required = {
      '姓名': form.name,
      '手机号': form.phone,
      '邮箱': form.email,
      '所在城市': form.city,
      '行业': form.industry,
      '公司名称': form.company,
      '职位': form.position,
      '工作年限': form.yearsOfExperience,
      '个人介绍': form.bio,
      '教学理念': form.teachingPhilosophy,
      '登录用户名': form.username,
      '登录密码': form.password,
    }
    for (const [label, val] of Object.entries(required)) {
      if (!val || (typeof val === 'string' && !val.trim()) || (typeof val === 'number' && val <= 0)) {
        alert(`请填写必填项：${label}`)
        return false
      }
    }

    if (form.targetAgeGroups.length === 0) {
      alert('请至少选择一个「可服务的学生年龄段」')
      return false
    }
    if (form.mentorshipDirections.length === 0) {
      alert('请至少选择一个「擅长的辅导方向」')
      return false
    }

    // ---- 手机号：11位纯数字 ----
    const phoneClean = form.phone.trim()
    if (!/^1\d{10}$/.test(phoneClean)) {
      alert('手机号必须为11位有效数字（以1开头）')
      return false
    }

    // ---- 邮箱：@xxx.com 格式 ----
    const emailClean = form.email.trim().toLowerCase()
    if (!/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(emailClean)) {
      alert('请输入有效的邮箱地址（格式：xxx@xxx.com）')
      return false
    }

    // ---- 姓名不能含侮辱性词汇 ----
    if (containsBadWord(form.name)) {
      alert('姓名包含不当内容，请使用真实合法的姓名')
      return false
    }

    // ---- 用户名不能含侮辱性词汇 ----
    if (containsBadWord(form.username)) {
      alert('用户名包含不当内容，请使用合适的用户名')
      return false
    }

    // 密码长度
    if (form.password.length < 4) {
      alert('密码长度不能少于4位')
      return false
    }

    return true
  }

  const handleSubmit = async () => {
    if (!validate()) return
    setSubmitting(true)
    try {
      const res = await mentorApi.create(form)
      // 注册即开户，自动登录
      try {
        const loginRes = await authApi.login({ username: form.username, password: form.password, role: 'mentor' })
        auth.setToken(loginRes.data.token)
      } catch (e) { /* 自动登录失败可稍后手动登录 */ }
      setCreated(res.data)
      setIsNew(res.data.isNew !== false)  // 后端返回 isNew 字段，默认 true
      setDone(true)
    } catch (e) {
      alert('提交失败：' + (e.response?.data?.error || e.message))
    }
    setSubmitting(false)
  }

  if (done) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-primary-50 to-blue-100 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl p-8 max-w-md w-full text-center shadow-lg">
          <div className="text-6xl mb-4">🎉</div>
          <h2 className="text-xl font-bold text-gray-800 mb-2">
            {isNew ? '报名成功！' : '信息已更新！'}
          </h2>
          <p className="text-gray-500 text-sm mb-6">
            {form.name}老师，{isNew
              ? '感谢您愿意成为志愿导师！\nAI Agent 已自动完成信息初筛，我们会尽快审核并与您联系。'
              : '您的注册信息已更新并重新提交审核。\n我们会尽快处理，请耐心等待。'}
          </p>
          <div className="bg-primary-50 rounded-lg p-4 mb-6 text-left">
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs text-primary-600">您当前的导师等级</p>
              {created?.levelInfo && <LevelBadge levelInfo={created.levelInfo} size="lg" />}
            </div>
            <p className="text-sm text-gray-700">
              AI 初筛得分 <b>{created?.aiScreening?.score?.toFixed(0) || '-'}</b> 分。{isNew ? '审核通过并参与辅导后，等级会随综合能力不断提升。' : '重新提交后，审核通过即可继续参与辅导。'}
            </p>
          </div>

          {!isNew && (
            <div className="bg-orange-50 border border-orange-200 rounded-lg p-3 mb-4 text-xs text-orange-700">
              ℹ️ 检测到您之前已注册过（{created?.status === 'rejected' ? '曾未通过审核' : '有历史记录'}），本次为更新信息并重新提交。
            </div>
          )}

          <div className="flex space-x-3">
            {isNew ? (
              /* 首次注册 —— 显示"待审核"，不可进入导师空间 */
              <>
                <button disabled className="flex-1 px-4 py-2 bg-gray-100 text-gray-400 rounded-lg text-sm cursor-not-allowed border border-gray-200">
                  ⏳ 待审核中...
                </button>
                <button onClick={() => navigate('/')} className="flex-1 px-4 py-2 border border-gray-200 text-gray-600 rounded-lg text-sm hover:bg-gray-50">
                  返回首页
                </button>
              </>
            ) : (
              /* 已注册过 —— 可以进入导师空间 */
              <>
                <button onClick={() => navigate('/mentor-space')} className="flex-1 px-4 py-2 bg-primary-500 text-white rounded-lg text-sm hover:bg-primary-600">
                  进入我的导师空间 →
                </button>
                <button onClick={() => navigate('/')} className="flex-1 px-4 py-2 border border-gray-200 text-gray-600 rounded-lg text-sm hover:bg-gray-50">
                  返回首页
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-primary-50 to-blue-100 py-8 px-4">
      <div className="max-w-2xl mx-auto">
        {/* 头部 */}
        <div className="text-center mb-8">
          <h1 className="text-2xl font-bold text-gray-800 mb-2">成为志愿导师</h1>
          <p className="text-gray-500 text-sm">用您的经验，点亮一个孩子的未来</p>
        </div>

        {/* 步骤指示器 */}
        <div className="flex items-center justify-center mb-8">
          {[1, 2, 3].map(s => (
            <React.Fragment key={s}>
              <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-medium ${
                step >= s ? 'bg-primary-500 text-white' : 'bg-gray-200 text-gray-400'
              }`}>{s}</div>
              {s < 3 && <div className={`w-16 h-0.5 ${step > s ? 'bg-primary-500' : 'bg-gray-200'}`} />}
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
                  <label className="text-xs text-gray-400">手机号 *</label>
                  <input className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm mt-1" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} />
                </div>
                <div>
                  <label className="text-xs text-gray-400">邮箱 *</label>
                  <input className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm mt-1" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} />
                </div>
                <div>
                  <label className="text-xs text-gray-400">所在城市 *</label>
                  <input className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm mt-1" value={form.city} onChange={e => setForm({ ...form, city: e.target.value })} />
                </div>
                <div>
                  <label className="text-xs text-gray-400">可带学生数</label>
                  <input type="number" min="1" max="10" className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm mt-1" value={form.capacity} onChange={e => setForm({ ...form, capacity: parseInt(e.target.value) })} />
                </div>
                <div>
                  <label className="text-xs text-gray-400">登录用户名 *</label>
                  <input className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm mt-1" value={form.username} onChange={e => setForm({ ...form, username: e.target.value })} placeholder="用于登录导师空间" />
                </div>
                <div>
                  <label className="text-xs text-gray-400">登录密码 *</label>
                  <input type="password" className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm mt-1" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} placeholder="设置登录密码" />
                </div>
              </div>
              <div className="flex justify-end pt-4">
                <button onClick={() => setStep(2)} className="px-6 py-2 bg-primary-500 text-white rounded-lg text-sm hover:bg-primary-600">下一步</button>
              </div>
            </div>
          )}

          {/* Step 2: 职业信息 */}
          {step === 2 && (
            <div className="space-y-4">
              <h3 className="font-semibold text-gray-800 mb-3">职业信息</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs text-gray-400">所属行业 *</label>
                  <select className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm mt-1" value={form.industry} onChange={e => setForm({ ...form, industry: e.target.value })}>
                    <option value="">请选择</option>
                    {industries.map(i => <option key={i} value={i}>{i}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs text-gray-400">公司名称 *</label>
                  <input className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm mt-1" value={form.company} onChange={e => setForm({ ...form, company: e.target.value })} />
                </div>
                <div>
                  <label className="text-xs text-gray-400">职位 *</label>
                  <input className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm mt-1" value={form.position} onChange={e => setForm({ ...form, position: e.target.value })} />
                </div>
                <div>
                  <label className="text-xs text-gray-400">工作年限 *</label>
                  <input type="number" min="0" className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm mt-1" value={form.yearsOfExperience} onChange={e => setForm({ ...form, yearsOfExperience: parseInt(e.target.value) || 0 })} />
                </div>
              </div>
              <div>
                <label className="text-xs text-gray-400">个人介绍 *</label>
                <textarea className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm mt-1" rows="3" placeholder="介绍一下自己，让孩子们了解您" value={form.bio} onChange={e => setForm({ ...form, bio: e.target.value })} />
              </div>
              <div>
                <label className="text-xs text-gray-400">教学理念 *</label>
                <textarea className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm mt-1" rows="2" placeholder="您希望以怎样的方式帮助孩子们？" value={form.teachingPhilosophy} onChange={e => setForm({ ...form, teachingPhilosophy: e.target.value })} />
              </div>
              <div className="flex justify-between pt-4">
                <button onClick={() => setStep(1)} className="px-6 py-2 border border-gray-200 text-gray-600 rounded-lg text-sm">上一步</button>
                <button onClick={() => setStep(3)} className="px-6 py-2 bg-primary-500 text-white rounded-lg text-sm hover:bg-primary-600">下一步</button>
              </div>
            </div>
          )}

          {/* Step 3: 辅导偏好 */}
          {step === 3 && (
            <div className="space-y-4">
              <h3 className="font-semibold text-gray-800 mb-3">辅导偏好</h3>

              <div>
                <label className="text-xs text-gray-400 mb-2 block">可服务的学生年龄段 *（至少选一个）</label>
                <div className="flex flex-wrap gap-2">
                  {ageGroups.map(a => (
                    <button key={a} onClick={() => toggleArray('targetAgeGroups', a)}
                      className={`px-3 py-1.5 rounded-lg text-sm ${form.targetAgeGroups.includes(a) ? 'bg-primary-500 text-white' : 'bg-gray-100 text-gray-600'}`}>{a}</button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-xs text-gray-400 mb-2 block">擅长的辅导方向 *（至少选一个）</label>
                <div className="flex flex-wrap gap-2">
                  {directions.map(d => (
                    <button key={d} onClick={() => toggleArray('mentorshipDirections', d)}
                      className={`px-3 py-1.5 rounded-lg text-sm ${form.mentorshipDirections.includes(d) ? 'bg-primary-500 text-white' : 'bg-gray-100 text-gray-600'}`}>{d}</button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-xs text-gray-400 mb-2 block">可用时间（点击选择）</label>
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
                              <button onClick={() => toggleAvailability(d, p)}
                                className={`w-8 h-8 rounded ${form.availability[d]?.[p] ? 'bg-green-500 text-white' : 'bg-gray-100'}`}>
                                {form.availability[d]?.[p] ? '✓' : ''}
                              </button>
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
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
