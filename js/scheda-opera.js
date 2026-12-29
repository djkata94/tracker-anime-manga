// ==================================================================
// 🃏 SCHEDA DELL'OPERA (Richiesta 83)
// Cliccando un risultato della ricerca della Home si apre la scheda
// dell'opera: copertina come figurina, dati, avanzamento con il comando
// più usato, trama da aprire e le stesse azioni della riga della lista.
// Ogni pulsante chiama la funzione che usa già la lista (nessuna logica
// nuova di salvataggio): quelle funzioni ridisegnano la lista della
// sezione, e le render* chiamano aggiornaSchedaOpera_() per ridisegnare
// anche la scheda aperta.
// ==================================================================

const SCHEDA_TIPI_ = {
    anime: { nome: 'Anime', icona: '📺' },
    serietv: { nome: 'Serie TV', icona: '📡' },
    manga: { nome: 'Manga', icona: '📚' },
    libri: { nome: 'Libri', icona: '📗' },
    cinema: { nome: 'Film', icona: '🎬' },
    giochi: { nome: 'Giochi da Tavolo', icona: '🎲' } // Richiesta 87: "titolo" della scheda = id del gioco
};

let schedaOpera_ = null; // { tipo, titolo, tramaAperta, trama, noteAperte } della scheda aperta

// Dati freschi della sezione: la Home non sempre li ha già caricati
async function caricaListaScheda_(tipo) {
    if (tipo === 'anime') {
        animeList = (await getAnimeDataSB_()) || [];
        episodiAnimeList = (await getTuttiEpisodiAnimeSB_()) || [];
    } else if (tipo === 'serietv') {
        serieTvList = (await getSerieTvDataSB_()) || [];
        episodiSerieTvList = (await getTuttiEpisodiSerieTvSB_()) || [];
    } else if (tipo === 'manga') {
        mangaList = (await getMangaDataSB_()) || [];
    } else if (tipo === 'libri') {
        libriList = (await getLibriDataSB_()) || [];
    } else if (tipo === 'cinema') {
        cinemaList = (await getCinemaDataSB_()) || [];
    } else if (tipo === 'giochi') {
        giochiList = (await getGiochiDataSB_()) || [];
    }
}

function operaScheda_(tipo, titolo) {
    const liste = { anime: animeList, serietv: serieTvList, manga: mangaList, libri: libriList, cinema: cinemaList };
    const t = String(titolo || '').trim();
    // i giochi si cercano per id: due giochi possono avere lo stesso titolo
    if (tipo === 'giochi') return (giochiList || []).find(function(g) { return String(g.id) === t; }) || null;
    return (liste[tipo] || []).find(function(x) { return x && String(x.titolo || '').trim() === t; }) || null;
}

function overlayScheda_() {
    let box = document.getElementById('schedaOperaOverlay');
    if (!box) {
        box = document.createElement('div');
        box.id = 'schedaOperaOverlay';
        box.className = 'modal-overlay scheda-opera-overlay';
        box.addEventListener('click', function(e) { if (e.target === box) chiudiSchedaOpera(); });
        document.body.appendChild(box);
    }
    return box;
}

async function apriSchedaOpera(tipo, titolo) {
    if (!SCHEDA_TIPI_[tipo]) return;
    schedaOpera_ = { tipo: tipo, titolo: titolo, tramaAperta: false, trama: null, noteAperte: false };
    const richiesta = schedaOpera_;
    const box = overlayScheda_();
    box.innerHTML = '<div class="modal scheda-opera scheda-' + tipo + '"><p class="scheda-opera-attesa">Carico la scheda…</p></div>';
    box.classList.add('active');
    try {
        await caricaListaScheda_(tipo);
    } catch (err) {
        console.error('Scheda dell\'opera: dati non caricati', err);
        box.innerHTML = '<div class="modal scheda-opera scheda-' + tipo + '"><p class="scheda-opera-attesa">Non riesco a caricare la scheda. Controlla la connessione e riprova.</p>' +
            '<div class="scheda-opera-azioni"><span></span><button type="button" class="btn btn-nav" onclick="chiudiSchedaOpera()">Chiudi</button></div></div>';
        return;
    }
    if (schedaOpera_ !== richiesta) return; // chiusa o cambiata durante il caricamento
    if (!operaScheda_(tipo, titolo)) {
        // dal log (Richiesta 95): opera eliminata o rinominata dopo quella voce
        chiudiSchedaOpera();
        showToast('"' + titolo + '" non è più nel tracker con questo titolo.', 'error');
        return;
    }
    renderSchedaOpera_();
    const chiudi = box.querySelector('.close-modal');
    if (chiudi) chiudi.focus();
}
window.apriSchedaOpera = apriSchedaOpera;

