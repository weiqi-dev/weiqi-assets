(() => {
  const R=window.JunqiRules,$=id=>document.getElementById(id);
  const boardEl=$('board'),phaseEl=$('phase'),messageEl=$('message'),lastEl=$('last-move'),thinkingEl=$('thinking'),retryEl=$('retry'),newGameEl=$('new-game'),levelEl=$('ai-level');
  let game=null,busy=false,selected=null,difficulty='standard',gameToken=0;
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const AI_PACING={flip:650,move:900};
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
    let score;
    if(move.target==='unknown')score=-pieceValue[attacker.type]*0.42-4;
    else if(target)score=knownCombatScore(attacker,target);
    else{
      const [r,c]=R.parse(move.to);
      score=(2-Math.abs(2-c))*0.8;
      const knownEnemies=game.pieces.filter(p=>p.alive&&p.revealed&&p.side!==game.aiSide);
      if(knownEnemies.length){
        const [fr,fc]=R.parse(move.from);
        const before=Math.min(...knownEnemies.map(p=>{const [er,ec]=R.parse(p.pos);return Math.abs(er-fr)+Math.abs(ec-fc);}));
        const after=Math.min(...knownEnemies.map(p=>{const [er,ec]=R.parse(p.pos);return Math.abs(er-r)+Math.abs(ec-c);}));
        score+=(before-after)*0.9;
      }
    }
    // 所有难度都评估公开敌棋的威胁：优先脱离可被吃的位置，避免主动走进敌方攻击范围。
    for(const threat of enemyMoves){
      const enemy=R.pieceAt(game,threat.from);if(!enemy)continue;
      if(threat.to===move.to&&(enemy.type==='bomb'||enemy.rank>=attacker.rank)){
        score-=pieceValue[attacker.type]*(enemy.type==='bomb'?1:enemy.rank===attacker.rank?0.55:0.9);
      }
      if(threat.to===move.from&&move.to!==move.from&&(enemy.type==='bomb'||enemy.rank>=attacker.rank)){
        score+=pieceValue[attacker.type]*(enemy.type==='bomb'?0.7:enemy.rank===attacker.rank?0.5:0.8);
      }
    }
    return score;
  }
  function chooseLocalAction(){
    const moves=R.aiMoves(game,game.aiSide);
    // 对抗阶段只要有合法行棋，就必须行棋；不再让无关翻棋压过进攻、防守或调动。
    if(moves.length){
      if(difficulty==='beginner')return {kind:'move',move:moves[Math.floor(Math.random()*moves.length)]};
      const enemySide=game.aiSide==='red'?'blue':'red',enemyMoves=R.aiMoves(game,enemySide);
      const candidates=moves.map(move=>({move,score:scoreMove(move,enemyMoves)}));
      candidates.sort((a,b)=>b.score-a.score);
      const best=candidates[0].score,margin=difficulty==='advanced'?1:2.5;
      const top=candidates.filter(x=>x.score>=best-margin);
      return {kind:'move',move:top[Math.floor(Math.random()*top.length)].move};
    }
    const hidden=R.stations.filter(pos=>{const p=R.pieceAt(game,pos);return p&&!p.revealed;});
    if(hidden.length)return {kind:'flip',pos:hidden[Math.floor(Math.random()*hidden.length)]};
    return null;
  }
  async function requestAiFlip(){
    if(!game||game.phase!=='flip'||game.turn!=='ai'||busy||game.ended)return;
    const activeGame=game,token=gameToken;
    busy=true;game.error=false;render();
    try{
      const hidden=R.stations.filter(pos=>{const p=R.pieceAt(game,pos);return p&&!p.revealed;});
      if(!hidden.length)throw Error('没有可翻开的棋子');
      const pos=hidden[Math.floor(Math.random()*hidden.length)];
      await wait(AI_PACING.flip);
      if(game!==activeGame||token!==gameToken||!busy)return;
      const rec=R.reveal(game,pos,'ai');
      lastEl.textContent='本地 AI 翻开 '+coord(pos)+'：'+R.name(rec.type)+'（'+(rec.side==='red'?'红方':'蓝方')+'）';
      busy=false;game.error=false;
      if(game.phase==='battle')messageEl.textContent='连续翻出两枚同色棋，确定阵营，开始对抗！';
      render();
      if(game.phase==='battle'&&actorForSide(game.turn)==='ai')requestAiMove();
    }catch(e){if(game!==activeGame||token!==gameToken)return;busy=false;game.error=true;messageEl.textContent='本地翻棋失败：'+e.message;render();}
  }
  async function requestAiMove(){
    if(!game||game.phase!=='battle'||game.ended||actorForSide(game.turn)!=='ai'||busy)return;
    const activeGame=game,token=gameToken;
    busy=true;game.error=false;selected=null;render();
    try{
      const choice=chooseLocalAction();
      if(!choice)throw Error('没有合法移动或可翻棋子');
      await wait(choice.kind==='flip'?AI_PACING.flip:AI_PACING.move);
      if(game!==activeGame||token!==gameToken||!busy)return;
      if(choice.kind==='flip'){
        const rec=R.revealBattle(game,choice.pos,game.aiSide);
        lastEl.textContent='本地 AI 翻开 '+coord(choice.pos)+'：'+R.name(rec.type)+'（'+(rec.side==='red'?'红方':'蓝方')+'）';
        busy=false;game.error=false;finishTurn({result:'翻棋'});
      }else{
        const record=R.move(game,choice.move);
        lastEl.textContent='本地 AI：'+coord(record.from)+' → '+coord(record.to)+' · '+record.result+(record.removed?.length?' · 阵亡：'+record.removed.map(p=>R.name(p.type)+'（'+(p.side==='red'?'红方':'蓝方')+'）').join('、'):'');
        busy=false;game.error=false;finishTurn(record);
      }
    }catch(e){if(game!==activeGame||token!==gameToken)return;busy=false;game.error=true;messageEl.textContent='本地 AI 决策失败：'+e.message;render();}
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
    gameToken++;busy=false;selected=null;game=R.createGame();game.error=false;
    lastEl.textContent='棋子已随机暗置，双方轮流翻棋。';messageEl.textContent='你先翻棋。连续两次翻出同色棋子即可确定阵营。';render();
  }
  levelEl?.addEventListener('change',()=>{difficulty=levelEl.value||'standard';if(game)messageEl.textContent='本地 AI 难度已切换为'+levelEl.options[levelEl.selectedIndex].text+'。';});
  newGameEl.addEventListener('click',newGame);
  retryEl.addEventListener('click',()=>{if(!game||busy)return;if(game.phase==='flip'&&game.turn==='ai')void requestAiFlip();else if(game.phase==='battle'&&actorForSide(game.turn)==='ai')void requestAiMove();});
  newGame();
})();