"""Records everything Pip says, using the Reverb-TTS voice model on this computer.

    pip install reverb-tts faster-whisper transformers scipy numpy      (also: node, ffmpeg and espeak-ng)
    python source/narrator/record.py           then rebuild the app (see README.md)

lines.mjs lists the sentences. Only new or changed ones are recorded. Each sentence is made in one piece and never cut
or stretched; it is checked sound by sound, and recorded again if something was misread.
Writes voice/<pack>.bin (the recordings, one after another) and voice/lines.json (where each one is).
"""
import argparse, difflib, hashlib, json, re, subprocess, time
from functools import lru_cache
from pathlib import Path
import numpy as np
import scipy.signal as sig

HERE = Path(__file__).resolve().parent; OUT = HERE.parent.parent / "voice"
TAKES, BATCH, LOUD = 6, 8, 0.075
LETTERS = re.compile(r"^(ay|[A-Z])(, (ay|[A-Z]))+[.!]$")       # a spelled word: "C, ay, T."


def spoken(t):
    """The words as the voice needs them: the games write the letter A as "ay", and Z is "zed"."""
    t = re.sub(r"\bay\b", "A", t); t = re.sub(r"\bZ\b", "Zed", t)
    t = re.sub(r"[,:]$", ".", t.strip())
    if t[0].islower() and t != "uh.": t = t[0].upper() + t[1:]
    return t


# if the voice keeps misreading a line, it is given the letter's name (or the word) spelled as it sounds
AS_HEARD = {"C": "See", "J": "Jay", "Q": "Cue", "R": "Are", "V": "Vee", "Y": "Why", "Owl": "Owell"}
def respelled(t): return re.sub(r"\b(?:[CJQRVY](?!')|Owl)\b", lambda m: AS_HEARD[m[0]], spoken(t))


def length(t):   # spelled words are read slowly, one letter at a time; a lone A needs room to sound right
    if LETTERS.match(t): return .72 * (t.count(",") + 1)
    return .8 if spoken(t) in ("A.", "A!") else None


SOUNDS = [("ɾ", "t"), ("ʔ", ""), ("ɹ", "r"), ("ɚ", "ər"), ("ɝ", "ɜr"), ("ɫ", "l"), ("ɡ", "g"), ("ː", ""), ("ˈ", ""), ("ˌ", ""), ("ᵻ", "ɪ"), ("tʃ", "ʧ"), ("dʒ", "ʤ"), ("oʊ", "o"), ("əʊ", "o"), ("ɐ", "ə"), ("ʌ", "a"), ("æ", "a"), ("ɑ", "a"), ("ɒ", "ɔ"), ("i5", "i"), ("th", "t"), ("n̩", "n"), ("l̩", "l")]
def simple(p):
    for a, b in SOUNDS: p = p.replace(a, b)
    return re.sub(r"[^\w]", "", p)


@lru_cache(None)
def expected(t):
    return [simple(subprocess.run(["espeak-ng", "-q", "--ipa", "-v", v, t], capture_output=True, text=True).stdout.replace("\n", " ")) for v in ("en-us", "en-gb")]


LETTER = re.compile(r"\b(?:Zed|(?<!')[B-HJ-Z](?!')|[AI](?=[.,!?]| on | is for | and small ))\b")
ALL = [*"ABCDEFGHIJKLMNOPQRSTUVWXY", "Zed"]


def right_letters(say, got):
    """Each letter must sound more like itself than like any of the other 25."""
    names = {c: "eɪ" if c == "A" else expected(c + ".")[0] for c in ALL}; found = LETTER.findall(say); rest = [expected(x)[0] if re.search(r"[a-z]", x) else "" for x in LETTER.split(say)]
    far = lambda ls: distance(rest[0] + "".join(names[c] + x for c, x in zip(ls, rest[1:])), got)
    mine = far(found)
    return mine <= 1 + len(got) * .2 and all(mine < far(found[:i] + [c] + found[i + 1:]) for i in range(len(found)) for c in ALL if c != found[i])


NEAR = {a + b for p in ("eɛ", "iɪ", "uʊ", "oɔ", "aə", "əɜ", "aɔ") for a, b in (p, p[::-1])}
def frame(p): return re.sub(r"[aeiouəɛɪɔʊɜyrwj]", "", p)   # only the firm sounds


