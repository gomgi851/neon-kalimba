{
const $ = id => document.getElementById(id);
// 실제 17키 칼림바(C조)의 왼쪽→오른쪽 건반
const KEYS = [86, 83, 79, 76, 72, 69, 65, 62, 60, 64, 67, 71, 74, 77, 81, 84, 88];
const LANE = Object.fromEntries(KEYS.map((m, i) => [m, i]));
const DEG = { 0: 0, 2: 1, 4: 2, 5: 3, 7: 4, 9: 5, 11: 6 };
const NAMES = { num: [1, 2, 3, 4, 5, 6, 7], sol: [...'도레미파솔라시'], abc: [...'CDEFGAB'] };

/* ---------- 노래 ---------- */
const SONGS = SONG_DATA.map(s => {
  const notes = [];
  for (const [oct, text] of s.parts) {
    let t = 0;
    for (const tok of text.split(' ')) {
      const [, n, o, b] = tok.match(/^([a-g_])(\d?)(?:\/([\d.]+))?$/), d = +(b || 1) * 60 / s.bpm;
      if (n !== '_') notes.push([+t.toFixed(3), d, 12 * (+(o || oct) + 1) + { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }[n]]);
      t += d;
    }
  }
  return { id: s.id, cat: s.cat, title: s.title, lv: s.lv, notes: notes.sort((a, b) => a[0] - b[0]) };
});

/* 난이도: 1초에 치는 횟수, 연달아 빠른 음, 두 음을 같이 치는 비율, 먼 이동으로 계산 */
const LEVELS = ['쉬움', '보통', '어려움'];
// 음원으로 만든 악보의 난이도: 음을 얼마나 남길지, 빠른 음을 얼마나 줄일지, 반주를 넣을지
const PRESETS = [{ dens: 38, gap: .3, chord: false }, { dens: 60, gap: .14, chord: false }, { dens: 82, gap: 0, chord: true }];
function level(notes) { const v = effort(notes); return v < 1.9 ? 0 : v < 2.85 ? 1 : 2; }
function effort(notes) {
  const hits = [];
  for (const n of notes) { const h = hits.at(-1); if (h && n[0] - h.t < .05) h.k.push(n[2]); else hits.push({ t: n[0], k: [n[2]] }); }
  if (hits.length < 2) return 0;
  const gaps = hits.slice(1).map((h, i) => h.t - hits[i].t), some = f => gaps.filter(f).length / gaps.length;
  const far = hits.slice(1).filter((h, i) => Math.abs(LANE[Math.max(...h.k)] - LANE[Math.max(...hits[i].k)]) > 9).length / gaps.length;
  return gaps.length / gaps.reduce((a, b) => a + Math.min(b, 2), 0) + 1.6 * some(x => x < .33) + 1.8 * hits.filter(h => h.k.length > 1).length / hits.length + .6 * far;
}
// 손으로 정한 난이도(lv)가 있으면 그걸 쓴다 (화음판이 원곡보다 쉽게 나오지 않게)
for (const s of SONGS) s.level = s.lv ?? level(s.notes);
SONGS.sort((a, b) => a.level - b.level);

/* 숫자 악보 읽기: 1~7, 뒤에 ' ° * 는 한 옥타브 위, (135) 는 같이 치기, - 는 한 박 더, [1 7 1 3] 은 한 박을 똑같이 나눠 치기 (안의 - 는 앞 음을 한 칸 더) */
function parseTab(text, bpm) {
  const beat = 60 / bpm, notes = []; let t = 0, bad = 0;
  const one = s => [...s.matchAll(/([1-7])(['’°*˙]*)/g)].map(([, n, o]) => 60 + [0, 2, 4, 5, 7, 9, 11][n - 1] + 12 * o.length);
  text = text.replace(/[′`´‘]/g, "'").replace(/["”“″]/g, "''").replace(/º/g, '°');
  for (const [tok] of text.matchAll(/\([^)]*\)|\[[^\]]*\]|[1-7]['’°*˙]*|[-–—~0]/g)) {
    if (/^[-–—~0]$/.test(tok)) { if (tok !== '0') { for (const n of notes) if (n[0] + n[1] > t - 1e-6) n[1] += beat; } t += beat; continue; }
    if (tok[0] === '[') {
      const parts = [...tok.slice(1, -1).matchAll(/\([^)]*\)|[1-7]['’°*˙]*|[-–—~0]/g)].map(m => m[0]);
      const step = beat / (parts.length || 1);
      let last = [];
      for (const p of parts) {
        if (/^[-–—~]$/.test(p)) { for (const n of last) n[1] += step; }
        else if (p !== '0') { last = []; for (const m of one(p)) if (m in LANE) { const n = [+t.toFixed(3), step, m]; notes.push(n); last.push(n); } else bad++; }
        else last = [];
        t += step;
      }
      if (!parts.length) t += beat;
      continue;
    }
    const ms = one(tok);
    for (const m of ms) if (m in LANE) notes.push([+t.toFixed(3), beat, m]); else bad++;
    if (ms.length) t += beat;
  }
  return { notes, bad };
}

/* ---------- 저장 ---------- */
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
const cfg = { tines: true, width: 100, shiftx: 50, zoom: 120, size: 46, vol: 80, label: 'num', level: '', cat: '전체', fav: [], guide: false, swipe: false, pair: true, voice: 'wood', wait: false, song: 'butterfly', ...read('kalimba.cfg', {}) };
const mine = read('kalimba.songs', []);
const saveCfg = () => write('kalimba.cfg', cfg);
const saveMine = () => write('kalimba.songs', mine) || say('저장 공간이 부족해 다음에 열면 사라질 수 있어요');

/* ---------- 소리 ---------- */
let ac, master, wet; const tones = {};
function audio() {
  if (!ac) {
    try { navigator.audioSession.type = 'playback'; } catch {}   // 아이폰 무음 스위치가 켜져 있어도 소리 나게
    ac = new (self.AudioContext || self.webkitAudioContext)();
    master = ac.createDynamicsCompressor(); master.connect(ac.destination);
    const n = ac.sampleRate * 1.8 | 0, ir = ac.createBuffer(2, n, ac.sampleRate), room = ac.createConvolver();   // 잔향
    wet = ac.createGain();
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3.2; }
    room.buffer = ir; warm(); master.connect(room).connect(wet).connect(ac.destination);
  }
  if (ac.state !== 'running') ac.resume().catch(() => {});
  return ac;
}
for (const e of ['pointerup', 'touchend', 'click', 'keydown']) addEventListener(e, audio, { capture: true, passive: true });
// 음색: parts = [배음 비율, 세기, 줄어드는 빠르기], body = 나무 울림, tick = 손톱 소리, spread = 좌우 음정 차이
const VOICES = {
  wood: { name: '우드 칼림바', len: 3.2, wet: .3, body: .3, tick: .1, spread: .0007, parts: [[1, 1, 1.5], [2.01, .16, 3.4], [3.02, .05, 6], [5.92, .2, 11], [9.1, .07, 20], [14.6, .05, 34]] },
  music: { name: '오르골', len: 3.4, wet: .42, body: .05, tick: .07, spread: .0012, parts: [[1, .75, 1.5], [2, .28, 1.9], [4.02, .3, 2.8], [6.24, .2, 4.5], [10.1, .1, 8]] },
  glass: { name: '크리스털', len: 4.4, wet: .6, body: 0, tick: .03, spread: .0022, soft: .006, parts: [[1, .9, .9], [2.76, .3, 1.7], [5.4, .16, 2.9], [8.93, .07, 5]] },
  warm: { name: '로파이', len: 2.8, wet: .22, body: .34, tick: .02, spread: .003, wobble: .0035, drive: 1.8, parts: [[1, 1, 1.9], [2, .3, 3.6], [3, .1, 6], [.5, .14, 2.6]] },
  mbira: { name: '음비라 (아프리카)', len: 2.8, wet: .24, body: .42, tick: .16, spread: .001, buzz: .5, parts: [[1, 1, 1.9], [2.03, .25, 3], [5.6, .3, 7], [11.3, .12, 14]] },
  neon: { name: '네온 신스', len: 3.6, wet: .65, body: 0, tick: .02, spread: .005, soft: .004, drive: 1.5, parts: [[1, .8, 1.3], [2, .42, 1.9], [3, .28, 2.8], [4, .18, 4], [5, .13, 5.5], [7, .08, 8], [.5, .3, 1.5]] },
};
function tone(m) {
  const key = cfg.voice + m;
  if (tones[key]) return tones[key];
  const v = VOICES[cfg.voice], sr = ac.sampleRate, f0 = 440 * 2 ** ((m - 69) / 12), b = ac.createBuffer(2, sr * v.len | 0, sr);
  const high = 1 + (m - 60) * .022;   // 높은 음일수록 빨리 사라진다
  let peak = 0, power = 0;
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c), f = f0 * (1 + (c ? 1 : -1) * v.spread);
    for (const [r, a, dec] of v.parts) {
      const w = 2 * Math.PI * f * r / sr;
      if (w > 2.6) continue;
      const fall = Math.exp(-dec * high / sr), ph = c * r * .4; let env = a;
      for (let i = 0; i < d.length; i++) { d[i] += env * Math.sin(w * i + ph + (v.wobble ? v.wobble * f * r / 5 * Math.sin(2 * Math.PI * 5 * i / sr) : 0)); env *= fall; }
    }
    let low = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / sr, n = Math.random() * 2 - 1;
      if (v.buzz) d[i] += v.buzz * Math.max(0, Math.abs(d[i]) - .25) * n * Math.exp(-t * 4);   // 병뚜껑이 떨리는 소리
      if (t < .25) { low += (n - low) * .12; d[i] += v.tick * n * Math.exp(-t * 420) + v.body * (Math.sin(2 * Math.PI * 118 * t) * Math.exp(-t * 26) + .7 * Math.sin(2 * Math.PI * 232 * t) * Math.exp(-t * 38) + 1.1 * low * Math.exp(-t * 60)); }
      if (v.drive) d[i] = Math.tanh(d[i] * v.drive) / v.drive;
      d[i] *= Math.min(1, t / (v.soft || .0012)) * Math.min(1, (v.len - t) / .25);
      peak = Math.max(peak, Math.abs(d[i]));
      if (t < .3) power += d[i] * d[i];
    }
  }
  const even = Math.min(.95 / peak, .23 / Math.sqrt(power / (.6 * sr)));   // 음색마다 크기를 비슷하게
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] *= even; }
  return tones[key] = b;
}
function warm() {   // 첫 음이 늦지 않게 미리 만들어 둔다
  wet.gain.value = VOICES[cfg.voice].wet;
  const v = cfg.voice; let i = 0;
  (function next() { if (i < 17 && v === cfg.voice) { tone(KEYS[(i * 5 + 8) % 17]); i++; setTimeout(next, 15); } })();
}
function sound(m, delay = 0) {
  const vol = cfg.vol / 100;
  if (!vol) return;
  audio();
  const s = ac.createBufferSource(), g = ac.createGain();
  s.buffer = tone(m); g.gain.value = vol * .8;
  quietUntil = performance.now() + delay * 1000 + 350;   // 앱이 낸 소리를 마이크가 다시 듣지 않게
  s.connect(g).connect(master); s.start(ac.currentTime + Math.max(0, delay));
}

/* ---------- 상태 ---------- */
let song, notes = [], total = 1, pos = -1, cue = 0, playing = false, speed = 1, A = null, B = null, hit = new Float64Array(17), need = null, dirty = true, lock, free = false;
const LEAD = -1;

const all = () => [...mine, ...SONGS];
function build(s) {
  if (s.tab) return { notes: parseTab(s.tab, s.bpm).notes, snapped: 0 };
  if (!s.raw) return { notes: s.notes, snapped: 0 };
  return Convert.arrange(s.raw, s.opt);
}
function load(id, keep) {
  free = false; document.body.classList.remove('free');
  song = all().find(s => s.id === id) || SONGS[0];
  const b = build(song); song.level = song.opt?.level ?? level(b.notes);
  notes = b.notes.map((n, i, all) => {   // 같은 건반의 다음 음과 겹치지 않게 자른다
    const next = all.slice(i + 1, i + 40).find(m => m[2] === n[2] && m[0] > n[0]);
    return next && next[0] < n[0] + n[1] ? [n[0], next[0] - n[0], n[2]] : n;
  });
  song.snapped = b.snapped;
  total = Math.max(1, ...notes.map(n => n[0] + Math.min(n[1], 2))) + .6;
  $('name').textContent = song.title; $('len').textContent = clock(total);
  cfg.song = song.id; saveCfg();
  if (!keep) { A = B = null; abLabel(); setPlay(false); goto(LEAD); }
  else goto(Math.min(pos, total));
}
const clock = s => { s = Math.max(0, Math.floor(s)); return `${s / 60 | 0}:${String(s % 60).padStart(2, '0')}`; };
function goto(t) { pos = t; cue = notes.findIndex(n => n[0] >= t - 1e-6); if (cue < 0) cue = notes.length; need = null; startRun(t <= LEAD && !preview); dirty = true; }
async function setPlay(v) {
  if (free) v = false;   // 자유 연주에는 흘러갈 악보가 없다
  if (v === playing) return;
  playing = v; dirty = true; if (!v) preview = false;
  document.body.classList.toggle('wide', v && innerHeight <= 480);   // 가로 화면에서는 연주 중 메뉴를 숨긴다
  if (v && innerHeight <= 480 && !cfg.tip) { cfg.tip = true; saveCfg(); say('악보를 누르면 멈추고 메뉴가 다시 나와요'); }
  $('playicon').setAttribute('d', v ? 'M7 5h3v14H7zM14 5h3v14h-3z' : 'M7 4v16l13-8z');
  $('play').setAttribute('aria-label', v ? '일시정지' : '재생');
  if (v) { if (pos >= total - .05) goto(A ?? LEAD); try { lock = await navigator.wakeLock.request('screen'); if (!playing) lock.release(); } catch {} }
  else { try { lock?.release(); } catch {} lock = null; }
}
let preview = false;   // 다듬기의 '들어 보기'로 재생할 때만 자동 소리
let sayT;
function say(t) { $('toast').textContent = t; $('toast').hidden = false; clearTimeout(sayT); sayT = setTimeout(() => $('toast').hidden = true, 3200); }

/* ---------- 빛 ---------- */
const LEFT = { c: '#c78bff', hot: '#fbf3ff', rgb: '190,120,255' }, RIGHT = { c: '#8aa6ff', hot: '#f1f6ff', rgb: '125,150,255' };
const hue = i => i < 8 ? LEFT : RIGHT;
const calm = matchMedia('(prefers-reduced-motion:reduce)');
let cap = 2.5;   // 느린 폰에서는 선명도와 빛 가루를 줄인다
const DPR = () => Math.min(cap, devicePixelRatio || 1);
function canvas(w, h) { const c = document.createElement('canvas'), k = DPR(); c.width = Math.ceil(w * k); c.height = Math.ceil(h * k); const x = c.getContext('2d'); x.scale(k, k); return [c, x, k]; }
function rr(x, a, b, w, h, r) { x.beginPath(); x.roundRect(a, b, w, h, r); }

const glows = new Map();
function glow(h) {   // 한 번만 그려 두고 계속 찍어 쓰는 빛 덩어리
  if (glows.has(h)) return glows.get(h);
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'), r = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.12, `rgba(${h.rgb},.85)`); r.addColorStop(.4, `rgba(${h.rgb},.25)`); r.addColorStop(1, `rgba(${h.rgb},0)`);
  x.fillStyle = r; x.fillRect(0, 0, 128, 128);
  glows.set(h, c); return c;
}
const PAD = 22, bars = new Map();
function bar(h, w, len) {   // 빛나는 음표 막대
  const key = h.c + w + '|' + len;
  if (bars.has(key)) return bars.get(key);
  if (bars.size > 90) bars.clear();
  const [c, x, k] = canvas(w + PAD * 2, len + PAD * 2);
  x.shadowColor = h.c; x.fillStyle = h.c;
  for (const b of [20, 8]) { x.shadowBlur = b * k; rr(x, PAD, PAD, w, len, w / 2.6); x.fill(); }
  x.shadowBlur = 0;
  const s = x.createLinearGradient(PAD, 0, PAD + w, 0);
  s.addColorStop(0, h.c); s.addColorStop(.5, h.hot); s.addColorStop(1, h.c);
  x.fillStyle = s; rr(x, PAD, PAD, w, len, w / 2.6); x.fill();
  bars.set(key, c); return c;
}
function stamp(x, h, w, len, cx, bottom) {
  w = Math.round(w); len = Math.round(len);
  x.drawImage(bar(h, w, len), cx - w / 2 - PAD, bottom - len - PAD, w + PAD * 2, len + PAD * 2);
}

class Sparks {
  dust = []; wisps = [];
  get alive() { return this.dust.length + this.wisps.length > 0; }
  burst(x, y, h, power = 1) {
    if (calm.matches) return;
    for (let i = 0; i < 34 * power && this.dust.length < (cap > 2 ? 420 : 140); i++) {
      const a = -Math.PI / 2 + (Math.random() - .5) * 2.1, v = (30 + Math.random() ** 2 * 190) * (.6 + power * .4);
      this.dust.push({ x: x + (Math.random() - .5) * 10, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, life: .5 + Math.random() * 1.1, s: .5 + Math.random() * 1.3, h });
    }
    for (let i = 0; i < 2 * power && this.wisps.length < 26; i++) if (Math.random() < .75 * Math.min(1, power)) {
      const a = -Math.PI / 2 + (Math.random() - .5) * 1.5;
      this.wisps.push({ x, y, a, v: 170 + Math.random() * 150, bend: (Math.random() - .5) * 5, t: 0, life: .7 + Math.random() * .6, trail: [], h });
    }
  }
  step(dt) {
    for (const p of this.dust) { p.t += dt; const d = Math.exp(-dt * 2.2); p.vx = p.vx * d + (Math.random() - .5) * 220 * dt; p.vy = p.vy * d + 14 * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
    for (const w of this.wisps) { w.t += dt; w.a += w.bend * dt; w.v *= Math.exp(-dt * .9); w.x += Math.cos(w.a) * w.v * dt; w.y += Math.sin(w.a) * w.v * dt; if (w.t - (w.trail.at(-1)?.[3] ?? -1) > .015) w.trail.push([w.x, w.y, w.a, w.t]); while (w.trail[0]?.[3] < w.t - .24) w.trail.shift(); }
    this.dust = this.dust.filter(p => p.t < p.life); this.wisps = this.wisps.filter(p => p.t < p.life);
  }
  draw(x) {
    x.save(); x.globalCompositeOperation = 'lighter';
    for (const p of this.dust) { x.globalAlpha = (1 - p.t / p.life) * .95; x.fillStyle = p.s > 1.2 ? p.h.hot : p.h.c; x.fillRect(p.x, p.y, p.s * 1.3, p.s * 1.3); }
    for (const w of this.wisps) {
      const n = w.trail.length; if (n < 4) continue;
      const a = Math.min(1, w.t * 8) * (1 - w.t / w.life), l = [], r = [];
      w.trail.forEach(([px, py, an], i) => { const s = Math.sin(Math.PI * i / (n - 1)) * 1.7; l.push([px - Math.sin(an) * s, py + Math.cos(an) * s]); r.unshift([px + Math.sin(an) * s, py - Math.cos(an) * s]); });
      x.globalAlpha = a * .4; x.drawImage(glow(w.h), w.x - 16, w.y - 16, 32, 32);
      x.globalAlpha = a; x.fillStyle = w.h.hot; x.beginPath(); for (const p of [...l, ...r]) x.lineTo(p[0], p[1]); x.fill();
    }
    x.restore();
  }
}

/* ---------- 연주 화면 ---------- */
const cv = $('stage'), g = cv.getContext('2d'), sparks = new Sparks();
let W = 0, H = 0, geo, body = null, bodyKey = '';
function measure() {
  const r = cv.getBoundingClientRect(), k = DPR();
  W = r.width; H = r.height; cv.width = W * k; cv.height = H * k; g.setTransform(k, 0, 0, k, 0, 0); bars.clear(); bodyKey = ''; dirty = true;
}
new ResizeObserver(measure).observe(cv);
function layout() {
  const css = getComputedStyle(document.querySelector('main'));   // 노치 여백은 main 의 scroll-padding 에 담아 둔다
  const l = Math.max(8, parseFloat(css.scrollPaddingLeft) || 0), r = Math.max(8, parseFloat(css.scrollPaddingRight) || 0);
  const room = W - l - r, w = room * cfg.width / 100, x = l + (room - w) * cfg.shiftx / 100;
  const kh = cfg.tines ? H * cfg.size / 100 : 0;
  return { x, w, lw: w / 17, line: cfg.tines ? H - kh : H - 30, kh };
}
const label = m => ({ text: String(NAMES[cfg.label][DEG[m % 12]]), dots: Math.floor(m / 12) - 5 });
function mark(x, m, cx, cy, size, fill) {
  const { text, dots } = label(m);
  x.fillStyle = fill; x.font = `400 ${Math.max(16, Math.round(size / 16) * 16)}px "NeoDunggeunmo","Apple SD Gothic Neo",monospace`; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(text, cx, cy);
  for (let i = 0; i < dots; i++) { x.beginPath(); x.arc(cx + (i - (dots - 1) / 2) * size * .34, cy - size * .72, Math.max(1.1, size * .085), 0, 7); x.fill(); }
}
const tineLen = (i, h) => h * (.9 - Math.abs(i - 8) * .046);
const force = new Float32Array(17).fill(1);
function strike(i, power = 1) { hit[i] = performance.now(); force[i] = Math.min(1.3, power); if (geo?.lw) sparks.burst(geo.x + (i + .5) * geo.lw, geo.line, hue(i), power); dirty = true; }

function draw(now) {
  geo = layout();
  if (geo.w < 50 || H < 50) return;
  const { x, w, lw, line, kh } = geo, pps = cfg.zoom, Y = t => line - (t - pos) * pps;
  const sky = g.createLinearGradient(0, 0, 0, line);
  sky.addColorStop(0, '#04020c'); sky.addColorStop(.65, '#0a0522'); sky.addColorStop(1, '#170b3d');
  g.fillStyle = sky; g.fillRect(0, 0, W, H);
  for (let i = 0; i <= 17; i++) { g.fillStyle = i === 8 || i === 9 ? 'rgba(170,150,255,.17)' : 'rgba(150,130,255,.07)'; g.fillRect(x + i * lw - .5, 0, 1, line); }
  for (const [t, n] of [[A, 'A'], [B, 'B']]) if (t !== null) {
    g.fillStyle = '#ff5c9a'; g.fillRect(x, Y(t) - .5, w, 1); g.font = '400 16px "NeoDunggeunmo",monospace'; g.textAlign = 'left'; g.textBaseline = 'bottom'; g.fillText(n, x + 5, Y(t) - 3);
  }
  const fs = Math.max(10.5, Math.min(19, lw * .5)), nw = Math.max(13, Math.min(30, lw * .56));
  g.save(); g.beginPath(); g.rect(0, 0, W, line); g.clip();
  for (const n of notes) {
    const y = Y(n[0]);
    if (y < -PAD) break;
    const h = Math.max(fs * 1.9, Math.min(n[1], 2) * pps - 5);
    if (y - h > line + PAD) continue;
    const i = LANE[n[2]], cx = x + (i + .5) * lw;
    stamp(g, hue(i), nw, h, cx, y);
    mark(g, n[2], cx, y - fs * .72, fs, '#160a38');
  }
  g.restore();
  if (cfg.tines) kalimba(x, w, lw, line, kh, now);
  else KEYS.forEach((m, i) => mark(g, m, x + (i + .5) * lw, line + 18, Math.min(fs, 15), hue(i).c));
  // 자홍색 선과 닿은 자리의 빛
  g.fillStyle = 'rgba(255,45,120,.22)'; g.fillRect(0, line - 3, W, 6);
  g.fillStyle = '#ff3d84'; g.fillRect(0, line - .75, W, 1.5);
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 17; i++) {
    const d = 1 - (now - hit[i]) / 650;
    if (d <= 0) continue;
    const cx = x + (i + .5) * lw, R = 60 + lw * 2.4;
    g.globalAlpha = Math.min(1, d) * .6; g.drawImage(glow(hue(i)), cx - R, line - R, R * 2, R * 2);
    g.globalAlpha = Math.min(1, d); g.drawImage(glow(hue(i)), cx - R * .3, line - R * .3, R * .6, R * .6);
  }
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  sparks.draw(g); drawFloats(g, now);
  if (document.body.classList.contains('wide')) { g.fillStyle = '#b78cff'; g.fillRect(0, 0, W * Math.max(0, pos) / total, 2); }
}
function kalimba(x, w, lw, top, h, now) {
  const key = [x, w, top, h, cfg.label, W].join();
  if (key !== bodyKey) { bodyKey = key; body = paintBody(x, w, lw, h); }
  g.drawImage(body.base, 0, top, W, h);
  const px = h * .12 + Math.max(7, h * .05) / 2;   // 건반이 막대를 받침점으로 흔들린다
  KEYS.forEach((m, i) => {
    const d = Math.max(0, Math.min(1, 1 - (now - hit[i]) / 700)), want = need?.has(m);
    const len = tineLen(i, h), tw = lw * .74, tx = x + i * lw + (lw - tw) / 2, c = hue(i).rgb, q = want ? .6 + .3 * Math.sin(now / 160) : d;
    const t = (now - hit[i]) / 1000, moving = t >= 0 && t < .6;
    g.save();
    if (moving) {
      const p = force[i], cx = tx + tw / 2, cy = top + px;
      const ang = calm.matches ? 0 : .02 * p * Math.exp(-t / .13) * Math.sin(2 * Math.PI * 7.5 * t) * (i % 2 ? 1 : -1);
      const sq = 1 - .018 * p * Math.exp(-t / .07) * Math.min(1, t / .012 + .5);   // 처음엔 살짝 눌렸다가
      g.translate(cx, cy); g.rotate(ang); g.scale(1 - (1 - sq) * .4, sq); g.translate(-cx, -cy);
      dirty = true;
    }
    const sp = body.tines[i];
    g.drawImage(sp.c, sp.x, top + sp.y, sp.w, sp.h);
    if (!d && !want) { g.restore(); return; }
    const s = g.createLinearGradient(0, top, 0, top + len);
    s.addColorStop(0, `rgba(255,255,255,${.8 * q})`); s.addColorStop(.3, `rgba(${c},${.6 * q})`); s.addColorStop(1, `rgba(${c},${.3 * q})`);
    g.globalCompositeOperation = 'lighter'; g.fillStyle = s; rr(g, tx, top, tw, len, [0, 0, tw * .42, tw * .42]); g.fill(); g.globalCompositeOperation = 'source-over';
    const fs = Math.max(10.5, Math.min(19, lw * .46));
    mark(g, m, tx + tw / 2, top + len - fs * 1.15, fs, '#150b30');
    if (want) dirty = true;
    g.restore();
  });
  g.drawImage(body.bar, 0, top, W, h);
}
function paintBody(x, w, lw, h) {
  const [c, b, k] = canvas(W, h), fs = Math.max(10.5, Math.min(19, lw * .46));
  let s = b.createLinearGradient(0, 0, 0, h);
  s.addColorStop(0, '#2a1c4a'); s.addColorStop(.25, '#150e29'); s.addColorStop(1, '#07050f');
  b.fillStyle = '#05030c'; b.fillRect(0, 0, W, h);
  b.fillStyle = s; b.fillRect(x - 8, 0, w + 16, h);
  b.save(); b.beginPath(); b.rect(x - 8, 0, w + 16, h); b.clip();
  for (let i = 0; i < 46; i++) {   // 검게 칠한 나무의 결
    const y = h * i / 46 + Math.sin(i * 7.3) * 4;
    b.strokeStyle = `rgba(190,160,255,${.02 + .035 * Math.abs(Math.sin(i * 2.7))})`; b.lineWidth = .6 + Math.abs(Math.sin(i * 1.9));
    b.beginPath(); b.moveTo(x - 8, y); b.bezierCurveTo(x + w * .3, y + 9 * Math.sin(i), x + w * .65, y - 11 * Math.cos(i * .7), x + w + 8, y + 5 * Math.sin(i * 1.3)); b.stroke();
  }
  b.restore();
  const hr = Math.min(w * .085, h * .15);
  b.fillStyle = '#020106'; b.beginPath(); b.arc(x + w / 2, h - hr * .5, hr, 0, 7); b.fill();
  b.strokeStyle = 'rgba(190,160,255,.35)'; b.lineWidth = 1; b.stroke();
  const tines = KEYS.map((m, i) => {
    const len = tineLen(i, h), tw = lw * .74, r = [0, 0, tw * .42, tw * .42], pad = 16, [tc, b, k] = canvas(tw + pad * 2, len + pad * 2), tx = pad;
    b.translate(0, pad);
    b.save(); b.shadowColor = 'rgba(0,0,0,.85)'; b.shadowBlur = 9 * k; b.shadowOffsetX = 2 * k; b.shadowOffsetY = 6 * k; b.fillStyle = '#000'; rr(b, tx, 0, tw, len, r); b.fill(); b.restore();
    s = b.createLinearGradient(tx, 0, tx + tw, 0);
    for (const [o, v] of [[0, '#4d4766'], [.14, '#a9a3c4'], [.36, '#f4f1ff'], [.55, '#c3bddb'], [.85, '#837c9f'], [1, '#3b3553']]) s.addColorStop(o, v);
    b.fillStyle = s; rr(b, tx, 0, tw, len, r); b.fill();
    s = b.createLinearGradient(0, 0, 0, len);
    s.addColorStop(0, 'rgba(120,80,230,.5)'); s.addColorStop(.3, 'rgba(22,12,50,.5)'); s.addColorStop(.7, 'rgba(22,12,50,.16)'); s.addColorStop(1, 'rgba(255,255,255,.12)');
    b.fillStyle = s; b.fill();
    b.strokeStyle = 'rgba(255,255,255,.35)'; b.lineWidth = .7; b.beginPath(); b.moveTo(tx + tw * .12, len - tw * .3); b.quadraticCurveTo(tx + tw / 2, len + tw * .04, tx + tw * .88, len - tw * .3); b.stroke();
    mark(b, m, tx + tw / 2, len - fs * 1.15, fs, '#150b30');
    return { c: tc, x: x + i * lw + (lw - tw) / 2 - pad, y: -pad, w: tw + pad * 2, h: len + pad * 2 };
  });
  const [bc, bb] = canvas(W, h), by = h * .12, bh = Math.max(7, h * .05);   // 건반을 누르는 금속 막대
  { const b = bb;
  b.save(); b.shadowColor = '#000'; b.shadowBlur = 8 * k; b.shadowOffsetY = 4 * k;
  s = b.createLinearGradient(0, by, 0, by + bh);
  s.addColorStop(0, '#8d84ad'); s.addColorStop(.3, '#e6e0fa'); s.addColorStop(.55, '#6a6288'); s.addColorStop(1, '#241d3b');
  b.fillStyle = s; rr(b, x - 4, by, w + 8, bh, bh / 2); b.fill(); b.restore(); }
  return { base: c, tines, bar: bc };
}

/* ---------- 홈 화면의 빛 ---------- */
const hero = $('hero'), hg = hero.getContext('2d'), hs = new Sparks(), heroHits = [];
let HW = 0, HH = 0, ht = 1.2;
const demo = SONGS.find(s => s.id === 'canon2').notes, demoLen = demo.at(-1)[0] + 2;
new ResizeObserver(() => { const r = hero.getBoundingClientRect(), k = DPR(); HW = r.width; HH = r.height; hero.width = HW * k; hero.height = HH * k; hg.setTransform(k, 0, 0, k, 0, 0); drawHero(0); }).observe(hero);
function drawHero(dt) {
  if (HW < 50) return;
  const was = ht; ht = (ht + dt) % demoLen;
  const line = HH - 1.5, lw = HW / 17, pps = 95;
  hg.clearRect(0, 0, HW, HH);
  for (const n of demo) {
    const i = LANE[n[2]], cx = (i + .5) * lw, y = line - (n[0] - ht) * pps, len = Math.max(16, n[1] * pps - 6);
    if (y - len < line + PAD && y > -PAD) stamp(hg, hue(i), 7, len, cx, y);
    if (n[0] > was && n[0] <= ht) { hs.burst(cx, line, hue(i), 1); heroHits.push([cx, 1, hue(i)]); }
  }
  hg.globalCompositeOperation = 'lighter';
  for (const p of heroHits) { p[1] -= dt * 1.6; if (p[1] > 0) { hg.globalAlpha = p[1]; hg.drawImage(glow(p[2]), p[0] - 90, line - 90, 180, 180); } }
  hg.globalAlpha = 1; hg.globalCompositeOperation = 'source-over';
  while (heroHits.length && heroHits[0][1] <= 0) heroHits.shift();
  hs.step(dt); hs.draw(hg);
  hg.fillStyle = '#ff3d84'; hg.fillRect(0, line - .5, HW, 1.5);
}

/* ---------- 채점 ---------- */
let run = { full: false, done: new Set(), hits: 0, wrong: 0, exact: 0 }, floats = [];
const best = read('kalimba.best', {});
const startRun = full => { run = { full, done: new Set(), hits: 0, wrong: 0, exact: 0 }; };
function float(i, text, good) { floats.push({ i, text, good, at: performance.now() }); if (floats.length > 12) floats.shift(); }
function judge(i, m) {
  if (!playing) return;
  if (cfg.wait) {
    if (need?.has(m)) { run.hits++; run.good = performance.now(); float(i, '', true); }
    else if (mic && performance.now() - (run.good ?? -999) < 350) return;   // 방금 친 음의 울림
    else if (!need && notes.slice(cue, cue + 4).some(n => n[2] === m && n[0] - pos < .35 * speed)) return;   // 조금 일찍 친 음은 닿을 때 센다
    else run.wrong++;
    return;
  }
  const at = pos - (mic ? .09 * speed : 0);   // 마이크는 조금 늦게 들린다
  let pick = -1, off = .3;
  for (let k = 0; k < notes.length; k++) {
    const d = (at - notes[k][0]) / speed;
    if (d < -.3) break;
    if (notes[k][2] === m && Math.abs(d) < Math.abs(off) && !run.done.has(k)) { pick = k; off = d; }
  }
  if (pick < 0) { run.wrong++; return; }
  run.done.add(pick); run.hits++;
  const exact = Math.abs(off) < .1;
  if (exact) run.exact++;
  float(i, exact ? '정확' : off < 0 ? '빨라요' : '늦어요', exact);
}
function finish() {
  if (!run.full || run.hits < Math.max(3, notes.length / 4)) return;
  const all = cfg.wait ? run.hits + run.wrong : notes.length + run.wrong, pct = Math.round(run.hits / all * 100), kind = cfg.wait ? 'w' : 'r';
  const saved = cfg.wait || speed >= 1, old = best[song.id]?.[kind], top = saved && (old === undefined || pct > old);
  if (top) { best[song.id] = { ...best[song.id], [kind]: pct }; write('kalimba.best', best); }
  $('pct').textContent = pct + '%';
  $('verdict').textContent = top ? (old === undefined ? '첫 기록이에요' : `최고 기록이에요. 지난 기록은 ${old}%`) : saved ? `최고 기록은 ${old}%` : '빠르기 100%부터 최고 기록으로 남아요';
  $('facts').replaceChildren(...[[cfg.wait ? '기다리기 모드' : '따라치기', `빠르기 ${Math.round(speed * 100)}%`], ['맞은 음', `${run.hits} / ${notes.length}`], ...(cfg.wait ? [] : [['박자까지 정확', `${run.exact}`]]), ['잘못 친 음', `${run.wrong}`]]
    .map(([a, b]) => { const d = el('div'); d.append(el('dt', '', a), el('dd', '', b)); return d; }));
  $('result').showModal();
}
function drawFloats(x, now) {
  floats = floats.filter(f => now - f.at < 700);
  for (const f of floats) {
    const t = Math.max(0, (now - f.at) / 700), cx = geo.x + (f.i + .5) * geo.lw;
    x.globalAlpha = 1 - t; x.strokeStyle = x.fillStyle = f.good ? '#fff' : '#ffb3d0';
    x.lineWidth = 2; x.beginPath(); x.arc(cx, geo.line, 10 + t * 34, Math.PI, 0); x.stroke();
    if (f.text) { x.font = '400 16px "NeoDunggeunmo",monospace'; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.lineWidth = 4; x.strokeStyle = '#04020c'; const px = Math.min(W - 26, Math.max(26, cx)), py = geo.line - 34 - t * 22; x.strokeText(f.text, px, py); x.fillText(f.text, px, py); }
  }
  x.globalAlpha = 1;
  if (floats.length) dirty = true;
}

/* ---------- 재생 ---------- */
let prev = 0, shown = '', slow = 0;
function frame(now) {
  const dt = Math.min(.1, (now - prev) / 1000); prev = now;
  if (playing && dt < .1) {
    slow = Math.max(0, slow + (dt > .024 ? dt : -dt));
    if (slow > 1.5 && cap > 1) { cap = cap > 2 ? 1.6 : 1; slow = 0; measure(); }
  }
  if (playing && !need) {
    pos += dt * speed;
    const live = !cfg.wait, ahead = live ? .05 * speed : 0;
    while (cue < notes.length && notes[cue][0] <= pos + ahead) {
      const n = notes[cue];
      if (live) {
        const delay = (n[0] - pos) / speed;
        if ((cfg.guide && !mic) || preview) sound(n[2], delay);
        setTimeout(() => strike(LANE[n[2]]), Math.max(0, delay * 1000));
        cue++;
      } else {
        need = new Set(); pos = n[0];
        while (cue < notes.length && notes[cue][0] <= n[0] + .05) need.add(notes[cue++][2]);
        for (const m of need) if (now - (early[m] ?? -9999) < 330) { need.delete(m); early[m] = -9999; run.hits++; run.good = now; }
        if (!need.size) { need = null; continue; }
        break;
      }
    }
    if (B !== null && pos >= B && !need) goto(A);
    else if (pos >= total) { pos = total; const own = !preview; setPlay(false); if (own) finish(); }
    dirty = true;
  }
  if (mic?.tune) tuneStep(now); else if (mic && !home) listen(now);
  if (home) { if (!calm.matches && !document.hidden) drawHero(dt); requestAnimationFrame(frame); return; }
  if (playing && !need && geo) for (const n of notes) {   // 음이 울리는 동안 빛 가루가 계속 난다
    if (n[0] > pos) break;
    if (pos < n[0] + Math.min(n[1], 2) * .8 && Math.random() < dt * 16) { const i = LANE[n[2]]; sparks.burst(geo.x + (i + .5) * geo.lw, geo.line, hue(i), .14); hit[i] = Math.max(hit[i], now - 430); }
  }
  if (sparks.alive) { sparks.step(dt); dirty = true; }
  if (dirty || now - Math.max(...hit) < 750) {
    dirty = false; draw(now);
    const s = clock(pos);
    if (s !== shown) $('now').textContent = shown = s;
    if (document.activeElement !== $('seek') || playing) paint($('seek'), Math.max(0, pos) / total * 1000);
  }
  requestAnimationFrame(frame);
}
function paint(r, v) { if (v !== undefined) r.value = v; r.style.setProperty('--p', (r.value - r.min) / (r.max - r.min) * 100 + '%'); }

/* ---------- 터치 ---------- */
const fingers = new Map();
function pluck(i) {
  const m = KEYS[i];
  sound(m); heard(i, 1.2);
}
const early = {};   // 조금 일찍 친 음도 맞은 것으로 친다
function heard(i, power) {
  const m = KEYS[i];
  judge(i, m); strike(i, power); if (!need) early[m] = performance.now();
  if (need?.delete(m) && !need.size) need = null;
}
const laneAt = e => { const r = cv.getBoundingClientRect(), i = Math.floor((e.clientX - r.left - geo.x) / geo.lw); return i >= 0 && i < 17 ? i : -1; };
// 건반 사이 틈을 누르면 양옆 두 건반이 같이 울린다 (엄지 하나로 두 건반을 누르듯)
function lanesAt(e) {
  const r = cv.getBoundingClientRect(), u = (e.clientX - r.left - geo.x) / geo.lw, i = Math.floor(u), f = u - i;
  if (i < 0 || i > 16) return [];
  if (cfg.pair && f < .2 && i > 0) return [i - 1, i];
  if (cfg.pair && f > .8 && i < 16) return [i, i + 1];
  return [i];
}
cv.addEventListener('pointerdown', e => {
  e.preventDefault();
  const y = e.clientY - cv.getBoundingClientRect().top;
  try { cv.setPointerCapture(e.pointerId); } catch {}
  if (cfg.tines && y >= geo.line) { const k = lanesAt(e); fingers.set(e.pointerId, { i: k }); k.forEach(pluck); }
  else fingers.set(e.pointerId, { y, pos, was: playing });
});
cv.addEventListener('pointermove', e => {
  const f = fingers.get(e.pointerId);
  if (!f) return;
  if ('i' in f) {   // '쓸어서 치기'를 켰을 때만 지나가는 건반이 울린다
    if (cfg.swipe) { const k = lanesAt(e); k.filter(i => !f.i.includes(i)).forEach(pluck); f.i = k; }
    return;
  }
  if (free) return;
  const dy = e.clientY - cv.getBoundingClientRect().top - f.y;
  if (Math.abs(dy) > 8 || f.moved) { f.moved = true; setPlay(false); goto(Math.max(LEAD, Math.min(total, f.pos + dy / cfg.zoom))); }
});
for (const t of ['pointerup', 'pointercancel']) cv.addEventListener(t, e => {
  const f = fingers.get(e.pointerId); fingers.delete(e.pointerId);
  if (t !== 'pointerup' || !f || 'i' in f) return;
  if (!f.moved) setPlay(!playing); else if (f.was) setPlay(true);
});
for (const t of ['touchstart', 'touchmove', 'gesturestart', 'contextmenu']) cv.addEventListener(t, e => e.preventDefault(), { passive: false });

/* ---------- 마이크로 진짜 칼림바 듣기 ---------- */
// 건반 17개의 음높이만 지켜보다가, 새로 커진 음을 친 것으로 본다. 소리는 저장하거나 보내지 않는다.
let mic = null, quietUntil = 0;
const micError = e => e.name === 'NotAllowedError' && self === top ? '마이크를 허용해야 들을 수 있어요. 브라우저 설정에서 켜 주세요' : '이 화면에서는 마이크를 쓸 수 없어요';
async function micOn(mode) {
  const tune = mode === 'tune';
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('none');
  audio();
  try { navigator.audioSession.type = 'play-and-record'; } catch {}
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  const src = ac.createMediaStreamSource(stream), an = ac.createAnalyser();
  an.fftSize = tune ? 16384 : 8192; an.smoothingTimeConstant = 0; an.minDecibels = -120; src.connect(an);
  const hz = ac.sampleRate / an.fftSize;
  const bins = KEYS.map(m => { const f = 440 * 2 ** ((m - 69) / 12); return [Math.floor(f * .982 / hz), Math.ceil(f * 1.018 / hz)]; });
  mic = { tune, hz, stream, src, an, bins, data: new Float32Array(an.frequencyBinCount), past: [], last: new Float64Array(17), nf: null, lo: Math.floor(230 / hz), hi: Math.ceil(1500 / hz) };
  stream.getTracks()[0].onended = micOff;
  if (tune) return;
  // 따라치기·기다리기·자유 연주 어디서든 진짜 칼림바로 친 음이 화면 칼림바에 표시되고 채점된다
  if (!cfg.tines) showTines(true);
  $('mic').setAttribute('aria-pressed', true);
  say(cfg.wait ? '칼림바 소리를 듣고 있어요. 맞는 음을 치면 넘어가요' : '칼림바 소리를 듣고 있어요. 친 음이 화면 칼림바에 표시돼요');
}
// 아이폰은 음높이를 정확히 들으려고 자동 음량을 끄면 마이크 소리가 아주 작아진다.
// 그래서 정해진 크기 대신 방의 잡음보다 얼마나 큰지로 판단한다 (칼림바 음역의 아래쪽 30% 값을 잡음으로 본다).
function floorOf({ data, lo, hi }) {
  const v = Array.from(data.subarray(lo, hi)).sort((x, y) => x - y);
  return Math.max(-125, v[Math.floor(v.length * .3)]);
}
function micOff() {
  if (!mic) return;
  mic.stream.getTracks().forEach(t => t.stop()); mic.src.disconnect(); const { tune } = mic; mic = null;
  try { navigator.audioSession.type = 'playback'; } catch {}
  if (tune) return;
  $('mic').setAttribute('aria-pressed', false);
}
function listen(now) {
  const { an, bins, data, past, last } = mic;
  an.getFloatFrequencyData(data);
  const level = bins.map(([a, b]) => { let v = -120; for (let i = a; i <= b; i++) v = Math.max(v, data[i]); return v; });
  const top = Math.max(...level), floor = floorOf(mic);
  // 건반마다 평소 잡음 크기를 따로 기억한다 (낮은 음 쪽은 방 잡음이 더 크다). 조용할 때는 빨리, 소리가 날 때는 아주 천천히 따라간다
  const nf = mic.nf ||= level.slice();
  level.forEach((v, i) => { nf[i] += (v - nf[i]) * (v < nf[i] + 6 ? .05 : .004); });
  while (past.length && past[0].now < now - 230) past.shift();
  // 곧 칠 음은 조금 작게 들려도 받아들인다 (따라치기에서는 지금 줄에 닿는 음, 기다리기에서는 기다리는 음)
  const soon = new Set();
  if (playing && !cfg.wait) for (let k = Math.max(0, cue - 8); k < notes.length && notes[k][0] - pos < .35 * speed; k++) if (pos - notes[k][0] < .35 * speed) soon.add(notes[k][2]);
  if (now > quietUntil && past.length > 3) level.forEach((v, i) => {
    const want = need?.has(KEYS[i]) || soon.has(KEYS[i]), [a, b] = bins[i];
    if (v < floor + (want ? 16 : 20) || v < nf[i] + (want ? 14 : 18) || v < top - (want ? 20 : 11) || now - last[i] < 220) return;
    // 한 번 친 음이 커지는 동안은 빼고 비교해야 두 번 친 것으로 듣지 않는다
    const calmed = past.filter(p => p.now > last[i] + 200);
    if (!calmed.length) return;
    const before = Math.min(...calmed.map(p => p.level[i]));
    if (v - before < (want ? 5 : 10)) return;
    // 바로 옆 음(온음 이내)을 방금 쳤고 그쪽이 더 크면, 그 소리가 번진 것이다 (미를 치면 파가 같이 잡히는 것)
    if (KEYS.some((m, j) => j !== i && Math.abs(m - KEYS[i]) <= 2 && now - last[j] < 300 && level[j] > v + 3)) return;
    const w = Math.max(3, Math.round((b - a) / 2) + 2);
    if (data[a - w] > v - 5 || data[b + w] > v - 5) return;   // 뾰족한 음이 아니라 잡음
    last[i] = now; heard(i, 1.2);
  });
  past.push({ now, level });
}
$('mic').onclick = async () => {
  if (mic) { micOff(); return; }
  try { await micOn(); }
  catch (e) {
    try { navigator.audioSession.type = 'playback'; } catch {}
    say(micError(e));
  }
};

// 양손으로 칠 때 화면이 확대되거나 줄지 않게 한다 (아이폰 Safari 는 viewport 설정만으로는 막히지 않는다)
for (const t of ['gesturestart', 'gesturechange', 'gestureend', 'dblclick']) document.addEventListener(t, e => e.preventDefault(), { passive: false });
document.addEventListener('touchmove', e => { if (e.touches.length > 1 && e.cancelable) e.preventDefault(); }, { passive: false });

/* ---------- 단추 ---------- */
$('play').onclick = () => setPlay(!playing);
$('back').onclick = () => goto(A ?? LEAD);
$('seek').oninput = e => { goto(e.target.value / 1000 * total); paint(e.target); };
function abLabel() { $('ab').textContent = A === null ? 'A-B' : B === null ? 'A-?' : 'A↻B'; $('ab').setAttribute('aria-pressed', A !== null); dirty = true; }
$('ab').onclick = () => {
  if (A === null) { A = Math.max(0, pos); say('시작점을 정했어요. 끝낼 곳에서 한 번 더 누르세요'); }
  else if (B === null) { if (pos < A + .5) { A = null; say('끝점이 시작점보다 앞이라 취소했어요'); } else { B = pos; goto(A); say('이 구간을 반복해요. 다시 누르면 풀려요'); } }
  else A = B = null;
  abLabel();
};
const strips = { fit: 'strip', speed: 'pace' };
for (const [b, s] of Object.entries(strips)) $(b).onclick = () => {
  const v = $(s).hidden;
  for (const [b2, s2] of Object.entries(strips)) { const on = v && s2 === s; $(s2).hidden = !on; $(b2).setAttribute('aria-pressed', on); }
};
$('rate').oninput = e => { speed = e.target.value / 100; paint(e.target); $('speed').textContent = e.target.value + '%'; };
paint($('rate'), 100);
function showTines(v) { cfg.tines = v; $('tines').setAttribute('aria-pressed', v); if (!v && cfg.wait && !mic) { cfg.wait = $('wait').checked = false; need = null; } saveCfg(); dirty = true; }
$('tines').onclick = () => showTines(!cfg.tines);
$('fit').onclick = () => { const v = $('strip').hidden; $('strip').hidden = !v; $('fit').setAttribute('aria-pressed', v); };
$('gear').onclick = () => $('settings').showModal();
$('song').onclick = () => showHome(true);
for (const d of document.querySelectorAll('dialog')) if (d.id !== 'busy') d.addEventListener('click', e => { if (e.target === d || e.target.closest('[data-close]')) d.close(); });
for (const k of ['width', 'shiftx', 'zoom', 'size', 'vol']) { const r = $(k); paint(r, cfg[k]); r.oninput = () => { cfg[k] = +r.value; paint(r); saveCfg(); dirty = true; }; }
$('label').value = cfg.label; $('label').onchange = e => { cfg.label = e.target.value; saveCfg(); dirty = true; };
if (!VOICES[cfg.voice]) cfg.voice = 'wood';
$('voice').replaceChildren(...Object.entries(VOICES).map(([k, v]) => new Option(v.name, k)));
$('voice').value = cfg.voice;
$('voice').onchange = e => { cfg.voice = e.target.value; saveCfg(); audio(); warm(); [60, 67, 72, 76].forEach((m, i) => sound(m, i * .16)); };
$('pair').checked = cfg.pair; $('pair').onchange = e => { cfg.pair = e.target.checked; saveCfg(); };
$('swipe').checked = cfg.swipe; $('swipe').onchange = e => { cfg.swipe = e.target.checked; saveCfg(); };
$('guide').checked = cfg.guide; $('guide').onchange = e => { cfg.guide = e.target.checked; saveCfg(); };
$('wait').checked = cfg.wait; $('wait').onchange = e => { cfg.wait = e.target.checked; need = null; if (cfg.wait && !mic) showTines(true); saveCfg(); };
addEventListener('keydown', e => {
  if (document.querySelector('dialog[open]') || e.target.closest('input,select,button')) return;
  if (home) return;
  if (e.code === 'Space') { e.preventDefault(); setPlay(!playing); }
  if (e.key === 'ArrowLeft') goto(Math.max(LEAD, pos - 2));
  if (e.key === 'ArrowRight') goto(Math.min(total, pos + 2));
});
document.addEventListener('visibilitychange', () => { if (document.hidden) { setPlay(false); micOff(); } });

/* ---------- 홈 ---------- */
let home = false;
function showHome(v) {
  home = v; $('home').hidden = !v;
  document.querySelector('header').inert = document.querySelector('main').inert = v;
  if (v) { setPlay(false); micOff(); $('err').hidden = $('note').hidden = true; renderList(); } else dirty = true;
}
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
// 곡마다 다른 앞부분 음표 모양
function shape(ns) {
  const span = 11, NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 220 46'); svg.setAttribute('preserveAspectRatio', 'none'); svg.setAttribute('aria-hidden', 'true');
  for (const n of ns) {
    if (n[0] > span) break;
    const r = document.createElementNS(NS, 'rect');
    for (const [k, v] of Object.entries({ x: n[0] / span * 220, y: 41 - (n[2] - 60) / 28 * 38, width: Math.max(2.5, Math.min(n[1], 2) / span * 220 - 1.6), height: 3.2, rx: 1.6 })) r.setAttribute(k, v);
    if (LANE[n[2]] >= 8) r.setAttribute('class', 'r');
    svg.append(r);
  }
  return svg;
}
const CATS = ['전체', '추천', '즐겨찾기', '내 노래', '동요', '민요', '클래식', '캐럴'];
function renderList() {
  if ((!mine.length && cfg.cat === '내 노래') || (!cfg.fav.length && cfg.cat === '즐겨찾기')) cfg.cat = '전체';
  $('cats').replaceChildren(...CATS.filter(c => (c !== '내 노래' || mine.length) && (c !== '즐겨찾기' || cfg.fav.length)).map(c => {
    const b = el('button', '', c); b.setAttribute('aria-pressed', c === cfg.cat);
    b.onclick = () => { cfg.cat = c; saveCfg(); renderList(); };
    return b;
  }));
  const q = $('find').value.trim().toLowerCase();
  const rows = all().map(s => { const ns = build(s).notes; return { s, ns, lv: s.opt?.level ?? s.level ?? level(ns), own: mine.includes(s) }; })
    .filter(({ s, lv, own }) => (cfg.cat === '전체' || (cfg.cat === '추천' && PICKS.includes(s.id)) || (cfg.cat === '즐겨찾기' && cfg.fav.includes(s.id)) || (own ? '내 노래' : s.cat) === cfg.cat) && (cfg.level === '' || lv === +cfg.level) && s.title.toLowerCase().includes(q));
  $('backup').hidden = !mine.length || self !== top;
  $('count').textContent = rows.length ? `${rows.length}곡` : '맞는 노래가 없어요';
  $('list').replaceChildren(...rows.map(({ s, ns, lv, own }) => {
    const li = el('li'), b = el('button', 'card'), meta = el('span', 'meta');
    meta.append(el('em', 'lv' + lv, LEVELS[lv]), el('span', '', `${own ? '내 노래' : s.cat} · ${clock(ns.length ? ns.at(-1)[0] + 1 : 0)}`));
    b.append(shape(ns), el('strong', '', s.title), meta);
    const rec = best[s.id];
    if (rec) b.append(el('span', 'rec', [rec.r !== undefined && `따라치기 ${rec.r}%`, rec.w !== undefined && `기다리기 ${rec.w}%`].filter(Boolean).join(' · ')));
    const on = cfg.fav.includes(s.id), star = el('button', 'star');
    star.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 4l2.5 5.200 5.700.8-4.100 4 1 5.700L12 17l-5.100 2.700 1-5.700-4.100-4 5.700-.8z"/></svg>';
    star.setAttribute('aria-label', `${s.title} 즐겨찾기`); star.setAttribute('aria-pressed', on);
    star.onclick = () => { cfg.fav = on ? cfg.fav.filter(x => x !== s.id) : [...cfg.fav, s.id]; saveCfg(); renderList(); };
    if (s === song) b.setAttribute('aria-current', 'true');
    b.onclick = () => { load(s.id); showHome(false); };
    li.append(b, star);
    if (own) {
      const t = el('button', '', s.tab ? '고치기' : '다듬기'), x = el('button', '', '삭제'), box = el('div', 'acts');
      t.onclick = () => { load(s.id); showHome(false); s.tab ? openTab(s) : openTune(); };
      x.onclick = () => {
        if (x.dataset.sure) { mine.splice(mine.indexOf(s), 1); saveMine(); if (s === song) load('butterfly'); renderList(); }
        else { x.dataset.sure = 1; x.textContent = '정말 삭제'; x.style.color = '#ff7fae'; }
      };
      box.append(t, x); li.append(box);
    }
    return li;
  }));
}
$('find').oninput = renderList;
$('free').onclick = () => { showHome(false); freePlay(); };
// 자유 연주: 악보 없이 건반만
function freePlay() {
  setPlay(false); free = true; notes = []; total = 1; need = null; A = B = null; abLabel(); goto(LEAD);
  $('name').textContent = '자유 연주'; document.body.classList.add('free'); showTines(true); dirty = true;
}

$('level').value = cfg.level; $('level').onchange = e => { cfg.level = e.target.value; saveCfg(); renderList(); };

/* ---------- 숫자 악보 붙여넣기 ---------- */
let editing = null;
function openTab(s) {
  editing = s; $('tabname').value = s?.title || ''; $('tabtext').value = s?.tab || ''; $('bpm').value = s?.bpm || 100; paint($('bpm')); tabInfo(); $('tabs').showModal();
}
function tabInfo() {
  const { notes, bad } = parseTab($('tabtext').value, +$('bpm').value);
  $('tabinfo').textContent = !notes.length ? '숫자를 넣으면 여기에 난이도가 나와요.' : `음 ${notes.length}개 · ${LEVELS[level(notes)]}` + (bad ? ` · 17키보다 높은 음 ${bad}개는 빠져요` : '');
  $('tabsave').disabled = !notes.length;
}
$('paste').onclick = () => openTab(null);
$('tabtext').oninput = tabInfo;
$('bpm').oninput = e => { paint(e.target); tabInfo(); };
$('tabsave').onclick = () => {
  const v = { title: $('tabname').value.trim() || '숫자 악보', tab: $('tabtext').value, bpm: +$('bpm').value };
  if (editing) Object.assign(editing, v); else mine.unshift(editing = { id: 'm' + Date.now(), ...v });
  load(editing.id); saveMine(); $('tabs').close(); showHome(false);
};

/* ---------- 조율기 ---------- */
let heardCents = [], tuned = {}, tuneAt = 0;
async function openTuner() {
  tuned = {}; heardCents = []; drawTuner(null); $('tuner').showModal();
  try { await micOn('tune'); if (!$('tuner').open) micOff(); } catch (e) { $('tmsg').textContent = micError(e); }
}
function drawTuner(now) {
  $('tkeys').replaceChildren(...KEYS.map((m, i) => {
    const { text, dots } = label(m), c = tuned[m], s = el('span', c === undefined ? '' : Math.abs(c) <= 8 ? 'ok' : 'off');
    s.append(el('i', '', '•'.repeat(dots)), text);
    s.style.height = 40 + (8 - Math.abs(i - 8)) * 5 + 'px';
    if (now === m) s.classList.add('now');
    return s;
  }));
}
function tuneStep(now) {
  if (now - tuneAt < 60) return;
  tuneAt = now;
  const { an, data, hz } = mic;
  an.getFloatFrequencyData(data);
  let k = 0;
  for (let i = Math.floor(235 / hz), top = floorOf(mic) + 22; i < 1450 / hz; i++) if (data[i] > top) { top = data[i]; k = i; }
  if (!k) { heardCents = []; return; }
  const [a, b, c] = [data[k - 1], data[k], data[k + 1]], f = (k + (a - c) / (2 * (a - 2 * b + c))) * hz, midi = 69 + 12 * Math.log2(f / 440);
  const m = KEYS.reduce((x, y) => Math.abs(y - midi) < Math.abs(x - midi) ? y : x), cents = (midi - m) * 100;
  if (Math.abs(cents) > 95) return;
  if (heardCents[0]?.m !== m) heardCents = [];
  heardCents.push({ m, cents }); if (heardCents.length > 7) heardCents.shift();
  if (heardCents.length < 4) return;
  const v = Math.round(heardCents.map(h => h.cents).sort((x, y) => x - y)[heardCents.length >> 1]);
  tuned[m] = v;
  const { text, dots } = label(m);
  $('tname').replaceChildren(el('i', '', '•'.repeat(dots)), text); $('tneedle').style.left = 50 + Math.max(-50, Math.min(50, v)) + '%';
  $('tmsg').textContent = Math.abs(v) <= 8 ? '잘 맞아요' : v < 0 ? `${-v}센트 낮아요. 건반을 위쪽(받침 쪽)으로 밀어 짧게 하세요` : `${v}센트 높아요. 건반을 아래로 당겨 길게 하세요`;
  $('tuner').classList.toggle('good', Math.abs(v) <= 8);
  drawTuner(m);
}
$('tunebtn').onclick = openTuner;
$('sheetbtn').onclick = () => { location.href = 'sheet.html' + (cfg.song ? '?pick=' + encodeURIComponent(cfg.song) : ''); };
$('again').onclick = () => { $('result').close(); goto(LEAD); setPlay(true); };
$('other').onclick = () => { $('result').close(); showHome(true); };
$('tuner').addEventListener('close', micOff);

/* ---------- 설치 안내와 백업 ---------- */
const alone = navigator.standalone || matchMedia('(display-mode:standalone)').matches;
if (self === top && !alone && /iPhone|iPad/.test(navigator.userAgent) && !cfg.tipInstall) $('install').hidden = false;
$('installx').onclick = () => { $('install').hidden = true; cfg.tipInstall = true; saveCfg(); };
$('backup').onclick = async () => {
  const f = new File([JSON.stringify({ app: 'neon-kalimba', songs: mine })], '칼림바-내노래.json', { type: 'application/json' });
  if (navigator.canShare?.({ files: [f] }) && /iPhone|iPad|Android/.test(navigator.userAgent)) { try { await navigator.share({ files: [f] }); } catch {} return; }
  const a = el('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};
function restore(text) {
  let d; try { d = JSON.parse(text); } catch { throw new Error('decode'); }
  if (d?.app !== 'neon-kalimba' || !Array.isArray(d.songs)) throw new Error('decode');
  let n = 0;
  for (const s of d.songs) {
    const raw = Array.isArray(s.raw) && s.raw.every(r => Array.isArray(r) && r.length === 4 && r.every(Number.isFinite)) ? s.raw : null;
    const tab = typeof s.tab === 'string' ? s.tab : null;
    if (typeof s.id !== 'string' || typeof s.title !== 'string' || (!raw && !tab) || all().some(x => x.id === s.id)) continue;
    const base = { id: s.id.slice(0, 40), title: s.title.slice(0, 60) };
    mine.push(tab ? { ...base, tab, bpm: Math.min(240, Math.max(30, +s.bpm || 100)) }
      : { ...base, raw, opt: { dens: Math.min(100, Math.max(0, +s.opt?.dens || 0)), chord: !!s.opt?.chord, ...([0, 1, 2].includes(s.opt?.level) ? { level: s.opt.level, gap: PRESETS[s.opt.level].gap } : {}), ...(Number.isFinite(+s.opt?.from) && Number.isFinite(+s.opt?.to) && +s.opt.to > +s.opt.from && +s.opt.from >= 0 ? { from: +s.opt.from, to: +s.opt.to, hook: !!s.opt.hook } : {}), ...(s.opt?.midi === true ? { midi: true } : {}), shift: Math.max(-24, Math.min(24, Math.round(+s.opt?.shift || 0))) } });
    n++;
  }
  saveMine(); showHome(true);
  $('note').textContent = n ? `${n}곡을 되돌렸어요.` : '이미 모두 들어 있는 노래예요.'; $('note').hidden = false;
}

/* ---------- 변환 ---------- */
const ERR = {
  decode: '이 파일은 읽을 수 없어요. mp3, m4a, wav, MIDI 파일인지 확인해 주세요. 스트리밍 앱에서 저장한 파일은 잠겨 있어 안 돼요.',
  long: '10분이 넘는 음원은 변환할 수 없어요. 짧게 잘라서 넣어 주세요.',
  silent: '소리가 없는 파일이에요.',
  empty: '알아들을 수 있는 멜로디를 찾지 못했어요. 악기가 적은 음원으로 해 보세요.',
  engine: '변환 기능을 불러오지 못했어요. 인터넷 연결을 확인하고 다시 해 보세요.',
};
let stop = false;
$('add').onclick = () => $('file').click();
$('cancel').onclick = () => { stop = true; $('step').textContent = '취소하는 중'; };
$('busy').addEventListener('cancel', e => { e.preventDefault(); stop = true; });
$('file').onchange = async e => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  stop = false; setPlay(false); $('bar').value = 0; $('step').textContent = '준비 중'; $('busy').showModal();
  let wake; try { wake = await navigator.wakeLock.request('screen'); } catch {}
  try {
    if (/\.json$/i.test(f.name)) { const text = await f.text(); $('busy').close(); restore(text); return; }
    const buf = await f.arrayBuffer(), midi = buf.byteLength > 4 && new DataView(buf).getUint32(0) === 0x4d546864;
    const raw = midi ? Convert.fromMidi(buf) : await Convert.fromAudio(buf, (v, t) => { $('bar').value = v; if (!stop) $('step').textContent = `${t} · ${Math.round(v * 100)}%`; }, () => stop);
    if (stop) throw new Error('cancel');
    const s = { id: 'm' + Date.now(), title: f.name.replace(/\.[^.]+$/, '').slice(0, 60) || '내 노래', raw, opt: { ...PRESETS[1], level: 1, shift: 0 } };
    if (midi) Object.assign(s.opt, { dens: 100, midi: true });
    else { const c = Convert.chorus(raw); if (c) Object.assign(s.opt, c, { hook: true }); }   // 음원은 후렴만 먼저 (구간은 악보 다듬기에서 바꿀 수 있다)
    if (!build(s).notes.length) { s.opt.dens = 100; s.opt.gap = 0; if (!build(s).notes.length) throw new Error('empty'); }
    mine.unshift(s); saveMine(); load(s.id); $('busy').close(); showHome(false); openTune();
  } catch (err) {
    $('busy').close();
    if (err.message !== 'cancel') { console.error(err); showHome(true); failed(ERR[err.message] || '변환하다 문제가 생겼어요. 다른 앱을 닫고 다시 해 보세요.'); }
  } finally { try { wake?.release(); } catch {} }
};
function failed(t) { $('err').textContent = t; $('err').hidden = false; $('home').scrollTop = 0; }
function info() {
  $('info').textContent = !notes.length ? '남은 음이 없어요. 음 개수를 오른쪽으로 옮겨 보세요.'
    : `난이도 ${LEVELS[song.level]}, 음 ${notes.length}개${song.opt?.to ? ` (${clock(song.opt.from)}~${clock(song.opt.to)} 구간)` : ''}. 칼림바에 맞는 조로 자동으로 옮겼어요.` + (song.snapped ? ` 17키에 없는 반음 ${song.snapped}개는 가까운 음으로 바꿨어요.` : '');
  $('semi').textContent = (song.opt.shift > 0 ? '+' : '') + song.opt.shift;
}
function pickLevel() { for (const b of document.querySelectorAll('#levels button')) b.setAttribute('aria-pressed', +b.dataset.l === song.opt.level); }
const rawLen = s => Math.ceil(Math.max(...s.raw.map(n => n[0] + n[1])));
function showPart() {
  const L = rawLen(song), f = song.opt.from ?? 0, t = Math.min(song.opt.to ?? L, L), whole = f <= 0 && t >= L;
  for (const [id, v] of [['pfrom', f], ['pto', t]]) { $(id).max = L; paint($(id), Math.round(v)); }
  $('pfromt').textContent = clock(f); $('ptot').textContent = clock(t);
  $('alllen').textContent = clock(L); $('hooklen').textContent = song.opt.hook ? `${clock(f)}~${clock(t)}` : '자동으로 찾기';
  for (const b of document.querySelectorAll('#parts button')) b.setAttribute('aria-pressed', b.dataset.p === 'all' ? whole : !whole && !!song.opt.hook);
}
function setPart(f, t, hook = false) {
  const L = rawLen(song);
  song.opt.hook = hook;
  if (f <= 0 && t >= L) { delete song.opt.from; delete song.opt.to; } else { song.opt.from = Math.max(0, f); song.opt.to = Math.min(L, t); }
  showPart(); retune();
}
for (const b of document.querySelectorAll('#parts button')) b.onclick = () => {
  if (b.dataset.p === 'all') return setPart(0, Infinity);
  const c = Convert.chorus(song.raw);
  if (!c) { say('후렴을 찾지 못했어요. 시작과 끝을 직접 정해 보세요'); return; }
  setPart(c.from, c.to, true);
};
$('pfrom').oninput = e => { const t = song.opt.to ?? rawLen(song); setPart(Math.min(+e.target.value, t - 5), t); };
$('pto').oninput = e => { const f = song.opt.from ?? 0; setPart(f, Math.max(+e.target.value, f + 5)); };
function openTune() { showPart(); pickLevel(); $('title').value = song.title; paint($('dens'), song.opt.dens); $('chord').checked = song.opt.chord; info(); $('tune').showModal(); }
function retune() { load(song.id, true); saveMine(); info(); }
for (const b of document.querySelectorAll('#levels button')) b.onclick = () => {
  const l = +b.dataset.l;
  Object.assign(song.opt, PRESETS[l], { level: l }); paint($('dens'), song.opt.dens); $('chord').checked = song.opt.chord; pickLevel(); retune();
};
$('dens').oninput = e => { song.opt.dens = +e.target.value; paint(e.target); load(song.id, true); info(); };
$('dens').onchange = saveMine;
$('chord').onchange = e => { song.opt.chord = e.target.checked; retune(); };
$('down').onclick = () => { song.opt.shift--; retune(); };
$('up').onclick = () => { song.opt.shift++; retune(); };
$('title').onchange = e => { song.title = e.target.value.trim() || song.title; $('name').textContent = song.title; saveMine(); };
$('listen').onclick = () => { $('tune').close(); preview = true; goto(LEAD); setPlay(true); };

showTines(cfg.tines); load(cfg.song); showHome(true);
// 캔버스(건반 숫자, 떨어지는 음표 숫자)도 Neo둥근모로 그리려면 글꼴을 직접 불러 등록해야 한다.
// 아이폰 Safari 는 CSS 로만 선언한 글꼴을 캔버스에서 늦게 쓰거나 못 쓰는 경우가 있다.
if (window.FontFace) {
  const pix = new FontFace('NeoDunggeunmo', 'url(vendor/neodgm.woff2) format("woff2")');
  document.fonts.add(pix);
  pix.load().then(() => document.fonts.ready).then(() => { bodyKey = ''; bars.clear(); dirty = true; }, () => {});
}
requestAnimationFrame(t => { prev = t; frame(t); });
if (self === top && 'serviceWorker' in navigator && isSecureContext) {
  // 홈 화면 앱은 닫지 않으면 새로 열리지 않으니, 다시 볼 때마다 새 판을 확인하고 연주 중이 아니면 바로 새로 고친다
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').then(reg => addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); })).catch(() => {});
  let fresh = false;
  const reload = () => { if (fresh && !playing && !document.querySelector('dialog[open]')) location.reload(); };
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) { fresh = true; reload(); } });
  addEventListener('visibilitychange', reload); document.addEventListener('click', () => setTimeout(reload, 300));
}
}
