(() => {
  const TYPES = [
    { key: 'zh2en', label: '中译英', desc: '看中文释义，选出正确的英文单词' },
    { key: 'en2zh', label: '英译中', desc: '看英文单词，选出正确的中文释义' },
    { key: 'context', label: '语境理解', desc: '根据句子语境，选出合适的单词' },
    { key: 'spell', label: '拼写挖空', desc: '单词挖去若干字母，选出正确的字母填入' },
    { key: 'cloze', label: '完型填空', desc: '例句挖空，结合语境选出正确单词' }
  ];

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function pickDistractors(pool, targetId, count, keyFn) {
    const others = pool.filter(x => x.id !== targetId);
    const seen = new Set();
    const out = [];
    for (const item of shuffle(others)) {
      const val = keyFn(item);
      if (!val || seen.has(val)) continue;
      seen.add(val);
      out.push(val);
      if (out.length >= count) break;
    }
    return out;
  }

  function makeOptions(correct, distractors) {
    return { options: shuffle([correct].concat(distractors)), answer: correct };
  }

  // 在例句中挖掉目标词（容忍词形变化：词根 + 常见后缀）
  function blankExample(example, word, placeholder) {
    const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const patterns = [
      new RegExp('\\b' + escaped + '(s|es|ed|d|ing|ly)?\\b', 'i'),
      new RegExp(escaped, 'i')
    ];
    for (const re of patterns) {
      if (re.test(example)) return example.replace(re, placeholder);
    }
    return example + '  (' + word + ' ...)';
  }

  function buildQuestion(type, target, pool) {
    let prompt, hint, options, answer, answerDetail;

    if (type === 'zh2en') {
      prompt = target.meaning;
      hint = '选出对应的英文单词';
      const built = makeOptions(target.word, pickDistractors(pool, target.id, 3, x => x.word));
      options = built.options; answer = built.answer;
      answerDetail = target.word + ' ' + target.phonetic + ' · ' + target.example;
    } else if (type === 'en2zh') {
      prompt = target.word;
      hint = target.phonetic + ' · 选出正确的中文释义';
      const built = makeOptions(target.meaning, pickDistractors(pool, target.id, 3, x => x.meaning));
      options = built.options; answer = built.answer;
      answerDetail = target.meaning + ' · ' + target.example;
    } else if (type === 'context') {
      prompt = blankExample(target.example, target.word, '______');
      hint = '结合语境，选出空缺处的单词（' + target.translation + '）';
      const built = makeOptions(target.word, pickDistractors(pool, target.id, 3, x => x.word));
      options = built.options; answer = built.answer;
      answerDetail = target.word + ' · ' + target.meaning;
    } else if (type === 'spell') {
      // 拼写挖空：选项为单个字母，选出填入空格处的字母
      const chars = target.word.split('');
      const len = chars.length;
      const hideCount = Math.max(1, Math.min(2, Math.floor(len / 3)));
      const indices = shuffle(chars.map((_, i) => i)).slice(0, hideCount);
      const hiddenIndex = indices[0]; // 只填一个空，避免多空歧义
      const correctLetter = chars[hiddenIndex];
      const masked = chars.map((c, i) => i === hiddenIndex ? '_' : c).join('');
      prompt = masked + '  （第 ' + (hiddenIndex + 1) + ' 个字母）';
      hint = target.meaning + ' · 选出填入空格处的字母';
      const letters = 'abcdefghijklmnopqrstuvwxyz'.split('');
      const distractors = shuffle(letters.filter(l => l !== correctLetter)).slice(0, 3);
      const built = makeOptions(correctLetter, distractors);
      options = built.options; answer = built.answer;
      answerDetail = '完整拼写：' + target.word + ' ' + target.phonetic + ' · ' + target.meaning;
    } else if (type === 'cloze') {
      prompt = blankExample(target.example, target.word, '___');
      hint = '完型填空：根据句意选出合适的词（' + target.translation + '）';
      const built = makeOptions(target.word, pickDistractors(pool, target.id, 3, x => x.word));
      options = built.options; answer = built.answer;
      answerDetail = target.word + ' · ' + target.meaning + ' · ' + target.example;
    }

    return {
      type,
      typeLabel: (TYPES.find(t => t.key === type) || {}).label || type,
      wordId: target.id,
      word: target.word,
      prompt: prompt,
      hint: hint,
      options: options,
      answer: answer,
      answerDetail: answerDetail
    };
  }

  function generateRound(pool, types, count) {
    const requestedTypes = Array.from(new Set(types || []))
      .filter(type => TYPES.some(item => item.key === type));
    if (!requestedTypes.length || count <= 0) return [];

    // 先按用户选中的题型筛选可出题单词，绝不擅自切换到其他题型。
    const eligible = pool.filter(word => requestedTypes.some(type => {
      if ((type === 'context' || type === 'cloze') && !word.example) return false;
      return true;
    }));
    return shuffle(eligible).slice(0, count).map(word => {
      const usableTypes = requestedTypes.filter(type => {
        if ((type === 'context' || type === 'cloze') && !word.example) return false;
        return true;
      });
      const type = usableTypes[Math.floor(Math.random() * usableTypes.length)];
      return buildQuestion(type, word, pool);
    });
  }

  window.VocabQuiz = { TYPES, generateRound, buildQuestion, shuffle };
})();
