/* ===== Hit & Blow: オンライン対戦(フロアで同時に) と ひとりで練習 =====
   見た目はノート風(ペーパーゲームシリーズ。2026-12-18〜)。線や丸の部品は paper.js(PP)
   データの場所(Firebase Realtime Database)
   hitblow-rooms/<部屋コード>   … 部屋のようす(部屋の人が読める)
     state: lobby(待ちあい) / game(試合中) ・ n: けた数 ・ round: 何回目の試合か
     players/<uid>: {name, joined}(先に入った人がホスト。8人まで)
     fs/<A〜D>: {a, b} … 待ちあいのフロアの席
     fn/<A〜D>: 3 か 4 … フロアごとのけた数(ホストが待ちあいで選ぶ。ないときは n)
     fl/<A〜D>: フロアごとの試合
       state: set(数字を決める) → play(対戦) → end(結果)
       a, b: 対戦する2人 / n: このフロアのけた数 / nm: 名前 / ready/<uid>: 数字を決めた / first: 先攻 / turn: いまの番
       guesses/<id>: {by, g, t, h, b} … コールと、その判定
       typing/<uid>: 入力中の数字(対戦中だけ)
       last: 先攻が当てたとき、その人(後攻に最後のチャンス)
       winner: 勝った人の uid、または 'draw' / ff: 不戦勝 / reveal/<uid>: 終わったあとに見せる数字
       memo/<uid>: 試合が終わったら送るメモ(例 "1x3x7o"。✕=x ○=o。なければ "-")。結果の画面で、みんなに見せる(感想戦)。試合中は送らない
   hitblow-secrets/<部屋コード>/<uid> … ひみつの数字(本人しか読めない)
   判定は、数字を持っている本人のスマホが行う(相手に数字を見せないため) */

/* 小さな道具 */
const $=id=>document.getElementById(id),app=$('app');
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const LS={
  get(k){try{return localStorage.getItem(k)}catch(e){return null}},
  set(k,v){try{localStorage.setItem(k,v)}catch(e){}},
  del(k){try{localStorage.removeItem(k)}catch(e){}}};
const LOGO='Hit <i>&amp;</i> Blow';
/* 最初の画面は説明の段に「遊び方を見る」があるので、下のリンクに遊び方を入れない(2026-11-25) */
const FOOT_HOME=`<p class="foot"><a href="${sitePath('/')}">${T("Muddy's Games トップ")}</a>・<a href="${sitePath('/privacy.html')}">${T('プライバシーポリシー')}</a></p>`;

/* 判定: 数字も場所も同じ=ヒット、数字だけ同じ=ブロー */
function judge(secret,guess){
  let h=0,b=0;
  for(let i=0;i<guess.length;i++){if(guess[i]===secret[i])h++;else if(secret.includes(guess[i]))b++}
  return{h,b}}
/* 0〜9 から、重ならずに n こ(ひとりで練習の答え) */
function randomNum(n){
  const d=[...'0123456789'];
  for(let i=d.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[d[i],d[j]]=[d[j],d[i]]}
  return d.slice(0,n).join('')}
const valid=(s,n)=>typeof s==='string'&&s.length===n&&/^\d+$/.test(s)&&new Set(s).size===n;

/* 自分(id はログインできたら uid に変わる) */
const me={id:Math.random().toString(36).slice(2,10),name:LS.get('hb-name')||''};

/* ゲームの状態
   db, ref, sref: Firebase、いまの部屋、自分のひみつの数字の場所
   room: 部屋のデータ / code: 部屋コード / mySecret: 自分のひみつの数字
   judged: もう判定したコール / cur: 入力中の数字(マスごと) / sel: 選んでいるマス(-1 = 選んでいない) / memo: 0〜9 のメモ
   pmemo: 場所のメモ(□ごとの数字) / psel: 選んでいる□ / onType: 入力が変わったときに呼ぶ(相手に入力中を見せる) / lastTyped: 最後に送った入力中
   round: 画面が知っている試合の回 / solo: ひとりで練習のデータ / redraw: いまの画面をもう一度描く関数
   odSet: 切断したら消す設定をした / startedRound: ホストが試合を始めた回 / sending: コールを送っている / memoSent: メモを送ったフロア */
let db=null,ref=null,sref=null,room=null,code='',mySecret='',judged={},cur=[],sel=-1,memo={},pmemo=[],psel=-1,onType=null,lastTyped='',round=null,solo=null,odSet=false,startedRound=-1,sending=false,redraw=null,memoSent='';
/* 演出: fxQ 出す順番待ち / fxOn 出している / fxClose いま出しているものを閉じる / fxSticky タップするまで消えない(サドンデス) / fxSeen もう演出したコール(null = まだ数えていない) */
let fxQ=[],fxOn=false,fxClose=null,fxSticky=false,fxSeen=null;

/* 部屋の人(入った順)と、ホスト(いちばん先に入った人) */
const plist=()=>Object.entries((room&&room.players)||{}).sort((a,b)=>(a[1].joined||0)-(b[1].joined||0));
const isHost=()=>{const p=plist();return p.length>0&&p[0][0]===me.id};
/* 人の色: 入った順に PP.COLORS(紫は使わない)。部屋にいない人は uid から決める */
const colorOf=u=>{const i=plist().findIndex(([id])=>id===u);return PP.COLORS[(i>=0?i:PP.hash(u||'?'))%PP.COLORS.length]};
const nameTag=(u,f)=>`<span style="color:${colorOf(u)}">${esc(pname(u,f))}</span>`;

/* ひみつの数字をかくす(タップで切りかえ。かくしたら、もう一度タップするまでかくれたまま。次の試合でも) */
const hidden=()=>LS.get('hb-hide')==='1';
function bindHide(){app.querySelectorAll('[data-hide]').forEach(b=>b.onclick=()=>{LS.set('hb-hide',hidden()?'0':'1');redraw&&redraw()})}

/* メモを送る形にする / もどす。 {1:'x',7:'o'} ⇔ "1x7o" */
const encMemo=m=>Object.keys(m).sort().filter(d=>m[d]).map(d=>d+m[d]).join('')||'-';
const decMemo=s=>{const o={};String(s||'').replace(/(\d)([xo])/g,(x,d,v)=>{o[d]=v});return o};

/* ===== 入力の部品 ===== */

/* 数字ボタン。同じ数字は2回押せない。canOk=false なら OK だけ押せない(相手の番に先に打っておける)
   上のマスをタップすると、そのマスを選べる(もう一度タップで外れる)。数字は選んだマスに入り、次の空いているマスへ進む。
   マスを選んでいなければ、左から順に入る */
