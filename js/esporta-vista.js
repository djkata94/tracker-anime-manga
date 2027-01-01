// ==================================================================
// ⬇️ ESPORTA LA LISTA DI UNA SEZIONE (Richiesta 79)
// Pulsante "⬇️ Esporta" nella barra dei filtri di Anime, Serie TV, Manga,
// Libri, Cinema e Giochi: apre una piccola finestra e scarica la lista
// così com'è filtrata e ordinata in quel momento, in tre formati:
//   - PDF impaginato (logo, filtri applicati, intestazioni, copertine);
//   - Excel (.xlsx) da ordinare e filtrare;
//   - TXT, un elenco leggibile da incollare dove si vuole.
// Le render* delle liste salvano in listeEsportabili_ le righe che hanno
// appena mostrato: qui non si rifà il filtro, si esporta quello che c'è.
// Le librerie (jsPDF, SheetJS) e i caratteri del PDF si scaricano solo
// al primo uso, con il controllo di integrità.
// ==================================================================

var listeEsportabili_ = {}; // { anime: [...], manga: [...], ... } (scritto dalle render*)

const ESPORTA_LIB_ = {
    jspdf: {
        url: 'https://cdn.jsdelivr.net/npm/jspdf@4.2.1/dist/jspdf.umd.min.js',
        sri: 'sha384-qovJwSBbRDPP5cEjCp8S0UP66wrvnjaa60XMOGzTNanrThcrGfXfnZkvgY8N1KT3'
    },
    autotable: {
        url: 'https://cdn.jsdelivr.net/npm/jspdf-autotable@5.0.9/dist/jspdf.plugin.autotable.min.js',
        sri: 'sha384-A77YsHWitrPuAj8E0AuB033EXzymUxIajnWKPzrrzqFoYYSCEpFennDUjMG2R1L3'
    },
    xlsx: {
        url: 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.mini.min.js',
        sri: 'sha384-NG/W3xvO3ynQEcDQYIOcZTXRtwUs83cLv1FIl9PuqWPDuNhsMRF6wutlNLFwlb71'
    }
};
// Caratteri del sito anche nel PDF (sottoinsieme latino, file TTF)
const ESPORTA_FONT_ = {
    testo: 'https://cdn.jsdelivr.net/fontsource/fonts/nunito-sans@5.3.1/latin-400-normal.ttf',
    testoForte: 'https://cdn.jsdelivr.net/fontsource/fonts/nunito-sans@5.3.1/latin-800-normal.ttf',
    titolo: 'https://cdn.jsdelivr.net/fontsource/fonts/bricolage-grotesque@5.3.2/latin-800-normal.ttf'
};

// Colori della veste Figurine (il PDF è sempre chiaro: si stampa)
const ESPORTA_COLORI_ = {
    notte: [30, 42, 68], arancio: [255, 122, 31], tenue: [86, 99, 127],
    linea: [211, 222, 236], riga: [244, 248, 253], vuoto: [232, 239, 248]
};

const VISIONE_ETICHETTE_ = { bianco: 'Da iniziare', celeste: 'In visione', giallo: 'In pari', verde: 'Completato', rosso: 'Abbandonato' };
const LETTURA_ETICHETTE_ = { bianco: 'Da leggere', giallo: 'In lettura', verde: 'Letto' };

function siNo_(v) { return v === true || v === 'Sì' ? 'Sì' : 'No'; }
function numeroO_(v) { const n = parseFloat(v); return isNaN(n) ? '' : n; }
function nomiPiattaforme_(p) { return (Array.isArray(p) ? p : []).map(function(x) { return x && x.nome; }).filter(Boolean).join(', '); }
function notaPulita_(n) { return testoPulito_(n).replace(/\s+/g, ' ').trim(); }
function frazione_(a, b) { return (parseInt(a) || 0) + ' / ' + (parseInt(b) || 0); }

