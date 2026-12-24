/* ---------- The narrator ----------
   Everything Pip says is made of whole sentences, and each sentence was recorded in one piece (source/narrator/),
   so nothing is ever joined in the middle of speech. This turns a line into recordings. Whatever has no
   recording (her own name, family words) is played from the grown-up's recording or said by the phone's voice. */
const NUM = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty twenty-one twenty-two twenty-three twenty-four".split(" ");
// The letter A is "ay" here, so that it is never read as the word "a". "7 ducks!" and "Seven ducks." share one recording; a question keeps its own
const key = s => s.replace(/\d+/g, n => NUM[n] || n).replace(/\bA(?=[.!?,]|$)/, "ay").toLowerCase().replace(/[“”"]/g, "").replace(/’/g, "'").replace(/[.!…,:\s]+$/, "").trim();
// after . ! ? and after the short lead-ins that come before another whole sentence
const sentences = t => t.replace(/\s+/g, " ").trim().split(/(?<=[.!?]["”]?) (?=\S)|(?<=^Listen:|\bListen:|\bListen again:) |(?<=^First,|^Next,|^Last,) (?=[A-Z{])|(?<=[.!?] First,|[.!?] Next,|[.!?] Last,) (?=[A-Z{])/).filter(s => /[\p{L}\p{N}]/u.test(s));
// Story lines with her name in the middle. (A line that starts with her name needs nothing here: her name, then the rest.)
const NAMED = {
  "{N}'s Garden.": ["{N}", "and the Garden."],
  "{N}'s Picnic.": ["{N}", "and the Picnic."],
  "The kitten was scared, until {N} helped.": ["The kitten was scared, until she helped."],
  "The ants carried it home, and {N} finished her lunch.": ["The ants carried it home, and she finished her lunch."],
  "What did {N} plant?": ["What did she plant?"],
  "Why did {N} give the ants some bread?": ["Why did she give the ants some bread?"],
  "What might {N} do after her picnic?": ["What might she do after her picnic?"]
};

/* VOICE is filled in by build.py: { packs: { meadow: "version" }, lines: "version" }. It is null where there are no recordings. */
const VOICE = null;
const Narrator = (() => {
  let ac = null, lines = null, current = null, saved = 0;
  const packs = {}, STORE = "pip-voice"; // its own store: sw.js never clears it when Pip is updated
  const total = VOICE ? Object.keys(VOICE.packs).length + 1 : 0;
  // from the phone if it is there, otherwise from the internet (and then kept on the phone)
  const url = name => `voice/${name}?v=${name === "app.json" ? VOICE.lines : VOICE.packs[name.slice(0, -4)]}`;
  async function file(name) {
    let store = null;
    try { store = await caches.open(STORE); const hit = await store.match(url(name)); if (hit) return hit; } catch (e) {}
    const r = await fetch(url(name));
    if (!r.ok) throw new Error(name + " " + r.status);
    if (store) try { await store.put(url(name), r.clone()); } catch (e) {} // no room: it still plays online
    return r;
  }
  const once = {};
  const load = (name, read) => once[name] || (once[name] = file(name).then(read).catch(e => { delete once[name]; throw e; }));
  const loadLines = () => load("app.json", async r => { lines = await r.json(); });
  const loadPack = p => load(p + ".bin", async r => { packs[p] = await r.arrayBuffer(); });
  // Fetch everything once, one file after another, then clear out recordings an update has replaced
  async function keepAll(onchange) {
    if (!VOICE) return;
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch (e) {} // ask the phone not to clear it
    try {
      const names = ["app.json", ...Object.keys(VOICE.packs).map(p => p + ".bin")], store = await caches.open(STORE);
      saved = 0; let missing = false;
      for (const n of names) {
        try { await file(n); if (await store.match(url(n))) saved++; else missing = true; } catch (e) { missing = true; }
        onchange && onchange(missing);
      }
      if (missing) return; // tried again the next time Pip is opened
      const now = names.map(n => new URL(url(n), location).href);
      for (const q of await store.keys()) if (!now.includes(q.url)) await store.delete(q);
    } catch (e) { onchange && onchange(true); }
  }
  const soon = (p, ms) => Promise.race([p.then(() => true, () => false), new Promise(r => setTimeout(() => r(false), ms))]);
  const clip = s => (lines[key(s)] ? { k: key(s) } : null);
  const all = parts => (parts.every(Boolean) ? parts.flat() : null);
  /* One sentence -> what to play: { k } a recording, { name } her name, { word } something only the phone's voice can say */
  function plan(s, names) {
    const [first, last] = names.map(n => n.trim());
    if (first) {
      let t = s;
      for (const [n, tag] of [[last, "{S}"], [first, "{N}"]]) if (n) t = t.replace(new RegExp(`(?<!\\p{L})${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?!\\p{L})`, "giu"), tag);
      if (t !== s) {
        const parts = NAMED[t] || (t === "Hi {N}!" ? ["Hi!", "{N}"] : t.startsWith("{N} ") ? ["{N}", t.slice(4)] : /^\{[NS]\}\W*$/.test(t) ? [t.slice(0, 3)] : /^That says \{N\}\.$/.test(t) ? ["That says:", "{N}"] : null);
        const got = parts && all(parts.map(p => (p.startsWith("{N}") ? { name: "first", word: first } : /^\{S\}\W*$/.test(p) ? { name: "last", word: last } : clip(p))));
        if (got) return got;
      }
    }
    if (clip(s)) return [clip(s)];
    if (/^(ay|[A-Z])(, (ay|[A-Z]))+\W*$/.test(s)) { const got = all(s.match(/ay|[A-Z]/g).map(c => clip(c + "."))); if (got) return got; } // spelling her name
    const m = s.match(/^(That says|Let's type) (.+)$/);
    if (m && clip(m[1] + ":")) return [clip(m[1] + ":"), { word: m[2] }];
    return [{ word: s }];
  }
  async function start() {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    if (ac.state !== "running") await soon(ac.resume(), 1500);
    return ac.state === "running";
  }
  /* Resolves true when the recording has finished or was stopped, false when it cannot be played */
  async function play(k, speed, alive, onstart) {
    const p = lines[k][0];
    if (!packs[p] && !(await soon(loadPack(p), 6000))) return false;
    const [, at, size] = lines[k], bytes = packs[p].slice(at, at + size);
    if (!alive()) return true;
    return new Promise(async res => {
      const me = { stop() { me.stop = () => {}; clearTimeout(guard); try { quiet(); } catch (e) {} if (current === me) current = null; res(true); } };
      let guard, quiet = () => {};
      try {
        if (Math.abs(speed - 1) < .02) {
          const [ok, sound] = [await start(), await ac.decodeAudioData(bytes)];
          if (!ok) return res(false);
          if (!alive()) return res(true);
          const n = ac.createBufferSource(); n.buffer = sound; n.connect(ac.destination);
          n.onended = () => me.stop(); quiet = () => { n.onended = null; n.stop(); };
          guard = setTimeout(() => me.stop(), sound.duration * 1000 + 1500); n.start();
        } else { // slower or faster, without changing how high the voice is
          const url = URL.createObjectURL(new Blob([bytes], { type: "audio/ogg" })), a = new Audio(url);
          a.preservesPitch = true; a.playbackRate = speed;
          a.onended = () => me.stop(); quiet = () => { a.onended = null; a.pause(); URL.revokeObjectURL(url); };
          guard = setTimeout(() => me.stop(), 30000); await a.play();
          if (!alive()) return me.stop();
        }
        current = me; onstart && onstart();
      } catch (e) { clearTimeout(guard); res(false); }
    });
  }
  return {
    has: !!VOICE, plan, play, keepAll,
    ready: async () => !!VOICE && (!!lines || await soon(loadLines(), 6000)),
    warm: p => { if (VOICE && VOICE.packs[p]) loadPack(p).catch(() => {}); },
    stop() { if (current) current.stop(); },
    speaking: () => !!current,
    status: () => ({ saved, total })
  };
})();
