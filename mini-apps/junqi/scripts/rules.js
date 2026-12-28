(() => {
  const TYPES = {
    commander: { name: '司令', rank: 9, count: 1 },
    general: { name: '军长', rank: 8, count: 1 },
    division: { name: '师长', rank: 7, count: 2 },
    brigade: { name: '旅长', rank: 6, count: 2 },
    regiment: { name: '团长', rank: 5, count: 2 },
    battalion: { name: '营长', rank: 4, count: 2 },
    company: { name: '连长', rank: 3, count: 3 },
    platoon: { name: '排长', rank: 2, count: 3 },
    engineer: { name: '工兵', rank: 1, count: 3 },
    mine: { name: '地雷', rank: 0, count: 3 },
    bomb: { name: '炸弹', rank: 0, count: 2 },
    flag: { name: '军旗', rank: -1, count: 1 }
  };
  const key = (r, c) => r + ',' + c;
  const parse = value => value.split(',').map(Number);
  const inBounds = (r, c) => r >= 0 && r < 12 && c >= 0 && c < 5;
  const campLocal = [[2,1],[2,3],[3,2],[4,1],[4,3]];
  const camps = new Set([...campLocal.map(p => key(p[0],p[1])), ...campLocal.map(p => key(p[0]+6,p[1]))]);
  const hqs = { ai: [key(0,1),key(0,3)], human: [key(11,1),key(11,3)] };
  const isCamp = (r,c) => camps.has(key(r,c));
  const isHQ = (r,c) => hqs.ai.includes(key(r,c)) || hqs.human.includes(key(r,c));
  const sideRows = side => side === 'ai' ? [0,1,2,3,4,5] : [6,7,8,9,10,11];
  const railHorizontalRows = new Set([1,4,7,10]);

  function isRailEdge(a, b) {
    const [ar,ac] = parse(a), [br,bc] = parse(b);
    if (ar === br && Math.abs(ac-bc) === 1 && railHorizontalRows.has(ar)) return true;
    if (ac === bc && Math.abs(ar-br) === 1 && (ac === 0 || ac === 4 || (ac === 2 && ar >= 4 && ar <= 7))) return true;
    return false;
  }
  function roadNeighbors(pos) {
    const [r,c] = parse(pos), out = [];
    [[r-1,c],[r+1,c],[r,c-1],[r,c+1]].forEach(([nr,nc]) => {
      if (!inBounds(nr,nc)) return;
      if ((r === 5 && nr === 6 || r === 6 && nr === 5) && (c === 1 || c === 3)) return;
      out.push(key(nr,nc));
    });
    if (isCamp(r,c)) {
      for (let dr=-1; dr<=1; dr++) for (let dc=-1; dc<=1; dc++) {
        if (!dr && !dc) continue;
        const nr=r+dr,nc=c+dc;
        if (inBounds(nr,nc) && !out.includes(key(nr,nc))) out.push(key(nr,nc));
      }
    } else {
      for (const camp of camps) {
        const [cr,cc] = parse(camp);
        if (Math.abs(cr-r) <= 1 && Math.abs(cc-c) <= 1 && !(cr===r && cc===c) && !out.includes(camp)) out.push(camp);
      }
    }
    return out;
  }
  function shuffle(items) {
    const a = items.slice();
    for (let i=a.length-1;i>0;i--) {
      const j=Math.floor(Math.random()*(i+1)); [a[i],a[j]]=[a[j],a[i]];
    }
    return a;
  }
  function makePieces(side) {
    const pieces=[];
    Object.entries(TYPES).forEach(([type,meta]) => {
      for(let i=0;i<meta.count;i++) pieces.push({id:side+'-'+type+'-'+i,side,type,rank:meta.rank,alive:true,revealed:false,pos:null});
    });
    return pieces;
  }
  function randomSetup(side) {
    const rows=sideRows(side);
    const all=[];
    rows.forEach(r => { for(let c=0;c<5;c++) if(!isCamp(r,c)) all.push(key(r,c)); });
    const pieces=makePieces(side);
    const free=new Set(all);
    const place=(piece,positions) => {
      const available=shuffle(positions.filter(p=>free.has(p)));
      const chosen=available[0];
      if(!chosen) throw new Error('随机布阵失败');
      piece.pos=chosen; free.delete(chosen);
    };
    const flag=pieces.find(p=>p.type==='flag');
    place(flag,hqs[side]);
    const mineRows=side==='ai' ? [4,5] : [10,11];
    const minePositions=all.filter(p=>mineRows.includes(parse(p)[0]));
    shuffle(pieces.filter(p=>p.type==='mine')).forEach(p=>place(p,minePositions));
    const firstRow=side==='ai' ? 0 : 11;
    const bombPositions=all.filter(p=>parse(p)[0]!==firstRow);
    shuffle(pieces.filter(p=>p.type==='bomb')).forEach(p=>place(p,bombPositions));
    pieces.filter(p=>!p.pos).forEach(p=>place(p,all));
    return pieces;
  }
  function createGame() {
    const pieces=[...randomSetup('ai'),...randomSetup('human')];
    const board={};
    pieces.forEach(p=>board[p.pos]=p.id);
    return {pieces,board,turn:'human',selected:null,history:[],quietMoves:0,winner:null,ended:false};
  }
  function pieceAt(state,pos) {
    const id=state.board[pos];
    return id ? state.pieces.find(p=>p.id===id && p.alive) || null : null;
  }
  function canLand(state,side,pos) {
    const target=pieceAt(state,pos);
    if (!target) return true;
    if (target.side===side) return false;
    const [r,c]=parse(pos);
    if (isCamp(r,c)) return false;
    return true;
  }
  function legalMoves(state,side) {
    const result=[];
    const add=(piece,to) => {
      if (to===piece.pos || !canLand(state,side,to)) return false;
      const target=pieceAt(state,to);
      result.push({id:String(result.length+1),from:piece.pos,to,piece:piece.type,target:target?target.type:null,attack:!!target});
      return !!target;
    };
    state.pieces.filter(p=>p.alive && p.side===side && p.type!=='flag' && p.type!=='mine').forEach(piece=>{
      const [r,c]=parse(piece.pos);
      if (isHQ(r,c)) return;
      roadNeighbors(piece.pos).forEach(to=>add(piece,to));
      const railFirst=[];
      for(let dr=-1;dr<=1;dr++) for(let dc=-1;dc<=1;dc++) {
        if(Math.abs(dr)+Math.abs(dc)!==1) continue;
        const nr=r+dr,nc=c+dc;
        if(inBounds(nr,nc) && isRailEdge(piece.pos,key(nr,nc))) railFirst.push({pos:key(nr,nc),dr,dc});
      }
      if(piece.type==='engineer') {
        const queue=railFirst.map(x=>x.pos), seen=new Set([piece.pos]);
        while(queue.length) {
          const pos=queue.shift();
          if(seen.has(pos)) continue;
          seen.add(pos);
          add(piece,pos);
          if(pieceAt(state,pos)) continue;
          for(let dr=-1;dr<=1;dr++) for(let dc=-1;dc<=1;dc++) {
            if(Math.abs(dr)+Math.abs(dc)!==1) continue;
            const [pr,pc]=parse(pos), next=key(pr+dr,pc+dc);
            if(inBounds(pr+dr,pc+dc) && isRailEdge(pos,next) && !seen.has(next) && !pieceAt(state,next)) queue.push(next);
          }
        }
      } else {
        railFirst.forEach(({pos,dr,dc})=>{
          let current=pos;
          while(true) {
            add(piece,current);
            if(pieceAt(state,current)) break;
            const [cr,cc]=parse(current), next=key(cr+dr,cc+dc);
            if(!inBounds(cr+dr,cc+dc) || !isRailEdge(current,next)) break;
            current=next;
          }
        });
      }
    });
    return result;
  }
  function removePiece(state,piece) {
    if (!piece) return;
    piece.alive=false;
    delete state.board[piece.pos];
    piece.pos=null;
    if(piece.type==='commander') {
      const flag=state.pieces.find(p=>p.side===piece.side&&p.type==='flag'&&p.alive);
      if(flag) flag.revealed=true;
    }
  }
  function move(state,move) {
    const attacker=pieceAt(state,move.from);
    if(!attacker || attacker.side!==state.turn || attacker.pos!==move.from) throw new Error('棋子状态已变化');
    if(!legalMoves(state,state.turn).some(m=>m.from===move.from&&m.to===move.to)) throw new Error('不合法的行棋');
    const defender=pieceAt(state,move.to);
    if(defender && defender.side===attacker.side) throw new Error('不能移动到己方棋子位置');
    const [tr,tc]=parse(move.to);
    if(defender && isCamp(tr,tc)) throw new Error('行营中的棋子不能被攻击');
    const record={side:attacker.side,from:move.from,to:move.to,piece:attacker.type,target:defender?defender.type:null,battle:!!defender,result:'移动'};
    let winner=null;
    if(!defender) {
      delete state.board[attacker.pos];
      attacker.pos=move.to;
      state.board[move.to]=attacker.id;
      state.quietMoves++;
    } else {
      attacker.revealed=true; defender.revealed=true;
      state.quietMoves=0;
      if(defender.type==='flag') {
        removePiece(state,defender);
        delete state.board[attacker.pos];
        attacker.pos=move.to; state.board[move.to]=attacker.id;
        winner=attacker.side;
        record.result='夺旗获胜';
      } else if(attacker.type==='bomb' || defender.type==='bomb') {
        removePiece(state,attacker); removePiece(state,defender);
        record.result='炸弹同归于尽';
      } else if(defender.type==='mine') {
        if(attacker.type==='engineer') {
          removePiece(state,defender);
          delete state.board[attacker.pos];
          attacker.pos=move.to; state.board[move.to]=attacker.id;
          record.result='工兵排雷成功';
        } else {
          removePiece(state,attacker);
          record.result='触雷阵亡';
        }
      } else if(attacker.rank>defender.rank) {
        removePiece(state,defender);
        delete state.board[attacker.pos];
        attacker.pos=move.to; state.board[move.to]=attacker.id;
        record.result='进攻方胜';
      } else if(attacker.rank<defender.rank) {
        removePiece(state,attacker);
        record.result='防守方胜';
      } else {
        removePiece(state,attacker); removePiece(state,defender);
        record.result='同级同归于尽';
      }
    }
    state.history.push(record);
    state.winner=winner;
    state.ended=!!winner;
    state.turn=attacker.side==='ai'?'human':'ai';
    return record;
  }
  function boardForViewer(state,viewer) {
    return Array.from({length:12},(_,r)=>Array.from({length:5},(_,c)=>{
      const p=pieceAt(state,key(r,c));
      if(!p) return null;
      if(p.side===viewer || p.revealed) return {side:p.side,type:p.type,name:TYPES[p.type].name};
      return {side:p.side,unknown:true};
    }));
  }
  function llmView(state) {
    return {
      board:Array.from({length:12},(_,r)=>Array.from({length:5},(_,c)=>{
        const p=pieceAt(state,key(r,c));
        if(!p) return null;
        if(p.side==='ai') return {side:'己方',type:p.type,name:TYPES[p.type].name};
        if(p.revealed) return {side:'对方',type:p.type,name:TYPES[p.type].name};
        return {side:'对方',type:'unknown',name:'未知棋子'};
      })),
      ownPieces:state.pieces.filter(p=>p.side==='ai'&&p.alive).map(p=>({type:p.type,name:TYPES[p.type].name,position:p.pos})),
      revealedEnemy:state.pieces.filter(p=>p.side==='human'&&p.revealed).map(p=>({type:p.type,name:TYPES[p.type].name,position:p.pos,alive:p.alive})),
      recentHistory:state.history.slice(-24).map(h=>({
        side:h.side==='ai'?'己方':'对方',from:h.from,to:h.to,
        attacker:h.side==='human'&&!h.battle?'未知棋子':TYPES[h.piece].name,
        defender:h.target?TYPES[h.target].name:null,result:h.result
      }))
    };
  }
  function pieceName(type) { return TYPES[type] ? TYPES[type].name : '未知'; }
  window.JunqiRules={TYPES,key,parse,isCamp,isHQ,createGame,pieceAt,legalMoves,move,boardForViewer,llmView,pieceName};
})();