// Colonne di ogni sezione. t = intestazione, v = valore; solo:'pdf' vale per
// PDF e TXT, solo:'tab' solo per Excel (lì servono numeri veri, separati).
// tipo:'num' allinea al centro, tipo:'data' (valore ISO) diventa data vera in Excel.
const ESPORTA_SEZIONI_ = {
    anime: {
        nome: 'Catalogo Anime', unita: 'anime', colore: [142, 197, 255], verticale: false,
        generi: function() { return selectedGenresAnime; },
        colonne: [
            { t: 'Titolo', v: function(i) { return i.titolo; }, largo: true },
            { t: 'Stato', v: function(i) { return i.stato; } },
            { t: 'Stagioni', solo: 'pdf', tipo: 'num', v: function(i) { return frazione_(i.stagioniViste, i.stagioniTotali); } },
            { t: 'Film', solo: 'pdf', tipo: 'num', v: function(i) { return (parseInt(i.filmTotali) || 0) > 0 ? frazione_(i.filmVisti, i.filmTotali) : ''; } },
            { t: 'Stagioni viste', solo: 'tab', v: function(i) { return parseInt(i.stagioniViste) || 0; } },
            { t: 'Stagioni totali', solo: 'tab', v: function(i) { return parseInt(i.stagioniTotali) || 0; } },
            { t: 'Film visti', solo: 'tab', v: function(i) { return parseInt(i.filmVisti) || 0; } },
            { t: 'Film totali', solo: 'tab', v: function(i) { return parseInt(i.filmTotali) || 0; } },
            { t: 'Voto', tipo: 'num', v: function(i) { return numeroO_(i.valutazione); } },
            { t: 'Visione', v: function(i) {
                const c = calcolaColoreVisioneAnime_(parseInt(i.stagioniTotali) || 0, parseInt(i.stagioniViste) || 0,
                    parseInt(i.filmTotali) || 0, parseInt(i.filmVisti) || 0, i.stato, haProgressoEpisodiParziale(i.titolo), !!i.abbandonata);
                return VISIONE_ETICHETTE_[c] || '';
            } },
            { t: 'Generi', v: function(i) { return i.generi || ''; }, largo: true },
            { t: 'Note', v: function(i) { return notaPulita_(i.note); }, largo: true },
            { t: 'Preferito', solo: 'tab', v: function(i) { return siNo_(i.preferito); } }
        ]
    },
    serietv: {
        nome: 'Catalogo Serie TV', unita: 'serie TV', colore: [195, 180, 255], verticale: false,
        generi: function() { return selectedGenresSerieTv; },
        colonne: [
            { t: 'Titolo', v: function(i) { return i.titolo; }, largo: true },
            { t: 'Stato', v: function(i) { return i.stato; } },
            { t: 'Stagioni', solo: 'pdf', tipo: 'num', v: function(i) { return frazione_(i.stagioniViste, i.stagioniTotali); } },
            { t: 'Stagioni viste', solo: 'tab', v: function(i) { return parseInt(i.stagioniViste) || 0; } },
            { t: 'Stagioni totali', solo: 'tab', v: function(i) { return parseInt(i.stagioniTotali) || 0; } },
            { t: 'Visione', v: function(i) {
                const c = calcolaColoreVisioneSerieTv_(parseInt(i.stagioniTotali) || 0, parseInt(i.stagioniViste) || 0,
                    i.stato, haProgressoStagioniParzialeSerieTv(i.titolo), !!i.abbandonata);
                return c === 'rosso' ? 'Abbandonata' : (VISIONE_ETICHETTE_[c] || '');
            } },
            { t: 'Piattaforme', v: function(i) { return nomiPiattaforme_(i.piattaforme); } },
            { t: 'Generi', v: function(i) { return i.generi || ''; }, largo: true },
            { t: 'Note', v: function(i) { return notaPulita_(i.note); }, largo: true },
            { t: 'Preferito', solo: 'tab', v: function(i) { return siNo_(i.preferito); } }
        ]
    },
    manga: {
        nome: 'Archivio Manga & Light Novel', unita: 'manga', colore: [255, 178, 125], verticale: false,
        generi: function() { return selectedGenresManga; },
        colonne: [
            { t: 'Titolo', v: function(i) { return i.titolo; }, largo: true },
            { t: 'Tipologia', v: function(i) { return i.tipologia || 'Manga'; } },
            { t: 'Volumi', tipo: 'num', v: function(i) { return parseInt(i.volumi) || 0; } },
            { t: 'Letti', tipo: 'num', v: function(i) { return parseInt(i.volumiLetti) || 0; } },
            { t: 'Stato', v: function(i) { return i.stato; } },
            { t: 'Acquistato', tipo: 'num', v: function(i) { return siNo_(i.acquistato); } },
            { t: 'Lettura', v: function(i) { return LETTURA_ETICHETTE_[i.coloreLettura || 'bianco'] || ''; } },
            { t: 'Generi', v: function(i) { return i.generi || ''; }, largo: true },
            { t: 'Note', v: function(i) { return notaPulita_(i.note); }, largo: true },
            { t: 'Preferito', solo: 'tab', v: function(i) { return siNo_(i.preferito); } }
        ]
    },
    libri: {
        nome: 'Biblioteca Libri', unita: 'libri', colore: [143, 224, 207], verticale: false,
        generi: function() { return selectedGenresLibri; },
        colonne: [
            { t: 'Titolo', v: function(i) { return i.titolo; }, largo: true },
            { t: 'Autore', v: function(i) { return i.autore || ''; } },
            { t: 'Anno', tipo: 'num', v: function(i) { return parseInt(i.anno) || ''; } },
            { t: 'Saga', v: function(i) {
                if (!i.sagaNome) return '';
                return i.sagaNome + (i.sagaNumero !== null && i.sagaNumero !== undefined && i.sagaNumero !== '' ? ' #' + i.sagaNumero : '');
            } },
            { t: 'Stato', v: function(i) { return i.stato || ''; } },
            { t: 'Acquistato', tipo: 'num', v: function(i) { return siNo_(i.acquistato); } },
            { t: 'Generi', v: function(i) { return i.generi || ''; }, largo: true },
            { t: 'Note', v: function(i) { return notaPulita_(i.note); }, largo: true },
            { t: 'Preferito', solo: 'tab', v: function(i) { return siNo_(i.preferito); } }
        ]
    },
    cinema: {
        nome: 'Catalogo Film', unita: 'film', colore: [255, 159, 196], verticale: false,
        generi: function() { return selectedGenresCinema; },
        // Richiesta 98: la lista dei film ha quattro elenchi, qui si sceglie quali esportare
        scelte: [
            { nome: 'Stato', voci: [
                { t: 'Da vedere', file: 'da-vedere', ok: function(i) { return i.visione !== 'Sì'; } },
                { t: 'Visti', file: 'visti', ok: function(i) { return i.visione === 'Sì'; } }
            ] },
            { nome: 'Dove', voci: [
                { t: 'Sala', ico: '🎬', file: 'sala', ok: function(i) { return !i.streaming; } },
                { t: 'Streaming', ico: '📺', file: 'streaming', ok: function(i) { return !!i.streaming; } }
            ] }
        ],
        colonne: [
            { t: 'Titolo', v: function(i) { return i.titolo; }, largo: true },
            { t: 'Dove', v: function(i) { return i.streaming ? 'Streaming' : 'Sala'; } },
            { t: 'Stato', v: function(i) { return i.visione === 'Sì' ? 'Visto' : 'Da vedere'; } },
            { t: 'Uscita', tipo: 'data', v: function(i) { return i.dataUscita || ''; } },
            { t: 'Visto il', tipo: 'data', v: function(i) { return i.visione === 'Sì' ? (i.dataVisione || '') : ''; } },
            { t: 'Piattaforme', v: function(i) { return nomiPiattaforme_(i.piattaforme); } },
            { t: 'Generi', v: function(i) { return i.generi || ''; }, largo: true }
        ]
    },
    giochi: {
        nome: 'Giochi da Tavolo', unita: 'giochi', colore: [255, 224, 138], verticale: true,
        generi: function() { return []; },
        colonne: [
            { t: 'Titolo', v: function(i) { return i.titolo; }, largo: true },
            { t: 'Tipo', v: function(i) {
                if (i.tipo !== 'espansione') return 'Gioco';
                const base = titoloBaseGioco_(i);
                return 'Espansione' + (base ? ' di ' + base : '');
            } },
            { t: 'Giocatori', tipo: 'num', v: function(i) { return intervalloTesto_(i.giocMin, i.giocMax); } },
            { t: 'Durata', tipo: 'num', v: function(i) { const d = intervalloTesto_(i.durMin, i.durMax); return d ? d + ' min' : ''; } },
            { t: 'Età', tipo: 'num', v: function(i) { return i.eta ? i.eta + '+' : ''; } },
            { t: 'Stato', v: function(i) { return i.stato || ''; } }
        ]
    }
};

