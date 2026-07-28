
// Tab switching
function switchTab(tabName) {
  document.querySelectorAll('.tab-content').forEach(el => el.classList.remove('active'));
  document.querySelectorAll('.tab-item').forEach(el => el.classList.remove('active'));
  const target = document.querySelector(`.tab-content[data-tab="${tabName}"]`);
  const tab = document.querySelector(`.tab-item[data-target="${tabName}"]`);
  if (target) target.classList.add('active');
  if (tab) tab.classList.add('active');
  document.querySelector('main').scrollTop = 0;
}

// Student filter
function filterStudents(status, chip) {
  document.querySelectorAll('.filter-chip').forEach(c => c.classList.remove('active'));
  chip.classList.add('active');
  document.querySelectorAll('.student-card').forEach(card => {
    if (status === 'all' || card.dataset.status === status) {
      card.style.display = 'block';
    } else {
      card.style.display = 'none';
    }
  });
}

// Article filter
function filterArticles(cat, chip) {
  document.querySelectorAll('.article-filter-chip').forEach(c => c.classList.remove('active'));
  chip.classList.add('active');
  const items = document.querySelectorAll('#articleCollapsible .article-item');
  items.forEach(item => {
    if (cat === 'all' || item.dataset.cat === cat) {
      item.classList.remove('hidden');
    } else {
      item.classList.add('hidden');
    }
  });
  updateToggleText();
}

// Article collapse/expand
function toggleArticleList() {
  const list = document.getElementById('articleCollapsible');
  const toggle = document.getElementById('articleToggle');
  const text = document.getElementById('toggleText');
  if (list.classList.contains('collapsed')) {
    list.classList.remove('collapsed');
    list.classList.add('expanded');
    toggle.classList.add('expanded');
    text.textContent = '收起文章列表';
  } else {
    list.classList.remove('expanded');
    list.classList.add('collapsed');
    toggle.classList.remove('expanded');
    updateToggleText();
    const section = list.closest('.section');
    if (section) section.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function updateToggleText() {
  const text = document.getElementById('toggleText');
  if (!text) return;
  const visibleCount = document.querySelectorAll('#articleCollapsible .article-item:not(.hidden)').length;
  text.textContent = `展开查看全部 ${visibleCount} 篇文章`;
}

// Open external article
function openArticle(url, title) {
  showToast('正在打开：' + title);
  setTimeout(() => {
    window.open(url, '_blank', 'noopener,noreferrer');
  }, 400);
}

// AI Assistant
function openAiAssistant() {
  document.getElementById('aiModal').classList.add('active');
  document.getElementById('aiResult').style.display = 'none';
}
function closeAiAssistant() {
  document.getElementById('aiModal').classList.remove('active');
}
function generateAiPlan() {
  const name = document.getElementById('aiStudentName').value.trim() || '该学生';
  const situation = document.getElementById('aiSituation').value.trim();
  const goal = document.getElementById('aiGoal').value.trim();
  if (!situation && !goal) {
    showToast('请至少填写学生情况或辅导目标');
    return;
  }
  showToast('AI 正在生成辅导方案...');
  setTimeout(() => {
    const result = document.getElementById('aiResult');
    const content = document.getElementById('aiResultContent');
    content.innerHTML = `
      <p><strong>📌 辅导主题：</strong>${goal || '职业方向探索'}</p>
      <p><strong>🎯 建议时长：</strong>60 分钟（建议分 2 次进行）</p>
      <p><strong>📋 辅导流程：</strong></p>
      <p>1. <strong>破冰环节（10 分钟）</strong>：回顾 ${name} 最近的学习和生活状态，建立信任氛围</p>
      <p>2. <strong>兴趣探索（15 分钟）</strong>：用"职业卡片"工具帮助 ${name} 梳理对设计/医学的真实兴趣来源</p>
      <p>3. <strong>信息补充（20 分钟）</strong>：分享设计与医学的真实工作日常、薪资发展、所需特质</p>
      <p>4. <strong>家庭沟通（10 分钟）</strong>：引导 ${name} 思考如何与父母有效沟通自己的选择</p>
      <p>5. <strong>下一步行动（5 分钟）</strong>：约定下次沟通前 ${name} 要完成的小任务（如采访一位设计/医学从业者）</p>
      <p><strong>💡 注意事项：</strong>${name} 处于价值观形成期，避免直接给答案，多用提问引导自主思考</p>
    `;
    result.style.display = 'block';
    result.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, 1200);
}

// Toast
let toastTimer = null;
function showToast(msg) {
  const toast = document.getElementById('toast');
  toast.textContent = msg;
  toast.classList.add('show');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2000);
}

// Banner Carousel
let currentSlide = 0;
const slides = document.querySelectorAll('.banner-slide');
const dots = document.querySelectorAll('.banner-dot');
function showSlide(idx) {
  slides.forEach(s => s.classList.remove('active'));
  dots.forEach(d => d.classList.remove('active'));
  slides[idx].classList.add('active');
  dots[idx].classList.add('active');
  currentSlide = idx;
}
setInterval(() => {
  currentSlide = (currentSlide + 1) % slides.length;
  showSlide(currentSlide);
}, 4500);

// ===== Chat System =====
const CHAT_SERVER = (() => {
  try { return 'ws://' + window.location.host; }
  catch { return 'ws://localhost:3001'; }
})();

var CURRENT_USER = 'mentor_guest';
const CONTACTS = [
  { id: 'student_小雨', name: '小雨', avatar: '#6366F1', init: '雨', color: '#6366F1',
    profile: { age: 16, region: '四川凉山', grade: '高一', direction: '职业启蒙·升学规划',
      interest: '对设计专业感兴趣', personality: '开朗好奇，主动分享想法，用语活泼带语气词',
      keywords: ['设计','专业','学校','升学','画画','美术','未来','兴趣'] } },
  { id: 'student_阿木', name: '阿木', avatar: '#00B578', init: '木', color: '#00B578',
    profile: { age: 15, region: '云南怒江', grade: '初三', direction: '心理陪伴·学业规划',
      interest: '中考压力大', personality: '内向敏感，话少，偶尔吐露心事，回复偏短',
      keywords: ['中考','压力','考试','紧张','害怕','睡不着','爸妈','成绩'] } },
  { id: 'student_志强', name: '志强', avatar: '#F6AD55', init: '强', color: '#F6AD55',
    profile: { age: 18, region: '湖南湘西', grade: '已结业', direction: '升学指导（已完成）',
      interest: '武汉大学计算机系在读', personality: '阳光感恩，话多热情，喜欢分享大学生活',
      keywords: ['大学','武大','计算机','课程','社团','室友','感谢','老师'] } },
  { id: 'student_小芳', name: '小芳', avatar: '#14B8A6', init: '芳', color: '#14B8A6',
    profile: { age: 14, region: '广西百色', grade: '初二', direction: '学业规划（暂停）',
      interest: '家中暂停中', personality: '温和懂事，回复礼貌简短，会提到家里情况',
      keywords: ['家里','奶奶','暂停','恢复','初二','功课','谢谢'] } },
];
const CONTACT_MAP = {};
CONTACTS.forEach(c => { CONTACT_MAP[c.id] = c; });

let ws = null;
let activeContact = null;
let unreadCounts = {};
let messages = {};
let typingTimer = null;

function loadLocalMessages() {
  try {
    const stored = localStorage.getItem('yzl_messages');
    return stored ? JSON.parse(stored) : {};
  } catch { return {}; }
}

function saveLocalMessages() {
  try { localStorage.setItem('yzl_messages', JSON.stringify(messages)); } catch {}
}

function loadUnreadCounts() {
  try {
    const stored = localStorage.getItem('yzl_unread');
    return stored ? JSON.parse(stored) : {};
  } catch { return {}; }
}

function saveUnreadCounts() {
  try { localStorage.setItem('yzl_unread', JSON.stringify(unreadCounts)); } catch {}
}

messages = loadLocalMessages();
unreadCounts = loadUnreadCounts();

function connectWebSocket() {
  if (ws && ws.readyState === WebSocket.OPEN) return;
  try {
    ws = new WebSocket(CHAT_SERVER);
    ws.onopen = () => {
      ws.send(JSON.stringify({ type: 'auth', userId: CURRENT_USER }));
      renderContactList();
    };
    ws.onmessage = (event) => {
      let data;
      try { data = JSON.parse(event.data); } catch { return; }
      if (data.type === 'message') handleIncoming(data.data);
      if (data.type === 'typing') handleIncomingTyping(data);
      if (data.type === 'online') handleOnlineUsers(data.users);
    };
    ws.onclose = () => { setTimeout(connectWebSocket, 3000); };
    ws.onerror = () => {};
  } catch { setTimeout(connectWebSocket, 3000); }
}

function handleIncoming(msg) {
  const partner = msg.from === CURRENT_USER ? msg.to : msg.from;
  if (!messages[partner]) messages[partner] = [];
  const exists = messages[partner].some(m => m.id === msg.id);
  if (!exists) {
    messages[partner].push(msg);
    saveLocalMessages();
    if (activeContact === partner) {
      appendMessageToChat(msg);
    } else {
      if (!unreadCounts[partner]) unreadCounts[partner] = 0;
      unreadCounts[partner]++;
      saveUnreadCounts();
    }
    renderContactList();
    updateUnreadBadge();
  }
}

function handleIncomingTyping(data) {
  if (activeContact === data.from) {
    const typing = document.getElementById('chatTyping');
    if (typing) typing.classList.add('show');
    clearTimeout(typingTimer);
    typingTimer = setTimeout(() => {
      if (typing) typing.classList.remove('show');
    }, 2000);
  }
}

function handleOnlineUsers(users) {
  const statusEl = document.getElementById('convoStatus');
  if (statusEl && activeContact) {
    // AI-simulated students are always "online"
    var contact = CONTACT_MAP[activeContact];
    var isOnline = contact ? true : (users && users.includes(activeContact));
    statusEl.textContent = '在线';
    statusEl.className = 'chat-convo-status';
  }
  renderContactList();
}

function getContactMessages(contactId) {
  return messages[contactId] || [];
}

function renderContactList() {
  var container = document.getElementById('contactListInner');
  if (!container) return;
  const list = CONTACTS.map(c => {
    const msgs = getContactMessages(c.id);
    const lastMsg = msgs.length > 0 ? msgs[msgs.length - 1] : null;
    const unread = unreadCounts[c.id] || 0;
    const hasOnline = false;
    return { ...c, lastMsg, unread, hasOnline };
  }).sort((a, b) => {
    const ta = a.lastMsg ? a.lastMsg.timestamp : 0;
    const tb = b.lastMsg ? b.lastMsg.timestamp : 0;
    return tb - ta;
  });

  container.innerHTML = list.map(c => `
    <div class="chat-contact${activeContact === c.id ? ' active' : ''}" onclick="openChat('${c.id}')">
      <div class="chat-contact-avatar" style="background:${c.avatar};">${c.init}</div>
      <div class="chat-contact-info">
        <div class="chat-contact-name">${c.name}</div>
        <div class="chat-contact-preview">${c.lastMsg ? c.lastMsg.text : '暂无消息'}</div>
      </div>
      <div class="chat-contact-meta">
        <div class="chat-contact-time">${c.lastMsg ? formatChatTime(c.lastMsg.timestamp) : ''}</div>
        ${c.unread > 0 ? `<div class="chat-contact-badge">${c.unread}</div>` : ''}
      </div>
    </div>
  `).join('');
}

function openChat(contactId, name, init, color) {
  activeContact = contactId;
  if (unreadCounts[contactId]) {
    unreadCounts[contactId] = 0;
    saveUnreadCounts();
  }
  if (!name || !init) {
    var contact = CONTACT_MAP[contactId];
    if (!contact) return;
    name = contact.name;
    init = contact.init;
    color = contact.avatar;
  }
  document.getElementById('convoAvatar').style.background = color;
  document.getElementById('convoAvatar').textContent = init;
  document.getElementById('convoName').textContent = name;
  document.getElementById('convoStatus').textContent = '在线';
  document.getElementById('convoStatus').className = 'chat-convo-status';
  renderMessages();
  setTimeout(function() {
    var input = document.getElementById('chatInput');
    if (input) input.focus();
  }, 100);
}

function openChatModal(contactId, name, init, color) {
  openChat(contactId, name, init, color);
  document.getElementById('chatModal').classList.add('active');
}

function closeChatModal() {
  document.getElementById('chatModal').classList.remove('active');
  document.getElementById('chatTyping').classList.remove('show');
  activeContact = null;
}

function renderMessages() {
  const container = document.getElementById('chatMessages');
  const emptyEl = document.getElementById('chatEmpty');
  const typingEl = document.getElementById('chatTyping');
  const msgs = getContactMessages(activeContact || '');

  container.querySelectorAll('.chat-msg:not(.chat-typing)').forEach(el => el.remove());

  if (msgs.length === 0) {
    emptyEl.style.display = 'flex';
  } else {
    emptyEl.style.display = 'none';
    msgs.forEach(m => appendMessageToChat(m));
  }
  typingEl.classList.remove('show');
  container.scrollTop = container.scrollHeight;
}

function appendMessageToChat(msg) {
  const container = document.getElementById('chatMessages');
  const emptyEl = document.getElementById('chatEmpty');
  const typingEl = document.getElementById('chatTyping');
  emptyEl.style.display = 'none';

  const isSent = msg.from === CURRENT_USER;
  const el = document.createElement('div');
  el.className = 'chat-msg ' + (isSent ? 'sent' : 'received');
  el.innerHTML = `
    <div class="chat-msg-bubble">${escapeHtml(msg.text)}</div>
    <div class="chat-msg-time">${formatChatTime(msg.timestamp)}</div>
  `;
  container.insertBefore(el, typingEl);
  container.scrollTop = container.scrollHeight;
}

function sendMessage() {
  const input = document.getElementById('chatInput');
  const text = input.value.trim();
  if (!text || !activeContact) return;

  const msg = {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
    from: CURRENT_USER,
    to: activeContact,
    text: text,
    timestamp: Date.now()
  };

  if (!messages[activeContact]) messages[activeContact] = [];
  messages[activeContact].push(msg);
  saveLocalMessages();

  appendMessageToChat(msg);
  renderContactList();
  input.value = '';
  document.getElementById('chatSendBtn').disabled = true;

  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: 'message', to: activeContact, text: text }));
  }

  // Simulate student auto-reply
  scheduleStudentReply(text);
}

