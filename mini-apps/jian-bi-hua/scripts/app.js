(function () {
  'use strict';

  var SVG_NS = 'http://www.w3.org/2000/svg';
  var PROMPT = [
    '你是一位儿童简笔画教师。根据用户给出的主题，创作一幅容易临摹、造型清楚、适合儿童的简笔画。',
    '请把画拆成有先后顺序的独立线条，每条线都是 SVG path。画面使用 0 到 1000 的正方形坐标系，主体居中，四周留出至少 100 单位空白。',
    '只画简洁、纤细、清晰的黑色轮廓线，不要填充色、阴影、文字、背景、渐变或装饰边框。使用 M、L、C、Q、H、V、Z 等 SVG 路径命令，线条自然流畅；相邻线条保持足够间距，避免交叉、重叠和挤在一起。',
    '优先追求少而准确的线条，不追求细节堆砌。根据主题复杂度控制笔画数量：极简单的物体约 2 到 4 笔，普通物体约 4 到 8 笔，较复杂主题约 8 到 14 笔；只有确有必要才增加，最多 20 笔。能用一条连续线表达的轮廓不要拆成多笔；不影响辨识度的纹理、装饰和小细节一律省略。',
    '绘制顺序应符合儿童实际作画习惯：先画主体大轮廓，再画最关键的结构，最后才画少量必要细节。每条路径应是一笔可连续画出的线，不要把整幅画塞进一条路径，也不要为了凑笔画数拆分线条。',
    '如果主题较复杂，请主动提炼最有辨识度的特征，简化成儿童能画出来的图形。不要输出 SVG/XML/Markdown，只返回符合 JSON Schema 的数据。',
    'title 使用简短中文名称；description 用一句话说明画面；每个 stroke 的 d 是 SVG path 数据，note 是简短中文步骤提示。'
  ].join('\n');

  var elInput = document.getElementById('subject-input');
  var elGenerate = document.getElementById('btn-generate');
  var elHint = document.getElementById('hint');
  var elTitle = document.getElementById('drawing-title');
  var elDescription = document.getElementById('drawing-description');
  var elCount = document.getElementById('stroke-count');
  var elDrawing = document.getElementById('drawing');
  var elStrokes = document.getElementById('strokes');
  var elEmpty = document.getElementById('empty-state');
  var elProgressText = document.getElementById('progress-text');
  var elProgressBar = document.getElementById('progress-bar');
  var elPlay = document.getElementById('btn-play');
  var elReplay = document.getElementById('btn-replay');

  var state = {
    strokes: [],
    paths: [],
    index: 0,
    playing: false,
    frame: 0,
    startedAt: 0,
    elapsed: 0,
    duration: 5000,
    generation: 0
  };

  function setHint(text, error) {
    elHint.textContent = text;
    elHint.className = error ? 'hint error' : 'hint';
  }

  function validPath(d) {
    return typeof d === 'string' &&
      d.length > 0 && d.length <= 1800 &&
      /^[MmLlHhVvCcSsQqTtAaZz0-9eE+.,\-\s]+$/.test(d) &&
      /[Mm]/.test(d);
  }

  function normalizeData(data) {
    if (!data || typeof data.title !== 'string' || !Array.isArray(data.strokes)) {
      throw new Error('生成结果格式不正确，请重试');
    }
    var strokes = data.strokes.filter(function (s) {
      return s && validPath(s.d);
    }).slice(0, 20);
    if (!strokes.length) throw new Error('没有生成可绘制的线条，请换个描述试试');
    return {
      title: data.title.slice(0, 30),
      description: typeof data.description === 'string' ? data.description.slice(0, 100) : '',
      strokes: strokes.map(function (s) {
        return { d: s.d, note: typeof s.note === 'string' ? s.note.slice(0, 60) : '' };
      })
    };
  }

  function stopAnimation() {
    state.playing = false;
    if (state.frame) cancelAnimationFrame(state.frame);
    state.frame = 0;
    state.startedAt = 0;
    state.elapsed = 0;
  }

  function updateProgress() {
    var total = state.paths.length;
    var percent = total ? Math.round(state.index / total * 100) : 0;
    elProgressBar.style.width = percent + '%';
    if (!total) {
      elProgressText.textContent = '输入内容，开始创作吧';
    } else if (state.index >= total) {
      elProgressText.textContent = '绘制完成，真棒！';
    } else {
      var note = state.strokes[state.index].note;
      elProgressText.textContent = '第 ' + (state.index + 1) + ' / ' + total + ' 笔' + (note ? ' · ' + note : ' · 正在绘制');
    }
    elPlay.textContent = state.playing ? 'Ⅱ 暂停' : (state.index ? '▶ 继续绘制' : '▶ 开始绘制');
  }

  function resetDrawing() {
    stopAnimation();
    state.index = 0;
    state.paths.forEach(function (path) {
      var len = Number(path.dataset.length || 0);
      path.style.strokeDashoffset = String(len);
    });
    updateProgress();
  }

  function drawNext() {
    if (!state.playing) return;
    if (state.index >= state.paths.length) {
      stopAnimation();
      updateProgress();
      return;
    }
    var path = state.paths[state.index];
    var length = Number(path.dataset.length || 0);
    var from = state.elapsed;
    var duration = state.duration;

    function frame(ts) {
      if (!state.playing) return;
      if (!state.startedAt) state.startedAt = ts;
      var elapsed = from + ts - state.startedAt;
      var t = Math.min(1, elapsed / duration);
      path.style.strokeDashoffset = String(length * (1 - t));
      if (t < 1) {
        state.frame = requestAnimationFrame(frame);
      } else {
        state.frame = 0;
        state.index += 1;
        state.elapsed = 0;
        state.startedAt = 0;
        updateProgress();
        state.frame = requestAnimationFrame(function () {
          state.frame = 0;
          drawNext();
        });
      }
    }
    state.frame = requestAnimationFrame(frame);
  }

  function togglePlay() {
    if (!state.paths.length) return;
    if (state.playing) {
      state.playing = false;
      if (state.frame) cancelAnimationFrame(state.frame);
      state.frame = 0;
      if (state.startedAt) state.elapsed += performance.now() - state.startedAt;
      state.startedAt = 0;
      updateProgress();
      return;
    }
    if (state.index >= state.paths.length) resetDrawing();
    state.playing = true;
    updateProgress();
    drawNext();
  }

  function render(data) {
    stopAnimation();
    elStrokes.innerHTML = '';
    state.paths = [];
    state.strokes = data.strokes;
    state.index = 0;
    data.strokes.forEach(function (stroke) {
      var path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', stroke.d);
      path.setAttribute('class', 'draw-stroke');
      elStrokes.appendChild(path);
      var length = 0;
      try { length = path.getTotalLength(); } catch (e) { length = 0; }
      if (!length || !isFinite(length)) {
        elStrokes.removeChild(path);
        return;
      }
      path.dataset.length = String(length);
      path.style.strokeDasharray = String(length);
      path.style.strokeDashoffset = String(length);
      state.paths.push(path);
    });
    if (!state.paths.length) throw new Error('线条无法绘制，请重新生成');
    elTitle.textContent = data.title;
    elDescription.textContent = data.description;
    elCount.textContent = state.paths.length + ' 笔';
    elEmpty.classList.add('hidden');
    elPlay.disabled = false;
    elReplay.disabled = false;
    updateProgress();
    state.playing = true;
    drawNext();
  }

  async function generate(subject) {
    var generation = ++state.generation;
    stopAnimation();
    elGenerate.disabled = true;
    elGenerate.textContent = '正在创作…';
    elPlay.disabled = true;
    elReplay.disabled = true;
    setHint('AI 正在为你设计简笔画，请稍候…');
    try {
      var result = await window.miniapp.llm.execute({
        prompt: PROMPT,
        input: { subject: subject },
        output: {
          format: 'json',
          schema: {
            type: 'object',
            additionalProperties: false,
            properties: {
              title: { type: 'string' },
              description: { type: 'string' },
              strokes: {
                type: 'array',
                minItems: 2,
                maxItems: 20,
                items: {
                  type: 'object',
                  additionalProperties: false,
                  properties: {
                    d: { type: 'string' },
                    note: { type: 'string' }
                  },
                  required: ['d', 'note']
                }
              }
            },
            required: ['title', 'description', 'strokes']
          }
        }
      });
      if (generation !== state.generation) return;
      var data = normalizeData(result && result.data);
      render(data);
      setHint('创作完成：' + subject);
    } catch (error) {
      if (generation !== state.generation) return;
      setHint(error && error.message ? error.message : '生成失败，请稍后重试', true);
    } finally {
      if (generation === state.generation) {
        elGenerate.disabled = false;
        elGenerate.textContent = '生成简笔画';
      }
    }
  }

  function submitDrawing() {
    var subject = (elInput.value || '').trim();
    if (!subject) {
      setHint('先输入你想画的内容吧', true);
      elInput.focus();
      return;
    }
    generate(subject);
  }

  elGenerate.addEventListener('click', submitDrawing);
  elInput.addEventListener('keydown', function (event) {
    if (event.key === 'Enter' && !event.isComposing) {
      event.preventDefault();
      submitDrawing();
    }
  });
  elPlay.addEventListener('click', togglePlay);
  elReplay.addEventListener('click', function () {
    if (!state.paths.length) return;
    resetDrawing();
    state.playing = true;
    updateProgress();
    drawNext();
  });
})();
