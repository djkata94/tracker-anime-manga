// ==========================================
//   📤 CONDIVIDI UN'OPERA (Richiesta 75)
//   Bottone 📤 su ogni riga di tutte le sezioni: salva una COPIA della
//   scheda (solo le informazioni generiche dell'opera, mai voto, note,
//   avanzamento, preferito o acquistato) nella tabella condivisioni e
//   prepara un link corto ?s=CODICE che scade dopo 30 giorni.
//   Il messaggio è "📚 Gabriele ti consiglia: Titolo" + link, con la
//   copertina allegata quando il telefono lo permette.
//   Chi apre il link vede la scheda anche senza account (Edge Function
//   condivisione, azione "leggi"); chi ha il tracker può aggiungerla alla
//   sua lista con le stesse funzioni dei suggerimenti 💡.
// ==========================================

const CONDIVIDI_TIPI_ = {
    anime:   { emoji: '📺', nome: 'Anime',          frase: 'questo anime',           vista: 'anime',   tabella: 'anime',         colId: 'anilist_id' },
    serietv: { emoji: '📡', nome: 'Serie TV',       frase: 'questa serie TV',        vista: 'serietv', tabella: 'serie_tv',      colId: 'tmdb_id' },
    manga:   { emoji: '📚', nome: 'Manga',          frase: 'questo manga',           vista: 'manga',   tabella: 'manga',         colId: 'anilist_id' },
    libri:   { emoji: '📗', nome: 'Libro',          frase: 'questo libro',           vista: 'libri',   tabella: 'libri',         colId: null },
    cinema:  { emoji: '🎬', nome: 'Film',           frase: 'questo film',            vista: 'cinema',  tabella: 'cinema',        colId: 'tmdb_id' },
    giochi:  { emoji: '🎲', nome: 'Gioco da tavolo', frase: 'questo gioco da tavolo', vista: 'giochi', tabella: 'giochi_tavolo', colId: 'bgg_id' }
};
const TRAMA_MAX_CONDIVISA_ = 2500;   // caratteri: la scheda resta piccola
let condivisioneInCorso_ = false;

function nomeMittente_(userId) {
    if (userId === OWNER_USER_ID) return 'Gabriele';
    if (userId === YURI_USER_ID) return 'Yuri';
    return 'Un amico';
}

function codiceCasuale_() {
    const lettere = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    const caso = new Uint32Array(10);
    crypto.getRandomValues(caso);
    return Array.from(caso, function(n) { return lettere[n % lettere.length]; }).join('');
}

function testoPulito_(html) {
    const tmp = document.createElement('div');
    tmp.innerHTML = String(html || '');
    return (tmp.textContent || '').trim();
}

async function tramaSalvata_(titolo, tipo) {
    try {
        const t = await getSinossiSB_(titolo, tipo);
        if (!t || t === 'Nessuna informazione su questa opera!') return '';
        return testoPulito_(t);
    } catch (err) {
        console.warn('Trama non letta per la condivisione:', err);
        return '';
    }
}

function dataItaliana_(iso) {
    const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? m[3] + '/' + m[2] + '/' + m[1] : String(iso || '');
}

