/* =========================================================
   暖星互助 · 应用逻辑（app.js）
   前端 + 后端 API：hash 路由 + 服务端数据库（SQLite）+ 无障碍功能
   静态内容（科普/素材/机构/应急）在本地 data.js；用户数据在服务器。
   ========================================================= */
(function () {
  'use strict';

  /* =======================================================
     0. 通用工具
     ======================================================= */
  const $  = (sel, el = document) => el.querySelector(sel);
  const $$ = (sel, el = document) => Array.from(el.querySelectorAll(sel));

  // 防 XSS：转义用户内容
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  /* 柔和占位照片：picsum 带 seed（稳定可复现），CSS 统一压低饱和度与暖色叠层，
     保证「丰富」但不刺眼、不闪烁，适合感官敏感人群。需联网加载（与 Tailwind CDN 同）。 */
  function softImg(seed, w, h, alt, cls) {
    const url = `https://picsum.photos/seed/${encodeURIComponent(seed)}/${w}/${h}`;
    return `<div class="photo-frame ${cls || ''}"><img class="photo" src="${url}" alt="${esc(alt || '柔和配图')}" loading="lazy" /></div>`;
  }
  /* 本地照片：用户提供的真实照片，放在 assets/images/ 下。仍走 photo-frame/photo 样式，保持低饱和与暖色叠层。 */
  function localImg(path, alt, cls) {
    return `<div class="photo-frame ${cls || ''}"><img class="photo" src="${esc(path)}" alt="${esc(alt || '柔和配图')}" loading="lazy" /></div>`;
  }

  // localStorage 封装（仅用于：无障碍偏好、界面模式、登录态缓存）
  const store = {
    get(key, fallback) {
      try { const v = localStorage.getItem('asd_' + key); return v ? JSON.parse(v) : fallback; }
      catch (e) { return fallback; }
    },
    set(key, val) {
      try { localStorage.setItem('asd_' + key, JSON.stringify(val)); } catch (e) {}
    },
  };

  // 儿童模式（家长为孤独症儿童开启）：大按钮、点击反馈、回家浮钮、隐藏成人功能，防止乱点迷路
  let kidMode = false;
  try { kidMode = !!store.get('kid', false); } catch (e) {}

  // 随机匿名昵称
  function anonNick() {
    const a = '暖星小家长', b = Math.floor(100 + Math.random() * 900);
    return a + b;
  }
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  // 时间格式化
  function fmtTime(ts) {
    const t = (ts && ts < 1e12) ? ts * 1000 : ts;  // 兼容秒/毫秒两种时间戳
    const d = new Date(t);
    const p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  /* =======================================================
     1. API 客户端（与后端 server/index.mjs 通信）
     ======================================================= */
  // 可审核内容的角色（与后端 MODERATOR_ROLES 保持一致）
  const MODERATOR_ROLES = new Set(['official']);

  async function api(path, { method = 'GET', body = null } = {}) {
    const headers = {};
    const token = store.get('token', null);
    if (token) headers['Authorization'] = 'Bearer ' + token;
    if (body) headers['Content-Type'] = 'application/json';
    try {
      const res = await fetch(path, { method, headers, body: body ? JSON.stringify(body) : null });
      let data = {};
      try { data = await res.json(); } catch (e) {}
      return { ok: res.ok, status: res.status, data };
    } catch (e) {
      return { ok: false, status: 0, data: { msg: '网络错误，请确认服务已启动' } };
    }
  }
  // 桥接：供 db.js 在本地回退模式复用（Supabase 模式不依赖它）
  window.__nuansing = { api, store };

  /* =======================================================
     2. 账号系统（服务端权威）
     ======================================================= */
  function currentUser() { return store.get('user', null); }
  function setCurrent(user) { store.set('user', user); updateNav(); }
  function setSession(token, user) { store.set('token', token); store.set('user', user); updateNav(); }
  function logout() { store.set('token', null); store.set('user', null); updateNav(); location.hash = '#/home'; }
  // 金币以服务端为准
  function getCoins() { const u = currentUser(); return u && typeof u.coins === 'number' ? u.coins : 120; }
  // 官方角色金币无限：显示 ∞，且购买不受金币限制
  function isOfficial() { const u = currentUser(); return !!(u && u.role === 'official'); }
  function coinLabel() { return isOfficial() ? '∞' : getCoins(); }

  // 页面加载时，若本地有 token 则尝试恢复登录态
  async function restoreSession() {
    const token = store.get('token', null);
    if (!token) return;
    const { ok, data } = await window.DB.me();
    if (ok && data.user) { store.set('user', data.user); }
    else { store.set('token', null); store.set('user', null); }
    updateNav();
  }

  async function doRegister(username, password, nick) {
    const { ok, data } = await window.DB.register(username, password, nick);
    if (ok) { setSession(data.token, data.user); return { ok: true }; }
    return { ok: false, msg: data.msg || t('注册失败') };
  }
  async function doLogin(username, password) {
    const { ok, data } = await window.DB.login(username, password);
    if (ok) { setSession(data.token, data.user); return { ok: true }; }
    return { ok: false, msg: data.msg || t('登录失败') };
  }
  function requireLogin() {
    if (currentUser()) return true;
    toast(t('请先登录后再操作'));
    location.hash = '#/auth';
    return false;
  }

  // 数据库未初始化时，顶部显示可关闭的引导横幅
  function showSchemaBanner() {
    if (document.getElementById('schema-banner')) return;
    const b = document.createElement('div');
    b.id = 'schema-banner';
    b.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:9999;background:#E3B7A0;color:#3a2f28;font-size:13px;padding:10px 14px;text-align:center;box-shadow:0 2px 8px rgba(0,0,0,.12)';
    b.innerHTML = '⚠️ 数据库尚未初始化：账号与数据无法保存。请在 Supabase 后台 → SQL Editor 粘贴运行 <b>supabase-schema.sql</b> 后刷新本页。' +
      '<button id="sb-close" style="margin-left:10px;background:#fff;border:0;border-radius:6px;padding:2px 10px;cursor:pointer">知道了</button>';
    document.body.appendChild(b);
    const c = document.getElementById('sb-close');
    if (c) c.addEventListener('click', () => b.remove());
  }

  /* =======================================================
     3. 文字朗读（Web Speech API）
     ======================================================= */
  let ttsOn = store.get('tts', false);
  const synth = window.speechSynthesis;
  function speak(text) {
    if (!synth) { toast(t('当前浏览器不支持朗读')); return; }
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text.replace(/\s+/g, ' ').trim());
    u.lang = 'zh-CN'; u.rate = 0.95; u.pitch = 1;
    u.onstart = () => showTtsStatus('🔊 正在朗读…');
    u.onend   = () => hideTtsStatus();
    u.onerror = () => hideTtsStatus();
    synth.speak(u);
  }
  function stopSpeak() { if (synth) synth.cancel(); hideTtsStatus(); }
  function showTtsStatus(t) { const el = $('#tts-status'); if (el) { el.textContent = t; el.classList.remove('hidden'); } }
  function hideTtsStatus() { const el = $('#tts-status'); if (el) el.classList.add('hidden'); }

  /* =======================================================
     4. 无障碍全局控件
     ======================================================= */
  function applyA11y() {
    const fs = store.get('fontsize', 'normal');
    const motion = store.get('motion', 'on');
    document.documentElement.setAttribute('data-fontsize', fs);
    document.documentElement.setAttribute('data-motion', motion);
    const fsel = $('#font-select');
    if (fsel) fsel.value = fs;
    const mt = $('#motion-toggle');
    if (mt) { mt.setAttribute('aria-pressed', String(motion === 'on')); mt.textContent = t('动画') + (motion === 'on' ? '：开' : '：关'); }
    const tt = $('#tts-toggle');
    if (tt) { tt.setAttribute('aria-pressed', String(ttsOn)); tt.textContent = t('朗读') + (ttsOn ? '：开' : '：关'); }
  }

  function bindA11y() {
    const fsel = $('#font-select');
    if (fsel) fsel.addEventListener('change', () => { store.set('fontsize', fsel.value); applyA11y(); });
    const mt = $('#motion-toggle');
    if (mt) mt.addEventListener('click', () => {
      const next = document.documentElement.getAttribute('data-motion') === 'on' ? 'off' : 'on';
      store.set('motion', next); applyA11y();
    });
    const tt = $('#tts-toggle');
    if (tt) tt.addEventListener('click', () => {
      ttsOn = !ttsOn; store.set('tts', ttsOn); applyA11y();
      if (!ttsOn) stopSpeak();
      if (ttsOn) toast(t('朗读模式已开启：点击带 🔊 的内容即可朗读'));
    });
  }

  function bindReadDelegation() {
    document.addEventListener('click', (e) => {
      if (!ttsOn) return;
      if (e.target.closest('[onclick]')) return;
      const t = e.target.closest('[data-read]');
      if (t) { e.preventDefault(); speak(t.getAttribute('data-read')); }
    });
  }

  /* =======================================================
     5. SVG 素材卡片生成 + 下载
     ======================================================= */
  function faceSVG(type) {
    switch (type) {
      case 'happy':    return `<path d="M150 175 Q200 215 250 175" stroke="#6F8463" stroke-width="10" fill="none" stroke-linecap="round"/>
                              <circle cx="160" cy="135" r="12" fill="#6F8463"/><circle cx="240" cy="135" r="12" fill="#6F8463"/>`;
      case 'sad':      return `<path d="M150 195 Q200 160 250 195" stroke="#7E8FA0" stroke-width="10" fill="none" stroke-linecap="round"/>
                              <circle cx="160" cy="140" r="12" fill="#7E8FA0"/><circle cx="240" cy="140" r="12" fill="#7E8FA0"/>`;
      case 'angry':    return `<path d="M145 125 L185 145 M255 125 L215 145" stroke="#C98A7A" stroke-width="10" stroke-linecap="round"/>
                              <path d="M150 190 Q200 165 250 190" stroke="#C98A7A" stroke-width="10" fill="none" stroke-linecap="round"/>
                              <circle cx="165" cy="150" r="10" fill="#C98A7A"/><circle cx="235" cy="150" r="10" fill="#C98A7A"/>`;
      case 'scared':   return `<ellipse cx="160" cy="140" rx="14" ry="18" fill="#9B8FB0"/><ellipse cx="240" cy="140" rx="14" ry="18" fill="#9B8FB0"/>
                              <ellipse cx="200" cy="185" rx="20" ry="24" fill="#9B8FB0"/>`;
      case 'surprised':return `<circle cx="160" cy="135" r="13" fill="#6F8463"/><circle cx="240" cy="135" r="13" fill="#6F8463"/>
                              <circle cx="200" cy="185" r="22" fill="#6F8463"/>`;
      case 'calm':     return `<path d="M160 180 Q200 200 240 180" stroke="#7E9AA8" stroke-width="10" fill="none" stroke-linecap="round"/>
                              <path d="M150 135 h20 M230 135 h20" stroke="#7E9AA8" stroke-width="8" stroke-linecap="round"/>`;
      case 'shy':      return `<circle cx="160" cy="135" r="11" fill="#6F8463"/><circle cx="240" cy="135" r="11" fill="#6F8463"/>
                              <path d="M168 182 Q200 202 232 182" stroke="#6F8463" stroke-width="9" fill="none" stroke-linecap="round"/>
                              <circle cx="148" cy="162" r="11" fill="#E8A98F" opacity="0.55"/><circle cx="252" cy="162" r="11" fill="#E8A98F" opacity="0.55"/>`;
      case 'excited':  return `<circle cx="160" cy="135" r="13" fill="#6F8463"/><circle cx="240" cy="135" r="13" fill="#6F8463"/>
                              <path d="M150 176 Q200 228 250 176 Q200 200 150 176 Z" fill="#6F8463"/>`;
      case 'worried':  return `<path d="M150 128 L186 142 M250 128 L214 142" stroke="#9B8FB0" stroke-width="8" stroke-linecap="round"/>
                              <circle cx="166" cy="150" r="10" fill="#9B8FB0"/><circle cx="234" cy="150" r="10" fill="#9B8FB0"/>
                              <path d="M158 190 Q175 182 188 190 T222 190" stroke="#9B8FB0" stroke-width="9" fill="none" stroke-linecap="round"/>`;
      case 'nervous':  return `<circle cx="160" cy="135" r="11" fill="#C9A07A"/><circle cx="240" cy="135" r="11" fill="#C9A07A"/>
                              <path d="M176 192 q24 -16 48 0" stroke="#C9A07A" stroke-width="9" fill="none" stroke-linecap="round"/>
                              <path d="M262 118 q14 16 0 26 q-9 -6 -3 -14 q5 -7 3 -12 Z" fill="#9BC4E0"/>`;
      case 'wronged':  return `<circle cx="160" cy="135" r="11" fill="#7E8FA0"/><circle cx="240" cy="135" r="11" fill="#7E8FA0"/>
                              <path d="M160 196 Q200 172 240 196" stroke="#7E8FA0" stroke-width="9" fill="none" stroke-linecap="round"/>
                              <path d="M172 150 q-5 20 3 34" stroke="#9BC4E0" stroke-width="6" fill="none" stroke-linecap="round"/>`;
      case 'sleepy':   return `<path d="M148 138 h24 M228 138 h24" stroke="#7E8FA0" stroke-width="8" stroke-linecap="round"/>
                              <path d="M178 186 Q200 196 222 186" stroke="#7E8FA0" stroke-width="9" fill="none" stroke-linecap="round"/>
                              <text x="258" y="112" font-size="28" fill="#7E8FA0" font-family="sans-serif">z</text>`;
      case 'love':     return `<path d="M160 130 c-7 -9 -20 -2 -14 9 c3 7 14 13 14 13 c0 0 11 -6 14 -13 c6 -11 -7 -18 -14 -9 Z" fill="#C98A7A"/>
                              <path d="M240 130 c-7 -9 -20 -2 -14 9 c3 7 14 13 14 13 c0 0 11 -6 14 -13 c6 -11 -7 -18 -14 -9 Z" fill="#C98A7A"/>
                              <path d="M165 185 Q200 205 235 185" stroke="#C98A7A" stroke-width="9" fill="none" stroke-linecap="round"/>`;
      default:         return '';
    }
  }
  function buildEmotionCardSVG(item) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300">
      <rect width="400" height="300" rx="28" fill="${item.color}"/>
      <circle cx="200" cy="150" r="95" fill="#FFFFFF" opacity="0.85"/>
      ${faceSVG(item.face)}
      <text x="200" y="270" font-size="34" text-anchor="middle" fill="#4A4541" font-family="sans-serif">${esc(item.name)}</text>
    </svg>`;
  }
  function buildCognitiveCardSVG(item) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300">
      <rect width="400" height="300" rx="28" fill="#E7EEDF"/>
      <text x="200" y="160" font-size="120" text-anchor="middle" dominant-baseline="middle">${item.emoji}</text>
      <text x="200" y="262" font-size="34" text-anchor="middle" fill="#4A4541" font-family="sans-serif">${esc(item.name)}</text>
    </svg>`;
  }
  function downloadSVG(filename, svgString) {
    const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /* =======================================================
     6. 导航与路由
     ======================================================= */
  const ROUTES = {
    '/home': viewHome, '/science': viewScience, '/materials': viewMaterials,
    '/community': viewCommunity, '/orgs': viewOrgs, '/emergency': viewEmergency,
    '/praise': viewPraise, '/about': viewAbout, '/ai-class': viewAIClass,
    '/create': viewCreate, '/auth': viewAuth, '/profile': viewProfile, '/admin': viewAdmin,
  };

  // 腾讯公益：孤独症（自闭症）相关项目列表（"做慈善"入口）
  const CHARITY_URL = 'https://gongyi.qq.com/succor/project_list.htm#s_status=1&s_tid=73&s_key=%E5%AD%A4%E7%8B%AC%E7%97%87&p=1';

  let praiseTimer = null; // 夸夸墙周期刷新计时器，离开视图时清理

  function router() {
    if (praiseTimer) { clearInterval(praiseTimer); praiseTimer = null; }
    // 路由切换时收起移动端折叠菜单，避免遮挡新页面
    const mm = document.getElementById('mobile-menu');
    if (mm && !mm.classList.contains('hidden')) {
      mm.classList.add('hidden');
      const mb = document.getElementById('menu-btn');
      if (mb) mb.setAttribute('aria-expanded', 'false');
    }
    const hash = location.hash.replace(/^#/, '') || '/home';
    const path = hash.split('?')[0];
    const fn = ROUTES[path] || viewHome;
    stopSpeak();
    $('#app').classList.remove('child-page');
    $('#app').innerHTML = '';
    fn();
    window.scrollTo({ top: 0 });
    updateNav();
    updateActiveNav(path);
    renderTour(); // 渲染新手引导（若进行中）
  }

  /* =======================================================
     新手引导教程（onboarding）
     - 未登录用户：一步步教他登录 / 注册
     - 登录完成后：直接问“如果你是小朋友，就点这里开启儿童模式”
       由用户（或家长帮孩子）自己选择点击，系统不自动判定
     ======================================================= */
  let tourPhase = store.get('tour_phase', null); // 'login' | 'kid'
  let tourStep = store.get('tour_step', 0);

  function setTour(phase, step) {
    tourPhase = phase; tourStep = step;
    store.set('tour_phase', phase); store.set('tour_step', step);
  }
  function removeTourDOM() {
    ['tour-mask', 'tour-pop', 'tour-card'].forEach(function (id) {
      const el = document.getElementById(id); if (el) el.remove();
    });
    $$('.tour-hl').forEach(function (el) { el.classList.remove('tour-hl'); });
  }
  function clearTour() {
    if (tourPhase) store.set('tour_done', true); // 完成过就不再打扰
    tourPhase = null; tourStep = 0;
    store.set('tour_phase', null); store.set('tour_step', 0);
    removeTourDOM();
  }
  function showMask() {
    removeTourDOM();
    const mask = document.createElement('div');
    mask.id = 'tour-mask';
    document.body.appendChild(mask);
  }
  function highlight(sel) {
    if (!sel) return null;
    const el = document.querySelector(sel);
    if (el) el.classList.add('tour-hl');
    return el;
  }
  function showPop(innerHtml) {
    let pop = document.getElementById('tour-pop');
    if (!pop) { pop = document.createElement('div'); pop.id = 'tour-pop'; document.body.appendChild(pop); }
    pop.innerHTML = innerHtml;
  }
  function showCard(innerHtml) {
    showMask();
    let card = document.getElementById('tour-card');
    if (!card) { card = document.createElement('div'); card.id = 'tour-card'; document.body.appendChild(card); }
    card.innerHTML = innerHtml;
  }
  function popBox(text, btns) {
    return '<div class="tour-pop-inner"><p class="tour-txt">' + text + '</p>' + (btns || '') + '</div>';
  }
  function renderTour() {
    removeTourDOM();
    if (!tourPhase) return;
    const path = (location.hash.replace(/^#/, '') || '/home').split('?')[0];
    if (tourPhase === 'login') {
      if (path === '/home') {
        if (tourStep === 0) {
          showCard(
            '<div class="tour-card-inner">' +
              '<div class="tour-emoji">👋</div>' +
              '<h3 class="tour-title">' + t('欢迎来到暖星互助') + '</h3>' +
              '<p class="tour-desc">' + t('跟着小星星的指引，几步就能开始使用。我们先来登录或注册一个账号。') + '</p>' +
              '<button class="tour-btn tour-btn-primary" id="tour-start">' + t('开始引导') + '</button>' +
              '<button class="tour-skip" id="tour-skip0">' + t('不用了，我自己来') + '</button>' +
            '</div>'
          );
          const s = document.getElementById('tour-start');
          if (s) s.onclick = function () { setTour('login', 1); renderTour(); };
          const sk = document.getElementById('tour-skip0');
          if (sk) sk.onclick = clearTour;
        } else {
          const isMobile = window.matchMedia('(max-width: 767px)').matches;
          showMask();
          if (!isMobile) highlight('#nav-auth');
          showPop(popBox(
            t('第一步：先登录或注册一个账号。') + (isMobile ? t('点右上角菜单也能找到。') : ''),
            '<button class="tour-btn tour-btn-primary" id="tour-goto-auth">' + t('去登录 / 注册') + ' →</button>' +
            '<button class="tour-skip" id="tour-skip1">' + t('跳过引导') + '</button>'
          ));
          const g = document.getElementById('tour-goto-auth');
          if (g) g.onclick = function () { location.hash = '#/auth'; };
          const sk = document.getElementById('tour-skip1');
          if (sk) sk.onclick = clearTour;
        }
      } else if (path === '/auth') {
        highlight('#auth-form');
        showPop(popBox(
          t('第二步：填好用户名和密码，点“登录”。还没有账号？先点上面的“注册”，同样几步就能完成。'),
          '<button class="tour-skip" id="tour-skip2">' + t('跳过引导') + '</button>'
        ));
        const sk = document.getElementById('tour-skip2');
        if (sk) sk.onclick = clearTour;
      } else {
        showMask();
        showPop(popBox(
          t('先去登录或注册一个账号吧。'),
          '<button class="tour-btn tour-btn-primary" id="tour-goto-auth2">' + t('去登录 / 注册') + ' →</button>'
        ));
        const g = document.getElementById('tour-goto-auth2');
        if (g) g.onclick = function () { location.hash = '#/auth'; };
      }
    } else if (tourPhase === 'kid') {
      highlight('#kid-toggle');
      showPop(popBox(
        t('你是小朋友吗？如果是，就点这里开启“儿童模式”吧！字更大、点一下有反应，更好玩 🎨'),
        '<button class="tour-btn tour-btn-primary" id="tour-kid-on">' + t('开启儿童模式 👶') + '</button>' +
        '<button class="tour-skip" id="tour-kid-skip">' + t('我是家长 / 不用了') + '</button>'
      ));
      const on = document.getElementById('tour-kid-on');
      if (on) on.onclick = function () { setKidMode(true); clearTour(); };
      const sk = document.getElementById('tour-kid-skip');
      if (sk) sk.onclick = clearTour;
    }
  }
  // 登录成功：若正处在登录引导中，则接着询问是否开启儿童模式
  function afterLogin() {
    if (tourPhase === 'login') { clearTour(); setTour('kid', 0); }
  }
  // 首次访问且未登录：自动开始引导（已登录或已完成过的不再打扰）
  function maybeStartTour() {
    if (currentUser()) { if (!store.get('tour_done')) store.set('tour_done', true); return; }
    if (!store.get('tour_done') && !tourPhase) setTour('login', 0);
  }

  function updateActiveNav(path) {
    $$('.nav-dark-link').forEach(a => {
      const href = a.getAttribute('href').replace(/^#/, '');
      a.classList.toggle('active', href === path);
    });
  }

  function updateNav() {
    const u = currentUser();
    const auth = $('#nav-auth');
    const prof = $('#nav-profile');
    const admin = $('#nav-admin');
    const adminM = $('#nav-admin-m');
    if (u) {
      auth.textContent = t('退出') + '(' + (u.nick || u.username) + ')';
      auth.setAttribute('href', '#');
      auth.onclick = (e) => { e.preventDefault(); logout(); };
      prof.textContent = t('个人中心') + '(' + (u.nick || u.username) + ')';
    } else {
      auth.textContent = t('登录 / 注册'); auth.setAttribute('href', '#/auth'); auth.onclick = null;
      prof.textContent = t('个人中心');
    }
    const showAdmin = u && MODERATOR_ROLES.has(u.role);
    [admin, adminM].forEach(el => el && el.classList.toggle('hidden', !showAdmin));
    // 儿童模式：隐藏成人功能入口，防止小朋友乱点迷路 / 误退出登录
    $$('[data-kid="hide"]').forEach(el => { el.style.display = kidMode ? 'none' : ''; });
  }

  /* 切换儿童模式（家长操作） */
  function setKidMode(on) {
    kidMode = !!on;
    store.set('kid', kidMode);
    document.body.classList.toggle('kid-mode', kidMode);
    const kb = $('#kid-toggle');
    if (kb) { kb.setAttribute('aria-pressed', String(kidMode)); }
    const hf = $('#home-fab');
    if (hf) hf.classList.toggle('kid', kidMode);
    // 开启时自动放大字号，照顾阅读困难
    if (kidMode) {
      const fs = document.documentElement.getAttribute('data-fontsize');
      if (fs === 'small' || fs === 'normal') {
        document.documentElement.setAttribute('data-fontsize', 'large');
        store.set('fontsize', 'large');
        const fsel = $('#font-select'); if (fsel) fsel.value = 'large';
      }
    }
    updateNav();
    // 已在首页则直接重渲染；否则跳首页（触发 router 显示儿童首页）
    if (kidMode && location.hash.replace(/^#/, '') !== '/home') location.hash = '#/home';
    else router();
  }

  /* 点击反馈：全站任意可点击元素"弹一下"，让小朋友知道点到了 */
  let _tapAudio = null;
  function playTapSound() {
    if (!kidMode) return;            // 仅在儿童模式播放，避免打扰成人
    try {
      if (!_tapAudio) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        _tapAudio = new AC();
      }
      if (_tapAudio.state === 'suspended') _tapAudio.resume();
      const o = _tapAudio.createOscillator();
      const g = _tapAudio.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(523.25, _tapAudio.currentTime); // C5，清亮不刺耳
      o.frequency.exponentialRampToValueAtTime(659.25, _tapAudio.currentTime + 0.08);
      g.gain.setValueAtTime(0.0001, _tapAudio.currentTime);
      g.gain.exponentialRampToValueAtTime(0.06, _tapAudio.currentTime + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, _tapAudio.currentTime + 0.16);
      o.connect(g); g.connect(_tapAudio.destination);
      o.start(); o.stop(_tapAudio.currentTime + 0.18);
    } catch (e) { /* 静默失败，不影响交互 */ }
  }
  function bindTapFeedback() {
    const SEL = 'a,button,[role="button"],.card,.story-card,.work-card,.char-tab,.word-chip,.page-btn,.kid-card,.create-type,.voice-mic-btn,.play-btn,.iterate-btn,.coin-badge,.draw-fab';
    document.addEventListener('click', (e) => {
      const el = e.target.closest(SEL);
      if (!el) return;
      playTapSound();
      if (document.documentElement.getAttribute('data-motion') === 'off') return;
      el.classList.remove('tap-anim');
      // 触发重排以重启动画
      void el.offsetWidth;
      el.classList.add('tap-anim');
      setTimeout(() => el.classList.remove('tap-anim'), 260);
    }, true);
  }

  /* 把 index.html 中带 data-i18n 的静态文案按当前语言刷新 */
  function applyStaticI18n() {
    $$('[data-i18n]').forEach(el => {
      const key = el.getAttribute('data-i18n');
      if (key) el.textContent = t(key);
    });
  }

  /* 绑定顶部语言下拉框：填充选项、设置当前值、切换时重渲染 */
  function bindLang() {
    const sel = $('#lang-select');
    if (!sel || typeof I18N === 'undefined') return;
    sel.innerHTML = I18N.LANGS.map(function (l) {
      return '<option value="' + l.code + '">' + l.label + '</option>';
    }).join('');
    sel.value = I18N.getLang();
    sel.addEventListener('change', function () {
      I18N.setLang(sel.value);
    });
  }

  /* =======================================================
     7. 视图：首页（访客模式为主）
     ======================================================= */
  let homeMode = 'visitor';
  function viewHome() {
    homeMode = 'visitor';
    $('#app').classList.remove('child-page');
    const app = $('#app');
    app.innerHTML = kidMode ? kidHomeHTML() : visitorHomeHTML();
    bindHome();
    if (window.Voice) window.Voice.scan(app);
  }
  function homeCard(icon, title, desc, href) {
    return `<a href="${href}" class="card hover:shadow-lg block">
      <div class="text-3xl mb-2" aria-hidden="true">${icon}</div>
      <h3 class="font-semibold text-lg mb-1">${title}</h3>
      <p class="text-muted text-sm">${desc}</p></a>`;
  }

  /* 机构风格页面标题（带短分隔线） */
  function pageTitle(title, desc) {
    return `<div class="mb-6">
      <h1 class="text-2xl md:text-3xl font-bold text-ink mb-2">${title}</h1>
      <div class="hero-title-line"></div>
      <p class="text-muted leading-relaxed">${desc}</p>
    </div>`;
  }

  /* ---------- 双模式：访客视图 ---------- */
  function modeSwitchHTML() {
    return `<div class="flex justify-center mb-6">
      <div class="inline-flex border border-line rounded-lg overflow-hidden" role="group" aria-label="界面模式切换">
        <button data-mode="visitor" class="mode-btn ${homeMode === 'visitor' ? 'active' : ''}">🙂 ${t('访客模式')}</button>
        <button data-mode="child" class="mode-btn ${homeMode === 'child' ? 'active' : ''}">🧸 ${t('儿童模式')}</button>
      </div></div>`;
  }
  function visitorHomeHTML() {
    return `
      <section class="fade-in">

        <div class="hero-section">
          <div class="hero-text space-y-1">
            <p class="text-xs text-clay font-medium tracking-[0.2em] uppercase">${t('暖星互助 · 自闭症儿童公益帮扶平台')}</p>
            <h2 class="hero-serif mt-3">${t('看见')}<em>${t('孩子')}</em>${t('的星光，')}<br/>${t('陪TA一起长大。')}</h2>
            <div class="accent-line"></div>
            <p class="text-ink/70 text-base leading-relaxed max-w-md">${t('暖星互助致力于为自闭症儿童家庭、特教老师与康复工作者，提供科学可信的知识、实用的支持与温暖的陪伴。')}</p>
            <div class="flex flex-wrap items-center gap-5 pt-3">
              <a href="#/science" class="btn btn-primary">${t('找到适合的支持')} →</a>
              <a href="#/create" class="btn btn-soft">🎨 ${t('AI 创作')} →</a>
              <a href="#/emergency" class="link-arrow">${t('遇到紧急情况')} →</a>
            </div>
          </div>
          <div class="hero-img">
            ${localImg('assets/images/warm-reading.png','妈妈和孩子在洒满阳光的书房里一起读书','hero-img')}
          </div>
        </div>

        <!-- 三个真实场景（编辑感故事卡） -->
        <div class="mt-6">
          <h3 class="text-base font-medium text-ink mb-1">${t('今天，读一个真实的故事')}</h3>
          <p class="text-sm text-muted mb-5">${t('每一次理解，都让改变更近一步。')}</p>
          <div class="grid sm:grid-cols-3 gap-0 border-t border-line">
            <a href="#/science" class="story-card">
              <span class="story-num">01</span>
              <p class="story-title">${t('从担心到理解')}</p>
              <p class="story-sub">${t('一个家庭的第一年')}</p>
              <span class="story-more">→</span>
            </a>
            <a href="#/orgs" class="story-card">
              <span class="story-num">02</span>
              <p class="story-title">${t('支持在身边')}</p>
              <p class="story-sub">${t('如何找到合适的干预')}</p>
              <span class="story-more">→</span>
            </a>
            <a href="#/community" class="story-card">
              <span class="story-num">03</span>
              <p class="story-title">${t('在学校被看见')}</p>
              <p class="story-sub">${t('老师如何与家庭同行')}</p>
              <span class="story-more">→</span>
            </a>
          </div>
        </div>

        <div class="card mt-10 bg-sand/40 border-line text-sm">
          <p class="font-medium text-ink mb-1">${t('温馨提示')}</p>
          <p class="text-muted">${t('内容仅供科普与互助参考，不能替代专业诊断。怀疑发育风险请尽早就诊儿童发育行为 / 精神科。')}</p>
        </div>
      </section>`;
  }

  /* ---------- 儿童模式：大按钮首页（字少图大、点哪都安全） ---------- */
  function kidHomeHTML() {
    return `
      <section class="fade-in kid-home">
        <div class="kid-welcome">
          <span class="kid-wave" aria-hidden="true">👋</span>
          <h2 class="kid-title">${t('小朋友，你好呀！')}</h2>
          <p class="kid-sub">${t('点一点下面的大按钮，开始玩吧～')}</p>
        </div>
        <div class="kid-grid">
          <a href="#/create" class="kid-card" aria-label="${t('我来画画')}">
            <span class="kid-emoji" aria-hidden="true">🎨</span>
            <span class="kid-label">${t('我来画画')}</span>
            <span class="kid-hint">${t('做游戏、画画、写故事')}</span>
          </a>
          <a href="#/ai-class" class="kid-card" aria-label="${t('AI 小课堂')}">
            <span class="kid-emoji" aria-hidden="true">🤖</span>
            <span class="kid-label">${t('AI 小课堂')}</span>
            <span class="kid-hint">${t('和 AI 做朋友，赚金币')}</span>
          </a>
          <a href="#/science" class="kid-card" aria-label="${t('小故事')}">
            <span class="kid-emoji" aria-hidden="true">📚</span>
            <span class="kid-label">${t('小故事')}</span>
            <span class="kid-hint">${t('读一读有趣的科普')}</span>
          </a>
          <a href="#/materials" class="kid-card" aria-label="${t('小游戏')}">
            <span class="kid-emoji" aria-hidden="true">🧩</span>
            <span class="kid-label">${t('小游戏')}</span>
            <span class="kid-hint">${t('和爸爸妈妈一起玩')}</span>
          </a>
        </div>
        <p class="kid-foot">${t('找不到啦？点右下角的「🏠 回家」就可以回来哦')}</p>
      </section>`;
  }

  /* ---------- 双模式：儿童专属视图 ---------- */
  // 浅黄云朵硬币图标
  function cloudCoinSVG() {
    return `<svg width="38" height="38" viewBox="0 0 48 48" aria-hidden="true">
      <path d="M14 31a9 9 0 0 1 1-17 11 11 0 0 1 21 2 8 8 0 0 1-2 15z" fill="#F7E9B0" stroke="#E6CF86" stroke-width="2"/>
      <text x="24" y="32" font-size="17" text-anchor="middle" fill="#B98E2A" font-family="sans-serif">¥</text>
    </svg>`;
  }
  function childClouds() {
    return `<div class="cloud-deco" aria-hidden="true">
      <svg class="cloud c1" viewBox="0 0 120 60"><ellipse cx="40" cy="38" rx="34" ry="20" fill="#EAF3F2"/><ellipse cx="78" cy="34" rx="30" ry="22" fill="#EAF3F2"/></svg>
      <svg class="cloud c2" viewBox="0 0 120 60"><ellipse cx="40" cy="38" rx="34" ry="20" fill="#EAF3F2"/><ellipse cx="78" cy="34" rx="30" ry="22" fill="#EAF3F2"/></svg>
    </div>`;
  }
  function childAnimals() {
    const bunny = `<svg width="92" height="92" viewBox="0 0 100 100"><ellipse cx="35" cy="28" rx="8" ry="20" fill="#E7EEDF"/><ellipse cx="65" cy="28" rx="8" ry="20" fill="#E7EEDF"/><circle cx="50" cy="60" r="28" fill="#E7EEDF"/><circle cx="42" cy="56" r="3" fill="#6F8463"/><circle cx="58" cy="56" r="3" fill="#6F8463"/><circle cx="50" cy="64" r="4" fill="#C98A7A"/></svg>`;
    const bear  = `<svg width="92" height="92" viewBox="0 0 100 100"><circle cx="26" cy="32" r="12" fill="#F6E7DE"/><circle cx="74" cy="32" r="12" fill="#F6E7DE"/><circle cx="50" cy="60" r="30" fill="#F6E7DE"/><circle cx="42" cy="56" r="3" fill="#8A8178"/><circle cx="58" cy="56" r="3" fill="#8A8178"/><ellipse cx="50" cy="66" rx="6" ry="4" fill="#C98A7A"/></svg>`;
    return `<div class="animals" aria-hidden="true">${bunny}${bear}</div>`;
  }

  function viewCreate() {
    const coins = getCoins();
    const app = $('#app');
    app.innerHTML = `
      <section class="fade-in child-wrap">
        ${childClouds()}
        <div class="child-top">
          <div class="flex items-center gap-2 text-sage-dark font-semibold text-xl">
            <span class="text-3xl">🎨</span> ${t('AI 创作')}
          </div>
          <div class="coin-badge" title="${t('我的金币')}">
            ${cloudCoinSVG()}
            <span id="coin-num">${coinLabel()}</span>
          </div>
        </div>

        <div class="child-center">
          ${childAnimals()}
          <p class="child-welcome">🌟 ${t('用 AI 做游戏、画画、写故事，发布到广场和大家分享')}</p>
        </div>

        <div class="child-photos" aria-hidden="true">
          ${localImg('assets/images/photo-05.png','森林小屋的治愈插画')}
          ${localImg('assets/images/photo-06.png','森林里的小白熊')}
          ${localImg('assets/images/airplane-play.png','妈妈和孩子一起放飞小飞机')}
        </div>

        <div class="guide-card">
          <div class="guide-head">
            <span class="guide-emoji" aria-hidden="true">📘</span>
            <div>
              <h3 class="guide-title">${t('如何用 AI 做游戏（创作指导）')}</h3>
              <p class="guide-sub">${t('照着做，你也能做出好玩的小游戏，再发布到广场和大家分享～')}</p>
            </div>
          </div>
          <ol class="guide-steps">
            <li>${t('打开 AI（豆包 / WorkBuddy），新建一个任务')}</li>
            <li>${t('说出你的想法')}：<b>${t('我想做一个___小游戏，细节是___，请生成 HTML 小游戏')}</b></li>
            <li>${t('把 AI 给的提示词放进 AI 编程模式，让它帮你生成游戏')}</li>
            <li>${t('自己试玩一下，把「想改进的地方」告诉 AI，它会自动帮你调整')}</li>
          </ol>
          <div class="guide-actions">
            <a href="assets/guides/如何用AI做游戏.pdf" target="_blank" rel="noopener" class="btn btn-soft btn-sm">${t('查看完整手册（PDF）')}</a>
            <span class="guide-tip">💡 ${t('小贴士：给小朋友玩的游戏，用柔和颜色、大按钮、少文字、点一下有反应，会更舒服哦')}</span>
          </div>
        </div>

        <div class="guide-card ai-class-entry">
          <div class="guide-head">
            <span class="guide-emoji" aria-hidden="true">🤖</span>
            <div>
              <h3 class="guide-title">${t('AI 小课堂')}</h3>
              <p class="guide-sub">${t('和 AI 做朋友：从「让 AI 画一幅画」到「自己写出提示词」，每过一关都能赚金币！')}</p>
            </div>
          </div>
          <div class="guide-actions">
            <a href="#/ai-class" class="btn btn-primary btn-sm">${t('进入 AI 小课堂')}</a>
          </div>
        </div>

        <button id="btn-draw" class="draw-fab">${t('发布我的作品')}</button>

        <div class="works-section">
          <h2 class="works-title">🌈 ${t('作品广场')}</h2>
          <p class="text-muted text-xs mb-3 leading-relaxed">${t('下面都是小朋友自己创作的作品～ 这里是大家共创的小天地。带「🎮 我做的小游戏」的作品，点「▶ 玩一玩」就能玩小朋友做的游戏 💛')}</p>
          <div class="works-grid" id="works-grid">
            <p class="text-muted text-sm">${t('加载中…')}</p>
          </div>
        </div>

      </section>`;
    $('#app').classList.add('child-page');
    if (window.Voice) window.Voice.scan(app);
    bindCreate();
    loadWorks();   // 异步从服务端拉取作品广场
  }

  function bindCreate() {
    const btn = $('#btn-draw');
    if (btn) btn.addEventListener('click', openCreateModal);
    const coinEl = $('#coin-num');
    if (coinEl) coinEl.textContent = coinLabel();
  }

  /* =======================================================
     7.5 视图：关于孤独症儿童（公益科普介绍）
     ======================================================= */
  function aboutSection(emoji, title, body) {
    return `<div class="card about-card">
      <div class="about-card-head"><span class="about-emoji" aria-hidden="true">${emoji}</span><h3 class="about-card-title">${title}</h3></div>
      <div class="about-card-body text-muted leading-relaxed">${body}</div>
    </div>`;
  }
  function viewAbout() {
    location.hash = '#/science';
  }

  /* =======================================================
     7.6 视图：AI 小课堂（儿童模式）
     ------------------------------------------------------
     三个关卡：
       基础  —— 让 AI 生成一幅画（AI 由孩子外部自选）
       入门  —— 不用打字，拼词组合简单提示词
       进阶  —— 学会完整写提示词，理解画面控制逻辑
     每完成一个关卡，领取对应金币（幂等，只领一次）。
     ======================================================= */
  // 注意：数组在模块加载时求值一次，此处存原始中文 key，渲染时再 t() 才能随语言切换
  const AI_LEVELS = [
    { key: 'basic',    emoji: '🎨', name: '基础', coins: 15,
      desc: '选一个你喜欢的 AI（豆包 / WorkBuddy 等），让它帮你画一幅画，比如「帮我画一只在彩虹上跳舞的小猫」。画好后，在这里点「完成关卡」就能领金币 🪙。' },
    { key: 'intro',    emoji: '🧩', name: '入门', coins: 20,
      desc: '不用自己打字！把下面的词语拼一拼，组合成一句话，这就是告诉 AI 画什么的「提示词」。拼好后复制，去 AI 里生成，再回来点「完成关卡」。' },
    { key: 'advanced', emoji: '🚀', name: '进阶', coins: 25,
      desc: '试着自己完整地写一段提示词，学会控制 AI 画出你想要的画面。写好后点「完成关卡」领取金币 🪙。' },
  ];

  // 入门：拼词组合的词语库（按组合顺序：主体 → 动作 → 场景 → 风格 → 颜色）
  const AI_INTRO_GROUPS = [
    { key: 'subj',  label: '画什么（主体）', words: ['一只小猫', '一朵向日葵', '一个机器人', '一只小恐龙', '一个宇航员', '一辆小火车'] },
    { key: 'act',   label: '在做什么（动作）', words: ['在跳舞', '在睡觉', '在看书', '在唱歌', '在堆沙堡', '在画画'] },
    { key: 'scene', label: '在哪里（场景）', words: ['在彩虹上', '在森林里', '在太空', '在海底', '在糖果城堡', '在月亮上'] },
    { key: 'style', label: '什么样子（风格）', words: ['卡通风格', '水彩风格', '像素风', '蜡笔风格', '黏土风格'] },
    { key: 'color', label: '什么颜色', words: ['红色的', '蓝色的', '彩虹色的', '温柔的粉色', '暖暖的黄色'] },
  ];
  let aiIntroSel = {}; // 当前选中的词，按组键存数组（保持点击顺序）

  function aiAssemblePrompt() {
    return AI_INTRO_GROUPS
      .map(g => (aiIntroSel[g.key] || []).join(' '))
      .filter(Boolean)
      .join(' ');
  }

  function aiIntroBuilderHTML() {
    aiIntroSel = {};
    return `
      <div class="ai-intro-builder">
        ${AI_INTRO_GROUPS.map(g => `
          <div class="ai-group" data-group="${g.key}">
            <p class="ai-group-label">${t(g.label)}</p>
            <div class="ai-chips">
              ${g.words.map(w => `<button type="button" class="word-chip" data-word="${esc(w)}">${esc(t(w))}</button>`).join('')}
            </div>
          </div>`).join('')}
        <div class="ai-prompt-box">
          <p class="ai-group-label">${t('我的提示词 ✨')}</p>
          <div id="intro-prompt" class="ai-prompt-text text-muted">${t('点上面的词语，把它们拼成一句话吧～')}</div>
          <div class="ai-prompt-actions">
            <button type="button" class="btn btn-soft btn-sm" id="intro-copy">${t('📋 复制提示词')}</button>
            <button type="button" class="btn btn-ghost btn-sm" id="intro-clear">${t('↺ 清空重来')}</button>
          </div>
        </div>
      </div>`;
  }

  function aiAdvancedHTML() {
    return `
      <div class="ai-advanced">
        <label class="block text-sm mb-1">${t('我的完整提示词 ✍️')}</label>
        <textarea id="adv-prompt" class="field" rows="4"
          placeholder="${t('例如：一只戴帽子的小狐狸，坐在星空下的蘑菇屋里看书，水彩风格，温柔的蓝色调，细节丰富')}"></textarea>
        <div class="ai-tips">
          <p class="font-semibold mb-1">${t('写好提示词的小秘密 🔑')}</p>
          <ul class="text-muted text-sm leading-relaxed">
            <li>${t('说清楚【画什么】（主体）')}</li>
            <li>${t('加上【在哪里、做什么】（场景 / 动作）')}</li>
            <li>${t('选好【风格和颜色】')}</li>
            <li>${t('补充【细节】：表情、光线、构图')}</li>
            <li>${t('想要更清楚，加【画质词】：高清、细节丰富')}</li>
          </ul>
        </div>
      </div>`;
  }

  // 把用户选择的图片文件读成 data URL（用于上传作品封面）
  function readFileAsDataURL(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = () => reject(r.error || new Error('读取图片失败'));
      r.readAsDataURL(file);
    });
  }

  function aiBasicHTML() {
    return `
      <div class="ai-basic">
        <label class="block text-sm mb-1">${t('我想说说这幅画（选填）')}</label>
        <input id="basic-note" class="field mb-2" placeholder="${t('比如：我画了一只彩虹上的小猫')}" />
        <label class="block text-sm mb-1">${t('上传作品图片（选填，可分享到作品广场）')}</label>
        <input id="basic-file" type="file" accept="image/*" class="field mb-2" />
        <label class="flex items-center gap-2 text-sm mt-1">
          <input type="checkbox" id="basic-share" /> ${t('📤 同时把这幅画分享到作品广场')}
        </label>
      </div>`;
  }

  function aiLevelCard(lvl, done) {
    let body = '';
    if (lvl.key === 'intro') body = aiIntroBuilderHTML();
    else if (lvl.key === 'advanced') body = aiAdvancedHTML();
    else body = aiBasicHTML();

    const doneInfo = done ? done : null;
    const btn = doneInfo
      ? `<button class="btn btn-soft w-full" disabled>${t('✅ 已完成 · 领取过 +')}${lvl.coins}${t(' 金币')}</button>`
      : `<button class="btn btn-primary w-full ai-complete" data-level="${lvl.key}">${t('完成「')}${t(lvl.name)}${t('」关卡，领取')} ${lvl.coins} ${t('金币')} 🪙</button>`;

    return `
      <div class="card ai-level">
        <div class="ai-level-head">
          <span class="ai-level-emoji" aria-hidden="true">${lvl.emoji}</span>
          <div>
            <h3 class="ai-level-title">${t(lvl.name)}${t('关卡')}</h3>
            <span class="ai-level-reward">${t('完成得')} ${lvl.coins} ${t('金币')} 🪙</span>
          </div>
        </div>
        <p class="ai-level-desc text-muted">${t(lvl.desc)}</p>
        ${body}
        <div class="mt-3">${btn}</div>
        ${doneInfo && doneInfo.content ? `<p class="text-xs text-muted mt-2">你提交的内容：${esc(doneInfo.content)}</p>` : ''}
      </div>`;
  }

  async function viewAIClass() {
    const app = $('#app');
    const u = currentUser();
    if (!u) {
      app.innerHTML = `<div class="card text-center"><p class="mb-3">${t('请先登录后再进入 AI 小课堂。')}</p><a href="#/auth" class="btn btn-primary">${t('去登录')}</a></div>`;
      return;
    }

    const { ok, data } = await window.DB.getAIClassProgress();
    const progress = ok ? (data.progress || []) : [];
    const doneMap = {};
    progress.forEach(p => { doneMap[p.level] = p; });

    app.innerHTML = `
      <section class="fade-in">
        <div class="flex items-center justify-between flex-wrap gap-3 mb-4">
          <h1 class="text-2xl font-bold">🤖 ${t('AI 小课堂')}</h1>
          <div class="coin-badge" title="我的金币">
            ${cloudCoinSVG()}
            <span id="ai-coin-num">${coinLabel()}</span>
          </div>
        </div>
        <p class="text-muted mb-5">${t('AI 由你在外面自己选（豆包 / WorkBuddy 等都可以）。在这里，我们陪你一步步学会「告诉 AI 画什么」，每过一关都能领金币 🪙。')}</p>
        <div class="ai-levels-grid">
          ${AI_LEVELS.map(l => aiLevelCard(l, doneMap[l.key])).join('')}
        </div>
        <div class="mt-6">
          <a href="#/home" class="btn btn-ghost">← 返回儿童小天地</a>
        </div>
      </section>`;

    bindAIClass(progress);
  }

  async function completeLevel(key) {
    const lvl = AI_LEVELS.find(l => l.key === key);
    if (!lvl) return;
    let content = '';
    if (key === 'intro') {
      content = aiAssemblePrompt();
      if (!content.trim()) { toast(t('先点上面的词语拼一句话吧～')); return; }
    } else if (key === 'advanced') {
      content = ($('#adv-prompt') || {}).value || '';
      if (!content.trim()) { toast(t('先写一段提示词吧～')); return; }
    } else {
      content = ($('#basic-note') || {}).value || '';
      const fileInput = $('#basic-file');
      const file = fileInput && fileInput.files && fileInput.files[0];
      const share = ($('#basic-share') || {}).checked;
      if (share && file) {
        let cover = '';
        try { cover = await readFileAsDataURL(file); } catch (e) { cover = ''; }
        const { ok: wk, data: wd } = await window.DB.createWork({
          name: content.trim() || '我的 AI 画作', type: 'art', intro: content.trim(), cover,
        });
        if (wk && wd.user) setCurrent(wd.user);
        toast(t('已分享到作品广场 🎉'));
      }
    }

    const { ok, data } = await window.DB.completeAIClass(key, content, lvl.coins);
    if (!ok) { toast(data.msg || t('操作失败')); return; }
    if (data.result && data.result.already) { toast(t('这个关卡已经完成过啦 🎉')); return; }
    if (data.user) setCurrent(data.user);
    const cn = $('#ai-coin-num'); if (cn) cn.textContent = coinLabel();
    toast('🎉 ' + t('完成「') + t(lvl.name) + t('」关卡，领取') + lvl.coins + t(' 金币'));

    // 把该关卡按钮切成已完成状态
    const card = $(`.ai-complete[data-level="${key}"]`);
    if (card) {
      card.outerHTML = `<button class="btn btn-soft w-full" disabled>${t('已完成 · 领取过 +')}${lvl.coins} ${t('金币')}</button>`;
    }
  }

  function bindAIClass() {
    // 入门：词语拼接
    $$('.word-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        const g = chip.closest('.ai-group').dataset.group;
        const w = chip.dataset.word;
        aiIntroSel[g] = aiIntroSel[g] || [];
        const i = aiIntroSel[g].indexOf(w);
        if (i >= 0) { aiIntroSel[g].splice(i, 1); chip.classList.remove('selected'); }
        else { aiIntroSel[g].push(w); chip.classList.add('selected'); }
        const box = $('#intro-prompt');
        const p = aiAssemblePrompt();
        box.textContent = p || '点上面的词语，把它们拼成一句话吧～';
        box.classList.toggle('text-muted', !p);
      });
    });
    const copyBtn = $('#intro-copy');
    if (copyBtn) copyBtn.addEventListener('click', () => {
      const p = aiAssemblePrompt();
      if (!p) { toast(t('先拼一句话再复制哦')); return; }
      const full = '请用 AI 画：' + p;
      if (navigator.clipboard) navigator.clipboard.writeText(full).then(() => toast(t('已复制提示词 📋')), () => toast(t('复制失败，请手动选择')));
      else toast(t('请手动复制：') + full);
    });
    const clearBtn = $('#intro-clear');
    if (clearBtn) clearBtn.addEventListener('click', () => {
      aiIntroSel = {};
      $$('.word-chip').forEach(c => c.classList.remove('selected'));
      const box = $('#intro-prompt');
      box.textContent = '点上面的词语，把它们拼成一句话吧～';
      box.classList.add('text-muted');
    });

    // 完成关卡
    $$('.ai-complete').forEach(b => b.addEventListener('click', () => completeLevel(b.dataset.level)));
  }

  // 从服务端拉取作品并渲染到 #works-grid
  async function loadWorks() {
    const el = $('#works-grid'); if (!el) return;
    const { ok, data } = await window.DB.listWorks();
    if (!ok) { el.innerHTML = '<p class="text-muted text-sm">作品加载失败，请稍后再试。</p>'; return; }
    const works = data.works || [];
    if (!works.length) { el.innerHTML = '<p class="text-muted text-sm">还没有作品，点「发布我的作品」分享你做的小游戏或画吧～</p>'; return; }
    const me = currentUser();
    el.innerHTML = works.map(d => `
      <figure class="work-card">
        <img src="${d.cover ? esc(d.cover) : defaultCoverSVG()}" alt="${esc(d.name)}" loading="lazy" />
        <figcaption>
          <span class="work-name">${esc(d.name)}</span>
          <span class="work-tag ${d.type || 'art'}">${d.type === 'game' ? '🎮 我做的小游戏' : d.type === 'story' ? '📖 我的小故事' : '🎨 我的画'}</span>
          ${d.intro ? `<span class="work-intro">${esc(d.intro)}</span><button class="intro-toggle" type="button" hidden>${t('展开')}</button>` : ''}
          ${d.type === 'game' ? `<button class="play-btn" data-play="${d.id}">${t('玩一玩')}</button>` : ''}
          ${me && me.id === d.user_id ? `<button class="iterate-btn" data-iterate="${d.id}">${t('迭代')}</button>` : ''}
          <span class="work-author">👧 ${esc(d.author || '小朋友')} 创作</span>
        </figcaption>
      </figure>`).join('');
    $$('#works-grid [data-play]').forEach(b => b.addEventListener('click', () => openPlayModal(b.dataset.play)));
    $$('#works-grid [data-iterate]').forEach(b => b.addEventListener('click', () => openIterateModal(b.dataset.iterate)));
    // 介绍过长时显示「展开/收起」按钮，折叠态所有卡片高度一致
    function bindIntroToggle() {
      $$('#works-grid .work-intro').forEach(span => {
        const btn = span.nextElementSibling;
        if (!btn || !btn.classList.contains('intro-toggle')) return;
        if (span.scrollHeight > span.clientHeight + 1) {
          btn.hidden = false;
        } else {
          btn.hidden = true;
          span.classList.remove('expanded');
          btn.textContent = t('展开');
        }
        if (btn.dataset.bound) return;
        btn.dataset.bound = '1';
        btn.addEventListener('click', () => {
          const expanded = span.classList.toggle('expanded');
          btn.textContent = expanded ? t('收起') : t('展开');
        });
      });
    }
    bindIntroToggle();
    // 字体延迟加载后重新检测一次，避免漏显「展开」
    setTimeout(bindIntroToggle, 600);
  }

  function bindHome() {
    // 访客模式为唯一主模式，无需模式切换
  }

  /* ---------- 儿童创作发布弹窗（上传到服务端） ---------- */
  function openCreateModal() {
    if (!requireLogin()) return;
    const body = `<div class="modal-box">
      <div class="flex justify-between items-center mb-3">
        <h3 class="text-xl font-semibold">${t('发布我的作品')}</h3>
        <button class="modal-close" data-close aria-label="关闭">✕</button>
      </div>
      <p class="text-muted text-xs mb-3">${t('这是你（小朋友）自己创作的作品，发布后会存到服务器，大家都能在「作品广场」看到并来玩 💛')}</p>
      <label class="block text-sm mb-1">${t('作品类型')}</label>
      <div class="flex flex-wrap gap-2 mb-3">
        <label class="create-type"><input type="radio" name="ctype" value="game" checked /> ${t('🎮 我做的小游戏')}</label>
        <label class="create-type"><input type="radio" name="ctype" value="art" /> ${t('🎨 我的画')}</label>
        <label class="create-type"><input type="radio" name="ctype" value="story" /> ${t('📖 我的小故事')}</label>
      </div>
      <label class="block text-sm mb-1">${t('作品名称')}</label>
      <div class="voice-field">
        <input id="draw-name" class="field mb-3" placeholder="${t('例如：我和云朵做朋友')}" />
        <button type="button" class="voice-mic-btn" data-voice-for="draw-name" title="${t('点一下说话，自动变成文字（中文）')}" aria-label="${t('语音输入')}">🎤</button>
      </div>
      <label class="block text-sm mb-1">${t('一句话介绍（玩法 / 想法）')}</label>
      <div class="voice-field">
        <textarea id="draw-intro" class="field mb-3" rows="2" placeholder="${t('例如：点一点云朵就会笑，和我一起玩吧')}"></textarea>
        <button type="button" class="voice-mic-btn" data-voice-for="draw-intro" title="${t('点一下说话，自动变成文字（中文）')}" aria-label="${t('语音输入')}">🎤 ${t('说话')}</button>
      </div>
      <div id="upload-zone"></div>
      <div id="draw-preview" class="mb-3"></div>
      <p class="text-xs text-sage-dark mb-3">${t('📘 不知道怎么做？查看')} <a href="assets/guides/如何用AI做游戏.pdf" target="_blank" rel="noopener" class="underline">${t('《如何用 AI 做游戏》手册')}</a>${t('，做出更棒的作品～')}</p>
      <button class="btn btn-primary w-full" id="draw-submit">${t('发布到作品广场（+10 金币）')}</button>
    </div>`;
    showModal(body);
    let coverUrl = '';
    let gameHtml = '';
    const zone = $('#upload-zone');
    function renderUpload() {
      const ctype = (document.querySelector('input[name="ctype"]:checked') || {}).value || 'game';
      if (ctype === 'game') {
        zone.innerHTML = `
          <label class="block text-sm mb-1">${t('上传游戏文件（.html，里面是你做的小游戏）')}</label>
          <input id="draw-html" type="file" accept=".html,.htm,text/html" class="field mb-3" />
          <label class="block text-sm mb-1">${t('封面图片（可选，不上传就用默认封面）')}</label>
          <input id="draw-file" type="file" accept="image/*" class="field mb-3" />`;
        $('#draw-html').addEventListener('change', e => {
          const f = e.target.files[0]; if (!f) return;
          const r = new FileReader();
          r.onload = () => { gameHtml = r.result; $('#draw-preview').innerHTML = `<div class="text-sm text-sage-dark">${t('✅ 已选择游戏文件：')}${esc(f.name)}（${f.size} ${t('字节')}）</div>`; };
          r.readAsText(f);
        });
        $('#draw-file').addEventListener('change', e => {
          const f = e.target.files[0]; if (!f) return;
          const r = new FileReader();
          r.onload = () => { coverUrl = r.result; $('#draw-preview').innerHTML = `<img src="${coverUrl}" class="rounded-2xl w-40 border border-line" alt="预览" />`; };
          r.readAsDataURL(f);
        });
      } else {
        zone.innerHTML = `
          <label class="block text-sm mb-1">${t('封面图片')}</label>
          <input id="draw-file" type="file" accept="image/*" class="field mb-3" />`;
        $('#draw-file').addEventListener('change', e => {
          const f = e.target.files[0]; if (!f) return;
          const r = new FileReader();
          r.onload = () => { coverUrl = r.result; $('#draw-preview').innerHTML = `<img src="${coverUrl}" class="rounded-2xl w-40 border border-line" alt="预览" />`; };
          r.readAsDataURL(f);
        });
      }
    }
    renderUpload();
    $$('input[name="ctype"]').forEach(r => r.addEventListener('change', renderUpload));
    $('#draw-submit').addEventListener('click', async () => {
      const name = $('#draw-name').value.trim() || '我的作品';
      const type = (document.querySelector('input[name="ctype"]:checked') || {}).value || 'art';
      const intro = $('#draw-intro').value.trim();
      if (type === 'game') {
        if (!gameHtml) { toast(t('请先上传一个 .html 游戏文件')); return; }
        if (!coverUrl) coverUrl = defaultCoverSVG();
      } else {
        if (!coverUrl) { toast(t('请先选择一张封面图片')); return; }
      }
      $('#draw-submit').disabled = true;
      $('#draw-submit').textContent = t('发布中…');
      const { ok, data } = await window.DB.createWork({ name, type, intro, cover: coverUrl, html: type === 'game' ? gameHtml : '' });
      if (!ok) { toast(data.msg || t('发布失败')); $('#draw-submit').disabled = false; $('#draw-submit').textContent = t('发布到作品广场（+10 金币）'); return; }
      if (data.user) setCurrent(data.user);          // 更新金币
      const cn = $('#coin-num'); if (cn) cn.textContent = coinLabel();
      closeModal();
      loadWorks();
      toast(t('发布成功！获得 10 金币 🪙'));
    });
  }

  /* ---------- 作品迭代弹窗 ---------- */
  async function openIterateModal(workId) {
    if (!requireLogin()) return;
    // 先拉取原作品信息
    toast(t('正在加载作品信息…'));
    const { ok: got, data: gotData } = await window.DB.getWork(workId);
    if (!got || !gotData.work) { toast(t('作品加载失败')); return; }
    const orig = gotData.work;
    const body = `<div class="modal-box">
      <div class="flex justify-between items-center mb-3">
        <h3 class="text-xl font-semibold">🔄 ${t('作品迭代')}</h3>
        <button class="modal-close" data-close aria-label="关闭">✕</button>
      </div>
      <p class="text-muted text-xs mb-3">${t('用新的内容替换旧版本。迭代提交后会进入审核，审核通过后广场上显示新版本。')}</p>
      <div class="card bg-sand/50 mb-3 text-sm">
        <p class="font-medium mb-1">📋 ${t('原作品')}</p>
        <p class="text-muted">${t('名称')}：${esc(orig.name)} · ${t('类型')}：${orig.type === 'game' ? '🎮 ' + t('小游戏') : orig.type === 'story' ? '📖 ' + t('小故事') : '🎨 ' + t('画')}</p>
        ${orig.intro ? `<p class="text-muted">${t('介绍')}：${esc(orig.intro)}</p>` : ''}
      </div>
      <label class="block text-sm mb-1">${t('新作品名称')}</label>
      <div class="voice-field">
        <input id="it-name" class="field mb-3" value="${esc(orig.name)}" />
        <button type="button" class="voice-mic-btn" data-voice-for="it-name" title="${t('语音输入')}" aria-label="${t('语音输入')}">🎤</button>
      </div>
      <label class="block text-sm mb-1">${t('新的一句话介绍')}</label>
      <div class="voice-field">
        <textarea id="it-intro" class="field mb-3" rows="2">${esc(orig.intro || '')}</textarea>
        <button type="button" class="voice-mic-btn" data-voice-for="it-intro" title="${t('语音输入')}" aria-label="${t('语音输入')}">🎤</button>
      </div>
      <div id="it-upload-zone"></div>
      <div id="it-preview" class="mb-3"></div>
      <p class="text-xs text-sage-dark mb-3">${t('上传新的封面/游戏文件来替换旧版本，不上传则保留原图。')}</p>
      <button class="btn btn-primary w-full" id="it-submit">${t('提交迭代（等待审核）')}</button>
    </div>`;
    showModal(body);
    let newCover = '';
    let newHtml = '';
    const origType = orig.type || 'art';
    const zone = $('#it-upload-zone');
    function renderItUpload() {
      if (origType === 'game') {
        zone.innerHTML = `
          <label class="block text-sm mb-1">${t('上传新游戏文件（.html，不上传则保留旧游戏）')}</label>
          <input id="it-html" type="file" accept=".html,.htm,text/html" class="field mb-3" />
          <label class="block text-sm mb-1">${t('上传新封面图片（可选）')}</label>
          <input id="it-file" type="file" accept="image/*" class="field mb-3" />`;
        const htmlInput = $('#it-html');
        if (htmlInput) htmlInput.addEventListener('change', e => {
          const f = e.target.files[0]; if (!f) return;
          const r = new FileReader();
          r.onload = () => { newHtml = r.result; $('#it-preview').innerHTML = `<div class="text-sm text-sage-dark">✅ ${t('已选新游戏')}：${esc(f.name)}</div>`; };
          r.readAsText(f);
        });
        const fileInput = $('#it-file');
        if (fileInput) fileInput.addEventListener('change', e => {
          const f = e.target.files[0]; if (!f) return;
          const r = new FileReader();
          r.onload = () => { newCover = r.result; $('#it-preview').innerHTML = `<img src="${newCover}" class="rounded-2xl w-40 border border-line" alt="预览" />`; };
          r.readAsDataURL(f);
        });
      } else {
        zone.innerHTML = `
          <label class="block text-sm mb-1">${t('上传新封面图片')}</label>
          <input id="it-file" type="file" accept="image/*" class="field mb-3" />`;
        const fileInput = $('#it-file');
        if (fileInput) fileInput.addEventListener('change', e => {
          const f = e.target.files[0]; if (!f) return;
          const r = new FileReader();
          r.onload = () => { newCover = r.result; $('#it-preview').innerHTML = `<img src="${newCover}" class="rounded-2xl w-40 border border-line" alt="预览" />`; };
          r.readAsDataURL(f);
        });
      }
    }
    renderItUpload();
    if (window.Voice) window.Voice.scan(document.querySelector('.modal-box'));
    $('#it-submit').addEventListener('click', async () => {
      const name = $('#it-name').value.trim() || orig.name;
      const intro = $('#it-intro').value.trim();
      const cover = newCover || orig.cover || '';
      const html = origType === 'game' ? (newHtml || orig.html || '') : '';
      if (origType === 'game' && !html) { toast(t('游戏内容不能为空')); return; }
      if (origType !== 'game' && !cover) { toast(t('请上传一张封面图片')); return; }
      $('#it-submit').disabled = true;
      $('#it-submit').textContent = t('提交中…');
      const { ok, data } = await window.DB.iterateWork(workId, { name, type: origType, intro, cover, html });
      if (!ok) { toast(data.msg || t('提交失败')); $('#it-submit').disabled = false; $('#it-submit').textContent = t('提交迭代（等待审核）'); return; }
      closeModal();
      toast(t('迭代已提交！等待审核通过后会替换旧版本 🔄'));
    });
  }

  /* ---------- 播放儿童上传的 HTML 小游戏（从服务端取 html） ---------- */
  async function openPlayModal(id) {
    toast(t('正在打开游戏…'));
    const { ok, data } = await window.DB.getWork(id);
    if (!ok || !data.work || !data.work.html) { toast(t('这个游戏暂时打不开')); return; }
    const d = data.work;
    const body = `<div class="modal-box play-modal">
      <div class="flex justify-between items-center mb-3">
        <h3 class="text-lg font-semibold">🎮 ${esc(d.name)}</h3>
        <button class="modal-close" data-close aria-label="关闭">✕</button>
      </div>
      <div class="game-frame-wrap">
        <iframe class="game-frame" srcdoc="${escAttr(d.html)}" sandbox="allow-scripts allow-same-origin allow-popups" title="${escAttr(d.name)}"></iframe>
      </div>
      <p class="text-muted text-xs mt-2">这是小朋友自己做的游戏，慢慢玩，不着急 💛</p>
    </div>`;
    showModal(body);
  }

  function defaultCoverSVG() {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" fill="#EAF3F2"/><text x="50%" y="52%" font-size="90" text-anchor="middle" dominant-baseline="middle">🎮</text></svg>`;
    return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
  }

  function escAttr(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /* ---------- 通用弹窗 ---------- */
  function showModal(innerHTML) {
    closeModal();
    const ov = document.createElement('div');
    ov.className = 'modal-overlay'; ov.id = 'modal-overlay';
    ov.innerHTML = innerHTML;
    document.body.appendChild(ov);
    // 弹窗挂在 body 上，不在 #app 内，语音系统(MutationObserver 只盯 #app)扫不到；
    // 这里手动扫一遍弹窗内的 🎤 语音按钮并绑定，确保「创作广场」等弹窗里的语音输入可用。
    if (window.Voice && window.Voice.scan) window.Voice.scan(ov);
    ov.addEventListener('click', e => {
      if (e.target === ov || e.target.hasAttribute('data-close')) closeModal();
    });
  }
  function closeModal() { const m = $('#modal-overlay'); if (m) m.remove(); }

  /* =======================================================
     8. 视图：科普专区（分类 + 分页）
     ======================================================= */
  let sciState = { cat: 'age', page: 1, perPage: 2 };
  // 存原始中文，渲染时再 t()（数组在加载时求值一次，直接 t() 无法随语言切换）
  const SCI_TABS = [
    { key: 'age', label: '分龄症状' }, { key: 'intervention', label: '正规干预' },
    { key: 'policy', label: '康复补贴政策' }, { key: 'myth', label: '偏方避雷' },
  ];
  function viewScience() {
    const app = $('#app');
    app.innerHTML = `
      <section class="fade-in">
        ${pageTitle(t('自闭症科普专区'), t('认识"星星的孩子"——科学、温和的科普图文与分龄知识，仅供参考，不能替代专业诊断。'))}

        ${localImg('assets/images/puzzle-play.png','妈妈和孩子在温暖的小帐篷里一起玩拼图','banner-photo')}

        <!-- 认识孤独症 -->
        <div class="about-grid mb-8">
          ${aboutSection('🧩', t('什么是孤独症谱系障碍（ASD）'),
            t('孤独症，医学上称<b>孤独症谱系障碍（ASD）</b>，是一种与生俱来的神经发育差异，不是心理疾病，也不是教养不当造成的。') +
            t('"谱系"意味着每个人的表现差异很大：有人需要较多支持，有人可以独立生活与工作。他们常常在<b>社交沟通</b>和<b>重复刻板行为 / 狭窄兴趣</b>方面与大众不同，但同样有感受爱、快乐与恐惧的能力。'))}

          ${aboutSection('🌈', t('他们眼中的世界'),
            t('<b>感官：</b>声音、光线、触感、气味可能被放大或减弱，拥挤嘈杂的环境容易让他们不适。') +
            t('<br/><b>社交与沟通：</b>可能较少眼神接触、不太主动发起对话，或说话方式比较直接；也有不少人语言能力发展较晚。') +
            t('<br/><b>兴趣与行为：</b>常对特定事物（数字、路线、动画、转动的车轮）格外专注，喜欢固定流程和秩序，变化会让他们不安。'))}

          ${aboutSection('🔍', t('需要留意的早期信号'),
            t('若孩子出现以下多处表现，建议尽早就诊儿童发育行为科 / 精神科评估（越早干预效果越好）：') +
            t('<br/>· 很少或不会用眼神、手势与人对视、分享；') +
            t('<br/>· 1 岁后仍较少咿呀学语、叫名少有回应；') +
            t('<br/>· 不太会指物表达兴趣、较少"假装游戏"；') +
            t('<br/>· 语言倒退（原本会说的词突然不说了）；') +
            t('<br/>· 异常执着于固定路线、物品摆放或重复动作（如不停转圈、摆手）。'))}

          ${aboutSection('🤝', t('如何与孤独症儿童相处'),
            t('<b>对家长 / 老师：</b>用清晰简短的语言、配合图片与示范；尊重他们的节奏，提前预告变化；多肯定微小进步，少批评"不乖"。') +
            t('<br/><b>对同伴 / 大众：</b>不围观、不嘲笑；如果他们不愿拥抱或说话，那不是没礼貌，只是需要空间；一句耐心的"要不要一起玩"就很温暖。') +
            t('<br/><b>通用原则：</b>把"问题行为"看作"没被听懂的需求"——他们往往是在用行动表达不舒服或想要什么。'))}

          ${aboutSection('💡', t('常见误解'),
            t('✘ "不说话 = 不聪明"——很多孤独症孩子智力正常，只是表达通路不同，不少人能用打字、图片沟通。') +
            t('<br/>✘ "长大就好了"——科学干预能显著改善能力与生活质量，但ASD是长期特质，需要理解与支持而非"治愈"。') +
            t('<br/>✘ "都是手机 / 疫苗造成的"——现有医学共识：ASD 与遗传和神经发育相关，与疫苗、带养方式无因果关系。'))}

          ${aboutSection('🏡', t('家庭可以怎么做'),
            t('① <b>早发现早干预</b>：抓住黄金干预期（学龄前尤其关键）；') +
            t('② <b>选正规机构</b>：认准有资质的康复 / 特教机构，警惕"包治""打针吃药去根"的偏方；') +
            t('③ <b>照顾好自己</b>：家长也要休息与求助，你稳住了，孩子才更有依靠；') +
            t('④ <b>链接互助</b>：在<a href="#/community" class="link">家长互助社区</a>里，你会遇见很多同路人。'))}
        </div>

        <!-- 分龄科普图文 -->
        <h2 class="text-lg font-semibold mt-8 mb-3">📚 ${t('分龄科普图文')}</h2>
        <div class="flex flex-wrap gap-2 mb-5" id="sci-tabs">
          ${SCI_TABS.map(tab => `<button class="btn btn-ghost" data-cat="${tab.key}">${t(tab.label)}</button>`).join('')}
        </div>
        <div id="sci-list" class="space-y-4"></div>
        <div id="sci-pager" class="flex items-center justify-center gap-2 mt-6"></div>

        <!-- 公益行动 -->
        <div class="card mt-8 bg-sage-soft/50 border-sage text-sm">
          <p class="font-semibold mb-1">💗 ${t('用行动支持他们')}</p>
          <p class="text-muted mb-3">${t('了解只是第一步。你也可以前往腾讯公益，支持孤独症儿童相关的公益项目——捐款或转发，都能为"星星的孩子"点亮一盏灯。')}</p>
          <a href="${CHARITY_URL}" target="_blank" rel="noopener" class="btn btn-peach">${t('去做慈善')}</a>
        </div>

        <div class="flex flex-wrap gap-3 mt-6">
          <a href="#/materials" class="btn btn-soft">${t('下载干预素材')}</a>
          <a href="#/community" class="btn btn-soft">${t('进家长社区')}</a>
          <a href="assets/docs/autism-help-guide.pdf" target="_blank" rel="noopener" class="btn btn-soft" download="暖星互助网站-孤独症儿童帮助说明.pdf">下载本站说明（PDF）</a>
          <a href="assets/docs/autism-help-guide.docx" target="_blank" rel="noopener" class="btn btn-ghost" download="暖星互助网站-孤独症儿童帮助说明.docx">Word 原版</a>
          <a href="#/home" class="btn btn-ghost">← ${t('返回首页')}</a>
        </div>
      </section>`;
    $$('#sci-tabs button').forEach(b => b.addEventListener('click', () => {
      sciState.cat = b.dataset.cat; sciState.page = 1; renderSciList();
    }));
    renderSciList();
  }
  function renderSciList() {
    const list = SCIENCE_DATA[sciState.cat] || [];
    const total = Math.ceil(list.length / sciState.perPage);
    if (sciState.page > total) sciState.page = total;
    const start = (sciState.page - 1) * sciState.perPage;
    const slice = list.slice(start, start + sciState.perPage);
    $('#sci-list').innerHTML = slice.map((a, i) => `
      <article class="card" data-read="${esc(t(a.title) + '。' + t(a.body))}">
        <div class="flex items-start justify-between gap-3">
          <h3 class="text-lg font-semibold">${esc(t(a.title))}</h3>
          <button class="btn btn-soft text-sm shrink-0" onclick="window.__speak('${esc(t(a.title) + '。' + t(a.body))}')">${t('🔊 朗读')}</button>
        </div>
        <p class="text-sage-dark font-medium mt-1">${esc(t(a.summary))}</p>
        <p class="text-muted mt-2">${esc(t(a.body))}</p>
      </article>`).join('');
    let pager = '';
    pager += `<button class="page-btn" ${sciState.page <= 1 ? 'disabled' : ''} data-pg="${sciState.page - 1}">${t('上一页')}</button>`;
    for (let i = 1; i <= total; i++) pager += `<button class="page-btn ${i === sciState.page ? 'active' : ''}" data-pg="${i}">${i}</button>`;
    pager += `<button class="page-btn" ${sciState.page >= total ? 'disabled' : ''} data-pg="${sciState.page + 1}">${t('下一页')}</button>`;
    $('#sci-pager').innerHTML = pager;
    $$('#sci-pager .page-btn').forEach(b => b.addEventListener('click', () => {
      const pg = +b.dataset.pg; if (pg >= 1 && pg <= total) { sciState.page = pg; renderSciList(); }
    }));
  }

  /* =======================================================
     9. 视图：素材库（情绪卡 / 认知卡 / 小游戏 + 下载）
     ======================================================= */
  function viewMaterials() {
    const app = $('#app');
    app.innerHTML = `
      <section class="fade-in">
        ${pageTitle(t('居家干预素材库'), t('卡片由本页即时生成，可一键下载为图片，方便打印使用。'))}

        <h2 class="text-lg font-semibold mt-4 mb-3">😊 ${t('情绪识别卡片')}</h2>
        <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4" id="emotion-grid"></div>

        <h2 class="text-lg font-semibold mt-8 mb-3">🔤 ${t('认知训练图卡')}</h2>
        <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4" id="cognitive-grid"></div>

        <h2 class="text-lg font-semibold mt-8 mb-3">🎲 ${t('居家小游戏（图文步骤）')}</h2>
        <div class="grid sm:grid-cols-2 gap-4" id="game-grid"></div>
      </section>`;

    $('#emotion-grid').innerHTML = MATERIALS.emotion.map(it => {
      const svg = buildEmotionCardSVG(it);
      return `<div class="card">
        <div class="svg-card">${svg}</div>
        <div class="flex items-center justify-between mt-3">
          <span class="font-semibold">${esc(t(it.name))}</span>
          <button class="btn btn-soft text-sm" onclick="window.__downloadCard('${it.id}','emotion')">${t('⬇ 下载')}</button>
        </div></div>`;
    }).join('');

    $('#cognitive-grid').innerHTML = MATERIALS.cognitive.map(it => {
      const svg = buildCognitiveCardSVG(it);
      return `<div class="card">
        <div class="svg-card">${svg}</div>
        <div class="flex items-center justify-between mt-3">
          <span class="font-semibold">${esc(t(it.name))}</span>
          <button class="btn btn-soft text-sm" onclick="window.__downloadCard('${it.id}','cognitive')">${t('⬇ 下载')}</button>
        </div></div>`;
    }).join('');

    $('#game-grid').innerHTML = MATERIALS.game.map((g, i) => `
      <div class="card" data-read="${esc(t(g.title) + '。' + t(g.desc))}">
        ${localImg(g.image, g.title, 'mat-thumb')}
        <div class="flex items-start justify-between gap-2 mt-2">
          <h3 class="font-semibold">${esc(t(g.title))}</h3>
          <button class="btn btn-soft text-sm shrink-0" onclick="window.__speak('${esc(t(g.title) + '。' + t(g.desc))}')">🔊</button>
        </div>
        <p class="text-muted text-sm mt-1 mb-2">${esc(t(g.desc))}</p>
        <ol class="list-decimal list-inside text-sm space-y-1 text-ink">${g.steps.map(s => `<li>${esc(t(s))}</li>`).join('')}</ol>
      </div>`).join('');
  }

  /* =======================================================
     10. 视图：家长互助社区（服务端数据）
     ======================================================= */
  function viewCommunity() {
    const app = $('#app');
    const u = currentUser();
    app.innerHTML = `
      <section class="fade-in">
        ${pageTitle(t('家长互助社区'), t('匿名发帖、互相支持。所有内容经服务端审核，营造安全的交流环境。'))}

        <div class="card mb-6">
          <h2 class="font-semibold mb-2">${u ? t('发布新帖（匿名）') : t('发布新帖（请先登录）')}</h2>
          <div class="voice-field">
            <input id="post-title" class="field mb-2" placeholder="${t('标题，例如：孩子不愿出门怎么办？')}" ${u ? '' : 'disabled'} />
            <button type="button" class="voice-mic-btn" data-voice-for="post-title" title="点一下说话，自动变成文字（中文）" aria-label="语音输入">🎤</button>
          </div>
          <select id="post-cat" class="field mb-2" ${u ? '' : 'disabled'}>
            <option value="提问">${t('提问')}</option><option value="分享">${t('经验分享')}</option><option value="求助">${t('求助')}</option><option value="资源">${t('资源推荐')}</option>
          </select>
          <div class="voice-field">
            <textarea id="post-content" class="field mb-2" rows="3" placeholder="${t('说点什么吧，互相温暖…')}" ${u ? '' : 'disabled'}></textarea>
            <button type="button" class="voice-mic-btn" data-voice-for="post-content" title="点一下说话，自动变成文字（中文）" aria-label="语音输入">🎤 说话</button>
          </div>
          <p class="text-xs text-sage-dark mt-1 mb-2">💡 ${t('不方便打字？点输入框右侧「🎤 说话」直接说，会自动变成文字。')}</p>
          <div class="flex items-center justify-between">
            <span class="text-xs text-muted">${t('发布后以「匿名家长」显示，内容需审核后公开。')}</span>
            <button id="post-submit" class="btn btn-primary" ${u ? '' : 'disabled'}>${t('发布')}</button>
          </div>
          <p id="post-msg" class="text-sm mt-2"></p>
        </div>

        <h2 class="font-semibold mb-3">${t('社区动态')}</h2>
        <div id="post-list" class="space-y-4"><p class="text-muted">${t('加载中…')}</p></div>
      </section>`;

    if (u) {
      $('#post-submit').addEventListener('click', async () => {
        const title = $('#post-title').value.trim();
        const content = $('#post-content').value.trim();
        const cat = $('#post-cat').value;
        const msg = $('#post-msg');
        if (!title || !content) { msg.textContent = t('请填写标题和内容'); msg.className = 'text-sm mt-2 text-peach'; return; }
        const { ok, data } = await window.DB.createPost({ title, content, category: cat });
        if (!ok) { msg.textContent = data.msg || t('发布失败'); msg.className = 'text-sm mt-2 text-peach'; return; }
        if (data.status === 'rejected') {
          msg.textContent = t('⚠️ 内容含不恰当用语，未通过审核，请修改后重试。'); msg.className = 'text-sm mt-2 text-peach';
        } else {
          msg.textContent = t('✅ 已提交，审核通过后将公开展示（可在个人中心查看状态）。'); msg.className = 'text-sm mt-2 text-sage-dark';
          $('#post-title').value = ''; $('#post-content').value = '';
        }
        loadPosts();
      });
    }
    loadPosts();
  }
  async function loadPosts() {
    const el = $('#post-list'); if (!el) return;
    const { ok, data } = await window.DB.listPosts();
    const posts = ok ? (data.posts || []) : [];
    if (!posts.length) { el.innerHTML = `<p class="text-muted">${t('暂无公开内容，成为第一个分享的人吧。')}</p>`; return; }
    el.innerHTML = posts.map(p => `
      <article class="card" data-read="${esc(p.title + '。' + p.content)}">
        <div class="flex items-center justify-between gap-2">
          <div>
            <span class="tag">${esc(p.category)}</span>
            <h3 class="font-semibold mt-1">${esc(p.title)}</h3>
          </div>
          <button class="btn btn-soft text-sm shrink-0" onclick="window.__speak('${esc(p.title + '。' + p.content)}')">🔊</button>
        </div>
        <p class="text-ink mt-2">${esc(p.content)}</p>
        <div class="flex items-center justify-between mt-3 text-sm text-muted">
          <span>🕊️ ${esc(p.nick)} · ${fmtTime(p.created_at || p.createdAt)}</span>
        </div>
        <div class="mt-3 pt-3 border-t border-line">
          <p class="text-sm font-medium mb-1">${t('评论（')}${p.comments ? p.comments.length : 0}${t('）')}</p>
          ${(p.comments || []).map(c => `<p class="text-sm text-muted">🕊️ ${esc(c.nick)}：${esc(c.text)} <span class="text-xs">${fmtTime(c.created_at || c.createdAt)}</span></p>`).join('')}
          <form class="comment-form mt-2 flex gap-2 items-center" data-id="${p.id}">
            <div class="voice-field flex-1">
              <input class="field w-full" placeholder="${t('匿名评论…')}" />
              <button type="button" class="voice-mic-btn" title="点一下说话，自动变成文字" aria-label="语音输入">🎤</button>
            </div>
            <button class="btn btn-ghost shrink-0" type="submit">${t('发送')}</button>
          </form>
        </div>
      </article>`).join('');

    $$('#post-list .comment-form').forEach(f => f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = f.dataset.id;
      const input = f.querySelector('input');
      const text = input.value.trim();
      if (!text) return;
      const { ok } = await window.DB.addComment(id, text);
      if (!ok) { toast(t('评论失败，请先登录')); return; }
      loadPosts();
    }));
  }

  /* =======================================================
     10b. 视图：夸夸墙（服务端数据 + 审核）
     ======================================================= */
  function viewPraise() {
    if (praiseTimer) { clearInterval(praiseTimer); praiseTimer = null; }
    const app = $('#app');
    const u = currentUser();
    app.innerHTML = `
      <section class="fade-in">
        ${pageTitle(t('夸夸墙'), t('为自闭症（孤独症）儿童写下一句真诚鼓励的话。所有内容经审核后展示，汇聚成一片温暖的星海。'))}

        <div class="card mb-6">
          <h2 class="font-semibold mb-2">${u ? t('送上一句夸夸') : t('送上一句夸夸（请先登录）')}</h2>
          <div class="voice-field">
            <textarea id="praise-content" class="field mb-2" rows="3" placeholder="${t('例如：你每一次努力开口，都像小星星亮了一下 ✨')}" ${u ? '' : 'disabled'}></textarea>
            <button type="button" class="voice-mic-btn" data-voice-for="praise-content" title="点一下说话，自动变成文字（中文）" aria-label="语音输入">🎤 说话</button>
          </div>
          <p class="text-xs text-sage-dark mt-1 mb-2">💡 ${t('点右边「🎤 说话」直接说，会自动变成文字。')}</p>
          <div class="flex items-center justify-between">
            <span class="text-xs text-muted">${t('以「')}${u ? esc(u.nick || u.username) : t('暖星小伙伴')}${t('」名义送出，内容需审核后公开。')}</span>
            <button id="praise-submit" class="btn btn-primary" ${u ? '' : 'disabled'}>${t('送出夸夸')}</button>
          </div>
          <p id="praise-msg" class="text-sm mt-2"></p>
        </div>

        <h2 class="font-semibold mb-3">${t('夸夸墙')}</h2>
        <div id="praise-wall" class="praise-wall"><p class="text-muted">${t('加载中…')}</p></div>
      </section>`;

    if (u) {
      $('#praise-submit').addEventListener('click', async () => {
        const content = $('#praise-content').value.trim();
        const msg = $('#praise-msg');
        if (!content) { msg.textContent = t('请先写点什么吧～'); msg.className = 'text-sm mt-2 text-peach'; return; }
        const { ok, data } = await window.DB.createPraise({ content });
        if (!ok) { msg.textContent = data.msg || t('送出失败'); msg.className = 'text-sm mt-2 text-peach'; return; }
        if (data.status === 'rejected') {
          msg.textContent = t('⚠️ 内容含不恰当用语，未通过审核，请修改后重试。'); msg.className = 'text-sm mt-2 text-peach';
        } else {
          msg.textContent = t('✅ 已送出，审核通过后将出现在夸夸墙上。'); msg.className = 'text-sm mt-2 text-sage-dark';
          $('#praise-content').value = '';
        }
      });
    }
    loadPraises(true);
    // 温柔的“一条接一条浮现”：周期性拉取新审核通过的夸夸，追加到墙上
    praiseTimer = setInterval(() => loadPraises(false), 20000);
  }
  async function loadPraises(initial) {
    const el = $('#praise-wall'); if (!el) return;
    const { ok, data } = await window.DB.listPraises();
    const praises = ok ? (data.praises || []) : [];
    if (initial && !praises.length) { el.innerHTML = '<p class="text-muted">' + t('还没有夸夸，成为第一个送出温暖的人吧。') + '</p>'; return; }
    if (initial) {
      el.innerHTML = praises.map((p, i) => praiseCard(p, i)).join('');
      return;
    }
    // 仅追加新出现的（按 id 去重），最新浮现于顶部
    const seen = new Set([...el.querySelectorAll('[data-pid]')].map(n => n.dataset.pid));
    praises.filter(p => !seen.has(p.id)).forEach((p, i) => {
      const wrap = document.createElement('div');
      wrap.innerHTML = praiseCard(p, i);
      el.prepend(wrap.firstElementChild);
    });
  }
  function praiseCard(p, i) {
    const tints = ['#EEF3E8', '#FBEDE6', '#EAF1F5', '#FBF7EC', '#F1ECF6'];
    const tint = tints[i % tints.length];
    return `<article class="praise-card fade-in" data-pid="${p.id}" style="background:${tint};animation-delay:${(i % 12) * 0.07}s" data-read="${esc(p.content)}">
      <p class="praise-text">${esc(p.content)}</p>
      <div class="flex items-center justify-between mt-2 text-xs text-muted">
        <span>💛 ${esc(p.nick || t('暖星小伙伴'))}</span>
        <span>${fmtTime(p.created_at || p.createdAt)}</span>
      </div>
    </article>`;
  }

  /* =======================================================
     11. 视图：康复机构黄页（城市筛选）
     ======================================================= */
  function viewOrgs() {
    const app = $('#app');
    const cities = ['全部', ...Array.from(new Set(ORGS.map(o => o.city)))];
    app.innerHTML = `
      <section class="fade-in">
        ${pageTitle(t('合规康复机构黄页'), t('按城市筛选，查看资质与家长真实评价（数据为演示）。'))}
        <div class="flex flex-wrap gap-2 mb-5" id="org-cities">
          ${cities.map(c => `<button class="btn btn-ghost" data-city="${c}">${c === '全部' ? t('全部') : esc(t(c))}</button>`).join('')}
        </div>
        <div id="org-list" class="grid sm:grid-cols-2 gap-4"></div>
      </section>`;
    let cur = '全部';
    const render = () => {
      const list = cur === '全部' ? ORGS : ORGS.filter(o => o.city === cur);
      $('#org-list').innerHTML = list.map((o, idx) => {
        const avg = o.reviews.length ? (o.reviews.reduce((s, r) => s + r.star, 0) / o.reviews.length).toFixed(1) : null;
        const yearsText = o.years ? ` · ${t('办学年限')} ${o.years} ${t('年')}` : '';
        return `<div class="card" data-read="${esc(o.name + '，位于' + o.city + '，资质：' + o.qual)}">
          ${localImg(o.image || `assets/images/photo-${String(((idx) % 7) + 7).padStart(2,'0')}.png`, o.name + ' 康复环境', 'org-photo')}
          <div class="flex items-start justify-between gap-2">
            <div>
              <h3 class="font-semibold">${esc(t(o.name))}</h3>
              <p class="text-sm text-muted">${t('📍')} ${esc(t(o.city))} · ${esc(t(o.type))}${yearsText}</p>
            </div>
            ${avg ? `<span class="tag">⭐ ${avg}</span>` : `<span class="tag text-muted">${t('暂无评分')}</span>`}
          </div>
          <p class="text-sm mt-2"><span class="font-medium">${t('资质：')}</span>${esc(t(o.qual))}</p>
          ${(o.links && o.links.length)
            ? `<div class="mt-3 flex flex-wrap gap-2">${o.links.map(l => `<a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer" class="btn btn-ghost btn-sm inline-flex items-center gap-1">${esc(t(l.label))}</a>`).join('')}</div>`
            : (o.webNote ? `<p class="text-xs text-muted mt-3">📭 ${esc(t(o.webNote))}</p>` : '')}
          ${o.reviews.length ? `
          <div class="mt-2 space-y-1">
            <p class="text-sm font-medium">${t('家长评价：')}</p>
            ${o.reviews.map(r => `<p class="text-sm text-muted">${'⭐'.repeat(r.star)} ${esc(t(r.text))} <span class="text-xs">— ${esc(t(r.user))}</span></p>`).join('')}
          </div>` : ''}
        </div>`;
      }).join('');
    };
    $$('#org-cities button').forEach(b => b.addEventListener('click', () => { cur = b.dataset.city; render(); }));
    render();
  }

  /* =======================================================
     12. 视图：应急求助
     ======================================================= */
  function viewEmergency() {
    const app = $('#app');
    app.innerHTML = `
      <section class="fade-in space-y-8">
        ${pageTitle(t('应急求助'), t('遇到紧急情况请优先拨打 110 / 120。以下为常见场景的应对与热线。'))}
        ${localImg('assets/images/sunset-hands.png','夕阳下家长与孩子牵手的温暖瞬间','banner-photo')}
        <div>
          <h2 class="text-lg font-semibold mb-3">${t('🧰 情绪失控 / 危机处理教程')}</h2>
          <div class="space-y-4">
            ${EMERGENCY.tutorials.map(tut => `
              <div class="card" data-read="${esc(t(tut.title))}">
                <h3 class="font-semibold mb-2">${esc(t(tut.title))}</h3>
                <ol class="list-decimal list-inside space-y-1 text-sm">${tut.steps.map(s => `<li>${esc(t(s))}</li>`).join('')}</ol>
              </div>`).join('')}
          </div>
        </div>

        <div>
          <h2 class="text-lg font-semibold mb-3">${t('☎️ 全国帮扶热线')}</h2>
          <div class="grid sm:grid-cols-2 gap-3">
            ${EMERGENCY.hotlines.map(h => `
              <div class="card flex items-center justify-between gap-3">
                <div>
                  <p class="font-semibold">${esc(t(h.name))}</p>
                  <p class="text-sm text-muted">${esc(t(h.note))}</p>
                </div>
                <a href="tel:${h.tel.replace(/[^0-9]/g,'')}" class="btn btn-primary shrink-0">${esc(h.tel)}</a>
              </div>`).join('')}
          </div>
          <p class="text-xs text-muted mt-2">* ${t('热线号码可能调整，请以官方最新公布为准；心理援助全国统一热线为 12356。')}</p>
        </div>

        <div>
          <h2 class="text-lg font-semibold mb-3">${t('🧭 儿童防走失指南')}</h2>
          <div class="card bg-sky-soft/40 border-sky">
            <ul class="list-disc list-inside space-y-1 text-sm">${EMERGENCY.lostGuide.map(g => `<li>${esc(t(g))}</li>`).join('')}</ul>
          </div>
        </div>
      </section>`;
  }

  /* =======================================================
     13. 视图：登录 / 注册（服务端）
     ======================================================= */
  function viewAuth() {
    const app = $('#app');
    app.innerHTML = `
      <section class="fade-in max-w-md mx-auto">
        <div class="card">
          <div class="flex gap-2 mb-4" id="auth-tabs">
            <button class="btn btn-soft flex-1" data-tab="login">${t('登录')}</button>
            <button class="btn btn-ghost flex-1" data-tab="reg">${t('注册')}</button>
          </div>
          <form id="auth-form">
            <label class="block text-sm mb-1">${t('用户名')}</label>
            <input id="auth-user" class="field mb-3" required />
            <div id="nick-wrap" class="hidden">
              <label class="block text-sm mb-1">${t('昵称（可选）')}</label>
              <input id="auth-nick" class="field mb-3" placeholder="${t('留空将自动生成匿名昵称')}" />
            </div>
            <label class="block text-sm mb-1">${t('密码')}</label>
            <input id="auth-pass" type="password" class="field mb-3" required />
            <button class="btn btn-primary w-full" type="submit">${t('登录')}</button>
          </form>
          <p id="auth-msg" class="text-sm mt-3"></p>
        </div>
      </section>`;
    let mode = 'login';
    const tabs = $$('#auth-tabs button');
    tabs.forEach(b => b.addEventListener('click', () => {
      mode = b.dataset.tab;
      tabs[0].className = 'btn flex-1 ' + (mode === 'login' ? 'btn-soft' : 'btn-ghost');
      tabs[1].className = 'btn flex-1 ' + (mode === 'reg' ? 'btn-soft' : 'btn-ghost');
      $('#nick-wrap').classList.toggle('hidden', mode !== 'reg');
      $('#auth-form button').textContent = mode === 'login' ? t('登录') : t('注册');
    }));
    $('#auth-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const user = $('#auth-user').value.trim();
      const pass = $('#auth-pass').value;
      const msg = $('#auth-msg');
      if (!user || !pass) { msg.textContent = t('请输入用户名和密码'); msg.className = 'text-sm mt-3 text-peach'; return; }
      let r;
      if (mode === 'login') r = await doLogin(user, pass);
      else {
        if (user.length < 2) { msg.textContent = t('用户名至少 2 位'); msg.className = 'text-sm mt-3 text-peach'; return; }
        if (pass.length < 6) { msg.textContent = t('密码至少 6 位'); msg.className = 'text-sm mt-3 text-peach'; return; }
        r = await doRegister(user, pass, $('#auth-nick').value.trim());
      }
      if (r.ok) { msg.textContent = t('成功，正在跳转…'); afterLogin(); setTimeout(() => location.hash = '#/profile', 400); }
      else { msg.textContent = r.msg; msg.className = 'text-sm mt-3 text-peach'; }
    });
  }

  /* =======================================================
     14. 视图：个人中心（虚拟人物 + 服装商店 + 我的衣橱 + 我的帖子）
     ======================================================= */
  // 部位中文名
  const CAT_NAMES = { bg: '背景', hat: '帽子', top: '上衣', bottom: '下装', shoes: '鞋子', acc: '配饰' };
  const CAT_ORDER = ['bg', 'hat', 'top', 'bottom', 'shoes', 'acc'];
  // 换装状态（视图级缓存，避免每次操作整页重绘）
  let charData = { catalog: [], owned: [], equipped: {} };
  let charTab = 'posts';

  // 把“已穿上”的服装叠加到基础小人上，返回完整 <svg>
  function characterSVG(eq, catalog, cls) {
    cls = cls || 'char-svg';
    const ov = (cat) => {
      const id = eq && eq[cat];
      if (!id) return '';
      const it = (catalog || []).find(c => c.id === id);
      return it ? it.svg : '';
    };
    return `<svg viewBox="0 0 300 420" class="${cls}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="我的虚拟伙伴">
      ${ov('bg')}
      <!-- 腿（底层） -->
      <rect x="116" y="262" width="30" height="100" rx="14" fill="#B7A98C"/>
      <rect x="154" y="262" width="30" height="100" rx="14" fill="#B7A98C"/>
      <!-- 脚 -->
      <ellipse cx="131" cy="372" rx="24" ry="13" fill="#9A8C72"/>
      <ellipse cx="169" cy="372" rx="24" ry="13" fill="#9A8C72"/>
      ${ov('shoes')}
      ${ov('bottom')}
      <!-- 身体 -->
      <path d="M104 158 Q150 148 196 158 L202 268 Q150 284 98 268 Z" fill="#CDE0E8"/>
      <!-- 手臂 -->
      <rect x="78" y="162" width="26" height="98" rx="13" fill="#F7DAC4"/>
      <rect x="196" y="162" width="26" height="98" rx="13" fill="#F7DAC4"/>
      <circle cx="91" cy="262" r="14" fill="#F7DAC4"/>
      <circle cx="209" cy="262" r="14" fill="#F7DAC4"/>
      ${ov('top')}
      <!-- 脖子 -->
      <rect x="138" y="138" width="24" height="24" fill="#F7DAC4"/>
      <!-- 头 -->
      <circle cx="150" cy="92" r="54" fill="#F7DAC4"/>
      <!-- 头发（上移更多） -->
      <path d="M96 56 Q150 0 204 56 Q150 32 96 56 Z" fill="#7A5C43"/>
      <!-- 五官 -->
      <circle cx="132" cy="90" r="7.5" fill="#4A4541"/>
      <circle cx="168" cy="90" r="7.5" fill="#4A4541"/>
      <circle cx="134.5" cy="87.5" r="2.4" fill="#fff"/>
      <circle cx="170.5" cy="87.5" r="2.4" fill="#fff"/>
      <circle cx="120" cy="104" r="7" fill="#F2B5A8" opacity="0.6"/>
      <circle cx="180" cy="104" r="7" fill="#F2B5A8" opacity="0.6"/>
      <path d="M132 116 Q150 132 168 116" stroke="#C98A7A" stroke-width="5" fill="none" stroke-linecap="round"/>
      ${ov('hat')}
      ${ov('acc')}
    </svg>`;
  }

  async function viewProfile() {
    const app = $('#app');
    const u = currentUser();
    if (!u) {
      app.innerHTML = `<div class="card text-center"><p class="mb-3">${t('请先登录后查看个人中心。')}</p><a href="#/auth" class="btn btn-primary">${t('去登录')}</a></div>`;
      return;
    }
    app.innerHTML = `
      <section class="fade-in">
        <h1 class="text-2xl font-bold mb-1">👤 ${t('个人中心')}</h1>
        <div class="card mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p class="font-semibold text-lg">${esc(u.nick)}</p>
            <p class="text-sm text-muted">账号：${esc(u.username)} · 角色：${t(u.role === 'official' ? '官方' : '家长')} · 金币：<span id="char-coins">${coinLabel()}</span> 🪙</p>
          </div>
          <button class="btn btn-ghost" onclick="window.__logout()">${t('退出登录')}</button>
        </div>

        <div class="card mb-4 char-stage" id="char-stage"><p class="text-muted">${t('加载中…')}</p></div>

        <div class="char-tabs">
          <button class="char-tab" data-tab="posts">${t('我发布的帖子')}</button>
          <button class="char-tab" data-tab="shop">🛍️ ${t('服装商店')}</button>
          <button class="char-tab" data-tab="wardrobe">👗 ${t('我的衣橱')}</button>
        </div>
        <div id="profile-panel"></div>

        <div class="card mt-6 bg-sage-soft/50">
          <p class="font-semibold mb-1">♿ ${t('无障碍设置')}</p>
          <p class="text-sm text-muted">${t('可随时使用页面顶部工具条切换字号、开启朗读、关闭动画。')}</p>
          <button class="btn btn-soft btn-sm mt-3" id="tour-replay">📖 ${t('重看新手引导')}</button>
        </div>
      </section>`;

    const replay = $('#tour-replay');
    if (replay) replay.addEventListener('click', () => {
      clearTour();
      setTour(currentUser() ? 'kid' : 'login', 0);
      renderTour();
    });

    $$('.char-tab').forEach(b => b.addEventListener('click', () => setCharTab(b.dataset.tab)));
    $$('.char-tab').forEach(b => b.classList.toggle('active', b.dataset.tab === charTab));
    await loadChar();
  }

  async function loadChar() {
    const u = currentUser();
    const [shopR, ownR] = await Promise.all([window.DB.listShopItems(), window.DB.myItemIds()]);
    charData.catalog = shopR.ok ? (shopR.data.items || []) : [];
    charData.owned = ownR.ok ? (ownR.data.ids || []) : [];
    charData.equipped = (u.equipped && typeof u.equipped === 'object') ? u.equipped : {};
    renderChar();
    renderCharPanel();
  }

  function renderChar() {
    const stage = $('#char-stage');
    if (!stage) return;
    const u = currentUser();
    stage.innerHTML = characterSVG(charData.equipped, charData.catalog, 'char-svg') +
      `<div class="char-name">🌟 ${esc(u.nick || u.username)} ${t('的虚拟伙伴')}</div>`;
    const c = $('#char-coins');
    if (c) c.textContent = coinLabel();
  }

  function setCharTab(t) {
    charTab = t;
    $$('.char-tab').forEach(b => b.classList.toggle('active', b.dataset.tab === t));
    renderCharPanel();
  }

  function renderCharPanel() {
    const p = $('#profile-panel');
    if (!p) return;
    if (charTab === 'posts') renderProfilePosts(p);
    else if (charTab === 'shop') renderShop(p);
    else renderWardrobe(p);
  }

  function renderProfilePosts(p) {
    p.innerHTML = `<h2 class="text-lg font-semibold mb-3">${t('我发布的帖子')}</h2>
      <div id="myposts" class="space-y-3"><p class="text-muted">${t('加载中…')}</p></div>`;
    window.DB.myPosts().then(({ ok, data }) => {
      const el = $('#myposts');
      if (!el) return;
      const posts = ok ? (data.posts || []) : [];
      const statusText = { approved: t('已公开'), pending: t('审核中'), rejected: t('未通过') };
      el.innerHTML = posts.length ? posts.map(pt => `
        <div class="card">
          <div class="flex items-center justify-between">
            <h3 class="font-semibold">${esc(pt.title)}</h3>
            <span class="tag">${statusText[pt.status] || pt.status}</span>
          </div>
          <p class="text-sm text-muted mt-1">${esc(pt.content)}</p>
        </div>`).join('') : `<p class="text-muted">${t('还没有发布内容，去社区分享吧。')}</p>`;
    });
  }

  function renderShop(p) {
    const catName = (c) => t(CAT_NAMES[c] || c);
    if (!charData.catalog.length) {
      p.innerHTML = `
        <h2 class="text-lg font-semibold mb-1">🛍️ ${t('服装商店')}</h2>
        <div class="card bg-sage-soft/50">
          <p class="text-sm">${t('服装数据还没准备好，所以商店暂时是空的。')}</p>
          <p class="text-sm text-muted mt-2">${t('请在 Supabase 后台 → SQL Editor 粘贴运行 supabase-character.sql（建表 + 15 件示例服装，可重复运行，不会报错），然后刷新本页即可看到服装并能用金币购买。')}</p>
        </div>`;
      return;
    }
    p.innerHTML = `
      <h2 class="text-lg font-semibold mb-1">🛍️ ${t('服装商店')}</h2>
      <p class="text-sm text-muted mb-3">${t('用金币为伙伴购买服装，穿上后会在个人中心展示。发布作品可 +10 金币 🪙。')}</p>
      <div class="shop-grid">${
        charData.catalog.map(it => {
          const owned = charData.owned.includes(it.id);
          const equipped = charData.equipped[it.category] === it.id;
          let btn;
          if (equipped) btn = `<button class="btn btn-peach" data-act="unequip" data-cat="${it.category}">${t('脱下')}</button>`;
          else if (owned) btn = `<button class="btn btn-primary" data-act="equip" data-id="${it.id}" data-cat="${it.category}">${t('穿上')}</button>`;
          else {
            const enough = isOfficial() || getCoins() >= it.price;
            btn = `<button class="btn btn-primary" data-act="buy" data-id="${it.id}" data-price="${it.price}" ${enough ? '' : 'disabled'}>🪙 ${it.price} ${t('购买')}</button>`;
          }
          return `<div class="shop-card">
            <div class="item-preview">${characterSVG({ [it.category]: it.id }, charData.catalog, 'mini-svg')}</div>
            <div class="item-name">${esc(it.name)}</div>
            <div class="item-cat">${catName(it.category)}</div>
            ${btn}
          </div>`;
        }).join('')
      }</div>`;
    bindShopActions(p);
  }

  function bindShopActions(p) {
    $$('#profile-panel [data-act]').forEach(b => b.addEventListener('click', () => {
      const act = b.dataset.act, id = b.dataset.id, cat = b.dataset.cat, price = +b.dataset.price;
      b.disabled = true;
      if (act === 'buy') {
        window.DB.buyItem(id).then(({ ok, data }) => {
          if (!ok) { toast((data && data.msg) || t('购买失败')); b.disabled = false; return; }
          setCurrent(data.user);
          if (!charData.owned.includes(id)) charData.owned.push(id);
          toast(t('购买成功！去衣橱穿上吧 🎉'));
          renderChar(); renderCharPanel();
        });
      } else if (act === 'equip') {
        window.DB.setEquipped(cat, id).then(({ ok, data }) => {
          if (!ok) { toast(t('操作失败')); b.disabled = false; return; }
          setCurrent(data.user); charData.equipped[cat] = id;
          renderChar(); renderCharPanel();
        });
      } else if (act === 'unequip') {
        window.DB.setEquipped(cat, null).then(({ ok, data }) => {
          if (!ok) { toast(t('操作失败')); b.disabled = false; return; }
          setCurrent(data.user); delete charData.equipped[cat];
          renderChar(); renderCharPanel();
        });
      }
    }));
  }

  function renderWardrobe(p) {
    const byCat = {};
    charData.owned.forEach(id => {
      const it = charData.catalog.find(c => c.id === id);
      if (it) (byCat[it.category] = byCat[it.category] || []).push(it);
    });
    let html = `<h2 class="text-lg font-semibold mb-3">👗 ${t('我的衣橱')}</h2>`;
    if (!charData.owned.length) {
      html += `<p class="text-muted">${t('还没有服装，去「服装商店」逛逛吧～')}</p>`;
    } else {
      CAT_ORDER.forEach(cat => {
        const items = byCat[cat];
        if (!items || !items.length) return;
        html += `<div class="wardrobe-group"><h4>${t(CAT_NAMES[cat])}</h4><div class="wardrobe-items">` + items.map(it => {
          const eq = charData.equipped[cat] === it.id;
          return `<div class="shop-card">
            <div class="item-preview">${characterSVG({ [cat]: it.id }, charData.catalog, 'mini-svg')}</div>
            <div class="item-name">${esc(it.name)}</div>
            ${eq
              ? `<button class="btn btn-peach" data-w="unequip" data-cat="${cat}">${t('脱下')}</button>`
              : `<button class="btn btn-primary" data-w="equip" data-id="${it.id}" data-cat="${cat}">${t('穿上')}</button>`}
          </div>`;
        }).join('') + `</div></div>`;
      });
    }
    p.innerHTML = html;
    $$('#profile-panel [data-w]').forEach(b => b.addEventListener('click', () => {
      const cat = b.dataset.cat, id = b.dataset.id, act = b.dataset.w;
      b.disabled = true;
      const done = (res) => {
        if (!res.ok) { toast(t('操作失败')); b.disabled = false; return; }
        setCurrent(res.data.user);
        if (act === 'equip') charData.equipped[cat] = id; else delete charData.equipped[cat];
        renderChar(); renderCharPanel();
      };
      window.DB.setEquipped(cat, act === 'equip' ? id : null).then(done);
    }));
  }

  /* =======================================================
     15. 视图：简易管理后台（内容审核，服务端）
     ======================================================= */
  async function viewAdmin() {
    const app = $('#app');
    const u = currentUser();
    if (!u || !MODERATOR_ROLES.has(u.role)) {
      app.innerHTML = `<div class="card text-center"><p class="mb-3">${t('管理后台仅限官方审核员访问。')}</p><a href="#/auth" class="btn btn-primary">${t('去登录（官方/909625）')}</a></div>`; return;
    }
    const showWorks = u.role === 'official';
    app.innerHTML = `
      <section class="fade-in">
        <h1 class="text-2xl font-bold mb-1">🛡️ ${t('简易管理后台')}</h1>
        <p class="text-muted mb-4">${t(showWorks ? '内置内容审核：对待审核帖子进行通过 / 驳回；管理作品（可删除）。' : '内置内容审核：对待审核帖子进行通过 / 驳回。')}</p>
        <h2 class="text-lg font-semibold mb-3">${t('待审核帖子')}</h2>
        <div id="admin-pending" class="space-y-3"><p class="text-muted">${t('加载中…')}</p></div>
        <h2 class="text-lg font-semibold mt-6 mb-3">${t('全部帖子状态')}</h2>
        <div id="admin-all" class="space-y-2"></div>
        <h2 class="text-lg font-semibold mt-6 mb-3">${t('待审核夸夸')}</h2>
        <div id="admin-praises" class="space-y-3"><p class="text-muted">${t('加载中…')}</p></div>
        ${showWorks ? `
        <h2 class="text-lg font-semibold mt-6 mb-3">🔄 ${t('待审核作品')}</h2>
        <div id="admin-works-pending" class="space-y-3"><p class="text-muted">${t('加载中…')}</p></div>
        <h2 class="text-lg font-semibold mt-6 mb-3">🎨 ${t('管理作品（可删除）')}</h2>
        <div id="admin-works" class="space-y-2"><p class="text-muted">${t('加载中…')}</p></div>` : ''}
      </section>`;
    loadAdmin();
  }
  async function loadAdmin() {
    const elP = $('#admin-pending'), elA = $('#admin-all');
    if (!elP) return;
    const { ok, data } = await window.DB.adminPosts();
    const posts = ok ? (data.posts || []) : [];
    const pending = posts.filter(p => p.status === 'pending');
    elP.innerHTML = pending.length ? pending.map(p => `
      <div class="card">
        <div class="flex items-start justify-between gap-2">
          <div>
            <span class="tag">${esc(p.category)}</span>
            <h3 class="font-semibold mt-1">${esc(p.title)}</h3>
            <p class="text-sm text-muted">${esc(p.content)}</p>
            <p class="text-xs text-muted mt-1">🕊️ ${esc(p.nick)} · ${fmtTime(p.created_at || p.createdAt)}</p>
          </div>
          <div class="flex flex-col gap-2 shrink-0">
            <button class="btn btn-primary text-sm" data-act="approve" data-id="${p.id}">${t('通过')}</button>
            <button class="btn btn-peach text-sm" data-act="reject" data-id="${p.id}">${t('驳回')}</button>
          </div>
        </div>
      </div>`).join('') : `<p class="text-muted">${t('暂无待审核内容。')}</p>`;

    elA.innerHTML = posts.map(p => {
      const map = { approved: [t('已公开'), 'text-sage-dark'], pending: [t('审核中'), 'text-peach'], rejected: [t('已驳回'), 'text-peach'] };
      const [label, cls] = map[p.status] || ['', 'text-muted'];
      return `<div class="flex items-center justify-between text-sm border-b border-line py-1">
        <span class="truncate pr-2">${esc(p.title)}</span>
        <span class="${cls} font-medium">${label}</span></div>`;
    }).join('');

    $$('#admin-pending [data-act]').forEach(b => b.addEventListener('click', async () => {
      const id = b.dataset.id, act = b.dataset.act;
      const { ok } = await window.DB.moderatePost(id, act);
      if (!ok) { toast(t('操作失败')); return; }
      loadAdmin();
    }));

    // 待审核夸夸（审核员可通过 / 驳回）
    const elPr = $('#admin-praises');
    if (elPr) {
      const rp = await window.DB.adminPraises();
      const praises = rp.ok ? (rp.data.praises || []) : [];
      const pendingP = praises.filter(p => p.status === 'pending');
      elPr.innerHTML = pendingP.length ? pendingP.map(p => `
        <div class="card">
          <p class="text-ink">${esc(p.content)}</p>
          <p class="text-xs text-muted mt-1">💛 ${esc(p.nick)} · ${fmtTime(p.created_at || p.createdAt)}</p>
          <div class="flex gap-2 mt-2">
            <button class="btn btn-primary text-sm" data-pact="approve" data-pid="${p.id}">${t('通过')}</button>
            <button class="btn btn-peach text-sm" data-pact="reject" data-pid="${p.id}">${t('驳回')}</button>
          </div>
        </div>`).join('') : `<p class="text-muted">${t('暂无待审核夸夸。')}</p>`;
      $$('#admin-praises [data-pact]').forEach(b => b.addEventListener('click', async () => {
        const id = b.dataset.pid, act = b.dataset.pact;
        const { ok } = await window.DB.moderatePraise(id, act);
        if (!ok) { toast(t('操作失败')); return; }
        loadAdmin();
      }));
    }

    // 管理作品（仅管理员可见 / 可删除）
    const u = currentUser();
    if (u && u.role === 'official') {
      const elW = $('#admin-works');
      if (elW) {
        const r = await window.DB.adminWorks();
        const works = r.ok ? (r.data.works || []) : [];
        elW.innerHTML = works.length ? works.map(w => {
          const typeLabel = w.type === 'game' ? t('游戏') : t('画作');
          const stMap = { approved: [t('已通过'), 'text-sage-dark'], pending: [t('审核中'), 'text-peach'], rejected: [t('已驳回'), 'text-peach'] };
          const [stLabel, stCls] = stMap[w.status] || ['', 'text-muted'];
          return `<div class="flex items-center justify-between text-sm border-b border-line py-2">
            <div class="min-w-0">
              <span class="tag">${typeLabel}</span>
              <span class="ml-1 font-medium truncate">${esc(w.name)}</span>
              <span class="text-xs text-muted ml-2">${t('作者')}：${esc(w.author || t('未知'))} · ${fmtTime(w.created_at || w.createdAt)}</span>
              <span class="text-xs ${stCls} ml-2 font-medium">${stLabel}</span>
            </div>
            <button class="btn btn-peach text-sm shrink-0" data-del="${w.id}">${t('删除')}</button>
          </div>`;
        }).join('') : `<p class="text-muted">${t('暂无作品。')}</p>`;

        $$('#admin-works [data-del]').forEach(b => b.addEventListener('click', async () => {
          const id = b.dataset.del;
          if (!confirm(t('确定删除该作品？此操作不可恢复。'))) return;
          const { ok } = await window.DB.deleteWork(id);
          if (!ok) { toast(t('删除失败')); return; }
          loadAdmin();
        }));
      }

      // 待审核作品（含迭代）
      const elWP = $('#admin-works-pending');
      if (elWP) {
        const r = await window.DB.adminWorks();
        const works = r.ok ? (r.data.works || []) : [];
        const pending = works.filter(w => w.status === 'pending');
        elWP.innerHTML = pending.length ? pending.map(w => {
          const typeLabel = w.type === 'game' ? '🎮 小游戏' : w.type === 'story' ? '📖 小故事' : '🎨 画';
          const isIter = !!w.iterates_id;
          return `<div class="card">
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0">
                ${w.cover ? `<img src="${esc(w.cover)}" alt="" style="width:80px;height:80px;object-fit:cover;border-radius:.5rem;display:inline-block;vertical-align:middle;margin-right:.5rem;" />` : ''}
                <span class="tag">${typeLabel}</span>
                ${isIter ? `<span class="tag" style="background:#F6E7DE;color:#C97D5E;">🔄 ${t('迭代')}</span>` : ''}
                <h3 class="font-semibold mt-1">${esc(w.name)}</h3>
                ${w.intro ? `<p class="text-sm text-muted">${esc(w.intro)}</p>` : ''}
                <p class="text-xs text-muted mt-1">${t('作者')}：${esc(w.author || t('未知'))} · ${fmtTime(w.created_at || w.createdAt)}</p>
              </div>
              <div class="flex flex-col gap-2 shrink-0">
                <button class="btn btn-primary text-sm" data-wact="approve" data-wid="${w.id}">${t('通过')}</button>
                <button class="btn btn-peach text-sm" data-wact="reject" data-wid="${w.id}">${t('驳回')}</button>
              </div>
            </div>
          </div>`;
        }).join('') : `<p class="text-muted">${t('暂无待审核作品。')}</p>`;

        $$('#admin-works-pending [data-wact]').forEach(b => b.addEventListener('click', async () => {
          const id = b.dataset.wid, act = b.dataset.wact;
          const fn = act === 'approve' ? window.DB.approveWork : window.DB.rejectWork;
          const { ok } = await fn(id);
          if (!ok) { toast(t('操作失败')); return; }
          toast(act === 'approve' ? t('已通过，作品已更新') : t('已驳回'));
          loadAdmin();
        }));
      }
    }
  }

  /* =======================================================
     16. 全局提示 + 暴露给内联 onclick 的辅助函数
     ======================================================= */
  function toast(msg) {
    const prev = document.querySelector('.app-toast');
    if (prev) prev.remove();
    const el = document.createElement('div');
    el.className = 'app-toast fixed top-20 left-1/2 -translate-x-1/2 bg-ink text-cream text-sm px-4 py-2 rounded-full shadow-lg z-50';
    el.textContent = msg; document.body.appendChild(el);
    setTimeout(() => { if (el.parentNode) el.remove(); }, 2200);
  }
  window.__speak = (t) => speak(t);
  window.__downloadCard = (id, kind) => {
    if (kind === 'emotion') {
      const it = MATERIALS.emotion.find(x => x.id === id);
      if (it) downloadSVG('情绪卡-' + it.name + '.svg', buildEmotionCardSVG(it));
    } else {
      const it = MATERIALS.cognitive.find(x => x.id === id);
      if (it) downloadSVG('认知卡-' + it.name + '.svg', buildCognitiveCardSVG(it));
    }
    toast(t('已开始下载图片'));
  };
  window.__logout = () => logout();

  /* =======================================================
     17. 启动
     ======================================================= */
  async function init() {
    const fy = document.getElementById('foot-year');
    if (fy) fy.textContent = String(new Date().getFullYear());
    applyA11y();
    bindA11y();
    bindReadDelegation();
    const menuBtn = $('#menu-btn'), mobileMenu = $('#mobile-menu');
    menuBtn.addEventListener('click', () => {
      const open = mobileMenu.classList.toggle('hidden') === false;
      menuBtn.setAttribute('aria-expanded', String(open));
    });
    $$('#mobile-menu a').forEach(a => a.addEventListener('click', () => mobileMenu.classList.add('hidden')));
    // 儿童模式：应用初始状态（body 类 / 开关态 / 回家浮钮 / 隐藏成人入口）
    const kb = $('#kid-toggle');
    if (kb) {
      kb.setAttribute('aria-pressed', String(kidMode));
      kb.addEventListener('click', () => setKidMode(!kidMode));
    }
    document.body.classList.toggle('kid-mode', kidMode);
    const hf = $('#home-fab');
    if (hf) { hf.classList.toggle('kid', kidMode); hf.addEventListener('click', () => { location.hash = '#/home'; }); }
    // 全局点击反馈（弹动 + 儿童模式提示音）
    bindTapFeedback();
    // 恢复登录态（若本地有 token）
    await restoreSession();
    // 新手引导：未登录用户首次进入自动开始；已登录用户标记完成不再打扰
    maybeStartTour();
    // 数据库初始化自检（Supabase 模式）：表不存在时给出明确引导，而不是诡异跳回登录
    if (window.DB && window.DB.ENABLED && window.DB.client) {
      try {
        const h = await window.DB.health();
        if (!h.ready) showSchemaBanner();
      } catch (e) { /* 忽略自检异常，不影响其余功能 */ }
    }
    // 多语言：绑定语言下拉 + 切换时刷新静态文案并重新渲染当前视图
    bindLang();
    if (typeof I18N !== 'undefined') {
      I18N.on(function () {
        applyStaticI18n();
        updateNav();
        router(); // 重新渲染当前视图，使所有 t() 生效
      });
      document.documentElement.setAttribute('lang', I18N.getLang());
    }
    // 路由
    window.addEventListener('hashchange', router);
    router();
  }
  document.addEventListener('DOMContentLoaded', init);
})();
