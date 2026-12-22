// ==========================================
//   🎲 GIOCHI DA TAVOLO (Richiesta 70)
//   Sezione visibile solo a Yuri (YURI_USER_ID in config-auth.js: è solo
//   estetica, i dati li protegge la RLS "solo le proprie righe" della
//   tabella giochi_tavolo). Campi scelti da Yuri: titolo, copertina (solo da
//   BoardGameGeek, mai a mano), giocatori, durata, età, stato. Niente storico
//   delle partite. Le espansioni sono righe a parte collegate al gioco base
//   (base_bgg_id + base_titolo).
//   Ricerca su BoardGameGeek tramite la Edge Function `bgg-proxy` (il token
//   BGG è un secret del server). I termini BGG chiedono il logo
//   "Powered by BGG" con il link al sito: è nella barra dei filtri.
// ==========================================

let giochiList = [];
let currentSearchGiochi = '';
let currentFilterTipoGiochi = 'all';
let currentFilterStatoGiochi = 'all';
let targetEditIdGiochi = null;   // id della riga in modifica (null = nuovo gioco)
let datiBggGioco_ = null;        // dati BGG del gioco scelto nella ricerca (copertina, ID, gioco base)

const STATI_GIOCHI_ = ['Posseduto', 'Da comprare', 'Prestato'];

function statoBadgeGioco_(stato) {
    if (stato === 'Posseduto') return 'status-concluso';
    if (stato === 'Prestato') return 'status-in-corso';
    return 'status-in-arrivo';
}

function numeroOppureNull_(v) {
    const n = parseInt(v, 10);
    return isNaN(n) || n <= 0 ? null : n;
}

// "3-4", "2", "2+" ... per giocatori e durata
function intervalloTesto_(min, max) {
    if (min && max && min !== max) return min + '-' + max;
    return String(min || max || '');
}

async function getGiochiDataSB_() {
    const { data, error } = await supabaseClient.from('giochi_tavolo').select('*').order('titolo', { ascending: true });
    if (error) throw error;
    return (data || []).map(function(g) {
        return {
            id: g.id, titolo: g.titolo, tipo: g.tipo || 'gioco',
            bggId: g.bgg_id || null, baseBggId: g.base_bgg_id || null, baseTitolo: g.base_titolo || '',
            copertina: g.copertina || '', miniatura: g.miniatura || '',
            giocMin: g.giocatori_min, giocMax: g.giocatori_max,
            durMin: g.durata_min, durMax: g.durata_max, eta: g.eta_min,
            stato: g.stato || 'Posseduto', creatoIl: g.creato_il || ''
        };
    });
}

// Riga del database dai dati del modulo
function rigaGiocoDaDati_(dati) {
    return {
        titolo: dati.titolo, tipo: dati.tipo,
        bgg_id: dati.bggId, base_bgg_id: dati.tipo === 'espansione' ? dati.baseBggId : null,
        base_titolo: dati.tipo === 'espansione' ? (dati.baseTitolo || '') : '',
        copertina: dati.copertina || '', miniatura: dati.miniatura || '',
        giocatori_min: dati.giocMin, giocatori_max: dati.giocMax,
        durata_min: dati.durMin, durata_max: dati.durMax, eta_min: dati.eta,
        stato: dati.stato
    };
}

function erroreGiocoLeggibile_(err) {
    // indice unico (user_id, bgg_id): lo stesso gioco BGG non si aggiunge due volte
    if (err && err.code === '23505') return 'Questo gioco è già nella lista.';
    return (err && err.message) ? err.message : String(err);
}

async function addGiocoSB_(dati) {
    const { error } = await supabaseClient.from('giochi_tavolo').insert([rigaGiocoDaDati_(dati)]);
    if (error) throw error;
    return getGiochiDataSB_();
}

async function updateGiocoSB_(id, dati) {
    const { error } = await supabaseClient.from('giochi_tavolo').update(rigaGiocoDaDati_(dati)).eq('id', id);
    if (error) throw error;
    return getGiochiDataSB_();
}

