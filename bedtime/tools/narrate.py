"""Records the narrator for the bedtime stories, using the Kokoro-82M voice model on this computer.

    pip install onnx onnxruntime numpy phonemizer-fork espeakng-loader
    python narrate.py --model kokoro.onnx --voices voices/ --vocab config.json [--voice bf_emma] [--speed 0.86]

--model   Kokoro-82M v1.0 ONNX, full precision. --voices  the folder of voice .bin files.
--vocab   Kokoro's config.json (holds the phoneme table). ffmpeg must be installed.
Only lines whose words, voice or speed changed are recorded again. Writes audio/*.mp3 and voice.json.
"""
import argparse, hashlib, json, re, subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np, onnx, onnxruntime as ort, espeakng_loader
from phonemizer.backend.espeak.wrapper import EspeakWrapper
EspeakWrapper.set_library(espeakng_loader.get_library_path())
EspeakWrapper.set_data_path(espeakng_loader.get_data_path())
from phonemizer.backend import EspeakBackend

RATE, HOP = 24000, 600            # samples per second, samples per model duration step
SENTENCE_GAP, COMMA_GAP = .42, .08  # extra quiet added after sentences and commas: a bedtime pace
SAY = {"Zuri": "Zoori"}           # words the voice gets wrong, spelled the way they sound
PUNCT = ';:,.!?—…"“”'
APP = Path(__file__).resolve().parent.parent


def lines(book):
    """Every spoken line as (key, text). app.js builds the same keys."""
    yield "goodnight", book["goodnight"]
    for s in book["stories"]:
        for i, step in enumerate(s["flow"]):
            k = f"{s['id']}-{i}"
            if "ask" in step:
                yield k, step["ask"]
                for side in "ab":
                    for j, p in enumerate(step[side]["p"]): yield f"{k}{side}{j}", p["t"]
            elif isinstance(step["t"], list):
                for side, t in zip("ab", step["t"]): yield k + side, t
            else: yield k, step["t"]


def fix(p, gb):
    p = p.replace("ʲ", "j").replace("r", "ɹ").replace("x", "k").replace("ɬ", "l").strip()
    return p if gb else re.sub(r"(?<=nˈaɪn)ti(?!ː)", "di", p)


def align(whole, parts):
    """Where each word starts in a phoneme string where espeak ran some words together."""
    ref = "".join(parts); n, m = len(ref), len(whole)
    d = np.zeros((n + 1, m + 1), int); d[:, 0] = range(n + 1); d[0] = range(m + 1)
    for i in range(1, n + 1):
        for j in range(1, m + 1):
            d[i, j] = min(d[i-1, j-1] + (ref[i-1] != whole[j-1]), d[i-1, j] + 1, d[i, j-1] + 1)
    at, i, j = {}, n, m
    while i or j:
        if i and j and d[i, j] == d[i-1, j-1] + (ref[i-1] != whole[j-1]): i, j = i - 1, j - 1
        elif i and d[i, j] == d[i-1, j] + 1: i -= 1
        else: j -= 1
        at[i] = j
    starts, pos = [], 0
    for p in parts: starts.append(min(at.get(pos, m), m - 1)); pos += len(p)
    return starts


def spoken(text):
    for a, b in SAY.items(): text = re.sub(rf"\b{a}\b", b, text)
    return text


def phonemes(text, speak, gb):
    """-> phoneme string, and the index in it where each word of the text starts."""
    text = spoken(text).replace("‘", "'").replace("’", "'")
    out, starts = "", []
    for bit in re.findall(rf"[{PUNCT}]|[^{PUNCT}]+", text):
        if bit in PUNCT: out = out.rstrip() + bit if bit != "“" else out + bit; continue
        words = bit.split()
        if not words: out += " "; continue
        if bit[0] == " " and out[-1:] not in ("", " ", "“"): out += " "
        p = fix(speak(" ".join(words)), gb); got = p.split()
        if len(got) == len(words):
            k = 0
            for g in got: starts.append(len(out) + p.index(g, k)); k = p.index(g, k) + len(g)
        else:
            starts += [len(out) + s for s in align(p, [fix(speak(w), gb) for w in words])]
        out += p
        if bit[-1] == " ": out += " "
    return out, starts


