'use client';
// ===== useAuth — 安全读取客户端登录状态 =====
// authApi.isLoggedIn() 在 SSR 时 window 未定义会返回 false
// 这个 hook 在客户端 mount 后才读取，避免 hydration 错误

import { useState, useEffect } from 'react';
import { authApi } from '@/lib/api-client';

export function useAuth() {
  const [loggedIn, setLoggedIn] = useState<boolean>(false);
  const [authReady, setAuthReady] = useState<boolean>(false);

  useEffect(() => {
    setLoggedIn(authApi.isLoggedIn());
    setAuthReady(true);
  }, []);

  return { loggedIn, authReady };
}
