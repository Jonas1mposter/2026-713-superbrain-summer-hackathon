/* =============================================================
   暖星互助 · 语音系统（voicesys.js）
   目标：让不擅长打字的孤独症儿童也能"说话代替打字"，
        并保留「文字朗读」能力，方便阅读困难的孩子。
   - 语音输入：Web Speech API (SpeechRecognition)，中文(zh-CN)
   - 文字朗读：Web Speech API (SpeechSynthesis)，优先中文嗓音
   设计原则：温柔、克制、无障碍优先（动效可关闭）。
   ============================================================= */
(function () {
  'use strict';

  var LANG = 'zh-CN';
  var Recog = window.SpeechRecognition || window.webkitSpeechRecognition;
  var SUPPORTED = !!Recog;

  /* ---------- 轻量提示条（不依赖 app.js） ---------- */
  var toastTimer = null;
  function vToast(msg) {
    var el = document.getElementById('voice-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'voice-toast';
      el.style.cssText = 'position:fixed;left:50%;bottom:72px;transform:translateX(-50%);' +
        'background:#4A4541;color:#FBF7F0;font-size:14px;padding:8px 16px;border-radius:9999px;' +
        'box-shadow:0 6px 20px rgba(0,0,0,.18);z-index:60;opacity:0;transition:opacity .25s;' +
        'pointer-events:none;max-width:90vw;text-align:center;';
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.style.opacity = '1';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.style.opacity = '0'; }, 2600);
  }
  window.__voiceToast = vToast;

  /* ---------- 语音输入（说话转文字） ---------- */
  var recog = null, activeBtn = null, activeField = null, finalText = '';

  function resolveField(btn) {
    var id = btn.getAttribute('data-voice-for');
    if (id) return document.getElementById(id);
    // 兜底：取按钮所在表单 / 容器内最近的输入控件
    var root = btn.closest('form') || btn.parentElement;
    return root ? root.querySelector('input,textarea') : null;
  }

  function stop(notify) {
    if (recog) { try { recog.stop(); } catch (e) {} recog = null; }
    if (activeBtn) {
      activeBtn.classList.remove('recording');
      activeBtn.setAttribute('aria-pressed', 'false');
      if (activeBtn.dataset.label) activeBtn.textContent = activeBtn.dataset.label;
    }
    if (notify && activeField) vToast('🎤 已停止，文字已经填好啦');
    activeBtn = null; activeField = null;
  }

  function start(btn) {
    if (!SUPPORTED) { vToast('当前浏览器不支持语音输入，请用 Chrome 或 Edge 打开'); return; }
    activeBtn = btn;
    activeField = resolveField(btn);
    if (!activeField) { vToast('没有找到可以填文字的输入框'); return; }
    finalText = activeField.value || '';
    try { recog = new Recog(); } catch (e) { vToast('无法启动语音识别'); return; }
    recog.lang = LANG;
    recog.interimResults = true;
    recog.continuous = true;
    recog.onresult = function (e) {
      var interim = '';
      for (var i = e.resultIndex; i < e.results.length; i++) {
        var t = e.results[i][0].transcript;
        if (e.results[i].isFinal) finalText += t; else interim += t;
      }
      if (activeField) {
        activeField.value = finalText + interim;
        activeField.dispatchEvent(new Event('input', { bubbles: true }));
      }
    };
    recog.onerror = function (e) {
      var map = {
        'not-allowed': '麦克风权限被拒绝，请在浏览器地址栏允许使用麦克风',
        'service-not-allowed': '麦克风不可用，请检查浏览器设置',
        'no-speech': '没有听到声音，再试一次吧',
        'audio-capture': '没有找到麦克风设备'
      };
      vToast('🎤 ' + (map[e.error] || ('出错了：' + e.error)));
      stop(false);
    };
    recog.onend = function () { if (activeBtn) stop(true); };
    try { recog.start(); } catch (e) { vToast('启动失败，请重试'); stop(false); return; }
    btn.classList.add('recording');
    btn.setAttribute('aria-pressed', 'true');
    if (!btn.dataset.label) btn.dataset.label = btn.textContent;
    btn.textContent = '⏹ 停止';
    vToast('🎤 正在听，说完点一下停止');
  }

  function toggle(btn) {
    if (activeBtn === btn) stop(true); else start(btn);
  }

  function bind(btn) {
    if (btn.__voiceBound) return;
    btn.__voiceBound = true;
    if (!SUPPORTED) { btn.style.display = 'none'; return; } // 不支持则隐藏，不干扰
    btn.addEventListener('click', function (e) { e.preventDefault(); toggle(btn); });
  }

  function scan(root) {
    var scope = root || document;
    var nodes = scope.querySelectorAll('.voice-mic-btn');
    for (var i = 0; i < nodes.length; i++) bind(nodes[i]);
  }

  /* ---------- 文字朗读（TTS，独立封装，供全站复用） ---------- */
  function speak(text, opts) {
    if (!('speechSynthesis' in window)) { vToast('当前浏览器不支持朗读'); return; }
    var synth = window.speechSynthesis;
    synth.cancel();
    var u = new SpeechSynthesisUtterance((text || '').replace(/\s+/g, ' ').trim());
    u.lang = (opts && opts.lang) || LANG;
    var voices = synth.getVoices();
    var zh = null;
    for (var i = 0; i < voices.length; i++) {
      if (/zh|Chinese|中文|普通话|Yue|Han/i.test(voices[i].lang || voices[i].name || '')) { zh = voices[i]; break; }
    }
    if (zh) u.voice = zh;
    u.rate = 0.92; u.pitch = 1.0; // 稍慢、平稳，便于理解
    synth.speak(u);
  }

  window.Voice = { SUPPORTED: SUPPORTED, scan: scan, bind: bind, speak: speak, toggle: toggle, stop: stop };

  // 视图切换（hashchange）时，停掉正在进行的识别，避免串台
  window.addEventListener('hashchange', function () { stop(false); });

  // 自动为动态渲染的视图绑定麦克风按钮
  function observe() {
    var app = document.getElementById('app');
    if (!app) return;
    var mo = new MutationObserver(function () { scan(app); });
    mo.observe(app, { childList: true, subtree: true });
  }

  function boot() { scan(); observe(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
