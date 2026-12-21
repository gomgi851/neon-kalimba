// 음원/MIDI → 17키 칼림바 악보. 모든 계산은 기기 안에서 한다.
// raw 음표 형식: [시작(초), 길이(초), MIDI 음높이, 세기 0~1]
const Convert = (() => {
  const RATE = 22050, HOP = 256, WIN = RATE * 2 - HOP, OVER = 30 * HOP, STEP = WIN - OVER, KEEP = 142;
  const LOW = 60, HIGH = 88, SCALE = new Set([0, 2, 4, 5, 7, 9, 11]);
  const mod12 = p => ((p % 12) + 12) % 12;
  const JOIN = .06, SLIDE = .1, FRAG = .18, HOOK = 48;
  let ready;

  function loadScript(src) {
    return new Promise((ok, no) => {
      const s = document.createElement('script');
      s.src = src; s.onload = ok;
      s.onerror = () => { s.remove(); no(new Error('engine')); };
      document.head.append(s);
    });
  }

  function engine() {
    ready ??= (async () => {
      if (!self.tf) await loadScript('vendor/tf.min.js');
      const r = await fetch('vendor/basic-pitch.json');
      if (!r.ok) throw new Error('engine');
      const m = await r.json();
      const bin = Uint8Array.from(atob(m.weights), c => c.charCodeAt(0));
      await tf.ready();
      return tf.loadGraphModel(tf.io.fromMemory({ modelTopology: m.modelTopology, weightSpecs: m.weightSpecs, weightData: bin.buffer }));
    })().catch(e => { ready = null; throw e; });
    return ready;
  }

  async function decode(buf) {
    const Ctx = self.OfflineAudioContext || self.webkitOfflineAudioContext;
    let a;
    try { a = await new Ctx(1, 1, RATE).decodeAudioData(buf); } catch { throw new Error('decode'); }
    const out = new Float32Array(a.length), n = a.numberOfChannels;
    for (let c = 0; c < n; c++) { const d = a.getChannelData(c); for (let i = 0; i < d.length; i++) out[i] += d[i] / n; }
    let peak = 0;
    for (const v of out) peak = Math.max(peak, Math.abs(v));
    if (peak < 1e-4) throw new Error('silent');
    for (let i = 0; i < out.length; i++) out[i] *= .9 / peak;
    return out;
  }

  async function fromAudio(buf, onProgress, cancelled) {
    onProgress(0, '음원을 읽는 중');
    const pcm = await decode(buf);
    if (pcm.length > RATE * 600) throw new Error('long');
    onProgress(.03, '음 인식 준비 중');
    const model = await engine();
    const pad = new Float32Array(pcm.length + OVER / 2);
    pad.set(pcm, OVER / 2);
    const wins = Math.ceil(pcm.length / STEP), frames = new Float32Array(wins * KEEP * 88), onsets = new Float32Array(wins * KEEP * 88);
    for (let w = 0; w < wins; w++) {
      if (cancelled()) throw new Error('cancel');
      const part = new Float32Array(WIN);
      part.set(pad.subarray(w * STEP, w * STEP + WIN));
      const [f, o] = tf.tidy(() => model.execute(tf.tensor(part, [1, WIN, 1]), ['Identity_1', 'Identity_2']).map(t => t.slice([0, 15, 0], [1, KEEP, 88])));
      frames.set(await f.data(), w * KEEP * 88);
      onsets.set(await o.data(), w * KEEP * 88);
      f.dispose(); o.dispose();
      onProgress(.08 + .9 * (w + 1) / wins, '음을 듣고 옮기는 중');
      await new Promise(r => setTimeout(r));
    }
    return extract(frames, onsets, wins * KEEP, t => (Math.floor(t / KEEP) * STEP + (t % KEEP) * HOP) / RATE, pcm.length / RATE);
  }

  function extract(F, O, T, time, total) {
    const notes = [];
    for (let k = 19; k < 79; k++) {
      const f = t => F[t * 88 + k], o = t => O[t * 88 + k], starts = [];
      for (let t = 2; t < T - 8; t++) {
        // 이미 울리는 음을 다시 친 것으로 보려면 더 또렷해야 한다 (목소리 떨림이 쪼개지지 않게)
        const ringing = starts.length && Math.min(f(t - 1), f(t - 2)) > .3;
        const peak = o(t) > (ringing ? .6 : .3) && o(t) >= o(t - 1) && o(t) > o(t + 1);
        const rise = f(t) - f(t - 2) > .22 && f(t) > .35 && f(t + 6) > .35;   // 노래처럼 시작이 부드러운 음
        const last = starts.at(-1);
        if (peak) { if (last && t - last.t < 7) { if (!last.peak) { last.t = t; last.peak = true; } } else starts.push({ t, peak }); }
        else if (rise && !ringing && !(last && t - last.t < 9)) starts.push({ t, peak: false });
      }
      starts.forEach((s, i) => {
        const stop = starts[i + 1]?.t ?? T;
        let e = s.t + 1, gap = 0;
        while (e < stop && gap < 8) { gap = f(e) < .25 ? gap + 1 : 0; e++; }
        e -= gap;
        if (e - s.t < 6) return;
        let sum = 0; const n = Math.min(e - s.t, 24);
        for (let t = s.t; t < s.t + n; t++) sum += f(t);
        const at = time(s.t);
        if (at < total) notes.push([+at.toFixed(3), +(time(Math.min(e, T - 1)) - at).toFixed(3), k + 21, +(sum / n).toFixed(2)]);
      });
    }
    return notes.sort((a, b) => a[0] - b[0] || a[2] - b[2]);
  }

  function fromMidi(buf) {
    const d = new DataView(buf); let p = 0;
    const str = n => { let s = ''; while (n--) s += String.fromCharCode(d.getUint8(p++)); return s; };
    const vlq = () => { let v = 0, b; do { b = d.getUint8(p++); v = v << 7 | b & 127; } while (b & 128); return v; };
    try {
      if (str(4) !== 'MThd') throw 0;
      const head = d.getUint32(p); p += 6;
      const tracks = d.getUint16(p); p += 2;
      const div = d.getUint16(p); p = 8 + head;
      const tempos = [], raw = [];
      for (let i = 0; i < tracks && p < d.byteLength; i++) {
        const id = str(4), end = d.getUint32(p) + (p += 4);
        if (id !== 'MTrk') { p = end; continue; }
        let tick = 0, run = 0; const on = {};
        while (p < end) {
          tick += vlq();
          let s = d.getUint8(p);
          if (s & 128) p++; else s = run;
          if (s === 255) { const type = d.getUint8(p++), n = vlq(); if (type === 81) tempos.push([tick, d.getUint32(p - 1) & 0xffffff]); p += n; continue; }
          if (s >= 240) { p += vlq(); continue; }
          run = s;
          const cmd = s >> 4, ch = s & 15, a = d.getUint8(p++), b = cmd === 12 || cmd === 13 ? 0 : d.getUint8(p++);
          if ((cmd === 9 || cmd === 8) && ch !== 9) {
            const key = ch * 128 + a;
            if (on[key]) { raw.push([on[key][0], tick, a, on[key][1]]); delete on[key]; }
            if (cmd === 9 && b) on[key] = [tick, b / 127];
          }
        }
        p = end;
      }
      tempos.sort((a, b) => a[0] - b[0]);
      const sec = t => {
        if (div & 0x8000) return t / ((256 - (div >> 8)) * (div & 255));
        let at = 0, last = 0, us = 500000;
        for (const [k, u] of tempos) { if (k >= t) break; at += (k - last) * us; last = k; us = u; }
        return (at + (t - last) * us) / div / 1e6;
      };
      return raw.map(([s, e, m, v]) => [+sec(s).toFixed(3), +Math.max(.08, sec(e) - sec(s)).toFixed(3), m, +(.4 + v * .5).toFixed(2)]).sort((a, b) => a[0] - b[0] || a[2] - b[2]);
    } catch { throw new Error('decode'); }
  }

  // 배음 때문에 잘못 잡힌 윗음 제거
  const clean = ns => ns.filter(n => !ns.some(m => Math.abs(m[0] - n[0]) < .06 && [12, 19, 24, 28].includes(n[2] - m[2]) && m[3] > n[3] * 1.35));

  // 주선율 찾기: 크고 높은 음을 자연스럽게 잇는 경로를 고른다
  function melody(ns) {
    const best = [], from = [];
    let top = -1;
    ns.forEach((n, i) => {
      const own = n[3] + (Math.min(n[2], 84) - 60) * .022 + Math.min(n[1], .5) * .4 - .25;
      best[i] = own; from[i] = -1;
      for (let j = i - 1; j >= 0 && i - j <= 40; j--) {
        const m = ns[j];
        if (n[0] - m[0] < .07) continue;
        const jump = Math.abs(n[2] - m[2]);
        let v = best[j] + own - Math.max(0, jump - 4) * .045;
        if (m[0] + m[1] > n[0] + .12 && m[2] > n[2] + 3) v -= .5;   // 윗음이 아직 울리는데 들어온 반주
        if (v > best[i]) { best[i] = v; from[i] = j; }
      }
      if (top < 0 || best[i] > best[top]) top = i;
    });
    const path = [];
    for (let i = top; i >= 0; i = from[i]) path.unshift(ns[i]);
    return path;
  }

  // 노래를 받아 적으면 생기는 부스러기를 정리한다: 한 음이 떨림 때문에 잘게 끊긴 것, 음 사이를 미끄러지며 스친 짧은 음.
  function tidy(mel) {
    let out = [];
    for (const n of mel) {
      const k = out.at(-1);
      if (k && k[2] === n[2] && n[0] - (k[0] + k[1]) < JOIN && Math.min(k[1], n[1]) < FRAG) { out[out.length - 1] = [k[0], Math.max(k[1], n[0] + n[1] - k[0]), k[2], Math.max(k[3], n[3])]; continue; }
      out.push(n);
    }
    out = out.filter((n, i) => {
      const a = out[i - 1], b = out[i + 1];
      if (!a || !b || n[1] >= SLIDE) return true;
      const glued = n[0] - (a[0] + a[1]) < .05 && b[0] - (n[0] + n[1]) < .05;
      const between = Math.min(Math.abs(n[2] - a[2]), Math.abs(n[2] - b[2])) <= 2;
      return !(glued && between);
    });
    return out;
  }

  // 피아노 악보(MIDI)용 주선율: 사람이 칼림바로 옮긴 피아노곡 14곡을 원곡과 맞대 보니
  // 같은 순간의 음 중 맨 윗음을 고른 경우가 88%였고, 윗음이 아직 울리는 동안 아래에서 치는 반주는 뺐다.
  function topLine(ns) {
    const out = [];
    for (const n of ns) {
      const k = out.at(-1);
      if (k && n[0] - k[0] < .03) { if (n[2] > k[2]) out[out.length - 1] = n; continue; }
      if (k && k[2] > n[2] && k[0] + k[1] > n[0] + .05) continue;
      out.push(n);
    }
    return out;
  }

  function autoShift(ns, key) {
    let best = 0, score = -Infinity;
    const all = ns.reduce((s, n) => s + Math.min(n[1], 1) + .1, 0) || 1;
    // 곡의 첫머리(앞 30%)를 두 배로 친다: 사람 편곡은 대표 선율이 나오는 첫 부분의 조를 따랐다 (터키 행진곡의 가단조 등)
    const t0 = ns[0]?.[0] ?? 0, span = (ns.at(-1)?.[0] ?? 1) - t0 || 1;
    const wt = n => (Math.min(n[1], 1) + .1) * ((n[0] - t0) / span < .3 ? 2 : 1), wall = ns.reduce((a, n) => a + wt(n), 0) || 1;
    for (let s = -36; s <= 36; s++) {
      let v = 0;
      for (const n of ns) {
        const p = n[2] + s, w = wt(n);
        v += w * ((SCALE.has(mod12(p)) ? 1 : 0) - (p < LOW || p > HIGH ? .6 : 0) - Math.abs(p - 73) * .004);
      }
      v = v / wall - Math.abs(s) * .0005;
      if (key !== undefined && mod12(s - key)) continue;
      if (v > score) { score = v; best = s; }
    }
    // 같은 조 안에서 옥타브를 다시 고른다: 멜로디의 가운데가 칼림바 가운데(가온 도 위 라~도)에 오게.
    // 맨 위로 몰리면 넘친 음이 아래로 접히면서 선율이 틀어진다.
    let pick = best, cost = Infinity;
    for (const o of [-24, -12, 0, 12, 24]) {
      const sh = best + o, ps = [];
      let out = 0;
      for (const n of ns) { const p = n[2] + sh, w = Math.min(n[1], 1) + .1; if (p < LOW || p > HIGH) out += w; ps.push(p); }
      ps.sort((a, b) => a - b);
      const c = out / all * 4 + Math.abs(ps[ps.length >> 1] - 71) / 12;
      if (c < cost) { cost = c; pick = sh; }
    }
    return pick;
  }

  function arrange(raw, opt) {
    const floor = .62 - opt.dens * .0045, from = opt.from ?? 0, to = opt.to ?? Infinity;
    const part = from > 0 || to < Infinity;
    // 구간만 쓸 때도 조는 노래 전체로 정한다 (짧은 구간만 보면 조를 잘못 고르기 쉽다)
    const line = ns => opt.midi ? topLine(ns) : tidy(melody(ns));
    const key = part ? autoShift(line(clean(raw.filter(n => n[3] >= floor)))) : undefined;
    let ns = clean(raw.filter(n => n[3] >= floor && n[0] >= from && n[0] < to));
    if (!ns.length) return { notes: [], snapped: 0 };
    let mel = opt.midi ? topLine(ns) : tidy(melody(ns));
    // 사람 편곡은 피아노곡의 빠른 음도 대부분 남긴다: 보통 난이도에서 MIDI는 아주 붙은 음만 줄인다
    const gap = opt.midi && opt.gap && opt.gap < .2 ? .06 : opt.gap;
    if (gap) {   // 쉬운 악보: 너무 빨리 이어지는 음은 큰 음 하나만 남긴다
      const keep = [];
      for (const n of mel) {
        const k = keep.at(-1);
        if (!k || n[0] - k[0] >= gap) keep.push(n);
        else if (n[3] > k[3] * 1.25) keep[keep.length - 1] = n;
      }
      mel = keep;
    }
    const shift = autoShift(mel, key) + opt.shift;
    let snapped = 0;
    const fit = p => {
      while (p < LOW) p += 12;
      while (p > HIGH) p -= 12;
      // 칼림바에 없는 반음: 사람 편곡은 라#만 시로 올리고(78%) 나머지는 바로 아래 음으로 내렸다
      if (!SCALE.has(mod12(p))) { snapped++; p += mod12(p) === 10 && p < HIGH ? 1 : -1; }
      return p;
    };
    const t0 = mel[0][0], out = [], last = {};
    const put = (t, d, p) => { if (t - (last[p] ?? -9) < .09) return; last[p] = t; out.push([+(t - t0).toFixed(3), d, p]); };
    for (const n of mel) {
      const p = fit(n[2] + shift);
      put(n[0], n[1], p);
      if (opt.chord) {
        const low = ns.filter(m => m !== n && Math.abs(m[0] - n[0]) < .07 && m[2] < n[2]).sort((a, b) => b[3] - a[3])[0];
        if (low) {
          let q = low[2] + shift;
          while (q >= 72) q -= 12;
          while (q < LOW) q += 12;
          if (SCALE.has(mod12(q)) && p - q > 2) put(n[0], low[1], q);
        }
      }
    }
    return { notes: out, snapped };
  }

  // 후렴 찾기: 노래에서 가장 많이 되풀이되는 선율 조각이 몰려 있는 구간을 고른다.
  // 받아 적기가 완벽하지 않으니 음 높이 대신 '음 사이 간격' 5개를 한 조각으로 보고, 8초 넘게 떨어져 다시 나오면 되풀이로 센다.
  function chorus(raw, len = 45, size = HOOK) {
    const mel = tidy(melody(raw.filter(n => n[3] >= .35)));
    if (mel.length < 40) return null;
    const W = 5, key = i => mel.slice(i, i + W + 1).map((n, k, a) => k ? n[2] - a[k - 1][2] : 0).join();
    const at = new Map();
    for (let i = 0; i + W < mel.length; i++) { const k = key(i); if (!at.has(k)) at.set(k, []); at.get(k).push(i); }
    const rep = mel.map((n, i) => i + W < mel.length ? at.get(key(i)).filter(j => Math.abs(mel[j][0] - n[0]) > 8).length : 0);
    let best = null, score = -1;
    for (let i = 0; i < mel.length; i++) {
      let v = 0;
      for (let j = i; j < mel.length && mel[j][0] < mel[i][0] + len; j++) v += rep[j];
      if (v > score) { score = v; best = i; }
    }
    if (!score) return null;
    // 시작은 그 앞부분에서 숨을 쉬고 시작하는, 가장 많이 되풀이되는 소절 머리(대개 후렴 첫 소절)로 옮긴다
    let head = best, hv = -1;
    for (let j = best; j < mel.length && mel[j][0] < mel[best][0] + 12; j++) {
      const rest = j ? mel[j][0] - (mel[j - 1][0] + mel[j - 1][1]) : 1;
      const v = rep[j] + 2 * Math.min(Math.max(rest, 0), 1);
      if (v > hv) { hv = v; head = j; }
    }
    best = head;
    const from = Math.max(0, mel[best][0] - .2);
    // 끝: 후렴 길이쯤에서 쉬는 곳. 마지막 소절을 자르기보다는 조금 길게 잡는 쪽으로 (뒤쪽 쉼에 가산점)
    let to = from + size, v = -1;
    for (let j = best + 1; j < mel.length; j++) {
      const t = mel[j][0];
      if (t < from + size * .85) continue;
      if (t > from + size * 1.2) break;
      const end = mel[j - 1][0] + mel[j - 1][1], g = t - end, sc = g + .04 * (t - from);
      if (g > .3 && sc > v) { v = sc; to = end + .05; }
    }
    return { from: +from.toFixed(2), to: +to.toFixed(2) };
  }

  return { fromAudio, fromMidi, arrange, chorus };
})();