function chiudiSchedaOpera() {
    const box = document.getElementById('schedaOperaOverlay');
    if (box) box.classList.remove('active');
    schedaOpera_ = null;
    azzeraIndiceRicerca_(); // Richiesta 90: dalla scheda si può modificare o eliminare
}
window.chiudiSchedaOpera = chiudiSchedaOpera;

// Chiamata dalle render* delle liste dopo ogni modifica
function aggiornaSchedaOpera_(tipo) {
    if (!schedaOpera_ || schedaOpera_.tipo !== tipo) return;
    const box = document.getElementById('schedaOperaOverlay');
    if (!box || !box.classList.contains('active')) return;
    renderSchedaOpera_();
}

document.addEventListener('keydown', function(e) {
    if (e.key !== 'Escape' || !schedaOpera_) return;
    // una finestra aperta sopra la scheda (modifica, episodi, voto...) si chiude per prima
    const sopra = Array.from(document.querySelectorAll('.modal-overlay.active')).some(function(o) { return o.id !== 'schedaOperaOverlay'; });
    if (!sopra) chiudiSchedaOpera();
});

// ------------------------------------------------------------------
// Contenuto della scheda per tipo
// ------------------------------------------------------------------
function esc_(s) { return escapeHtmlLog(String(s === null || s === undefined ? '' : s)); }

function bottoneScheda_(azione, testo, titoloBottone, extra) {
    return '<button type="button" class="scheda-opera-btn' + (extra && extra.classe ? ' ' + extra.classe : '') + '" data-azione="' + azione + '"' +
        (titoloBottone ? ' title="' + esc_(titoloBottone) + '"' : '') + (extra && extra.disabilitato ? ' disabled' : '') +
        (extra && extra.premuto !== undefined ? ' aria-pressed="' + (extra.premuto ? 'true' : 'false') + '"' : '') + '>' + testo + '</button>';
}

function rigaDato_(etichetta, valoreHtml) {
    if (valoreHtml === '' || valoreHtml === null || valoreHtml === undefined) return '';
    return '<div class="scheda-opera-dato"><span>' + etichetta + '</span><strong>' + valoreHtml + '</strong></div>';
}

function barraAvanzamento_(etichetta, fatti, totali) {
    const perc = totali > 0 ? Math.min(100, Math.round((fatti / totali) * 100)) : 0;
    return '<div class="scheda-opera-progresso">' +
        '<div class="scheda-opera-progresso-testo"><span>' + etichetta + '</span><strong>' + fatti + ' / ' + totali + '</strong></div>' +
        '<div class="episodi-progress-outer"><div class="episodi-progress-inner" style="width:' + perc + '%;"></div></div></div>';
}