def distance(a, b):   # how many sounds differ; two vowels that are close count half
    V = set("aeiouəɛɪɔʊɜy"); d = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        prev, d[0] = d[0], i
        for j, y in enumerate(b, 1):
            c = 0 if x == y else .2 if x + y in NEAR else .5 if x in V and y in V else 1
            prev, d[j] = d[j], min(d[j] + (.5 if x in V or x == "r" else 1), d[j - 1] + (.5 if y in V or y == "r" else 1), prev + c)
    return d[-1]


def trim(w, r):
    n = r // 100; loud = np.array([np.sqrt(np.mean(w[i:i + n] ** 2)) for i in range(0, len(w) - n, n)])
    on = np.flatnonzero(loud > loud.max() * .012); a, b = max(0, on[0] * n - r // 25), min(len(w), (on[-1] + 1) * n + r // 6)
    w = w[a:b].copy(); f = r // 60; w[:f] *= np.linspace(0, 1, f); w[-f:] *= np.linspace(1, 0, f)
    return w


def level(w, r):   # one steady volume change per line, so that short and long lines sound equally loud
    n = r // 50; e = np.array([np.mean(w[i:i + n] ** 2) for i in range(0, len(w) - n, n)]); e = np.sqrt(np.mean(e[e > e.max() * .02]))
    return w * min(LOUD / e, .89 / np.abs(w).max())


class Ear:
    def __init__(self, sounds, words):
        import torch; from transformers import Wav2Vec2ForCTC; from faster_whisper import WhisperModel; from huggingface_hub import hf_hub_download
        self.t = torch; self.m = Wav2Vec2ForCTC.from_pretrained(sounds).eval()
        vocab = Path(sounds, "vocab.json") if Path(sounds).exists() else hf_hub_download(sounds, "vocab.json")
        self.v = {i: s for s, i in json.loads(Path(vocab).read_text(encoding="utf-8")).items()}; self.w = WhisperModel(words, device="cpu", compute_type="int8")
    def sounds(self, x):
        x = np.pad(x, 3200); x = (x - x.mean()) / (x.std() + 1e-7)
        with self.t.no_grad(): i = self.m(self.t.tensor(x)[None]).logits[0].argmax(-1).tolist()
        return simple("".join(self.v[c] for j, c in enumerate(i) if (j == 0 or i[j - 1] != c) and not self.v[c].startswith("<")))
    def words(self, x): return " ".join(s.text for s in self.w.transcribe(x, language="en", beam_size=3, condition_on_previous_text=False)[0])
    def check(self, text, want, wav, r):
        """-> how wrong it is (0 = fine) and what was heard"""
        x = sig.resample_poly(wav, 16000, r).astype(np.float32); got = self.sounds(x); say = spoken(text)
        if say in ("A.", "A!"): return (0 if got in ("eɪ", "e", "ei") else 1), got
        off = min(distance(w, got) / max(3, len(w)) for w in want); 
        if LETTER.search(say): return (0 if right_letters(say, got) else off + 1), got
        if off <= .2 and any(frame(w) == frame(got) for w in want): return 0, got
        heard = self.words(x); a, b = expected(heard), expected(say)            # a second opinion, on the words
        if a[0] == b[0] or a[1] == b[1]: return 0, heard
        return off + .01, f"{got} / {heard.strip()}"


def encode(w, r):
    return subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-f", "f32le", "-ar", str(r), "-ac", "1", "-i", "-", "-map_metadata", "-1", "-fflags", "+bitexact", "-flags:a", "+bitexact",
                           "-c:a", "libopus", "-b:a", "32k", "-application", "audio", "-f", "ogg", "-"], input=w.astype(np.float32).tobytes(), capture_output=True, check=True).stdout


def load():
    f = OUT / "lines.json"
    if not f.exists(): return {}
    data = {p.stem: p.read_bytes() for p in OUT.glob("*.bin")}; old = json.loads(f.read_text(encoding="utf-8"))
    return {k: (mark, data[p][a:a + n]) for p, ks in old.items() for k, (a, n, mark) in ks.items()}