// Totale della sezione (per "12 di 48")
function totaleSezione_(sez) {
    const liste = { anime: animeList, serietv: serieTvList, manga: mangaList, libri: libriList, cinema: cinemaList, giochi: giochiList };
    return ((liste[sez] || []).filter(Boolean)).length;
}

function senzaEmoji_(s) {
    return String(s || '').replace(/[\p{Extended_Pictographic}️‍]/gu, '').replace(/\s+/g, ' ').trim();
}

// ------------------------------------------------------------------
// Filtri attivi, letti dalla barra dei filtri della sezione: così la
// descrizione resta giusta anche quando cambiano i filtri di una lista.
// ------------------------------------------------------------------
const ESPORTA_GRUPPI_ = { status: 'Stato', stato: 'Stato', vision: 'Visione', type: 'Tipologia', tipo: 'Tipo', buy: 'Acquistato', read: 'Lettura' };

function filtriAttiviSezione_(sez) {
    const vista = document.getElementById(sez + 'View');
    const barra = vista && vista.querySelector('.filter-bar');
    const filtri = [];
    if (!barra) return filtri;
    barra.querySelectorAll('input[type="search"], input[type="text"]').forEach(function(inp) {
        const v = inp.value.trim();
        if (!v) return;
        const nome = /saga/i.test(inp.placeholder || '') ? 'Saga' : 'Ricerca';
        filtri.push(nome + ': "' + v + '"');
    });
    barra.querySelectorAll('.filter-group').forEach(function(gr) {
        const b = gr.querySelector('.filter-btn.active');
        if (!b) return;
        const chiave = Object.keys(b.dataset)[0];
        const valore = chiave ? b.dataset[chiave] : 'all';
        if (!chiave || valore === 'all') return;
        if (chiave === 'fav') { filtri.push('Solo preferiti'); return; }
        filtri.push((ESPORTA_GRUPPI_[chiave] || 'Filtro') + ': ' + senzaEmoji_(b.textContent));
    });
    const generi = (ESPORTA_SEZIONI_[sez].generi() || []);
    if (generi.length > 0) filtri.push('Generi: ' + generi.join(', '));
    barra.querySelectorAll('select').forEach(function(sel) {
        if (/^sortSel/.test(sel.id)) return;
        if (sel.value === 'all' || sel.value === '') return;
        const testo = senzaEmoji_(sel.options[sel.selectedIndex] && sel.options[sel.selectedIndex].text);
        filtri.push(/piattaform/i.test(sel.options[0] ? sel.options[0].text : '') ? 'Piattaforma: ' + testo : testo);
    });
    barra.querySelectorAll('input[type="number"]').forEach(function(inp) {
        if (inp.value === '') return;
        filtri.push(senzaEmoji_(inp.placeholder) + ': ' + inp.value);
    });
    return filtri;
}

function ordineSezione_(sez) {
    const vista = document.getElementById(sez + 'View');
    const sel = vista && vista.querySelector('select[id^="sortSel"]');
    if (!sel || !sel.options[sel.selectedIndex]) return '';
    return senzaEmoji_(sel.options[sel.selectedIndex].text);
}

// ------------------------------------------------------------------
// Finestra "⬇️ Esporta"
// ------------------------------------------------------------------
let esportaVistaInCorso_ = false;