function datiSchedaOpera_(tipo, o) {
    const d = { meta: [], dati: '', avanzamento: '', comandi: '', sx: '', dx: '' };
    const preferito = bottoneScheda_('preferito', (o.preferito ? '★' : '☆') + ' Preferito', o.preferito ? 'Togli dai preferiti' : 'Aggiungi ai preferiti', { premuto: !!o.preferito, classe: o.preferito ? 'attivo' : '' });
    const pin = bottoneScheda_('pin', '📌 Priorità', o.priorita ? 'Rimuovi dalle priorità' : 'Contrassegna come prioritario', { premuto: !!o.priorita, classe: o.priorita ? 'attivo' : '' });
    const condividi = bottoneScheda_('condividi', '📤 Condividi', 'Condividi la scheda');
    const simili = bottoneScheda_('simili', '💡 Simili', 'Potrebbero piacerti anche');
    const modifica = bottoneScheda_('modifica', '✏️ Modifica', 'Modifica l\'opera');
    const elimina = bottoneScheda_('elimina', '🗑️ Elimina', 'Elimina l\'opera', { classe: 'pericolo' });

    if (tipo === 'anime') {
        const st = parseInt(o.stagioniTotali) || 0, sv = parseInt(o.stagioniViste) || 0;
        const ft = parseInt(o.filmTotali) || 0, fv = parseInt(o.filmVisti) || 0;
        const colore = calcolaColoreVisioneAnime_(st, sv, ft, fv, o.stato, haProgressoEpisodiParziale(o.titolo), !!o.abbandonata);
        d.meta = [o.stato];
        const haVoto = o.valutazione !== undefined && o.valutazione !== null && String(o.valutazione).trim() !== '' && o.valutazione !== '-';
        d.dati = rigaDato_('Visione', esc_(VISIONE_ETICHETTE_[colore] || '')) +
            rigaDato_('Voto', haVoto ? esc_(o.valutazione) + ' ' + bottoneScheda_('voto', 'Cambia', 'Cambia il voto', { classe: 'piccolo' }) : bottoneScheda_('voto', 'Vota', 'Assegna un voto', { classe: 'piccolo' }));
        d.avanzamento = barraAvanzamento_('Stagioni viste', sv, st) + (ft > 0 ? barraAvanzamento_('Film visti', fv, ft) : '');
        d.comandi = bottoneScheda_('episodi', '📺 Episodi e stagioni', 'Segna episodi e stagioni', { classe: 'principale' });
        d.sx = preferito + pin + bottoneScheda_('abbandona', '⛔ ' + (o.abbandonata ? 'Riprendi' : 'Abbandona'), o.abbandonata ? 'Riprendi l\'anime' : 'Abbandona l\'anime', { premuto: !!o.abbandonata, classe: o.abbandonata ? 'attivo' : '' }) + simili + condividi;
        d.dx = modifica + elimina;
    } else if (tipo === 'serietv') {
        const st = parseInt(o.stagioniTotali) || 0, sv = parseInt(o.stagioniViste) || 0;
        const colore = calcolaColoreVisioneSerieTv_(st, sv, o.stato, haProgressoStagioniParzialeSerieTv(o.titolo), !!o.abbandonata);
        d.meta = [o.stato];
        d.dati = rigaDato_('Visione', esc_(colore === 'rosso' ? 'Abbandonata' : (VISIONE_ETICHETTE_[colore] || ''))) +
            rigaDato_('Piattaforme', esc_(nomiPiattaforme_(o.piattaforme)));
        d.avanzamento = barraAvanzamento_('Stagioni viste', sv, st);
        d.comandi = bottoneScheda_('episodi', '📺 Episodi e stagioni', 'Segna episodi e stagioni', { classe: 'principale' });
        d.sx = preferito + bottoneScheda_('abbandona', '⛔ ' + (o.abbandonata ? 'Riprendi' : 'Abbandona'), o.abbandonata ? 'Riprendi la serie' : 'Abbandona la serie', { premuto: !!o.abbandonata, classe: o.abbandonata ? 'attivo' : '' }) +
            (o.tmdbId ? bottoneScheda_('tmdb', '🔄 Nuove stagioni', 'Rileggi da TMDB: aggiunge eventuali nuove stagioni uscite') + bottoneScheda_('grafo', '📊 Voti episodi', 'Voti episodi su Series Graph') : '') +
            simili + condividi;
        d.dx = modifica + elimina;
    } else if (tipo === 'manga') {
        const tot = parseInt(o.volumi) || 0, letti = parseInt(o.volumiLetti) || 0;
        d.meta = [o.stato, o.tipologia || 'Manga'];
        d.dati = rigaDato_('Lettura', esc_(LETTURA_ETICHETTE_[o.coloreLettura || 'bianco'] || '')) +
            rigaDato_('Acquistato', o.acquistato === 'Sì' ? 'Sì' : 'No ' + bottoneScheda_('acquisto', 'Segna come acquistato', 'Segna come acquistato', { classe: 'piccolo' }));
        d.avanzamento = barraAvanzamento_('Volumi letti', letti, tot);
        d.comandi = bottoneScheda_('volumeMeno', '➖', 'Diminuisci volumi letti', { classe: 'quadrato', disabilitato: letti <= 0 }) +
            bottoneScheda_('volumePiu', '➕', 'Aumenta volumi letti', { classe: 'quadrato', disabilitato: tot <= 0 || letti >= tot });
        d.sx = preferito + pin + simili + condividi;
        d.dx = modifica + elimina;
    } else if (tipo === 'libri') {
        d.meta = [o.autore, o.anno];
        const saga = o.sagaNome ? o.sagaNome + (o.sagaNumero !== null && o.sagaNumero !== undefined && o.sagaNumero !== '' ? ' #' + o.sagaNumero : '') : '';
        d.dati = rigaDato_('Stato', esc_(o.stato || 'Da leggere')) + rigaDato_('Saga', esc_(saga)) +
            rigaDato_('Acquistato', o.acquistato === 'Sì' ? 'Sì' : 'No ' + bottoneScheda_('acquisto', 'Segna come acquistato', 'Segna come acquistato', { classe: 'piccolo' }));
        d.sx = preferito + pin + condividi;
        d.dx = modifica + elimina;
    } else if (tipo === 'cinema') {
        const visto = o.visione === 'Sì';
        d.meta = [o.streaming ? 'Streaming' : 'Al cinema'];
        d.dati = rigaDato_('Uscita', esc_(o.dataUscita ? dataItaliana_(o.dataUscita) : '')) +
            rigaDato_('Visto il', visto ? esc_(o.dataVisione ? dataItaliana_(o.dataVisione) : 'data non segnata') + ' ' + bottoneScheda_('dataVisione', 'Correggi', 'Correggi la data di visione', { classe: 'piccolo' }) : '') +
            rigaDato_('Piattaforme', esc_(nomiPiattaforme_(o.piattaforme)));
        d.comandi = visto
            ? bottoneScheda_('nonVisto', '↩️ Segna come da vedere', 'Segna come da vedere')
            : bottoneScheda_('visto', '✅ Segna come visto', 'Segna come visto', { classe: 'principale' }) +
              (o.streaming ? '' : bottoneScheda_('streaming', '📺 Passa a streaming', 'Sposta tra i film da vedere in streaming'));
        d.sx = simili + condividi;
        d.dx = bottoneScheda_('elimina', '🗑️ Elimina', visto ? 'Non puoi eliminare un film già visto' : 'Elimina film', { classe: 'pericolo', disabilitato: visto });
    } else if (tipo === 'giochi') {
        const base = titoloBaseGioco_(o);
        const durata = intervalloTesto_(o.durMin, o.durMax);
        d.meta = [o.stato, o.tipo === 'espansione' ? 'Espansione' + (base ? ' di ' + base : '') : 'Gioco'];
        d.dati = rigaDato_('Giocatori', esc_(intervalloTesto_(o.giocMin, o.giocMax))) +
            rigaDato_('Durata', durata ? esc_(durata) + ' minuti' : '') + rigaDato_('Età', o.eta ? esc_(o.eta) + '+' : '');
        d.sx = (o.bggId ? bottoneScheda_('bgg', 'ℹ️ BoardGameGeek', 'Apri la scheda su BoardGameGeek') : '') + condividi;
        d.dx = modifica + elimina;
    }
    return d;
}