async function deleteGiocoSB_(id) {
    const { error } = await supabaseClient.from('giochi_tavolo').delete().eq('id', id);
    if (error) throw error;
    return getGiochiDataSB_();
}

function caricaDatiGiochi() {
    document.getElementById('loadingGiochi').style.display = 'block';
    document.getElementById('giochiTable').style.display = 'none';
    getGiochiDataSB_().then(function(data) {
        giochiList = data || [];
        document.getElementById('loadingGiochi').style.display = 'none';
        document.getElementById('giochiTable').style.display = 'table';
        renderListGiochi();
    }).catch(function(err) {
        console.error('Errore caricamento giochi da tavolo da Supabase:', err);
        document.getElementById('loadingGiochi').style.display = 'none';
        alert('❌ Errore nel caricamento dei giochi da tavolo. Controlla la console per i dettagli.');
    });
}

// Titolo del gioco base di un'espansione: quello scelto da Yuri se il gioco
// base è nella sua lista (così segue un cambio di nome), altrimenti quello BGG.
function titoloBaseGioco_(item) {
    if (item.tipo !== 'espansione') return '';
    if (item.baseBggId) {
        const base = giochiList.find(function(g) { return g.bggId === item.baseBggId && g.tipo !== 'espansione'; });
        if (base) return base.titolo;
    }
    return item.baseTitolo || '';
}

// Filtri Giocatori, Durata ed Età (Richiesta 72), nel senso "si può giocare
// così" scelto dall'owner. Un gioco senza quel dato non passa il filtro attivo.
//  - Giocatori N: N è tra il minimo e il massimo del gioco ("7" = 7 o più);
//  - Durata X: anche la partita più lunga finisce entro X minuti ("oltre": la
//    partita più lunga supera le 2 ore). Richiesta 85: prima contava la partita
//    più breve, e "Fino a 1 ora" mostrava anche i giochi da 60-120 minuti;
//  - Età N: l'età minima del gioco è N o meno.
function passaFiltriNumericiGiochi_(item) {
    const giocatori = document.getElementById('filterGiocatoriGiochi').value;
    if (giocatori !== 'all') {
        const n = parseInt(giocatori, 10);
        const min = item.giocMin || item.giocMax;
        const max = item.giocMax || item.giocMin;
        if (!min || !max) return false;
        if (n >= 7 ? max < 7 : (n < min || n > max)) return false;
    }
    const durata = document.getElementById('filterDurataGiochi').value;
    if (durata !== 'all') {
        const corta = item.durMin || item.durMax;
        const lunga = item.durMax || item.durMin;
        if (!corta) return false;
        if (durata === 'oltre' ? lunga <= 120 : lunga > parseInt(durata, 10)) return false;
    }
    const eta = document.getElementById('filterEtaGiochi').value;
    if (eta !== 'all') {
        if (!item.eta || item.eta > parseInt(eta, 10)) return false;
    }
    return true;
}

