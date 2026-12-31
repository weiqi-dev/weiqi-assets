(() => {
  const $ = (id) => document.getElementById(id);
  const rules = window.PrintRules;
  const state = {
    file: null,
    fileName: '',
    totalPages: 0,
    mode: 'all',
    pages: [],
    aiPages: null,
    aiReason: '',
    busy: false
  };

  const AI_PROMPT = [
    '你是 PDF 打印页码筛选助手。根据用户给出的打印条件，分析所附 PDF 的每一页，建议应该打印的原始页码。',
    '页码从 1 开始，必须是 PDF 原始页码，按升序排列，去重，且不超过文档总页数。',
    '只输出严格的 JSON 对象，不要输出解释文字或代码块：',
    '{"keepPages":[1,2,5],"reason":"简要说明排除或保留的理由，不超过120字"}。',
    '判断要依据文档实际内容：例如题目页保留、答案页/解析页/参考答案页排除；封面和目录按用户要求处理。',
    '如果条件不明确或无法可靠判断，返回 {"keepPages":[],"reason":"无法可靠判断，请说明更具体的条件"}，不要猜测。'
  ].join('\n');

  const AI_SCHEMA = {
    type: 'object',
    properties: {
      keepPages: { type: 'array', items: { type: 'integer', minimum: 1 } },
      reason: { type: 'string' }
    },
    required: ['keepPages', 'reason'],
    additionalProperties: false
  };

  function setStatus(el, message, isError) {
    el.textContent = message || '';
    el.classList.toggle('error', Boolean(isError));
  }

  function setBusy(busy, message) {
    state.busy = busy;
    $('choose-file').disabled = busy;
    $('ai-suggest').disabled = busy;
    $('export-btn').disabled = busy;
    $('ai-apply').disabled = busy;
    $('ai-ignore').disabled = busy;
    if (message) setStatus($('export-status'), message, false);
  }

  function defaultOutputName() {
    const base = state.fileName.replace(/\.pdf$/i, '') || '文档';
    return base + '-打印版.pdf';
  }

  function updatePreview() {
    const step = $('step-preview');
    if (!state.file) { step.hidden = true; return; }
    let pages;
    try {
      pages = rules.computePages(
        state.mode,
        $('page-range').value,
        $('exclude-range').value,
        state.totalPages
      );
      setStatus($('export-status'), '', false);
    } catch (error) {
      pages = [];
      setStatus($('export-status'), error.message || String(error), true);
    }
    state.pages = pages;
    step.hidden = false;
    $('preview-summary').textContent = '将打印 ' + pages.length + ' / ' + state.totalPages + ' 页';
    $('preview-pages').textContent = '原始页码：' + rules.formatPages(pages);
    $('export-btn').disabled = state.busy || pages.length === 0;
    if (!$('output-name').value.trim()) $('output-name').value = defaultOutputName();
  }

  function setMode(mode) {
    state.mode = mode;
    for (const chip of $('mode-group').querySelectorAll('.chip')) {
      chip.classList.toggle('active', chip.dataset.mode === mode);
    }
    $('custom-wrap').hidden = mode !== 'custom';
    updatePreview();
  }

  function locatePdfFile(selected) {
    const files = Array.isArray(selected && selected.files) ? selected.files : [];
    const pdf = files.find((file) => /\.pdf$/i.test(file.name || '') || /pdf/i.test(file.type || ''));
    if (!pdf) throw new Error('未收到 PDF 文件，请选择或分享一个 PDF 文档。');
    return pdf;
  }

  function readPdfPageCount(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('PDF 文件读取失败'));
      reader.onload = () => {
        const bytes = new Uint8Array(reader.result);
        const latin = [];
        const limit = Math.min(bytes.length, 2 * 1024 * 1024);
        for (let i = 0; i < limit; i++) latin.push(String.fromCharCode(bytes[i]));
        const head = latin.join('');
        if (!head.startsWith('%PDF-')) { reject(new Error('文件不是有效的 PDF 文档')); return; }
        const match = /\/Type\s*\/Pages\b[\s\S]{0,600}?\/Count\s+(\d+)/.exec(head)
          || /\/Count\s+(\d+)[\s\S]{0,600}?\/Type\s*\/Pages\b/.exec(head);
        if (!match) { reject(new Error('无法读取 PDF 页数，请确认文件未加密且为标准 PDF')); return; }
        const count = Number(match[1]);
        if (!Number.isInteger(count) || count < 1) { reject(new Error('PDF 页数无效')); return; }
        resolve(count);
      };
      reader.readAsArrayBuffer(file);
    });
  }

  function resetAi() {
    state.aiPages = null;
    state.aiReason = '';
    $('ai-result').hidden = true;
    $('ai-status').textContent = 'AI 只给页码建议，最终打印页码由你确认。';
    $('ai-status').classList.remove('error');
  }

  async function loadSelected(selected) {
    const file = locatePdfFile(selected);
    setStatus($('file-info'), '正在读取 PDF 页数…', false);
    try {
      const totalPages = await readPdfPageCount(file);
      state.file = file;
      state.fileName = file.name || 'document.pdf';
      state.totalPages = totalPages;
      $('step-rules').hidden = false;
      $('file-info').textContent = '已选择：' + state.fileName + '（共 ' + totalPages + ' 页）';
      $('file-info').classList.remove('error');
      $('page-range').value = '';
      $('exclude-range').value = '';
      $('ai-condition').value = String(selected && selected.text || '').trim();
      $('output-name').value = defaultOutputName();
      resetAi();
      setMode('all');
    } catch (error) {
      state.file = null;
      state.totalPages = 0;
      $('step-rules').hidden = true;
      $('step-preview').hidden = true;
      setStatus($('file-info'), error.message || String(error), true);
    }
  }

  async function chooseFile() {
    if (state.busy) return;
    setBusy(true);
    try {
      const selected = await window.miniapp.input.request({
        title: '选择 PDF 文档',
        hint: '仅支持 PDF；Word 文档请先转成 PDF 再导入。',
        attachText: '附加 PDF 文档'
      });
      if (selected) await loadSelected(selected);
    } catch (error) {
      setStatus($('file-info'), error.message || String(error), true);
    } finally {
      setBusy(false);
    }
  }

  async function requestAiSuggestion() {
    if (state.busy || !state.file) return;
    const condition = $('ai-condition').value.trim();
    if (!condition) {
      setStatus($('ai-status'), '请先填写筛选条件，例如「不打印包含答案的页」。', true);
      return;
    }
    setBusy(true);
    resetAi();
    setStatus($('ai-status'), '正在分析 PDF 页面并给出建议页码…', false);
    try {
      const result = await window.miniapp.llm.execute({
        prompt: AI_PROMPT,
        input: { condition, totalPages: state.totalPages, fileName: state.fileName },
        files: [state.file],
        pdfMode: 'text',
        output: { format: 'json', schema: AI_SCHEMA }
      });
      const raw = result.data !== undefined ? result.data : result.text;
      let parsed = raw;
      if (typeof parsed === 'string') {
        const text = parsed.trim().replace(/^\uFEFF/, '').replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
        const start = text.indexOf('{');
        const end = text.lastIndexOf('}');
        if (start < 0 || end < start) throw new Error('AI 未返回 JSON 结果');
        parsed = JSON.parse(text.slice(start, end + 1));
      }
      if (!parsed || typeof parsed !== 'object') throw new Error('AI 返回结果格式无效');
      const pages = rules.sanitizeAiPages(parsed.keepPages, state.totalPages);
      if (!pages.length) {
        setStatus($('ai-status'), parsed.reason || 'AI 无法可靠判断，请说明更具体的条件。', true);
        return;
      }
      state.aiPages = pages;
      state.aiReason = String(parsed.reason || '').trim();
      $('ai-title').textContent = 'AI 建议打印 ' + pages.length + ' 页：' + rules.formatPages(pages);
      $('ai-reason').textContent = state.aiReason || '未给出理由';
      $('ai-result').hidden = false;
      setStatus($('ai-status'), 'AI 建议已生成，请确认是否采用；最终页码以预览为准。', false);
    } catch (error) {
      setStatus($('ai-status'), error.message || String(error), true);
    } finally {
      setBusy(false);
    }
  }

  function applyAiSuggestion() {
    if (!state.aiPages) return;
    $('exclude-range').value = '';
    const text = rules.formatPages(state.aiPages);
    setMode('custom');
    $('page-range').value = text;
    updatePreview();
    $('ai-result').hidden = true;
    setStatus($('ai-status'), '已采用 AI 建议页码，可在上方继续微调。', false);
  }

  async function exportPrintPdf() {
    if (state.busy || !state.file) return;
    updatePreview();
    if (!state.pages.length) return;
    const filename = $('output-name').value.trim() || defaultOutputName();
    setBusy(true, '正在生成打印 PDF…');
    try {
      const result = await window.miniapp.pdf.exportPages(state.file, {
        pages: state.pages,
        filename: filename.endsWith('.pdf') ? filename : filename + '.pdf',
        open: true
      });
      setStatus($('export-status'), '已生成：' + (result && result.name ? result.name : filename) + '，共 ' + state.pages.length + ' 页，可在其它 App 中打开打印。', false);
    } catch (error) {
      setStatus($('export-status'), error.message || String(error), true);
    } finally {
      setBusy(false);
    }
  }

  function resetAll() {
    state.file = null;
    state.fileName = '';
    state.totalPages = 0;
    state.pages = [];
    resetAi();
    $('step-rules').hidden = true;
    $('step-preview').hidden = true;
    $('file-info').textContent = '支持直接选择 PDF，或从其它 App 分享 PDF 进来；Word 请先转成 PDF 再导入。';
    $('file-info').classList.remove('error');
    setStatus($('export-status'), '', false);
  }

  $('choose-file').addEventListener('click', chooseFile);
  window.addEventListener('weiqi-miniapp-external-file', chooseFile);
  for (const chip of $('mode-group').querySelectorAll('.chip')) {
    chip.addEventListener('click', () => setMode(chip.dataset.mode));
  }
  $('page-range').addEventListener('input', updatePreview);
  $('exclude-range').addEventListener('input', updatePreview);
  $('ai-suggest').addEventListener('click', requestAiSuggestion);
  $('ai-apply').addEventListener('click', applyAiSuggestion);
  $('ai-ignore').addEventListener('click', () => { resetAi(); });
  $('export-btn').addEventListener('click', exportPrintPdf);
  $('reset-btn').addEventListener('click', resetAll);
})();