const curStr=()=>cur.join('');
const curFull=n=>Array.from({length:n},(_,i)=>cur[i]).every(Boolean);
function drawPad(n,onOk,canOk=true){
  const el=$('pad');if(!el)return;
  const free=Array.from({length:n},(_,i)=>i).filter(i=>!cur[i]);
  const act=sel>=0?sel:(free[0]??-1),okOn=canOk&&curFull(n);
  const slot=i=>`<button class="box slot" data-i="${i}">${i===act?PP.rectSvg(PP.MAIN,3.2,'#ece3fd','','s'+i):PP.rectSvg(PP.INK,2,'#fff','','s'+i)}<span>${esc(cur[i]||'')}</span></button>`;
  const key=k=>{
    if(k==='ok')return `<button class="box key ${okOn?'okon':'used'}" data-k="ok">${okOn?PP.rectSvg(PP.MAIN,2.8,'none','','kok'):PP.rectSvg('#b3b9c6',1.8,'#f1f0ec','','kok')}<span>OK</span></button>`;
    const used=k!=='del'&&cur.includes(k);
    return `<button class="box key ${used?'used':''} ${memo[k]==='x'?'mx':''}" data-k="${k}">${used?PP.rectSvg('#c3c8d2',1.8,'#f1f0ec','','k'+k):PP.rectSvg(PP.INK,1.8,'#fff','','k'+k)}<span>${k==='del'?'⌫':k}</span></button>`};
  el.innerHTML=`<div class="slots">${Array.from({length:n},(_,i)=>slot(i)).join('')}</div>
<div class="keys">${['1','2','3','4','5','6','7','8','9','del','0','ok'].map(key).join('')}</div>`;
  el.querySelectorAll('.slot').forEach(b=>b.onclick=()=>{const i=+b.dataset.i;sel=sel===i?-1:i;drawPad(n,onOk,canOk)});
  el.querySelectorAll('.key').forEach(b=>{
    const k=b.dataset.k;
    if(k==='ok')b.disabled=!okOn;
    else if(k==='del')b.disabled=!cur.some(Boolean);
    else b.disabled=act<0||cur.includes(k);
    b.onclick=()=>{
      if(k==='ok'){const v=curStr();cur=[];sel=-1;drawPad(n,onOk,false);onType&&onType(n);onOk(v);return}
      if(k==='del'){
        /* 選んだマスに数字があればそれを消す。なければ、いちばん右の数字を消す */
        if(sel>=0&&cur[sel])cur[sel]='';
        else{const j=cur.map((d,i)=>d?i:-1).filter(i=>i>=0).pop();if(j!=null){cur[j]='';if(sel>=0)sel=j}}}
      else{
        cur[act]=k;
        /* 次の空いているマスへ(右へ探して、なければ左から) */
        const nx=[...Array(n).keys()].map(d=>(act+1+d)%n).find(i=>!cur[i]);
        sel=sel>=0&&nx!=null?nx:-1}
      drawPad(n,onOk,canOk);onType&&onType(n)}})}

/* メモ: タップするたびに ✕(ない) → ○(あるかも) → なし。自分のコールの記録にも出す
   場所のメモ: □をタップして選ぶ → 0〜9 を押すと、その□に入る。数字が入っている□をタップすると空になる */
const memoHTML=n=>`<div class="paper memo"><div class="pm"><span class="lb">${T('場所のメモ')}</span>${Array.from({length:n},(_,i)=>`<button class="box pbox" data-p="${i}">${PP.rectSvg(i===psel?PP.MAIN:pmemo[i]?PP.INK:'#8a93a6',i===psel?2.6:1.6,i===psel?'#ece3fd':'#fff',pmemo[i]||i===psel?'':'4 4','p'+i)}<span>${esc(pmemo[i]||'')}</span></button>`).join('')}</div>
<div class="ds">${[...'0123456789'].map(d=>`<button class="box dg ${memo[d]==='x'?'x':''}" data-d="${d}">${memo[d]==='o'?PP.ring(PP.INK,'m'+d,2):''}<span>${d}</span>${memo[d]==='x'?PP.strike('m'+d):''}</button>`).join('')}</div>
${psel>=0?`<div class="mtip">${T('入れたい数字を押してね(□をもう一度押すとやめる)')}</div>`:''}</div>`;
function bindMemo(){
  const box=app.querySelector('.memo');if(!box)return;
  box.querySelectorAll('.pbox').forEach(b=>b.onclick=()=>{
    const i=+b.dataset.p;
    if(pmemo[i]){pmemo[i]='';psel=-1}else psel=psel===i?-1:i;
    redraw&&redraw()});
  box.querySelectorAll('.dg').forEach(b=>b.onclick=()=>{
    const d=b.dataset.d;
    if(psel>=0){
      /* 同じ数字がほかの□にあれば、そちらは空にする */
      pmemo.forEach((x,i)=>{if(x===d)pmemo[i]=''});
      pmemo[psel]=d;psel=-1}
    else memo[d]=memo[d]==='x'?'o':memo[d]==='o'?'':'x';
    redraw&&redraw()})}

/* コールの記録の行(新しいものが上)。mm: メモ(✕ はペンの線、○ はヘンテコ丸を数字に重ねる。数字の場所は動かない)
   typ: 相手が入力中の数字(まだ入れていないマスは _ )。あれば、いちばん上に出す / n: けた数(当てた行に花丸) */
function rowsHTML(list,mm,typ,n){
  const dig=c=>{const k=mm&&mm[c];return `<span class="d ${k==='x'?'x':''}">${esc(c)}${k==='o'?PP.circ('c'+c):k==='x'?PP.strike('x'+c):''}</span>`};
  const ty=typ?`<div class="r ty"><span class="i">${list.length+1}</span>${[...typ].map(c=>`<span class="d">${c==='_'?'＿':esc(c)}</span>`).join('')}<small>${T('入力中…')}</small></div>`:'';
  const rows=list.map((g,i)=>[i,g]).reverse().map(([i,g])=>`<div class="r"><span class="i">${i+1}</span>${[...String(g.g)].map(dig).join('')}${g.h==null?`<span class="wt">${T('判定中…')}</span>`
    :`<span class="h ${g.h?'':'z'}">${g.h}H</span>${g.h===n?PP.hanaSmall():`<span class="b ${g.b?'':'z'}">${g.b}B</span>`}`}</div>`).join('');
  return ty+rows||`<div class="none">${T('まだありません')}</div>`}
