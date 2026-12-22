(function(){
'use strict';
var root=document.getElementById('app'), key='grammar-choice-v2', data={articles:[],answers:{}}, current=null, selected=null, busy=false, removePending=null, idCounter=0;
function esc(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function norm(v){return String(v||'').trim().toLowerCase().replace(/\s+/g,' ');}
function articleDate(a){
 var value=Number(a&&a.createdAt)||0;
 if(!value&&a&&a.id){var m=String(a.id).match(/^a(\d{10,})-/);if(m)value=Number(m[1]);}
 if(!value)return '时间未知';
 var d=new Date(value);
 return isNaN(d.getTime())?'时间未知':d.toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
}
function articleLength(a){
 var plain=String(a&&a.content||'').replace(/\[\[\s*[^\]]+\s*\]\]/g,'').replace(/\s+/g,' ').trim();
 var words=(plain.match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g)||[]).length;
 var chinese=(plain.match(/[\u3400-\u9fff]/g)||[]).length;
 var parts=[];
 if(words)parts.push(words+' 词');
 if(chinese)parts.push(chinese+' 字');
 return parts.length?parts.join(' · '):plain.length+' 字';
}
async function save(){await window.miniapp.storage.set(key,data);}
var promptBase=[
'你是英语语法选填材料整理器，只输出 JSON。',
'完整识别所有文章和题目，尊重原始材料，不改写原文、不丢题。',
'逐篇逐空分类：multiple_choice 表示原题已有选项，原文、空位、选项文字和顺序原样保留；fill_blank 表示原题已有空位但无选项，保留空位和提示词，补答案并生成四个语法干扰项；generated 表示普通文章没有题目空位，才允许自行挖空并生成四选一。同一材料可混合分类。',
'正文 content 使用 [[编号]] 标记可识别的空位，除标记外尽量逐字保留原文。number 是文章内连续的内部序号；sourceNumber 保留材料中的原题号；blankNumber 用于把题目对应到正文标记。题号可以不连续，题目与空位数量暂时不一致时不要放弃文章，尽力按原题号或出现顺序匹配，无法确认的标记待复核或保留为普通空白。',
'输出 JSON：{"articles":[{"title":"标题","content":"带[[1]]标记的正文","source":{"kind":"import|generated","file":"","page":null},"questions":[{"number":1,"blankNumber":"正文标记编号","sourceNumber":"原题号","type":"multiple_choice|fill_blank|generated","options":["选项"],"originalOptions":["原题选项"],"answer":"答案","sourceAnswer":"材料原答案（没有则空字符串）","acceptedAnswers":[],"category":"语法考点","explanation":"结合上下文解释","example":{"english":"例句","chinese":"翻译"},"optionExplanations":{"干扰项":"原因"},"needsReview":false,"reviewReason":""}]}]}。',
'如果材料提供参考答案，必须原样记录到 sourceAnswer；无参考答案则为空字符串。multiple_choice 的 options 原样保留，数量不必是四个；fill_blank/generated 必须恰好四个选项，包含正确答案和三个高质量语法干扰项。',
'每题解释正确答案、具体语法考点和上下文推理；解释控制在 1-2 句，干扰项解释简洁；适合时给例句和翻译。多解填 acceptedAnswers。OCR 模糊、答案不确定、歧义或原选项疑似错误时 needsReview=true 并说明原因，不猜答案，不静默修正。',
'不得添加无关教材年级、考试名称或固定专项内容。'
].join('\n');
function parse(v){if(v&&typeof v==='object')return v;var t=String(v||'').trim(),i=t.indexOf('{'),j=t.lastIndexOf('}');if(i<0||j<i)throw Error('LLM 没有返回有效 JSON');return JSON.parse(t.slice(i,j+1));}
function validate(v,kind){
 var raw=Array.isArray(v)?v:(v&&Array.isArray(v.articles)?v.articles:[v]),articles=[],skipped=[],warnings=[];
 raw.forEach(function(a,ix){
  try{
   if(!a||typeof a!=='object'||typeof a.content!=='string'||!a.content.trim())throw Error('缺少可用正文');
   var qs=Array.isArray(a.questions)?a.questions:[],used=[],marks=[];
   var content=a.content.replace(/\[\[\s*([^\]]+?)\s*\]\]/g,function(all,n){marks.push(String(n).trim());return all;});
   if(!marks.length){
    content=content.replace(/_{2,}|[（(]\s*[）)]/g,function(all){marks.push(String(marks.length+1));return '[['+marks.length+']]';});
    if(marks.length)warnings.push('第 '+(ix+1)+' 篇：已从下划线/空括号恢复 '+marks.length+' 处空位。');
   }
   if(!marks.length)throw Error('没有识别到可对应题目的空位');
   var questions=[],markIndex=0;
   // 原题“（1）”紧邻点击空位时，删除重复的原题号，保留后面的提示词。
   content=content.replace(/[（(]\\s*(\\d+)\\s*[）)]\\s*(?=\\[\\[\\s*\\1\\s*\\]\\])/g,'');
   content=content.replace(/\[\[\s*([^\]]+?)\s*\]\]/g,function(all,rawNumber){
    var token=String(rawNumber).trim(),found=-1;
    for(var k=0;k<qs.length;k++){
     if(used[k]||!qs[k]||typeof qs[k]!=='object')continue;
     var ids=[qs[k].blankNumber,qs[k].sourceNumber,qs[k].number].filter(function(x){return x!=null;}).map(String);
     if(ids.some(function(x){return norm(x)===norm(token);})){found=k;break;}
    }
    if(found<0){
     for(var n=0;n<qs.length;n++)if(!used[n]&&qs[n]&&typeof qs[n]==='object'){found=n;break;}
    }
    if(found<0){warnings.push('第 '+(ix+1)+' 篇：空位 '+token+' 没有对应题目，保留为空白。');return '____';}
    used[found]=true;
    var q=qs[found],options=Array.isArray(q.options)?q.options.filter(function(x){return x!=null&&String(x).trim()!=='';}).map(String):[];
    var answer=String(q.answer==null?'':q.answer).trim(),sourceAnswer=String(q.sourceAnswer==null?'':q.sourceAnswer).trim();
    if(!answer&&sourceAnswer)answer=sourceAnswer;
    if(answer&&!options.some(function(x){return norm(x)===norm(answer);})&&sourceAnswer&&options.some(function(x){return norm(x)===norm(sourceAnswer);}))answer=sourceAnswer;
    if(answer&&!options.some(function(x){return norm(x)===norm(answer);})){
     var letter=answer.match(/^([A-D])(?:[.)、:：]|\s)/i)||answer.match(/^([A-D])$/i);
     if(letter){var byLetter=options.find(function(x){return new RegExp('^'+letter[1]+'(?:[.)、:：]|\\s)','i').test(x);});if(byLetter)answer=byLetter.replace(/^[A-D](?:[.)、:：]|\s)+/i,'').trim();}
    }
    var accepted=Array.isArray(q.acceptedAnswers)?q.acceptedAnswers.map(String):[];
    var answerValid=!!answer&&options.some(function(x){return norm(x)===norm(answer);});
    var review=q.needsReview===true||!answerValid||options.length<2;
    var type=['multiple_choice','fill_blank','generated'].includes(q.type)?q.type:(options.length?'multiple_choice':'fill_blank');
    if(type!=='multiple_choice'&&options.length!==4)review=true;
    if(review)warnings.push('第 '+(ix+1)+' 篇第 '+(questions.length+1)+' 题：保留题目并标记待复核。');
    var number=questions.length+1;
    questions.push({
     number:number,
     sourceNumber:String(q.sourceNumber==null?(q.number==null?token:q.number):q.sourceNumber),
     type:type,options:options,answer:answer,sourceAnswer:sourceAnswer,
     originalOptions:Array.isArray(q.originalOptions)?q.originalOptions.map(String):[],
     acceptedAnswers:accepted,category:String(q.category||'语法考点'),
     explanation:String(q.explanation||''),example:q.example&&typeof q.example==='object'?q.example:null,
     optionExplanations:q.optionExplanations&&typeof q.optionExplanations==='object'?q.optionExplanations:{},
     needsReview:review,reviewReason:String(q.reviewReason||(review?'答案或选项需要核对':'' ))
    });
    markIndex++;
    return '[['+number+']]';
   });
   var unused=qs.filter(function(q,k){return !used[k];}).length;
   if(unused)warnings.push('第 '+(ix+1)+' 篇：有 '+unused+' 道题没有找到正文空位，已跳过未匹配题目。');
   if(!questions.length)throw Error('正文空位均无法与题目对应');
   var source=a.source&&typeof a.source==='object'?a.source:{kind:kind};
   var title=String(a.title||'').trim();
   if(!title){
    var plain=content.replace(/\[\[\d+\]\]/g,'').replace(/[*_#]/g,'').replace(/\s+/g,' ').trim();
    var first=plain.split(/[。！？.!?；;\n]/)[0].trim();
    title=(first||String(source.file||'').replace(/\.[^.]+$/,'')||('导入文章 '+(ix+1))).slice(0,36);
   }
   articles.push({id:'a'+Date.now()+'-'+(++idCounter),createdAt:Date.now(),title:title,content:content,source:source,questions:questions});
  }catch(e){skipped.push('第 '+(ix+1)+' 篇：'+(e&&e.message?e.message:String(e)));}
 });
 return {articles:articles,skipped:skipped,warnings:warnings};
}
function render(){
 if(!current){
  var rows=data.articles.map(function(a){return '<button class="article-item" data-id="'+esc(a.id)+'"><b>'+esc(a.title)+'</b><div class="article-meta"><span>'+esc(articleDate(a))+'</span><span>'+esc(articleLength(a))+'</span><span>'+a.questions.length+' 题</span></div></button>';}).join('');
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
 var start=0,end=a.content.length,boundary=/[.!?](?:["')\]]*)?(?=\s|$)|\n+/g,m;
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
  if(!records.length)throw Error('输出文件中没有找到完整的文章 JSON 对象；已完成的文章内容可能未写入文件。');
  var articles=[];
  records.forEach(function(record){
   if(record&&Array.isArray(record.articles))articles=articles.concat(record.articles);
   else if(record&&record.article&&typeof record.article==='object')articles.push(record.article);
   else articles.push(record);
  });
  return articles;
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
  +'请尽最大努力识别本输入单元中的每一篇文章和每一道题。不要因为 OCR 模糊、分页、题号不连续、空位数量暂时不一致、选项格式不统一或某一处内容损坏而放弃整份材料。'
  +'按文章分别输出：每篇文章一个独立、完整的 JSON 对象，按材料顺序输出。先输出已成功识别的完整文章，再继续下一篇；某篇确实无法还原时跳过该篇并继续后面的文章。不要把全部文章包成一个大对象。'
  +'source.kind 固定为 import，source.file 填写来源文件名，能确定页码时填写 source.page，否则为 null。尽可能保留原文、段落顺序、原题号、跨页题号、提示词、原选项和参考答案。不要为了符合格式而改写原文或删掉可识别的题目。'
  +'逐篇识别题型：已有选择题保留原文空位和原选项；已有纯填空题保留空位和提示词，补充答案与语法干扰项；普通文章才自行挖空。混合题型按每题实际情况处理。'
  +'正文用 [[编号]] 标记可对应的空位；questions 中用 blankNumber 对应正文标记，并保留 sourceNumber 原题号。内部 number 可以重新连续编号。若原题号或空位无法可靠辨认，仍尽可能按出现顺序对应，并将 needsReview 设为 true，说明原因。'
  +'只有能确认答案时才填写 answer；不确定、OCR 模糊、多解或材料答案矛盾时，不要猜，标记 needsReview=true，填写 reviewReason。选项无法完整识别时保留能识别的选项，不要编造原选项；新生成的题目尽量提供四个选项。'
  +'每题解析简洁说明正确答案、语法考点和上下文依据；材料中已有参考答案填写 sourceAnswer。文章内容局部不可读时，保留其余可读部分，不要因此丢弃整篇。'
  +'必须使用 OutputService 创建 JSON 文件，format 为 jsonl；每完成一篇文章，就将该篇完整 JSON 对象作为一条 JSONL 记录追加到文件，再继续下一篇。不要先在内存中拼接整份文件后才写入。每次 output_append 的 content 不超过约 2000 个字符；单篇对象较长时可以分片，但按原顺序追加。最后调用 output_finalize。若处理到一半失败，已追加的完整文章必须保留。';
 var result=await window.miniapp.llm.execute({
  prompt:outputPrompt('容错导入材料识别',detail),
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
   var checked=validate({articles:batch.articles},'generated');
   if(!checked.articles.length)throw Error('没有文章能够完成题目与空位匹配。'+checked.skipped.join('；'));
   data.articles=data.articles.concat(checked.articles);
   await save();
   current=null;selected=null;render();
   setStatus('已保存 '+checked.articles.length+' 篇文章。'+(checked.skipped.length?'跳过 '+checked.skipped.length+' 篇：'+checked.skipped.join('；'):'')+(batch.ignored?'另有 '+batch.ignored+' 篇超出要求，已忽略。':'')+(checked.warnings.length?'待复核 '+checked.warnings.length+' 项。':''));
   return;
  }
  var units=[];
  if(chosen&&typeof chosen.text==='string'&&chosen.text.trim())units.push({input:{text:chosen.text},files:[],name:'粘贴文本'});
  var selectedFiles=chosen&&Array.isArray(chosen.files)?chosen.files:[];
  selectedFiles.forEach(function(file,index){units.push({input:undefined,files:[file],name:String(file&&file.name||('文件 '+(index+1)))});});
  if(!units.length)throw Error('没有收到可识别的文本或文件。');
  var imported=0,skipped=[],warnings=[],failed=[];
  for(var u=0;u<units.length;u++){
   setStatus('正在尽力识别 '+(u+1)+' / '+units.length+'：'+units[u].name+'… 已保存 '+imported+' 篇');
   try{
    var records=await importOne(units[u].input,units[u].files,chosen&&chosen.pdfMode,units[u].name,u+1,units.length);
    var checked=validate({articles:records},'import');
    skipped=skipped.concat(checked.skipped.map(function(x){return units[u].name+'：'+x;}));
    warnings=warnings.concat(checked.warnings.map(function(x){return units[u].name+'：'+x;}));
    for(var r=0;r<checked.articles.length;r++){
     data.articles.push(checked.articles[r]);
     try{await save();imported++;}
     catch(saveError){data.articles.pop();failed.push(units[u].name+'：保存失败 - '+(saveError.message||String(saveError)));}
    }
    if(!checked.articles.length&&!checked.skipped.length)skipped.push(units[u].name+'：没有识别到可保存的文章。');
   }catch(fileError){failed.push(units[u].name+'：'+(fileError&&fileError.message?fileError.message:String(fileError)));}
  }
  current=null;selected=null;render();
  var summary='导入完成：成功保存 '+imported+' 篇。';
  if(skipped.length)summary+=' 跳过 '+skipped.length+' 篇：'+skipped.slice(0,8).join('；')+(skipped.length>8?'；另有 '+(skipped.length-8)+' 项':'');
  if(failed.length)summary+=' 处理失败 '+failed.length+' 项：'+failed.slice(0,5).join('；')+(failed.length>5?'；另有 '+(failed.length-5)+' 项':'');
  if(warnings.length)summary+=' 另有 '+warnings.length+' 项需要复核。';
  if(!imported)summary+=' 本次没有可保存文章；请查看跳过原因。';
  setStatus(summary);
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