(() => {
  const S = window.VocabState;
  const V = window.VocabView;

  window.switchTab = (tab) => {
    S.tab = tab;
    document.querySelectorAll('.tab').forEach(b => {
      b.classList.toggle('active', b.dataset.tab === tab);
    });
    V.render();
  };
  window.renderStats = () => {
    const total = window.VocabWords.WORDS.length;
    document.getElementById('stat-total').textContent = String(total);
    document.getElementById('stat-done').textContent = String(S.index.practicedWordIds.length);
    document.getElementById('stat-answered').textContent = String(S.stats.answered);
    const acc = S.stats.answered ? Math.round(S.stats.correct / S.stats.answered * 100) : 0;
    document.getElementById('stat-accuracy').textContent = acc + '%';
  };

  const init = async () => {
    const panel = document.getElementById('panel');
    panel.textContent = '正在加载词库与存档…';
    panel.className = 'panel loading';
    try {
      await S.loadIndex();
    } catch (e) {
      console.error('加载存档失败', e);
    }
    panel.className = 'panel';
    window.renderStats();
    window.switchTab('study');
  };

  window.VocabAiAdvisor.init();

  // 统计区折叠开关
  const toggle = document.getElementById('stats-toggle');
  const stats = document.getElementById('stats');
  const arrow = document.getElementById('stats-arrow');
  toggle.addEventListener('click', () => {
    const collapsed = stats.classList.toggle('collapsed');
    toggle.setAttribute('aria-expanded', String(!collapsed));
    arrow.textContent = collapsed ? '▸' : '▾';
  });

  document.querySelectorAll('.tab').forEach(b => {
    b.addEventListener('click', () => window.switchTab(b.dataset.tab));
  });

  init();
})();