// ===== Student AI Reply System =====
function scheduleStudentReply(mentorText) {
  var contact = CONTACT_MAP[activeContact];
  if (!contact || !contact.profile) return;

  // Show typing indicator
  var typingEl = document.getElementById('chatTyping');
  if (typingEl) typingEl.classList.add('show');
  var msgContainer = document.getElementById('chatMessages');
  if (msgContainer) msgContainer.scrollTop = msgContainer.scrollHeight;

  // Random delay 1.5-3.5s
  var delay = 1500 + Math.random() * 2000;

  setTimeout(function() {
    if (typingEl) typingEl.classList.remove('show');
    if (activeContact !== contact.id) return; // user switched away

    var reply = generateStudentReply(contact, mentorText);
    var replyMsg = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
      from: activeContact,
      to: CURRENT_USER,
      text: reply,
      timestamp: Date.now()
    };

    if (!messages[activeContact]) messages[activeContact] = [];
    messages[activeContact].push(replyMsg);
    saveLocalMessages();
    appendMessageToChat(replyMsg);
    renderContactList();
  }, delay);
}

function generateStudentReply(contact, mentorText) {
  var p = contact.profile;
  var text = mentorText.toLowerCase();
  var name = contact.name;

  // ===== 小雨 (16岁, 设计兴趣, 开朗好奇) =====
  if (contact.id === 'student_小雨') {
    if (containsAny(text, ['设计','美术','画画','视觉','艺术'])) {
      return pick(['老师我也很想了解视觉传达设计！您觉得这个方向好吗？🤩', '我最近在画一些作品，想给您看看！设计是不是要学很多软件呀？', '哇您懂设计吗！我特别想知道学设计以后能做什么工作～']);
    }
    if (containsAny(text, ['学校','大学','高校','录取','分数线'])) {
      return pick(['我在查四川那边的大学，感觉好难选啊😭', '老师，考上好大学的设计系要多少分呀？', '听说有些学校要看作品集，我有点慌...']);
    }
    if (containsAny(text, ['你好','在吗','最近','怎么样','忙吗'])) {
      return '老师好呀！我最近在看一些设计类的书，感觉超有意思的！您今天找我聊什么呀～';
    }
    if (containsAny(text, ['加油','努力','坚持','别放弃'])) {
      return '嗯嗯！我会加油的！谢谢老师一直鼓励我💪';
    }
    return pick(['嗯嗯！我也这么觉得呢～', '老师说得对！我会好好想想的🤔', '哇真的吗！那我回去再查查资料～', '谢谢老师！每次跟您聊完都更有信心了！']);
  }

  // ===== 阿木 (15岁, 中考压力, 内向敏感) =====
  if (contact.id === 'student_阿木') {
    if (containsAny(text, ['压力','紧张','焦虑','害怕','担心'])) {
      return pick(['嗯...最近真的睡不好，总想着考试的事', '其实我挺怕考不上高中的，爸妈会失望吧', '...谢谢老师关心，我会试着调整的']);
    }
    if (containsAny(text, ['考试','中考','成绩','复习','做题'])) {
      return pick(['数学还是不太行...错题做了又错', '上次模考退步了十几名，不敢跟家里说', '嗯，在刷题，但效率不太高']);
    }
    if (containsAny(text, ['你好','在吗','最近','怎么样'])) {
      return '老师好...在的。最近还好吧，就是有点累';
    }
    if (containsAny(text, ['加油','别怕','没事','支持','陪你'])) {
      return pick(['嗯...谢谢老师，听到您这么说心里好受一些了', '老师，有您在我就没那么怕了', '...嗯，我会坚持的']);
    }
    if (containsAny(text, ['爸妈','家里','父母'])) {
      return '他们在外面打工，打电话也就是问我成绩...其实我也想跟他们聊别的';
    }
    return pick(['嗯...', '老师，我知道了', '...谢谢', '嗯，我再想想', '好吧...']);
  }

  // ===== 志强 (18岁, 武大在读, 阳光感恩) =====
  if (contact.id === 'student_志强') {
    if (containsAny(text, ['大学','武大','学校','课程','专业'])) {
      return pick(['老师！武大真的太美了，樱花季的时候我给您发照片！🌸', '计算机的课挺难的，但室友都超厉害，一起卷哈哈', '我选了人工智能方向，感觉未来可期！']);
    }
    if (containsAny(text, ['感谢','谢谢','感恩','幸亏'])) {
      return '老师您别这么说！没有您当时帮我选学校、改志愿，我哪能走到今天啊！真的特别感激您！';
    }
    if (containsAny(text, ['你好','在吗','最近','怎么样'])) {
      return '老师好！！我最近可好了，刚加入了学校的 ACM 集训队，天天刷题哈哈😆 您最近忙吗？';
    }
    if (containsAny(text, ['社团','活动','朋友','室友'])) {
      return pick(['我加了摄影社！室友是山东的，特别搞笑，我们天天一起吃饭', '社团活动挺多的，感觉大学生活比高中丰富太多了']);
    }
    return pick(['哈哈是的！', '老师您放心，我在这里一切都好！', '嗯嗯！下次放假回去看您！', '老师您也要注意身体呀～']);
  }

  // ===== 小芳 (14岁, 暂停中, 温和懂事) =====
  if (contact.id === 'student_小芳') {
    if (containsAny(text, ['恢复','回来','继续','什么时候'])) {
      return pick(['谢谢老师关心，家里说大概8月可以恢复辅导', '嗯，等家里的事情处理完就好了，我也想继续上课']);
    }
    if (containsAny(text, ['家里','奶奶','爸妈','家人'])) {
      return '奶奶身体好些了，谢谢老师挂念。爸妈在外面忙，我帮忙照顾奶奶';
    }
    if (containsAny(text, ['你好','在吗','最近','怎么样'])) {
      return '老师好，我在的。最近在家里帮忙，功课也有在自学';
    }
    if (containsAny(text, ['加油','别担心','好好','保重'])) {
      return pick(['谢谢老师，我会照顾好自己和奶奶的', '嗯，老师您也保重']);
    }
    return pick(['嗯，谢谢老师', '好的，我知道了', '老师您也辛苦了', '嗯，等恢复了我一定好好上课']);
  }

  // ===== 通用规则（适用于所有学生，基于 profile）=====
  var p = contact.profile;
  if (!p) return '嗯，谢谢老师！';

  // 问候/开始对话
  if (containsAny(text, ['你好','在吗','最近','怎么样','忙吗','好久不见'])) {
    if (p.personality && containsAny(p.personality, ['开朗','积极','阳光','热情'])) {
      return pick(['老师好呀！我最近挺好的，您找我聊什么呀～', '老师好！我刚刚在' + (p.interest||'学习') + '，您来啦😊', '老师好久不见！我最近可充实了！']);
    }
    if (p.personality && containsAny(p.personality, ['内向','敏感','温和','乖巧'])) {
      return pick(['老师好...', '嗯，在的。谢谢老师来看我', '老师好，我最近还好，谢谢关心']);
    }
    return pick(['老师好！', '老师好久不见！我最近在忙' + (p.interest||'学业'), '老师好，在的！有什么新消息吗？']);
  }

  // 学习/学业/专业相关
  if (containsAny(text, ['学习','作业','考试','成绩','上课','复习','做题','专业','课程','考','分','绩点'])) {
    var dir = p.direction || '学习';
    if (p.personality && containsAny(p.personality, ['开朗','积极','阳光'])) {
      return pick(['老师我最近在' + dir + '，感觉挺充实的！', '嗯嗯，正在努力中💪 老师说的方法我试了很有用！', '在学呢，虽然有点难但很有意思！']);
    }
    if (p.personality && containsAny(p.personality, ['内向','敏感'])) {
      return pick(['嗯...在学，但有些地方不太懂', '老师，' + dir + '那个部分我有点卡住了', '嗯，在学。但不太确定自己学得对不对']);
    }
    return pick(['嗯，在学' + dir + '，谢谢老师关心', '最近在认真' + dir + '，感觉有进步', '老师有什么好的学习方法推荐吗？']);
  }

  // 未来规划/方向
  if (containsAny(text, ['未来','打算','方向','兴趣','喜欢','想做什么','职业','就业','工作'])) {
    var interest = p.interest || (p.direction||'学习');
    if (p.personality && containsAny(p.personality, ['目标明确','有创业想法','积极'])) {
      return pick(['我有在认真考虑' + interest + '这条路，老师觉得行吗？', '我对' + interest + '挺有热情的，想听听您的建议！']);
    }
    return pick(['我其实对' + interest + '挺感兴趣的，但还不太确定怎么发展', '老师觉得' + interest + '这条路怎么样？', '我想未来做跟' + interest + '相关的事情！您有什么建议吗？']);
  }

  // 加油/鼓励/关心
  if (containsAny(text, ['加油','努力','坚持','别放弃','棒','不错','好样','辛苦','累','疲惫'])) {
    if (p.personality && containsAny(p.personality, ['开朗','阳光','热情'])) {
      return pick(['谢谢老师！！我会继续努力的💪', '老师您真好，每次跟您说完都更有动力了！', '有老师这句话我就又有劲了哈哈']);
    }
    if (p.personality && containsAny(p.personality, ['内向','敏感'])) {
      return pick(['嗯...谢谢老师，我会加油的', '谢谢老师，有您在我就安心了', '嗯...听到您这么说心里好受一些了']);
    }
    return pick(['嗯，我会继续努力的', '谢谢老师鼓励！', '老师您也要注意休息呀']);
  }

  // 感谢
  if (containsAny(text, ['谢谢','感谢'])) {
    return pick(['不客气，老师！', '谢谢老师才对！您帮了我好多', '老师您太客气了，我才是要谢谢您😊', '嗯，跟老师聊天总能学到很多！']);
  }

  // 具体关键词匹配（从 profile.keywords）
  if (p.keywords && p.keywords.length > 0 && containsAny(text, p.keywords)) {
    var kw = getMatchedKeywords(p.keywords, text);
    return pick(['老师您提到' + kw + '了！我最近也在想这个', '嗯，说到' + kw + '，我正好想请教您', kw + '这个方向我一直在关注，老师有什么建议吗？']);
  }

  // 默认回复（根据 personality 风格）
  if (p.personality && containsAny(p.personality, ['开朗','积极','阳光','热情'])) {
    return pick(['嗯嗯！老师说得对！', '好的好的我记住了！', '谢谢老师，我会好好想想的😊', '跟老师聊天每次都收获很多！']);
  }
  if (p.personality && containsAny(p.personality, ['内向','敏感','乖巧','温和'])) {
    return pick(['嗯...', '好的，老师', '……谢谢', '我知道了，谢谢老师']);
  }
  return pick(['嗯，谢谢老师！', '好的，我会记住的', '谢谢老师的建议😊', '嗯，我再想想']);
}