/* 2人の記録(線で左右に分ける) */
function twoHTML(f,o){
  const col=(u,list,mm,label)=>`<div class="col"><div class="ch">${PP.seal(colorOf(u),pname(u,f))}<span style="color:${colorOf(u)}">${label}</span></div>${rowsHTML(list,mm,typOf(f,u),flN(f))}</div>`;
  return `<div class="two hd2 ${o.big?'big':''} ${flN(f)===4?'n4':''}">${col(f.a,o.ga,o.mmA,o.la)}${col(f.b,o.gb,o.mmB,o.lb)}</div>`}

/* ===== 演出: コールの結果を、テープではった紙で出す =====
   どの数字がヒットかは見せない(答えが分かってしまうため)。数だけ出す */
function showFx(o){fxQ.push(o);if(!fxOn)nextFx();else if(fxSticky&&fxClose)fxClose()}
function nextFx(){
  const o=fxQ.shift();
  if(!o){fxOn=false;fxClose=null;fxSticky=false;return}
  fxOn=true;fxSticky=!!o.sticky;
  const el=document.createElement('div');
  if(o.ov){el.id='ov';el.innerHTML=o.ov}
  else{
    const win=o.h===o.n,miss=!o.h&&!o.b;
    el.id='fx';
    const who=o.who==null?`<span>${T('あなたのコール')}</span>`:`${PP.seal(o.c,o.who)}<span>${T('{n}のコール',{n:`<span style="color:${o.c}">${esc(o.who)}</span>`})}</span>`;
    el.innerHTML=`<div class="fxp ${win?'win':''}"><div class="fw">${who}</div><div class="fn2">${esc(o.g)}</div>
<div class="fl2 fh ${o.h?'':'z'}">${o.h} HIT!${o.h&&!win?PP.marker('#ffb3ac','fxh'):''}${win?PP.hana(320,140,14,10,PP.RED,3.6):''}</div>
${win?'':`<div class="fl2 fb ${o.b?'':'z'}">${o.b} BLOW!${o.b?PP.marker('#ffd84a','fxb'):''}</div>`}
${win?`<div class="fs">${T('正解！')}</div>`:miss?`<div class="fs">${T('ハズレ…')}</div>`:''}</div>${win?PP.confetti():''}`}
  document.body.appendChild(el);
  let done=false;
  const close=()=>{if(done)return;done=true;fxClose=null;el.classList.add('out');setTimeout(()=>{el.remove();nextFx()},250)};
  fxClose=close;el.onclick=close;
  if(!o.sticky)setTimeout(close,o.ms||(o.h===o.n?2800:1600))}

/* ===== ホーム ===== */
/* 戻るボタンの確認(backguard.js): 最初の画面は「ホームに戻りますか？」、ロビーは「ルームから出ますか？」、
   ゲーム中は「ゲームをやめますか？」(練習は最初の画面へ、対戦は部屋を出る。試合中なら相手の不戦勝) */
function guard(lv,fn){if(window.BackGuard)BackGuard.set(lv,fn)}
function home(err){
  guard('home');
  room=null;solo=null;cur=[];sel=-1;redraw=null;
  const n=LS.get('hb-n')||'3',on=!!db,b3=LS.get('hb-best3')||'-',b4=LS.get('hb-best4')||'-';
  app.innerHTML=`<div class="langtabs">${LANGS.map((l,i)=>`<button class="t${i+1} ${l===LANG?'on':''}" data-lang="${l}">${LANG_NAMES[l]}</button>`).join('')}</div>
<div class="logo"><b>${LOGO}</b>${PP.doodle()}</div>
<p class="tag">${T('相手のひみつの数字を、先に当てたほうが勝ち！')}</p>
<div class="f"><label for="nm">${T('なまえ')}</label><span class="uline"><input id="nm" maxlength="8" autocomplete="off" value="${esc(me.name)}">${PP.uline('u1')}</span></div>
<button id="mk" class="btn main wide mb" ${on?'':'disabled'}><span>${T('部屋を作る')}</span></button>
<div class="f"><label for="cd">${T('部屋コード')}</label><span class="uline"><input id="cd" inputmode="numeric" maxlength="4" autocomplete="off" placeholder="${T('{n}けた',{n:4})}" value="${esc(LS.get('hb-room')||'')}">${PP.uline('u2')}</span><button id="jn" class="btn sm" ${on?'':'disabled'}><span>${T('入室する')}</span></button></div>
<div class="err" id="er">${esc(err||'')}</div>
<h3 class="dash">${T('ひとりで練習')}</h3>
<div class="row"><div class="pick">${['3','4'].map(v=>`<button class="dg2" data-n="${v}">${T('{n}けた',{n:v})}${v===n?PP.ring(PP.MAIN,'n'+v,2.2):''}</button>`).join('')}</div><span class="best">${T('ベスト: 3けた {a}回 / 4けた {b}回',{a:esc(b3),b:esc(b4)})}</span></div>
<button id="so" class="btn wide"><span>${T('はじめる')}</span></button>
<div class="paper about"><h2>${T("Hit & Blow とは")}</h2>
<p><span class="hb h">${T('ヒット')}</span>${T('… 数字も場所も同じ')}</p><p><span class="hb b">${T('ブロー')}</span>${T('… 数字は同じで、場所がちがう')}</p>
<p>${T("相手が決めたひみつの数字を、「ヒット」と「ブロー」のヒントをたよりに当てる数字当て対戦です。数字は3けたと4けたから選べます。1つの部屋に8人まで入れて、ひとりでの練習もできます。")}</p>
<p><a href="${sitePath('/howto-hitblow.html')}">${T('📖 遊び方を見る →')}</a></p></div>${FOOT_HOME}`;
  /* 言語の切りかえ: 入力中のなまえを覚えてから読みこみ直す(i18n.js) */
  langSwitchInit(()=>{const v=$('nm').value.trim();if(v)LS.set('hb-name',v)});
  app.querySelectorAll('.dg2').forEach(b=>b.onclick=()=>{const v=$('nm').value.trim();if(v)me.name=v;
    LS.set('hb-n',b.dataset.n);const cd=$('cd').value;home(err);$('cd').value=cd});
  $('mk').onclick=()=>enter(true);
  $('jn').onclick=()=>enter(false);
  $('so').onclick=()=>{const v=$('nm').value.trim();if(v){me.name=v;LS.set('hb-name',v)}startSolo()}}

/* ===== ひとりで練習(コンピューターが決めた数字を当てる) =====
   done: 当てた / gave: こうさんした(答えを見た。ベストには入れない) / ask: 「答えを見ますか？」を出している */
function startSolo(){
  const n=+(LS.get('hb-n')||3);
  solo={n,secret:randomNum(n),list:[],done:false,best:false,gave:false,ask:false};memo={};pmemo=[];psel=-1;cur=[];sel=-1;drawSolo()}
