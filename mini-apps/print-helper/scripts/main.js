(() => {
  const $ = (id) => document.getElementById(id);
  const statusEl = $('status');
  const startBtn = $('start-btn');
  let busy = false;

  const PROMPT = [
    '你是 PDF 打印页码筛选助手。根据用户给出的条件，阅读所附 PDF 的全部页面，直接决定要打印的原始页码。',
    '页码从 1 开始，必须是 PDF 原始页码，按升序排列、去重，且不超过文档总页数。',
    '只输出严格的 JSON 对象，不要输出解释文字或代码块：',
    '{"keepPages":[1,2,5],"reason":"简要说明理由，不超过80字"}。',
    '依据文档实际内容判断：例如题目页保留、答案页/解析页/参考答案页排除；封面和目录按用户要求处理。',
    '如果条件不明确或无法可靠判断，返回 {"keepPages":[],"reason":"无法可靠判断，请说明更具体的条件"}，不要猜测。'
  ].join('\n');

  const SCHEMA = {
    type: 'object',
    properties: {
      keepPages: { type: 'array', items: { type: 'integer', minimum: 1 } },
      reason: { type: 'string' }
    },
    required: ['keepPages', 'reason'],
    additionalProperties: false
  };

  function setStatus(message, isError) {
    statusEl.textContent = message || '';
    statusEl.classList.toggle('error', Boolean(isError));
  }

  function setBusy(value, message) {
    busy = value;
    startBtn.disabled = value;
    if (message) setStatus(message, false);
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

  function sanitizePages(value, totalPages) {
    if (!Array.isArray(value)) throw new Error('AI 未返回有效页码数组');
    const pages = new Set();
    for (const item of value) {
      const page = Number(item);
      if (!Number.isInteger(page) || page < 1 || page > totalPages) {
        throw new Error('AI 返回了超出范围的页码：' + String(item));
      }
      pages.add(page);
    }
    return Array.from(pages).sort((a, b) => a - b);
  }

  function parseAiResult(raw) {
    let parsed = raw;
    if (typeof parsed === 'string') {
      const text = parsed.trim().replace(/^\uFEFF/, '').replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
      const start = text.indexOf('{');
      const end = text.lastIndexOf('}');
      if (start < 0 || end < start) throw new Error('AI 未返回 JSON 结果');
      parsed = JSON.parse(text.slice(start, end + 1));
    }
    if (!parsed || typeof parsed !== 'object') throw new Error('AI 返回结果格式无效');
    return parsed;
  }

  async function start() {
    if (busy) return;
    setBusy(true, '请选择 PDF 并输入打印条件…');
    let file = null;
    try {
      const selected = await window.miniapp.input.request({
        title: '选择 PDF 并说明打印条件',
        hint: '附加 PDF 文档，并在输入框中说明要打印哪些页，例如「不打印包含答案的页」。Word 请先转成 PDF。',
        attachText: '附加 PDF 文档'
      });
      if (!selected) { setBusy(false, ''); return; }
      file = locatePdfFile(selected);
      const condition = String(selected.text || '').trim();
      if (!condition) throw new Error('请填写筛选条件，例如「不打印包含答案的页」。');

      const totalPages = await readPdfPageCount(file);
      setStatus('AI 正在分析 PDF 并筛选页码…', false);
      const result = await window.miniapp.llm.execute({
        prompt: PROMPT,
        input: { condition, totalPages, fileName: file.name || 'document.pdf' },
        files: [file],
        pdfMode: 'text',
        output: { format: 'json', schema: SCHEMA }
      });
      const parsed = parseAiResult(result.data !== undefined ? result.data : result.text);
      const pages = sanitizePages(parsed.keepPages, totalPages);
      if (!pages.length) {
        throw new Error(parsed.reason || 'AI 无法可靠判断，请说明更具体的条件。');
      }

      const base = (file.name || '文档').replace(/\.pdf$/i, '');
      setStatus('已筛出 ' + pages.length + ' / ' + totalPages + ' 页，正在生成新 PDF…', false);
      const exported = await window.miniapp.pdf.exportPages(file, {
        pages,
        filename: base + '-打印版.pdf',
        open: true
      });
      const reason = String(parsed.reason || '').trim();
      setStatus('已生成：' + (exported && exported.name ? exported.name : base + '-打印版.pdf')
        + '（' + pages.length + ' 页）' + (reason ? '。' + reason : '') + ' 可在其它 App 中打开打印。', false);
    } catch (error) {
      setStatus(error.message || String(error), true);
    } finally {
      setBusy(false);
    }
  }

  startBtn.addEventListener('click', start);
  window.addEventListener('weiqi-miniapp-external-file', () => {
    if (!busy) start();
  });
})();