def write(lines, clips):
    OUT.mkdir(exist_ok=True); listing = {}
    for k, l in lines.items():
        if k in clips: listing.setdefault(l["pack"], {})[k] = None
    for p, ks in listing.items():
        blob = bytearray()
        for k in ks: mark, d = clips[k]; ks[k] = [len(blob), len(d), mark]; blob += d
        (OUT / f"{p}.bin").write_bytes(blob)
    (OUT / "lines.json").write_text("{\n" + ",\n".join(f"{json.dumps(p)}: {{\n" + ",\n".join(f"{json.dumps(k, ensure_ascii=False)}: {json.dumps(v)}" for k, v in ks.items()) + "\n}" for p, ks in listing.items()) + "\n}\n", encoding="utf-8")


def main():
    a = argparse.ArgumentParser()
    a.add_argument("--voice", default="en_female_narrator"); a.add_argument("--speed", type=float, default=.92)
    a.add_argument("--model", default="software-mansion/Reverb-TTS"); a.add_argument("--ear", default="small"); a.add_argument("--sounds", default="facebook/wav2vec2-lv-60-espeak-cv-ft")
    a.add_argument("--only", default="", help="record again the lines matching this (a regular expression)"); a.add_argument("--seed", type=int, default=1); a.add_argument("--limit", type=int, default=0)
    a = a.parse_args()
    lines = json.loads(subprocess.run(["node", str(HERE / "lines.mjs"), "--json"], capture_output=True, text=True, check=True).stdout); clips = load()
    mark = lambda t: hashlib.sha1(f"reverb|{a.voice}|{a.speed}|{spoken(t)}|{length(t)}".encode()).hexdigest()[:8]
    todo = [k for k, l in lines.items() if (a.only and re.search(a.only, l["text"])) or k not in clips or clips[k][0] != mark(l["text"])]
    todo.sort(key=lambda k: len(spoken(lines[k]["text"])))
    if a.limit: todo = todo[::max(1, len(todo) // a.limit)][:a.limit]
    print(len(todo), "to record", flush=True)
    if todo:
        from reverb_tts import TTS
        tts = TTS.from_pretrained(a.model, variant="fp16"); voice = tts.preset_voice(a.voice); r = tts.sample_rate; ear = Ear(a.sounds, a.ear)
        want = {k: expected(spoken(lines[k]["text"])) for k in todo}; best = {}; started = saved = time.time(); n = 0
        for i in range(0, len(todo), 200):
            left = todo[i:i + 200]
            for take in range(TAKES * 4):
                if take >= TAKES: left = [k for k in left if spoken(lines[k]["text"]) in ("A.", "A!")]
                groups = {}
                for k in left: groups.setdefault(length(lines[k]["text"]), []).append(k)
                again = []
                for d, ks in groups.items():
                    for j in range(0, len(ks), BATCH):
                        part = ks[j:j + BATCH]
                        wavs = tts.generate([(respelled if take >= TAKES // 2 else spoken)(lines[k]["text"]) for k in part], voice, language="en", seed=a.seed + take * 1000 + i + j, **({"duration": d} if d else {"speed": a.speed}))
                        for k, w in zip(part, wavs):
                            w = trim(np.asarray(w, np.float32).ravel(), r); off, heard = ear.check(lines[k]["text"], want[k], w, r)
                            if k not in best or off < best[k][0]: best[k] = (off, heard, w)
                            if off: again.append(k)
                left = again
                if not left: break
            for k in todo[i:i + 200]:
                off, heard, w = best.pop(k); clips[k] = (mark(lines[k]["text"]), encode(level(w, r), r)); n += 1
                if off: print(f"CHECK {lines[k]['text']!r}: {off:.2f} heard {heard}", flush=True)
            write(lines, clips); print(f"{n}/{len(todo)}  {(time.time() - started) / n:.1f} s each", flush=True)
    write(lines, clips); used = {l["pack"] for l in lines.values()}
    for f in OUT.glob("*.bin"):
        if f.stem not in used: f.unlink()
    print(len(clips), "recorded,", round(sum(f.stat().st_size for f in OUT.glob("*.bin")) / 1e6, 1), "MB")


if __name__ == "__main__": main()
