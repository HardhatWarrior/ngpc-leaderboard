/* badges-panel.js - the collapsed "My Badges" panel above a game's leaderboard.
 * The page holds <details id="badges-panel" data-game="<key>">; the badges come from
 * /achievements/badges.js, the same list as the player's badges page. */
(function(){
  "use strict";
  const panel = document.getElementById('badges-panel');
  if(!panel || !window.NGPC_AUTH) return;
  const game = panel.dataset.game, out = panel.querySelector('.my-badges');
  const style = document.createElement('style');
  style.textContent = `
  /* badges panel (markup comes from /achievements/badges.js) */
  .my-badges{ margin-top:16px; }
  .my-badges .g-head{ display:flex; align-items:center; gap:16px; margin:2px 0 10px; }
  .my-badges .g-pct{ font-family:"Press Start 2P",monospace; font-size:22px; color:var(--gold,#e8c547); flex:none; }
  .my-badges .g-sum{ flex:1; min-width:0; font-size:12.5px; }
  .my-badges .bar{ height:10px; border-radius:5px; background:var(--navy); border:1px solid var(--border); overflow:hidden; margin:6px 0 4px; }
  .my-badges .bar > i{ display:block; height:100%; background:var(--gold,#e8c547); }
  .my-badges .g-title{ margin:0 0 4px; font-size:13px; letter-spacing:.08em; text-transform:uppercase; color:var(--accent2); }
  .my-badges .grp{ font-size:10.5px; letter-spacing:.1em; text-transform:uppercase; color:var(--dim); margin:12px 0 6px; }
  .my-badges .grid{ display:grid; grid-template-columns:repeat(auto-fill,minmax(130px,1fr)); gap:8px; }
  .my-badges .badge{ background:var(--navy); border:1px solid var(--border); border-radius:8px; padding:8px 9px; min-width:0; opacity:.5; }
  .my-badges .badge b{ display:block; font-size:11.5px; color:var(--dim); overflow-wrap:anywhere; }
  .my-badges .badge small{ display:block; font-size:10.5px; color:var(--dim); margin-top:2px; overflow-wrap:anywhere; }
  .my-badges .badge.on{ opacity:1; border-color:var(--gold,#e8c547); background:rgba(232,197,71,.08); }
  .my-badges .badge.on b{ color:var(--gold,#e8c547); } .my-badges .badge.on b::before{ content:"\\2605  "; }
  .my-badges .badge.on.big{ background:rgba(232,197,71,.2); }
  .my-badges .fine{ font-size:11px; color:var(--dim); line-height:1.5; margin:10px 0 0; }
  .my-badges .fine a{ color:var(--accent2); }
`;
  document.head.appendChild(style);

  let token = 0, user = null;
  async function load(){
    const mine = ++token;
    const note = (t)=>{ out.innerHTML = '<div class="empty-state">'+t+'</div>'; };
    if(!user){ note('Sign in to see your badges.'); return; }
    const P = window.NGPC_BADGES && NGPC_BADGES.PROVIDERS.find(p=>p.key === game);
    if(!P){ note('Badges could not be loaded.'); return; }
    try{
      const snap = await NGPC_AUTH.db.collection('scores').where('uid','==',user.uid).where('approved','==',true).get();
      const res = await P.load({ uid:user.uid, username:user.username, self:true, viewer:user, scores:snap.docs.map(d=>d.data()) });
      if(mine !== token) return;
      if(!res){ note('Submit a score to start earning badges.'); return; }
      out.innerHTML = res.html.replace(/<h2 class="g-title">[\s\S]*?<\/h2>/, '') +
        '<p class="fine"><a href="/achievements/?g='+game+'">All my badges &rarr;</a></p>';
    }catch(e){
      console.warn('badges', e);
      if(mine === token) note('Badges could not be loaded.');
    }
  }
  NGPC_AUTH.onAuthChange((u)=>{ user = u; load(); });
  // reopening picks up a score submitted since the page loaded
  panel.addEventListener('toggle', ()=>{ if(panel.open) load(); });
})();
