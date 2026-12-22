(function(){
'use strict';
var root=document.getElementById('app'), key='grammar-choice-v2', data={articles:[],answers:{}}, current=null, selected=null, busy=false, removePending=null, idCounter=0;
function esc(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function norm(v){return String(v||'').trim().toLowerCase().replace(/\s+/g,' ');}
var promptBase=[
'你是英语语法选填材料整理器，只输出 JSON。',
'完整识别所有文章和题目，尊重原始材料，不改写原文、不丢题。',
'逐篇逐空分类：multiple_choice 表示原题已有选项，原文、空位、选项文字和顺序原样保留；fill_blank 表示原题已有空位但无选项，保留空位和提示词，补答案并生成四个语法干扰项；generated 表示普通文章没有题目空位，才允许自行挖空并生成四选一。同一材料可混合分类。',
'正文 content 使用 [[1]]、[[2]] 标记空位，除标记外逐字保留原文。number 是文章内连续的内部序号；sourceNumber 必须保留材料中的原题号，不能把跨文章或跨页的原题号丢掉。questions 与标记一一对应。',
'输出 JSON：{"articles":[{"title":"标题","content":"带[[1]]标记的正文","source":{"kind":"import|generated","file":"","page":null},"questions":[{"number":1,"sourceNumber":"原题号","type":"multiple_choice|fill_blank|generated","options":["选项"],"originalOptions":["原题选项"],"answer":"答案","sourceAnswer":"材料原答案（没有则空字符串）","acceptedAnswers":[],"category":"语法考点","explanation":"结合上下文解释","example":{"english":"例句","chinese":"翻译"},"optionExplanations":{"干扰项":"原因"},"needsReview":false,"reviewReason":""}]}]}。',
'如果材料提供参考答案，必须原样记录到 sourceAnswer；无参考答案则为空字符串。multiple_choice 的 options 原样保留，数量不必是四个；fill_blank/generated 必须恰好四个选项，包含正确答案和三个高质量语法干扰项。',
'每题解释正确答案、具体语法考点和上下文推理；解释控制在 1-2 句，干扰项解释简洁；适合时给例句和翻译。多解填 acceptedAnswers。OCR 模糊、答案不确定、歧义或原选项疑似错误时 needsReview=true 并说明原因，不猜答案，不静默修正。',
'不得添加无关教材年级、考试名称或固定专项内容。'
].join('\n');
function parse(v){if(v&&typeof v==='object')return v;var t=String(v||'').trim(),i=t.indexOf('{'),j=t.lastIndexOf('}');if(i<0||j<i)throw Error('LLM 没有返回有效 JSON');return JSON.parse(t.slice(i,j+1));}
function validate(v,kind){
 if(!v||!Array.isArray(v.articles)||!v.articles.length)throw Error('没有识别到文章。');
 return v.articles.map(function(a,ix){
  if(!a||typeof a.content!=='string'||!Array.isArray(a.questions)||!a.questions.length)throw Error('第 '+(ix+1)+' 篇缺少正文或题目。');
  var marks=(a.content.match(/\[\[\d+\]\]/g)||[]).map(function(x){return Number(x.slice(2,-2));});
  var qs=a.questions.slice().sort(function(x,y){return Number(x.number)-Number(y.number);});
  if(marks.length!==qs.length||marks.some(function(n,i){return n!==i+1;})||qs.some(function(q,i){return Number(q.number)!==i+1;}))throw Error('第 '+(ix+1)+' 篇空位、题号和题目数量不一致，已停止导入。');
  var questions=qs.map(function(q,i){
   var options=Array.isArray(q.options)?q.options.map(String):[],answer=String(q.answer||''),review=q.needsReview===true||!answer;
   if(!review&&!options.some(function(x){return norm(x)===norm(answer);}))throw Error('第 '+(ix+1)+' 篇第 '+(i+1)+' 题答案不在选项中。');
   if(q.type!=='multiple_choice'&&!review&&options.length!==4)throw Error('第 '+(ix+1)+' 篇第 '+(i+1)+' 题 AI 选项必须为四个。');
   if(!['multiple_choice','fill_blank','generated'].includes(q.type))throw Error('题目类型无效。');
   return {number:i+1,sourceNumber:q.sourceNumber==null?String(q.number):String(q.sourceNumber),type:q.type,options:options,answer:answer,sourceAnswer:String(q.sourceAnswer||''),originalOptions:Array.isArray(q.originalOptions)?q.originalOptions.map(String):[],acceptedAnswers:Array.isArray(q.acceptedAnswers)?q.acceptedAnswers:[],category:String(q.category||'语法考点'),explanation:String(q.explanation||''),example:q.example||null,optionExplanations:q.optionExplanations||{},needsReview:review,reviewReason:String(q.reviewReason||'需要核对答案')};
  });
  return {id:'a'+Date.now()+'-'+(++idCounter),title:String(a.title||'未命名文章'),content:a.content,source:a.source||{kind:kind},questions:questions};
 });
}
function save(){return window.miniapp.storage.set(key,JSON.stringify(data));}
function render(){
 if(!current){
  var rows=data.articles.map(function(a){return '<button class="article-item" data-id="'+esc(a.id)+'"><b>'+esc(a.title)+'</b><span>'+a.questions.length+' 题</span></button>';}).join('');
  root.innerHTML='<main class="page"><header class="topbar"><span class="brand-mark">Aa</span><div class="brand-copy"><h1>语法选填</h1><p class="subtitle">文章练习 · 语法辨析 · 自动保存</p></div></header><section class="hero"><b>把语法放进真实语境里</b><p>AI 生成文章，或导入文本、PDF、图片。原有填空题和选项会优先保留。</p></section><div class="actions"><button id="generate" class="primary">AI 生成文章</button><button id="import">导入文章或题目</button></div><div id="generator" hidden><label for="article-count">生成篇数（1–20）</label><input id="article-count" type="number" min="1" max="20" value="5"><textarea id="topic" placeholder="输入文章主题或语法要求（可选）"></textarea><button id="create" class="primary">生成并开始练习</button></div><h2>我的文章</h2>'+(rows||'<p class="empty">还没有内容，先生成或导入一篇文章吧。</p>')+'<p id="status" role="status" aria-live="polite"></p></main>';
  bindHome();return;
 }
 var a=data.articles.find(function(x){return x.id===current;});if(!a){current=null;render();return;}
 var text=a.content.split(/(\[\[\d+\]\])/g).map(function(part){var m=part.match(/^\[\[(\d+)\]\]$/);if(!m)return esc(part).replace(/\n/g,'<br>');var n=Number(m[1]),r=data.answers[a.id+':'+n];var q=a.questions.find(function(x){return x.number===n;});return '<button class="blank '+(r?(r.ok?'right':'wrong'):'')+'" data-q="'+n+'">'+esc(q&&q.sourceNumber?q.sourceNumber:n)+'</button>';}).join('');
 root.innerHTML='<main class="page"><header class="practice-head"><button id="back" class="ghost">‹ 文章列表</button><div class="head-actions"><button id="remove">删除文章</button></div></header><header class="topbar"><span class="brand-mark">Aa</span><div class="brand-copy"><h1>语法选填</h1><p class="subtitle">阅读文章，点击圆圈选择答案</p></div></header><h2 class="practice-title">'+esc(a.title)+'</h2><p class="practice-progress">已答 '+a.questions.filter(function(q){return data.answers[a.id+':'+q.number];}).length+' / '+a.questions.length+' 题</p><section class="card">'+text+'</section>'+(selected?questionHtml(a,selected):'')+'</main>';
 bindPractice(a);
}
function questionSentence(a,q){
 var marker='[['+q.number+']]',index=a.content.indexOf(marker);
 if(index<0)return '';
 var start=0,end=a.content.length,boundary=/[.!?](?:["')\\]]*)?(?=\\s|$)|\\n+/g,m;
 while((m=boundary.exec(a.content))){var after=m.index+m[0].length;if(after<=index)start=after;else if(m.index>=index+marker.length){end=after;break;}}
 var sentence=a.content.slice(start,end).trim();
 return esc(sentence).replace(esc(marker),'<span class="sentence-blank">____</span>');
}
function questionHtml(a,n){
 var q=a.questions.find(function(x){return x.number===n;});if(!q)return '';
 var rec=data.answers[a.id+':'+n],opts=q.options.map(function(o){var cls='';if(rec&&norm(o)===norm(q.answer))cls='correct';if(rec&&norm(o)===norm(rec.value)&&norm(o)!==norm(q.answer))cls='wrong';return '<button class="option '+cls+'" data-opt="'+esc(o)+'" '+(q.needsReview?'disabled':'')+'>'+esc(o)+'</button>';}).join('');
 var feedback='';if(rec)feedback='<div class="explanation"><b>'+(rec.ok?'回答正确':'再看一下')+'</b><p>正确答案：'+esc(q.answer)+'</p>'+(q.sourceAnswer&&norm(q.sourceAnswer)!==norm(q.answer)?'<p>材料参考答案：'+esc(q.sourceAnswer)+'</p>':'')+'<p>语法考点：'+esc(q.category)+'</p><p>'+esc(q.explanation)+'</p>'+(q.example&&q.example.english?'<p>例句：'+esc(q.example.english)+'<br>'+esc(q.example.chinese||'')+'</p>':'')+Object.keys(q.optionExplanations||{}).map(function(k){return '<p>'+esc(k)+'：'+esc(q.optionExplanations[k])+'</p>';}).join('')+'</div>';
 return '<div class="mask" id="mask"><section class="sheet"><button id="close">关闭</button><h3>第 '+esc(q.sourceNumber||n)+' 题</h3>'+(questionSentence(a,q)?'<div class="question-sentence">'+questionSentence(a,q)+'</div>':'')+(q.needsReview?'<p class="review">需要核对：'+esc(q.reviewReason)+'</p>':'')+'<div class="options">'+opts+'</div>'+feedback+'</section></div>';
}
function setStatus(t){var e=document.getElementById('status');if(e)e.textContent=t;}
function parseJsonRecords(source){
 var records=[],start=-1,depth=0,inString=false,escaped=false;
 for(var i=0;i<source.length;i++){
  var ch=source[i];
  if(start<0){if(ch==='{'){start=i;depth=1;inString=false;escaped=false;}continue;}
  if(inString){if(escaped)escaped=false;else if(ch==='\\')escaped=true;else if(ch==='"')inString=false;continue;}
  if(ch==='"')inString=true;
  else if(ch==='{')depth++;
  else if(ch==='}'&&--depth===0){
   try{var item=JSON.parse(source.slice(start,i+1));if(item&&typeof item==='object'&&!Array.isArray(item))records.push(item);}catch(e){}
   start=-1;
  }
 }
 return records;
}
function outputPrompt(mode,extra){
 return promptBase+'\n任务模式：'+mode+'\n'+(extra||'')+'\n'
  +'【重要：以下文件输出要求覆盖前文普通 JSON 回复格式】本次必须使用 OutputService 创建并返回 JSON 文件，不要在普通文本回复中输出文章内容。\n'
  +'先调用 output_create 创建 format 为 json 的文件，再调用 output_append 追加内容，最后调用 output_finalize。\n'
  +'文件内容采用 JSONL：每篇文章是一个独立、完整的 JSON 对象，对象之间以换行分隔，不要包裹 articles 数组。每个对象包含 title、content、source、questions 字段，字段结构遵循前述定义。\n'
  +'先准备完整 JSON 对象，再按原顺序追加；每次 output_append 的 content 不超过约 2000 个字符，可以在 JSON 对象内部切分，但必须严格按顺序原样追加，不得重复或遗漏字符。全部追加后再调用 output_finalize。\n'
  +'最终普通文本回复只简短说明文件已生成。';
}
function parseOutputFile(result){
 var file=(Array.isArray(result&&result.files)?result.files:[]).find(function(x){
  var name=String(x&&x.name||'').toLowerCase(),mime=String(x&&x.mimeType||'').toLowerCase();
  return (name.endsWith('.json')||name.endsWith('.jsonl')||mime.includes('json'))&&x.blob&&typeof x.blob.text==='function';
 });
 if(!file)throw Error('LLM 没有通过 OutputService 返回 JSON 文件；请确认已完成创建、追加和 finalize。');
 return file.blob.text().then(function(source){
  var records=parseJsonRecords(String(source||'').replace(/^\uFEFF/,''));
  if(!records.length)throw Error('输出文件中没有找到有效的文章 JSON 对象。');
  return records;
 });
}
async function generateArticles(extra,total){
 var context='一次性生成 '+total+' 篇完整文章。必须在本次执行中一次性完成全部文章，不得拆分成多轮请求，也不得只返回一篇。'
  +'每篇文章约 150-250 词，设置 8-10 个有代表性的语法空位。'
  +'每篇文章的 source.kind 固定为 generated，source.file 为空字符串，source.page 为 null。'
  +'每个空位必须有四个选项、正确答案、语法考点、结合上下文的解析和干扰项解析。'
  +'每篇文章都应有独立主题和标题，文章之间避免重复。'
  +'必须恰好输出 '+total+' 篇文章，每篇对应 JSONL 中的一行完整 JSON 对象。文章数量只按顶层文章对象计数，不得把题目、段落或解析拆成文章。完成 '+total+' 篇后立即停止，不得追加其他文章。';
 var previousTitles=data.articles.filter(function(a){return a.source&&a.source.kind==='generated';}).map(function(a){return a.title;}).slice(-30);
 var result=await window.miniapp.llm.execute({
  prompt:outputPrompt('AI 批量生成',context+'\\n主题或要求：'+(extra||'未指定，请自由选择适合学习的日常主题。')+'\\n已生成标题（避免重复）：'+previousTitles.join('；')),
  input:{requestedTotal:total,topic:extra||'',previousGeneratedTitles:previousTitles}
 });
 var records=await parseOutputFile(result);
 if(records.length<total)throw Error('批量生成结果数量不足：要求 '+total+' 篇，实际 '+records.length+' 篇；本批次未保存。');
 return {articles:records.slice(0,total),ignored:records.length-total};
}
async function importOne(input,files,pdfMode,fileName,index,total){
 var detail='本次处理第 '+index+' / '+total+' 个输入单元，来源文件：'+(fileName||'粘贴文本')+'。'
  +'必须完整识别本输入单元中的全部文章和题目，不得只返回前几篇。'
  +'source.kind 固定为 import，source.file 填写来源文件名，能确定页码时填写 source.page，否则为 null。'
  +'文件中若有多篇文章，必须逐篇输出独立 JSON 对象；保留原题号、跨页题号和原文。'
  +'已有选择题和已有填空题必须全部保留，不得减少题目；只有普通文章需要新挖空时，每篇控制在 5-6 题。解析每题用 1-2 句说明答案、考点和上下文依据，干扰项说明简洁，避免重复复述原文。'
  +'输出每篇文章的 JSON 对象时，必须使用 OutputService JSONL 文件输出，并按约 2000 字符分片追加。';
 var result=await window.miniapp.llm.execute({
  prompt:outputPrompt('导入材料识别',detail),
  input:input,
  files:files||[],
  pdfMode:pdfMode==='images'?'images':'text'
 });
 return parseOutputFile(result);
}
async function run(mode,chosen,extra,count){
 if(busy)return;
 busy=true;
 try{
  if(mode==='AI 生成'){
   var total=Math.max(1,Math.min(20,Number(count)||5));
   setStatus('正在一次性生成 '+total+' 篇文章…');
   var batch=await generateArticles(extra,total);
   var items=validate({articles:batch.articles},'generated');
   data.articles=data.articles.concat(items);
   await save();
   current=null;selected=null;render();
   setStatus('已一次性生成并保存 '+items.length+' 篇文章。'+(batch.ignored?'另有 '+batch.ignored+' 篇超出要求，已忽略。':''));
   return;
  }
  var units=[];
  if(chosen&&typeof chosen.text==='string'&&chosen.text.trim()){
   units.push({input:{text:chosen.text},files:[],name:'粘贴文本'});
  }
  var selectedFiles=chosen&&Array.isArray(chosen.files)?chosen.files:[];
  selectedFiles.forEach(function(file,index){
   units.push({input:undefined,files:[file],name:String(file&&file.name||('文件 '+(index+1)))});
  });
  if(!units.length)throw Error('没有收到可识别的文本或文件。');
  var imported=0;
  for(var u=0;u<units.length;u++){
   setStatus('正在识别 '+(u+1)+' / '+units.length+'：'+units[u].name+'…');
   var records=await importOne(units[u].input,units[u].files,chosen&&chosen.pdfMode,units[u].name,u+1,units.length);
   var items=validate({articles:records},'import');
   data.articles=data.articles.concat(items);
   await save();
   imported+=items.length;
  }
  current=null;selected=null;render();
  setStatus('已识别并保存 '+imported+' 篇文章。');
 }catch(e){
  current=null;selected=null;render();
  setStatus((e&&e.message?e.message:String(e))+'；此前已成功保存的文章不会丢失。');
 }finally{busy=false;}
}
function bindHome(){
 document.getElementById('generate').onclick=function(){var p=document.getElementById('generator');p.hidden=!p.hidden;};
 document.getElementById('create').onclick=function(){run('AI 生成',null,document.getElementById('topic').value,document.getElementById('article-count').value);};
 document.getElementById('import').onclick=async function(){try{var v=await window.miniapp.input.request();if(v)await run('导入材料识别',v,'');}catch(e){setStatus(e.message||String(e));}};
 document.querySelectorAll('[data-id]').forEach(function(b){b.onclick=function(){current=b.dataset.id;selected=null;render();};});
}
function bindPractice(a){
 document.getElementById('back').onclick=function(){current=null;selected=null;removePending=null;render();};
 document.getElementById('remove').onclick=async function(){if(removePending!==a.id){removePending=a.id;this.textContent='再次点击确认删除';this.classList.add('delete-confirm');return;}data.articles=data.articles.filter(function(x){return x.id!==a.id;});Object.keys(data.answers).forEach(function(k){if(k.indexOf(a.id+':')===0)delete data.answers[k];});await save();current=null;selected=null;removePending=null;render();};
 document.querySelectorAll('[data-q]').forEach(function(b){b.onclick=function(){selected=Number(b.dataset.q);render();};});
 var close=document.getElementById('close');if(close)close.onclick=function(){selected=null;render();};
 var mask=document.getElementById('mask');if(mask)mask.onclick=function(e){if(e.target===mask){selected=null;render();}};
 document.querySelectorAll('[data-opt]').forEach(function(b){b.onclick=async function(){var q=a.questions.find(function(x){return x.number===selected;}),v=b.dataset.opt,ok=[q.answer].concat(q.acceptedAnswers||[]).some(function(x){return norm(x)===norm(v);});data.answers[a.id+':'+selected]={value:v,ok:ok};await save();render();};});
}
window.addEventListener('DOMContentLoaded',async function(){try{var raw=await window.miniapp.storage.get(key),v=typeof raw==='string'?JSON.parse(raw):raw;if(v){data.articles=v.articles||[];data.answers=v.answers||{};}}catch(e){}render();});
})();