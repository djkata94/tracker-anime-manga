// ==========================================
//   ⚙️ IMPOSTAZIONI E TEMA (Richiesta 78)
//   - Pannello ⚙️: su PC si apre accanto al bottone in fondo alla barra (account,
//     Patch notes, Esporta, Apri Database per l'owner, tema). Sul telefono lo
//     stesso pannello sta dentro il foglio che si apre con ⚙️ nella barra in
//     basso (apriMenuMobile in main.js), insieme a 🔗 ed Esci.
//   - Tema della veste "Figurine": Automatico (segue il dispositivo), Chiaro o
//     Scuro. La scelta resta su questo dispositivo (localStorage "nt-tema"); il
//     tema giusto è già messo da uno script in <head> prima che la pagina si
//     disegni, qui si cambia e si tiene in ordine.
// ==========================================

const TEMA_CHIAVE_ = 'nt-tema';
const TEMA_COLORE_BARRA_ = { chiaro: '#D7E5F6', scuro: '#121A2C' };
const mediaScuro_ = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

function temaScelto_() {
    try { return localStorage.getItem(TEMA_CHIAVE_) || 'auto'; } catch (e) { return 'auto'; }
}

function applicaTema_(scelta) {
    const scuro = scelta === 'scuro' || (scelta !== 'chiaro' && !!(mediaScuro_ && mediaScuro_.matches));
    const tema = scuro ? 'scuro' : 'chiaro';
    document.documentElement.setAttribute('data-tema', tema);
    document.documentElement.setAttribute('data-tema-scelta', scelta);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', TEMA_COLORE_BARRA_[tema]);
    document.querySelectorAll('[data-scelta-tema]').forEach(function (b) {
        b.setAttribute('aria-checked', b.getAttribute('data-scelta-tema') === scelta ? 'true' : 'false');
    });
}

function scegliTema(scelta) {
    if (['auto', 'chiaro', 'scuro'].indexOf(scelta) === -1) scelta = 'auto';
    try { localStorage.setItem(TEMA_CHIAVE_, scelta); } catch (e) { /* resta solo per questa visita */ }
    applicaTema_(scelta);
}
window.scegliTema = scegliTema;

// in "Automatico" il sito segue il dispositivo anche mentre è aperto (es. di sera)
if (mediaScuro_) {
    const seguiDispositivo = function () { if (temaScelto_() === 'auto') applicaTema_('auto'); };
    if (mediaScuro_.addEventListener) mediaScuro_.addEventListener('change', seguiDispositivo);
    else if (mediaScuro_.addListener) mediaScuro_.addListener(seguiDispositivo);
}
applicaTema_(temaScelto_());

// ---------- pannello ⚙️ su PC ----------
function apriImpostazioni() {
    document.getElementById('navbar').classList.add('impostazioni-aperte');
    document.getElementById('btnImpostazioni').setAttribute('aria-expanded', 'true');
}
function chiudiImpostazioni() {
    const navbar = document.getElementById('navbar');
    if (!navbar.classList.contains('impostazioni-aperte')) return;
    navbar.classList.remove('impostazioni-aperte');
    document.getElementById('btnImpostazioni').setAttribute('aria-expanded', 'false');
}
function toggleImpostazioni() {
    if (document.getElementById('navbar').classList.contains('impostazioni-aperte')) chiudiImpostazioni();
    else apriImpostazioni();
}
window.toggleImpostazioni = toggleImpostazioni;
window.chiudiImpostazioni = chiudiImpostazioni;

// si chiude cliccando fuori o con Esc
document.addEventListener('click', function (e) {
    if (!e.target.closest('#pannelloImpostazioni') && !e.target.closest('#btnImpostazioni')) chiudiImpostazioni();
});
document.addEventListener('keydown', function (e) { if (e.key === 'Escape') chiudiImpostazioni(); });

// il pallino su ⚙️ (PC) si accende come quello del telefono: patch notes non lette
function aggiornaPallinoImpostazioni_() {
    const pallino = document.getElementById('impostazioniBadge');
    const badge = document.getElementById('patchNotesBadge');
    if (pallino && badge) pallino.style.display = badge.style.display === 'none' ? 'none' : '';
}
(function osservaBadgePatch_() {
    const badge = document.getElementById('patchNotesBadge');
    if (!badge || typeof MutationObserver !== 'function') return;
    new MutationObserver(aggiornaPallinoImpostazioni_).observe(badge, { attributes: true, attributeFilter: ['style'] });
    aggiornaPallinoImpostazioni_();
})();
