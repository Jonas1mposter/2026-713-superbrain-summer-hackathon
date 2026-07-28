/* ============================================
   WorkBuddy Duo v2 - Application Logic
   支持手机号登录、云端同步、WebSocket 实时推送
   ============================================ */

(function () {
  'use strict';

  /* ===== Config ===== */
  var WS_PATH = '/ws';
  var PRIORITY_LABELS = { high: '🔴 高', medium: '🟡 中', low: '🟢 低' };

  /* ===== State ===== */
  var state = {
    token: null,
    currentUser: null,
    users: [],
    tasks: [],
    notes: [],
    currentNoteId: null,
    filter: 'all',
    editingTaskId: null,
    searchQuery: '',
    currentView: 'tasks',
    noteSaveTimer: null,
    ws: null,
    wsRetryTimer: null
  };

  /* ===== Auth ===== */
  var Auth = {
    init: function () {
      state.token = localStorage.getItem('wbd_token');
    },

    isLoggedIn: function () {
      return !!state.token;
    },

    login: function (token, user) {
      state.token = token;
      state.currentUser = user;
      localStorage.setItem('wbd_token', token);
    },

    logout: function () {
      state.token = null;
      state.currentUser = null;
      localStorage.removeItem('wbd_token');
      if (state.ws) { try { state.ws.close(); } catch (e) {} }
      state.ws = null;
      if (state.wsRetryTimer) clearTimeout(state.wsRetryTimer);
      document.getElementById('loginOverlay').style.display = 'flex';
      document.getElementById('appContainer').style.display = 'none';
      document.getElementById('loginStep1').style.display = 'block';
      document.getElementById('loginStep2').style.display = 'none';
      document.getElementById('loginLoading').style.display = 'none';
    },

    showLoginStep: function (step) {
      document.getElementById('loginStep1').style.display = step === 1 ? 'block' : 'none';
      document.getElementById('loginStep2').style.display = step === 2 ? 'block' : 'none';
      document.getElementById('loginLoading').style.display = step === 'loading' ? 'block' : 'none';
    }
  };

  /* ===== API Client ===== */
  var API = {
    request: async function (path, options) {
      options = options || {};
      var headers = options.headers || {};
      headers['Content-Type'] = 'application/json';
      if (state.token) headers['Authorization'] = 'Bearer ' + state.token;

      try {
        var res = await fetch(path, {
          method: options.method || 'GET',
          headers: headers,
          body: options.body ? JSON.stringify(options.body) : undefined
        });

        if (res.status === 401) {
          Auth.logout();
          throw new Error('unauthorized');
        }

        var data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Request failed');
        }
        return data;
      } catch (e) {
        if (e.message === 'unauthorized') throw e;
        if (e.message === 'Failed to fetch') {
          throw new Error('无法连接服务器，请确保服务已启动');
        }
        throw e;
      }
    },

    /* Auth */
    sendCode: function (phone) {
      return API.request('/api/auth/send-code', { method: 'POST', body: { phone: phone } });
    },
    verifyCode: function (phone, code) {
      return API.request('/api/auth/verify', { method: 'POST', body: { phone: phone, code: code } });
    },
    getMe: function () {
      return API.request('/api/auth/me');
    },
    updateMe: function (data) {
      return API.request('/api/auth/me', { method: 'PUT', body: data });
    },

    /* Users */
    getUsers: function () {
      return API.request('/api/users');
    },

    /* Tasks */
    getTasks: function () {
      return API.request('/api/tasks');
    },
    createTask: function (data) {
      return API.request('/api/tasks', { method: 'POST', body: data });
    },
    updateTask: function (id, data) {
      return API.request('/api/tasks/' + id, { method: 'PUT', body: data });
    },
    deleteTask: function (id) {
      return API.request('/api/tasks/' + id, { method: 'DELETE' });
    },

    /* Notes */
    getNotes: function () {
      return API.request('/api/notes');
    },
    createNote: function (data) {
      return API.request('/api/notes', { method: 'POST', body: data });
    },
    updateNote: function (id, data) {
      return API.request('/api/notes/' + id, { method: 'PUT', body: data });
    },
    deleteNote: function (id) {
      return API.request('/api/notes/' + id, { method: 'DELETE' });
    }
  };

  /* ===== WebSocket ===== */
  function connectWS() {
    if (state.ws && state.ws.readyState === WebSocket.OPEN) return;

    var protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    var url = protocol + '//' + location.host + WS_PATH;

    try {
      state.ws = new WebSocket(url);

      state.ws.onopen = function () {
        updateSyncedBadge(true);
        if (state.wsRetryTimer) { clearTimeout(state.wsRetryTimer); state.wsRetryTimer = null; }
      };

      state.ws.onmessage = function (e) {
        try {
          var data = JSON.parse(e.data);
          if (data.type === 'heartbeat') return;
          // Reload data from server
          reloadData();
        } catch (err) {}
      };

      state.ws.onclose = function () {
        updateSyncedBadge(false);
        // Reconnect after 3s
        if (!state.token) return;
        state.wsRetryTimer = setTimeout(connectWS, 3000);
      };

      state.ws.onerror = function () {
        // Will trigger onclose
      };
    } catch (e) {
      updateSyncedBadge(false);
      state.wsRetryTimer = setTimeout(connectWS, 5000);
    }
  }

  function updateSyncedBadge(synced) {
    var badge = document.getElementById('syncedBadge');
    if (!badge) return;
    var dot = badge.querySelector('.status-dot');
    badge.querySelector('span:last-child').textContent = synced ? '已同步' : '同步中...';
    dot.classList.toggle('synced', synced);
  }

  /* ===== Utility ===== */
  function escapeHtml(text) {
    if (!text) return '';
    var div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  function formatTime(ts) {
    if (!ts) return '';
    var diff = Date.now() - ts;
    if (diff < 60000) return '刚刚';
    if (diff < 3600000) return Math.floor(diff / 60000) + '分钟前';
    if (diff < 86400000) return Math.floor(diff / 3600000) + '小时前';
    if (diff < 604800000) return Math.floor(diff / 86400000) + '天前';
    var d = new Date(ts);
    return (d.getMonth() + 1) + '月' + d.getDate() + '日';
  }

  function formatDate(dateStr) {
    if (!dateStr) return '';
    var d = new Date(dateStr);
    return (d.getMonth() + 1) + '/' + d.getDate();
  }

  function isOverdue(dateStr) {
    if (!dateStr) return false;
    var today = new Date();
    today.setHours(0, 0, 0, 0);
    var due = new Date(dateStr);
    due.setHours(0, 0, 0, 0);
    return due < today;
  }

  function getUserById(id) {
    if (!id) return { name: '未分配', avatar: '?', color: '#94a3b8' };
    for (var i = 0; i < state.users.length; i++) {
      if (state.users[i].id === id) return state.users[i];
    }
    return { name: id.slice(-4) || '用户', avatar: '?', color: '#94a3b8' };
  }

  /* ===== Data Loading ===== */
  async function reloadData() {
    try {
      var tasks = await API.getTasks();
      state.tasks = Array.isArray(tasks) ? tasks : [];
    } catch (e) {
      console.error('Load tasks error:', e);
    }

    try {
      var notes = await API.getNotes();
      state.notes = Array.isArray(notes) ? notes : [];
      // Keep currentNoteId if still valid
      if (state.currentNoteId && !state.notes.find(function (n) { return n.id === state.currentNoteId; })) {
        state.currentNoteId = state.notes.length > 0 ? state.notes[0].id : null;
      }
    } catch (e) {
      console.error('Load notes error:', e);
    }

    try {
      var users = await API.getUsers();
      state.users = Array.isArray(users) ? users : [];
    } catch (e) {
      console.error('Load users error:', e);
    }

    renderAll();
  }

  function getUserColor(i) {
    var colors = ['#3b82f6', '#f59e0b', '#10b981', '#8b5cf6', '#ec4899'];
    return colors[i % colors.length];
  }

  /* ===== Task Management ===== */
  async function createTask(data) {
    try {
      await API.createTask(data);
      showToast('任务已创建', 'success');
      await reloadData();
    } catch (e) {
      showToast('创建失败: ' + e.message, 'error');
    }
  }

  async function updateTask(id, data) {
    try {
      await API.updateTask(id, data);
      showToast('任务已更新', 'success');
      await reloadData();
    } catch (e) {
      showToast('更新失败: ' + e.message, 'error');
    }
  }

  async function deleteTask(id) {
    try {
      await API.deleteTask(id);
      showToast('任务已删除', 'info');
      await reloadData();
    } catch (e) {
      showToast('删除失败: ' + e.message, 'error');
    }
  }

  async function moveTask(id, newStatus) {
    try {
      await API.updateTask(id, { status: newStatus });
      // Silent reload, no toast
      var tasks = await API.getTasks();
      state.tasks = Array.isArray(tasks) ? tasks : [];
      renderTasks();
    } catch (e) {
      console.error('Move task error:', e);
    }
  }

  function findTask(id) {
    for (var i = 0; i < state.tasks.length; i++) {
      if (state.tasks[i].id === id) return state.tasks[i];
    }
    return null;
  }

  /* ===== Note Management ===== */
  async function createNote() {
    try {
      var note = await API.createNote({ title: '新建笔记', content: '' });
      state.currentNoteId = note.id;
      await reloadData();
      renderNoteEditor();
      var titleInput = document.getElementById('noteTitle');
      if (titleInput) { titleInput.focus(); titleInput.select(); }
    } catch (e) {
      showToast('创建笔记失败: ' + e.message, 'error');
    }
  }

  async function updateNote(id, data, silent) {
    try {
      await API.updateNote(id, data);
      if (!silent) await reloadData();
      updateNoteMeta();
    } catch (e) {
      console.error('Update note error:', e);
    }
  }

  async function deleteNote(id) {
    try {
      await API.deleteNote(id);
      if (state.currentNoteId === id) {
        state.currentNoteId = state.notes.length > 0 ? state.notes[0].id : null;
      }
      showToast('笔记已删除', 'info');
      await reloadData();
      renderNoteEditor();
    } catch (e) {
      showToast('删除笔记失败: ' + e.message, 'error');
    }
  }

  function findNote(id) {
    for (var i = 0; i < state.notes.length; i++) {
      if (state.notes[i].id === id) return state.notes[i];
    }
    return null;
  }

  function getFilteredNotes() {
    if (!state.searchQuery) return state.notes;
    var q = state.searchQuery.toLowerCase();
    return state.notes.filter(function (n) {
      return (n.title || '').toLowerCase().indexOf(q) !== -1 ||
             (n.content || '').toLowerCase().indexOf(q) !== -1;
    });
  }

  /* ===== Rendering: Header ===== */
  function renderHeader() {
    if (!state.currentUser) return;
    var avatarEl = document.getElementById('currentUserAvatar');
    var nameEl = document.getElementById('currentUserName');
    if (avatarEl) {
      avatarEl.textContent = state.currentUser.avatar || state.currentUser.name.charAt(0);
      avatarEl.style.background = state.currentUser.color || '#6366f1';
    }
    if (nameEl) nameEl.textContent = state.currentUser.name;
  }

  /* ===== Rendering: Tasks ===== */
  function renderTasks() {
    renderFilterBar();
    var statuses = ['todo', 'doing', 'done'];
    var filtered = state.tasks || [];

    if (state.filter !== 'all') {
      filtered = filtered.filter(function (t) { return t.assignee === state.filter; });
    }

    statuses.forEach(function (status) {
      var listEl = document.getElementById('list-' + status);
      var countEl = document.getElementById('count-' + status);
      if (!listEl) return;

      var statusTasks = filtered.filter(function (t) { return t.status === status; });
      if (countEl) countEl.textContent = statusTasks.length;

      if (statusTasks.length === 0) {
        listEl.innerHTML = '<div class="empty-state" style="padding:30px 10px;"><div class="empty-icon" style="font-size:28px;">📭</div><p style="font-size:12px;color:var(--text-muted);">暂无任务</p></div>';
      } else {
        listEl.innerHTML = statusTasks.map(renderTaskCard).join('');
      }
    });

    bindTaskCardEvents();
  }

  function renderFilterBar() {
    var bar = document.getElementById('filterBar');
    if (!bar) return;

    var html = '<button class="filter-btn' + (state.filter === 'all' ? ' active' : '') + '" data-filter="all">全部</button>';
    (state.users || []).forEach(function (u) {
      html += '<button class="filter-btn' + (state.filter === u.id ? ' active' : '') + '" data-filter="' + u.id + '">' +
        '<span class="mini-avatar" style="background:' + (u.color || '#94a3b8') + '">' + (u.avatar || u.name.charAt(0)) + '</span>' +
        u.name + '</button>';
    });
    bar.innerHTML = html;

    // Bind filter clicks
    bar.querySelectorAll('.filter-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.filter = this.getAttribute('data-filter');
        renderTasks();
      });
    });
  }

  function renderTaskCard(task) {
    var user = getUserById(task.assignee);
    var overdue = task.status !== 'done' && isOverdue(task.dueDate);
    var dueText = task.dueDate ? formatDate(task.dueDate) : '';

    return '<div class="task-card priority-' + task.priority + (task.status === 'done' ? ' done' : '') + '" ' +
           'data-task-id="' + task.id + '" draggable="true">' +
      '<div class="task-card-header">' +
        '<div class="task-title">' + escapeHtml(task.title) + '</div>' +
        '<span class="task-priority ' + task.priority + '">' + PRIORITY_LABELS[task.priority] + '</span>' +
      '</div>' +
      (task.description ? '<div class="task-desc">' + escapeHtml(task.description) + '</div>' : '') +
      '<div class="task-card-footer">' +
        '<div class="task-assignee">' +
          '<span class="mini-avatar" style="background:' + user.color + '">' + user.avatar + '</span>' +
          '<span>' + user.name + '</span>' +
        '</div>' +
        (dueText ? '<div class="task-due' + (overdue ? ' overdue' : '') + '">📅 ' + dueText + '</div>' : '') +
      '</div>' +
    '</div>';
  }

  /* ===== Rendering: Notes ===== */
  function renderNotes() {
    var listEl = document.getElementById('noteList');
    if (!listEl) return;

    var notes = getFilteredNotes();

    if (notes.length === 0) {
      listEl.innerHTML = '<div class="empty-state" style="padding:30px 10px;"><div class="empty-icon" style="font-size:28px;">📝</div><p style="font-size:12px;color:var(--text-muted);">' + (state.searchQuery ? '未找到匹配笔记' : '暂无笔记') + '</p></div>';
      return;
    }

    listEl.innerHTML = notes.map(function (note) {
      var user = getUserById(note.lastEditedBy);
      var isActive = note.id === state.currentNoteId;
      var preview = (note.content || '').replace(/[#*`>\-\[\]\(\)]/g, '').substring(0, 50);

      return '<div class="note-item' + (isActive ? ' active' : '') + '" data-note-id="' + note.id + '">' +
        '<div class="note-item-title">' + escapeHtml(note.title || '无标题') + '</div>' +
        (preview ? '<div class="note-item-preview">' + escapeHtml(preview) + '</div>' : '') +
        '<div class="note-item-meta">' +
          '<span class="mini-avatar" style="background:' + user.color + ';width:14px;height:14px;font-size:8px;">' + user.avatar + '</span>' +
          '<span>' + formatTime(note.lastEditedAt) + '</span>' +
        '</div>' +
      '</div>';
    }).join('');

    // Bind note item clicks
    var items = listEl.querySelectorAll('.note-item');
    items.forEach(function (item) {
      item.addEventListener('click', function () {
        var id = this.getAttribute('data-note-id');
        state.currentNoteId = id;
        renderNotes();
        renderNoteEditor();
      });
    });
  }

  function renderNoteEditor() {
    var editorArea = document.getElementById('noteEditorArea');
    var emptyState = document.getElementById('noteEmptyState');
    var note = state.currentNoteId ? findNote(state.currentNoteId) : null;

    if (!note) {
      if (editorArea) editorArea.style.display = 'none';
      if (emptyState) emptyState.style.display = 'flex';
      return;
    }

    if (editorArea) editorArea.style.display = 'flex';
    if (emptyState) emptyState.style.display = 'none';

    var titleInput = document.getElementById('noteTitle');
    var contentInput = document.getElementById('noteContent');
    var previewEl = document.getElementById('notePreview');

    if (titleInput) titleInput.value = note.title || '';
    if (contentInput) contentInput.value = note.content || '';

    renderNotePreview(note.content);
    updateNoteMeta(note);
  }

  function renderNotePreview(content) {
    var previewEl = document.getElementById('notePreview');
    if (!previewEl) return;
    if (typeof marked !== 'undefined') {
      try {
        previewEl.innerHTML = marked.parse(content || '');
      } catch (e) {
        previewEl.innerHTML = '<p>' + escapeHtml(content || '') + '</p>';
      }
    } else {
      previewEl.innerHTML = '<p>' + escapeHtml(content || '') + '</p>';
    }
  }

  function updateNoteMeta(note) {
    var metaEl = document.getElementById('noteMeta');
    if (!metaEl) return;
    if (!note) {
      note = state.currentNoteId ? findNote(state.currentNoteId) : null;
    }
    if (!note) { metaEl.innerHTML = ''; return; }
    var user = getUserById(note.lastEditedBy);
    metaEl.innerHTML = '由 <span style="color:' + user.color + ';font-weight:600;">' + user.name + '</span> 编辑 · ' + formatTime(note.lastEditedAt);
  }

  /* ===== Rendering: All ===== */
  function renderAll() {
    renderHeader();
    renderTasks();
    renderNotes();
    renderNoteEditor();
    populateAssigneeOptions();
  }

  function populateAssigneeOptions() {
    var select = document.getElementById('taskAssignee');
    if (!select) return;
    var html = '';
    (state.users || []).forEach(function (u) {
      var selected = u.id === (state.editingTaskId ? findTask(state.editingTaskId).assignee : state.currentUser.id);
      html += '<option value="' + u.id + '"' + (selected ? ' selected' : '') + '>' + u.name + '</option>';
    });
    select.innerHTML = html;
  }

  /* ===== Task Modal ===== */
  function openTaskModal(status, taskId) {
    var modal = document.getElementById('taskModal');
    var titleEl = document.getElementById('taskModalTitle');
    var titleInput = document.getElementById('taskTitle');
    var descInput = document.getElementById('taskDesc');
    var dueDateInput = document.getElementById('taskDueDate');
    var deleteBtn = document.getElementById('taskDeleteBtn');

    populateAssigneeOptions();

    if (taskId) {
      var task = findTask(taskId);
      if (!task) return;
      state.editingTaskId = taskId;
      titleEl.textContent = '编辑任务';
      titleInput.value = task.title;
      descInput.value = task.description || '';
      dueDateInput.value = task.dueDate || '';
      deleteBtn.style.display = 'block';

      // Set assignee and priority
      var assigneeSelect = document.getElementById('taskAssignee');
      var prioritySelect = document.getElementById('taskPriority');
      if (assigneeSelect) assigneeSelect.value = task.assignee;
      if (prioritySelect) prioritySelect.value = task.priority;
    } else {
      state.editingTaskId = null;
      titleEl.textContent = '新建任务';
      titleInput.value = '';
      descInput.value = '';
      dueDateInput.value = '';
      deleteBtn.style.display = 'none';

      var aSel = document.getElementById('taskAssignee');
      var pSel = document.getElementById('taskPriority');
      if (aSel) aSel.value = state.currentUser.id;
      if (pSel) pSel.value = 'medium';
    }

    modal.setAttribute('data-status', status || 'todo');
    modal.classList.add('show');
    setTimeout(function () { titleInput.focus(); }, 100);
  }

  function closeTaskModal() {
    document.getElementById('taskModal').classList.remove('show');
    state.editingTaskId = null;
  }

  function saveTaskFromModal() {
    var titleInput = document.getElementById('taskTitle');
    var title = titleInput.value.trim();

    if (!title) {
      showToast('请输入任务标题', 'error');
      titleInput.focus();
      return;
    }

    var data = {
      title: title,
      description: document.getElementById('taskDesc').value.trim(),
      assignee: document.getElementById('taskAssignee').value,
      priority: document.getElementById('taskPriority').value,
      dueDate: document.getElementById('taskDueDate').value
    };

    if (state.editingTaskId) {
      updateTask(state.editingTaskId, data);
    } else {
      var modal = document.getElementById('taskModal');
      data.status = modal.getAttribute('data-status') || 'todo';
      createTask(data);
    }

    closeTaskModal();
  }

  /* ===== Confirm Modal ===== */
  var confirmCallback = null;

  function showConfirm(message, callback) {
    var modal = document.getElementById('confirmModal');
    document.getElementById('confirmMessage').textContent = message;
    confirmCallback = callback;
    modal.classList.add('show');
  }

  function closeConfirm() {
    document.getElementById('confirmModal').classList.remove('show');
    confirmCallback = null;
  }

  /* ===== Toast ===== */
  function showToast(message, type) {
    type = type || 'info';
    var container = document.getElementById('toastContainer');
    var icons = { success: '✅', info: 'ℹ️', error: '⚠️' };

    var toast = document.createElement('div');
    toast.className = 'toast ' + type;
    toast.innerHTML = '<span class="toast-icon">' + (icons[type] || icons.info) + '</span><span>' + escapeHtml(message) + '</span>';
    container.appendChild(toast);

    setTimeout(function () {
      toast.classList.add('fade-out');
      setTimeout(function () {
        if (toast.parentNode) toast.parentNode.removeChild(toast);
      }, 300);
    }, 2500);
  }

  /* ===== View Switching ===== */
  function switchView(viewName) {
    state.currentView = viewName;
    document.querySelectorAll('.tab').forEach(function (tab) {
      tab.classList.toggle('active', tab.getAttribute('data-view') === viewName);
    });
    document.querySelectorAll('.view').forEach(function (view) {
      view.classList.remove('active');
    });
    var viewEl = document.getElementById(viewName + 'View');
    if (viewEl) viewEl.classList.add('active');
  }

  /* ===== Drag and Drop ===== */
  var draggedTaskId = null;

  function bindDragAndDrop() {
    var board = document.getElementById('kanbanBoard');
    if (!board) return;

    board.addEventListener('dragstart', function (e) {
      var card = e.target.closest('.task-card');
      if (!card) return;
      draggedTaskId = card.getAttribute('data-task-id');
      card.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', draggedTaskId);
    });

    board.addEventListener('dragend', function (e) {
      var card = e.target.closest('.task-card');
      if (card) card.classList.remove('dragging');
      draggedTaskId = null;
      document.querySelectorAll('.task-list').forEach(function (list) {
        list.classList.remove('drag-over');
      });
    });

    board.addEventListener('dragover', function (e) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      var list = e.target.closest('.task-list');
      if (list) {
        document.querySelectorAll('.task-list').forEach(function (l) { l.classList.remove('drag-over'); });
        list.classList.add('drag-over');
      }
    });

    board.addEventListener('dragleave', function (e) {
      var list = e.target.closest('.task-list');
      if (list && !list.contains(e.relatedTarget)) {
        list.classList.remove('drag-over');
      }
    });

    board.addEventListener('drop', function (e) {
      e.preventDefault();
      var list = e.target.closest('.task-list');
      if (!list || !draggedTaskId) return;
      var newStatus = list.getAttribute('data-status');
      moveTask(draggedTaskId, newStatus);
      list.classList.remove('drag-over');
    });
  }

  /* ===== Event Binding ===== */
  function bindTaskCardEvents() {
    document.querySelectorAll('.task-card').forEach(function (card) {
      card.addEventListener('click', function () {
        var id = this.getAttribute('data-task-id');
        var status = this.closest('.kanban-column').getAttribute('data-status');
        openTaskModal(status, id);
      });
    });
  }

  function bindAppEvents() {
    // Tab switching
    document.querySelectorAll('.tab').forEach(function (tab) {
      tab.addEventListener('click', function () {
        switchView(this.getAttribute('data-view'));
      });
    });

    // Logout
    document.getElementById('logoutBtn').addEventListener('click', function () {
      showConfirm('确定要退出登录吗？', function () {
        Auth.logout();
      });
    });

    // Add task buttons
    document.querySelectorAll('.add-task-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        openTaskModal(this.getAttribute('data-status'));
      });
    });

    // Task modal
    document.getElementById('taskModalClose').addEventListener('click', closeTaskModal);
    document.getElementById('taskCancelBtn').addEventListener('click', closeTaskModal);
    document.getElementById('taskSaveBtn').addEventListener('click', saveTaskFromModal);
    document.getElementById('taskDeleteBtn').addEventListener('click', function () {
      if (!state.editingTaskId) return;
      showConfirm('确定要删除这个任务吗？', function () {
        deleteTask(state.editingTaskId);
        closeTaskModal();
      });
    });
    document.getElementById('taskModal').addEventListener('click', function (e) {
      if (e.target === this) closeTaskModal();
    });

    // Confirm modal
    document.getElementById('confirmCancelBtn').addEventListener('click', closeConfirm);
    document.getElementById('confirmOkBtn').addEventListener('click', function () {
      if (confirmCallback) confirmCallback();
      closeConfirm();
    });
    document.getElementById('confirmModal').addEventListener('click', function (e) {
      if (e.target === this) closeConfirm();
    });

    // Keyboard
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        closeTaskModal();
        closeConfirm();
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        var taskModal = document.getElementById('taskModal');
        if (taskModal.classList.contains('show')) saveTaskFromModal();
      }
    });

    // Notes
    document.getElementById('addNoteBtn').addEventListener('click', createNote);
    document.getElementById('noteSearch').addEventListener('input', function () {
      state.searchQuery = this.value.trim();
      renderNotes();
    });

    var noteTitle = document.getElementById('noteTitle');
    noteTitle.addEventListener('input', function () {
      if (!state.currentNoteId) return;
      var note = findNote(state.currentNoteId);
      if (!note) return;
      note.title = this.value;
      debouncedNoteSave();
      renderNotes();
    });

    var noteContent = document.getElementById('noteContent');
    noteContent.addEventListener('input', function () {
      if (!state.currentNoteId) return;
      var note = findNote(state.currentNoteId);
      if (!note) return;
      note.content = this.value;
      renderNotePreview(this.value);
      debouncedNoteSave();
      renderNotes();
    });

    document.getElementById('deleteNoteBtn').addEventListener('click', function () {
      if (!state.currentNoteId) return;
      showConfirm('确定要删除这条笔记吗？', function () {
        deleteNote(state.currentNoteId);
      });
    });

    bindDragAndDrop();
  }

  function debouncedNoteSave() {
    if (state.noteSaveTimer) clearTimeout(state.noteSaveTimer);
    state.noteSaveTimer = setTimeout(function () {
      var note = state.currentNoteId ? findNote(state.currentNoteId) : null;
      if (note) {
        updateNote(note.id, { title: note.title, content: note.content }, true);
      }
    }, 800);
  }

  /* ===== Login Flow ===== */
  function bindLoginEvents() {
    var phoneInput = document.getElementById('loginPhone');
    var codeInput = document.getElementById('loginCode');
    var sendBtn = document.getElementById('sendCodeBtn');
    var verifyBtn = document.getElementById('verifyCodeBtn');
    var backBtn = document.getElementById('backToPhoneBtn');
    var demoBadge = document.getElementById('loginDemoBadge');

    // Phone input validation
    if (phoneInput) {
      phoneInput.addEventListener('input', function () {
        var val = this.value.replace(/\D/g, '');
        this.value = val;
        sendBtn.disabled = val.length !== 11;
      });
    }

    // Code input validation
    if (codeInput) {
      codeInput.addEventListener('input', function () {
        var val = this.value.replace(/\D/g, '');
        this.value = val;
        verifyBtn.disabled = val.length !== 6;
      });
    }

    // Send code
    if (sendBtn) {
      sendBtn.addEventListener('click', async function () {
        var phone = phoneInput.value.trim();
        if (phone.length !== 11) return;

        sendBtn.disabled = true;
        sendBtn.textContent = '发送中...';

        try {
          var result = await API.sendCode(phone);
          // Show demo code
          if (result.demoCode) {
            demoBadge.innerHTML = '💡 <span class="login-demo-code">' + result.demoCode + '</span><small>演示模式 · 60秒有效</small>';
            demoBadge.classList.add('show');
          }
          document.getElementById('loginPhoneDisplay').textContent = phone;
          Auth.showLoginStep(2);
          codeInput.value = '';
          codeInput.focus();
          verifyBtn.disabled = true;
        } catch (e) {
          showToast(e.message, 'error');
          sendBtn.disabled = false;
        }

        sendBtn.textContent = '获取验证码';
        // Cooldown
        setTimeout(function () {
          if (phoneInput.value.trim().length === 11) sendBtn.disabled = false;
        }, 60000);
      });
    }

    // Verify code
    if (verifyBtn) {
      verifyBtn.addEventListener('click', async function () {
        var phone = phoneInput.value.trim();
        var code = codeInput.value.trim();

        if (code.length !== 6) return;
        verifyBtn.disabled = true;
        Auth.showLoginStep('loading');

        try {
          var result = await API.verifyCode(phone, code);
          Auth.login(result.token, result.user);
          await initApp();
        } catch (e) {
          Auth.showLoginStep(2);
          verifyBtn.disabled = false;
          showToast(e.message, 'error');
          codeInput.value = '';
          codeInput.focus();
        }
      });
    }

    // Back button
    if (backBtn) {
      backBtn.addEventListener('click', function () {
        Auth.showLoginStep(1);
        demoBadge.classList.remove('show');
        sendBtn.disabled = phoneInput.value.trim().length !== 11;
      });
    }

    // Enter key support
    phoneInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !sendBtn.disabled) sendBtn.click();
    });
    codeInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !verifyBtn.disabled) verifyBtn.click();
    });
  }

  /* ===== Init App ===== */
  async function initApp() {
    try {
      // Verify token and get user
      var user = await API.getMe();
      state.currentUser = user;
      state.filter = 'all';

      // Load data
      await reloadData();

      // Show app
      document.getElementById('loginOverlay').style.display = 'none';
      document.getElementById('appContainer').style.display = 'block';

      // Connect WebSocket
      connectWS();

      // Render
      renderAll();
    } catch (e) {
      // Token invalid, show login
      Auth.logout();
    }
  }

  /* ===== Bootstrap ===== */
  function init() {
    Auth.init();
    bindLoginEvents();
    bindAppEvents();

    if (Auth.isLoggedIn()) {
      initApp().catch(function () {
        Auth.logout();
      });
    } else {
      document.getElementById('loginOverlay').style.display = 'flex';
      document.getElementById('appContainer').style.display = 'none';
      Auth.showLoginStep(1);
      // Auto-enable send button if phone filled (browser autofill)
      var phoneInput = document.getElementById('loginPhone');
      if (phoneInput && phoneInput.value.trim().length === 11) {
        document.getElementById('sendCodeBtn').disabled = false;
      }
    }
  }

  // Start when DOM ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
