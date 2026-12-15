(() => {
  const cmp=(a,b)=>a<b?-1:a>b?1:0;
  function normalize(games,rootUid,fetchFailures){
    const seen=new Set(),rows=[];
    games.forEach((g,i)=>{if(!g||g.blackuid==null||g.whiteuid==null)return;const id=g.chessid==null?'row:'+i:String(g.chessid);if(seen.has(id))return;seen.add(id);rows.push({chessid:id,blackuid:String(g.blackuid),blacknick:g.blacknick||'',blackdan:g.blackdan,whiteuid:String(g.whiteuid),whitenick:g.whitenick||'',whitedan:g.whitedan,starttime:g.starttime||'',winner:g.winner});});
    rows.sort((a,b)=>cmp(a.starttime,b.starttime)||cmp(a.chessid,b.chessid));
    const edges=new Map(),nodes=new Map(),adj=new Map(),direct=new Map();
    for(const g of rows){
      for(const [uid,name,dan] of [[g.blackuid,g.blacknick,g.blackdan],[g.whiteuid,g.whitenick,g.whitedan]]){const n=nodes.get(uid)||{uid,name:'',dan,gameCount:0,degree:0};n.name=name||n.name;n.dan=dan;n.gameCount++;nodes.set(uid,n);}
      if(g.blackuid===g.whiteuid)continue;
      const [a,b]=cmp(g.blackuid,g.whiteuid)<=0?[g.blackuid,g.whiteuid]:[g.whiteuid,g.blackuid],key=a+'\u0000'+b;
      const e=edges.get(key)||{a,b,aName:'',bName:'',games:0,aWins:0,bWins:0,lastTime:''};
      const an=a===g.blackuid?g.blacknick:g.whitenick,bn=a===g.blackuid?g.whitenick:g.blacknick;
      e.aName=an||e.aName;e.bName=bn||e.bName;e.games++;e.lastTime=g.starttime||e.lastTime;
      if(g.winner===1||g.winner==='1'){if(g.blackuid===a)e.aWins++;else e.bWins++;}
      if(g.winner===2||g.winner==='2'){if(g.whiteuid===a)e.aWins++;else e.bWins++;}
      edges.set(key,e);if(!adj.has(a))adj.set(a,new Set());if(!adj.has(b))adj.set(b,new Set());adj.get(a).add(b);adj.get(b).add(a);
      const other=g.blackuid===rootUid?g.whiteuid:g.whiteuid===rootUid?g.blackuid:null;if(other)direct.set(other,(direct.get(other)||0)+1);
    }
    const edgeList=[...edges.values()].sort((a,b)=>b.games-a.games||cmp(a.a,b.a)||cmp(a.b,b.b));
    for(const e of edgeList){nodes.get(e.a).degree++;nodes.get(e.b).degree++;}
    const nodeList=[...nodes.values()].sort((a,b)=>b.gameCount-a.gameCount||cmp(a.uid,b.uid));
    const rootSet=adj.get(rootUid)||new Set();
    const common=nodeList.filter(n=>n.uid!==rootUid).map(n=>({uid:n.uid,name:n.name,shared:[...(adj.get(n.uid)||[])].filter(x=>rootSet.has(x)).length,gamesWithRoot:direct.get(n.uid)||0})).sort((a,b)=>b.shared-a.shared||cmp(a.uid,b.uid));
    const visited=new Set(),components=[];
    for(const uid of [...nodes.keys()].sort(cmp)){if(visited.has(uid))continue;const q=[uid],members=[];visited.add(uid);while(q.length){const cur=q.shift();members.push(cur);for(const next of [...(adj.get(cur)||[])].sort(cmp))if(!visited.has(next)){visited.add(next);q.push(next);}}members.sort(cmp);components.push({size:members.length,members});}
    components.sort((a,b)=>b.size-a.size||cmp(a.members[0],b.members[0]));
    return {stats:{rootUid,totalGames:rows.length,nodeCount:nodeList.length,edgeCount:edgeList.length,expandedCount:nodeList.filter(n=>n.uid!==rootUid).length,fetchFailures},nodes:nodeList,components,edges:edgeList,commonOpponents:common};
  }
  window.CircleGraph={normalize};
})();