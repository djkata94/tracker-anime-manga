# 🗂️ Guida alla migrazione: da Google Sheets a Postgres

Documento vivo: lo aggiorniamo insieme, un pezzo alla volta, senza fretta.
Ogni volta che completi un passo, spuntalo mentalmente e passiamo al successivo.

---

## ✅ FASE 1 — Progettare le tabelle del database

### Perché partire da qui

Prima di aprire un account da qualsiasi parte, dobbiamo sapere **esattamente** come
saranno fatte le tabelle nel nuovo database. Le ho ricostruite leggendo riga per
riga il tuo `Codice.gs` attuale, foglio per foglio, colonna per colonna — quindi
questo schema rispecchia **esattamente** quello che hai oggi, niente di più
niente di meno.

Oggi hai 8 fogli "veri" (contano anche quelli satellite):

| Foglio Google Sheets attuale | Diventa tabella Postgres |
|---|---|
| Anime | `anime` |
| episodiAnime | `episodi_anime` |
| SinossiAnime | `sinossi_anime` |
| Manga | `manga` |
| SinossiManga | `sinossi_manga` |
| Cinema | `cinema` |
| Tab_Log | `log_attivita` |
| Tab_LogEpisodi | `log_episodi` |

### Una cosa importante che ti tolgo dalle spalle

Oggi, quando rinomini un anime, il tuo codice deve **manualmente** andare a
rinominare la riga corrispondente su SinossiAnime e su episodiAnime
(`rinominaTitoloSinossiAnime_`, `rinominaTitoloEpisodi_`), e quando cancelli un
anime deve andare a cancellare a mano le righe figlie (`cancellaEpisodiPerTitolo_`).

Con un database relazionale vero, possiamo dire al database "quando rinomini o
cancelli un titolo in `anime`, aggiorna/cancella **da solo** tutto quello che è
collegato altrove" (si chiama `ON UPDATE CASCADE` / `ON DELETE CASCADE`). Meno
codice da mantenere, meno bug possibili.

### Un'altra piccola pulizia

Il colore delle righe (verde/giallo/celeste) oggi lo leggi dal colore di sfondo
della cella. Ma se guardi le funzioni `calcolaColoreVisioneAnime_` e
`calcolaColoreLetturaManga`, il colore **si calcola sempre dagli altri dati**
(stato, episodi visti, ecc.) — non è un'informazione a sé stante. Quindi nel
database **non serve salvarlo**: lo ricalcoleremo al volo quando servirà,
esattamente con la stessa formula che hai già. Un problema in meno da tenere
sincronizzato.

---

### Tabella `anime`

Colonne del foglio "Anime" oggi (A→L): Titolo, Stato, Note, Valutazione,
StagioniTotali, StagioniViste, FilmTotali, FilmVisti, Generi, Preferito,
Immagine, Priorità.

