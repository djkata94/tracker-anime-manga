---
name: stati-anime
description: Controllo periodico degli stati e delle note degli anime di Gabriele in NERD.TRACKER, confrontati con AniList e con il web (manga finiti, stagioni annunciate, date nuove, stagioni uscite). Da usare quando Gabriele dice "controlla gli stati degli anime", "aggiorna gli stati", "ci sono novità sugli anime?", "è uscita la nuova stagione di...?" o chiede se uno stato o una nota è ancora giusto.
---

# Controllo degli stati degli anime

Trova che cosa è cambiato dall'ultimo controllo, lo verifica sul web e porta a Gabriele un elenco con
le fonti. Si scrive nel database **solo dopo il suo ok**. Valgono anche le regole di `lavoro-tracker`
(database, prove, memoria).

## La leggenda di Gabriele

Contano gli stati **in patria**, dell'opera originale e dell'anime.

| Stato nel database | Quando |
|---|---|
| `Concluso` | opera originale e anime conclusi |
| `Manga Completo - Anime in Corso` | opera originale finita (anche light novel), anime non arrivato alla fine. Vale **anche senza seguiti annunciati** |
| `In corso` | opera originale ancora in corso, anche se l'anime non ha seguiti annunciati |

- Opere senza originale (film e serie originali): `Concluso` se non è annunciato altro.
- Raccolte di racconti, manga tratti da un romanzo e spin-off non cambiano lo stato: conta
  l'opera da cui è tratto l'anime.
- Eccezioni volute da Gabriele: **Redo of Healer** resta `Concluso`; **Kotesashi** è abbandonata.

**Note**, sempre tra parentesi e in questa forma:
- `(Terza stagione non annunciata)`: nessuna fonte ufficiale. Previsioni di blog e siti di
  "release date" non sono fonti;
- `(Terza stagione annunciata ma senza data)`;
- `(Terza stagione prevista Ottobre 2027)` oppure `prevista 2027`, `prevista estate 2027`: mai più
  precisi della fonte;
- `(Film finale previsto 2027)`: se il seguito è un film, scrivilo.

Non toccare le note che dicono altro (link, "Netflix", ordine di visione).

## Procedura

Script: `.claude/skills/stati-anime/strumenti/stati.js` (Node, nessuna chiave). I dati stanno in
`.claude/stati-anime/`, ignorata da git: il repository è pubblico e la lista è personale.

1. **Lista del tracker.** Leggi l'impronta con la query qui sotto (id dell'owner: `OWNER_USER_ID` in
   `js/config-auth.js`) e confrontala con quella stampata da
   `node .claude/skills/stati-anime/strumenti/stati.js lista .claude/stati-anime/lista.txt`.
   Se è uguale vai al punto 3. Se è diversa chiedi anche `lista`, riscrivi `lista.txt` con quel
   testo e ripeti il comando finché le impronte coincidono.

   ```sql
   with r as (select titolo, titolo||'|'||case stato when 'Concluso' then 'C' when 'In corso' then 'I'
     when 'Manga Completo - Anime in Corso' then 'M' else stato end||'|'||coalesce(stagioni_totali,0)
     ||'|'||coalesce(film_totali,0) riga from anime where user_id = '<OWNER_USER_ID>')
   select count(*) n, md5(string_agg(riga, E'\n' order by titolo collate "C")) impronta
     -- , string_agg(riga, E'\n' order by titolo collate "C") lista
   from r;
   ```

2. **Anime nuovi o rinominati.** Il comando `lista` elenca quelli da collegare e i candidati di AniList.
   Collega la **prima stagione**: `... collega "<titolo>" <id>`. Se AniList non lo trova prova a
   cercarlo con altri titoli; se proprio non c'è: `... web "<titolo>" "<motivo>"`.

3. **Controllo:** `... controlla` (circa un minuto: AniList accetta 30 richieste al minuto).
   Stampa le novità dal controllo precedente, gli stati che non tornano con la leggenda e le opere
   da guardare solo sul web.

4. **Verifica sul web** solo ciò che è uscito dal punto 3, più la sezione "da controllare sul web":
   - almeno una fonte di notizie o ufficiale per ogni proposta (Anime News Network, Anime Corner,
     Oricon, Kadokawa, Kodansha, Shueisha, sito dell'anime). AniList da solo non basta;
   - per la fine di un'opera cerca anche in giapponese (完結, 最終巻, 最終回); per i seguiti 制作決定;
   - `Concluso` si propone solo se l'anime è arrivato alla fine della storia: controlla che cosa
     ha adattato l'ultima stagione.

5. **Leggi le note attuali** dei soli anime coinvolti e prepara l'elenco per Gabriele: stato da
   cambiare, nota da cambiare, stagioni o film usciti che mancano, dubbi da decidere con lui. Ogni
   riga con la fonte. Le stagioni nuove le aggiunge lui dal sito.

6. **Dopo il suo ok** aggiorna `stato` e `note` con SQL: prova con `RAISE EXCEPTION`, poi la modifica
   vera, confrontando il valore vecchio e il numero di righe. Una modifica fatta via SQL **non scrive
   nel log della Home**, quindi non c'è niente da ripulire. Se invece li cambia lui dal sito, segna
   prima l'ultimo id di `log_attivita` e alla fine proponi di togliere solo le sue righe
   `CAMBIO_STATO` successive.

7. **Chiudi:** ripeti `lista` (con gli stati nuovi) e `controlla`, poi `... accetta`. Così la prossima
   volta escono solo le novità. Se qualcosa resta in sospeso usa
   `... accetta --tranne "<titolo>"`: quel titolo ricompare. Non accettare mai prima di aver mostrato
   l'elenco a Gabriele. Aggiorna in digital-brain la memoria "Stato degli anime: leggenda dell'owner".

## Trappole

- `accetta` nasconde gli stati che non tornano finché non cambia qualcosa (stato, opera originale o
  seguiti): è il modo per le eccezioni volute, non per rimandare un dubbio.
- AniList può chiamare "in corso" una raccolta di racconti o un manga derivato (Rascal, Slime, Solo
  Leveling) e segna come finito ogni romanzo della serie Monogatari, che invece continua.
- Le stagioni divise in parti su AniList sono voci separate: il loro numero non coincide con le
  stagioni del tracker.
- MangaUpdates è in ritardo sulle fini recenti; Jikan (MyAnimeList) il 29/12/2026 non rispondeva.
- Se la cartella `.claude/stati-anime/` manca, `lista` riparte da zero: vanno ricollegati tutti gli
  anime ed eccezioni e novità si riguardano una volta.
