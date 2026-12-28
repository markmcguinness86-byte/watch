// The Play side: PS5 games. Shares the small helpers (E, load, save, long, today, luck) with index.html.
(()=>{
const $=s=>document.querySelector(s);
let G=null,by={},GU={mode:'next',view:'new',tab:'playing',show:'all',...load('w_gu',{})};
// Version 14 opens on Up Next once; after that the app remembers where you were
if(!GU.un){GU.un=1;GU.mode='next'}if(GU.view==='next')GU.view='new';
let undo=null,shown=40,cur=null,loading=false;
const saveU=()=>save('w_gu',GU),saveL=()=>{later();if(!save('w_games',GL))alert('This device refused to save your games. Check that Safari is not in Private Browsing.')};

// ---- what you have said about a game. s: playing, want or finished; own; i: 1 interested, -1 not for me; r: rating
const entry=id=>GL[id]||{};
function change(id,f){const x=by[id],l={s:'',own:0,i:0,r:0,...GL[id]};f(l);l.m=Date.now();l.t||=l.m;
  if(x)l.x={n:x.n,c:x.c,d:x.d};
  // A cleared entry is kept, so that syncing does not bring the old answer back
  GL[id]=l;saveL()}
const game=id=>by[id]||{id:+id,g:[],sim:[],...entry(id).x};
const ids=f=>Object.keys(GL).filter(k=>f(GL[k])).sort((a,b)=>GL[b].m-GL[a].m);

// ---- drawing
const score=x=>x.os??x.ar;
const sq=x=>{const v=score(x);return v==null?'<div class="m">No critic score yet</div>':`<div class="sc"><span><span class="sq ${v>=75?'g':v>=60?'y':'r'}">${v}</span><small>${x.os!=null?'OpenCritic':'Critics, via IGDB'}</small></span></div>`};
const art=c=>/^https:\/\//.test(c)?c+'?w=264':`https://images.igdb.com/igdb/image/upload/t_cover_big/${c}.jpg`;
// A wide picture when there is one, or else the cover
const wide=x=>x.w?`https://images.igdb.com/igdb/image/upload/t_720p/${x.w}.jpg`:x.c?art(x.c).replace('t_cover_big/','t_720p/').replace('?w=264','?w=720'):'';
const cover=x=>x.c?`<img class="po gpo" loading="lazy" src="${E(art(x.c))}" alt="">`:'<span class="po gpo">No cover</span>';
const meta=x=>[x.d?(x.d>today()?'Due '+long(x.d):long(x.d)):x.plus?'':'Date to be announced',x.h?`about ${x.h} hours`:'',x.ps4?'PS4 version':''].filter(Boolean).join(', ');
// What a Premium membership includes
const PLUS={extra:'Game Catalogue',classics:'Classics Catalogue',ubisoft:'Ubisoft+ Classics',monthly:'Monthly game'};
const plusLine=x=>x.plus?`<div class="m"><b>PS Plus: ${PLUS[x.plus]}</b></div>`:'';
const say=id=>{const i=entry(id).i||0;return`<div class="say"><button data-gi="${id}:1" aria-pressed="${i===1}">Interested</button><button data-gi="${id}:-1" aria-pressed="${i===-1}">Not for me</button></div>`};
const told=l=>[l.s==='playing'?'Playing':l.s==='want'?'To play':l.s==='finished'?'Played':'',l.own?(l.pp?'Yours through PS Plus':'You own it'):'',!l.s&&l.i?(l.i>0?'You are interested':'Not for you'):''].filter(Boolean).join(', ');
const stars=id=>entry(id).r?`<div class="mine"><span class="me">★ Your rating ${entry(id).r}/10</span></div>`:'';
function row(x,extra=''){const t=told(entry(x.id));
  return`<div class="row">${cover(x)}<div><button class="open" data-gk="${x.id}"><span class="t">${E(x.n)}</span></button>${stars(x.id)}<div class="m">${E(meta(x))}</div>${plusLine(x)}${x.g.length?`<div class="m">${E(x.g.slice(0,3).join(', '))}</div>`:''}${sq(x)}${t&&!extra.includes('data-gi')?`<div class="m">${E(t)}</div>`:''}${extra}</div></div>`}
const rows=(l,f=()=>'')=>`<div class="rows">${l.map(x=>row(x,f(x))).join('')}</div>`;
const note=t=>`<p class="note">${t}</p>`;

// ---- taste: your answers, spread to similar games and their genres
const weight=l=>l.i===-1?-1:l.r?(l.r>=7?(l.r-6)/2:l.r<=4?-1:0):l.s==='playing'||l.i===1?1:l.s==='want'?.7:0;
function taste(){const rec={},why={},sum={},all={};
  for(const k in GL){const w=weight(GL[k]),x=by[k];if(!w||!x)continue;
    x.g.forEach(g=>{sum[g]=(sum[g]||0)+w;all[g]=(all[g]||0)+Math.abs(w)});
    x.sim.forEach(q=>{rec[q]=(rec[q]||0)+w;if(w>0&&(!why[q]||w>why[q][1]))why[q]=[k,w]})}
  const lean=x=>x.g.length?x.g.reduce((a,g)=>a+(sum[g]?sum[g]/(all[g]+2):0),0)/x.g.length:0;
  return{rec,why,lean,appeal:x=>Math.exp(1.5*lean(x))*Math.max(.15,1+Math.min(3,rec[x.id]||0)),
    because:id=>why[id]&&rec[id]>0&&by[why[id][0]]?`Because you picked ${by[why[id][0]].n}`:''}}

// ---- picks for Up Next
const fits=(x,t)=>t==='any'||x.h>0&&(t==='short'?x.h<=12:t==='mid'?x.h>12&&x.h<=30:x.h>30);
const good=x=>x.os!=null?x.os>=80&&(!x.on||x.on>=8):x.ar>=80&&x.arc>=5;
const out=x=>x.plus||x.d&&x.d<=today();
const since=n=>new Date(Date.now()-n*864e5).toISOString().slice(0,10),justAdded=x=>x.pa&&x.pa>=since(30);
function picks(t,round){const day=today(),key=[round,t].join(),T=taste();
  if(GU.tp?.day!==day)GU.tp={day,ks:{}};
  const free=x=>x&&out(x)&&fits(x,t)&&!['playing','finished'].includes(entry(x.id).s)&&entry(x.id).i!==-1;
  const mine=x=>{const l=entry(x.id);return l.s==='want'||l.own||l.i===1};
  const list=(GU.tp.ks[key]||[]).map(k=>by[k]).filter(x=>free(x)&&(mine(x)||good(x))).slice(0,5),used=new Set(list.map(x=>x.id));
  const take=(l,n)=>l.filter(x=>!used.has(x.id)).map(x=>[x,Math.pow(luck(day+round+'g'+x.id),1/((1+Math.log10(1+x.pop))**2*T.appeal(x)))]).sort((a,b)=>b[1]-a[1]).slice(0,Math.max(0,n)).forEach(([x])=>{used.add(x.id);list.push(x)});
  const pool=G.items.filter(x=>free(x)&&good(x)&&!mine(x)),plus=pool.filter(x=>x.plus);
  if(!list.length){take(Object.keys(GL).map(k=>by[k]).filter(x=>free(x)&&mine(x)),3);
    take(plus.filter(justAdded),1)}
  // What you can play without buying comes first
  take(plus,5-list.length);take(pool,5-list.length);
  const ks=list.map(x=>x.id);if(GU.tp.ks[key]?.join()!==ks.join()){GU.tp.ks[key]=ks;saveU()}
  return list.map(x=>{const l=entry(x.id);return[x,l.s==='want'?'On your To play list':l.own?(l.pp?'In your PS Plus library':'You own it'):l.i===1?'':T.because(x.id)||(justAdded(x)?'New on PS Plus':'')]})}
const status=()=>G?'':loading===404?'PS5 games appear here once the game keys are added in your GitHub repository and the update has run.':loading==='bad'?'The games could not load. Check your connection, then tap Up Next again.':'Loading games';
const rank=(x,q)=>{q=tidy(q);const n=tidy(x.n);return n===q?0:n.startsWith(q+' ')?1:n.startsWith(q)?2:(' '+n+' ').includes(' '+q+' ')?3:n.includes(q)?4:9};
window.Play={status,row,rank,
  search:q=>G&&tidy(q)?G.items.filter(x=>rank(x,q)<9).sort((a,b)=>rank(a,q)-rank(b,q)||b.pop-a.pop):[],
  rated:()=>ids(l=>l.r).map(id=>{const x=game(id);return{n:x.n,kind:'Game',open:`data-gk="${id}"`,r:entry(id).r,c:score(x)??null}}),
  played:()=>ids(l=>l.s==='finished').length,
  load:()=>fetchGames(),playing:()=>ids(l=>l.s==='playing').map(game),
  picks:(t,round)=>G?picks(t,round):[],
  pick:([x,why],big)=>{const open=`data-gk="${x.id}"`;
    if(!big)return posterCard(cover(x),open,x.n,x.plus?'Game, PS Plus':'Game');
    const i=entry(x.id).i||0,line=[meta(x),score(x)!=null?`Critics ${score(x)}`:''].filter(Boolean).join(', ');
    return heroCard(wide(x),open,x.n,`<div class="m">${E(line)}</div>${plusLine(x)}${why?`<div class="m"><b>${E(why)}</b></div>`:''}`,[[1,'Interested'],[-1,'Not for me']].map(([v,n])=>`<button data-gi="${x.id}:${v}" aria-pressed="${i===v}">${n}</button>`).join(''))},
  tabs,lists,
  undo:()=>undo?`<p class="note">Hidden: ${E(undo.n)}. <button class="link" data-gundo>Undo</button></p>`:'',
  changed:()=>{render();if($('#gd').open)draw()},
  mode:m=>{GU.mode=m;undo=null;saveU();render();scrollTo(0,0);if(m!=='watch'){if(loading==='bad'||loading===404)loading=false;fetchGames()}}};

// ---- New releases
const SHOW=[['all','All'],['good','Well reviewed'],['plus','On PS Plus'],['soon','Coming soon']];
const tidy=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f'’]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
function found(){const q=tidy($('#gq')?.value||'');
  if(q){const rank=x=>{const n=tidy(x.n);return n===q?0:n.startsWith(q)?1:n.includes(q)?2:9};return G.items.filter(x=>rank(x)<9).sort((a,b)=>rank(a)-rank(b)||b.pop-a.pop)}
  if(GU.show==='soon')return G.items.filter(x=>x.d>today()).sort((a,b)=>a.d<b.d?-1:a.d>b.d?1:b.pop-a.pop);
  if(GU.show==='plus')return G.items.filter(x=>x.plus).sort((a,b)=>(b.pa||'').localeCompare(a.pa||'')||(score(b)??-1)-(score(a)??-1)||b.pop-a.pop);
  return G.items.filter(x=>x.d&&x.d<=today()&&!x.ps4&&(GU.show!=='good'||good(x))).sort((a,b)=>a.d<b.d?1:a.d>b.d?-1:b.pop-a.pop)}
function results(){const l=found();$('#gres').innerHTML=`<p class="count">${l.length.toLocaleString('en-GB')} ${l.length===1?'game':'games'}</p>${rows(l.slice(0,shown))}${l.length>shown?'<button class="btn" data-gall style="width:100%">Show more</button>':''}`}
const fresh=()=>`<h1>${GU.show==='plus'?'On PS Plus':'New releases'}</h1><input class="fld" id="gq" type="search" placeholder="Search PS5 games" aria-label="Search PS5 games" autocomplete="off" style="margin-bottom:10px">
  <div class="chips" style="margin-bottom:8px">${SHOW.map(([v,n])=>`<button data-gf="${v}" aria-pressed="${GU.show===v}">${n}</button>`).join('')}</div><div id="gres"></div>`;

// ---- Just added to PS Plus: its own list, by the day each arrived
function added(){const l=G.items.filter(x=>x.plus&&x.pa&&x.pa>=since(60)).sort((a,b)=>b.pa.localeCompare(a.pa)||(score(b)??-1)-(score(a)??-1)||b.pop-a.pop);
  const days=[...new Set(l.map(x=>x.pa))];
  return`<h1>Just added</h1><p class="cap">New on PS Plus in the last 60 days.</p>${days.map(d=>`<h2>${long(d)}</h2>${rows(l.filter(x=>x.pa===d),x=>entry(x.id).s?'':say(x.id))}`).join('')||note('Nothing new in the last 60 days. Additions appear here after the nightly update.')}`}

// ---- My games
const TABS=[['playing','Playing'],['want','To play'],['finished','Played'],['own','Owned'],['you','For you']];
const EMPTY={playing:'Open a game and choose Playing.',want:'Open a game and choose To play.',finished:'Open a game and choose Played. You can rate it too.',own:'Open a game and choose I own it. Owned games are offered in Up Next.'};
function forYou(){const T=taste();
  const top=G.items.filter(x=>T.rec[x.id]>0&&out(x)&&!entry(x.id).s&&entry(x.id).i!==-1).map(x=>[x,T.rec[x.id]*(1+(score(x)||0)/100)*Math.exp(T.lean(x))]).sort((a,b)=>b[1]-a[1]).slice(0,10).map(a=>a[0]);
  const hidden=ids(l=>l.i===-1).map(game);
  return(top.length?rows(top,x=>`<div class="m">${E(T.because(x.id))}</div>${say(x.id)}`):note('Say Interested, or rate games you have played 7 or more. Suggestions then appear here.'))+
    (hidden.length?`<details><summary>Marked Not for me (${hidden.length})</summary>${rows(hidden,x=>say(x.id))}</details>`:'')}
function mine(){const t=GU.tab,l=t==='you'?[]:ids(e=>t==='own'?e.own:e.s===t).map(game);
  return`<h1>My games</h1><div class="chips" style="margin-bottom:10px">${TABS.map(([v,n])=>`<button data-gl="${v}" aria-pressed="${t===v}">${n}</button>`).join('')}</div>
  ${t==='own'||!ids(e=>e.own).length?'<button class="link" id="imjump" style="display:block;margin-bottom:8px">Import your PlayStation games</button>':''}
  ${t==='you'?forYou():l.length?(l.length>1?sortPick('gsort',GU.ls||'recent'):'')+rows(sorted(l,GU.ls,x=>({at:entry(x.id).m||0,mine:entry(x.id).r||0,critic:score(x),name:x.n,date:x.d}))):note(EMPTY[t])}
  <h2 id="imh">Import your games</h2><p class="cap">On your Mac, open <a style="color:inherit" target="_blank" rel="noopener" href="https://library.playstation.com/">library.playstation.com</a>, sign in and choose Purchased. Select everything (⌘A), copy it, and paste it here. You can paste more than once.</p>
  <details><summary>More than one page? Collect them all</summary><p class="cap">The helper is a bookmark that turns the pages for you and reads the names. It never sees your password or sign-in. Sony’s terms ban unauthorised software, so using it carries a small risk to your account.</p>
  <ol class="steps"><li><button class="btn" id="imcopy">Copy the helper</button></li><li>In Safari on your Mac, press ⌘D and save any page to Favourites.</li><li>Choose Bookmarks, then Edit Bookmarks. Right-click the new one, choose Edit Address, paste, and press Return.</li><li>Open the Purchased page, then click that bookmark.</li><li>When it says Finished, press Copy list and paste it below.</li></ol></details>
  <textarea id="imtext" aria-label="Your game list" placeholder="Paste your list here, one game per line"></textarea><div class="bar" style="margin-top:8px"><button class="btn pri" id="imgo">Find my games</button><button class="btn" id="imfile">Choose a text file</button><input type="file" id="imf" accept=".txt,.csv,text/plain,text/csv" hidden></div>
  <h2>Backup file</h2><p class="cap">One file holds your films, TV and games. To sync them automatically, set up Google Drive under My lists, in Films &amp; TV.</p><div class="bar"><button class="btn" id="gexp">Save a backup</button><button class="btn" id="gimp">Restore a backup</button></div>`}

// The bottom bar, and the two small switches that go with it
function tabs(){const tab=GU.mode==='next'?'next':(GU.mode==='watch'?U.view!=='new':GU.view==='mine')?'lists':GU.mode;
  document.querySelectorAll('[data-tab]').forEach(b=>b.dataset.tab===tab?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current'));
  $('#lsub').hidden=tab!=='lists';$('#gsub').hidden=tab!=='play';
  document.querySelectorAll('[data-lsub]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.lsub===(GU.mode==='play'?'games':U.view==='record'?'record':'films')));
  document.querySelectorAll('[data-gv]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.gv===GU.view))}
function lists(which){U.lists=which;saveU();if(which==='games'){GU.view='mine';Play.mode('play')}else{view(which==='record'?'record':'list');Play.mode('watch');list();if(which==='record')fetchGames()}}
function render(){
  tabs();
  document.body.classList.toggle('play',GU.mode==='play');document.body.classList.toggle('next',GU.mode==='next');
  if(GU.mode==='next')window.upnext?.();
  if(GU.mode==='watch')window.record?.();
  if(GU.mode!=='play')return;
  const box=$('#gbody');
  if(!G){box.innerHTML=`<h1>Play</h1>${note(loading===404?'PS5 games appear here once the game keys are added in your GitHub repository and the update has run.':loading==='bad'?'The games could not load. Check your connection, then tap Play again.':'Loading games')}`;$('#gfoot').textContent='';return}
  const q=$('#gq')?.value,pasted=$('#imtext')?.value,open=box.querySelector('details')?.open;
  box.innerHTML=GU.view==='new'?fresh():GU.view==='added'?added():mine();
  if(GU.view==='new'){if(q)$('#gq').value=q;results()}
  if(pasted&&$('#imtext'))$('#imtext').value=pasted;
  if(open&&box.querySelector('details'))box.querySelector('details').open=true;
  $('#gfoot').innerHTML=`Updated ${new Date(G.updated).toLocaleString('en-GB',{weekday:'long',hour:'2-digit',minute:'2-digit'})}. PS Plus lists from PlayStation. Game data and covers from <a href="https://www.igdb.com/" target="_blank" rel="noopener">IGDB</a>. Critic scores from <a href="https://opencritic.com/" target="_blank" rel="noopener">OpenCritic</a>, or IGDB's critic average until one is found.`}
async function fetchGames(){if(G||loading===true)return;loading=true;render();
  try{await latest('games.json',j=>{G=j;by=Object.fromEntries(G.items.map(x=>[x.id,x]));loading=false;render()})}
  catch(e){loading=e===404?404:'bad';render()}}

// ---- collecting the whole library, 24 games a page
// Saved as a bookmark and run on library.playstation.com. It reads the names on screen and turns the
// pages. It never reads cookies or sign-in details, and sends nothing anywhere.
function collector(){
  if(window.couchRun)return;window.couchRun=true;
  const KEY='couch_games';let got={};try{got=JSON.parse(localStorage.getItem(KEY))||{}}catch{}
  const box=document.createElement('div');box.id='couchbox';
  box.style.cssText='position:fixed;right:16px;bottom:16px;z-index:2147483647;background:#fff;color:#111;padding:14px;border-radius:14px;box-shadow:0 8px 30px #0008;font:15px -apple-system,sans-serif;width:280px';
  const say=document.createElement('div'),copy=document.createElement('button'),stop=document.createElement('button');
  copy.textContent='Copy list';stop.textContent='Close';
  for(const b of[copy,stop])b.style.cssText='margin:10px 8px 0 0;padding:8px 14px;border-radius:99px;border:1px solid #999;background:#eee;color:#111;font:inherit;cursor:pointer';
  box.append(say,copy,stop);document.body.append(box);
  const head=()=>document.body.innerText.match(/Purchased\s*\(\s*([\d,]+)\s*[-–]\s*([\d,]+)\s+of\s+([\d,]+)\s*\)/i);
  const num=s=>+s.replace(/,/g,'');
  // A name is the line above its PS4 or PS5 badge
  const read=n=>{const l=document.body.innerText.split('\n').map(s=>s.trim()).filter(Boolean),from=l.findIndex(s=>/^Purchased\s*\(/i.test(s)),out=[];
    for(let i=from+2;i<l.length&&out.length<n;i++){const m=l[i].match(/^(?:PS[345]|PS ?Vita)(?![\w])(.*)$/i);if(!m)continue;const name=l[i-1];
      if(/^(all|filter|ps ?[345].*|.*ps ?plus)$/i.test(name))continue;
      out.push([name,/ps ?plus/i.test(m[1])||/^\W*ps ?plus$/i.test(l[i+1]||'')?1:0])}
    return out};
  const next=page=>{const els=[...document.querySelectorAll('button,a,[role=button]')].filter(e=>!box.contains(e)&&!e.disabled&&e.getAttribute('aria-disabled')!=='true'&&e.offsetParent!==null);
    const label=e=>[e.getAttribute('aria-label'),e.getAttribute('title'),e.getAttribute('data-qa')].join(' ');
    const b=els.find(e=>/\bnext\b|[-_#]next/i.test(label(e)))||els.find(e=>/^(next( page)?|›|>|»)$/i.test(e.innerText.trim()))||els.find(e=>e.innerText.trim()===String(page+1));
    if(b)b.click();return!!b};
  let seen='',done='',waited=0,asked=false,finished=false;
  const show=(total,note)=>say.textContent=`Couch: ${Object.keys(got).length} of ${total} names collected. ${note}`;
  const tick=()=>{const m=head();if(!m){say.textContent='Couch: open the Purchased tab of your Game Library.';return}
    const a=num(m[1]),b=num(m[2]),total=num(m[3]),list=read(b-a+1),sig=m[1]+'|'+list.join();
    // Take a page once it has stopped changing
    if(list.length&&sig!==seen){seen=sig;waited=0;return}
    if(list.length&&sig!==done&&list.join()!==done.split('|')[1]){done=sig;waited=0;asked=false;
      for(const[n,p]of list)got[n]=p;try{localStorage.setItem(KEY,JSON.stringify(got))}catch{}
      finished=b>=total;if(finished){show(total,'Finished. Press Copy list, then paste into Couch.');return}
      asked=!next(Math.ceil(b/(b-a+1>0&&b<total?b-a+1:24)));show(total,asked?'Press the next page arrow yourself, and I will keep collecting.':'Turning the pages. Keep this window open.');return}
    if(!finished&&++waited===8)show(total,'Press the next page arrow yourself, and I will keep collecting.')};
  const timer=setInterval(tick,900);show('?','Starting.');
  copy.onclick=()=>{const t=Object.entries(got).map(([n,p])=>p?n+'\tPS Plus':n).join('\n');
    const by_hand=()=>{const a=document.createElement('textarea');a.value=t;a.style.cssText='width:100%;height:120px';box.append(a);a.select()};
    navigator.clipboard?navigator.clipboard.writeText(t).then(()=>copy.textContent='Copied',by_hand):by_hand()};
  stop.onclick=()=>{clearInterval(timer);box.remove();window.couchRun=false};
}
const BOOKMARK=()=>'javascript:'+encodeURIComponent('('+collector+')()');

// ---- importing the games you own from a pasted list
// Sony, shops and people write the same game differently: drop marks, platforms, prices and edition names
const pname=s=>tidy(String(s).replace(/[™®©]/g,'').replace(/[£€$] ?\d+([.,]\d\d)?/g,'').replace(/\((?:full game|game|ps[45][^)]*|\d{4}|playstation[^)]*)\)/gi,'')
  .replace(/\bPS4\b\s*(?:&|and|\+|\/|,)\s*\bPS5\b|\b(?:for )?PS[45]™?\b(?: (?:version|edition))?/gi,'').replace(/&/g,' and '))
  .replace(/ (?:(?:standard|deluxe|digital deluxe|ultimate|complete|definitive|gold|game of the year|goty|cross gen|launch|digital) )?edition$/,'').trim();
// Words from the page around the list
const PP=/^\W*ps ?plus$/i;
const NOISE=/^(\W*ps ?plus|download to console|download|downloaded|purchased \(.*\)|purchased|game library|library|recently played|my games|sort|sort by.*|filter.*|search|ps[345]|ps vita|playstation( store| network| plus)?|store|home|sign (in|out)|full game|game|free|add to (library|cart)|install|play|trophies|\d[\d\s/:.,-]*|page \d+.*|next|previous|all|date.*|total.*|order.*|transaction.*|wallet.*)$/i;
function match(text){const by_=new Map();
  for(const x of [...G.items].sort((a,b)=>(a.id<0)-(b.id<0)||(a.ps4||0)-(b.ps4||0)||b.pop-a.pop))for(const k of[tidy(x.n),pname(x.n)])if(k&&!by_.has(k))by_.set(k,x);
  const keys=[...by_.keys()].filter(k=>k.length>5).sort((a,b)=>b.length-a.length);
  const sure=new Map(),maybe=new Map(),none=new Map();
  let last=null;
  for(const line of text.split(/[\r\n]+/)){const pp=line.split('\t').some(c=>PP.test(c.trim()));if(PP.test(line.trim())){if(last)last.pp=1;continue}
    const cells=line.split(/\t|;|","|,(?=")/).map(c=>c.replace(/^["'\s]+|["'\s]+$/g,'')).filter(c=>c&&!NOISE.test(c));if(!cells.length)continue;
    const hit=cells.map(c=>by_.get(tidy(c))||by_.get(pname(c))).find(Boolean);
    if(hit){sure.set(hit.id,last={x:hit,from:cells[0],pp:pp?1:0});continue}
    const c=cells.find(v=>/\p{L}{2}/u.test(v));if(!c||c.length>90)continue;const n=pname(c),k=n&&keys.find(k=>n.startsWith(k+' '));
    if(k)maybe.set(by_.get(k).id,last={x:by_.get(k),from:c,pp:pp?1:0});else if(n)none.set(n,last={name:c,pp:pp?1:0})}
  for(const id of sure.keys())maybe.delete(id);
  return{sure:[...sure.values()],maybe:[...maybe.values()],none:[...none.values()]}}
// A game Couch doesn't list is kept by its name, under a number of its own
const ownId=n=>{let h=0;for(const c of pname(n))h=(h*31+c.charCodeAt(0))%1e9;return-(9e9+h)};
let found_=null;
const tick=(on,v,name,small)=>`<label class="imp"><input type="checkbox" data-im="${v}" ${on?'checked':''}><span>${E(name)}${small?`<small>${E(small)}</small>`:''}</span></label>`;
function review(text){if(!G){alert('The games are still loading. Try again in a moment.');return}
  const f=found_=match(text),have=a=>[a.pp?'PS Plus':'',entry(a.x.id).own?'Already in your library':''].filter(Boolean).join(', ');
  if(!f.sure.length&&!f.maybe.length&&!f.none.length){alert('No game names found. Paste one game per line.');return}
  $('#imbody').innerHTML=`<p class="count">${f.sure.length} matched${f.maybe.length?`, ${f.maybe.length} to check`:''}${f.none.length?`, ${f.none.length} not found`:''}</p>
  ${f.sure.map((a,i)=>tick(1,'sure:'+i,a.x.n,have(a))).join('')}
  ${f.maybe.length?`<h2>Is this the one?</h2><p class="cap">Tick the ones that are right.</p>${f.maybe.map((a,i)=>tick(0,'maybe:'+i,a.x.n,'You pasted: '+a.from+(a.pp?', PS Plus':''))).join('')}`:''}
  ${f.none.length?`<h2>Not found</h2><p class="cap">Often older PS4 games. Tick any that are games to add them by name.</p>${f.none.length>1?'<button class="btn" id="imall">Tick all of these</button>':''}${f.none.map((a,i)=>tick(0,'none:'+i,a.name,a.pp?'PS Plus':'')).join('')}`:''}`;
  counted();$('#imd').showModal();$('#imbody').scrollTop=0}
const ticked_=()=>[...document.querySelectorAll('[data-im]:checked')].map(e=>e.dataset.im.split(':'));
function counted(){const n=ticked_().length;$('#imadd').textContent=n?`Add ${n} to your games`:'Nothing ticked';$('#imadd').disabled=!n}
function addOwned(){const now=Date.now(),l=ticked_();
  for(const[kind,i]of l){const a=found_[kind][+i],x=kind==='none'?{id:ownId(a.name),n:a.name,c:'',d:''}:a.x,was=GL[x.id];
    // A game you have bought stays bought, whatever PS Plus also says
    GL[x.id]={s:'',i:0,r:0,...was,own:1,pp:a.pp&&!(was?.own&&!was.pp)?1:0,t:was?.t||now,m:now,x:{n:x.n,c:x.c,d:x.d}}}
  GU.tp=null;GU.tab='own';saveU();saveL();$('#imd').close();if($('#imtext'))$('#imtext').value='';render();alert(`${l.length} game${l.length===1?'':'s'} added.`);scrollTo(0,0)}
document.addEventListener('change',async e=>{if(e.target.dataset?.im)counted();
  if(e.target.id==='imf'&&e.target.files[0]){const t=await e.target.files[0].text();e.target.value='';review(t)}});

// ---- one game
function draw(){const x=game(cur),l=entry(cur),pic=wide(x),btn=(a,v,n)=>`<button class="btn ${a?'pri':''}" ${v} aria-pressed="${!!a}">${n}</button>`;
  $('#gdb').innerHTML=`<div class="banner ${pic?'pic':''}">${pic?`<img src="${E(pic)}" alt="">`:''}<div><div class="t">${E(x.n)}</div><p class="m">${E(meta(x))}</p>${x.g.length?`<p class="m">${E(x.g.join(', '))}</p>`:''}${x.dev?.length?`<p class="m">${E(x.dev.join(' and '))}</p>`:''}${stars(cur)}</div></div>
  ${plusLine(x)}${sq(x)}${say(cur)}
  <div class="act">${btn(l.s==='playing','data-gs="playing"','Playing')}${btn(l.s==='want','data-gs="want"','To play')}${btn(l.s==='finished','data-gs="finished"','Played')}${btn(l.own,'data-gown','I own it')}</div>
  ${l.s==='finished'||l.r?`<div style="margin-top:16px"><span class="lb" style="margin:0">Your rating</span><div class="rate">${[1,2,3,4,5,6,7,8,9,10].map(n=>`<button data-gr="${n}" aria-label="${n} out of 10" aria-pressed="${l.r===n}">${n}</button>`).join('')}</div></div>`:''}
  ${x.sum?`<p>${E(x.sum)}</p>`:''}
  <div class="act">${x.v&&/^[\w-]{6,20}$/.test(x.v)?`<a class="btn" target="_blank" rel="noopener" href="https://www.youtube.com/watch?v=${x.v}">Watch trailer</a>`:''}<a class="btn" target="_blank" rel="noopener" href="${x.pu&&x.pu.startsWith('https://store.playstation.com/')?E(x.pu):'https://store.playstation.com/en-gb/search/'+encodeURIComponent(x.n)}">PlayStation Store</a>${x.ou&&x.ou.startsWith('https://opencritic.com/')?`<a class="btn" target="_blank" rel="noopener" href="${E(x.ou)}">OpenCritic reviews</a>`:''}</div>`}

document.addEventListener('click',e=>{const t=e.target.closest('button');if(!t)return;const d=t.dataset,dlg=$('#gd');
  if(d.tab){if(d.tab==='lists')lists(U.lists||'films');else{if(d.tab==='watch')view('new');if(d.tab==='play'&&GU.view==='mine')GU.view='new';Play.mode(d.tab)}return}
  if(d.lsub){lists(d.lsub);return}
  if(d.gv){GU.view=d.gv;shown=40;undo=null;saveU();render();scrollTo(0,0);return}
  if(d.gk){cur=d.gk;draw();dlg.showModal();$('#gdb').scrollTop=0;return}
  if(d.gi){const[id,v]=d.gi.split(':'),i=entry(id).i===+v?0:+v;undo=i===-1?{id,was:entry(id).i||0,n:game(id).n,tp:JSON.parse(JSON.stringify(GU.tp||null))}:null;change(id,l=>l.i=i)}
  else if('gundo'in d){const u=undo;undo=null;GU.tp=u.tp;saveU();change(u.id,l=>l.i=u.was)}
  else if(d.gs){change(cur,l=>{l.s=l.s===d.gs?'':d.gs;if(l.s&&l.i===-1)l.i=0});GU.tp=null;saveU()}
  else if('gown'in d){change(cur,l=>{l.own=l.own?0:1;l.pp=0});GU.tp=null;saveU()}
  else if(d.gr)change(cur,l=>l.r=l.r===+d.gr?0:+d.gr);
  else if(d.gf){GU.show=d.gf;shown=40;saveU()}
  else if(d.gl){GU.tab=d.gl;saveU()}
  else if('gall'in d){shown+=40;results();return}
  else if(t.id==='gexp'){$('#exp').click();return}
  else if(t.id==='gimp'){$('#impf').click();return}
  else if(t.id==='imcopy'){navigator.clipboard.writeText(BOOKMARK()).then(()=>t.textContent='Helper copied',()=>prompt('Copy this:',BOOKMARK()));return}
  else if(t.id==='imjump'){$('#imh').scrollIntoView({behavior:'smooth'});return}
  else if(t.id==='imgo'){review($('#imtext').value);return}
  else if(t.id==='imfile'){$('#imf').click();return}
  else if(t.id==='imadd'){addOwned();return}
  else if(t.id==='imall'){document.querySelectorAll('[data-im^="none:"]').forEach(c=>c.checked=true);counted();return}
  else return;
  if(dlg.open)draw();if(G)render()});
document.addEventListener('change',e=>{if(e.target.id==='gsort'){GU.ls=e.target.value;saveU();render()}});
let timer;document.addEventListener('input',e=>{if(e.target.id!=='gq'||!G)return;clearTimeout(timer);timer=setTimeout(()=>{shown=40;results()},150)});
render();if(GU.mode!=='watch'||U.view==='record')fetchGames();
})();