function drawSolo(){
  guard('game',()=>home());redraw=drawSolo;
  const s=solo,end=s.done||s.gave,bst=LS.get('hb-best'+s.n);
  const fus=s.done?`<span class="fus" style="background:#fff3a6">${T('正解！')}</span>`:s.gave?`<span class="fus" style="background:#e3e5ea">${T('こうさん')}</span>`:`<span class="fus">${T('▶ {n}回目',{n:s.list.length+1})}</span>`;
  const rec=`<div class="rec"><div class="rh">${T('あなたのコール')}</div>${rowsHTML(s.list,memo,'',s.n)}</div>`;
  const btns=`<div class="btns"><button id="ag" class="btn main"><span>${T('もう一回')}</span></button><button id="bk" class="btn s"><span>${T('もどる')}</span></button></div>`;
  let body;
  if(s.done)body=`<div class="paper res"><div class="ok"><span>${T('正解！')}</span>${PP.hana(170,70,17,4,PP.RED,2.6)}</div><div class="ans">${esc(s.secret)}</div><div class="rc">${T('{n}回で当てた！',{n:`<b>${s.list.length}</b>`})}</div>${s.best?`<div class="stamp">${LANG==='ja'?'ベスト<br>更新！':T('ベスト更新！')}</div>`:''}${btns}</div>${rec}`;
  else if(s.gave)body=`<div class="paper res gv"><div class="ttl">${T('こうさん…')}</div><div class="rc" style="margin-top:10px">${T('答えは')}</div><div class="ans">${esc(s.secret)}</div><div class="rc">${T('{n}回コールしました',{n:s.list.length})}</div>${btns}</div>${rec}`;
  else body=`<div id="pad"></div>${memoHTML(s.n)}${rec}<div class="soloft"><button id="bk" class="btn xs"><span>${T('やめる')}</span></button><button id="gu" class="btn xs"><span>${T('こうさん')}</span></button></div>
${s.ask?`<div class="dim" id="dm"></div><div class="paper ask">${T('答えを見ますか？')}<small>${T('見ると、この問題はおしまいです')}</small><div class="btns" style="margin-top:18px"><button id="ay" class="btn"><span>${T('はい')}</span></button><button id="an" class="btn"><span>${T('いいえ')}</span></button></div></div>`:''}`;
  app.innerHTML=`<div class="hd"><div class="lg">${LOGO}</div></div>
<div class="sub"><span>${T('ひとりで練習・{n}けた',{n:s.n})}${bst?`<span class="best2">${T('ベスト {n}回',{n:esc(bst)})}</span>`:''}</span>${fus}</div>${body}`;
  $('bk').onclick=()=>home();
  if(end){$('ag').onclick=startSolo;return}
  $('gu').onclick=()=>{s.ask=true;drawSolo()};
  if(s.ask){$('ay').onclick=()=>{s.ask=false;s.gave=true;drawSolo()};$('an').onclick=$('dm').onclick=()=>{s.ask=false;drawSolo()}}
  bindMemo();onType=null;
  drawPad(s.n,g=>{
    const r=judge(s.secret,g);s.list.push({g,...r});
    showFx({who:null,g,h:r.h,b:r.b,n:s.n});
    if(r.h===s.n){
      s.done=true;
      const k='hb-best'+s.n,b=+LS.get(k)||Infinity;
      if(s.list.length<b){LS.set(k,String(s.list.length));s.best=true}}
    drawSolo()})}

/* ===== オンライン: 部屋を作る・入る・出る ===== */

/* フロア: 部屋の中に A〜D の試合の置き場所がある。1フロア2人。ほかの人は観戦 */
const FL=['A','B','C','D'];
/* VF: いま見ているフロア / gone: 抜けた人を見つけた時刻 / gwt: 抜けた人の見直しタイマー
   myJoined: 自分の入室時刻(回線が切れて入り直したときに使う) / readd: 入り直し中 / startedKey: スタートを書いたフロア */
let VF='',gone={},gwt=0,myJoined=0,readd=false,startedKey='';
const pname=(id,f)=>(room&&room.players&&room.players[id]&&room.players[id].name)||(f&&f.nm&&f.nm[id])||'？';
const myF=()=>FL.find(F=>room&&room.fl&&room.fl[F]&&(room.fl[F].a===me.id||room.fl[F].b===me.id))||'';
const fend=f=>!!f&&f.state==='end';
const lobN=F=>+((room.fn&&room.fn[F])||room.n||3);   /* 待ちあいで選んでいるけた数 */
const flN=f=>+((f&&f.n)||(room&&room.n)||3);          /* 試合のけた数 */
const actF=()=>{const F=myF();return F&&!fend(room.fl[F])?F:''};
const oppOf=f=>f.a===me.id?f.b:f.a;
const fguesses=f=>Object.entries((f&&f.guesses)||{}).map(([k,v])=>({k,...v})).sort((a,b)=>(a.t||0)-(b.t||0));
const fref=F=>ref.child('fl/'+F);
const seatFull=(fs,F)=>{const s=fs[F]||{},pl=room.players||{};return !!(s.a&&s.b&&pl[s.a]&&pl[s.b])};

/* 部屋に入る(create=true なら新しく作る)。試合中でも観戦で入れる */
async function enter(create){
  const nm=$('nm').value.trim();
  if(!nm){$('er').textContent=T('なまえを入れてね');return}
  me.name=nm;LS.set('hb-name',nm);
  $('mk').disabled=$('jn').disabled=true;
  try{
    let c=$('cd').value.trim();
    if(create){
      /* あいている4けたのコードを探す */
      for(let i=0;i<20;i++){c=String(1000+Math.floor(Math.random()*9000));if(!(await db.ref('hitblow-rooms/'+c).get()).exists())break}}
    else{
      if(!/^\d{4}$/.test(c))throw T('部屋コードは4けたの数字だよ');
      const r=(await db.ref('hitblow-rooms/'+c).get()).val();
      if(!r)throw T('部屋がありません');
      const ps=r.players||{};
      if(!ps[me.id]&&Object.keys(ps).length>=8)throw T('満員です(8人まで)')}
    code=c;ref=db.ref('hitblow-rooms/'+c);sref=db.ref('hitblow-secrets/'+c+'/'+me.id);
    if(create)await ref.set({state:'lobby',n:3,round:0});
    const pr=ref.child('players/'+me.id);
    if((await pr.get()).exists())await pr.update({name:me.name});
    else await pr.set({name:me.name,joined:firebase.database.ServerValue.TIMESTAMP});
    myJoined=(await pr.child('joined').get()).val()||Date.now();
    mySecret=(await sref.get()).val()||'';
    LS.set('hb-room',c);LS.set('hb-in','1');odSet=false;judged={};startedKey='';round=null;sending=false;VF='';gone={};readd=false;memoSent='';
    /* 部屋のデータが変わるたびに呼ばれる */
    ref.on('value',s=>{room=s.val();onRoom()});
  }catch(e){
    if(typeof e!=='string')console.warn(e);
    const er=$('er');if(!er)return;
    er.textContent=typeof e==='string'?e:T('つながりませんでした。もう一度ためしてね');
    $('mk').disabled=$('jn').disabled=false}}

