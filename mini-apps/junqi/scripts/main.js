(() => {
  const R=window.JunqiRules,$=id=>document.getElementById(id);
  const boardEl=$('board'),phaseEl=$('phase'),messageEl=$('message'),lastEl=$('last-move'),thinkingEl=$('thinking'),retryEl=$('retry'),newGameEl=$('new-game'),levelEl=$('ai-level');
  let game=null,busy=false,selected=null,requestId=0,difficulty='standard';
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
      const moveActions=difficulty==='beginner'?safeActions(moves):evaluatedActions(moves);
      if(difficulty!=='beginner')moveActions.sort((a,b)=>b.score-a.score);
      const actions=[...moveActions,...hidden.map(pos=>({actionId:'flip@'+pos,position:pos,actionType:'翻棋'}))];
      if(!actions.length)throw Error('LLM 已无合法行动');
      const prompt=[
        '你正在进行传统中国陆战棋翻棋对局。你执'+(game.aiSide==='red'?'红':'蓝')+'方。',
        '规则：司令>军长>师长>旅长>团长>营长>连长>排长>工兵；大吃小，同级同归于尽；炸弹与任何棋子同归于尽；地雷大于除工兵外所有棋子，工兵可排雷；军旗被吃即输，但必须先挖掉对方三颗地雷才能夺旗；行营中的棋子不能被攻击；军旗和地雷不能移动。',
        '行棋硬规则：公路每次只能沿一条公路边走到相邻站点一步，绝不能沿公路连续走多格；铁路允许沿连续铁路边多步移动。非工兵在铁路上必须保持同一方向直线前进，不能在任何路口转弯；只有工兵可以沿铁路转弯。任何棋子都不能越过中途被占据的站点。大本营可正常进出，行营中的棋子不能被攻击。',
        '信息限制：未翻开的棋子身份未知，包括你自己的未翻棋子。只知道已经翻开的棋子；不得猜测或利用暗棋真实身份。',
        '每回合可以翻开一枚暗棋，或移动己方已翻开的棋子。所有可选行动均由规则引擎按真实棋盘路线生成，不能自行创造、延长或改变走法。',
        (difficulty==='beginner'?'当前棋力：初级。优先选择规则简单、风险直观的行动；避免明显送掉大子，能安全吃子时优先吃子。':
         difficulty==='advanced'?'当前棋力：高级。必须结合每个行动的 score 和 tacticalNotes，评估走后对手已知棋子的反击、交换得失、关键棋子安全与后续机动性；避免只看眼前吃子。优先选择综合收益最高的行动。':
         '当前棋力：标准。比较已知吃子收益与己方棋子价值，优先有利交换，注意已知敌棋的威胁并保护司令、军长等大子。'),
        '只从 legalActions 选择行动。输出 JSON：actionId 必须与合法行动列表完全一致；reason 用不超过40字中文说明。'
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
  levelEl?.addEventListener('change',()=>{difficulty=levelEl.value||'standard';});
  newGameEl.addEventListener('click',newGame);
  retryEl.addEventListener('click',()=>{if(!game||busy)return;if(game.phase==='flip'&&game.turn==='ai')void requestAiFlip();else if(game.phase==='battle'&&actorForSide(game.turn)==='ai')void requestAiMove();});
  if(!window.miniapp?.llm||typeof window.miniapp.llm.execute!=='function'){messageEl.textContent='宿主未提供 LLM 执行接口，无法开始对局。';newGameEl.disabled=true;}else newGame();
})();