function renderListGiochi() {
    const tbody = document.getElementById('giochiTableBody');
    if (!tbody) return;
    tbody.innerHTML = '';

    const conta = function(stato) { return giochiList.filter(function(g) { return g.stato === stato; }).length; };
    const nEspansioni = giochiList.filter(function(g) { return g.tipo === 'espansione'; }).length;
    document.getElementById('statGiochiTotali').innerText = String(giochiList.length - nEspansioni) + ' + ' + nEspansioni + ' esp.';
    document.getElementById('statGiochiPosseduti').innerText = String(conta('Posseduto'));
    document.getElementById('statGiochiDaComprare').innerText = String(conta('Da comprare'));

    const termine = (currentSearchGiochi || '').toLowerCase().trim();
    const filtrati = giochiList.filter(function(item) {
        const matchesSearch = !termine ||
            (item.titolo || '').toLowerCase().includes(termine) ||
            titoloBaseGioco_(item).toLowerCase().includes(termine);
        const matchesTipo = currentFilterTipoGiochi === 'all' || item.tipo === currentFilterTipoGiochi;
        const matchesStato = currentFilterStatoGiochi === 'all' || item.stato === currentFilterStatoGiochi;
        return matchesSearch && matchesTipo && matchesStato && passaFiltriNumericiGiochi_(item);
    });

    // "Giochi con le loro espansioni": ogni espansione subito sotto il suo
    // gioco base (in ordine alfabetico del gioco base), poi per titolo.
    const sortVal = document.getElementById('sortSelGiochi').value;
    const chiaveGruppo = function(g) { return ((g.tipo === 'espansione' && titoloBaseGioco_(g)) || g.titolo || '').toLowerCase(); };
    filtrati.sort(function(a, b) {
        if (sortVal === 'title-asc') return (a.titolo || '').localeCompare(b.titolo || '');
        if (sortVal === 'title-desc') return (b.titolo || '').localeCompare(a.titolo || '');
        if (sortVal === 'recenti') return String(b.creatoIl).localeCompare(String(a.creatoIl));
        const c = chiaveGruppo(a).localeCompare(chiaveGruppo(b));
        if (c !== 0) return c;
        const tA = a.tipo === 'espansione' ? 1 : 0;
        const tB = b.tipo === 'espansione' ? 1 : 0;
        if (tA !== tB) return tA - tB;
        return (a.titolo || '').localeCompare(b.titolo || '');
    });

    const countEl = document.getElementById('countGiochi');
    if (countEl) countEl.textContent = filtrati.length + ' di ' + giochiList.length;
    listeEsportabili_.giochi = filtrati; // Richiesta 79: ⬇️ Esporta usa le righe mostrate
    aggiornaSchedaOpera_('giochi'); // Richiesta 87: ridisegna la scheda del gioco se è aperta

    filtrati.forEach(function(item) {
        const tr = document.createElement('tr');
        const titolo = escapeHtmlLog(item.titolo || 'Senza titolo');

        let avatarHTML = '<div class="gioco-copertina gioco-copertina-vuota">🎲</div>';
        const img = item.miniatura || item.copertina;
        if (img) {
            const grande = (item.copertina || img).replace(/'/g, "\\'");
            avatarHTML = `<img src="${escapeHtmlLog(img)}" class="gioco-copertina" alt="Copertina" loading="lazy" onclick="apriLightbox('${escapeHtmlLog(grande)}')">`;
        }

        let baseHTML = '';
        const base = titoloBaseGioco_(item);
        if (item.tipo === 'espansione') {
            baseHTML = `<div class="genre-tags-list" style="color: var(--accent);">🧩 Espansione${base ? ' di: ' + escapeHtmlLog(base) : ''}</div>`;
        }

        const pezzi = [];
        const giocatori = intervalloTesto_(item.giocMin, item.giocMax);
        if (giocatori) pezzi.push('👥 ' + giocatori);
        const durata = intervalloTesto_(item.durMin, item.durMax);
        if (durata) pezzi.push('⏱️ ' + durata + "'");
        if (item.eta) pezzi.push('🔞 ' + item.eta + '+');
        const infoHTML = pezzi.length ? `<div class="gioco-info">${pezzi.join('<span class="gioco-sep">·</span>')}</div>` : '';

        const infoBtn = item.bggId
            ? `<a class="action-icon-btn info-azioni" href="https://boardgamegeek.com/boardgame/${item.bggId}" target="_blank" rel="noopener noreferrer" title="Apri la scheda su BoardGameGeek">ℹ️</a>`
            : `<button class="action-icon-btn info-azioni" disabled title="Gioco inserito a mano: nessuna scheda BoardGameGeek">ℹ️</button>`;

        // data-label e classi td-*: servono alle schede su telefono (css "LISTE A SCHEDE")
        tr.innerHTML = `
            <td class="media-title td-titolo">
                <div style="display: flex; align-items: center; gap: 12px;">
                    ${avatarHTML}
                    <div style="display: flex; flex-direction: column; gap: 3px; min-width: 0;">
                        <div style="font-weight: 600;">${titolo}</div>
                        ${baseHTML}
                        ${infoHTML}
                    </div>
                </div>
            </td>
            <td data-label="Stato"><span class="status-badge ${statoBadgeGioco_(item.stato)}">${escapeHtmlLog(item.stato)}</span></td>
            <td class="td-azioni" style="text-align: center; white-space:nowrap;">
                ${infoBtn}
                <button class="action-icon-btn" onclick="condividiOpera('giochi', ${item.id})" title="Condividi la scheda">📤</button>
                <button class="action-icon-btn btn-modifica" onclick="apriModificaGioco(${item.id})" title="Modifica">✏️</button>
                <button class="action-icon-btn btn-elimina" onclick="rimuoviGioco(${item.id})" title="Elimina">🗑️</button>
            </td>
        `;
        tbody.appendChild(tr);
    });
}

function resetFiltriGiochi() {
    currentSearchGiochi = '';
    currentFilterTipoGiochi = 'all';
    currentFilterStatoGiochi = 'all';
    document.getElementById('searchInpGiochi').value = '';
    document.getElementById('sortSelGiochi').value = 'gruppi';
    ['filterGiocatoriGiochi', 'filterDurataGiochi', 'filterEtaGiochi'].forEach(function(id) {
        document.getElementById(id).value = 'all';
    });
    ['filterGroupTipoGiochi', 'filterGroupStatoGiochi'].forEach(function(groupId) {
        const group = document.getElementById(groupId);
        if (!group) return;
        group.querySelectorAll('.filter-btn').forEach(function(btn) { btn.classList.remove('active'); });
        const first = group.querySelector('.filter-btn');
        if (first) first.classList.add('active');
    });
    renderListGiochi();
    showToast('Filtri Giochi azzerati', 'success');
}

document.getElementById('searchInpGiochi').oninput = function(e) { currentSearchGiochi = e.target.value; renderListGiochi(); };
document.getElementById('sortSelGiochi').onchange = renderListGiochi;
['filterGiocatoriGiochi', 'filterDurataGiochi', 'filterEtaGiochi'].forEach(function(id) {
    document.getElementById(id).onchange = renderListGiochi;
});
document.getElementById('btnResetFiltriGiochi').onclick = resetFiltriGiochi;
[['filterGroupTipoGiochi', 'data-tipo'], ['filterGroupStatoGiochi', 'data-stato']].forEach(function(coppia) {
    document.querySelectorAll('#' + coppia[0] + ' .filter-btn').forEach(function(btn) {
        btn.onclick = function(e) {
            document.querySelectorAll('#' + coppia[0] + ' .filter-btn').forEach(function(b) { b.classList.remove('active'); });
            e.currentTarget.classList.add('active');
            const valore = e.currentTarget.getAttribute(coppia[1]);
            if (coppia[0] === 'filterGroupTipoGiochi') currentFilterTipoGiochi = valore;
            else currentFilterStatoGiochi = valore;
            renderListGiochi();
        };
    });
});

// ------------------------------------------
// Modulo nuovo / modifica
// ------------------------------------------

// Il campo "Espansione di" si vede solo per le espansioni; propone i giochi
// base già in lista.
function aggiornaCampoBaseGiochi_() {
    const espansione = document.getElementById('inpTipoGiochi').value === 'espansione';
    document.getElementById('gruppoBaseGiochi').style.display = espansione ? '' : 'none';
    const lista = document.getElementById('listaBasiGiochi');
    lista.innerHTML = giochiList
        .filter(function(g) { return g.tipo !== 'espansione'; })
        .map(function(g) { return '<option value="' + escapeHtmlLog(g.titolo) + '"></option>'; })
        .join('');
}

// Anteprima della copertina nel modulo (arriva solo da BoardGameGeek)
function aggiornaCopertinaModuloGiochi_() {
    const box = document.getElementById('giochiCopertinaAnteprima');
    const img = datiBggGioco_ && (datiBggGioco_.miniatura || datiBggGioco_.copertina);
    box.innerHTML = img
        ? `<img src="${escapeHtmlLog(img)}" alt="Copertina"><span>Copertina da BoardGameGeek</span>`
        : '<span>Nessuna copertina: arriva solo scegliendo il gioco dalla ricerca 🔎.</span>';
}

function svuotaModuloGiochi_() {
    document.getElementById('giochiForm').reset();
    document.getElementById('inpStatoGiochi').value = 'Posseduto';
    document.getElementById('inpTipoGiochi').value = 'gioco';
    document.getElementById('giochiCandidatiWrapper').innerHTML = '';
    datiBggGioco_ = null;
}

document.getElementById('btnNuovoGioco').onclick = function() {
    targetEditIdGiochi = null;
    svuotaModuloGiochi_();
    document.getElementById('modalTitleGiochi').innerText = 'Aggiungi Gioco da Tavolo';
    aggiornaCampoBaseGiochi_();
    aggiornaCopertinaModuloGiochi_();
    document.getElementById('modalOverlayGiochi').classList.add('active');
};

document.getElementById('inpTipoGiochi').onchange = aggiornaCampoBaseGiochi_;

// Richiesta 75: "Aggiungi alla mia lista" da una scheda condivisa (solo per
// Yuri, l'unico con la sezione): modulo già compilato, copertina BGG compresa.
function precompilaGiocoDaScheda_(d) {
    const pre = d.pre || {};
    document.getElementById('btnNuovoGioco').click();
    datiBggGioco_ = {
        id: pre.bggId || null, copertina: d.immagine || '', miniatura: pre.miniatura || '',
        baseBggId: pre.baseBggId || null, baseTitolo: pre.baseTitolo || ''
    };
    document.getElementById('inpTitoloGiochi').value = d.titolo || '';
    document.getElementById('inpTipoGiochi').value = pre.tipoGioco === 'espansione' ? 'espansione' : 'gioco';
    document.getElementById('inpBaseGiochi').value = pre.baseTitolo || '';
    document.getElementById('inpGiocMinGiochi').value = pre.giocMin || '';
    document.getElementById('inpGiocMaxGiochi').value = pre.giocMax || '';
    document.getElementById('inpDurMinGiochi').value = pre.durMin || '';
    document.getElementById('inpDurMaxGiochi').value = pre.durMax || '';
    document.getElementById('inpEtaGiochi').value = pre.eta || '';
    aggiornaCampoBaseGiochi_();
    aggiornaCopertinaModuloGiochi_();
}
window.precompilaGiocoDaScheda_ = precompilaGiocoDaScheda_;

window.apriModificaGioco = function(id) {
    const item = giochiList.find(function(g) { return g.id === id; });
    if (!item) return;
    targetEditIdGiochi = id;
    svuotaModuloGiochi_();
    datiBggGioco_ = {
        id: item.bggId, copertina: item.copertina, miniatura: item.miniatura,
        baseBggId: item.baseBggId, baseTitolo: item.baseTitolo
    };
    document.getElementById('modalTitleGiochi').innerText = 'Modifica Gioco da Tavolo';
    document.getElementById('inpTitoloGiochi').value = item.titolo || '';
    document.getElementById('inpTipoGiochi').value = item.tipo || 'gioco';
    document.getElementById('inpBaseGiochi').value = titoloBaseGioco_(item);
    document.getElementById('inpGiocMinGiochi').value = item.giocMin || '';
    document.getElementById('inpGiocMaxGiochi').value = item.giocMax || '';
    document.getElementById('inpDurMinGiochi').value = item.durMin || '';
    document.getElementById('inpDurMaxGiochi').value = item.durMax || '';
    document.getElementById('inpEtaGiochi').value = item.eta || '';
    document.getElementById('inpStatoGiochi').value = item.stato || 'Posseduto';
    aggiornaCampoBaseGiochi_();
    aggiornaCopertinaModuloGiochi_();
    document.getElementById('modalOverlayGiochi').classList.add('active');
};

document.getElementById('giochiForm').onsubmit = function(e) {
    e.preventDefault();
    const btn = document.getElementById('btnSalvaGiochi');
    const tipo = document.getElementById('inpTipoGiochi').value === 'espansione' ? 'espansione' : 'gioco';
    const baseTesto = document.getElementById('inpBaseGiochi').value.trim();
    let durMin = numeroOppureNull_(document.getElementById('inpDurMinGiochi').value);
    let durMax = numeroOppureNull_(document.getElementById('inpDurMaxGiochi').value);
    let giocMin = numeroOppureNull_(document.getElementById('inpGiocMinGiochi').value);
    let giocMax = numeroOppureNull_(document.getElementById('inpGiocMaxGiochi').value);
    if (giocMin && giocMax && giocMin > giocMax) { const t = giocMin; giocMin = giocMax; giocMax = t; }
    if (durMin && durMax && durMin > durMax) { const t = durMin; durMin = durMax; durMax = t; }

    // Gioco base: se il nome scritto è un gioco della lista prende il suo ID
    // BGG; se è rimasto quello proposto da BGG tiene l'ID di BGG.
    let baseBggId = null;
    if (tipo === 'espansione' && baseTesto) {
        const inLista = giochiList.find(function(g) { return g.tipo !== 'espansione' && g.titolo.toLowerCase() === baseTesto.toLowerCase(); });
        if (inLista) baseBggId = inLista.bggId;
        else if (datiBggGioco_ && datiBggGioco_.baseTitolo && datiBggGioco_.baseTitolo.toLowerCase() === baseTesto.toLowerCase()) baseBggId = datiBggGioco_.baseBggId;
    }

    const dati = {
        titolo: document.getElementById('inpTitoloGiochi').value.trim(),
        tipo: tipo,
        bggId: datiBggGioco_ ? datiBggGioco_.id || null : null,
        baseBggId: baseBggId,
        baseTitolo: baseTesto,
        copertina: datiBggGioco_ ? datiBggGioco_.copertina || '' : '',
        miniatura: datiBggGioco_ ? datiBggGioco_.miniatura || '' : '',
        giocMin: giocMin, giocMax: giocMax, durMin: durMin, durMax: durMax,
        eta: numeroOppureNull_(document.getElementById('inpEtaGiochi').value),
        stato: STATI_GIOCHI_.includes(document.getElementById('inpStatoGiochi').value) ? document.getElementById('inpStatoGiochi').value : 'Posseduto'
    };
    if (!dati.titolo) {
        showToast('Inserisci almeno il titolo.', 'error');
        return;
    }

    btn.innerText = 'Salvataggio...';
    btn.disabled = true;
    const isEdit = targetEditIdGiochi !== null;
    const azione = isEdit ? updateGiocoSB_(targetEditIdGiochi, dati) : addGiocoSB_(dati);
    azione.then(function(data) {
        giochiList = data || [];
        ricercaGlobaleIndice = null; // Richiesta 87: la ricerca della Home si ricarica
        chiudiModale('Giochi');
        renderListGiochi();
        showToast(isEdit ? 'Gioco aggiornato' : 'Gioco aggiunto', 'success');
    }).catch(function(err) {
        console.error('Errore salvataggio gioco da tavolo:', err);
        showToast('❌ ' + erroreGiocoLeggibile_(err), 'error');
    }).finally(function() {
        btn.innerText = 'Salva';
        btn.disabled = false;
    });
};

window.rimuoviGioco = function(id) {
    const item = giochiList.find(function(g) { return g.id === id; });
    if (!item) return;
    if (!confirm("Eliminare definitivamente '" + item.titolo + "'?")) return;
    deleteGiocoSB_(id).then(function(data) {
        giochiList = data || [];
        ricercaGlobaleIndice = null; // Richiesta 87: la ricerca della Home si ricarica
        renderListGiochi();
        showToast('Gioco eliminato', 'success');
    }).catch(function(err) {
        console.error('Errore eliminazione gioco da tavolo:', err);
        alert("❌ Errore durante l'eliminazione.");
    });
};

// ------------------------------------------
// 🔎 Ricerca su BoardGameGeek (Edge Function bgg-proxy)
// ------------------------------------------
let ultimiCandidatiGiochi_ = [];

async function cercaGiochiBgg_(query) {
    const { data, error } = await supabaseClient.functions.invoke('bgg-proxy', { body: { action: 'search', query: query } });
    if (error) {
        let messaggio = error.message || String(error);
        try {
            const corpo = error.context && typeof error.context.json === 'function' ? await error.context.json() : null;
            if (corpo && corpo.error) messaggio = corpo.error;
        } catch (e) { /* risposta non JSON: resta il messaggio generico */ }
        throw new Error(messaggio);
    }
    return Array.isArray(data) ? data : [];
}

function apriRicercaGiochi() {
    const query = document.getElementById('inpTitoloGiochi').value.trim();
    const wrap = document.getElementById('giochiCandidatiWrapper');
    if (!query) {
        showToast('Scrivi il nome del gioco, poi premi 🔎 Cerca.', 'error');
        return;
    }
    wrap.innerHTML = '<div style="color:var(--text-muted); font-size:13px; margin-bottom:12px;">⏳ Cerco su BoardGameGeek...</div>';
    cercaGiochiBgg_(query).then(function(giochi) {
        renderCandidatiGiochi_(giochi);
    }).catch(function(err) {
        console.error('Errore ricerca BoardGameGeek:', err);
        wrap.innerHTML = '<div style="color:var(--danger); font-size:13px; margin-bottom:12px;">❌ Ricerca non riuscita: ' + escapeHtmlLog(err.message || String(err)) + '. Puoi inserire il gioco a mano.</div>';
    });
}
window.apriRicercaGiochi = apriRicercaGiochi;

function renderCandidatiGiochi_(giochi) {
    ultimiCandidatiGiochi_ = giochi || [];
    const wrap = document.getElementById('giochiCandidatiWrapper');
    if (ultimiCandidatiGiochi_.length === 0) {
        wrap.innerHTML = '<div style="color:var(--text-muted); font-size:13px; margin-bottom:12px;">Nessun risultato su BoardGameGeek: prova con il nome inglese, oppure inserisci il gioco a mano (senza copertina).</div>';
        return;
    }
    wrap.innerHTML = '';
    const label = document.createElement('div');
    label.className = 'giochi-candidati-titolo';
    label.innerText = '🔎 Scegli il gioco giusto (' + ultimiCandidatiGiochi_.length + ' risultati):';
    wrap.appendChild(label);
    const grid = document.createElement('div');
    grid.className = 'giochi-candidati';
    ultimiCandidatiGiochi_.forEach(function(c, i) {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'giochi-candidato';
        const img = c.miniatura
            ? `<img src="${escapeHtmlLog(c.miniatura)}" alt="" loading="lazy">`
            : '<div class="giochi-candidato-vuoto">🎲</div>';
        const sotto = [];
        if (c.anno) sotto.push(String(c.anno));
        const giocatori = intervalloTesto_(c.giocatoriMin, c.giocatoriMax);
        if (giocatori) sotto.push('👥 ' + giocatori);
        const base = baseProposta_(c);
        const tipo = c.tipo === 'espansione'
            ? '<div class="giochi-candidato-esp">🧩 Espansione' + (base ? ' di ' + escapeHtmlLog(base.nome) : '') + '</div>'
            : '';
        card.innerHTML = img + `<div class="giochi-candidato-testo"><div class="giochi-candidato-nome">${escapeHtmlLog(c.titolo)}</div>${tipo}<div class="giochi-candidato-sotto">${escapeHtmlLog(sotto.join(' · '))}</div></div>`;
        card.onclick = function() { scegliCandidatoGioco_(i); };
        grid.appendChild(card);
    });
    wrap.appendChild(grid);
}

// Nomi alternativi BGG in alfabeto latino (italiano, inglese...): BGG non
// dice la lingua, quindi si propongono tutti e il titolo lo sceglie Yuri.
// Quelli con parole italiane comuni ("I Coloni di Catan", "Gioco di Carte")
// vengono per primi: Catan da solo ha più di 40 nomi.
const PAROLE_ITALIANE_GIOCHI_ = /(^|[\s:'])(il|lo|la|i|gli|le|un|una|di|del|della|dei|delle|degli|e|gioco|carte|dadi|leggende|isola|regno|viaggio)(?=[\s:]|$)/i;
function nomiLatiniGioco_(c) {
    const latini = (c.nomiAlternativi || []).filter(function(n) {
        return /^[ -~ -ɏ‐-‧]+$/.test(n);
    });
    const italiani = latini.filter(function(n) { return PAROLE_ITALIANE_GIOCHI_.test(n); });
    return italiani.concat(latini.filter(function(n) { return !PAROLE_ITALIANE_GIOCHI_.test(n); }));
}

// Gioco base di un'espansione BGG: se uno dei giochi base indicati da BGG è
// già in lista si usa quello (un'espansione può valere per più giochi base).
function baseProposta_(c) {
    const basi = c.basi || [];
    const inLista = basi.find(function(b) {
        return giochiList.some(function(g) { return g.bggId === b.id && g.tipo !== 'espansione'; });
    });
    return inLista || basi[0] || null;
}

function scegliCandidatoGioco_(indice) {
    const c = ultimiCandidatiGiochi_[indice];
    if (!c) return;
    // Gioco base: se uno dei giochi base indicati da BGG è già in lista si usa quello
    const base = baseProposta_(c);

    datiBggGioco_ = {
        id: c.id, copertina: c.copertina || '', miniatura: c.miniatura || '',
        baseBggId: base ? base.id : null, baseTitolo: base ? base.nome : ''
    };

    // In modifica il titolo scelto da Yuri resta; per un gioco nuovo si propone quello BGG
    const titoloEl = document.getElementById('inpTitoloGiochi');
    if (targetEditIdGiochi === null || !titoloEl.value.trim()) titoloEl.value = c.titolo || '';

    document.getElementById('inpTipoGiochi').value = c.tipo === 'espansione' ? 'espansione' : 'gioco';
    if (base) {
        const inLista = giochiList.find(function(g) { return g.bggId === base.id && g.tipo !== 'espansione'; });
        document.getElementById('inpBaseGiochi').value = inLista ? inLista.titolo : base.nome;
    } else {
        document.getElementById('inpBaseGiochi').value = '';
    }
    document.getElementById('inpGiocMinGiochi').value = c.giocatoriMin || '';
    document.getElementById('inpGiocMaxGiochi').value = c.giocatoriMax || '';
    document.getElementById('inpDurMinGiochi').value = c.durataMin || c.durata || '';
    document.getElementById('inpDurMaxGiochi').value = c.durataMax || c.durata || '';
    document.getElementById('inpEtaGiochi').value = c.etaMin || '';
    aggiornaCampoBaseGiochi_();
    aggiornaCopertinaModuloGiochi_();

    // Altri nomi del gioco come bottoni: un tocco li mette nel titolo
    const nomi = nomiLatiniGioco_(c).filter(function(n) { return n !== c.titolo; });
    const wrap = document.getElementById('giochiCandidatiWrapper');
    wrap.innerHTML = '<div class="giochi-scelto">✅ Dati presi da BoardGameGeek.' +
        (nomi.length ? ' Altri nomi del gioco (tocca per usarlo come titolo):' : '') + '</div>';
    if (nomi.length) {
        const riga = document.createElement('div');
        riga.className = 'giochi-nomi';
        [c.titolo].concat(nomi).forEach(function(n) {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'giochi-nome';
            b.textContent = n;
            b.onclick = function() { titoloEl.value = n; };
            riga.appendChild(b);
        });
        wrap.appendChild(riga);
    }
}