function apriEsportaVista(sez) {
    const conf = ESPORTA_SEZIONI_[sez];
    if (!conf) return;
    const tutte = (listeEsportabili_[sez] || []).filter(Boolean);
    const scelte = conf.scelte || [];
    const scelti = scelte.map(function() { return -1; }); // voce scelta per gruppo, -1 = Tutti
    const totale = totaleSezione_(sez);
    const filtri = filtriAttiviSezione_(sez);
    let box = document.getElementById('esportaVistaOverlay');
    if (!box) {
        box = document.createElement('div');
        box.id = 'esportaVistaOverlay';
        box.className = 'modal-overlay esporta-overlay';
        box.addEventListener('click', function(e) { if (e.target === box && !esportaVistaInCorso_) box.classList.remove('active'); });
        document.body.appendChild(box);
    }
    const chip = filtri.length
        ? filtri.map(function(f) { return '<span class="esporta-chip">' + escapeHtmlLog(f) + '</span>'; }).join('')
        : '<span class="esporta-chip esporta-chip-vuoto">' + (scelte.length ? 'Nessuno' : 'Nessun filtro: lista completa') + '</span>';
    const gruppiScelte = scelte.map(function(g, k) {
        return '<div class="esporta-scelta" role="group" aria-label="' + escapeHtmlLog(g.nome) + '"><span class="esporta-scelta-nome">' + escapeHtmlLog(g.nome) + '</span><div class="esporta-voci">' +
            [{ t: 'Tutti' }].concat(g.voci).map(function(v, n) {
                return '<button type="button" class="esporta-voce" data-gruppo="' + k + '" data-voce="' + (n - 1) + '">' + (v.ico ? '<span aria-hidden="true">' + v.ico + '</span> ' : '') + escapeHtmlLog(v.t) + '</button>';
            }).join('') + '</div></div>';
    }).join('');
    box.innerHTML =
        '<div class="modal esporta-modale esporta-' + sez + '" role="dialog" aria-modal="true" aria-labelledby="esportaTitolo">' +
            '<div class="modal-header"><h2 id="esportaTitolo">⬇️ Esporta</h2><button class="close-modal" type="button" aria-label="Chiudi">&times;</button></div>' +
            '<p class="esporta-conteggio" aria-live="polite"><strong></strong> · ' + escapeHtmlLog(conf.nome) + '</p>' +
            (gruppiScelte ? '<div class="esporta-scelte">' + gruppiScelte + '</div>' : '') +
            '<div class="esporta-filtri"><span class="esporta-filtri-titolo">Filtri applicati</span>' + chip + '</div>' +
            '<p class="esporta-vuota" hidden>Con queste scelte non c\'è niente da esportare.</p>' +
            '<div class="esporta-formati">' +
                '<button type="button" class="esporta-formato" data-formato="pdf"><span class="esporta-ico" aria-hidden="true">📄</span><span class="esporta-nome">PDF</span><span class="esporta-desc">Impaginato, con le copertine</span></button>' +
                '<button type="button" class="esporta-formato" data-formato="xlsx"><span class="esporta-ico" aria-hidden="true">📊</span><span class="esporta-nome">Excel</span><span class="esporta-desc">Tabella da ordinare e filtrare</span></button>' +
                '<button type="button" class="esporta-formato" data-formato="txt"><span class="esporta-ico" aria-hidden="true">📝</span><span class="esporta-nome">TXT</span><span class="esporta-desc">Elenco da incollare dove vuoi</span></button>' +
            '</div>' +
            '<div class="esporta-stato" aria-live="polite"></div>' +
        '</div>';
    box.querySelector('.close-modal').onclick = function() { if (!esportaVistaInCorso_) box.classList.remove('active'); };
    const vociScelte = function() { return scelte.map(function(g, k) { return g.voci[scelti[k]]; }).filter(Boolean); };
    const righeScelte = function() {
        const voci = vociScelte();
        return tutte.filter(function(i) { return voci.every(function(v) { return v.ok(i); }); });
    };
    const aggiorna = function() {
        const n = righeScelte().length;
        box.querySelector('.esporta-conteggio strong').textContent = n + ' di ' + totale + ' ' + conf.unita;
        box.querySelector('.esporta-vuota').hidden = n > 0;
        box.querySelectorAll('.esporta-formato').forEach(function(b) { b.disabled = n === 0; });
        box.querySelectorAll('.esporta-voce').forEach(function(b) {
            b.setAttribute('aria-pressed', String(scelti[b.dataset.gruppo] === Number(b.dataset.voce)));
        });
    };
    box.querySelectorAll('.esporta-voce').forEach(function(b) {
        b.onclick = function() {
            if (esportaVistaInCorso_) return;
            scelti[b.dataset.gruppo] = Number(b.dataset.voce);
            aggiorna();
        };
    });
    box.querySelectorAll('.esporta-formato').forEach(function(b) {
        b.onclick = function() {
            // le scelte finiscono nel file tra i filtri e nel nome del file
            const descritte = scelte.map(function(g, k) { const v = g.voci[scelti[k]]; return v ? g.nome + ': ' + v.t : ''; }).filter(Boolean);
            eseguiEsportazione_(sez, b.dataset.formato, righeScelte(), totale, descritte.concat(filtri), box, vociScelte().map(function(v) { return v.file; }));
        };
    });
    aggiorna();
    box.classList.add('active');
    const primo = box.querySelector('.esporta-formato:not([disabled])') || box.querySelector('.close-modal');
    if (primo) primo.focus();
}
window.apriEsportaVista = apriEsportaVista;

document.addEventListener('keydown', function(e) {
    if (e.key !== 'Escape' || esportaVistaInCorso_) return;
    const box = document.getElementById('esportaVistaOverlay');
    if (box && box.classList.contains('active')) box.classList.remove('active');
});