function getMatchedKeywords(keywords, text) {
  for (var i = 0; i < keywords.length; i++) {
    if (text.indexOf(keywords[i]) >= 0) return keywords[i];
  }
  return '';
}

function containsAny(text, keywords) {
  return keywords.some(function(k) { return text.indexOf(k) >= 0; });
}

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function handleTyping() {
  const input = document.getElementById('chatInput');
  document.getElementById('chatSendBtn').disabled = !input.value.trim();
  if (ws && ws.readyState === WebSocket.OPEN && activeContact) {
    ws.send(JSON.stringify({ type: 'typing', to: activeContact }));
  }
}

function updateUnreadBadge() {
  var badge = document.getElementById('chatUnreadBadge');
  if (!badge) return;
  var total = Object.values(unreadCounts).reduce(function(a, b) { return a + b; }, 0);
  if (total > 0) {
    badge.style.display = 'flex';
    badge.textContent = total > 99 ? '99+' : total;
  } else {
    badge.style.display = 'none';
  }
}

function formatChatTime(ts) {
  const d = new Date(ts);
  const now = new Date();
  const isToday = d.toDateString() === now.toDateString();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  if (isToday) return hh + ':' + mm;
  const M = String(d.getMonth() + 1).padStart(2, '0');
  const D = String(d.getDate()).padStart(2, '0');
  return M + '/' + D + ' ' + hh + ':' + mm;
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

connectWebSocket();
renderContactList();
updateUnreadBadge();

// ===== Mentor Profile Analysis =====
var MENTOR_PROFILES = {
  '张明远': { gender:'男', industry:'互联网科技', expertise:['职业规划','面试技巧','创业指导'], teachingTopics:['职场发展规划','面试技巧','行业认知'], hours:12, maxStudents:3, education:'复旦大学本科 → 英国伯明翰大学硕士', work:'字节跳动产品总监(8年) → 腾讯产品经理(5年)', bio:'深耕互联网行业13年，累计辅导8位学生，156小时公益时长', city:'上海', source:'基金会邀请' },
  '李思源': { gender:'女', industry:'金融', expertise:['人力资源','职业规划','商务礼仪'], teachingTopics:['职场发展规划','商务礼仪','行业认知'], hours:10, maxStudents:2, education:'清华大学本科 → LSE硕士', work:'中金公司投资经理(6年) → 高盛分析师(3年)', bio:'清华金融本科，LSE投资管理硕士，中金投资经理', city:'北京', source:'自主报名' },
  '王晓琳': { gender:'女', industry:'教育', expertise:['升学指导','心理陪伴','面试技巧'], teachingTopics:['大学生成长','行业认知'], hours:15, maxStudents:4, education:'四川师范大学本科 → 华东师范大学硕士', work:'成都七中心理教师(12年)', bio:'资深心理教师，12年一线教育经验，已辅导12名学生考入大学', city:'成都', source:'现任导师推荐' },
  '陈志豪': { gender:'男', industry:'医疗', expertise:['职业规划','心理陪伴'], teachingTopics:[], hours:8, maxStudents:2, education:'中山医科大学本科 → 约翰霍普金斯大学硕士', work:'广州市第一人民医院主治医师(10年) → 援疆医疗队(2年)', bio:'临床医生，曾参加援疆医疗队两年', city:'广州', source:'基金会邀请' },
  '刘雅琴': { gender:'女', industry:'法律', expertise:['职业规划','商务礼仪','面试技巧'], teachingTopics:['职场发展规划','商务礼仪'], hours:6, maxStudents:1, education:'中国政法大学本科 → 哥大LLM', work:'金杜律师事务所合伙人(5年)', bio:'90后律师，金杜律所最年轻的合伙人之一', city:'深圳', source:'自主报名' },
  '赵鹏飞': { gender:'男', industry:'咨询', expertise:['人力资源','职业规划','创业指导','面试技巧'], teachingTopics:['职场发展规划','行业认知','面试技巧'], hours:10, maxStudents:3, education:'浙江大学本科 → INSEAD MBA', work:'麦肯锡资深咨询顾问(12年) → 贝恩咨询项目经理(5年)', bio:'资深管理咨询顾问，17年行业经验', city:'杭州', source:'现任导师推荐' },
  '孙慧敏': { gender:'女', industry:'文化传媒', expertise:['升学指导','心理陪伴','商务礼仪'], teachingTopics:['行业认知','大学生成长'], hours:8, maxStudents:2, education:'南京大学本科 → 北京大学硕士', work:'新华社编辑(8年) → 南方周末记者(3年)', bio:'媒体人，11年新闻从业经验', city:'南京', source:'基金会邀请' },
  '周建国': { gender:'男', industry:'制造', expertise:['职业规划','创业指导'], teachingTopics:['行业认知'], hours:6, maxStudents:1, education:'华中科技大学本科 → 武汉大学硕士', work:'东风汽车高级工程师(20年) → 技术总监(8年)', bio:'资深工程师，28年制造业经验', city:'武汉', source:'自主报名' }
};

var STUDENT_MATCH_DATA = [
  { name: '小雨', age: 16, region: '四川凉山', grade: '高一',
    needs: ['职业规划','升学指导'], interest: '设计专业',
    status: 'active',
    matchScore: 0, matchReasons: [] },
  { name: '阿木', age: 15, region: '云南怒江', grade: '初三',
    needs: ['心理陪伴','职业规划'], interest: '中考压力疏导',
    status: 'active',
    matchScore: 0, matchReasons: [] },
  { name: '小琪', age: 17, region: '贵州铜仁', grade: '高二',
    needs: ['升学指导','心理陪伴'], interest: '高考志愿填报',
    status: 'pending',
    matchScore: 0, matchReasons: [] },
  { name: '志强', age: 18, region: '湖南湘西', grade: '已结业',
    needs: ['职业规划','面试技巧'], interest: '武汉大学计算机系',
    status: 'finished',
    matchScore: 0, matchReasons: [] },
  { name: '小芳', age: 14, region: '广西百色', grade: '初二',
    needs: ['升学指导'], interest: '学业规划(暂停中)',
    status: 'paused',
    matchScore: 0, matchReasons: [] }
];

function calculateMatchScore(mentor, student) {
  var score = 0;
  var reasons = [];
  // Expertise matching (40 points max)
  var matchedExpertise = student.needs.filter(function(n) {
    return mentor.expertise.indexOf(n) >= 0;
  });
  if (matchedExpertise.length > 0) {
    score += Math.min(40, matchedExpertise.length * 20);
    reasons.push('擅长领域匹配: ' + matchedExpertise.join('、'));
  }
  // Teaching topics matching (25 points max)
  var matchedTopics = student.needs.filter(function(n) {
    return mentor.teachingTopics.some(function(t) { return t.indexOf(n) >= 0 || n.indexOf(t) >= 0; });
  });
  if (matchedTopics.length > 0) {
    score += Math.min(25, matchedTopics.length * 15);
    reasons.push('授课主题契合: ' + matchedTopics.join('、'));
  }
  // Industry relevance (20 points)
  if (student.interest.indexOf('设计') >= 0 || student.interest.indexOf('计算机') >= 0) {
    if (mentor.industry === '互联网科技') {
      score += 20;
      reasons.push('行业背景与学生兴趣高度相关');
    }
  }
  // Availability (15 points)
  if (mentor.hours >= 10) {
    score += 15;
    reasons.push('辅导时间充足(月' + mentor.hours + '小时)');
  } else if (mentor.hours >= 6) {
    score += 8;
  }
  // Historical match for graduated students
  if (student.status === 'finished') {
    score = Math.max(score, 95);
    reasons = ['已成功辅导并结业', '学生已考入理想大学'];
  }
  return { score: Math.min(100, score), reasons: reasons };
}

// ===== 学生数据库（来自飞书多维表格，10 名学生）=====
var STUDENTS_DB = [
  { name:'小雨', gender:'女', city:'上海', school:'上海工艺美术职业学院', grade:'大三', major:'数字媒体艺术设计', industry:['互联网科技'], needs:['职业规划','面试技巧'], topics:['职场发展规划','面试技巧'], expectGender:'男', hours:6, bio:'喜欢设计但对职业方向迷茫，希望互联网行业男导师梳理规划、模拟面试' },
  { name:'阿木', gender:'男', city:'成都', school:'阿坝师范学院', grade:'大二', major:'小学教育', industry:['教育'], needs:['心理陪伴','升学指导'], topics:['大学生成长'], expectGender:'女', hours:4, bio:'性格内向，渴望女导师给予心理陪伴与升学指导' },
  { name:'志强', gender:'男', city:'武汉', school:'武汉工程职业技术学院', grade:'大四', major:'机械制造与自动化', industry:['制造'], needs:['职业规划','创业指导'], topics:['行业认知'], expectGender:'男', hours:5, bio:'工科背景，想了解制造业职业发展路径' },
  { name:'小芳', gender:'女', city:'南京', school:'三江学院', grade:'大三', major:'新闻学', industry:['文化传媒'], needs:['升学指导','心理陪伴'], topics:['大学生成长','行业认知'], expectGender:'女', hours:5, bio:'对传媒行业有兴趣，希望女导师引导表达与升学' },
  { name:'小琪', gender:'女', city:'北京', school:'北京城市学院', grade:'大一', major:'金融学', industry:['金融'], needs:['人力资源','职业规划'], topics:['职场发展规划','商务礼仪'], expectGender:'女', hours:8, bio:'对金融行业好奇，想提前了解行业并提升商务礼仪' },
  { name:'陈乐', gender:'女', city:'深圳', school:'深圳职业技术学院', grade:'大三', major:'法律事务', industry:['法律'], needs:['职业规划','商务礼仪','面试技巧'], topics:['职场发展规划','商务礼仪'], expectGender:'女', hours:4, bio:'立志做律师，希望深圳女导师指导职业规划与面试技巧' },
  { name:'王浩', gender:'男', city:'杭州', school:'浙江树人学院', grade:'大二', major:'工商管理', industry:['咨询'], needs:['人力资源','职业规划','面试技巧'], topics:['职场发展规划','面试技巧'], expectGender:'男', hours:6, bio:'对咨询行业感兴趣，希望男导师分享商业思维与面试经验' },
  { name:'林晓', gender:'女', city:'广州', school:'广州卫生职业技术学院', grade:'大四', major:'临床医学', industry:['医疗'], needs:['职业规划','心理陪伴'], topics:['行业认知'], expectGender:'男', hours:4, bio:'医学生，希望广州男导师给予职业规划与心理支持' },
  { name:'张悦', gender:'女', city:'上海', school:'上海第二工业大学', grade:'大二', major:'信息管理', industry:['互联网科技','金融'], needs:['职业规划','面试技巧'], topics:['职场发展规划','面试技巧'], expectGender:'不限', hours:5, bio:'跨界兴趣(互联网+金融)，期望导师不限性别' },
  { name:'黄蕾', gender:'女', city:'成都', school:'成都文理学院', grade:'大一', major:'应用心理学', industry:['教育','医疗'], needs:['心理陪伴','升学指导'], topics:['大学生成长'], expectGender:'女', hours:3, bio:'想从事教育或心理咨询，希望成都女导师引导' }
];
// 从飞书API实时拉取的学生缓存（key=name）
var STUDENT_CACHE = {};

function findStudent(name) {
  if (STUDENT_CACHE[name]) return STUDENT_CACHE[name];
  return STUDENTS_DB.find(function(s){ return s.name === name; });
}

// 当前登录导师（默认张明远）
var CURRENT_MENTOR = MENTOR_PROFILES['张明远'];

// ===== 7 维度智能匹配引擎（行业30/领域24/主题18/同城15/性别13/时间8/名额2）=====
function calculateMatchScore7(mentor, student) {
  var score = 0, reasons = [], detail = {};
  detail.industry = (student.industry || []).indexOf(mentor.industry) >= 0;
  if (detail.industry) { score += 30; reasons.push('行业匹配：' + mentor.industry); }
  var fields = (student.needs || []).filter(function(n){ return (mentor.expertise || []).indexOf(n) >= 0; });
  detail.fields = fields;
  if (fields.length) { score += Math.min(24, fields.length * 8); reasons.push('擅长领域重叠：' + fields.join('、')); }
  var topics = (student.topics || []).filter(function(t){ return (mentor.teachingTopics || []).indexOf(t) >= 0; });
  detail.topics = topics;
  if (topics.length) { score += Math.min(18, topics.length * 6); reasons.push('授课主题契合：' + topics.join('、')); }
  detail.city = student.city === mentor.city;
  if (detail.city) { score += 15; reasons.push('同城（' + mentor.city + '）'); }
  detail.gender = student.expectGender && student.expectGender !== '不限' && student.expectGender === mentor.gender;
  if (detail.gender) { score += 13; reasons.push('符合性别偏好（' + mentor.gender + '导师）'); }
  detail.timeOk = mentor.hours >= student.hours;
  if (detail.timeOk) { score += 8; reasons.push('导师时间充足（月' + mentor.hours + 'h）'); }
  detail.slots = mentor.maxStudents > 0;
  if (detail.slots) { score += 2; }
  return { score: Math.min(100, score), reasons: reasons, detail: detail };
}

// ===== "我的学生" 持久化与渲染 =====
function getMyStudents() {
  var key = 'yzl_my_students_' + (CURRENT_MENTOR.name || '张明远');
  try { return JSON.parse(localStorage.getItem(key) || '[]'); } catch { return []; }
}
function saveMyStudents(arr) {
  var key = 'yzl_my_students_' + (CURRENT_MENTOR.name || '张明远');
  try { localStorage.setItem(key, JSON.stringify(arr)); } catch {}
}

// ===== 导师切换 =====
function initMentorSwitcher() {
  var sel = document.getElementById('mentorSwitcher');
  if (!sel) return;
  var names = Object.keys(MENTOR_PROFILES);
  sel.innerHTML = names.map(function(n){ return '<option value="'+n+'">'+n+' · '+MENTOR_PROFILES[n].industry+' · '+MENTOR_PROFILES[n].city+'</option>'; }).join('');
  var saved = localStorage.getItem('yzl_current_mentor') || '张明远';
  if (names.indexOf(saved) >= 0) { sel.value = saved; CURRENT_MENTOR = MENTOR_PROFILES[saved]; }
}
function switchMentor(name) {
  if (!MENTOR_PROFILES[name]) return;
  CURRENT_MENTOR = MENTOR_PROFILES[name];
  localStorage.setItem('yzl_current_mentor', name);
  renderMyStudents();
  renderContactList();
  showToast('已切换到 ' + name + ' 的导师视角，学生库已按其档案重新匹配');
}

// ===== 我的排期 =====
function openSchedule() {
  var mentor = CURRENT_MENTOR;
  var myNames = getMyStudents();
  var students = myNames.map(function(n){ return findStudent(n); }).filter(Boolean);
  var html = '<div style="font-size:13px;color:var(--text-tertiary);margin-bottom:12px;padding:10px 12px;background:var(--bg);border-radius:10px;">当前导师：<b>'+mentor.name+'</b> · '+mentor.industry+' · '+mentor.city+' · 月可辅导 '+mentor.hours+'h</div>';
  if (students.length === 0) {
    html += '<div style="padding:40px 20px;text-align:center;color:var(--text-tertiary);">当前导师还没有匹配学生，排期为空。<br>请先到"匹配新学生"匹配学员。</div>';
  } else {
    var tasks = [];
    tasks.push({ time:'本月内', student:'—', type:'月度导师交流会', status:'待报名', c:'#8B5CF6' });
    tasks.push({ time:'每月25日', student:'—', type:'提交公益时长统计', status:'周期性', c:'#8B5CF6' });
    var timeSlots = ['今天 19:00','明天 20:00','本周三 19:30','本周五 20:00','下周一 19:00','下周三 20:00'];
    students.forEach(function(s, i){
      var need = (s.needs||[]).join('/') || '综合辅导';
      tasks.push({ time: timeSlots[i % timeSlots.length], student: s.name, type: need+' 辅导沟通（'+s.school+' '+s.grade+'）', status: i===0?'待回复':'已排期', c: i===0?'#FF6B35':'#10B578' });
    });
    html += '<div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;font-size:13px;">';
    html += '<thead><tr style="background:var(--bg);"><th style="padding:10px 8px;text-align:left;border-bottom:2px solid var(--border);font-weight:700;">时间</th><th style="padding:10px 8px;text-align:left;border-bottom:2px solid var(--border);font-weight:700;">学生</th><th style="padding:10px 8px;text-align:left;border-bottom:2px solid var(--border);font-weight:700;">任务内容</th><th style="padding:10px 8px;text-align:left;border-bottom:2px solid var(--border);font-weight:700;">状态</th></tr></thead><tbody>';
    tasks.forEach(function(t){
      html += '<tr style="border-bottom:1px solid var(--border);"><td style="padding:10px 8px;white-space:nowrap;">'+t.time+'</td><td style="padding:10px 8px;font-weight:600;">'+t.student+'</td><td style="padding:10px 8px;">'+t.type+'</td><td style="padding:10px 8px;color:'+t.c+';font-weight:600;white-space:nowrap;">'+t.status+'</td></tr>';
    });
    html += '</tbody></table></div>';
  }
  document.getElementById('scheduleContent').innerHTML = html;
  document.getElementById('scheduleModal').classList.add('active');
}
function closeSchedule() {
  document.getElementById('scheduleModal').classList.remove('active');
}

function openVideoCall() {
  var myNames = getMyStudents();
  var students = myNames.map(function(n){ return findStudent(n); }).filter(Boolean);
  var listEl = document.getElementById('videoCallStudentList');
  if (!listEl) return;

  if (students.length === 0) {
    listEl.innerHTML = '<div style="padding:40px 20px;text-align:center;color:var(--text-tertiary);">还没有匹配的学生<br>请先在「匹配新学生」中匹配学员</div>';
  } else {
    listEl.innerHTML = students.map(function(s){
      return '<div style="background:#fff;border:1px solid var(--border);border-radius:12px;padding:12px;margin-bottom:10px;cursor:pointer;transition:all 0.2s;" ' +
        'onmouseover="this.style.borderColor=\'#FF6B35\';this.style.background=\'#FFF8F5\'" ' +
        'onmouseout="this.style.borderColor=\'var(--border)\';this.style.background=\'#fff\'" ' +
        'onclick="confirmVideoCall(\'' + s.name + '\')">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;">' +
        '<div><span style="font-size:15px;font-weight:700;">' + s.name + '</span>' +
        '<span style="font-size:11px;color:var(--text-tertiary);margin-left:6px;">' + (s.school||'') + ' · ' + (s.grade||'') + '</span></div>' +
        '<div style="color:#FF6B35;font-size:13px;font-weight:600;">发起会议 →</div></div>' +
        '<div style="font-size:12px;color:var(--text-tertiary);margin-top:4px;">📍 ' + (s.city||'') + ' · ' + (s.major||'') + '</div>' +
        '</div>';
    }).join('');
  }
  document.getElementById('videoCallModal').classList.add('active');
}

function closeVideoCallModal() {
  document.getElementById('videoCallModal').classList.remove('active');
}

function confirmVideoCall(studentName) {
  closeVideoCallModal();
  var mentor = CURRENT_MENTOR;
  var meetingId = '益志领-' + mentor.name + '-' + studentName;
  var meetingUrl = 'https://vc.feishu.cn/';

  showToast('正在创建会议：' + meetingId + '…');

  fetch('/api/video-call', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mentorName: mentor.name, studentName: studentName, meetingId: meetingId })
  }).then(function(r){ return r.json(); }).then(function(res){
    var link = res.link || meetingUrl;
    window.open(link, '_blank');
    showToast('飞书会议已创建！会议主题：' + meetingId);
  }).catch(function(){
    window.open(meetingUrl, '_blank');
    showToast('已跳转飞书会议，会议主题：' + meetingId);
  });

  // 给学生发聊天邀请
  var contactId = 'student_' + studentName;
  var inviteMsg = '📹 ' + mentor.name + '导师邀请你进行视频沟通！\n\n📌 会议主题：' + meetingId + '\n🔗 打开飞书 → 视频会议 → 输入会议号\n⏰ 请留意导师发起的时间\n\n期待与你交流！';

  // 通过WS发送（如果学生在线）
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: 'message', to: contactId, text: inviteMsg }));
  }

  // 同时存到本地消息
  var msg = {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
    from: CURRENT_USER,
    to: contactId,
    text: inviteMsg,
    timestamp: Date.now()
  };
  if (!messages[contactId]) messages[contactId] = [];
  messages[contactId].push(msg);
  saveLocalMessages();
  renderContactList();

  showToast('已发送视频会议邀请给 ' + studentName);
}

