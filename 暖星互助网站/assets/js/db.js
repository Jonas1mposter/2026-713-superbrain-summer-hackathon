/* =========================================================
   暖星互助 · 数据层（db.js）
   ---------------------------------------------------------
   统一封装所有后端读写：
   - 配置了 SUPABASE_CONFIG 时：直连 Supabase（无需自建服务器，跨设备同步）
   - 未配置时：回退到本地 Node 服务 /api（window.__nuansing.api）

   返回结构刻意与旧 /api 保持一致：{ ok, data: {...} }，
   这样 app.js 的调用点几乎不用改消费逻辑。
   ========================================================= */
(function () {
  'use strict';

  const cfg = window.SUPABASE_CONFIG || {};
  const ENABLED = !!(cfg.url && cfg.anonKey && String(cfg.url).startsWith('http'));

  let client = null;
  if (ENABLED && window.supabase && window.supabase.createClient) {
    client = window.supabase.createClient(cfg.url, cfg.anonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    });
  }

  const MODERATOR_ROLES = ['official'];

  // 本地回退：复用 app.js 暴露的 api()
  function local(path, opts) {
    if (window.__nuansing && window.__nuansing.api) return window.__nuansing.api(path, opts);
    return Promise.resolve({ ok: false, status: 0, data: { msg: '未连接到服务' } });
  }

  // 用户名 → 邮箱（Supabase Auth 需要邮箱）。演示账号走固定映射，避免中文进邮箱。
  function toEmail(username) {
    const map = { '官方': 'official@nuansing.local', 'parent': 'parent@nuansing.local' };
    if (map[username]) return map[username];
    const u = String(username).trim();
    // 非 ASCII 用户名编码成可逆的 ASCII，保证邮箱合法且唯一
    const ascii = btoa(unescape(encodeURIComponent(u))).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
    return ascii.toLowerCase() + '@nuansing.local';
  }

  function emailBase(email) {
    return String(email || '').split('@')[0] || 'user';
  }

  async function getProfile(opts) {
    if (!client) return null;
    const { data: authData } = await client.auth.getUser();
    const user = authData && authData.user;
    if (!user) return null;
    const { data } = await client.from('profiles').select('*').eq('id', user.id).maybeSingle();
    if (data) return data;
    // 已登录但 profiles 缺行（触发器未生效时）自动补建，避免“登录成功却读不到资料”
    if (opts && opts.create) {
      const meta = user.user_metadata || {};
      const username = meta.username || emailBase(user.email);
      const { data: ins, error } = await client.from('profiles').insert({
        id: user.id, username,
        nick: meta.nick || username, role: 'parent', coins: 120, created_at: Date.now(),
      }).select('*').maybeSingle();
      if (!error && ins) return ins;
    }
    return null;
  }

  // 检测数据库结构是否已初始化（表是否存在）
  async function health() {
    if (!client) return { ok: true, ready: false };
    try {
      const { error } = await client.from('profiles').select('id').limit(1);
      if (error && /PGRST205|relation .* does not exist/i.test(error.message || '')) {
        return { ok: false, ready: false, reason: 'no_schema' };
      }
      return { ok: true, ready: true };
    } catch (e) {
      return { ok: false, ready: false, reason: 'error', msg: e.message };
    }
  }

  /* ---------------- 账号 ---------------- */
  async function login(username, password) {
    if (client) {
      const { data, error } = await client.auth.signInWithPassword({ email: toEmail(username), password });
      if (error) return { ok: false, data: { msg: error.message } };
      const user = await getProfile({ create: true });
      if (!user) {
        return { ok: false, data: { msg: '登录成功，但读取账号资料失败：数据库尚未初始化。请在 Supabase 后台 SQL Editor 运行 supabase-schema.sql 后重试。' } };
      }
      return { ok: true, data: { token: data.session.access_token, user } };
    }
    return local('/api/login', { method: 'POST', body: { username, password } });
  }

  async function register(username, password, nick) {
    if (client) {
      const email = toEmail(username);
      const { data, error } = await client.auth.signUp({
        email, password,
        options: { data: { username: username.trim(), nick: (nick || '').trim() || username.trim(), role: 'parent' } },
      });
      if (error) return { ok: false, data: { msg: error.message } };
      // 触发器会自动建 profiles；这里尝试读取返回
      const user = await getProfile();
      const token = data.session ? data.session.access_token : null;
      return { ok: true, data: { token, user } };
    }
    return local('/api/register', { method: 'POST', body: { username, password, nick } });
  }

  async function me() {
    if (client) {
      const user = await getProfile({ create: true });
      if (!user) return { ok: false, data: {} };
      return { ok: true, data: { user } };
    }
    return local('/api/me');
  }

  /* ---------------- 帖子 ---------------- */
  async function listPosts() {
    if (client) {
      const { data, error } = await client
        .from('posts').select('*, comments(*)').eq('status', 'approved')
        .order('created_at', { ascending: false });
      if (error) return { ok: false, data: { msg: error.message } };
      const posts = (data || []).map(p => ({ ...p, comments: (p.comments || []).filter(c => c.status === 'approved') }));
      return { ok: true, data: { posts } };
    }
    return local('/api/posts');
  }

  async function createPost({ title, content, category }) {
    if (client) {
      const prof = await getProfile();
      if (!prof) return { ok: false, data: { msg: '请先登录' } };
      const { error } = await client.from('posts').insert({
        user_id: prof.id, nick: prof.nick || prof.username, title, content, category: category || '提问',
      });
      if (error) return { ok: false, data: { msg: error.message } };
      return { ok: true, data: { status: 'pending', msg: '已提交，审核通过后公开展示' } };
    }
    return local('/api/posts', { method: 'POST', body: { title, content, category } });
  }

  async function addComment(postId, text) {
    if (client) {
      const prof = await getProfile();
      const nick = prof ? (prof.nick || prof.username) : ('暖星小家长' + Math.floor(100 + Math.random() * 900));
      const { error } = await client.from('comments').insert({ post_id: postId, nick, text, status: 'approved' });
      if (error) return { ok: false, data: { msg: error.message } };
      return { ok: true, data: {} };
    }
    return local('/api/posts/' + postId + '/comments', { method: 'POST', body: { text } });
  }

  async function myPosts() {
    if (client) {
      const prof = await getProfile();
      if (!prof) return { ok: false, data: {} };
      const { data, error } = await client.from('posts').select('*').eq('user_id', prof.id).order('created_at', { ascending: false });
      if (error) return { ok: false, data: { msg: error.message } };
      return { ok: true, data: { posts: data || [] } };
    }
    return local('/api/profile/posts');
  }

  /* ---------------- 作品广场 ---------------- */
  async function listWorks() {
    if (client) {
      const { data, error } = await client
        .from('works')
        .select('id,user_id,name,type,intro,cover,created_at,author:profiles(username)')
        .eq('status', 'approved').order('created_at', { ascending: false });
      if (error) return { ok: false, data: { msg: error.message } };
      const works = (data || []).map(w => ({ ...w, author: w.author ? w.author.username : '' }));
      return { ok: true, data: { works } };
    }
    return local('/api/works');
  }

  async function getWork(id) {
    if (client) {
      const { data, error } = await client.from('works').select('*').eq('id', id).eq('status', 'approved').single();
      if (error) return { ok: false, data: { msg: error.message } };
      return { ok: true, data: { work: data } };
    }
    return local('/api/works/' + id);
  }

  async function createWork({ name, type, intro, cover, html }) {
    if (client) {
      const prof = await getProfile();
      if (!prof) return { ok: false, data: { msg: '请先登录' } };
      const { error } = await client.from('works').insert({
        user_id: prof.id, name, type, intro: intro || '', cover: cover || '', html: html || '', status: 'approved',
      });
      if (error) return { ok: false, data: { msg: error.message } };
      const user = await getProfile(); // 触发已加 10 金币
      return { ok: true, data: { user } };
    }
    return local('/api/works', { method: 'POST', body: { name, type, intro, cover, html } });
  }

  /* ---------------- 审核 / 管理（仅 official） ---------------- */
  async function adminPosts() {
    if (client) {
      const prof = await getProfile();
      if (!prof || !MODERATOR_ROLES.includes(prof.role)) return { ok: false, data: { msg: '无权限' } };
      const { data, error } = await client.from('posts').select('*').order('created_at', { ascending: false });
      if (error) return { ok: false, data: { msg: error.message } };
      return { ok: true, data: { posts: data || [] } };
    }
    return local('/api/admin/posts');
  }

  async function moderatePost(id, action) {
    if (client) {
      const prof = await getProfile();
      if (!prof || !MODERATOR_ROLES.includes(prof.role)) return { ok: false, data: { msg: '无权限' } };
      const status = action === 'approve' ? 'approved' : 'rejected';
      const { error } = await client.from('posts').update({ status }).eq('id', id);
      if (error) return { ok: false, data: { msg: error.message } };
      return { ok: true, data: {} };
    }
    return local('/api/admin/posts/' + id, { method: 'POST', body: { action } });
  }

  async function adminWorks() {
    if (client) {
      const prof = await getProfile();
      if (!prof || prof.role !== 'official') return { ok: false, data: { msg: '无权限' } };
      const { data, error } = await client
        .from('works').select('id,name,type,intro,cover,html,status,iterates_id,created_at,author:profiles(username)')
        .order('created_at', { ascending: false });
      if (error) return { ok: false, data: { msg: error.message } };
      const works = (data || []).map(w => ({ ...w, author: w.author ? w.author.username : '' }));
      return { ok: true, data: { works } };
    }
    return local('/api/admin/works');
  }

  async function deleteWork(id) {
    if (client) {
      const prof = await getProfile();
      if (!prof || prof.role !== 'official') return { ok: false, data: { msg: '无权限' } };
      const { error } = await client.from('works').delete().eq('id', id);
      if (error) return { ok: false, data: { msg: error.message } };
      return { ok: true, data: {} };
    }
    return local('/api/admin/works/' + id, { method: 'DELETE' });
  }

  /* ---------------- 作品迭代 ---------------- */
  // 获取当前用户的所有作品（含迭代中的）
  async function myWorks() {
    if (client) {
      const prof = await getProfile();
      if (!prof) return { ok: false, data: { msg: '请先登录' } };
      const { data, error } = await client
        .from('works').select('*').eq('user_id', prof.id)
        .in('status', ['approved', 'pending'])
        .order('created_at', { ascending: false });
      if (error) return { ok: false, data: { msg: error.message } };
      return { ok: true, data: { works: data || [] } };
    }
    return local('/api/my/works');
  }

  // 提交迭代：创建一条 status=pending 的新记录，iterates_id 指向原作品
  async function iterateWork(originalId, { name, type, intro, cover, html }) {
    if (client) {
      const prof = await getProfile();
      if (!prof) return { ok: false, data: { msg: '请先登录' } };
      const { error } = await client.from('works').insert({
        user_id: prof.id, name, type, intro: intro || '', cover: cover || '', html: html || '',
        status: 'pending', iterates_id: originalId,
      });
      if (error) return { ok: false, data: { msg: error.message } };
      return { ok: true, data: {} };
    }
    return local('/api/works/iterate', { method: 'POST', body: { originalId, name, type, intro, cover, html } });
  }

  // 审核通过作品/迭代
  async function approveWork(id) {
    if (client) {
      const prof = await getProfile();
      if (!prof || prof.role !== 'official') return { ok: false, data: { msg: '无权限' } };
      // 先查出这条记录
      const { data: wk, error: e1 } = await client.from('works').select('*').eq('id', id).single();
      if (e1 || !wk) return { ok: false, data: { msg: (e1 && e1.message) || '作品不存在' } };
      // 如果是迭代（有 iterates_id），用新内容更新原作品，然后删除迭代记录
      if (wk.iterates_id) {
        const { error: e2 } = await client.from('works').update({
          name: wk.name, type: wk.type, intro: wk.intro, cover: wk.cover, html: wk.html,
        }).eq('id', wk.iterates_id);
        if (e2) return { ok: false, data: { msg: e2.message } };
        const { error: e3 } = await client.from('works').delete().eq('id', id);
        if (e3) return { ok: false, data: { msg: e3.message } };
      } else {
        // 普通作品直接改为 approved
        const { error: e4 } = await client.from('works').update({ status: 'approved' }).eq('id', id);
        if (e4) return { ok: false, data: { msg: e4.message } };
      }
      return { ok: true, data: {} };
    }
    return local('/api/admin/works/' + id + '/approve', { method: 'POST' });
  }

  // 驳回作品/迭代
  async function rejectWork(id) {
    if (client) {
      const prof = await getProfile();
      if (!prof || prof.role !== 'official') return { ok: false, data: { msg: '无权限' } };
      const { error } = await client.from('works').update({ status: 'rejected' }).eq('id', id);
      if (error) return { ok: false, data: { msg: error.message } };
      return { ok: true, data: {} };
    }
    return local('/api/admin/works/' + id + '/reject', { method: 'POST' });
  }

  /* ---------------- 夸夸墙 ---------------- */
  async function listPraises() {
    if (client) {
      const { data, error } = await client
        .from('praises').select('*').eq('status', 'approved')
        .order('created_at', { ascending: false });
      if (error) return { ok: false, data: { msg: error.message } };
      return { ok: true, data: { praises: data || [] } };
    }
    return local('/api/praises');
  }

  async function createPraise({ content }) {
    if (client) {
      const prof = await getProfile();
      if (!prof) return { ok: false, data: { msg: '请先登录' } };
      const { error } = await client.from('praises').insert({
        user_id: prof.id, nick: prof.nick || prof.username, content: content.trim(),
      });
      if (error) return { ok: false, data: { msg: error.message } };
      return { ok: true, data: { status: 'pending', msg: '已送出，审核通过后展示在夸夸墙上' } };
    }
    return local('/api/praises', { method: 'POST', body: { content } });
  }

  async function adminPraises() {
    if (client) {
      const prof = await getProfile();
      if (!prof || !MODERATOR_ROLES.includes(prof.role)) return { ok: false, data: { msg: '无权限' } };
      const { data, error } = await client.from('praises').select('*').order('created_at', { ascending: false });
      if (error) return { ok: false, data: { msg: error.message } };
      return { ok: true, data: { praises: data || [] } };
    }
    return local('/api/admin/praises');
  }

  async function moderatePraise(id, action) {
    if (client) {
      const prof = await getProfile();
      if (!prof || !MODERATOR_ROLES.includes(prof.role)) return { ok: false, data: { msg: '无权限' } };
      const status = action === 'approve' ? 'approved' : 'rejected';
      const { error } = await client.from('praises').update({ status }).eq('id', id);
      if (error) return { ok: false, data: { msg: error.message } };
      return { ok: true, data: {} };
    }
    return local('/api/admin/praises/' + id, { method: 'POST', body: { action } });
  }

  async function deletePraise(id) {
    if (client) {
      const prof = await getProfile();
      if (!prof || prof.role !== 'official') return { ok: false, data: { msg: '无权限' } };
      const { error } = await client.from('praises').delete().eq('id', id);
      if (error) return { ok: false, data: { msg: error.message } };
      return { ok: true, data: {} };
    }
    return local('/api/admin/praises/' + id, { method: 'DELETE' });
  }

  /* ---------------- 虚拟人物 & 服装商店 ---------------- */
  // 本地服装目录（用于无 Supabase 时的兜底，与 supabase-character.sql + extra.sql 对应）
  const LOCAL_SHOP_ITEMS = [
    // --- 原始 15 件 ---
    { id:'d1c00000-0000-4000-8000-000000000101', category:'hat', name:'小红帽', price:30, sort:1, svg:'<path d="M104 64 Q150 10 196 64 Q150 44 104 64 Z" fill="#E3B7A0"/><rect x="100" y="60" width="100" height="14" rx="7" fill="#D49B82"/>' },
    { id:'d1c00000-0000-4000-8000-000000000102', category:'hat', name:'草帽', price:40, sort:2, svg:'<ellipse cx="150" cy="52" rx="80" ry="20" fill="#E8D9A8"/><path d="M120 52 Q150 16 180 52 Z" fill="#DCC890"/>' },
    { id:'d1c00000-0000-4000-8000-000000000103', category:'hat', name:'猫耳发箍', price:50, sort:3, svg:'<path d="M112 40 L104 10 L132 32 Z" fill="#B98CA0"/><path d="M188 40 L196 10 L168 32 Z" fill="#B98CA0"/><path d="M116 34 L112 20 L126 32 Z" fill="#F2C9DE"/><path d="M184 34 L188 20 L174 32 Z" fill="#F2C9DE"/>' },
    { id:'d1c00000-0000-4000-8000-000000000104b', category:'top', name:'星空背带裙', price:50, sort:1, svg:'<path d="M104 158 Q150 148 196 158 L202 268 Q150 284 98 268 Z" fill="#9DB4C0"/><rect x="128" y="150" width="10" height="42" rx="5" fill="#7E9AA8"/><rect x="162" y="150" width="10" height="42" rx="5" fill="#7E9AA8"/>' },
    { id:'d1c00000-0000-4000-8000-000000000105b', category:'top', name:'小熊卫衣', price:60, sort:2, svg:'<path d="M104 158 Q150 148 196 158 L202 268 Q150 284 98 268 Z" fill="#C9A27E"/><circle cx="112" cy="150" r="16" fill="#C9A27E"/><circle cx="188" cy="150" r="16" fill="#C9A27E"/>' },
    { id:'d1c00000-0000-4000-8000-000000000106b', category:'top', name:'彩虹毛衣', price:70, sort:3, svg:'<path d="M104 158 Q150 148 196 158 L202 268 Q150 284 98 268 Z" fill="#E7C6C0"/><path d="M104 172 Q150 164 196 172" stroke="#9DB4C0" stroke-width="8" fill="none"/><path d="M100 200 Q150 192 200 200" stroke="#E3B7A0" stroke-width="8" fill="none"/>' },
    { id:'d1c00000-0000-4000-8000-000000000107', category:'bottom', name:'牛仔裤', price:40, sort:1, svg:'<rect x="116" y="262" width="30" height="100" rx="12" fill="#7E9AA8"/><rect x="154" y="262" width="30" height="100" rx="12" fill="#7E9AA8"/>' },
    { id:'d1c00000-0000-4000-8000-000000000108', category:'bottom', name:'背带短裤', price:35, sort:2, svg:'<rect x="116" y="262" width="68" height="46" rx="12" fill="#8DA47E"/><rect x="132" y="250" width="8" height="20" fill="#6F8463"/><rect x="160" y="250" width="8" height="20" fill="#6F8463"/>' },
    { id:'d1c00000-0000-4000-8000-000000000109', category:'bottom', name:'草莓半裙', price:45, sort:3, svg:'<path d="M116 262 L184 262 L196 352 Q150 366 104 352 Z" fill="#E3B7A0"/><circle cx="140" cy="300" r="5" fill="#C98A7A"/><circle cx="166" cy="316" r="5" fill="#C98A7A"/>' },
    { id:'d1c00000-0000-4000-8000-000000000110', category:'shoes', name:'小黄鞋', price:25, sort:1, svg:'<ellipse cx="131" cy="372" rx="24" ry="13" fill="#E8C879"/><ellipse cx="169" cy="372" rx="24" ry="13" fill="#E8C879"/>' },
    { id:'d1c00000-0000-4000-8000-000000000111', category:'shoes', name:'红雨靴', price:40, sort:2, svg:'<rect x="110" y="350" width="42" height="32" rx="12" fill="#E3B7A0"/><rect x="148" y="350" width="42" height="32" rx="12" fill="#E3B7A0"/>' },
    { id:'d1c00000-0000-4000-8000-000000000112', category:'shoes', name:'小白鞋', price:50, sort:3, svg:'<ellipse cx="131" cy="372" rx="24" ry="13" fill="#FDFAF6" stroke="#D8CDBE" stroke-width="3"/><ellipse cx="169" cy="372" rx="24" ry="13" fill="#FDFAF6" stroke="#D8CDBE" stroke-width="3"/>' },
    { id:'d1c00000-0000-4000-8000-000000000113', category:'acc', name:'圆框眼镜', price:30, sort:1, svg:'<g stroke="#4A4541" stroke-width="3.5" fill="none"><circle cx="132" cy="90" r="15"/><circle cx="168" cy="90" r="15"/><line x1="147" y1="90" x2="153" y2="90"/></g>' },
    { id:'d1c00000-0000-4000-8000-000000000114', category:'acc', name:'蝴蝶结', price:35, sort:2, svg:'<path d="M150 52 L120 40 L120 64 Z" fill="#E3B7A0"/><path d="M150 52 L180 40 L180 64 Z" fill="#E3B7A0"/><circle cx="150" cy="52" r="7" fill="#D49B82"/>' },
    { id:'d1c00000-0000-4000-8000-000000000115b', category:'acc', name:'小围巾', price:45, sort:3, svg:'<path d="M120 150 Q150 168 180 150 L184 168 Q150 188 116 168 Z" fill="#9DB4C0"/><rect x="138" y="166" width="14" height="34" rx="7" fill="#7E9AA8"/>' },
    // --- 扩展包 18 件 ---
    { id:'d1c00000-0000-4000-8000-000000000201', category:'bg', name:'星空之夜', price:60, sort:1, svg:'<rect x="0" y="0" width="300" height="420" rx="16" fill="#1a1a3e"/><circle cx="40" cy="50" r="2" fill="#fff"/><circle cx="80" cy="30" r="1.5" fill="#fff"/><circle cx="130" cy="20" r="2" fill="#fff"/><circle cx="200" cy="40" r="1.5" fill="#fff"/><circle cx="260" cy="30" r="2" fill="#fff"/><circle cx="60" cy="80" r="1.5" fill="#fff"/><circle cx="240" cy="70" r="2" fill="#fff"/><circle cx="180" cy="15" r="1" fill="#fff"/><path d="M220 35 Q230 20 245 30 Q255 20 265 35 Q265 45 242 48 Q220 45 220 35 Z" fill="#F7E9B0" opacity="0.8"/>' },
    { id:'d1c00000-0000-4000-8000-000000000202', category:'bg', name:'花园午后', price:55, sort:2, svg:'<rect x="0" y="0" width="300" height="420" rx="16" fill="#E8F0DE"/><circle cx="30" cy="370" r="18" fill="#FFB6C1"/><circle cx="30" cy="370" r="8" fill="#FFD700"/><circle cx="270" cy="360" r="16" fill="#C9B4E8"/><circle cx="270" cy="360" r="7" fill="#FFD700"/><circle cx="260" cy="380" r="14" fill="#FFB6C1"/><path d="M0 390 Q150 380 300 390 L300 420 L0 420 Z" fill="#8DA47E"/>' },
    { id:'d1c00000-0000-4000-8000-000000000203', category:'bg', name:'海边日落', price:65, sort:3, svg:'<rect x="0" y="0" width="300" height="420" rx="16" fill="#FFE4B5"/><rect x="0" y="0" width="300" height="220" rx="16" fill="#87CEEB"/><circle cx="150" cy="120" r="30" fill="#FFD700" opacity="0.9"/><path d="M0 220 Q150 210 300 220 L300 420 L0 420 Z" fill="#4A90A4" opacity="0.6"/><path d="M50 230 Q60 220 70 230 Q80 220 90 230" stroke="#fff" stroke-width="2" fill="none"/><path d="M200 240 Q210 230 220 240 Q230 230 240 240" stroke="#fff" stroke-width="2" fill="none"/>' },
    { id:'d1c00000-0000-4000-8000-000000000104', category:'hat', name:'生日帽', price:35, sort:4, svg:'<path d="M150 6 L124 56 L176 56 Z" fill="#FFB6C1"/><circle cx="150" cy="6" r="8" fill="#FFD700"/><circle cx="135" cy="30" r="4" fill="#6B9EFF"/><circle cx="165" cy="40" r="4" fill="#FF6B9PD"/><circle cx="140" cy="48" r="3" fill="#9DB4C0"/>' },
    { id:'d1c00000-0000-4000-8000-000000000105', category:'hat', name:'兔耳发箍', price:45, sort:5, svg:'<rect x="102" y="48" width="96" height="8" rx="4" fill="#D49B82"/><ellipse cx="120" cy="28" rx="11" ry="20" fill="#F2C9DE"/><ellipse cx="180" cy="28" rx="11" ry="20" fill="#F2C9DE"/><ellipse cx="120" cy="32" rx="5" ry="12" fill="#E3B7A0"/><ellipse cx="180" cy="32" rx="5" ry="12" fill="#E3B7A0"/>' },
    { id:'d1c00000-0000-4000-8000-000000000106', category:'hat', name:'星星发箍', price:40, sort:6, svg:'<rect x="102" y="48" width="96" height="8" rx="4" fill="#4A4541"/><path d="M118 38 L121 30 L124 38 L132 38 L126 44 L129 52 L121 47 L113 52 L116 44 L110 38 Z" fill="#FFD700"/><path d="M182 38 L185 30 L188 38 L196 38 L190 44 L193 52 L185 47 L177 52 L180 44 L174 38 Z" fill="#FFD700"/>' },
    { id:'d1c00000-0000-4000-8000-000000000107', category:'top', name:'海军领衫', price:55, sort:4, svg:'<path d="M104 158 Q150 148 196 158 L202 268 Q150 284 98 268 Z" fill="#FFFFFF"/><path d="M100 158 Q150 172 200 158 L192 196 Q150 206 108 196 Z" fill="#4A6FA5"/><rect x="144" y="158" width="12" height="50" fill="#4A6FA5"/><path d="M140 210 L150 224 L160 210" stroke="#4A6FA5" stroke-width="3" fill="none"/>' },
    { id:'d1c00000-0000-4000-8000-000000000108', category:'top', name:'红色小披风', price:65, sort:5, svg:'<path d="M104 158 Q150 148 196 158 L210 282 Q150 272 90 282 Z" fill="#C9444B" opacity="0.93"/><circle cx="150" cy="156" r="7" fill="#FFD700"/><path d="M110 158 L96 280" stroke="#A03036" stroke-width="2"/><path d="M190 158 L204 280" stroke="#A03036" stroke-width="2"/>' },
    { id:'d1c00000-0000-4000-8000-000000000109', category:'top', name:'公主蓬蓬裙', price:75, sort:6, svg:'<path d="M104 158 Q150 148 196 158 L196 200 L224 284 Q150 294 76 284 L104 200 Z" fill="#F8D4E8"/><circle cx="150" cy="170" r="5" fill="#FFB6D9"/><path d="M104 200 Q150 206 196 200" stroke="#E3B7A0" stroke-width="2" fill="none"/><path d="M80 280 Q150 288 220 280" stroke="#FFB6D9" stroke-width="3" fill="none"/>' },
    { id:'d1c00000-0000-4000-8000-000000000110', category:'bottom', name:'运动短裤', price:30, sort:4, svg:'<rect x="112" y="262" width="76" height="42" rx="8" fill="#4A6FA5"/><rect x="116" y="300" width="28" height="22" fill="#4A6FA5"/><rect x="156" y="300" width="28" height="22" fill="#4A6FA5"/><rect x="112" y="262" width="76" height="6" fill="#FFFFFF"/><path d="M146 262 L154 262 L154 304 L146 304 Z" fill="#374F7A"/>' },
    { id:'d1c00000-0000-4000-8000-000000000111', category:'bottom', name:'蓬蓬纱裙', price:50, sort:5, svg:'<path d="M106 262 L194 262 L218 348 Q150 362 82 348 Z" fill="#F8D4E8" opacity="0.82"/><path d="M106 262 L98 310" stroke="#E3B7A0" stroke-width="1.5"/><path d="M194 262 L202 310" stroke="#E3B7A0" stroke-width="1.5"/><path d="M150 262 L150 318" stroke="#E3B7A0" stroke-width="1.5"/>' },
    { id:'d1c00000-0000-4000-8000-000000000112', category:'bottom', name:'绿色长裙', price:45, sort:6, svg:'<path d="M112 262 L188 262 L210 404 Q150 414 90 404 Z" fill="#8DA47E"/><path d="M112 262 L188 262 L188 282 L112 282 Z" fill="#6F8463"/><circle cx="150" cy="320" r="4" fill="#E7EEDF"/><circle cx="140" cy="350" r="3" fill="#E7EEDF"/><circle cx="165" cy="370" r="4" fill="#E7EEDF"/>' },
    { id:'d1c00000-0000-4000-8000-000000000113', category:'shoes', name:'滑板鞋', price:35, sort:4, svg:'<ellipse cx="131" cy="374" rx="27" ry="13" fill="#2E2A26"/><ellipse cx="169" cy="374" rx="27" ry="13" fill="#2E2A26"/><rect x="107" y="364" width="48" height="5" fill="#FFD700"/><rect x="145" y="364" width="48" height="5" fill="#FFD700"/>' },
    { id:'d1c00000-0000-4000-8000-000000000114', category:'shoes', name:'芭蕾舞鞋', price:30, sort:5, svg:'<ellipse cx="131" cy="378" rx="22" ry="8" fill="#F8D4E8"/><ellipse cx="169" cy="378" rx="22" ry="8" fill="#F8D4E8"/><path d="M120 370 Q131 360 142 370" stroke="#E3B7A0" stroke-width="2" fill="none"/><path d="M158 370 Q169 360 180 370" stroke="#E3B7A0" stroke-width="2" fill="none"/>' },
    { id:'d1c00000-0000-4000-8000-000000000115', category:'shoes', name:'毛绒拖鞋', price:25, sort:6, svg:'<ellipse cx="131" cy="376" rx="27" ry="15" fill="#E8D9A8"/><ellipse cx="169" cy="376" rx="27" ry="15" fill="#E8D9A8"/><ellipse cx="131" cy="366" rx="23" ry="8" fill="#F7E9B0"/><ellipse cx="169" cy="366" rx="23" ry="8" fill="#F7E9B0"/>' },
    { id:'d1c00000-0000-4000-8000-000000000116', category:'acc', name:'头戴耳机', price:40, sort:4, svg:'<path d="M96 92 Q96 38 150 38 Q204 38 204 92" stroke="#4A4541" stroke-width="6" fill="none"/><rect x="86" y="82" width="20" height="30" rx="10" fill="#4A4541"/><rect x="194" y="82" width="20" height="30" rx="10" fill="#4A4541"/><rect x="88" y="86" width="16" height="22" rx="8" fill="#6F8463"/><rect x="196" y="86" width="16" height="22" rx="8" fill="#6F8463"/>' },
    { id:'d1c00000-0000-4000-8000-000000000117', category:'acc', name:'红色领结', price:35, sort:5, svg:'<path d="M150 148 L118 136 L118 160 Z" fill="#C9444B"/><path d="M150 148 L182 136 L182 160 Z" fill="#C9444B"/><rect x="145" y="140" width="10" height="16" rx="2" fill="#A03036"/>' },
    { id:'d1c00000-0000-4000-8000-000000000118', category:'acc', name:'超级英雄面具', price:50, sort:6, svg:'<path d="M104 76 Q150 66 196 76 L190 108 Q150 118 110 108 Z" fill="#4A4541" opacity="0.35" stroke="#4A4541" stroke-width="2"/><ellipse cx="132" cy="90" rx="14" ry="10" fill="none" stroke="#4A4541" stroke-width="2.5"/><ellipse cx="168" cy="90" rx="14" ry="10" fill="none" stroke="#4A4541" stroke-width="2.5"/><path d="M104 76 L96 60" stroke="#4A4541" stroke-width="2"/><path d="M196 76 L204 60" stroke="#4A4541" stroke-width="2"/>' },
  ];
  const LS_OWNED = 'nuansing_owned_items';
  const LS_EQUIPPED = 'nuansing_equipped';

  async function listShopItems() {
    if (client) {
      const { data, error } = await client
        .from('character_items').select('*').order('sort', { ascending: true });
      if (error) return { ok: false, data: { msg: error.message } };
      if (data && data.length) return { ok: true, data: { items: data } };
      // Supabase 连上但表空/没建表 → 用本地目录兜底
    }
    return { ok: true, data: { items: LOCAL_SHOP_ITEMS } };
  }

  async function myItemIds() {
    if (client) {
      const prof = await getProfile();
      if (!prof) return { ok: false, data: { msg: '请先登录' } };
      const { data, error } = await client
        .from('user_items').select('item_id').eq('user_id', prof.id);
      if (error) return { ok: false, data: { msg: error.message } };
      if (data) return { ok: true, data: { ids: data.map(r => r.item_id) } };
    }
    // 本地兜底
    try { return { ok: true, data: { ids: JSON.parse(localStorage.getItem(LS_OWNED) || '[]') } }; }
    catch (e) { return { ok: true, data: { ids: [] } }; }
  }

  // 原子购买：调用 security definer 函数扣金币并发服装，再刷新资料返回最新金币
  async function buyItem(itemId) {
    if (client) {
      const { data, error } = await client.rpc('buy_character_item', { item: itemId });
      if (!error) { const user = await getProfile(); return { ok: true, data: { user } }; }
      // RPC 失败 → 走本地兜底
    }
    // 本地兜底：扣金币（写入 localStorage）、记录已购
    var u = (function(){ try { return JSON.parse(localStorage.getItem('nuansing_user') || 'null'); } catch(e){ return null; } })();
    if (!u) return { ok: false, data: { msg: '请先登录' } };
    var it = LOCAL_SHOP_ITEMS.find(function(x){ return x.id === itemId; });
    if (!it) return { ok: false, data: { msg: '服装不存在' } };
    var owned = []; try { owned = JSON.parse(localStorage.getItem(LS_OWNED) || '[]'); } catch(e){}
    if (owned.indexOf(itemId) >= 0) { return { ok: true, data: { user: u } }; } // 已拥有
    if (u.role !== 'official' && (typeof u.coins !== 'number' || u.coins < it.price)) return { ok: false, data: { msg: '金币不足' } };
    if (u.role !== 'official') u.coins -= it.price;
    owned.push(itemId);
    localStorage.setItem(LS_OWNED, JSON.stringify(owned));
    localStorage.setItem('nuansing_user', JSON.stringify(u));
    return { ok: true, data: { user: u } };
  }

  // 穿上 / 脱下某个部位的服装（写入 profiles.equipped）
  async function setEquipped(category, itemId) {
    if (client) {
      const prof = await getProfile();
      if (!prof) return { ok: false, data: { msg: '请先登录' } };
      const eq = (prof.equipped && typeof prof.equipped === 'object') ? Object.assign({}, prof.equipped) : {};
      if (itemId) eq[category] = itemId; else delete eq[category];
      const { error } = await client.from('profiles').update({ equipped: eq }).eq('id', prof.id);
      if (!error) {
        var u2 = (function(){ try { return JSON.parse(localStorage.getItem('nuansing_user') || 'null'); } catch(e){ return null; } })();
        if (u2) { u2.equipped = eq; localStorage.setItem('nuansing_user', JSON.stringify(u2)); }
        return { ok: true, data: { user: Object.assign({}, u2 || prof, { equipped: eq }) } };
      }
    }
    // 本地兜底
    var u = (function(){ try { return JSON.parse(localStorage.getItem('nuansing_user') || 'null'); } catch(e){ return null; } })();
    if (!u) return { ok: false, data: { msg: '请先登录' } };
    var eq2 = (u.equipped && typeof u.equipped === 'object') ? Object.assign({}, u.equipped) : {};
    if (itemId) eq2[category] = itemId; else delete eq2[category];
    u.equipped = eq2;
    localStorage.setItem('nuansing_user', JSON.stringify(u));
    localStorage.setItem(LS_EQUIPPED, JSON.stringify(eq2));
    return { ok: true, data: { user: u } };
  }

  /* ---------------- AI 小课堂（儿童模式） ---------------- */
  // ---- 本地兜底：无 Supabase / Supabase 不可达时，进度与金币存 localStorage ----
  function getLocalUser() {
    try { const v = localStorage.getItem('asd_user'); return v ? JSON.parse(v) : null; } catch (e) { return null; }
  }
  function setLocalUser(u) {
    try { localStorage.setItem('asd_user', JSON.stringify(u)); } catch (e) {}
  }
  const AI_PROGRESS_KEY = 'asd_ai_progress';
  function getAIProgressMap() {
    try { return JSON.parse(localStorage.getItem(AI_PROGRESS_KEY) || '{}'); } catch (e) { return {}; }
  }
  function localAIProgressList() {
    const u = getLocalUser(); const map = getAIProgressMap();
    const uid = u ? (u.id || u.username) : 'guest';
    return Object.values(map[uid] || {});
  }
  function localCompleteAIClass(level, content, coins) {
    const u = getLocalUser();
    if (!u) return { ok: false, data: { msg: '请先登录' } };
    const map = getAIProgressMap();
    const uid = u.id || u.username;
    map[uid] = map[uid] || {};
    if (map[uid][level]) return { ok: true, data: { result: { ok: true, already: true, coins: 0 }, user: u } };
    map[uid][level] = { level, content: content || '', coins, created_at: Date.now() };
    try { localStorage.setItem(AI_PROGRESS_KEY, JSON.stringify(map)); } catch (e) {}
    const updated = Object.assign({}, u, { coins: (typeof u.coins === 'number' ? u.coins : 120) + coins });
    setLocalUser(updated);
    return { ok: true, data: { result: { ok: true, already: false, coins }, user: updated } };
  }

  async function getAIClassProgress() {
    if (client) {
      try {
        const prof = await getProfile();
        if (!prof) return { ok: false, data: { msg: '请先登录' } };
        const { data, error } = await client
          .from('ai_class_progress')
          .select('level, content, coins, created_at')
          .eq('user_id', prof.id);
        if (error) return { ok: false, data: { msg: error.message } };
        return { ok: true, data: { progress: data || [] } };
      } catch (e) {
        return { ok: true, data: { progress: localAIProgressList() } };
      }
    }
    return { ok: true, data: { progress: localAIProgressList() } };
  }

  // 完成关卡并领取金币（调用 SECURITY DEFINER 函数，幂等）
  async function completeAIClass(level, content, coins) {
    if (client) {
      try {
        const { data, error } = await client.rpc('complete_ai_class', {
          p_level: level, p_content: content || '', p_coins: coins,
        });
        if (error) throw error;
        const user = await getProfile();
        return { ok: true, data: { result: data, user } };
      } catch (e) {
        // Supabase 不可达或未运行 supabase-aiclass.sql → 本地兜底发币，保证孩子能拿到金币
        return localCompleteAIClass(level, content, coins);
      }
    }
    return localCompleteAIClass(level, content, coins);
  }

  window.DB = {
    ENABLED, client, health,
    login, register, me,
    listPosts, createPost, addComment, myPosts,
    listWorks, getWork, createWork, myWorks, iterateWork, approveWork, rejectWork,
    adminPosts, moderatePost, adminWorks, deleteWork,
    listPraises, createPraise, adminPraises, moderatePraise, deletePraise,
    listShopItems, myItemIds, buyItem, setEquipped,
    getAIClassProgress, completeAIClass,
  };
})();
