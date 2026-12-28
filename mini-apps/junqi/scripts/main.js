(() => {
  const R=window.JunqiRules,$=id=>document.getElementById(id);
  const boardEl=$('board'),phaseEl=$('phase'),messageEl=$('message'),lastEl=$('last-move'),thinkingEl=$('thinking'),retryEl=$('retry'),newGameEl=$('new-game'),levelEl=$('ai-level');
  let game=null,busy=false,selected=null,difficulty='standard';
  const coord=p=>{const [r,c]=R.parse(p);return String.fromCharCode(65+r)+(c+1);};
  const actorForSide=side=>side===game.humanSide?'human':'ai';
  function drawRoutes(){
    boardEl.innerHTML=window.JUNQI_BOARD_SVG;
    const svg=boardEl.querySelector('svg');
    svg.classList.add('board-svg');
    svg.setAttribute('aria-label','传统陆战棋棋盘');
  }
  function render(){
    if(!game)return;
    boardEl.replaceChildren();drawRoutes();
    const actor=game.phase==='battle'?actorForSide(game.turn):game.turn;
    const legal=game.phase==='battle'&&actor==='human'&&selected&&!busy?R.legalMoves(game,game.humanSide).filter(m=>m.from===selected):[];
    const targets=new Map(legal.map(m=>[m.to,m]));
    for(let r=0;r<12;r++)for(let c=0;c<5;c++){
      const pos=R.key(r,c),piece=R.pieceAt(game,pos),cell=document.createElement('button');
      cell.type='button';cell.className='station';cell.dataset.pos=pos;
      const xs=[100,350,600,850,1100],ys=[75,225,375,525,675,825,1275,1425,1575,1725,1875,2025];
      cell.style.left=(xs[c]/1200*100)+'%';cell.style.top=(ys[r]/2100*100)+'%';
      cell.style.width=150/1200*100+'%';
      cell.style.height=(R.isCamp(pos)?100:50)/2100*100+'%';
      if(R.isCamp(pos))cell.classList.add('camp');if(R.isHQ(pos))cell.classList.add('hq');
      if(selected===pos)cell.classList.add('selected');
      if(targets.has(pos))cell.classList.add(piece?'attack':'legal');
      if(piece){const token=document.createElement('span');token.className='piece '+(piece.revealed?piece.side:'back');token.textContent=piece.revealed?R.name(piece.type):'';cell.append(token);}
      const label=piece?(piece.revealed?R.name(piece.type)+' '+(piece.side==='red'?'红方':'蓝方'):'未翻棋子'):(R.isCamp(pos)?'行营':R.isHQ(pos)?'大本营':'空兵站');
      cell.setAttribute('aria-label',coord(pos)+' '+label);
      cell.addEventListener('click',()=>onStation(pos));boardEl.append(cell);
    }
    thinkingEl.hidden=!busy;retryEl.hidden=!game.error;newGameEl.disabled=false;
    if(game.ended){phaseEl.textContent='对局结束';messageEl.textContent=game.winner===game.humanSide?'你赢了！':'本地 AI 获胜。';}
    else if(game.phase==='flip'){phaseEl.textContent='翻棋定阵营 · '+(game.flipCount+1)+'手';messageEl.textContent=actor==='human'?'轮到你翻棋，请选择任意一枚暗棋。':'等待 本地 AI 翻棋…';}
    else{phaseEl.textContent='对抗中 · '+(actor==='human'?'你执'+(game.humanSide==='red'?'红':'蓝'):'本地 AI 执'+(game.aiSide==='red'?'红':'蓝'));if(!busy&&actor==='human')messageEl.textContent='轮到你：可以翻开暗棋，或移动己方已翻开的棋子。';}
  }
  function onStation(pos){
    if(!game||busy||game.ended)return;
    const p=R.pieceAt(game,pos);
    if(game.phase==='flip'){
      if(game.turn!=='human')return;
      try{
        const rec=R.reveal(game,pos,'human');
        lastEl.textContent='你翻开 '+coord(pos)+'：'+R.name(rec.type)+'（'+(rec.side==='red'?'红方':'蓝方')+'）';
        selected=null;
        if(game.phase==='battle')messageEl.textContent='你连续翻出两枚同色棋，获得该阵营，开始对抗！';
        render();
        if(game.phase==='flip'&&game.turn==='ai')void requestAiFlip();
        else if(game.phase==='battle'&&actorForSide(game.turn)==='ai')void requestAiMove();
      }catch(e){messageEl.textContent=e.message;render();}
      return;
    }
    if(actorForSide(game.turn)!=='human')return;
    if(selected){
      const action=R.legalMoves(game,game.humanSide).find(m=>m.from===selected&&m.to===pos);
      if(action){selected=null;playMove(action);return;}
    }
    if(!selected&&p&&!p.revealed){
      try{const rec=R.revealBattle(game,pos,game.humanSide);lastEl.textContent='你翻开 '+coord(pos)+'：'+R.name(rec.type)+'（'+(rec.side==='red'?'红方':'蓝方')+'）';finishTurn({result:'翻棋'});}
      catch(e){messageEl.textContent=e.message;render();}
      return;
    }
    if(p&&p.side===game.humanSide&&p.revealed&&p.type!=='flag'&&p.type!=='mine'){
      selected=selected===pos?null:pos;
      messageEl.textContent=selected?'已选择'+R.name(p.type)+'，点击目标位置行棋。':'已取消选择。';
    }else{selected=null;messageEl.textContent='只能移动己方已翻开的可移动棋子，或翻开暗棋。';}
    render();
  }
  function safeActions(moves){
    return moves.map(m=>{const t=R.pieceAt(game,m.to),hidden=t&&!t.revealed;return{actionId:m.id,from:m.from,to:m.to,piece:R.name(m.piece),target:t?(hidden?'未知棋子':R.name(t.type)):null,actionType:t?'攻击':'移动'};});
  }
  const pieceValue={commander:100,general:82,division:64,brigade:48,regiment:36,battalion:27,company:19,platoon:13,engineer:11,mine:42,bomb:38,flag:1000};
  function evaluatedActions(moves){
    return moves.map(m=>{
      const attacker=R.pieceAt(game,m.from),target=R.pieceAt(game,m.to);
      let score=0;const notes=[];
      if(target?.revealed){
        if(target.type==='flag')score+=10000;
        else if(attacker.type==='bomb'){
          score+=(pieceValue[target.type]||20)-(pieceValue[attacker.type]||38);
          notes.push(target.type==='bomb'?'炸弹互换':'炸弹换子');
        }else if(target.type==='bomb'){
          score+=(pieceValue[target.type]||38)-(pieceValue[attacker.type]||20);
          notes.push('攻击方将与炸弹同归于尽');
        }else if(target.type==='mine'){
          if(attacker.type==='engineer'){score+=42;notes.push('工兵排雷');}
          else{score-=pieceValue[attacker.type]||20;notes.push('攻击地雷阵亡');}
        }else{
          score+=(pieceValue[target.type]||10)*0.7-(pieceValue[attacker.type]||10)*0.25;
          notes.push('可吃已知'+R.name(target.type));
        }
      }else if(target){notes.push('目标身份未知，不预判战果');}
      if(difficulty==='advanced'&&(!target||target.revealed)){
        try{
          const copy=JSON.parse(JSON.stringify(game));
          R.move(copy,{from:m.from,to:m.to});
          const survivor=R.pieceAt(copy,m.to);
          if(survivor?.id===attacker.id){
            const replies=R.legalMoves(copy,copy.turn).filter(reply=>reply.to===m.to);
            let worst=null;
            for(const reply of replies){
              const enemy=R.pieceAt(copy,reply.from);
              if(!enemy)continue;
              const canTake=enemy.type==='bomb'||(enemy.type!=='mine'&&enemy.rank>=survivor.rank);
              if(canTake&&(!worst||(pieceValue[enemy.type]||0)>(pieceValue[worst.type]||0)))worst=enemy;
            }
            if(worst){
              const penalty=worst.type==='bomb'?0.85:worst.rank===survivor.rank?0.35:0.65;
              score-=(pieceValue[survivor.type]||20)*penalty;
              notes.push('走后受已知'+R.name(worst.type)+'威胁');
            }
            const mobility=R.legalMoves(copy,survivor.side).filter(next=>next.from===m.to).length;
            score+=Math.min(mobility,6)*1.5;
          }
        }catch(_){}
      }
      return {...safeActions([m])[0],score:Math.round(score),tacticalNotes:notes.join('；')||'无直接战术收益'};
    });
  }
  const pieceValue={commander:100,general:82,division:64,brigade:48,regiment:36,battalion:27,company:19,platoon:13,engineer:11,bomb:38,mine:42,flag:1000};
  function knownCombatScore(attacker,target){
    if(target.type==='flag')return 10000;
    if(attacker.type==='bomb')return (pieceValue[target.type]||20)-pieceValue.bomb;
    if(target.type==='bomb')return -(pieceValue[attacker.type]||20)*0.85;
    if(target.type==='mine')return attacker.type==='engineer'?55:-(pieceValue[attacker.type]||20)*1.4;
    if(attacker.rank>target.rank)return (pieceValue[target.type]||10)*1.25-(pieceValue[attacker.type]||10)*0.12;
    if(attacker.rank<target.rank)return -(pieceValue[attacker.type]||10);
    return (pieceValue[target.type]||10)*0.25-(pieceValue[attacker.type]||10)*0.25;
  }
  function scoreMove(move,enemyMoves){
    const attacker=R.pieceAt(game,move.from),target=move.target&&move.target!=='unknown'?R.pieceAt(game,move.to):null;
    if(move.target==='unknown')return -pieceValue[attacker.type]*0.42-4;
    if(target)return knownCombatScore(attacker,target);
    const [r,c]=R.parse(move.to);
    let score=(2-Math.abs(2-c))*0.8;
    const knownEnemies=game.pieces.filter(p=>p.alive&&p.revealed&&p.side!==game.aiSide);
    if(knownEnemies.length){
      const before=Math.min(...knownEnemies.map(p=>{const [er,ec]=R.parse(p.pos);return Math.abs(er-R.parse(move.from)[0])+Math.abs(ec-R.parse(move.from)[1]);}));
      const after=Math.min(...knownEnemies.map(p=>{const [er,ec]=R.parse(p.pos);return Math.abs(er-r)+Math.abs(ec-c);}));
      score+=(before-after)*0.9;
    }
    if(difficulty==='advanced'){
      for(const threat of enemyMoves){
        if(threat.to!==move.to)continue;
        const enemy=R.pieceAt(game,threat.from);if(!enemy)continue;
        if(enemy.type==='bomb'||enemy.rank>=attacker.rank)score-=pieceValue[attacker.type]*(enemy.type==='bomb'?0.9:enemy.rank===attacker.rank?0.35:0.75);
      }
    }
    return score;
  }
  function chooseLocalAction(){
    const moves=R.aiMoves(game,game.aiSide),hidden=R.stations.filter(pos=>{const p=R.pieceAt(game,pos);return p&&!p.revealed;});
    const enemySide=game.aiSide==='red'?'blue':'red',enemyMoves=difficulty==='advanced'?R.aiMoves(game,enemySide):[];
    const candidates=moves.map(m=>({kind:'move',move:m,score:scoreMove(m,enemyMoves)}));
    if(hidden.length)candidates.push({kind:'flip',pos:hidden[Math.floor(Math.random()*hidden.length)],score:hidden.length>10?9:4});
    if(!candidates.length)return null;
    if(difficulty==='beginner')return candidates[Math.floor(Math.random()*candidates.length)];
    candidates.sort((a,b)=>b.score-a.score);
    const best=candidates[0].score,margin=difficulty==='advanced'?1:2.5;
    const top=candidates.filter(x=>x.score>=best-margin);
    return top[Math.floor(Math.random()*top.length)];
  }
  function requestAiFlip(){
    if(!game||game.phase!=='flip'||game.turn!=='ai'||busy||game.ended)return;
    busy=true;game.error=false;render();
    try{
      const hidden=R.stations.filter(pos=>{const p=R.pieceAt(game,pos);return p&&!p.revealed;});
      if(!hidden.length)throw Error('没有可翻开的棋子');
      const pos=hidden[Math.floor(Math.random()*hidden.length)],p=R.pieceAt(game,pos);
      const rec=R.reveal(game,pos,'ai');
      lastEl.textContent='本地 AI 翻开 '+coord(pos)+'：'+R.name(rec.type)+'（'+(rec.side==='red'?'红方':'蓝方')+'）';
      busy=false;game.error=false;
      if(game.phase==='battle')messageEl.textContent='连续翻出两枚同色棋，确定阵营，开始对抗！';
      render();
      if(game.phase==='battle'&&actorForSide(game.turn)==='ai')requestAiMove();
    }catch(e){busy=false;game.error=true;messageEl.textContent='本地翻棋失败：'+e.message;render();}
  }
  function requestAiMove(){
    if(!game||game.phase!=='battle'||game.ended||actorForSide(game.turn)!=='ai'||busy)return;
    busy=true;game.error=false;selected=null;render();
    try{
      const choice=chooseLocalAction();
      if(!choice)throw Error('没有合法移动或可翻棋子');
      if(choice.kind==='flip'){
        const rec=R.revealBattle(game,choice.pos,game.aiSide);
        lastEl.textContent='本地 AI 翻开 '+coord(choice.pos)+'：'+R.name(rec.type)+'（'+(rec.side==='red'?'红方':'蓝方')+'）';
        busy=false;game.error=false;finishTurn({result:'翻棋'});
      }else{
        const record=R.move(game,choice.move);
        lastEl.textContent='本地 AI：'+coord(record.from)+' → '+coord(record.to)+' · '+record.result+(record.removed?.length?' · 阵亡：'+record.removed.map(p=>R.name(p.type)+'（'+(p.side==='red'?'红方':'蓝方')+'）').join('、'):'');
        busy=false;game.error=false;finishTurn(record);
      }
    }catch(e){busy=false;game.error=true;messageEl.textContent='本地 AI 决策失败：'+e.message;render();}
  }
  function playMove(action){
    try{const rec=R.move(game,action);lastEl.textContent='你：'+coord(rec.from)+' → '+coord(rec.to)+' · '+rec.result+(rec.removed?.length?' · 阵亡：'+rec.removed.map(p=>R.name(p.type)+'（'+(p.side==='red'?'红方':'蓝方')+'）').join('、'):'');finishTurn(rec);}
    catch(e){messageEl.textContent=e.message;render();}
  }
  function finishTurn(record){
    if(game.ended){render();return;}
    const next=R.legalMoves(game,game.turn);
    const hidden=R.stations.some(pos=>{const p=R.pieceAt(game,pos);return p&&!p.revealed;});
    if(!next.length&&!hidden){game.ended=true;game.winner=game.turn===game.humanSide?game.aiSide:game.humanSide;messageEl.textContent=(game.winner===game.humanSide?'你':'本地 AI')+'获胜：对方无棋可走。';render();return;}
    const actor=actorForSide(game.turn);messageEl.textContent=(record.result||'行棋完成')+'。'+(actor==='human'?'轮到你':'等待 本地 AI');render();
    if(actor==='ai')void requestAiMove();
  }
  function newGame(){
    busy=false;selected=null;game=R.createGame();game.error=false;
    lastEl.textContent='棋子已随机暗置，双方轮流翻棋。';messageEl.textContent='你先翻棋。连续两次翻出同色棋子即可确定阵营。';render();
  }
  levelEl?.addEventListener('change',()=>{difficulty=levelEl.value||'standard';if(game)messageEl.textContent='本地 AI 难度已切换为'+levelEl.options[levelEl.selectedIndex].text+'。';});
  newGameEl.addEventListener('click',newGame);
  retryEl.addEventListener('click',()=>{if(!game||busy)return;if(game.phase==='flip'&&game.turn==='ai')void requestAiFlip();else if(game.phase==='battle'&&actorForSide(game.turn)==='ai')void requestAiMove();});
  newGame();
})();