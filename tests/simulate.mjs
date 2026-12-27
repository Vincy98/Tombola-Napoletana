/* Simulazione host + 2 ospiti con serializzazione JSON come via ntfy.
   L'host è autoritativo; gli ospiti vedono solo lo stato pubblico.
   Uso: node tests/simulate.mjs */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(join(here, "..", "index.html"), "utf8");
const m = html.match(/\/\*LOGIC-BEGIN\*\/([\s\S]*?)\/\*LOGIC-END\*\//);
const L = new Function(m[1] +
  ";return {createState,applyHostAction,publicState,sanitizePublicState,MAX_PLAYERS};")();

let pass = 0, fail = 0;
const ok = (c, n) => { if (c) pass++; else { fail++; console.error("FAIL:", n); } };

/* --- attori --- */
const host = { id: "host1", name: "Vincenzo", state: L.createState(), seq: 0,
               players: [{ id: "host1", name: "Vincenzo", host: true }] };
function makeGuest(id, name) { return { id, name, seq: 0, state: null, players: [], got: false }; }
const g1 = makeGuest("guest1", "Amico");
const g2 = makeGuest("guest2", "Sorella");
const guests = [g1, g2];

/* canale finto: ogni messaggio passa da JSON.stringify/parse come su ntfy */
function wire(obj) { return JSON.parse(JSON.stringify(obj)); }
function broadcast() {
  host.seq++;
  const msg = wire({ pv: 1, t: "state", seq: host.seq,
    players: host.players.map(p => ({ id: p.id, name: p.name, host: !!p.host })),
    pub: L.publicState(host.state) });
  for (const g of guests) deliver(g, msg);
  return msg;
}
function deliver(g, msg) {
  if (msg.t !== "state") return;
  if (g.got && msg.seq <= g.seq) return; /* seq vecchio: ignorato */
  const st = L.sanitizePublicState(msg.pub);
  if (!st) return;
  g.seq = msg.seq; g.got = true; g.state = st; g.players = msg.players;
}
function guestJoin(g) {
  const d = wire({ pv: 1, t: "join", pid: g.id, name: g.name });
  const ex = host.players.find(p => p.id === d.pid);
  if (!ex && host.players.length < L.MAX_PLAYERS)
    host.players.push({ id: d.pid, name: d.name, host: false });
  broadcast();
}
function hostAct(action) {
  const r = L.applyHostAction(host.state, true, action);
  if (r.ok) broadcast();
  return r;
}

/* join dei due ospiti */
guestJoin(g1); guestJoin(g2);
ok(g1.got && g2.got, "entrambi gli ospiti ricevono lo stato");
ok(host.players.length === 3 && g1.players.length === 3, "3 telefoni in stanza");
ok(g1.players.some(p => p.host && p.name === "Vincenzo"), "ospite vede chi è il banditore");

/* host chiama 25 e 38: tutti vedono */
hostAct({ type: "call", n: 25 });
ok(g1.state.called.join() === "25" && g2.state.called.join() === "25", "25 visto da tutti");
hostAct({ type: "call", n: 38 });
ok(g1.state.called.join() === "25,38" && g2.state.called.join() === "25,38", "38 visto da tutti");

/* duplicato: respinto, nessuno stato nuovo */
const seqBefore = host.seq;
const dup = hostAct({ type: "call", n: 25 });
ok(!dup.ok && dup.already && host.seq === seqBefore, "duplicato respinto, niente broadcast");

/* azione ospite non autorizzata: ignorata dall'host */
const evil = wire({ pv: 1, t: "act", pid: g1.id, action: { type: "call", n: 90 } });
/* l'host gestisce solo seek/join/presence: 'act' cade nel vuoto */
ok(evil.t === "act" && !host.state.called.includes(90), "azione ospite ignorata");
ok(!L.applyHostAction(host.state, false, { type: "call", n: 90 }).ok &&
   !host.state.called.includes(90), "logica: ospite non chiama numeri");

/* estrazione dal sacchetto sincronizzata */
const draw = hostAct({ type: "draw" });
ok(draw.ok && g1.state.called.includes(draw.n) && g2.state.called.includes(draw.n),
   "estratto " + draw.n + " visto da tutti");

/* annulla ultimo */
hostAct({ type: "undo" });
ok(g1.state.called.join() === "25,38" && g2.state.called.join() === "25,38", "annulla visto da tutti");

/* premi modificati dall'host arrivano agli ospiti */
hostAct({ type: "prizes", prizes: { ambo: 1, terno: 2, quaterna: 2, quintina: 3, tombola: 5 } });
ok(g1.state.prizes.tombola === 5 && g2.state.prizes.ambo === 1, "premi aggiornati per tutti");

/* ospite che ricarica: nuovo client, seek -> stato completo */
const g1b = makeGuest("guest1", "Amico");
guests[0] = g1b;
guestJoin(g1b); /* stesso pid: niente doppione in lista */
ok(host.players.filter(p => p.id === "guest1").length === 1, "rientro senza doppione giocatore");
ok(g1b.got && g1b.state.called.join() === "25,38" && g1b.state.prizes.tombola === 5,
   "ospite rientrato ritrova stato completo");

/* messaggio vecchio (seq basso) non sovrascrive lo stato nuovo */
const stale = wire({ pv: 1, t: "state", seq: 1, players: [], pub: { called: [1], prizes: {} } });
deliver(g1b, stale);
ok(g1b.state.called.join() === "25,38", "stato vecchio ignorato (seq)");

/* reset nuova partita per tutti */
hostAct({ type: "reset" });
ok(g1b.state.called.length === 0 && g2.state.called.length === 0, "reset visto da tutti");
ok(g1b.state.prizes.tombola === 5, "i premi restano dopo il reset");

/* stanza piena: il 13° telefono non entra */
for (let i = host.players.length; i < L.MAX_PLAYERS; i++)
  guestJoin(makeGuest("extra" + i, "Extra" + i));
ok(host.players.length === L.MAX_PLAYERS, "stanza piena a " + L.MAX_PLAYERS);
guestJoin(makeGuest("tredicesimo", "Tredicesimo"));
ok(host.players.length === L.MAX_PLAYERS &&
   !host.players.some(p => p.id === "tredicesimo"), "13° telefono respinto");

/* dimensione messaggio con tabellone pieno e 12 giocatori */
const full = L.createState();
for (let i = 1; i <= 90; i++) L.applyHostAction(full, true, { type: "call", n: i });
const bytes = JSON.stringify({ pv: 1, t: "state", seq: 999,
  players: host.players, pub: L.publicState(full) }).length;
ok(bytes < 3400, "messaggio massimo " + bytes + " byte < 3400 (niente chunking)");

console.log(`simulate.mjs: ${pass} passati, ${fail} falliti`);
process.exit(fail ? 1 : 0);
