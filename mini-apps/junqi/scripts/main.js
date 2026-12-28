(() => {
  const R=window.JunqiRules;
  const $=id=>document.getElementById(id);
  const boardEl=$('board'), statusEl=$('status'), turnEl=$('turn-label');
  const thinkingEl=$('thinking'), lastMoveEl=$('last-move');
  const retryButton=$('retry-ai'), newGameButton=$('new-game');
  let game=null, selected=null, busy=false, requestToken=0;
  const A='A';
  const labelPos=pos=>{const p=R.parse(pos);return String.fromCharCode(A.charCodeAt(0)+p[0])+(p[1]+1);};
  const displayPiece=(piece,viewer)=>!piece?'':(piece.side===viewer||piece.revealed?R.pieceName(piece.type):'军');
  const cellIsRail=(r,c)=>[1,4,7,10].includes(r)||((c===0||c===4)&&r>=1&&r<=10)||(c===2&&r>=4&&r<=7);

  function render() {
    if(!game)return;
    boardEl.replaceChildren();
    const legal=selected&&!busy&&!game.ended?R.legalMoves(game,'human').filter(m=>m.from===selected):[];
    const targets=new Map(legal.map(m=>[m.to,m]));
    for(let r=0;r<12;r++)for(let c=0;c<5;c++){
      const pos=R.key(r,c),piece=R.pieceAt(game,pos),cell=document.createElement('button');
      cell.type='button';cell.className='cell';cell.dataset.pos=pos;
      if(R.isCamp(r,c))cell.classList.add('camp');
      if(R.isHQ(r,c))cell.classList.add('hq');
      if(cellIsRail(r,c))cell.classList.add('rail');
      if((r===5||r===6)&&(c===1||c===3))cell.classList.add('mountain');
      if(selected===pos)cell.classList.add('selected');
      if(targets.has(pos))cell.classList.add(piece?'attack':'legal');
      if(!piece){
        if(R.isCamp(r,c)||R.isHQ(r,c)){
          const mark=document.createElement('span');mark.className='cell-mark';mark.textContent=R.isCamp(r,c)?'营':'本';cell.append(mark);
        }
      }else{
        const token=document.createElement('span'),hidden=piece.side==='ai'&&!piece.revealed;
        token.className='piece '+piece.side+(piece.revealed?' revealed':'')+(hidden?' hidden-piece':'');
        token.textContent=hidden?'军':displayPiece(piece,'human');cell.append(token);
      }
      cell.setAttribute('aria-label',pos+(piece?' '+(piece.side==='human'?'己方':'对方')+' '+(piece.side==='human'||piece.revealed?R.pieceName(piece.type):'未知棋子'):' 空位'));
      cell.addEventListener('click',()=>onCell(pos));boardEl.append(cell);
    }
    thinkingEl.hidden=!busy;retryButton.hidden=!game.aiError;newGameButton.disabled=false;
    if(game.ended){turnEl.textContent='对局结束';statusEl.textContent=game.winner==='human'?'你赢了！':game.winner==='ai'?'LLM 获胜。':'本局和棋。';}
    else if(busy)turnEl.textContent='LLM 正在思考';
    else turnEl.textContent=game.turn==='human'?'轮到你行棋':'等待 LLM 行棋';
  }
  function onCell(pos){
    if(!game||busy||game.ended||game.turn!=='human')return;
    const target=R.pieceAt(game,pos);
    if(selected){
      const move=R.legalMoves(game,'human').find(m=>m.from===selected&&m.to===pos);
      if(move){selected=null;playHuman(move);return;}
    }
    if(target&&target.side==='human'){selected=target.pos;statusEl.textContent='已选择 '+R.pieceName(target.type)+'，点击绿色标记的位置行棋。';}
    else{selected=null;statusEl.textContent='请选择自己的棋子。';}
    render();
  }
  function showMove(record,reason){
    const from=labelPos(record.from),to=labelPos(record.to);
    if(record.target)lastMoveEl.textContent=(record.side==='ai'?'LLM':'你')+'：'+R.pieceName(record.piece)+' → '+R.pieceName(record.target)+'，'+record.result+(reason?'；LLM判断：'+reason:'');
    else lastMoveEl.textContent=(record.side==='ai'?'LLM':'你')+'：'+from+' → '+to+(reason?'；LLM判断：'+reason:'');
  }
  function afterMove(record,reason){
    showMove(record,reason);
    if(game.ended){render();return;}
    if(game.quietMoves>=70){game.ended=true;game.winner=null;statusEl.textContent='连续70步没有发生吃子，本局和棋。';render();return;}
    const nextMoves=R.legalMoves(game,game.turn);
    if(!nextMoves.length){game.ended=true;game.winner=record.side;statusEl.textContent=(game.turn==='human'?'你':'LLM')+'无棋可走，对方获胜。';render();return;}
    statusEl.textContent=record.result==='移动'?'行棋完成。':record.result+'。';render();
    if(game.turn==='ai')void requestAiMove();
  }
  function playHuman(move){
    try{const record=R.move(game,move);afterMove(record,'');}
    catch(error){statusEl.textContent=error.message||'行棋失败。';render();}
  }
  function safeLegalActions(moves){
    return moves.map(m=>{
      const target=R.pieceAt(game,m.to),hidden=target&&target.side==='human'&&!target.revealed;
      return{actionId:m.id,from:m.from,to:m.to,piece:R.pieceName(m.piece),target:target?(hidden?'未知棋子':R.pieceName(target.type)):null,actionType:target?'攻击':'移动'};
    });
  }
  function parseDecision(result){
    let value=result&&result.data!==undefined?result.data:result&&result.text;
    if(typeof value==='string'){
      const match=value.match(/\{[\s\S]*\}/);
      if(!match)throw new Error('LLM 没有返回 JSON 行棋结果');
      value=JSON.parse(match[0]);
    }
    if(value&&value.data&&typeof value.data==='object')value=value.data;
    return value;
  }
  async function askLlm(legalActions,feedback){
    const prompt=[
      '你正在进行一局标准中国陆军棋（双人暗棋），你执蓝方，玩家执红方。',
      '你是真正的行棋决策者。每轮选择唯一的一步棋。',
      '规则：司令>军长>师长>旅长>团长>营长>连长>排长>工兵；大吃小，同级同归于尽；炸弹与任何棋子同归于尽；工兵排雷成功，其他棋子触雷阵亡且地雷保留；军旗被吃即输；地雷和军旗不能移动；行营中的棋子不能被攻击；进入大本营后不能再移动。',
      '铁路可沿直线长距离移动，工兵可沿铁路转弯；公路每次一步。只允许选择 legalActions 中给出的行动。',
      '信息限制：你只知道 ownPieces 中自己的棋子，以及 revealedEnemy 中已经暴露的玩家棋子。board 中标记为 unknown 的对方棋子身份未知，不能当作已知事实。',
      '决策目标：避免明显送掉司令、军长等大子；有把握时吃子；利用已知信息攻击弱子；保护军旗；适当推进和探索。初级水平即可，不需要复杂长篇分析。',
      '必须从 legalActions 中选择一个 actionId，不能自行创造坐标或行动。输出 JSON 对象，包含 actionId（字符串）和 reason（不超过40个汉字的简短理由）。',
      feedback||'','当前局面与合法行动如下：'
    ].filter(Boolean).join('\n');
    const input={game:R.llmView(game),legalActions};
    const schema={type:'object',additionalProperties:false,properties:{actionId:{type:'string',description:'必须是合法行动列表中的 actionId'},reason:{type:'string',description:'简短中文行棋理由，40字以内'}},required:['actionId','reason']};
    const result=await window.miniapp.llm.execute({prompt,input,output:{format:'json',schema}},{showProgress:false});
    return parseDecision(result);
  }
  async function requestAiMove(){
    if(!game||game.ended||game.turn!=='ai'||busy)return;
    busy=true;game.aiError=false;selected=null;const token=++requestToken;
    statusEl.textContent='正在请求 LLM 分析当前局面并选择行动…';render();
    try{
      let chosen=null,reason='';
      for(let attempt=0;attempt<2&&!chosen;attempt++){
        const moves=R.legalMoves(game,'ai');if(!moves.length)break;
        const decision=await askLlm(safeLegalActions(moves),attempt?'上一次行动无法匹配，请严格从本次合法行动列表中选择。':'');
        if(token!==requestToken||!game||game.ended)return;
        const candidate=moves.find(m=>m.id===String(decision&&decision.actionId||''));
        if(candidate){chosen=candidate;reason=String(decision.reason||'').slice(0,80);}
      }
      if(token!==requestToken)return;
      if(!chosen)throw new Error('LLM 未能从合法行动中选择有效着法。');
      const record=R.move(game,chosen);busy=false;game.aiError=false;afterMove(record,reason);
    }catch(error){
      if(token!==requestToken)return;
      busy=false;game.aiError=true;
      statusEl.textContent='LLM 决策失败：'+(error&&error.message?error.message:'未知错误')+'。可以重新请求，不会自动替 LLM 下棋。';render();
    }
  }
  function newGame(){
    requestToken++;busy=false;selected=null;
    try{game=R.createGame();game.aiError=false;lastMoveEl.textContent='双方已随机布阵。LLM 先行。';statusEl.textContent='新对局开始，正在请求 LLM 决定第一步。';render();void requestAiMove();}
    catch(error){statusEl.textContent='创建棋局失败：'+error.message;}
  }
  newGameButton.addEventListener('click',newGame);
  retryButton.addEventListener('click',()=>{if(game&&game.turn==='ai'&&!busy)void requestAiMove();});
  if(!window.miniapp||!window.miniapp.llm||typeof window.miniapp.llm.execute!=='function'){
    statusEl.textContent='宿主未提供 LLM 执行接口，无法开始对局。';newGameButton.disabled=true;
  }else newGame();
})();