async function eseguiEsportazione_(sez, formato, righe, totale, filtri, box, parti) {
    if (esportaVistaInCorso_) return;
    esportaVistaInCorso_ = true;
    const stato = box.querySelector('.esporta-stato');
    const bottoni = box.querySelectorAll('.esporta-formato');
    bottoni.forEach(function(b) { b.disabled = true; });
    const scrivi = function(t) { stato.textContent = t; };
    const info = {
        sez: sez, conf: ESPORTA_SEZIONI_[sez], righe: righe, totale: totale, filtri: filtri,
        ordine: ordineSezione_(sez), quando: new Date(), parti: parti || []
    };
    try {
        if (formato === 'pdf') await esportaPdf_(info, scrivi);
        else if (formato === 'xlsx') await esportaXlsx_(info, scrivi);
        else esportaTxt_(info);
        const nomi = { pdf: 'PDF', xlsx: 'Excel', txt: 'TXT' };
        showToast('⬇️ ' + nomi[formato] + ' pronto: ' + righe.length + ' ' + info.conf.unita, 'success');
        box.classList.remove('active');
    } catch (err) {
        console.error('Esportazione non riuscita:', err);
        scrivi('Esportazione non riuscita: ' + ((err && err.message) || err) + '. Riprova tra poco.');
    } finally {
        esportaVistaInCorso_ = false;
        bottoni.forEach(function(b) { b.disabled = false; });
    }
}

// ------------------------------------------------------------------
// Utilità comuni
// ------------------------------------------------------------------
function nomeFileEsporta_(info, est) {
    const d = info.quando;
    const due = function(n) { return String(n).padStart(2, '0'); };
    return 'nerd-tracker_' + [info.sez].concat(info.parti || []).join('_') + '_' + d.getFullYear() + '-' + due(d.getMonth() + 1) + '-' + due(d.getDate()) + '.' + est;
}

function quandoTesto_(d) {
    const due = function(n) { return String(n).padStart(2, '0'); };
    return due(d.getDate()) + '/' + due(d.getMonth() + 1) + '/' + d.getFullYear() + ' alle ' + due(d.getHours()) + ':' + due(d.getMinutes());
}

function colonneFormato_(conf, formato) {
    return conf.colonne.filter(function(c) { return !c.solo || c.solo === formato; });
}

// Valore pronto da leggere (PDF e TXT): date in formato italiano
function valoreTesto_(col, item) {
    const v = col.v(item);
    if (v === null || v === undefined) return '';
    if (col.tipo === 'data') return v ? dataItaliana_(v) : '';
    return String(v);
}

function scaricaBlob_(blob, nome) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = nome;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function() { URL.revokeObjectURL(url); }, 4000);
}

const scriptCaricati_ = {};
function caricaLibreria_(chiave) {
    if (scriptCaricati_[chiave]) return scriptCaricati_[chiave];
    const lib = ESPORTA_LIB_[chiave];
    scriptCaricati_[chiave] = new Promise(function(ok, ko) {
        const s = document.createElement('script');
        s.src = lib.url;
        s.integrity = lib.sri;
        s.crossOrigin = 'anonymous';
        s.onload = function() { ok(); };
        s.onerror = function() { delete scriptCaricati_[chiave]; s.remove(); ko(new Error('libreria non scaricata, controlla la connessione')); };
        document.head.appendChild(s);
    });
    return scriptCaricati_[chiave];
}

// ------------------------------------------------------------------
// TXT
// ------------------------------------------------------------------
function esportaTxt_(info) {
    const colonne = colonneFormato_(info.conf, 'pdf');
    const righe = [
        'NERD.TRACKER - ' + info.conf.nome,
        'Esportato il ' + quandoTesto_(info.quando),
        'Filtri: ' + (info.filtri.length ? info.filtri.join(' · ') : 'nessuno (lista completa)'),
        info.ordine ? 'Ordine: ' + info.ordine : '',
        info.righe.length + ' di ' + info.totale + ' ' + info.conf.unita,
        ''
    ].filter(function(r, i) { return r !== '' || i === 5; });
    info.righe.forEach(function(item, n) {
        const titolo = valoreTesto_(colonne[0], item);
        const resto = [];
        let note = '';
        colonne.slice(1).forEach(function(c) {
            const v = valoreTesto_(c, item);
            if (!v) return;
            if (c.t === 'Note') { note = v; return; }
            resto.push(c.t + ': ' + v);
        });
        righe.push((n + 1) + '. ' + titolo + (resto.length ? ' — ' + resto.join(' · ') : ''));
        if (note) righe.push('   Note: ' + note);
    });
    const blob = new Blob([righe.join('\r\n') + '\r\n'], { type: 'text/plain;charset=utf-8' });
    scaricaBlob_(blob, nomeFileEsporta_(info, 'txt'));
}

// ------------------------------------------------------------------
// Excel (.xlsx) con SheetJS: foglio con la lista (filtro sulle intestazioni,
// colonne larghe il giusto, numeri e date veri) e foglio "Info" con i filtri.
// ------------------------------------------------------------------
function serialeExcel_(iso) {
    const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return null;
    return (Date.UTC(+m[1], +m[2] - 1, +m[3]) - Date.UTC(1899, 11, 30)) / 86400000;
}

