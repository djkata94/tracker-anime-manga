// ==========================================
//   🔗 JELLYFIN: CODA "DA COLLEGARE" (Richiesta 74)
//   + NETFLIX E PRIME TRAMITE TRAKT (Richiesta 76)
// ==========================================
// Quando Gabriele finisce un episodio o un film su Jellyfin, la Edge Function
// jellyfin-webhook (progetto streaming-connector) fa avanzare il tracker da sola.
// Se non riconosce l'opera con sicurezza, l'evento resta "in coda": qui la si
// vede e la si collega, ignora o riprova. Le azioni le fa la Edge Function
// (stesse regole del sito, orario della visione di Jellyfin); il sito legge
// solo jellyfin_eventi (RLS: solo le proprie righe). Solo per l'owner.
// Netflix e Prime: l'estensione Universal Trakt Scrobbler copia la loro
// cronologia su Trakt; all'apertura del tracker (al massimo ogni 15 minuti) la
// Edge Function la legge (azione "trakt") e le visioni arrivano in questa coda,
// da confermare con "✔ Conferma". Il collegamento a Trakt si fa dal riquadro in
// cima alla finestra (codice da scrivere su trakt.tv/activate).

let codaJellyfin_ = [];          // eventi in coda (righe di jellyfin_eventi)
let opereJellyfin_ = null;       // { anime: [...], serie: [...], cinema: [...] } per "Collega a"
let jellyfinOccupato_ = false;   // un'azione alla volta
let traktJellyfin_ = null;       // ultimo stato di Trakt dalla Edge Function
let traktUltimaChiamata_ = 0;    // per non chiamare Trakt più di una volta ogni 15 minuti
let traktInCorso_ = null;        // lettura di Trakt in corso (una alla volta)
let traktAttesa_ = null;         // timer mentre si aspetta il codice su trakt.tv/activate
let jellyfinGiro_ = null;        // controllo automatico ogni 15 minuti a tracker aperto (Richiesta 77)
const TRAKT_OGNI_MS = 15 * 60 * 1000;
// Il giro automatico aspetta 30 secondi in più dei 15 minuti: la Edge Function conta i 15
// minuti dal suo ultimo controllo, e senza margine salterebbe un giro su due.
const JELLYFIN_GIRO_MS = TRAKT_OGNI_MS + 30 * 1000;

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

function traktDaCollegare_() {
    return !!traktJellyfin_ && (traktJellyfin_.trakt === 'da_collegare' || traktJellyfin_.trakt === 'in_attesa');
}

// Pulsante 🔗 sempre visibile per l'owner (Richiesta 77: da lì c'è "↻ Controlla ora").
// Il numerino rosso c'è solo se qualcosa è in coda (o se Trakt è da collegare: "!").
// La coda si allunga a ogni lettura: un evento esce solo quando lo si collega o ignora.
async function aggiornaBadgeJellyfin() {
    const btn = document.getElementById('btnJellyfin');
    const badge = document.getElementById('jellyfinBadge');
    if (!btn || !badge) return;
    let owner = false;
    try {
        const sess = await supabaseClient.auth.getSession();
        owner = isOwnerJellyfin_(sess.data && sess.data.session);
        if (!owner) {
            btn.style.display = 'none';
            aggiornaPallinoMenu_();
            return;
        }
        const res = await supabaseClient.from('jellyfin_eventi')
            .select('id', { count: 'exact', head: true }).eq('stato', 'in_coda');
        if (res.error) throw res.error;
        const n = res.count || 0;
        btn.style.display = '';
        badge.style.display = n > 0 || traktDaCollegare_() ? '' : 'none';
        badge.innerText = n > 9 ? '9+' : (n > 0 ? String(n) : '!');
    } catch (err) {
        console.warn('Coda Jellyfin non disponibile: ' + (err && err.message ? err.message : err));
        btn.style.display = 'none';
    }
    aggiornaPallinoMenu_();
    if (owner) {
        avviaGiroJellyfin_();
        controllaTraktJellyfin_(false);
        chiediVotoAnimeCollegati_(); // Richiesta 93
    }
}

