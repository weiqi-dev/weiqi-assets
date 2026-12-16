(() => {
  const $ = id => document.getElementById(id);
  function show({ title, subtitle = '', content = '' }) {
    $('llm-output-title').textContent = title || 'AI 分析';
    $('llm-output-subtitle').textContent = subtitle;
    render(content);
    $('llm-output-modal').hidden = false;
  }
  function render(content) {
    window.StockMarkdownRenderer.render($('llm-output-body'), content);
  }
  function hide() { $('llm-output-modal').hidden = true; }
  function init() {
    $('close-llm-output').addEventListener('click', hide);
    $('llm-output-modal').addEventListener('click', event => {
      if (event.target && event.target.dataset.close === 'true') hide();
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !$('llm-output-modal').hidden) hide();
    });
  }
  window.StockLLMOutputModal = Object.freeze({ init, show, render, hide });
})();