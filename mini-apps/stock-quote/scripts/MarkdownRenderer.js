(() => {
  function appendInline(root, source) {
    const pattern = /(\`[^\`]+\`|\*\*[^*]+\*\*|__[^_]+__|~~[^~]+~~|\*[^*]+\*|_[^_]+_|\[[^\]]+\]\(https?:\/\/[^\s)]+\))/g;
    let offset = 0;
    for (const match of source.matchAll(pattern)) {
      if (match.index > offset) root.append(document.createTextNode(source.slice(offset, match.index)));
      const token = match[0];
      let node;
      if (token.startsWith('\`')) {
        node = document.createElement('code');
        node.textContent = token.slice(1, -1);
      } else if (token.startsWith('**') || token.startsWith('__')) {
        node = document.createElement('strong');
        node.textContent = token.slice(2, -2);
      } else if (token.startsWith('~~')) {
        node = document.createElement('del');
        node.textContent = token.slice(2, -2);
      } else if (token.startsWith('*') || token.startsWith('_')) {
        node = document.createElement('em');
        node.textContent = token.slice(1, -1);
      } else {
        const parts = token.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
        node = document.createElement('a');
        node.textContent = parts[1];
        node.href = parts[2];
        node.target = '_blank';
        node.rel = 'noopener noreferrer';
      }
      root.append(node);
      offset = match.index + token.length;
    }
    if (offset < source.length) root.append(document.createTextNode(source.slice(offset)));
  }

  function render(target, markdown) {
    target.replaceChildren();
    const lines = String(markdown || '').replace(/\r\n?/g, '\n').split('\n');
    let index = 0;
    while (index < lines.length) {
      const line = lines[index];
      if (!line.trim()) { index++; continue; }
      if (/^\s*\`\`\`/.test(line)) {
        const language = line.trim().slice(3).trim();
        const code = [];
        index++;
        while (index < lines.length && !/^\s*\`\`\`/.test(lines[index])) code.push(lines[index++]);
        if (index < lines.length) index++;
        const pre = document.createElement('pre');
        const codeNode = document.createElement('code');
        if (language) codeNode.dataset.language = language;
        codeNode.textContent = code.join('\n');
        pre.append(codeNode);
        target.append(pre);
        continue;
      }
      if (/^\s*([-*_])(?:\s*\1){2,}\s*$/.test(line)) {
        target.append(document.createElement('hr'));
        index++;
        continue;
      }
      const heading = line.match(/^\s{0,3}(#{1,6})\s+(.+)$/);
      if (heading) {
        const node = document.createElement('h' + Math.min(4, heading[1].length));
        appendInline(node, heading[2].replace(/\s+#+\s*$/, ''));
        target.append(node);
        index++;
        continue;
      }
      if (/^\s*>/.test(line)) {
        const quote = document.createElement('blockquote');
        while (index < lines.length && /^\s*>/.test(lines[index])) {
          const p = document.createElement('p');
          appendInline(p, lines[index++].replace(/^\s*>\s?/, ''));
          quote.append(p);
        }
        target.append(quote);
        continue;
      }
      if (/^\s*[-+*]\s+/.test(line) || /^\s*\d+[.)]\s+/.test(line)) {
        const ordered = /^\s*\d+[.)]\s+/.test(line);
        const list = document.createElement(ordered ? 'ol' : 'ul');
        while (index < lines.length && (ordered ? /^\s*\d+[.)]\s+/ : /^\s*[-+*]\s+/).test(lines[index])) {
          const item = document.createElement('li');
          appendInline(item, lines[index++].replace(ordered ? /^\s*\d+[.)]\s+/ : /^\s*[-+*]\s+/, ''));
          list.append(item);
        }
        target.append(list);
        continue;
      }
      if (line.includes('|') && index + 1 < lines.length && /^\s*\|?\s*:?-{3,}/.test(lines[index + 1])) {
        const cells = value => value.trim().replace(/^\||\|$/g, '').split('|').map(cell => cell.trim());
        const headers = cells(line);
        index += 2;
        const table = document.createElement('table');
        const thead = document.createElement('thead');
        const headRow = document.createElement('tr');
        headers.forEach(value => { const th = document.createElement('th'); appendInline(th, value); headRow.append(th); });
        thead.append(headRow);
        table.append(thead);
        const tbody = document.createElement('tbody');
        while (index < lines.length && lines[index].includes('|') && lines[index].trim()) {
          const row = document.createElement('tr');
          cells(lines[index++]).forEach(value => { const td = document.createElement('td'); appendInline(td, value); row.append(td); });
          tbody.append(row);
        }
        table.append(tbody);
        target.append(table);
        continue;
      }
      const paragraph = document.createElement('p');
      appendInline(paragraph, line);
      index++;
      while (index < lines.length && lines[index].trim() && !/^\s*(\`\`\`|#{1,6}\s|>|[-+*]\s+|\d+[.)]\s+)/.test(lines[index])) {
        paragraph.append(document.createTextNode('\n'));
        appendInline(paragraph, lines[index++]);
      }
      target.append(paragraph);
    }
  }

  window.StockMarkdownRenderer = Object.freeze({ render });
})();