// VOTO DEGLI ANIME FINITI DA JELLYFIN O TRAKT (Richiesta 93). Con il + del sito la
// finestra del voto si apre da sola; gli episodi segnati dalla Edge Function invece non
// passano dal sito. A ogni controllo si guardano le opere avanzate da lì negli ultimi 30
// giorni: se un anime Concluso è visto tutto e senza voto, si apre la stessa finestra.
// Chiusa senza votare, non si ripresenta più su quel dispositivo per quell'anime (salvo
// stagioni o film nuovi). Se c'è già una finestra aperta aspetta che si chiuda.
const VOTI_SALTATI_CHIAVE = 'nt-voti-saltati';
let votoCollegatiInCorso_ = false;
let votoCollegatiAttesa_ = null;

function chiaveVotoSaltato_(a) {
    return a.titolo + '|' + a.stagioniTotali + '|' + a.filmTotali;
}

function votiSaltati_() {
    try { return JSON.parse(localStorage.getItem(VOTI_SALTATI_CHIAVE)) || []; } catch (e) { return []; }
}

function segnaVotoSaltato_(titolo) {
    const a = (animeList || []).find(function(x) { return x.titolo === titolo; });
    if (!a) return;
    const chiave = chiaveVotoSaltato_(a);
    const lista = votiSaltati_().filter(function(x) { return x !== chiave; });
    lista.push(chiave);
    try { localStorage.setItem(VOTI_SALTATI_CHIAVE, JSON.stringify(lista.slice(-100))); } catch (e) { /* memoria del browser spenta */ }
}

async function chiediVotoAnimeCollegati_() {
    if (votoCollegatiInCorso_ || document.visibilityState === 'hidden') return;
    votoCollegatiInCorso_ = true;
    clearTimeout(votoCollegatiAttesa_);
    try {
        const da = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
        const ev = await supabaseClient.from('jellyfin_eventi').select('opera_titolo')
            .eq('stato', 'applicato').in('opera_tipo', ['anime', 'anime_film']).gte('elaborato_il', da);
        if (ev.error) throw ev.error;
        const titoli = new Set((ev.data || []).map(function(r) { return r.opera_titolo; }).filter(Boolean));
        if (titoli.size === 0) return;
        const lista = await getAnimeDataSB_();
        const saltati = votiSaltati_();
        const daVotare = lista.find(function(a) {
            return titoli.has(a.titolo) && a.coloreVisione === 'verde' && a.valutazione === '-'
                && saltati.indexOf(chiaveVotoSaltato_(a)) === -1;
        });
        if (!daVotare) return;
        if (document.querySelector('.modal-overlay.active')) {
            votoCollegatiAttesa_ = setTimeout(chiediVotoAnimeCollegati_, 10000);
            return;
        }
        animeList = lista;
        apriVotoAnime(daVotare.titolo, true);
    } catch (err) {
        console.warn('Voto degli anime collegati non disponibile: ' + (err && err.message ? err.message : err));
    } finally {
        votoCollegatiInCorso_ = false;
    }
}

// Controllo automatico a tracker aperto: ogni 15 minuti rilegge la coda e Trakt,
// senza ricaricare la pagina. Uno solo, anche se aggiornaBadgeJellyfin gira più volte.
function avviaGiroJellyfin_() {
    if (jellyfinGiro_) return;
    jellyfinGiro_ = setInterval(aggiornaBadgeJellyfin, JELLYFIN_GIRO_MS);
}

// Ricontrolla quando si torna sulla scheda (un episodio finito nel frattempo).
document.addEventListener('visibilitychange', function() {
    if (document.visibilityState === 'visible') aggiornaBadgeJellyfin();
});