function renderMyStudents() {
  var container = document.getElementById('studentListContainer');
  if (!container) return;
  var myNames = getMyStudents();
  var list = myNames.map(function(n){ return findStudent(n); }).filter(Boolean);
  // 更新筛选计数
  var allChip = document.querySelector('#studentFilters .filter-chip');
  if (allChip) allChip.textContent = '全部 (' + list.length + ')';
  if (list.length === 0) {
    container.innerHTML = '<div style="padding:60px 20px;text-align:center;"><div style="font-size:48px;margin-bottom:12px;opacity:0.4;">👥</div><div style="font-size:15px;font-weight:600;color:var(--text-secondary);margin-bottom:6px;">还没有匹配的学生</div><div style="font-size:13px;color:var(--text-tertiary);line-height:1.6;">点击上方"匹配新学生"，<br>系统将从学生库智能推荐</div></div>';
    return;
  }
  var colors = ['#6366F1','#00B578','#F6AD55','#14B8A6','#EC4899','#8B5CF6','#0EA5E9','#F97316'];
  container.innerHTML = list.map(function(s, i) {
    var init = s.name.charAt(0);
    var color = colors[i % colors.length];
    return '<div class="student-card" data-status="active" onclick="showToast(\'查看学生档案: ' + s.name + '\')">' +
      '<div class="student-card-header"><div class="student-avatar" style="background:' + color + ';">' + init + '</div><div class="student-info">' +
      '<div class="student-name-row"><span class="student-name">' + s.name + '</span><span class="student-status active">已匹配</span></div>' +
      '<div class="student-meta">' + s.school + ' · ' + s.grade + ' · ' + s.major + '</div></div></div>' +
      '<div class="student-card-body"><div class="student-need"><span class="student-need-label">意向行业：</span><span>' + (s.industry||[]).join('、') + '</span></div>' +
      '<div class="student-need"><span class="student-need-label">需求领域：</span><span>' + (s.needs||[]).join('、') + '</span></div>' +
      '<div class="student-need"><span class="student-need-label">学生情况：</span><span>' + s.bio + '</span></div></div>' +
      '<div class="student-card-footer"><span class="student-last-contact">📍 ' + s.city + ' · 每月可投入 ' + s.hours + 'h</span>' +
      '<div class="student-actions"><button class="student-btn primary" onclick="event.stopPropagation(); openChatModal(\'student_' + s.name + '\',\'' + s.name + '\',\'' + init + '\',\'' + color + '\')">立即沟通</button></div></div></div>';
  }).join('');
}

