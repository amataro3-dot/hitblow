/* ===== ノート風の部品(ペーパーゲームシリーズ。Labyrinth の paper.js と同じ考え方) =====
   手描きの線・ヘンテコ丸・四角・名前のシール・花丸・王冠・えんぴつ・紙ふぶき を SVG の文字列で作る。
   線のゆれ方は「種(seed)」で決まる。同じ種なら、描きなおしても線が動かない。
   game.js より先に読む。使うときは PP.xxx(...) */
const PP = (() => {
  const INK = '#26324d', RED = '#e0483d', MAIN = '#7446c9', GRAY = '#8a93a6';
  /* 人の色(テーマの紫は使わない)。入った順に使う */
  const COLORS = ['#2f6fd6', '#23894f', '#e06a12', '#d8328a', '#0b8585', '#d11f45', '#8b5a2b', '#a87a00'];

  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, j = a => (rnd() - .5) * 2 * a;
  const hash = s => { let h = 7; for (const c of String(s)) h = (h * 31 + c.codePointAt(0)) % 2147480000; return h + 11; };
  const sd = s => { seed = hash(s); rnd(); rnd(); };
  const f1 = v => Math.round(v * 10) / 10;
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /* 1本の線(少し曲がる)。ns=true なら、のびちぢみしても線の太さが変わらない */
  const line = (x1, y1, x2, y2, c, w, a = 1, ns = false) =>
    `<path d="M${f1(x1 + j(a))},${f1(y1 + j(a))} Q${f1((x1 + x2) / 2 + j(a * 1.5))},${f1((y1 + y2) / 2 + j(a * 1.5))} ${f1(x2 + j(a))},${f1(y2 + j(a))}" stroke="${c}" stroke-width="${w}" fill="none" stroke-linecap="round"${ns ? ' vector-effect="non-scaling-stroke"' : ''}/>`;
  /* ヘンテコ丸(だ円を少しゆらして、はじまりと終わりを少し重ねる) */
  function wob(cx, cy, rx, ry) {
    let d = ''; const s0 = rnd() * 6;
    for (let k = 0; k <= 26; k++) { const t = s0 + k / 24 * Math.PI * 2, f = 1 + j(.06); d += (k ? 'L' : 'M') + f1(cx + Math.cos(t) * rx * f) + ',' + f1(cy + Math.sin(t) * ry * f); }
    return d;
  }
  const ringPath = (w, h, c, s = 2, key = 'r') => { sd(key); return `<path d="${wob(w / 2, h / 2, w / 2 - 1, h / 2 - 1)}" fill="none" stroke="${c}" stroke-width="${s}" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`; };
  /* ヘンテコ丸の SVG(まわりの箱いっぱいに広がる) */
  const ring = (c = MAIN, key = 'r', s = 2) => `<svg class="ring" viewBox="0 0 60 30" preserveAspectRatio="none" aria-hidden="true">${ringPath(60, 30, c, s, key)}</svg>`;

  /* 手描きの四角(はしが少しはみ出る)。fill / dash も選べる */
  function rectSvg(c = INK, s = 1.8, fill = '#fff', dash = '', key = 'b') {
    sd(key); const W = 100, H = 40;
    return `<svg class="frame" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path d="M1,1H${W - 1}V${H - 1}H1Z" fill="${fill}"/><g${dash ? ` stroke-dasharray="${dash}"` : ''}>${line(-1, 1, W + 1, 1, c, s, .8, true) + line(W - 1, -1, W - 1, H + 1, c, s, .8, true) + line(W + 1, H - 1, -1, H - 1, c, s, .8, true) + line(1, H + 1, 1, -1, c, s, .8, true)}</g></svg>`;
  }
  /* 下線(入力欄・見出し) */
  const uline = (key = 'u', c = INK, s = 1.8) => { sd(key); return `<svg class="ul" viewBox="0 0 300 8" preserveAspectRatio="none" aria-hidden="true">${line(0, 4, 300, 4, c, s, 1.2, true)}</svg>`; };
  /* ✕ のペンの線(数字の上に重ねる) */
  const strike = (key = 'x') => { sd(key); return `<svg class="strike" viewBox="0 0 25 28" aria-hidden="true">${line(5, 23, 20, 6, INK, 1.8, .8)}</svg>`; };
  /* ○ のヘンテコ丸(数字の上に重ねる) */
  const circ = (key = 'o') => `<svg class="circ" viewBox="0 0 25 28" aria-hidden="true">${ringPath(25, 28, INK, 1.7, key)}</svg>`;

  /* 名前のシール(白い丸に頭文字。字はその人の色) */
  const initial = n => { const c = [...String(n || '?')][0] || '?'; return /[a-z]/.test(c) ? c.toUpperCase() : c; };
  function seal(c, name) {
    sd('st' + name); const d = wob(0, 0, 12.5, 12);
    return `<svg class="st" viewBox="-16 -16 32 32" aria-hidden="true"><path d="${d}" transform="translate(1.5,2)" fill="#0003"/><path d="${d}" fill="#fff" stroke="#23262e" stroke-width="2.2"/><text y="6" font-size="17" fill="${c}" stroke="${c}" stroke-width=".5" text-anchor="middle">${esc(initial(name))}</text></svg>`;
  }

  /* 花丸(だ円の上を、くるくる回りながら進む) */
  function hana(w, h, loops, d, c = RED, sw = 2.2, cls = 'hana') {
    const rx = w / 2 - d - 1, ry = h / 2 - d - 1, Q = []; let L = 0, px, py;
    for (let k = 0; k <= 600; k++) { const t = k / 600 * 2 * Math.PI - 1.9, X = Math.cos(t) * rx, Y = Math.sin(t) * ry; if (k) L += Math.hypot(X - px, Y - py); Q.push([X, Y, L]); px = X; py = Y; }
    const P = Q.map(([X, Y, l]) => { const f = l / L * (loops + 1) * 2 * Math.PI; return f1(w / 2 + X + Math.cos(f) * d) + ',' + f1(h / 2 + Y + Math.sin(f) * d); });
    return `<svg class="${cls}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${P.join(' ')}" fill="none" stroke="${c}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>`;
  }
  /* 記録の行につける小さい花丸 */
  const hanaSmall = () => hana(34, 30, 5, 3.6, RED, 1.9, 'hm');

  const crown = `<svg class="cr" viewBox="0 0 22 18" aria-hidden="true"><path d="M2,15.5L1.5,4.5L7,9L11,2L15,9L20.5,4.5L20,15.5Z" fill="#ffd84a" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/></svg>`;
  const crownBig = `<svg class="crb" viewBox="0 0 46 40" aria-hidden="true"><path d="M5,34L3,11L15,21L23,5L31,21L43,11L41,34Z" fill="#ffd84a" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/><circle cx="23" cy="27" r="3" fill="${RED}"/></svg>`;
  const check = `<svg class="ck" viewBox="0 0 26 24" aria-hidden="true"><path d="M3,13Q7,16 9.5,20.5Q14,9 24,2.5" fill="none" stroke="${RED}" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  /* えんぴつの落書き(CSS でゆらゆら動かす) */
  const pencil = `<svg class="pencil" viewBox="0 0 120 62" aria-hidden="true"><path d="M12,53 q7,-9 12,0 t12,0 t12,0 t12,0 q4,-5 8,-2" fill="none" stroke="${GRAY}" stroke-width="2.4" stroke-linecap="round"/><g class="pn"><g transform="translate(69,51) rotate(-48)"><path d="M0,0L11,-6.5V6.5Z" fill="#f6dfb8" stroke="${INK}" stroke-width="1.9" stroke-linejoin="round"/><path d="M0,0L4.5,-2.7V2.7Z" fill="${INK}"/><path d="M11,-6.5H46V6.5H11Z" fill="#ffd84a" stroke="${INK}" stroke-width="1.9" stroke-linejoin="round"/><path d="M11,-2H46M11,2.4H46" stroke="${INK}" stroke-width=".8" opacity=".5"/><path d="M46,-6.5H50V6.5H46Z" fill="#d7dbe3" stroke="${INK}" stroke-width="1.9"/><path d="M50,-6.5h4q5,0 5,6.5t-5,6.5h-4Z" fill="#ff9d94" stroke="${INK}" stroke-width="1.9"/></g></g></svg>`;
  /* 最初の画面の落書き: 数字のマス「？ ？ ？」(まん中だけ紫) */
  function doodle() {
    sd('dd'); let s = '';
    for (let i = 0; i < 3; i++) {
      const x = 3 + i * 31, c = i === 1 ? MAIN : INK;
      if (i === 1) s += `<path d="M${x},7H${x + 26}V37H${x}Z" fill="#d5c2fa" opacity=".6"/>`;
      s += line(x - 1, 7, x + 27, 7, c, 1.8, .9) + line(x + 26, 6, x + 26, 38, c, 1.8, .9) + line(x + 27, 37, x - 1, 37, c, 1.8, .9) + line(x, 38, x, 6, c, 1.8, .9) + `<text x="${x + 13}" y="30" font-size="21" text-anchor="middle" fill="${c}">?</text>`;
    }
    return `<svg class="dd" viewBox="0 0 96 44" aria-hidden="true">${s}</svg>`;
  }
  /* 紙ふぶき(色紙をちぎった形)。まん中の紙の所はさける */
  function confetti() {
    let c = ''; const CO = [MAIN, '#ffd84a', '#ff8a80', '#6fb3ff', '#8ed99b', '#ffb35c'];
    for (let i = 0; i < 46; i++) {
      const X = Math.random() * 98 + 1, Y = Math.random() * 98 + 1, s = 5 + Math.random() * 4;
      if (X > 10 && X < 90 && Y > 28 && Y < 72) continue;
      const d = `M${-s},${f1(-s * .6 + (Math.random() - .5) * 2)}L${s},${f1(-s * .5 + (Math.random() - .5) * 2)}L${f1(s * .9)},${f1(s * .6)}L${f1(-s * .9)},${f1(s * .5)}Z`;
      c += `<i style="left:${f1(X)}%;top:${f1(Y)}%;animation-delay:${Math.round(Math.random() * 400)}ms"><svg viewBox="-10 -10 20 20" style="transform:rotate(${Math.round(Math.random() * 180)}deg)"><path d="${d}" fill="${CO[i % 6]}"/></svg></i>`;
    }
    return `<div class="cf">${c}</div>`;
  }
  /* 赤ペンの下線(サドンデス) */
  const redline = () => { sd('rl'); return `<svg class="rl" viewBox="0 0 210 10" preserveAspectRatio="none" aria-hidden="true">${line(2, 6, 208, 4, RED, 4.5, 2, true)}</svg>`; };
  /* マーカーの線(HIT / BLOW の下) */
  const marker = (c, key) => { sd(key); return `<svg class="mk" viewBox="0 0 100 16" preserveAspectRatio="none" aria-hidden="true">${line(-4, 10, 104, 6, c, 15, 1.5, true)}</svg>`; };
  /* 薄い色(ふせん・マーカー用) */
  const tint = (c, p = .28) => { const n = parseInt(c.slice(1), 16), r = n >> 16, g = n >> 8 & 255, b = n & 255, m = v => Math.round(v * p + 255 * (1 - p)); return `rgb(${m(r)},${m(g)},${m(b)})`; };

  return { INK, RED, MAIN, GRAY, COLORS, sd, line, ring, ringPath, rectSvg, uline, strike, circ, seal, initial, hana, hanaSmall, crown, crownBig, check, pencil, doodle, confetti, redline, marker, tint, hash };
})();
