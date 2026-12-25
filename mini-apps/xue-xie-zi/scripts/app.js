(function () {
  'use strict';

  var DATA_BASES = [
    'https://cdn.jsdelivr.net/npm/hanzi-writer-data@2.0.1/',
    'https://unpkg.com/hanzi-writer-data@2.0.1/'
  ];
  var STROKE_MS = 1800;
  var GAP_MS = 700;
  var LOOP_GAP_MS = 1600;
  var SVG_NS = 'http://www.w3.org/2000/svg';

  var elInput = document.getElementById('char-input');
  var elStart = document.getElementById('btn-start');
  var elHint = document.getElementById('hint');
  var elDefs = document.getElementById('defs');
  var elGhost = document.getElementById('ghost-layer');
  var elStrokes = document.getElementById('stroke-layer');
  var elNumbers = document.getElementById('number-layer');
  var elStatus = document.getElementById('stroke-status');
  var elPlay = document.getElementById('btn-play');

  var state = {
    char: '',
    data: null,
    activeEls: [],
    numberEls: [],
    loadSeq: 0,
    animId: 0,
    playing: false,
    current: 0,
    timers: []
  };

  function svgEl(tag, attrs) {
    var node = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) { node.setAttribute(k, attrs[k]); });
    }
    return node;
  }

  function clearTimers() {
    state.timers.forEach(function (id) { clearTimeout(id); });
    state.timers = [];
    if (state.animId) { cancelAnimationFrame(state.animId); state.animId = 0; }
  }

  function later(fn, ms) {
    var id = setTimeout(function () {
      state.timers = state.timers.filter(function (t) { return t !== id; });
      fn();
    }, ms);
    state.timers.push(id);
    return id;
  }

  function pointsToPath(points) {
    if (!points || !points.length) return '';
    if (points.length === 1) return 'M ' + points[0][0] + ' ' + points[0][1];
    var d = 'M ' + points[0][0] + ' ' + points[0][1];
    for (var i = 0; i < points.length - 1; i++) {
      var p0 = points[Math.max(0, i - 1)];
      var p1 = points[i];
      var p2 = points[i + 1];
      var p3 = points[Math.min(points.length - 1, i + 2)];
      var c1x = p1[0] + (p2[0] - p0[0]) / 6;
      var c1y = p1[1] + (p2[1] - p0[1]) / 6;
      var c2x = p2[0] - (p3[0] - p1[0]) / 6;
      var c2y = p2[1] - (p3[1] - p1[1]) / 6;
      d += ' C ' + c1x.toFixed(1) + ' ' + c1y.toFixed(1) +
           ', ' + c2x.toFixed(1) + ' ' + c2y.toFixed(1) +
           ', ' + p2[0] + ' ' + p2[1];
    }
    return d;
  }

  // 按路径长度截取从起点到目标长度的子路径，得到真正“已写过”的轨迹
  function partialPath(fullPath, targetLen) {
    var total = fullPath.getTotalLength();
    if (!total || targetLen <= 0) return '';
    if (targetLen >= total) return fullPath.getAttribute('d');
    var steps = Math.max(2, Math.ceil(targetLen / 12));
    var d = '';
    for (var i = 0; i <= steps; i++) {
      var pt = fullPath.getPointAtLength((targetLen * i) / steps);
      d += (i === 0 ? 'M ' : ' L ') + pt.x.toFixed(1) + ' ' + pt.y.toFixed(1);
    }
    return d;
  }

  function bboxSize(d) {
    var probe = svgEl('path', { d: d });
    try {
      var b = probe.getBBox();
      return Math.max(b.width, b.height, 60);
    } catch (e) {
      return 160;
    }
  }

  function setHint(text, isError) {
    elHint.textContent = text;
    elHint.className = isError ? 'hint error' : 'hint';
  }

  function setStatus(text) {
    elStatus.textContent = text;
  }

  function updateUI() {
    var hasData = !!state.data;
    elPlay.disabled = !hasData;
    elPlay.textContent = state.playing ? '⏸' : '▶';
    elPlay.setAttribute('aria-label', state.playing ? '暂停' : '播放');
    if (hasData) {
      var total = state.data.strokes.length;
      if (state.current === 0) {
        setStatus('共 ' + total + ' 笔 · ' + (state.playing ? '演示中' : '点击 ▶ 开始'));
      } else {
        setStatus('第 ' + state.current + ' / ' + total + ' 笔' +
          (state.playing ? ' · 自动循环' : ' · 已暂停'));
      }
    } else {
      setStatus('准备中');
    }
  }

  function render(char, data) {
    elDefs.innerHTML = '';
    elGhost.innerHTML = '';
    elStrokes.innerHTML = '';
    elNumbers.innerHTML = '';
    state.activeEls = [];
    state.numberEls = [];

    var strokes = data.strokes || [];
    var medians = data.medians || [];

    strokes.forEach(function (d, i) {
      elGhost.appendChild(svgEl('path', { d: d, 'class': 'ghost-stroke' }));

      var medD = pointsToPath(medians[i]);
      var medPath = svgEl('path', { d: medD, fill: 'none', stroke: 'none' });
      // 临时挂到 DOM 才能取几何长度
      elDefs.appendChild(medPath);
      var medLen = 0;
      try { medLen = medPath.getTotalLength(); } catch (e) { medLen = 0; }
      elDefs.removeChild(medPath);

      var clipId = 'reveal-' + i;
      var clip = svgEl('clipPath', { id: clipId, clipPathUnits: 'userSpaceOnUse' });
      var mask = svgEl('path', {
        d: '',
        fill: 'none',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        'stroke-width': String(Math.max(110, Math.min(240, bboxSize(d) * 0.85)))
      });
      clip.appendChild(mask);
      elDefs.appendChild(clip);

      var active = svgEl('path', {
        d: d,
        'class': 'active-stroke',
        'clip-path': 'url(#' + clipId + ')',
        visibility: 'hidden'
      });
      elStrokes.appendChild(active);

      // 跟随笔尖的小圆点，和已写笔画在同一翻转坐标系内
      var nib = svgEl('circle', { cx: '0', cy: '0', r: '26', 'class': 'nib' });
      nib.style.display = 'none';
      elStrokes.appendChild(nib);

      state.activeEls.push({
        path: active,
        mask: mask,
        medD: medD,
        medLen: medLen,
        nib: nib,
        clipId: clipId
      });

      var med = medians[i] || [];
      var start = med.length ? med[0] : [512, 512];
      var badge = svgEl('g', { 'class': 'number-badge' });
      badge.appendChild(svgEl('circle', { cx: start[0], cy: 1024 - start[1], r: '26' }));
      var label = svgEl('text', { x: start[0], y: 1024 - start[1] });
      label.textContent = String(i + 1);
      badge.appendChild(label);
      badge.style.display = 'none';
      elNumbers.appendChild(badge);
      state.numberEls.push(badge);
    });
  }

  function resetVisible() {
    state.activeEls.forEach(function (item) {
      item.path.setAttribute('visibility', 'hidden');
      item.path.setAttribute('clip-path', 'url(#' + item.clipId + ')');
      item.mask.setAttribute('d', '');
      item.nib.style.display = 'none';
    });
    state.numberEls.forEach(function (b) { b.style.display = 'none'; });
    state.current = 0;
  }

  function animateStroke(index, onDone) {
    var item = state.activeEls[index];
    if (!item) { onDone(); return; }

    item.path.setAttribute('visibility', 'visible');
    item.path.setAttribute('clip-path', 'url(#' + item.clipId + ')');
    item.nib.style.display = '';

    var measure = svgEl('path', { d: item.medD, fill: 'none', stroke: 'none' });
    elDefs.appendChild(measure);
    var total = 0;
    try { total = measure.getTotalLength(); } catch (e) { total = 0; }

    if (!total || !isFinite(total)) {
      elDefs.removeChild(measure);
      item.path.setAttribute('clip-path', 'none');
      item.nib.style.display = 'none';
      state.current = index + 1;
      state.numberEls[index].style.display = '';
      updateUI();
      onDone();
      return;
    }

    var startTs = 0;
    function frame(ts) {
      if (!startTs) startTs = ts;
      var t = Math.min(1, (ts - startTs) / STROKE_MS);
      var curLen = total * t;
      var sub = partialPath(measure, curLen);
      item.mask.setAttribute('d', sub);
      var pt = measure.getPointAtLength(curLen);
      item.nib.setAttribute('cx', pt.x.toFixed(1));
      item.nib.setAttribute('cy', pt.y.toFixed(1));
      if (t < 1) {
        state.animId = requestAnimationFrame(frame);
      } else {
        state.animId = 0;
        elDefs.removeChild(measure);
        item.path.setAttribute('clip-path', 'none');
        item.mask.setAttribute('d', '');
        item.nib.style.display = 'none';
        state.current = index + 1;
        state.numberEls[index].style.display = '';
        updateUI();
        onDone();
      }
    }
    state.animId = requestAnimationFrame(frame);
  }

  function playLoop() {
    clearTimers();
    resetVisible();
    updateUI();
    if (!state.playing || !state.data) return;

    var strokes = state.data.strokes || [];
    function step(i) {
      if (!state.playing) return;
      if (i >= strokes.length) {
        later(function () {
          if (!state.playing) return;
          playLoop();
        }, LOOP_GAP_MS);
        return;
      }
      animateStroke(i, function () {
        later(function () { step(i + 1); }, GAP_MS);
      });
    }
    step(0);
  }

  function togglePlay() {
    if (!state.data) return;
    if (state.playing) {
      state.playing = false;
      clearTimers();
      updateUI();
    } else {
      state.playing = true;
      playLoop();
    }
  }

  function loadChar(char) {
    var seq = ++state.loadSeq;
    state.playing = false;
    state.data = null;
    clearTimers();
    resetVisible();
    elDefs.innerHTML = '';
    elGhost.innerHTML = '';
    elStrokes.innerHTML = '';
    elNumbers.innerHTML = '';
    updateUI();
    setHint('正在加载「' + char + '」的笔顺…');

    var cp = char.codePointAt(0).toString(16).toUpperCase();
    var file = cp + '.json';
    var lastErr = null;

    function tryFetch(idx) {
      if (seq !== state.loadSeq) return;
      if (idx >= DATA_BASES.length) {
        setHint('「' + char + '」的笔顺加载失败：' + (lastErr && lastErr.message ? lastErr.message : '请稍后重试') + '，可换一个常用字试试。', true);
        updateUI();
        return;
      }
      var url = DATA_BASES[idx] + file;
      window.miniapp.network.fetch(url).then(function (resp) {
        if (seq !== state.loadSeq) return;
        if (!resp || !resp.ok) throw new Error('HTTP ' + (resp ? resp.status : 'unknown'));
        var text = typeof resp.text === 'function' ? resp.text() : (resp.body || '');
        if (!text || !text.trim()) throw new Error('响应为空');
        var data = JSON.parse(text);
        if (!data || !Array.isArray(data.strokes) || !data.strokes.length) {
          throw new Error('该字暂无笔顺数据');
        }
        state.char = char;
        state.data = data;
        setHint('');
        render(char, data);
        state.playing = true;
        playLoop();
      }).catch(function (err) {
        if (seq !== state.loadSeq) return;
        lastErr = err;
        tryFetch(idx + 1);
      });
    }

    tryFetch(0);
  }

  elStart.addEventListener('click', function () {
    var raw = (elInput.value || '').trim();
    var chars = Array.from(raw);
    if (chars.length !== 1 || !/[\u3400-\u9FFF]/.test(chars[0])) {
      setHint('请输入一个汉字，例如：人、木、水、火', true);
      return;
    }
    loadChar(chars[0]);
  });

  elInput.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') elStart.click();
  });

  elPlay.addEventListener('click', togglePlay);
})();
