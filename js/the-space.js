// ==================================================================
// 🎟️ THE SPACE CARD (Richiesta 84)
// Quarto riquadro nel banner del Cinema: numero della carta e biglietti
// rimasti, salvati nella tabella the_space_card (una riga per utente, RLS
// "solo le proprie righe"). Quando un film al cinema (non in streaming)
// viene segnato come visto, una finestrella chiede quanti biglietti della
// carta sono stati usati (0-3) e li scala; il numero resta sul film
// (cinema.biglietti_card), così se il film torna tra i "Da vedere" i
// biglietti tornano sulla carta. Ricarica solo a scaglioni: +5 e +10.
// Il numero della carta è un dato personale: mai nelle schede condivise
// né nell'esportazione di sezione (c'è solo nel backup completo).
// ==================================================================

let cartaTheSpace_ = null;          // { numero, biglietti } oppure null se non c'è
let cartaTheSpaceCaricata_ = false;

async function caricaCartaTheSpace_() {
    const { data, error } = await supabaseClient.from('the_space_card').select('numero,biglietti').limit(1);
    if (error) throw error;
    cartaTheSpace_ = (data && data[0]) ? { numero: data[0].numero || '', biglietti: parseInt(data[0].biglietti) || 0 } : null;
    cartaTheSpaceCaricata_ = true;
    renderBloccoTheSpace_();
    return cartaTheSpace_;
}

async function assicuraCartaTheSpace_() {
    if (cartaTheSpaceCaricata_) return cartaTheSpace_;
    try { return await caricaCartaTheSpace_(); }
    catch (err) { console.warn('The Space card non letta:', err); return null; }
}

// Riquadro nel banner del Cinema
function renderBloccoTheSpace_() {
    const valore = document.getElementById('statCinemaBiglietti');
    const blocco = document.getElementById('statCinemaCard');
    if (!valore || !blocco) return;
    if (!cartaTheSpaceCaricata_) { valore.textContent = '-'; return; }
    if (!cartaTheSpace_) {
        valore.textContent = 'Aggiungi';
        blocco.title = 'Aggiungi la tua The Space card';
        blocco.classList.add('senza-carta');
    } else {
        const n = cartaTheSpace_.biglietti;
        valore.textContent = n + (n === 1 ? ' biglietto' : ' biglietti');
        blocco.title = 'The Space card: numero, ricarica e biglietti';
        blocco.classList.remove('senza-carta');
    }
}

// ------------------------------------------------------------------
// Finestra della carta
// ------------------------------------------------------------------
function overlayTheSpace_(id) {
    let box = document.getElementById(id);
    if (!box) {
        box = document.createElement('div');
        box.id = id;
        box.className = 'modal-overlay the-space-overlay';
        document.body.appendChild(box);
    }
    return box;
}

async function apriTheSpaceCard() {
    const box = overlayTheSpace_('theSpaceOverlay');
    box.onclick = function(e) { if (e.target === box) box.classList.remove('active'); };
    box.innerHTML = '<div class="modal the-space-modale"><p class="the-space-nota">Carico la carta…</p></div>';
    box.classList.add('active');
    try { await caricaCartaTheSpace_(); }
    catch (err) {
        box.innerHTML = '<div class="modal the-space-modale"><p class="the-space-nota">Non riesco a leggere la carta. Controlla la connessione e riprova.</p></div>';
        return;
    }
    if (cartaTheSpace_) renderCartaTheSpace_(); else formCartaTheSpace_();
}
window.apriTheSpaceCard = apriTheSpaceCard;

function testaTheSpace_() {
    return '<div class="modal-header"><h2>🎟️ The Space card</h2><button class="close-modal" type="button" aria-label="Chiudi">&times;</button></div>';
}

function collegaChiudiTheSpace_(box) {
    box.querySelector('.close-modal').onclick = function() { box.classList.remove('active'); };
}

function renderCartaTheSpace_() {
    const box = overlayTheSpace_('theSpaceOverlay');
    const c = cartaTheSpace_;
    box.innerHTML =
        '<div class="modal the-space-modale" role="dialog" aria-modal="true">' + testaTheSpace_() +
            '<div class="the-space-biglietti"><strong>' + c.biglietti + '</strong><span>' + (c.biglietti === 1 ? 'biglietto rimasto' : 'biglietti rimasti') + '</span></div>' +
            (c.numero ? '<div class="the-space-numero"><span>Numero della carta</span><strong>' + escapeHtmlLog(c.numero) + '</strong></div>' : '') +
            '<div class="the-space-ricarica"><span>Ricarica</span>' +
                '<button type="button" class="the-space-btn principale" data-ricarica="5">+5</button>' +
                '<button type="button" class="the-space-btn principale" data-ricarica="10">+10</button></div>' +
            '<p class="the-space-nota">Quando segni come visto un film al cinema ti chiedo quanti biglietti hai usato e li tolgo da qui.</p>' +
            '<div class="the-space-azioni"><button type="button" class="the-space-btn" data-azione="modifica">✏️ Modifica</button>' +
                '<button type="button" class="the-space-btn pericolo" data-azione="elimina">🗑️ Elimina carta</button></div>' +
            '<div class="the-space-stato" aria-live="polite"></div>' +
        '</div>';
    collegaChiudiTheSpace_(box);
    box.querySelectorAll('[data-ricarica]').forEach(function(b) {
        b.onclick = function() { ricaricaTheSpace_(parseInt(b.dataset.ricarica)); };
    });
    box.querySelector('[data-azione="modifica"]').onclick = formCartaTheSpace_;
    box.querySelector('[data-azione="elimina"]').onclick = eliminaCartaTheSpace_;
}