async function esportaXlsx_(info, scrivi) {
    scrivi('Preparo il file Excel…');
    await caricaLibreria_('xlsx');
    const XLSX = window.XLSX;
    const colonne = colonneFormato_(info.conf, 'tab');
    const aoa = [colonne.map(function(c) { return c.t; })];
    info.righe.forEach(function(item) {
        aoa.push(colonne.map(function(c) {
            const v = c.v(item);
            if (c.tipo === 'data') return v || '';
            return (v === null || v === undefined) ? '' : v;
        }));
    });
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    // date vere (numero di serie di Excel) per poterle ordinare
    colonne.forEach(function(c, ci) {
        if (c.tipo !== 'data') return;
        for (let r = 1; r < aoa.length; r++) {
            const ind = XLSX.utils.encode_cell({ r: r, c: ci });
            const s = serialeExcel_(aoa[r][ci]);
            if (s !== null) ws[ind] = { t: 'n', v: s, z: 'dd/mm/yyyy' };
        }
    });
    ws['!cols'] = colonne.map(function(c, ci) {
        let max = c.t.length;
        for (let r = 1; r < aoa.length; r++) max = Math.max(max, String(aoa[r][ci]).length);
        return { wch: Math.min(Math.max(max + 2, 8), c.largo ? 60 : 28) };
    });
    ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: aoa.length - 1, c: colonne.length - 1 } }) };

    const infoAoa = [
        ['NERD.TRACKER', info.conf.nome],
        ['Esportato il', quandoTesto_(info.quando)],
        ['Righe', info.righe.length + ' di ' + info.totale + ' ' + info.conf.unita]
    ];
    if (info.ordine) infoAoa.push(['Ordine', info.ordine]);
    if (info.filtri.length) info.filtri.forEach(function(f, i) { infoAoa.push([i === 0 ? 'Filtri' : '', f]); });
    else infoAoa.push(['Filtri', 'nessuno (lista completa)']);
    const wsInfo = XLSX.utils.aoa_to_sheet(infoAoa);
    wsInfo['!cols'] = [{ wch: 14 }, { wch: 60 }];

    const wb = XLSX.utils.book_new();
    const nomeFoglio = info.conf.unita.charAt(0).toUpperCase() + info.conf.unita.slice(1);
    XLSX.utils.book_append_sheet(wb, ws, nomeFoglio.replace(/[^\p{L}\p{N} ]/gu, '').slice(0, 31) || 'Lista');
    XLSX.utils.book_append_sheet(wb, wsInfo, 'Info');
    XLSX.writeFile(wb, nomeFileEsporta_(info, 'xlsx'), { compression: true });
}

// ------------------------------------------------------------------
// PDF con jsPDF + AutoTable
// ------------------------------------------------------------------
// I caratteri del PDF coprono l'alfabeto latino: lettere con segni non
// coperti perdono il segno (ō → o), emoji e altri alfabeti si tolgono.
const ESPORTA_COPERTI_ = /[ -~ -ÿıŒœʻʼˆ˚˜ -⁯⁴€™↑↓−∕]/;
function testoPdf_(s) {
    let fuori = '';
    for (const ch of String(s || '')) {
        if (ESPORTA_COPERTI_.test(ch)) { fuori += ch; continue; }
        const base = ch.normalize('NFD').replace(/[̀-ͯ]/g, '');
        if (base && ESPORTA_COPERTI_.test(base)) fuori += base;
    }
    return fuori.replace(/\s+/g, ' ').trim();
}

function base64DaBuffer_(buf) {
    const bytes = new Uint8Array(buf);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
}

let fontPdf_ = null; // { testo, testoForte, titolo } in base64, scaricati una volta
async function caricaFontPdf_() {
    if (fontPdf_) return fontPdf_;
    const chiavi = Object.keys(ESPORTA_FONT_);
    const dati = await Promise.all(chiavi.map(function(k) {
        return fetch(ESPORTA_FONT_[k]).then(function(r) {
            if (!r.ok) throw new Error('carattere non scaricato');
            return r.arrayBuffer();
        });
    }));
    fontPdf_ = {};
    chiavi.forEach(function(k, i) { fontPdf_[k] = base64DaBuffer_(dati[i]); });
    return fontPdf_;
}

function immagineDaBlob_(blob) {
    return new Promise(function(ok, ko) {
        const url = URL.createObjectURL(blob);
        const img = new Image();
        img.onload = function() { URL.revokeObjectURL(url); ok(img); };
        img.onerror = function() { URL.revokeObjectURL(url); ko(new Error('immagine non leggibile')); };
        img.src = url;
    });
}

// Copertina ritagliata 2:3 e rimpicciolita in JPEG: il PDF resta leggero.
async function copertinaPerPdf_(url, sessione) {
    // cache 'no-cache': la copia già in cache, presa dalle <img> della lista,
    // non ha i permessi CORS e il browser la rifiuterebbe (provato con AniList)
    let file = null;
    try {
        const r = await fetch(url, { mode: 'cors', cache: 'no-cache' });
        if (r.ok) file = await r.blob();
    } catch (e) { /* bloccata dal sito: si prova dal server */ }
    if (!file || !String(file.type).startsWith('image/')) file = await copertinaComeFile_(url, sessione);
    if (!file) return null;
    const img = await immagineDaBlob_(file);
    const L = 90, A = 135;
    const tela = document.createElement('canvas');
    tela.width = L; tela.height = A;
    const ctx = tela.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, L, A);
    const scala = Math.max(L / img.naturalWidth, A / img.naturalHeight);
    const w = img.naturalWidth * scala, h = img.naturalHeight * scala;
    ctx.drawImage(img, (L - w) / 2, (A - h) / 2, w, h);
    return tela.toDataURL('image/jpeg', 0.82);
}

