/* 前端接口封装：所有数据都来自服务器，账号和评论不再存在浏览器里 */
(function () {
  async function req(path, options) {
    const opts = Object.assign({ credentials: 'same-origin', headers: { Accept: 'application/json' } }, options || {});
    if (opts.body) opts.headers['Content-Type'] = 'application/json';

    let res;
    try {
      res = await fetch(path, opts);
    } catch (e) {
      const err = new Error('连不上服务器，请确认服务已经启动、地址没有写错。');
      err.status = 0;
      throw err;
    }

    let data = null;
    try { data = await res.json(); } catch (e) { /* 非 JSON 响应 */ }

    if (!res.ok) {
      const err = new Error((data && data.error) || ('请求失败（' + res.status + '）'));
      err.status = res.status;
      throw err;
    }
    return data || {};
  }

  window.ZineApi = {
    me: async function () {
      try { return (await req('/api/me')).user; }
      catch (e) {
        if (e.status === 401) return null;
        throw e;
      }
    },
    login: function (username, password) {
      return req('/api/login', { method: 'POST', body: JSON.stringify({ username: username, password: password }) });
    },
    register: function (username, password) {
      return req('/api/register', { method: 'POST', body: JSON.stringify({ username: username, password: password }) });
    },
    logout: function () {
      return req('/api/logout', { method: 'POST' });
    },
    comments: function (item) {
      return req('/api/comments?item=' + encodeURIComponent(item));
    },
    commentCounts: function () {
      return req('/api/comment-counts');
    },
    addComment: function (item, text) {
      return req('/api/comments', { method: 'POST', body: JSON.stringify({ item: item, text: text }) });
    },
    deleteComment: function (item, index) {
      return req('/api/comments?item=' + encodeURIComponent(item) + '&index=' + index, { method: 'DELETE' });
    },
    records: function () {
      return req('/api/records');
    },
    addRecord: function (title, body) {
      return req('/api/records', { method: 'POST', body: JSON.stringify({ title: title, body: body }) });
    },
    deleteRecord: function (id) {
      return req('/api/records/' + encodeURIComponent(id), { method: 'DELETE' });
    },
    users: function () {
      return req('/api/users');
    },
    deleteUser: function (id) {
      return req('/api/users/' + encodeURIComponent(id), { method: 'DELETE' });
    }
  };
})();