function formCartaTheSpace_() {
    const box = overlayTheSpace_('theSpaceOverlay');
    const c = cartaTheSpace_ || { numero: '', biglietti: 0 };
    box.innerHTML =
        '<div class="modal the-space-modale" role="dialog" aria-modal="true">' + testaTheSpace_() +
            '<form class="the-space-form">' +
                '<div class="form-group"><label for="theSpaceNumero">Numero della carta</label>' +
                    '<input type="text" id="theSpaceNumero" maxlength="40" autocomplete="off" inputmode="numeric" value="' + escapeHtmlLog(c.numero) + '" placeholder="Il numero stampato sulla carta"></div>' +
                '<div class="form-group"><label for="theSpaceBiglietti">Biglietti rimasti</label>' +
                    '<input type="number" id="theSpaceBiglietti" min="0" max="999" step="1" value="' + c.biglietti + '"></div>' +
                '<div class="the-space-azioni">' +
                    (cartaTheSpace_ ? '<button type="button" class="the-space-btn" data-azione="annulla">Annulla</button>' : '<span></span>') +
                    '<button type="submit" class="the-space-btn principale">Salva</button></div>' +
                '<div class="the-space-stato" aria-live="polite"></div>' +
            '</form>' +
        '</div>';
    collegaChiudiTheSpace_(box);
    const annulla = box.querySelector('[data-azione="annulla"]');
    if (annulla) annulla.onclick = renderCartaTheSpace_;
    box.querySelector('form').onsubmit = function(e) { e.preventDefault(); salvaCartaTheSpace_(); };
    box.querySelector('#theSpaceNumero').focus();
}

function scriviStatoTheSpace_(testo) {
    const s = document.querySelector('#theSpaceOverlay .the-space-stato');
    if (s) s.textContent = testo;
}

async function salvaCartaTheSpace_() {
    const numero = document.getElementById('theSpaceNumero').value.trim();
    const biglietti = parseInt(document.getElementById('theSpaceBiglietti').value, 10);
    if (!(biglietti >= 0 && biglietti <= 999)) { scriviStatoTheSpace_('Scrivi quanti biglietti ti restano (da 0 a 999).'); return; }
    scriviStatoTheSpace_('Salvo…');
    const { data: s } = await supabaseClient.auth.getSession();
    const userId = s && s.session && s.session.user ? s.session.user.id : null;
    if (!userId) { scriviStatoTheSpace_('Accedi per salvare la carta.'); return; }
    const { error } = await supabaseClient.from('the_space_card')
        .upsert([{ user_id: userId, numero: numero, biglietti: biglietti, aggiornato_il: new Date().toISOString() }], { onConflict: 'user_id' });
    if (error) { console.error('Salvataggio The Space card:', error); scriviStatoTheSpace_('Non riesco a salvare: ' + error.message); return; }
    cartaTheSpace_ = { numero: numero, biglietti: biglietti };
    cartaTheSpaceCaricata_ = true;
    renderBloccoTheSpace_();
    renderCartaTheSpace_();
    showToast('🎟️ The Space card salvata', 'success');
}

// Scrive il nuovo numero di biglietti (mai sotto 0)
async function aggiornaBigliettiTheSpace_(nuovo) {
    const valore = Math.max(0, Math.min(999, nuovo));
    const { error } = await supabaseClient.from('the_space_card')
        .update({ biglietti: valore, aggiornato_il: new Date().toISOString() }).not('user_id', 'is', null);
    if (error) throw error;
    cartaTheSpace_.biglietti = valore;
    renderBloccoTheSpace_();
    return valore;
}

async function ricaricaTheSpace_(quanti) {
    if (!cartaTheSpace_) return;
    try {
        await caricaCartaTheSpace_(); // numero aggiornato, se è cambiato da un altro dispositivo
        const ora = await aggiornaBigliettiTheSpace_(cartaTheSpace_.biglietti + quanti);
        renderCartaTheSpace_();
        showToast('🎟️ Ricarica di ' + quanti + ' biglietti: ora ne hai ' + ora, 'success');
    } catch (err) {
        console.error('Ricarica The Space card:', err);
        scriviStatoTheSpace_('Ricarica non riuscita: ' + err.message);
    }
}

