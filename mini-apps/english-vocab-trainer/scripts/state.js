(() => {
  const INDEX_KEY = 'vocab-index';
  const STATE_KEY = 'vocab-state';
  const SETUP_KEY = 'vocab-setup';
  const HISTORY_PAGE = 20;

  const S = {
    INDEX_KEY, STATE_KEY, SETUP_KEY, HISTORY_PAGE,
    // 持久化索引: { questionIds:[], practicedWordIds:[] }
    index: { questionIds: [], practicedWordIds: [] },
    // 软件状态(不持久化): { answers:{}, byWord:{} }
    stats: { answered: 0, correct: 0 },
    // 当前练习: { questions:[], idx:0, selected:'', checked:false, results:[], types:[], count:10 }
    session: null,
    // 当前查看的历史题目详情
    detail: null,
    // UI 状态
    tab: 'study',
    busy: false,
    // 缓存已加载的题目记录
    cache: {},
    historyLoaded: 0,
    historyLoading: false,

    el: (tag, cls, text) => {
      const n = document.createElement(tag);
      if (cls) n.className = cls;
      if (text !== undefined) n.textContent = text;
      return n;
    },
    button: (text, cls, fn, disabled) => {
      const b = S.el('button', cls, text);
      b.type = 'button';
      if (disabled) b.disabled = true;
      b.addEventListener('click', fn);
      return b;
    },
    uid: () => 'q' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8),

    loadIndex: async () => {
      const raw = await window.miniapp.storage.get(INDEX_KEY);
      if (raw && typeof raw === 'object') {
        S.index.questionIds = Array.isArray(raw.questionIds) ? raw.questionIds : [];
        S.index.practicedWordIds = Array.isArray(raw.practicedWordIds) ? raw.practicedWordIds : [];
      }
      const setup = await window.miniapp.storage.get(SETUP_KEY);
      if (setup && typeof setup === 'object') {
        const validTypes = Array.isArray(setup.types)
          ? setup.types.filter(type => window.VocabQuiz.TYPES.some(item => item.key === type))
          : [];
        S.pendingTypes = validTypes.length ? Array.from(new Set(validTypes)) : ['zh2en', 'en2zh'];
        S.pendingCount = [5, 10, 15, 20].includes(Number(setup.count)) ? Number(setup.count) : 10;
      }
      const st = await window.miniapp.storage.get(STATE_KEY);
      if (st && typeof st === 'object') {
        S.stats.answered = Number(st.answered) || 0;
        S.stats.correct = Number(st.correct) || 0;
      }
    },

    saveSetup: async () => {
      await window.miniapp.storage.set(SETUP_KEY, {
        types: (S.pendingTypes || ['zh2en', 'en2zh']).slice(),
        count: S.pendingCount || 10
      });
    },

    saveStats: async () => {
      await window.miniapp.storage.set(STATE_KEY, {
        answered: S.stats.answered,
        correct: S.stats.correct
      });
    },

    // 保存一道题的作答记录
    saveAttempt: async (question, selected, correct) => {
      const id = S.uid();
      const record = {
        id,
        createdAt: Date.now(),
        type: question.type,
        typeLabel: question.typeLabel,
        wordId: question.wordId,
        word: question.word,
        prompt: question.prompt,
        hint: question.hint,
        options: question.options,
        answer: question.answer,
        answerDetail: question.answerDetail,
        selected: selected || '',
        correct: !!correct
      };
      await window.miniapp.storage.set('attempt-' + id, record);
      S.index.questionIds.push(id);
      if (S.index.practicedWordIds.indexOf(question.wordId) < 0) {
        S.index.practicedWordIds.push(question.wordId);
      }
      await window.miniapp.storage.set(INDEX_KEY, S.index);
      S.cache[id] = record;
      return record;
    },

    loadAttemptsPage: async () => {
      const ids = S.index.questionIds.slice().reverse().slice(S.historyLoaded, S.historyLoaded + S.HISTORY_PAGE);
      const missing = ids.filter(id => !S.cache[id]);
      if (missing.length) {
        const records = await Promise.all(missing.map(id => window.miniapp.storage.get('attempt-' + id)));
        records.forEach((r, i) => { if (r) S.cache[missing[i]] = r; });
      }
      S.historyLoaded += ids.length;
      return ids;
    },

    startSession: (pool, types, count) => {
      S.session = {
        questions: window.VocabQuiz.generateRound(pool, types, count),
        idx: 0,
        selected: '',
        checked: false,
        results: [],
        types: types.slice(),
        count: count
      };
      S.detail = null;
    }
  };

  window.VocabState = S;
})();
