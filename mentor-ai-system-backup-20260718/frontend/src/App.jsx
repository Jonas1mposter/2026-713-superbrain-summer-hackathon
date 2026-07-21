import React from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import Layout from './components/Layout'
import Dashboard from './pages/Dashboard'
import MentorManagement from './pages/MentorManagement'
import StudentManagement from './pages/StudentManagement'
import MatchingCenter from './pages/MatchingCenter'
import EventManagement from './pages/EventManagement'
import EvaluationCenter from './pages/EvaluationCenter'
import NotificationLog from './pages/NotificationLog'
import MentorRegister from './pages/MentorRegister'
import StudentRegister from './pages/StudentRegister'
import Landing from './pages/Landing'
import Login from './pages/Login'
import StudentSpace from './pages/StudentSpace'
import MentorSpace from './pages/MentorSpace'

export default function App() {
  return (
    <Routes>
      {/* 注册门户（双入口：导师 / 学员） */}
      <Route path="/" element={<Landing />} />
      <Route path="/register" element={<MentorRegister />} />
      <Route path="/student-register" element={<StudentRegister />} />
      <Route path="/login" element={<Login />} />
      <Route path="/student-space" element={<StudentSpace />} />
      <Route path="/mentor-space" element={<MentorSpace />} />

      {/* 管理后台（带侧边栏布局） */}
      <Route path="/dashboard" element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="mentors" element={<MentorManagement />} />
        <Route path="students" element={<StudentManagement />} />
        <Route path="matching" element={<MatchingCenter />} />
        <Route path="events" element={<EventManagement />} />
        <Route path="evaluations" element={<EvaluationCenter />} />
        <Route path="notifications" element={<NotificationLog />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
