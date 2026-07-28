/**
 * ============================================================
 * 益志领 · 学生前端 调用 后端 API 的集成代码（纯 HTML 网页版）
 * ============================================================
 *
 * 【怎么用】
 * 1) 在你前端的 .html 文件里，</body> 之前加一行：
 *        <script src="student-frontend-api.js"></script>
 *    （或者直接把本文件全部内容粘进一个 <script>...</script> 标签里）
 *
 * 2) 确保你页面里有两个容器（id 也可以改成你已有的，但要和下面代码里一致）：
 *        <div id="studentList"></div>    ← 学生列表区
 *        <div id="matchResults"></div>   ← 匹配结果区
 *
 * 3) 后端公网地址变了，只改下面 BASE 一处即可。
 *
 * 【原理】三步：页面加载拉学生列表 → 点学生拉匹配结果 → 渲染到页面
 * ============================================================
 */

// ===== 后端地址（变了只改这里）=====
const BASE = 'https://yizhiling.loca.lt';


// ===== 1) 页面加载时：拉学生列表，渲染到 #studentList =====
async function loadStudents() {
  try {
    const students = await fetch(`${BASE}/api/students`).then(r => r.json());
    const box = document.getElementById('studentList');
    if (!box) { console.warn('没找到 #studentList 容器'); return; }
    box.innerHTML = students.map(s => `
      <div class="student-card" onclick="selectStudent('${s['姓名']}')"
           style="cursor:pointer;padding:14px;border:1px solid #eee;border-radius:10px;margin:8px 0">
        <div style="font-weight:600;font-size:16px">${s['姓名']}</div>
        <div style="color:#888;font-size:13px">
          ${s['常住城市']} · ${(s['意向行业'] || []).join('/')} · ${s['学校']} ${s['年级']}
        </div>
      </div>
    `).join('');
  } catch (e) {
    console.error('拉学生列表失败：', e);
  }
}


// ===== 2) 点某个学生时：拉匹配导师，渲染到 #matchResults =====
async function selectStudent(name) {
  try {
    const data = await fetch(`${BASE}/api/match?student=${encodeURIComponent(name)}`).then(r => r.json());
    const box = document.getElementById('matchResults');
    if (!box) { console.warn('没找到 #matchResults 容器'); return; }

    box.innerHTML =
      `<div style="color:#666;margin-bottom:10px">为 <b>${data.student['姓名']}</b> 推荐的导师（按匹配度排序）</div>` +
      data.matches.map((m, i) => `
        <div style="padding:14px;border:1px solid #eee;border-radius:10px;margin:8px 0;${i === 0 ? 'border-color:#6ea8fe;background:#f5f8ff' : ''}">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <b style="font-size:16px">${i === 0 ? '⭐ ' : ''}${m.mentor['姓名']}</b>
            <span style="color:#6ea8fe;font-weight:700">${m.score} 分</span>
          </div>
          <div style="color:#888;font-size:13px;margin-top:4px">
            ${m.mentor['专精行业']} · ${m.mentor['常住城市']} · 每月可辅导 ${m.mentor['每月辅导时间(小时)']}h
          </div>
          <div style="font-size:13px;color:#555;margin-top:6px">${m.mentor['个人简介'] || ''}</div>
          <div style="font-size:12px;color:#999;margin-top:6px">
            行业${m.detail.industry ? '✓' : '✗'} ·
            同城${m.detail.city ? '✓' : '✗'} ·
            性别偏好${m.detail.gender ? '✓' : '✗'} ·
            时间充足${m.detail.timeOk ? '✓' : '✗'} ·
            重叠领域：${(m.detail.fields || []).join('、') || '无'}
          </div>
        </div>
      `).join('');
  } catch (e) {
    console.error('拉匹配结果失败：', e);
  }
}


// ===== 启动：页面加载完自动拉学生列表 =====
loadStudents();


/* ============================================================
 * 备用：如果你不想用上面的自动渲染，只想拿数据自己处理，
 * 可以注释掉上面，直接用这两个最简调用：
 *
 *   // 拿全部学生
 *   fetch('https://yizhiling.loca.lt/api/students').then(r=>r.json()).then(console.log)
 *
 *   // 拿某学生的匹配导师（已按分排序）
 *   fetch('https://yizhiling.loca.lt/api/match?student=' + encodeURIComponent('小雨'))
 *     .then(r=>r.json()).then(d => console.log(d.matches))
 * ============================================================ */