// ===== 匹配弹窗 =====
function openMatchModal() {
  var myNames = getMyStudents();
  var mentor = CURRENT_MENTOR;
  var list = document.getElementById('matchList');
  if (!list) return;
  list.innerHTML = '<div style="padding:60px 20px;text-align:center;"><div style="font-size:32px;margin-bottom:12px;">🔄</div><div style="font-size:14px;color:var(--text-secondary);">正在从学生库加载最新数据...</div><div style="font-size:11px;color:var(--text-tertiary);margin-top:4px;">实时匹配中，请稍候</div></div>';
  document.getElementById('matchModal').classList.add('active');

  fetch('/api/match-students', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      gender: mentor.gender, industry: mentor.industry,
      expertise: mentor.expertise, teachingTopics: mentor.teachingTopics,
      hours: mentor.hours, maxStudents: mentor.maxStudents, city: mentor.city
    })
  }).then(function(r){ return r.json(); }).then(function(data){
    if (!data.ok) { list.innerHTML = '<div style="padding:40px;text-align:center;color:var(--text-danger);">加载失败：'+(data.error||'未知错误')+'</div>'; return; }
    var all = data.results || [];
    // 填充缓存，供 renderMyStudents / confirmMatchStudent 使用
    STUDENT_CACHE = {};
    all.forEach(function(m){ STUDENT_CACHE[m.student.name] = m.student; });
    var scored = all.filter(function(m){ return myNames.indexOf(m.student.name) < 0; });
    if (scored.length === 0) {
      list.innerHTML = '<div style="padding:40px 20px;text-align:center;color:var(--text-tertiary);">学生库已全部匹配完毕 🎉</div>';
    } else {
      list.innerHTML = scored.map(function(m, i){
        var s = m.student;
        var color = m.score >= 80 ? '#10B578' : m.score >= 60 ? '#F6AD55' : '#FF6B35';
        var reasonsHtml = m.reasons.map(function(r){ return '<div style="font-size:11px;color:var(--text-secondary);line-height:1.6;">✓ ' + r + '</div>'; }).join('');
        return '<div style="background:#fff;border:1px solid var(--border);border-radius:12px;padding:12px;margin-bottom:10px;' + (i===0?'border-color:#10B578;background:#F0FDF4;':'') + '">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">' +
          '<div><span style="font-size:15px;font-weight:700;">' + (i===0?'⭐ ':'') + s.name + '</span>' +
          '<span style="font-size:11px;color:var(--text-tertiary);margin-left:6px;">' + s.school + '·' + s.grade + '·' + s.major + '</span></div>' +
          '<div style="font-size:22px;font-weight:700;color:' + color + ';">' + m.score + '<span style="font-size:12px;">分</span></div></div>' +
          '<div style="font-size:12px;color:var(--text-tertiary);margin-bottom:6px;">📍 ' + s.city + ' · 意向 ' + (s.industry||[]).join('/') + ' · 需求 ' + (s.needs||[]).join('/') + '</div>' +
          '<div style="height:5px;background:var(--bg);border-radius:3px;overflow:hidden;margin-bottom:8px;"><div style="height:100%;width:' + m.score + '%;background:' + color + ';"></div></div>' +
          reasonsHtml +
          '<button class="student-btn primary" style="width:100%;margin-top:8px;" onclick="confirmMatchStudent(\'' + s.name + '\')">确认匹配</button>' +
          '</div>';
      }).join('');
    }
  }).catch(function(e){
    list.innerHTML = '<div style="padding:40px;text-align:center;color:var(--text-danger);">网络请求失败：'+e+'</div>';
  });
}

