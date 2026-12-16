(() => {
  const $ = (id) => document.getElementById(id);
  let sourceText = '';
  let sourceFiles = [];
  let pdfMode = 'text';
  let submitting = false;

  const prompt = [
    '你是围棋赛事对阵表识别器。把用户提供的所有材料整理成标准 JSON，且只输出 JSON：',
    '{"title":"赛事名","groupName":"默认组","round":1,"matches":[{"table":1,"p1Name":"黑方","p1Score":0,"p2Name":"白方","p2Score":0}]}。',
    'p1 是黑方，p2 是白方；积分必须是截至本轮累计大分，不是本轮胜负分。必须保留原始台次、姓名和积分；轮空时 p2Name 为空字符串且 p2Score 为 0。',
    '赛事名称必须来自材料，round 必须是材料明确给出的正整数；不能确认时返回 {"error":"需要确认赛事名称或轮次","questions":["..."]}，不得猜测。',
    '理解表头、分隔符和列语义，不要假设固定列顺序；支持 CSV 引号字段、TSV、字段内逗号。不得补造姓名或积分。',
    '如果材料包含微信公众号链接，先清理链接末尾的中文标点，再用 web_fetch 读取文章；不能只看返回的纯文本或预览。需要时用 web_cache_read 检查完整 HTML。若文章正文包含图片，先调用 help(module="files") 查找网页图片读取能力，再按正文顺序提取 img 标签的 data-src、data-original、src 等真实图片地址，过滤头像、二维码、装饰图和封面等无关图片；对每张可能包含赛事信息的正文图片调用发现的图片读取工具，读取图中的赛事名称、轮次、台次、棋手和累计积分，并与正文交叉核对。不要只读取封面图，不要因为正文文本缺少对阵表就直接要求用户补材料。若页面抓取失败、没有提取到正文图片地址、未能发现图片读取工具或图片读取失败，必须说明实际失败环节及已尝试的步骤，不得假装读取成功或猜测对阵。',
    '综合文本、PDF 页面、图片和表格附件进行识别；同一赛事材料可能分散在多个附件中。遇到冲突或关键字段无法确认时，明确返回 error/questions，不要补造。'
  ].join('\n');

  function parse(raw) {
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw;
    const text = String(raw || '').trim()
      .replace(/^\uFEFF/, '')
      .replace(/^\x60{3}(?:json)?\s*/i, '')
      .replace(/\x60{3}\s*$/, '')
      .trim();
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start < 0 || end < start) throw new Error('模型未返回 JSON');
    return JSON.parse(text.slice(start, end + 1));
  }

  function validate(value) {
    if (!value || typeof value !== 'object' || typeof value.title !== 'string'
      || !value.title.trim() || !Number.isInteger(value.round) || value.round <= 0
      || !Array.isArray(value.matches) || !value.matches.length) {
      throw new Error('识别结果缺少赛事名称、有效轮次或对阵数据，请补充材料后重试。');
    }
    const matches = value.matches.map((match, index) => {
      const p1Name = String(match.p1Name || '').trim();
      const p2Name = typeof match.p2Name === 'string' ? match.p2Name.trim() : null;
      const p1Score = Number(match.p1Score);
      const p2Score = Number(match.p2Score);
      if (!p1Name || p2Name === null || !Number.isFinite(p1Score) || p1Score < 0
        || !Number.isFinite(p2Score) || p2Score < 0) {
        throw new Error('第 ' + (index + 1) + ' 台姓名或累计积分不合法。');
      }
      return {
        table: Number.isInteger(match.table) && match.table > 0 ? match.table : index + 1,
        p1Name, p1Score, p2Name, p2Score
      };
    });
    return {
      title: value.title.trim(),
      groupName: typeof value.groupName === 'string' && value.groupName.trim()
        ? value.groupName.trim() : '默认组',
      round: value.round,
      matches
    };
  }

  function renderSourceSummary() {
    const names = sourceFiles.map((file) => file.name);
    const parts = [];
    if (sourceText) parts.push(sourceText.length > 180 ? sourceText.slice(0, 180) + '…' : sourceText);
    if (names.length) parts.push('附件：' + names.join('、'));
    $('source-summary').textContent = parts.length ? parts.join('；') : '尚未选择材料。';
  }

  async function submitMaterials(selected) {
    sourceText = String(selected.text || '').trim();
    sourceFiles = Array.isArray(selected.files) ? selected.files : [];
    pdfMode = selected.pdfMode === 'images' ? 'images' : 'text';
    renderSourceSummary();
    if (!sourceText && sourceFiles.length === 0) {
      $('status').textContent = '没有收到材料，请重新输入或附加文件。';
      return;
    }

    submitting = true;
    $('choose-source').disabled = true;
    $('choose-source').textContent = '正在识别…';
    $('clear').hidden = true;
    $('status').textContent = '材料已提交，正在由 LLM 识别赛事和对阵信息…';
    try {
      const result = await window.miniapp.llm.execute({
        prompt,
        input: sourceText ? { text: sourceText } : undefined,
        files: sourceFiles,
        pdfMode,
        output: { format: 'json' }
      });
      const value = parse(result.data !== undefined ? result.data : result.text);
      if (value.error) {
        $('status').textContent = value.error + ' ' + (Array.isArray(value.questions) ? value.questions.join('；') : '');
        $('clear').hidden = false;
        return;
      }
      const draft = validate(value);
      await window.miniapp.storage.set('last-draft', draft).catch(() => {});
      $('status').textContent = '识别完成，正在打开云比赛页面…';
      await window.miniapp.navigation.open({
        path: '/event/index.html',
        label: '预览并导入赛事对阵表',
        handoff: draft
      });
    } catch (error) {
      $('status').textContent = error.message || String(error);
      $('clear').hidden = false;
    } finally {
      submitting = false;
      $('choose-source').disabled = false;
      $('choose-source').textContent = '重新输入或附加材料';
    }
  }

  async function chooseSource() {
    if (submitting) return;
    $('choose-source').disabled = true;
    try {
      const selected = await window.miniapp.input.request();
      if (selected) await submitMaterials(selected);
    } catch (error) {
      $('status').textContent = error.message || String(error);
    } finally {
      if (!submitting) $('choose-source').disabled = false;
    }
  }

  $('choose-source').addEventListener('click', chooseSource);
  $('clear').addEventListener('click', () => {
    sourceText = '';
    sourceFiles = [];
    pdfMode = 'text';
    renderSourceSummary();
    $('status').textContent = '已清空，可以重新提交材料。';
    $('clear').hidden = true;
  });
})();