async function eliminaCartaTheSpace_() {
    if (!confirm('Elimino la The Space card dal tracker?\n\nNumero e biglietti rimasti vengono cancellati; i film già visti non cambiano. Potrai aggiungerla di nuovo quando vuoi.')) return;
    const { error } = await supabaseClient.from('the_space_card').delete().not('user_id', 'is', null);
    if (error) { scriviStatoTheSpace_('Non riesco a eliminarla: ' + error.message); return; }
    cartaTheSpace_ = null;
    renderBloccoTheSpace_();
    const box = document.getElementById('theSpaceOverlay');
    if (box) box.classList.remove('active');
    showToast('🎟️ The Space card eliminata', 'success');
}

// ------------------------------------------------------------------
// Biglietti usati quando un film al cinema diventa "visto"
// Restituisce 0-3, oppure null se l'utente annulla.
// ------------------------------------------------------------------
function chiediBigliettiUsati_(item) {
    return new Promise(function(risolvi) {
        const rimasti = cartaTheSpace_ ? cartaTheSpace_.biglietti : 0;
        const box = overlayTheSpace_('theSpaceBigliettiOverlay');
        const fine = function(valore) { box.classList.remove('active'); box.onclick = null; risolvi(valore); };
        let bottoni = '';
        for (let n = 0; n <= 3; n++) {
            const spento = n > rimasti;
            bottoni += '<button type="button" class="the-space-scelta' + (n === 0 ? ' nessuno' : '') + '" data-n="' + n + '"' + (spento ? ' disabled' : '') + '>' +
                '<strong>' + n + '</strong><span>' + (n === 0 ? 'nessuno' : (n === 1 ? 'biglietto' : 'biglietti')) + '</span></button>';
        }
        box.innerHTML =
            '<div class="modal the-space-modale" role="dialog" aria-modal="true" aria-labelledby="theSpaceDomanda">' +
                '<div class="modal-header"><h2 id="theSpaceDomanda">🎟️ Biglietti usati</h2></div>' +
                '<p class="the-space-domanda">Quanti biglietti della The Space card hai usato per <strong>' + escapeHtmlLog(item.titolo) + '</strong>?</p>' +
                '<p class="the-space-nota">Sulla carta ' + (rimasti === 1 ? 'ne resta 1' : 'ne restano ' + rimasti) + '.' +
                    (rimasti < 3 ? ' Se ne hai di più, annulla e ricarica prima la carta.' : '') + '</p>' +
                '<div class="the-space-scelte">' + bottoni + '</div>' +
                '<div class="the-space-azioni"><span></span><button type="button" class="the-space-btn" data-azione="annulla">Annulla</button></div>' +
            '</div>';
        box.querySelectorAll('[data-n]').forEach(function(b) { b.onclick = function() { fine(parseInt(b.dataset.n)); }; });
        box.querySelector('[data-azione="annulla"]').onclick = function() { fine(null); };
        box.onclick = function(e) { if (e.target === box) fine(null); };
        box.classList.add('active');
        const primo = box.querySelector('[data-n="1"]:not([disabled])') || box.querySelector('[data-n="0"]');
        if (primo) primo.focus();
    });
}

// Dopo il salvataggio della visione: scala i biglietti e li segna sul film
async function usaBigliettiTheSpace_(titolo, quanti) {
    if (!cartaTheSpace_ || !(quanti > 0)) return 0;
    await caricaCartaTheSpace_();
    if (!cartaTheSpace_) return 0;
    const usati = Math.min(quanti, cartaTheSpace_.biglietti);
    if (usati <= 0) return 0;
    await aggiornaBigliettiTheSpace_(cartaTheSpace_.biglietti - usati);
    const { error } = await supabaseClient.from('cinema').update({ biglietti_card: usati }).eq('titolo', String(titolo).trim());
    if (error) throw error;
    return usati;
}

// Il film torna tra i "Da vedere": i biglietti tornano sulla carta
async function restituisciBigliettiTheSpace_(titolo, quanti) {
    if (!(quanti > 0)) return 0;
    const { error } = await supabaseClient.from('cinema').update({ biglietti_card: 0 }).eq('titolo', String(titolo).trim());
    if (error) throw error;
    await assicuraCartaTheSpace_();
    await caricaCartaTheSpace_();
    if (!cartaTheSpace_) return 0; // carta eliminata nel frattempo: niente da restituire
    await aggiornaBigliettiTheSpace_(cartaTheSpace_.biglietti + quanti);
    return quanti;
}