// Copia della scheda: solo dati generici dell'opera. "campi" sono le righe
// mostrate nella scheda pubblica; "pre" serve a "Aggiungi alla mia lista".
async function costruisciSchedaCondivisa_(tipo, chiave) {
    const campi = [];
    let item = null, trama = '', fonte = null, pre = {}, piattaforme = [];
    if (tipo === 'anime') {
        item = (animeList || []).find(function(a) { return a.titolo === chiave; });
        if (!item) return null;
        trama = await tramaSalvata_(item.titolo, 'anime');
        campi.push(['Stato', item.stato]);
        if (item.stagioniTotali) campi.push(['Stagioni', String(item.stagioniTotali)]);
        if (item.filmTotali) campi.push(['Film', String(item.filmTotali)]);
        if (item.anilistId) fonte = { nome: 'AniList', url: 'https://anilist.co/anime/' + item.anilistId };
        pre = { anilistId: item.anilistId || null };
    } else if (tipo === 'serietv') {
        item = (serieTvList || []).find(function(s) { return s.titolo === chiave; });
        if (!item) return null;
        trama = await tramaSalvata_(item.titolo, 'serietv');
        campi.push(['Stato', item.stato]);
        if (item.stagioniTotali) campi.push(['Stagioni', String(item.stagioniTotali)]);
        piattaforme = item.piattaforme || [];
        if (item.tmdbId) fonte = { nome: 'TMDB', url: 'https://www.themoviedb.org/tv/' + item.tmdbId };
        pre = { tmdbId: item.tmdbId || null };
    } else if (tipo === 'manga') {
        item = (mangaList || []).find(function(m) { return m.titolo === chiave; });
        if (!item) return null;
        trama = await tramaSalvata_(item.titolo, 'manga');
        campi.push(['Tipologia', item.tipologia]);
        if (parseInt(item.volumi) > 0) campi.push(['Volumi', String(item.volumi)]);
        campi.push(['Stato', item.stato]);
        if (item.anilistId) fonte = { nome: 'AniList', url: 'https://anilist.co/manga/' + item.anilistId };
        pre = { anilistId: item.anilistId || null };
    } else if (tipo === 'libri') {
        item = (libriList || []).find(function(l) { return l.titolo === chiave; });
        if (!item) return null;
        trama = await tramaSalvata_(item.titolo, 'libri');
        if (item.autore) campi.push(['Autore', item.autore]);
        if (item.anno) campi.push(['Anno', String(item.anno)]);
        if (item.sagaNome) campi.push(['Saga', item.sagaNome + (item.sagaNumero !== null && item.sagaNumero !== undefined ? ' #' + item.sagaNumero : '')]);
        pre = { autore: item.autore || '', anno: item.anno || '', sagaNome: item.sagaNome || '', sagaNumero: item.sagaNumero };
    } else if (tipo === 'cinema') {
        item = (cinemaList || []).find(function(c) { return c.titolo === chiave; });
        if (!item) return null;
        trama = testoPulito_(item.trama);
        if (item.dataUscita) campi.push(['Uscita', dataItaliana_(item.dataUscita)]);
        piattaforme = item.piattaforme || [];
        if (item.tmdbId) fonte = { nome: 'TMDB', url: 'https://www.themoviedb.org/movie/' + item.tmdbId };
        pre = { tmdbId: item.tmdbId || null };
    } else if (tipo === 'giochi') {
        item = (giochiList || []).find(function(g) { return g.id === chiave; });
        if (!item) return null;
        if (item.tipo === 'espansione') campi.push(['Tipo', 'Espansione' + (titoloBaseGioco_(item) ? ' di ' + titoloBaseGioco_(item) : '')]);
        const giocatori = intervalloTesto_(item.giocMin, item.giocMax);
        if (giocatori) campi.push(['Giocatori', giocatori]);
        const durata = intervalloTesto_(item.durMin, item.durMax);
        if (durata) campi.push(['Durata', durata + ' minuti']);
        if (item.eta) campi.push(['Età', item.eta + '+']);
        if (item.bggId) fonte = { nome: 'BoardGameGeek', url: 'https://boardgamegeek.com/boardgame/' + item.bggId };
        pre = {
            bggId: item.bggId || null, tipoGioco: item.tipo, baseBggId: item.baseBggId || null, baseTitolo: titoloBaseGioco_(item),
            miniatura: item.miniatura || '', giocMin: item.giocMin, giocMax: item.giocMax, durMin: item.durMin, durMax: item.durMax, eta: item.eta
        };
    } else {
        return null;
    }
    if (trama.length > TRAMA_MAX_CONDIVISA_) trama = trama.slice(0, TRAMA_MAX_CONDIVISA_).replace(/\s+\S*$/, '') + '…';
    return {
        v: 1, titolo: item.titolo, immagine: item.immagine || item.copertina || '',
        generi: tipo === 'giochi' ? '' : (item.generi || ''), trama: trama, campi: campi,
        piattaforme: (piattaforme || []).slice(0, 6), fonte: fonte, pre: pre
    };
}

// Copertina come file da allegare: prima direttamente, poi passando dalla
// Edge Function (molti siti non permettono al browser di scaricarla).
async function copertinaComeFile_(url, sessione) {
    if (!url) return null;
    let blob = null;
    try {
        const r = await fetch(url, { mode: 'cors' });
        if (r.ok) blob = await r.blob();
    } catch (e) { /* bloccata dal sito: si prova dal server */ }
    if (!blob || !String(blob.type).startsWith('image/')) {
        try {
            const r = await fetch(SUPABASE_URL + '/functions/v1/condivisione', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + sessione.access_token },
                body: JSON.stringify({ action: 'copertina', url: url })
            });
            blob = r.ok ? await r.blob() : null;
        } catch (e) { blob = null; }
    }
    if (!blob || !String(blob.type).startsWith('image/')) return null;
    const est = (blob.type.split('/')[1] || 'jpg').replace('jpeg', 'jpg').replace(/[^a-z]/g, '') || 'jpg';
    return new File([blob], 'copertina.' + est, { type: blob.type });
}