function conLimiteDiTempo_(promessa, ms) {
    return Promise.race([promessa, new Promise(function(ok) { setTimeout(function() { ok(null); }, ms); })]);
}

async function copertinePerPdf_(righe, scrivi) {
    const sessione = (await supabaseClient.auth.getSession()).data.session;
    const risultati = new Array(righe.length).fill(null);
    let prossimo = 0, fatte = 0;
    const conUrl = righe.filter(function(r) { return r.immagine || r.miniatura || r.copertina; }).length;
    async function lavoratore() {
        while (prossimo < righe.length) {
            const i = prossimo++;
            const r = righe[i];
            const url = r.immagine || r.miniatura || r.copertina;
            if (!url) continue;
            try { risultati[i] = await conLimiteDiTempo_(copertinaPerPdf_(url, sessione || { access_token: '' }), 10000); }
            catch (e) { risultati[i] = null; }
            fatte++;
            scrivi('Preparo il PDF: copertine ' + fatte + ' di ' + conUrl + '…');
        }
    }
    await Promise.all([lavoratore(), lavoratore(), lavoratore(), lavoratore(), lavoratore(), lavoratore()]);
    return risultati;
}

async function logoPerPdf_() {
    try {
        const r = await fetch('icon-192.png');
        if (!r.ok) return null;
        const blob = await r.blob();
        return await new Promise(function(ok) {
            const fr = new FileReader();
            fr.onload = function() { ok(fr.result); };
            fr.onerror = function() { ok(null); };
            fr.readAsDataURL(blob);
        });
    } catch (e) { return null; }
}

