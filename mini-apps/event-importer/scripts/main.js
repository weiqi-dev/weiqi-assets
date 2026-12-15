(() => {
 const $=id=>document.getElementById(id);let draft=null;
 const prompt='你是围棋赛事对阵表识别器。把用户提供的材料整理成标准 JSON，且只输出 JSON：{"title":"赛事名","groupName":"默认组","round":1,"matches":[{"table":1,"p1Name":"黑方","p1Score":0,"p2Name":"白方","p2Score":0}]}。p1 是黑方，p2 是白方；积分必须是截至本轮累计大分，不是本轮胜负分。必须保留原始台次、姓名和积分；轮空时 p2Name 为空字符串且 p2Score 为 0。赛事名称必须来自材料，round 必须是材料明确给出的正整数；不能确认时不要猜，返回 {"error":"需要确认赛事名称或轮次","questions":["..."]}。先理解表头、分隔符和列语义，不要假设固定列顺序；支持 CSV 引号字段、TSV、字段内逗号。不得补造姓名或积分。';
 function parse(raw){let t=String(raw||'').trim().replace(/^\uFEFF/,'').replace(/^\x60{3}(?:json)?\s*/i,'').replace(/\x60{3}\s*$/,'').trim();const a=t.indexOf('{'),b=t.lastIndexOf('}');if(a<0||b<a)throw new Error('模型未返回 JSON');return JSON.parse(t.slice(a,b+1));}
 function validate(x){
  if(!x||typeof x!=='object'||typeof x.title!=='string'||!x.title.trim()||!Number.isInteger(x.round)||x.round<=0||!Array.isArray(x.matches)||!x.matches.length)throw new Error('识别结果缺少赛事名称、有效轮次或对阵数据，请补充材料后重试。');
  const matches=x.matches.map((m,i)=>{const p1=String(m.p1Name||'').trim(),p2=typeof m.p2Name==='string'?m.p2Name.trim():null;const a=Number(m.p1Score),b=Number(m.p2Score);if(!p1||p2===null||!Number.isFinite(a)||a<0||!Number.isFinite(b)||b<0)throw new Error('第 '+(i+1)+' 台姓名或累计积分不合法。');return {table:Number.isInteger(m.table)&&m.table>0?m.table:i+1,p1Name:p1,p1Score:a,p2Name:p2,p2Score:b};});
  return {title:x.title.trim(),groupName:typeof x.groupName==='string'&&x.groupName.trim()?x.groupName.trim():'默认组',round:x.round,matches};
 }
 function render(){
  $('preview').hidden=false;$('title').value=draft.title;$('group').value=draft.groupName;$('round').value=String(draft.round);
  $('stats').innerHTML='<div><b>'+draft.matches.length+'</b><span>场对局</span></div><div><b>'+new Set(draft.matches.flatMap(m=>[m.p1Name,m.p2Name]).filter(Boolean)).size+'</b><span>名棋手</span></div><div><b>'+draft.round+'</b><span>轮次</span></div><div><b>'+draft.groupName+'</b><span>分组</span></div>';
  $('matches').replaceChildren();
  draft.matches.forEach(m=>{const tr=document.createElement('tr');[m.table,m.p1Name,m.p1Score,m.p2Name||'轮空',m.p2Score].forEach(v=>{const td=document.createElement('td');td.textContent=String(v);tr.append(td);});$('matches').append(tr);});
 }
 async function recognize(){
  const source=$('source').value.trim();if(!source){$('status').textContent='请先粘贴对阵表内容。';return;}
  $('recognize').disabled=true;$('status').textContent='正在由 LLM 识别表格字段…';
  try{
   let material=source;
   const url=source.match(/^https?:\/\/\S+$/i);
   if(url){const response=await window.miniapp.network.fetch(url[0]);if(!response.ok)throw new Error('文章读取失败 HTTP '+response.status);material=response.text.slice(0,24000);}
   const raw=await window.miniapp.llm.chat([{role:'user',content:prompt+'\n\n材料：\n'+material.slice(0,6200)+(material.length>6200?'\\n[材料过长，后续内容未提供给模型；请拆分后重试]':'')}]);
   const result=parse(raw);
   if(result.error){$('status').textContent=result.error+' '+(result.questions||[]).join('；');return;}
   draft=validate(result);render();$('status').textContent='识别完成，请逐项核对赛事名称、轮次、棋手和累计积分。';
   await window.miniapp.storage.set('last-draft',draft);
  }catch(e){$('status').textContent=e.message||String(e);}
  finally{$('recognize').disabled=false;}
 }
 $('recognize').addEventListener('click',recognize);
 $('clear').addEventListener('click',()=>{$('source').value='';draft=null;$('preview').hidden=true;$('status').textContent='已清空。';});
 $('recheck').addEventListener('click',()=>{if(!draft)return;draft.title=$('title').value.trim();draft.groupName=$('group').value.trim()||'默认组';draft.round=Number($('round').value);try{draft=validate(draft);render();$('status').textContent='已更新预览。';}catch(e){$('status').textContent=e.message;}});
 $('open-native').addEventListener('click',()=>window.miniapp.navigation.open({path:'/event/index.html',label:'打开云比赛文件导入'}));
 $('open-event').addEventListener('click',async()=>{
  if(!draft)return;
  try{
   draft.title=$('title').value.trim();draft.groupName=$('group').value.trim()||'默认组';draft.round=Number($('round').value);draft=validate(draft);
   $('open-event').disabled=true;
   await window.miniapp.navigation.open({path:'/event/index.html',label:'预览并导入赛事对阵表',handoff:draft});
  }catch(e){$('status').textContent='交接失败：'+(e.message||e);$('open-event').disabled=false;}
 });
 window.miniapp.storage.get('last-draft').then(saved=>{if(saved){try{draft=validate(saved);render();$('status').textContent='已恢复上次识别草稿，可核对后继续导入。';}catch{}}}).catch(()=>{});
})();