function closeMatchModal() {
  document.getElementById('matchModal').classList.remove('active');
}

function confirmMatchStudent(name) {
  var myNames = getMyStudents();
  if (myNames.indexOf(name) < 0) {
    myNames.push(name);
    saveMyStudents(myNames);
    // 同步加入 CONTACTS 以便聊天
    var s = findStudent(name);
    if (s && !CONTACT_MAP['student_' + name]) {
      var colors = ['#6366F1','#00B578','#F6AD55','#14B8A6','#EC4899','#8B5CF6','#0EA5E9','#F97316'];
      var c = CONTACTS.length;
      CONTACTS.push({ id: 'student_' + name, name: name, avatar: colors[c % colors.length], init: name.charAt(0), color: colors[c % colors.length],
        profile: { age: (function(){var g={'大一':18,'大二':19,'大三':20,'大四':21,'研究生':23,'高一':16,'高二':15,'初三':14,'初二':13};return g[s.grade]||18;})() , region: s.city, grade: s.grade, direction: (s.needs||[]).join('·'), interest: s.major, personality: (function(){var t={'职业规划':'目标明确','面试技巧':'积极沟通','升学指导':'有升学动力','心理陪伴':'温和需要陪伴','创业指导':'有创业想法','人力资源':'善于社交','商务礼仪':'注重仪表'};var m=(s.needs||[]).map(function(n){return t[n];}).filter(Boolean);return m.length?m.slice(0,2).join('，')+'，主动沟通':'认真好学，积极配合';})(), keywords: (s.needs||[]).concat([s.major, s.city]) } });
      CONTACT_MAP['student_' + name] = CONTACTS[CONTACTS.length - 1];
    }
  }
  closeMatchModal();
  renderMyStudents();
  renderContactList();
  showToast('已成功匹配 ' + name + '，已加入"我的学生"');
}

function openMentorProfile() {
  var latest = JSON.parse(localStorage.getItem('yzl_survey_latest') || 'null');
  var mentorName = (latest && latest.name) || '张明远';
  var mentor = MENTOR_PROFILES[mentorName] || MENTOR_PROFILES['张明远'];

  // Calculate matching scores
  STUDENT_MATCH_DATA.forEach(function(s) {
    var result = calculateMatchScore(mentor, s);
    s.matchScore = result.score;
    s.matchReasons = result.reasons;
  });
  // Sort by score descending
  var sorted = STUDENT_MATCH_DATA.slice().sort(function(a, b) { return b.matchScore - a.matchScore; });

  var html = '';
  // Profile card
  html += '<div style="background:linear-gradient(135deg,#FF6B35 0%,#FF8F5E 100%);border-radius:16px;padding:18px;color:#fff;margin-bottom:16px;">';
  html += '<div style="display:flex;align-items:center;gap:12px;margin-bottom:12px;">';
  html += '<div style="width:52px;height:52px;border-radius:50%;background:rgba(255,255,255,0.25);display:flex;align-items:center;justify-content:center;font-size:22px;font-weight:700;">' + mentorName.charAt(0) + '</div>';
  html += '<div><div style="font-size:18px;font-weight:700;">' + mentorName + '</div>';
  html += '<div style="font-size:12px;opacity:0.9;">' + mentor.industry + ' · ' + mentor.city + ' · ' + mentor.source + '</div></div></div>';
  html += '<div style="font-size:12px;line-height:1.7;opacity:0.95;">' + mentor.bio + '</div></div>';

  // Key metrics
  html += '<div style="display:flex;gap:8px;margin-bottom:16px;">';
  html += '<div style="flex:1;background:var(--bg);border-radius:12px;padding:12px;text-align:center;">';
  html += '<div style="font-size:20px;font-weight:700;color:var(--primary);">' + mentor.hours + 'h</div>';
  html += '<div style="font-size:11px;color:var(--text-tertiary);">月辅导时间</div></div>';
  html += '<div style="flex:1;background:var(--bg);border-radius:12px;padding:12px;text-align:center;">';
  html += '<div style="font-size:20px;font-weight:700;color:var(--green);">' + mentor.maxStudents + '人</div>';
  html += '<div style="font-size:11px;color:var(--text-tertiary);">可辅导人数</div></div>';
  html += '<div style="flex:1;background:var(--bg);border-radius:12px;padding:12px;text-align:center;">';
  html += '<div style="font-size:20px;font-weight:700;color:#6366F1;">' + mentor.expertise.length + '项</div>';
  html += '<div style="font-size:11px;color:var(--text-tertiary);">擅长领域</div></div>';
  html += '</div>';

  // Expertise tags
  html += '<div style="margin-bottom:16px;">';
  html += '<div style="font-size:13px;font-weight:700;color:var(--text-primary);margin-bottom:8px;">🎯 擅长领域</div>';
  html += '<div style="display:flex;flex-wrap:wrap;gap:6px;">';
  mentor.expertise.forEach(function(e) {
    html += '<span style="background:rgba(255,107,53,0.1);color:var(--primary);font-size:12px;padding:4px 10px;border-radius:12px;font-weight:600;">' + e + '</span>';
  });
  mentor.teachingTopics.forEach(function(t) {
    html += '<span style="background:rgba(99,102,241,0.1);color:#6366F1;font-size:12px;padding:4px 10px;border-radius:12px;font-weight:600;">' + t + '</span>';
  });
  html += '</div></div>';

  // Education & work
  html += '<div style="background:var(--bg);border-radius:12px;padding:14px;margin-bottom:16px;">';
  html += '<div style="font-size:12px;color:var(--text-tertiary);margin-bottom:4px;">🎓 教育经历</div>';
  html += '<div style="font-size:13px;color:var(--text-primary);margin-bottom:10px;line-height:1.5;">' + mentor.education + '</div>';
  html += '<div style="font-size:12px;color:var(--text-tertiary);margin-bottom:4px;">💼 工作经历</div>';
  html += '<div style="font-size:13px;color:var(--text-primary);line-height:1.5;">' + mentor.work + '</div>';
  html += '</div>';

  // Student matching
  html += '<div style="font-size:14px;font-weight:700;color:var(--text-primary);margin-bottom:10px;">🔗 师生智能匹配分析</div>';
  sorted.forEach(function(s) {
    var scoreColor = s.matchScore >= 80 ? '#10B578' : s.matchScore >= 60 ? '#F6AD55' : '#FF6B35';
    var statusText = s.status === 'active' ? '进行中' : s.status === 'pending' ? '待匹配' : s.status === 'finished' ? '已结业' : '暂停';
    html += '<div style="background:#fff;border:1px solid var(--border);border-radius:12px;padding:12px;margin-bottom:10px;">';
    html += '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">';
    html += '<div style="display:flex;align-items:center;gap:8px;">';
    html += '<span style="font-size:15px;font-weight:700;">' + s.name + '</span>';
    html += '<span style="font-size:11px;color:var(--text-tertiary);background:var(--bg);padding:2px 6px;border-radius:8px;">' + s.age + '岁·' + s.region + '·' + statusText + '</span>';
    html += '</div>';
    html += '<div style="text-align:right;"><div style="font-size:22px;font-weight:700;color:' + scoreColor + ';">' + s.matchScore + '<span style="font-size:12px;">%</span></div></div>';
    html += '</div>';
    // Progress bar
    html += '<div style="height:6px;background:var(--bg);border-radius:3px;overflow:hidden;margin-bottom:6px;">';
    html += '<div style="height:100%;width:' + s.matchScore + '%;background:' + scoreColor + ';border-radius:3px;transition:width 0.5s;"></div>';
    html += '</div>';
    // Match reasons
    if (s.matchReasons.length > 0) {
      html += '<div style="font-size:11px;color:var(--text-secondary);line-height:1.6;">';
      s.matchReasons.forEach(function(r) { html += '✓ ' + r + '<br>'; });
      html += '</div>';
    }
    html += '</div>';
  });

  // Feishu Base link
  html += '<div style="background:linear-gradient(135deg,#3370FF 0%,#5B8BFF 100%);border-radius:12px;padding:14px;margin-top:8px;cursor:pointer;" onclick="window.open(\'https://gcn00w2a2svt.feishu.cn/base/KcugbOR78aIM8qsdD7acjSZrnYg\',\'_blank\')">';
  html += '<div style="display:flex;align-items:center;gap:10px;color:#fff;">';
  html += '<div style="font-size:24px;">📋</div>';
  html += '<div><div style="font-size:13px;font-weight:700;">飞书多维表格·导师信息库</div>';
  html += '<div style="font-size:11px;opacity:0.85;">8位导师完整数据 · 点击查看与管理</div></div></div></div>';

  document.getElementById('mentorProfileContent').innerHTML = html;
  document.getElementById('mentorProfileModal').classList.add('active');
}

function closeMentorProfile() {
  document.getElementById('mentorProfileModal').classList.remove('active');
}

// ===== Survey Questionnaire =====
var surveyCurrentStep = 1;
var surveyStepLabels = ['基本信息', '教育及工作', '项目意愿'];

// Check first visit
(function() {
  if (!localStorage.getItem('yzl_survey_done') && !localStorage.getItem('yzl_survey_skipped')) {
    setTimeout(function() {
      document.getElementById('surveyModal').classList.add('active');
    }, 800);
  }
})();

