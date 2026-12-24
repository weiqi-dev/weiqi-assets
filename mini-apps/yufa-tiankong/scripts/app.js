(function(){
'use strict';
var root=document.getElementById('app'), key='grammar-choice-v2', data={articles:[],answers:{}}, current=null, selected=null, focused=null, busy=false, removePending=null, idCounter=0;
var articleInputOptions={title:'导入文章',hint:'导入英语文章或已有语法填空题。可以直接粘贴内容，也可以添加 PDF、图片或文本文件；原有空位和选项会尽量保留。',placeholder:'粘贴英语文章或语法填空题内容，也可填写补充说明……',attachText:'📎 添加文章文件',submitText:'识别并导入'};
function esc(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
function displayQuestionNumber(value,fallback){
 var text=String(value==null?'':value).trim();
 var wrapped=text.match(/^[（(]\s*(.*?)\s*[）)]$/);
 if(wrapped)text=wrapped[1].trim();
 return text||String(fallback==null?'':fallback);
}
function norm(v){
 return String(v==null?'':v)
  .replace(/&nbsp;|&#160;|&#xA0;/gi,' ')
  .replace(/&#(x[0-9a-f]+|[0-9]+);/gi,function(all,code){
   var n=code.charAt(0).toLowerCase()==='x'?parseInt(code.slice(1),16):parseInt(code,10);
   try{return Number.isFinite(n)?String.fromCodePoint(n):all;}catch(e){return all;}
  })
  .replace(/&amp;/gi,'&').replace(/&quot;/gi,'"').replace(/&#39;|&apos;/gi,"'")
  .replace(/\*\*/g,'')
  .trim().replace(/^(?:\(?[a-d]\)?[.)、:：-]\s*|[a-d]\s+)\s*/i,'')
  .toLowerCase().replace(/[\u00a0\u2007\u202f\s]+/g,' ').trim();
}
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
var generationThemes=[
 'a school science fair','a community garden','an unexpected train journey','a young inventor solving a daily problem',
 'a wildlife rescue','a family-run bakery','a museum mystery','a coastal cleanup',
 'a school exchange trip','a neighborhood festival','a robotics club project','a mountain hiking adventure',
 'a small-town library','a school sports day','an old family photograph','a volunteer project',
 'a space research mission','a traditional craft workshop','a city cycling challenge','a friendship across cultures',
 'a cooking competition','a music performance','a local history discovery','a student starting a small business'
];
function chooseGenerationTheme(){
 var counts={};
 data.articles.forEach(function(a){
  if(a.source&&a.source.kind==='generated'&&a.source.theme)counts[a.source.theme]=(counts[a.source.theme]||0)+1;
 });
 var min=Math.min.apply(null,generationThemes.map(function(t){return counts[t]||0;}));
 var choices=generationThemes.filter(function(t){return (counts[t]||0)===min;});
 return choices[Math.floor(Math.random()*choices.length)];
}
function generationContentKey(article){
 return String(article&&article.content||'').replace(/\[\[\s*[^\]]+\s*\]\]/g,' ')
  .toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
}
var generationPrompt=[
 '根据给定主题创作指定数量的英语短文，语言自然，适合英语学习者。', 
 '在每篇文章中自然设置若干语法空位，用 [[1]]、[[2]] 标记；每个空位配一道四选一题，提供 A、B、C、D 四个选项、正确答案字母、语法考点和简短解析。',
 '只输出 JSONL，每行一篇文章，格式：{"title":"标题","content":"含[[1]]空位的正文","source":{"kind":"generated","file":"","page":null},"questions":[{"number":1,"blankNumber":"1","type":"generated","options":{"A":"...","B":"...","C":"...","D":"..."},"answer":"A","category":"语法考点","explanation":"简短解析"}]}。答案必须与选项对应，正文空位与题目一一对应。'
].join('\n');
var promptBase=[
'你负责整理英语语法选填材料。优先遵守用户补充说明指定的文章范围和数量；未指定范围时才识别材料中的全部文章。尽量保留原文，不改写。',
'逐题判断类型：multiple_choice=原题已有选项，原文空位和选项原样保留；fill_blank=原题已有空位但没有选项，保留空位及括号提示，补答案并生成四选一；generated=普通文章原本没有空位，才自行设题。',
'正文用 [[编号]] 标记空位。每题用 blankNumber 对应正文标记，number 在文章内连续编号，sourceNumber 保留原题号。题号不连续、分页或局部识别不清时，按上下文尽力匹配并标记 needsReview，不要因此丢弃整篇。',
'补充选项必须围绕该空的语法考点、括号提示词/词性提示和上下文设计：先确定考点与正确形式，再生成三个有针对性的易混淆干扰项。提示词是动词时，按上下文考虑时态、语态、非谓语或词形；名词、形容词等按实际考点考虑单复数、比较级、词性变化等。不得随机拼凑无关选项。四个选项中必须只有一个最佳答案；若存在合理多解，标记 needsReview=true 并说明原因。',
'答案必须结合完整句意和上下文判断。answer 只能填写正确选项编号 A、B、C、D 之一，不能填写答案单词或句子。explanation 必须明确写出正确选项对应的答案文本，且 answer 字母必须指向该选项；提交前逐题核对 answer、options 和 explanation 三者一致。options 必须是包含 A、B、C、D 四个键的对象，每个键对应选项文本。sourceAnswer 可保存材料原始答案文本，仅供展示，不参与判题。无法确认答案编号、选项不完整或答案有歧义时标记 needsReview=true，不要猜。',
'标题优先提取材料中该篇文章真实标题，不要把正文第一句话当标题；没有明确标题时，根据文章主旨拟一个简短准确的标题。',
'每题填写 category（具体语法考点）、explanation（结合上下文解释答案，1-2句）和简洁的 optionExplanations；example 可选。原题选项及顺序必须保留，依次放入 A、B、C、D。',
"每篇文章输出一个独立对象，字段结构：{\"title\":\"标题\",\"content\":\"带[[1]]标记的正文\",\"source\":{\"kind\":\"import|generated\",\"file\":\"\",\"page\":null},\"questions\":[{\"number\":1,\"blankNumber\":\"1\",\"sourceNumber\":\"原题号\",\"type\":\"multiple_choice|fill_blank|generated\",\"options\":{\"A\":\"选项文本\",\"B\":\"选项文本\",\"C\":\"选项文本\",\"D\":\"选项文本\"},\"originalOptions\":[],\"answer\":\"B\",\"sourceAnswer\":\"原始答案文本，可为空\",\"category\":\"语法考点\",\"explanation\":\"上下文解析\",\"example\":null,\"optionExplanations\":{},\"needsReview\":false,\"reviewReason\":\"\"}]}。",
'只输出符合结构的数据，不添加无关年级、考试名称或固定专项内容。'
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
   content=content.replace(/[（(]\s*(\d+)\s*[）)]\s*(?=\[\[\s*\1\s*\]\])/g,'');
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
    var q=qs[found],letters=['A','B','C','D'];
    var rawOptions=q.options&&typeof q.options==='object'&&!Array.isArray(q.options)?q.options:{};
    var options={};
    letters.forEach(function(letter){options[letter]=String(rawOptions[letter]==null?'':rawOptions[letter]).trim();});
    var answer=String(q.answer==null?'':q.answer).trim().toUpperCase(),sourceAnswer=String(q.sourceAnswer==null?'':q.sourceAnswer).trim();
    var answerValid=letters.indexOf(answer)>=0;
    var optionsValid=Object.keys(rawOptions).length===4&&letters.every(function(letter){return !!options[letter];});
    var type=['multiple_choice','fill_blank','generated'].includes(q.type)?q.type:(optionsValid?'multiple_choice':'fill_blank');
    // 补选项题先用解析核对模型答案：若解析明确包含某个选项文本，以解析指向的选项为准。
    // 原材料已有选择题保留原始选项与答案顺序，不做自动改写。
    if(type!=='multiple_choice'&&answerValid&&optionsValid){
     var explanationText=norm(q.explanation||''),matched=[],bestLength=0;
     // 按完整英文词/短语匹配，避免 for 命中 therefore 等单词内部的字符。
     letters.forEach(function(letter){
      var optionText=norm(options[letter]);
      var isMentioned=false;
      if(optionText&&/^[a-z0-9][a-z0-9 '\\-]*$/i.test(optionText)){
       var pos=explanationText.indexOf(optionText);
       while(pos>=0){
        var before=pos>0?explanationText.charAt(pos-1):'',after=explanationText.charAt(pos+optionText.length)||'';
        if(!/[a-z0-9]/i.test(before)&&!/[a-z0-9]/i.test(after)){isMentioned=true;break;}
        pos=explanationText.indexOf(optionText,pos+1);
       }
      }else if(optionText){isMentioned=explanationText.indexOf(optionText)>=0;}
      if(isMentioned){
       if(optionText.length>bestLength){matched=[letter];bestLength=optionText.length;}
       else if(optionText.length===bestLength)matched.push(letter);
      }
     });
     if(matched.length===1)answer=matched[0];
    }
    // 原材料已有选择题必须保留原选项顺序；补选项的填空题则打乱位置，并同步修正答案字母。
    if(type!=='multiple_choice'&&answerValid&&optionsValid){
     var shuffled=['A','B','C','D'];
     for(var si=shuffled.length-1;si>0;si--){
      var sj=Math.floor(Math.random()*(si+1)),tmp=shuffled[si];
      shuffled[si]=shuffled[sj];shuffled[sj]=tmp;
     }
     var reordered={};
     shuffled.forEach(function(oldLetter,index){reordered[letters[index]]=options[oldLetter];if(oldLetter===answer)answer=letters[index];});
     options=reordered;
    }
    var generated=kind==='generated'||(a.source&&a.source.kind==='generated');
    // AI 生成时忽略模型没有给出具体原因的泛化 needsReview 标记；
    // 只有答案无法匹配、选项不足或明确指出的歧义才进入待复核。
    var reviewText=String(q.reviewReason||'').trim();
    var explicitReview=q.needsReview===true&&!!reviewText&&!['答案或选项需要核对','需要核对','待复核'].includes(reviewText);
    var review=!answerValid||!optionsValid||(!generated&&q.needsReview===true)||explicitReview;
    var reason='';
    if(!answerValid)reason='正确答案必须是 A、B、C、D 之一';
    else if(!optionsValid)reason='四个选项必须完整提供 A、B、C、D';
    else if(explicitReview)reason=String(q.reviewReason).trim();
    else if(!generated&&q.needsReview===true)reason=String(q.reviewReason||'原题识别存在不确定性');
    if(review)warnings.push('第 '+(ix+1)+' 篇第 '+(questions.length+1)+' 题：'+reason+'。');
    var number=questions.length+1;
    questions.push({
     number:number,
     sourceNumber:String(q.sourceNumber==null?(q.number==null?token:q.number):q.sourceNumber),
     type:type,options:options,answer:answer,sourceAnswer:sourceAnswer,
     originalOptions:Array.isArray(q.originalOptions)?q.originalOptions.map(String):[],
     category:String(q.category||'语法考点'),
     explanation:String(q.explanation||''),example:q.example&&typeof q.example==='object'?q.example:null,
     optionExplanations:q.optionExplanations&&typeof q.optionExplanations==='object'?q.optionExplanations:{},
     needsReview:review,reviewReason:review?reason:''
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
    var fileTitle=String(source.file||'').replace(/\.[^.]+$/,'').trim();
    title=(fileTitle&&raw.length===1?fileTitle:'导入文章 '+(ix+1)).slice(0,36);
   }
   articles.push({id:'a'+Date.now()+'-'+(++idCounter),createdAt:Date.now(),title:title,content:content,source:source,questions:questions});
  }catch(e){skipped.push('第 '+(ix+1)+' 篇：'+(e&&e.message?e.message:String(e)));}
 });
 return {articles:articles,skipped:skipped,warnings:warnings};
}
function render(){
 if(!current){
  var rows=data.articles.slice().sort(function(a,b){var at=Number(a&&a.createdAt)||Number(String(a&&a.id||'').slice(1).split('-')[0])||0,bt=Number(b&&b.createdAt)||Number(String(b&&b.id||'').slice(1).split('-')[0])||0;return bt-at;}).map(function(a){return '<button class="article-item" data-id="'+esc(a.id)+'"><b>'+esc(a.title)+'</b><div class="article-meta"><span>'+esc(articleDate(a))+'</span><span>'+esc(articleLength(a))+'</span><span>'+a.questions.length+' 题</span></div></button>';}).join('');
  root.innerHTML='<main class="page"><header class="topbar"><span class="brand-mark">Aa</span><div class="brand-copy"><h1>语法选填</h1><p class="subtitle">文章练习 · 语法辨析 · 自动保存</p></div></header><section class="hero"><b>把语法放进真实语境里</b><p>AI 生成文章，或导入文本、PDF、图片。原有填空题和选项会优先保留。</p></section><div class="actions"><button id="generate" class="primary">AI 生成文章</button><button id="import">导入文章或题目</button></div><div id="generator" hidden><label for="article-count">生成篇数（1–20）</label><input id="article-count" type="number" min="1" max="20" value="5"><textarea id="topic" placeholder="输入文章主题或语法要求（可选）"></textarea><button id="create" class="primary">生成并开始练习</button></div><h2>我的文章</h2>'+(rows||'<p class="empty">还没有内容，先生成或导入一篇文章吧。</p>')+'<p id="status" role="status" aria-live="polite"></p></main>';
  bindHome();return;
 }
 var a=data.articles.find(function(x){return x.id===current;});if(!a){current=null;render();return;}
 var displayContent=a.content.replace(/[（(]\s*(\d+)\s*[）)]\s*(?=\[\[\s*\1\s*\]\])/g,'');var text=displayContent.split(/(\[\[\s*\d+\s*\]\])/g).map(function(part){var m=part.match(/^\[\[\s*(\d+)\s*\]\]$/);if(!m)return esc(part).replace(/\n/g,'<br>');var n=Number(m[1]),r=data.answers[a.id+':'+n];var q=a.questions.find(function(x){return x.number===n;});return '<button class="blank '+(r?(r.ok?'right':'wrong'):'')+(focused===n&&!selected?' focused':'')+'" data-q="'+n+'">'+esc(displayQuestionNumber(q&&q.sourceNumber,n))+'</button>';}).join('');
 root.innerHTML='<main class="page"><header class="practice-head"><button id="back" class="ghost">‹ 文章列表</button><div class="head-actions"><button id="remove">删除文章</button></div></header><header class="topbar"><span class="brand-mark">Aa</span><div class="brand-copy"><h1>语法选填</h1><p class="subtitle">阅读文章，点击圆圈选择答案</p></div></header><h2 class="practice-title">'+esc(a.title)+'</h2><p class="practice-progress">已答 '+a.questions.filter(function(q){return data.answers[a.id+':'+q.number];}).length+' / '+a.questions.length+' 题</p><section class="card">'+text+'</section>'+(selected?questionHtml(a,selected):'')+'</main>';
 bindPractice(a);
}
function questionSentence(a,q){
 var markerPattern=/\[\[\s*[\s\S]*?\s*\]\]/g,markerMatch;
 var markers=Array.from(a.content.matchAll(markerPattern));
 var target=markers.find(function(m){return String(m[0]).replace(/[^\d]/g,'')===String(q.number);});
 if(!target)return '';
 var start=0,end=a.content.length,boundary=/[.!?](?:["')\]]*)?(?=\s|[A-Z]|$)|\n+/g,m;
 while((m=boundary.exec(a.content))){var after=m.index+m[0].length;if(after<=target.index)start=after;else if(m.index>=target.index+target[0].length){end=after;break;}}
 var sentence=a.content.slice(start,end).trim();
 sentence=sentence.replace(/[（(]\s*\d+\s*[）)]\s*(?=\[\[)/g,'');
 return sentence.split(/(\[\[\s*[\s\S]*?\s*\]\])/g).map(function(part){
  return /^\[\[\s*[\s\S]*?\s*\]\]$/.test(part)?'<span class="sentence-blank">&nbsp;</span>':esc(part);
 }).join('');
}
function questionHtml(a,n){
 var q=a.questions.find(function(x){return x.number===n;});if(!q)return '';
 var rec=data.answers[a.id+':'+n],letters=['A','B','C','D'],optionText=function(letter,index){return q.options&&!Array.isArray(q.options)?String(q.options[letter]||''):String((q.options||[])[index]||'').replace(/^\s*[A-D](?:[.)、:：]|\s)+/i,'').trim();};
 var opts=letters.map(function(letter,index){var cls='';if(rec&&letter===q.answer)cls='correct';if(rec&&letter===rec.value&&letter!==q.answer)cls='wrong';return '<button class="option '+cls+'" data-opt="'+letter+'"><b>'+letter+'.</b> '+esc(optionText(letter,index))+'</button>';}).join('');
 var correctText=letters.indexOf(q.answer)>=0?q.answer+'. '+optionText(q.answer,letters.indexOf(q.answer)):String(q.answer||'未提供');
 var feedback='';if(rec)feedback='<div class="explanation"><b>'+(rec.ok?'回答正确':'再看一下')+'</b><p>正确答案：'+esc(correctText)+'</p>'+(q.sourceAnswer?'<p>材料参考答案：'+esc(q.sourceAnswer)+'</p>':'')+'<p>语法考点：'+esc(q.category)+'</p><p>'+esc(q.explanation)+'</p>'+(q.example&&q.example.english?'<p>例句：'+esc(q.example.english)+'<br>'+esc(q.example.chinese||'')+'</p>':'')+Object.keys(q.optionExplanations||{}).map(function(k){return '<p>'+esc(k)+'：'+esc(q.optionExplanations[k])+'</p>';}).join('')+'</div>';
 return '<div class="mask" id="mask"><section class="sheet"><button id="close">关闭</button><h3>第 '+esc(displayQuestionNumber(q.sourceNumber,n))+' 题</h3>'+(questionSentence(a,q)?'<div class="question-sentence">'+questionSentence(a,q)+'</div>':'')+(q.needsReview?'<p class="review">需要核对：'+esc(q.reviewReason)+'</p>':'')+'<div class="options">'+opts+'</div>'+feedback+'</section></div>';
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
 return (mode==='AI 批量生成'?generationPrompt:promptBase)+'\n任务模式：'+mode+'\n'+(extra||'')+'\n'
  +'【必须完成文件输出】本次结果较长，必须使用 OutputService，不能只在普通回复中说已完成。'
  +'第一步调用 output_create，filename 使用 grammar-articles，format 必须为 json。'
  +'第二步仅将本次用户要求范围内的文章按材料顺序序列化为 JSONL：每篇文章一个完整 JSON 对象，每个对象独占一行；不得擅自扩展到未要求的文章；不要外层 articles 数组，不要 Markdown 代码围栏。'
  +'第三步必须分片调用 output_append，严禁一次性追加全部内容。每个分片控制在约 10000 个字符以内，按原始字符顺序连续切分；相邻分片直接拼接后必须得到完整 JSONL，不能插入、删除、重复或改动任何字符。每片都使用第一步返回的同一个 taskId，逐片等待成功后再追加下一片。'
  +'第四步所有分片成功追加后，必须调用 output_finalize，等待成功。不得遗漏 create、任一 append 或 finalize。'
  +'最终回复只简短说明文件已生成。';
}
function parseOutputFile(result){
 function normalizeRecords(value){
  if(value&&Array.isArray(value.articles))return value.articles;
  if(value&&value.article&&typeof value.article==='object')return [value.article];
  if(Array.isArray(value))return value;
  return [];
 }
 var file=(Array.isArray(result&&result.files)?result.files:[]).find(function(x){
  var name=String(x&&x.name||'').toLowerCase(),mime=String(x&&x.mimeType||'').toLowerCase();
  return (name.endsWith('.json')||name.endsWith('.jsonl')||mime.includes('json'))&&x.blob&&typeof x.blob.text==='function';
 });
 if(file)return file.blob.text().then(function(source){
  var records=parseJsonRecords(String(source||'').replace(/^\\uFEFF/,''));
  if(!records.length)throw Error('OutputService 文件已返回，但没有解析到完整文章对象。');
  var articles=[];
  records.forEach(function(record){articles=articles.concat(normalizeRecords(record).length?normalizeRecords(record):[record]);});
  return articles;
 });
 var direct=normalizeRecords(result&&result.data);
 if(direct.length)return Promise.resolve(direct);
 var textValue=String(result&&result.text||'').trim();
 var textRecords=parseJsonRecords(textValue);
 if(textRecords.length){
  var parsed=[];
  textRecords.forEach(function(record){parsed=parsed.concat(normalizeRecords(record).length?normalizeRecords(record):[record]);});
  if(parsed.length)return Promise.resolve(parsed);
 }
 return Promise.reject(Error('LLM 未返回已完成的 OutputService JSON 文件，也没有可恢复的结构化文章结果。模型回复：'+textValue.slice(0,240)));
}
async function generateArticles(extra,total){
 var requestedTopic=String(extra||'').trim();
 var generationTheme=requestedTopic||chooseGenerationTheme();
 var context='生成 '+total+' 篇原创英语语法练习文章。主题：'+generationTheme+'。每篇文章使用不同的具体场景或情节。'
  +'每篇 150–220 词，设置 6–8 道语法题。每题四个选项、一个正确答案和简短解析。'
  +'source.kind 固定为 generated，source.file 为空字符串，source.page 为 null。'
  +'必须恰好生成 '+total+' 篇，每篇一个 JSONL 对象；正文空位与题目一一对应。';
 var result=await window.miniapp.llm.execute({
  prompt:outputPrompt('AI 批量生成',context),
  input:{requestedTotal:total,topic:requestedTopic,generationTheme:generationTheme}
 });
 var records=await parseOutputFile(result);
 if(records.length<total)throw Error('批量生成结果数量不足：要求 '+total+' 篇，实际 '+records.length+' 篇；本批次未保存。');
 records=records.slice(0,total);
 var seen={};
 var previousKeys=data.articles.filter(function(a){return a.source&&a.source.kind==='generated';}).map(generationContentKey).filter(Boolean);
 records.forEach(function(article,index){
  var source=article.source&&typeof article.source==='object'?article.source:{};
  article.source=Object.assign({},source,{kind:'generated',theme:generationTheme});
  var contentKey=generationContentKey(article);
  if(contentKey&&(seen[contentKey]||previousKeys.indexOf(contentKey)>=0)){
   throw Error('第 '+(index+1)+' 篇与已有 AI 生成文章内容完全重复，本批次未保存。请重新生成。');
  }
  if(contentKey)seen[contentKey]=true;
 });
 return {articles:records,ignored:Math.max(0,(Array.isArray(result&&result.data&&result.data.articles)?result.data.articles.length:records.length)-total)};
}
async function importOne(input,files,pdfMode,fileName,index,total){
 var detail='处理输入单元 '+index+' / '+total+'，来源文件：'+(fileName||'粘贴文本')+'。'
  +'严格遵守用户补充说明中的范围和数量；若明确要求只导入第一篇/指定篇目，只输出对应文章，不得输出其他文章。未指定范围时才识别本附件中的全部文章和题目。按原顺序输出。文章逐篇独立，某篇局部无法识别时保留可读内容并标记待复核，不要影响其他文章。'
  +'source.kind 固定为 import，source.file 填来源文件名，能确定页码时填写 source.page，否则为 null。'
  +'已有选择题：原样保留正文空位、原选项文字及顺序，不重挖、不改写。已有纯填空题：保留空位和括号提示，结合提示词、语法考点及上下文补答案和三个针对性干扰项，组成四选一。普通文章：才自行挖空并出题。混合材料逐题判断。'
  +'答案不确定、题号/空位无法可靠对应、OCR 模糊或存在多解时，尽量保留题目并标记 needsReview，不猜答案、不静默修正。每题解析简洁说明语法考点和上下文依据；材料参考答案原样填写 sourceAnswer。';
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
  var selectedFiles=chosen&&Array.isArray(chosen.files)?chosen.files:[];
  var supplementaryInstruction=String(chosen&&chosen.text||'').trim();
  if(selectedFiles.length){
   units.push({input:supplementaryInstruction?{supplementaryInstruction:supplementaryInstruction}:undefined,files:selectedFiles,name:selectedFiles.length===1?String(selectedFiles[0].name||'附件文件'):'附件文件（'+selectedFiles.length+' 个）'});
  }else if(supplementaryInstruction){
   units.push({input:{text:supplementaryInstruction},files:[],name:'粘贴文本'});
  }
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
 document.getElementById('import').onclick=async function(){try{var v=await window.miniapp.input.request(articleInputOptions);if(v)await run('导入材料识别',v,'');}catch(e){setStatus(e.message||String(e));}};
 document.querySelectorAll('[data-id]').forEach(function(b){b.onclick=function(){current=b.dataset.id;selected=null;render();};});
}
function bindPractice(a){
 document.getElementById('back').onclick=function(){current=null;selected=null;removePending=null;render();};
 document.getElementById('remove').onclick=async function(){if(removePending!==a.id){removePending=a.id;this.textContent='再次点击确认删除';this.classList.add('delete-confirm');return;}data.articles=data.articles.filter(function(x){return x.id!==a.id;});Object.keys(data.answers).forEach(function(k){if(k.indexOf(a.id+':')===0)delete data.answers[k];});await save();current=null;selected=null;removePending=null;render();};
 document.querySelectorAll('[data-q]').forEach(function(b){b.onclick=function(){focused=null;selected=Number(b.dataset.q);render();};});
 function closeQuestion(){if(selected!=null&&data.answers[a.id+':'+selected])focused=selected;selected=null;render();if(focused!=null){var target=document.querySelector('[data-q="'+focused+'"]');if(target){target.scrollIntoView({behavior:'smooth',block:'center'});target.focus({preventScroll:true});}}}
 var close=document.getElementById('close');if(close)close.onclick=closeQuestion;
 var mask=document.getElementById('mask');if(mask)mask.onclick=function(e){if(e.target===mask)closeQuestion();};
 document.querySelectorAll('[data-opt]').forEach(function(b){b.onclick=function(){var q=a.questions.find(function(x){return x.number===selected;}),v=b.dataset.opt,ok=v===q.answer;data.answers[a.id+':'+selected]={value:v,ok:ok};render();save().catch(function(e){console.error('保存答题记录失败',e);});};});
}
var externalImportStarted=false,appInitialized=false,externalImportPending=false;
async function startExternalImport(){
 if(externalImportStarted||!appInitialized)return;externalImportStarted=true;
 try{var chosen=await window.miniapp.input.request(articleInputOptions);if(chosen)await run('导入材料识别',chosen,'');else setStatus('已取消文件导入。');}
 catch(e){setStatus((e&&e.message?e.message:String(e))+'；此前已保存的文章不会丢失。');}
}
window.addEventListener('weiqi-miniapp-external-file',function(){externalImportPending=true;void startExternalImport();});
window.addEventListener('DOMContentLoaded',async function(){try{var raw=await window.miniapp.storage.get(key),v=typeof raw==='string'?JSON.parse(raw):raw;if(v){data.articles=v.articles||[];data.answers=v.answers||{};}}catch(e){}render();appInitialized=true;if(externalImportPending)void startExternalImport();});
})();