// ===== 前端 API 客户端 =====
// 封装所有后端 API 调用，替换 localStorage 直读/直写

const API_BASE = '/api';

function getToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('resonance_token');
}

export function setToken(token: string): void {
  localStorage.setItem('resonance_token', token);
}

export function clearToken(): void {
  localStorage.removeItem('resonance_token');
  localStorage.removeItem('star-sprout-community');
}

// ===== 认证 =====
export const authApi = {
  register: (data: { nickname: string; city: string; password: string; phone?: string }) =>
    request<{ profile: unknown; token: string }>('POST', '/auth/register', data),
  login: (data: { nickname: string; password: string }) =>
    request<{ profile: unknown; token: string }>('POST', '/auth/login', data) as Promise<{ data?: { profile: unknown; token: string }; error?: string; status: number }>,
  logout: () => { clearToken(); },
  isLoggedIn: () => !!getToken(),
};

async function request<T>(
  method: string, path: string, body?: unknown
): Promise<{ data?: T; error?: string; status: number }> {
  const token = getToken();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  try {
    const res = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json();
    return { data: json, error: json.error, status: res.status };
  } catch {
    return { error: '网络错误', status: 0 };
  }
}

// ===== 档案 =====
export const profileApi = {
  get: () => request<{ profile: unknown }>('GET', '/profile'),
  save: (data: Record<string, string>) => request<{ profile: unknown }>('POST', '/profile', data),
  listByCity: (city: string) => request<{ profiles: unknown[] }>('GET', `/profile?city=${encodeURIComponent(city)}`),
};

// ===== 帖子 =====
export const postsApi = {
  list: (params?: { tag?: string; city?: string }) => {
    const sp = new URLSearchParams();
    if (params?.tag) sp.set('tag', params.tag);
    if (params?.city) sp.set('city', params.city);
    return request<{ posts: unknown[] }>('GET', `/posts?${sp.toString()}`);
  },
  create: (data: { content: string; tag: string }) =>
    request<{ post: unknown }>('POST', '/posts', data),
  delete: (id: string) => request('DELETE', `/posts?id=${id}`),
};

// ===== 好友 =====
export const friendsApi = {
  list: () => request<{ friends: unknown[] }>('GET', '/friends'),
  remove: (id: string) => request('DELETE', `/friends?id=${id}`),
  getRequests: () => request<{ received: unknown[]; sent: unknown[] }>('GET', '/friends?type=requests'),
  sendRequest: (data: { toId: string; toNickname: string; message: string }) =>
    request('POST', '/friends', data),
  handleRequest: (data: { requestId: string; action: 'accept' | 'decline' }) =>
    request('PUT', '/friends', data),
};

// ===== 对话 / 消息 =====
export const conversationsApi = {
  list: () => request<{ conversations: unknown[] }>('GET', '/conversations'),
  create: (friendId: string) =>
    request<{ conversationId: string }>('POST', '/conversations', { friendId }),
  getMessages: (convId: string) =>
    request<{ messages: unknown[] }>('GET', `/conversations/${convId}/messages`),
  sendMessage: (convId: string, content: string) =>
    request('POST', `/conversations/${convId}/messages`, { content }),
};

// ===== 观察日记（云端持久化，需登录）=====
export const observationsApi = {
  list: () => request<{ observations: unknown[] }>('GET', '/observations'),
  create: (content: string) =>
    request<{ observation: unknown }>('POST', '/observations', { content }),
  updateAnalysis: (id: string, aiAnalysis: unknown) =>
    request<{ observation: unknown }>('PUT', '/observations', { id, aiAnalysis }),
  remove: (id: string) => request('DELETE', `/observations?id=${id}`),
};

// ===== 星语（云端持久化，需登录）=====
export type XingyuKind = 'glimmer' | 'sensory' | 'connection' | 'goodday';

export const xingyuApi = {
  list: (kind: XingyuKind) => request<{ records: unknown[] }>('GET', `/xingyu?kind=${kind}`),
  create: (kind: XingyuKind, record: unknown) =>
    request<{ record: unknown }>('POST', '/xingyu', { kind, record }),
  update: (kind: XingyuKind, id: string, updates: unknown) =>
    request<{ record: unknown }>('PUT', '/xingyu', { kind, id, updates }),
  remove: (id: string) => request('DELETE', `/xingyu?id=${id}`),
};