// Legge le novità da Trakt (Netflix e Prime). Senza "forza" al massimo ogni 15 minuti:
// la Edge Function ha lo stesso limite, anche con più schede o dispositivi aperti.
async function controllaTraktJellyfin_(forza) {
    if (traktInCorso_) return traktInCorso_;
    if (!forza && traktJellyfin_ && Date.now() - traktUltimaChiamata_ < TRAKT_OGNI_MS) return traktJellyfin_;
    traktUltimaChiamata_ = Date.now();
    traktInCorso_ = (async function() {
        const prima = traktJellyfin_ ? traktJellyfin_.trakt : null;
        try {
            const out = await azioneJellyfin_({ azione: 'trakt', forza: !!forza });
            traktJellyfin_ = out;
            if (prima === 'in_attesa' && out.trakt === 'collegato') showToast('Trakt collegato: Netflix e Prime arrivano qui', 'success');
            if (out.avviso) showToast(out.avviso, 'error');
            const aperta = document.getElementById('modalOverlayJellyfin').classList.contains('active');
            if ((out.risultati || []).length > 0 || prima !== out.trakt) {
                if (aperta) await ricaricaCodaJellyfin_(); else aggiornaBadgeJellyfin();
            } else if (aperta) {
                renderCodaJellyfin_();
            }
            pianificaAttesaTrakt_();
        } catch (err) {
            console.warn('Trakt non disponibile: ' + (err && err.message ? err.message : err));
        }
        return traktJellyfin_;
    })();
    try {
        return await traktInCorso_;
    } finally {
        traktInCorso_ = null;
    }
}

// Mentre Gabriele scrive il codice su trakt.tv/activate, si ricontrolla da soli.
function pianificaAttesaTrakt_() {
    clearTimeout(traktAttesa_);
    traktAttesa_ = null;
    const aperta = document.getElementById('modalOverlayJellyfin').classList.contains('active');
    if (!aperta || !traktJellyfin_ || traktJellyfin_.trakt !== 'in_attesa') return;
    const secondi = Math.max(5, parseInt(traktJellyfin_.intervallo, 10) || 5);
    traktAttesa_ = setTimeout(function() { controllaTraktJellyfin_(true); }, secondi * 1000);
}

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
    if (!traktJellyfin_) controllaTraktJellyfin_(false);
    pianificaAttesaTrakt_();
};

window.chiudiCodaJellyfin = function() {
    document.getElementById('modalOverlayJellyfin').classList.remove('active');
    clearTimeout(traktAttesa_);
    traktAttesa_ = null;
};

