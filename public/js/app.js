/* 站点逻辑：视图切换、评论、记录、用户管理（数据全部来自服务器） */
(function () {
  const API = window.ZineApi;
  let user = null;

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function fmtDateTime(ts) {
    const d = new Date(ts);
    if (isNaN(d.getTime())) return '';
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
      ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function fmtCreated(v) {
    if (!v) return '未知';
    const d = new Date(v);
    return isNaN(d.getTime()) ? String(v) : fmtDateTime(d.getTime());
  }
  function setMsg(node, text, ok) {
    if (!node) return;
    node.textContent = text || '';
    node.classList.toggle('ok', !!ok);
  }

  const recordFormEl = document.getElementById('recordForm');
  const recordNoteEl = document.getElementById('recordNote');

  /* ---------- 评论 ---------- */
  async function renderComments(container, itemId, onChange) {
    container.innerHTML = '';
    let comments = [];
    try {
      const res = await API.comments(itemId);
      comments = res.comments || [];
    } catch (e) {
      container.appendChild(el('p', 'cmt-empty', '评论没加载出来：' + e.message));
      return;
    }

    if (!comments.length) {
      container.appendChild(el('p', 'cmt-empty', '还没有评论，说两句吧。'));
    } else {
      const list = el('ul', 'cmt-list');
      comments.forEach(function (c, idx) {
        const li = el('li');
        li.appendChild(el('div', 'avatar', String(c.user || '?').slice(0, 1).toUpperCase()));

        const body = el('div', 'cmt-body');
        const head = el('div', 'cmt-head');
        head.appendChild(el('b', '', c.user || '匿名'));
        head.appendChild(el('time', '', fmtDateTime(c.ts)));
        body.appendChild(head);
        body.appendChild(el('div', 'cmt-text', c.text));
        li.appendChild(body);

        if (user && user.role === 'admin') {
          const del = el('button', 'cmt-del', '删除');
          del.type = 'button';
          del.addEventListener('click', async function () {
            try {
              await API.deleteComment(itemId, idx);
              await renderComments(container, itemId, onChange);
              if (onChange) onChange();
            } catch (e) {
              alert(e.message);
            }
          });
          li.appendChild(del);
        }
        list.appendChild(li);
      });
      container.appendChild(list);
    }

    const form = el('form', 'cmt-form');
    const input = document.createElement('input');
    input.type = 'text';
    input.maxLength = 200;
    input.placeholder = '写点评论…';
    input.setAttribute('aria-label', '评论内容');
    const btn = el('button', 'btn small', '发表');
    btn.type = 'submit';
    form.appendChild(input);
    form.appendChild(btn);
    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) { input.focus(); return; }
      btn.disabled = true;
      try {
        await API.addComment(itemId, text);
        await renderComments(container, itemId, onChange);
        if (onChange) onChange();
      } catch (err) {
        alert(err.message);
      } finally {
        btn.disabled = false;
      }
    });
    container.appendChild(form);
  }

  /* ---------- 文字 ---------- */
  async function renderWords() {
    const wrap = $('#view-words');
    wrap.innerHTML = '';
    wrap.appendChild(el('p', 'note', '示例文章，替换 js/data.js 里的内容就是你的文字。'));

    let counts = {};
    try {
      counts = (await API.commentCounts()).counts || {};
    } catch (e) { /* 数量拿不到不影响阅读 */ }

    SITE_DATA.articles.forEach(function (a) {
      const post = el('article', 'post');
      post.appendChild(el('div', 'post-meta', a.date + ' · ' + a.tag));
      post.appendChild(el('h2', '', a.title));
      post.appendChild(el('p', 'excerpt', a.excerpt));

      const body = el('div', 'post-body');
      body.hidden = true;
      a.body.forEach(function (t) { body.appendChild(el('p', '', t)); });
      post.appendChild(body);

      const actions = el('div', 'post-actions');
      const toggle = el('button', 'linkbtn', '展开阅读');
      toggle.type = 'button';
      actions.appendChild(toggle);
      const count = el('span', 'meta-count', '评论 ' + (counts[a.id] || 0));
      actions.appendChild(count);
      post.appendChild(actions);

      const cm = el('div', 'comments');
      cm.hidden = true;
      post.appendChild(cm);

      toggle.addEventListener('click', function () {
        body.hidden = !body.hidden;
        cm.hidden = body.hidden;
        toggle.textContent = body.hidden ? '展开阅读' : '收起';
        if (!body.hidden && !cm.dataset.loaded) {
          cm.dataset.loaded = '1';
          renderComments(cm, a.id, async function () {
            try {
              const fresh = (await API.commentCounts()).counts || {};
              count.textContent = '评论 ' + (fresh[a.id] || 0);
            } catch (e) { /* ignore */ }
          });
        }
      });

      wrap.appendChild(post);
    });
  }

  /* ---------- 摄影 ---------- */
  function renderPhotos() {
    const gallery = $('#gallery');
    gallery.innerHTML = '';
    SITE_DATA.photos.forEach(function (p) {
      const card = el('button', 'photo');
      card.type = 'button';
      card.setAttribute('aria-label', '查看照片：' + p.title);
      card.appendChild(el('div', 'thumb ' + p.g));
      const cap = el('div', 'ph-cap');
      cap.appendChild(el('b', '', p.title));
      cap.appendChild(el('span', '', p.date));
      card.appendChild(cap);
      card.addEventListener('click', function () { openPhoto(p); });
      gallery.appendChild(card);
    });
  }

  function openPhoto(p) {
    openModal(function (body) {
      body.appendChild(el('div', 'modal-photo ' + p.g));
      body.appendChild(el('h2', '', p.title));
      body.appendChild(el('p', 'ph-meta', p.date + ' · 示例图片'));
      body.appendChild(el('p', 'ph-text', p.text));
      const cm = el('div', 'comments');
      body.appendChild(cm);
      renderComments(cm, p.id, null);
    });
  }

  /* ---------- 记录 ---------- */
  async function renderRecords() {
    const list = $('#records');
    const isAdmin = !!user && user.role === 'admin';

    if (isAdmin) {
      if (!recordFormEl.parentNode) recordNoteEl.parentNode.insertBefore(recordFormEl, recordNoteEl);
      recordFormEl.hidden = false;
      recordNoteEl.hidden = true;
    } else {
      if (recordFormEl.parentNode) recordFormEl.parentNode.removeChild(recordFormEl);
      recordNoteEl.hidden = false;
    }

    list.innerHTML = '';
    let records = [];
    try {
      records = (await API.records()).records || [];
    } catch (e) {
      list.appendChild(el('li', 'cmt-empty', '记录没加载出来：' + e.message));
      return;
    }

    if (!records.length) {
      list.appendChild(el('li', 'cmt-empty', '还没有记录。'));
      return;
    }

    records.forEach(function (r) {
      const li = el('li', 'record');
      const head = el('div', 'rec-head');
      head.appendChild(el('h3', '', r.title));
      head.appendChild(el('time', '', fmtDateTime(r.ts)));
      head.appendChild(el('span', 'rec-author', r.author));
      li.appendChild(head);
      li.appendChild(el('p', '', r.body));

      const cm = el('div', 'comments');
      li.appendChild(cm);
      renderComments(cm, r.id, null);

      if (user && user.role === 'admin') {
        const acts = el('div', 'rec-actions');
        const del = el('button', 'btn danger', '删除');
        del.type = 'button';
        del.addEventListener('click', async function () {
          if (del.dataset.armed !== '1') {
            del.dataset.armed = '1';
            del.textContent = '确认删除';
            setTimeout(function () {
              del.dataset.armed = '0';
              del.textContent = '删除';
            }, 3000);
            return;
          }
          try {
            await API.deleteRecord(r.id);
            await renderRecords();
          } catch (e) {
            alert(e.message);
          }
        });
        acts.appendChild(del);
        li.appendChild(acts);
      }
      list.appendChild(li);
    });
  }

  /* ---------- 用户管理 ---------- */
  async function renderAdmin() {
    const wrap = $('#view-admin');
    wrap.innerHTML = '';

    let data;
    try {
      data = await API.users();
    } catch (e) {
      wrap.appendChild(el('p', 'note', '用户列表没加载出来：' + e.message));
      return;
    }

    const users = data.users || [];
    const stats = data.stats || { users: 0, comments: 0, records: 0 };

    const statBox = el('div', 'stats');
    [
      ['注册用户', stats.users + ' 人'],
      ['评论', stats.comments + ' 条'],
      ['记录', stats.records + ' 条']
    ].forEach(function (pair) {
      const s = el('div', 'stat');
      s.appendChild(el('span', '', pair[0]));
      s.appendChild(el('b', '', pair[1]));
      statBox.appendChild(s);
    });
    wrap.appendChild(statBox);

    const tableWrap = el('div', 'table-wrap');
    const table = document.createElement('table');
    const thead = document.createElement('thead');
    const htr = document.createElement('tr');
    ['用户名', '角色', '注册时间', '评论数', '操作'].forEach(function (t) {
      htr.appendChild(el('th', '', t));
    });
    thead.appendChild(htr);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    users
      .slice()
      .sort(function (a, b) { return a.username === 'thh' ? -1 : b.username === 'thh' ? 1 : 0; })
      .forEach(function (u) {
        const tr = document.createElement('tr');
        tr.appendChild(el('td', '', u.username));

        const roleTd = document.createElement('td');
        roleTd.appendChild(el('span', 'tag' + (u.role === 'admin' ? ' admin' : ''), u.role === 'admin' ? '管理员' : '浏览评论'));
        tr.appendChild(roleTd);

        tr.appendChild(el('td', 'mono', fmtCreated(u.createdAt)));
        tr.appendChild(el('td', 'mono', String(u.comments || 0)));

        const opTd = el('td');
        if (u.id === user.id) {
          opTd.appendChild(el('span', 'note', '当前账号'));
        } else if (u.role === 'admin') {
          opTd.appendChild(el('span', 'note', '管理员'));
        } else {
          const del = el('button', 'btn danger', '删除');
          del.type = 'button';
          del.addEventListener('click', async function () {
            if (del.dataset.armed !== '1') {
              del.dataset.armed = '1';
              del.textContent = '确认删除';
              setTimeout(function () {
                del.dataset.armed = '0';
                del.textContent = '删除';
              }, 3000);
              return;
            }
            try {
              await API.deleteUser(u.id);
              await renderAdmin();
            } catch (e) {
              alert(e.message);
            }
          });
          opTd.appendChild(del);
        }
        tr.appendChild(opTd);
        tbody.appendChild(tr);
      });

    table.appendChild(tbody);
    tableWrap.appendChild(table);
    wrap.appendChild(tableWrap);
    wrap.appendChild(el('p', 'privacy-note', '只有管理员能看到这张表；其他用户登录后只能浏览内容和发表评论。'));
  }

  /* ---------- 视图切换 ---------- */
  const VIEWS = {
    words: { title: '文字', sub: '写下来，才算发生过。' },
    photos: { title: '摄影', sub: '走路时按下的那些画面。' },
    game: { title: '小游戏', sub: '贪吃蛇：方向键控制，空格暂停。' },
    records: { title: '记录', sub: '一条一条，攒成日子。' },
    admin: { title: '用户管理', sub: '只有管理员能看到注册信息。' }
  };

  function switchView(name) {
    if (!VIEWS[name]) name = 'words';
    if (name === 'admin' && (!user || user.role !== 'admin')) name = 'words';

    $all('.view').forEach(function (v) {
      v.hidden = v.id !== 'view-' + name;
    });
    $all('.navitem').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-view') === name);
    });

    $('#viewTitle').textContent = VIEWS[name].title;
    $('#viewSub').textContent = VIEWS[name].sub;
    closeDrawer();

    if (name === 'records') renderRecords();
    if (name === 'admin') renderAdmin();

    if (window.SnakeGame) {
      if (name === 'game') window.SnakeGame.onShow();
      else window.SnakeGame.onHide();
    }
  }

  /* ---------- 抽屉 ---------- */
  function openDrawer() {
    $('#sidebar').classList.add('open');
    $('#scrim').hidden = false;
  }
  function closeDrawer() {
    $('#sidebar').classList.remove('open');
    $('#scrim').hidden = true;
  }

  /* ---------- 弹层 ---------- */
  function openModal(build) {
    const modal = $('#modal');
    const body = $('#modalBody');
    body.innerHTML = '';
    build(body);
    modal.hidden = false;
    document.body.style.overflow = 'hidden';
    $('#modalClose').focus();
  }
  function closeModal() {
    const modal = $('#modal');
    if (modal.hidden) return;
    modal.hidden = true;
    $('#modalBody').innerHTML = '';
    document.body.style.overflow = '';
  }

  /* ---------- 登录 / 注册 ---------- */
  function activateTab(name) {
    const isLogin = name === 'login';
    $all('.tab').forEach(function (t) {
      const on = t.getAttribute('data-tab') === name;
      t.classList.toggle('active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    $('#loginForm').hidden = !isLogin;
    $('#registerForm').hidden = isLogin;
  }

  function showAuth() {
    user = null;
    window.ZineUser = null;
    $('#appView').hidden = true;
    $('#authView').hidden = false;
    activateTab('login');
    setMsg($('#netMsg'), '');
    closeDrawer();
    closeModal();
    document.body.style.overflow = '';
  }

  async function showApp(me) {
    user = me || await API.me();
    if (!user) { showAuth(); return; }
    window.ZineUser = user;

    $('#authView').hidden = true;
    $('#appView').hidden = false;
    $('#whoName').textContent = user.username;
    $('#whoRole').textContent = user.role === 'admin' ? '管理员' : '浏览者';
    $('[data-admin]').hidden = user.role !== 'admin';

    await renderWords();
    renderPhotos();
    await renderRecords();
    if (user.role === 'admin') await renderAdmin();
    switchView('words');
  }

  function wireAuth() {
    $all('.tab').forEach(function (tab) {
      tab.addEventListener('click', function () {
        activateTab(tab.getAttribute('data-tab'));
        setMsg($('#loginMsg'), '');
        setMsg($('#regMsg'), '');
      });
    });

    $('#loginForm').addEventListener('submit', async function (e) {
      e.preventDefault();
      const f = e.target;
      const name = f.elements.username.value.trim();
      const pass = f.elements.password.value;
      const msg = $('#loginMsg');
      if (!name || !pass) { setMsg(msg, '用户名和密码都要填。'); return; }

      const submit = f.querySelector('button[type=submit]');
      submit.disabled = true;
      try {
        await API.login(name, pass);
        f.reset();
        setMsg(msg, '');
        setMsg($('#netMsg'), '');
        await showApp();
      } catch (err) {
        setMsg(msg, err.message);
        setMsg($('#netMsg'), err.status === 0 ? err.message : '');
      } finally {
        submit.disabled = false;
      }
    });

    $('#registerForm').addEventListener('submit', async function (e) {
      e.preventDefault();
      const f = e.target;
      const name = f.elements.username.value;
      const pass = f.elements.password.value;
      const pass2 = f.elements.password2.value;
      const msg = $('#regMsg');

      if (pass !== pass2) { setMsg(msg, '两次输入的密码不一致。'); return; }

      const submit = f.querySelector('button[type=submit]');
      submit.disabled = true;
      try {
        await API.register(name, pass);
        f.reset();
        setMsg(msg, '');
        setMsg($('#netMsg'), '');
        await showApp();
      } catch (err) {
        setMsg(msg, err.message);
        setMsg($('#netMsg'), err.status === 0 ? err.message : '');
      } finally {
        submit.disabled = false;
      }
    });

    $('#logoutBtn').addEventListener('click', async function () {
      try { await API.logout(); } catch (e) { /* 已经掉线也照常回登录页 */ }
      showAuth();
      setMsg($('#loginMsg'), '已退出登录。', true);
    });
  }

  function wireNav() {
    $('#menuBtn').addEventListener('click', openDrawer);
    $('#closeSide').addEventListener('click', closeDrawer);
    $('#scrim').addEventListener('click', closeDrawer);

    $all('.navitem').forEach(function (b) {
      b.addEventListener('click', function () {
        switchView(b.getAttribute('data-view'));
      });
    });

    $('#recordForm').addEventListener('submit', async function (e) {
      e.preventDefault();
      const f = e.target;
      const title = f.elements.title.value.trim();
      const body = f.elements.body.value.trim();
      const msg = $('#recordMsg');
      if (!title) { setMsg(msg, '给这条记录起个标题。'); return; }
      if (!body) { setMsg(msg, '内容还没写。'); return; }

      const submit = f.querySelector('button[type=submit]');
      submit.disabled = true;
      try {
        await API.addRecord(title, body);
        f.reset();
        setMsg(msg, '已经记下了。', true);
        await renderRecords();
      } catch (err) {
        setMsg(msg, err.message);
      } finally {
        submit.disabled = false;
      }
    });

    $('#modalClose').addEventListener('click', closeModal);
    $('.modal-scrim').addEventListener('click', closeModal);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { closeModal(); closeDrawer(); }
    });
  }

  /* ---------- 初始化 ---------- */
  (async function init() {
    wireAuth();
    wireNav();
    try {
      const me = await API.me();
      if (me) await showApp(me);
      else showAuth();
    } catch (e) {
      showAuth();
      setMsg($('#netMsg'), e.message);
    }
  })();
})();