async function condividiOpera(tipo, chiave) {
    if (condivisioneInCorso_) return;
    const conf = CONDIVIDI_TIPI_[tipo];
    if (!conf) return;
    const sessione = (await supabaseClient.auth.getSession()).data.session;
    if (!sessione) { showToast('Accedi per condividere.', 'error'); return; }
    condivisioneInCorso_ = true;
    showToast('📤 Preparo la scheda da condividere…');
    try {
        const dati = await costruisciSchedaCondivisa_(tipo, chiave);
        if (!dati) throw new Error('Opera non trovata nella lista.');
        dati.mittente = nomeMittente_(sessione.user.id);
        const codice = codiceCasuale_();
        const { error } = await supabaseClient.from('condivisioni').insert([{ codice: codice, tipo: tipo, dati: dati }]);
        if (error) throw error;
        // pulizia delle proprie schede scadute (la lettura le ignora comunque)
        supabaseClient.from('condivisioni').delete().lt('scade_il', new Date().toISOString()).then(function() {}, function() {});

        const link = location.origin + location.pathname + '?s=' + codice;
        const testo = conf.emoji + ' ' + dati.mittente + ' ti consiglia: ' + dati.titolo;
        const file = await copertinaComeFile_(dati.immagine, sessione);
        mostraPannelloCondividi_(dati, testo, link, file);
    } catch (err) {
        console.error('Errore condivisione:', err);
        showToast('Condivisione non riuscita: ' + ((err && err.message) || err), 'error');
    } finally {
        condivisioneInCorso_ = false;
    }
}
window.condividiOpera = condividiOpera;

function overlayCondivisione_(id) {
    let box = document.getElementById(id);
    if (!box) {
        box = document.createElement('div');
        box.id = id;
        box.className = 'modal-overlay condividi-overlay';
        box.addEventListener('click', function(e) { if (e.target === box) box.classList.remove('active'); });
        document.body.appendChild(box);
    }
    return box;
}

// Pannello con l'anteprima e i modi per mandarla: "Condividi…" apre il menu
// del telefono (WhatsApp compreso) con la copertina; serve un tocco apposta
// perché il browser lo permette solo subito dopo un clic.
function mostraPannelloCondividi_(dati, testo, link, file) {
    const box = overlayCondivisione_('condividiPannello');
    const messaggio = testo + '\n' + link;
    const puoFile = !!(file && navigator.canShare && navigator.canShare({ files: [file], text: messaggio }));
    const puoTesto = !!navigator.share;
    box.innerHTML =
        '<div class="modal condividi-modale">' +
            '<div class="modal-header"><h2>📤 Condividi</h2><button class="close-modal" type="button">&times;</button></div>' +
            '<div class="condividi-anteprima">' +
                (dati.immagine ? '<img src="' + escapeHtmlLog(dati.immagine) + '" alt="">' : '') +
                '<div><div class="condividi-testo">' + escapeHtmlLog(testo) + '</div>' +
                '<div class="condividi-link">' + escapeHtmlLog(link) + '</div>' +
                '<div class="condividi-nota">Il link funziona anche per chi non ha il tracker e scade tra 30 giorni.' +
                (file ? '' : ' Copertina non allegabile: andrà solo il testo.') + '</div></div>' +
            '</div>' +
            '<div class="condividi-azioni">' +
                (puoTesto ? '<button type="button" class="btn btn-nav condividi-btn" data-azione="share">📲 Condividi…</button>' : '') +
                '<a class="btn condividi-btn condividi-whatsapp" target="_blank" rel="noopener noreferrer" href="https://wa.me/?text=' + encodeURIComponent(messaggio) + '">💬 WhatsApp</a>' +
                '<button type="button" class="btn btn-nav condividi-btn" data-azione="copia">📋 Copia link</button>' +
            '</div>' +
        '</div>';
    box.querySelector('.close-modal').onclick = function() { box.classList.remove('active'); };
    const btnShare = box.querySelector('[data-azione="share"]');
    if (btnShare) btnShare.onclick = function() {
        const pacchetto = puoFile ? { files: [file], text: messaggio } : { text: testo, url: link };
        navigator.share(pacchetto).catch(function(err) {
            if (err && err.name === 'AbortError') return; // chiuso dall'utente
            // alcune app rifiutano file + testo insieme: si riprova col solo testo
            if (puoFile) navigator.share({ text: testo, url: link }).catch(function() {});
        });
    };
    box.querySelector('[data-azione="copia"]').onclick = function() {
        const fatto = function() { showToast('Link copiato', 'success'); };
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(messaggio).then(fatto, function() { prompt('Copia il link:', link); });
        } else {
            prompt('Copia il link:', link);
        }
    };
    box.classList.add('active');
}