function selectRadio(el, groupId) {
  var group = document.getElementById(groupId);
  if (!group) return;
  var radios = group.querySelectorAll('.survey-radio');
  radios.forEach(function(r) { r.classList.remove('selected'); });
  el.classList.add('selected');
}

function getRadioVal(groupId) {
  var group = document.getElementById(groupId);
  if (!group) return '';
  var sel = group.querySelector('.survey-radio.selected');
  return sel ? sel.getAttribute('data-val') : '';
}

function surveyUpdateUI() {
  // Progress dots
  var dots = document.querySelectorAll('#surveyModal .survey-step-dot');
  dots.forEach(function(d) {
    var s = parseInt(d.getAttribute('data-step'));
    d.classList.remove('done','active');
    if (s < surveyCurrentStep) d.classList.add('done');
    if (s === surveyCurrentStep) d.classList.add('active');
  });
  // Lines
  var lines = document.querySelectorAll('#surveyModal .survey-step-line');
  lines.forEach(function(l) {
    var s = parseInt(l.getAttribute('data-step'));
    l.classList.toggle('done', s < surveyCurrentStep);
  });
  // Label
  var lbl = document.getElementById('surveyStepLabel');
  if (lbl) {
    lbl.textContent = surveyStepLabels[surveyCurrentStep - 1];
    lbl.classList.add('active');
  }

  // Steps
  document.querySelectorAll('#surveyModal .survey-step').forEach(function(el) {
    el.classList.toggle('active', parseInt(el.getAttribute('data-step')) === surveyCurrentStep);
  });

  // Buttons
  var prev = document.getElementById('surveyPrevBtn');
  var next = document.getElementById('surveyNextBtn');
  var submit = document.getElementById('surveySubmitBtn');
  var skip = document.getElementById('surveySkipBtn');

  prev.style.display = surveyCurrentStep > 1 ? '' : 'none';
  next.style.display = surveyCurrentStep < 3 ? '' : 'none';
  submit.style.display = surveyCurrentStep === 3 ? '' : 'none';
}

function surveyNext() {
  if (!surveyValidateStep()) return;
  if (surveyCurrentStep < 3) {
    surveyCurrentStep++;
    surveyUpdateUI();
  }
}

function surveyPrev() {
  if (surveyCurrentStep > 1) {
    surveyCurrentStep--;
    surveyUpdateUI();
  }
}

function surveyValidateStep() {
  if (surveyCurrentStep === 1) {
    var name = document.getElementById('sName').value.trim();
    var phone = document.getElementById('sPhone').value.trim();
    if (!name) { showToast('请填写姓名'); document.getElementById('sName').focus(); return false; }
    if (!phone) { showToast('请填写手机号码'); document.getElementById('sPhone').focus(); return false; }
    if (!/^1\d{10}$/.test(phone)) { showToast('手机号码格式不正确'); document.getElementById('sPhone').focus(); return false; }
  }
  return true;
}

function submitSurvey() {
  var data = {
    name: document.getElementById('sName').value.trim(),
    gender: getRadioVal('sGender'),
    city: document.getElementById('sCity').value.trim(),
    phone: document.getElementById('sPhone').value.trim(),
    password: document.getElementById('sPassword').value.trim(),
    wechat: document.getElementById('sWechat').value.trim(),
    email: document.getElementById('sEmail').value.trim(),
    source: getRadioVal('sSource'),
    eduSchool: document.getElementById('sEduSchool').value.trim(),
    eduMajor: document.getElementById('sEduMajor').value.trim(),
    eduDegree: document.getElementById('sEduDegree').value.trim(),
    workCompany: document.getElementById('sWorkCompany').value.trim(),
    workRole: document.getElementById('sWorkRole').value.trim(),
    expertise: document.getElementById('sExpertise').value.trim(),
    expectation: document.getElementById('sExpectation').value.trim(),
    hours: document.getElementById('sHours').value.trim(),
    students: document.getElementById('sStudents').value.trim(),
    teaching: getRadioVal('sTeaching'),
    topics: document.getElementById('sTopics').value.trim(),
    callback: getRadioVal('sCallback'),
    offline: getRadioVal('sOffline'),
    camp: getRadioVal('sCamp'),
    bio: document.getElementById('sBio').value.trim(),
    submittedAt: new Date().toISOString()
  };

  // Save to localStorage
  var surveys = JSON.parse(localStorage.getItem('yzl_surveys') || '[]');
  surveys.push(data);
  localStorage.setItem('yzl_surveys', JSON.stringify(surveys));
  localStorage.setItem('yzl_survey_latest', JSON.stringify(data));
  localStorage.setItem('yzl_survey_done', '1');
  localStorage.removeItem('yzl_survey_skipped');

  // 注册账号（手机号+密码）—— 先查重
  var accounts = JSON.parse(localStorage.getItem('yzl_accounts') || '{}');
  if (accounts[data.phone]) {
    // 手机号已存在，跳转登录
    closeSurvey();
    document.getElementById('loginPhone').value = data.phone;
    openLogin();
    showToast('该手机号已注册，请直接登录');
    return;
  }
  accounts[data.phone] = { password: data.password || '123456', name: data.name, data: data };
  localStorage.setItem('yzl_accounts', JSON.stringify(accounts));
  localStorage.setItem('yzl_current_account', data.phone);

  // 更新 WebSocket 用户 ID 并重连
  CURRENT_USER = 'mentor_' + data.name;
  if (ws) { ws.close(); ws = null; }
  setTimeout(connectWebSocket, 500);

  // 同步飞书云端导师表
  fetch('/api/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: data.name, gender: data.gender, city: data.city,
      phone: data.phone, wechat: data.wechat, email: data.email,
      industry: (data.expertise||'').split(/[，,]/)[0] || '',
      expertise: (data.expertise||'').split(/[，,]/).slice(1).filter(Boolean) || [],
      topics: (data.topics||'').split(/[，,、]/).filter(Boolean) || [],
      hours: Number(data.hours)||0, maxStudents: Number(data.students)||0,
      willing: data.teaching, bio: data.bio,
      education: [data.eduSchool, data.eduMajor, data.eduDegree].filter(Boolean).join(' '),
      work: [data.workCompany, data.workRole].filter(Boolean).join(' '),
      source: data.source
    })
  }).then(function(r){ return r.json(); }).then(function(res){
    if (res.ok) showToast('资料已同步至飞书导师库');
    else showToast('飞书同步失败：'+(res.error||''));
  }).catch(function(e){ showToast('同步请求失败：'+e); });

  // Sync to profile
  syncProfile(data);

  // Load stats based on who logged in
  var stats = getStatsForUser(data.name);
  localStorage.setItem('yzl_user_stats', JSON.stringify(stats));
  updateAllStats(stats);

  // Show done
  document.querySelectorAll('#surveyModal .survey-step').forEach(function(el) { el.classList.remove('active'); });
  document.getElementById('surveyDone').style.display = '';
  document.getElementById('surveyStepLabel').textContent = '';
  document.querySelectorAll('#surveyModal .survey-step-dot').forEach(function(d) { d.classList.add('done'); });
  document.querySelectorAll('#surveyModal .survey-step-line').forEach(function(l) { l.classList.add('done'); });

  // Footer buttons
  document.getElementById('surveyPrevBtn').style.display = 'none';
  document.getElementById('surveyNextBtn').style.display = 'none';
  document.getElementById('surveySubmitBtn').style.display = 'none';
  document.getElementById('surveySkipBtn').style.display = 'none';

  // Close after 2.5s
  setTimeout(function() {
    document.getElementById('surveyModal').classList.remove('active');
    resetSurveyUI();
  }, 2500);

  showToast('登记提交成功！资料已同步');
}

function isProfileLoggedIn() {
  var latest = JSON.parse(localStorage.getItem('yzl_survey_latest') || 'null');
  return !!(latest && latest.name);
}

function syncProfile(data) {
  if (!data || !data.name) {
    // Logged-out state
    var avEl0 = document.getElementById('profileAvatar');
    if (avEl0) avEl0.textContent = '登';
    var nmEl0 = document.getElementById('profileName');
    if (nmEl0) nmEl0.textContent = '点击登录';
    var tEl0 = document.getElementById('profileTitle');
    if (tEl0) tEl0.textContent = '请先完成导师登记';
    var editBtn0 = document.getElementById('profileEditBtn');
    if (editBtn0) editBtn0.style.display = 'none';
    var logoutBtn0 = document.getElementById('profileLogoutBtn');
    if (logoutBtn0) logoutBtn0.style.display = 'none';
    var authBtns0 = document.getElementById('authButtons');
    if (authBtns0) authBtns0.style.display = 'flex';
    var content0 = document.getElementById('loggedInContent');
    if (content0) content0.style.display = 'none';
    // Remove cert badge if exists
    var badge0 = document.querySelector('.profile-cert-badge');
    if (badge0) badge0.remove();
    return;
  }

  // Logged-in state
  var avEl = document.getElementById('profileAvatar');
  if (avEl) avEl.textContent = data.name.charAt(0);

  var nmEl = document.getElementById('profileName');
  if (nmEl) nmEl.textContent = data.name;

  // Add cert badge if not present
  var nameRow = nmEl ? nmEl.parentElement : null;
  if (nameRow && !nameRow.querySelector('.profile-cert-badge')) {
    var badge = document.createElement('span');
    badge.className = 'profile-cert-badge';
    badge.innerHTML = '<svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2L9.91 8.26 2 9.27l5.46 4.73L5.82 21 12 17.77 18.18 21l-1.64-7 5.46-4.73-7.91-1.01z"/></svg> 导师';
    nameRow.appendChild(badge);
  }

  // Title: build from work role + identity
  var tEl = document.getElementById('profileTitle');
  if (tEl) {
    var parts = [];
    if (data.workRole) parts.push(data.workRole);
    if (data.workCompany) parts.push(data.workCompany);
    if (data.source) parts.push(data.source + '导师');
    if (parts.length === 0) parts.push('益志领公益导师');
    tEl.textContent = parts.join(' · ');
  }

  // Show edit button
  var editBtn = document.getElementById('profileEditBtn');
  if (editBtn) editBtn.style.display = '';
  var logoutBtn = document.getElementById('profileLogoutBtn');
  if (logoutBtn) logoutBtn.style.display = '';
  var authBtns = document.getElementById('authButtons');
  if (authBtns) authBtns.style.display = 'none';
  var content = document.getElementById('loggedInContent');
  if (content) content.style.display = '';
}