def main():
    a = argparse.ArgumentParser()
    for f in ("model", "voices", "vocab"): a.add_argument("--" + f, required=True)
    a.add_argument("--voice", default="bf_emma"); a.add_argument("--speed", type=float, default=.86)
    a.add_argument("--out", type=Path, default=APP); a.add_argument("--only", help="only keys starting with this")
    a = a.parse_args()
    gb = a.voice[0] == "b"
    vocab = json.loads(Path(a.vocab).read_text(encoding="utf-8"))["vocab"]
    style = np.fromfile(f"{a.voices}/{a.voice}.bin", np.float32).reshape(-1, 1, 256)
    model = onnx.load(a.model)
    model.graph.output.append(onnx.helper.make_tensor_value_info("/encoder/Clip_output_0", onnx.TensorProto.FLOAT, None))
    opts = ort.SessionOptions(); opts.intra_op_num_threads = 1; opts.log_severity_level = 3
    net = ort.InferenceSession(model.SerializeToString(), opts, providers=["CPUExecutionProvider"])
    back = EspeakBackend("en-gb" if gb else "en-us", with_stress=True, preserve_punctuation=False)
    speak = lambda t: back.phonemize([t], strip=True)[0]

    audio = a.out / "audio"; audio.mkdir(parents=True, exist_ok=True)
    listing = a.out / "voice.json"
    old = json.loads(listing.read_text()) if listing.exists() else {}
    book = json.loads((APP / "stories.json").read_text(encoding="utf-8"))
    todo, new = [], {}
    for key, text in lines(book):
        if a.only and not key.startswith(a.only): continue
        h = hashlib.sha1(f"{a.voice}|{a.speed}|{spoken(text)}".encode()).hexdigest()[:10]
        if old.get(key, {}).get("h") == h and (audio / f"{key}.mp3").exists(): new[key] = old[key]; continue
        ph, starts = phonemes(text, speak, gb)
        assert len(starts) == len(text.split()), (key, len(starts), len(text.split()), ph)
        unknown = {c for c in ph if c not in vocab}
        assert not unknown, (key, unknown)
        todo.append((key, text, h, ph, starts)); new[key] = None

    def record(job):
        key, text, h, ph, starts = job
        ids = [0] + [vocab[c] for c in ph] + [0]
        assert len(ids) <= 510, key
        wav, dur = net.run(None, {"input_ids": np.array([ids], np.int64), "style": style[len(ph)], "speed": np.array([a.speed], np.float32)})
        wav, edge = wav.ravel(), np.concatenate([[0], np.cumsum(dur.ravel())]) * HOP   # edge[i+1] = start of phoneme i
        assert abs(edge[-1] - len(wav)) < HOP * 2, (key, edge[-1], len(wav))
        parts, shifts, last = [], [], 0
        for i, c in enumerate(ph[:-1]):
            end = c in ".!?…" and i + 1 < len(ph)
            if not end and c not in ",;:": continue
            j = i + 1
            while j < len(ph) and ph[j] in PUNCT + " ": j += 1
            if j == len(ph): break
            lo, hi = int(edge[i + 1]), int(edge[j + 1])           # the quiet stretch: cut at its quietest point
            loud = np.convolve(np.abs(wav[lo:hi]), np.ones(240) / 240, "same")
            cut = lo + int(np.argmin(loud)) if hi > lo else hi
            if cut <= last: continue
            gap = int((SENTENCE_GAP if end else COMMA_GAP) * RATE)
            parts += [wav[last:cut], np.zeros(gap, np.float32)]; shifts.append((cut, gap)); last = cut
        parts.append(wav[last:]); full = np.concatenate(parts)
        t = []
        for s in starts:
            x = edge[s + 1]; t.append(round(float(x + sum(g for c, g in shifts if c <= x + HOP)) / RATE, 2))
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "f32le", "-ar", str(RATE), "-ac", "1", "-i", "-",
                        "-af", "loudnorm=I=-20:TP=-3:LRA=7", "-ar", str(RATE), "-b:a", "56k", str(audio / f"{key}.mp3")],
                       input=full.astype(np.float32).tobytes(), check=True)
        return key, {"h": h, "d": round(len(full) / RATE, 2), "t": t}

    with ThreadPoolExecutor(4) as pool:
        for key, v in pool.map(record, todo): new[key] = v; print(key, v["d"], flush=True)
    listing.write_text("{\n" + ",\n".join(f'"{k}":{json.dumps(v, separators=(",", ":"))}' for k, v in new.items()) + "\n}\n")
    if not a.only:
        for f in audio.glob("*.mp3"):
            if f.stem not in new: f.unlink()
    print(len(new), "lines,", round(sum(v["d"] for v in new.values()) / 60, 1), "minutes")

if __name__ == "__main__": main()