// ------------------------------------------
// Scheda aperta dal link (?s=CODICE)
// ------------------------------------------
let schedaCondivisa_ = null; // { codice, tipo, dati, scade_il } già letta

function codiceDaUrl_() {
    const c = new URLSearchParams(location.search).get('s') || '';
    return /^[A-Za-z0-9]{10}$/.test(c) ? c : '';
}

function chiudiSchedaCondivisa_() {
    const box = document.getElementById('schedaCondivisaOverlay');
    if (box) box.classList.remove('active');
    schedaCondivisa_ = null;
    const url = new URL(location.href);
    url.searchParams.delete('s');
    history.replaceState(null, '', url.pathname + (url.search || '') + url.hash);
}
window.chiudiSchedaCondivisa_ = chiudiSchedaCondivisa_;

// Chiamata all'avvio (con o senza accesso) e dopo l'accesso: legge la scheda
// una volta sola e la mostra sopra la pagina.
async function apriSchedaCondivisaDaUrl_() {
    const codice = codiceDaUrl_();
    if (!codice) return;
    const box = overlayCondivisione_('schedaCondivisaOverlay');
    box.classList.add('scheda-condivisa-overlay');
    if (!schedaCondivisa_ || schedaCondivisa_.codice !== codice) {
        box.innerHTML = '<div class="modal condividi-modale"><p style="color:var(--text-muted);">⏳ Apro la scheda condivisa…</p></div>';
        box.classList.add('active');
        try {
            const { data, error } = await supabaseClient.functions.invoke('condivisione', { body: { action: 'leggi', codice: codice } });
            if (error) {
                let messaggio = 'Scheda non trovata.';
                try { const corpo = await error.context.json(); if (corpo && corpo.error) messaggio = corpo.error; } catch (e) { /* risposta non JSON */ }
                throw new Error(messaggio);
            }
            schedaCondivisa_ = { codice: codice, tipo: data.tipo, dati: data.dati || {}, scade_il: data.scade_il };
        } catch (err) {
            box.innerHTML = '<div class="modal condividi-modale"><div class="modal-header"><h2>📤 Scheda condivisa</h2><button class="close-modal" type="button" onclick="chiudiSchedaCondivisa_()">&times;</button></div>' +
                '<p>' + escapeHtmlLog(err.message || String(err)) + '</p></div>';
            box.classList.add('active');
            return;
        }
    }
    await renderSchedaCondivisa_(box);
}
window.apriSchedaCondivisaDaUrl_ = apriSchedaCondivisaDaUrl_;

async function giaInLista_(tipo, dati) {
    const conf = CONDIVIDI_TIPI_[tipo];
    const pre = dati.pre || {};
    const id = conf.colId === 'anilist_id' ? pre.anilistId : (conf.colId === 'tmdb_id' ? pre.tmdbId : (conf.colId === 'bgg_id' ? pre.bggId : null));
    try {
        let q = supabaseClient.from(conf.tabella).select('titolo').limit(1);
        q = id ? q.eq(conf.colId, id) : q.ilike('titolo', dati.titolo);
        const { data, error } = await q;
        if (error) return false;
        return !!(data && data.length);
    } catch (e) {
        return false;
    }
}

