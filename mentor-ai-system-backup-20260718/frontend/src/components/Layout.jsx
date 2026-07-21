import React, { useState } from 'react'
import { Outlet, NavLink, useNavigate } from 'react-router-dom'

const menuItems = [
  { path: '/dashboard', label: '仪表盘', icon: '📊' },
  { path: '/dashboard/mentors', label: '导师管理', icon: '👥' },
  { path: '/dashboard/students', label: '学生管理', icon: '🎓' },
  { path: '/dashboard/matching', label: '匹配中心', icon: '🔗' },
  { path: '/dashboard/events', label: '活动管理', icon: '📅' },
  { path: '/dashboard/evaluations', label: '评估中心', icon: '📈' },
  { path: '/dashboard/notifications', label: '通知日志', icon: '📬' },
]

export default function Layout() {
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const navigate = useNavigate()

  return (
    <div className="flex h-screen bg-gray-50">
      {/* ====== 桌面端侧边栏 (md以上可见) ====== */}
      <aside className={`${sidebarOpen ? 'w-60' : 'w-16'} hidden md:flex transition-all duration-300 bg-white border-r border-gray-200 flex flex-col`}>
        {/* Logo */}
        <div className="h-16 flex items-center justify-center border-b border-gray-200 px-4">
          <span className="text-xl font-bold text-primary-600">
            {sidebarOpen ? '益志领' : '益'}
          </span>
          {sidebarOpen && <span className="ml-2 text-sm text-gray-500">导师管理</span>}
        </div>

        {/* 菜单 */}
        <nav className="flex-1 py-4 px-2 space-y-1">
          {menuItems.map(item => (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.path === '/'}
              className={({ isActive }) =>
                `flex items-center px-3 py-2.5 rounded-lg text-sm transition-colors ${
                  isActive
                    ? 'bg-primary-50 text-primary-600 font-medium'
                    : 'text-gray-600 hover:bg-gray-50'
                }`
              }
            >
              <span className="text-lg mr-3 shrink-0">{item.icon}</span>
              {sidebarOpen && <span>{item.label}</span>}
            </NavLink>
          ))}
        </nav>

        {/* 折叠按钮 */}
        <button
          onClick={() => setSidebarOpen(!sidebarOpen)}
          className="p-3 text-gray-400 hover:text-gray-600 border-t border-gray-200"
        >
          {sidebarOpen ? '◀ 收起' : '▶'}
        </button>
      </aside>

      {/* ====== 移动端抽屉式侧边栏 ====== */}
      {mobileMenuOpen && (
        <>
          {/* 遮罩层 */}
          <div
            className="fixed inset-0 z-40 bg-black/40 md:hidden"
            onClick={() => setMobileMenuOpen(false)}
          />
          {/* 抽屉面板 */}
          <aside className="fixed inset-y-0 left-0 z-50 w-64 bg-white shadow-xl flex flex-col md:hidden animate-slide-in-left">
            <div className="h-14 flex items-center justify-between px-4 border-b border-gray-200">
              <span className="text-lg font-bold text-primary-600">益志领 导师管理</span>
              <button
                onClick={() => setMobileMenuOpen(false)}
                className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-gray-100 text-gray-500"
              >✕</button>
            </div>
            <nav className="flex-1 py-3 px-2 space-y-1 overflow-y-auto">
              {menuItems.map(item => (
                <NavLink
                  key={item.path}
                  to={item.path}
                  end={item.path === '/'}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center px-3 py-2.5 rounded-lg text-sm transition-colors ${
                      isActive
                        ? 'bg-primary-50 text-primary-600 font-medium'
                        : 'text-gray-600 hover:bg-gray-50'
                    }`
                  }
                >
                  <span className="text-lg mr-3">{item.icon}</span>
                  <span>{item.label}</span>
                </NavLink>
              ))}
            </nav>
          </aside>
        </>
      )}

      {/* 主内容区 */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* 顶部导航 */}
        <header className="h-14 md:h-16 bg-white border-b border-gray-200 flex items-center justify-between px-4 md:px-6 shrink-0">
          {/* 左侧：汉堡(手机) / 标题(桌面) */}
          <div className="flex items-center min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="md:hidden w-9 h-9 flex items-center justify-center rounded-lg hover:bg-gray-100 text-gray-600 mr-2"
            >
              ☰
            </button>
            <h1 className="text-base md:text-lg font-semibold text-gray-800 truncate">AI 导师全流程管理体系</h1>
          </div>

          {/* 右侧操作区 */}
          <div className="flex items-center space-x-2 md:space-x-4">
            <button onClick={() => navigate('/')} className="hidden sm:inline-flex px-2.5 md:px-3 py-1.5 text-xs md:text-sm text-gray-500 hover:text-primary-600 border border-gray-200 rounded-lg whitespace-nowrap">🌐 注册门户</button>
            <span className="hidden sm:flex px-2.5 md:px-3 py-1 bg-green-50 text-green-600 rounded-full text-xs font-medium items-center">
              <span className="w-2 h-2 bg-green-500 rounded-full mr-1.5 animate-pulse"></span>
              AI Agent 运行中
            </span>
            <div className="flex items-center space-x-1.5 md:space-x-2">
              <div className="w-7 h-7 md:w-8 md:h-8 bg-primary-100 rounded-full flex items-center justify-center text-primary-600 text-xs md:text-sm font-medium shrink-0">
                安
              </div>
              <span className="hidden md:block text-sm text-gray-600">小安</span>
            </div>
          </div>
        </header>

        {/* 页面内容 */}
        <main className="flex-1 overflow-y-auto p-4 md:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