// Note personali (Richiesta 95): testo pulito con i soli link http, pronto per
// la scheda. '' se l'opera non ha note (film e giochi non hanno il campo).
function noteScheda_(note) {
    if (!note) return '';
    const doc = new DOMParser().parseFromString(String(note), 'text/html');
    doc.querySelectorAll('br').forEach(function(br) { br.replaceWith('\n'); });
    const link = function(url, testo) { return '<a href="' + esc_(url) + '" target="_blank" rel="noopener noreferrer">' + esc_(testo) + '</a>'; };
    const pezzi = [];
    (function visita(nodo) {
        nodo.childNodes.forEach(function(n) {
            if (n.nodeType === 3) {
                n.nodeValue.split(/(https?:\/\/[^\s]+)/i).forEach(function(p, i) { pezzi.push(i % 2 ? link(p, p) : esc_(p)); });
            } else if (n.nodeName === 'A' && /^https?:\/\//i.test(n.getAttribute('href') || '')) {
                pezzi.push(link(n.getAttribute('href'), n.textContent));
            } else if (n.nodeType === 1 && n.nodeName !== 'SCRIPT' && n.nodeName !== 'STYLE') {
                visita(n);
            }
        });
    })(doc.body);
    return pezzi.join('').trim();
}

function renderSchedaOpera_() {
    if (!schedaOpera_) return;
    const box = overlayScheda_();
    const tipo = schedaOpera_.tipo;
    const o = operaScheda_(tipo, schedaOpera_.titolo);
    if (!o) {
        // eliminata (dalla scheda o altrove): la scheda si chiude
        chiudiSchedaOpera();
        return;
    }
    const conf = SCHEDA_TIPI_[tipo];
    const d = datiSchedaOpera_(tipo, o);
    const meta = d.meta.filter(function(x) { return x !== null && x !== undefined && String(x).trim() !== ''; }).map(esc_).join(' · ');
    const immagine = o.immagine || o.copertina || o.miniatura || ''; // copertina: giochi
    const copertina = immagine
        ? '<button type="button" class="scheda-opera-figurina" data-azione="copertina" title="Ingrandisci la copertina"><img src="' + esc_(immagine) + '" alt="Copertina di ' + esc_(o.titolo) + '"></button>'
        : '<div class="scheda-opera-figurina scheda-opera-senza" aria-hidden="true">' + conf.icona + '</div>';
    const noteHtml = noteScheda_(o.note);
    const tramaTesto = schedaOpera_.trama === null ? 'Carico la trama…' : (schedaOpera_.trama || 'Nessuna trama salvata per quest\'opera.');

    box.innerHTML =
        '<div class="modal scheda-opera scheda-' + tipo + '" role="dialog" aria-modal="true" aria-labelledby="schedaOperaTitolo">' +
            '<div class="scheda-opera-testa"><span class="scheda-opera-sezione">' + conf.icona + ' ' + conf.nome + '</span>' +
                '<button type="button" class="close-modal" aria-label="Chiudi la scheda">&times;</button></div>' +
            '<div class="scheda-opera-corpo">' + copertina +
                '<div class="scheda-opera-info">' +
                    '<h2 id="schedaOperaTitolo">' + esc_(o.titolo) + '</h2>' +
                    (meta ? '<p class="scheda-opera-meta">' + meta + '</p>' : '') +
                    (o.generi ? '<p class="scheda-opera-generi">' + esc_(o.generi) + '</p>' : '') +
                    (d.avanzamento || d.comandi ? '<div class="scheda-opera-avanzamento">' + d.avanzamento +
                        (d.comandi ? '<div class="scheda-opera-comandi">' + d.comandi + '</div>' : '') + '</div>' : '') +
                    (d.dati ? '<div class="scheda-opera-dati">' + d.dati + '</div>' : '') +
                '</div>' +
            '</div>' +
            (tipo === 'giochi' ? '' : // i giochi non hanno trama
            '<details class="scheda-opera-trama" data-blocco="trama"' + (schedaOpera_.tramaAperta ? ' open' : '') + '><summary>Trama</summary>' +
                '<div class="scheda-opera-trama-testo">' + esc_(tramaTesto) + '</div></details>') +
            (noteHtml ? '<details class="scheda-opera-trama" data-blocco="note"' + (schedaOpera_.noteAperte ? ' open' : '') + '><summary>Note</summary>' +
                '<div class="scheda-opera-trama-testo">' + noteHtml + '</div></details>' : '') +
            '<div class="scheda-opera-azioni"><div class="scheda-opera-azioni-sx">' + d.sx + '</div><div class="scheda-opera-azioni-dx">' + d.dx + '</div></div>' +
        '</div>';

    box.querySelector('.close-modal').onclick = chiudiSchedaOpera;
    const note = box.querySelector('[data-blocco="note"]');
    if (note) note.addEventListener('toggle', function() { if (schedaOpera_) schedaOpera_.noteAperte = note.open; });
    const trama = box.querySelector('[data-blocco="trama"]');
    if (trama) trama.addEventListener('toggle', function() {
        if (!schedaOpera_) return;
        schedaOpera_.tramaAperta = trama.open;
        if (trama.open && schedaOpera_.trama === null) caricaTramaScheda_();
    });
    box.querySelectorAll('[data-azione]').forEach(function(b) {
        b.addEventListener('click', function(e) { azioneSchedaOpera_(b.dataset.azione, b, e); });
    });
}