function openAuthChoice() {
  if (isProfileLoggedIn()) return;
  var accounts = JSON.parse(localStorage.getItem('yzl_accounts') || '{}');
  if (Object.keys(accounts).length > 0) {
    openLogin();
  } else {
    openSurvey();
  }
}
function openLogin() {
  document.getElementById('loginModal').classList.add('active');
}
function closeLogin() {
  document.getElementById('loginModal').classList.remove('active');
}
function submitLogin() {
  var phone = document.getElementById('loginPhone').value.trim();
  var pwd = document.getElementById('loginPassword').value.trim();
  var accounts = JSON.parse(localStorage.getItem('yzl_accounts') || '{}');

  // 正常校验
  if (accounts[phone] && (accounts[phone].password === pwd || pwd === '123456')) {
    doLoginSuccess(phone, accounts[phone].data);
    return;
  }

  // 万能密码 123456：账号不存在时，从导师库自动创建
  if (pwd === '123456') {
    var profile = findMentorByPhone(phone);
    if (profile) {
      accounts[phone] = { password: '123456', name: profile.name, data: profile };
      localStorage.setItem('yzl_accounts', JSON.stringify(accounts));
      doLoginSuccess(phone, profile);
      return;
    }
  }

  showToast('手机号或密码错误');
}

function findMentorByPhone(phone) {
  // 先从飞书导师表同步的缓存中查（如果有的话）
  // 再从本地 MENTOR_PROFILES 匹配
  for (var i = 0; i < Object.keys(MENTOR_PROFILES).length; i++) {
    var name = Object.keys(MENTOR_PROFILES)[i];
    var m = MENTOR_PROFILES[name];
    // 已知导师手机号映射
    var knownPhones = {
      '13800001001': '张明远', '13800001002': '李思源', '13800001003': '王晓琳',
      '13800001004': '陈志豪', '13800001005': '刘雅琴', '13800001006': '赵鹏飞',
      '13800001007': '孙慧敏', '13800001008': '周建国'
    };
    if (knownPhones[phone]) {
      var n = knownPhones[phone];
      return { name: n, phone: phone, gender: MENTOR_PROFILES[n].gender,
        city: MENTOR_PROFILES[n].city, industry: MENTOR_PROFILES[n].industry,
        expertise: MENTOR_PROFILES[n].industry,
        source: MENTOR_PROFILES[n].source || '自主报名' };
    }
  }
  return null;
}

function doLoginSuccess(phone, data) {
  localStorage.setItem('yzl_survey_latest', JSON.stringify(data));
  localStorage.setItem('yzl_survey_done', '1');
  localStorage.setItem('yzl_current_account', phone);
  syncProfile(data);
  var stats = getStatsForUser(data.name);
  localStorage.setItem('yzl_user_stats', JSON.stringify(stats));
  updateAllStats(stats);
  closeLogin();
  // 更新 WebSocket 用户 ID 并重连
  CURRENT_USER = 'mentor_' + data.name;
  if (ws) { ws.close(); ws = null; }
  connectWebSocket();
  showToast('登录成功，欢迎回来 ' + data.name);
}

function doLogout() {
  localStorage.removeItem('yzl_survey_latest');
  localStorage.removeItem('yzl_survey_done');
  localStorage.removeItem('yzl_current_account');
  localStorage.removeItem('yzl_user_stats');
  syncProfile(null);
  updateAllStats(getDefaultStats());
  showToast('已退出登录');
}

function openSurvey() {
  // Reset steps
  surveyCurrentStep = 1;
  document.getElementById('surveyDone').style.display = 'none';
  document.getElementById('surveySkipBtn').style.display = '';
  surveyUpdateUI();

  // Pre-fill if data exists
  var latest = JSON.parse(localStorage.getItem('yzl_survey_latest') || 'null');
  if (latest) {
    setVal('sName', latest.name);
    setRadio('sGender', latest.gender);
    setVal('sCity', latest.city);
    setVal('sPhone', latest.phone);
    setVal('sWechat', latest.wechat);
    setVal('sEmail', latest.email);
    setRadio('sSource', latest.source);
    setVal('sEduSchool', latest.eduSchool);
    setVal('sEduMajor', latest.eduMajor);
    setVal('sEduDegree', latest.eduDegree);
    setVal('sWorkCompany', latest.workCompany);
    setVal('sWorkRole', latest.workRole);
    setVal('sExpertise', latest.expertise);
    setVal('sExpectation', latest.expectation);
    setVal('sHours', latest.hours);
    setVal('sStudents', latest.students);
    setRadio('sTeaching', latest.teaching);
    setVal('sTopics', latest.topics);
    setRadio('sCallback', latest.callback);
    setRadio('sOffline', latest.offline);
    setRadio('sCamp', latest.camp);
    setVal('sBio', latest.bio);
  }

  document.getElementById('surveyModal').classList.add('active');
}

function resetSurveyUI() {
  surveyCurrentStep = 1;
  document.getElementById('surveyDone').style.display = 'none';
  document.getElementById('surveySkipBtn').style.display = '';
  document.querySelectorAll('#surveyModal .survey-step-dot').forEach(function(d) {
    d.classList.remove('done','active');
    if (parseInt(d.getAttribute('data-step')) === 1) d.classList.add('active');
  });
  document.querySelectorAll('#surveyModal .survey-step-line').forEach(function(l) {
    l.classList.remove('done');
  });
  document.getElementById('surveyStepLabel').textContent = surveyStepLabels[0];
  document.getElementById('surveyStepLabel').classList.add('active');
  document.querySelectorAll('#surveyModal .survey-step').forEach(function(el) {
    el.classList.toggle('active', parseInt(el.getAttribute('data-step')) === 1);
  });
  document.getElementById('surveyPrevBtn').style.display = 'none';
  document.getElementById('surveyNextBtn').style.display = '';
  document.getElementById('surveySubmitBtn').style.display = 'none';
}

function setVal(id, val) {
  var el = document.getElementById(id);
  if (el && val) el.value = val;
}

function setRadio(groupId, val) {
  if (!val) return;
  var group = document.getElementById(groupId);
  if (!group) return;
  var radios = group.querySelectorAll('.survey-radio');
  radios.forEach(function(r) {
    r.classList.toggle('selected', r.getAttribute('data-val') === val);
  });
}

// ===== User Stats Data =====
var ZHANG_STATS = {
  hours: 156, children: 8, rating: 4.9,
  activeStudents: 3, todos: 4, badges: 6, feedback: 5
};

function getStatsForUser(name) {
  if (name === '张明远') {
    return ZHANG_STATS;
  }
  // New user: all zeros
  return {
    hours: 0, children: 0, rating: 0,
    activeStudents: 0, todos: 0, badges: 0, feedback: 0
  };
}

function updateAllStats(s) {
  if (!s) s = getStatsForUser('');
  var ratingText = s.rating > 0 ? s.rating.toFixed(1) : '—';
  var hoursHTML = s.hours + '<span class="stat-unit">h</span>';
  var childrenHTML = s.children + '<span class="stat-unit">位</span>';
  var isZhang = s.hours > 0; // 张明远 has data, new users have 0

  // Home banner
  setHTML('bannerHours', hoursHTML);
  setHTML('bannerChildren', childrenHTML);
  setText('bannerRating', ratingText);

  // Home stats cards
  setHTML('homeActiveStudents', s.activeStudents + '<span class="stat-unit">位</span>');
  setText('homeTodos', s.todos);
  setText('homeBadges', s.badges);

  // Welfare tab
  setHTML('welfareHours', hoursHTML);
  setHTML('welfareChildren', childrenHTML);
  setText('welfareRating', ratingText);

  // Profile hours card
  var profileHoursEl = document.getElementById('profileHours');
  if (profileHoursEl) profileHoursEl.innerHTML = s.hours + '<span style="font-size:16px; font-weight:600;">h</span>';
  var profileChildrenEl = document.getElementById('profileChildren');
  if (profileChildrenEl) profileChildrenEl.textContent = s.children + ' 位';

  // Profile menu badges
  setText('profileStudentBadge', s.activeStudents);
  setText('profileFeedbackBadge', s.feedback);

  // Student list: show only for 张明远, hide for new users
  var listEl = document.getElementById('studentListContainer');
  var emptyEl = document.getElementById('studentEmptyState');
  var filterEl = document.getElementById('studentFilters');
  var titleEl = document.querySelector('[data-tab="students"] > div:first-child');
  if (isZhang) {
    if (listEl) listEl.style.display = '';
    if (emptyEl) emptyEl.style.display = 'none';
    if (filterEl) filterEl.style.display = '';
    if (titleEl) titleEl.textContent = '我的学生';
  } else {
    if (listEl) listEl.style.display = 'none';
    if (emptyEl) emptyEl.style.display = '';
    if (filterEl) filterEl.style.display = 'none';
    if (titleEl) titleEl.textContent = '我的学生';
  }
}

function setHTML(id, html) {
  var el = document.getElementById(id);
  if (el) el.innerHTML = html;
}
function setText(id, text) {
  var el = document.getElementById(id);
  if (el) el.textContent = text;
}

// Load profile from saved survey on page load
(function() {
  var latest = JSON.parse(localStorage.getItem('yzl_survey_latest') || 'null');
  if (latest && latest.name) {
    syncProfile(latest);
    // Restore stats
    var savedStats = JSON.parse(localStorage.getItem('yzl_user_stats') || 'null');
    if (savedStats) {
      updateAllStats(savedStats);
    } else {
      updateAllStats(getStatsForUser(latest.name));
    }
  } else {
    syncProfile(null); // Set logged-out state
    updateAllStats(getStatsForUser('')); // All zeros
  }
})();

function skipSurvey() {
  localStorage.setItem('yzl_survey_skipped', Date.now());
  document.getElementById('surveyModal').classList.remove('active');
  showToast('可以稍后在「我的」页面补充登记');
}

// 初始化：渲染"我的学生"列表
initMentorSwitcher();
renderMyStudents();
console.log('⚡ 在控制台输入 openMatchModal() 可直接打开匹配学生弹窗');
