# PW-Generator

Generatore web di **password**, **passphrase** e **PIN** crittograficamente sicuri, progettato per funzionare interamente nel browser **senza salvare né trasmettere alcun dato**, con estetica pixel-art coordinata al portfolio [TitanGra16.github.io](https://titangra16.github.io/).

- **Live Demo (GitHub Pages):** [https://titangra16.github.io/PW-generator/](https://titangra16.github.io/PW-generator/)

---

## Caratteristiche principali

- **3 modalità di generazione**
  - **Password** (`4–64` caratteri): inclusione configurabile di maiuscole (`A–Z`), minuscole (`a–z`), numeri (`0–9`) e simboli (profilo completo a 28 simboli oppure profilo compatibile `!@#$-_+=?`), garanzia di almeno un carattere per ogni set attivo tramite shuffle crittografico Fisher-Yates, esclusione dei caratteri ambigui (`0, O, o, 1, l, I, |`) e opzione per iniziare con una lettera.
  - **Passphrase** (`3–8` parole): dizionario integrato di `1.192` parole univoche (~`10,22 bit` per parola), separatore a scelta (`-`, `.`, `_`, spazio), iniziali maiuscole e inserimento casuale di cifra + simbolo.
  - **PIN** (`4–16` cifre): estrazione uniforme con opzione per evitare cifre identiche adiacenti.
- **Interfaccia compatta a schermata singola**
  - Copia immediata sia tramite il pulsante primario sia **cliccando direttamente sulla password**, input numerico modificabile per la lunghezza, 4 toggle rapidi (`A–Z`, `a–z`, `0–9`, `!@#`) e menu `<details>` **Opzioni avanzate** chiuso di default per mantenere la vista pulita.
  - Barra pixel a 12 segmenti con calcolo dell'entropia reale in bit, evidenziazione cromatica di lettere, numeri e simboli e modalità **Mostra / Nascondi**.
- **Architettura Zero-Tracce**
  - **Zero storage:** nessun utilizzo di `localStorage`, `sessionStorage`, `IndexedDB`, cookie, parametri URL o campi `<input>` soggetti ad autofill.
  - **Zero rete:** `Content-Security-Policy` restrittiva con `connect-src 'none'` e `form-action 'none'`; tutti i font (`Jersey 10`, `Space Grotesk`, `JetBrains Mono`) e le icone pixel SVG sono ospitati localmente.
  - **Memoria effimera:** un listener su `pagehide` / `beforeunload` azzera immediatamente la credenziale in RAM e nel DOM alla chiusura della scheda; il pulsante **Azzera tutto** (e il timer opzionale a 30 secondi) svuota anche gli appunti di sistema.
- **Esperienza d'uso**
  - Interfaccia bilingue **IT / EN** in memoria, effetti sonori chiptune 8-bit opzionali sintetizzati via `Web Audio API` e scorciatoia da tastiera (`R` per rigenerare).

---

## Esecuzione locale e test

Il progetto non richiede bundler né dipendenze esterne (`npm install` non necessario):

```bash
# Esegui la suite di test crittografici e di audit zero-persistenza (Node.js >= 20)
node --test tests/crypto-gen.test.mjs

# Avvia un server statico locale
python3 -m http.server 8000
```

Poi apri `http://localhost:8000` nel browser.

---

## Licenza e crediti

Realizzato da **Giuseppe Maglione** ([TitanGra16](https://github.com/TitanGra16)).
I font inclusi in `fonts/` (`Jersey 10`, `Space Grotesk`, `JetBrains Mono`) sono distribuiti con licenza SIL Open Font License 1.1 (`fonts/*-OFL.txt`).