```sql
CREATE TABLE anime (
    id                SERIAL PRIMARY KEY,
    titolo            TEXT NOT NULL UNIQUE,
    stato             TEXT NOT NULL DEFAULT 'In corso',
    note              TEXT DEFAULT '',
    valutazione       NUMERIC(3,1),              -- da 0.0 a 10.0, NULL = "nessun voto" (oggi era '-')
    stagioni_totali   INTEGER NOT NULL DEFAULT 0,
    stagioni_viste    INTEGER NOT NULL DEFAULT 0,
    film_totali       INTEGER NOT NULL DEFAULT 0,
    film_visti        INTEGER NOT NULL DEFAULT 0,
    generi            TEXT DEFAULT '',            -- restano una stringa "Azione, Avventura, ..." come oggi
    preferito         BOOLEAN NOT NULL DEFAULT FALSE,
    immagine          TEXT DEFAULT '',
    priorita          BOOLEAN NOT NULL DEFAULT FALSE,
    creato_il         TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

**Spiegazione riga per riga (così capisci ogni scelta, poi per le altre tabelle andrò più veloce):**
- `id SERIAL PRIMARY KEY`: numero automatico 1, 2, 3... che il database assegna da solo. Non lo vedrai mai nell'interfaccia, è "dietro le quinte".
- `titolo TEXT NOT NULL UNIQUE`: è il tuo vecchio "indice" — `UNIQUE` vuol dire che il database stesso ti impedisce di avere due opere con lo stesso identico titolo (oggi questo controllo non esisteva per niente lato foglio).
- `valutazione NUMERIC(3,1)`: numero decimale (es. 8.5), può restare vuoto (`NULL`) finché non voti — il frontend continuerà a mostrare "-" quando è vuoto, semplicemente lo decide lui.
- `preferito BOOLEAN` e `priorita BOOLEAN`: oggi sono la stringa "Sì" o cella vuota; nel database diventano un vero e proprio "sì/no" (`TRUE`/`FALSE`), più pulito e più veloce da interrogare.
- `creato_il TIMESTAMPTZ`: un bonus che oggi non hai — sapere quando hai aggiunto un'opera, gratis, perché il database lo scrive da solo.

### Tabella `episodi_anime`

Foglio "episodiAnime" oggi: Titolo, Tipo, Numero, Episodi Totali, Episodi Visti.

```sql
CREATE TABLE episodi_anime (
    id              SERIAL PRIMARY KEY,
    anime_titolo    TEXT NOT NULL REFERENCES anime(titolo)
                        ON UPDATE CASCADE ON DELETE CASCADE,
    tipo            TEXT NOT NULL CHECK (tipo IN ('Stagione', 'Film')),
    numero          INTEGER NOT NULL,
    episodi_totali  INTEGER NOT NULL DEFAULT 0,
    episodi_visti   INTEGER NOT NULL DEFAULT 0,
    UNIQUE (anime_titolo, tipo, numero)
);
```

- `REFERENCES anime(titolo) ON UPDATE CASCADE ON DELETE CASCADE`: è la parte "magica" spiegata sopra. Se rinomini l'anime in `anime`, tutte le righe qui si aggiornano da sole. Se lo cancelli, spariscono da sole anche queste. Zero codice extra da scrivere per questo.
- `CHECK (tipo IN ('Stagione', 'Film'))`: il database stesso rifiuta un valore diverso da questi due, come una specie di "controllo ortografico" automatico.
- `UNIQUE (anime_titolo, tipo, numero)`: impedisce doppioni (es. due righe "Stagione 1" per lo stesso anime).

### Tabella `sinossi_anime`

```sql
CREATE TABLE sinossi_anime (
    anime_titolo  TEXT PRIMARY KEY REFERENCES anime(titolo)
                     ON UPDATE CASCADE ON DELETE CASCADE,
    sinossi       TEXT DEFAULT ''
);
```

Qui il titolo stesso è la chiave: c'è al massimo una sinossi per opera, proprio
come oggi (una riga per titolo su SinossiAnime).

### Tabella `manga`

Foglio "Manga" oggi (A→K): Titolo, Tipologia, Volumi, Stato, Acquistato, Note,
Generi, Preferito, Immagine, VolumiLetti, Priorità.

```sql
CREATE TABLE manga (
    id             SERIAL PRIMARY KEY,
    titolo         TEXT NOT NULL UNIQUE,
    tipologia      TEXT NOT NULL DEFAULT 'Manga',
    volumi         INTEGER NOT NULL DEFAULT 0,       -- volumi totali dell'opera
    stato          TEXT NOT NULL DEFAULT 'In corso',
    acquistato     BOOLEAN NOT NULL DEFAULT FALSE,    -- oggi era testo "Sì"/"No"
    note           TEXT DEFAULT '',
    generi         TEXT DEFAULT '',
    preferito      BOOLEAN NOT NULL DEFAULT FALSE,
    immagine       TEXT DEFAULT '',
    volumi_letti   INTEGER NOT NULL DEFAULT 0,
    priorita       BOOLEAN NOT NULL DEFAULT FALSE,
    creato_il      TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

### Tabella `sinossi_manga`

```sql
CREATE TABLE sinossi_manga (
    manga_titolo  TEXT PRIMARY KEY REFERENCES manga(titolo)
                     ON UPDATE CASCADE ON DELETE CASCADE,
    sinossi       TEXT DEFAULT ''
);
```

### Tabella `cinema`

Foglio "Cinema" oggi: Titolo, Data Uscita, Data Visione, Visione, Immagine, Streaming.

```sql
CREATE TABLE cinema (
    id            SERIAL PRIMARY KEY,
    titolo        TEXT NOT NULL,
    data_uscita   DATE,                              -- vero tipo DATA, non più testo "a mano"
    data_visione  DATE,
    visione       BOOLEAN NOT NULL DEFAULT FALSE,
    immagine      TEXT DEFAULT '',
    streaming     BOOLEAN NOT NULL DEFAULT FALSE
);
```

Piccola nota positiva: oggi nel tuo codice c'è tutta una funzione
(`formattaDataCinemaISO_`) dedicata solo a raddrizzare le date perché Google
Sheets a volte le "impasticcia" da solo. Con una vera colonna `DATE` in
Postgres questo problema non esiste strutturalmente: o è una data valida, o il
database la rifiuta subito dicendotelo, niente sorprese silenziose.

Qui **non** metto `UNIQUE` sul titolo perché nel tuo flusso, quando un film in
streaming viene confermato, la riga viene eliminata — quindi in teoria in
futuro potresti ri-aggiungere lo stesso titolo. Nessun problema a lasciarlo
libero.

### Tabella `log_attivita` (era Tab_Log)

```sql
CREATE TABLE log_attivita (
    id                  BIGSERIAL PRIMARY KEY,
    timestamp           TIMESTAMPTZ NOT NULL DEFAULT now(),
    id_titolo           TEXT NOT NULL,
    tipo_media          TEXT NOT NULL CHECK (tipo_media IN ('ANIME', 'MANGA', 'CINEMA')),
    tipo_evento         TEXT NOT NULL,   -- CREAZIONE / AVANZAMENTO / COMPLETAMENTO / VOTO / CAMBIO_STATO / ACQUISTO
    valore_precedente   TEXT,
    valore_nuovo        TEXT
);
```

Questa è la tabella che risolve *esattamente* il problema che hai raccontato
all'inizio: oggi, per evitare che Sheets trasformi "4/5" in una data, devi
forzare a mano il formato testo delle colonne (quel blocco commentato
"IMPORTANTE" che hai in `registraLog`). In una colonna `TEXT` di Postgres
questo bug **non può accadere per definizione**: il database non "indovina"
mai il tipo di un dato, tu gli dici che è testo e lui lo tratta sempre e solo
come testo.

### Tabella `log_episodi` (era Tab_LogEpisodi)

```sql
CREATE TABLE log_episodi (
    id                    BIGSERIAL PRIMARY KEY,
    timestamp             TIMESTAMPTZ NOT NULL DEFAULT now(),
    titolo                TEXT NOT NULL,
    tipo                  TEXT NOT NULL CHECK (tipo IN ('Stagione', 'Film')),
    numero                INTEGER NOT NULL,
    episodio_precedente   INTEGER NOT NULL DEFAULT 0,
    episodio_nuovo        INTEGER NOT NULL DEFAULT 0,
    episodi_totali        INTEGER NOT NULL DEFAULT 0,
    azione                TEXT NOT NULL,   -- VISTO / RIMOSSO
    esito                 TEXT DEFAULT ''  -- COMPLETAMENTO / IN_PARI / AVANZAMENTO / vuoto
);
```

Nota: qui i log **non** hanno la foreign key `ON DELETE CASCADE` verso
`anime`/`manga`. È voluto: se cancelli un'opera, il registro storico
("quello che è successo") deve restare intatto per sempre, esattamente come
oggi il tuo Tab_Log non viene mai ripulito quando cancelli un'opera.

---

## ✅ FASE 2 — Account Supabase creato

- Servizio scelto: **Supabase** (non Neon, per la comodità della REST API automatica).
- Progetto: `tracker-anime-manga`, organizzazione `MieiProgetti`, piano Free.
- **API URL**: `https://jcclzcyezqbhmxptlnoo.supabase.co/rest/v1/`
- **Secret key**: salvata in luogo sicuro (mai condividerla, mai incollarla in chat).
- Impostazioni Data API: Data API ✅ · Auto-expose nuove tabelle ⬜ (disattivato) · Auto RLS ✅.

## ✅ FASE 3 — Creazione delle tabelle

Schema SQL eseguito tramite **SQL Editor** del progetto Supabase (vedi blocco SQL
completo condiviso in chat, tutte le 8 tabelle di Fase 1 nell'ordine corretto).

## ✅ FASE 3 — Tabelle create

Tutte e 8 le tabelle create con successo in Supabase (verificate nel Table Editor:
anime, cinema, episodi_anime, log_attivita, log_episodi, manga, sinossi_anime,
sinossi_manga — l'ordine alfabetico mostrato dal pannello è solo estetico).

## ⏳ FASE 4 — Migrazione dei dati da Google Sheets a Supabase
*(script "una tantum" dentro Apps Script, da eseguire tabella per tabella)*

**Note tecniche imparate strada facendo (utili se ricapita in futuro):**
- La **secret key nuova** (`sb_secret_...`) blocca le chiamate che sembrano
  provenire da un browser guardando l'header `User-Agent` — e Apps Script non
  permette di personalizzare davvero quell'header, quindi da Apps Script va
  usata invece la chiave **`service_role`** (si trova in Supabase → Settings →
  API Keys → scheda "Legacy anon, service_role API keys").
- Le tabelle create a mano via SQL Editor non hanno di default i permessi di
  scrittura per `service_role`: vanno concessi una volta con `GRANT ALL ON ALL
  TABLES IN SCHEMA public TO service_role;` (+ `ALTER DEFAULT PRIVILEGES...`
  per le tabelle future). Fatto una volta sola, vale per sempre.

**Avanzamento:**
- [x] `migrateAnime()` → 181/181 righe migrate correttamente ✅
- [x] `migrateEpisodiESinossiAnime()` → 345 righe episodi + 181 sinossi ✅
- [x] `migrateManga()` → 67/67 righe migrate ✅
- [x] `migrateSinossiManga()` → 67/67 righe migrate ✅
- [x] `migrateCinema()` → 255/255 righe migrate ✅
- [ ] `migrateLogAttivita()`
- [ ] `migrateLogEpisodi()`

## ✅ FASE 4 — Migrazione dati completata

Tutte le tabelle migrate e verificate:
anime 181 · episodi_anime 345 · sinossi_anime 181 · manga 67 · sinossi_manga 67
· cinema 255 · log_attivita ✅ · log_episodi ✅. Tutti i conteggi corrispondono
ai fogli originali.

## ⏳ FASE 5 — Collegare Codice.gs a Supabase
*(riscriviamo le funzioni una alla volta, il frontend non cambia)*

Lavoriamo su una **copia di test** del progetto (Google Sheet "My Tracker - TEST"
+ relativo Apps Script + deployment separato), per non toccare mai il sito
usato ogni giorno finché non siamo sicuri al 100%.

File aggiunti alla copia di test:
- `SupabaseClient.gs` → funzioni di appoggio (`supabaseConfig_`, `sbHeaders_`, `sbSelect_`, `sbInsert_`, ...)
- Le funzioni originali vengono rinominate `nomeFunzione_OLD_SHEET` invece di
  essere cancellate, così restano come riferimento/paracadute.

**Checklist completa (roadmap dell'intera Fase 5):**

*Gruppo ANIME*
- [x] `getAnimeData()` ✅
- [x] `addAnime()` ✅
- [x] `updateAnime()` ✅
- [x] `deleteAnime()` ✅
- [x] `getEpisodiAnimeData()` / `getTuttiEpisodiAnime()` ✅
- [x] `updateEpisodioVisti()` / `updateEpisodioTotali()` ✅
- [x] `ricalcolaProgressoAnime()` / `_ricalcolaSincronizzaELogga()` ✅
- [x] `toggleAnimePreferito()` / `toggleAnimePriorita()` / `impostaVotoAnime()` ✅
- [x] `getSinossi()` / `impostaSinossi()` (gestiscono sia anime che manga, fatte una volta per tutte) ✅
- [x] 🗑️ Eliminate: `rinominaTitoloEpisodi_`, `rinominaTitoloSinossiAnime_`, `cancellaEpisodiPerTitolo_`

**GRUPPO ANIME COMPLETATO E TESTATO** (episodi sequenziali, vincolo "completa prima N-1",
modifica titolo con CASCADE automatico, preferiti/priorità/voto, cancellazione con CASCADE,
log_attivita intatto dopo cancellazione — tutto verificato ok).

*Gruppo MANGA*
- [x] `getMangaData()`, `addManga()`, `updateManga()`, `updateMangaVolumiLetti()`, `deleteManga()` ✅
- [x] `toggleMangaPreferito()` / `flagMangaAcquistato()` / `toggleMangaPriorita()` ✅
- [x] `getSinossi()` / `impostaSinossi()` (già fatte insieme al gruppo anime) ✅

**GRUPPO MANGA COMPLETATO E TESTATO.**

📝 Nota per dopo (non bloccante, non legata alla migrazione): cliccando molto
rapidamente i pulsanti +/- dei volumi letti, l'ordine dei numeri nel log può
apparire "sfalsato" (es. 1→2, 0→1, 2→3...) perché il frontend non disabilita
il pulsante mentre aspetta la risposta del server — capita probabilmente
anche con la versione a foglio. Il valore finale mostrato è sempre corretto.
Miglioramento facoltativo futuro: disabilitare il pulsante durante l'attesa.

*Gruppo CINEMA*
- [x] `getCinemaData()`, `addCinema()`, `toggleVisioneCinema()`, `confermaVisioneStreamingCinema()`, `modificaDataVisioneCinema()`, `eliminaCinema()` ✅

**GRUPPO CINEMA COMPLETATO E TESTATO** (creazione normale/streaming, log
selettivo, visto/non visto con data, conferma streaming, blocco cancellazione
film visti — tutto verificato ok). Eliminata `getCinemaSheet_` (obsoleta).

*Gruppo LOG*
- [x] `registraLog()` ✅
- [x] `ottieniUltimiLog()` ✅
- [x] `registraLogEpisodio_()` / `ottieniLogEpisodi()` ✅
- [x] `_leggiTabLogCompleto_()` ✅

**GRUPPO LOG COMPLETATO E TESTATO** (filtri, ordinamento, intervallo date,
tutto verificato ok). Eliminata `getLogEpisodiSheet_` (obsoleta). Le funzioni
di lettura si sono accorciate molto: filtri/ordinamento/limite ora li fa
il database con una query, non più uno scan manuale riga per riga.

*Gruppo RICERCA/STATISTICHE*
- [x] `getStatsData()` ✅ (nessuna modifica necessaria: si appoggiava già solo su funzioni già convertite)
- [x] `getIndiceRicerca()` ✅ (riscritta appoggiandosi a getAnimeData/getMangaData/getCinemaData invece di duplicare la lettura fogli)

*Varie*
- [x] `getSpreadsheetUrl()` ✅ — deciso: punta al Table Editor di Supabase (stesso bottone, stessa etichetta nel sito)

**FASE 5 COMPLETATA E TESTATA AL 100%** (ricerca globale + bottone Supabase, verificati ok). Tutti i gruppi (Anime, Manga, Cinema, Log, Ricerca/Statistiche) migrati e testati.

**Invariate, nessuna modifica necessaria:** tutte le funzioni AniList/TMDB
(`eseguireRichiestaAniList_`, `cercaCandidatiCinemaTMDB`, ecc.), le funzioni di
calcolo colore (`calcolaColoreVisioneAnime_`, `calcolaColoreLetturaManga`,
...), gli helper statistici puri (`_round1_`, `_parseGeneriString_`, ecc.).

## ✅ FASE 6 — Passaggio in produzione COMPLETATO

Backup del foglio originale creato ("My Tracker - BACKUP pre-migrazione").
Tabelle Supabase ripulite (`TRUNCATE ... RESTART IDENTITY CASCADE`) e
rimigrate con i dati aggiornati direttamente dal progetto di produzione.
`SupabaseClient.gs` portato nel progetto vero, `Migrazione.gs` di produzione
ripulito dalla `supabaseConfig_` duplicata, `Codice.gs` sostituito con la
versione pulita (senza le funzioni `_OLD_SHEET`), deployment aggiornato sullo
stesso URL di sempre. Verifica finale ok.

Aggiunta post-migrazione: bottone "sposta in streaming" nella sezione Cinema
(nuova funzione `trasformaCinemaInStreaming`, icona 📺 accanto al cestino).

## 📌 Stato attuale del progetto

Il sito è **in produzione su Supabase**, stesso URL di sempre, tutte le
funzioni migrate e testate (Anime, Manga, Cinema, Log, Ricerca/Statistiche).

**Prestazioni**: la maggior parte delle azioni è scattante. Fa eccezione
"segna episodio visto" (~3.5s invece di essere istantaneo come il manga),
per via di una catena di più chiamate a Supabase necessarie a quella logica
specifica (verifica episodio precedente + ricalcolo progresso + log). Già
ottimizzata due volte (chiamate unite con "embedding" + scritture in
parallelo con `UrlFetchApp.fetchAll`), margine di ulteriore taglio ormai
minimo restando su Apps Script. Deciso di lasciarla così per ora — non vale
lo sforzo di un cambio di infrastruttura per una sola azione.

**💡 Idea per il futuro (non urgente, valutare insieme se/quando interessa):**
La causa di fondo dei 3-4 secondi non è più il database, ma l'overhead
strutturale di Google Apps Script come "ponte" tra sito e server (il
meccanismo `google.script.run` + il costo fisso di ogni chiamata
`UrlFetchApp`). Per eliminarlo davvero servirebbe spostare il frontend fuori
da Apps Script (es. hosting gratuito su Cloudflare Pages/Vercel/GitHub Pages)
e far parlare il sito con Supabase più direttamente (via le sue funzioni
serverless o le regole di sicurezza a livello di riga). È un cambio di
impianto paragonabile per portata all'intera Fase 5, quindi solo se un giorno
vale la pena investirci.

**Altre piccole note aperte, non bloccanti:**
- Click rapidi ripetuti sui pulsanti +/- (manga) possono mostrare il log in
  ordine "sfalsato" — valore finale sempre corretto, miglioramento facoltativo:
  disabilitare il pulsante durante l'attesa risposta server.
- `Migrazione.gs` può restare nel progetto di produzione (innocuo) o essere
  rimosso per pulizia, quando vuoi.
- Il foglio Google originale resta "in pensione" come archivio storico.

---

# 🚀 PARTE 2 — Da Apps Script a sito statico (GitHub Pages + Supabase diretto)

Nuova chat, nuovo obiettivo: eliminare Apps Script come "ponte" tra sito e
database, per risolvere il ritardo strutturale (~3.5s su "segna episodio
visto") e avere un sito vero, veloce, ospitato gratis.

**Decisioni prese all'inizio di questa fase:**
- 🔐 Protezione d'accesso: **login vero con Supabase Auth** (non solo URL
  segreto) — un'unica utenza autorizzata, il resto del mondo non entra.
- 🐙 Account GitHub: **da creare da zero** (mai usato prima).

**Cosa NON cambia rispetto a Parte 1:** schema del database (8 tabelle),
grafica/CSS del sito, logica di business (viene tradotta, non reinventata).

### Roadmap di questa parte (aggiornata man mano che si avanza)

- [ ] **Fase 7** — Creare l'account GitHub e il repository per il sito
- [ ] **Fase 8** — Pubblicare `index.html` "così com'è" su GitHub Pages (sito online, ancora collegato al vecchio backend Apps Script) — per avere da subito un URL vero da usare
- [ ] **Fase 9** — Attivare Supabase Auth: creare l'utenza autorizzata e la pagina/schermata di login
- [ ] **Fase 10** — Attivare la Row Level Security sulle 8 tabelle con le policy giuste (solo l'utente autenticato legge/scrive)
- [ ] **Fase 11** — Creare il client Supabase lato browser (chiave pubblica `anon`) e sostituire, un gruppo alla volta come nella Fase 5, le chiamate `google.script.run.xxx()` con chiamate dirette a Supabase (Anime → Manga → Cinema → Log → Ricerca/Statistiche)
- [ ] **Fase 12** — Spostare la chiave segreta TMDB in una Supabase Edge Function, e adattare `cercaCandidatiCinemaTMDB` / `getDettaglioCinemaTMDB` per passare da lì
- [ ] **Fase 13** — Decidere se anche AniList merita lo stesso trattamento o può restare una chiamata diretta dal browser
- [ ] **Fase 14** — Portare in JavaScript frontend (o in funzioni Postgres dove più sensato) tutta la logica ancora "orfana": calcolo colori, validazioni, cascade manuali non coperti da RLS/foreign key, log
- [ ] **Fase 15** — Test end-to-end e spegnimento definitivo del vecchio deployment Apps Script

---

## ⏳ FASE 7 — Account GitHub e repository del sito

*(completata ✅)*

**Avanzamento:**
- [x] Account GitHub creato (registrazione tramite Google, non email/password — equivalente)
- [x] Repository creata, nome scelto: **`tracker-anime-manga`**, **pubblica**
      (repository pubblica = ok anche per sicurezza, dato che proteggeremo
      l'accesso con Supabase Auth + RLS, non con la segretezza del codice)
- [x] Caricamento `index.html` come `index.html` nella repository
- [x] Attivazione GitHub Pages

### Perché partire da qui

GitHub Pages è il servizio (gratuito) che prenderà i file del tuo sito e li
"servirà" a un indirizzo web pubblico, esattamente come fa oggi
`HtmlService` di Apps Script — ma senza il ponte lento in mezzo. Per usarlo
serve prima un account GitHub e un "repository" (la cartella online che
conterrà i file del sito).

### Passo 1 — Creare l'account GitHub

1. Vai su **https://github.com/signup** (aprilo in una nuova scheda).
2. Ti chiederà un **indirizzo email**: usa una email che controlli davvero,
   perché GitHub manda un'email di verifica con un codice.
3. Poi ti chiederà di **creare una password**: scegline una robusta, magari
   salvala nel gestore password che usi di solito.
4. Poi ti chiederà di scegliere uno **username** (il nome pubblico del tuo
   account, es. `marco-rossi123`): può essere qualsiasi cosa, non deve avere
   per forza a che fare col progetto. Attenzione: **sarà visibile
   pubblicamente** nell'URL del sito finale (es.
   `https://tuousername.github.io/nome-repository/`), quindi se preferisci
   restare anonimo scegline uno che non ti identifichi.
5. Ti farà rispondere a una domanda tipo "vuoi ricevere aggiornamenti via
   email?" — rispondi come preferisci, non è rilevante.
6. Potrebbe chiederti di risolvere un piccolo puzzle/captcha per verificare
   che non sei un robot.
7. A questo punto ti manda un'email con un **codice di verifica** a 6-8
   cifre: aprila e inserisci il codice nella pagina di GitHub.
8. Fatto: sei dentro alla tua dashboard GitHub (si chiama "Dashboard" o
   dopo il login potresti vedere una breve serie di domande facoltative
   tipo "cosa vuoi fare su GitHub" — puoi anche saltarle con "Skip
   personalization" in basso).

Quando hai fatto questo passo, dimmelo e ti spiego il prossimo (creare il
repository che conterrà `index.html`).

### Passo 2 — Creare il repository ✅ fatto

Repository creata: **`tracker-anime-manga`**, pubblica, con README.

### Passo 3 — Caricare `index.html` nella repository

Per ora carichiamo il file **così com'è**, identico a quello che hai oggi
(ancora pieno di `google.script.run`, non funzionerà ancora del tutto una
volta online) — l'obiettivo di questo passo è solo avere un URL vero e
verificare che GitHub Pages funzioni. Sistemeremo le chiamate al backend
nelle fasi successive.

1. Apri la tua repository: `https://github.com/tuousername/tracker-anime-manga`
2. Clicca il pulsante **"Add file"** (in alto a destra, sopra l'elenco file) → **"Upload files"**.
3. Trascina il tuo file `Index.html` nella zona tratteggiata (oppure clicca "choose your files" e selezionalo dal computer).
4. **Importante**: GitHub Pages cerca un file che si chiama **esattamente** `index.html` (minuscolo). Se il tuo file oggi si chiama `Index.html` (con la I maiuscola, come in Apps Script), dopo il caricamento clicca sulla matita (✏️ "rinomina") accanto al nome del file nella schermata di riepilogo, e correggilo in `index.html` tutto minuscolo, prima di confermare.
5. In basso, nel riquadro "Commit changes", puoi lasciare il messaggio proposto di default (es. "Add files via upload").
6. Clicca il pulsante verde **"Commit changes"**.

Il file ora è nella repository. Dimmi quando fatto e passiamo all'attivazione di GitHub Pages (il passo che rende il sito effettivamente visibile a un indirizzo pubblico).

### Passo 4 — Attivare GitHub Pages

1. Nella tua repository, vai su **"Settings"** (in alto, nella barra dei tab della repository — non le impostazioni del tuo account, quelle della repository).
2. Nel menu a sinistra, clicca su **"Pages"**.
3. Sotto "Build and deployment" → "Source", assicurati sia selezionato **"Deploy from a branch"**.
4. Subito sotto, in "Branch", scegli **`main`** e come cartella **`/ (root)`**, poi clicca **"Save"**.
5. Aspetta 1-2 minuti (GitHub Pages impiega un attimo a pubblicare la prima volta), poi ricarica la pagina "Settings → Pages": in alto dovresti vedere una scritta verde tipo *"Your site is live at https://tuousername.github.io/tracker-anime-manga/"*.

Quel link sarà il nuovo indirizzo del tuo sito (per ora ancora "rotto" per via delle chiamate ad Apps Script, è normale). Mandamelo quando ce l'hai, così verifichiamo insieme che si apra e passiamo alla Fase 8.

## ✅ FASE 7 — Completata

Sito online e raggiungibile: **https://djkata94.github.io/tracker-anime-manga/**
Verificato: pagina, CSS e struttura si caricano correttamente. I dati non
compaiono ancora (le chiamate `google.script.run` non funzionano fuori da
Apps Script) — atteso, si risolve nelle fasi successive.

## ✅ FASE 8 — Sito pubblicato su GitHub Pages

Di fatto già completata insieme alla Fase 7 (caricamento file + attivazione
Pages = pubblicazione). Nessun passo aggiuntivo necessario.

## ⏳ FASE 9 — Attivare Supabase Auth (login)

*(in corso)*

### Perché questo passo prima della Row Level Security

La Row Level Security (Fase 10) ha bisogno di sapere **chi** è loggato per
poter dire "solo questo utente specifico può leggere/scrivere". Quindi prima
creiamo l'utenza di login, poi scriviamo le regole che la usano.

Useremo l'autenticazione più semplice possibile per un caso a **singolo
utente** come il tuo: email + password, con un'unica utenza (la tua), niente
registrazione pubblica aperta ad altri.

### Passo 1 — Attivare il provider Email in Supabase

1. Vai sul tuo progetto Supabase (`tracker-anime-manga`), sezione
   **Authentication** (icona a forma di persona/scudo nel menu a sinistra).
2. Clicca sulla scheda **"Providers"** (o "Sign In / Providers" a seconda
   della versione dell'interfaccia).
3. Assicurati che **"Email"** sia **attivo** (di solito lo è già di
   default in un progetto nuovo — se vedi un interruttore/toggle verde
   acceso va bene così).
4. Clicca su "Email" per aprirne le impostazioni e controlla questa voce:
   **"Confirm email"** — per un'utenza unica creata da te stesso, puoi
   **disattivarla** (così non devi confermare via email ogni volta che crei
   l'utenza), oppure lasciarla attiva se preferisci il passaggio extra di
   sicurezza. Ti consiglio di **disattivarla** per semplicità, tanto l'unica
   utenza sarai tu.
5. Salva se hai cambiato qualcosa.

### Passo 2 — Creare la tua utenza di login

1. Sempre in **Authentication**, vai sulla scheda **"Users"**.
2. Clicca **"Add user"** → **"Create new user"**.
3. Inserisci una **email** (può essere una qualsiasi tua email, non deve
   corrispondere a quella dell'account Supabase) e una **password robusta**
   — salvale entrambe da qualche parte sicura, ti serviranno per accedere al
   sito ogni volta.
4. Se compare la casella **"Auto Confirm User"**, spuntala (evita il
   passaggio di conferma email per questa utenza creata a mano).
5. Clicca **"Create user"**.

Dimmi quando hai fatto questi due passi e passiamo a scrivere la pagina di
login vera e propria (l'aggiungeremo a `index.html`, senza toccare il resto
della grafica).

**Avanzamento:**
- [x] Provider Email verificato attivo in Supabase (era già acceso di default)
- [x] Utenza di login creata a mano in "Users", con "Auto Confirm User"
- [ ] Recupero URL progetto + chiave pubblica `anon` (servono per collegare il sito a Supabase)
- [ ] Scrittura schermata di login in `index.html`

### Passo 3 — Recuperare URL progetto e chiave pubblica `anon`

Per collegare il sito (che gira nel browser, senza server dietro) a
Supabase, servono due informazioni che **non sono segrete** — sono fatte
apposta per stare in chiaro nel codice del frontend, a differenza della
`service_role` usata da `SupabaseClient.gs` che invece va sempre tenuta
nascosta:

1. Nel progetto Supabase, vai su **Settings** (icona ingranaggio in basso a
   sinistra) → **API Keys** (o **"Data API"** a seconda della versione).
2. Copia il valore di **Project URL** (es. `https://jcclzcyezqbhmxptlnoo.supabase.co`).
3. Copia la chiave **`anon` / `public`** (nelle interfacce più recenti si
   chiama anche **"publishable key"**, spesso inizia con `sb_publishable_...`
   o è un lungo token che comincia con `eyJ...`). **Non** la chiave
   `service_role`/`secret` — quella resta riservata ad Apps Script.

Incollamele qui in chat (sono progettate per essere pubbliche, quindi va
benissimo scriverle in chiaro) e scrivo subito il codice della schermata di
login.

**Avanzamento:**
- [x] Recuperati URL progetto e chiave `anon`:
      `https://jcclzcyezqbhmxptlnoo.supabase.co` /
      `sb_publishable_YsZNPRv7TVA39DoOi1P5cg_VJds36b5`
- [x] Scritta la schermata di login in `index.html`

### Passo 4 — Cosa è stato aggiunto a `index.html`

- Libreria `@supabase/supabase-js` caricata da CDN.
- Un overlay `#loginOverlay` (email + password) che appare subito dopo il
  caricamento della pagina se non c'è una sessione valida.
- Tutto il resto del sito è stato avvolto in un contenitore `#appRoot`,
  nascosto finché il login non va a buon fine — **zero modifiche** alla
  grafica esistente, solo un contenitore in più attorno.
- Un pulsante **"🚪 Esci"** in fondo alla navbar per fare logout.
- Le chiavi Supabase (`SUPABASE_URL`, `SUPABASE_ANON_KEY`) sono ora scritte
  in chiaro in cima allo script — è normale e sicuro: sono la chiave
  pubblica, protetta dalle regole RLS (prossima fase), non dalla segretezza.

**⚠️ Importante — cosa NON succede ancora:** login e logout ora funzionano,
ma appena entri nel sito i dati restano vuoti, perché le viste (Anime,
Manga, Cinema, Log, Stats) chiamano ancora `google.script.run`, che fuori da
Apps Script non esiste e genera errori in console. Questo è normale e atteso
a questo punto della migrazione — lo sistemiamo nella Fase 11, gruppo per
gruppo. Il login serve a "chiudere la porta" da subito, prima ancora che il
resto della casa sia arredato.

### Passo 5 — Testare il login

1. Carica il nuovo `index.html` nella repository GitHub (stesso procedimento
   della Fase 7 — Passo 3: "Add file" → "Upload files", trascina il file,
   conferma il nome `index.html` minuscolo, "Commit changes").
2. Aspetta ~1 minuto che GitHub Pages ripubblichi.
3. Apri **https://djkata94.github.io/tracker-anime-manga/**: dovresti
   vedere la schermata di login al posto del sito.
4. Prova ad accedere con l'email/password creata nel Passo 2: dovresti
   vedere apparire il sito sotto (ancora senza dati, per il motivo spiegato
   sopra) e il pulsante "Esci" in navbar.
5. Prova anche a inserire una password sbagliata, per verificare che compaia
   il messaggio d'errore.

Fammi sapere com'è andato il test, poi passiamo alla **Fase 10 — Row Level
Security**, che è quella che collega davvero questo login alla protezione
del database.

## ✅ FASE 9 — Completata

Login e logout testati con successo (accesso corretto, rifiuto password
errata, comparsa/scomparsa del sito). Il sito è online con schermata di
login funzionante:
**https://djkata94.github.io/tracker-anime-manga/**

## ⏳ FASE 10 — Row Level Security

*(in corso)*

### Perché questo è il passo più importante

Finché le tabelle non hanno RLS attiva, la chiave pubblica `anon` incollata
in `index.html` permette a **chiunque la trovi** di leggere/scrivere
liberamente sul database via REST, login o non login — il login di per sé
non blocca nulla lato database, blocca solo l'accesso *al sito*. RLS è la
regola scritta **dentro Postgres stesso** che dice chi può fare cosa,
indipendentemente da come arriva la richiesta.

La logica che useremo, identica per tutte le 8 tabelle: *"se la richiesta
arriva da un utente che ha fatto login (ruolo `authenticated`), può fare
tutto — leggere, inserire, modificare, cancellare; se non è loggato (ruolo
`anon`), non può fare nulla."* Dato che l'unica utenza sei tu, non servono
regole più complesse (tipo "solo le proprie righe") — è già tutto tuo.

### Passo 1 — Eseguire lo script SQL

1. Nel progetto Supabase, vai su **SQL Editor** (menu a sinistra, icona
   `>_`) — lo stesso strumento usato in Fase 3 per creare le tabelle.
2. Clicca **"New query"**.
3. Incolla questo script (attiva RLS + crea la regola su tutte e 8 le
   tabelle in un colpo solo):

```sql
-- Attiva la Row Level Security su tutte le tabelle
ALTER TABLE anime           ENABLE ROW LEVEL SECURITY;
ALTER TABLE episodi_anime   ENABLE ROW LEVEL SECURITY;
ALTER TABLE sinossi_anime   ENABLE ROW LEVEL SECURITY;
ALTER TABLE manga           ENABLE ROW LEVEL SECURITY;
ALTER TABLE sinossi_manga   ENABLE ROW LEVEL SECURITY;
ALTER TABLE cinema          ENABLE ROW LEVEL SECURITY;
ALTER TABLE log_attivita    ENABLE ROW LEVEL SECURITY;
ALTER TABLE log_episodi     ENABLE ROW LEVEL SECURITY;

-- Una regola per tabella: "chi ha fatto login può fare tutto"
CREATE POLICY "utente autenticato ha accesso completo" ON anime
    FOR ALL TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "utente autenticato ha accesso completo" ON episodi_anime
    FOR ALL TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "utente autenticato ha accesso completo" ON sinossi_anime
    FOR ALL TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "utente autenticato ha accesso completo" ON manga
    FOR ALL TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "utente autenticato ha accesso completo" ON sinossi_manga
    FOR ALL TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "utente autenticato ha accesso completo" ON cinema
    FOR ALL TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "utente autenticato ha accesso completo" ON log_attivita
    FOR ALL TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "utente autenticato ha accesso completo" ON log_episodi
    FOR ALL TO authenticated USING (true) WITH CHECK (true);
```

4. Clicca **"Run"** (o Ctrl/Cmd+Enter).
5. Dovresti vedere "Success. No rows returned".

**Spiegazione delle due righe-tipo per tabella:**
- `ENABLE ROW LEVEL SECURITY`: da questo momento Postgres **nega tutto per
  default** su quella tabella, finché non trova una regola che dice
  esplicitamente "questo è permesso".
- `CREATE POLICY ... FOR ALL TO authenticated USING (true) WITH CHECK
  (true)`: la regola che riapre l'accesso, ma solo per chi ha fatto login
  (`TO authenticated`). `USING (true)` riguarda leggere/modificare/cancellare
  righe esistenti, `WITH CHECK (true)` riguarda le righe nuove che si
  inseriscono — `true` per entrambe vuol dire "nessuna condizione
  aggiuntiva, va sempre bene", dato che non ci servono regole più fini con
  un solo utente.

### Passo 2 — Verificare che funzioni

Un modo semplice per controllare che RLS blocchi davvero chi non è loggato:

1. Apri il sito, fai **logout** (bottone "Esci").
2. Apri gli **strumenti sviluppatore del browser** (F12 o clic destro →
   "Ispeziona") → scheda **"Console"**.
3. Incolla questo comando e premi Invio (sostituendo `TUA_ANON_KEY` con la
   tua chiave pubblica):

```js
fetch('https://jcclzcyezqbhmxptlnoo.supabase.co/rest/v1/anime?select=*', {
  headers: { apikey: 'sb_publishable_YsZNPRv7TVA39DoOi1P5cg_VJds36b5' }
}).then(r => r.json()).then(console.log)
```

4. Il risultato atteso è un **array vuoto `[]`** (RLS blocca, perché non sei
   autenticato) — se invece vedi i tuoi dati, vuol dire che le policy non
   sono attive e vanno controllate.

Fammi sapere l'esito di entrambi i passi (script eseguito + verifica) e
passiamo alla Fase 11: il pezzo più corposo, dove le viste del sito
iniziano finalmente a parlare direttamente con Supabase invece che con
Apps Script.

## ✅ FASE 10 — Completata

RLS attiva su tutte le 8 tabelle. Scoperta utile: le tabelle create via SQL
Editor non hanno permessi di base (`GRANT`) di default — stesso problema
già incontrato in Fase 4 con `service_role`, stavolta risolto per il ruolo
`authenticated` con:
```sql
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;
```
Verificato: utente anonimo → `401 permission denied` ✅ blocco confermato.
Utente autenticato → 181 righe anime restituite correttamente ✅ accesso
confermato.

**A questo punto il database è protetto sul serio.** Da qui in poi il
lavoro è "solo" collegare il sito ai dati veri.

## ⏳ FASE 11 — Riscrivere le chiamate del sito (Apps Script → Supabase diretto)

*(in corso — la fase più corposa di tutte)*

### Come procediamo

Stesso metodo della Fase 5 originale: **un gruppo alla volta**, si scrive,
si carica su GitHub, si testa dal vivo, si passa al gruppo successivo. Per
ogni funzione: si parte da quella già scritta e testata in `codice.gs`, se
ne traduce la logica in JavaScript lato browser (non si reinventa nulla), e
si sostituisce la chiamata `google.script.run.xxx()` corrispondente nel
punto (o nei punti) in cui compare in `index.html`.

**Roadmap dei gruppi (checklist):**
- [ ] *Gruppo ANIME* — `getAnimeData`, `addAnime`, `updateAnime`, `deleteAnime`, `getTuttiEpisodiAnime`, `updateEpisodioVisti`, `updateEpisodioTotali`, `toggleAnimePreferito`, `toggleAnimePriorita`, `impostaVotoAnime`
- [ ] *Gruppo MANGA* — `getMangaData`, `addManga`, `updateManga`, `updateMangaVolumiLetti`, `deleteManga`, `toggleMangaPreferito`, `flagMangaAcquistato`, `toggleMangaPriorita`
- [ ] *Gruppo CINEMA* — `getCinemaData`, `addCinema`, `toggleVisioneCinema`, `confermaVisioneStreamingCinema`, `trasformaCinemaInStreaming`, `modificaDataVisioneCinema`, `eliminaCinema`
- [ ] *Gruppo SINOSSI (condiviso anime/manga)* — `getSinossi`, `impostaSinossi`
- [ ] *Gruppo LOG* — `registraLog`, `ottieniUltimiLog`, `ottieniLogEpisodi`
- [ ] *Gruppo RICERCA/STATISTICHE* — `getIndiceRicerca`, `getStatsData`
- [ ] *Gruppo AniList/TMDB* — `cercaCandidatiAniList`, `getDettaglioTraduzioneAniList`, `cercaCandidatiCinemaTMDB`, `getDettaglioCinemaTMDB` (queste toccano anche Fase 12/13: la chiave TMDB, essendo segreta, non può restare nel browser)
- [ ] *Varie* — `getSpreadsheetUrl` (si risolve da sé: il bottone punterà a un link statico verso il Table Editor Supabase scritto direttamente nel codice, non serve più chiamare il server per saperlo)

Iniziamo dal **Gruppo ANIME**: il più complesso, ma anche quello con la
logica (calcolo colori, calcolo progresso) che riutilizzeremo identica
anche per Manga.

### Gruppo ANIME — lettura dati (`getAnimeData`, `getTuttiEpisodiAnime`)

**Fatto:**
- [x] Tradotta `calcolaColoreVisioneAnime_` (logica pura, nessuna modifica di comportamento)
- [x] Tradotta `getAnimeData` → `getAnimeDataSB_()` (legge `anime` + `episodi_anime` da Supabase, stesso identico formato dati di prima, incluso l'auto-link delle URL nelle note)
- [x] Tradotta `getTuttiEpisodiAnime` → `getTuttiEpisodiAnimeSB_()`
- [x] `caricaDatiAnime()` in `index.html` ora chiama queste due funzioni invece di `google.script.run`

**Nota tecnica:** la funzione `coloreVisione` viene ancora calcolata e
salvata su ogni oggetto anime (serve al widget "In Corso" della Home, che
legge `item.coloreVisione` direttamente) — il frontend nella vista Anime la
ricalcola *anche* localmente per i filtri, ma questo era già così anche
nella versione Apps Script, non è un doppione introdotto ora.

**Cosa NON è ancora collegato:** il resto della vista Anime (aggiungi,
modifica, elimina, episodi, preferiti/priorità/voto) chiama ancora
`google.script.run` — è normale, sono i prossimi passi di questo stesso
gruppo. Anche il widget "In Corso" della Home resta a `google.script.run`
per ora, perché mescola dati Anime + Manga e lo sistemiamo quando anche il
Gruppo Manga sarà pronto.

### Come testare questo pezzo

1. Carica il nuovo `index.html` su GitHub (stessa procedura di sempre).
2. Apri il sito, fai login, vai sulla tab **"📺 Anime"**.
3. Dovresti vedere la tabella popolarsi con i tuoi 181 anime, con colori,
   voti, generi, note (link cliccabili se presenti) — tutto uguale a prima.
4. Apri la Console (F12) e controlla che non ci siano errori rossi legati
   ad Anime (potresti vedere ancora errori per Manga/Cinema/Log/Stats, è
   normale, li sistemiamo nei prossimi gruppi).

Fammi sapere come va, poi continuiamo con il resto del Gruppo Anime
(aggiungi/modifica/elimina anime, gestione episodi, preferiti/priorità/voto).

**Aggiornamento — pacchetto CRUD + toggle completato e testato:**
- [x] `addAnime` → `addAnimeSB_`
- [x] `updateAnime` → `updateAnimeSB_` (incluso il ricalcolo/log episodi via `ricalcolaSincronizzaELoggaSB_`)
- [x] `deleteAnime` → `deleteAnimeSB_`
- [x] `toggleAnimePreferito` → `toggleAnimePreferitoSB_`
- [x] `impostaVotoAnime` → `impostaVotoAnimeSB_`
- [x] `toggleAnimePriorita` → `toggleAnimePrioritaSB_`
- [x] Funzioni di supporto tradotte: `registraLogSB_`, `aggiungiRigheEpisodiSB_`, `rimuoviRigheEpisodiEccedentiSB_`, `calcolaProgressoAnimeSB_`, `ricalcolaSincronizzaELoggaSB_`

Testato dal vivo: aggiunta, modifica, voto (con rifiuto su doppio voto),
preferito, priorità, eliminazione — tutto ok.

**Nota di metodo:** da qui in poi, per risparmiare token, le modifiche a
`index.html` vengono date come istruzioni "cerca questo blocco / sostituiscilo
con quello" da applicare a mano su GitHub, invece di rigenerare il file
intero ogni volta. Il file completo resta comunque disponibile su richiesta.

**Ancora da fare nel Gruppo Anime:** gestione episodi (`updateEpisodioVisti`,
`updateEpisodioTotali`) — l'overlay con i pulsanti (+)/(−) per segnare gli
episodi visti di ogni stagione/film.

## ✅ GRUPPO ANIME — Completato al 100%

Inclusa gestione episodi (`updateEpisodioVisti`/`updateEpisodioTotali`,
con correzione di un piccolo bug preesistente in `codice.gs` su
`updateEpisodioTotali`, che restituiva variabili mai definite). Testato
dal vivo: tutto ok.

## ✅ GRUPPO MANGA — Completato al 100%

`getMangaData`, `addManga`, `updateManga`, `updateMangaVolumiLetti`,
`deleteManga`, `toggleMangaPreferito`, `flagMangaAcquistato`,
`toggleMangaPriorita`. Testato dal vivo: tutto ok.

## 🔧 Fix navbar + icona pulsante Esci

Il pulsante "Esci" era il primo figlio della navbar con `margin-left:auto`,
che spingeva a destra anche tutto il resto (essendo un flex container).
Spostato come ultimo figlio → ora solo lui va a destra, il resto resta
allineato a sinistra come nell'originale. Icona cambiata in "⏻" (simbolo
on/off da telecomando).

## ✅ GRUPPO CINEMA — Completato al 100%

`getCinemaData`, `addCinema`, `toggleVisioneCinema`,
`confermaVisioneStreamingCinema`, `trasformaCinemaInStreaming`,
`modificaDataVisioneCinema`, `eliminaCinema`, incluso il widget Home
"Prossimi al Cinema" (caricamento + spunta visione).

**Bug scoperto e risolto durante il test:** il pulsante "+ Nuovo Film" non
si apriva. Causa: `getSpreadsheetUrl()` (bottone "Apri Database" della Home)
era rimasta su `google.script.run`, ormai inesistente fuori da Apps Script.
L'errore lanciato interrompeva tutto il resto del blocco `DOMContentLoaded`
in cui girava, incluso l'aggancio del pulsante "Nuovo Film". Risolto
calcolando il link al Table Editor Supabase direttamente in JS da
`SUPABASE_URL` — **la voce "Varie/getSpreadsheetUrl" della roadmap Fase 11
è quindi già chiusa**, un pezzo in meno da fare.

**Nota per i prossimi gruppi:** se un pulsante smette di rispondere dopo
una modifica, il sospetto numero uno è sempre lo stesso — un `google.script.run`
dimenticato da qualche parte nello stesso blocco di inizializzazione.

**Aggiornamento roadmap Gruppi rimanenti:**
- [ ] Sinossi (condivisa Anime/Manga): `getSinossi`, `impostaSinossi`
- [ ] Log: `registraLog` (già fatto, riusato ovunque), `ottieniUltimiLog`, `ottieniLogEpisodi`
- [ ] Ricerca/Statistiche: `getIndiceRicerca`, `getStatsData`
- [ ] AniList/TMDB (richiede anche Fase 12/13 per la chiave segreta TMDB)
- [x] ~~Varie: `getSpreadsheetUrl`~~ — già risolto sopra

## ✅ FASE 11 — Gruppi SINOSSI, LOG, RICERCA, STATISTICHE completati

`getSinossi`, `impostaSinossi`, `ottieniUltimiLog`, `ottieniLogEpisodi`,
`getIndiceRicerca`, `getStatsData` — tutti tradotti e testati. Anche il
widget Home "In Corso" (che mescolava Anime+Manga) è stato aggiornato per
usare le funzioni Supabase dirette invece del vecchio wrapper
`google.script.run`.

**Tutti i gruppi "dati puri" della Fase 11 sono chiusi.** Resta solo il
Gruppo AniList/TMDB, che è anche il collegamento verso le Fasi 12-13.

**Decisione presa:** traduzione tramite l'endpoint pubblico gratuito di
Google Translate (`translate.googleapis.com/translate_a/single`) — non
ufficiale/non documentato, ma ampiamente usato in progetti hobbistici,
nessuna chiave né account richiesti. Se un giorno smettesse di funzionare o
diventasse inaffidabile, si può sempre spostare la traduzione in una Edge
Function con un servizio a pagamento, senza toccare il resto del sito.

## ✅ FASE 11 — Gruppo ANILIST completato

`cercaCandidatiAniList` → `cercaCandidatiAniListSB_` e
`getDettaglioTraduzioneAniList` → `getDettaglioTraduzioneAniListSB_`,
entrambe chiamate **direttamente dal browser** (nessuna Edge Function
necessaria: l'API pubblica di AniList supporta CORS). Tradotta anche la
funzione di supporto `eseguireRichiestaAniList_` con gestione errori
identica all'originale (rete, HTTP, GraphQL, JSON malformato).

**Ultimo pezzo rimasto in assoluto:** il Gruppo TMDB
(`cercaCandidatiCinemaTMDB`, `getDettaglioCinemaTMDB`), bloccato in attesa
della Fase 12 (Edge Function per nascondere la chiave segreta TMDB).

## ⏳ FASE 12 — Edge Function per la chiave segreta TMDB

*(in corso)*

### Perché serve

`TMDB_API_KEY` oggi vive nelle Proprietà Script di Apps Script, quindi non
è mai stata visibile al browser. Se il codice che fa le chiamate a TMDB
passasse così com'è dentro `index.html`, la chiave sarebbe leggibile da
chiunque apra la pagina (view-source, o semplicemente la scheda Network del
browser). Una Edge Function gira invece sui server di Supabase: il browser
le manda una richiesta senza chiave, lei aggiunge la chiave (letta da un
"secret" configurato lato server, mai spedito al browser) e interroga TMDB
per conto nostro.

### Come la creiamo

Verificato che dal 2025 Supabase permette di creare, scrivere, testare e
pubblicare le Edge Function **direttamente dalla Dashboard**, senza CLI né
Docker — l'editor ha anche evidenziazione sintassi e un tester integrato.
Useremo questa strada.

**Nota di sicurezza aggiuntiva:** la funzione richiederà un utente
autenticato (JWT verificato), esattamente come le tabelle protette da RLS —
quindi anche se qualcuno scoprisse l'URL della funzione, senza aver fatto
login sul sito non potrebbe usarla.

### Passo 1 — Creare la Edge Function

1. Nel progetto Supabase, vai su **Edge Functions** (menu a sinistra, icona
   `</>`  con un fulmine, o simile).
2. Clicca **"Create a new function"** (o **"Deploy a new function"**).
3. Se ti propone dei template, scegli l'opzione **"Via Editor"** / scrivi da
   zero (non serve nessun template preconfezionato).
4. Come **nome della funzione** inserisci esattamente: `tmdb-proxy`
   (diventerà parte dell'URL della funzione).
5. Assicurati che l'opzione **"Enforce JWT Verification"** (o **"Verify
   JWT"**) sia **attiva** — è il controllo che richiede il login per usarla.
6. Nell'editor che si apre, cancella il codice di esempio e incolla questo:

```typescript
Deno.serve(async (req) => {
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  };

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const apiKey = Deno.env.get('TMDB_API_KEY');
    if (!apiKey) {
      return new Response(JSON.stringify({ error: 'API Key TMDB non configurata sul server.' }), {
        status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    const body = await req.json().catch(() => ({}));
    const action = body.action;

    if (action === 'search') {
      const query = body.query || '';
      const tmdbUrl = 'https://api.themoviedb.org/3/search/movie?api_key=' + encodeURIComponent(apiKey)
        + '&query=' + encodeURIComponent(query) + '&language=it-IT&region=IT&include_adult=false';
      const resp = await fetch(tmdbUrl);
      const json = await resp.json();
      const risultati = (json.results || []).slice(0, 8).map((m: any) => ({
        id: m.id,
        titolo: m.title || m.original_title || 'Senza titolo',
        anno: (m.release_date || '').substring(0, 4),
        immagine: m.poster_path ? ('https://image.tmdb.org/t/p/w342' + m.poster_path) : ''
      }));
      return new Response(JSON.stringify(risultati), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    if (action === 'detail') {
      const id = body.id || '';
      const tmdbUrl = 'https://api.themoviedb.org/3/movie/' + encodeURIComponent(id)
        + '?api_key=' + encodeURIComponent(apiKey) + '&language=it-IT&append_to_response=release_dates';
      const resp = await fetch(tmdbUrl);
      const media = await resp.json();
      if (!media || media.success === false) {
        return new Response(JSON.stringify({ error: 'Film non trovato su TMDB.' }), {
          status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }

      const immagine = media.poster_path ? ('https://image.tmdb.org/t/p/w500' + media.poster_path) : '';

      let dataUscitaIT = '';
      try {
        const risultatiRelease = (media.release_dates && media.release_dates.results) || [];
        const itEntry = risultatiRelease.find((r: any) => r.iso_3166_1 === 'IT');
        if (itEntry && itEntry.release_dates && itEntry.release_dates.length > 0) {
          const teatrali = itEntry.release_dates.filter((rd: any) => rd.type === 3 || rd.type === 2);
          const candidati = (teatrali.length > 0 ? teatrali : itEntry.release_dates)
            .map((rd: any) => rd.release_date).filter(Boolean).sort();
          if (candidati.length > 0) dataUscitaIT = candidati[0].substring(0, 10);
        }
      } catch (_e) { /* ignora, si usa il fallback sotto */ }

      if (!dataUscitaIT && media.release_date) dataUscitaIT = media.release_date;

      const dettaglio = {
        titolo: media.title || media.original_title || '',
        dataUscita: dataUscitaIT,
        immagine: immagine
      };
      return new Response(JSON.stringify(dettaglio), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    return new Response(JSON.stringify({ error: 'Parametro "action" mancante o non valido (usa "search" o "detail").' }), {
      status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: 'Errore interno della funzione: ' + (err && err.message ? err.message : String(err)) }), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});
```

7. Clicca **"Deploy"** (o "Save and deploy").

### Passo 2 — Configurare la chiave segreta TMDB come "secret"

1. Sempre nella sezione Edge Functions, cerca **"Manage secrets"** / **"Secrets"**
   (a volte sotto **Project Settings → Edge Functions**).
2. Aggiungi un nuovo secret: nome **`TMDB_API_KEY`**, valore = la tua chiave
   API TMDB (la stessa che oggi è nelle Proprietà Script di Apps Script —
   se non la ricordi, la trovi sul tuo account TMDB, sezione "Impostazioni
   → API").
3. Salva. I secret sono condivisi da tutte le Edge Function del progetto,
   quindi da questo momento `Deno.env.get('TMDB_API_KEY')` nella funzione
   troverà il valore.

### Passo 3 — Testare la funzione dalla Dashboard (prima di toccare il sito)

1. Nella pagina della funzione `tmdb-proxy`, cerca il tab **"Test"** /
   **"Invoke"** integrato.
2. Prova una chiamata con questo corpo JSON:
   ```json
   { "action": "search", "query": "Dune" }
   ```
3. Dovresti ricevere una risposta con un array di film (titolo, anno,
   immagine). Se ricevi un errore 401, controlla di aver eseguito il test
   da autenticato (la Dashboard di solito lo fa in automatico); se ricevi
   "API Key TMDB non configurata", ricontrolla il secret del Passo 2.

Fammi sapere l'esito di questi 3 passi, poi finiamo il Gruppo TMDB
collegando `index.html` alla funzione appena creata.

## ✅ FASE 12 — Completata

Edge Function `tmdb-proxy` creata dalla Dashboard Supabase (senza CLI né
Docker). Corretta una svista iniziale: il toggle "Verify JWT with legacy
secret" **non basta da solo** a richiedere il login (lo soddisfa anche la
sola chiave pubblica `anon`) — disattivato e sostituito con un controllo
esplicito nel codice della funzione (`supabase.auth.getUser()` sul token
ricevuto). Chiave `TMDB_API_KEY` salvata come secret del progetto.
Verificato dal vivo: utente loggato → risposta corretta con `error: null`;
utente sloggato → `401 Unauthorized`. Sicurezza confermata su tre livelli
indipendenti (RLS sul database, login sul sito, controllo esplicito nella
Edge Function).

## ✅ FASE 11 — Gruppo TMDB completato → FASE 11 CHIUSA AL 100%

`cercaCandidatiCinemaTMDB` → `cercaCandidatiCinemaTMDBSB_` e
`getDettaglioCinemaTMDB` → `getDettaglioCinemaTMDBSB_`, entrambe collegate
a `supabaseClient.functions.invoke('tmdb-proxy', ...)`. Testato dal vivo:
ricerca, selezione film, recupero data di uscita nelle sale italiane,
comparsa corretta nel widget Home "Prossimi al Cinema" (ordinamento per
data verificato con un film reale).

**Verifica finale di copertura:** ricontrollate tutte le funzioni di
`codice.gs` una per una. Tutte tradotte e collegate, tranne quattro residui
dell'epoca Google Sheets mai chiamati dal sito attuale (`getEpisodiSheet_`,
`popolaEpisodiAnimeStorico`, `coloreVisioneAnimeToHex_`,
`coloreLetturaMangaToHex`) — nessuna funzionalità persa.

**Aggiornamento roadmap generale:**
- ~~Fase 13 (decidere trattamento AniList)~~ → già risolta nella Fase 11: ricerca e traduzione AniList restano lato browser, nessuna Edge Function necessaria.
- ~~Fase 14 (portare la logica di business in JS)~~ → già svolta "in itinere", gruppo per gruppo, durante tutta la Fase 11 (calcolo colori, cascade episodi, validazioni, log): non serve un passaggio a parte.
- **Resta solo la Fase 15**, il collaudo finale.

## ⏳ FASE 15 — Collaudo finale e spegnimento del vecchio Apps Script

*(prossimo passo)*

A questo punto il sito su GitHub Pages fa tutto da solo, senza più
dipendere da Apps Script per nessuna funzione. Prima di considerare la
migrazione conclusa, conviene:

1. **Giro di test completo** su ogni vista (Anime, Manga, Cinema, Log,
   Stats, ricerca globale, AniList, TMDB) usando il sito per qualche giorno
   nell'uso reale, non solo con dati "di prova".
2. **Verificare da dispositivo mobile** (il sito era pensato anche per
   quello?) e da un browser diverso da quello usato finora.
3. Solo dopo essersi fidati del nuovo sito: **disattivare/eliminare il
   vecchio deployment di Apps Script** (Estensioni → Apps Script → Distribuisci
   → Gestisci distribuzioni → Archivia), così da non lasciare comunque
   attivo un vecchio ingresso al database con la chiave `service_role`.
4. Facoltativo: rimuovere `Codice.gs` e `SupabaseClient.gs` dal progetto
   Apps Script (o lasciarli come archivio storico, sono innocui se il
   deployment è disattivato).
5. Facoltativo: nella repository GitHub, salvare questa guida
   (`guida_migrazione.md`) come promemoria di come è fatto il sito.

Fammi sapere quando vuoi iniziare il collaudo finale, o se preferisci
prima rivedere/rifinire qualche dettaglio del sito.

---

# 🔧 PARTE 3 — Miglioramenti post-migrazione

La migrazione (Parti 1 e 2) è conclusa. Da qui in poi la guida raccoglie le
richieste di modifica fatte sul sito già migrato — utile per ricordare cosa
è stato cambiato e perché, oltre alle istruzioni per riprodurlo.

## Richiesta 1 — Ordinamento "Da Vedere in Streaming"

Cambiato da alfabetico a **data di uscita più recente in alto**, coerente
con l'idea che i titoli usciti da poco sono probabilmente quelli più "caldi"
da recuperare in streaming.

## Richiesta 2 — Trama e generi dai dati TMDB

TMDB fornisce già `overview` (trama, in italiano grazie a `language=it-IT`)
e `genres` nella stessa risposta di dettaglio che usiamo già: nessuna
chiamata TMDB aggiuntiva necessaria.

**Modifiche:**
- 2 nuove colonne sulla tabella `cinema` (`trama` testo, `generi` testo)
- Edge Function `tmdb-proxy`: la risposta di `action: "detail"` ora include
  anche `trama` e `generi`
- `index.html`: le funzioni di lettura/scrittura Cinema salvano e restituiscono
  questi due campi; la preview nel modale "+ Nuovo Film" li mostra;
  aggiunto un pulsante **ℹ️** nella lista Cinema (solo sui film che hanno
  questi dati) per rivedere trama e generi in un popup, riusando lo stesso
  stile dell'overlay sinossi di Anime/Manga

**Nota:** i film già presenti in lista da prima di questa modifica non
avranno trama/generi (colonne vuote) finché non vengono ri-aggiunti — non è
possibile recuperarli retroattivamente senza ripetere la ricerca TMDB per
ciascuno. Non è un problema per i nuovi film aggiunti da ora in poi.

**Bonus:** aggiunto anche uno script "usa e getta" da Console per fare il
backfill di trama/generi sui film già presenti in lista (non fa parte del
codice del sito, lanciato una tantum).

## Richiesta 3 — Stagioni/film collegati via grafo relazioni AniList

**Problema di partenza:** AniList non ha un concetto di "franchise": ogni
stagione, film, OAV è un `Media` indipendente. I collegamenti esistono solo
come relazioni tipizzate (`PREQUEL`, `SEQUEL`, `SIDE_STORY`, `ALTERNATIVE`,
`SUMMARY`...) tra un `Media` e l'altro — un grafo, non una lista ordinata.

**Design scelto (automatizza ma lascia sempre l'ultima parola a te):**
- Nuovo pulsante **"🔗 Cerca stagioni/film collegati"** nell'overlay AniList
  (solo lato Anime), facoltativo — nulla parte in automatico.
- `getRelazioniAniList_(id)`: legge le `relations` di un singolo titolo.
- `costruisciGrafoStagioniAniList_(nodoIniziale)`: cammina lungo la catena
  `PREQUEL`/`SEQUEL` di formato `TV` per ricostruire tutte le stagioni; per
  ciascuna stagione trovata guarda anche i suoi `SIDE_STORY`/`ALTERNATIVE`
  di formato `MOVIE` come film candidati. I `SUMMARY` (ricap) sono sempre
  scartati. Tetto di sicurezza a 20 nodi contro grafi anomali.
- Checklist di conferma: **stagioni TV pre-spuntate** (relazione affidabile),
  **film/side story NON pre-spuntati** (relazione più ambigua, verifica
  manuale prima di confermare).
- Alla conferma: scrive direttamente `stagioniTotali`/`filmTotali` nella
  scheda Anime (già aperta dietro l'overlay) e prepara una mappa
  `numero_stagione → episodi_totali` (dato reale, noto da AniList).
- **Bonus:** `aggiungiRigheEpisodiSB_` ora accetta questa mappa opzionale:
  le righe di `episodi_anime` nascono già con il totale episodi corretto
  per stagione, invece del placeholder `0` da correggere poi a mano con la
  matita ✏️. Funziona sia in creazione (`addAnimeSB_`) sia in modifica
  (`updateAnimeSB_`, quando si aumentano le stagioni totali).

**Limiti espliciti:** OAV/Special non hanno una casella dedicata nello
schema attuale (solo Stagione/Film) — al momento vengono semplicemente
ignorati nella ricerca. Su titoli di nicchia la checklist potrebbe uscire
corta o vuota se la community AniList non ha compilato bene le relazioni:
resta comunque disponibile l'inserimento manuale come fallback, come oggi.

## Richiesta 4 — Anime monostagione: importare comunque stagione ed episodi

**Problema riscontrato (segue la Richiesta 3):** su un anime che esiste in
una sola stagione (es. *INUYASHIKI LAST HERO*, *LAZARUS*, *takt op.Destiny*)
il pulsante "🔗 Cerca stagioni/film collegati" rispondeva sempre
"Nessuna stagione o film collegato trovato". L'unica strada rimasta era
"✅ Usa questi dati", che però importa solo titolo, sinossi, generi e
copertina: Stagioni Totali e numero episodi restavano da mettere a mano.

**Causa:** in `renderRelazioniAniList_()` la condizione di uscita era
`stagioni.length <= 1 && film.length === 0`. Il titolo di partenza viene
sempre inserito nel grafo, quindi su un monostagione il risultato è
esattamente 1 stagione e 0 film → la funzione usciva subito con il messaggio
di "nessun risultato", senza mai disegnare la checklist né il pulsante di
conferma. Verificato interrogando AniList: quei titoli non hanno alcuna
relazione `PREQUEL`/`SEQUEL` di formato `TV` (solo `SOURCE`/`ADAPTATION`
verso il manga), mentre *My Dress-Up Darling* ha un `SEQUEL:TV` — ecco
perché i multi-stagione funzionavano e i monostagione no. Nessun problema
di rete o di API: era solo la soglia sbagliata.

**Modifiche (solo `index.html`, nessuna modifica a database o Edge Function):**
- `renderRelazioniAniList_()`: la condizione di uscita diventa
  `stagioni.length === 0 && film.length === 0` (caso limite che in pratica
  non si verifica mai). Con una sola voce la checklist viene comunque
  disegnata, pre-spuntata, con il numero di episodi reale e il pulsante
  "✅ Applica stagioni e film spuntati" → Stagioni Totali = 1 ed
  `episodiPerStagionePendenteAnime = { 1: episodi }`.
- Aggiunta una riga informativa sopra la checklist quando il franchise è
  composto dalla sola opera scelta ("l'opera risulta a stagione unica…"),
  così resta chiaro che non è un errore di ricerca.
- `costruisciGrafoStagioniAniList_()`: il nodo iniziale non finisce più
  d'ufficio tra le stagioni TV. Se il suo `format` AniList è `MOVIE` viene
  messo tra i film, altrimenti tra le stagioni. In entrambi i casi è marcato
  `preselezionato: true`. Serviva perché ora la checklist si mostra sempre:
  senza questa distinzione un film cercato come Anime sarebbe comparso come
  "1 stagione TV".
- `rigaCheckbox()`: rispetta il flag `preselezionato` (il titolo scelto è
  sempre spuntato, anche quando finisce nel gruppo film, che di default è
  non spuntato).
- `avviaRicercaRelazioniAniList_()`: passa `formato: dettaglio.formato` nel
  nodo iniziale (il campo `format` era già letto da
  `getDettaglioTraduzioneAniListSB_`, semplicemente non veniva propagato).

**Comportamento invariato:** il pulsante "✅ Usa questi dati" continua a
importare solo titolo/sinossi/generi/copertina — la ricerca stagioni resta
un passaggio facoltativo e separato, come da design della Richiesta 3.


## Richiesta 5 — Copertina dell'opera negli overlay aperti dal widget "In Corso"

**Problema riscontrato:** le card del widget "In Corso" della Home mostrano
l'immagine dell'opera in un banner alto 88px con `object-fit: cover`, quindi
tagliata e ingrandita (sgranata). Cliccando la card si apre l'overlay di
avanzamento (stagioni/film per gli anime, volumi per i manga), dove
l'immagine non compariva affatto.

**Soluzione:** negli overlay aperti *dal widget* la copertina si vede di
fianco all'elenco, intera (`object-fit: contain`, niente ritaglio) e in
formato ridotto (colonna da 160px, altezza massima 260px): abbastanza
grande da essere leggibile, ma senza far diventare enorme l'overlay. Per
vederla a schermo intero si clicca l'immagine e si apre il lightbox già
esistente (`apriLightbox()`), lo stesso degli avatar nelle viste Anime e
Manga.

**Modifiche (solo `index.html`, nessuna modifica a database o Edge Function):**
- **CSS** (subito sotto le regole `.episodi-*`): nuove classi
  `.overlay-con-copertina` (riga flex copertina + elenco),
  `.overlay-lista` (`flex: 1; min-width: 0`), `.overlay-copertina`
  (colonna fissa da 160px) e `.overlay-copertina-img`
  (`object-fit: contain`, `max-height: 260px`, bordo e `cursor: zoom-in`
  come le altre immagini cliccabili). Media query sotto i 560px: la
  copertina va sopra l'elenco, incolonnata e a 140px.
- **Markup** dei due overlay: dentro `#modalOverlayEpisodi` e
  `#modalOverlayVolumiManga` il contenitore dell'elenco è ora avvolto in un
  `div.overlay-con-copertina` insieme al nuovo box della copertina
  (`#episodiCopertina` e `#volumiMangaCopertina`, `display:none` di
  partenza). Gli `id` dei contenitori esistenti (`episodiListContainer`,
  `volumiMangaContainer`) NON sono cambiati, quindi tutte le funzioni di
  render restano valide.
- **`renderCopertinaOverlay(idContenitore, item)` / `nascondiCopertinaOverlay(idContenitore)`**
  (nuove, vicino all'overlay volumi): disegnano o nascondono la copertina
  a partire dal campo `immagine` dell'opera. Riusano lo stesso schema di
  escape degli avatar della lista (`replace(/'/g, "\\'")`) e hanno
  `onerror` che nasconde il box se l'URL è rotto.
  `renderCopertinaOverlay` restituisce `true` solo se la copertina è stata
  davvero disegnata.
- **`apriGestioneEpisodi(titolo, mostraCopertina)`**: nuovo secondo
  parametro *facoltativo*. Passato `true` solo dal widget "In Corso";
  l'icona 📺 della vista Anime continua a chiamarla con il solo titolo e
  l'overlay resta identico a prima (copertina nascosta, `max-width` 560px).
  Con la copertina l'overlay passa a 640px.
- **`apriAvanzamentoVolumiManga(titolo)`**: mostra sempre la copertina
  (questo overlay è aperto solo dal widget). `max-width` 520px con
  copertina, 380px senza. La copertina viene disegnata una sola volta
  all'apertura e non dentro `renderVolumiOverlay()`, che viene richiamata a
  ogni +/-: ricaricare l'immagine a ogni click la farebbe lampeggiare.
- **`creaProgressCard()`**: la card anime ora chiama
  `apriGestioneEpisodi(item.titolo, true)`.

**Comportamento invariato:** il banner ritagliato dentro la card del widget
resta com'era (lì serve il ritaglio per tenere le card tutte uguali); la
vista Anime, la vista Manga e il lightbox non sono stati toccati. Se
l'opera non ha immagine, o l'URL non carica, il box sparisce e l'elenco
torna a tutta larghezza come prima.


## Richiesta 6 — Flag "opera già letta per intero" nel modale Manga + fix generi su iOS

**Problemi riscontrati (emersi con il secondo utente che sta ripopolando il
suo archivio da zero):**
1. Inserendo un manga vecchio, già finito di leggere anni fa, non c'era modo
   di dichiararlo letto in fase di creazione: l'unica strada era salvare e poi
   cliccare ➕ dalla riga della lista una volta per ogni volume.
2. Da iPhone i generi sotto al titolo (`.genre-tags-list`, 11px) uscivano più
   grandi del titolo stesso. Su Android non succedeva.

**Modifiche (solo `index.html`, nessuna modifica a database o Edge Function —
la colonna `volumi_letti` esiste già dalla migrazione).**

### Flag "📗 Opera già letta per intero"

- **Markup**: nuovo `form-group` dentro `#modalOverlayManga`, fra "Generi
  Associa" e "Note", con checkbox `inpGiaLettoManga` e spiegazione in
  `<small>`. Stesso schema del flag "📺 Da vedere in streaming" del modale
  Cinema (checkbox dentro la `<label>`, testo esplicativo sotto).
- **`btnNuovoManga.onclick`**: flag sempre spento sulle nuove opere.
- **`apriModificaManga()`**: in modifica il flag nasce spuntato se l'opera è
  già completata (`volumiLetti >= volumi`), così riflette la situazione reale.
- **`mangaForm.onsubmit`**: il flag viene valutato *prima* di mettere il
  pulsante in "Salvataggio...", perché può interrompere il salvataggio.
  - Flag spuntato ma Numero Volumi = 0 → toast di errore, non salva.
  - Flag spuntato su un'opera già completata (modifica) → nessuna conferma,
    non c'è nulla da cambiare: evita il popup a ogni salvataggio.
  - Altrimenti → `confirm()` che annuncia volumi letti = volumi totali e lo
    stato di lettura risultante. Se si annulla, non viene salvato nulla.
  - Il risultato finisce in `dati.segnaComeLetto`.
- **`addMangaSB_()`**: `volumi_letti` non è più fisso a `0`; con il flag
  l'opera nasce già completata.
- **`updateMangaSB_()`**: con il flag porta `volumi_letti` al totale e
  registra nel Log gli stessi eventi del ➕ dalla lista (`AVANZAMENTO`, più
  `COMPLETAMENTO` se l'opera diventa verde), riusando lo schema di
  `updateMangaVolumiLettiSB_()`.

**Scelte di design da ricordare:**
- **Togliere la spunta non azzera i volumi letti** (scritto anche nella
  spiegazione sotto al flag): un reset silenzioso di dati reali sarebbe
  pericoloso. Il flag è un'azione "porta a fine lettura", non un interruttore
  a due vie.
- **Il flag non tocca lo Stato Editoriale.** Su un'opera ancora "In corso" il
  quadratino resta giallo anche a volumi in pari — è la regola già esistente
  in `calcolaColoreLetturaManga_()`. Il messaggio di conferma si adatta e lo
  dice esplicitamente, invece di promettere un verde che non arriverebbe.

### Fix generi di dimensione diversa su iPhone

**Causa:** il *text autosizing* di Safari/iOS. Su una tabella più larga del
viewport Safari ingrandisce di sua iniziativa i blocchi che considera
contenuto principale, ignorando gli `11px` di `.genre-tags-list`. Chrome su
Android usa un algoritmo diverso e non lo faceva: non era un problema del
sito né dei dati.

**Modifica:** aggiunte `-webkit-text-size-adjust: 100%` e
`text-size-adjust: 100%` alla regola `html { }` in cima al CSS. Vale per
entrambe le liste (Anime e Manga) e per qualsiasi altro testo che Safari
stesse gonfiando. Sui dispositivi che avevano già visitato il sito serve un
ricaricamento forzato per superare la cache di GitHub Pages.

## Richiesta 7 — "TypeError: Load failed" in salvataggio su iPhone

**Problema riscontrato:** salvando un nuovo manga da iPhone compariva ogni
tanto "❌ Errore durante il salvataggio: TypeError: Load failed". Ricliccando
subito "Salva" il salvataggio andava a buon fine. Solo su iOS, mai su Android.

**Causa:** `TypeError: Load failed` è il messaggio con cui Safari segnala che
la richiesta non è nemmeno partita — non è un errore di Supabase (quelli
arrivano come testo: *duplicate key*, *row-level security*, ecc.), non c'entra
il multi-utente. Safari tiene aperte le connessioni verso Supabase e le chiude
senza preavviso quando la pagina resta in background, lo schermo si spegne o
il telefono passa da Wi-Fi a rete dati; il browser prova comunque a riusarle e
la prima chiamata muore sul nascere, mentre la seconda ne apre una nuova e
funziona. Da qui il "Salva → errore → Salva → ok".
Il salvataggio di un manga è particolarmente esposto perché non è una sola
chiamata ma quattro/cinque in fila (insert `manga` → insert `sinossi_manga` →
log CREAZIONE → eventuale log ACQUISTO → rilettura lista con
`getMangaDataSB_()`): basta che una qualsiasi becchi la connessione morta.

**Modifiche (solo `index.html`, nessuna modifica a database o Edge Function):**
- Nuova `fetchConRitentativi_(input, init)` subito sopra `createClient`, con
  le costanti `TENTATIVI_RETE` (3) e `ATTESE_RITENTATIVO_MS` ([400, 1200]) e
  la funzione di supporto `attendi_(ms)`.
- `createClient(...)` ora riceve `{ global: { fetch: fetchConRitentativi_ } }`:
  `supabase-js` accetta una fetch personalizzata, così la correzione sta in un
  punto solo invece che nelle decine di chiamate sparse nel file.
- Ogni ritentativo scrive un `console.warn`, utile se il problema si ripresenta.

**Regola importante del ritentativo:** si ripete **solo** quando `fetch`
fallisce con un `TypeError`, cioè quando la richiesta non è arrivata a
destinazione. Se il server ha risposto — anche con un errore — la risposta
viene restituita così com'è e non si ritenta nulla: una chiamata che potrebbe
aver già scritto sul database non va ripetuta alla cieca.

**Copertura:** valendo sul client Supabase, il ritentativo protegge tutte le
operazioni (anime, manga, cinema, log, statistiche, login e refresh sessione)
e anche la Edge Function `tmdb-proxy`, che passa da `functions.invoke`.
Restano fuori le due `fetch` dirette verso AniList e l'API di traduzione: sono
sole letture, se falliscono non si perde nulla e basta ripremere 🔎.

**Caso limite noto:** se la richiesta fosse arrivata al server e si fosse persa
solo la risposta, il ritentativo di un inserimento verrebbe respinto dal
vincolo di unicità `(titolo, user_id)` con il messaggio Postgres
`duplicate key…`. Non è un rischio introdotto ora (succedeva già ricliccando
"Salva" a mano) e il dato resta corretto: nessun doppione a database.


## Richiesta 8 — Rimozione Stats/Consigliami + nuova sezione Serie TV

### Rimozioni (solo `index.html`, backup `index_backup_pre_serietv.html` prima di toccare nulla)

- **Stats**: via bottone `nav-stats`, intero `statsView` (HTML), script CDN Chart.js,
  ramo `stats` in `switchView`, ~800 righe JS (`getStatsDataSB_`, `caricaDatiStats`,
  `renderStats*`, gauge, heatmap, palette). Conservati i 3 pezzi riusati altrove:
  `toggleStatsWidget` (widget Cinema), `COLORE_VISIONE_LABELS` (ricerca globale),
  `cssVar`; nel toggle rimosso il riferimento a `statsCharts` (ormai inesistente,
  avrebbe rotto l'apertura dei widget Cinema). CSS di card/widget lasciato (riusato
  dai widget Cinema).
- **"Consigliami cosa guardare"**: via bottone `btnRandomAnime` + intero handler
  `onclick` (autonomo, nessuna dipendenza).

### Prerequisiti fatti da utente (dashboard Supabase, fuori da `index.html`)

- Tabelle `serie_tv` / `episodi_serie_tv` / `sinossi_serie_tv` (nate già multi-utente:
  `user_id`, UNIQUE composti, FK composite con CASCADE, RLS "solo le proprie righe").
- Edge Function `tmdb-proxy` estesa con `tv_search` (primi 8 risultati) e `tv_detail`
  (titolo, trama, immagine w500, generi, stato mappato Returning→In corso,
  Ended/Canceled→Concluso, resto→In arrivo; Stagione 0 sempre esclusa).
- **SQL richiesto prima del deploy** (il vincolo bloccava i log delle serie):
  ```sql
  ALTER TABLE log_attivita DROP CONSTRAINT log_attivita_tipo_media_check;
  ALTER TABLE log_attivita ADD CONSTRAINT log_attivita_tipo_media_check
    CHECK (tipo_media IN ('ANIME','MANGA','CINEMA','SERIE_TV'));
  ```

### Decisioni prese (punti 1–12 della richiesta)

1. Flag "già vista" + picker TMDB: con TMDB segna tutto coi numeri reali; senza TMDB
   le stagioni a totale 0 restano a 0 e si correggono a mano con la matita.
2. Season 0 / Specials esclusi. 3. Mappatura stati confermata. 4. Generi in sola
   lettura da TMDB (modello Cinema), filtro sulla lista fissa `TMDB_TV_GENRES_LIST`
   (16 voci TV ufficiali). 5. Contatori: Serie Iniziate, Stagioni Viste, Episodi
   Visti, Serie Completate. 6. Niente voto né priorità, solo preferito. 7. Overlay
   episodi dedicato (non condiviso con Anime). 8. Ricerca globale estesa.
   9. Totali TMDB = "uscito finora", nessun auto-aggiornamento. 10. Nuovo pulsante
   🔄 "Aggiorna da TMDB": aggiunge solo stagioni con numero nuovo, mai
   sovrascrive/cancella (richiede `tmdb_id` salvato). 11. Serie celesti nel widget
   In Corso con avanzamento episodio per episodio. 12. Log episodi dedicato nella
   vista + azioni generiche nel log Home (testata con genere SERIE_TV).
   Extra: `log_episodi` condiviso senza colonna media (collisioni solo a parità di
   titolo, accettato); icona sezione 📡.

### Frontend (solo `index.html`, stile/nomi come gli Anime, suffissi `SerieTv`/`serietv`)

- **Vista** `serietvView` (tra Anime e Manga): contatori, linguette Lista/Log,
  filtri come Anime meno voto e stagioni esatte, tabella senza colonna Voto, azioni
  riga ⭐/ℹ️ (trama via `mostraSinossi(...,'serietv')`)/📡/🔄/✏️/🗑️.
- **Modali** `modalOverlaySerieTv` (titolo+TMDB, stato, stagioni tot/viste auto,
  generi readonly, flag già-vista con `confirm`, note, immagine, checklist stagioni
  TMDB) e `modalOverlayStagioniSerieTv` dedicato.
- **JS dati**: `getSerieTvDataSB_`, `add/update/deleteSerieTvSB_`,
  `ricalcolaSincronizzaELoggaSerieTvSB_` (log SERIE_TV: CREAZIONE/AVANZAMENTO/
  IN_PARI/COMPLETAMENTO/CAMBIO_STATO), `segnaStagioniComeVisteSerieTvSB_`,
  update stagioni con vincolo sequenziale, TMDB `tv_search`/`tv_detail`.
- **Condivisi estesi**: sinossi (`serietv`→`sinossi_serie_tv`), widget In Corso
  (card SERIE TV + overlay con copertina), log Home (badge + frasi), ricerca
  globale (gruppo Serie TV), dropdown generi in `buildGenresForms`, `switchView`.
- **CSS nuovi**: `btn-serietv`, `log-badge-serietv`, `tipo-serietv` (label/placeholder
  ricerca).

**Fix log episodi Serie TV (mostrava gli anime):** `log_episodi` condiviso senza distinzione di media. Aggiunta colonna `tipo_media` (SQL sotto), scritta da `registraLogEpisodioSB_` (nuovo parametro, default `ANIME`) e filtrata da `ottieniLogEpisodiSB_` (nuovo parametro: `ANIME` nella vista Anime, `SERIE_TV` in quella Serie TV). Le righe storiche nascono `ANIME` di default; quelle delle serie già scritte vengono riclassificate dai titoli in `serie_tv`.

**Fix post-deploy (home bianca / bottoni morti):** la rimozione del ramo `stats` in `switchView` aveva portato via anche la `}` di chiusura del blocco Cinema → `SyntaxError: Unexpected end of input`, l intero script non girava. Ripristinata la chiusura; sistemati anche `getIndiceRicercaSB_` (mancava `getSerieTvDataSB_` nel `Promise.all`, push serie annidato nel forEach cinema) e rimossa una riga spuria finita dopo `</html>`. Verifica: pagina aperta in Chrome headless, zero `Uncaught` in console.

## Richiesta 9 — Aggiornamento TMDB massivo Serie TV

Nuovo bottone "🔄 Aggiorna tutte" in testata vista (`btnAggiornaTutteSerieTv`) + overlay `modalOverlayBulkSerieTv` con checkbox per serie/stagione/episodi, selettori Tutte/Nessuna e riepilogo scansione (novità / già aggiornate / senza link TMDB / errori). `aggiornaTutteSerieTvDaTMDB_` interroga `tv_detail` solo per serie non concluse con `tmdbId` (una chiamata alla volta, avanzamento visibile); mostra solo stagioni con numero maggiore del massimo salvato. `salvaBulkSerieTvTMDB_` aggiunge le sole righe mancanti (controllo anti-duplicato per numero), aggiorna `stagioni_totali`, ricalcola colore e logga AVANZAMENTO per serie. Nuove stagioni a zero visti. Solo `index.html` (backup `index_backup_pre_bulk.html`), nessun cambio DB/Edge. Verifica: Chrome headless, zero `Uncaught`.

## Richiesta 10 — Anno stagione nelle Serie TV + inversione pulsanti testata

**Verifica preliminare:** l'anno per stagione arrivava già da TMDB (`tv_detail → stagioni[].anno`, mostrato nella checklist di caricamento) ma non veniva salvato: `episodi_serie_tv` non aveva nessuna colonna dedicata.

**Prerequisito fuori da `index.html` (eseguire PRIMA di caricare il nuovo file):**
```sql
ALTER TABLE episodi_serie_tv ADD COLUMN anno INTEGER;
```
Colonna nullable: le righe esistenti restano valide con anno vuoto. Nessuna policy RLS né Edge Function da toccare.

**Frontend (solo `index.html`, backup `index_backup_pre_anno_stagione.html`):**
- Testata `serietvView`: ordine pulsanti invertito → prima `🔄 Aggiorna tutte`, poi `+ Nuova Serie TV`.
- `aggiungiRigheStagioniSerieTvSB_` accetta `mappaAnni` opzionale e scrive `anno` sulle righe nuove (NULL se ignoto); `getTuttiEpisodiSerieTvSB_` legge `anno` in `episodiSerieTvList`.
- Nuova `anniPerStagionePendenteSerieTv` (reset in nuova/modifica/post-salvataggio, passata via `dati.anniPerStagione` in `add/updateSerieTvSB_`).
- Checklist TMDB, 🔄 di riga e bulk `Aggiorna tutte` propagano `data-anno`/mappa anni e li mostrano nelle label.
- Overlay stagioni (`renderStagioniSerieTvOverlay`): `🎞️ Stagione X (anno)`; senza anno, nessuna parentesi.

**Limite noto:** le stagioni salvate prima di questa modifica hanno anno vuoto e gli aggiornamenti TMDB datano solo le stagioni nuove, mai le esistenti (nessuna sovrascrittura, come da design Richiesta 8).

## Richiesta 11 — Backfill anni stagioni esistenti via Console

**Problema:** le stagioni salvate prima della Richiesta 10 hanno `anno` vuoto, e gli aggiornamenti TMDB datano solo le stagioni nuove. Serviva un riempimento una tantum dello storico.

**Soluzione (nessuna modifica a `index.html`):** script usa-e-getta da Console del browser (F12), appoggiato al `supabaseClient` globale già presente nel sito. Per ogni titolo con `tmdb_id` chiama `tmdb-proxy` (`tv_detail`), costruisce la mappa `numero → anno` e fa `UPDATE episodi_serie_tv SET anno` solo sulle righe con `anno IS NULL` (mai sovrascritture). Gira prima in simulazione (`SIMULA = true`), poi in scrittura (`false`). Chiamate sequenziali con 350 ms di pausa. Serie senza link TMDB e stagioni senza anno su TMDB elencate nel riepilogo e lasciate vuote. Con RLS ognuno sistema solo le proprie righe. Testato dal vivo: funzionante.

## Richiesta 12 — Icona joystick per preferiti e schermata Home

**Problema:** salvando il sito tra i preferiti o sulla schermata Home appariva l'icona di default del browser. Voluta: joystick da gaming retrò (palla rossa, base blu).

**Soluzione in due parti (`index.html`, backup `index_backup_pre_favicon.html`):**
- **Schede e preferiti (tutti i browser, zero file extra):** favicon joystick ridisegnata in SVG inline come data-URI (`<link rel="icon" type="image/svg+xml" ...>`) nella `<head>` — approssima l'immagine originale (palla rossa, stick bianco, base blu con tasti rosso/giallo). Funziona subito al deploy, senza caricare nulla oltre a `index.html`.
- **"Aggiungi a schermata Home" su iOS:** Safari ignora i data-URI e vuole un file PNG reale. Riga `<link rel="apple-touch-icon" href="apple-touch-icon.png">` già pronta nel file; il file va caricato a parte (vedi sotto).
- Bonus: `<meta name="theme-color" content="#2b2b6d">` (blu scuro della base) per la barra del browser su mobile.

**Azione manuale rimasta (una tantum, interfaccia web GitHub):** salvare l'immagine del joystick come PNG **180x180** chiamata esattamente `apple-touch-icon.png` e caricarla nella root della repo (`Add file → Upload files → Commit`), accanto a `index.html`. Finché manca, la riga è innocua (solo un 404 in console).

**Note:** le favicon sono cache aggressive — dopo il deploy serve un refresh forzato (Ctrl+F5) e, su iOS, eliminare e ricreare il collegamento Home. Su Android senza web manifest il collegamento Home potrebbe usare un'anteprima generica: se succede, il passo successivo è aggiungere un mini-manifest (lavoro futuro, non fatto ora).

## Richiesta 13 — Flag "già visto" anime + ✅/🔢 per riga + icona overlay Serie TV

*Deploy: 12/09/2026 · 18:20*

**Contesto:** le Serie TV avevano il flag "già vista" nel modale, gli Anime no; segnare 3 stagioni viste su 5 o 450 episodi su 800 richiedeva 450 click sul +.

**Solo `index.html`, backup `index_backup_pre_flagAnimeVisto.html`, nessuna modifica a database o Edge Function.**

### Flag "📺 Anime già visto per intero" nel modale (stesso ragionamento Serie TV)
- **Markup**: checkbox `inpGiaVistoAnime` in `modalOverlayAnime`, tra Generi e Note (stessa posizione/testo del flag Serie TV).
- **`btnNuovoAnime.onclick`**: flag sempre spento sulle nuove opere. **`apriModificaAnime()`**: pre-spuntato se già tutto visto (stagioni e film in pari).
- **`animeForm.onsubmit`**: valutato prima del salvataggio (con `alert` + ripristino pulsante come le altre validazioni anime). Richiede almeno 1 stagione o 1 film totale; `confirm()` riepilogativo (saltato se già completo in modifica); porta `sVis = sTot` e `fVis = fTot` così anche il calcolo colore esistente torna da solo.
- **Nuova `segnaEpisodiComeVistiAnimeSB_()`** (vicino a `aggiungi/rimuoviRigheEpisodiSB_`): marca `visti = totali` su tutte le righe Stagione+Film con totale noto; quelle a 0 restano a 0 (correzione a mano, come Serie TV). Chiamata da `addAnimeSB_` (seguita da `ricalcolaSincronizzaELoggaSB_`, che prima in creazione non girava) e da `updateAnimeSB_` (prima del ricalcolo già esistente) quando `dati.segnaComeVista` è true.

### Overlay episodi Anime: ✅ per riga e 🔢 visti manuali (vale Stagioni e Film, stesso codice)
- **✅ "tutta vista"**: visibile solo su righe sbloccate e non complete (`segnaUnitaComeVistaAnime`). Se il totale è ignoto chiede prima la matita ✏️. Delega a `updateEpisodioVistiSB_` col delta mancante: vincolo sequenziale, log VISTO e ricalcolo restano quelli esistenti.
- **🔢 "visti manuali"** (`modificaVistiEpisodi`, stile `prompt` della matita): accetta 0–totale, rifiuta oltre il totale, ignora i valori invariati, poi delega con `nuovo - attuale` (aumenti sequenziali, diminuzioni libere, clamp esistente).
- L'overlay Serie TV NON ha questi due pulsanti (scelta di scopo: lì il caricamento stagioni arriva già coi numeri TMDB).

### Icona overlay stagioni Serie TV
Pulsante riga "Gestisci Stagioni" e titolo overlay (statico + dinamico): **📡 → 📺**, stessa icona dell'overlay anime. Le 📡 di sezione restano (nav, titoli, badge, log, TMDB restano invariati).

## Richiesta 14 — Fix freccia "torna su" + refresh episodi dopo salva/elimina anime

*Deploy: 12/09/2026 · 21:05*

**Solo `index.html`, backup `index_backup_pre_fixTopRefresh.html`, nessuna modifica a database o Edge Function.**

### Freccia ↑ che non funzionava + troppo grande su mobile
- **Causa del mancato funzionamento:** il click puntava con `scrollIntoView` alla `.navbar`, ma essendo `sticky` (sempre visibile) la chiamata era un no-op e la pagina non si muoveva mai; il `window.scrollTo` di riserva non girava perché la navbar esiste sempre. Sostituito con `window.scrollTo({ top: 0, behavior: 'smooth' })` diretto (stessa delegation sul click, stesso listener di comparsa oltre 250px).
- **Mobile:** nuova media query sotto 768px (padding 9×12, font 16px, angolo a 15px) così non copre più i pulsanti di fine riga.

### Overlay stagioni vuoto dopo aver aggiunto un anime
- **Causa:** la `cb` del salvataggio anime aggiornava `animeList` e ridisegnava la lista, ma non ricaricava mai `episodiAnimeList` (le righe stagioni/film appena create): l'overlay filtrava su dati vecchi e rispondeva "nessun dato" fino al refresh manuale. Le Serie TV non avevano il problema (la loro `cb` ricaricava già gli episodi).
- **Fix:** `cb` anime e `rimuoviAnime` ora ricaricano `episodiAnimeList` via `getTuttiEpisodiAnimeSB_()` prima di `renderListAnime()`, copiando lo schema Serie TV (`rimuoviSerieTv`). Vale per aggiunta, modifica (stessa `cb`) ed eliminazione; bonus: i contatori/colori in lista (che leggono gli episodi) sono giusti subito, anche col flag "già visto".

## Richiesta 15 — ✅/🔢 per riga anche nell'overlay stagioni Serie TV

*Deploy: 12/09/2026 · 22:40*

**Contesto:** la Richiesta 13 aveva messo ✅ (tutta vista) e 🔢 (visti manuali) solo nell'overlay anime; le Serie TV avevano solo ✏️ e +/−.

**Solo `index.html`, backup `index_backup_pre_flagSerieTv.html`, nessuna modifica a database o Edge Function.** Copia speculare del codice anime, adattata ai nomi Serie TV:
- `renderStagioniSerieTvOverlay()`: 🔢 sempre visibile, ✅ solo su righe sbloccate e non complete (stessa regola anime). L'anno in etichetta resta dov'era.
- Nuove `segnaStagioneComeVistaSerieTv()` (delega a `updateStagioneVistiSerieTvSB_` col delta mancante; se totale ignoto rimanda alla matita ✏️) e `modificaVistiStagioneSerieTv()` (`prompt` 0–totale, rifiuto oltre il totale, delega con `nuovo - attuale`). Vincolo sequenziale, log SERIE_TV, ricalcolo e refresh lista/log invariati perché riusati.

## Richiesta 16 — Serie TV abbandonate (flag rosso)

*Deploy: 13/09/2026 · 09:15*

**Discussione teorica preliminare in chat** (decisioni: nome "Abbandonata", flag visione rosso, bulk le aggiorna ma le dichiara, overlay blocca solo i visti, solo Serie TV niente anime).

**Prerequisito fuori da `index.html` (eseguire PRIMA di caricare il nuovo file):**
```sql
ALTER TABLE serie_tv ADD COLUMN abbandonata BOOLEAN NOT NULL DEFAULT FALSE;
```
Default false = finché non abbandoni nulla, tutto resta identico a oggi. Nessuna policy RLS da toccare, nessuna Edge Function.

**Solo `index.html` per il resto, backup `index_backup_pre_abbandonate.html`.**

### Flag visione rosso (vince su tutto)
- Nuovo `.box-rosso` (CSS, usa `--danger`) accanto agli altri `box-*`.
- `calcolaColoreVisioneSerieTv_()` ha un 5º parametro `abbandonata`: se true restituisce `'rosso'` prima di ogni altro calcolo. Propagato in `getSerieTvDataSB_` (nuovo campo `abbandonata` sugli item), `calcolaProgressoSerieTvSB_` (select estesa) e nei due ricalcoli locali di `renderListSerieTv` (filtro + riga).
- Filtro Visione: nuovo bottone `⛔ Abbandonate` (`data-vision="rosso"`); `COLORE_VISIONE_LABELS` + `rosso: 'Abbandonata'` (vale anche in ricerca globale: "In corso · Abbandonata (1/7 stag.)").
- Widget Home "In Corso": nessun cambio codice — filtra `celeste`, quindi le rosse ne escono da sole. Contatori invariati (il progresso resta conteggiato, le completate contano solo i verdi).

### Abbandono / ripresa
- **Modale**: checkbox `inpAbbandonataSerieTv` sotto "già vista", con spiegazione; `onchange` di mutua esclusione tra le due; in modifica disabilitata sul verde (serie finita davvero). Submit: `confirm()` solo sulla transizione (non a ogni salvataggio); se abbandonata, `segnaComeVista` viene forzato a false.
- **Riga**: pulsante ⛔ dopo 🗑️ (attenuato se non attiva), con `confirm()` e divieto sul verde; tag `⛔ Abbandonata` accanto a "Stagioni: x/y".
- **Dati**: `add/updateSerieTvSB_` scrivono la colonna; nuova `toggleAbbandonataSerieTvSB_()` + `toggleAbbandonataSerieTv()` per il pulsante (solo colonna + log, mai il progresso). Eventi log `ABBANDONO`/`RIPRESA` (campo libero, nessun vincolo) con frasi nel Log di Sistema (⛔/🔄).
- **Overlay stagioni**: banner rosso + `+`/`−` disabilitati, ✅/🔢 nascosti; la matita ✏️ dei totali resta (possono uscire nuove stagioni anche se non le guarderai).

### Bulk "Aggiorna tutte"
Le abbandonate **vengono scansionate e aggiornate** come le altre (solo non concluse con `tmdbId`), ma il riepilogo ha un paragrafo rosso dedicato ("⛔ Di cui N nuove stagioni su M serie abbandonate: titoli…") e ogni titolo abbandonato in lista porta il tag `⛔ abbandonata`.

## Richiesta 17 — Patch notes nel sito (v1.0.N)

*Deploy: 13/09/2026 · 15:41*

**Scelta architetturale (contro il file separato):** tendina, overlay, bottone, CSS e JS devono stare comunque in `index.html`; un file esterno conterrebbe solo i testi, costando un secondo upload + un `fetch` che può fallire (file mancante, percorsi). Le 16 voci condensate pesano ~4 KB su 480: tutto integrato, nessun file nuovo da caricare.

**Solo `index.html`, backup `index_backup_pre_patchnotes.html`, nessuna modifica a database o Edge Function.**
- **Bottone** `📝 Patch notes` in navbar, prima dell'email (con `margin-left:auto` spostato su di lui, tolto dallo span email).
- **Tendina sinistra** (`patchDrawer` + backdrop, `z-index` 2000/2001): elenco versioni dalla più recente (pill `v1.0.N` + titolo). **Overlay dettaglio** (`modalOverlayPatchDetail`, riuso classi `.modal`, `z-index` 3000 via regola dedicata) con i punti della versione; chiusure con ×, backdrop e "Chiudi" (via `chiudiModale('PatchDetail')` generico).
- **Dati** in `PATCH_NOTES` (dopo `chiudiModale`): `{ v, titolo, punti[] }`, v1.0.1→1.0.17 distillate dalle Richieste (la guida resta il diario tecnico). **Nuove voci: aggiungere in CIMA all'array** (commento nel codice).
- **Date deploy** (dal 12/09/2026): ogni voce ha `data` ("gg/mm/aaaa · hh:mm"), mostrata sotto il titolo in tendina e nel dettaglio. Le v1.0.1→1.0.12 (precedenti al tracciamento) restano senza data. **Convenzione da ora in poi:** ogni nuovo blocco Richiesta in guida porta la riga `*Deploy: ...*` e la stessa data finisce in `PATCH_NOTES`.

## Richiesta 18 — Anime abbandonati (flag rosso)

*Deploy: 13/09/2026 · 15:50*

**Speculare alla Richiesta 16 (Serie TV), adattata al modello anime (stagioni + film).**

**Prerequisito fuori da `index.html` (eseguire PRIMA di caricare il nuovo file):**
```sql
ALTER TABLE anime ADD COLUMN abbandonata BOOLEAN NOT NULL DEFAULT FALSE;
```
Default false, nessuna RLS da toccare, nessuna Edge Function.

**Solo `index.html` per il resto, backup `index_backup_pre_abbandonoAnime.html`.**
- **Rosso**: `calcolaColoreVisioneAnime_()` con 7º parametro `abbandonata` → `'rosso'`; propagato in `getAnimeDataSB_` (nuovo campo item), `calcolaProgressoAnimeSB_` (select estesa) e nei due ricalcoli locali di `renderListAnime` (filtro + riga). `.box-rosso` e `COLORE_VISIONE_LABELS.rosso` già esistevano (R16); nuovo bottone filtro `⛔ Abbandonati`. Widget "In Corso" invariato (filtra `celeste`).
- **Modale**: checkbox `inpAbbandonataAnime` sotto "già visto", `onchange` di mutua esclusione, disabilitata sul verde (tutto visto + Concluso). Submit: `confirm()` solo sulla transizione; se abbandonato, `segnaComeVistaAnime` forzato a false.
- **Riga**: pulsante ⛔ dopo 🗑️ (attenuato se non attivo, divieto sul verde) + tag `⛔ Abbandonato` accanto a "Stagioni x/y | Film a/b". Nuove `toggleAnimeAbbandonataSB_()` + `toggleAbbandonataAnime()` (solo colonna + log, mai il progresso).
- **Dati**: `add/updateAnimeSB_` scrivono la colonna; log `ABBANDONO`/`RIPRESA` con tipo `ANIME` (le frasi generiche R16 valgono già, nessun cambio).
- **Overlay episodi**: banner rosso + `+`/`−` disabilitati, ✅/🔢 nascosti (vale Stagioni e Film, stesso `renderGruppo`); matita ✏️ totali resta.
- **Patch notes**: voce `1.0.18` in cima a `PATCH_NOTES` con stessa data.

## Richiesta 19 — ✅ e 🔢 senza scrittura nel log episodi

*Deploy: 13/09/2026 · 16:07*

**Problema:** popolando l'archivio con ✅ (stagione tutta vista) e 🔢 (visti manuali), ogni uso scriveva una riga VISTO nel log episodi, seppellendo la linguetta sotto decine di righe di popolamento. Confermato: entrambi passavano da `updateEpisodioVistiSB_` / `updateStagioneVistiSerieTvSB_`, che loggano sempre.

**Solo `index.html`, backup `index_backup_pre_nolog.html`, nessuna modifica a database o Edge Function.**
- Nuovo 5º parametro opzionale `senzaLogEpisodio` sulle due funzioni SB: salta solo la `registraLogEpisodioSB_`. Ricalcolo, vincolo sequenziale, clamp e refresh invariati.
- ✅ e 🔢 (anime + serie TV) lo passano a `true`; i `+`/`−` lo omettono e continuano a loggare come prima.
- Nota: il ricalcolo può ancora generare righe AVANZAMENTO/COMPLETAMENTO nel Log di Sistema quando cambia il conteggio stagioni — voluto (i contatori devono aggiornarsi); a non essere più scritte sono solo le righe per-episodio.
- **Patch notes**: voce `1.0.19` in cima a `PATCH_NOTES` con stessa data.


## Richiesta 20 — Ricerca rapida nel widget In Corso

Casella di ricerca nella testata del widget Home (solo anime/manga/serie TV, niente cinema): cerca tra tutte le opere in archivio e al click apre subito l overlay di avanzamento (stagioni/episodi o volumi) con copertina. Al primo episodio/volume segnato l opera entra in corso e compare nel widget.

Solo `index.html` (backup `index_backup_pre_widgetsearch.html`): input `#widgetInCorsoSearch` in testata (click con stopPropagation, la testata apre/chiude il widget), risultati in flusso a inizio body (`#widgetInCorsoSearchResults`, niente absolute: il widget ha overflow hidden), righe riusate dallo stile ricerca globale con badge ANIME/SERIE TV/MANGA, match accent-insensitive via `normalizzaTestoRicerca`, max 10 risultati, Esc/click-fuori chiude. Refresh lista nei 6 callback overlay anime/serie (`renderWidgetInCorso()` se `homeProgressList` esiste, stesso schema già usato per il manga). Verifica: Chrome headless, zero `Uncaught`.


## Richiesta 21 — Fix layout mobile (solo CSS)

Su telefono la pagina sforava a destra: mail in navbar senza wrap, banner contatori senza wrap, gruppi filtro con bottoni lunghi. Solo `index.html` (backup `index_backup_pre_mobilefix.html`), nuovo blocco `@media (max-width: 640px)` dopo quello a 768px (desktop invariato): `#loggedUserEmail` nascosta (`!important`, vince sullo style inline), `.stat-banner` in wrap con `.stat-block` a 2 colonne e divisori nascosti, `.filter-group` con scroll orizzontale interno e `.filter-btn` nowrap. Icona Esci riportata da ⏻ (tofu su Android) a 🚪. Patch notes v1.0.21.


## Richiesta 22 — Bottone voti Series Graph nelle Serie TV

Bottone 📊 nelle azioni di riga (solo serie con `tmdb_id`): apre `https://seriesgraph.com/show/<tmdb_id>` in nuova scheda (voti IMDb per episodio). Niente omonimi (link per ID) né problemi di lingua. Solo `index.html` (backup `index_backup_pre_seriesgraph.html`): riga condizionale nel render + `window.apriSeriesGraphSerieTv`; niente DB/Edge. Patch notes v1.0.22. Deployati su GitHub `index.html` e `guida_migrazione.md`.


## Richiesta 23 — Volumi manga da AniList

La ricerca AniList nel modale manga ora importa anche il Numero Volumi (`volumes` aggiunto alla query dettaglio, propagato in `applicaDatiPrincipaliAniList_`): se AniList non li conosce (null) lascia il campo e avvisa; se il campo è vuoto/zero lo riempie; se hai già scritto un numero a mano lo rispetta (toast riepilogativo). Aggiunta anche l'importazione dello stato editoriale giapponese (`status`: RELEASING→In corso, FINISHED→Concluso, NOT_YET_RELEASED→In arrivo, CANCELLED→Concluso, HIATUS→In corso), solo lato manga con anteprima nel modale e menu impostato alla conferma; lato anime resta manuale (idea futura). Solo `index.html` (backup `index_backup_pre_volumimanga.html`), niente DB/Edge. Patch notes v1.0.23. Deployati su GitHub `index.html` e `guida_migrazione.md`.


## Richiesta 24 — Tema Aurora Pill (il 23 delle anteprime)

Restyling morbido a colori invariati, da anteprima `anteprime-temi-tracker.html` n.23 (combo Aurora + Pill Soft). Solo `index.html` (backup `index_backup_pre_aurorapill.html`): `--radius` 14→22px, font base Inter→Trebuchet MS, `border-radius:999px` su bottoni nav/filtri, input/select filtri, badge e status-badge, titoli widget non maiuscoli 16px senza spacing. Patch notes v1.0.24. Deployati su GitHub `index.html` e `guida_migrazione.md`. (Nota: il numero 24 era stato usato dal drawer Prossime uscite poi rimosso; riusato libero.)


## Richiesta 28 — Rimozione recap Serie TV

Rimosso tutto il recap (R25-27: bottone riga, bottone overlay, modale, logica, patch 1.0.25/26/27): troppi bug concatenati (quota org condivisa con betting, compound fragile, cutoff modelli, churn nomi, overload) e test su produzione non accettabile. Codice pre-rimozione in `index_backup_pre_norecap.html`. Patch notes v1.0.28. L idea passa alle richieste future da ristudiare.


## Richiesta 29 — Overlay voto anime con griglia

Overlay dedicato `modalOverlayVotoAnime` con griglia 20 bottoni 0.5-10 (hover luminoso, prototipo B scelto da demo). Pill "Vota" in lista al posto di input+spunta (se votato apre modale modifica). Auto-apertura solo dal + che completa TUTTO anime Concluso mai votato (colore prima/dopo, niente ✅/🔢/matita/flag/modale). Salvataggio via `impostaVotoAnimeSB_` invariata. Solo `index.html` (backup `index_backup_pre_votooverlay.html`). Patch notes v1.0.29. Deployati su GitHub `index.html` e `guida_migrazione.md`.


## Richiesta 30 — App installabile (PWA minima)

Installazione come app (standalone, icona joystick, niente barra): `manifest.json` (start_url/scope relativi `.` per sottopercorso Pages), `sw.js` (SOLO installabilità + cache locandine TMDB max 150 e librerie jsdelivr stale-while-revalidate; MAI cache di index.html/API Supabase/TMDB), icone `icon-192/512.png` + `apple-touch-icon.png` generate dal favicon SVG via canvas headless, meta mobile-web-app + apple + theme-color, registrazione SW con catch silenzioso. Su Android prompt automatico, su iPhone Aggiungi a Home manuale. Solo file statici nuovi + 6 righe head + script registrazione; niente DB/Edge. Patch notes v1.0.30. Deployati su GitHub `index.html`, `manifest.json`, `sw.js`, icone e `guida_migrazione.md`.


## Richiesta 31 — Streaming come film veri (patch v1.0.32)

I film in streaming non sono più promemoria: segnati come visti restano archiviati (data + COMPLETAMENTO con marcatore [streaming] nel valore, frase log dedicata) invece di essere eliminati. Widget Visti sdoppiato come Da Vedere (slider sala/streaming con switch, stato, testata, pillola, altezze indipendenti via `currentFilterModalitaCinemaVisti`). Log CREAZIONE ed eliminazioni anche per streaming. Rimosse `confermaVisioneStreamingCinemaSB_/Lista` (unificate in toggle con prompt data e testi per-streaming). Solo `index.html` (backup `index_backup_pre_streaming.html`). Patch notes v1.0.32.

## Richiesta 32 — Badge patch non lette per utente (patch v1.0.32)

Pallino rosso con conteggio su Patch notes (9+ oltre 9), azzerato aprendo le note. Persistenza per utente in nuova tabella `patch_lette(user_id, versione PK, letto_il)` con RLS proprie-righe (SQL sotto, eseguire PRIMA di testare il badge: senza tabella resta nascosto senza errori). Upsert onConflict user_id+versione. Solo `index.html`, niente Edge. Patch notes v1.0.32.

```sql
CREATE TABLE IF NOT EXISTS patch_lette (
    user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
    versione TEXT NOT NULL,
    letto_il TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, versione)
);
ALTER TABLE patch_lette ENABLE ROW LEVEL SECURITY;
CREATE POLICY "solo le proprie righe" ON patch_lette
    FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
GRANT SELECT, INSERT, UPDATE ON patch_lette TO authenticated;
```

# 👥 PARTE 4 — Multi-utente

Obiettivo: condividere il sito con una seconda persona (login separato),
mantenendo i dati delle due utenze completamente separati — stessa
interfaccia, stesso codice, dati isolati per proprietario.

## ⏳ FASE 17 — Multi-utente: isolamento dati per proprietario

*(in corso — pianificazione)*

### Il piano in breve

1. **Aggiungere una colonna `user_id`** a tutte le 8 tabelle, valorizzata in
   automatico con `auth.uid()` (l'utente che sta scrivendo) — il sito non
   deve specificarla mai a mano.
2. **Aggiornare le relazioni tra tabelle** che oggi si collegano tramite
   titolo (`episodi_anime`/`sinossi_anime` → `anime`, `sinossi_manga` →
   `manga`): il titolo da solo non basta più a identificare una riga in modo
   univoco (tu e il tuo amico potreste avere entrambi "Naruto"), quindi
   diventa **titolo + proprietario insieme**. `log_attivita`/`log_episodi`
   non hanno vincoli di questo tipo (sono testo libero), gli basta il nuovo
   `user_id` per essere filtrati correttamente.
3. **Riscrivere le regole RLS**: da "chiunque sia loggato vede tutto" a
   "vedi solo le righe con il tuo `user_id`".
4. **Creare la seconda utenza** Supabase Auth per il tuo amico.
5. **Adattare le funzioni di scrittura in `index.html`** che oggi
   identificano una riga solo con il titolo, per usarne due (titolo +
   proprietario) dove serve — non tutte le funzioni, solo quelle di
   Anime/Manga che toccano le tabelle collegate.

### ⚠️ Prima di iniziare: backup

Questa fase modifica la struttura delle tabelle con dati reali dentro. Prima
di procedere:
1. Vai su **Table Editor** (o **Database → Backups** se sul piano Free è
   disponibile) e **esporta ogni tabella in CSV** (pulsante di export in
   alto a destra nel Table Editor), oppure
2. **SQL Editor → nuova query**: `SELECT * FROM anime;` (e così per le
   altre 7 tabelle), poi copia i risultati da qualche parte al sicuro.

Meglio pochi minuti spesi ora che un imprevisto senza rete di sicurezza.

Fammi sapere quando hai fatto il backup, poi partiamo dal primo passo vero:
recuperare il tuo `user_id` attuale (serve per "assegnarti" retroattivamente
tutti i dati già esistenti, prima di attivare le nuove regole).

## ✅ FASE 17 — Completata

**Schema:** aggiunta colonna `user_id` (UUID, `DEFAULT auth.uid()`, `NOT
NULL`) a tutte le 8 tabelle, dati esistenti assegnati retroattivamente al
tuo utente. Le relazioni per titolo sono diventate composite
(`titolo`/`anime_titolo`/`manga_titolo` + `user_id`):
- `anime`/`manga`: vincolo univoco `(titolo, user_id)`
- `episodi_anime`: vincolo univoco `(anime_titolo, tipo, numero, user_id)`,
  foreign key composita verso `anime (titolo, user_id)`
- `sinossi_anime`/`sinossi_manga`: chiave primaria diventata
  `(anime_titolo/manga_titolo, user_id)`, foreign key composita
- Tutte le FK con `ON UPDATE CASCADE ON DELETE CASCADE` preservato

**Intoppo incontrato e risolto:** il primo tentativo ha provato a eliminare
i vecchi vincoli univoci (`anime_titolo_key`, `manga_titolo_key`) prima
delle foreign key che ne dipendevano ancora → errore Postgres `2BP01`.
Nessun danno (era dentro una transazione, rollback automatico) — corretto
semplicemente l'ordine delle operazioni: prima le foreign key dipendenti,
poi i vincoli che sostituiscono.

**RLS riscritta:** da `USING (true)` (chiunque loggato vede tutto) a
`USING (user_id = auth.uid())` (ognuno vede solo le proprie righe), su
tutte le 8 tabelle.

**Nessuna modifica al codice del sito.** Le query in `index.html` restano
identiche a prima (`select('*')`, `.eq('titolo', ...)`): è la RLS a
filtrare in automatico, in modo trasparente, senza che il JavaScript debba
sapere nulla dell'esistenza di altri utenti.

**Testato dal vivo:** creata la seconda utenza per l'amico (stessa
procedura della Fase 9), login effettuato → sito correttamente vuoto,
pronto per i suoi dati, senza vedere nulla di quanto già inserito.

**Cosa NON ha richiesto modifiche** (già multi-utente "per natura"):
Edge Function `tmdb-proxy` (controlla solo "sei autenticato", non importa
chi), chiamate AniList e traduzione (pubbliche, senza distinzione di
utente), chiavi/URL Supabase (stesso progetto per entrambi, cambia solo
l'account di login).

---
*Ultimo aggiornamento: Fase 17 completata e testata — sito multi-utente, dati isolati per proprietario via RLS, nessuna modifica al codice frontend necessaria.*

## Richiesta 33 — Semi nel giardino per anime e manga (patch v1.0.40)

Bottone 🌱 in ogni riga anime/manga (accanto alle altre icone): apre un overlay di scrittura (titolo + nota, hint Diventerà) che crea/aggiorna la nota nel giardino digitale via `POST /api/seed` (source `tracker`, source_id stabile `anime-<slug>`/`manga-<slug>`: mai duplicati). Se il titolo ha già un seme, precarica titolo e testo dalla nota. Tags automatici: tipo + generi della scheda. Token giardino in costante `GIARDINO_SEED_TOKEN` (visibile nel bundle, basso privilegio). Solo `index.html` (backup `index_backup_pre_giardino.html`, fuori repo), niente DB/Edge. Richiede `https://djkata94.github.io` in `ALLOWED_ORIGINS` del giardino. Patch notes v1.0.40. Deployati su GitHub `index.html` e `guida_migrazione.md`.

## Richiesta 34 — Suggerimenti serie TV (patch v1.0.41)

Bottone 💡 in fondo alla riga serie TV (solo righe con `tmdb_id`, accanto al cestino): overlay con top 5 recommendations TMDB (locandina, titolo, anno, voto), esclusi i titoli già in lista (match normalizzato). PREREQUISITO Edge (deployare PRIMA di testare): aggiungere la action `tv_recommendations` in `tmdb-proxy` (stesso schema delle altre action):

```typescript
if (action === 'tv_recommendations') {
  const id = body.id || '';
  const tmdbUrl = 'https://api.themoviedb.org/3/tv/' + encodeURIComponent(id)
    + '/recommendations?api_key=' + encodeURIComponent(apiKey) + '&language=it-IT&page=1';
  const resp = await fetch(tmdbUrl);
  const json = await resp.json();
  const risultati = (json.results || []).slice(0, 10).map((m: any) => ({
    id: m.id,
    tipo: m.media_type || '',
    titolo: m.name || m.original_name || 'Senza titolo',
    anno: (m.first_air_date || '').substring(0, 4),
    voto: (typeof m.vote_average === 'number' && m.vote_average > 0) ? Math.round(m.vote_average * 10) / 10 : null,
    immagine: m.poster_path ? ('https://image.tmdb.org/t/p/w342' + m.poster_path) : ''
  }));
  return new Response(JSON.stringify(risultati), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}
```

Solo `index.html` + Edge (backup `index_backup_pre_suggserie.html`, fuori repo). Patch notes v1.0.41. Deployati su GitHub `index.html` e `guida_migrazione.md`.

## Richiesta 35 — Suggerimenti cinema (patch v1.0.42)

Bottone 💡 in fondo alla riga film (sempre attivo: niente id salvato, search-first). Overlay condiviso con le serie + trama progressiva via action `detail` esistente. PREREQUISITO Edge (deployare PRIMA di testare): aggiungere la action `movie_recommendations` in `tmdb-proxy`:

```typescript
if (action === 'movie_recommendations') {
  const id = body.id || '';
  const tmdbUrl = 'https://api.themoviedb.org/3/movie/' + encodeURIComponent(id)
    + '/recommendations?api_key=' + encodeURIComponent(apiKey) + '&language=it-IT&region=IT&page=1';
  const resp = await fetch(tmdbUrl);
  const json = await resp.json();
  const risultati = (json.results || []).slice(0, 10).map((m: any) => ({
    id: m.id,
    tipo: m.media_type || '',
    titolo: m.title || m.original_title || 'Senza titolo',
    anno: (m.release_date || '').substring(0, 4),
    voto: (typeof m.vote_average === 'number' && m.vote_average > 0) ? Math.round(m.vote_average * 10) / 10 : null,
    immagine: m.poster_path ? ('https://image.tmdb.org/t/p/w342' + m.poster_path) : ''
  }));
  return new Response(JSON.stringify(risultati), { headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}
```

Solo `index.html` + Edge (backup `index_backup_pre_suggcinema.html`, fuori repo). Patch notes v1.0.42. Deployati su GitHub `index.html` e `guida_migrazione.md`.

## Richiesta 36 — Suggerimenti anime via AniList (patch v1.0.43)

Bottone 💡 in fondo alla riga anime. Niente id salvato e niente Edge: search AniList esistente per prendere l'id del top hit, poi query `recommendations(sort: RATING_DESC)` dal browser (gratis, CORS aperto). Trama/anno/voto/generi già inclusi: scritti subito nell'overlay condiviso, generi nella meta. Filtro duplicati per titolo normalizzato. Solo `index.html` (backup `index_backup_pre_sugganime.html`, fuori repo). Patch notes v1.0.43. Deployati su GitHub `index.html` e `guida_migrazione.md`.

## Richiesta 37 — Suggerimenti manga via AniList (patch v1.0.44)

Mirror anime con type `MANGA`: bottone 💡 in fondo alla riga, overlay condiviso, filtro su entrambi i titoli (english+romaji), traduzione trame a pezzi, ＋ apre Nuovo Manga col titolo pronto. Solo `index.html` (backup `index_backup_pre_suggmanga.html`, fuori repo). Patch notes v1.0.44. Deployati su GitHub `index.html` e `guida_migrazione.md`.

## Richiesta 38 — Menu ☰ su smartphone (patch v1.0.45)

Su telefono la navbar andava a capo e occupava mezzo schermo. Sotto i 768px ora mostra solo ☰ + logo; il ☰ apre una barra laterale sinistra con le stesse voci (viste, Patch notes, mail utente, Esci). La navbar è sticky, quindi ☰ resta raggiungibile in ogni vista. Desktop invariato: i link stanno in `<div id="navLinks" class="nav-links">` con `display: contents`, quindi restano figli "di fatto" della navbar flex (verificato al pixel contro `2f9ca55` a 1366px).

- `index.html`: bottone `#btnMenuMobile` (con pallino `#menuMobileBadge`), sfondo `#navBackdrop`, wrapper `#navLinks` con intestazione `.nav-drawer-header` (logo + ✕). La navbar ha ora `id="navbar"`.
- `css/style.css`: blocco "MENU MOBILE" in fondo. Sotto i 768px tolto il `backdrop-filter` della navbar (renderebbe la navbar il riferimento dei figli `position: fixed`, la barra resterebbe chiusa dentro) e sfondo quasi opaco al suo posto. La mail utente nella barra è visibile anche sotto i 640px.
- `js/main.js`: `apriMenuMobile` / `chiudiMenuMobile` / `toggleMenuMobile`. Chiusura su click di una voce, tap fuori, Esc e ritorno sopra i 768px.
- `js/libri-patch.js`: `aggiornaBadgePatchNotes` accende anche il pallino rosso sul ☰ se ci sono patch non lette.

Backup: commit `2f9ca55` (versione in deploy prima della modifica). Patch notes v1.0.45.

**Fix cache (stesso giorno):** dopo il push il telefono mostrava il nuovo `index.html` ma col `style.css` vecchio (GitHub Pages manda `Cache-Control: max-age=600`), quindi ☰ e barra comparivano senza stile. Ora CSS e JS sono richiamati con `?v=1.0.45`: **a ogni modifica va aggiornato il numero** (link CSS in testa e 8 `<script>` in fondo a `index.html`), così il browser riscarica subito i file.

## Richiesta 39 — Bottone Apri Database + pulizia codice (patch v1.0.46)

Fatta il 23/10/2026 con un'altra IA (TODO 1/5 e 2/5 in engram), completata il 26/10/2026.

- **Apri Database** (commit `64afee4`, riapplicato in `9f492e2` dopo un merge): in `index.html` l'SVG di Google Drive è sostituito dall'emoji 🗄️ e il title è "Apri le tabelle su Supabase". Aggiornati i commenti in `index.html`, `css/style.css` e `js/cinema.js`, che parlavano ancora del Google Sheet e di `getSpreadsheetUrl()`. Il link era già quello dell'editor tabelle Supabase.
- **Pulizia** (commit `ead1a60`): tolta da `js/anime-all.js` la seconda copia identica di `statoMangaSugg_`. Commenti di `css/style.css` rovinati dallo split del 20/10 (UTF-8 letto come Windows-1252, es. `ðŸ“Š`, `piÃ¹`): il 23/10 corretti solo in parte, e tre righe erano peggiorate (caratteri persi). Il 26/10 sistemate le 12 righe rimaste: ritraduzione automatica cp1252→UTF-8 dove possibile, emoji rimesse a mano (📌, 🎬, 📜) dove erano andate perse. Toccati solo commenti, mai selettori o valori.

## Richiesta 40 — Home compatta su telefono (patch v1.0.47)

Fatta il 23/10/2026 con un'altra IA (TODO 3/5, scelta dell'owner: nascondere i bottoni). Commit `292a792`.

Sotto i 768px la `.menu-grid` della Home con i 5 bottoni catalogo è nascosta (si naviga dal menu ☰ della Richiesta 38), il titolo "Hub Centrale di Controllo" scende a 21px e la descrizione sotto è nascosta. In `index.html` h1 e p hanno le classi `home-titolo` / `home-sottotitolo` (gli style inline restano per il desktop); in `css/style.css` blocco "HOME COMPATTA MOBILE" in fondo, con `!important` per vincere sugli inline. Desktop invariato.

**Recupero 26/10/2026:** le voci patch notes v1.0.46 e v1.0.47 e queste due richieste in guida mancavano (il `?v=` era stato portato a 1.0.47 senza voci in `PATCH_NOTES`). Aggiunte ora; il commento CSS del blocco Home diceva "Richiesta 38", corretto in 40. Per far riscaricare CSS e JS cambiati il `?v=` è `1.0.47.1` (nessuna nuova patch). Dal TODO 4/5 il numero sarà calcolato in automatico.

## Richiesta 41 — Rimosso il giardino digitale (patch v1.0.48)

Fatta il 06/11/2026: l'owner ha deciso di dismettere completamente mind-garden (giardino digitale 3D su Vercel), quindi il collegamento della Richiesta 33 è stato tolto.

- `js/anime-all.js`: eliminato tutto il blocco "GIARDINO DIGITALE (mind-garden)" (costanti `GIARDINO_URL` e `GIARDINO_SEED_TOKEN`, che era scritto in chiaro in questa repo pubblica, funzioni `slugPerGiardino_`, `stadioPerGiardino_`, `testoSenzaHtml_`, `giardinoBtn_`, `elementoGiardino_`, `generiPerGiardino_`, `giardinoCheck_`, `giardinoLeggi_`, `apriGiardinoOverlay`, `aggiornaStadioGiardino_`, `giardinoAvviso_`, `chiudiGiardinoOverlay`, `giardinoSalva_` e overlay `#giardinoOverlay`) e la chiamata `giardinoBtn_` nella riga anime.
- `js/manga.js`: tolta la chiamata `giardinoBtn_` nella riga manga.
- `js/config-auth.js`: tolto `window.GIARDINO_IS_OWNER_` (usato solo dal giardino; il bottone Drive ha il suo controllo proprietario).
- `index.html`: `?v=` portato a `1.0.48`.
- La voce v1.0.40 delle patch notes e la Richiesta 33 restano come storia. Il token resta nella cronologia git, ma smette di valere quando il giardino viene spento.

## Richiesta 42 — ?v= automatico su CSS e JS (nessuna patch)

Fatta il 10/11/2026 (TODO 4/5, scelta B dell'owner del 23/10: un hash per ogni file). Prima il `?v=` di CSS e JS in `index.html` andava aggiornato a mano a ogni modifica (vedi fix cache della Richiesta 38): se ci si dimenticava, il telefono caricava il nuovo `index.html` con i vecchi CSS/JS per 10 minuti.

- `tools/bump-version.js` (Node, nessuna dipendenza): per ogni `href`/`src` di `index.html` che punta a `css/*.css` o `js/*.js` scrive `?v=` = primi 8 caratteri dello SHA-256 del contenuto di quel file. Il valore cambia solo quando cambia quel file. I fine riga sono portati a LF prima dell'hash, quindi il risultato è lo stesso su Windows e nel repository. Se un file richiamato non esiste esce con errore; se non c'è niente da cambiare non riscrive `index.html`. Gli script da CDN (supabase-js) non vengono toccati.
- `.githooks/pre-commit`: prima di ogni commit lancia `node tools/bump-version.js --staged` (hash dei file così come entrano nel commit) e aggiunge `index.html` al commit. Se lo script va in errore il commit viene bloccato. Nota: l'hook aggiunge al commit tutto `index.html`, comprese eventuali modifiche non ancora preparate.
- **Attivazione, una volta per ogni copia del repository** (sul PC dell'owner è già fatta), dalla cartella del progetto: `git config core.hooksPath .githooks`.
- **Caricamento dalla pagina web di GitHub** (lì l'hook non parte): prima di caricare, dalla cartella del progetto lanciare `node tools/bump-version.js` e caricare anche `index.html`.
- `index.html`: commento in testa aggiornato; i `?v=1.0.48` diventano hash (es. `css/style.css?v=de849dd4`).

Il `?v=` non segue più il numero delle patch notes. Nessuna voce in `PATCH_NOTES`: la modifica non si vede nel sito.

## Richiesta 43 — Libri a schede su telefono (patch v1.0.49)

Fatta il 10/11/2026: primo gruppo del TODO 5/5 (liste a schede su smartphone). L'owner ha chiesto di partire da Libri. Su telefono la tabella Libri era larga circa 1500px (regola mobile `table { min-width: 850px }` + `white-space: nowrap`) e andava scorsa di lato per vedere stato, note e bottoni.

- `index.html`: il `.table-container` della tabella Libri ha in più la classe `contiene-schede`.
- `js/libri-patch.js`, `renderListLibri`: i `<td>` hanno `data-label` ("Anno", "Stato lettura", "Note personali") e le classi `td-titolo`, `td-note`, `td-azioni`; `td-vuota` sulle note vuote. Nessun effetto su desktop.
- `css/style.css`: blocco "LISTE A SCHEDE SU TELEFONO" in fondo, solo sotto i 768px e solo dentro `.contiene-schede`. Ogni riga diventa una scheda a griglia su due colonne: titolo con stella, puntina e copertina a tutta larghezza; Anno e Stato affiancati con l'etichetta presa da `data-label`; Note a tutta larghezza (nascoste se vuote); bottoni ✏️ 🗑️ in fondo a destra e ℹ️ (trama) in fondo a sinistra, così la parte alta resta tutta per il libro (scelta dell'owner dopo aver visto la prima versione). La ℹ️ in fondo è un secondo bottone `.info-azioni` nella cella azioni, nascosto su desktop; su telefono è nascosta quella accanto al titolo (`.info-titolo`). Annulla per queste tabelle il `min-width: 850px` e il `nowrap` mobile.
- `js/libri-patch.js`: voce v1.0.49 in `PATCH_NOTES`. Il `?v=` lo aggiorna l'hook (Richiesta 42).

Provato in locale con libri finti (senza login): a 375px e 390px nessuno scorrimento orizzontale, ✏️ apre la modifica, nessun errore in console. Desktop a 1366px identico al pixel (posizioni di tutte le celle uguali con e senza le classi nuove).

Per le prossime liste basta mettere `contiene-schede` sul loro `.table-container` e `data-label` / `td-*` nei rispettivi render: il CSS è già generico.

## Richiesta 44 — ℹ️ dei Libri tra le azioni anche su PC (nessuna patch)

Fatta il 10/11/2026, ritocco della Richiesta 43 chiesto dall'owner. Su PC la ℹ️ della trama non sta più accanto al titolo ma nella colonna Azioni, prima di ✏️ e 🗑️. Su telefono non cambia nulla: resta in fondo alla scheda a sinistra.

- `js/libri-patch.js`, `renderListLibri`: tolto il bottone ℹ️ accanto al titolo; resta solo quello in `td-azioni` (`.info-azioni`), ora visibile anche su desktop.
- `css/style.css`: tolte le regole che nascondevano una delle due ℹ️ (`.info-titolo`, `.info-azioni` fuori dal media); su telefono resta `margin-right: auto` per tenerla a sinistra.
- Nessuna voce in `PATCH_NOTES`, per scelta dell'owner.

## Richiesta 45 — Manga a schede su telefono e bottoni a quadrato su PC (patch v1.0.50)

Fatta il 10/11/2026: secondo gruppo del TODO 5/5, scelto dall'owner, più un ritocco da PC chiesto insieme.

- **Da PC**: nella colonna Azioni dei Manga i bottoni non sono più in colonna ma a quadrato 2×2, come negli Anime: ℹ️ ✏️ sopra, 💡 🗑️ sotto. La ℹ️ della trama non sta più accanto al titolo ma tra le azioni, come nei Libri (Richiesta 44). In `js/manga.js` i bottoni sono dentro uno `<span class="azioni-griglia">` con lo stesso `inline-grid` degli Anime.
- **Da telefono**: la tabella Manga diventa schede, con lo stesso CSS generico dei Libri (Richiesta 43). Titolo con stella, puntina e copertina in alto; poi due righe da tre campi (scelta dell'owner, per tenere la scheda bassa): Tipologia | Volumi | Volumi letti (con ➖ ➕), Stato opera | Acquistato | Lettura; Note personali a tutta larghezza (nascoste se vuote); in fondo ℹ️ 💡 a sinistra e ✏️ 🗑️ a destra. Le tre colonne vengono dalla classe `schede-3col` sul container.
- `index.html`: `contiene-schede` sul `.table-container` dei Manga.
- `js/manga.js`, `renderListManga`: `data-label` sulle celle, classi `td-titolo`, `td-note`/`td-vuota`, `td-azioni`, `info-azioni`, `btn-modifica`, `btn-elimina` (queste due anche in `js/libri-patch.js`).
- **Regola dei bottoni sulle schede, decisa dall'owner per tutte le liste:** a sinistra prima la ℹ️ e poi gli altri bottoni (💡 ecc.), a destra sempre ✏️ e poi 🗑️. Fatta con `order` nel CSS (`.info-azioni` -1, `.btn-modifica` 10 con `margin-left: auto`, `.btn-elimina` 11), quindi su PC l'ordine resta quello del codice. Vale già anche per i Libri.
- `css/style.css`, blocco "LISTE A SCHEDE SU TELEFONO": `order` su note e azioni (restano in fondo anche se nel DOM le note vengono prima di Lettura); `.azioni-griglia { display: contents }` sulla scheda, così i bottoni tornano in fila; il primo bottone di un campo (➖, ❌ No) allineato all'etichetta; `padding-bottom: 56px` sotto l'ultima scheda, perché il bottone ↑ (`#backToTop`) copriva il 🗑️ dell'ultima scheda (valeva anche per i Libri).
- `js/libri-patch.js`: voce v1.0.50 in `PATCH_NOTES`.

Provato in locale con manga finti: a 375px e 390px nessuno scorrimento orizzontale, ℹ️, ➕ e ✏️ chiamano le funzioni giuste, nessun errore in console; da PC i 4 bottoni sono su due righe.

## Richiesta 46 — Serie TV a schede su telefono e bottoni a griglia su PC (patch v1.0.51)

Fatta il 10/11/2026: terzo gruppo del TODO 5/5. Raggruppamento dei campi scelto dall'owner prima di implementare.

- **Da PC**: ℹ️ (trama) e 📺 (gestione stagioni) non stanno più accanto al titolo ma tra le azioni. I bottoni sono a griglia su due righe da quattro, come Anime e Manga: ℹ️ 📺 📊 💡 sopra, 🔄 ⛔ ✏️ 🗑️ sotto (📊 e 💡 ci sono solo se la serie ha l'id TMDB: senza, la griglia si accorcia). Wrapper `<span class="azioni-griglia">` con `inline-grid` a 4 colonne.
- **Da telefono**: la tabella Serie TV diventa schede compatte (`contiene-schede schede-3col`). Titolo con stella e copertina in alto, generi ed eventuale ⛔ Abbandonata sotto; una riga Stagioni | Stato prod. | Visione; Note personali solo se ci sono; in fondo ℹ️ 📺 📊 💡 🔄 ⛔ a sinistra e ✏️ 🗑️ a destra (regola dei bottoni della Richiesta 45).
- `js/serie-tv.js`, `renderListSerieTv`: nuova cella `<td class="solo-schede" data-label="Stagioni">` (esiste solo per la scheda: su PC è nascosta, quindi le colonne della tabella non cambiano); la scritta "Stagioni: x/y" sotto il titolo è in `<span class="stagioni-titolo">`, nascosta sulla scheda; `data-label` sulle altre celle; classi `td-titolo`, `td-note`/`td-vuota`, `td-azioni`, `info-azioni`, `btn-modifica`, `btn-elimina`.
- `css/style.css`: `.contiene-schede .solo-schede` nascosta fuori dal telefono e visibile sulla scheda; `.stagioni-titolo` nascosta sulla scheda; bottoni delle schede con margine laterale ridotto (`margin: 0 2px`) così anche 8 bottoni stanno su una riga a 375px. Vale anche per Libri e Manga (bottoni un po' più vicini).
- `js/libri-patch.js`: voce v1.0.51 in `PATCH_NOTES`.

Provato in locale con serie finte: a 375px nessuno scorrimento orizzontale, tutti gli 8 bottoni chiamano la funzione giusta, nessun errore in console; da PC 5 colonne visibili come prima e bottoni su due righe.

## Richiesta 47 — Film a schede su telefono (patch v1.0.52)

Fatta il 10/11/2026: quarto gruppo del TODO 5/5. Scheda e scorrimento scelti dall'owner prima di implementare. Da PC non cambia nulla.

La vista Cinema è diversa dalle altre: 4 tabelle (`.cinema-table`) dentro due widget, "Da Vedere" e "Visti", ognuno con lo switch Sala/Streaming che fa scorrere due pannelli (slider) e un'area con scorrimento interno (`.cinema-scroll-area`) alta 5 righe (15 in "Visti"), calcolata in `applicaScrollCinema_()`.

- **Scheda**: locandina, eventuale badge S (streaming), titolo e generi in alto; una riga Data uscita (o Data visione nei "Visti") | Visione (bottone ☐ Da vedere / ✅ Visto); in fondo ℹ️ 📺 💡 a sinistra e 🗑️ a destra (regola dei bottoni della Richiesta 45; i film non hanno ✏️).
- **Scorrimento nei widget da telefono**: 3 schede in "Da Vedere" e 5 in "Visti", poi si scorre dentro il widget (da PC restano 5 e 15). `applicaScrollCinema_()` sotto i 768px usa `CINEMA_MAX_SCHEDE_VISIBILI` / `CINEMA_MAX_SCHEDE_VISTI` e misura l'altezza dalla posizione della prima scheda nascosta (tra le schede c'è un margine che `offsetHeight` non conta). Se la misura è nulla (vista non a schermo) non mette limiti. Il ricalcolo al resize c'era già.
- `index.html`: `contiene-schede` sulle 4 `.cinema-scroll-area`.
- `js/cinema.js`, `costruisciRigaCinema_`: `td-titolo`, `data-label` ("Data uscita", "Data visione", "Visione"), `td-azioni`, `info-azioni` sulla ℹ️, `btn-elimina` sul 🗑️.
- `css/style.css`, blocco "LISTE A SCHEDE SU TELEFONO":
  - `.contiene-schede table` diventa `display: block` e `colgroup` sparisce: le tabelle Cinema hanno larghezze fisse delle colonne (120/132/142px) che schiacciavano le schede nella prima colonna. Libri, Manga e Serie TV non cambiano (la loro tabella ha `display` impostato dal JS).
  - 🗑️ va a destra anche quando non c'è ✏️ (`.btn-elimina` con `margin-left: auto`, annullato da `.btn-modifica ~ .btn-elimina` nelle liste che hanno entrambi).
  - Le aree dei widget restano scorrevoli in verticale (`overflow-y: auto`, la regola generica le avrebbe rese `visible`), senza lo spazio per il bottone ↑ (spostato in fondo a `#cinemaContent`) e con 6px a destra per non toccare la barra di scorrimento.
- `js/libri-patch.js`: voce v1.0.52 in `PATCH_NOTES`.

Provato in locale con film finti: a 375px nessuno scorrimento orizzontale; "Da Vedere" alto esattamente 3 schede e "Visti" 5; lo switch Sala/Streaming fa scorrere il pannello e adatta l'altezza; il widget "Visti", chiuso all'avvio, si apre con l'altezza giusta; tutti i bottoni (anche data visione e Visto/Da vedere) chiamano la funzione giusta; nessun errore in console. Da PC: 5 e 15 righe, colonne alle stesse larghezze.

## Richiesta 48 — Anime a schede su telefono e bottoni a griglia su PC (patch v1.0.53)

Fatta il 10/11/2026: quinto gruppo del TODO 5/5. Raggruppamento dei campi e bottoni da PC scelti dall'owner prima di implementare (come Serie TV, Richiesta 46).

- **Da PC**: ℹ️ (trama) e 📺 (gestione episodi) non stanno più accanto al titolo ma tra le azioni. I bottoni passano dal quadrato 2×2 a una griglia 3×2: ℹ️ 📺 💡 sopra, ⛔ ✏️ 🗑️ sotto (`<span class="azioni-griglia">`, `inline-grid` a 3 colonne). Il resto della tabella non cambia.
- **Da telefono**: la tabella Anime diventa schede compatte (`contiene-schede schede-3col`). Titolo con stella, puntina e copertina in alto, generi ed eventuale ⛔ Abbandonato sotto; riga 1 Stagioni | Film | Visione, riga 2 Stato prod. | Voto (il bottone "Vota" o il voto, cliccabili come prima); Note personali solo se ci sono; in fondo ℹ️ 📺 💡 ⛔ a sinistra e ✏️ 🗑️ a destra.
- `js/anime-all.js`, `renderListAnime`: due celle `solo-schede` (Stagioni e Film, nascoste su PC: le colonne della tabella non cambiano); "Stagioni … | Film …" sotto il titolo in `<span class="stagioni-titolo">`, nascosto sulla scheda; `data-label` sulle altre celle; classi `td-titolo`, `td-note`/`td-vuota`, `td-azioni`, `info-azioni`, `btn-modifica`, `btn-elimina`, e `ordine-1/2/3` su Visione, Stato e Voto.
- `css/style.css`, blocco "LISTE A SCHEDE SU TELEFONO": classi generiche `.ordine-1`, `.ordine-2`, `.ordine-3` (`order` 1-3) per mettere i campi della scheda in un ordine diverso da quello delle colonne. Qui servono per avere Visione nella prima riga accanto a Stagioni e Film.
- `js/libri-patch.js`: voce v1.0.53 in `PATCH_NOTES`.

Provato in locale con anime finti: a 375px nessuno scorrimento orizzontale, schede alte 240-270px; tutti i bottoni, "Vota" e il voto chiamano la funzione giusta; nessun errore in console. Da PC 6 colonne come prima e bottoni su due righe da tre.

## Richiesta 49 — Registri episodi e stagioni a schede su telefono (patch v1.0.54)

Fatta il 10/11/2026: ultimo gruppo del TODO 5/5. Scheda compatta scelta dall'owner prima di implementare. Da PC non cambia nulla.

- **Da telefono**: nel registro episodi degli Anime (linguetta Log Episodi) e in quello delle stagioni delle Serie TV ogni voce è una scheda compatta, senza etichette: riga 1 il titolo e a destra data e ora; riga 2 i badge Stagione/Film, Episodio e Azione uno dopo l'altro. L'azione lunga ("✅ Visto — 🏆 Anime Completato", "Serie completata", "Film completato") va a capo da sola. Una voce semplice è alta circa 65px, quindi in una schermata se ne vedono una decina.
- `index.html`: `contiene-schede schede-log` sui `.table-container` di `#episodiLogTable` e `#stagioniLogTable`.
- `js/anime-all.js` (`renderLogEpisodi`) e `js/serie-tv.js` (`renderLogStagioniSerieTv`): classi `td-log-data` e `td-log-titolo` sulle prime due celle.
- `css/style.css`, blocco "LISTE A SCHEDE SU TELEFONO": variante `schede-log`, con la riga a `flex` invece che a griglia. Il titolo ha `flex-basis: calc(100% - 140px)`, così sulla prima riga c'è posto solo per la data e i badge vanno sempre sotto. La data resta in alto anche quando il titolo va a capo.
- `js/libri-patch.js`: voce v1.0.54 in `PATCH_NOTES`.

Con questa richiesta il TODO 5/5 è completo: Libri, Manga, Serie TV, Film, Anime e i due registri sono a schede su telefono.

Provato in locale con voci finte: a 375px nessuno scorrimento orizzontale, voci semplici su due righe, azioni di completamento su tre; nessun errore in console. Da PC il registro anime è identico al pixel (posizioni di tutte le celle uguali con e senza le classi nuove).

## Richiesta 50 — Controlli di sicurezza e manutenzione (nessuna patch)

Fatta il 10/11/2026: tre migliorie "invisibili" scelte dall'owner tra quelle proposte dopo le liste a schede. Nessuna voce in `PATCH_NOTES`: nel sito non cambia niente.

- **Hook pre-commit, controllo errori JS** (`.githooks/pre-commit`): prima di ricalcolare i `?v=`, ogni file `.js` preparato per il commit viene controllato con `node --check` (si controlla il contenuto che entra nel commit, non quello della cartella). Se c'è un errore di sintassi il commit viene bloccato e viene mostrato file, riga e punto dell'errore. Perché: un solo errore blocca l'intero file nel browser e i suoi bottoni smettono di funzionare (è il "sospetto n.1" delle convenzioni); il 10/11 un apostrofo non escapato nelle patch notes era arrivato fino al controllo manuale. Provato su copie del repository: errore bloccato, commit corretto con un errore solo nella cartella accettato, commit senza JS accettato.
- **`.gitattributes`** (nuovo): `.githooks/* text eol=lf`, così gli hook restano con fine riga LF anche su Windows (con `core.autocrlf=true` diventerebbero CRLF e uno script sh più complesso potrebbe non partire).
- **Versione di supabase-js fissata** (`index.html`): da `@supabase/supabase-js@2` (prendeva da solo ogni nuova 2.x) a `@2.119.0`, la versione che jsDelivr serviva già il 10/11 (uscita il 04/11/2026), quindi il comportamento non cambia. Per aggiornarla: cambiare il numero e provare login e liste.
- **Controllo sicurezza del database** (advisor Supabase, sola lettura, nessuna modifica):
  - 14 tabelle, tutte con RLS attiva.
  - `public.rls_auto_enable()`: funzione `SECURITY DEFINER` eseguibile da `anon` e `authenticated` via `/rest/v1/rpc`. È la funzione dell'event trigger `ensure_rls` che attiva da sola la RLS sulle nuove tabelle; restituisce `event_trigger`, quindi chiamata da fuori fallisce: rischio pratico quasi nullo. Pulizia possibile: `revoke execute on function public.rls_auto_enable() from public, anon, authenticated;` (l'event trigger continua a funzionare). Non applicata: in attesa dell'ok dell'owner.
  - "Leaked password protection" disattivata: controllo delle password rubate (HaveIBeenPwned). Da verificare se è disponibile nel piano Free.
  - Prestazioni: 14 policy RLS con `auth.uid()` rivalutato per ogni riga e 15 chiavi esterne senza indice. Con le quantità attuali (al massimo ~670 righe per tabella) l'effetto non si nota: non urgente.

## Richiesta 51 — Permesso tolto alla funzione rls_auto_enable (solo database, nessuna patch)

Fatta il 10/11/2026 con l'ok dell'owner, dopo il controllo di sicurezza della Richiesta 50. Nel sito non cambia niente.

- Migrazione `revoke_execute_rls_auto_enable` sul database Supabase: `REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;`. La funzione è quella dell'event trigger `ensure_rls`, che attiva da sola la RLS sulle nuove tabelle in `public`; adesso non è più chiamabile da fuori via `/rest/v1/rpc`.
- Prima di applicarla l'ho provata in un blocco annullato: dopo il revoke `anon` e `authenticated` non possono più eseguirla e una tabella di prova creata in `public` riceve comunque la RLS. Dopo l'applicazione: permessi verificati e advisor di sicurezza rilanciato, i due avvisi sulla funzione sono spariti.
- Avviso rimasto: "Leaked password protection" (rifiuto delle password già finite in elenchi rubati, HaveIBeenPwned). Secondo la documentazione Supabase è disponibile solo dal piano Pro in su: con il piano Free non si può attivare, nessuna azione.
- Per tornare indietro (se mai servisse): `GRANT EXECUTE ON FUNCTION public.rls_auto_enable() TO PUBLIC;`.

## Richiesta 52 — Bottone "Esporta i miei dati" (patch v1.0.55)

Fatta l'11/11/2026, chiesta dall'owner (era la proposta 4 dopo le liste a schede). Con Supabase Free non ci sono backup scaricabili: il bottone scarica un file da tenere sul PC.

- **Cosa fa**: scarica `nerdtracker-backup-AAAA-MM-GG-HHMM.json` con tutte le righe dell'utente collegato nelle 14 tabelle (anime, episodi_anime, sinossi_anime, serie_tv, episodi_serie_tv, sinossi_serie_tv, manga, sinossi_manga, libri, sinossi_libri, cinema, log_episodi, log_attivita, patch_lette). Il file contiene anche data di esportazione, id ed email dell'utente e il numero di righe per tabella. Formato JSON scelto dall'owner (completo, adatto a un futuro ripristino).
- **Solo i dati di chi lo preme**: ogni richiesta filtra per `user_id` dell'utente collegato, e la RLS "solo le proprie righe" fa comunque lo stesso lato database. Le tabelle sono lette a pagine di 1000 righe (limite di Supabase), in ordine di chiave primaria, così nessuna riga si perde quando una tabella supera le 1000.
- **Dove sta**: da PC in Home, nella colonna in alto a destra: per l'owner sotto "Apri Database", per l'altro utente al posto di "Apri Database" (che lui non vede). Da telefono il bottone della Home è nascosto e c'è la voce "💾 Esporta i miei dati" nella barra laterale ☰, sotto Cinema.
- `js/main.js`: sezione "ESPORTA I MIEI DATI" in fondo (`esportaDatiUtente`, `leggiTabellaPerEsportazione_`); durante l'esportazione i bottoni sono disattivati e scrivono "Esportazione…"; messaggio finale con il numero di dati esportati, o con la tabella che ha dato errore (in quel caso non scarica niente).
- `index.html`: `<div class="home-azioni-utente">` attorno a `#driveShortcutBtn` e al nuovo `#btnEsportaHome`; voce `#btnEsportaMenu` (classe `solo-menu-mobile`) nella barra laterale.
- `css/style.css`: blocco "ESPORTA I MIEI DATI" in fondo.
- `js/libri-patch.js`: voce v1.0.55 in `PATCH_NOTES`.

Provato in locale: posizioni da PC per owner e altro utente, voce nel menu da telefono (che si chiude al tocco). La funzione è stata provata con un database simulato: 2500 righe lette in 3 pagine, tutte le richieste filtrate per utente, file JSON con 14 tabelle; in caso di errore niente file e messaggio chiaro; senza login chiede di accedere. Nessun errore in console. L'esportazione con i dati veri va provata dall'owner dopo la pubblicazione.

## Richiesta 53 — Nuovo stile vetro con barra verticale (patch v1.1.0)

Iniziata l'11/11/2026. L'owner vuole tutto il sito in stile "vetro" (pannelli semitrasparenti sfocati) con layout da app: barra di icone verticale a sinistra che cambia la sezione, Home a riquadri (bento), mantenendo tutte le funzioni e i widget di oggi. Anteprima approvata: https://claude.ai/artifact/PvLNoXZjkQbbtxcmRHfUZm (dati di esempio). Si lavora sul ramo git `redesign-vetro`: il sito online resta invariato finché il nuovo stile non è completo su PC e telefono, poi si pubblica tutto insieme (merge su `main`) con una sola voce nelle patch notes.

### Passo 1 — Struttura e navigazione (11/11/2026)
- `index.html`: la navbar orizzontale diventa `<nav id="navbar">` con tre parti: `#navLinks` (le 6 sezioni), `#navStrumenti` (Patch notes, Apri Database, Esporta, email, Esci) e il bottone ⋯ `#btnMenuMobile` (solo telefono). Ogni bottone ha icona (`.nav-ico`) e nome (`.nav-nome`) separati; gli `id` sono quelli di sempre, quindi `switchView`, il pallino delle patch notes, Apri Database (solo owner) ed Esporta funzionano senza cambiare la loro logica. Apri Database ed Esporta escono dalla Home (colonna `.home-azioni-utente` tolta) e vanno nella barra.
- **PC**: barra verticale di sole icone fissata a sinistra (76px, margine 14px), sezioni in alto e strumenti in basso; il nome compare a destra dell'icona al passaggio del mouse o col tasto Tab; il numero delle patch non lette è un bollino sull'icona 📝. Il contenuto (`#appRoot`) parte dopo la barra.
- **Telefono** (sotto i 768px): barra fissa in basso con le 6 sezioni e ⋯; ⋯ apre sopra la barra il foglio degli strumenti con sfondo scuro dietro (si chiude toccando fuori, con Esc o scegliendo una voce). Usa le funzioni di sempre `apriMenuMobile` / `chiudiMenuMobile`. Il bottone ↑ sale sopra la barra. Sostituisce il menu ☰ della Richiesta 38.
- `js/config-auth.js`: l'email dell'utente è un'icona 👤 con l'email in `.nav-nome` (al passaggio del mouse su PC, per intero nel foglio del telefono).
- `js/main.js`: il foglio si chiude al clic su qualsiasi voce delle sezioni o degli strumenti.
- `css/style.css`: tolti il blocco "MENU MOBILE ☰ (Richiesta 38)" e quello di Esporta in Home (Richiesta 52); nuovo blocco "NUOVO STILE VETRO — STRUTTURA" in fondo con le variabili del vetro (`--vetro`, `--vetro-forte`, `--vetro-bordo`, `--vetro-luce`, `--vetro-blur`, `--vetro-ombra`), lo sfondo aurora più acceso e la barra. La sfocatura sta su `#navbar::before` e non sulla barra, perché `backdrop-filter` sulla barra la renderebbe il riferimento dei figli `position: fixed`.

Provato in locale (dati e login simulati): PC 1366px, telefono 375px, cambio sezione con evidenza dell'icona attiva, foglio ⋯ (apertura, chiusura con sfondo / Esc / voce, Esporta e Patch notes chiamati), nessuno scorrimento orizzontale, nessun errore in console.

### Passo 2 — Home a riquadri (11/11/2026)
- `index.html`: dentro `#homeView` i blocchi stanno in `<div class="home-bento">` (griglia). Classi di posizione: `bento-ricerca` (ricerca globale), `bento-cataloghi` (i 5 cataloghi), `bento-incorso`, `bento-cinema`, `bento-log`. I 5 cataloghi diventano riquadri `.cat-tile` con icona (`.cat-ico`), nome (`.cat-nome`) e numero di titoli (`.cat-num`, id `catNumAnime`, `catNumSerieTv`, `catNumManga`, `catNumLibri`, `catNumCinema`). I widget sono quelli di sempre, con gli stessi id e la stessa logica.
- `js/main.js`: `caricaConteggiCataloghi()` fa 5 conteggi "head" (solo il numero, nessuna riga scaricata; la RLS conta solo le righe di chi è collegato) e scrive "186 titoli", "94 serie", "61 opere", "38 libri", "152 film". Chiamata al login (`mostraApp_` in `js/config-auth.js`) e a ogni ritorno in Home (`switchView('home')` in `js/anime-all.js`). Se un conteggio fallisce il riquadro resta senza numero.
- `css/style.css`, blocco "NUOVO STILE VETRO — HOME A RIQUADRI": griglia a 6 colonne su PC (ricerca, cataloghi e Log a tutta larghezza; In corso 4/6 e Prossimi al cinema 2/6), sotto i 1100px In corso e Cinema a tutta larghezza e cataloghi su 3 colonne, sotto i 768px una colonna (cataloghi nascosti come nella Home compatta della Richiesta 40). Ricerca, widget e riquadri in vetro; ogni catalogo ha la sua sfumatura di sempre come velatura colorata. Nel riquadro stretto "Prossimi al cinema" mostra i film come card orizzontali una sotto l'altra (altezza massima 560px, poi scorre). La sfocatura dei widget sta su `::before`: i risultati della ricerca di "In corso" sono `position: fixed` dentro il widget e `backdrop-filter` sul widget li chiuderebbe al suo interno.

Provato in locale con dati finti: PC 1366px (posizioni dei riquadri, numeri dei cataloghi, card di In corso, film in elenco, Log), telefono 375px (una colonna, nessuno scorrimento orizzontale), nessun errore in console.
- Ritocco chiesto dall'owner: "Prossimi al cinema" era più alto di "In corso" e lasciava un vuoto sotto In corso prima del Log. Ora su PC i due riquadri hanno la stessa altezza, decisa da In corso (`contain: size` su Prossimi al cinema aperto, minimo 300px); i film in più scorrono dentro il riquadro. Da chiuso Prossimi al cinema è alto solo quanto la testata. Sotto i 1100px, dove i due riquadri sono uno sotto l'altro, Prossimi al cinema torna alto quanto i suoi film (massimo 560px).
- Ritocco chiesto dall'owner (corretto subito dopo): **su PC** il Log di sistema parte aperto e finisce esattamente alla base della barra laterale; **sul telefono** parte chiuso come nella Home compatta. `index.html` tiene la classe `collapsed` su `#systemLogWidget`; `initSystemLogWidget` in `js/main.js` la toglie se lo schermo è largo almeno 769px. Blocco CSS "LOG APERTO SU PC": sopra i 1100px, con il Log aperto, `#homeView` è alta `100vh` con in fondo il margine della barra (`--barra-margine`), la griglia ha l'ultima riga `minmax(140px, 1fr)` e il Log scorre al suo interno; con il Log chiuso la Home torna alta quanto il contenuto. Misurato con animazioni finite: base del Log = base della barra a 768, 900 e 1000px di altezza. Sotto i 1100px (riquadri uno sotto l'altro) il Log è aperto con l'altezza normale.

### Passo 3 — Sezioni (dall'11/11/2026)
Stile comune a tutte le liste, nel blocco CSS "NUOVO STILE VETRO — VISTE LISTA", attivato dalla classe `vista-vetro` sul `.view-container` della sezione (aggiunta una sezione alla volta):
- contatori (`.stat-banner`): una fila di riquadri di vetro (spariscono i separatori verticali); su telefono 2×2;
- linguette (`.subview-tabs`, es. Lista Anime / Log Episodi): pillole, quella attiva in vetro;
- filtri (`.filter-bar`): pannello di vetro con `position: relative; z-index: 20`, così il menu "Filtra Generi" resta sopra il riquadro della tabella (anch'esso ha `backdrop-filter`, che crea un nuovo livello);
- tabella su PC: pannello di vetro, intestazione e righe trasparenti;
- schede su telefono: sfondo semitrasparente senza sfocatura (con decine di schede la sfocatura su ognuna rallenterebbe i telefoni).

**Anime** (11/11/2026): `vista-vetro` su `#animeView`. Provato con dati finti: contatori, filtri con il menu dei generi aperto sopra la tabella, lista su PC, registro episodi (linguetta Log Episodi), schede su telefono; nessuno scorrimento orizzontale, nessun errore in console.

**Serie TV, Manga e Libri** (11/11/2026): `vista-vetro` su `#serietvView`, `#mangaView` e `#libriView`, senza regole in più: le parti sono le stesse delle altre liste. Provato con dati finti su PC (contatori, "Aggiorna tutte", filtri compreso il filtro saga dei Libri, liste, registro stagioni delle Serie TV) e su telefono (contatori 2 colonne, schede semitrasparenti, nessuno scorrimento orizzontale); nessun errore in console.

**Cinema** (11/11/2026): `vista-vetro` su `#cinemaView` (contatori e filtri) più il blocco CSS "CINEMA in vetro": i widget Da Vedere e Visti (`.cinema-widget`) sono pannelli di vetro con la sfocatura su `::before` (dentro ci sono lo slider Sala/Streaming e le aree con scorrimento interno); le aree `.cinema-scroll-area` restano trasparenti, senza un secondo vetro; l'intestazione fissa della tabella è quasi opaca (`rgba(20,22,34,.94)`) per non far vedere le righe che le scorrono sotto. Colonna Azioni portata da 142 a 184px su PC: i 4 bottoni ℹ️ 📺 💡 🗑️ andavano a capo (succedeva anche prima del redesign). Provato: altezze delle aree invariate (5 e 15 righe su PC, 3 e 5 schede su telefono), switch Sala/Streaming, schede semitrasparenti, nessun errore.
- Ritocco comune alle liste, telefono: con un numero dispari di contatori (Libri e Cinema ne hanno 3) l'ultimo prende tutta la riga invece di restare a metà (`.stat-block:last-child:nth-child(4n+1)`: i contatori sono i figli dispari, in mezzo ci sono i separatori nascosti).

**Finestre** (11/11/2026): blocco CSS "NUOVO STILE VETRO — FINESTRE". Lo sfondo dietro ogni finestra è più leggero e sfocato (`rgba(6,6,12,.55)` + `blur(12px)`), la finestra è vetro "spesso" (`rgba(22,24,38,.80)`, bordo chiaro, angoli 22px) perché ci si legge e scrive. Vale per le `.modal` (moduli delle 5 sezioni, episodi, stagioni, volumi, voto, "Aggiorna tutte", dettaglio patch notes, suggerimenti 💡) e per le finestre create dal JS con lo stile scritto nel codice (trama, ricerca AniList, scheda film della ricerca globale, scheda film del Cinema): queste vanno per id con `!important` per battere lo stile in linea. Anche pannello patch notes, ingrandimento copertina, menu dei generi, risultati delle ricerche e messaggi (toast).
- Niente `backdrop-filter` sulla finestra stessa: sta dentro uno sfondo già sfocato, quindi una seconda sfocatura non si vedrebbe e in più renderebbe la finestra il riferimento degli elementi `position: fixed` al suo interno.
- Messaggi: su PC partono a destra della barra laterale; su telefono sono larghi quanto lo schermo e stanno sopra la barra in basso (prima finivano sotto la barra).
- Provato su PC e telefono: modulo Anime e Manga, patch notes, scheda film, trama, ingrandimento, messaggi sopra la barra (bordo inferiore a 720 px, barra da 738), nessuno scorrimento orizzontale. Gli errori in console sono solo quelli della prova senza login (401 di Supabase).

### Passo 4 — Prova completa (11/11/2026)
Prova in locale con dati finti in tutte e cinque le liste (le funzioni `caricaDati*` sostituite da versioni che riempiono le liste a mano) e controlli misurati, non solo a occhio:
- PC (1024 e 1280 px): ogni sezione parte 14 px a destra della barra laterale; nessuno scorrimento orizzontale della pagina; i 6 bottoni della barra aprono la sezione giusta e la illuminano; "+ Nuovo" apre il modulo di ogni sezione e la × lo chiude.
- Telefono (375 px): nessuno scorrimento orizzontale; in fondo a ogni sezione l'ultimo elemento resta sopra la barra in basso (24 px di margine nelle liste); il foglio "⋯" mostra Patch notes, Apri Database, Esporta, email ed Esci.
- Console: solo gli errori della prova senza login (401 di Supabase).

Correzioni nate dalla prova, nel blocco CSS "PIANO B E RITOCCHI FINALI":
- **Manga su PC**: con la barra laterale la tabella (9 colonne) superava di 9 px lo spazio a 1280 px e compariva lo scorrimento laterale della tabella. Fino a 1400 px le celle hanno 13 px di imbottitura ai lati invece di 18. Sotto i ~1150 px scorre ancora di lato, come già succedeva prima del redesign.
- **Telefoni lenti**: lo sfondo colorato con `background-attachment: fixed` costringe a ridipingere tutta la pagina a ogni scorrimento; sul telefono ora sta su `body::before` fisso (stesso aspetto, il telefono lo sposta senza ridipingerlo). Sfocatura del vetro sul telefono da 18 a 12 px.
- **Browser senza sfocatura** (`@supports not (backdrop-filter…)`) o con "trasparenze ridotte" attive nel sistema (`prefers-reduced-transparency`): pannelli quasi pieni, così il testo resta leggibile.

### Passo 5 — Pubblicazione (11/11/2026)
Ramo `redesign-vetro` unito in main con un unico commit di merge (`--no-ff`) e voce patch notes v1.1.0. Punto di ritorno: commit `eddb64e` (v1.0.55), tag locale `prima-del-redesign`. Per tornare indietro senza riscrivere la storia: `git revert -m 1 <commit di merge>` su main e push.

## Richiesta 54 — Passaggi fluidi tra le sezioni (patch v1.1.1)
Richiesta dell'owner dell'11/11/2026, dopo la pubblicazione del redesign: (1) da PC il riquadro "Prossimi al cinema" aperto di default, così la Home è piena; (2) il riquadro di selezione della barra che scivola dall'icona di prima alla nuova; (3) un passaggio tra le sezioni pulito, perché la sezione "compariva dal nulla come un popup". Per (3) l'owner ha scelto la "messa a fuoco"; (2) e (3) valgono anche sul telefono.

**Prossimi al cinema** (`js/main.js`, `initHomeCinemaWidget`): su PC (`min-width: 769px` al caricamento) toglie `collapsed`, come già fa il Log. Provato a 1440×900: In corso e Prossimi al cinema alti uguali (335 px), il Log finisce a 886 px come la barra.

**Quadratino che scivola** (`js/main.js` in fondo + CSS "NUOVO STILE VETRO — TRANSIZIONI"): un solo `<span id="navIndicatore">` creato dal JS dentro `#navLinks`, spostato con `transform` sulla posizione del bottone (offsetLeft/offsetTop) con una curva che rimbalza appena. Il bottone attivo diventa trasparente solo se c'è `.con-indicatore` su `#navLinks`, quindi senza JS resta l'evidenziazione di prima. Un ResizeObserver lo riposiziona senza animazione quando la barra cambia misura (comparsa dopo il login, ridimensionamento).

**Messa a fuoco** (`js/anime-all.js`): `switchView` ora chiama `document.startViewTransition` e la logica di prima è in `switchViewOra_`. Il browser fotografa la pagina prima e dopo: la vecchia svanisce sfocandosi, la nuova sale di 8px da sfocata a nitida (0,34 s, stessa curva per le due e `mix-blend-mode: plus-lighter`, altrimenti a metà la pagina si scurisce). Durante il passaggio la classe `.vt-sezioni` su `<html>` dà alla barra un nome suo (`view-transition-name: barra`): resta ferma e si vede il quadratino scivolare.
- Perché sembrava un popup: le sezioni e i riquadri della Home entravano con un'animazione di opacità; un elemento semitrasparente toglie la sfocatura al vetro che contiene, che poi "scattava" a fine animazione. Dove il browser supporta la transizione quelle animazioni sono spente.
- Senza supporto (browser vecchi) o con "riduci movimento" attivo nel sistema la sezione cambia subito come prima.
- Provato su PC (1440×900) e telefono (375×812), fermando le animazioni a metà per gli screenshot; clic rapidi in sequenza (anime → libri → home) finiscono sulla sezione giusta, con il quadratino al suo posto e senza errori in console.

## Richiesta 55 — Effetto genio tra le sezioni (patch v1.1.2)
Richiesta dell'owner dell'11/11/2026: la "messa a fuoco" della v1.1.1 non gli piaceva. Voleva che la barra "risucchiasse" la sezione come un aspirapolvere e "risputasse" la nuova dall'icona. Scelte: da PC il vero effetto imbuto alla Apple (Dock del Mac), da telefono una versione leggera; la sezione vecchia finisce nella **sua** icona e la nuova esce da quella cliccata; 0,8 s in tutto.

**Come funziona** (`js/main.js`, sezione "CAMBIO SEZIONE A GENIO"; `switchView` in `js/anime-all.js` chiama `genioCambiaSezione_` e, se non parte, `switchViewOra_` come prima):
- Il browser non sa deformare una pagina a imbuto, e non esiste un modo di "fotografare" il DOM in un'immagine da deformare (View Transitions consente solo trasformazioni rigide). Quindi la parte visibile della sezione viene **copiata** (`cloneNode`) in un palco fisso sopra la pagina (`.genio-palco`, z-index 400, sotto la barra) e **tagliata in strisce verticali** larghe ~80 px (`GENIO_.striscia`).
- Ogni striscia diventa un trapezio con `matrix3d` (`genioQuadrilatero_`, omografia rettangolo → quadrilatero): i due bordi della striscia hanno l'altezza dell'imbuto in quel punto e le strisce vicine hanno i bordi in comune, quindi i fianchi dell'imbuto sono lisci. Prima prova con strisce rettangolari: bordi a scalini, scartata.
- Tempi PC: l'imbuto si forma nel primo 40% e la sezione ci scivola dentro accelerando (risucchio 0,5 s); l'uscita (0,5 s) è il risucchio al contrario verso l'icona nuova e parte dopo 0,3 s.
- Telefono (≤768 px): una sola striscia che si rimpicciolisce verso l'icona della barra in basso (scale con transform-origin sull'icona) e svanisce; uscita al contrario (0,34 + 0,36 s).
- **Copie leggere**: le righe delle liste fuori schermo non vengono copiate (contenitori con più di 12 figli). Togliendo quelle sopra, la copia salirebbe: la prima riga rimasta fa da riferimento (`data-genio-rif`) e la copia viene riabbassata della differenza. Gli scorrimenti interni (aree del Cinema, In corso) vengono rifatti sulla copia. Nelle copie niente `backdrop-filter` né animazioni.
- La sezione vera cambia subito (i dati partono come prima) ma resta nascosta con `opacity: 0` (non `visibility`: alcuni elementi interni hanno visibility propria e restavano a vista) finché l'uscita non finisce.
- **L'uscita aspetta i dati**: parte quando sparisce la scritta "Caricamento dati dal server..." della sezione nuova (al massimo 0,7 s dopo la fine del risucchio), così dall'icona esce la lista vera.
- Sicurezze: un clic durante l'animazione la chiude subito e parte la nuova; dopo 2,5 s la sezione ricompare comunque (es. scheda del browser in secondo piano); con "riduci movimento" attivo, sulla stessa sezione o con la barra nascosta la sezione cambia di colpo.
- Tolto il codice View Transitions della Richiesta 54 (classe `vt-sezioni`, regole `::view-transition-*`); restano spente le vecchie dissolvenze delle sezioni (facevano "scattare" il vetro).

**Prove** (in locale, dati finti, 60 titoli per lista): a inizio animazione la copia coincide al pixel con la sezione vera su PC (Anime scorsa di 1200 px, Manga, Cinema, Home) e su telefono (Libri, Anime, Cinema scorsi); fotogrammi fermati a mano a metà risucchio su PC e telefono; giro di clic su tutte le sezioni e dal riquadro dei cataloghi: sezione giusta visibile, nessuna copia rimasta, nessun errore. Preparare le copie costa 0,09-0,15 s nel browser di prova (rallentato perché il pannello era nascosto, dove le animazioni non avanzano): la fluidità vera va giudicata dal vivo.

**Ritocco** (11/11/2026, dopo la prova dell'owner: "l'animazione da PC è quella che volevo"): su PC l'uscita della sezione nuova partiva a 0,3 s, mentre il risucchio finiva a 0,5 s, e per un attimo i due imbuti si sovrapponevano. Ora parte a risucchio finito (`daQuando: 500`): 1 s in tutto. Telefono invariato. Nessuna voce nuova nelle patch notes.

## Richiesta 56 — Schermata di accesso in vetro (patch v1.1.3)
Richiesta dell'owner dell'11/11/2026: rifare la schermata di login, rimasta nello stile vecchio (riquadro scuro su fondo nero pieno). Scelte dell'owner: "vetro + icone che fluttuano" e bottone 👁️ per vedere la password.

- `index.html`: tolti tutti gli stili scritti nel markup; `#loginOverlay` ha la classe `login-vetro` e resta `style="display:none;"` (il JS lo mostra con `display: flex` come prima). Id invariati (`loginForm`, `loginEmail`, `loginPassword`, `loginError`, `loginSubmitBtn`) + nuovo `loginMostraPw`.
- CSS "NUOVO STILE VETRO — LOGIN": sfondo trasparente (si vede quello colorato del sito), riquadro in vetro spesso come le finestre, logo 🎮 in un riquadro viola con bagliore, campi scuri trasparenti con bordo viola al focus, bottone Accedi a sfumatura viola. Cinque riquadri di vetro con 📺 🎬 📡 📗 📚 galleggiano piano (animazione di 16 s sfasata, solo transform; ferma con "riduci movimento"). Posizioni nel markup con variabili `--li-x/--li-y`; sul telefono `--li-xt/--li-yt` spostano 📡 e 📗 sotto il riquadro (di lato finivano dietro e se ne vedeva uno spicchio).
- `js/config-auth.js`: il 👁️ alterna `type` password/text e aggiorna `aria-pressed`/`aria-label`; all'invio del modulo la password torna nascosta (così il browser può salvarla).
- Provato in locale (senza login) a 1440×900 e 375×812: riquadro centrato, icone fuori dal riquadro, nessuno scorrimento orizzontale, occhio che mostra/nasconde, messaggio d'errore leggibile, nessun errore in console. Il login vero non è provato (la password la inserisce solo l'owner).

## Richiesta 57 — Edge Function `tracker-feed` per la Dashboard personale (nessuna patch: invisibile nel sito)
Richiesta dell'owner del 13/11/2026 (milestone M4 di personal-life-manager): mostrare nella Dashboard personale cosa sta guardando e leggendo, senza toccare il tracker.

- Nuova cartella `supabase/functions/tracker-feed/` (nessun file del sito modificato, nessuna modifica al database, alle tabelle o alle RLS):
  - `build.ts`: logica pura. Anime e serie "in visione" = colore celeste (stesse regole di `calcolaColoreVisioneAnime_` e `calcolaColoreVisioneSerieTv_`), "in pari" = giallo; manga "in lettura" = volumi letti > 0 e < volumi. Ordine per ultima attività in `log_attivita`, poi priorità. Accorcia i testi ai limiti del contratto e accetta solo copertine `https`.
  - `index.ts`: Edge Function (Deno), solo GET, header `X-Feed-Token` confrontato in SHA-256 con l'impronta in `config.ts`; legge con la chiave di servizio fornita da Supabase e **filtra ogni query sull'utente proprietario** (il tracker ha due utenti: i dati dell'amico non escono mai).
  - `config.ts`: id del proprietario e impronta del token. **Nessun segreto** (il repository è pubblico): il token vero sta solo tra i segreti del Worker della Dashboard.
  - `build.test.ts`: 7 test, si lanciano con `node --test supabase/functions/tracker-feed/build.test.ts` (Node 22.6+ esegue i .ts, nessuna dipendenza aggiunta).
- Pubblicata con `verify_jwt: false` (l'autenticazione è il token). Senza token risponde 401.
- La forma dei dati è il contratto `trackerFeedData` in personal-life-manager/packages/shared/src/feeds/tracker.ts: se cambia qui, va cambiata anche là.

## Richiesta 58 — Log senza doppioni quando si corregge (patch v1.1.4)
Segnalazione dell'owner del 14/11/2026: segnando per sbaglio un volume in più e tornando indietro, il log mostrava "Letto il volume 4", "Letto il volume 5", "Letto il volume 4", come se la lettura si duplicasse. Stesso problema con le stagioni di anime e serie TV ("Avanzamento: ora a 1 stagioni" anche tornando indietro); con gli episodi il Log Episodi scriveva già "rimosso", ma restava la coppia visto + rimosso.
**Causa**: ogni cambio di volumi/stagioni veniva scritto come `AVANZAMENTO` anche quando il numero scendeva, e il log lo leggeva come una lettura nuova.

Scelte dell'owner: "annulla + correzione" e vecchie voci "mostrate come correzioni" (nessuna modifica al database).
- `js/anime-all.js`, accanto a `registraLogSB_`:
  - `registraPassoIndietroSB_(idTitolo, tipoMedia, valPrec, valNuovo)`: legge le ultime 2 voci di `log_attivita` di quel titolo; se l'ultima è il passo avanti che si sta annullando (AVANZAMENTO/IN_PARI/COMPLETAMENTO con i valori invertiti) ed è di meno di 10 minuti fa (`FINESTRA_ANNULLA_MS_`), la cancella. Per i manga, arrivando all'ultimo volume c'è anche la voce COMPLETAMENTO "4/5 → 5/5": vengono cancellate tutte e due. Altrimenti scrive una voce `CORREZIONE`.
  - `annullaUltimoEpisodioSB_`: stessa cosa sul `log_episodi` (ultima voce di quella stagione/film, "VISTO" con i numeri invertiti, < 10 minuti): la cancella invece di aggiungere "RIMOSSO". Oltre i 10 minuti resta il "RIMOSSO" di prima.
- Collegati in: `updateMangaVolumiLettiSB_` (js/manga.js, ➕/➖ dei volumi), ricalcolo stagioni di anime (`ricalcolaSincronizzaELoggaSB_`) e serie TV (js/serie-tv.js), aggiornamento episodi di anime e serie TV.
- `js/main.js`, `renderLogAttivita`: nuova frase per `CORREZIONE` ("↩️ Correzione: X tornato al volume 4", "riportato a nessun volume letto", "↩️ Correzione su X: tornato a 1 stagioni"); le vecchie voci `AVANZAMENTO` con i numeri più bassi del precedente (`logEPassoIndietro_`) si leggono allo stesso modo. Nel database c'erano 19 voci così (3 manga, 16 stagioni): restano come sono.
- `index.html`: filtro del log con la nuova azione "↩️ Correzione" (all'inizio trovava solo le voci nuove; dopo l'aggiunta qui sotto trova anche le vecchie).
- La cancellazione è permessa dalle RLS già esistenti ("solo le proprie righe", tutte le operazioni): nessuna modifica al database. La Edge Function `tracker-feed` (Richiesta 57) passa `tipo_evento` così com'è, quindi vedrà anche `CORREZIONE`.
- Provato in locale con un database finto in memoria: ➕➕➖ sui volumi lascia solo il primo avanzamento; dopo 20 minuti il ➖ scrive una correzione; ultimo volume + ➖ cancella avanzamento e completamento; due ➖ di fila (il secondo senza avanzamento da annullare) scrivono una correzione; stagioni anime annullate; episodio annullato solo con i numeri giusti e solo entro 10 minuti. Frasi del log controllate a schermo.

**Aggiunta del 14/11/2026 (filtro "Correzione")**: provando il filtro "↩️ Correzione" l'owner non trovava la voce vecchia di Super Ball Girls, perché il filtro interroga il database su `tipo_evento` e le vecchie voci erano ancora `AVANZAMENTO`. Su ok dell'owner, migrazione `log_vecchi_passi_indietro_come_correzione`: le 19 voci `AVANZAMENTO` con il numero iniziale più basso del precedente (scritte prima della v1.1.4) diventano `CORREZIONE`. Nessuna riga cancellata; dopo la migrazione non restano avanzamenti in calo. Ora il filtro "Correzione" le trova e "Avanzamento" non le mostra più. Nessuna modifica al codice.


## Richiesta 59 — Ricerca libri in italiano (patch v1.1.5)
Segnalazione dell'owner del 16/11/2026: con Hardcover i libri arrivavano spesso senza trama, senza la saga giusta, con i nomi delle saghe in inglese, e certi libri si trovavano solo col titolo inglese. Richiesta: titolo, trama in italiano, saga e numero, tutto gratis.
**Causa**: Hardcover è un catalogo in inglese; Google Books (usato prima di Hardcover, patch 1.0.35-1.0.37) senza chiave risponde sempre 429. Confronto delle fonti nella memoria digital-brain "Fonti gratuite per i libri in italiano".

Scelte dell'owner: della trama di Wikipedia **solo l'inizio** (niente finale); i libri già salvati si sistemano **uno alla volta** dalla finestra ✏️ Modifica.
- `js/libri-patch.js`, blocco "RICERCA LIBRI IN ITALIANO" (al posto del vecchio blocco Google Books/Hardcover):
  - `cercaLibriWikidata_`: ricerca a testo libero su Wikidata limitata alle opere con autore (`haswbstatement:P50`, esclude i film), poi `wbgetentities` (titolo italiano e inglese, autore P50, anno P577 più vecchio, saga P179 con numero P1545, pagina itwiki) e una terza chiamata per i nomi di autori e saghe. Scarta serie di libri, edizioni/traduzioni (P629) e gli elementi senza titolo italiano né pagina italiana. Nomi letti in `it`, poi `mul` (Wikidata salva molti nomi una sola volta nella lingua "mul"), poi `en`.
  - `tramaDaWikipedia_`: testo semplice della pagina itwiki collegata (mai quella del film), inizio della sezione "Trama" tagliato da `tagliaTramaInizio_` a circa 700 caratteri e a fine frase; restituisce anche l'introduzione.
  - `cercaLibriTutteLeFonti_`: Wikidata e Hardcover in parallelo; se Hardcover non trova il libro di Wikidata, lo ricerca col titolo inglese + cognome dell'autore (al massimo 2 ricerche in più). `stessoLibro_` abbina i risultati (titolo it/en + cognome).
  - Scelta del candidato: titolo/autore/anno da Wikidata → Hardcover; trama Wikipedia → Hardcover (tradotta se in inglese) → introduzione Wikipedia → vuota; saga Wikidata (nome italiano + numero) → Hardcover (con il nome italiano di Wikidata se c'è) → euristica sul titolo. Accanto a ogni campo la fonte.
  - Modifica di un libro salvato: per copertina, titolo, trama, autore, anno e saga si vede il valore attuale e la casella "Sostituisci" (spuntata se il campo attuale è vuoto; "Uguale a quello salvato" se coincide). Vengono scritti solo i campi spuntati.
  - La frase segnaposto "Nessuna trama disponibile per questo libro." non viene più salvata come trama (`tramaVuota_`).
  - Ogni fonte ha un tempo massimo di 6 secondi (`fetchJsonConLimite_`); se una non risponde le altre bastano.
- `index.html`: il bottone "🔎 Hardcover" diventa "🔎 Cerca"; nuovo testo d'aiuto sotto la saga.
- Nessuna modifica al database né a `hardcover-proxy`; nessuna chiave nuova.
- Provato in locale con Hardcover finto (la funzione chiede il login) e chiamate vere a Wikidata e Wikipedia: Il destino di Adhara (trovato col titolo italiano, Hardcover ricercato con "Adhara's Destiny"), Nihal (saga "Cronache del Mondo Emerso #1"), Eldest ("Ciclo dell'Eredità #2"), Postmortem ("Kay Scarpetta #1"), Il segno dei quattro (saga da Hardcover, trama da Wikipedia), Dimentica il mio nome (Zerocalcare, nessuna saga), Harry Potter e la camera dei segreti ("Harry Potter #2"); libro sconosciuto a tutte le fonti → messaggio "procedi a mano". Modifica: caselle e campi scritti controllati. Screenshot PC e telefono.


## Richiesta 60 — Libri in ordine di saga quando filtri per saga (nessuna patch notes: ritocco minore, scelta dell'owner)
Richiesta dell'owner del 16/11/2026: la lista Libri resta in ordine alfabetico per titolo, ma filtrando per saga i libri devono comparire in ordine di numero di saga crescente.
- `js/libri-patch.js`, `renderListLibri`: se il campo "Filtra saga" non è vuoto e il menu d'ordine è sul valore standard "Titolo A-Z", si usa l'ordine "Saga (nome + n.)" già esistente: prima il nome della saga, poi il numero crescente, poi il titolo. Con un filtro che prende più saghe (es. "mondo emerso") i libri sono raggruppati per saga e numerati dentro ciascuna.
- In questo caso i libri 📌 prioritari non salgono in cima, altrimenti romperebbero la sequenza 1, 2, 3; senza filtro saga restano in cima come prima.
- Se nel menu è scelto a mano un altro ordine (anno, autore, Z-A), resta quello scelto.
- Provato in locale con dati finti (3 saghe del Mondo Emerso, un libro prioritario, un libro senza saga): senza filtro ordine alfabetico con il prioritario in cima; con "mondo emerso" ordine per saga e numero; con "Anno più recente" scelto a mano ordine per anno. Controllato su PC e telefono.


## Richiesta 61 — Suggerimenti manga pubblicati in Italia (patch v1.1.6)
Richiesta dell'owner del 17/11/2026, prima sezione della revisione dei suggerimenti 💡 (poi anime, serie TV, cinema). Priorità: suggerire solo manga **ufficialmente pubblicati in Italia**, perché gli altri non si possono comprare.
**Problemi trovati provando sui suoi manga**: il 💡 prendeva sempre il primo risultato AniList (titoli italiani non trovati, "I fiori del male" partiva dal manhwa "Agui Kkot"); manga già in lista che ricomparivano se scritti in modo diverso ("Summertime Rendering" / "Summer Time Rendering"); il ＋ compilava solo il titolo; solo 5 suggerimenti.

Scelte dell'owner: non confermati in Italia **nascosti ma apribili**; manga di partenza **scelto una volta e ricordato**.
- **Database**: migrazione `manga_anilist_id`, nuova colonna `manga.anilist_id integer` (nullable). Provata in un DO annullato, applicata, advisor senza avvisi nuovi. L'esportazione la include da sola (`select *`).
- `js/manga.js`: `getMangaDataSB_` legge `anilistId`; `addMangaSB_` lo scrive; `updateMangaSB_` lo scrive solo se in quella modifica è stata scelta un'opera AniList (mai cancellato). Il modulo passa `anilistIdPendenteManga`.
- `js/main.js`: nuova variabile `anilistIdPendenteManga`, impostata da `applicaDatiPrincipaliAniList_` quando si conferma un'opera AniList per un manga (vale anche per 🔎 AniList nel modulo).
- `js/anime-all.js`, blocco "SUGGERIMENTI MANGA PUBBLICATI IN ITALIA" (al posto di `getSuggManga_`/`suggManga_`/`suggAggiungiManga_`):
  - `collegaMangaAniList_`: usa `anilistId` salvato; altrimenti cerca in parallelo su Wikidata (`haswbstatement:P8731`, ID AniList manga; etichette e alias it/en/mul) e su AniList. Collegamento sicuro se un titolo coincide (confronto compatto) o se il primo risultato Wikidata è anche tra quelli AniList; allora lo salva da solo. Altrimenti `scegliMangaAniList_`: finestra "Quale manga intendi?" con fino a 4 copertine e una casella per cercare con un altro titolo (inglese o giapponese); la scelta viene salvata.
  - `getSuggManga_`: 25 raccomandazioni AniList (prima 10).
  - Esclusione dei posseduti: ID AniList salvati, titolo compatto (senza spazi e simboli) su titolo inglese, romaji e italiano, e fino a 2 lettere di differenza per i titoli lunghi (`titoloGiaPosseduto_`, `distanzaTitoli_`).
  - `edizioniItalianeManga_`: una query SPARQL Wikidata (ID AniList → titolo italiano e pagina it.wikipedia) e una richiesta a Wikipedia con tutte le pagine; dall'infobox "Fumetto e animazione" con `tipo = manga` legge `editore italiano` (o `etichetta italiana`), `volumi in italiano`, `titolo italiano`.
  - `mostraSuggMangaOverlay_`: fino a 10 confermati con titolo italiano (originale sotto), "📚 In Italia: editore · N volumi in italiano", stato in Giappone, generi, voto e trama tradotta; sotto, chiusa, la riga "Altri N non confermati in Italia" (trame tradotte solo quando si apre). Niente bandierina 🇮🇹: su Windows compare come "IT".
  - `suggAggiungiManga_(anilistId, titoloIt)`: il ＋ apre "Nuovo Manga" e l'anteprima AniList di sempre (copertina, trama tradotta, generi, volumi, stato) con il titolo italiano; confermando, anche il collegamento AniList finisce nel manga salvato.
- Provato in locale con chiamate vere ad AniList, Wikidata e Wikipedia: Erased (7 confermati, 13 nascosti, Summer Time Rendering escluso), I fiori del male (ora parte da Aku no Hana: Buonanotte Punpun, Tracce di sangue...), Non tormentarmi, Nagatoro! (Non mi stuzzicare Takagi!, Takamine rimettiti le mutandine!...), La professoressa mente (non trovato: finestra di scelta, ricerca "Sensei no Shiroi Uso", collegamento salvato), Monster (10 confermati, Death Note e Pluto già posseduti esclusi); ＋ su Buonanotte Punpun: titolo italiano, 13 volumi, stato, generi, copertina e ID AniList nel modulo. Controllato su PC e telefono.


## Richiesta 62 — Suggerimenti anime più precisi (patch v1.1.7)
Seconda sezione della revisione dei suggerimenti 💡 (dopo i manga, R61). L'owner non vuole un filtro "guardabile in Italia" (guarda tutto in streaming): solo sistemare i punti deboli trovati provando sui suoi anime.
**Problemi trovati**: anime di partenza sbagliato o non trovato con titoli italiani, aggiunte tra parentesi ("(Netflix)", "(2019)") o refusi ("Attacck on Titan"); "Your Name" partiva da uno spot Suntory e proponeva spot; stagioni successive di serie già in lista (Kaguya-sama -Ultra Romantic-, Fruits Basket The Final Season) o seconde stagioni invece delle prime; anime già in lista scritti diversamente (Oregairu/SNAFU, Eminence in Shadows, From me to you, "(Netflix)"); ＋ con il solo titolo; solo 5 suggerimenti.

Scelta dell'owner: collegamento AniList salvato anche per gli anime (nuova colonna).
- **Database**: migrazione `anime_anilist_id`, colonna `anime.anilist_id integer` (ID AniList della **prima stagione** della serie). Provata in un DO annullato, applicata, advisor senza avvisi nuovi.
- `js/anime-all.js`:
  - `getAnimeDataSB_` legge `anilistId`, `addAnimeSB_` lo scrive, `updateAnimeSB_` lo scrive solo se scelto in quella modifica; il modulo passa `anilistIdPendenteAnime`.
  - Le funzioni di collegamento dei manga (R61) ora accettano il tipo: `cercaMangaWikidataPerTitolo_(titolo, tipo)` usa P8729 (ID AniList anime) per gli anime, `infoMangaAniList_`, `scegliMangaAniList_` ("Quale anime intendi?"), `collegaMangaAniList_(item, tipo)`. Per la ricerca si tolgono le aggiunte tra parentesi; un anno tra parentesi ("Fruits Basket (2019)") sceglie la versione di quell'anno, e se non c'è si chiede. Per gli anime vince prima il titolo identico su AniList (Wikidata mette spesso per primo un film, es. Spy x Family Code: White). Se AniList non risponde compare il suo errore invece di un "non trovo" fuorviante.
  - Blocco "SUGGERIMENTI ANIME (Richiesta 62)" al posto del vecchio: 25 raccomandazioni AniList solo di formato TV, TV corta, web (ONA) e film (niente OVA, speciali, spot, video musicali). `radiciAnime_` risale i PREQUEL (solo tra serie TV/web) fino alla prima stagione; i suggerimenti sono sempre prime stagioni, senza doppioni. Anche il collegamento della serie di partenza viene riportato alla prima stagione e salvato.
  - Esclusioni: ID salvati; serie di partenza con tutto ciò che AniList le collega (stagioni, film, OVA, spin-off); `animeGiaPosseduto_` confronta titoli e sinonimi AniList senza parentesi e senza "The" iniziale, con fino a 2 lettere di differenza e titolo contenuto nell'altro (es. "From me to you" in "Kimi ni Todoke: From Me to You").
  - `mostraSuggAnimeOverlay_`: fino a 10 suggerimenti (titolo, titolo originale, anno · formato · episodi · generi · voto, trama tradotta), gli altri nella riga chiusa "Altri N suggerimenti".
  - `suggAggiungiAnime_(anilistId, titolo)`: il ＋ apre "Nuovo Anime" con l'anteprima AniList di sempre (copertina, trama tradotta, generi, bottone "Cerca stagioni/film collegati"); confermando, il collegamento AniList viene salvato con l'anime.
- `js/main.js`: nuova variabile `anilistIdPendenteAnime`, impostata da `applicaDatiPrincipaliAniList_` per gli anime.
- Trappola durante il lavoro: una sostituzione fatta con `node -e` da bash aveva perso le barre di una regex (`/\s*\(...\)/` diventata `/s*(...)/`, che cancellava tutte le "s" dal titolo). Trovata in prova e corretta con lo strumento Edit.
- Provato in locale con chiamate vere ad AniList e Wikidata: Toradora!, Spy x Family (ora dalla 1ª stagione: Buddy Daddies, Great Pretender...; niente Kaguya-sama S3), Gli agenti delle quattro stagioni (niente Violet Evergarden e Fruits Basket), Your Name (A Silent Voice, I Want to Eat Your Pancreas, 5 Centimeters per Second...), Fruits Basket (2019) (versione 2019; March comes in like a lion dalla 1ª stagione; esclusi Kimi ni Todoke e Ouran), Solo Leveling (esclusa Eminence in Shadow), Il movimento della terra (Netflix), Attacck on Titan (finestra di scelta, ricerca "Attack on Titan"; nessun film/OVA della serie tra i suggerimenti). ＋ su The Promised Neverland: titolo, copertina, trama, generi e ID AniList nel modulo. PC e telefono.


## Richiesta 63 — Suggerimenti ordinati per voto (nessuna patch notes: ritocco minore, scelta dell'owner)
Richiesta dell'owner del 17/11/2026: i suggerimenti 💡 vanno mostrati in ordine di valutazione decrescente. Vale per manga e anime da subito e **anche per serie TV e film** quando verranno rivisti.
- `js/anime-all.js`: nuova `ordinaPerVotoSugg_(lista)` (voto AniList dal più alto, senza voto in fondo, a parità resta l'ordine di AniList). Manga: si ordina tutta la lista prima di scegliere i 10 confermati in Italia, quindi in vista ci sono i 10 confermati con il voto più alto. Anime: si ordina prima di dividere i primi 10 dagli "Altri N".
- Provato in locale con dati veri: Spy x Family (8.3, 8.1, 8.1, 8.1, 8, 8, 7.9...), Monster (Berserk 9.2, Vinland Saga 9, 20th Century Boys 8.8...).


## Richiesta 64 — Suggerimenti serie TV (patch v1.1.8)
Terza sezione della revisione dei suggerimenti 💡 (dopo manga R61 e anime R62). Prova del 17/11/2026 sulle serie vere dell'owner (accesso fatto da lui nel browser integrato, solo letture): l'esclusione per titolo funzionava, ma uscivano serie molto vecchie (da The Mentalist: Agenzia Rockford 1974, Dragnet 1967, Ironside 1967, Baretta 1975; da Castle: Perry Mason 1957, T. J. Hooker 1982), solo 5 risultati, non ordinati per voto, e qualche trama vuota o in inglese.

Scelte dell'owner: solo serie **dal 2000 in poi**; spin-off di serie possedute **tenuti** (es. The Walking Dead: Dead City); ordine per voto (regola R63).
- **Edge Function `tmdb-proxy`** (versione 12, pubblicata il 17/11/2026, `verify_jwt: false` come prima): `tv_recommendations` legge le pagine 1 e 2 di TMDB (fino a 40 serie) e aggiunge `trama` (overview it-IT), `tramaEn` (overview en-US, solo per quelle senza italiano, 2 richieste in più al massimo) e `votiTotali`. Campi vecchi invariati: la versione precedente del sito ha continuato a funzionare (provato). Il codice è ora anche nel repository: `supabase/functions/tmdb-proxy/index.ts` (prima esisteva solo su Supabase).
- `js/serie-tv.js`, `suggSerieTv_` riscritta: esclusione per ID TMDB oltre che per titolo, filtro `ANNO_MINIMO_SUGG_SERIE_ = 2000` (anno sconosciuto = tenuta), `ordinaPerVotoSugg_`, fino a 10 + riga "Altri N suggerimenti". Nuove `cardSuggSerie_` e `mostraSuggSerieOverlay_`: trama subito dai suggerimenti (italiana; se manca o non sembra italiana — TMDB a volte manda l'inglese anche in it-IT, es. Case Histories — quella disponibile tradotta), poi stato e numero di stagioni con `tv_detail` solo per quelle mostrate (le altre quando si apre la riga). ＋ invariato (scheda completa con le stagioni).
- Provato con i dati veri di TMDB presi dal sito online con l'accesso dell'owner e usati in locale col codice nuovo: The Mentalist (High Potential 8.3, L'ispettore Gently 7.9, Case Histories 7.8... niente serie prima del 2000), Castle (Il giovane ispettore Morse 8.1, Blue Bloods, Elementary...), Dark (FROM 8.5, Grimm 8.3, Evil, The Leftovers, Midnight Mass...; Twin Peaks del 1990 tolta). PC e telefono.


## Richiesta 65 — Suggerimenti film (patch v1.1.9)
Ultima sezione della revisione dei suggerimenti 💡 (dopo manga R61, anime R62, serie TV R64). Prova del 17/11/2026 su 12 film veri dell'owner (260 in lista, accesso fatto da lui nel browser integrato, solo letture).
**Problemi trovati**: la tabella `cinema` non ha l'ID TMDB e il 💡 prendeva il primo risultato della ricerca, quindi sui remake partiva dal film sbagliato (Il re leone → 1994 invece del 2019, La bella e la bestia → 1991 invece del 2017, La mummia → 1999 invece del 2017, Hellboy → 2004 invece del 2019); film vecchi (Bambi 1942, Cenerentola 1950, L'isola del tesoro 1950, Scanners 1981); esclusione solo per titolo, che toglieva anche i remake con lo stesso titolo (Il libro della giungla del 1967 perché l'owner ha quello del 2016); solo 5, non per voto.

Scelte dell'owner: solo film **dal 2000 in poi**; ordine per voto (R63).
- **Edge Function `tmdb-proxy`** (versione 13, pubblicata il 17/11/2026): `movie_recommendations` come `tv_recommendations` della R64 (pagine 1-2, fino a 40, `trama`, `tramaEn`, `votiTotali`), campi vecchi invariati; provato che sito vecchio e serie TV continuano a funzionare.
- `js/cinema.js`: `getSuggCinema_(titolo, annoSalvato)` sceglie tra i risultati di `search` quello con l'anno di `data_uscita` salvato (±1; prima stesso titolo e anno, poi solo anno, poi il primo). Nessuna colonna nuova. `suggCinema_`: posseduti riconosciuti per titolo **e** anno (±1; senza anno basta il titolo), film di partenza escluso per ID, `ANNO_MINIMO_SUGG_FILM_ = 2000`, `ordinaPerVotoSugg_`, 10 + "Altri N". Nuove `cardSuggCinema_` e `mostraSuggCinemaOverlay_`: trama italiana (o tradotta se TMDB la manda in inglese), generi dal `detail` solo per quelli mostrati. ＋ invariato.
- Provato con i dati veri di TMDB presi dal sito online con l'accesso dell'owner e usati in locale col codice nuovo: Il re leone parte dal 2019 (fra i suggerimenti anche Mufasa), La bella e la bestia dal 2017, La mummia dal 2017, Hellboy dal 2019 (e propone l'Hellboy del 2004, che l'owner non ha), Il libro della giungla dal 2016, Lucy (Upgrade 7.5, Serenity, Limitless, Looper...; niente Terminator 1984 né Scanners 1981). PC e telefono.


## Richiesta 66 — Piattaforme di streaming per serie TV e film, con filtro (patch v1.2.0)
Richiesta dell'owner del 17/11/2026: mostrare su serie TV e film la piattaforma di streaming e poter filtrare per piattaforma. Valutazione fatta prima sul sito di TMDB ("Dove guardare", Italia) per 12 sue serie: TMDB (dati JustWatch) dà le piattaforme per paese con i loghi, **solo la situazione di oggi senza storico**; molte varianti dello stesso servizio ("Prime Video with Ads", "HBO Max Amazon Channel", "Paramount Plus Apple TV channel").

Scelte dell'owner: **logo + nome**, in una **riga sotto il titolo**; se cambia piattaforma **rimpiazza** (si mostra dove si trova oggi); per **tutti i film** (non solo quelli in streaming); filtro per piattaforma in Serie TV e Cinema.
- **Database**: migrazione `piattaforme_streaming`: `serie_tv.piattaforme` (jsonb `[{nome, logo}]`) e `piattaforme_agg` (timestamptz); `cinema.tmdb_id` (integer), `piattaforme`, `piattaforme_agg`. Provata in un DO annullato, applicata, advisor senza avvisi nuovi.
- **`tmdb-proxy`** (versione 14): action `watch_providers` (`tipo` tv/movie, fino a 25 ID): solo abbonamento e gratis (`flatrate`, `free`, `ads`) dell'Italia, varianti riunite ("with Ads", "Amazon Channel", "Apple TV Channel"...) e nomi italiani comuni (Prime Video, Disney+, Paramount+...), logo 45 px, ordine di priorità TMDB. Action `movie_match` (fino a 20 film): ID TMDB da titolo + anno (±1), solo abbinamenti sicuri (stesso titolo italiano o originale). `detail` ora restituisce anche l'`id`.
- `js/serie-tv.js`: blocco "PIATTAFORME DI STREAMING" con le funzioni comuni (`htmlPiattaforme_`, `piattaformeDaAggiornare_` ogni 7 giorni, `chiediPiattaforme_`, `aggiornaMenuPiattaforme_`, `passaFiltroPiattaforma_`) e `aggiornaPiattaformeSerieTv_`: all'apertura della sezione e dopo un salvataggio, le serie mai controllate o controllate da più di 7 giorni ricevono le piattaforme di oggi a gruppi di 25, salvate nel DB, e la lista si aggiorna da sola. Riga piattaforme sotto il titolo; filtro `filterPiattaformaSerieTv` ("Tutte", ogni piattaforma con il numero di serie, "Nessuna piattaforma").
- `js/cinema.js`: `tmdb_id` salvato quando si aggiunge un film da TMDB; `aggiornaPiattaformeCinema_`: per i film senza ID prima `movie_match` (chi non si trova con certezza resta senza piattaforma e si riprova dopo 7 giorni), poi le piattaforme a gruppi di 25. Riga sotto il titolo nei quattro elenchi, filtro `filterPiattaformaCinema`.
- `index.html`: i due menu del filtro e la scritta "Piattaforme: dati JustWatch" (citazione obbligatoria per i termini TMDB). `css/style.css`: blocco "PIATTAFORME DI STREAMING" (logo 16 px).
- Riempimento iniziale: automatico alla prima apertura di Serie TV e Cinema dopo la pubblicazione (tutte le righe hanno `piattaforme_agg` vuoto).
- **Prova con i dati veri** (accesso dell'owner, solo letture): 85 serie, 83 con almeno una piattaforma (70 con una sola); **260 film su 260 abbinati** a TMDB con `movie_match`, 211 con almeno una piattaforma; molti film su 4-5 servizi. Dopo la prova l'owner ha scelto: **al massimo 3 piattaforme + "+N"** (le altre nel suggerimento e, toccando, in un avviso) e **solo i servizi principali** (Netflix, Prime Video, Disney+, HBO Max, NOW, Sky Go, Paramount+, Apple TV, Timvision, Infinity, Infinity+, RaiPlay, Rakuten TV, MGM+, Lionsgate+), niente canali minori (Eagle Magic, Anni Duemila, Cine Comico, Superfresh, JustWatch TV Free, Far East). `tmdb-proxy` versione 15 con l'elenco dei servizi principali. Sul telefono il menu del filtro è a tutta riga.

## Richiesta 67 — Menu a tendina con le voci illeggibili (nessuna patch notes: ritocco minore)
Segnalazione dell'owner del 17/11/2026 (screenshot del filtro piattaforme in Serie TV, Chrome su PC): aprendo un menu a tendina le voci compaiono su sfondo grigio chiaro con il testo bianco, quasi illeggibili; succede in tutti i menu del sito.
**Causa**: con lo stile vetro (v1.1.0) i menu hanno lo sfondo semitrasparente (`rgba(0,0,0,0.22)` nei filtri, `0.25` nei moduli) e le voci (`option`) non avevano uno sfondo loro: Chrome su Windows apre l'elenco su uno sfondo chiaro e lascia il testo bianco del menu. Controllati tutti i 18 menu di `index.html` (nessun menu creato dal JS): 16 avevano lo sfondo trasparente; i due filtri del log (`log-filter-select`) erano già pieni.
- `css/style.css`: in fondo il blocco "MENU A TENDINA: VOCI LEGGIBILI": `select option, select optgroup` con sfondo scuro pieno `#1b1e30` e testo `#f2f3fa`, voci disattivate in grigio `#8a8da3`. Tocca solo l'elenco aperto: l'aspetto del menu chiuso non cambia, né su PC né su telefono (sul telefono l'elenco è quello di sistema).
- Prova in locale (PC): filtro piattaforme aperto con voci scure e leggibili, voce scelta evidenziata in blu; controllati via script tutti i 18 menu (voci scure; `inpLetturaManga`, disattivato apposta, con testo grigio).

## Richiesta 68 — Scheda di un'opera per la Dashboard personale (nessuna patch notes: il sito non cambia)
Richiesta dell'owner del 19/11/2026: nella Dashboard personale (personal-life-manager), cliccando il titolo di un'opera nel riquadro del tracker (anime, serie TV, manga in corso e "Ultime attività", quindi anche film e libri) deve aprirsi una scheda laterale con tutti i dati dell'opera. Il tracker non ha schede laterali: la scheda è costruita nella Dashboard, in sola consultazione.
**Scelte dell'owner**: la scheda mostra anche le note personali; si apre anche dalle "Ultime attività".
**Soluzione**: `tracker-feed` risponde anche a `?tipo=anime|serie|manga|film|libro&titolo=...` con la scheda di una sola opera (`supabase/functions/tracker-feed/detail.ts`, logica pura): stato personale (gli stessi colori del sito: In visione, In pari, Completato...), stato dell'opera, voto, generi, preferito/priorità, avanzamento, episodi per stagione (`episodi_anime`, `episodi_serie_tv`), note, trama (film), piattaforme, link AniList/TMDB e ultime 10 attività di quell'opera. L'opera si cerca per titolo, come fanno `log_attivita.id_titolo` ed `episodi_*`. Stesso token del riassunto, solo `select`, filtro sul proprietario. La Dashboard la chiede solo al clic e non la salva.
**File toccati**: `supabase/functions/tracker-feed/index.ts`, `detail.ts` (nuovo), `detail.test.ts` (nuovo); skill `lavoro-tracker`.
**Prove**: `node --test` (14 test verdi, 6 nuovi); select provate sul database vero in sola lettura (tutte le colonne esistono); scheda vista nella Dashboard in locale con dati finti, su PC e telefono.

## Richiesta 69 — Nuova pagina di accesso comune ai progetti personali (patch v1.2.1)
Richiesta dell'owner del 30/11/2026: uniformare la pagina di accesso di tutti i suoi progetti personali prendendo spunto da quella di un sito del lavoro: a sinistra un pannello colorato con un piccolo riassunto di cosa fa il sito, a destra l'accesso (qui email e password).
**Scelte dell'owner**: anteprime per gli 8 siti; per il tracker ha chiesto di riscrivere i tre punti del pannello (Anime e serie TV, Manga e libri, Cinema e voti). Sito solo scuro: niente pulsante sole/luna.
**Soluzione**: `#loginOverlay` resta il contenitore che `config-auth.js` mostra e nasconde (`style.display` `flex`/`none`); dentro c'è la pagina `.accesso` (pannello viola con titolo, tre punti numerati e filigrana 🎮; a destra il riquadro di vetro con gli stessi id del modulo: `loginForm`, `loginEmail`, `loginPassword`, `loginMostraPw`, `loginError`, `loginSubmitBtn`). Tolte le cinque icone che galleggiavano. Su telefono il pannello sta sopra e l'accesso sotto; `align-items: flex-start` sull'overlay fa crescere e scorrere la pagina quando è più alta dello schermo (prima il pannello veniva tagliato). Il blocco CSS `accesso-*` è lo stesso in tutti i progetti personali, con i colori nelle variabili `--accesso-*`.
**File toccati**: `index.html`, `css/style.css` (blocco "PAGINA DI ACCESSO" al posto di "NUOVO STILE VETRO — LOGIN"), `js/libri-patch.js` (patch notes 1.2.1); skill `lavoro-tracker`.
**Prove**: server locale su una porta senza sessione (8767), PC 1366 e telefono 375: pannello, riquadro, occhio della password e scorrimento su telefono.

## Richiesta 70 — Giochi da tavolo, solo per Yuri (patch v1.2.2)
Richiesta dell'owner del 28/11/2026: una sezione "Giochi da Tavolo" visibile **solo all'account di Yuri** (secondo utente, id `b3f56ab6-...`).
**Scelte di Yuri (tramite l'owner)**: campi titolo, copertina (**solo se arriva dall'API**: niente immagini a mano), numero di giocatori, durata, età, stato (Posseduto / Da comprare / Prestato). Niente storico delle partite. Espansioni come **righe a parte collegate al gioco base**, con filtro Giochi / Espansioni. Riga uguale a quella dei Libri.
**Fonte dati: BoardGameGeek XML API2.** Dal 2025 serve un'applicazione registrata (gratis per uso non commerciale): l'owner l'ha registrata su boardgamegeek.com/applications ("NERD.TRACKER board games", pubblica perché il repository è pubblico, non commerciale) e ha messo il token nel secret Supabase `BGG_TOKEN`. I termini chiedono chiamate dal server con i dati salvati, il logo "Powered by BGG" con link e nessuna modifica dei dati. Wikidata scartato: circa 5.400 giochi, pochi con i giocatori, foto di partite invece delle copertine.
- **Edge Function `bgg-proxy`** (nuova, `supabase/functions/bgg-proxy/`, verify_jwt false con controllo del login nel codice come `tmdb-proxy`): `search` (ricerca + un solo `thing?stats=1` per fino a 20 ID: copertina, giocatori, durata, età, nomi alternativi, giochi base delle espansioni; ordine: nome che corrisponde, poi i più votati su BGG) e `detail`. XML letto con `npm:fast-xml-parser`. Dominio `boardgamegeek.com` senza www, header `Authorization: Bearer`.
- **Database**: migrazione `giochi_tavolo` (titolo, tipo gioco/espansione, bgg_id, base_bgg_id, base_titolo, copertina, miniatura, giocatori, durata min/max, età, stato con CHECK, creato_il), RLS "solo le proprie righe", niente permessi per `anon`, indice unico (user_id, bgg_id) contro i doppioni. Provata in un DO annullato, applicata, advisor senza avvisi nuovi.
- `js/giochi-tavolo.js` (nuovo file, dopo `cinema.js`): lista, filtri, ordine "Giochi con le loro espansioni" (ogni espansione sotto il suo gioco base), modulo con 🔎 Cerca su BGG (riquadri con copertina; i nomi alternativi diventano bottoni per scegliere il titolo italiano, quelli con parole italiane per primi), salvataggio, modifica, eliminazione. ℹ️ apre la scheda BGG. Il gioco base di un'espansione segue il titolo scelto da Yuri se il gioco base è in lista.
- `js/config-auth.js`: `YURI_USER_ID`; `mostraApp_` mostra icona 🎲 e riquadro in Home solo a lui e mette `.con-giochi` su barra e griglia dei cataloghi (7 icone nella barra del telefono, 6 riquadri su PC largo). `js/anime-all.js` (`switchViewOra_`), `js/main.js` (genio, conteggio del riquadro, esportazione con `giochi_tavolo`). `index.html`: icona, riquadro, vista, modale, script. `css/style.css`: blocco "GIOCHI DA TAVOLO". Patch notes 1.2.2.
- **Prove**: ricerca vera dal sito online con l'accesso dell'owner (solo letture): catan, azul, ticket to ride, dixit, "coloni di catan" (trova Catan anche dal nome italiano). In locale con quei dati: ricerca, scelta di un'espansione (gioco base già in lista scelto da solo), salvataggio, lista raggruppata; PC 1024 e 1280, telefono 375; per l'owner icona e riquadro restano nascosti.

## Richiesta 71 — Bottoni di ricerca tutti "🔎 Cerca" (nessuna patch notes: ritocco minore)
Richiesta dell'owner del 01/12/2026: i bottoni che cercano i dati con le API avevano nomi diversi da sezione a sezione ("🔎 AniList" in Anime e Manga, "🔎 TMDB" in Serie TV, "🔎 Cerca su TMDB" in Cinema, "🔎 Cerca" in Libri e Giochi da Tavolo). Ora sono tutti **"🔎 Cerca"**; la fonte resta scritta nel suggerimento che compare passando sopra al bottone (aggiunto anche a quello del Cinema).
- `index.html`: bottoni di Serie TV, Anime e Manga. `js/cinema.js`: bottone del modulo Nuovo Film. Classi e colori invariati; "Salva senza TMDB" del Cinema non è una ricerca ed è rimasto.
- Prova in locale (PC): tutti e 6 i bottoni di ricerca con la scritta "🔎 Cerca", modulo Nuovo Film aperto.

## Richiesta 72 — Giochi da Tavolo: filtri Giocatori, Durata ed Età (nessuna patch notes: ritocco minore)
Richiesta dell'owner del 01/12/2026 (per Yuri): filtri per giocatori, durata, età e stato. Lo stato aveva già i suoi bottoni (Tutti / Posseduto / Da comprare / Prestato) e resta così.
**Scelte dell'owner**: tre menu a tendina nuovi; significato "si può giocare così":
- Giocatori N (1-6, "7 o più"): N è tra il minimo e il massimo del gioco;
- Durata "fino a X" (30', 1 ora, 1 ora e mezza, 2 ore): la partita più breve dura al massimo X; "Oltre 2 ore": la partita più lunga supera le 2 ore;
- Età "adatto a N anni" (6-16): età minima del gioco uguale o più bassa.
Un gioco senza quel dato non passa il filtro attivo. ↺ Reset Filtri azzera anche i tre menu.
- `index.html`: menu `filterGiocatoriGiochi`, `filterDurataGiochi`, `filterEtaGiochi`. `js/giochi-tavolo.js`: `passaFiltriNumericiGiochi_`, ascoltatori e reset. Sul telefono i menu sono a tutta riga come gli altri filtri.
- Prova in locale con 5 giochi di prova (Catan, Ticket to Ride, Dixit, Gloomhaven, uno senza dati): ogni filtro da solo e combinati danno i giochi attesi; reset; PC e telefono 375.

## Richiesta 73 — Libri: spunta "Acquistato" come nei manga (nessuna patch notes: ritocco minore)
Richiesta dell'owner del 04/12/2026: nei Libri la spunta dell'acquisto come per i manga; tutti i libri già "Letto" segnati come acquistati **senza lasciare traccia nel log della Home**.
- **Database**: migrazione `libri_acquistato`: colonna `libri.acquistato` (boolean, default false) e `update ... set acquistato = true where stato = 'Letto'`. Provata in un DO annullato: 50 righe (tutte dell'owner; Yuri non ha libri letti), `log_attivita` 726 righe prima e dopo. Nessun trigger sulla tabella `libri`: l'aggiornamento fatto dal database non scrive log. Advisor senza avvisi nuovi.
- `js/libri-patch.js`: `acquistato` letto e salvato ('Sì'/'No' come nei manga); log `ACQUISTO` (tipo LIBRO) solo quando si passa a "Sì" (nuovo libro già acquistato, modifica, bottone della lista), mai per il ritorno a "No"; `flagLibroAcquistatoSB_` + `flagAcquistoLibro` per il bottone "❌ No" della lista; filtro `currentFilterAcquistatoLibri`; contatore "Acquistati".
- `index.html`: riquadro "Acquistati", filtro "Acquisti / Sì / No", colonna "Acquistato" (sul telefono un campo della scheda), menu "Acquistato" nel modulo.
- Prova in locale con dati finti: colonna, contatore, filtro "No", bottone "❌ No" → "✅ Sì" con un solo log ACQUISTO, valore nel modulo di modifica; PC e telefono 375.

## Richiesta 74 — Collegamento con Jellyfin: coda "Da collegare" (patch v1.2.3)
Richiesta dell'owner del 04/12/2026: quando finisce un episodio o un film su Jellyfin (server sul suo PC), il tracker deve avanzare da solo; quello che non si riconosce va in una lista da gestire dentro il tracker. Il connettore è un progetto a parte, `streaming-connector` (stessa cartella dei progetti personali): brief, regole (skill `lavoro-streaming`) e codice della Edge Function stanno lì.
**Scelte dell'owner**: anime già in questo giro (si collegano una volta dalla lista, poi vanno da soli); lista dietro un pulsante "🔗 Da collegare" nella barra, accanto a Patch notes, con il numerino e visibile solo quando c'è qualcosa; opera non presente: si aggiunge come sempre dalla sua sezione e poi ↻ Riprova (niente modulo aperto dalla lista).
- **Edge Function `jellyfin-webhook`** (codice in `streaming-connector/supabase/functions/jellyfin-webhook/`, verify_jwt false): riceve gli eventi del plugin Webhook di Jellyfin (token nell'header) e li applica con le **stesse scritture del sito** (`episodi_serie_tv` / `episodi_anime`, ricalcolo di stagioni e film visti, `log_attivita`, `log_episodi`), ma con `timestamp` = orario della visione di Jellyfin. Serie TV: id TMDB della serie da `/find` sugli id IMDb/TVDB dell'episodio → `serie_tv.tmdb_id`. Film: `cinema.tmdb_id`, `data_visione` in ora italiana. Anime e film degli anime: collegamento confermato dalla lista (numerazione "stagioni" o "assoluta"; "Film N" proposto dalla collezione TMDB). Riceve anche le azioni della lista (`collega`, `ignora`, `riprova`) con l'accesso dell'owner. Usa la chiave di servizio e filtra sempre `user_id`.
- **Database** (migrazione `jellyfin_collegamenti_e_coda`, progetto streaming-connector): tabella `jellyfin_collegamenti`; colonne `motivo`, `dettaglio`, `proposta`, `opera_tipo`, `opera_titolo`, `elaborato_il` su `jellyfin_eventi`. Il sito legge solo `jellyfin_eventi` (RLS sola lettura delle proprie righe): ogni scrittura passa dalla Edge Function.
- `js/jellyfin.js` (nuovo file, dopo `main.js`): numerino (`aggiornaBadgeJellyfin`, anche al ritorno sulla scheda), finestra con gli eventi in coda raggruppati per serie o film, menu "Collega a" con le proposte già scelte, numerazione per gli anime, numero del film per i film degli anime, Ignora / Ignora sempre / ↻ Riprova; dopo un collegamento ricarica le liste e i widget della Home. `aggiornaPallinoMenu_`: il pallino del ⋯ sul telefono resta acceso anche per la coda (chiamato da `aggiornaBadgePatchNotes` in `js/libri-patch.js`).
- `index.html`: pulsante `btnJellyfin`, modale `modalOverlayJellyfin`, script. `js/config-auth.js`: `mostraApp_` chiama `aggiornaBadgeJellyfin`. `css/style.css`: blocco "DA COLLEGARE". Patch notes 1.2.3.
- **Prove**: Edge Function con `node --test` (36 test: regole del sito, serie TV, anime con collegamento e numerazione assoluta, film di un anime, Cinema, ignora sempre, dati di Yuri mai toccati). Sito in locale con dati finti (porta 8771): finestra con 3 gruppi, proposta già scelta, collega → toast e lista aggiornata, menu ⋯ e finestra sul telefono 375, PC 1280; nessun errore in console.

## Richiesta 75 — Condividi un'opera con un link (patch v1.2.4)
Richiesta dell'owner del 05/12/2026: un bottone di riga "condividi" per mandare (es. su WhatsApp) la scheda di un'opera con le sole informazioni generiche, per lui e per Yuri, in tutte le sezioni. Chi ha il tracker deve poter aggiungere l'opera dal link; chi non ha un account (la ragazza dell'owner) deve comunque vedere la scheda.
**Scelte dell'owner**: link corto con copia salvata (non tutto dentro il link); scade dopo 30 giorni; messaggio con una riga ("📚 Gabriele ti consiglia: …") e la copertina; anche per i Giochi da Tavolo (l'owner non può aggiungerli: la sezione è solo di Yuri).
- **Database**: migrazione `condivisioni`: tabella `condivisioni` (codice di 10 lettere/cifre come chiave, user_id, tipo, dati jsonb < 32 KB, creato_il, scade_il = +30 giorni), RLS "solo le proprie righe", niente permessi per `anon`. Una prima versione leggeva le schede con una funzione SECURITY DEFINER aperta ad `anon`: l'advisor la segnalava, quindi è stata tolta (migrazione `condivisioni_senza_rpc`) e la lettura pubblica passa dalla Edge Function. Prove in DO annullati (scheda valida letta, scaduta no). Advisor senza avvisi nuovi.
- **Edge Function `condivisione`** (nuova, verify_jwt false): `leggi {codice}` senza accesso, con la chiave di servizio, solo se non scaduta (codice inesistente o scaduto: 404 con messaggio); `copertina {url}` con accesso: scarica la copertina per allegarla, perché Hardcover, BoardGameGeek e altri siti non permettono al browser di leggerla (TMDB, AniList, Amazon e Wikimedia sì).
- `js/condividi.js` (nuovo, prima di `giochi-tavolo.js`): `condividiOpera(tipo, chiave)` costruisce la copia (titolo, copertina, generi, trama salvata, campi generici per tipo, piattaforme, link alla fonte; mai voto, note, preferito, priorità, acquistato, avanzamento o date di visione), la salva, cancella le proprie scadute e apre il pannello 📤 Condividi (anteprima, "📲 Condividi…" con il menu del telefono e la copertina come file, "💬 WhatsApp" con wa.me, "📋 Copia link"). Il menu del telefono parte da un tocco apposta: il browser lo permette solo subito dopo un clic. Scheda pubblica `?s=CODICE` sopra la pagina (anche sopra quella di accesso); con l'accesso: "➕ Aggiungi alla mia lista" (o "Già nella tua lista") che riusa le funzioni ＋ dei suggerimenti 💡 (anime, manga, serie TV, cinema) e i nuovi `precompilaLibroDaScheda_` / `precompilaGiocoDaScheda_`; senza accesso: "Hai il tracker? Accedi", e dopo l'accesso la scheda si riapre con il bottone.
- Bottone 📤 in tutte e 6 le liste (🔗 era già usata dalla coda Jellyfin); griglie dei bottoni allargate (anime 4 colonne, serie TV 5, manga 3). `config-auth.js`: la scheda si apre in `mostraApp_` e `mostraLogin_`. Esportazione con `condivisioni`. `css/style.css`: blocco "SCHEDE CONDIVISE". Patch notes 1.2.4.
- **Prove**: Edge Function chiamata senza accesso (codice valido/inesistente, `copertina` rifiutata senza accesso, tabella chiusa ad `anon`); in locale con dati finti: copia salvata senza dati personali per tutti e 6 i tipi, pannello, scheda pubblica vera da localhost (link inesistente) e finta (anonimo e con accesso), "Aggiungi" che apre l'import AniList del manga, modulo Libro e Gioco precompilati; PC 1440 (lista manga senza scorrimento) e telefono 375.
## Richiesta 76 — Netflix e Prime tramite Trakt (patch v1.2.5)
Richiesta dell'owner del 07/12/2026: far arrivare nel tracker anche quello che guarda su Netflix e Prime Video (da TV, tablet o PC), come già succede con Jellyfin (Richiesta 74). Netflix e Prime non hanno un accesso pubblico per altri programmi: si passa da **Trakt**. L'estensione Universal Trakt Scrobbler, nel Chrome del PC, copia su Trakt la loro cronologia (con l'ora di inizio della visione e solo sopra il 75% visto); il tracker la legge da Trakt. Codice, regole e scelte stanno nel progetto `streaming-connector` (skill `lavoro-streaming`).
**Scelte dell'owner**: estensione gratuita prima di valutare Trakt VIP; all'inizio ogni visione di Netflix e Prime si **conferma** a mano (Netflix mette in cronologia anche gli episodi solo iniziati), dopo qualche giorno di dati si decide se lasciarle andare da sole; Trakt si legge **quando si apre il tracker** (al massimo ogni 15 minuti), niente attività programmate nel database; nel registro va l'**ora di inizio** data da Netflix e Prime; collegamento e conferme nella finestra "🔗 Da collegare" (non nel menu).
- **Edge Function `jellyfin-webhook`** (v4): nuovo file `trakt.ts` e azioni `trakt` (stato del collegamento + lettura delle visioni nuove degli ultimi 30 giorni, saltata se Trakt dice che non è cambiato niente), `trakt_collega` (codice da scrivere su trakt.tv/activate, "device flow"), `trakt_scollega`, `conferma`. Le visioni di Trakt diventano righe di `jellyfin_eventi` con `fonte = 'trakt'` ed escono dalle stesse regole di Jellyfin; finché vale `TRAKT_CONFERMA` (config.ts) quelle che farebbero avanzare il tracker restano in coda con motivo `da_confermare`. Collegare a mano un anime vale anche come conferma.
- **Trakt nel 2026**: le app nuove del portale developer.trakt.tv hanno solo il Client ID (pubblico, in `config.ts`), niente Client Secret; il device flow funziona con il solo client_id (provato il 07/12/2026). L'access token dura 7 giorni e il refresh token vale una volta sola: i token stanno in `jellyfin_trakt`, tabella senza policy (la legge solo la Edge Function).
- **Database** (migrazione `jellyfin_trakt`, progetto streaming-connector): colonne `fonte`, `trakt_id` (unica per utente: la stessa visione si salva una volta), `confermato` su `jellyfin_eventi`; tabella `jellyfin_trakt`.
- `js/jellyfin.js`: riquadro "📺 Netflix e Prime (tramite Trakt)" in cima alla finestra (Collega Trakt → codice grande + link, la finestra si aggiorna da sola; poi ultimo controllo, ↻ Controlla ora, Scollega); pulsante 🔗 visibile con "!" finché Trakt è da collegare; visioni di Netflix/Prime segnate "· Netflix/Prime" con il pulsante "✔ Conferma" per serie o film; lettura di Trakt a ogni apertura del tracker e al ritorno sulla scheda (al massimo ogni 15 minuti). `index.html`: testo della finestra. `css/style.css`: `.jf-trakt`, `.jf-codice`. Patch notes 1.2.5.
- **Prove**: Edge Function con `node --test` (49 test, 13 nuovi su Trakt: collegamento, codice rifiutato, token scaduto e rinnovato, già visto, conferma con l'orario di inizio, Cinema in ora italiana, anime collegato dalla coda, niente doppioni, letture ogni 15 minuti, dati di Yuri mai toccati). Sito in locale con dati finti (porta 8771): riquadro Trakt nei tre stati, codice e link a auth.trakt.tv, conferma di un gruppo, telefono 375 e PC; nessun errore in console. Migrazione provata in un blocco annullato.
## Richiesta 77 — 🔗 sempre visibile e controllo automatico ogni 15 minuti (patch v1.2.6)
Segnalazione dell'owner del 12/12/2026: dopo un sync a mano di 3 puntate di Luther su Trakt, i Ctrl+F5 sul tracker non portavano niente. **Causa**: nessun guasto. Il tracker legge Trakt al massimo ogni 15 minuti (anche ricaricando la pagina) e l'ultima lettura era di pochi minuti prima, fatta quando le puntate non erano ancora su Trakt. Il pulsante "↻ Controlla ora", che salta il limite, sta nella finestra 🔗, ma il pulsante 🔗 si vedeva solo con qualcosa in coda: con la coda vuota non c'era modo di arrivarci.
**Scelte dell'owner** (cambiano quella del 04/12 "🔗 visibile solo quando c'è qualcosa"): pulsante 🔗 **sempre visibile** per l'owner; il tracker aperto controlla **da solo ogni 15 minuti**; il numerino rosso solo se c'è qualcosa in coda, altrimenti niente; la coda si **allunga** a ogni lettura e non viene mai rimpiazzata (già così lato Edge Function: `upsert` con `ignoreDuplicates` su `trakt_id`, un evento esce dalla coda solo con Collega/Ignora/Conferma).
- `js/jellyfin.js`: `aggiornaBadgeJellyfin` mostra sempre il pulsante all'owner e nasconde solo il numerino (`#jellyfinBadge`) quando la coda è vuota e Trakt è collegato; il pallino del ⋯ sul telefono segue il numerino. Nuovo `avviaGiroJellyfin_`: un solo `setInterval` ogni 15 minuti e 30 secondi che rilegge coda e Trakt (i 30 secondi evitano che la Edge Function, che conta i 15 minuti dal suo ultimo controllo, salti un giro su due). Funziona solo a tracker aperto: niente attività programmate nel database. `index.html`: titolo del pulsante con Netflix e Prime. Patch notes 1.2.6.
- **Prove** (locale, porta 8771, dati finti): coda vuota → 🔗 visibile senza numerino e pallino del ⋯ spento; giro con 3 visioni → numerino 3 e pallino acceso; giro successivo con altre 2 → 5 (le prime restano); giro ripetuto subito dopo → nessuna nuova chiamata a Trakt. Finestra 🔗 a coda vuota con "↻ Controlla ora" su PC 1280 e menu ⋯ del telefono 375. Nessun errore in console oltre ai 401 attesi senza login.

## Richiesta 78 — Nuova veste "Figurine", tema scuro e pulsante ⚙️ Impostazioni (patch v1.3.0)
Richiesta dell'owner del 13/12/2026: anteprime di una grafica nuova "moderna e accattivante" con le skill di web design. Tre anteprime fatte sul sito vero in locale (skill frontend-design: piano con colori, caratteri e un solo elemento forte per proposta; file in `.claude/anteprime/`, ignorata da git): A "Retino" (pagina di manga stampata), B "Sala" (cinema, scuro), C "Figurine" (album di figurine). **Scelta: C.** Insieme: tema scuro della stessa veste e un pulsante ⚙️ Impostazioni nella barra.
**Scelte dell'owner** (AskUserQuestion): ⚙️ contiene account, Patch notes, Esporta, Apri Database (solo owner) e tema; restano fuori 🔗 Da collegare ed Esci. Tema Automatico/Chiaro/Scuro, ricordato su ogni dispositivo (niente database). Sul telefono ⋯ diventa ⚙️ con lo stesso contenuto, più 🔗 ed Esci.
- **Veste**: blocco "VESTE FIGURINE" in fondo a `css/style.css`. Variabili `--fg-*` per i due temi (chiaro: carta #D7E5F6 a quadretti, notte #1E2A44, arancio #FF7A1F; scuro: lavagna #121A2C, pannello #1C2640, testo #E8EEF8) che ridefiniscono anche quelle del vetro (`--vetro-blur: none`, ombre nette). Regole tutte con `html[data-tema]` davanti, così sostituiscono il vetro senza toccarlo. Pannelli bianchi (o blu scuro) con contorno e ombra netta; elemento forte: cataloghi in Home e copertine "In corso" come figurine (bordo bianco, ombra, storte con `rotate`). Titoli Bricolage Grotesque, testo Nunito Sans (al posto di Inter, che non era usato). `--primary` diventa arancio scuro per i testi (contrasto), i riempimenti usano `--fg-arancio`. Pagina di accesso: stesso schema comune (R69) con i colori nuovi.
- **Tema**: script in `<head>` che mette `html[data-tema]` prima che la pagina si disegni (niente lampo); `js/impostazioni.js` (nuovo): `scegliTema`, segue il dispositivo in "Automatico" anche a pagina aperta, aggiorna `theme-color`.
- **⚙️ Impostazioni**: in `index.html` il pannello `#pannelloImpostazioni` dentro `#navStrumenti` (id dei bottoni invariati); su PC si apre accanto alla barra (chiude con clic fuori o Esc), sul telefono è il contenuto del foglio di ⚙️. Pallino su ⚙️ quando ci sono patch notes non lette. `main.js`: scegliere il tema non chiude il foglio.
- **Revisione** (skill ui-review): controllo automatico del contrasto di tutti i testi visibili in Home e nelle 5 liste, nei due temi; corretti verde/giallo degli stati, "Abbandonata", pillola Sala/Streaming, bottone WhatsApp. Fuoco da tastiera visibile (contorno arancio).
- **Prove** in locale con un campione dei dati veri (`finto.js`): Home, Anime, Serie TV, Manga, Libri, Cinema, moduli, patch notes, trama, ricerca globale, pannello Condividi, pagina di accesso; PC 1440 e telefono 375, chiaro e scuro.

## Richiesta 79 — ⬇️ Esporta la lista di una sezione: PDF, Excel, TXT (patch v1.3.1)
Richiesta dell'owner del 14/12/2026: in ogni sezione un pulsante "esporta" che apre una piccola finestra e scarica la lista della sezione **con i filtri attivi in quel momento**, in più formati: PDF "carino" con logo, filtri applicati e intestazioni di colonna; Excel o CSV; JSON o TXT (gli ultimi due a mia scelta).
**Scelte dell'owner** (AskUserQuestion): pulsante **nella barra dei filtri**, accanto a "↺ Reset Filtri" e al contatore; PDF **con le copertine piccole**; terzo formato **TXT** (il JSON c'è già nel backup completo di ⚙️ Esporta). Excel vero (.xlsx) invece del CSV: si apre senza problemi di accenti e colonne, con il filtro sulle intestazioni e le date vere.
- `js/esporta-vista.js` (nuovo, prima di `condividi.js`): `apriEsportaVista(sez)` per anime, serietv, manga, libri, cinema, giochi. Le `render*` delle liste salvano in `listeEsportabili_[sez]` le righe appena mostrate (filtrate e ordinate): l'esportazione non rifà il filtro. Cinema: le quattro tabelle in fila (da vedere in sala, in streaming, visti in sala, in streaming). Colonne di ogni sezione in `ESPORTA_SEZIONI_` (PDF/TXT con "8 / 11", Excel con numeri separati e Preferito). I filtri attivi si leggono dalla barra della sezione (ricerca, bottoni attivi, menu, numeri, generi) e l'ordine dal menu `sortSel*`.
- **PDF**: jsPDF 4.2.1 + jspdf-autotable 5.0.9, caricati solo al primo uso dal CDN jsdelivr con `integrity` (SRI). Caratteri del sito (Nunito Sans 400/800, Bricolage Grotesque 800) in TTF da fontsource; se non arrivano, Helvetica. Testata blu notte con il logo (`icon-192.png`) come figurina, striscia arancio, etichette dei filtri nel colore della sezione, intestazioni ripetute su ogni pagina, righe alterne, piede "Pagina N di M". A4 orizzontale, verticale per i Giochi. Colonne vuote in tutte le righe (es. Note) tolte. Lettere fuori dall'alfabeto latino dei caratteri perdono il segno (ō → o), emoji tolte.
- **Copertine nel PDF**: ritagliate 2:3 e rimpicciolite in JPEG su una tela, 6 alla volta, 10 secondi al massimo l'una (se manca, riquadro grigio). Prima `fetch` con `cache: 'no-cache'`, poi la Edge Function `condivisione` (`copertinaComeFile_`). **Trappola**: la copia in cache presa dalle `<img>` della lista non ha i permessi CORS, e Chrome la riusa anche se AniList risponde con `Vary: origin`: senza `no-cache` la richiesta fallisce (provato).
- **Excel**: SheetJS 0.20.3 (`xlsx.mini`, dal CDN ufficiale cdn.sheetjs.com con SRI). Foglio della lista con filtro automatico e larghezze, date come numero di serie Excel con formato dd/mm/yyyy, foglio "Info" con sezione, data, righe, ordine e filtri.
- **TXT**: intestazione con filtri e ordine, poi una riga numerata per opera ("Titolo — Campo: valore · ..."), note sulla riga sotto. UTF-8, fine riga Windows.
- Nome file: `nerd-tracker_<sezione>_AAAA-MM-GG.<pdf|xlsx|txt>`.
- `index.html`: pulsante `.btn-esporta-vista` nelle 6 barre filtri, script nuovo. `css/style.css`: blocco "ESPORTA LA LISTA DI UNA SEZIONE" (pulsante a pillola come Reset, finestra con i tre formati come figurine con ombra netta, una colonna sul telefono). Patch notes 1.3.1.
- `main.js` aveva già una `let esportazioneInCorso_` (backup completo): la variabile nuova si chiama `esportaVistaInCorso_`. Con file caricati come script normali, due `let` con lo stesso nome bloccano l'intero file.
- **Prove** in locale con i dati finti: PDF di Manga (42 righe, 5 pagine, note lunghe, ō ed emoji), Anime, Serie TV filtrate e Cinema; Excel di Anime e Cinema riletti con SheetJS (intestazioni, filtro A1:K7, date vere); TXT di tutte le sezioni, Giochi compresi (con due giochi finti). Finestra su PC 1440 e telefono 375, chiaro e scuro; finestra con lista vuota (bottoni spenti). Nessun errore in console.

## Richiesta 80 — Etichetta "Stagioni come…" con la piattaforma giusta (nessuna patch notes: ritocco minore)
Segnalazione dell'owner del 16/12/2026: collegando un anime visto su Netflix (The Ramparts of Ice) nella finestra 🔗, il menu della numerazione diceva "Stagioni come Jellyfin", fuorviante per episodi che arrivano da Netflix o Prime. **Causa**: l'etichetta era nata con la Richiesta 74, quando esisteva solo Jellyfin; con Trakt (Richiesta 76) non era stata aggiornata. Il funzionamento era già giusto: le stagioni di Trakt vengono da TMDB come quelle di Jellyfin.
- `js/jellyfin.js` (`renderCodaJellyfin_`): l'etichetta e il suggerimento del menu nominano la piattaforma degli episodi del gruppo: "Stagioni come Netflix/Prime" se arrivano tutti da Trakt, "Stagioni come Jellyfin" se da Jellyfin, "Stagioni come Jellyfin e Netflix/Prime" se misti. Valore inviato invariato (`stagioni`), Edge Function non toccata.
- **Prove** in locale con una coda finta (gruppo Trakt, gruppo Jellyfin, gruppo misto): tre etichette giuste, menu visibile scegliendo un anime, PC e telefono 375.

## Richiesta 81 — Collegamenti 🔗 che seguono il titolo rinominato; The Ramparts of Ice in numerazione assoluta (nessuna patch notes: modifica invisibile)
Domanda dell'owner del 16/12/2026: su Netflix la seconda stagione di The Ramparts of Ice riparte da 15 invece che da 1; crea problemi? **Sì, dall'episodio 15**. Su Trakt (id 275247) l'anime è una sola stagione da 28 episodi, quindi il 15 di Netflix arriva come S1E15. Nel tracker invece ci sono Stagione 1 (14) e Stagione 2 (13). Con il collegamento "stagioni", tutta la seconda stagione sarebbe rimasta in coda come "oltre il totale". Controllando è emerso anche un secondo problema: il collegamento puntava a "The Rampart of Ice", il titolo prima che l'owner lo rinominasse. **Causa**: `jellyfin_collegamenti.opera_titolo` è testo libero, senza chiave esterna. Le righe di `episodi_anime` seguono il titolo nuovo (ON UPDATE CASCADE), il collegamento no: alla puntata dopo l'evento sarebbe finito in coda come `collegamento_rotto`.
- **Dati** (ok dell'owner, prova annullata poi migrazione `collegamento_ramparts_of_ice_assoluta`): collegamento `serie:trakt:275247` → `opera_titolo = 'The Ramparts of Ice'`, `numerazione = 'assoluta'` (tmdb 283428). S1E15 → assoluto 15 → Stagione 2 episodio 1.
- **Database** (migrazione `collegamenti_seguono_titolo`, copia in `streaming-connector/supabase/migrations/`): trigger `collegamenti_segui_titolo` AFTER UPDATE OF titolo su `anime`, `serie_tv`, `cinema`. Funzione `interno.collegamenti_segui_titolo()` SECURITY DEFINER con `search_path` vuoto, in uno schema `interno` non esposto e senza permessi per anon/authenticated. Serve SECURITY DEFINER perché il sito può solo leggere `jellyfin_collegamenti`. Aggiorna solo i collegamenti dello stesso utente con il titolo vecchio e il tipo giusto (anime/anime_film, serie, film).
- **Prove**: in un blocco annullato, come utente `authenticated` con il token dell'owner: rinomina dell'anime → collegamento con il titolo nuovo e numerazione intatta, 2 righe di episodi seguite. Advisor di sicurezza: nessun avviso nuovo. Controllo finale: nessun altro collegamento puntava a un'opera inesistente.

## Richiesta 82 — + e − spenti mentre si salva un avanzamento (nessuna patch notes: ritocco minore)
Scelta dell'owner del 19/12/2026, tra le idee rimaste in lista: "bloccare il ➕ durante il salvataggio". **Il problema**: con due tocchi veloci su +, il secondo salvataggio partiva prima che il primo finisse. Leggeva dal database il numero vecchio, quindi un passo si perdeva e il log riceveva voci doppie: già visto il 14/11/2026 con Super Ball Girls ("3→4" e "3→5" nello stesso istante, memoria "Log: passi indietro scritti come avanzamenti"). Succedeva per i volumi dei manga e allo stesso modo per gli episodi degli anime e le stagioni delle serie TV, che leggono e riscrivono il numero sul server: il blocco vale per tutti e tre.
- `js/state-ui.js`: `avviaSalvataggioAvanzamento_()` / `chiudiSalvataggioAvanzamento_()`, un solo salvataggio di avanzamento alla volta. Mentre è in corso, `<html>` ha la classe `avanzamento-in-salvataggio`.
- `js/main.js` (`modificaVolumiLettiManga`), `js/anime-all.js` (`incrementaEpisodio`), `js/serie-tv.js` (`incrementaStagioneSerieTv`): se un salvataggio è in corso il tocco non fa niente; a salvataggio finito (anche con errore) il blocco si toglie in `.finally`.
- `css/style.css`: blocco "+ e - SPENTI MENTRE SI SALVA". Pulsanti `.episodi-btn` e ➖/➕ dei volumi a opacità 0.4 con il cursore di attesa.
- Scartata nella stessa occasione: l'anteprima di WhatsApp con la copertina. Serve un indirizzo che risponda con una pagina per ogni scheda: GitHub Pages non può, e Supabase riscrive `text/html` in `text/plain` per le Edge Function. L'unica strada sarebbe stata un Worker Cloudflare; l'owner ha scelto di lasciar perdere. Cancellati anche "prossimi episodi in uscita" e i 💡 per i Libri.
- **Prove** in locale con salvataggi finti lenti (0,6-0,8 s): tre tocchi veloci su ➕ di un manga → un solo salvataggio, poi il tocco successivo funziona; pulsanti a opacità 0.4 durante il salvataggio; episodi anime e stagioni serie TV: un tocco durante un salvataggio in corso viene ignorato, anche tra sezioni diverse. Nessun errore in console.

## Richiesta 83 — Scheda dell'opera dalla ricerca della Home (patch v1.3.2)
Richiesta dell'owner del 20/12/2026: dalla ricerca generica della Home, cliccando un titolo si deve aprire la **scheda dell'opera**, non solo la trama, per agire sull'opera senza andare nella sezione. Nella stessa occasione l'owner ha chiesto di segnare come TODO "The Space card con numero e biglietti rimasti" nel Cinema (solo informativo; memoria todo nel brain).
**Scelte dell'owner** (AskUserQuestion, skill frontend-design): **copertina come figurina a lato** (storta con `rotate`, come i cataloghi della veste Figurine), a destra titolo, stato, avanzamento con il comando più usato, sotto le stesse azioni della lista; **trama dentro la scheda, da aprire**; **🗑️ Elimina compreso**, con la conferma di sempre.
- `js/scheda-opera.js` (nuovo, dopo `condividi.js`): `apriSchedaOpera(tipo, titolo)` per anime, serietv, manga, libri, cinema. All'apertura ricarica i dati della sezione (`get*DataSB_`, più gli episodi per anime e serie TV), perché la Home non sempre li ha. Contenuto per tipo in `datiSchedaOpera_`:
  - anime: Visione, Voto (Vota/Cambia), barre Stagioni/Film, "📺 Episodi e stagioni" (`apriGestioneEpisodi`), ★ 📌 ⛔ 💡 📤, ✏️ 🗑️;
  - serie TV: Visione, Piattaforme, barra Stagioni, "📺 Episodi e stagioni", ★ ⛔ 🔄 📊 💡 📤, ✏️ 🗑️;
  - manga: Lettura, Acquistato (con "Segna come acquistato"), barra Volumi con ➖/➕, ★ 📌 💡 📤, ✏️ 🗑️;
  - libri: Stato, Saga, Acquistato, ★ 📌 📤, ✏️ 🗑️;
  - cinema: Uscita, Visto il (con "Correggi"), Piattaforme, "✅ Segna come visto" / "↩️ Segna come da vedere", "📺 Passa a streaming", 💡 📤, 🗑️ spento per i film già visti (come nella lista).
- Ogni pulsante chiama la funzione del pulsante della lista (`azioneSchedaOpera_`): nessuna logica di salvataggio nuova. Le `render*` delle cinque liste chiamano `aggiornaSchedaOpera_('<sezione>')`, così la scheda si ridisegna dopo ogni modifica; se l'opera viene eliminata la scheda si chiude. ★ e 📌 di anime e manga leggono lo stato dalle classi del pulsante (`is-favorite`, `is-priority`): la scheda passa un pulsante finto con le classi giuste e poi si ridisegna. Trovato in prova: senza questo, la stella su un'opera già preferita la rimetteva tra i preferiti.
- Trama: `<details>` chiuso, letta da `getSinossiSB_` (Cinema: `trama` del film) solo alla prima apertura; resta aperta quando la scheda si ridisegna.
- z-index 990, sotto le altre finestre (1000): modifica, episodi, voto e suggerimenti si aprono sopra la scheda. Esc chiude la scheda solo se sopra non c'è un'altra finestra aperta.
- `js/main.js`: `apriRisultatoRicercaGlobale` apre la scheda; la vecchia trama e la scheda rapida Cinema restano come riserva. `css/style.css`: blocco "SCHEDA DELL'OPERA" (sul telefono copertina più piccola e scheda in basso). Patch notes 1.3.2.
- **Prove** in locale con i dati finti: ricerca "smile" → scheda Manga; ➕ → 4/6 e scheda aggiornata; ★ e 📌 accesi e spenti due volte su manga, anime e libri (stato giusto); trama aperta che resta aperta dopo ➖; ✏️ apre la modifica sopra la scheda (z-index 1000 contro 990); Cinema "Segna come visto" (data simulata) → "Visto il 18/12/2026" e 🗑️ spento, poi "Segna come da vedere"; Anime "Episodi e stagioni" sopra la scheda, Esc non chiude la scheda sotto; Serie TV e Cinema con tutti i dati. PC 1024 chiaro e telefono 375 scuro. Nessun errore in console.

## Richiesta 84 — The Space card nel Cinema: numero e biglietti (patch v1.3.3)
Richiesta dell'owner del 20/12/2026 (segnata come TODO lo stesso giorno, fatta subito dopo la Richiesta 83): nella sezione Cinema una piccola parte con il numero della The Space card (da poter scrivere, modificare e cancellare) e i biglietti rimasti. Quando conferma la visione di un film al cinema, il tracker chiede quanti biglietti ha usato (al massimo 3 per film) e li scala; un pulsante per aggiungere biglietti quando ricarica.
**Scelte dell'owner** (AskUserQuestion): **quarto riquadro nel banner** del Cinema ("🎟️ The Space", tocca → finestra della carta); biglietti usati con **quattro pulsanti 0-3** ("0" = carta non usata); se il film torna tra i "Da vedere" **i biglietti tornano sulla carta**; ricarica a **pulsanti fissi +5 e +10** ("posso ricaricare solo scaglioni fissi da 5").
- **Database** (migrazione `the_space_card`, prova annullata prima): tabella `the_space_card` (`user_id` chiave primaria con default `auth.uid()`, `numero` testo ≤ 40, `biglietti` 0-999, `aggiornato_il`), RLS "solo le proprie righe" con `(SELECT auth.uid())`, `grant` a authenticated, niente per anon; colonna `cinema.biglietti_card` smallint 0-3 (biglietti usati per quel film, serve a restituirli). Anche Yuri può avere la sua carta. Prova come `authenticated`: carta creata e scalata, riga per un altro utente rifiutata, colonna sui film scrivibile.
- `js/the-space.js` (nuovo, dopo `cinema.js`): carica la carta con i dati del Cinema; riquadro (`renderBloccoTheSpace_`: "Aggiungi" senza carta, "N biglietti" con la carta); finestra con il numero dei biglietti grande, numero della carta, ricarica +5/+10, ✏️ Modifica (numero e biglietti, anche per correggere), 🗑️ Elimina carta con conferma. `chiediBigliettiUsati_(item)` mostra 0-3 (spenti quelli oltre i biglietti rimasti; Annulla lascia il film da vedere); `usaBigliettiTheSpace_` scala (mai sotto 0) e segna il numero sul film; `restituisciBigliettiTheSpace_` li rimette quando il film torna da vedere.
- Collegata a `toggleVisioneCinemaLista` (lista e scheda dell'opera, ora `async`) e al ✅ del riquadro "Prossimi al Cinema" della Home. Solo film **al cinema** e solo se c'è una carta salvata: per lo streaming, o senza carta, non chiede niente. Il toast dice quanti biglietti sono stati usati o restituiti e quanti ne restano.
- Backup completo (`TABELLE_ESPORTAZIONE_`) con `the_space_card`. Il numero della carta non va nelle schede condivise né nell'esportazione di sezione. `css/style.css`: blocco "THE SPACE CARD". Patch notes 1.3.3.
- **Prove** in locale con una tabella finta in memoria: riquadro "Aggiungi" → carta salvata (7) → +5 = 12; "Dune" visto con 2 biglietti → carta 10, film con 2, toast giusto; rimesso da vedere → carta 12, film 0; Annulla nella domanda → film ancora da vedere; con 1 biglietto rimasto 2 e 3 spenti, scelta 0 → carta invariata; Modifica e Elimina; senza carta nessuna domanda. PC chiaro, telefono 375 scuro (banner 2×2). Nessun errore in console.

## Richiesta 85 — Filtro Durata dei giochi: conta la partita più lunga (nessuna patch notes: ritocco minore)
Segnalazione di Yuri, riportata dall'owner il 20/12/2026: con il filtro "Fino a 1 ora" nella sezione Giochi da Tavolo comparivano anche i giochi da 60-120 minuti. **Causa**: dalla Richiesta 72, "Fino a X" guardava la partita **più breve** del gioco (60 ≤ 60, quindi passava). Per chi sceglie quanto tempo ha a disposizione, deve finire entro X anche la partita più lunga.
- `js/giochi-tavolo.js` (`passaFiltriNumericiGiochi_`): "Fino a X" ora confronta la durata **massima** (`durMax`, o la minima se il gioco ha un solo valore) con X. "Oltre 2 ore" resta com'era (durata massima sopra 120). Giocatori ed Età erano già giusti (N tra minimo e massimo; età minima ≤ N).
- **Prove** in locale con cinque giochi finti: "Fino a 30" → 20-30; "Fino a 1 ora" → 20-30, 60, 45 (solo minimo); "Fino a 1 ora e mezza" → gli stessi; "Fino a 2 ore" → in più 60-120; "Oltre 2 ore" → 90-180.

## Richiesta 86 — Accedi con Google, email e password restano (patch v1.3.4)
Richiesta dell'owner del 21/12/2026, nata in digital-brain: tutte le sue app devono autenticarsi con Google. Il tracker è l'eccezione: lo usa anche Yuri (account non Gmail), quindi **Google in più, email e password restano** ("sia user e pwd che google").
- **Google Cloud** (fatto dall'owner): progetto `nerd-tracker`, schermata di consenso External in modalità **Testing** con la Gmail dell'owner come unico utente di prova (seconda barriera: con Google entra solo lui), client OAuth "Web application" con redirect `https://jcclzcyezqbhmxptlnoo.supabase.co/auth/v1/callback`.
- **Supabase** (fatto dall'owner dalla dashboard): provider Google acceso con Client ID e secret (mai in chat né nel repository), provider Email lasciato acceso; Redirect URLs `https://djkata94.github.io/tracker-anime-manga/` e `http://localhost:8766/` (per le prove in locale).
- `index.html`: nella scheda "Accedi" il pulsante bianco "Accedi con Google" (classe comune `accesso-pulsante accesso-google`, icona Google) sopra il separatore "oppure con email" e i campi di sempre; sottotitolo "Entra con Google oppure con email e password".
- `js/config-auth.js`: `signInWithOAuth({ provider: 'google', redirectTo: origin + pathname })`; al ritorno la sessione nell'indirizzo la legge `getSession()` come sempre. Se Google o Supabase rimandano indietro un errore (es. account non tra gli utenti di prova), messaggio in `#loginError` e indirizzo ripulito.
- `css/style.css`, veste Figurine: bordo e ombra da figurina sul pulsante Google (resta bianco, come chiede Google) e separatore `.accesso-oppure`.
- **Account**: Supabase collega da solo l'identità Google all'utente con la stessa email verificata. Verificato nel database dopo la prova: sempre 2 utenti, l'owner ora ha le identità `email` e `google`; Yuri invariato.
- **Prove**: in locale su porta 8766 (PC chiaro, telefono 375 scuro); accesso Google completato dall'owner nel browser integrato, liste di sempre visibili.

## Richiesta 87 — La ricerca della Home trova anche i Giochi da Tavolo (nessuna patch notes: ritocco minore)
Segnalazione di Yuri, riportata dall'owner il 22/12/2026: la ricerca generica della Home non trova i giochi da tavolo. **Causa**: l'indice della ricerca (`getIndiceRicercaSB_`) caricava solo anime, manga, cinema, serie TV e libri; la sezione Giochi (Richiesta 70) non era mai stata aggiunta, e nemmeno la scheda dell'opera (Richiesta 83) la gestiva.
- `js/main.js`: giochi nell'indice, nei gruppi e nei risultati (stato, espansione, giocatori, durata). Un'espansione si trova anche scrivendo il nome del gioco base, come nella sezione. I giochi si aprono con l'**id** (`chiave`), non con il titolo: due giochi possono avere lo stesso nome.
- `js/scheda-opera.js`: tipo `giochi` con stato, gioco base, giocatori, durata, età e le azioni della lista (ℹ️ BoardGameGeek, 📤, ✏️, 🗑️). Niente riga Trama. Cercato per id in `operaScheda_`.
- `js/giochi-tavolo.js`: la lista ridisegna la scheda aperta; dopo un salvataggio o un'eliminazione l'indice della ricerca si ricarica (come già per i Libri). `js/config-auth.js`: il testo del campo cita i giochi solo per Yuri. `css/style.css`: colori del gruppo e della scheda.
- Visibilità: i giochi compaiono solo a Yuri perché la RLS restituisce solo le proprie righe.
- **Prove** in locale con la sessione finta di Yuri: "catan" → due giochi omonimi e l'espansione; aperto quello giusto fra gli omonimi; Invio da tastiera; modifica sopra la scheda; eliminazione → scheda chiusa e gioco sparito dalla ricerca; i manga si trovano come prima. PC chiaro, telefono 375 scuro.

## Richiesta 88 — Aggiorna tutte (Serie TV): saltate le stagioni con 0 episodi (nessuna patch notes: ritocco minore)
Richiesta dell'owner del 22/12/2026: "🔄 Aggiorna tutte" proponeva anche le stagioni solo annunciate, con 0 episodi su TMDB (es. Fallout 3, Alex Cross 3), inutili. Salvarle era anche dannoso: l'aggiornamento cerca solo stagioni con un numero **maggiore** di quelle già salvate, quindi una stagione salvata a 0 episodi non sarebbe più stata aggiornata.
- `js/serie-tv.js`: `nuoveStagioniTMDB_(stagioni, maxSalvata)`, usata da "Aggiorna tutte" e dal 🔄 di riga. Si ferma alla prima stagione senza episodi, così quella saltata verrà trovata quando TMDB avrà gli episodi. Il riepilogo dice quante ne ha saltate; il 🔄 di riga avvisa che la stagione è annunciata ma senza episodi. Non toccata la finestra "Nuova Serie TV", dove le stagioni si spuntano a mano.
- **Limite noto, non toccato**: il numero di episodi di una stagione già salvata non viene mai riletto da TMDB. Se cambia prima dell'uscita va corretto a mano.
- **Prove** in locale con risposte TMDB finte: stagione a 0 saltata, Ballard 2 (8) e The Rookie 9 (18) proposte, stagione piena dopo una vuota non proposta, nessuna novità → pulsante spento; 🔄 di riga negli stessi casi.

## Richiesta 89 — Aggiorna tutte (Serie TV) controlla anche gli episodi delle stagioni salvate (patch v1.3.5)
Richiesta dell'owner del 22/12/2026, seguito della 88: gli episodi di una stagione annunciata (es. Ballard 2, 8 episodi nel 2027) possono cambiare prima dell'uscita, ma il tracker non rileggeva mai il totale di una stagione già salvata. Con un totale troppo basso le puntate in più finivano nella coda 🔗 come "oltre il totale".
- `js/serie-tv.js`: `totaliCambiatiTMDB_` confronta le stagioni salvate con TMDB; la finestra mostra "Stagione 2 — da 8 a 10 episodi" con la spunta, niente cambia da solo. Le vecchie stagioni già viste per intero sono proposte **senza spunta** (di solito divisione diversa o correzione a mano). Mai proposto un totale più basso degli episodi già visti; il controllo si ripete sui dati freschi al salvataggio. Solo le serie non concluse, come prima. Il 🔄 di riga cerca ancora solo stagioni nuove.
- **Corretto anche**: i titoli con l'apostrofo o le virgolette finivano nella spunta con una barra in più (`L\'...`), quindi il salvataggio non trovava la serie. Ora sono scritti come attributo HTML.
- `index.html`: titolo "Novità da TMDB" e pulsante "Applica selezionate". Patch notes 1.3.5.
- **Prove** in locale con un database finto in memoria: 8→10, stagione nuova su "L'amica geniale", titolo con virgolette, stagione vista proposta senza spunta e non toccata, totale sotto i visti non proposto, serie abbandonata, secondo giro senza doppioni.

## Richiesta 90 — Ricerca della Home sempre aggiornata (nessuna patch notes: ritocco minore)
Richiesta dell'owner del 22/12/2026: un anime, un manga, una serie TV o un film appena aggiunto si trovava nella ricerca della Home solo ricaricando la pagina. **Causa**: l'indice dei titoli si caricava una volta sola; solo Libri e Giochi lo azzeravano dopo un salvataggio.
- `js/main.js`: `azzeraIndiceRicerca_()` butta l'indice; la ricerca successiva lo rilegge. Chiamata al ritorno in Home (`js/anime-all.js`, `switchView`), alla chiusura della scheda dell'opera (`js/scheda-opera.js`) e nei salvataggi di Libri e Giochi. Scelta al posto di un azzeramento in ogni salvataggio: la ricerca esiste solo in Home, e così non si può dimenticare un punto nuovo.
- Un caricamento già partito quando l'indice viene azzerato non conta più (`ricercaGlobaleGiro_`). A fine caricamento si cerca il testo scritto in quel momento, non quello di quando era partito. Se il caricamento fallisce, la ricerca dopo riprova da sola (prima restava vuota fino al ricaricamento).
- **Prove** in locale: opere aggiunte nelle quattro sezioni e trovate al ritorno in Home; eliminazione dalla scheda; indice riusato tra due ricerche di fila; testo cambiato durante un caricamento lento; azzeramento a caricamento in corso; rete assente e poi tornata.

## Richiesta 91 — Le finestre si aprono sempre dall'alto (nessuna patch notes: ritocco minore)
Segnalazione di Yuri, riportata dall'owner il 23/12/2026: dopo aver salvato un libro, riaprendo ＋ la finestra era ancora in fondo e per cercare un altro libro bisognava risalire. **Causa**: il browser ricorda lo scorrimento di un elemento nascosto e lo ripropone quando torna visibile. Succedeva in aggiunta e modifica di Anime, Serie TV, Manga e Libri (Cinema e Giochi ci stavano interi nella prova, ma il difetto era lo stesso).
- `js/state-ui.js`: `finestraInCima_` e un solo osservatore su tutte le `.modal-overlay`: quando una passa da chiusa ad aperta, lei e i suoi elenchi interni tornano in cima. Scelto al posto di una riga in ogni funzione di apertura: vale anche per le finestre create dal JS e per quelle future. Se la finestra è già aperta e viene ridisegnata, lo scorrimento resta dov'è.
- Finestre fuori da `.modal-overlay`, sistemate a mano: trama e ricerca AniList (`js/main.js`), trama del film (`js/cinema.js`), elenco Patch notes (`js/libri-patch.js`).
- **Prove** in locale: ＋ e ✏️ delle sei sezioni su telefono 375, con e senza la correzione; ＋ di Anime, Serie TV, Manga e Libri su PC; tutte le 13 finestre di `index.html` allungate apposta; una finestra creata dopo il caricamento; ridisegno a finestra aperta.

## Richiesta 92 — Stagione aggiunta a un'opera già vista tutta: resta da vedere (nessuna patch notes: ritocco minore)
Segnalazione dell'owner del 25/12/2026: aggiunta a mano la terza stagione di The Apothecary Diaries (2 viste su 2), nel log è comparsa una "↩️ Correzione: tornato a 2 stagioni". **Causa**: in modifica la spunta "già visto per intero" nasce accesa se l'opera è vista tutta. Portando le stagioni da 2 a 3 la spunta valeva anche per la nuova, senza conferma: si scriveva 3/3, poi il ricalcolo dagli episodi (stagione 3 senza totale) tornava a 2 e lo leggeva come un passo indietro. **Caso peggiore**, stessa causa: se il totale della stagione nuova era già noto (ricerca AniList o TMDB nella finestra), la stagione veniva segnata tutta come vista, anche nelle Serie TV.
- `js/anime-all.js`, `js/serie-tv.js`: se si aggiungono stagioni (o film, negli anime) a un'opera già vista tutta, la spunta ereditata non vale per le nuove, che restano da vedere. Se la spunta viene tolta e rimessa a mano (`dataset.toccato`) vale per tutto, con la solita conferma.
- `js/anime-all.js`: `ricalcolaSincronizzaELoggaSB_(titolo, senzaLog)`. Con "già visto per intero" il ricalcolo non scrive nel log: con una stagione senza totale nasceva la stessa finta Correzione. I passi indietro veri (➖) si scrivono come prima. La Edge Function `jellyfin-webhook` non cambia: non usa la spunta.
- **Database** (ok dell'owner, prova annullata prima): cancellata la sola voce sbagliata, id 1113 di `log_attivita`. Le stagioni e gli episodi erano già giusti.
- **Prove** in locale con un database finto in memoria (`.claude/anteprime/memoria.js`), 13 casi: stagione aggiunta con e senza totale, film aggiunto, spunta rimessa a mano, spunta su opera non finita, totale ignoto, solo note, anime nuovo già visto, le stesse cose per le Serie TV, passo indietro vero.

## Richiesta 93 — Voto chiesto anche per gli anime finiti da Trakt o Jellyfin (nessuna patch notes: ritocco minore)
Segnalazione dell'owner del 25/12/2026: finito The Ramparts of Ice tramite Trakt, la finestra del voto non si è aperta. **Causa**: si apriva solo premendo ＋ nel sito (`incrementaEpisodio`); gli episodi segnati dalla Edge Function `jellyfin-webhook` non passano di lì.
- `js/jellyfin.js`: `chiediVotoAnimeCollegati_`, chiamata a ogni controllo della coda (apertura, ritorno sulla scheda, ogni 15 minuti, dopo una lettura di Trakt o un'azione in 🔗). Prende gli anime avanzati dalla funzione negli ultimi 30 giorni (`jellyfin_eventi`, stato `applicato`, tipi `anime` e `anime_film`): se uno è Concluso, visto tutto e senza voto, apre la finestra di sempre. Se ce n'è un'altra aperta riprova ogni 10 secondi. Più anime: uno dopo l'altro.
- Chiusa senza votare (Salta, Annulla o ×), per quell'anime non si ripresenta più **su quel dispositivo** (`localStorage` "nt-voti-saltati"), salvo stagioni o film nuovi. Vale anche quando si apre dal ＋. Il voto resta possibile da "Vota" nella lista.
- `js/anime-all.js`: `votoAnimeAutomatico` distingue la finestra aperta da sola da quella del pulsante. `index.html`: suggerimento del pulsante Salta. Solo owner, come tutta la parte 🔗. La Edge Function non cambia.
- **Prove** in locale con il database in memoria: apertura, Salta, ricontrollo, stagione nuova, voto e secondo anime in fila, titolo con apostrofo e virgolette, altra finestra aperta, apertura manuale; esclusi in corso, a metà, già votati, abbandonati, eventi vecchi, anime mai passati da Trakt o Jellyfin. Telefono 375.

## Richiesta 94 — Riquadro Tracker della Dashboard: nuovo tentativo sulle letture rifiutate (nessuna patch notes: non riguarda il sito)
Trovato il 26/12/2026 controllando la Dashboard dell'owner: `tracker-feed` rispondeva 500 quasi una volta su due (29 su 63 in 24 ore). **Causa**: Supabase rifiutava a caso con 401 circa il 6% delle letture della funzione (30 su 469), mentre le altre, partite nello stesso istante con la stessa chiave, passavano. Le letture sono sette insieme: ne bastava una per far fallire tutto. Il sito non aveva letture rifiutate. Il motivo dei 401 dentro Supabase non è noto.
- `supabase/functions/tracker-feed/retry.ts`: dopo un 401 riprova fino a due volte (250 e 750 ms), solo per GET e HEAD, e scrive nel log della funzione il motivo dato da Supabase. Gli altri errori e i controlli di accesso non cambiano. Collegato in `index.ts` con `global.fetch`.
- **Prove**: 17 test con `node --test`. Pubblicata come versione 6, `verify_jwt: false` come prima.

## Richiesta 95 — Catalogo Film, titoli del log cliccabili, note ed Elimina nella scheda (patch v1.3.6)
Quattro richieste dell'owner del 29/12/2026, in un'unica patch.
- **Nome della sezione**: "Film al Cinema" non andava più bene, c'è anche lo streaming. Scelta dell'owner: "Catalogo Film", come Catalogo Anime e Catalogo Serie TV. Titolo della sezione, bottone della Home ed esportazione dicono "Catalogo Film"; barra, filtro ed etichette del log, ricerca, scheda dell'opera, "Prossimi al cinema", menu di 🔗, messaggio del reset filtri dicono "Film". Aggiornati anche la finestra "Nuovo Film", i testi di Home e pagina di accesso e il `manifest.json`. "Al cinema" resta dove si parla davvero della sala. Nomi interni (`cinema`, `cinemaView`, tipo `CINEMA` nel log) invariati.
- **Contatori** (scelta su anteprima: totale + dettaglio): Da vedere e Visti con il totale e sotto "in sala" e "in streaming". Tolto il riquadro "In Streaming". `js/cinema.js`, classe `.stat-dettaglio`.
- **Log della Home**: il titolo apre la scheda dell'opera (clic o tastiera), `LOG_TIPO_SCHEDA_` in `js/main.js`. Se l'opera è stata eliminata o rinominata dopo quella voce (26 righe su 838 a oggi) compare un avviso e la scheda si chiude (`apriSchedaOpera`).
- **Scheda dell'opera** (`js/scheda-opera.js`): blocco "Note" da aprire come la trama, solo se ci sono note; `noteScheda_` tiene solo testo e link http. I film e i giochi non hanno il campo note. Il cestino ora è "🗑️ Elimina"; Modifica ed Elimina restano a destra anche quando vanno a capo.
- **Prove** in locale con dati finti: scheda aperta dal log per i cinque tipi, da tastiera, chiusa durante il caricamento, opera inesistente, nota con link e HTML, contatori con film misti. PC in chiaro e telefono 375 in scuro.

## Richiesta 96 — Scheda dell'opera: pulsanti in griglia (nessuna patch notes: ritocco minore)
Segnalazione dell'owner del 29/12/2026, dopo la Richiesta 95 (confermata): con la scritta "Elimina" i pulsanti andavano su due righe, con Modifica ed Elimina isolati a destra. Scelta su anteprima: griglia di pulsanti larghi uguali, Modifica ed Elimina per ultimi.
- `css/style.css`: `.scheda-opera-azioni` è una griglia. PC: 4 colonne (3 per Manga e Libri, che hanno 6 e 5 pulsanti; i Film ne hanno 3 e riempiono la riga). Telefono: 2 colonne, pulsanti alti 44 px.
- `js/scheda-opera.js`: tolto il segnaposto vuoto accanto a "Chiudi" nel messaggio di errore.
- **Prove**: tutte e sei le sezioni a 1280, 375 e 360 px, nessuna scritta tagliata. Schermate in chiaro (PC) e scuro (telefono).

## Richiesta 97 — Skill per controllare gli stati degli anime (nessuna patch notes: non riguarda il sito)
Richiesta dell'owner del 29/12/2026, dopo la verifica a mano dei 196 anime: rifarla nel tempo senza ripartire da zero. Scelta: una skill in chat invece di un pulsante nel sito, perché i casi dubbi chiedono ricerche e decisioni sue. Il promemoria mensile è rimandato.
- `.claude/skills/stati-anime/`: `SKILL.md` con la leggenda, la forma delle note e la procedura; `strumenti/stati.js` legge da AniList opera originale, seguiti e annunci e stampa solo le novità rispetto all'ultimo controllo accettato. Non scrive nel database.
- I dati (lista, collegamenti ad AniList, ultimo controllo) stanno in `.claude/stati-anime/`, fuori dal repository pubblico.
- **Prove**: controllo vero su 193 anime in 54 secondi (gli altri 3 si guardano sul web); su una copia: manga finito, stagione annunciata, data cambiata, stato sbagliato, anime aggiunto e tolto, eccezione accettata e lasciata in sospeso, id inesistente, comandi errati.

## Richiesta 98 — Esporta dei film: scelta di stato e dove (patch v1.3.7)
Segnalazione dell'owner del 01/01/2027: non si potevano esportare solo i film da vedere in streaming. **Causa**: `listeEsportabili_.cinema` unisce i quattro elenchi (da vedere e visti, sala e streaming) e i pulsanti Sala/Streaming della pagina cambiano solo quello che si vede.
- Scelta dell'owner su anteprima: due gruppi di pulsanti nella finestra Esporta, **Stato** (Tutti, Da vedere, Visti) e **Dove** (Tutti, Sala, Streaming). Scartati: quattro gruppi da spuntare, seguire la pagina. Si apre sempre su Tutti, come prima.
- `js/esporta-vista.js`: campo facoltativo `scelte` in `ESPORTA_SEZIONI_` (oggi solo `cinema`). Conteggio e pulsanti si aggiornano a ogni scelta; la scelta finisce tra i filtri scritti nel file e nel nome del file (`nerd-tracker_cinema_da-vedere_streaming_...`). Si somma ai filtri della pagina.
- `css/style.css`: classi `.esporta-scelt*` ed `.esporta-voce`.
- **Prove** in locale con dati finti: le nove combinazioni, TXT, Excel e PDF, scelta vuota, filtro della pagina attivo, riapertura su Tutti, altre cinque sezioni invariate. PC 1280 chiaro e scuro, telefono 375 scuro e larghezza 340.

## Richiesta 99 — Niente film doppi (patch v1.3.8)
Segnalazione dell'owner del 01/01/2027: nell'export di Yuri c'erano due "Obsession". **Causa**: `cinema` era l'unica lista senza controllo (anime, manga, libri e serie TV hanno il titolo unico per utente, i giochi l'id BGG). In più le azioni sui film lavorano per titolo: eliminandone uno, Yuri li aveva persi tutti e due.
- `js/cinema.js`: prima di salvare, `trovaFilmDoppione_` confronta con la lista fresca per ID TMDB e per titolo (senza maiuscole, accenti e punteggiatura). Film già presente: avviso con il punto in cui si trova. Film diverso con lo stesso titolo (ID diversi o anni lontani più di 1): propone "Titolo (anno)". Un secondo clic durante il salvataggio non fa niente.
- Database: migrazione `cinema_titolo_unico_per_utente`, vincolo `cinema_titolo_user_key` su (titolo, user_id). Nessun doppione presente al momento dell'applicazione. Advisor di sicurezza senza novità.
- **Prove** in locale con il database in memoria: 16 casi (stesso film in streaming, maiuscole, accenti, stesso ID con altro titolo, remake accettato e rifiutato, righe senza ID o anno, titoli giapponesi, doppio clic, errori di rete e del database). Vincolo provato nel database con una transazione annullata.

## Richiesta 100 — Film non più in sala: proposta di passaggio allo streaming (patch v1.3.9)
Richiesta dell'owner del 01/01/2027: controllare se i film da vedere sono ancora in sala, oppure spostarli dopo un mese. Scartato il controllo della programmazione: nessuna fonte gratuita e ufficiale per i cinema italiani, e l'elenco "ora al cinema" di TMDB è calcolato dalle date di uscita. Il mese regge sui suoi dati: di 241 film visti in sala, mediana 4 giorni dall'uscita, solo 4 oltre i 30.
- **Scelte dell'owner**: 30 giorni dall'uscita **oppure** film già su una piattaforma (dato della Richiesta 66); il sito **chiede prima**, niente spostamenti da solo.
- `js/cinema.js`: `chiediFilmScaduti_`, chiamata all'apertura della sezione dopo l'aggiornamento delle piattaforme. Finestra "Ancora in sala?" con "In streaming", "Lascia in sala" e, con più film, "Sposta tutti". Non si apre sopra altre finestre né fuori dalla sezione; chiusa senza scegliere, ricompare al caricamento successivo del sito. I film senza data di uscita non vengono mai proposti.
- Database: migrazione `cinema_sala_chiedi_dal`, colonna `cinema.sala_chiedi_dal` (data): "Lascia in sala" la porta a oggi + 30. Lo stesso per un film messo in sala quando è uscito già da un mese (es. torna al cinema).
- `css/style.css`: classi `.film-scadut*`, sulla cornice della The Space card.
- **Prove** in locale con il database in memoria: limite dei 29 e 30 giorni, film futuri anche se già su una piattaforma, senza data, visti, in streaming, rimandati, titoli con virgolette, sposta, lascia, sposta tutti, chiusura, errore di rete e nuovo tentativo, film aggiunti vecchi e recenti. PC 1280 chiaro, telefono 375 scuro.
