(() => {
  const TYPES={
    commander:{name:'司令',rank:9,count:1},general:{name:'军长',rank:8,count:1},
    division:{name:'师长',rank:7,count:2},brigade:{name:'旅长',rank:6,count:2},
    regiment:{name:'团长',rank:5,count:2},battalion:{name:'营长',rank:4,count:2},
    company:{name:'连长',rank:3,count:3},platoon:{name:'排长',rank:2,count:3},
    engineer:{name:'工兵',rank:1,count:3},mine:{name:'地雷',rank:0,count:3},
    bomb:{name:'炸弹',rank:0,count:2},flag:{name:'军旗',rank:-1,count:1}
  };
  const key=(r,c)=>r+','+c,parse=p=>p.split(',').map(Number),inside=(r,c)=>r>=0&&r<12&&c>=0&&c<5;
  const campCoords=[[2,1],[2,3],[3,2],[4,1],[4,3],[7,1],[7,3],[8,2],[9,1],[9,3]];
  const camps=new Set(campCoords.map(([r,c])=>key(r,c)));
  const hqs=new Set(['0,1','0,3','11,1','11,3']);
  const stations=[],nodes=[];
  for(let r=0;r<12;r++)for(let c=0;c<5;c++){nodes.push(key(r,c));if(!camps.has(key(r,c)))stations.push(key(r,c));}
  const isCamp=p=>camps.has(p),isHQ=p=>hqs.has(p);
  const railRows=new Set([1,5,6,10]);
  function railEdge(a,b){
    const [ar,ac]=parse(a),[br,bc]=parse(b);
    if(ar===br&&Math.abs(ac-bc)===1&&railRows.has(ar))return true;
    if(ac===bc&&Math.abs(ar-br)===1){
      const lo=Math.min(ar,br),hi=Math.max(ar,br);
      if((ac===0||ac===4)&&lo>=0&&hi<=11)return true;
      if(ac===2&&lo===5&&hi===6)return true;
    }
    return false;
  }
  function roadEdge(a,b){
    const [ar,ac]=parse(a),[br,bc]=parse(b),dr=Math.abs(ar-br),dc=Math.abs(ac-bc);
    if(dr+dc===1){
      if((isHQ(a)&&br===ar+(ar===0?1:-1)&&bc===ac)||(isHQ(b)&&ar===br+(br===0?1:-1)&&ac===bc))return true;
      if(ar===br)return [0,2,3,4,7,8,9,11].includes(ar);
      if(ac===bc){
        const lo=Math.min(ar,br),hi=Math.max(ar,br);
        return (ac>=1&&ac<=3&&((lo>=0&&hi<=5)||(lo>=6&&hi<=11)));
      }
    }
    return dr===1&&dc===1&&(isCamp(a)||isCamp(b));
  }
  function shuffled(a){a=a.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
  function makeArmy(side){
    const out=[];
    for(const [type,meta] of Object.entries(TYPES))for(let i=0;i<meta.count;i++)out.push({id:side+'-'+type+'-'+i,side,type,rank:meta.rank,alive:true,revealed:false,pos:null});
    return out;
  }
  function assertState(s){
    const occupied=new Set(),valid=new Set(nodes);
    for(const p of s.pieces){
      if(p.alive){
        if(!p.pos||!valid.has(p.pos)||occupied.has(p.pos)||s.board[p.pos]!==p.id)throw Error('棋子状态异常：'+p.id);
        occupied.add(p.pos);
      }else if(p.pos!==null)throw Error('已阵亡棋子仍占据位置：'+p.id);
    }
    for(const [pos,id] of Object.entries(s.board)){
      const p=s.pieces.find(x=>x.id===id);
      if(!valid.has(pos)||!p||!p.alive||p.pos!==pos)throw Error('棋盘位置与棋子记录不一致：'+pos);
    }
    if(occupied.size!==Object.keys(s.board).length)throw Error('棋盘占位数量与存活棋子数量不一致');
    return true;
  }
  function createGame(){
    const red=makeArmy('red'),blue=makeArmy('blue'),pieces=[...red,...blue];
    const positions=shuffled(stations);
    pieces.forEach((p,i)=>p.pos=positions[i]);
    const board={};pieces.forEach(p=>board[p.pos]=p.id);
    const game={pieces,board,phase:'flip',turn:'human',flipLast:{human:null,ai:null},flipStreak:{human:0,ai:0},flipCount:0,history:[],humanSide:null,aiSide:null,selected:null,winner:null,ended:false};
    assertState(game);return game;
  }
  function pieceAt(s,pos){const id=s.board[pos];return id?s.pieces.find(p=>p.id===id&&p.alive)||null:null;}
  function minesLost(s,side){return s.pieces.filter(p=>p.side===side&&p.type==='mine'&&!p.alive).length;}
  function legalMoves(s,side){
    const moves=[];
    const push=(p,to)=>{if(to===p.pos)return false;const target=pieceAt(s,to);if(target&&!target.revealed)return false;if(target&&target.side===side)return false;if(target&&isCamp(to))return false;if(target&&target.type==='flag'&&minesLost(s,target.side)<3)return false;if(target&&target.type==='mine'&&p.type!=='engineer'&&p.type!=='bomb')return false;moves.push({id:p.pos+'>'+to,from:p.pos,to,piece:p.type,target:target?.type||null});return !!target;};
    for(const p of s.pieces.filter(x=>x.alive&&x.revealed&&x.side===side&&x.type!=='flag'&&x.type!=='mine')){
      const [r,c]=parse(p.pos);
      for(let dr=-1;dr<=1;dr++)for(let dc=-1;dc<=1;dc++){
        if(!dr&&!dc)continue;
        const nr=r+dr,nc=c+dc,to=key(nr,nc);
        if(inside(nr,nc)&&roadEdge(p.pos,to))push(p,to);
      }
      const first=[];
      for(let dr=-1;dr<=1;dr++)for(let dc=-1;dc<=1;dc++){
        if(Math.abs(dr)+Math.abs(dc)!==1)continue;
        const nr=r+dr,nc=c+dc,to=key(nr,nc);
        if(inside(nr,nc)&&railEdge(p.pos,to))first.push({to,dr,dc});
      }
      if(p.type==='engineer'){
        const queue=first.map(x=>x.to),seen=new Set([p.pos]);
        while(queue.length){
          const pos=queue.shift();if(seen.has(pos))continue;seen.add(pos);
          const occupied=pieceAt(s,pos),captured=push(p,pos);
          if(occupied||captured)continue;
          const [rr,cc]=parse(pos);
          for(let dr=-1;dr<=1;dr++)for(let dc=-1;dc<=1;dc++){
            if(Math.abs(dr)+Math.abs(dc)!==1)continue;
            const nr=rr+dr,nc=cc+dc,to=key(nr,nc);
            if(inside(nr,nc)&&railEdge(pos,to)&&!seen.has(to))queue.push(to);
          }
        }
      }else{
        for(const {to,dr,dc} of first){
          let pos=to;
          while(true){
            const occupied=pieceAt(s,pos),captured=push(p,pos);
            if(occupied||captured)break;
            const [rr,cc]=parse(pos),nr=rr+dr,nc=cc+dc,next=key(nr,nc);
            if(!inside(nr,nc)||!railEdge(pos,next))break;
            pos=next;
          }
        }
      }
    }
    const seen=new Set();return moves.filter(m=>{if(seen.has(m.id))return false;seen.add(m.id);return true;});
  }
  function remove(s,p,record){if(!p)return;const pos=p.pos;if(record)record.removed.push({side:p.side,type:p.type,pos});if(pos&&s.board[pos]===p.id)delete s.board[pos];p.alive=false;p.pos=null;if(p.type==='commander'){const f=s.pieces.find(x=>x.side===p.side&&x.type==='flag'&&x.alive);if(f)f.revealed=true;}}
  function move(s,action){
    if(s.phase!=='battle'||s.ended)throw Error('当前不能行棋');
    assertState(s);
    const attacker=pieceAt(s,action.from);
    if(!attacker||attacker.side!==s.turn)throw Error('棋子状态已变化');
    if(!legalMoves(s,s.turn).some(m=>m.from===action.from&&m.to===action.to))throw Error('不合法的行棋');
    const defender=pieceAt(s,action.to),record={side:attacker.side,from:action.from,to:action.to,piece:attacker.type,target:defender?.type||null,result:'移动',removed:[]};
    let winner=null;
    if(!defender){delete s.board[attacker.pos];attacker.pos=action.to;s.board[action.to]=attacker.id;}
    else{
      attacker.revealed=true;defender.revealed=true;
      if(defender.type==='flag'){
        remove(s,defender,record);delete s.board[attacker.pos];attacker.pos=action.to;s.board[action.to]=attacker.id;winner=attacker.side;record.result='夺旗获胜';
      }else if(attacker.type==='bomb'||defender.type==='bomb'){
        remove(s,attacker,record);remove(s,defender,record);record.result='炸弹同归于尽';
      }else if(defender.type==='mine'){
        if(attacker.type==='engineer'){remove(s,defender,record);delete s.board[attacker.pos];attacker.pos=action.to;s.board[action.to]=attacker.id;record.result='工兵排雷成功';}
        else{throw Error('不合法的行棋');}
      }else if(attacker.rank>defender.rank){remove(s,defender,record);delete s.board[attacker.pos];attacker.pos=action.to;s.board[action.to]=attacker.id;record.result='进攻方胜';}
      else if(attacker.rank<defender.rank){remove(s,attacker,record);record.result='防守方胜';}
      else{remove(s,attacker,record);remove(s,defender,record);record.result='同级同归于尽';}
    }
    s.history.push(record);s.winner=winner;s.ended=!!winner;s.turn=attacker.side==='red'?'blue':'red';assertState(s);return record;
  }
  function reveal(s,pos,player){
    if(s.phase!=='flip'||s.ended||s.turn!==player)throw Error('当前不能翻棋');
    const p=pieceAt(s,pos);if(!p||p.revealed)throw Error('请选择未翻开的棋子');
    p.revealed=true;s.flipCount++;
    const last=s.flipLast[player];
    s.flipStreak[player]=last===p.side?s.flipStreak[player]+1:1;s.flipLast[player]=p.side;
    const record={player,side:p.side,type:p.type,pos,streak:s.flipStreak[player]};
    if(s.flipStreak[player]>=2){
      s.humanSide=player==='human'?p.side:(p.side==='red'?'blue':'red');
      s.aiSide=s.humanSide==='red'?'blue':'red';s.phase='battle';
      s.turn=s.humanSide;
    }else s.turn=player==='human'?'ai':'human';
    assertState(s);return record;
  }
  function revealBattle(s,pos,side){
    if(s.phase!=='battle'||s.ended||s.turn!==side)throw Error('当前不能翻棋');
    const p=pieceAt(s,pos);if(!p||p.revealed)throw Error('请选择未翻开的棋子');
    p.revealed=true;s.turn=side==='red'?'blue':'red';assertState(s);
    return {side:p.side,type:p.type,pos};
  }
  function aiMoves(s,side){
    return legalMoves(s,side).map(m=>{
      const target=pieceAt(s,m.to);
      return {id:m.id,from:m.from,to:m.to,piece:m.piece,target:target?(target.revealed?target.type:'unknown'):null};
    });
  }
  function publicState(s,viewerSide){
    const remaining={red:{},blue:{}};
    for(const side of ['red','blue'])for(const [type,meta] of Object.entries(TYPES))remaining[side][type]=meta.count;
    const knownDead=[];
    for(const p of s.pieces){
      if(!p.revealed)continue;
      remaining[p.side][p.type]--;
      if(!p.alive)knownDead.push({side:p.side,type:p.type});
    }
    const board={};
    for(const pos of nodes){
      const p=pieceAt(s,pos);
      board[pos]=!p?null:!p.revealed?{kind:'hidden'}:{kind:'known',side:p.side,type:p.type};
    }
    const hidden=nodes.filter(pos=>board[pos]?.kind==='hidden');
    return {viewerSide,turn:s.turn,phase:s.phase,board,hidden,remaining,knownDead,
      minesLost:{red:minesLost(s,'red'),blue:minesLost(s,'blue')},ended:!!s.ended,winner:s.winner||null};
  }
  function boardView(s,viewerSide){
    return Array.from({length:12},(_,r)=>Array.from({length:5},(_,c)=>{
      const p=pieceAt(s,key(r,c));if(!p)return null;
      if(p.revealed)return {side:p.side,type:p.type,name:TYPES[p.type].name};
      return {side:'unknown',type:'unknown',name:'未知棋子'};
    }));
  }
  function name(type){return TYPES[type]?.name||'未知';}
  window.JunqiRules={TYPES,key,parse,stations,nodes,camps,isCamp,isHQ,railEdge,roadEdge,createGame,pieceAt,legalMoves,aiMoves,move,reveal,revealBattle,boardView,publicState,name,assertState};
})();