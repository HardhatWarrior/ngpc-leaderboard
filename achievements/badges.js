/* Shared badge definitions: one provider per game, used by /achievements/ (a player's badges) and
   /admin/badges/ (every game, every player). load(ctx) -> {note, earned, list, html} or null. */
(function(){
"use strict";
  // 0% pale blue-grey, 1-99% violet (gold's complement), 100% gold
  function pctColor(v){ v = Number(v) || 0; return v <= 0 ? 'var(--dim,#93a0c9)' : v < 100 ? '#c58af0' : 'var(--gold,#e8c547)'; }
const A = window.NGPC_AUTH;
const esc = (s)=>String(s).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function loadScript(src){
    return new Promise((ok, no)=>{
      const s = document.createElement('script');
      s.src = src; s.onload = ok; s.onerror = ()=>no(new Error('could not load '+src));
      document.head.appendChild(s);
    });
  }
  function fmtDate(ts){ return new Date(ts).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'}); }
  function badgeGrid(list){
    let out = '', grp = null;
    list.forEach(b=>{
      if(b.grp !== grp){ out += (grp !== null ? '</div>' : '') + (b.grp ? '<div class="grp">'+esc(b.grp)+'</div>' : '') + '<div class="grid">'; grp = b.grp; }
      out += '<div class="badge'+(b.on?' on':'')+(b.big?' big':'')+'"><b>'+esc(b.name)+'</b>'+(b.sub?'<small>'+esc(b.sub)+'</small>':'')+'</div>';
    });
    return out + (grp !== null ? '</div>' : '');
  }

  // Completion head (% + "n of m badges" + bar), the same markup Nocturne's tab uses.
  function pctHead(got, total){
    const pct = total ? Math.round(got*100/total) : 0;
    return { pct: pct, html: '<div class="g-head"><div class="g-pct px tnum" style="color:'+pctColor(pct)+'">'+pct+'%</div><div class="g-sum"><div class="tnum">'+got+' of '+total+' badges</div>'+
      '<div class="bar"><i style="width:'+pct+'%;background:'+pctColor(pct)+'"></i></div></div></div>' };
  }
  // ---- Games that offer badges. Adding one = one more entry here: load(ctx) returns null when the game
  // has nothing to show for this player at all (the tab is left out), else {note, earned, html}. ctx is
  // {uid, username, self, viewer, scores: this player's approved score docs}. ----
  const PROVIDERS = [
    {
      key:'gn', name:'Guardians of the Nocturne',
      // From the player's TALE CODE: their private saved one when it is their own page, else the code on their
      // public COMPLETION BOARD entry (scores/GN_<uid>, which the player puts there by submitting a tale).
      // Badges are sticky: the board entry's `earned` union (fromEntry) is applied whenever an entry exists, so a
      // NEW GAME+ code never unlights a badge earned on an earlier journey.
      async load(ctx){
        await loadScript('/gn/achievements.js');
        const G = window.NGPC_ACH_GN;
        let res = null, from = '';
        const entries = ctx.scores.filter(d=>d.game === 'GN').sort((a,b)=>(b.submittedAt||0)-(a.submittedAt||0));
        const entry = entries.length ? entries[0] : null;
        if(ctx.self){
          try{
            const d = await A.db.collection('taleCodes').doc(ctx.uid).get();
            if(d.exists && d.data().code){
              const code = d.data().code;
              res = entry ? G.fromEntry({ code: code, earned: entry.earned, pct: entry.pct, complete: entry.complete }) : G.fromCode(code);
              from = 'your saved TALE CODE' + (entry && Array.isArray(entry.earned) ? ' and the badges your COMPLETION BOARD entry keeps' : '');
            }
          }catch(e){ /* fall back to the board entry */ }
        }
        if(!res && entry){ res = G.fromEntry(entry); from = 'the COMPLETION BOARD entry'; }
        const link = '<a href="/gn/">Guardians of the Nocturne page</a>';
        // Like every other game: no tale shared (no board entry) means no tab.
        if(!res) return null;
        const journey = res.complete ? 'NEW GAME+ '+res.journey+', COMPLETE (FREE PLAY)' : (res.journey ? 'NEW GAME+ '+res.journey : 'the first tale');
        return { note: res.pct+'%', earned: res.badges > 0, list: res.list,
          recent: (entry && entry.submittedAt) ? { name: res.pct+'% COMPLETE', at: entry.submittedAt } : null, html:
          '<h2 class="g-title">'+esc(G.name)+'</h2>'+
          '<div class="g-head"><div class="g-pct px tnum" style="color:'+pctColor(res.pct)+'">'+res.pct+'%</div><div class="g-sum"><div class="tnum">'+res.badges+' of '+res.total+' badges'+(res.far && res.far.hid ? ' ('+res.far.hid+' remain in places not reached yet)' : '')+'</div>'+
          '<div class="bar"><i style="width:'+res.pct+'%;background:'+pctColor(res.pct)+'"></i></div><div style="color:var(--dim)">Furthest journey: '+esc(journey)+'</div></div></div>'+
          badgeGrid(res.list)+
          '<p class="fine">Worked out from '+esc(from)+'. Completion % is the weighted share of the badges earned; 100% needs every badge, including those in places the tale has not reached yet (they stay unnamed until it does). '+
          (ctx.self ? 'Others see these badges once you submit your tale to the COMPLETION BOARD on the '+link+'.' : '')+'</p>' };
      }
    },
    {
      key:'bw', name:'Neo Bowling',
      // The 300 Club (verified perfect games) and tournament titles: same rules as the player's profile page.
      async load(ctx){
        await loadScript('/bw/bw-shared.js?v=4');
        const S = window.BW_SHARED;
        let game = null;
        try{ const d = await A.db.collection('games').doc('bw').get(); game = d.exists ? d.data() : null; }catch(e){}
        if(!S || !game) return null;
        const mine = ctx.scores.filter(d=>d.game === 'BW');
        if(!mine.length) return null;   // no Neo Bowling submissions: no tab, like the other games
        // the same Career stats visibility switch the profile uses (Off / Testers / On)
        // While Career stats is Off or Testers, the tab still shows but says why it is empty (Manage Game > Bowling
        // features is where it is switched On).
        if(!S.featureVisible(game, 'careerStats', ctx.viewer, A)){
          return { note:'testing', earned:false, list:[], html:
            '<h2 class="g-title">Neo Bowling</h2><div class="empty">Neo Bowling badges (the 300 CLUB, 250 and 200 CLUBs, TURKEY and tournament CHAMPION) are being tested and are not public yet.</div>' };
        }
        const perfect = S.perfectGames(mine), now = Date.now();
        const c250 = S.clubGames(mine, 250), c200 = S.clubGames(mine, 200), turkeys = S.turkeyGames(mine);
        const times = (k, one, many) => k > 1 ? k + ' ' + many : '1 ' + one;
        let titles = [];
        const finals = S.events(game).filter(ev=>S.status(ev, now) === 'final');
        const played = finals.some(ev=>mine.some(d=>d.version === 3 && d.verified === true && d.submittedAt >= ev.startsAt && d.submittedAt < ev.endsAt));
        if(played && S.featureVisible(game, 'tournaments', ctx.viewer, A)){
          try{
            const snap = await A.db.collection('scores').where('game','==','BW').where('approved','==',true).get();
            titles = S.champions(game, snap.docs.map(d=>d.data()), now).filter(c=>c.entry.k === ctx.uid);
          }catch(e){ /* titles are decoration: leave them out */ }
        }
        const list = [
          { grp:'', name:'300 CLUB', sub: perfect.length ? (perfect.length > 1 ? perfect.length+' perfect games: ' : 'Perfect game: ') + perfect.map(d=>fmtDate(d.submittedAt)).join(', ') : 'a verified perfect game (12 strikes)', at: (perfect[0] ? perfect[0].submittedAt : 0), on: perfect.length > 0, big:true },
          { grp:'', name:'250 CLUB', sub: c250.length ? times(c250.length, 'game', 'games') + ' of 250+, first ' + fmtDate(c250[0].submittedAt) : 'a verified game of 250 or more', at: (c250[0] ? c250[0].submittedAt : 0), on: c250.length > 0 },
          { grp:'', name:'200 CLUB', sub: c200.length ? times(c200.length, 'game', 'games') + ' of 200+, first ' + fmtDate(c200[0].submittedAt) : 'a verified game of 200 or more', at: (c200[0] ? c200[0].submittedAt : 0), on: c200.length > 0 },
          { grp:'', name:'TURKEY', sub: turkeys.length ? times(turkeys.length, 'game', 'games') + ' with three strikes in a row, first ' + fmtDate(turkeys[0].submittedAt) : 'three strikes in a row in a verified game', at: (turkeys[0] ? turkeys[0].submittedAt : 0), on: turkeys.length > 0 },
          { grp:'', name:'CHAMPION', sub: titles.length ? 'Won ' + titles.map(c=>c.ev.name).join(', ') : 'win a Neo Bowling tournament', at: titles.length ? Math.max.apply(null, titles.map(c=>c.ev.endsAt || 0)) : 0, on: titles.length > 0, big:true },
        ];
        const got = list.filter(b=>b.on).length, head = pctHead(got, list.length);
        return { note: head.pct+'%', earned: got > 0, list: list, html:
          '<h2 class="g-title">Neo Bowling</h2>'+head.html+badgeGrid(list)+
          '<p class="fine">Perfect games, the 200 and 250 Clubs and turkeys are counted from verified scores; tournament titles from finished events.</p>' };
      }
    },
    {
      key:'tm', name:'Neo Turf Masters',
      // From the player's approved hole-by-hole cards (scores with game 'TM'). Rounds played with the Golf Set of
      // Legend never count (the board ranks them last too). Pars per course: the same table as tm/index.html.
      async load(ctx){
        const PARS = [[4,4,3,4,5,4,4,5,3, 4,5,4,4,3,4,5,3,4], [4,4,3,5,4,4,4,5,3, 4,5,3,4,4,3,4,5,4], [4,4,3,5,4,4,5,3,4, 5,3,4,4,3,4,4,5,4],
                      [4,4,3,5,4,4,5,3,4, 4,4,3,4,4,5,3,4,5], [4,4,4,3,5,4,5,3,4, 4,4,3,4,5,4,3,5,4]];
        const COURSES = ['Japan', 'U.S.A.', 'Germany', 'Australia', 'Scotland'];
        const all = ctx.scores.filter(d=>d.game === 'TM' && Array.isArray(d.holes) && d.holes.length === 18 && PARS[d.course]);
        if(!all.length) return null;
        const rounds = all.filter(d=>!d.legend).sort((a,b)=>(a.submittedAt||0)-(b.submittedAt||0));
        const first = (test)=>{ const d = rounds.find(test); return d ? d : null; };
        const diffs = (d)=>d.holes.map((s,i)=>s - PARS[d.course][i]);
        const par = (d)=>PARS[d.course].reduce((a,b)=>a+b,0);
        const under = (d)=>d.total < par(d);
        const when = (d)=>d ? ' (' + COURSES[d.course] + ', ' + fmtDate(d.submittedAt) + ')' : '';
        const ace = first(d=>d.holes.some(s=>s === 1));
        const alb = first(d=>diffs(d).some(x=>x <= -3));
        const eagle = first(d=>diffs(d).some(x=>x <= -2));
        const train = first(d=>{ const x = diffs(d); for(let i=0;i<16;i++) if(x[i]<0 && x[i+1]<0 && x[i+2]<0) return true; return false; });
        const clean = first(d=>diffs(d).every(x=>x <= 0));
        const up = first(under);
        const pro = first(d=>d.total <= par(d) - 10);
        const vh = first(d=>d.level === 3 && under(d));
        // date of the round that completed a set (all five courses, all six golfers): rounds are oldest first
        const doneAt = (rs, key, n)=>{ const seen = new Set(); for(const d of rs){ seen.add(key(d)); if(seen.size >= n) return d.submittedAt || 0; } return 0; };
        const validGolfer = (d)=>Number.isInteger(d.golfer) && d.golfer >= 0 && d.golfer <= 5;
        const played = new Set(rounds.map(d=>d.course)), slam = new Set(rounds.filter(under).map(d=>d.course));
        const cast = new Set(rounds.filter(d=>Number.isInteger(d.golfer) && d.golfer >= 0 && d.golfer <= 5).map(d=>d.golfer));   // TM2 cards only
        // TM3 cards only: the round's fairways hit, greens in regulation and putts
        const r3 = (test)=>first(d=>(d.formatVersion === '3' || d.formatVersion === '4') && Number.isInteger(d.putts) && test(d));   // TM3 / TM4 cards
        const fwHoles = (d)=>PARS[d.course].filter(p=>p > 3).length;
        const fwAll = r3(d=>d.fairways >= fwHoles(d));
        const pin = r3(d=>d.gir >= 15);
        const flaw = r3(d=>d.fairways >= fwHoles(d) && d.gir === 18);
        const hot = r3(d=>d.putts <= 27);
        const onep = r3(d=>d.putts <= 18);
        const scr = r3(d=>under(d) && d.gir < 9);
        const stars = new Set(rounds.filter(d=>under(d) && Number.isInteger(d.golfer) && d.golfer >= 0 && d.golfer <= 5).map(d=>d.golfer));
        const list = [
          { grp:'', name:'HOLE IN ONE', sub: ace ? 'Aced a hole'+when(ace) : 'ace any hole', at: (ace ? ace.submittedAt : 0), on: !!ace, big:true },
          { grp:'', name:'ALBATROSS', sub: alb ? '3 under on a hole'+when(alb) : '3 under par on a single hole', at: (alb ? alb.submittedAt : 0), on: !!alb },
          { grp:'', name:'EAGLE', sub: eagle ? '2 under on a hole'+when(eagle) : '2 under par on a single hole', at: (eagle ? eagle.submittedAt : 0), on: !!eagle },
          { grp:'', name:'BIRDIE TRAIN', sub: train ? '3 in a row'+when(train) : 'three birdies (or better) in a row', at: (train ? train.submittedAt : 0), on: !!train },
          { grp:'', name:'BOGEY-FREE', sub: clean ? 'No hole over par'+when(clean) : 'a round with no hole over par', at: (clean ? clean.submittedAt : 0), on: !!clean },
          { grp:'', name:'UNDER PAR', sub: up ? 'Finished under par'+when(up) : 'finish a round under par', at: (up ? up.submittedAt : 0), on: !!up },
          { grp:'', name:'TOUR PRO', sub: pro ? '10 or more under'+when(pro) : 'a round 10 or more under par', at: (pro ? pro.submittedAt : 0), on: !!pro },
          { grp:'', name:'VERY HARD', sub: vh ? 'Under par on Very Hard'+when(vh) : 'an under-par round on Very Hard', at: (vh ? vh.submittedAt : 0), on: !!vh },
          { grp:'', name:'GLOBETROTTER', sub: played.size === 5 ? 'Played all five courses' : 'play a round on all five courses (' + played.size + ' of 5)', at: doneAt(rounds, d=>d.course, 5), on: played.size === 5 },
          { grp:'', name:'FULL ROSTER', sub: cast.size === 6 ? 'Played a round with all six golfers' : 'play a round with all six golfers (' + cast.size + ' of 6)', at: doneAt(rounds.filter(validGolfer), d=>d.golfer, 6), on: cast.size === 6 },
          { grp:'', name:'FAIRWAY FINDER', sub: fwAll ? 'Hit every fairway'+when(fwAll) : 'hit every fairway in a round', at: (fwAll ? fwAll.submittedAt : 0), on: !!fwAll },
          { grp:'', name:'PIN SEEKER', sub: pin ? '15+ greens in regulation'+when(pin) : '15 or more greens in regulation in a round', at: (pin ? pin.submittedAt : 0), on: !!pin },
          { grp:'', name:'FLAWLESS', sub: flaw ? 'Every fairway and all 18 greens'+when(flaw) : 'every fairway and all 18 greens in regulation in a round', at: (flaw ? flaw.submittedAt : 0), on: !!flaw, big:true },
          { grp:'', name:'HOT PUTTER', sub: hot ? '27 putts or fewer'+when(hot) : 'a round of 27 putts or fewer', at: (hot ? hot.submittedAt : 0), on: !!hot },
          { grp:'', name:'ONE-PUTT ROUND', sub: onep ? '18 putts or fewer'+when(onep) : 'a round of 18 putts or fewer', at: (onep ? onep.submittedAt : 0), on: !!onep },
          { grp:'', name:'SCRAMBLER', sub: scr ? 'Under par with under 9 greens'+when(scr) : 'finish under par while hitting fewer than 9 greens', at: (scr ? scr.submittedAt : 0), on: !!scr },
          { grp:'', name:'ALL-STAR', sub: stars.size === 6 ? 'Under par with all six golfers' : 'an under-par round with each of the six golfers (' + stars.size + ' of 6)', at: doneAt(rounds.filter(d=>under(d) && validGolfer(d)), d=>d.golfer, 6), on: stars.size === 6, big:true },
          { grp:'', name:'GRAND SLAM', sub: slam.size === 5 ? 'Under par on all five courses' : 'under par on all five courses (' + slam.size + ' of 5)', at: doneAt(rounds.filter(under), d=>d.course, 5), on: slam.size === 5, big:true },
        ];
        const got = list.filter(b=>b.on).length, head = pctHead(got, list.length);
        return { note: head.pct+'%', earned: got > 0, list: list, html:
          '<h2 class="g-title">Neo Turf Masters</h2>'+head.html+badgeGrid(list)+
          '<p class="fine">Counted from approved hole-by-hole cards on the <a href="/tm/">Turf Masters leaderboard</a>. Rounds played with the Legend clubs do not count toward badges. Fairway, green and putt badges need cards from the TM3 patch (fairways, greens and putts on the card).</p>' };
      }
    }
  ];

  // ---- Score-board games: every badge is a test over the player's approved scores for one game. Each def is
  // {name, sub (how to earn it), test(d) -> true when that score earns it, big?}; the first earning score dates it.
  function boardProvider(key, name, game, defs, fine, extra){
    return { key:key, name:name, async load(ctx){
      const mine = ctx.scores.filter(d=>d.game === game).sort((a,b)=>(a.submittedAt||0)-(b.submittedAt||0));
      if(!mine.length) return null;
      const list = defs.map(b=>{
        const hit = mine.find(b.test);
        return { grp:b.grp||'', name:b.name, sub: hit ? (b.got ? b.got(hit) : 'Earned ' + fmtDate(hit.submittedAt)) : (b.prog ? b.sub+' \u00b7 '+b.prog(mine) : b.sub), at: hit ? hit.submittedAt : 0, on: !!hit, big: !!b.big };
      });
      const got = list.filter(b=>b.on).length, head = pctHead(got, list.length);
      return { note: head.pct+'%', earned: got > 0, list: list, html:
        '<h2 class="g-title">'+esc(name)+'</h2>'+head.html+badgeGrid(list)+'<p class="fine">'+fine+'</p>' };
    } };
  }
  const pts = (n, label)=>({ name:label, sub:'a score of '+n.toLocaleString()+' or more', test:d=>d.score >= n,
                             got:d=>'Scored '+d.score.toLocaleString()+', '+fmtDate(d.submittedAt) });
  const pp9 = (d)=>d.result === '1' && d.mode !== 'R', ppRun = (d)=>d.result === '1' && d.mode === 'R', ppAll9 = (d)=>pp9(d) && d.balls === 9;
  const ppGot = (d)=>Math.floor(d.time/600)+':'+String(Math.floor(d.time/10)%60).padStart(2,'0')+'.'+(d.time%10)+' in '+d.shots+(d.shots === 1 ? ' shot, ' : ' shots, ')+fmtDate(d.submittedAt);
  const mmss = (t)=>Math.floor(t/60)+':'+String(t%60).padStart(2,'0');
  PROVIDERS.push(
    // The 2048 board keeps only the score, not the tile: a tile of 2^n needs at least (n-1)*2^n points of merging.
    boardProvider('2k','2048','2K',[
      { name:'512 TILE',  sub:'a score of 4,096 or more',  test:d=>d.score >= 4096,  got:d=>'Scored '+d.score.toLocaleString()+', '+fmtDate(d.submittedAt) },
      { name:'1024 TILE', sub:'a score of 9,216 or more',  test:d=>d.score >= 9216,  got:d=>'Scored '+d.score.toLocaleString()+', '+fmtDate(d.submittedAt) },
      { name:'2048 TILE', sub:'a score of 20,480 or more', test:d=>d.score >= 20480, got:d=>'Scored '+d.score.toLocaleString()+', '+fmtDate(d.submittedAt), big:true },
    ], 'The board stores your score, not the tile, so these use the score that reaching each tile guarantees. Counted from approved scores on the <a href="/2k/">2048 leaderboard</a>.'),
    boardProvider('tt','Tetris','TT',[ pts(10000,'10K'), pts(50000,'50K'), pts(100000,'100K') ],
      'Counted from approved scores on the <a href="/tt/">Tetris leaderboard</a>.'),
    boardProvider('bk','Breakout','BK',[ pts(5000,'5K'), pts(15000,'15K') ],
      'Counted from approved scores on the <a href="/bk/">Breakout leaderboard</a>.'),
    boardProvider('ms','Minesweeper','MS',[
      { name:'EASY CLEARED',   sub:'clear an Easy board',   test:d=>d.difficulty === 0, got:d=>'Cleared in '+mmss(d.time)+', '+fmtDate(d.submittedAt) },
      { name:'NORMAL CLEARED', sub:'clear a Normal board',  test:d=>d.difficulty === 1, got:d=>'Cleared in '+mmss(d.time)+', '+fmtDate(d.submittedAt) },
    ], 'Counted from approved times on the <a href="/ms/">Minesweeper leaderboard</a>.'),
    boardProvider('sd','Sudoku','SD',[
      { grp:'Solved', name:'EASY',   sub:'solve an Easy puzzle',   test:d=>d.difficulty === 'E', got:d=>'Solved in '+mmss(d.time)+', '+fmtDate(d.submittedAt) },
      { grp:'Solved', name:'MEDIUM', sub:'solve a Medium puzzle',  test:d=>d.difficulty === 'M', got:d=>'Solved in '+mmss(d.time)+', '+fmtDate(d.submittedAt) },
      { grp:'Solved', name:'HARD',   sub:'solve a Hard puzzle',    test:d=>d.difficulty === 'H', got:d=>'Solved in '+mmss(d.time)+', '+fmtDate(d.submittedAt) },
      { grp:'Speed',  name:'EASY SPEED',   sub:'an Easy puzzle in under 3:00',   test:d=>d.difficulty === 'E' && d.time < 180, got:d=>'Easy in '+mmss(d.time)+', '+fmtDate(d.submittedAt) },
      { grp:'Speed',  name:'MEDIUM SPEED', sub:'a Medium puzzle in under 5:00',  test:d=>d.difficulty === 'M' && d.time < 300, got:d=>'Medium in '+mmss(d.time)+', '+fmtDate(d.submittedAt) },
      { grp:'Speed',  name:'HARD SPEED',   sub:'a Hard puzzle in under 6:00',    test:d=>d.difficulty === 'H' && d.time < 360, got:d=>'Hard in '+mmss(d.time)+', '+fmtDate(d.submittedAt) },
    ], 'Counted from approved times on the <a href="/sd/">Sudoku leaderboard</a>.'),
    // Sokoban keeps one progressive entry per player, so levelsSolved / stars only ever go up.
    boardProvider('sk','Sokoban','SK',[
      { name:'10 LEVELS', sub:'solve 10 levels', test:d=>d.levelsSolved >= 10 },
      { name:'20 LEVELS', sub:'solve 20 levels', test:d=>d.levelsSolved >= 20 },
      { name:'30 LEVELS', sub:'solve all 30 levels', test:d=>d.levelsSolved >= 30, big:true },
      { name:'PERFECT',   sub:'all 90 stars',    test:d=>d.stars >= 90, got:d=>'All 90 stars, '+fmtDate(d.submittedAt), big:true },
    ], 'Counted from your progress entry on the <a href="/sk/">Sokoban leaderboard</a>.'),
    boardProvider('yz','Neo Yahtzee','YZ',[
      pts(200,'200 CLUB'), pts(300,'300 CLUB'),
      { name:'YAHTZEE!', sub:'score a Yahtzee in a game', big:true,
        test:d=>Array.isArray(d.categoryScores) && d.categoryScores[11] === 50, got:d=>'Rolled a Yahtzee, '+fmtDate(d.submittedAt) },
    ], 'Counted from approved games on the <a href="/yz/">Neo Yahtzee leaderboard</a>.'),
    boardProvider('ca','Carcassonne','CA',[ pts(100,'100 POINTS'), pts(200,'200 POINTS'), pts(250,'250 POINTS') ],
      'Counted from approved scores on the <a href="/ca/">Carcassonne leaderboard</a>.'),
    boardProvider('sb','Shut the Box','SB',[
      { name:'SHUT THE BOX', sub:'shut the box in a round (a round total of 0)', big:true,
        test:d=>Array.isArray(d.rounds) && d.rounds.some(r=>r === 0), got:d=>'Shut the box, '+fmtDate(d.submittedAt) },
    ], 'Counted from approved series on the <a href="/sb/">Shut the Box leaderboard</a>.'),
    // Pocket Pool: `time` is tenths of a second with 10 s per foul already in it. mode 'R' = the 8-ball 1-15 run, no
    // mode = 9-ball, which can end early (the 9 off a combo), so the skill and speed badges there need all nine down.
    boardProvider('pp','Pocket Pool','PP',[
      { grp:'9-Ball', name:'RACKED UP',    sub:'finish a 9-ball run', test:pp9, got:ppGot },
      { grp:'9-Ball', name:'GOLDEN BREAK', sub:'win on the break, in a single shot', big:true, test:d=>pp9(d) && d.shots === 1, got:ppGot },
      { grp:'9-Ball', name:'SHORTCUT',     sub:'win in 2 or more shots with balls still on the table', test:d=>pp9(d) && d.shots >= 2 && d.balls < 9,
        got:d=>'Won with '+d.balls+(d.balls === 1 ? ' ball' : ' balls')+' down, '+fmtDate(d.submittedAt) },
      { grp:'9-Ball', name:'SPOTLESS',     sub:'pot all nine balls with no fouls', test:d=>ppAll9(d) && d.fouls === 0, got:ppGot },
      { grp:'9-Ball', name:'RUN OUT',      sub:'pot all nine in 9 shots or fewer with no fouls', big:true, test:d=>ppAll9(d) && d.fouls === 0 && d.shots <= 9, got:ppGot },
      { grp:'9-Ball', name:'SPEED POOL',   sub:'pot all nine in under 1:00', test:d=>ppAll9(d) && d.time < 600, got:ppGot },
      { grp:'9-Ball', name:'LIGHTNING',    sub:'pot all nine in under 0:40', test:d=>ppAll9(d) && d.time < 400, got:ppGot },
      { grp:'8-Ball 1-15 Run', name:'FULL FIFTEEN',    sub:'finish a 1-15 run', test:ppRun, got:ppGot },
      { grp:'8-Ball 1-15 Run', name:'CLEAN SWEEP',     sub:'finish a 1-15 run with no fouls', test:d=>ppRun(d) && d.fouls === 0, got:ppGot },
      { grp:'8-Ball 1-15 Run', name:'SHARPSHOOTER',    sub:'finish a 1-15 run in 15 shots or fewer', test:d=>ppRun(d) && d.shots <= 15, got:ppGot },
      { grp:'8-Ball 1-15 Run', name:'ONE-MINUTE RACK', sub:'finish a 1-15 run in under 1:00', big:true, test:d=>ppRun(d) && d.time < 600, got:ppGot },
      // earned by the run that completes the pair (scores are oldest first)
      { grp:'Both Games', name:'TWO-WAY PLAYER', sub:'finish a 9-ball run and a 1-15 run',
        test:(d,i,all)=>{ const s = all.slice(0, i+1); return s.some(pp9) && s.some(ppRun); }, got:d=>'Finished both games, '+fmtDate(d.submittedAt) },
    ], 'Counted from approved runs on the <a href="/pp/">Pocket Pool leaderboard</a>. Times include 10 seconds per foul.')
  );

  // Mini Golf (MG): every badge comes from the submitted cards (`strokes` = 18 digits). The cart shows two codes for
  // one round (scores only, scores + shots), so a round posted with both counts once: mgRounds() keeps the first.
  // Pars and hole numbers are the cart's (MiniGolf/src/game/mg_course.c), the same as MgReplay.data.
  const MG_PAR = { C:'222332323332234333', F:'333333333333333344' };
  const MG_PAR_SUM = { C:48, F:56 };
  const mgS = (d,h)=>Number(d.strokes[h-1]), mgPar = (d,h)=>Number(MG_PAR[d.course][h-1]);   // h = 1-18
  const MG_ALL = Array.from({length:18}, (_,i)=>i+1);
  function mgRounds(scores){
    const seen = new Set();
    return scores.filter(d=>d.game === 'MG' && MG_PAR[d.course] && /^[1-9]{18}$/.test(d.strokes || ''))
      .sort((a,b)=>(a.submittedAt||0)-(b.submittedAt||0))
      .filter(d=>{ const k = [d.initials, d.result, d.course, d.pins, d.strokes].join('|'); if(seen.has(k)) return false; seen.add(k); return true; });
  }
  const mgUpTo = (all, i)=>all.slice(0, i+1);
  const mgAcedHoles = (all)=>{ const s = new Set(); all.forEach(d=>MG_ALL.forEach(h=>{ if(mgS(d,h) === 1) s.add(d.course+h); })); return s.size; };
  const mgPinSets = (all)=>new Set(all.map(d=>d.course+d.pins)).size;
  const mgWins = (all)=>all.filter(d=>d.result === 'W').length;
  const mgParOn = (d, course, holes)=>d.course === course && holes.every(h=>mgS(d,h) <= mgPar(d,h));
  const mgVs = (d)=>{ const v = d.total - MG_PAR_SUM[d.course]; return v === 0 ? 'even par' : v > 0 ? v+' over' : -v+' under'; };
  const mgGot = (d)=>d.total+' strokes ('+mgVs(d)+'), '+fmtDate(d.submittedAt);
  const mgUnder = (course, n)=>(d)=>d.course === course && d.total <= MG_PAR_SUM[course] - n;
  const mgBoard = boardProvider('mg','Mini Golf','MG',[
    { grp:'Rounds', name:'FIRST TEE',     sub:'submit a round', test:()=>true },
    { grp:'Rounds', name:'REGULAR',       sub:'submit 10 rounds', test:(d,i)=>i >= 9, prog:a=>a.length+' / 10' },
    { grp:'Rounds', name:'CLUB MEMBER',   sub:'submit 50 rounds', big:true, test:(d,i)=>i >= 49, prog:a=>a.length+' / 50' },
    { grp:'Rounds', name:'DAY PASS',      sub:'play both courses', test:(d,i,a)=>new Set(mgUpTo(a,i).map(x=>x.course)).size === 2 },
    { grp:'Rounds', name:'PIN COLLECTOR', sub:'play pins A, B and C on both courses', test:(d,i,a)=>mgPinSets(mgUpTo(a,i)) === 6, prog:a=>mgPinSets(a)+' / 6' },
    { grp:'Scoring', name:'CLASSIC PAR',  sub:'CLASSIC in 48 strokes or fewer', test:mgUnder('C',0), got:mgGot },
    { grp:'Scoring', name:'FUN PARK PAR', sub:'FUN PARK in 56 strokes or fewer', test:mgUnder('F',0), got:mgGot },
    { grp:'Scoring', name:'CLASSIC PRO',  sub:'CLASSIC in 36 strokes or fewer (12 under)', big:true, test:mgUnder('C',12), got:mgGot },
    { grp:'Scoring', name:'FUN PARK PRO', sub:'FUN PARK in 48 strokes or fewer (8 under)', big:true, test:mgUnder('F',8), got:mgGot },
    { grp:'Scoring', name:'STEADY HANDS', sub:'a round with no hole over 4 strokes', test:d=>MG_ALL.every(h=>mgS(d,h) <= 4), got:mgGot },
    { grp:'Scoring', name:'NO BOGEYS',    sub:'a round with no hole over par', big:true, test:d=>mgParOn(d, d.course, MG_ALL), got:mgGot },
    { grp:'Holes in One', name:'ACE!',         sub:'a hole in one', test:d=>d.aces >= 1 },
    { grp:'Holes in One', name:'HAT TRICK',    sub:'3 holes in one in a round', test:d=>d.aces >= 3 },
    { grp:'Holes in One', name:'ON FIRE',      sub:'6 holes in one in a round', big:true, test:d=>d.aces >= 6 },
    { grp:'Holes in One', name:'BACK TO BACK', sub:'holes in one on two holes in a row', test:d=>d.strokes.indexOf('11') >= 0 },
    { grp:'Holes in One', name:'ACE CADDY',    sub:'ace 18 different holes', big:true, test:(d,i,a)=>mgAcedHoles(mgUpTo(a,i)) >= 18, prog:a=>mgAcedHoles(a)+' / 18' },
    { grp:'Signature Holes', name:'MILLER\u2019S TALE', sub:'par or better on all 4 windmill holes in one FUN PARK round', test:d=>mgParOn(d,'F',[3,6,11,16]) },
    { grp:'Signature Holes', name:'LOOP DE LOOP',  sub:'par or better on LOOP THE LOOP, CORKSCREW and LOOP AND DROP in one round', test:d=>mgParOn(d,'F',[4,8,13]) },
    { grp:'Signature Holes', name:'ISLAND HOPPER', sub:'par or better on THE ISLAND and ISLAND GREEN',
      test:(d,i,a)=>mgUpTo(a,i).some(x=>mgParOn(x,'C',[11])) && mgUpTo(a,i).some(x=>mgParOn(x,'F',[14])) },
    { grp:'Signature Holes', name:'LUCKY BOUNCE',  sub:'ace PLINKO or PINBALL', test:d=>mgS(d, d.course === 'C' ? 17 : 15) === 1 },
    { grp:'Signature Holes', name:'GRAND FINALE',  sub:'ace the 18th on either course', big:true, test:d=>mgS(d,18) === 1 },
    { grp:'2 Player', name:'HEAD TO HEAD',    sub:'submit a 2 player round', test:d=>d.result !== '1' },
    { grp:'2 Player', name:'CLUBHOUSE CHAMP', sub:'win 10 two player rounds', test:(d,i,a)=>mgWins(mgUpTo(a,i)) >= 10, prog:a=>mgWins(a)+' / 10' },
    { grp:'Just for Fun', name:'SNOWMAN',     sub:'take exactly 8 strokes on a hole', test:d=>d.strokes.indexOf('8') >= 0 },
  ], 'Counted from approved rounds on the <a href="/mg/">Mini Golf leaderboard</a>. A round posted with both of its codes counts once.');
  PROVIDERS.push({ key:'mg', name:'Mini Golf', load(ctx){ return mgBoard.load(Object.assign({}, ctx, { scores: mgRounds(ctx.scores) })); } });

  // Classic Board Games (CB): only wins are submitted. variant K checkers, C chess, B backgammon; margin 2/3 = gammon/backgammon.
  const cbGot = (d)=>(d.variant === 'B' ? 'Won in '+d.moves+' turns' : 'Won in '+d.moves+' moves')+', '+fmtDate(d.submittedAt);
  const cbAll = (all, i, test)=>['K','C','B'].every(v=>all.slice(0, i+1).some(d=>d.variant === v && test(d)));
  const cbCount = (all, test)=>['K','C','B'].filter(v=>all.some(d=>d.variant === v && test(d))).length+' / 3';
  PROVIDERS.push(boardProvider('cb','Classic Board Games','CB',[
    { grp:'Wins', name:'CHECKMATE',    sub:'win a game of chess',      test:d=>d.variant === 'C', got:cbGot },
    { grp:'Wins', name:'KING ME',      sub:'win a game of checkers',   test:d=>d.variant === 'K', got:cbGot },
    { grp:'Wins', name:'BORNE OFF',    sub:'win a game of backgammon', test:d=>d.variant === 'B', got:cbGot },
    { grp:'Wins', name:'TRIPLE CROWN', sub:'win all three games', big:true, test:(d,i,a)=>cbAll(a, i, ()=>true), prog:a=>cbCount(a, ()=>true) },
    { grp:'Skill', name:'HARD HITTER', sub:'beat Hard in all three games', big:true, test:(d,i,a)=>cbAll(a, i, x=>x.level === 'H'), prog:a=>cbCount(a, x=>x.level === 'H') },
    { grp:'Skill', name:'BOTH SIDES',  sub:'win as White and as Black', test:(d,i,a)=>new Set(a.slice(0, i+1).map(x=>x.colour)).size === 2 },
    { grp:'Skill', name:'SWIFT MATE',  sub:'win at chess in 25 moves or fewer', test:d=>d.variant === 'C' && d.moves <= 25, got:cbGot },
    { grp:'Backgammon', name:'GAMMON',      sub:'win by a gammon or better', test:d=>d.variant === 'B' && d.margin >= 2, got:cbGot },
    { grp:'Backgammon', name:'BACKGAMMON!', sub:'win by a backgammon', big:true, test:d=>d.variant === 'B' && d.margin === 3, got:cbGot },
  ], 'Counted from approved wins on the <a href="/cb/">Classic Board Games leaderboard</a>.'));

  // Farkle (FK): a game is finished once the score reaches the cart's 10,000 target.
  const fkDone = (d)=>d.score >= 10000, fkWins = (all)=>all.filter(d=>d.resultChar === 'W').length;
  const fkGot = (d)=>d.score.toLocaleString()+' in '+d.rounds+' rounds, '+fmtDate(d.submittedAt);
  PROVIDERS.push(boardProvider('fk','Farkle','FK',[
    { name:'FIRST ROLL',  sub:'submit a game', test:()=>true },
    { name:'SPOTLESS',    sub:'finish a game with no farkles', big:true, test:d=>fkDone(d) && d.farkles === 0, got:fkGot },
    { name:'UNLUCKY',     sub:'farkle 5 or more times in one game', test:d=>d.farkles >= 5, got:d=>d.farkles+' farkles, '+fmtDate(d.submittedAt) },
    { name:'SPEED ROLLER',sub:'reach 10,000 in 12 rounds or fewer', test:d=>fkDone(d) && d.rounds <= 12, got:fkGot },
    { name:'HIGH ROLLER', sub:'score 12,000 or more', test:d=>d.score >= 12000, got:fkGot },
    { name:'TABLE BOSS',  sub:'win 10 games against an opponent', big:true, test:(d,i,a)=>fkWins(a.slice(0, i+1)) >= 10, prog:a=>fkWins(a)+' / 10' },
  ], 'Counted from approved games on the <a href="/fk/">Farkle leaderboard</a>.'));

  // Red Dragon (RD): one entry per hero, replaced by each newer upload. cls K/M/T, status A alive / D dead.
  const rdLv = (n, name)=>({ grp:'Levels', name:name, sub:'reach level '+n, big:n === 12, test:d=>d.level >= n });
  const rdPaths = (all)=>new Set(all.filter(d=>d.level >= 12).map(d=>d.cls)).size;
  PROVIDERS.push(boardProvider('rd','Red Dragon','RD',[
    rdLv(4,'SQUIRE'), rdLv(8,'VETERAN'), rdLv(12,'LEGEND'),
    { grp:'Levels', name:'THREE PATHS', sub:'reach level 12 with all three classes', big:true, test:(d,i,a)=>rdPaths(a.slice(0, i+1)) === 3, prog:a=>rdPaths(a)+' / 3' },
    { grp:'The Dragon', name:'DRAGON SLAYER',  sub:'kill the dragon', test:d=>d.dragonKills >= 1 },
    { grp:'The Dragon', name:'DRAGON SCOURGE', sub:'kill the dragon 5 times with one hero', big:true, test:d=>d.dragonKills >= 5 },
    { grp:'The Dragon', name:'SWIFT SLAYER',   sub:'have a dragon kill by day 30', big:true, test:d=>d.dragonKills >= 1 && d.daysPlayed <= 30 },
    { grp:'The Dragon', name:'SURVIVOR',       sub:'reach 50 days played and still be alive', test:d=>d.daysPlayed >= 50 && d.status === 'A' },
  ], 'Counted from your heroes on the <a href="/rd/">Red Dragon leaderboard</a>.'));

  // Word Pocket (WP): mode D = a daily, date = yymmdd of that daily.
  const wpDays = (all)=>Array.from(new Set(all.filter(d=>d.mode === 'D' && d.date).map(d=>Date.UTC(2000+Math.floor(d.date/10000), Math.floor(d.date/100)%100-1, d.date%100)/864e5))).sort((a,b)=>a-b);
  const wpStreak = (all)=>{ let best = 0, run = 0, prev = null; wpDays(all).forEach(n=>{ run = n === prev+1 ? run+1 : 1; prev = n; best = Math.max(best, run); }); return best; };
  const wpWords = (n, name)=>({ grp:'Words', name:name, sub:n+' words in one game', big:n >= 40, test:d=>d.words >= n, got:d=>d.words+' words, '+fmtDate(d.submittedAt) });
  const wpScore = (n, name)=>({ grp:'Scoring', name:name, sub:'a score of '+n+' or more', big:n >= 200, test:d=>d.score >= n, got:d=>'Scored '+d.score+', '+fmtDate(d.submittedAt) });
  PROVIDERS.push(boardProvider('wp','Word Pocket','WP',[
    wpWords(20,'WORDSMITH'), wpWords(40,'LEXICON'),
    { grp:'Words', name:'LONG SHOT',    sub:'find a word of 6 letters or more', test:d=>d.longest >= 6 },
    { grp:'Words', name:'FULL STRETCH', sub:'find an 8-letter word', big:true, test:d=>d.longest >= 8 },
    wpScore(100,'CENTURY'), wpScore(200,'DOUBLE CENTURY'),
    { grp:'Daily', name:'DAILY HABIT', sub:'submit 7 different dailies', test:(d,i,a)=>wpDays(a.slice(0, i+1)).length >= 7, prog:a=>wpDays(a).length+' / 7' },
    { grp:'Daily', name:'REGULAR',     sub:'submit 30 different dailies', big:true, test:(d,i,a)=>wpDays(a.slice(0, i+1)).length >= 30, prog:a=>wpDays(a).length+' / 30' },
    { grp:'Daily', name:'STREAK',      sub:'dailies from 5 days in a row', test:(d,i,a)=>wpStreak(a.slice(0, i+1)) >= 5, prog:a=>wpStreak(a)+' / 5' },
  ], 'Counted from approved scores on the <a href="/wp/">Word Pocket leaderboard</a>.'));

  // Metal Slug: one career doc per player (MS1M_<uid> / MS2M_<uid>, see /ms-career.js) holding the best run plus
  // per-mission lists (mBest, mClears, mPows ...). MS1 also counts the older total-only codes (MS1); MS2 Time Attack
  // times (MS2) stay one doc per stage. Career docs keep no per-badge dates, so earned badges just say "Earned".
  function careerBadges(key, title, link, defs){
    return { key:key, name:title, async load(ctx){
      const st = defs.state(ctx.scores);
      if(!st) return null;
      const list = defs.list(st).map(b=>({ grp:b[0], name:b[1], sub: b[4] ? (b[5] || 'Earned') : (b[5] ? b[2]+' · '+b[5] : b[2]), at:0, on: !!b[4], big: !!b[3] }));
      const got = list.filter(b=>b.on).length, head = pctHead(got, list.length);
      return { note: head.pct+'%', earned: got > 0, list: list, html:
        '<h2 class="g-title">'+esc(title)+'</h2>'+head.html+badgeGrid(list)+
        '<p class="fine">Counted from your career on the <a href="'+link+'">'+esc(title)+' leaderboard</a>.</p>' };
    } };
  }
  const sum = (a)=>Array.isArray(a) ? a.reduce((x,y)=>x+y,0) : 0;
  const count = (a, f)=>Array.isArray(a) ? a.filter(f).length : 0;
  const anyOf = (a, f)=>Array.isArray(a) && a.some(f);
  // Puzzle Link careers (PL1C_<uid> / PL2C_<uid>, see /pl-career.js): card collection + bests; PL1 also counts the
  // older one-per-code entries (PL1 / PL2).
  const plOwns = (set, i)=>!!(set && set[Math.floor(i/5)] && ('0123456789ABCDEFGHIJKLMNOPQRSTUV'.indexOf(set[Math.floor(i/5)]) >> (i%5)) & 1);
  // Crush Roller career (CRC_<uid>): best run + per-level bests / plays (26 levels), furthest stage, 6-1 runs; older CR
  // entries count for score.
  PROVIDERS.push(careerBadges('cr', 'Crush Roller', '/cr/', {
    state(scores){
      const c = scores.find(d=>d.game === 'CRC');
      const old = scores.filter(d=>d.game === 'CR');
      if(!c && !old.length) return null;
      return { c: c || {}, top: Math.max(c ? c.score : 0, ...old.map(d=>d.score)) };
    },
    list(st){ const c = st.c, lp = c.lPlays || [], lb = c.lBest || [], played = lp.filter(x=>x>0).length, stg = c.stageMax || 0;
      return [
      ['Progress','FIRST ROUTE','record a run with its level route', false, !!c.plays],
      ['Progress','STAGE 3','reach stage 3', false, stg >= 3],
      ['Progress','STAGE 5','reach stage 5', false, stg >= 5],
      ['Progress','FINAL STAGE','reach 6-1', true, (c.reached61||0) >= 1],
      ['Levels','EXPLORER','play 10 different levels', false, played >= 10, played+' / 26 levels'],
      ['Levels','ALL ROADS','play all 26 levels', true, played >= 26, played+' / 26 levels'],
      ['Levels','LEVEL ACE','3,000 or more in a single level', false, lb.some(x=>x >= 3000)],
      ['Score','5K','a score of 5,000 or more', false, st.top >= 5000, 'Best '+st.top.toLocaleString()],
      ['Score','10K','a score of 10,000 or more', false, st.top >= 10000, 'Best '+st.top.toLocaleString()],
      ['Score','25K','a score of 25,000 or more', true, st.top >= 25000, 'Best '+st.top.toLocaleString()],
    ]; }
  }));
  // Magical Drop career (MDC_<uid>): best run, best chain, highest level, games, total score; the older MD entries count
  // for score / chain / level.
  PROVIDERS.push(careerBadges('md', 'Magical Drop Pocket', '/md/', {
    state(scores){
      const c = scores.find(d=>d.game === 'MDC');
      const old = scores.filter(d=>d.game === 'MD');
      if(!c && !old.length) return null;
      const cc = c || {};
      return { c: cc, top: Math.max(cc.score||0, ...old.map(d=>d.score||0)), chain: Math.max(cc.chainBest||0, ...old.map(d=>d.maxChain||0)),
        level: Math.max(cc.levelBest||0, ...old.map(d=>d.level||0)), plays: cc.plays||0, total: cc.total||0 };
    },
    list(st){ const n = (v)=>v.toLocaleString(); return [
      ['Score','1K','a score of 1,000 or more', false, st.top >= 1000, 'Best '+n(st.top)],
      ['Score','5K','a score of 5,000 or more', false, st.top >= 5000, 'Best '+n(st.top)],
      ['Score','10K','a score of 10,000 or more', false, st.top >= 10000, 'Best '+n(st.top)],
      ['Score','50K','a score of 50,000 or more', true, st.top >= 50000, 'Best '+n(st.top)],
      ['Chains','CHAIN 3','a max chain of 3 or more', false, st.chain >= 3, 'Best chain '+st.chain],
      ['Chains','CHAIN 5','a max chain of 5 or more', false, st.chain >= 5, 'Best chain '+st.chain],
      ['Chains','CHAIN 10','a max chain of 10 or more', true, st.chain >= 10, 'Best chain '+st.chain],
      ['Levels','LEVEL 10','reach level 10', false, st.level >= 10, 'Highest level '+st.level],
      ['Levels','LEVEL 25','reach level 25', false, st.level >= 25, 'Highest level '+st.level],
      ['Levels','LEVEL 50','reach level 50', true, st.level >= 50, 'Highest level '+st.level],
      ['Career','REGULAR','record 10 games', false, st.plays >= 10, st.plays+' games'],
      ['Career','DROP ADDICT','record 50 games', false, st.plays >= 50, st.plays+' games'],
      ['Career','100K TOTAL','100,000 points over all recorded games', true, st.total >= 100000, n(st.total)+' total'],
    ]; }
  }));
  // Puzzle Bobble career (PBC_<uid>): best run, highest rank, games, total score; the older PB entries count for
  // score / rank.
  PROVIDERS.push(careerBadges('pb', 'Puzzle Bobble Mini', '/pb/', {
    state(scores){
      const c = scores.find(d=>d.game === 'PBC');
      const old = scores.filter(d=>d.game === 'PB');
      if(!c && !old.length) return null;
      const cc = c || {};
      return { top: Math.max(cc.score||0, ...old.map(d=>d.score||0)), rank: Math.max(cc.rankBest||0, ...old.map(d=>d.rank||0)),
        plays: cc.plays||0, total: cc.total||0 };
    },
    list(st){ const n = (v)=>v.toLocaleString(); return [
      ['Score','1K','a Survivor score of 1,000 or more', false, st.top >= 1000, 'Best '+n(st.top)],
      ['Score','5K','a Survivor score of 5,000 or more', false, st.top >= 5000, 'Best '+n(st.top)],
      ['Score','10K','a Survivor score of 10,000 or more', false, st.top >= 10000, 'Best '+n(st.top)],
      ['Score','50K','a Survivor score of 50,000 or more', true, st.top >= 50000, 'Best '+n(st.top)],
      ['Rank','RANK 25','reach rank 25', false, st.rank >= 25, 'Highest rank '+st.rank],
      ['Rank','RANK 50','reach rank 50', false, st.rank >= 50, 'Highest rank '+st.rank],
      ['Rank','RANK 99','reach rank 99', true, st.rank >= 99, 'Highest rank '+st.rank],
      ['Career','REGULAR','record 10 games', false, st.plays >= 10, st.plays+' games'],
      ['Career','BUBBLE ADDICT','record 50 games', false, st.plays >= 50, st.plays+' games'],
      ['Career','100K TOTAL','100,000 points over all recorded games', true, st.total >= 100000, n(st.total)+' total'],
    ]; }
  }));
  // Sonic career (SNC_<uid>): best run, furthest stage, games, total, the cart's puzzle progress; older SN entries
  // count for score / stage.
  PROVIDERS.push(careerBadges('sn', 'Sonic Pocket Adventure', '/sn/', {
    state(scores){
      const c = scores.find(d=>d.game === 'SNC');
      const old = scores.filter(d=>d.game === 'SN');
      if(!c && !old.length) return null;
      const cc = c || {};
      let solved = 0, b = cc.solved||0; while(b){ solved += b & 1; b >>= 1; }
      return { top: Math.max(cc.score||0, ...old.map(d=>d.score||0)), stage: Math.max(cc.stageMax||0, ...old.map(d=>d.stage||0)),
        plays: cc.plays||0, pieces: cc.pieces||0, solved: solved };
    },
    list(st){ const n = (v)=>v.toLocaleString(); return [
      ['Score','25K','a score of 25,000 or more', false, st.top >= 25000, 'Best '+n(st.top)],
      ['Score','50K','a score of 50,000 or more', false, st.top >= 50000, 'Best '+n(st.top)],
      ['Score','100K','a score of 100,000 or more', false, st.top >= 100000, 'Best '+n(st.top)],
      ['Score','200K','a score of 200,000 or more', true, st.top >= 200000, 'Best '+n(st.top)],
      ['Zones','SECRET PLANT','reach Secret Plant', false, st.stage >= 2],
      ['Zones','AQUATIC RELIX','reach Aquatic Relix', false, st.stage >= 6],
      ['Zones','GIGANTIC ANGEL','reach Gigantic Angel', false, st.stage >= 10],
      ['Zones','LAST UTOPIA','reach Last Utopia', false, st.stage >= 12],
      ['Zones','CHAOTIC SPACE','reach Chaotic Space', true, st.stage >= 13],
      ['Puzzles','FIRST PIECE','find a puzzle piece', false, st.pieces >= 1, st.pieces+' / 96 pieces'],
      ['Puzzles','HALF THE PIECES','find 48 puzzle pieces', false, st.pieces >= 48, st.pieces+' / 96 pieces'],
      ['Puzzles','ALL 96 PIECES','find every puzzle piece', true, st.pieces >= 96, st.pieces+' / 96 pieces'],
      ['Puzzles','SOUND TEST','complete 3 puzzles', false, st.solved >= 3, st.solved+' / 6 puzzles'],
      ['Puzzles','PUZZLE MASTER','complete all 6 puzzles', true, st.solved >= 6, st.solved+' / 6 puzzles'],
      ['Career','REGULAR','record 10 games', false, st.plays >= 10, st.plays+' games'],
    ]; }
  }));
  // Delta Warp career (DWC_<uid>): the whole save per scan: ORIGINAL stages cleared + the best time on each of the 100.
  PROVIDERS.push(careerBadges('dw', 'Delta Warp', '/dw/', {
    state(scores){
      const c = scores.find(d=>d.game === 'DWC');
      if(!c) return null;
      const t = Array.isArray(c.times) ? c.times : [];
      const worlds = [0,1,2,3,4,5,6,7,8,9].map(w=>t.slice(w*10, w*10+10).filter(x=>x != null).length === 10);
      const timed = t.filter(x=>x != null);
      return { cleared: c.score||0, worlds: worlds, all: timed.length === 100, total: timed.reduce((a,b)=>a+b,0),
        fastest: timed.length ? Math.min(...timed) : null };
    },
    list(st){ const w = (i)=>['Worlds','WORLD '+(i+1),'a best time on every stage of world '+(i+1), i === 9, st.worlds[i]];
      return [
      ['Progress','FIRST WARP','clear an ORIGINAL stage', false, st.cleared >= 1, st.cleared+' / 100 cleared'],
      ['Progress','HALFWAY','clear 50 ORIGINAL stages', false, st.cleared >= 50, st.cleared+' / 100 cleared'],
      ['Progress','ALL 100','clear every ORIGINAL stage', true, st.cleared >= 100, st.cleared+' / 100 cleared'],
      w(0), w(1), w(2), w(3), w(4), w(5), w(6), w(7), w(8), w(9),
      ['Speed','QUICK WARP','any stage in under 5 seconds', false, st.fastest != null && st.fastest < 500],
      ['Speed','SPEED RUNNER','best times on all 100 stages totalling under 60 minutes', true, st.all && st.total < 360000],
    ]; }
  }));
  // Cool Boarders Pocket career (COC_<uid>): the whole save per scan: course records broken (81) + SURVIVAL bests.
  PROVIDERS.push(careerBadges('co', 'Cool Boarders Pocket', '/co/', {
    state(scores){
      const c = scores.find(d=>d.game === 'COC');
      if(!c) return null;
      const t = Array.isArray(c.times) ? c.times : [];
      const stage = [0,1,2,3].map(s=>t.slice(s*20, s*20+20).filter(x=>x != null).length === 20);
      return { broken: c.score||0, stage: stage, ex: t[80] != null, dist: c.survDist||0, time: c.survTime||0 };
    },
    list(st){ const s = (i, n)=>['Freeride','STAGE '+n,'break all 20 FREERIDE '+n+' records', false, st.stage[i], ''];
      return [
      ['Freeride','FIRST RECORD','break a FREERIDE course record', false, st.broken >= 1, st.broken+' / 81 broken'],
      ['Freeride','20 RECORDS','break 20 course records', false, st.broken >= 20, st.broken+' / 81 broken'],
      s(0,'A'), s(1,'B'), s(2,'C'), s(3,'D'),
      ['Freeride','EX','break the EX course record', false, st.ex],
      ['Freeride','ALL 81','break every course record', true, st.broken >= 81, st.broken+' / 81 broken'],
      ['Survival','1,000 M','ride 1,000 m in SURVIVAL', false, st.dist >= 1000, st.dist.toLocaleString()+' m'],
      ['Survival','5,000 M','ride 5,000 m in SURVIVAL', false, st.dist >= 5000, st.dist.toLocaleString()+' m'],
      ['Survival','20,000 M','ride 20,000 m in SURVIVAL', true, st.dist >= 20000, st.dist.toLocaleString()+' m'],
      ['Survival','10 MINUTES','last 10 minutes in SURVIVAL', false, st.time >= 18000],
    ]; }
  }));
  // Pac-Man career (PMC_<uid>): best score + totals over every recorded game; the older PM entries count for score.
  PROVIDERS.push(careerBadges('pm', 'Pac-Man', '/pm/', {
    state(scores){
      const c = scores.find(d=>d.game === 'PMC');
      const old = scores.filter(d=>d.game === 'PM');
      if(!c && !old.length) return null;
      const top = Math.max(c ? c.score : 0, ...old.map(d=>d.score));
      const lvl = Math.max(c ? (c.levelMax||c.level||0) : 0, ...old.map(d=>d.level||0));
      return { c: c || { ghosts:[0,0,0,0], fruit:[0,0,0,0,0,0,0,0] }, top: top, lvl: lvl };
    },
    list(st){ const c = st.c, g = c.ghosts || [0,0,0,0], f = c.fruit || [0,0,0,0,0,0,0,0], gt = g.reduce((a,b)=>a+b,0);
      const F = ['CHERRY','STRAWBERRY','ORANGE','APPLE','MELON','GALAXIAN','BELL','KEY'];
      return [
      ['Ghosts','FIRST BITE','eat a ghost', false, gt >= 1],
      ['Ghosts','GHOSTBUSTER','100 ghosts eaten', false, gt >= 100, gt+' / 100 ghosts'],
      ['Ghosts','FULL COMBO','a 1600-point ghost', false, g[3] >= 1],
      ['Ghosts','COMBO KING','25 ghosts at 1600', true, g[3] >= 25, g[3]+' / 25 at 1600'],
      ...F.map((n,i)=>['Fruit', n, 'eat a '+n.toLowerCase(), i === 7, f[i] >= 1, f[i]+' eaten']),
      ['Fruit','FRUIT BASKET','eat all 8 kinds of fruit', true, f.every(x=>x >= 1)],
      ['Score','10K','a score of 10,000 or more', false, st.top >= 10000, 'Best '+st.top.toLocaleString()],
      ['Score','20K','a score of 20,000 or more', false, st.top >= 20000, 'Best '+st.top.toLocaleString()],
      ['Score','30K','a score of 30,000 or more', true, st.top >= 30000, 'Best '+st.top.toLocaleString()],
      ['Levels','LEVEL 5','reach level 5', false, st.lvl >= 5],
      ['Levels','LEVEL 10','reach level 10', false, st.lvl >= 10],
      ['Levels','LEVEL 21','reach level 21', true, st.lvl >= 21],
      ['Dots','DOT MUNCHER','10,000 dots eaten', false, (c.dots||0) >= 10000, (c.dots||0).toLocaleString()+' / 10,000 dots'],
    ]; }
  }));
  // Ms. Pac-Man career (PMS_<uid>, the second board on /pm/): her seven fruit are cherry, strawberry, orange (fruit[0..2]),
  // pretzel (msFruit[0]), apple (fruit[3]), pear and banana (msFruit[1..2]).
  PROVIDERS.push(careerBadges('pms', 'Ms. Pac-Man', '/pm/', {
    state(scores){
      const c = scores.find(d=>d.game === 'PMS');
      return c ? { c: c, top: c.score || 0, lvl: c.levelMax || c.level || 0 } : null;
    },
    list(st){ const c = st.c, g = c.ghosts || [0,0,0,0], f = c.fruit || [], m = c.msFruit || [0,0,0], gt = g.reduce((a,b)=>a+b,0);
      const F = [['CHERRY', f[0]], ['STRAWBERRY', f[1]], ['ORANGE', f[2]], ['PRETZEL', m[0]], ['APPLE', f[3]], ['PEAR', m[1]], ['BANANA', m[2]]]
        .map(([n, v])=>[n, v || 0]);
      return [
      ['Ghosts','FIRST BITE','eat a ghost', false, gt >= 1],
      ['Ghosts','GHOSTBUSTER','100 ghosts eaten', false, gt >= 100, gt+' / 100 ghosts'],
      ['Ghosts','FULL COMBO','a 1600-point ghost', false, g[3] >= 1],
      ['Ghosts','COMBO KING','25 ghosts at 1600', true, g[3] >= 25, g[3]+' / 25 at 1600'],
      ...F.map(([n, v], i)=>['Fruit', n, 'eat a '+n.toLowerCase(), i === 6, v >= 1, v+' eaten']),
      ['Fruit','FRUIT BASKET','eat all 7 kinds of fruit', true, F.every(([, v])=>v >= 1)],
      ['Score','10K','a score of 10,000 or more', false, st.top >= 10000, 'Best '+st.top.toLocaleString()],
      ['Score','20K','a score of 20,000 or more', false, st.top >= 20000, 'Best '+st.top.toLocaleString()],
      ['Score','30K','a score of 30,000 or more', true, st.top >= 30000, 'Best '+st.top.toLocaleString()],
      ['Levels','LEVEL 5','reach level 5', false, st.lvl >= 5],
      ['Levels','LEVEL 10','reach level 10', false, st.lvl >= 10],
      ['Levels','LEVEL 21','reach level 21', true, st.lvl >= 21],
      ['Dots','DOT MUNCHER','10,000 dots eaten', false, (c.dots||0) >= 10000, (c.dots||0).toLocaleString()+' / 10,000 dots'],
    ]; }
  }));
  // Jr. Pac-Man career (PMJ_<uid>, the third board on /pm/): junior = [toys, enlarged dots, energizers destroyed by toys];
  // toys = per-toy counts (tricycle, bicycle, drum kit, balloon, train, cat, root beer) from extended (61-character) codes.
  PROVIDERS.push(careerBadges('pmj', 'Jr. Pac-Man', '/pm/', {
    state(scores){
      const c = scores.find(d=>d.game === 'PMJ');
      return c ? { c: c, top: c.score || 0, lvl: c.levelMax || c.level || 0 } : null;
    },
    list(st){ const c = st.c, g = c.ghosts || [0,0,0,0], j = c.junior || [0,0,0], gt = g.reduce((a,b)=>a+b,0), dots = c.dots || 0;
      const T = ['TRICYCLE','BICYCLE','DRUM KIT','BALLOON','TRAIN','CAT','ROOT BEER'].map((n, i)=>[n, (c.toys || [])[i] || 0]);
      return [
      ['Ghosts','FIRST BITE','eat a ghost', false, gt >= 1],
      ['Ghosts','GHOSTBUSTER','100 ghosts eaten', false, gt >= 100, gt+' / 100 ghosts'],
      ['Ghosts','FULL COMBO','a 1600-point ghost', false, g[3] >= 1],
      ['Ghosts','COMBO KING','25 ghosts at 1600', true, g[3] >= 25, g[3]+' / 25 at 1600'],
      ...T.map(([n, v], i)=>['Toys', n, 'collect a '+n.toLowerCase(), i === 6, v >= 1, v+' collected']),
      ['Toys','TOY CHEST','collect all 7 kinds of toy', true, T.every(([, v])=>v >= 1)],
      ['Toys','TOY BOX','collect 25 toys', false, j[0] >= 25, j[0]+' / 25 toys'],
      ['Toys','TOY STORE','collect 100 toys', true, j[0] >= 100, j[0]+' / 100 toys'],
      ['Toys','TOY TROUBLE','lose an energizer to a toy', false, j[2] >= 1],
      ['Dots','BIG DOTS','eat 100 enlarged dots', false, j[1] >= 100, j[1]+' / 100 enlarged'],
      ['Dots','DOT MUNCHER','10,000 dots eaten', false, dots >= 10000, dots.toLocaleString()+' / 10,000 dots'],
      ['Score','10K','a score of 10,000 or more', false, st.top >= 10000, 'Best '+st.top.toLocaleString()],
      ['Score','20K','a score of 20,000 or more', false, st.top >= 20000, 'Best '+st.top.toLocaleString()],
      ['Score','30K','a score of 30,000 or more', true, st.top >= 30000, 'Best '+st.top.toLocaleString()],
      ['Rounds','ROUND 3','reach round 3', false, st.lvl >= 3],
      ['Rounds','ROUND 7','reach round 7 (every maze)', false, st.lvl >= 7],
      ['Rounds','ROUND 14','reach round 14', true, st.lvl >= 14],
    ]; }
  }));
  PROVIDERS.push(careerBadges('pl1', 'Puzzle Link', '/pl1/', {
    state(scores){
      const c = scores.find(d=>d.game === 'PL1C');
      const old = scores.filter(d=>d.game === 'PL1' && d.difficulty >= 1);
      if(!c && !old.length) return null;
      const top = Math.max(c ? c.score : 0, ...old.map(d=>d.score));
      const hard = (c && c.difficulty >= 2) || old.some(d=>d.difficulty >= 2);
      return { c: c || {}, top: top, hard: hard };
    },
    list(st){ const c = st.c, n = c.owned || 0; return [
      ['Cards','FIRST CARD','collect a character card', false, n >= 1],
      ['Cards','COLLECTOR','25 cards', false, n >= 25, n+' / 91 cards'],
      ['Cards','HALF DECK','46 cards', false, n >= 46, n+' / 91 cards'],
      ['Cards','FULL SET','all 91 cards', true, n >= 91],
      ['Score','5K','a score of 5,000 or more', false, st.top >= 5000, 'Best '+st.top.toLocaleString()],
      ['Score','10K','a score of 10,000 or more', false, st.top >= 10000, 'Best '+st.top.toLocaleString()],
      ['Score','20K','a score of 20,000 or more', true, st.top >= 20000, 'Best '+st.top.toLocaleString()],
      ['Play','HARD WORK','a recorded game on HARD', false, st.hard],
      ['Play','REGULAR','10 games recorded', false, (c.plays||0) >= 10],
    ]; }
  }));
  PROVIDERS.push(careerBadges('pl2', 'Puzzle Link 2', '/pl2/', {
    state(scores){
      const c = scores.find(d=>d.game === 'PL2C');
      const old = scores.filter(d=>d.game === 'PL2');
      if(!c && !old.length) return null;
      const best = c && Array.isArray(c.best) ? c.best.slice() : [0,0,0,0];
      old.forEach(d=>{ const b = d.targets - 1; if(b >= 1 && b <= 3) best[b] = Math.max(best[b], d.score); });
      return { c: c || {}, best: best };
    },
    list(st){ const c = st.c, n = c.owned || 0, set = c.cardSet || '';
      const stageSet = (s)=>{ for(let i=s*20;i<s*20+20;i++) if(!plOwns(set, i)) return false; return true; };
      return [
      ['Cards','FIRST CARD','collect a character card', false, n >= 1],
      ['Cards','COLLECTOR','25 cards', false, n >= 25, n+' / 100 cards'],
      ['Cards','HALF DECK','50 cards', false, n >= 50, n+' / 100 cards'],
      ['Cards','FULL SET','all 100 cards', true, n >= 100],
      ['Sets','10 SET','all 20 cards of stage 10', false, stageSet(0)],
      ['Sets','J SET','all 20 cards of stage J', false, stageSet(1)],
      ['Sets','Q SET','all 20 cards of stage Q', false, stageSet(2)],
      ['Sets','K SET','all 20 cards of stage K', false, stageSet(3)],
      ['Sets','A SET','all 20 cards of stage A', false, stageSet(4)],
      ['Score','CARD SHARK','20,000 or more in Card Game', false, st.best[0] >= 20000, 'Best '+st.best[0].toLocaleString()],
      ['Score','ENDLESS 50K','50,000 or more on any Endless board', false, Math.max(st.best[1], st.best[2], st.best[3]) >= 50000],
      ['Score','ALL ROUNDER','a score on all four boards', true, st.best.every(x=>x > 0)],
    ]; }
  }));
  PROVIDERS.push(careerBadges('ms1', 'Metal Slug 1st Mission', '/ms1/', {
    state(scores){
      const c = scores.find(d=>d.game === 'MS1M' && Array.isArray(d.mBest));
      const old = scores.filter(d=>d.game === 'MS1' && d.level >= 2);
      if(!c && !old.length) return null;
      return { c: c, top: Math.max(c ? c.score : 0, ...old.map(d=>d.score)), cleared: Math.max(c ? (c.clearedMax||0) : 0, ...old.map(d=>d.cleared||0)) };
    },
    list(st){ const c = st.c || {}; return [
      ['Missions','BOOTS ON THE GROUND','submit a mission code', false, !!st.c],
      ['Missions','TOUR OF DUTY','record 10 different missions', false, count(c.mClears, x=>x>0) >= 10],
      ['Missions','VETERAN','12 missions cleared', false, st.cleared >= 12, st.cleared+' missions cleared'],
      ['Missions','MISSION ACCOMPLISHED','all 23 missions cleared', true, st.cleared >= 23],
      ['Score','10K','a total score of 10,000 or more', false, st.top >= 10000, 'Best total '+st.top.toLocaleString()],
      ['Score','50K','a total score of 50,000 or more', false, st.top >= 50000, 'Best total '+st.top.toLocaleString()],
      ['Score','100K','a total score of 100,000 or more', true, st.top >= 100000, 'Best total '+st.top.toLocaleString()],
      ['Score','HIGH VALUE TARGET','5,000 or more in a single mission', false, anyOf(c.mBest, x=>x >= 5000)],
    ]; }
  }));
  PROVIDERS.push(careerBadges('ms2', 'Metal Slug 2nd Mission', '/ms2/', {
    state(scores){
      const c = scores.find(d=>d.game === 'MS2M' && Array.isArray(d.mBest));
      const ta = scores.filter(d=>d.game === 'MS2');
      if(!c && !ta.length) return null;
      return { c: c, ta: ta };
    },
    list(st){ const c = st.c || {}, pows = sum(c.mPows), stages = new Set(st.ta.map(d=>d.stage)).size; return [
      ['Rescue','FIRST RESCUE','free a POW in a recorded mission', false, pows >= 1],
      ['Rescue','SQUAD LEADER','free 5 POWs in one mission', false, anyOf(c.mPows, x=>x >= 5)],
      ['Rescue','LIFELINE','all 100 POWs saved (best run of each mission)', true, pows >= 100, pows+' / 100 POWs'],
      ['Missions','BOOTS ON THE GROUND','submit a mission code', false, !!st.c],
      ['Missions','TOUR OF DUTY','record 10 different missions', false, count(c.mClears, x=>x>0) >= 10],
      ['Missions','VETERAN','20 missions cleared', false, (c.clearedMax||0) >= 20, (c.clearedMax||0)+' missions cleared'],
      ['Missions','MISSION ACCOMPLISHED','all 37 missions cleared', true, (c.clearedMax||0) >= 37],
      ['Score','100K','a total score of 100,000 or more', false, (c.score||0) >= 100000, 'Best total '+(c.score||0).toLocaleString()],
      ['Score','500K','a total score of 500,000 or more', false, (c.score||0) >= 500000, 'Best total '+(c.score||0).toLocaleString()],
      ['Score','1 MILLION','a total score of 1,000,000 or more', true, (c.score||0) >= 1000000, 'Best total '+(c.score||0).toLocaleString()],
      ['Score','HIGH VALUE TARGET','20,000 or more in a single mission', false, anyOf(c.mBest, x=>x >= 20000)],
      ['Characters','DOUBLE DUTY','record missions as both Marco and Fio', false, Array.isArray(c.chars) && c.chars.length >= 2],
      ['Time Attack','ON THE CLOCK','submit a Time Attack time', false, st.ta.length > 0],
      ['Time Attack','FULL SWEEP','a Time Attack time on all 8 stages', false, stages >= 8, '8 / 8 stages'],
    ]; }
  }));

  // Blood Eagle (BE): from the player's sagas on /be/; v2 codes carry the cart's career totals
  // [sagas, kings, jarls, kills, blood, valhalla, days] (the newest = the most sagas).
  PROVIDERS.push(careerBadges('be', 'Blood Eagle', '/be/', {
    state(scores){
      const s = scores.filter(d=>d.game === 'BE');
      if(!s.length) return null;
      const v2 = s.filter(d=>Array.isArray(d.career) && (d.career.length === 7 || d.career.length === 9)).sort((a,b)=>(b.career[0]-a.career[0]) || ((b.submittedAt||0)-(a.submittedAt||0)));
      const c = (v2.length ? v2[0].career.map(v=>Number(v)||0) : [0,0,0,0,0,0,0]).concat([0,0]).slice(0, 9);   // v3 adds halls burned, thralls taken
      const max = (f)=>Math.max(0, ...s.map(d=>Number(d[f])||0));
      const wins = s.filter(d=>d.victory);
      return { c: c, renown: max('renown'), jarls: max('jarls'), gods: max('gods'), blood: max('blood'), kills: max('kills'),
        wins: wins.length, fastWin: wins.length ? Math.min(...wins.map(d=>Number(d.days)||999)) : 0,
        cleanWin: wins.some(d=>(Number(d.lost)||0) === 0) };
    },
    list(st){ const c = st.c, kings = Math.max(c[1], st.wins); return [
      ['Saga','THE VOW','submit a saga', false, true],
      ['Saga','SKALD-WORTHY','10 sagas on the cart', false, c[0] >= 10, c[0]+' / 10 sagas'],
      ['Saga','LEGEND OF KARMOY','50 sagas on the cart', true, c[0] >= 50, c[0]+' / 50 sagas'],
      ['Vengeance','HAKON\u2019S BANE','topple a jarl', false, st.jarls >= 1],
      ['Vengeance','NORTH AND SOUTH','topple both jarls in one saga', false, st.jarls >= 2],
      ['Vengeance','KINGSLAYER','slay King Gorm', true, kings >= 1],
      ['Vengeance','THE SUN RETURNS','slay the King 5 times', true, kings >= 5, kings+' / 5'],
      ['Vengeance','NONE LEFT BEHIND','slay the King with no crew lost', true, st.cleanWin],
      ['Vengeance','SWIFT KEEL','slay the King within 40 days', false, st.fastWin > 0 && st.fastWin <= 40],
      ['Blood','BLOODIED','100 blood tiles in one saga', false, st.blood >= 100],
      ['Blood','RED TIDE','1,000 blood tiles on the cart', false, c[4] >= 1000, c[4].toLocaleString()+' / 1,000'],
      ['Blood','BLOOD EAGLE','10,000 blood tiles on the cart', true, c[4] >= 10000, c[4].toLocaleString()+' / 10,000'],
      ['Blood','HUNDRED SLAIN','100 enemies slain on the cart', false, c[3] >= 100, c[3]+' / 100'],
      ['Blood','THOUSAND SLAIN','1,000 enemies slain on the cart', true, c[3] >= 1000, c[3].toLocaleString()+' / 1,000'],
      ['Raider','FIRST TORCH','burn a hall', false, c[7] >= 1],
      ['Raider','ASHES AND CROWS','burn 10 halls on the cart', false, c[7] >= 10, c[7]+' / 10'],
      ['Raider','SCOURGE OF THE FJORDS','burn 50 halls on the cart', true, c[7] >= 50, c[7]+' / 50'],
      ['Raider','SLAVER','take 25 thralls on the cart', false, c[8] >= 25, c[8]+' / 25'],
      ['Raider','THE WEEPING HOLD','take 200 thralls on the cart', true, c[8] >= 200, c[8]+' / 200'],
      ['Gods','FAVOURED','the favour of 3 gods in one saga', false, st.gods >= 3],
      ['Gods','ALL THE AESIR','the favour of all 6 gods in one saga', true, st.gods >= 6],
      ['Gods','VALHALLA\u2019S DOOR','send 10 crew to Valhalla', false, c[5] >= 10, c[5]+' / 10'],
      ['Renown','1,000 RENOWN','a saga of 1,000 renown or more', false, st.renown >= 1000, 'Best '+st.renown.toLocaleString()],
      ['Renown','2,500 RENOWN','a saga of 2,500 renown or more', false, st.renown >= 2500, 'Best '+st.renown.toLocaleString()],
      ['Renown','4,000 RENOWN','a saga of 4,000 renown or more', true, st.renown >= 4000, 'Best '+st.renown.toLocaleString()],
    ]; }
  }));

window.NGPC_BADGES = { PROVIDERS: PROVIDERS, mgRounds: mgRounds, mgAcedHoles: mgAcedHoles, esc: esc, fmtDate: fmtDate };
})();