/* 部屋から離れたあとの片づけ */
function cleanup(){
  try{ref&&ref.off()}catch(e){}
  ref=null;sref=null;room=null;odSet=false;mySecret='';round=null;fxSeen=null;fxQ=[];VF='';LS.del('hb-in')}/* 番号(hb-room)は入力欄に残す */

/* 読み直したとき: 前に入っていた部屋へ自動で入り直す(自分で出たときは hb-in が消えているので戻らない) */
function autoEnter(){
  if(!db||LS.get('hb-in')!=='1'||!LS.get('hb-room')||!me.name||!$('cd'))return;
  LS.del('hb-in');enter(false)}

/* 退出する。試合中なら相手の不戦勝にする。最後の1人なら部屋ごと消す */
async function leave(){
  const r=ref,s=sref,rm=room,F=actF(),alone=plist().filter(([id])=>id!==me.id).length===0;
  cleanup();home();
  try{await s.remove()}catch(e){}
  try{
    await r.child('players/'+me.id).onDisconnect().cancel();
    if(alone){await r.remove();return}
    if(F){const f=rm.fl[F];await r.child('fl/'+F).update({state:'end',winner:f.a===me.id?f.b:f.a,ff:1})}
    for(const G in (rm&&rm.fs)||{})for(const k in rm.fs[G]||{})if(rm.fs[G][k]===me.id)await r.child('fs/'+G+'/'+k).remove();
    await r.child('players/'+me.id).remove()}catch(e){console.warn(e)}}

/* 部屋のデータが変わったら、いまの場面の画面を出す */
function onRoom(){
  if(!ref)return;
  if(!room){cleanup();return home(T('部屋が閉じました'))}
  /* 回線が切れて消えていたら、自分を入れ直す */
  if(!(room.players&&room.players[me.id])){
    if(!readd){readd=true;ref.child('players/'+me.id).set({name:me.name,joined:myJoined}).then(()=>{readd=false;odSet=false}).catch(()=>{readd=false})}
    return}
  if(!odSet){ref.child('players/'+me.id).onDisconnect().remove();odSet=true}
  /* 新しい試合になったら、前の数字・メモを消す */
  if(round!==room.round){
    if(round!==null){mySecret='';sref.remove().catch(()=>{});judged={};sending=false}
    round=room.round;memo={};pmemo=[];psel=-1;cur=[];sel=-1;lastTyped='';fxSeen=null}
  watchGone();
  if(room.state!=='game'){VF='';return drawLobby()}
  /* 見るフロア: 対戦中は自分のフロア。終わった人と観戦者は選べる */
  const fl=room.fl||{},ks=Object.keys(fl).sort(),a=actF();
  let v=a||VF;if(!fl[v])v=myF()||ks[0]||'';
  if(v!==VF){VF=v;fxSeen=null}
  const F=myF();
  if(F){const f=fl[F];
    if(f.state==='set')driveStart(F,f);
    if(f.state==='play')autoJudge(F,f);
    if(f.state==='end'){
      if(mySecret&&!(f.reveal&&f.reveal[me.id]))fref(F).child('reveal/'+me.id).set(mySecret);
      /* 試合が終わったら、自分のメモを送る(感想戦用。試合中は送らない) */
      const key=room.round+F;
      if(memoSent!==key&&!(f.memo&&f.memo[me.id])){memoSent=key;fref(F).child('memo/'+me.id).set(encMemo(memo)).catch(()=>{memoSent=''})}}}
  if(fl[VF])checkFx(VF,fl[VF]);
  drawGame()}

/* 接続が切れた人を待つ時間: 60秒(全ゲーム共通のルール。2026-11-25) */
const GONE_WAIT=60000;
/* 抜けた人: 60秒待って戻らなければ、試合の相手が不戦勝にする。待ちあいの席はホストが空ける */
function watchGone(){
  const pl=room.players||{},now=Date.now();let wait=false;
  const miss=u=>{if(!u||pl[u]){delete gone[u];return false}gone[u]=gone[u]||now;if(now-gone[u]<GONE_WAIT){wait=true;return false}return true};
  if(room.state==='game'){
    for(const F in room.fl||{}){const f=room.fl[F];if(fend(f))continue;
      if(f.a===me.id||f.b===me.id){const o=oppOf(f);if(miss(o))fref(F).update({state:'end',winner:me.id,ff:1})}
      else if(isHost()&&miss(f.a)&&miss(f.b))fref(F).update({state:'end',winner:'draw',ff:1})}}
  else if(isHost()){for(const F in room.fs||{})for(const k in room.fs[F]||{})if(miss(room.fs[F][k]))ref.child('fs/'+F+'/'+k).remove()}
  if(wait&&!gwt)gwt=setTimeout(()=>{gwt=0;if(ref&&room)onRoom()},GONE_WAIT+200)}

/* ===== オンライン: 画面 ===== */