async function esportaPdf_(info, scrivi) {
    scrivi('Preparo il PDF…');
    await caricaLibreria_('jspdf');
    await caricaLibreria_('autotable');
    const [font, logo, copertine] = await Promise.all([
        caricaFontPdf_().catch(function(e) { console.warn('Caratteri del PDF non scaricati, uso Helvetica:', e); return null; }),
        logoPerPdf_(),
        copertinePerPdf_(info.righe, scrivi)
    ]);
    scrivi('Impagino il PDF…');

    const jsPDF = window.jspdf.jsPDF;
    const doc = new jsPDF({ orientation: info.conf.verticale ? 'portrait' : 'landscape', unit: 'mm', format: 'a4', compress: true });
    let FT = 'helvetica', FTT = 'helvetica';
    if (font) {
        doc.addFileToVFS('NunitoSans-400.ttf', font.testo);
        doc.addFont('NunitoSans-400.ttf', 'Nunito', 'normal');
        doc.addFileToVFS('NunitoSans-800.ttf', font.testoForte);
        doc.addFont('NunitoSans-800.ttf', 'Nunito', 'bold');
        doc.addFileToVFS('Bricolage-800.ttf', font.titolo);
        doc.addFont('Bricolage-800.ttf', 'Bricolage', 'bold');
        FT = 'Nunito'; FTT = 'Bricolage';
    }
    const C = ESPORTA_COLORI_;
    const W = doc.internal.pageSize.getWidth();
    const H = doc.internal.pageSize.getHeight();
    const M = 12;

    // --- Testata: fascia blu notte, striscia arancio, logo come figurina ---
    doc.setFillColor.apply(doc, C.notte);
    doc.rect(0, 0, W, 26, 'F');
    doc.setFillColor.apply(doc, C.arancio);
    doc.rect(0, 26, W, 1.6, 'F');
    doc.roundedRect(M + 1.2, 6.2, 15, 15, 2.5, 2.5, 'F');
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(M, 5, 15, 15, 2.5, 2.5, 'F');
    if (logo) doc.addImage(logo, 'PNG', M + 1.5, 6.5, 12, 12);
    doc.setTextColor(255, 255, 255);
    doc.setFont(FTT, 'bold');
    doc.setFontSize(18);
    doc.text('NERD.TRACKER', M + 21, 12.8);
    doc.setFont(FT, 'normal');
    doc.setFontSize(10.5);
    doc.setTextColor.apply(doc, info.conf.colore);
    doc.text(testoPdf_(info.conf.nome), M + 21, 19.6);
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(9);
    doc.text('Esportato il ' + quandoTesto_(info.quando), W - M, 12.2, { align: 'right' });
    doc.setFont(FT, 'bold');
    doc.setFontSize(12);
    doc.text(info.righe.length + ' di ' + info.totale + ' ' + info.conf.unita, W - M, 19.6, { align: 'right' });

    // --- Filtri applicati, come etichette colorate ---
    let y = 35;
    doc.setFont(FT, 'bold');
    doc.setFontSize(9);
    doc.setTextColor.apply(doc, C.notte);
    doc.text('Filtri applicati', M, y + 1.2);
    const inizioChip = M + doc.getTextWidth('Filtri applicati') + 4;
    let x = inizioChip;
    const chip = info.filtri.length ? info.filtri.slice() : ['Nessun filtro: lista completa'];
    if (info.ordine) chip.push('Ordine: ' + info.ordine);
    doc.setFont(FT, 'normal');
    doc.setFontSize(8.5);
    chip.forEach(function(f, i) {
        let testo = testoPdf_(f);
        const spazio = W - M - inizioChip - 5;
        if (doc.getTextWidth(testo) > spazio) { // etichetta troppo lunga: si accorcia
            while (testo.length > 1 && doc.getTextWidth(testo + '…') > spazio) testo = testo.slice(0, -1);
            testo += '…';
        }
        const lw = doc.getTextWidth(testo) + 5;
        if (x + lw > W - M) { x = inizioChip; y += 7.5; }
        const vuoto = !info.filtri.length && i === 0;
        const ordine = !!info.ordine && i === chip.length - 1;
        if (ordine) {
            doc.setDrawColor.apply(doc, C.notte);
            doc.setLineWidth(0.3);
            doc.roundedRect(x, y - 3.2, lw, 6, 3, 3, 'S');
        } else {
            doc.setFillColor.apply(doc, vuoto ? C.vuoto : info.conf.colore);
            doc.roundedRect(x, y - 3.2, lw, 6, 3, 3, 'F');
        }
        doc.setTextColor.apply(doc, C.notte);
        doc.text(testo, x + 2.5, y + 1.1);
        x += lw + 2.5;
    });
    y += 8;

    // --- Tabella ---
    // colonne vuote in tutte le righe (es. Note, Film) non occupano spazio
    const colonne = colonneFormato_(info.conf, 'pdf').filter(function(c, i) {
        return i === 0 || info.righe.some(function(item) { return valoreTesto_(c, item) !== ''; });
    });
    const conCopertine = copertine.some(Boolean);
    const testa = (conCopertine ? [''] : []).concat(colonne.map(function(c) { return c.t; }));
    const corpo = info.righe.map(function(item) {
        const riga = colonne.map(function(c) { return testoPdf_(valoreTesto_(c, item)); });
        return conCopertine ? [''].concat(riga) : riga;
    });
    const stiliColonne = {};
    const spostamento = conCopertine ? 1 : 0;
    if (conCopertine) stiliColonne[0] = { cellWidth: 12, minCellHeight: 16 };
    colonne.forEach(function(c, i) {
        const k = i + spostamento;
        if (c.t === 'Titolo') stiliColonne[k] = { fontStyle: 'bold', cellWidth: info.conf.verticale ? 62 : 52 };
        else if (c.t === 'Note') stiliColonne[k] = { cellWidth: 'auto', minCellWidth: 40, fontSize: 7.5, textColor: C.tenue };
        else if (c.t === 'Generi') stiliColonne[k] = { cellWidth: 'auto', minCellWidth: 30, fontSize: 7.5 };
        else if (c.tipo === 'num') stiliColonne[k] = { halign: 'center', cellWidth: 'wrap' };
        else stiliColonne[k] = { cellWidth: 'wrap' };
    });
    const opzioni = {
        head: [testa], body: corpo, startY: y,
        margin: { left: M, right: M, top: 14, bottom: 16 },
        theme: 'grid',
        styles: { font: FT, fontStyle: 'normal', fontSize: 8.5, textColor: C.notte, lineColor: C.linea, lineWidth: 0.2,
            cellPadding: { top: 2, bottom: 2, left: 2.2, right: 2.2 }, valign: 'middle', overflow: 'linebreak' },
        headStyles: { font: FT, fontStyle: 'bold', fillColor: info.conf.colore, textColor: C.notte, lineColor: C.notte, lineWidth: 0.3, valign: 'middle' },
        alternateRowStyles: { fillColor: C.riga },
        columnStyles: stiliColonne,
        rowPageBreak: 'avoid',
        didParseCell: function(d) {
            // intestazioni allineate come i valori (numeri al centro)
            const st = stiliColonne[d.column.index];
            if (d.section === 'head' && st && st.halign) d.cell.styles.halign = st.halign;
        },
        didDrawCell: function(d) {
            if (!conCopertine || d.section !== 'body' || d.column.index !== 0) return;
            const img = copertine[d.row.index];
            const w = 9, h = 13.5;
            const cx = d.cell.x + (d.cell.width - w) / 2, cy = d.cell.y + (d.cell.height - h) / 2;
            if (img) {
                doc.addImage(img, 'JPEG', cx, cy, w, h);
                doc.setDrawColor.apply(doc, C.notte);
                doc.setLineWidth(0.25);
                doc.rect(cx, cy, w, h, 'S');
            } else {
                doc.setFillColor.apply(doc, C.vuoto);
                doc.rect(cx, cy, w, h, 'F');
            }
        }
    };
    if (typeof doc.autoTable === 'function') doc.autoTable(opzioni);
    else if (window.jspdf && typeof window.jspdf.autoTable === 'function') window.jspdf.autoTable(doc, opzioni);
    else throw new Error('impaginazione della tabella non disponibile');

    // --- Piede di pagina su ogni pagina ---
    const pagine = doc.getNumberOfPages();
    for (let p = 1; p <= pagine; p++) {
        doc.setPage(p);
        doc.setDrawColor.apply(doc, C.linea);
        doc.setLineWidth(0.3);
        doc.line(M, H - 10, W - M, H - 10);
        doc.setFont(FT, 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor.apply(doc, C.tenue);
        doc.text('NERD.TRACKER · ' + testoPdf_(info.conf.nome) + ' · ' + quandoTesto_(info.quando), M, H - 6);
        doc.text('Pagina ' + p + ' di ' + pagine, W - M, H - 6, { align: 'right' });
    }
    doc.setProperties({ title: 'NERD.TRACKER - ' + info.conf.nome, creator: 'NERD.TRACKER' });
    doc.save(nomeFileEsporta_(info, 'pdf'));
}
