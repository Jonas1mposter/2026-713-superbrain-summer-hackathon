import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { authApi } from '../api'
import { auth } from '../auth'

export default function Login() {
  const navigate = useNavigate()
  const [role, setRole] = useState('student')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleLogin = async () => {
    setError('')
    setLoading(true)
    try {
      const res = await authApi.login({ username: username.trim(), password, role })
      auth.setToken(res.data.token)
      // 用后端返回的实际 role 跳转，而不是前端选的 role
      const actualRole = res.data.role || role
      navigate(actualRole === 'student' ? '/student-space' : '/mentor-space')
    } catch (e) {
      // 如果后端提示角色不匹配，自动切换角色并重新尝试登录
      if (e.response?.status === 403 && e.response?.data?.correctRole) {
        const correctRole = e.response.data.correctRole
        setRole(correctRole)
        setError(e.response.data.error)
        // 自动用正确角色重新登录
        try {
          const res2 = await authApi.login({ username: username.trim(), password, role: correctRole })
          auth.setToken(res2.data.token)
          navigate(correctRole === 'student' ? '/student-space' : '/mentor-space')
          return
        } catch (e2) {
          setError(e2.response?.data?.error || '登录失败')
        }
      } else {
        setError(e.response?.data?.error || '登录失败，请检查用户名或密码')
      }
    }
    setLoading(false)
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-primary-50 via-blue-50 to-indigo-100 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl p-8 max-w-md w-full shadow-lg">
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-primary-500 text-white text-2xl font-bold mb-3">益</div>
          <h1 className="text-xl font-bold text-gray-800">登录益志领</h1>
          <p className="text-gray-500 text-sm mt-1">欢迎回来，请登录您的账户</p>
        </div>

        {/* 角色切换 */}
        <div className="flex bg-gray-100 rounded-xl p-1 mb-6">
          <button onClick={() => setRole('student')}
            className={`flex-1 py-2 rounded-lg text-sm font-medium transition-colors ${role === 'student' ? 'bg-white text-green-600 shadow' : 'text-gray-500'}`}>
            学员登录
          </button>
          <button onClick={() => setRole('mentor')}
            className={`flex-1 py-2 rounded-lg text-sm font-medium transition-colors ${role === 'mentor' ? 'bg-white text-primary-600 shadow' : 'text-gray-500'}`}>
            导师登录
          </button>
        </div>

        <div className="space-y-4">
          <div>
            <label className="text-xs text-gray-400">用户名</label>
            <input className="w-full px-3 py-2.5 border border-gray-200 rounded-lg text-sm mt-1"
              value={username} onChange={e => setUsername(e.target.value)} placeholder="请输入注册的用户名"
              onKeyDown={e => e.key === 'Enter' && handleLogin()} />
          </div>
          <div>
            <label className="text-xs text-gray-400">密码</label>
            <input type="password" className="w-full px-3 py-2.5 border border-gray-200 rounded-lg text-sm mt-1"
              value={password} onChange={e => setPassword(e.target.value)} placeholder="请输入密码"
              onKeyDown={e => e.key === 'Enter' && handleLogin()} />
          </div>
          {error && <div className="text-red-500 text-sm bg-red-50 rounded-lg px-3 py-2">{error}</div>}
          <button onClick={handleLogin} disabled={loading}
            className={`w-full py-2.5 rounded-lg text-white text-sm font-medium ${role === 'student' ? 'bg-green-500 hover:bg-green-600' : 'bg-primary-500 hover:bg-primary-600'} disabled:opacity-50`}>
            {loading ? '登录中...' : '登录'}
          </button>
        </div>

        <div className="flex justify-between mt-6 text-sm">
          <button onClick={() => navigate('/' + (role === 'student' ? 'student-register' : 'register'))}
            className="text-primary-600 hover:underline">没有账户？去注册</button>
          <button onClick={() => navigate('/')} className="text-gray-400 hover:text-gray-600">返回首页</button>
        </div>
        <p className="text-center text-xs text-gray-300 mt-4">演示账户：学员 xiaoyu / 导师 limingxuan（密码均为 123456）</p>
      </div>
    </div>
  )
}
