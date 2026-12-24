// Lists every sentence Pip can say, so that record.py can record each one in a single piece.
// The words come from the games' own lists: a new animal, word or story shows up here by itself.
//   node source/narrator/lines.mjs            how many lines, per pack
//   node source/narrator/lines.mjs --json     { key: { pack, text } }
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const src = f => readFileSync(fileURLToPath(new URL("../" + f + "/game.html", import.meta.url)), "utf8");
const grab = (html, name) => { // the value of `const NAME = ...;` in a game
  const m = html.match(new RegExp(`\\n  const ${name} = ([\\s\\S]*?);\\n`)); if (!m) throw new Error("not found: " + name);
  return new Function(`const SIGHT1 = ["I", "a", "the", "is", "see", "my", "and", "it"]; const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i); return (${m[1]})`)();
};
const G = { meadow: src("animal-meadow"), arrow: src("arrow-farm"), honey: src("honey-keys"), reading: src("reading-nest"), trace: src("snail-trails"), story: src("story-time"), pairs: src("memory-pairs") };
const { key, sentences, NUM } = new Function(readFileSync(fileURLToPath(new URL("../learning-garden/src/narrator.js", import.meta.url)), "utf8") + "\nreturn { key, sentences, NUM };")();

const cap = s => s[0].toUpperCase() + s.slice(1), article = w => (/^[aeiou]/i.test(w) ? "an " : "a ") + w;
const L = c => (c.toLowerCase() === "a" ? "ay" : c.toUpperCase()), spell = w => [...w].map(L).join(", ");
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i), ABC = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];
const out = {};
let pack = "";
const add = (...texts) => { for (const t of texts.flat(3)) for (const s of sentences(t)) { const k = key(s); if (!out[k]) out[k] = { pack, text: s }; } };

/* ---------- shared by several games ---------- */
pack = "shared";
const STICKERS = grab(G.meadow, "STICKERS").map(s => s[1]);
add("Yes!", "Well done!", "Try again!", "Listen:", "Listen again:", "First,", "Next,", "Last,", "That says:", "Let's type:", "Hooray!", "Hi! I'm Pip.", "Pick a game!");
add(range(0, 24).map(n => NUM[n] + "."), ABC.map(c => L(c) + "."), "uh.");
add(STICKERS.map(s => [`You got ${article(s)} sticker!`, cap(s) + "!"]), range(1, 24).map(n => `You have ${NUM[n]} sticker${n === 1 ? "" : "s"}!`));
add("Tap one to hear its name.", "Play a game to win your first sticker!", "Who could this be? Keep playing to find out!", "Play to win your first sticker!", "Keep playing to find this one!",
  "Listen to a story to win your first sticker!", "Find all the pairs to win your first sticker!", "Every game adds to this book.", "Play any game to win your first sticker!", "Ask a grown-up to add your name first!");
// words more than one game says on their own, or as "That's a ...", "... starts with ..."
const LETTER_ANIMALS = grab(G.meadow, "LETTER_ANIMALS").map(a => a[1]), SOUNDS_R = grab(G.reading, "SOUNDS");
const CVC = grab(G.reading, "CVC").map(w => w[0]), LONGER = grab(G.reading, "LONGER").map(w => w[0]);
const WORDS = Object.values(grab(G.honey, "WORDS")).flat().map(w => w[0]), SPELL = Object.values(grab(G.honey, "SPELL")).flat().map(w => w[0]);
const soundWords = Object.entries(SOUNDS_R).flatMap(([l, ws]) => ws.map(w => [w[1], l]));
add([...LETTER_ANIMALS.map(w => [w, w[0]]), ...soundWords].map(([w, l]) => [`That's ${article(w)}.`, `${cap(w)} starts with ${L(l)}.`]));
add([...CVC, ...LONGER, ...WORDS, ...SPELL].map(w => [cap(w) + "!", spell(w) + "."]), [...CVC, ...LONGER].map(w => `That's ${article(w)}.`));

