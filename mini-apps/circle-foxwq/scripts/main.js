(() => {
 const $=id=>document.getElementById(id);
 const endpoint='https://h5.foxwq.com/yehuDiamond/chessbook_local/YHWQFetchChessList?srcuid=0&dstuid=';
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 async function fetchJson(url){const r=await window.miniapp.network.fetch(url);if(!r.ok)throw new Error('接口请求失败 HTTP '+r.status);try{return JSON.parse(r.text);}catch{throw new Error('野狐接口返回内容无法解析');}}
 async function pages(uid,count){let cursor='0',all=[];for(let i=0;i<count;i++){const u=endpoint+encodeURIComponent(uid)+'&type=1&lastcode='+encodeURIComponent(cursor)+'&searchkey=&uin='+encodeURIComponent(uid);const data=await fetchJson(u);if(Number(data.result)!==0)throw new Error(data.msg||'棋谱列表接口返回失败');if(Array.isArray(data.chesslist))all.push(...data.chesslist);cursor=String(data.lastcode||'');if(!cursor)break;}return all;}
 async function run(){
  const nickname=$('nickname').value.trim();if(!nickname){$('status').textContent='请先输入野狐昵称。';return;}
  $('run').disabled=true;$('result').hidden=true;$('status').textContent='正在查询账号 UID…';
  try{
   const user=await fetchJson('https://newframe.foxwq.com/cgi/QueryUserInfoPanel?srcuid=0&username='+encodeURIComponent(nickname));
   if(Number(user.result)!==0||!user.uid)throw new Error('没有查到这个野狐昵称，请检查拼写。');
   const uid=String(user.uid),rootGames=await pages(uid,Number($('pages').value));
   const counts=new Map();
   rootGames.forEach(g=>{const b=String(g.blackuid??''),w=String(g.whiteuid??'');const other=b===uid?w:w===uid?b:'';if(other&&other!==uid)counts.set(other,(counts.get(other)||0)+1);});
   const top=[...counts].sort((a,b)=>b[1]-a[1]||(a[0]<b[0]?-1:a[0]>b[0]?1:0)).slice(0,Number($('opponents').value));
   const all=[...rootGames];let failures=0;
   for(let i=0;i<top.length;i++){ $('status').textContent='正在采集对手棋谱 '+(i+1)+'/'+top.length+'…';try{all.push(...await pages(top[i][0],Number($('pages').value)));}catch{failures++;}}
   const result=window.CircleGraph.normalize(all,uid,failures);
   $('status').textContent='采集完成：本人 '+rootGames.length+' 局，对手 '+top.length+' 位。';
   render(result,nickname,uid);
   const compact={stats:result.stats,nodes:result.nodes.slice(0,12),components:result.components.slice(0,8),edges:result.edges.slice(0,16),commonOpponents:result.commonOpponents.slice(0,16)};
   try{const answer=await window.miniapp.llm.chat([{role:'user',content:'请根据以下野狐弈友关系统计做简洁、审慎的中文分析。只根据实际计数讨论交战频率、共同对手、连通分量和可能的群体结构；不要自行设定熟人阈值，不要把交战关系等同现实社交关系。明确说明采集范围及失败数，不要声称数据完整。数据：'+JSON.stringify(compact).slice(0,6500)}]);$('analysis').textContent=answer;}catch(e){$('analysis').textContent='暂时无法生成 AI 归纳：'+(e.message||e);}
  }catch(e){$('status').textContent=e.message||String(e);}
  finally{$('run').disabled=false;}
 }
 function render(r,nickname,uid){
  const root=$('result');root.hidden=false;
  root.innerHTML='<div class="summary"><span>野狐账号</span><strong>'+esc(nickname)+'</strong><small>UID '+esc(uid)+'</small></div><div class="stats"><div><b>'+r.stats.totalGames+'</b><span>去重对局</span></div><div><b>'+r.stats.expandedCount+'</b><span>关联账号</span></div><div><b>'+r.stats.edgeCount+'</b><span>交战关系</span></div><div><b>'+r.stats.fetchFailures+'</b><span>采集失败</span></div></div><h2>常见对手</h2><div class="rows">'+r.commonOpponents.slice(0,15).map(n=>'<div class="item"><strong>'+esc(n.name||n.uid)+'</strong><span>'+n.gamesWithRoot+' 局直接交手 · '+n.shared+' 个共同对手</span></div>').join('')+'</div><h2>交战关系</h2><div class="rows">'+r.edges.slice(0,20).map(e=>'<div class="item"><strong>'+esc(e.aName||e.a)+' ↔ '+esc(e.bName||e.b)+'</strong><span>'+e.games+' 局 · '+e.aWins+':'+e.bWins+' 胜场 · 最近 '+esc(e.lastTime||'未知')+'</span></div>').join('')+'</div><h2>AI 关系分析</h2><p id="analysis" class="analysis">正在分析统计结果…</p><p class="foot">数据范围：本人及前 '+$('opponents').value+' 位常见对手，每个账号最多抓取 '+$('pages').value+' 页。不是账号全部历史记录。</p>';
 }
 $('run').addEventListener('click',run);
})();