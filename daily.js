/* daily.js - the DAILY boards of Sudoku (/sd/) and Minesweeper (/ms/).
 *
 * The boards are rebuilt here from the date, so sudoku() and mines() must stay
 * exact copies of the cartridges' generators (Sudoku/src/main.c,
 * Minesweeper/src/main.c). A board is only shown once its date has ended in
 * every time zone. */
(function(root){
  "use strict";

  const DAYS = 5;

  // ---- dates: the cart stores the console clock as YYMMDD, year 2000+yy
  function parts(d){ return [Math.floor(d/10000), Math.floor(d/100)%100, d%100]; }
  function dayNumber(d){ const [y,m,day] = parts(d); return Math.round((Date.UTC(2000+y, m-1, day) - Date.UTC(2000,0,1)) / 86400000); }
  function validDate(d){ const [y,m,day] = parts(d); const t = new Date(Date.UTC(2000+y, m-1, day)); return t.getUTCFullYear()===2000+y && t.getUTCMonth()===m-1 && t.getUTCDate()===day; }
  function offset(n){ const t = new Date(); t.setHours(12,0,0,0); t.setDate(t.getDate()+n); return (t.getFullYear()%100)*10000 + (t.getMonth()+1)*100 + t.getDate(); }
  // UTC-12 is the last zone to roll over
  function dayOver(d){ const t = new Date(Date.now() - 12*3600*1000); return d < (t.getUTCFullYear()%100)*10000 + (t.getUTCMonth()+1)*100 + t.getUTCDate(); }
  function fmtDay(d){ const [y,m,day] = parts(d); return new Date(2000+y, m-1, day).toLocaleDateString(undefined,{weekday:'short', month:'short', day:'numeric'}); }
  // only the days still on the board are accepted
  function onBoard(d){ return d >= offset(-(DAYS-1)) && d <= offset(1); }
  function seedFor(d){ return (dayNumber(d) * 40502 + 1) & 0xFFFF; }

  // ---- SUDOKU: MEDIUM, 38 givens. Returns 81 digits, 0 = blank.
  function sudoku(seed){
    let state = seed | 1;
    const rand = (max)=>{ state = (state*25173 + 13849) & 0xFFFF; return max ? state % (max+1) : 0; };
    const shuffle = (a)=>{ for(let i=a.length;i>1;i--){ const j = rand(i-1), t = a[i-1]; a[i-1] = a[j]; a[j] = t; } return a; };
    const range = (n)=>Array.from({length:n},(_,i)=>i);
    const digits = shuffle([1,2,3,4,5,6,7,8,9]);
    const maps = ()=>{
      const order = shuffle(range(3)), map = [];
      for(let b=0;b<3;b++) shuffle(range(3)).forEach(s=>map.push(order[b]*3+s));
      return map;
    };
    const rowMap = maps(), colMap = maps(), transpose = rand(1);
    const board = [];
    for(let r=0;r<9;r++) for(let c=0;c<9;c++){
      const rr = transpose ? rowMap[c] : rowMap[r], cc = transpose ? colMap[r] : colMap[c];
      board.push(digits[(rr*3 + Math.floor(rr/3) + cc) % 9]);
    }

    const rows = Array(9).fill(0), cols = Array(9).fill(0), boxes = Array(9).fill(0);
    const box = (i)=>Math.floor(i/27)*3 + Math.floor((i%9)/3);
    const toggle = (i,v)=>{ const bit = 1 << (v-1); rows[Math.floor(i/9)] ^= bit; cols[i%9] ^= bit; boxes[box(i)] ^= bit; };
    const used = (i)=>rows[Math.floor(i/9)] | cols[i%9] | boxes[box(i)];
    board.forEach((v,i)=>toggle(i,v));
    const free = (i)=>{ let n = 0; const m = used(i); for(let d=0;d<9;d++) if(!(m & (1<<d))) n++; return n; };

    let givens = 81;
    for(const i of shuffle(range(81))){
      if(givens <= 38) break;
      const v = board[i];
      if(!v) continue;
      board[i] = 0; toggle(i,v);
      const empty = range(81).filter(k=>!board[k]);
      const counts = empty.map(free);
      for(let a=0;a<empty.length;a++){        // the cart's selection sort, ties and all
        let best = a;
        for(let b=a+1;b<empty.length;b++) if(counts[b] < counts[best]) best = b;
        if(best !== a){
          [empty[a], empty[best]] = [empty[best], empty[a]];
          [counts[a], counts[best]] = [counts[best], counts[a]];
        }
      }
      let nodes = 0, found = 0, exceeded = false;
      (function solve(idx){
        if(found >= 2) return;
        if(idx === empty.length){ found++; return; }
        const k = empty[idx];
        for(let d=1;d<=9;d++){
          if(++nodes > 5000){ exceeded = true; return; }
          if(used(k) & (1 << (d-1))) continue;
          toggle(k,d); solve(idx+1); toggle(k,d);
          if(found >= 2 || exceeded) return;
        }
      })(0);
      if(!exceeded && found === 1) givens--;
      else { board[i] = v; toggle(i,v); }
    }
    return board;
  }

  // ---- MINESWEEPER: 10x9, 13 mines, start (row 4, col 5), no guessing
  const COLS = 10, ROWS = 9, CELLS = 90, MINES = 13, START = 4*10+5;
  const NEAR = Array.from({length:CELLS},(_,i)=>{
    const r = Math.floor(i/COLS), c = i%COLS, out = [];
    for(let dr=-1;dr<=1;dr++) for(let dc=-1;dc<=1;dc++){
      if((dr||dc) && r+dr>=0 && r+dr<ROWS && c+dc>=0 && c+dc<COLS) out.push((r+dr)*COLS + c+dc);
    }
    return out;
  });

  // -> {open, flags} after every deduction from the start
  function solve(mine){
    const adj = NEAR.map(n=>n.filter(k=>mine[k]).length);
    const open = new Set(), flag = new Set();
    const hidden = (k)=>!open.has(k) && !flag.has(k);
    function reveal(p){
      if(!hidden(p)) return;
      const stack = [p]; open.add(p);
      while(stack.length){
        const q = stack.pop();
        if(adj[q]) continue;
        NEAR[q].forEach(k=>{ if(hidden(k)){ open.add(k); stack.push(k); } });
      }
    }
    const mark = (k, isMine)=>{ if(!hidden(k)) return; if(isMine) flag.add(k); else reveal(k); };
    const info = (p)=>({ hid: NEAR[p].filter(hidden), need: adj[p] - NEAR[p].filter(k=>flag.has(k)).length });
    reveal(START);
    let moved = true;
    while(moved){
      moved = false;
      for(let a=0;a<CELLS;a++){
        if(!open.has(a)) continue;
        const first = info(a);
        if(!first.hid.length) continue;
        if(first.need === 0 || first.need === first.hid.length){
          first.hid.forEach(k=>mark(k, first.need)); moved = true; continue;
        }
        for(let b=0;b<CELLS;b++){
          if(b === a || !open.has(b) || Math.abs(Math.floor(b/COLS)-Math.floor(a/COLS)) > 2 || Math.abs(b%COLS - a%COLS) > 2) continue;
          const A = info(a), B = info(b);
          if(!A.hid.length || !A.hid.every(k=>B.hid.includes(k))) continue;
          const extra = B.hid.filter(k=>!A.hid.includes(k)), diff = B.need - A.need;
          if(extra.length && (diff === 0 || diff === extra.length)){ extra.forEach(k=>mark(k, diff)); moved = true; }
        }
      }
      if(!moved){
        const rest = CELLS - open.size - flag.size, left = MINES - flag.size;
        if(rest && (left === 0 || left === rest)){ for(let k=0;k<CELLS;k++) mark(k, left); moved = true; }
      }
    }
    return {open, adj};
  }

  // -> {mine: [90 bools], adj: [90 counts], opened: Set of the cells shown at the start}
  function mines(seed){
    let x = seed, mine;
    const rand = ()=>{ x ^= (x << 7) & 0xFFFF; x ^= x >> 9; x ^= (x << 8) & 0xFFFF; return x; };
    for(let t=0;t<200;t++){
      const order = Array.from({length:CELLS},(_,i)=>i);
      for(let i=CELLS;i>1;i--){ const j = ((rand() >> 8) * i) >> 8, v = order[i-1]; order[i-1] = order[j]; order[j] = v; }
      mine = Array(CELLS).fill(false);
      let placed = 0;
      for(const k of order){
        if(placed >= MINES) break;
        if(Math.abs(Math.floor(k/COLS) - 4) <= 1 && Math.abs(k%COLS - 5) <= 1) continue;
        mine[k] = true; placed++;
      }
      if(solve(mine).open.size === CELLS - MINES) break;
    }
    const adj = solve(mine).adj, opened = new Set([START]), stack = [START];
    while(stack.length){
      const q = stack.pop();
      if(adj[q]) continue;
      NEAR[q].forEach(k=>{ if(!opened.has(k)){ opened.add(k); stack.push(k); } });
    }
    return {mine, adj, opened};
  }

  // ---- pictures
  function svg(w, h, body, label){ return '<svg class="daily-grid" viewBox="0 0 '+w+' '+h+'" role="img" aria-label="'+label+'">'+body+'</svg>'; }
  function txt(x, y, size, fill, s){ return '<text x="'+x+'" y="'+y+'" font-size="'+size+'" font-weight="700" font-family="monospace" text-anchor="middle" dominant-baseline="central" fill="'+fill+'">'+s+'</text>'; }
  function sudokuSvg(d){
    const b = sudoku(seedFor(d));
    let out = '<rect width="90" height="90" fill="#eeeecc"/>';
    b.forEach((v,i)=>{ if(v) out += txt((i%9)*10+5, Math.floor(i/9)*10+5.5, 7.5, '#22225a', v); });
    for(let k=0;k<=9;k++){
      const w = k%3 ? .35 : 1.1, c = k%3 ? '#998866' : '#222222';
      out += '<path d="M'+(k*10)+' 0V90M0 '+(k*10)+'H90" stroke="'+c+'" stroke-width="'+w+'"/>';
    }
    return svg(90, 90, out, 'Sudoku puzzle for '+fmtDay(d));
  }
  const NUM = ['', '#2244ee', '#118822', '#dd2222', '#111177', '#882233', '#118888', '#111111', '#222233'];
  function minesSvg(d){
    const b = mines(seedFor(d));
    let out = '';
    for(let i=0;i<CELLS;i++){
      const x = (i%COLS)*10, y = Math.floor(i/COLS)*10, start = b.opened.has(i);
      out += '<rect x="'+x+'" y="'+y+'" width="10" height="10" fill="'+(start ? '#f4f4ff' : '#ddddee')+'" stroke="#8888aa" stroke-width=".5"/>';
      if(b.mine[i]) out += '<circle cx="'+(x+5)+'" cy="'+(y+5)+'" r="3" fill="#222222"/>';
      else if(b.adj[i]) out += txt(x+5, y+5.5, 7.5, NUM[b.adj[i]], b.adj[i]);
    }
    return svg(COLS*10, ROWS*10, out, 'Minesweeper board for '+fmtDay(d));
  }

  // ---- the last five days, newest first: board picture and top five
  const CSS = '.daily-day{display:flex;gap:16px;padding:14px 0;align-items:flex-start}.daily-day~.daily-day{border-top:1px solid var(--border)}'+
    '.daily-art{flex:none;width:150px}.daily-grid{width:150px;height:auto;display:block;border-radius:6px}'+
    '.daily-hidden{width:150px;height:135px;display:flex;align-items:center;justify-content:center;text-align:center;color:var(--dim);font-size:11px;border:1px dashed var(--border);border-radius:8px}'+
    '.daily-body{flex:1;min-width:0}.daily-head{display:flex;align-items:center;gap:10px;font-size:14px;margin-bottom:6px}'+
    '.daily-today{font-family:"Press Start 2P",monospace;font-size:8px;color:var(--accent-ink);background:var(--good);padding:3px 5px;border-radius:4px}'+
    '@media (max-width:560px){.daily-day{flex-direction:column}.daily-body{width:100%}}';

  /* opts: {db, game, difficulty, el, art(date) -> svg, row(data, rank) -> html, after(el), error(e)}
   * returns a function that stops listening */
  function board(opts){
    if(!document.getElementById('daily-css')){
      const s = document.createElement('style'); s.id = 'daily-css'; s.textContent = CSS; document.head.appendChild(s);
    }
    const dates = []; for(let i=0;i<DAYS;i++) dates.push(offset(-i));
    const docs = {}, art = {};
    function render(){
      opts.el.innerHTML = dates.map((date,n)=>{
        const rows = (docs[date]||[]).slice().sort((a,b)=> a.time-b.time || (a.submittedAt||0)-(b.submittedAt||0));
        if(dayOver(date) && !art[date]) art[date] = opts.art(date);
        return '<div class="daily-day"><div class="daily-art">'+(art[date] || '<div class="daily-hidden">Board revealed when the<br>day ends everywhere</div>')+'</div>'+
          '<div class="daily-body"><div class="daily-head"><b>'+fmtDay(date)+'</b>'+(n===0?'<span class="daily-today">TODAY</span>':'')+'</div>'+
          (rows.length ? rows.slice(0,5).map((r,i)=>opts.row(r,i+1)).join('') : '<div class="empty-state" style="padding:10px 0;text-align:left">No scores yet.</div>')+
          (rows.length>5 ? '<div class="row-meta" style="margin-top:6px">+ '+(rows.length-5)+' more</div>' : '')+
          '</div></div>';
      }).join('');
      if(opts.after) opts.after(opts.el);
    }
    render();
    const stops = dates.map(date=>opts.db.collection('scores')
      .where('game','==',opts.game).where('approved','==',true).where('difficulty','==',opts.difficulty).where('date','==',date)
      .onSnapshot(snap=>{ docs[date] = snap.docs.map(d=>d.data()); render(); }, opts.error));
    return ()=>stops.forEach(f=>f());
  }

  root.NGPC_DAILY = {DAYS, dayNumber, validDate, offset, dayOver, fmtDay, onBoard, seedFor, sudoku, mines, sudokuSvg, minesSvg, board};
})(typeof window !== 'undefined' ? window : globalThis);