/* ---------- the garden ---------- */
pack = "hub";
const hub = readFileSync(fileURLToPath(new URL("../learning-garden/src/hub-ui.js", import.meta.url)), "utf8");
const labels = [...hub.match(/const ACTIVITIES = \[([\s\S]*?)\n  \];/)[1].matchAll(/\["\w+", "\w+", "([^"]+)"/g)].map(m => m[1]);
add("Which game shall we play?", "Which game shall we play today?", "Hi!", Object.values(grab(hub, "doorWords")), "This is how fast I talk.", "Can you hear me?",
  "Pip's five minutes!", labels.map(l => [`${l}!`, `Tap Next for ${l}!`]), "That's Pip's five minutes! Tap All done.", "Well done! That's Pip's five minutes. See you next time!");

/* ---------- Animal Meadow ---------- */
pack = "meadow";
const COUNT = grab(G.meadow, "COUNT_ANIMALS"), COLORS = Object.keys(grab(G.meadow, "COLORS")), SHAPES = grab(G.meadow, "SHAPES"), FRIENDS = grab(G.meadow, "FRIENDS"), PAT = grab(G.meadow, "PAT_ANIMALS");
add("Count them!", "Let's count them again.", "Count both groups.", "Look again!", "Let's count them all.", "Let's count the ones still here.", "How many are left?", "Count the empty spaces.", "How many more to make ten?");
for (const [, one, many] of COUNT) {
  add(`How many ${many}?`, `How many ${many} now?`, `Which group has more ${many}?`, `Which group has fewer ${many}?`);
  for (const n of range(1, 20)) add(`${cap(NUM[n])} ${n === 1 ? one : many}!`);
  for (const n of range(1, 9)) add(`There ${n === 1 ? "is" : "are"} ${NUM[n]} ${n === 1 ? one : many}.`);
}
add(range(1, 20).map(n => `Hmm, not ${NUM[n]}.`), range(0, 10).map(n => `Not ${NUM[n]}.`), range(1, 9).map(n => [`That group has ${NUM[n]}.`, `${cap(NUM[n])} more ${n === 1 ? "comes" : "come"}.`, `${cap(NUM[n])} ${n === 1 ? "goes" : "go"} away.`]));
for (const a of range(1, 9)) for (const b of range(1, 9)) {
  if (a > b && a - b <= 4) add(`${cap(NUM[a])} is more than ${NUM[b]}!`, `${cap(NUM[b])} is fewer than ${NUM[a]}!`);
  if (a + b <= 10) add(`${cap(NUM[a])} and ${NUM[b]} make ${NUM[a + b]}!`);
}
for (const a of range(2, 10)) for (const b of range(1, a - 1)) add(`${cap(NUM[a])} take away ${NUM[b]} leaves ${NUM[a - b]}!`);
for (const c of new Set(LETTER_ANIMALS.map(w => w[0]))) add(`Which animal starts with the letter ${L(c)}?`, `Listen for the letter ${L(c)}.`);
for (const c of COLORS) for (const s of SHAPES) {
  add(`Can you find it?`, `That's ${article(c)} ${s}.`, `Find the ${c} ${s}!`, `Look for something ${c}, shaped like a ${s}.`, `The ${c} ${s}!`);
  for (const [, f] of FRIENDS) add(`${f} wants the ${c} ${s}.`);
}
add(FRIENDS.map(f => `Thank you from ${f[1]}!`), "What comes next?", "Listen to the pattern again.", "You found the pattern!", PAT.map(a => [cap(a[1]) + "!", `Not the ${a[1]}.`]));
add(Object.values(grab(G.meadow, "tileWords")), "Hi! I'm Pip the panda. Pick a game and let's play!", "Wow, all five on the first try!", "Great playing!", "You're getting so good, next time will be a bit trickier.");

/* ---------- Arrow Farm ---------- */
pack = "arrow";
const HEROES = grab(G.arrow, "ANIMALS"), CALLS = grab(G.arrow, "SOUNDS"), DIRS = ["up", "down", "left", "right"];
add("Use the arrows to choose your animal.", "Then press the big space bar!", "Tap the animal you want to be!", "Plan the path!", "Make a plan with the arrows, then press Go.", "Hop around!", "Who do you want to be?");
for (const h of HEROES) {
  add(`${h.name}!`, `Let's make plans, ${h.name}!`, `Let's go, ${h.name}!`, `Tap the arrows to make a plan for ${h.name}.`, `Make a plan to reach the ${h.f}.`, `${h.name} is hungry!`, `Use the arrows to find the ${h.f}.`,
    `${h.name} loves ${h.fpl}!`, `Hmm, that's ${h.fa}.`, `${h.name} wants the ${h.f}!`, `Great hopping, ${h.name}!`);
}
add("Then press Go!", "Yum yum!", "You did it!", "Hop over to that animal!", "Hop on the numbers in order.", "Start with one!", "Oops! That's the fence.", "Oops! A tree is in the way.", "Go!");
for (const [, a, s] of CALLS) add(`Who says ${s}?`, `${s}!`, `You found the ${a}!`, `I'm ${article(a)}.`);
for (const n of [3, 4, 5]) {
  add(`Hop on the letters in order: ${ABC.slice(0, n).map(L).join(", ")}.`, `${ABC.slice(0, n).map(L).join(", ")}!`, `${range(1, n).map(i => cap(NUM[i])).join(", ")}!`);
  for (const i of range(0, n - 1)) add(`Find the letter ${L(ABC[i])} first!`, `Find ${NUM[i + 1]} first!`);
}
add("Start with ay!", range(0, 4).map(i => [`That's the letter ${L(ABC[i])}.`, `That's ${NUM[i + 1]}.`]));
for (const d of DIRS) add(`${cap(d)}!`, `Try the ${d} arrow!`, `Add the ${d} arrow next!`, `That ${d} arrow bumps into something.`);
add("That's a long plan! Press Go to try it.", "Tap some arrows first to make a plan!", "Oops! The plan goes into the fence.", "Oops! The plan bumps into a tree.", "Your plan worked first time! Yum yum!", "Your plan worked!", "Not there yet! The plan needs more arrows.",
  "Tap Undo to fix it, then press Go.", "Add more arrows, then press Go.", "Tap Undo until it's gone.", "Tap Undo.", "That plan works! Press Go!", "Next time the paths get longer!", "Next time the farm gets bigger!", "Press space to play again.");

/* ---------- Honey Keys ---------- */
pack = "honey";
const FOR = grab(G.honey, "ABC");
for (const c of ABC) {
  const l = L(c), low = c.toLowerCase();
  add(`Find the little ${l}.`, `On the keyboard it looks like a big ${l}.`, `Find the letter ${l} on the keyboard!`, `Find ${l}.`, `That's ${l}.`, `Can you find ${l}?`);
  if (low !== "x") add(`${l} is for ${FOR[low][1]}!`);
}
add("X is at the end of fox!", "It's glowing!", "Press the long space bar.", "Space!", "That's the space bar.", "Find the long space bar.", "Can you find the long space bar?", "Press the long space bar between your names.", "Now your whole name!",
  "Let's type your name!", "Now let's type your surname!", "That's your name!", "That's your surname!", "You typed your whole name!", "You spelled it!", "Super typing!", "You're getting so good at typing!");
add(WORDS.map(w => `Let's type ${w}!`), SPELL.map(w => [`Can you spell ${w}?`]), Object.values(grab(G.honey, "tileWords")), "Hi! I'm Pip. Pick a game, and we'll find letters on the keyboard together!");

// family words a grown-up is likely to add; any other word is said by the phone's voice
for (const w of ["Mom", "Mum", "Mummy", "Mommy", "Mama", "Dad", "Daddy", "Papa", "Gogo", "Gran", "Granny", "Grandma", "Grandpa", "Nana", "Baby", "Family", "Love"])
  add(`Let's type ${w}!`, `${w}!`, `That says ${w}.`, `${spell(w)}.`);

/* ---------- Reading Nest ---------- */
pack = "reading";
const SIGHT = grab(G.reading, "SIGHT2"), say = w => ({ a: "uh", I: "I" }[w] || w);
for (const [l, ws] of Object.entries(SOUNDS_R)) {
  add(`Which picture starts with the letter ${L(l)}?`, `They both start with ${L(l)}!`);
  for (const [, w] of ws) {
    add("Listen.", `${w}.`, `Which one starts like ${w}?`, `${cap(w)} starts with ${L(l)}!`);
    for (const [, x] of ws) if (x !== w) add(`${cap(w)} and ${x} start the same.`);
  }
}
for (const w of [...CVC, ...LONGER]) add(`Let's build ${w}!`, `Which letter does ${w} start with?`, `You built ${w}!`);
for (const c of ABC) add(`We need ${L(c)}.`, `Not ${L(c)}.`);
for (const w of SIGHT) add(`Find the word: ${say(w)}.`, `That says ${say(w)}.`, `Find ${say(w)}.`);
for (const w of grab(G.learn = readFileSync(fileURLToPath(new URL("../learning-garden/src/build.py", import.meta.url)), "utf8").replace(/\n    const NAMES/, "\n  const NAMES"), "NAMES")) add(`That says ${w}.`);
for (const [a, b] of grab(G.reading, "SENTENCES")) { add(`${a.trim()}...`); for (const w of CVC) add(`${a}${w}${b}`); }
add("Try another letter!", "It's glowing!", "Can you read this word?", "Tap its picture.", "What does it say?", "Let's sound it out.", "Look at the first letter.", "Can you find your name?", "Find your name!", "That's your name!",
  "Read the sentence. Which picture goes with it?", "Look at the last word again.", "Super reading!", "You're becoming a great reader!", Object.values(grab(G.reading, "tileWords")), "Let's learn to read together.");

/* ---------- Snail Trails ---------- */
pack = "trace";
for (const c of ABC) add(`Trace the big letter ${L(c)}.`, `Trace the small letter ${L(c)}.`, `First, the big letter ${L(c)}.`);
add(range(0, 9).map(n => `Trace the number ${NUM[n]}.`), range(2, 6).map(n => `Now line ${NUM[n]}!`));
add("Start at the green dot.", "Beautiful letter!", "Beautiful number!", "Let's write your name!", "You wrote your name!", "Now tap the dot!", "Keep going from the snail!", "Stay on the path!", "Let's try again.", "Super writing!", "Your writing is getting so good!",
  "What shall we write?", Object.values(grab(G.trace, "tileWords")), "Hi! Put your finger on the green dot, and help the snail draw the letter.");

/* ---------- Story Time ---------- */
pack = "story";
const STORIES = grab(G.story, "STORIES"), fill = s => s.replace(/\{N\}/g, "Mia");
for (const st of STORIES) {
  const all = [st.title + ".", ...st.scenes.map(s => s[1]), ...st.qs.flatMap(q => [q.q, q.yes])];
  add(all.map(fill));
  for (const q of st.qs) for (const [, o] of q.o.slice(1)) if (!/^[A-Z]\S* /.test(o)) add(`Hmm, not ${fill(o)}.`);
}
add("Hmm, not that one.", "The end! Now, let's see what you remember.", "Put the pictures in order. What happened first?", "What happened next?", "And what happened last?", "Hmm. What happened at the very start?", "Not that one. What happened in the middle?", "What happened at the end?",
  "Great listening!", "And there are new stories on the shelf!", "Which story shall we read?", "That story is for later. Read some of the others first!", "Pick a story! I'll read it to you, then I'll ask you some questions. Listen carefully!");
// the same lines around the child's own name (see NAMED in narrator.js)
const NAMED = new Function(readFileSync(fileURLToPath(new URL("../learning-garden/src/narrator.js", import.meta.url)), "utf8") + "\nreturn NAMED;")();
for (const st of STORIES) for (const t of [st.title + ".", ...st.scenes.map(s => s[1]), ...st.qs.flatMap(q => [q.q, q.yes])]) for (const s of sentences(t)) if (s.includes("{N}")) {
  const parts = NAMED[s] || (s.startsWith("{N} ") ? ["{N}", s.slice(4)] : null);
  if (!parts) throw new Error("No way to say this with a child's own name (add it to NAMED in narrator.js): " + s);
  add(parts.filter(p => p !== "{N}"));
}

/* ---------- Memory Pairs ---------- */
pack = "pairs";
const PA = grab(G.pairs, "ANIMALS").map(a => a[1]), PL = grab(G.pairs, "LETTER_PICS");
add(PA.map(a => [cap(a) + "!", `Two ${a === "bunny" ? "bunnies" : a === "fox" ? "foxes" : a + "s"}!`]), Object.entries(PL).map(([c, [, a]]) => [cap(a) + "!", `${L(c)} is for ${a}!`]), range(1, 10).map(n => `${cap(NUM[n])} ${n === 1 ? "dot" : "dots"}!`));
for (const c of new Set(Object.values(grab(G.pairs, "CASE_SETS")).join(""))) add(`Big ${L(c)}!`, `Small ${L(c)}!`, `Big ${L(c)} and small ${L(c)}!`);
add(Object.values(grab(G.pairs, "INTRO")), Object.values(grab(G.pairs, "tileWords")), "Which cards shall we play?", "Turn over two flowers. If they belong together, you keep them! Try to remember where everything is.", "What a good memory!", "Next time there will be more cards!");

if (process.argv.includes("--json")) console.log(JSON.stringify(out));
else { const n = {}; for (const v of Object.values(out)) n[v.pack] = (n[v.pack] || 0) + 1; console.log(n, Object.keys(out).length, "lines,", Object.values(out).reduce((a, v) => a + v.text.length, 0), "letters"); }
