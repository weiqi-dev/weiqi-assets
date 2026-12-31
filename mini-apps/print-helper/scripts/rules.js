(() => {
  function expandRanges(text, totalPages) {
    const raw = String(text || '').trim();
    if (!raw) return [];
    const parts = raw.split(/[,，、;；\s]+/).filter(Boolean);
    const picked = new Set();
    for (const part of parts) {
      const match = /^(\d+)\s*(?:[-~–—至到]\s*(\d+))?$/.exec(part);
      if (!match) throw new Error('页码格式无效：' + part + '（示例：1-3, 8, 10-12）');
      const start = Number(match[1]);
      const end = match[2] ? Number(match[2]) : start;
      if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end < 1) {
        throw new Error('页码必须是大于 0 的整数：' + part);
      }
      if (start > end) throw new Error('页码区间起点不能大于终点：' + part);
      if (end > totalPages) throw new Error('页码 ' + end + ' 超出文档总页数 ' + totalPages);
      for (let p = start; p <= end; p++) picked.add(p);
    }
    return Array.from(picked).sort((a, b) => a - b);
  }

  function computePages(mode, customText, excludeText, totalPages) {
    let base = [];
    if (mode === 'all') {
      for (let p = 1; p <= totalPages; p++) base.push(p);
    } else if (mode === 'odd') {
      for (let p = 1; p <= totalPages; p += 2) base.push(p);
    } else if (mode === 'even') {
      for (let p = 2; p <= totalPages; p += 2) base.push(p);
    } else if (mode === 'custom') {
      base = expandRanges(customText, totalPages);
      if (!base.length) throw new Error('请填写要打印的页码范围');
    } else {
      throw new Error('未知的页码规则');
    }
    const excluded = new Set(expandRanges(excludeText, totalPages));
    return base.filter((p) => !excluded.has(p));
  }

  function formatPages(pages) {
    if (!pages.length) return '无';
    const groups = [];
    let start = pages[0];
    let prev = pages[0];
    for (let i = 1; i < pages.length; i++) {
      const current = pages[i];
      if (current === prev + 1) {
        prev = current;
      } else {
        groups.push(start === prev ? String(start) : start + '-' + prev);
        start = current;
        prev = current;
      }
    }
    groups.push(start === prev ? String(start) : start + '-' + prev);
    return groups.join(', ');
  }

  function sanitizeAiPages(value, totalPages) {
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

  window.PrintRules = { expandRanges, computePages, formatPages, sanitizeAiPages };
})();
