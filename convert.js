// 음원/MIDI → 17키 칼림바 악보. 모든 계산은 기기 안에서 한다.
// raw 음표 형식: [시작(초), 길이(초), MIDI 음높이, 세기 0~1]
const Convert = (() => {
  const RATE = 22050, HOP = 256, WIN = RATE * 2 - HOP, OVER = 30 * HOP, STEP = WIN - OVER, KEEP = 142;
  const LOW = 60, HIGH = 88, SCALE = new Set([0, 2, 4, 5, 7, 9, 11]);
  const mod12 = p => ((p % 12) + 12) % 12;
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

  function autoShift(ns) {
    let best = 0, score = -Infinity;
    const all = ns.reduce((s, n) => s + Math.min(n[1], 1) + .1, 0) || 1;
    for (let s = -36; s <= 36; s++) {
      let v = 0;
      for (const n of ns) {
        const p = n[2] + s, w = Math.min(n[1], 1) + .1;
        v += w * ((SCALE.has(mod12(p)) ? 1 : 0) - (p < LOW || p > HIGH ? .6 : 0) - Math.abs(p - 73) * .004);
      }
      v = v / all - Math.abs(s) * .0005;
      if (v > score) { score = v; best = s; }
    }
    return best;
  }

  function arrange(raw, opt) {
    const floor = .62 - opt.dens * .0045;
    let ns = raw.filter(n => n[3] >= floor);
    // 배음 때문에 잘못 잡힌 윗음 제거
    ns = ns.filter(n => !ns.some(m => Math.abs(m[0] - n[0]) < .06 && [12, 19, 24, 28].includes(n[2] - m[2]) && m[3] > n[3] * 1.35));
    if (!ns.length) return { notes: [], snapped: 0 };
    let mel = melody(ns);
    if (opt.gap) {   // 쉬운 악보: 너무 빨리 이어지는 음은 큰 음 하나만 남긴다
      const keep = [];
      for (const n of mel) {
        const k = keep.at(-1);
        if (!k || n[0] - k[0] >= opt.gap) keep.push(n);
        else if (n[3] > k[3] * 1.25) keep[keep.length - 1] = n;
      }
      mel = keep;
    }
    const shift = autoShift(mel) + opt.shift;
    let snapped = 0;
    const fit = p => {
      while (p < LOW) p += 12;
      while (p > HIGH) p -= 12;
      if (!SCALE.has(mod12(p))) { snapped++; p--; }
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

  return { fromAudio, fromMidi, arrange };
})();
