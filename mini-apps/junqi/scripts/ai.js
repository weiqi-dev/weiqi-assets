(() => {
  const R=window.JunqiRules;
  const TYPES=Object.keys(R.TYPES);
  const VALUE={commander:100,general:82,division:64,brigade:48,regiment:36,battalion:27,company:19,platoon:13,engineer:16,bomb:42,mine:24,flag:120};
  const opposite=side=>side==='red'?'blue':'red';
  const keyOf=view=>JSON.stringify([view.turn,view.board,view.remaining,view.knownDead,view.minesLost,view.ended,view.winner]);
  const yieldTurn=()=>new Promise(resolve=>setTimeout(resolve,0));
  const GOLDEN=2654435761;

  function random(seed){
    let x=(seed>>>0)||0x9e3779b9;
    return ()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return (x>>>0)/4294967296;};
  }
  function shuffle(items,rng){
    for(let i=items.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[items[i],items[j]]=[items[j],items[i]];}
    return items;
  }
  function buildWorld(view,rng){
    const bag=[];
    for(const side of ['red','blue'])for(const type of TYPES){
      const count=view.remaining[side][type];
      if(!Number.isInteger(count)||count<0)throw Error('公开棋子余量异常');
      for(let i=0;i<count;i++)bag.push({side,type});
    }
    if(bag.length!==view.hidden.length)throw Error('暗棋数量与公开余量不一致');
    shuffle(bag,rng);
    const pieces=[],board={};let serial=0;
    const add=(side,type,pos,revealed,alive=true)=>{
      const id='sim-'+(++serial);
      pieces.push({id,side,type,rank:R.TYPES[type].rank,alive,revealed,pos});
      if(alive)board[pos]=id;
    };
    for(const [pos,cell] of Object.entries(view.board)){
      if(cell?.kind==='known')add(cell.side,cell.type,pos,true);
    }
    for(const p of view.knownDead)add(p.side,p.type,null,true,false);
    view.hidden.forEach((pos,i)=>{const p=bag[i];add(p.side,p.type,pos,false);});
    const world={pieces,board,phase:'battle',turn:view.turn,history:[],humanSide:view.viewerSide,
      aiSide:opposite(view.viewerSide),winner:null,ended:false};
    R.assertState(world);
    return world;
  }
  function flipScore(pos,view){
    const [r,c]=R.parse(pos);
    const center=2-Math.abs(2-c);
    let links=0;
    for(let dr=-1;dr<=1;dr++)for(let dc=-1;dc<=1;dc++){
      if(Math.abs(dr)+Math.abs(dc)!==1)continue;
      const nr=r+dr,nc=c+dc;if(nr<0||nr>=12||nc<0||nc>=5)continue;
      const next=R.key(nr,nc);
      if(R.railEdge(pos,next)||R.roadEdge(pos,next))links++;
    }
    return center*0.5+links*0.18+(R.isCamp(pos)?1.2:0);
  }
  function flipCandidates(view){
    const positions=view.hidden.slice();
    if(positions.length<=8)return positions;
    const ranked=positions.map(pos=>({pos,score:flipScore(pos,view)})).sort((a,b)=>b.score-a.score||a.pos.localeCompare(b.pos));
    const picked=ranked.slice(0,5).map(x=>x.pos);
    for(const ratio of [0.28,0.55,0.82]){
      const item=ranked[Math.min(ranked.length-1,Math.floor(ranked.length*ratio))]?.pos;
      if(item&&!picked.includes(item))picked.push(item);
    }
    return picked;
  }
  function actions(world,view){
    const moves=R.aiMoves(world,view.turn).map(m=>({kind:'move',move:{from:m.from,to:m.to},piece:m.piece,target:m.target}));
    const flips=flipCandidates(view).map(pos=>({kind:'flip',pos}));
    return moves.concat(flips);
  }
  function apply(world,action){
    if(action.kind==='flip')R.revealBattle(world,action.pos,world.turn);
    else R.move(world,action.move);
  }
  function unknownTargetValue(attacker,side,remaining){
    // Expected value of attacking an unrevealed enemy piece, inferred solely from public remaining counts.
    const live=Object.keys(R.TYPES).reduce((sum,type)=>sum+(remaining[side]?.[type]||0),0);
    if(!live)return 0;
    const ar=R.TYPES[attacker]?.rank??-2;
    if(attacker==='bomb')return 20;
    if(attacker==='engineer')return 11;
    let expected=0;
    for(const type of TYPES){
      const count=remaining[side]?.[type]||0;
      if(!count)continue;
      const tr=R.TYPES[type].rank;
      if(type==='flag'||type==='mine')continue;
      const gain=ar>tr?(VALUE[type]-(VALUE[attacker]||15)*0.08):ar<tr?-(VALUE[attacker]||15):(VALUE[type]-(VALUE[attacker]||15))*0.5;
      expected+=count*gain;
    }
    return expected/live*0.55;
  }
  function combatValue(attacker,target,remaining,viewerSide){
    if(!target)return 0;
    if(target==='flag')return 10000;
    if(target==='unknown')return unknownTargetValue(attacker,opposite(viewerSide||'red'),remaining);
    const av=VALUE[attacker]||15,tv=VALUE[target]||15;
    if(attacker==='bomb'||target==='bomb')return target==='bomb'?-av:tv-av;
    if(target==='mine')return attacker==='engineer'?tv*1.35:(attacker==='bomb'?tv-av:-99999);
    const ar=R.TYPES[attacker].rank,tr=R.TYPES[target].rank;
    if(ar>tr)return tv-av*0.08;
    if(ar<tr)return -av;
    return (tv-av)*0.5;
  }
  function moveScore(world,action){
    const attacker=R.pieceAt(world,action.move.from);
    if(!attacker)return -10000;
    const view=R.publicState(world,attacker.side);
    let score=combatValue(attacker.type,action.target,view.remaining,view.viewerSide);
    if(!action.target){
      const [r,c]=R.parse(action.move.to);
      score+=(2-Math.abs(2-c))*0.6+(R.isCamp(action.move.to)?2.4:0);
      const known=world.pieces.filter(p=>p.alive&&p.revealed&&p.side!==attacker.side);
      if(known.length){
        const d=Math.min(...known.map(p=>{const [er,ec]=R.parse(p.pos);return Math.abs(er-r)+Math.abs(ec-c);}));
        score+=Math.max(0,8-d)*0.12;
      }
    }
    return score;
  }
  function rolloutChoice(world,view,list,rng){
    const moves=list.filter(a=>a.kind==='move');
    const captures=moves.map(a=>({a,score:moveScore(world,a)})).filter(x=>x.a.target&&x.score>0);
    if(captures.length&&rng()<0.78){
      captures.sort((a,b)=>b.score-a.score);
      const best=captures[0].score,top=captures.filter(x=>x.score>=best-3);
      return top[Math.floor(rng()*top.length)].a;
    }
    if(moves.length&&rng()<0.38){
      const ranked=moves.map(a=>({a,score:moveScore(world,a)})).sort((a,b)=>b.score-a.score);
      const top=ranked.slice(0,Math.min(4,ranked.length));
      return top[Math.floor(rng()*top.length)].a;
    }
    const flips=list.filter(a=>a.kind==='flip');
    if(flips.length&&(!moves.length||rng()<0.72))return flips[Math.floor(rng()*flips.length)];
    return list[Math.floor(rng()*list.length)];
  }
  function evaluate(world,view,rootSide){
    if(view.ended)return view.winner===rootSide?1:-1;
    let score=0;
    for(const [pos,cell] of Object.entries(view.board)){
      if(cell?.kind!=='known')continue;
      const sign=cell.side===rootSide?1:-1;
      score+=sign*(VALUE[cell.type]||15);
      if(R.isCamp(pos))score+=sign*2.2;
      const [r,c]=R.parse(pos);
      score+=sign*(2-Math.abs(2-c))*0.45;
    }
    // Hidden pieces are valued by their public expected value; remaining does not double-count known live pieces.
    for(const side of ['red','blue']){
      const sign=side===rootSide?1:-1;
      const hiddenCount=view.hidden.filter(pos=>{
        const p=R.pieceAt(world,pos);
        return p&&p.side===side;
      }).length;
      const totalLeft=Object.keys(R.TYPES).reduce((sum,type)=>sum+(view.remaining[side]?.[type]||0),0);
      const knownOnBoard=Object.values(view.board).filter(c=>c?.kind==='known'&&c.side===side).length;
      const expectedPerHidden=totalLeft>knownOnBoard?
        Object.keys(R.TYPES).reduce((sum,type)=>sum+(view.remaining[side]?.[type]||0)*(VALUE[type]||15),0)/(totalLeft-knownOnBoard):0;
      score+=sign*hiddenCount*expectedPerHidden*0.35;
    }
    const ownMoves=R.aiMoves(world,rootSide),enemyMoves=R.aiMoves(world,opposite(rootSide));
    score+=(ownMoves.length-enemyMoves.length)*0.16;
    const publicRemaining={...view.remaining,_viewerSide:rootSide};
    for(const [pos,cell] of Object.entries(view.board)){
      if(cell?.kind!=='known')continue;
      const threatened=(cell.side===rootSide?enemyMoves:ownMoves).filter(m=>m.to===pos);
      if(!threatened.length)continue;
      const best=Math.max(...threatened.map(m=>combatValue(m.piece,cell.type,publicRemaining,view.viewerSide)));
      if(best>0)score+=(cell.side===rootSide?-1:1)*(VALUE[cell.type]||15)*(best>100?0.9:0.55);
    }
    return Math.tanh(score/150);
  }
  function rollout(world,rootSide,rng,maxPlies){
    for(let ply=0;ply<maxPlies;ply++){
      if(world.ended)return world.winner===rootSide?1:-1;
      const view=R.publicState(world,rootSide),list=actions(world,view);
      if(!list.length)return world.turn===rootSide?-1:1;
      apply(world,rolloutChoice(world,view,list,rng));
    }
    const view=R.publicState(world,rootSide);
    return evaluate(world,view,rootSide);
  }
  function selectEdge(node,rootSide,rng){
    const unvisited=node.edges.filter(e=>!e.visits);
    if(unvisited.length)return unvisited[Math.floor(rng()*unvisited.length)];
    const sign=node.turn===rootSide?1:-1;
    let best=null,bestScore=-Infinity;
    for(const edge of node.edges){
      const score=sign*(edge.value/edge.visits)+1.25*Math.sqrt(Math.log(node.visits+1)/edge.visits);
      if(score>bestScore){bestScore=score;best=edge;}
    }
    return best;
  }
  function sampleWorlds(view,seed,count){
    const base=(seed??0x2d3a4b5c)>>>0;
    const worlds=[];
    for(let i=0;i<count;i++)worlds.push(buildWorld(view,random((base+i*GOLDEN)>>>0)));
    return worlds;
  }
  function safeCapture(view,seed){
    const worlds=sampleWorlds(view,seed??0x51f15e,5);
    const base=(seed??0x51f15e)>>>0;
    const candidates=R.aiMoves(worlds[0],view.turn)
      .map(m=>({action:{kind:'move',move:{from:m.from,to:m.to}},piece:m.piece,target:m.target,
        score:combatValue(m.piece,m.target,view.remaining,view.viewerSide)}))
      .filter(x=>x.score>0&&x.piece!=='bomb')
      .sort((a,b)=>b.score-a.score);
    for(let i=0;i<candidates.length;i++){
      const candidate=candidates[i];
      let votes=0;
      for(let w=0;w<worlds.length;w++){
        const probe=buildWorld(view,random((base+(w*31+i+1)*GOLDEN)>>>0));
        apply(probe,candidate.action);
        if(probe.ended&&probe.winner===view.viewerSide){votes++;continue;}
        const moved=R.pieceAt(probe,candidate.action.move.to);
        if(!moved||moved.side!==view.turn)continue;
        const threats=R.aiMoves(probe,probe.turn).filter(m=>m.to===candidate.action.move.to);
        if(!threats.some(m=>combatValue(m.piece,moved.type,view.remaining,view.viewerSide)>0))votes++;
      }
      if(votes>=Math.ceil(worlds.length*0.6))return candidate.action;
    }
    return null;
  }
  function safeEvade(view,seed){
    const worlds=sampleWorlds(view,seed??0x2d3a4b5c,5);
    const base=(seed??0x2d3a4b5c)>>>0;
    const threatSets=worlds.map(world=>new Set(R.aiMoves(world,opposite(view.turn)).filter(m=>{
      const target=R.pieceAt(world,m.to);
      return target&&combatValue(m.piece,target.type,view.remaining,view.viewerSide)>0;
    }).map(m=>m.to)));
    const threatened=new Set();
    for(const set of threatSets)for(const pos of set)threatened.add(pos);
    if(!threatened.size)return null;
    const candidates=R.aiMoves(worlds[0],view.turn).filter(m=>threatened.has(m.from));
    const safe=[];
    for(let i=0;i<candidates.length;i++){
      const m=candidates[i],action={kind:'move',move:{from:m.from,to:m.to}};
      let votes=0;
      for(let w=0;w<worlds.length;w++){
        if(!threatSets[w].has(m.from)){votes++;continue;}
        const probe=buildWorld(view,random((base+(w*31+i+1)*GOLDEN)>>>0));
        apply(probe,action);
        const moved=R.pieceAt(probe,m.to);
        if(!moved||moved.side!==view.turn)continue;
        const replies=R.aiMoves(probe,probe.turn).filter(reply=>reply.to===m.to);
        if(!replies.some(reply=>combatValue(reply.piece,moved.type,view.remaining,view.viewerSide)>0))votes++;
      }
      if(votes<Math.ceil(worlds.length*0.6))continue;
      const piece=view.board[m.from];
      const campBonus=R.isCamp(m.to)?90:0;
      const survivalBonus=Math.min(VALUE[piece?.type]||15,100)*0.08;
      safe.push({action,score:moveScore(worlds[0],{...action,piece:m.piece,target:m.target})+campBonus+survivalBonus});
    }
    if(!safe.length)return null;
    safe.sort((a,b)=>b.score-a.score);
    return safe[0].action;
  }
  function survivesKnownReply(view,action,seed){
    if(action.kind!=='move')return true;
    const probe=buildWorld(view,random(seed));
    const attackerBefore=R.pieceAt(probe,action.move.from);
    const targetBefore=R.pieceAt(probe,action.move.to);
    apply(probe,action);
    const pub=view.remaining;
    if(probe.ended&&probe.winner===view.viewerSide)return true;
    const moved=R.pieceAt(probe,action.move.to);
    // A deliberate bomb trade is acceptable when it removes a high-value known enemy.
    if(!moved||moved.side!==view.turn){
      return attackerBefore?.type==='bomb'&&targetBefore&&VALUE[targetBefore.type]>=VALUE.bomb;
    }
    const replies=R.aiMoves(probe,probe.turn).filter(m=>m.to===action.move.to);
    return !replies.some(m=>combatValue(m.piece,moved.type,pub,view.viewerSide)>0);
  }
  async function chooseAction(view,options={}){
    if(!view||view.phase!=='battle'||view.ended||view.turn!==view.viewerSide)return null;
    const escape=safeEvade(view,options.seed);
    if(escape){
      const piece=view.board[escape.move.from];
      if(R.isCamp(escape.move.to))return {...escape,reason:'危险预警：'+R.name(piece?.type)+'已处于已知敌棋的攻击范围，优先进入行营避险，避免下一回合被吃。'};
      return {...escape,reason:'危险预警：己方'+R.name(piece?.type)+'受到已知敌棋威胁，先撤离攻击范围。'};
    }
    const tactical=safeCapture(view,options.seed);
    if(tactical){
      const target=view.board[tactical.move.to],attacker=view.board[tactical.move.from];
      return {...tactical,reason:'用'+R.name(attacker?.type)+'吃掉已知的'+R.name(target?.type)+'，这次交战有利且没有已知反击。'};
    }
    const bombTrade=R.aiMoves(sampleWorlds(view,options.seed??0x2d3a4b5c,1)[0],view.turn)
      .filter(m=>m.piece==='bomb'&&m.target&&m.target!=='unknown'&&VALUE[m.target]>=VALUE.bomb)
      .sort((a,b)=>VALUE[b.target]-VALUE[a.target])[0];
    if(bombTrade)return {kind:'move',move:{from:bombTrade.from,to:bombTrade.to},reason:'用炸弹与已知的'+R.name(bombTrade.target)+'同归于尽，换取更大的战力优势。'};
    const visibleThreat=sampleWorlds(view,options.seed??0x2d3a4b5c,5).some(world=>
      R.aiMoves(world,opposite(view.turn)).some(m=>{
        const target=R.pieceAt(world,m.to);
        return target&&target.revealed&&target.side===view.turn&&combatValue(m.piece,target.type,view.remaining,view.viewerSide)>0;
      }));
    if(view.hidden.length&&!visibleThreat){
      const pos=flipCandidates(view)[0];
      if(pos)return {kind:'flip',pos,reason:'目前没有明确的安全吃子或紧急避险机会，先翻开暗棋，减少未知信息，避免无目标地走子。'};
    }
    const level=options.level||'standard';
    const iterations=options.iterations||(level==='advanced'?240:level==='beginner'?32:80);
    const baseSeed=options.seed??Math.floor(Math.random()*0xffffffff);
    const rng=random(baseSeed);
    const tree=new Map();let rootKey=null;
    for(let i=0;i<iterations;i++){
      const world=buildWorld(view,random((baseSeed+i*GOLDEN)>>>0)),path=[];let reward=0,finished=false;
      for(let depth=0;depth<10;depth++){
        if(world.ended){reward=world.winner===view.viewerSide?1:-1;finished=true;break;}
        const current=R.publicState(world,view.viewerSide),key=keyOf(current);
        let node=tree.get(key);
        if(!node){
          const list=actions(world,current);
          if(!list.length){reward=world.turn===view.viewerSide?-1:1;finished=true;break;}
          node={turn:current.turn,visits:0,edges:list.map(action=>({action,visits:0,value:0}))};
          tree.set(key,node);
        }
        if(!rootKey)rootKey=key;
        const edge=selectEdge(node,view.viewerSide,rng);
        if(!edge){reward=evaluate(world,current,view.viewerSide);finished=true;break;}
        path.push({node,edge});
        const expand=edge.visits===0;
        apply(world,edge.action);
        if(expand){reward=rollout(world,view.viewerSide,rng,14);finished=true;break;}
      }
      if(!finished){reward=rollout(world,view.viewerSide,rng,8);}
      for(const {node,edge} of path){node.visits++;edge.visits++;edge.value+=reward;}
      if((i&15)===15)await yieldTurn();
    }
    const root=tree.get(rootKey||keyOf(view));
    if(!root?.edges.length)return null;
    const ranked=root.edges.slice().sort((a,b)=>b.visits-a.visits||(b.value/(b.visits||1))-(a.value/(a.visits||1)));
    const sharedSeed=(options.seed??0x6a09e667)>>>0;
    const safe=ranked.filter(edge=>{
      // Every candidate is validated against the same set of worlds for fair comparison.
      for(let w=0;w<3;w++){
        if(!survivesKnownReply(view,edge.action,(sharedSeed+w*GOLDEN)>>>0))return false;
      }
      return true;
    });
    if(!safe.length)return null;
    const action=safe[0].action;
    if(action.kind==='flip')return {...action,reason:'搜索认为翻开这枚暗棋比当前可选移动更有价值，可以获得新的公开信息。'};
    const attacker=view.board[action.move.from],target=view.board[action.move.to];
    let reason='暗棋已无可翻，调整'+R.name(attacker?.type)+'的位置，改善后续行动路线。';
    if(target?.kind==='known'&&attacker?.type==='bomb')reason='用炸弹与已知的'+R.name(target.type)+'同归于尽，换取更大的战力优势。';
    else if(target?.kind==='known')reason='攻击已知的'+R.name(target.type)+'，争取有利交战。';
    else if(R.isCamp(action.move.to))reason='进入行营，利用安全位置保护'+R.name(attacker?.type)+'。';
    else reason='沿铁路或公路调整'+R.name(attacker?.type)+'的位置，寻找下一步有价值的攻击机会。';
    return {...action,reason};
  }
  window.JunqiAI={chooseAction};
})();
