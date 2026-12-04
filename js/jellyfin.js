// ==========================================
//   🔗 JELLYFIN: CODA "DA COLLEGARE" (Richiesta 74)
// ==========================================
// Quando Gabriele finisce un episodio o un film su Jellyfin, la Edge Function
// jellyfin-webhook (progetto jellyfin-connector) fa avanzare il tracker da sola.
// Se non riconosce l'opera con sicurezza, l'evento resta "in coda": qui la si
// vede e la si collega, ignora o riprova. Le azioni le fa la Edge Function
// (stesse regole del sito, orario della visione di Jellyfin); il sito legge
// solo jellyfin_eventi (RLS: solo le proprie righe). Solo per l'owner.

let codaJellyfin_ = [];          // eventi in coda (righe di jellyfin_eventi)
let opereJellyfin_ = null;       // { anime: [...], serie: [...], cinema: [...] } per "Collega a"
let jellyfinOccupato_ = false;   // un'azione alla volta

function escJf_(s) {
    return String(s === undefined || s === null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function isOwnerJellyfin_(session) {
    return !!(session && session.user && session.user.id === OWNER_USER_ID);
}

// Pallino sul ⋯ del telefono: acceso se c'è qualcosa da vedere nel menu
// (patch notes non lette o eventi da collegare).
function aggiornaPallinoMenu_() {
    const pallino = document.getElementById('menuMobileBadge');
    if (!pallino) return;
    const acceso = ['patchNotesBadge', 'jellyfinBadge'].some(function(id) {
        const el = document.getElementById(id);
        return !!el && el.style.display !== 'none' && (!el.closest('button') || el.closest('button').style.display !== 'none');
    });
    pallino.style.display = acceso ? '' : 'none';
}

// Numero di eventi in coda: pulsante e numerino visibili solo se ce ne sono.
async function aggiornaBadgeJellyfin() {
    const btn = document.getElementById('btnJellyfin');
    const badge = document.getElementById('jellyfinBadge');
    if (!btn || !badge) return;
    try {
        const sess = await supabaseClient.auth.getSession();
        if (!isOwnerJellyfin_(sess.data && sess.data.session)) {
            btn.style.display = 'none';
            aggiornaPallinoMenu_();
            return;
        }
        const res = await supabaseClient.from('jellyfin_eventi')
            .select('id', { count: 'exact', head: true }).eq('stato', 'in_coda');
        if (res.error) throw res.error;
        const n = res.count || 0;
        btn.style.display = n > 0 ? '' : 'none';
        badge.innerText = n > 9 ? '9+' : String(n);
    } catch (err) {
        console.warn('Coda Jellyfin non disponibile: ' + (err && err.message ? err.message : err));
        btn.style.display = 'none';
    }
    aggiornaPallinoMenu_();
}

// Ricontrolla quando si torna sulla scheda (un episodio finito nel frattempo).
document.addEventListener('visibilitychange', function() {
    if (document.visibilityState === 'visible') aggiornaBadgeJellyfin();
});

async function caricaOpereJellyfin_() {
    if (opereJellyfin_) return opereJellyfin_;
    const [a, s, c] = await Promise.all([
        supabaseClient.from('anime').select('titolo').order('titolo', { ascending: true }),
        supabaseClient.from('serie_tv').select('titolo').order('titolo', { ascending: true }),
        supabaseClient.from('cinema').select('titolo').order('titolo', { ascending: true })
    ]);
    [a, s, c].forEach(function(r) { if (r.error) throw r.error; });
    const titoli = function(r) { return (r.data || []).map(function(x) { return x.titolo; }).filter(Boolean); };
    opereJellyfin_ = { anime: titoli(a), serie: titoli(s), cinema: titoli(c) };
    return opereJellyfin_;
}

window.apriCodaJellyfin = async function() {
    if (typeof chiudiMenuMobile === 'function') chiudiMenuMobile();
    document.getElementById('modalOverlayJellyfin').classList.add('active');
    opereJellyfin_ = null; // titoli sempre freschi (un'opera appena aggiunta)
    await ricaricaCodaJellyfin_();
};

window.chiudiCodaJellyfin = function() {
    document.getElementById('modalOverlayJellyfin').classList.remove('active');
};

async function ricaricaCodaJellyfin_() {
    const box = document.getElementById('jellyfinCodaLista');
    box.innerHTML = '<div class="jf-vuota">Caricamento…</div>';
    try {
        const [res] = await Promise.all([
            supabaseClient.from('jellyfin_eventi')
                .select('id,visto_il,tipo_item,item_id,nome,serie_nome,serie_id,stagione,episodio,episodio_fine,motivo,dettaglio,proposta')
                .eq('stato', 'in_coda').order('visto_il', { ascending: true }),
            caricaOpereJellyfin_()
        ]);
        if (res.error) throw res.error;
        codaJellyfin_ = res.data || [];
        renderCodaJellyfin_();
    } catch (err) {
        console.error('Errore caricamento coda Jellyfin: ', err);
        box.innerHTML = '<div class="jf-vuota">⚠️ Non riesco a leggere la coda. Riprova tra poco.</div>';
    }
    aggiornaBadgeJellyfin();
}

// Raggruppa gli eventi per serie (episodi) o per film: si collegano insieme.
function gruppiCodaJellyfin_() {
    const gruppi = [];
    const perChiave = {};
    codaJellyfin_.forEach(function(ev) {
        const chiave = ev.tipo_item === 'Episode' ? 'serie:' + (ev.serie_id || ev.id) : 'film:' + (ev.item_id || ev.id);
        if (!perChiave[chiave]) {
            perChiave[chiave] = { chiave: chiave, film: ev.tipo_item === 'Movie', eventi: [] };
            gruppi.push(perChiave[chiave]);
        }
        perChiave[chiave].eventi.push(ev);
    });
    return gruppi;
}

function orarioJellyfin_(iso) {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit' }) + ' ' +
        d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
}

function etichettaEventoJellyfin_(ev) {
    if (ev.tipo_item === 'Movie') return 'visto il ' + orarioJellyfin_(ev.visto_il);
    const ep = ev.episodio_fine && ev.episodio_fine !== ev.episodio ? ev.episodio + '-' + ev.episodio_fine : ev.episodio;
    return 'S' + (ev.stagione === null ? '?' : ev.stagione) + ' E' + (ep === null ? '?' : ep) + ' · ' + orarioJellyfin_(ev.visto_il);
}

function opzioniCollegaJellyfin_(g) {
    const prop = (g.eventi[0].proposta) || {};
    const opere = opereJellyfin_ || { anime: [], serie: [], cinema: [] };
    const opt = function(tipo, titolo) {
        return '<option value="' + escJf_(tipo + '|' + titolo) + '">' + escJf_(titolo) + '</option>';
    };
    let html = '<option value="">— scegli l\'opera —</option>';
    const proposte = [];
    (prop.anime || []).forEach(function(t) { proposte.push(opt(g.film ? 'anime_film' : 'anime', t)); });
    (g.film ? (prop.cinema || []) : (prop.serie || [])).forEach(function(t) { proposte.push(opt(g.film ? 'film' : 'serie', t)); });
    if (proposte.length) html += '<optgroup label="Proposte">' + proposte.join('') + '</optgroup>';
    html += '<optgroup label="' + (g.film ? 'Film di un anime' : 'Anime') + '">' +
        opere.anime.map(function(t) { return opt(g.film ? 'anime_film' : 'anime', t); }).join('') + '</optgroup>';
    html += g.film
        ? '<optgroup label="Cinema">' + opere.cinema.map(function(t) { return opt('film', t); }).join('') + '</optgroup>'
        : '<optgroup label="Serie TV">' + opere.serie.map(function(t) { return opt('serie', t); }).join('') + '</optgroup>';
    return html;
}

function renderCodaJellyfin_() {
    const box = document.getElementById('jellyfinCodaLista');
    const gruppi = gruppiCodaJellyfin_();
    if (gruppi.length === 0) {
        box.innerHTML = '<div class="jf-vuota">✅ Niente da collegare: Jellyfin e il tracker sono in pari.</div>';
        return;
    }
    box.innerHTML = gruppi.map(function(g, i) {
        const primo = g.eventi[0];
        const prop = primo.proposta || {};
        const nome = g.film ? (primo.nome || 'Film') : (primo.serie_nome || 'Serie');
        const daCollegare = ['da_collegare', 'collegamento_rotto', 'dati_mancanti'].indexOf(primo.motivo) !== -1;
        const sottoTmdb = g.film
            ? (prop.collezione ? 'Collezione TMDB: ' + escJf_(prop.collezione) + (prop.film_numero ? ' · sarebbe il Film ' + prop.film_numero : '') : '')
            : (prop.nome_tmdb && prop.nome_tmdb !== nome ? 'Su TMDB: ' + escJf_(prop.nome_tmdb) : '');
        const eventi = g.eventi.map(function(ev) {
            const motivo = ev.dettaglio && ev.dettaglio !== primo.dettaglio ? ' <span class="jf-motivo">' + escJf_(ev.dettaglio) + '</span>' : '';
            return '<li>' + escJf_(etichettaEventoJellyfin_(ev)) + motivo + '</li>';
        }).join('');
        const collega =
            '<div class="jf-collega" id="jfCollega' + i + '"' + (daCollegare ? '' : ' style="display:none;"') + '>' +
                '<select id="jfOpera' + i + '" onchange="cambiaOperaJellyfin(' + i + ')">' + opzioniCollegaJellyfin_(g) + '</select>' +
                (g.film
                    ? '<label class="jf-extra" id="jfExtra' + i + '" style="display:none;">Film n° <input type="number" min="1" id="jfFilmNum' + i + '" value="' + escJf_(prop.film_numero || '') + '"></label>'
                    : '<select class="jf-extra" id="jfExtra' + i + '" style="display:none;" title="Stagioni come Jellyfin: la stagione 5 di Jellyfin è la Stagione 5 del tracker. Numerazione assoluta: episodi contati dall\'inizio, per gli anime divisi diversamente (es. One Piece)">' +
                        '<option value="stagioni">Stagioni come Jellyfin</option>' +
                        '<option value="assoluta">Numerazione assoluta</option></select>') +
                '<button type="button" class="btn btn-anime" onclick="collegaJellyfin(' + i + ')">✔ Collega</button>' +
            '</div>';
        return '<div class="jf-gruppo">' +
            '<div class="jf-titolo">' + (g.film ? '🎬 ' : '📺 ') + escJf_(nome) +
                (g.eventi.length > 1 ? ' <span class="jf-conta">' + g.eventi.length + ' ' + (g.film ? 'visioni' : 'episodi') + '</span>' : '') + '</div>' +
            (sottoTmdb ? '<div class="jf-sotto">' + sottoTmdb + '</div>' : '') +
            '<div class="jf-dettaglio">' + escJf_(primo.dettaglio || 'Da collegare.') + '</div>' +
            '<ul class="jf-eventi">' + eventi + '</ul>' +
            collega +
            '<div class="jf-azioni">' +
                (daCollegare ? '' : '<button type="button" class="btn btn-nav" onclick="mostraCollegaJellyfin(' + i + ')">🔗 Collega a un\'altra opera</button>') +
                '<button type="button" class="btn btn-nav" onclick="ignoraJellyfin(' + i + ', false)" title="Ignora solo questi eventi">Ignora</button>' +
                '<button type="button" class="btn btn-nav" onclick="ignoraJellyfin(' + i + ', true)" title="Ignora anche i prossimi di questa ' + (g.film ? 'opera' : 'serie') + '">Ignora sempre</button>' +
            '</div>' +
        '</div>';
    }).join('');
    // Se c'è una proposta, è già scelta: basta premere "Collega" (dopo aver controllato).
    gruppi.forEach(function(g, i) {
        const sel = document.getElementById('jfOpera' + i);
        const prima = sel && sel.querySelector('optgroup[label="Proposte"] option');
        if (prima) {
            sel.value = prima.value;
            cambiaOperaJellyfin(i);
        }
    });
}

window.mostraCollegaJellyfin = function(i) {
    const el = document.getElementById('jfCollega' + i);
    if (el) el.style.display = '';
};

// Numerazione (anime) o numero del film (film di un anime) solo quando servono.
window.cambiaOperaJellyfin = function(i) {
    const val = document.getElementById('jfOpera' + i).value;
    const tipo = val.split('|')[0];
    const extra = document.getElementById('jfExtra' + i);
    if (extra) extra.style.display = (tipo === 'anime' || tipo === 'anime_film') ? '' : 'none';
};

async function azioneJellyfin_(corpo) {
    const res = await supabaseClient.functions.invoke('jellyfin-webhook', { body: corpo });
    if (res.error) {
        let msg = 'Errore durante l\'operazione.';
        try {
            const dett = res.error.context && await res.error.context.json();
            if (dett && dett.errore) msg = dett.errore;
        } catch (e) { /* risposta senza dettagli */ }
        throw new Error(msg);
    }
    return res.data || {};
}

// Dopo un'azione: ricarica la coda e, se qualcosa è avanzato, i dati del sito.
async function dopoAzioneJellyfin_(out) {
    const risultati = (out && out.risultati) || [];
    const applicati = risultati.filter(function(r) { return r.stato === 'applicato'; }).length;
    const ancora = risultati.filter(function(r) { return r.stato === 'in_coda'; }).length;
    if (applicati > 0) {
        showToast(applicati === 1 ? 'Segnato 1 episodio/film' : 'Segnati ' + applicati + ' episodi/film', 'success');
        ['caricaDatiAnime', 'caricaDatiSerieTv', 'caricaDatiCinema', 'caricaWidgetInCorso', 'caricaWidgetCinemaProssimi', 'caricaLogAttivita', 'caricaConteggiCataloghi']
            .forEach(function(nome) { if (typeof window[nome] === 'function') window[nome](); });
    } else if (ancora > 0 && risultati.length > 0) {
        showToast('Ancora da sistemare: guarda il motivo nella lista', 'error');
    }
    await ricaricaCodaJellyfin_();
}

window.collegaJellyfin = async function(i) {
    if (jellyfinOccupato_) return;
    const g = gruppiCodaJellyfin_()[i];
    const val = document.getElementById('jfOpera' + i).value;
    if (!g || !val) { showToast('Scegli prima l\'opera da collegare', 'error'); return; }
    const sep = val.indexOf('|');
    const corpo = { azione: 'collega', evento_id: g.eventi[0].id, opera_tipo: val.slice(0, sep), opera_titolo: val.slice(sep + 1) };
    if (corpo.opera_tipo === 'anime') corpo.numerazione = document.getElementById('jfExtra' + i).value;
    if (corpo.opera_tipo === 'anime_film') {
        corpo.film_numero = parseInt(document.getElementById('jfFilmNum' + i).value, 10);
        if (!(corpo.film_numero >= 1)) { showToast('Scrivi il numero del film (1, 2, 3…)', 'error'); return; }
    }
    jellyfinOccupato_ = true;
    try {
        await dopoAzioneJellyfin_(await azioneJellyfin_(corpo));
    } catch (err) {
        showToast(err.message, 'error');
    } finally {
        jellyfinOccupato_ = false;
    }
};

window.ignoraJellyfin = async function(i, sempre) {
    if (jellyfinOccupato_) return;
    const g = gruppiCodaJellyfin_()[i];
    if (!g) return;
    if (sempre && !confirm('Ignorare per sempre "' + (g.film ? g.eventi[0].nome : g.eventi[0].serie_nome) + '"? Anche i prossimi episodi non faranno avanzare il tracker.')) return;
    jellyfinOccupato_ = true;
    try {
        if (sempre) {
            await azioneJellyfin_({ azione: 'ignora', evento_id: g.eventi[0].id, sempre: true });
        } else {
            for (const ev of g.eventi) await azioneJellyfin_({ azione: 'ignora', evento_id: ev.id });
        }
        showToast('Ignorato', 'success');
        await ricaricaCodaJellyfin_();
    } catch (err) {
        showToast(err.message, 'error');
    } finally {
        jellyfinOccupato_ = false;
    }
};

window.riprovaCodaJellyfin = async function() {
    if (jellyfinOccupato_) return;
    jellyfinOccupato_ = true;
    try {
        opereJellyfin_ = null;
        await dopoAzioneJellyfin_(await azioneJellyfin_({ azione: 'riprova' }));
    } catch (err) {
        showToast(err.message, 'error');
    } finally {
        jellyfinOccupato_ = false;
    }
};
