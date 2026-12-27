# Tombola Napoletana online 🎄

La tombola napoletana da giocare con gli amici, ognuno col suo telefono:
**https://vincy98.github.io/Tombola-Napoletana/**

## Come si gioca

1. **Il banditore** scrive il nome e tocca «Crea una stanza»: nasce un codice di 10 caratteri.
2. Invita gli amici con il pulsante **WhatsApp** o copiando il link (fino a 12 telefoni, nessun account).
3. Il banditore chiama i numeri toccando il tabellone, con **«Estrai dal sacchetto»**
   o **a voce** col microfono (dove il browser lo supporta). Tutti i telefoni vedono
   in tempo reale il numero in grande, il nome della **Smorfia napoletana**
   (25 = Natale, 1 = L'Italia…), il tabellone segnato e gli ultimi usciti.

Gli ospiti guardano in sola lettura e segnano la loro cartella vera.
Premi ambo/terno/quaterna/quintina/tombola modificabili dal banditore
(default: 0,50 / 1 / 1 / 1,50 / 3 €). Annulla ultimo numero e nuova partita inclusi.
Installabile come app (PWA): Safari → Condividi → «Aggiungi alla schermata Home».

## Come funziona l'online

Semplice come la prima volta, con le lezioni di Scorely e Ruota della Fortuna:

- Trasporto **MQTT pubblico su WebSocket** (broker EMQX, nessun account), messaggi JSON su topic = hash del codice stanza; ntfy.sh dal 16/12/2026 blocca la pubblicazione dalle pagine web
  (il codice non compare nel topic). Niente cifratura pesante: chi ha il codice
  vede la partita — è una tombola tra amici, non ci sono dati segreti.
- **Traffico minimo**: broadcast solo quando succede un'azione; annuncio host
  ogni 60s; seek ospite con backoff esponenziale; `since=latest`, mai `since=all`
  (traffico minimo in attesa).
- Stato piccolo (< 3400 byte anche a tabellone pieno), chunking di sicurezza
  oltre la soglia. Errore 429 mostrato in chiaro, mai fallimenti silenziosi.
- Host autoritativo: solo il banditore chiama i numeri. Ospite che ricarica
  rientra e ritrova lo stato; host che ricarica ripristina la stanza.
- Service worker network-first con auto-reload su nuova versione:
  niente telefoni su versioni miste.

Limiti onesti: se il telefono del banditore si chiude, la partita si ferma
finché non rientra; il microfono dipende dal browser (su iPhone/Safari spesso
non è disponibile: in quel caso si tocca il tabellone).

## Test

```bash
node tests/run.mjs       # logica: chiamate, duplicati, estrazione, premi, parser vocale
node tests/simulate.mjs  # simulazione host + 2 ospiti via JSON come sul trasporto online
```

Smorfia napoletana: nomi tradizionali, fonte [Wikipedia](https://it.wikipedia.org/wiki/La_smorfia).
