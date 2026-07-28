/* =========================================================
   暖星互助 · 细节特效（点击粒子 + 柔光环）
   设计原则：
   - 面向感官敏感人群：粒子柔和、不闪烁、缓慢消散
   - 尊重「关闭动画」开关（html[data-motion="off"]）与
     系统「减少动态效果」偏好 → 一律不触发
   - 纯原生 JS + Web Animations API，零依赖，自动清理 DOM
   - 每次点击鼠标都会冒出粒子（输入框/文本域里点光标除外，不打扰输入）
   ========================================================= */
(function () {
  'use strict';

  // 站点色板（鼠尾草绿 / 柔桃 / 雾蓝 / 浅沙）
  var PALETTE = ['#8DA47E', '#6F8463', '#E3B7A0', '#E7EEDF', '#F6E7DE', '#9DB4C0'];

  function motionAllowed() {
    if (document.documentElement.getAttribute('data-motion') === 'off') return false;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
    return true;
  }

  function spawnParticle(x, y) {
    var size = 6 + Math.random() * 6;
    var p = document.createElement('span');
    p.style.cssText =
      'position:fixed;left:' + x + 'px;top:' + y + 'px;width:' + size + 'px;height:' + size +
      'px;border-radius:50%;background:' + PALETTE[(Math.random() * PALETTE.length) | 0] +
      ';pointer-events:none;z-index:9999;will-change:transform,opacity;';
    document.body.appendChild(p);

    var ang = Math.random() * Math.PI * 2;
    var dist = 26 + Math.random() * 46;
    var dx = Math.cos(ang) * dist + (Math.random() * 20 - 10);
    var dy = Math.sin(ang) * dist - (18 + Math.random() * 42); // 略微向上飘散
    var dur = 700 + Math.random() * 450;

    var anim = p.animate([
      { transform: 'translate(-50%,-50%) scale(1)', opacity: 0.95 },
      { transform: 'translate(calc(-50% + ' + dx + 'px), calc(-50% + ' + dy + 'px)) scale(0.3)', opacity: 0 }
    ], { duration: dur, easing: 'cubic-bezier(.22,.61,.36,1)', fill: 'forwards' });

    anim.onfinish = function () { p.remove(); };
    anim.oncancel = function () { p.remove(); };
  }

  function spawnRing(x, y) {
    var ring = document.createElement('span');
    ring.style.cssText =
      'position:fixed;left:' + x + 'px;top:' + y + 'px;width:14px;height:14px;border-radius:50%;' +
      'border:2px solid #8DA47E;pointer-events:none;z-index:9998;will-change:transform,opacity;';
    document.body.appendChild(ring);

    var anim = ring.animate([
      { transform: 'translate(-50%,-50%) scale(0.5)', opacity: 0.5 },
      { transform: 'translate(-50%,-50%) scale(3.4)', opacity: 0 }
    ], { duration: 620, easing: 'ease-out', fill: 'forwards' });

    anim.onfinish = function () { ring.remove(); };
    anim.oncancel = function () { ring.remove(); };
  }

  function burst(x, y) {
    if (!motionAllowed()) return;
    var n = 9;
    for (var i = 0; i < n; i++) spawnParticle(x, y);
    spawnRing(x, y);
  }

  // 是否点击在可编辑元素里（输入框/文本域/下拉/可编辑区），这些地方点光标不打扰
  function isEditable(t) {
    if (!t || !t.tagName) return false;
    if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT') return true;
    if (t.getAttribute && t.getAttribute('contenteditable') === 'true') return true;
    return false;
  }

  // 每次鼠标点击都冒粒子（按钮、链接、卡片、图片、空白……都可），只在可编辑区里点光标除外
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (isEditable(t)) return;
    if (t && t.disabled) return;
    burst(e.clientX || (e.touches && e.touches[0] && e.touches[0].clientX) || window.innerWidth / 2,
          e.clientY || (e.touches && e.touches[0] && e.touches[0].clientY) || window.innerHeight / 2);
  }, { passive: true });
})();
