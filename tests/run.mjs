/* Test unitari logica Tombola Napoletana. Uso: node tests/run.mjs */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(join(here, "..", "index.html"), "utf8");
const m = html.match(/\/\*LOGIC-BEGIN\*\/([\s\S]*?)\/\*LOGIC-END\*\//);
if (!m) { console.error("Blocco LOGIC non trovato"); process.exit(1); }
const L = new Function(m[1] +
  ";return {SMORFIA,PRIZE_KEYS,DEFAULT_PRIZES,MAX_PLAYERS,createState,callNumber,undoLast," +
  "resetGame,remaining,drawRandom,setPrizes,applyHostAction,publicState,sanitizePublicState," +
  "parseItalianNumber};")();

let pass = 0, fail = 0;
const ok = (c, n) => { if (c) pass++; else { fail++; console.error("FAIL:", n); } };

/* Smorfia completa e corretta sui numeri noti */
ok(L.SMORFIA.length === 90, "Smorfia ha 90 voci");
ok(L.SMORFIA.every(s => Array.isArray(s) && s[0] && s[1]), "ogni voce ha nome e traduzione");
ok(L.SMORFIA[0][0] === "L'Italia", "1 = L'Italia");
ok(L.SMORFIA[24][0] === "Natale", "25 = Natale");
ok(L.SMORFIA[46][0] === "'O muorto", "47 = 'O muorto");
ok(L.SMORFIA[51][0] === "'A mamma", "52 = 'A mamma");
ok(L.SMORFIA[89][0] === "'A paura", "90 = 'A paura");

/* chiamata, duplicati, validazione */
let st = L.createState();
ok(L.callNumber(st, 25).ok && st.called.join() === "25", "chiama 25");
const dup = L.callNumber(st, 25);
ok(!dup.ok && dup.already && st.called.length === 1, "duplicato respinto senza doppione");
ok(!L.callNumber(st, 0).ok && !L.callNumber(st, 91).ok && !L.callNumber(st, 3.5).ok &&
   !L.callNumber(st, "25").ok && !L.callNumber(st, null).ok, "numeri non validi respinti");
ok(L.callNumber(st, 1).ok && L.callNumber(st, 90).ok, "estremi 1 e 90 ok");

/* annulla e reset */
ok(L.undoLast(st).n === 90 && st.called.length === 2, "annulla ultimo");
L.resetGame(st);
ok(st.called.length === 0, "reset azzera");
ok(!L.undoLast(st).ok, "annulla a vuoto respinto");

/* estrazione senza ripetizioni fino a 90 */
st = L.createState();
const seen = new Set();
let allOk = true;
for (let i = 0; i < 90; i++) {
  const r = L.drawRandom(st);
  if (!r.ok || seen.has(r.n)) allOk = false;
  seen.add(r.n);
}
ok(allOk && seen.size === 90 && st.called.length === 90, "90 estrazioni tutte diverse");
ok(!L.drawRandom(st).ok, "91ª estrazione respinta (sacchetto vuoto)");
ok(L.remaining(st).length === 0, "remaining vuoto a fine sacchetto");

/* estrazione deterministica con rng */
st = L.createState();
ok(L.drawRandom(st, () => 0).n === 1, "rng=0 estrae il primo rimasto");
ok(L.drawRandom(st, () => 0.999999).n === 90, "rng~1 estrae l'ultimo rimasto");

/* premi: default 7€ concordati, modifica, validazione */
st = L.createState();
ok(L.PRIZE_KEYS.reduce((s, k) => s + st.prizes[k], 0) === 7, "premi default sommano 7 euro");
ok(st.prizes.ambo === 0.5 && st.prizes.tombola === 3, "default ambo 0,50 tombola 3");
ok(L.setPrizes(st, { ambo: 1, terno: 2, quaterna: 3, quintina: 4, tombola: 10 }).ok &&
   st.prizes.tombola === 10, "premi modificabili");
ok(!L.setPrizes(st, { ambo: -1, terno: 2, quaterna: 3, quintina: 4, tombola: 10 }).ok,
   "premio negativo respinto");
ok(!L.setPrizes(st, null).ok, "premi null respinti");

/* solo host agisce */
st = L.createState();
ok(!L.applyHostAction(st, false, { type: "call", n: 25 }).ok && st.called.length === 0,
   "ospite non può chiamare");
ok(!L.applyHostAction(st, false, { type: "reset" }).ok, "ospite non può resettare");
ok(L.applyHostAction(st, true, { type: "call", n: 25 }).ok, "host chiama");
ok(!L.applyHostAction(st, true, { type: "boh" }).ok, "azione sconosciuta respinta");
ok(!L.applyHostAction(st, true, null).ok, "azione null respinta");

/* stato pubblico: copia difensiva + sanitizzazione */
st = L.createState(); L.callNumber(st, 25); L.callNumber(st, 38);
const pub = L.publicState(st);
pub.called.push(99);
ok(st.called.length === 2, "publicState è una copia");
const wire = JSON.parse(JSON.stringify(L.publicState(st)));
const back = L.sanitizePublicState(wire);
ok(back.called.join() === "25,38" && back.prizes.tombola === 3, "round-trip JSON stato");
ok(L.sanitizePublicState({ called: [25, 25, 0, 91, "x", 38] }).called.join() === "25,38",
   "sanitize scarta duplicati e invalidi");
ok(L.sanitizePublicState(null) === null && L.sanitizePublicState({}) === null,
   "sanitize input rotto -> null");
const big = L.createState();
for (let i = 1; i <= 90; i++) L.callNumber(big, i);
const bytes = JSON.stringify({ t: "state", seq: 999, pub: L.publicState(big),
  players: Array.from({length:12},(_,i)=>({id:"x".repeat(16),name:"Giocatore "+i,host:i===0})) }).length;
ok(bytes < 3400, "stato massimo sotto 3400 byte (" + bytes + ")");

/* parser vocale italiano */
const P = L.parseItalianNumber;
ok(P("venticinque") === 25, "venticinque -> 25");
ok(P("trentotto") === 38, "trentotto -> 38");
ok(P("uno") === 1 && P("novanta") === 90 && P("dieci") === 10, "uno/novanta/dieci");
ok(P("ventuno") === 21 && P("ventiuno") === 21, "ventuno varianti");
ok(P("ventitré") === 23 && P("ventitre") === 23, "ventitré con/senza accento");
ok(P("diciassette") === 17 && P("quarantotto") === 48 && P("ottantuno") === 81, "composti vari");
ok(P("25") === 25 && P("numero 38") === 38, "cifre");
ok(P("venti cinque") === 25, "due parole");
ok(P("è uscito il quarantadue!") === 42, "numero dentro una frase");
ok(P("ciao come stai") === null, "frase senza numeri -> null");
ok(P("cento") === null && P("100") === null && P("0") === null, "fuori range -> null");
ok(P("") === null && P(null) === null, "vuoto -> null");
/* tutti i numeri 1-90 in parola si parsano */
const words = ["","uno","due","tre","quattro","cinque","sei","sette","otto","nove","dieci",
 "undici","dodici","tredici","quattordici","quindici","sedici","diciassette","diciotto","diciannove"];
const tensW = {20:"venti",30:"trenta",40:"quaranta",50:"cinquanta",60:"sessanta",70:"settanta",80:"ottanta",90:"novanta"};
let allParse = true;
for (let n = 1; n <= 90; n++) {
  let w;
  if (n < 20) w = words[n];
  else if (n % 10 === 0) w = tensW[n];
  else { const t = tensW[n - n % 10]; const u = words[n % 10];
         w = (n % 10 === 1 || n % 10 === 8) ? t.slice(0, -1) + u : t + u; }
  if (P(w) !== n) { allParse = false; console.error("  parser:", n, w, "->", P(w)); }
}
ok(allParse, "tutti i numeri 1-90 in parola parsati giusti");

console.log(`run.mjs: ${pass} passati, ${fail} falliti`);
process.exit(fail ? 1 : 0);