/* 待ちあい: フロアの席を選ぶ */
function drawLobby(){
  guard('room',leave);redraw=drawLobby;
  const host=isHost(),pl=room.players||{},fs=room.fs||{},ready=FL.filter(F=>seatFull(fs,F)),hid=(plist()[0]||[])[0],ps=plist();
  const seat=(F,k,u)=>{const on=!!(u&&pl[u]);
    if(!on)return `<button class="box seat e" data-f="${F}" data-k="${k}">${PP.rectSvg('#8a93a6',1.5,'#fff9','5 4','e'+F+k)}<span>${T('空き')}</span></button>`;
    const mine=u===me.id;
    return `<button class="box seat" data-f="${F}" data-k="${k}" ${mine?'':'disabled'}>${PP.rectSvg(mine?PP.MAIN:PP.INK,mine?2.6:1.7,mine?'#eee5fd':'#fff','','o'+F+k)}<span class="s">${PP.seal(colorOf(u),pl[u].name)}</span><span>${esc(pl[u].name)}</span></button>`};
  app.innerHTML=`<div class="lobby"><div class="hd"><div class="lg">${LOGO}</div><div class="code">${T('部屋コード')}<b>${esc(code)}</b></div></div>
<div class="paper lined mem"><div class="mh">${T('メンバー {n}/8',{n:ps.length})}</div><div class="ms">${ps.map(([id,p])=>`<div class="p">${PP.seal(colorOf(id),p.name)}<span class="n ${id===me.id?'me':''}" style="color:${colorOf(id)}">${esc(p.name)}</span>${id===hid?PP.crown:''}</div>`).join('')}</div></div>
<div class="fls">${FL.map(F=>{const s=fs[F]||{},nn=lobN(F);return `<div class="fl ${seatFull(fs,F)?'full':''}"><div class="fh"><span class="fn">${T('{f}フロア',{f:`<b>${F}</b>`})}</span><span class="fdg">${host?[3,4].map(v=>`<button class="dgf" data-f="${F}" data-n="${v}">${T('{n}けた',{n:v})}${v===nn?PP.ring(PP.MAIN,'f'+F,2):''}</button>`).join(''):`<span>${T('{n}けた',{n:nn})}</span>`}</span></div>
<div class="seats">${seat(F,'a',s.a)}<i>vs</i>${seat(F,'b',s.b)}</div></div>`}).join('')}</div>
${host?`<button id="st" class="btn main wide" style="margin-top:14px" ${ready.length?'':'disabled'}><span>${T('はじめる')}${ready.length?T('({f}フロア)',{f:ready.join('・')}):''}</span></button>`:`<div class="wait">${T('ホストがはじめるのを待っています')}</div>`}
<div class="hint">${T('2人そろったフロアが同時に始まります。')}<br>${T('席に座らなかった人は観戦です')}</div></div>
<div class="bot"><button id="lv" class="btn xs"><span>${T('退出')}</span></button></div>`;
  app.querySelectorAll('.seat').forEach(b=>b.onclick=()=>{
    const F=b.dataset.f,k=b.dataset.k;
    ref.child('fs').transaction(s=>{s=s||{};const had=s[F]&&s[F][k]===me.id;if(s[F]&&s[F][k]&&!had&&pl[s[F][k]])return;
      for(const x in s)for(const y in s[x]||{})if(s[x][y]===me.id)delete s[x][y];
      if(!had){s[F]=s[F]||{};s[F][k]=me.id}return s})});
  if(host){
    app.querySelectorAll('.dgf').forEach(b=>b.onclick=()=>ref.child('fn/'+b.dataset.f).set(+b.dataset.n));
    $('st').onclick=()=>{const fl={};
      FL.filter(F=>seatFull(fs,F)).forEach(F=>{const s=fs[F];fl[F]={state:'set',a:s.a,b:s.b,n:lobN(F),nm:{[s.a]:pl[s.a].name,[s.b]:pl[s.b].name}}});
      if(Object.keys(fl).length)ref.update({state:'game',fl,round:(room.round||0)+1})}}
  $('lv').onclick=leave}

/* 2人とも数字を決めたら、フロアの係(a の人。いなければ b)が先攻をランダムに決めてスタート */
function driveStart(F,f){
  const rd=f.ready||{},drv=[f.a,f.b].find(u=>room.players&&room.players[u]);
  if(drv!==me.id||!rd[f.a]||!rd[f.b]||startedKey===room.round+F)return;
  startedKey=room.round+F;const first=Math.random()<.5?f.a:f.b;
  fref(F).update({state:'play',first,turn:first})}

/* 相手のコールを、自分の数字で判定する */
function autoJudge(F,f){
  if(!mySecret)return;
  const n=flN(f);
  fguesses(f).forEach(g=>{
    if(g.by===me.id||g.h!=null||judged[g.k])return;
    judged[g.k]=1;
    const r=valid(g.g,n)?judge(mySecret,g.g):{h:0,b:0},hit=r.h===n;
    const u={['guesses/'+g.k+'/h']:r.h,['guesses/'+g.k+'/b']:r.b};
    if(f.last){u.state='end';u.winner=hit?'draw':f.last}       /* 後攻の最後のチャンス */
    else if(hit&&g.by===f.first){u.last=g.by;u.turn=me.id}     /* 先攻が当てた → 後攻にもう1回 */
    else if(hit){u.state='end';u.winner=g.by}                  /* 後攻が当てた → 勝ち */
    else u.turn=me.id;                                         /* はずれ → こっちの番 */
    fref(F).update(u).catch(e=>{console.warn(e);delete judged[g.k]})})}

/* 見ているフロアのコールで、判定が出たものを演出する(見はじめたときにもうあった判定は出さない) */
function checkFx(F,f){
  const gs=fguesses(f).filter(g=>g.h!=null),mine=f.a===me.id||f.b===me.id;
  /* 見はじめたときに、もう出ていたもの(判定・先攻の発表・サドンデス)は出さない */
  if(fxSeen===null){fxSeen=new Set(gs.map(g=>g.k));if(f.first)fxSeen.add('start');if(f.last)fxSeen.add('last');return}
  /* 先攻・後攻の発表: 先攻の人の色の大きいふせん。対戦する2人には、黄色いふせんで「あなたは先攻/後攻です！」 */
  if(f.first&&!fxSeen.has('start')){
    fxSeen.add('start');const second=f.first===f.a?f.b:f.a,c1=colorOf(f.first),c2=colorOf(second);
    const ov=mine?`<div class="bf" style="background:${PP.tint(c1,.22)}"><div class="bw">${PP.seal(c1,pname(f.first,f))}<span>${T('{n}の番!!',{n:`<span style="color:${c1}">${esc(pname(f.first,f))}</span>`})}</span></div></div>
<div class="b2">${T('あなたは{x}です！',{x:`<b>${f.first===me.id?T('先攻'):T('後攻')}</b>`})}</div>`
      :`<div class="bf" style="background:${PP.tint(c1,.22)}"><div class="w2">${PP.seal(c1,pname(f.first,f))}<span style="color:${c1}">${esc(pname(f.first,f))}</span><span>${T('先攻！')}</span>${PP.seal(c2,pname(second,f))}<span style="color:${c2}">${esc(pname(second,f))}</span><span>${T('後攻！')}</span></div></div>`;
    showFx({ov,ms:2000})}
  gs.forEach(g=>{
    if(fxSeen.has(g.k))return;
    fxSeen.add(g.k);
    showFx({who:pname(g.by,f),c:colorOf(g.by),g:g.g,h:g.h,b:g.b,n:flN(f)})});
  /* 先攻が当てたら、正解の演出のあとにサドンデス(タップで次へ。消えるのは自分の画面だけ。次の結果が来たら自動で消える) */
  if(f.last&&!fxSeen.has('last')){
    fxSeen.add('last');const second=f.last===f.a?f.b:f.a;
    showFx({ov:`<div class="bf" style="background:#ffc2bb"><div class="bl">${T('サドンデス！！！')}${PP.redline()}</div><div class="bs">${T('{n}、当てられなかったら負け！',{n:nameTag(second,f)})}</div><div class="bt">${T('タップで次へ')}</div></div>`,sticky:true})}}

