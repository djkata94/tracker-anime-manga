---
name: lavoro-tracker
description: Procedura e regole di Gabriele per ogni modifica a NERD.TRACKER (tracker-anime-manga) - file, encoding, stile vetro, database Supabase, prove in locale, tracciamento (guida + patch notes), commit e pubblicazione su GitHub Pages. Da usare SEMPRE prima di modificare file del sito, toccare il database o pubblicare, anche per un ritocco piccolo.
---

# Lavorare su NERD.TRACKER

Regole decise con Gabriele (l'owner) nel tempo. Valgono per ogni modifica, anche piccola.
Se una regola qui è in conflitto con una richiesta esplicita di Gabriele, vale la richiesta.

## Il progetto in breve

- Sito statico senza build: `index.html`, `css/style.css` e 15 file JS caricati in quest'ordine:
  `state-ui`, `anime-all`, `serie-tv`, `manga`, `libri-patch`, `cinema`, `the-space`,
  `esporta-vista`, `condividi`, `scheda-opera`, `giochi-tavolo`, `main`, `jellyfin`,
  `impostazioni`, `config-auth`.
- **The Space card** (Richiesta 84, `js/the-space.js`): tabella `the_space_card` (una riga per
  utente: `numero`, `biglietti`) e colonna `cinema.biglietti_card` (0-3, biglietti usati per quel
  film). Ogni punto che segna un film **al cinema** come visto deve chiedere i biglietti con
  `chiediBigliettiUsati_` e scalarli con `usaBigliettiTheSpace_`; rimetterlo da vedere li
  restituisce con `restituisciBigliettiTheSpace_`. Oggi lo fanno `toggleVisioneCinemaLista`
  (lista e scheda dell'opera) e il ✅ di "Prossimi al Cinema" in Home: un punto nuovo va
  collegato allo stesso modo. Ricarica solo +5 e +10 (scaglioni della carta). Il numero della
  carta è un dato personale: mai nelle schede condivise né nell'esportazione di sezione.
- **Film non più in sala** (Richiesta 100, `chiediFilmScaduti_` in `js/cinema.js`): dopo 30 giorni
  dall'uscita o se già su una piattaforma si propone lo streaming; l'owner vuole che il sito
  **chieda prima**, mai spostamenti da solo. Non esiste una fonte gratuita della programmazione.
- **Un titolo = una sola riga** in ogni lista (i film dalla Richiesta 99): le azioni lavorano per
  titolo, due righe uguali verrebbero modificate o eliminate insieme. Una tabella nuova vuole il
  vincolo unico (titolo, user_id) e un avviso chiaro al salvataggio.
- **Scheda dell'opera** (Richiesta 83, `js/scheda-opera.js`): si apre dalla ricerca della Home.
  Ogni pulsante chiama la funzione del pulsante della lista (`azioneSchedaOpera_`); le `render*`
  delle liste chiamano `aggiornaSchedaOpera_('<sezione>')` per ridisegnarla. **Un'azione nuova
  sulle righe di una lista va aggiunta anche in `datiSchedaOpera_` e `azioneSchedaOpera_`.**
  ★ e 📌 di anime e manga leggono lo stato dalle classi del pulsante (`is-favorite`,
  `is-priority`): la scheda passa un pulsante finto con le classi giuste. La scheda sta a
  z-index 990, sotto le altre finestre (1000), così modifica, episodi e voto si aprono sopra.
  I giochi da tavolo si cercano e si aprono per **id**, non per titolo (Richiesta 87). Una sezione
  nuova va aggiunta anche alla ricerca della Home (`getIndiceRicercaSB_`, gruppi, etichette) e a
  `SCHEDA_TIPI_`.
  Sono script normali: due `let`/`const` globali con lo stesso nome in file diversi bloccano
  l'intero file caricato dopo. Prima di un nome globale nuovo, cercalo in tutti i JS.
- **Finestre sempre dall'alto** (Richiesta 91): ogni finestra si apre in cima. Per le
  `.modal-overlay` ci pensa l'osservatore in `js/state-ui.js`; una finestra fatta in altro modo
  deve chiamare `finestraInCima_(overlay)` all'apertura.
- **La sezione dei film si chiama "Catalogo Film"**, "Film" nella barra e nelle etichette (Richiesta 95).
  "Al cinema"/"in sala" si scrive solo per la sala, mai per la sezione. I nomi interni restano
  `cinema`. I titoli nel log della Home aprono la scheda: un tipo nuovo del log va aggiunto a
  `LOG_TIPO_SCHEDA_` (`js/main.js`).
- **⬇️ Esporta di sezione** (Richiesta 79, `js/esporta-vista.js`): pulsante nella barra filtri di
  ogni lista; scarica PDF, Excel o TXT delle righe mostrate. Ogni `render*` di lista scrive
  `listeEsportabili_.<sezione> = filtered` dopo aver filtrato e ordinato; le colonne stanno in
  `ESPORTA_SEZIONI_`. **Una sezione nuova o una colonna nuova va aggiunta anche lì.** Una sezione con più elenchi
  insieme usa il campo `scelte` per far scegliere quali esportare (Richiesta 98, Film). jsPDF,
  AutoTable e SheetJS si caricano solo al primo uso, versioni fisse con `integrity`: per
  aggiornarle ricalcola l'hash (`openssl dgst -sha384 -binary file | openssl base64 -A`).
  Copertine scaricate con `cache: 'no-cache'` (la copia in cache delle `<img>` non ha CORS).
- **Barra** (Richiesta 78): su PC in basso 🔗 (owner), ⚙️ Impostazioni ed Esci; il pannello ⚙️
  (`#pannelloImpostazioni`) contiene account, Patch notes, Esporta, Apri Database (owner) e
  tema. Sul telefono ⚙️ (`#btnMenuMobile`) apre il foglio con lo stesso pannello, 🔗 ed Esci.
  Gli id dei bottoni (`btnPatchNotes`, `btnEsportaMenu`, `driveShortcutBtn`...) sono quelli di
  sempre: il JS che li usa non è cambiato.
- **Condividi** (Richiesta 75, `js/condividi.js`): bottone 📤 su ogni riga (🔗 è già della coda
  Jellyfin). Salva una copia della scheda nella tabella `condivisioni` e dà un link `?s=CODICE`
  (10 caratteri casuali) che scade dopo 30 giorni. **Nella copia solo dati generici dell'opera:
  mai voto, note, preferito, priorità, acquistato, avanzamento o date di visione.** Il link si
  apre anche senza account: la lettura passa dalla Edge Function `condivisione` (azione `leggi`,
  chiave di servizio), mai da una policy o da una funzione SECURITY DEFINER aperta ad `anon`
  (l'advisor la segnala e permetterebbe di sfogliare le schede degli altri). "Aggiungi alla mia
  lista" riusa le funzioni ＋ dei suggerimenti 💡 (`suggAggiungi*_`) e `precompila*DaScheda_`.
  Una colonna nuova "generica" in una tabella va aggiunta anche in `costruisciSchedaCondivisa_`.
- **Jellyfin** (Richiesta 74): la Edge Function `jellyfin-webhook` fa avanzare episodi e film da
  sola quando l'owner finisce qualcosa su Jellyfin; il suo codice e le sue regole stanno nel
  progetto `streaming-connector` (skill `lavoro-streaming`). Replica le scritture di
  `updateStagioneVistiSerieTvSB_`, `updateEpisodioVistiSB_`, `ricalcolaSincronizzaELogga*SB_` e
  `toggleVisioneCinemaSB_`: **se cambiano qui, va aggiornata anche lei** (`regole.ts`/`elabora.ts`).
  Nel sito c'è solo la coda "🔗 Da collegare" (`js/jellyfin.js`, solo owner), che legge
  `jellyfin_eventi` e fa le azioni chiamando la funzione.
  Dalla Richiesta 76 la stessa funzione legge anche **Netflix e Prime tramite Trakt**: il sito
  chiama l'azione `trakt` a ogni apertura (al massimo ogni 15 minuti) e nella finestra 🔗 ci sono
  il riquadro di collegamento a Trakt e il pulsante "✔ Conferma" per le visioni `da_confermare`.
  Dalla Richiesta 77 (scelta dell'owner del 12/12/2026) il pulsante 🔗 è **sempre visibile** per
  l'owner: il numerino rosso compare solo con qualcosa in coda ("!" se Trakt è da collegare). A
  tracker aperto un timer rilegge coda e Trakt ogni 15 minuti e 30 secondi (i 30 secondi servono:
  la Edge Function conta i 15 minuti dal suo ultimo controllo). La coda si allunga, non si rimpiazza.
  Rinominare un anime, una serie TV o un film aggiorna da solo il suo collegamento 🔗 (trigger
  `collegamenti_segui_titolo` nel database, Richiesta 81). Un anime che su Netflix/Trakt
  numera gli episodi di seguito tra le stagioni va collegato con "Numerazione assoluta".
  Gli avanzamenti fatti dalla Edge Function non passano dal JS del sito: ciò che il sito fa
  dopo un ＋ (es. la finestra del voto, Richiesta 93: `chiediVotoAnimeCollegati_`) va previsto
  anche in `js/jellyfin.js`.
- Due account: l'owner (`OWNER_USER_ID`) e Yuri (`YURI_USER_ID`, in `config-auth.js`). Cose
  visibili a uno solo (pulsante Drive per l'owner, sezione 🎲 Giochi da Tavolo per Yuri) si
  mostrano o nascondono in `mostraApp_`: è solo estetica, i dati li protegge la RLS.
- Online: https://djkata94.github.io/tracker-anime-manga/ (GitHub Pages dal ramo `main`,
  repo pubblica `djkata94/tracker-anime-manga`). **Un push su main va subito online.**
- Backend Supabase, ref `jcclzcyezqbhmxptlnoo`. RLS "solo le proprie righe" su tutte le tabelle.
  Edge Function: `tmdb-proxy`, `hardcover-proxy`, `tracker-feed`, `bgg-proxy`, `condivisione` (in
  `supabase/functions/`, tranne `hardcover-proxy`), più `jellyfin-webhook` (codice nel progetto
  `streaming-connector`).
- `tracker-feed` (per la Dashboard personale, sola lettura, token `X-Feed-Token`) ha due usi: il
  riassunto (senza parametri) e la **scheda di un'opera** (`?tipo=anime|serie|manga|film|libro&titolo=`,
  `detail.ts`), che la Dashboard chiede solo al clic e mostra nella sua scheda laterale. La scheda
  comprende le note personali (scelta di Gabriele del 19/11/2026). Se cambia una colonna letta,
  aggiornare `KIND_COLUMNS` e provare le select sul database vero prima di pubblicare.
  Le letture passano da `retry.ts` (Richiesta 94): Supabase ogni tanto ne rifiuta una con 401 a caso,
  e senza nuovo tentativo falliva tutto il riassunto.
- `supabaseClient` è una `const` globale, non `window.supabaseClient`.
- Diario tecnico: `guida_migrazione.md` (una sezione "## Richiesta N" per ogni richiesta).

## 1. Prima di cominciare

1. Leggi lo stato in digital-brain (progetto `tracker-anime-manga`): `get_project_state`, poi
   `search_memory` sull'argomento. La memoria di questi progetti è digital-brain, **non Engram**.
2. Il numero della prossima richiesta è quello dopo l'ultima "## Richiesta N" in
   `guida_migrazione.md` (le richieste possono arrivare anche da altre sessioni: controlla sempre).

## 2. Decidere con Gabriele

- Parla in italiano, semplice. Quando tocca a lui fare qualcosa: passi numerati, click per click.
- Prima di implementare qualcosa di visibile chiedi la disposizione con `AskUserQuestion`,
  con anteprime, e metti per prima l'opzione consigliata.
- Un ritocco chiesto "da PC" **non deve cambiare il telefono** (e viceversa): usa le media query.
- Bottoni delle schede nelle liste: a sinistra ℹ️ e gli altri bottoni, a destra sempre ✏️ e poi 🗑️.
  Nella **scheda dell'opera** invece (Richiesta 96): griglia di pulsanti larghi uguali, con Modifica
  ed Elimina per ultimi; niente gruppo staccato a destra, a Gabriele non piace.
- Schede su telefono compatte (tre colonne con molti campi); prima di una lista nuova proponi
  il raggruppamento dei campi.
- Niente refactor non richiesti; resta nello stile del codice esistente (nomi e commenti in italiano).
- **Non riproporre**: restyle di hero/tabs/timeline, giardino, recap, Stats/Consigliami,
  leaked password protection. I TODO rimandati (Aggiorna tutti da AniList, prossimi episodi,
  suggerimenti 💡) si riprendono solo quando li richiama lui.

## 3. Modificare i file

- **Mai** `Get-Content`/`Set-Content` di PowerShell sui file del progetto: rovinano l'encoding.
- Usa lo strumento Edit. Per blocchi lunghi: scrivi il testo in un file nello scratchpad e
  appendilo con Node leggendo e scrivendo in `'utf8'` e portando i fine riga a CRLF
  (`.replace(/\r?\n/g, '\r\n')`).
- **Mai backtick o `${...}` dentro un `node -e "..."` lanciato da bash**: la shell li esegue e
  cancella parole dal testo. In quei casi usa Edit oppure uno script in un file.
- **Niente regex con `\` nelle sostituzioni fatte con `node -e`**: le barre si perdono
  (`/\s*\(/` è diventata `/s*(/`, Richiesta 62). Per codice con barre usa Edit o Write.
  Anche gli heredoc lunghi da bash possono troncarsi: per file lunghi usa Write.
- `css/style.css` è UTF-8 **con BOM** e CRLF: non togliere il BOM.
- Controlli dopo ogni modifica, sui file toccati:
  - `grep -cE 'Ã|ðŸ|â€|�' <file>` deve dare 0 (in `guida_migrazione.md` ce n'è 1 voluto);
  - `file <file>` deve dire "with CRLF line terminators";
  - `node --check <file>` per ogni JS.

## 4. Veste "Figurine" (Richiesta 78, v1.3.0) e stile vetro sotto

- La grafica è la veste **Figurine**, chiara e scura: blocco CSS "VESTE FIGURINE" in fondo a
  `css/style.css`. Tutte le sue regole iniziano con `html[data-tema]`, così pesano più di quelle
  del vetro (che restano sotto, inattive per i colori: `--vetro-blur: none`).
- Colori solo dalle variabili `--fg-*` (carta, pannello, inchiostro, ombra, testo, tenue,
  arancio, campo, linea, colori delle sezioni) e da quelle vecchie (`--text`, `--primary`...)
  che il blocco ridefinisce per i due temi. **Mai colori scritti a mano** in regole nuove o
  negli stili scritti nel JS: in uno dei due temi non si leggono. `--primary` è l'arancio
  *scuro* per i testi (contrasto AA); per i riempimenti arancioni usare `--fg-arancio`.
- Tema: `html[data-tema="chiaro|scuro"]` lo mette lo script in `<head>` prima di disegnare;
  scelta (Automatico/Chiaro/Scuro) in `localStorage` "nt-tema", gestita da
  `js/impostazioni.js` (anche il pannello ⚙️). Provare **sempre in tutti e due i temi**.
- Elemento forte unico: figurine (cataloghi e copertine "In corso") storte con la proprietà
  `rotate` (non `transform`: le animazioni d'ingresso usano già `transform`).
- Font: Bricolage Grotesque (titoli) e Nunito Sans (testo), da Google Fonts in `index.html`.
- Per anteprime e prove senza login: `.claude/anteprime/finto.js` (campione dei dati dell'owner
  e finto `supabaseClient.from`), da caricare in console con fetch + eval.
- Controllo contrasto: lo script usato nella Richiesta 78 (testi sotto 4.5:1, o 3:1 se grandi)
  va ripassato su tutte le sezioni nei due temi dopo ogni ritocco di colori.

### Stile vetro (redesign v1.1.0, struttura ancora in uso)

- `backdrop-filter` rende l'elemento il contenitore dei figli `position:fixed` e crea un nuovo
  contesto di sovrapposizione: niente `backdrop-filter` annidati (es. sul `.modal`).
- Animare `opacity` o `filter` su un contenitore toglie il blur ai pannelli di vetro dentro
  (a fine animazione il vetro "salta"). Anima `transform` o elementi senza vetro.
- Piano B già presente: `@supports not (backdrop-filter)` e `prefers-reduced-transparency`.
- Menu a tendina (`select`): lo sfondo del menu è trasparente, quindi le voci aperte prendono
  lo sfondo dal blocco globale "MENU A TENDINA: VOCI LEGGIBILI" in fondo a `css/style.css`
  (Richiesta 67). Non togliere quel blocco: senza, Chrome su PC apre l'elenco su grigio chiaro
  con il testo bianco. Un menu nuovo è già coperto; controllalo comunque aprendolo.
- Effetto genio tra le sezioni (main.js, "CAMBIO SEZIONE A GENIO"): tempi approvati da Gabriele,
  PC `{esce:500, daQuando:500, entra:500, attesa:700}` (prima finisce il risucchio, poi esce
  la nuova), telefono `{esce:340, daQuando:240, entra:360, attesa:700}`. Non cambiarli senza
  chiederglielo.
- **Pagina di accesso comune a tutti i progetti personali** (Richiesta 69, scelta del 30/11/2026):
  pannello viola a sinistra (logo, titolo, tre punti veri su cosa fa il sito, filigrana), riquadro
  di vetro con email e password a destra; su telefono uno sopra l'altro. Sito solo scuro: niente
  sole/luna. `#loginOverlay` resta il contenitore mostrato da `config-auth.js` con
  `style.display`; la pagina è il figlio `.accesso` e gli id del modulo non cambiano. Classi
  `accesso-*`, colori nelle variabili `--accesso-*`: lo stesso blocco CSS è in tutti i progetti,
  quindi un cambio di schema va fatto ovunque. Per vederla in locale senza login, avvia il server
  su una porta diversa dalla solita: l'altra origine non ha sessione e mostra l'accesso.
- **Accesso con Google + email e password** (Richiesta 86, scelta del 21/12/2026): tutte le app
  personali entrano con Google, il tracker tiene **anche** email e password perché lo usa Yuri
  (account non Gmail). **Non spegnere il provider Email in Supabase.** Google: progetto Google
  Cloud `nerd-tracker` in modalità Testing, unico utente di prova l'owner (gli altri vengono
  rimandati indietro con un errore). Supabase collega Google all'account con la stessa email.
  Un indirizzo nuovo da cui si entra (es. un'altra porta locale) va aggiunto in Supabase →
  Authentication → URL Configuration → Redirect URLs, altrimenti si torna al Site URL.

## 4b. Fonti esterne

- Libri: Wikidata + Wikipedia italiana + Hardcover (Richiesta 59), chiamati dal browser senza
  chiavi. Google Books senza chiave risponde sempre 429: non riproporlo senza una chiave in una
  Edge Function. Fonti a pagamento escluse (tassativo).
- Wikidata salva molti nomi solo nella lingua `mul`: chiedere sempre `languages=it|en|mul`.
- Manga (Richiesta 61): il collegamento ad AniList sta in `manga.anilist_id`; Wikidata collega
  l'ID AniList manga con la proprietà P8731. "Pubblicato in Italia" = infobox "Fumetto e
  animazione" di it.wikipedia con `tipo = manga` e `editore italiano` (o `etichetta italiana`);
  ci sono anche `volumi in italiano` e `titolo italiano`. Per molti ID insieme: una query SPARQL
  e una sola richiesta Wikipedia con tutte le pagine.
- Anime (Richiesta 62): ogni riga della lista è una serie intera; `anime.anilist_id` è l'ID AniList
  della **prima stagione** (Wikidata: P8729). Per risalire alla prima stagione si seguono i
  PREQUEL solo tra serie TV/web (un OVA o un film "prequel" non è l'inizio).
- Stati e note degli anime (manga finiti, stagioni annunciate): skill `stati-anime` (Richiesta 97).
- AniList limita le richieste (circa 30 al minuto): nelle prove lasciare qualche secondo tra un
  💡 e l'altro, altrimenti i risultati sono falsati da errori 429.
- `tmdb-proxy` (film e serie TV da TMDB) è nel repository in `supabase/functions/tmdb-proxy/`
  (dalla Richiesta 64). Si modifica lì e si pubblica con `deploy_edge_function`,
  `verify_jwt: false` (l'accesso lo controlla il codice). Le modifiche devono restare
  compatibili con la versione del sito già online, perché la funzione va live subito.
  Si prova chiamandola dal sito online con l'accesso di Gabriele (fatto da lui nel browser
  integrato), mai dal localhost.
- TMDB con `language=it-IT` a volte restituisce la trama in inglese: controllare con
  `sembraItaliano_` e tradurre.
- Serie TV e film suggeriti solo dal 2000 in poi (scelta di Gabriele, Richieste 64 e 65).
- Piattaforme di streaming (Richiesta 66): `watch_providers` di `tmdb-proxy`, solo Italia e solo
  abbonamento/gratis; TMDB non ha lo storico, si mostra sempre la situazione di oggi
  ("rimpiazza"), ricontrollata ogni 7 giorni. Citare sempre JustWatch ("Piattaforme: dati
  JustWatch"): è una condizione dei termini TMDB. `cinema.tmdb_id` esiste dalla Richiesta 66.
  Solo i servizi principali (elenco `principali` nel proxy), massimo 3 piattaforme in riga + "+N".
- La tabella `cinema` non ha l'ID TMDB: per ritrovare un film su TMDB si cerca il titolo e si
  sceglie il risultato con l'anno di `data_uscita` (±1), mai il primo a occhi chiusi (remake).
  Per riconoscere un film già posseduto servono titolo **e** anno.
- **Suggerimenti 💡 sempre ordinati per voto decrescente** (regola di Gabriele del 17/11/2026,
  Richiesta 63): usare `ordinaPerVotoSugg_` anche per serie TV, film e ogni sezione futura.
- Giochi da tavolo (Richiesta 70): BoardGameGeek XML API2 tramite `bgg-proxy`, con il token nel
  secret `BGG_TOKEN` (applicazione non commerciale registrata dall'owner). Il token lo maneggia
  solo l'owner: non chiederlo in chat. Termini BGG: chiamate solo dal server, dati salvati e non
  modificati, logo "Powered by BGG" con link (è nella barra dei filtri della sezione). Dominio
  `boardgamegeek.com` senza www. BGG non dice la lingua dei nomi alternativi: il titolo italiano
  lo sceglie Yuri. La copertina arriva solo da BGG (Yuri non vuole metterla a mano).
- Niente bandierine emoji (🇮🇹): su Windows compaiono come lettere ("IT").
- Nelle prove senza login il sito, finito il caricamento, svuota le liste (`mangaList = []`):
  assegnare i dati finti dopo qualche secondo, altrimenti i risultati sono falsati.
- Wikimedia limita le richieste ravvicinate (429): nelle prove fare poche chiamate e distanziate.
- `supabaseClient.functions` restituisce un oggetto nuovo a ogni lettura: per simulare una Edge
  Function nelle prove sostituire la funzione JS che la chiama (es. `cercaCandidatiLibriHC_`),
  non `supabaseClient.functions.invoke`.

## 5. Database Supabase

- Leggere è libero. Ogni modifica (schema o dati) **solo con l'ok di Gabriele**, in quest'ordine:
  1. prova dentro un `DO $$ ... $$` che finisce con `RAISE EXCEPTION 'PROVA ANNULLATA ...'`
     (controlla il numero di righe toccate);
  2. `apply_migration` con un nome in snake_case, senza id scritti a mano;
  3. `get_advisors` (security). L'avviso "Leaked Password Protection" è noto: non riproporlo.
- Le RLS "solo le proprie righe" coprono tutte le operazioni, DELETE compreso.
- **Tabelle nuove: i permessi non arrivano da soli** (scoperto il 07/12/2026). In questo
  progetto una tabella creata da migrazione non dà `SELECT`/`INSERT`/... a `authenticated`:
  il sito riceve 403 anche con le policy giuste. Nella migrazione scrivi il `grant` che serve
  (es. `grant select on public.x to authenticated;`) e nella prova controlla la lettura con
  `set local role authenticated` + `request.jwt.claims`, non solo con la chiave di servizio.
- Mai salvare password, chiavi o token in memoria, nei file o nei messaggi.

## 6. Provare in locale

- Server statico: `strumenti/serve.js` in questa cartella della skill. Configurazione in
  `.claude/launch.json` (ignorata da git), poi `preview_start`:
  ```json
  { "version": "0.0.1", "configurations": [ { "name": "tracker",
    "runtimeExecutable": "node",
    "runtimeArgs": [".claude/skills/lavoro-tracker/strumenti/serve.js", ".", "8765"],
    "port": 8765 } ] }
  ```
- Il login non si può fare (non inserire mai la password di Gabriele): dati finti in un file
  in `.claude/` caricati con fetch + eval, oppure sostituendo in console le funzioni
  `caricaDati*` / `caricaWidget*` e `supabaseClient.from` con versioni finte. Gli errori 401 in
  console sono normali.
- Prova PC (es. 1280 e 1440 di larghezza) **e** telefono (preset mobile). Ricarica la pagina
  dopo aver cambiato dimensione, altrimenti i widget del PC restano chiusi.
- Se il pannello del browser è nascosto, animazioni e `requestAnimationFrame` restano ferme:
  fai avanzare le animazioni a mano con `document.getAnimations()` o chiedi di mostrare il pannello.
- File di prova solo dentro `.claude/` (ignorata da git, tranne `.claude/skills/`).

## 7. Tracciamento

- In fondo a `guida_migrazione.md`: `## Richiesta N — Titolo (patch vX.Y.Z)` con segnalazione,
  causa, scelte di Gabriele, file toccati, prove fatte.
- In cima a `PATCH_NOTES` in `js/libri-patch.js` (salvo modifiche invisibili o ritocchi minimi):
  ```js
  { v: '1.1.5', titolo: 'Titolo breve', data: '14/11/2026', punti: [
      'Frase per Gabriele, non tecnica.',
  ] },
  ```
  Apostrofi scritti `\'`. La versione sale di una patch per ogni pubblicazione con novità;
  il numero di versione non coincide con il numero della richiesta.
- **Niente patch notes per i ritocchi piccoli** (regola di Gabriele del 16/11/2026): ordinamenti,
  piccoli fix estetici o di comodità non hanno voce in `PATCH_NOTES` né aumento di versione. La
  patch notes è solo per novità che Gabriele nota davvero (funzioni nuove, cambi visibili
  importanti). La "Richiesta N" nella guida si scrive comunque, con "(nessuna patch notes:
  ritocco minore)" nel titolo. Nel dubbio, chiedi.

## 8. Commit e pubblicazione

1. Mostra a Gabriele gli screenshot (PC e telefono) e **chiedi l'ok prima di pushare**:
   il push su `main` è la pubblicazione.
2. Commit: l'hook `.githooks/pre-commit` controlla la sintassi dei JS e aggiorna da solo i `?v=`
   in `index.html` (`tools/bump-version.js --staged`). Se manca:
   `git config core.hooksPath .githooks`. Messaggio: `Richiesta N: cosa cambia (patch vX.Y.Z)`.
   Lavori grossi su un ramo, poi `merge --no-ff` su main.
3. Dopo il push, verifica online con `curl` che `index.html` serva i nuovi `?v=` (l'API
   `pages/builds/latest` può restare indietro), poi apri il sito vero e controlla che le nuove
   funzioni esistano e che non ci siano errori JS.
4. Spiega a Gabriele come provarla, click per click (Ctrl+F5 su PC, chiudere e riaprire la
   scheda sul telefono).

## 9. A fine lavoro

- digital-brain: salva decisioni, cause dei problemi e cose imparate; aggiorna
  `update_project_summary`; archivia i TODO chiusi.
- Punto di ritorno prima del redesign vetro: commit `eddb64e` (v1.0.55), tag locale
  `prima-del-redesign`.

## Tenere aggiornata questa skill

Quando con Gabriele nasce una regola nuova o ne cambia una (un modo di lavorare, un no a
qualcosa, una trappola scoperta), **aggiorna subito questo file** nella sezione giusta,
committalo insieme al lavoro e diglielo in una riga. Tieni qui solo regole che valgono nel tempo:
lo stato del progetto e la cronaca vanno in digital-brain e in `guida_migrazione.md`.
