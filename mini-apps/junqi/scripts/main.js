(() => {
  const R=window.JunqiRules,$=id=>document.getElementById(id);
  const boardEl=$('board'),phaseEl=$('phase'),messageEl=$('message'),lastEl=$('last-move'),thinkingEl=$('thinking'),retryEl=$('retry'),newGameEl=$('new-game');
  let game=null,busy=false,selected=null,requestId=0;
  const coord=p=>{const [r,c]=R.parse(p);return String.fromCharCode(65+r)+(c+1);};
  const actorForSide=side=>side===game.humanSide?'human':'ai';
  function drawRoutes(){
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('class','routes');svg.setAttribute('viewBox','0 0 500 1200');svg.setAttribute('preserveAspectRatio','none');
    for(const a of R.nodes)for(const b of R.nodes){
      if(a>=b)continue;
      const rail=R.railEdge(a,b),road=R.roadEdge(a,b);if(!rail&&!road)continue;
      const [ar,ac]=R.parse(a),[br,bc]=R.parse(b),line=document.createElementNS(svg.namespaceURI,'line');
      line.setAttribute('x1',String(ac*100+50));line.setAttribute('y1',String(ar*100+50));
      line.setAttribute('x2',String(bc*100+50));line.setAttribute('y2',String(br*100+50));
      line.setAttribute('stroke',rail?'#352f27':'#8c7049');line.setAttribute('stroke-width',rail?'9':'2');
      if(rail){line.setAttribute('stroke-linecap','round');line.setAttribute('stroke-dasharray','10 12');}
      svg.append(line);
    }
    boardEl.append(svg);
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
      if(R.isCamp(pos))cell.classList.add('camp');if(R.isHQ(pos))cell.classList.add('hq');
      if(selected===pos)cell.classList.add('selected');
      if(targets.has(pos))cell.classList.add(piece?'attack':'legal');
      const ground=document.createElement('span');ground.className='ground';
      if(piece){const token=document.createElement('span');token.className='piece '+(piece.revealed?piece.side:'back');token.textContent=piece.revealed?R.name(piece.type):'';if(!piece.revealed)cell.append(ground);cell.append(token);}
      else cell.append(ground);
      const label=piece?(piece.revealed?R.name(piece.type)+' '+(piece.side==='red'?'红方':'蓝方'):'未翻棋子'):(R.isCamp(pos)?'行营':R.isHQ(pos)?'大本营':'空兵站');
      cell.setAttribute('aria-label',coord(pos)+' '+label);
      cell.addEventListener('click',()=>onStation(pos));boardEl.append(cell);
    }
    thinkingEl.hidden=!busy;retryEl.hidden=!game.error;newGameEl.disabled=false;
    if(game.ended){phaseEl.textContent='对局结束';messageEl.textContent=game.winner===game.humanSide?'你赢了！':'LLM 获胜。';}
    else if(game.phase==='flip'){phaseEl.textContent='翻棋定阵营 · '+(game.flipCount+1)+'手';messageEl.textContent=actor==='human'?'轮到你翻棋，请选择任意一枚暗棋。':'等待 LLM 翻棋…';}
    else{phaseEl.textContent='对抗中 · '+(actor==='human'?'你执'+(game.humanSide==='red'?'红':'蓝'):'LLM 执'+(game.aiSide==='red'?'红':'蓝'));if(!busy&&actor==='human')messageEl.textContent='轮到你：可以翻开暗棋，或移动己方已翻开的棋子。';}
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
  function parseResult(result){
    let v=result?.data??result?.text??result;
    if(typeof v==='string'){const match=v.match(/\{[\s\S]*\}/);if(!match)throw Error('LLM 未返回 JSON');v=JSON.parse(match[0]);}
    if(v?.data&&typeof v.data==='object')v=v.data;return v;
  }
  async function ask(prompt,input){
    const schema={type:'object',additionalProperties:false,properties:{actionId:{type:'string'},reason:{type:'string'}},required:['actionId','reason']};
    const result=await window.miniapp.llm.execute({prompt,input,output:{format:'json',schema}},{showProgress:false});
    return parseResult(result);
  }
  async function requestAiFlip(){
    if(!game||game.phase!=='flip'||game.turn!=='ai'||busy||game.ended)return;
    busy=true;game.error=false;const id=++requestId;render();
    try{
      const hidden=R.stations.filter(pos=>{const p=R.pieceAt(game,pos);return p&&!p.revealed;});
      const actions=hidden.map(pos=>({actionId:pos,position:pos}));
      const decision=await ask('你正在进行中国陆战棋翻棋阶段。选择一个尚未翻开的棋子位置。你看不到任何未翻棋子的颜色和身份，不得推测其内容。只从 legalActions 中选择 actionId，reason 简短。',{board:R.boardView(game,null),legalActions:actions});
      if(id!==requestId||!game||game.ended)return;
      const pos=hidden.includes(decision?.actionId)?decision.actionId:hidden[0];if(!pos)throw Error('没有可翻开的棋子');
      const p=R.pieceAt(game,pos),rec=R.reveal(game,pos,'ai');
      lastEl.textContent='LLM 翻开 '+coord(pos)+'：'+R.name(p.type)+'（'+(p.side==='red'?'红方':'蓝方')+'）';
      busy=false;game.error=false;
      if(game.phase==='battle')messageEl.textContent='LLM 连续翻出两枚同色棋，获得该阵营，开始对抗！';
      render();if(game.phase==='battle'&&actorForSide(game.turn)==='ai')void requestAiMove();
    }catch(e){if(id!==requestId)return;busy=false;game.error=true;messageEl.textContent='LLM 翻棋失败：'+(e.message||'未知错误')+'。可以重新请求。';render();}
  }
  async function requestAiMove(){
    if(!game||game.phase!=='battle'||game.ended||actorForSide(game.turn)!=='ai'||busy)return;
    busy=true;game.error=false;selected=null;const id=++requestId;render();
    try{
      const moves=R.legalMoves(game,game.aiSide);
      const hidden=R.stations.filter(pos=>{const p=R.pieceAt(game,pos);return p&&!p.revealed;});
      const actions=[...safeActions(moves),...hidden.map(pos=>({actionId:'flip@'+pos,position:pos,actionType:'翻棋'}))];
      if(!actions.length)throw Error('LLM 已无合法行动');
      const prompt=[
        '你正在进行传统中国陆战棋翻棋对局。你执'+(game.aiSide==='red'?'红':'蓝')+'方。',
        '规则：司令>军长>师长>旅长>团长>营长>连长>排长>工兵；大吃小，同级同归于尽；炸弹与任何棋子同归于尽；地雷大于除工兵外所有棋子，工兵可排雷；军旗被吃即输，但必须先挖掉对方三颗地雷才能夺旗；行营中的棋子不能被攻击；军旗和地雷不能移动。',
        '公路每次走一步；铁路可直线长距离行走，工兵可以沿铁路转弯；大本营相当于兵站，可以进出。',
        '信息限制：未翻开的棋子身份未知，包括你自己的未翻棋子。只知道已经翻开的棋子。',
        '每回合可以翻开一枚暗棋，或移动己方已翻开的棋子。策略：避免明显送掉大子，优先有把握的吃子，保护军旗，利用已知信息。只从 legalActions 选择行动。',
        '输出 JSON：actionId 必须与合法行动列表完全一致；reason 用不超过40字中文说明。'
      ].join('\n');
      const decision=await ask(prompt,{game:R.llmView(game),legalActions:actions});
      if(id!==requestId||!game||game.ended)return;
      const chosen=String(decision?.actionId||'');
      if(chosen.startsWith('flip@')){
        const pos=chosen.slice(5);if(!hidden.includes(pos))throw Error('LLM 选择了列表之外的翻棋位置');
        const rec=R.revealBattle(game,pos,game.aiSide);busy=false;game.error=false;selected=null;
        lastEl.textContent='LLM 翻开 '+coord(pos)+'：'+R.name(rec.type)+'（'+(rec.side==='red'?'红方':'蓝方')+'）';
        finishTurn({result:'翻棋'});
      }else{
        const action=moves.find(m=>m.id===chosen);if(!action)throw Error('LLM 选择了列表之外的着法');
        const record=R.move(game,action);busy=false;game.error=false;selected=null;
        lastEl.textContent='LLM：'+coord(record.from)+' → '+coord(record.to)+' · '+record.result+(decision.reason?' · '+String(decision.reason).slice(0,40):'');
        finishTurn(record);
      }
    }catch(e){if(id!==requestId)return;busy=false;game.error=true;messageEl.textContent='LLM 决策失败：'+(e.message||'未知错误')+'。可以重新请求，不会由程序代替行棋。';render();}
  }
  function playMove(action){
    try{const rec=R.move(game,action);lastEl.textContent='你：'+coord(rec.from)+' → '+coord(rec.to)+' · '+rec.result;finishTurn(rec);}
    catch(e){messageEl.textContent=e.message;render();}
  }
  function finishTurn(record){
    if(game.ended){render();return;}
    const next=R.legalMoves(game,game.turn);
    const hidden=R.stations.some(pos=>{const p=R.pieceAt(game,pos);return p&&!p.revealed;});
    if(!next.length&&!hidden){game.ended=true;game.winner=game.turn===game.humanSide?game.aiSide:game.humanSide;messageEl.textContent=(game.winner===game.humanSide?'你':'LLM')+'获胜：对方无棋可走。';render();return;}
    const actor=actorForSide(game.turn);messageEl.textContent=(record.result||'行棋完成')+'。'+(actor==='human'?'轮到你':'等待 LLM');render();
    if(actor==='ai')void requestAiMove();
  }
  function newGame(){
    requestId++;busy=false;selected=null;game=R.createGame();game.error=false;
    lastEl.textContent='棋子已随机暗置，双方轮流翻棋。';messageEl.textContent='你先翻棋。连续两次翻出同色棋子即可确定阵营。';render();
  }
  newGameEl.addEventListener('click',newGame);
  retryEl.addEventListener('click',()=>{if(!game||busy)return;if(game.phase==='flip'&&game.turn==='ai')void requestAiFlip();else if(game.phase==='battle'&&actorForSide(game.turn)==='ai')void requestAiMove();});
  if(!window.miniapp?.llm||typeof window.miniapp.llm.execute!=='function'){messageEl.textContent='宿主未提供 LLM 执行接口，无法开始对局。';newGameEl.disabled=true;}else newGame();
})();