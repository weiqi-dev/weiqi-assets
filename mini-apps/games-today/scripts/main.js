(() => {
 const $=id=>document.getElementById(id);
 const date=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 $('date').textContent=date;
 const pages=['https://foxwq.com/qipu.html',...Array.from({length:4},(_,i)=>'https://foxwq.com/qipu/index/p/'+(i+2)+'.html')];
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 async function fetchText(url,headers){const r=await window.miniapp.network.fetch(url,headers);if(!r.ok)throw new Error('HTTP '+r.status);return r.text;}
 function extractFox(html){
  const doc=new DOMParser().parseFromString(html,'text/html'),out=[];
  doc.querySelectorAll('a[href*="h5.foxwq.com"]').forEach(a=>{
   let node=a;for(let i=0;i<4&&node.parentElement;i++)node=node.parentElement;
   const raw=(node.innerText||node.textContent||'').replace(/\s+/g,' ').trim();
   if(raw.includes(date))out.push({source:'foxwq',raw,url:a.href.startsWith('http')?a.href:'https://foxwq.com'+a.getAttribute('href')});
  });
  return out;
 }
 async function loadFox(){
  const records=[],errors=[];
  for(const url of pages){try{const html=await fetchText(url);records.push(...extractFox(html));}catch(e){errors.push(url+': '+e.message);}}
  const seen=new Set();return {records:records.filter(r=>{const k=r.url+'|'+r.raw;if(seen.has(k))return false;seen.add(k);return true;}),errors};
 }
 async function loadYike(){
  const headers=window.YikeCrypto.yikeHeaders({});
  const raw=await fetchText('https://api.yikeweiqi.com/v2/golive/list?p=1&since=0&official=1&version=2&usertoken=-1',headers);
  const data=JSON.parse(raw),list=data?.Result?.list;
  if(!Array.isArray(list))throw new Error('弈客接口数据结构异常');
  const records=list.filter(x=>x&&x.GameDate===date&&String(x.GameResult||'').trim()!==''&&Number(x.HandsCount)>0);
  return records.map(x=>({source:'yike',gameName:x.GameName||'',blackName:x.BlackName||'',whiteName:x.WhiteName||'',gameResult:x.GameResult,gameDate:x.GameDate,broadcastTime:x.BroadcastTime||'',handsCount:x.HandsCount,id:x.Id,status:x.Status,url:'https://home.yikeweiqi.com/mobile.html#/golive/room/'+encodeURIComponent(x.Id)+'/0/0'}));
 }
 function render(fox,yike,foxErrors,yikeError){
  const stats=[[''+fox.length,'野狐记录'],[''+yike.length,'弈客已结束'],[String(foxErrors.length),'野狐分页失败'],[yikeError?'1':'0','弈客源失败']];
  $('stats').innerHTML=stats.map(x=>'<div><b>'+x[0]+'</b><span>'+x[1]+'</span></div>').join('');
  const items=[];
  fox.forEach(x=>items.push({source:'野狐',title:x.raw,url:x.url,detail:'公开棋谱'}));
  yike.forEach(x=>items.push({source:'弈客',title:x.gameName||'弈客对局',url:x.url,detail:(x.blackName||'黑方')+' vs '+(x.whiteName||'白方')+' · '+x.gameResult}));
  $('results').innerHTML=items.length?items.map(x=>'<article class="result"><div><span class="source">'+x.source+'</span><strong>'+esc(x.title)+'</strong><p>'+esc(x.detail)+'</p></div><a href="'+esc(x.url)+'" target="_blank" rel="noopener noreferrer">查看</a></article>').join(''):'<p class="empty">本次成功查询的数据源中，没有找到今天可确认的已结束对局。</p>';
  $('status').textContent='已查询 '+date+'。野狐 '+fox.length+' 条，弈客 '+yike.length+' 条。'+(foxErrors.length?' 野狐部分分页失败。':'')+(yikeError?' 弈客源请求失败：'+yikeError:'');
 }
 async function run(){
  $('refresh').disabled=true;$('status').textContent='正在抓取野狐与弈客数据…';$('analysis').textContent='正在整理赛果…';
  let fox={records:[],errors:[]},yike=[],yikeError='';
  const results=await Promise.allSettled([loadFox(),loadYike()]);
  if(results[0].status==='fulfilled')fox=results[0].value;else fox.errors.push(results[0].reason?.message||String(results[0].reason));
  if(results[1].status==='fulfilled')yike=results[1].value;else yikeError=results[1].reason?.message||String(results[1].reason);
  render(fox.records,yike,fox.errors,yikeError);
  const data={queryDate:date,foxwq:fox.records.slice(0,10).map(x=>({raw:x.raw.slice(0,300),url:x.url})),yikeRecords:yike.slice(0,10),yikeStatus:{ok:!yikeError,error:yikeError},foxErrors:fox.errors};
  try{
   const answer=await window.miniapp.llm.chat([{role:'user',content:'请根据下列今日围棋赛果原始数据生成简洁中文战报。只把有明确已结束赛果的数据当作赛果；不要将直播预告、进行中对局当成结果。识别赛事、轮次、双方棋手、胜方和胜负方式；标题不能可靠拆分的字段留空。按来源去重，跨来源重复证据不足时保留并标注。说明数据源范围、查询日期和失败情况，不要声称全网完整。日期：'+date+'。数据：'+JSON.stringify(data).slice(0,6200)}]);
   $('analysis').textContent=answer;
  }catch(e){$('analysis').textContent='AI 摘要暂不可用：'+(e.message||e);}
  $('refresh').disabled=false;
 }
 $('refresh').addEventListener('click',run);run();
})();