/* 入力中の数字: 対戦中だけ、自分以外の人のものを出す */
const typOf=(f,u)=>f.state==='play'&&u!==me.id&&f.typing&&f.typing[u]||'';

/* 上の段: 小さいロゴ(と対戦する2人の名前) */
function headHTML(f,names,turnU){
  const nm=u=>`<div class="nm ${u===turnU?'on':''}" style="--c:${PP.tint(colorOf(u),.35)}">${PP.seal(colorOf(u),pname(u,f))}<span>${esc(pname(u,f))}</span></div>`;
  return `<div class="hd"><div class="lg">${LOGO}</div>${names?`<div class="vs">${nm(f.a)}${nm(f.b)}</div>`:''}</div>`}
/* 2人の名前を大きく(観戦) */
function vvHTML(f,turnU){
  const w=u=>`<span class="w ${u===turnU?'on':''}" style="--c:${PP.tint(colorOf(u),.35)}">${PP.seal(colorOf(u),pname(u,f))}<span>${esc(pname(u,f))}</span></span>`;
  const long=(pname(f.a,f)+pname(f.b,f)).length>8;
  return `<div class="vv ${long?'long':''}">${w(f.a)}<i>vs</i>${w(f.b)}</div>`}
/* ひみつの数字(下の段)。タップで「ひみつ」のテープ */
const secHTML=()=>`<button class="secline ${hidden()?'hid':''}" data-hide="1"><span>${T('あなたのひみつの数字')}<small>${hidden()?T('タップで見る'):T('タップでかくす')}</small></span><span class="sec"><b>${esc(mySecret||'？')}</b><i class="tape">${T('ひみつ')}</i></span></button>`;
/* フロアのふせん(インデックス) */
function ftabsHTML(fl,ks,a){
  if(ks.length<2)return '';
  const st=g=>fend(g)?T('終わり'):g.state==='play'?T('対戦中'):T('数字決め');
  return `<div class="ftabs">${ks.map(F=>`<button data-f="${F}" class="${F===VF?'on':''}" ${a&&a!==F?'disabled':''}><b>${F}</b>${st(fl[F])}</button>`).join('')}</div>`}

