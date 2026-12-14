/* 贪吃蛇：Canvas 绘制，键盘 / 方向键 / 触摸滑动都能玩 */
(function () {
  var canvas = document.getElementById('snake');
  if (!canvas) return;
  var ctx = canvas.getContext('2d');
  var SIZE = 440;
  var CELL = 20;
  var COLS = SIZE / CELL;
  var ROWS = SIZE / CELL;

  var scoreEl = document.getElementById('score');
  var bestEl = document.getElementById('best');
  var btn = document.getElementById('gameBtn');
  var hint = document.querySelector('#view-game .hint');

  var state = 'idle'; // idle | running | paused | over
  var snake = [];
  var dir = { x: 1, y: 0 };
  var nextDir = { x: 1, y: 0 };
  var food = { x: 5, y: 5 };
  var score = 0;
  var best = 0;
  var timer = null;

  var DIRS = {
    up: { x: 0, y: -1 },
    down: { x: 0, y: 1 },
    left: { x: -1, y: 0 },
    right: { x: 1, y: 0 }
  };
  var KEYMAP = {
    ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
    w: 'up', a: 'left', s: 'down', d: 'right',
    W: 'up', A: 'left', S: 'down', D: 'right'
  };

  function currentName() {
    return (window.ZineUser && window.ZineUser.username) || '';
  }
  function bestMap() {
    try { return JSON.parse(localStorage.getItem('zine.best.v1') || '{}') || {}; }
    catch (e) { return {}; }
  }
  function loadBest() {
    return bestMap()[currentName()] || 0;
  }
  function saveBest(v) {
    var m = bestMap();
    m[currentName()] = v;
    try { localStorage.setItem('zine.best.v1', JSON.stringify(m)); } catch (e) { /* ignore */ }
  }

  function updateScores() {
    scoreEl.textContent = score;
    bestEl.textContent = best;
  }

  function placeFood() {
    var free = [];
    for (var x = 0; x < COLS; x++) {
      for (var y = 0; y < ROWS; y++) {
        var hit = snake.some(function (s) { return s.x === x && s.y === y; });
        if (!hit) free.push({ x: x, y: y });
      }
    }
    food = free.length ? free[Math.floor(Math.random() * free.length)] : { x: 0, y: 0 };
  }

  function draw() {
    ctx.fillStyle = '#fbfaf5';
    ctx.fillRect(0, 0, SIZE, SIZE);

    ctx.fillStyle = 'rgba(25,26,28,.07)';
    for (var x = 0; x <= COLS; x++) {
      for (var y = 0; y <= ROWS; y++) {
        ctx.fillRect(x * CELL - 0.5, y * CELL - 0.5, 1, 1);
      }
    }

    ctx.beginPath();
    ctx.arc(food.x * CELL + CELL / 2, food.y * CELL + CELL / 2, CELL / 2 - 4, 0, Math.PI * 2);
    ctx.fillStyle = '#a8442a';
    ctx.fill();

    snake.forEach(function (seg, i) {
      ctx.fillStyle = i === 0 ? '#2f5d50' : '#5b8172';
      ctx.fillRect(seg.x * CELL + 1.5, seg.y * CELL + 1.5, CELL - 3, CELL - 3);
    });

    if (state === 'idle') overlay('贪吃蛇', '点“开始”，或用方向键先动起来');
    if (state === 'paused') overlay('已暂停', '按空格或点“继续”');
    if (state === 'over') overlay('游戏结束', '得分 ' + score + ' · 点“重来”再来一局');
  }

  function overlay(title, sub) {
    ctx.fillStyle = 'rgba(251,250,245,.82)';
    ctx.fillRect(0, 0, SIZE, SIZE);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#191a1c';
    ctx.font = '600 24px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText(title, SIZE / 2, 202);
    if (sub) {
      ctx.fillStyle = '#6a6d72';
      ctx.font = '15px "PingFang SC","Microsoft YaHei",sans-serif';
      ctx.fillText(sub, SIZE / 2, 238);
    }
  }

  function speed() {
    return Math.max(85, 150 - Math.floor(score / 2) * 4);
  }

  function reset() {
    clearTimeout(timer);
    snake = [{ x: 8, y: 10 }, { x: 7, y: 10 }, { x: 6, y: 10 }];
    dir = { x: 1, y: 0 };
    nextDir = { x: 1, y: 0 };
    score = 0;
    state = 'idle';
    placeFood();
    updateScores();
    btn.textContent = '开始';
    draw();
  }

  function startNew(startDir) {
    reset();
    if (startDir) { dir = startDir; nextDir = startDir; }
    state = 'running';
    btn.textContent = '暂停';
    draw();
    timer = setTimeout(tick, speed());
  }

  function tick() {
    if (state !== 'running') return;

    dir = nextDir;
    var head = { x: snake[0].x + dir.x, y: snake[0].y + dir.y };

    if (head.x < 0 || head.y < 0 || head.x >= COLS || head.y >= ROWS) { end(); return; }
    for (var i = 0; i < snake.length - 1; i++) {
      if (snake[i].x === head.x && snake[i].y === head.y) { end(); return; }
    }

    snake.unshift(head);
    if (head.x === food.x && head.y === food.y) {
      score += 1;
      updateScores();
      placeFood();
    } else {
      snake.pop();
    }

    draw();
    timer = setTimeout(tick, speed());
  }

  function end() {
    clearTimeout(timer);
    state = 'over';
    btn.textContent = '重来';
    if (score > best) {
      best = score;
      saveBest(best);
      updateScores();
    }
    draw();
  }

  function pause() {
    if (state !== 'running') return;
    clearTimeout(timer);
    state = 'paused';
    btn.textContent = '继续';
    draw();
  }

  function resume() {
    if (state !== 'paused') return;
    state = 'running';
    btn.textContent = '暂停';
    draw();
    timer = setTimeout(tick, speed());
  }

  function toggle() {
    if (state === 'idle') startNew();
    else if (state === 'running') pause();
    else if (state === 'paused') resume();
    else startNew();
  }

  function setDir(name) {
    var d = DIRS[name];
    if (!d) return;
    if (state === 'over') return;
    if (state === 'idle') { startNew(d); return; }
    if (state === 'paused') resume();
    if (d.x === -dir.x && d.y === -dir.y) return;
    nextDir = d;
  }

  btn.addEventListener('click', toggle);
  canvas.addEventListener('click', toggle);

  Array.prototype.forEach.call(document.querySelectorAll('.pad [data-dir]'), function (b) {
    b.addEventListener('click', function () { setDir(b.getAttribute('data-dir')); });
  });

  document.addEventListener('keydown', function (e) {
    var view = document.getElementById('view-game');
    if (!view || view.hidden) return;

    var k = KEYMAP[e.key];
    if (k) { e.preventDefault(); setDir(k); return; }
    if (e.key === ' ' || e.key === 'Spacebar') { e.preventDefault(); toggle(); }
  });

  var touchStart = null;
  canvas.addEventListener('touchstart', function (e) {
    var t = e.touches[0];
    touchStart = { x: t.clientX, y: t.clientY };
  }, { passive: true });
  canvas.addEventListener('touchend', function (e) {
    if (!touchStart) return;
    var t = e.changedTouches[0];
    var dx = t.clientX - touchStart.x;
    var dy = t.clientY - touchStart.y;
    touchStart = null;
    if (Math.abs(dx) < 18 && Math.abs(dy) < 18) return;
    setDir(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
  }, { passive: true });

  reset();
  best = loadBest();
  updateScores();

  window.SnakeGame = {
    onShow: function () {
      best = loadBest();
      updateScores();
      if (state === 'idle') draw();
    },
    onHide: function () { pause(); }
  };
})();