async function caricaTramaScheda_() {
    const s = schedaOpera_;
    if (!s) return;
    let testo = '';
    try {
        if (s.tipo === 'cinema') {
            const o = operaScheda_('cinema', s.titolo);
            testo = testoPulito_(o && o.trama);
        } else {
            const t = await getSinossiSB_(s.titolo, s.tipo);
            testo = (!t || t === 'Nessuna informazione su questa opera!') ? '' : testoPulito_(t);
        }
    } catch (err) {
        console.warn('Trama non letta per la scheda:', err);
        testo = '';
    }
    if (schedaOpera_ !== s) return; // scheda chiusa o cambiata nel frattempo
    s.trama = testo;
    const box = document.querySelector('#schedaOperaOverlay [data-blocco="trama"] .scheda-opera-trama-testo');
    if (box) box.textContent = testo || 'Nessuna trama salvata per quest\'opera.';
}

// Ogni azione chiama la stessa funzione del pulsante nella lista
function azioneSchedaOpera_(azione, btn, evento) {
    if (!schedaOpera_) return;
    const t = schedaOpera_.titolo, tipo = schedaOpera_.tipo;
    const o = operaScheda_(tipo, t) || {};
    // ★ e 📌 di anime e manga leggono lo stato attuale dalle classi del pulsante
    // della lista (is-favorite / is-priority): si passa un pulsante "finto"
    // con le classi giuste, poi si ridisegna la scheda dai dati aggiornati.
    if (azione === 'preferito' || azione === 'pin') {
        const finto = document.createElement('button');
        if (o.preferito) finto.classList.add('is-favorite');
        if (o.priorita) finto.classList.add('is-priority');
        btn = finto;
    }
    const mappe = {
        anime: {
            preferito: function() { toggleFavoriteAnime(t, btn); }, pin: function() { togglePinAnime(t, btn, evento); },
            abbandona: function() { toggleAbbandonataAnime(t); }, simili: function() { suggAnime_(t); },
            episodi: function() { apriGestioneEpisodi(t, true); }, voto: function() { apriVotoAnime(t); },
            modifica: function() { apriModificaAnime(t); }, elimina: function() { rimuoviAnime(t); }
        },
        serietv: {
            preferito: function() { toggleFavoriteSerieTv(t, btn); }, abbandona: function() { toggleAbbandonataSerieTv(t); },
            tmdb: function() { aggiornaStagioniSerieTvDaTMDB(t); }, grafo: function() { apriSeriesGraphSerieTv(o.tmdbId); },
            simili: function() { suggSerieTv_(t); }, episodi: function() { apriGestioneStagioniSerieTv(t, true); },
            modifica: function() { apriModificaSerieTv(t); }, elimina: function() { rimuoviSerieTv(t); }
        },
        manga: {
            preferito: function() { toggleFavoriteManga(t, btn); }, pin: function() { togglePinManga(t, btn, evento); },
            simili: function() { suggManga_(t); }, acquisto: function() { flagAcquistoManga(t, btn); },
            volumeMeno: function() { modificaVolumiLettiManga(t, -1); }, volumePiu: function() { modificaVolumiLettiManga(t, 1); },
            modifica: function() { apriModificaManga(t); }, elimina: function() { rimuoviManga(t); }
        },
        libri: {
            preferito: function() { toggleFavoriteLibri(t, btn); }, pin: function() { togglePinLibri(t, btn, evento); },
            acquisto: function() { flagAcquistoLibro(t, btn); },
            modifica: function() { apriModificaLibro(t); }, elimina: function() { rimuoviLibro(t); }
        },
        cinema: {
            visto: function() { toggleVisioneCinemaLista(t, true); }, nonVisto: function() { toggleVisioneCinemaLista(t, false); },
            streaming: function() { trasformaCinemaInStreamingLista(t); }, dataVisione: function() { modificaDataVisioneCinemaLista(t); },
            simili: function() { suggCinema_(t); }, elimina: function() { eliminaCinemaLista(t); }
        },
        giochi: {
            bgg: function() { window.open('https://boardgamegeek.com/boardgame/' + o.bggId, '_blank', 'noopener,noreferrer'); },
            modifica: function() { apriModificaGioco(o.id); }, elimina: function() { rimuoviGioco(o.id); }
        }
    };
    if (azione === 'copertina') { const img = o.immagine || o.copertina || o.miniatura; if (img) apriLightbox(img); return; }
    if (azione === 'condividi') { condividiOpera(tipo, tipo === 'giochi' ? o.id : t); return; }
    const f = (mappe[tipo] || {})[azione];
    if (f) f();
    if (azione === 'preferito' || azione === 'pin') renderSchedaOpera_();
}