/* 試合の画面(見ているフロア) */
function drawGame(){
  guard('game',leave);redraw=drawGame;
  const fl=room.fl||{},ks=Object.keys(fl).sort(),f=fl[VF],mine=!!f&&(f.a===me.id||f.b===me.id),all=ks.every(F=>fend(fl[F])),a=actF(),n=flN(f);
  if(!f){app.innerHTML=`<div class="hd"><div class="lg">${LOGO}</div></div><div class="none">${T('準備中…')}</div>`;return}
  const gs=fguesses(f),ga=gs.filter(g=>g.by===f.a),gb=gs.filter(g=>g.by===f.b);
  const subL=T('{f}フロア・{n}けた',{f:VF,n})+(mine?'':T('・観戦中'));
  const fus=(t,bg)=>`<span class="fus" ${bg?`style="background:${bg}"`:''}>${t}</span>`;
  let head='',top='',body='',bot='',pad=null,cls='';
  if(f.state==='set'){
    const rd=f.ready||{},o=mine?oppOf(f):'';
    if(mine&&!rd[me.id]){
      cls='setup';head=headHTML(f,true);top=fus(T('数字を決めよう'));
      body=`<div class="h1"><span>${T('ひみつの数字を決めよう')}</span></div><div class="h2">${T('{n}けた・同じ数字は使えません',{n})}</div><div id="pad"></div>
<div class="paper opm">${PP.seal(colorOf(o),pname(o,f))}<span style="color:${colorOf(o)}">${esc(pname(o,f))}</span>${rd[o]?`<span class="t ok">${PP.check}${T('決めた')}</span>`:`<span class="t">${T('考え中…')}</span>`}</div>`;
      pad='set'}
    else if(mine){
      head=headHTML(f,true);top=fus(T('決めた！'));
      body=`<div class="paper pp ${hidden()?'hid':''}"><div class="a">${T('あなたのひみつの数字')}</div><button class="pnum" data-hide="1"><b>${esc(mySecret||'？')}</b><i class="tape">${T('ひみつ')}</i></button><div class="c">${hidden()?T('タップで見る'):T('タップでかくす')}</div></div>
<div class="wt2">${rd[o]?`<div style="height:72px"></div>${T('まもなくスタート！')}`:PP.pencil+T('相手が数字を決めるのを待っています…')}</div>`}
    else{
      head=headHTML(f,false);top=fus(T('数字を決めています'));
      body=vvHTML(f,'')+`<div class="paper pp2"><div class="t">${T('ひみつの数字を決めています')}</div>${[f.a,f.b].map(u=>`<div class="pr">${PP.seal(colorOf(u),pname(u,f))}<span style="color:${colorOf(u)}">${esc(pname(u,f))}</span>${rd[u]?`<span class="s ok">${PP.check}${T('決めた')}</span>`:`<span class="s">${T('考え中…')}</span>`}</div>`).join('')}</div>`}}
  else if(f.state==='play'){
    const opp=mine?oppOf(f):'',mg=mine?gs.filter(g=>g.by===me.id):[],pending=mg.some(g=>g.h==null);
    if(mine&&!pending)sending=false;
    const myTurn=mine&&f.turn===me.id&&!pending&&!sending;
    const note=f.last?`<div class="warn"><span>${mine?(f.last===me.id?T('当てた！ 後攻の相手に最後のチャンス…'):T('相手が当てた！ 当てれば引き分け、ラストチャンス！')):T('{n}が当てた！ 後攻のラストチャンス',{n:SAN(esc(pname(f.last,f)))})}</span></div>`:'';
    const tc=colorOf(f.turn);
    top=myTurn?fus(T('▶ あなたの番')):mine&&pending?fus(T('判定中…'),'#e3e5ea'):fus(T('▶ {n}の番',{n:esc(pname(f.turn,f))}),PP.tint(tc,.3));
    if(mine){
      head=headHTML(f,true,f.turn);
      body=note+`<div id="pad"></div>${memoHTML(n)}`+twoHTML(f,{ga,gb,mmA:f.a===me.id?memo:null,mmB:f.b===me.id?memo:null,la:f.a===me.id?T('あなた'):esc(pname(f.a,f)),lb:f.b===me.id?T('あなた'):esc(pname(f.b,f))});
      bot=secHTML();pad={myTurn}}
    else{
      head=headHTML(f,false);
      body=vvHTML(f,f.turn)+note+twoHTML(f,{big:1,ga,gb,la:esc(pname(f.a,f)),lb:esc(pname(f.b,f))})}}
  else{
    /* 結果: 勝ち・負け・引き分け。何回目で正解か。2人のメモ(試合が終わったら送られてくる) */
    const w=f.winner,rv=f.reveal||{},fm=f.memo||{};
    head=headHTML(f,false);top=fus(T('試合終了'),'#fff3a6');
    const cnt=w==='draw'?ga.length:gs.filter(g=>g.by===w).length,B=c=>`<b>${c}</b>`;
    let rt,rc,rcls='';
    if(w==='draw'){rt=`<span class="rt">${PP.seal(colorOf(f.a),pname(f.a,f))}${PP.seal(colorOf(f.b),pname(f.b,f))}<span>${T('引き分け！')}</span></span>`;rc=f.ff?'':T('2人とも{n}回目で正解',{n:B(cnt)})}
    else if(mine&&w===me.id){rt=`<span class="rt">${PP.crownBig}<span class="mkr">${T('あなたの勝ち！')}</span></span>`;rc=f.ff?T('(不戦勝)').trim():T('{n}回目で正解！',{n:B(cnt)})}
    else if(mine){rcls='lose';rt=`<span class="rt">${T('負け…')}</span>`;rc=f.ff?'':T('{w}が{n}回目で正解',{w:nameTag(w,f),n:B(cnt)})}
    else{rt=`<span class="rt ${pname(w,f).length>5?'long':''}">${PP.crownBig}<span class="mkr">${T('{n}の勝ち！',{n:nameTag(w,f)})}</span></span>`;rc=f.ff?T('(不戦勝)').trim():T('{n}回目で正解！',{n:B(cnt)})}
    const num=u=>`<div>${PP.seal(colorOf(u),pname(u,f))}<span style="color:${colorOf(u)}">${esc(pname(u,f))}</span><b>${esc(rv[u]||(u===me.id&&mySecret)||'…')}</b></div>`;
    const mmOf=u=>u===me.id?memo:decMemo(fm[u]);
    body=`<div class="paper res ${rcls}">${rt}${rc?`<div class="rc">${rc}</div>`:''}<div class="ns">${num(f.a)}${num(f.b)}</div></div>`
      +twoHTML(f,{big:1,ga,gb,mmA:mmOf(f.a),mmB:mmOf(f.b),la:esc(pname(f.a,f)),lb:esc(pname(f.b,f))});
    /* 全部のフロアが終わったら、ホストがロビーへ */
    if(all)body+=isHost()?`<button id="ag" class="btn main wide" style="margin-top:22px"><span>${T('もう一回(ロビーへ)')}</span></button>`:`<div class="wt">${T('ホストが「もう一回」を押すのを待っています')}</div>`;
    else if(mine)body+=`<div class="wt">${T('ほかのフロアが終わるのを待っています')}<small>${T('下のふせんで観戦できます')}</small></div>`}
  if(f.state==='set'&&!mine||f.state==='play'&&!mine||f.state==='end')bot=ftabsHTML(fl,ks,a);
  app.innerHTML=`<div class="${cls}">${head}<div class="sub"><span>${subL}</span>${top}</div>${body}</div>
<div class="bot">${bot}<button id="lv" class="btn xs"><span>${T('退出')}</span></button></div>`;
  /* ボタン */
  bindHide();
  app.querySelectorAll('.ftabs button').forEach(b=>b.onclick=()=>{if(b.disabled||b.dataset.f===VF)return;VF=b.dataset.f;fxSeen=null;onRoom()});
  if($('ag'))$('ag').onclick=()=>ref.update({state:'lobby',fl:null});
  $('lv').onclick=()=>{if(!a||confirm(T('試合をやめて退出しますか？(相手の不戦勝になります)')))leave()};
  if(pad==='set'){
    /* ひみつの数字は自分で選ぶ(「おまかせ」はなくした。2026-12-17) */
    const F=VF,ok=async v=>{
      if(!valid(v,n))return;
      mySecret=v;
      try{await sref.set(v);await fref(F).child('ready/'+me.id).set(true)}
      catch(e){console.warn(e);mySecret='';alert(T('保存できませんでした。もう一度ためしてね'));drawGame()}};
    onType=null;drawPad(n,ok)}
  else if(pad){
    const F=VF;bindMemo();
    /* 入力中の数字を相手と観戦者に見せる(対戦中だけ。ひみつの数字を決めるときは送らない) */
    onType=nn=>{const t=cur.some(Boolean)?Array.from({length:nn},(_,i)=>cur[i]||'_').join(''):'';
      if(t===lastTyped)return;lastTyped=t;fref(F).child('typing/'+me.id).set(t||null).catch(()=>{})};
    drawPad(n,g=>{
      const f2=room.fl&&room.fl[F];
      if(!valid(g,n)||!f2||f2.turn!==me.id||sending)return;
      sending=true;
      fref(F).child('guesses').push({by:me.id,g,t:firebase.database.ServerValue.TIMESTAMP})
        .catch(e=>{console.warn(e);sending=false;alert(T('送れませんでした。もう一度ためしてね'));drawGame()})},pad.myTurn)}}

/* ===== はじめに: Firebase につなぐ(だめでも、ひとりで練習はできる) ===== */
function boot(){
  if(typeof firebase==='undefined'||typeof firebaseConfig==='undefined')return home(T('オンライン対戦に今つなげません(ひとりで練習はできます)'));
  try{
    firebase.initializeApp(firebaseConfig);
    /* App Check: このサイトから来たアクセスだと証明する(reCAPTCHA Enterprise。サイトキーは公開してよいもの。失敗してもゲームは続ける) */
    try{firebase.appCheck().activate(new firebase.appCheck.ReCaptchaEnterpriseProvider('6LdxegYuAAAAAEsspAxLI1swKYC_vKCa1OpYG7p5'),true)}catch(e){console.warn('App Check',e)}
    db=firebase.database()}
  catch(e){console.warn(e);db=null;return home(T('オンライン対戦に今つなげません(ひとりで練習はできます)'))}
  app.innerHTML=`<div class="logo"><b>${LOGO}</b></div><p class="tag">${T('接続中…')}</p>`;
  /* 見えない匿名ログイン。uid をそのままプレイヤーのIDにする(ひみつの数字を本人しか読めないようにするため) */
  let started=false;
  const go=()=>{if(started)return;started=true;home();autoEnter()};
  try{firebase.auth().signInAnonymously().then(c=>{if(c&&c.user&&c.user.uid)me.id=c.user.uid}).catch(e=>console.warn('ログインできませんでした',e)).then(go)}catch(e){go()}
  setTimeout(go,8000)}
boot();