async function renderSchedaCondivisa_(box) {
    const s = schedaCondivisa_;
    const conf = CONDIVIDI_TIPI_[s.tipo] || { emoji: '📤', nome: 'Opera', frase: 'questa opera' };
    const d = s.dati || {};
    const sessione = (await supabaseClient.auth.getSession()).data.session;
    const utente = sessione && sessione.user;

    let azioni = '';
    if (utente) {
        const puoAggiungere = s.tipo !== 'giochi' || utente.id === YURI_USER_ID;
        if (puoAggiungere) {
            azioni = (await giaInLista_(s.tipo, d))
                ? '<span class="condividi-gia">✅ Già nella tua lista</span>'
                : '<button type="button" class="btn btn-nav condividi-btn condividi-aggiungi" onclick="aggiungiDaSchedaCondivisa_()">➕ Aggiungi alla mia lista</button>';
        }
        azioni += '<button type="button" class="btn btn-nav condividi-btn" onclick="chiudiSchedaCondivisa_()">Chiudi</button>';
    } else {
        // nasconde la scheda ma tiene il link: dopo l'accesso mostraApp_ la
        // riapre con "Aggiungi alla mia lista"
        azioni = '<button type="button" class="btn btn-nav condividi-btn condividi-accedi" onclick="document.getElementById(\'schedaCondivisaOverlay\').classList.remove(\'active\')">Hai il tracker? Accedi</button>';
    }

    const righe = (d.campi || []).map(function(c) {
        return '<div class="scheda-c-campo"><span>' + escapeHtmlLog(c[0]) + '</span><strong>' + escapeHtmlLog(c[1]) + '</strong></div>';
    }).join('');
    const piattaforme = (d.piattaforme || []).length
        ? '<div class="scheda-c-piattaforme">' + d.piattaforme.map(function(p) {
            return '<span class="piattaforma">' + (p.logo ? '<img src="' + escapeHtmlLog(p.logo) + '" alt="">' : '') + escapeHtmlLog(p.nome || '') + '</span>';
        }).join('') + '<span class="fonte-justwatch">dati JustWatch</span></div>'
        : '';
    const scade = s.scade_il ? new Date(s.scade_il).toLocaleDateString('it-IT') : '';

    box.innerHTML =
        '<div class="modal condividi-modale scheda-c">' +
            (utente ? '<button class="close-modal scheda-c-chiudi" type="button" onclick="chiudiSchedaCondivisa_()">&times;</button>' : '') +
            '<div class="scheda-c-da">' + conf.emoji + ' ' + escapeHtmlLog(d.mittente || 'Un amico') + ' ti consiglia ' + escapeHtmlLog(conf.frase) + '</div>' +
            '<div class="scheda-c-testa">' +
                (d.immagine ? '<img class="scheda-c-copertina" src="' + escapeHtmlLog(d.immagine) + '" alt="Copertina" onclick="apriLightbox(this.src)">' : '') +
                '<div class="scheda-c-info">' +
                    '<h2>' + escapeHtmlLog(d.titolo || '') + '</h2>' +
                    righe +
                    (d.generi ? '<div class="genre-tags-list scheda-c-generi">🎭 ' + escapeHtmlLog(d.generi) + '</div>' : '') +
                    piattaforme +
                '</div>' +
            '</div>' +
            (d.trama ? '<div class="scheda-c-trama">' + escapeHtmlLog(d.trama).replace(/\n/g, '<br>') + '</div>' : '') +
            (d.fonte ? '<a class="scheda-c-fonte" href="' + escapeHtmlLog(d.fonte.url) + '" target="_blank" rel="noopener noreferrer">Scheda su ' + escapeHtmlLog(d.fonte.nome) + ' ↗</a>' : '') +
            '<div class="condividi-azioni">' + azioni + '</div>' +
            '<div class="condividi-nota">NERD.TRACKER · link valido fino al ' + escapeHtmlLog(scade) + '</div>' +
        '</div>';
    box.classList.add('active');
}

// "Aggiungi alla mia lista": stessa strada dei suggerimenti 💡 (modulo di
// aggiunta già compilato, stato scelto da chi aggiunge).
function aggiungiDaSchedaCondivisa_() {
    const s = schedaCondivisa_;
    if (!s) return;
    const d = s.dati || {};
    const pre = d.pre || {};
    const conf = CONDIVIDI_TIPI_[s.tipo];
    chiudiSchedaCondivisa_();
    switchView(conf.vista);
    setTimeout(function() {
        if (s.tipo === 'anime') {
            suggAggiungiAnime_(pre.anilistId || null, d.titolo);
            if (!pre.anilistId) document.getElementById('inpImmagineAnime').value = d.immagine || '';
        } else if (s.tipo === 'manga') {
            suggAggiungiManga_(pre.anilistId || null, d.titolo);
            if (!pre.anilistId) document.getElementById('inpImmagineManga').value = d.immagine || '';
        } else if (s.tipo === 'serietv') {
            if (pre.tmdbId) {
                suggAggiungiSerieTv_(pre.tmdbId);
            } else {
                document.getElementById('btnNuovaSerieTv').click();
                const inp = document.getElementById('inpTitoloSerieTv');
                if (inp) inp.value = d.titolo || '';
            }
        } else if (s.tipo === 'cinema') {
            if (pre.tmdbId) {
                suggAggiungiCinema_(pre.tmdbId, d.titolo);
            } else {
                apriModaleNuovoCinema();
                const inp = document.getElementById('inpTitoloCinema');
                if (inp) inp.value = d.titolo || '';
            }
        } else if (s.tipo === 'libri') {
            precompilaLibroDaScheda_(d);
        } else if (s.tipo === 'giochi') {
            precompilaGiocoDaScheda_(d);
        }
    }, 300);
}
window.aggiungiDaSchedaCondivisa_ = aggiungiDaSchedaCondivisa_;