async function ricaricaCodaJellyfin_() {
    const box = document.getElementById('jellyfinCodaLista');
    box.innerHTML = '<div class="jf-vuota">Caricamento…</div>';
    try {
        const [res] = await Promise.all([
            supabaseClient.from('jellyfin_eventi')
                .select('id,visto_il,tipo_item,item_id,nome,serie_nome,serie_id,stagione,episodio,episodio_fine,motivo,dettaglio,proposta,fonte')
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
    const fonte = ev.fonte === 'trakt' ? ' · Netflix/Prime' : '';
    if (ev.tipo_item === 'Movie') return 'visto il ' + orarioJellyfin_(ev.visto_il) + fonte;
    const ep = ev.episodio_fine && ev.episodio_fine !== ev.episodio ? ev.episodio + '-' + ev.episodio_fine : ev.episodio;
    return 'S' + (ev.stagione === null ? '?' : ev.stagione) + ' E' + (ep === null ? '?' : ep) + ' · ' + orarioJellyfin_(ev.visto_il) + fonte;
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

// Riquadro Trakt in cima alla finestra: collegamento e ultimo controllo.
function htmlTraktJellyfin_() {
    const t = traktJellyfin_;
    if (!t || t.trakt === 'spento') return '';
    let corpo = '';
    if (t.trakt === 'da_collegare') {
        corpo = '<div class="jf-sotto">Non collegato. Collegalo una volta: le visioni di Netflix e Prime che l\'estensione manda a Trakt arriveranno qui da confermare.</div>' +
            '<div class="jf-azioni"><button type="button" class="btn btn-anime" onclick="collegaTraktJellyfin()">🔗 Collega Trakt</button></div>';
    } else if (t.trakt === 'in_attesa') {
        const url = /^https:\/\/([a-z]+\.)?trakt\.tv\//.test(t.url || '') ? t.url : 'https://trakt.tv/activate';
        const scade = new Date(t.scade_il);
        corpo = '<div class="jf-sotto">1. Apri <a href="' + escJf_(url) + '" target="_blank" rel="noopener">' + escJf_(url.replace(/^https:\/\//, '')) + '</a> ed entra con il tuo account Trakt.<br>' +
            '2. Scrivi questo codice e conferma:</div>' +
            '<div class="jf-codice">' + escJf_(t.codice) + '</div>' +
            '<div class="jf-sotto">Il codice vale fino alle ' + (isNaN(scade.getTime()) ? '?' : scade.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })) +
            '. Questa finestra si aggiorna da sola quando hai finito.</div>' +
            '<div class="jf-azioni"><button type="button" class="btn btn-nav" onclick="collegaTraktJellyfin()">Nuovo codice</button></div>';
    } else if (t.trakt === 'collegato') {
        corpo = '<div class="jf-sotto">Collegato' + (t.ultimo_controllo ? ' · ultimo controllo alle ' + escJf_(orarioJellyfin_(t.ultimo_controllo)) : '') + '</div>' +
            '<div class="jf-azioni">' +
                '<button type="button" class="btn btn-nav" onclick="controllaOraTraktJellyfin()" title="Legge subito le novità da Trakt">↻ Controlla ora</button>' +
                '<button type="button" class="btn btn-nav" onclick="scollegaTraktJellyfin()">Scollega</button>' +
            '</div>';
    } else {
        return '';
    }
    return '<div class="jf-gruppo jf-trakt"><div class="jf-titolo">📺 Netflix e Prime (tramite Trakt)</div>' + corpo + '</div>';
}

function renderCodaJellyfin_() {
    const box = document.getElementById('jellyfinCodaLista');
    const gruppi = gruppiCodaJellyfin_();
    const trakt = htmlTraktJellyfin_();
    if (gruppi.length === 0) {
        box.innerHTML = trakt + '<div class="jf-vuota">✅ Niente da sistemare: il tracker è in pari.</div>';
        return;
    }
    box.innerHTML = trakt + gruppi.map(function(g, i) {
        const primo = g.eventi[0];
        const prop = primo.proposta || {};
        const nome = g.film ? (primo.nome || 'Film') : (primo.serie_nome || 'Serie');
        const daCollegare = ['da_collegare', 'collegamento_rotto', 'dati_mancanti'].indexOf(primo.motivo) !== -1;
        const daConfermare = g.eventi.some(function(ev) { return ev.motivo === 'da_confermare'; });
        const sottoTmdb = g.film
            ? (prop.collezione ? 'Collezione TMDB: ' + escJf_(prop.collezione) + (prop.film_numero ? ' · sarebbe il Film ' + prop.film_numero : '') : '')
            : (prop.nome_tmdb && prop.nome_tmdb !== nome ? 'Su TMDB: ' + escJf_(prop.nome_tmdb) : '');
        // Richiesta 80: l'etichetta delle stagioni nomina la piattaforma da cui arrivano gli episodi
        const tuttiTrakt = g.eventi.every(function(ev) { return ev.fonte === 'trakt'; });
        const nessunTrakt = g.eventi.every(function(ev) { return ev.fonte !== 'trakt'; });
        const piattaforma = tuttiTrakt ? 'Netflix/Prime' : (nessunTrakt ? 'Jellyfin' : 'Jellyfin e Netflix/Prime');
        const eventi = g.eventi.map(function(ev) {
            const motivo = ev.dettaglio && ev.dettaglio !== primo.dettaglio ? ' <span class="jf-motivo">' + escJf_(ev.dettaglio) + '</span>' : '';
            return '<li>' + escJf_(etichettaEventoJellyfin_(ev)) + motivo + '</li>';
        }).join('');
        const collega =
            '<div class="jf-collega" id="jfCollega' + i + '"' + (daCollegare ? '' : ' style="display:none;"') + '>' +
                '<select id="jfOpera' + i + '" onchange="cambiaOperaJellyfin(' + i + ')">' + opzioniCollegaJellyfin_(g) + '</select>' +
                (g.film
                    ? '<label class="jf-extra" id="jfExtra' + i + '" style="display:none;">Film n° <input type="number" min="1" id="jfFilmNum' + i + '" value="' + escJf_(prop.film_numero || '') + '"></label>'
                    : '<select class="jf-extra" id="jfExtra' + i + '" style="display:none;" title="Stagioni come ' + piattaforma + ': la stagione 5 di ' + piattaforma + ' è la Stagione 5 del tracker. Numerazione assoluta: episodi contati dall\'inizio, per gli anime divisi diversamente (es. One Piece)">' +
                        '<option value="stagioni">Stagioni come ' + piattaforma + '</option>' +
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
                (daConfermare ? '<button type="button" class="btn btn-anime" onclick="confermaJellyfin(' + i + ')" title="Li hai visti davvero: il tracker avanza con l\'orario di Netflix o Prime">✔ Conferma</button>' : '') +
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

// Visioni da Netflix o Prime: "le ho viste davvero", il tracker avanza (in ordine di visione).
window.confermaJellyfin = async function(i) {
    if (jellyfinOccupato_) return;
    const g = gruppiCodaJellyfin_()[i];
    if (!g) return;
    const ids = g.eventi.filter(function(ev) { return ev.motivo === 'da_confermare'; }).map(function(ev) { return ev.id; });
    if (ids.length === 0) return;
    jellyfinOccupato_ = true;
    try {
        await dopoAzioneJellyfin_(await azioneJellyfin_({ azione: 'conferma', evento_ids: ids }));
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

// ---- Trakt: collega, controlla ora, scollega

window.collegaTraktJellyfin = async function() {
    if (jellyfinOccupato_) return;
    jellyfinOccupato_ = true;
    try {
        traktJellyfin_ = await azioneJellyfin_({ azione: 'trakt_collega' });
        traktUltimaChiamata_ = Date.now();
        renderCodaJellyfin_();
        pianificaAttesaTrakt_();
    } catch (err) {
        showToast(err.message, 'error');
    } finally {
        jellyfinOccupato_ = false;
    }
};

window.controllaOraTraktJellyfin = async function() {
    const out = await controllaTraktJellyfin_(true);
    if (!out) { showToast('Trakt non risponde: riprova tra poco', 'error'); return; }
    if (out.trakt === 'collegato') {
        showToast(out.nuovi > 0 ? 'Da Trakt: ' + out.nuovi + (out.nuovi === 1 ? ' visione nuova' : ' visioni nuove') : 'Nessuna visione nuova su Trakt', 'success');
    }
};

window.scollegaTraktJellyfin = async function() {
    if (jellyfinOccupato_) return;
    if (!confirm('Scollegare Trakt? Le visioni di Netflix e Prime non arriveranno più finché non lo ricolleghi.')) return;
    jellyfinOccupato_ = true;
    try {
        traktJellyfin_ = await azioneJellyfin_({ azione: 'trakt_scollega' });
        showToast('Trakt scollegato', 'success');
        renderCodaJellyfin_();
        aggiornaBadgeJellyfin();
    } catch (err) {
        showToast(err.message, 'error');
    } finally {
        jellyfinOccupato_ = false;
    }
};
