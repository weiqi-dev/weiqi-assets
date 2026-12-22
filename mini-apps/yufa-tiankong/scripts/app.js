(function () {
  'use strict';
  var app = document.getElementById('app');
  var D = window.GF_DATA || [];
  var ART = window.GF_ARTICLES || [];
  var TEXT = window.GF_TEXT || {};
  var S = { done: {}, correct: 0, total: 0 };
  var KEY = 'yt_grammar_v1';
  var CIRCLED = ['①','②','③','④','⑤','⑥','⑦','⑧','⑨','⑩'];
  var view = 'home', pid = 1, no = 0, feedback = null;
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function norm(s) { return String(s == null ? '' : s).trim().toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' '); }
  function qid(q) { return q.pid + '-' + q.no; }
  function currentQ() { for (var i = 0; i < D.length; i++) if (D[i].pid === pid && D[i].no === no) return D[i]; return null; }
  function qs() { return D.filter(function (q) { return q.pid === pid; }).sort(function (a, b) { return a.no - b.no; }); }
  function qsFor(p) { return D.filter(function (q) { return q.pid === p; }).sort(function (a, b) { return a.no - b.no; }); }
  function load() { try { var raw = window.miniapp && window.miniapp.storage ? window.miniapp.storage.get(KEY) : null; if (!raw) return; var s = typeof raw === 'string' ? JSON.parse(raw) : raw; if (s && typeof s === 'object') { S.done = s.done || {}; S.correct = s.correct || 0; S.total = s.total || 0; } } catch (e) {} }
  function save() { try { if (window.miniapp && window.miniapp.storage) window.miniapp.storage.set(KEY, JSON.stringify(S)); } catch (e) {} }
  function isRight(q, val) { var v = norm(val), list = [q.ans].concat(q.alt || []); for (var i = 0; i < list.length; i++) if (norm(list[i]) === v) return true; return false; }
  function forms(base) {
    var b = String(base || '').trim(); if (!b) return [];
    var map = {
      show: ['show','shows','showed','showing'], science: ['science','scientist','scientists','scientific'], good: ['good','well','better','best'], understand: ['understand','understood','understanding','to understand'], successful: ['success','succeed','successful','successfully'], one: ['one','first','once','oneness'], dream: ['dream','dreams','dreamed','dreaming'], large: ['large','larger','largest','largely'], find: ['find','finds','found','finding'], quiet: ['quiet','quietly','quietest','quietness'], piece: ['piece','pieces','pieceful','piecing'], study: ['study','studies','studied','studying','to study'], succeed: ['succeed','success','successful','successfully'], it: ['it','its','it’s','itself'], bad: ['bad','badly','worse','worst'], careful: ['careful','carefully','careless','carelessly'], help: ['help','helps','helped','helping'], write: ['write','writes','wrote','written','writing','to write'], place: ['place','places','placed','placing'], use: ['use','uses','used','using','useful','useless','to use'], come: ['come','comes','came','coming'], make: ['make','makes','made','making','to make'], hesitate: ['hesitate','hesitation','hesitating','hesitated'], popular: ['popular','popularly','popularity','unpopular','the most popular'], complete: ['complete','completely','completed','completing'], try: ['try','tries','tried','trying','will try'], color: ['color','colorful','colorless','colors','colourful'], begin: ['begin','begins','began','beginning','to begin'], have: ['have','has','had','having'], lucky: ['lucky','luckily','unlucky','unluckily'], enjoy: ['enjoy','enjoys','enjoyed','enjoying','to enjoy'], well: ['well','better','best','good'], million: ['million','millions','millionth','millionaire'], dangerous: ['danger','dangerous','dangers','dangerously'], safe: ['safe','safely','safety','safer'], work: ['work','works','worked','working'], live: ['live','lives','lived','living','will live'], be: ['am','is','are','was','were','be','being','been'], time: ['time','times','timely','timing'], simple: ['simple','simply','simpler','simplest'], confident: ['confident','confidently','confidence','more confident'], them: ['them','they','their','themselves'], nine: ['nine','ninth','ninety','nineteenth'], art: ['art','artist','artistic','artists'], challenge: ['challenge','challenges','challenged','challenging'], smooth: ['smooth','smoothly','smoother','smoothness'], I: ['I','me','my','myself'], exact: ['exact','exactly','exactness','exacter'], point: ['point','points','pointed','pointing'], intelligence: ['intelligence','intelligent','intelligently','intellectual'], meet: ['meet','meets','met','meeting','to meet'], true: ['true','truth','truly','truthful'], little: ['little','less','least','littlest'], more: ['many','much','more','most'], take: ['take','takes','took','taken','taking'], travel: ['travel','travels','travelled','traveling','to travel'], distance: ['distance','distant','distances','distantly'], give: ['give','gives','gave','given','giving'], story: ['story','stories','storytelling','storyteller'], appear: ['appear','appears','appeared','appearing'], early: ['early','earlier','earliest','earnestly'], comfortable: ['comfortable','comfortably','uncomfortable','uncomfortably'], sound: ['sound','sounds','sounded','sounding'], invent: ['invent','invents','invented','invention','inventor'], brush: ['brush','brushes','brushed','brushing'], idea: ['idea','ideas','ideal','ideally'], he: ['he','him','his','himself'], surprise: ['surprise','surprised','surprising','surprisingly'], eight: ['eight','eighth','eighteen','eighty'], join: ['join','joins','joined','joining','to join'], pass: ['pass','passes','passed','passing','to pass'], far: ['far','farther','further','farthest'], benefit: ['benefit','beneficial','benefits','beneficially'], regard: ['regard','regards','regarded','regarding'], become: ['become','becomes','became','becoming'], year: ['year','years','yearly','yearbook'], world: ['world','worlds','world’s','worldly'], real: ['real','really','reality','realize'], express: ['express','expresses','expressed','expression','to express'], tradition: ['tradition','traditional','traditionally','traditions'], wide: ['wide','widely','wider','widest','width'], accept: ['accept','accepts','accepted','accepting'], think: ['think','thinks','thought','thinking'], regard: ['regard','regards','regarded','regarding'], worry: ['worry','worries','worried','worrying'], expect: ['expect','expects','expected','expecting'], understand: ['understand','understood','understanding','to understand'], open: ['open','opens','opened','opening'], notice: ['notice','notices','noticed','noticing'], realize: ['realize','realizes','realized','realizing'], celebrate: ['celebrate','celebrates','celebrated','celebrating'], die: ['die','dies','died','dying'], inspire: ['inspire','inspires','inspired','inspiring'], protect: ['protect','protects','protected','protecting'], careful: ['careful','carefully','careless','carelessly'], tradition: ['tradition','traditional','traditionally','traditions'], benefit: ['benefit','beneficial','benefits','beneficially'], accept: ['accept','accepts','accepted','accepting']
    };
    return map[b] || [b, b + 's', b + 'ed', b + 'ing'];
  }
  function optionsFor(q) {
    var out = [], ans = q.ans, hint = q.hint || '';
    if ((q.cat === '冠词' || q.cat === '介词' || q.cat === '连词' || q.cat === '序数词') && !hint) {
      var pool = q.cat === '冠词' ? ['a','an','the','不填'] : q.cat === '介词' ? ['in','on','at','for','to','of','with','from','as','by','into','about','without','before','after','through'] : q.cat === '连词' ? ['and','but','because','so','although','though','if','when','before','what','how','while'] : ['one','first','second','third','ninth','eighth'];
      out = pool.slice();
    } else { out = forms(hint); if (out.indexOf(ans) < 0) out.unshift(ans); }
    out = out.filter(function (x) { return x && norm(x) !== norm(ans); });
    var seen = {}; var clean = [];
    for (var i = 0; i < out.length; i++) { var k = norm(out[i]); if (!seen[k]) { seen[k] = 1; clean.push(out[i]); } }
    var seed = q.pid * 131 + q.no * 17;
    for (var j = clean.length - 1; j > 0; j--) { seed = (seed * 1664525 + 1013904223) >>> 0; var t = seed % (j + 1); var tmp = clean[j]; clean[j] = clean[t]; clean[t] = tmp; }
    var opts = clean.slice(0, 3).concat([ans]);
    for (var m = opts.length - 1; m > 0; m--) { seed = (seed * 1664525 + 1013904223) >>> 0; var u = seed % (m + 1); var v = opts[m]; opts[m] = opts[u]; opts[u] = v; }
    return opts;
  }
  function articleHtml() {
    var raw = TEXT[pid] || '', html = '', parts = raw.split(/\[(\d+)\]/);
    for (var i = 0; i < parts.length; i++) {
      if (i % 2 === 1) { var n = parseInt(parts[i], 10); var rec = S.done[pid + '-' + n]; var cls = 'blank' + (rec ? (rec.ok ? ' right' : ' wrong') : ''); html += '<button class="' + cls + '" data-no="' + n + '" type="button">' + (CIRCLED[n - 1] || n) + '</button>'; }
      else { html += esc(parts[i]); }
    }
    return html;
  }
  function homeHtml() {
    var doneCount = Object.keys(S.done).length;
    var acc = S.total ? Math.round(S.correct * 100 / S.total) : 0;
    var list = ART.map(function (a) { var done = qsFor(a.id).filter(function (q) { return S.done[qid(q)]; }).length; return '<button class="article-item" data-pid="' + a.id + '" type="button"><b>' + a.id + '. ' + esc(a.title) + '</b><span>' + done + '/10</span></button>'; }).join('');
    return '<div class="page"><div class="hero"><div class="eyebrow">八年级上册 · 语法专项</div><h1>语法填空</h1><p>15 篇完整短文，150 空全文挖空圈号，逐空四选一。点击圈号作答，即时查看考点与解析。</p><button class="btn primary" id="continue-btn" type="button">继续练习</button></div><div class="stats"><div><b>' + doneCount + '</b><span>已答空数</span></div><div><b>' + S.total + '</b><span>累计作答</span></div><div><b>' + acc + '%</b><span>正确率</span></div></div><div class="section-title">短文列表</div><div class="article-list">' + list + '</div></div>';
  }
  function practiceHtml() {
    var qsList = qs(); var done = qsList.filter(function (q) { return S.done[qid(q)]; }).length;
    var a = ART.filter(function (x) { return x.id === pid; })[0];
    return '<div class="page"><div class="top"><button class="back" id="back" type="button">返回</button><h2>' + pid + '. ' + esc(a ? a.title : '') + '</h2><button class="mini" id="reset" type="button">重做</button></div><div class="progress"><span>已完成 ' + done + ' / ' + qsList.length + ' 空</span><span>点圈号作答</span></div><div class="card"><h3>短文全文</h3><p class="article">' + articleHtml() + '</p><div class="hint">绿色为正确，红色为错误，点击任意圈号可重做该空</div></div></div>' + (feedback ? sheetHtml() : '');
  }
  function sheetHtml() {
    var q = currentQ(); if (!q) return '';
    var opts = optionsFor(q); var rec = S.done[qid(q)]; var chosen = rec ? rec.val : null; var ok = rec ? rec.ok : false;
    var optHtml = opts.map(function (o) { var cls = 'opt'; if (rec) { if (norm(o) === norm(q.ans)) cls += ' correct'; else if (norm(o) === norm(chosen)) cls += ' wrong'; } return '<button class="' + cls + '" data-opt="' + esc(o) + '" type="button">' + esc(o) + '</button>'; }).join('');
    var stem = esc(q.before) + '<span class="under">（' + (CIRCLED[q.no - 1] || q.no) + '）</span>' + esc(q.after);
    return '<div class="mask" id="mask"><div class="sheet"><div class="sheet-head"><b>第 ' + q.no + ' 空</b><button class="close" id="close" type="button">×</button></div><p class="stem">' + stem + '</p>' + (q.hint ? '<div class="prompt">提示词：<b>' + esc(q.hint) + '</b></div>' : '') + '<div class="opts">' + optHtml + '</div>' + (rec ? '<div class="feedback ' + (ok ? 'ok' : 'no') + '"><b>' + (ok ? '回答正确' : '回答错误') + '</b> <span class="tag">' + esc(q.cat || '语法') + '</span><p>正确答案：<b>' + esc(q.ans) + '</b></p><p>' + esc(q.tip || '') + '</p></div>' : '') + '</div></div>';
  }
  function render() { app.innerHTML = view === 'home' ? homeHtml() : practiceHtml(); bind(); }
  function bind() {
    var cont = document.getElementById('continue-btn');
    if (cont) cont.addEventListener('click', function () { var first = ART.filter(function (a) { return qsFor(a.id).some(function (q) { return !S.done[qid(q)]; }); })[0]; openArticle(first ? first.id : 1); });
    var items = app.querySelectorAll('.article-item'); for (var i = 0; i < items.length; i++) items[i].addEventListener('click', function () { openArticle(parseInt(this.getAttribute('data-pid'), 10)); });
    var back = document.getElementById('back'); if (back) back.addEventListener('click', function () { feedback = null; view = 'home'; render(); });
    var reset = document.getElementById('reset'); if (reset) reset.addEventListener('click', function () { qs().forEach(function (q) { delete S.done[qid(q)]; }); save(); feedback = null; render(); });
    var blanks = app.querySelectorAll('.blank'); for (var j = 0; j < blanks.length; j++) blanks[j].addEventListener('click', function () { no = parseInt(this.getAttribute('data-no'), 10); feedback = true; render(); });
    var close = document.getElementById('close'); if (close) close.addEventListener('click', function () { feedback = null; render(); });
    var mask = document.getElementById('mask'); if (mask) mask.addEventListener('click', function (e) { if (e.target === mask) { feedback = null; render(); } });
    var opts = app.querySelectorAll('.opt'); for (var k = 0; k < opts.length; k++) opts[k].addEventListener('click', function () { var q = currentQ(); if (!q) return; var val = this.getAttribute('data-opt'); if (!S.done[qid(q)]) { S.total++; if (isRight(q, val)) S.correct++; } S.done[qid(q)] = { val: val, ok: isRight(q, val) }; save(); render(); });
  }
  function openArticle(p) { pid = p; no = 1; feedback = null; view = 'article'; render(); }
  load(); render();
})();
