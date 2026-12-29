// Controllo degli stati degli anime con AniList (vedi ../SKILL.md).
// Non tocca il database: legge la lista da un file, chiede ad AniList e stampa
// solo le novità rispetto all'ultimo controllo accettato.
//
//   node stati.js lista <file>              allinea la base alla lista del tracker
//   node stati.js collega "<titolo>" <id,id> [--fonte <id,id>]
//   node stati.js web "<titolo>" "<motivo>" opera da controllare solo sul web
//   node stati.js controlla                 legge AniList e stampa le novità
//   node stati.js accetta [--tranne "<titolo>" ...]  il controllo appena fatto diventa la
//                                           base; i titoli esclusi ricompaiono la prossima volta
//
// File della lista: una riga per anime, "titolo|C/I/M|stagioni|film".
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const DIR = process.env.STATI_DIR || path.join(__dirname, '../../../stati-anime');
const BASE = path.join(DIR, 'base.json'), ULTIMO = path.join(DIR, 'ultimo.json');
const attesa = ms => new Promise(r => setTimeout(r, ms));
const leggi = f => JSON.parse(fs.readFileSync(f, 'utf8'));
// Prima un file temporaneo: un'interruzione a metà non rovina quello buono
function scrivi(f, d) { fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(f + '.tmp', JSON.stringify(d, null, 1)); fs.renameSync(f + '.tmp', f); }
function base() { return fs.existsSync(BASE) ? leggi(BASE) : { aggiornato: null, opere: [], media: {}, accettate: {} }; }

const NOMI = { C: 'Concluso', I: 'In corso', M: 'Manga Completo - Anime in Corso' };
const ST = { FINISHED: 'finito', RELEASING: 'in corso', NOT_YET_RELEASED: 'annunciato', CANCELLED: 'cancellato', HIATUS: 'in pausa' };
const D = 'startDate{year month day} endDate{year month day}';
const NODO = `id type format status(version:2) title{romaji english} ${D}`;
const CAMPI = `${NODO} relations{edges{relationType(version:2) node{${NODO}}}}`;
const data = d => d && d.year ? [d.year, d.month, d.day].filter(Boolean).map((n, i) => i ? String(n).padStart(2, '0') : n).join('-') : '';
const breve = m => ({ tipo: m.type, formato: m.format || '?', stato: m.status, titolo: m.title.english || m.title.romaji, inizio: data(m.startDate), fine: data(m.endDate) });
const descr = m => `${m.formato} "${m.titolo}" ${ST[m.stato] || m.stato}${m.stato === 'FINISHED' ? (m.fine ? ' (' + m.fine + ')' : '') : (m.inizio ? ' (' + m.inizio + ')' : ' (senza data)')}`;

async function chiedi(query, variables) {
    for (let k = 0; k < 6; k++) {
        let r;
        try {
            r = await fetch('https://graphql.anilist.co', { method: 'POST', signal: AbortSignal.timeout(30000),
                headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ query, variables }) });
        } catch (e) { await attesa(4000); continue; }
        if (r.status === 429) { await attesa((Number(r.headers.get('retry-after')) || 30) * 1000 + 500); continue; }
        if (r.status >= 500) { await attesa(4000); continue; }
        const j = await r.json();
        if (j.errors || !j.data) throw new Error('AniList: ' + JSON.stringify(j.errors || j).slice(0, 300));
        await attesa(2100); // circa 30 richieste al minuto
        return j.data;
    }
    throw new Error('AniList non risponde: riprova più tardi.');
}

async function cmdLista(file) {
    const b = base();
    const righe = fs.readFileSync(file, 'utf8').replace(/\r/g, '').split('\n').filter(Boolean);
    const lista = righe.map(r => { const p = r.split('|'); const film = p.pop(), st = p.pop(), s = p.pop(); return { titolo: p.join('|'), stato: s, st: +st, film: +film }; });
    const strane = lista.filter(o => !NOMI[o.stato] || !o.titolo.trim());
    if (strane.length) throw new Error('Righe non valide: ' + JSON.stringify(strane));
    const ordinate = [...righe].sort((x, y) => Buffer.compare(Buffer.from(x.split('|')[0]), Buffer.from(y.split('|')[0])));
    console.log('Impronta della lista:', crypto.createHash('md5').update(ordinate.join('\n')).digest('hex'), '-', lista.length, 'anime');
    const vecchie = new Map(b.opere.map(o => [o.titolo, o]));
    b.opere = lista.map(o => Object.assign({ ids: [], fonti: [] }, vecchie.get(o.titolo) || {}, o));
    const presenti = new Set(lista.map(o => o.titolo));
    const tolti = [...vecchie.keys()].filter(t => !presenti.has(t));
    tolti.forEach(t => delete b.accettate[t]);
    scrivi(BASE, b);
    if (tolti.length) console.log('Non più nella lista (eliminati o rinominati):', tolti.join(' ; '));
    const da = b.opere.filter(o => !o.ids.length && !o.web);
    console.log('Da collegare ad AniList:', da.length);
    for (let i = 0; i < da.length; i += 6) {
        const g = da.slice(i, i + 6), v = {};
        g.forEach((o, k) => { v['s' + k] = o.titolo.replace(/\(.*?\)/g, '').trim(); });
        const d = await chiedi(`query(${g.map((o, k) => '$s' + k + ':String').join(',')}){${g.map((o, k) => `a${k}:Page(perPage:5){media(search:$s${k},type:ANIME){${NODO}}}`).join('\n')}}`, v);
        g.forEach((o, k) => { console.log('? ' + o.titolo); d['a' + k].media.forEach(m => console.log('    ' + m.id + '  ' + descr(breve(m)))); });
    }
}

const SERIE = ['SEQUEL', 'PREQUEL', 'SIDE_STORY', 'PARENT'];
// Serie completa (seguiti, film, annunci) e opere originali partendo dagli id collegati
function gruppo(o, M) {
    const anime = new Set(), fonti = new Set(), mancano = new Set();
    const coda = [...o.ids];
    while (coda.length) {
        const id = coda.pop();
        if (anime.has(id)) continue;
        anime.add(id);
        if (!M[id]) { mancano.add(id); continue; }
        for (const e of M[id].relations.edges) {
            if (e.node.type === 'ANIME' && SERIE.includes(e.relationType) && e.node.format !== 'MUSIC') coda.push(e.node.id);
            if (e.node.type === 'MANGA' && e.relationType === 'SOURCE' && e.node.format !== 'ONE_SHOT') fonti.add(e.node.id);
        }
    }
    // l'opera originale può continuare con un altro titolo (es. "Anno 3")
    const codaF = [...fonti, ...o.fonti], visti = new Set();
    while (codaF.length) {
        const id = codaF.pop();
        if (visti.has(id)) continue;
        visti.add(id); fonti.add(id);
        if (!M[id]) { mancano.add(id); continue; }
        M[id].relations.edges.forEach(e => { if (e.node.type === 'MANGA' && e.relationType === 'SEQUEL' && e.node.format !== 'ONE_SHOT') codaF.push(e.node.id); });
    }
    return { anime: [...anime], fonti: [...fonti], mancano: [...mancano] };
}

// Dove lo stato del tracker non torna con la leggenda. La firma cambia quando
// cambiano i dati: un'eccezione accettata ricompare solo se succede qualcosa.
function stranezza(o, g, media) {
    const fonti = g.fonti.map(id => media[id]).filter(Boolean);
    const attive = fonti.filter(f => ['RELEASING', 'HIATUS', 'NOT_YET_RELEASED'].includes(f.stato));
    const futuri = g.anime.filter(id => media[id] && ['RELEASING', 'NOT_YET_RELEASED'].includes(media[id].stato));
    let testo = '';
    if (attive.length && o.stato !== 'I') testo = 'opera originale ancora in corso: ' + attive.map(descr).join(' ; ');
    else if (fonti.length && !attive.length && o.stato === 'I') testo = 'opera originale finita: ' + fonti.map(descr).join(' ; ');
    else if (o.stato === 'C' && futuri.length) testo = 'risultano altri anime: ' + futuri.map(id => descr(media[id])).join(' ; ');
    else if (!fonti.length && o.stato !== 'C' && !futuri.length) testo = 'opera originale non trovata e nessun seguito annunciato';
    if (!testo) return null;
    const firma = [o.stato, attive.length ? 'A' : fonti.length ? 'F' : '-', ...futuri.map(String).sort()].join(',');
    return { testo, firma };
}

async function cmdControlla() {
    const b = base();
    if (!b.opere.length) throw new Error('Base vuota: prima serve il comando "lista".');
    const opere = b.opere.filter(o => o.ids.length), M = {}, chiesti = new Set();
    let serve = new Set(Object.keys(b.media).map(Number));
    opere.forEach(o => { o.ids.forEach(i => serve.add(i)); o.fonti.forEach(i => serve.add(i)); });
    for (let giro = 0; giro < 12 && serve.size; giro++) {
        const ids = [...serve];
        for (let i = 0; i < ids.length; i += 50) {
            const blocco = ids.slice(i, i + 50);
            const d = await chiedi(`query($i:[Int]){Page(perPage:50){media(id_in:$i){${CAMPI}}}}`, { i: blocco });
            blocco.forEach(x => chiesti.add(x));
            d.Page.media.forEach(m => { M[m.id] = m; });
        }
        serve = new Set();
        opere.forEach(o => gruppo(o, M).mancano.forEach(id => { if (!chiesti.has(id)) serve.add(id); }));
    }
    if (serve.size) throw new Error('Serie troppo lunghe da leggere: ' + [...serve].join(','));
    const media = {}, novita = [], strane = [], nuove = [], stranezze = {}, persi = [];
    const primo = !Object.keys(b.media).length;
    for (const o of opere) {
        const g = gruppo(o, M);
        g.mancano.forEach(id => persi.push(o.titolo + ' (' + id + ')'));
        g.anime.concat(g.fonti).forEach(id => { if (M[id]) media[id] = breve(M[id]); });
        const righe = [];
        const nuovoTitolo = !g.anime.concat(g.fonti).some(id => b.media[id]);
        if (!primo && !nuovoTitolo) g.anime.concat(g.fonti).forEach(id => {
            const ora = media[id], prima = b.media[id];
            if (!ora) return;
            if (!prima) righe.push('NUOVO: ' + descr(ora));
            else if (prima.stato !== ora.stato) righe.push(`${ST[prima.stato]} -> ${descr(ora)}`);
            else if (ora.stato !== 'FINISHED' && prima.inizio !== ora.inizio) righe.push(`data ${prima.inizio || 'assente'} -> ${descr(ora)}`);
        });
        if (righe.length) novita.push([o, righe]);
        if (!primo && nuovoTitolo) nuove.push([o, g.fonti.concat(g.anime).filter(id => media[id] && (media[id].tipo === 'MANGA' || media[id].stato !== 'FINISHED')).map(id => descr(media[id]))]);
        const s = stranezza(o, g, media);
        if (s) { stranezze[o.titolo] = s.firma; if (b.accettate[o.titolo] !== s.firma) strane.push([o, s.testo]); }
    }
    const web = b.opere.filter(o => o.web), scollegate = b.opere.filter(o => !o.ids.length && !o.web);
    scrivi(ULTIMO, { quando: new Date().toISOString(), media, stranezze, completo: !persi.length });
    const riga = o => `${o.titolo} [${NOMI[o.stato]}; ${o.st} stagioni, ${o.film} film]`;
    console.log(`Controllati ${opere.length} anime su ${b.opere.length}. Controllo precedente: ${b.aggiornato || 'nessuno'}`);
    console.log(`\n== NOVITÀ DAL CONTROLLO PRECEDENTE (${novita.length}) ==`);
    novita.forEach(([o, r]) => console.log(riga(o) + '\n' + r.map(x => '    ' + x).join('\n')));
    if (nuove.length) console.log(`\n== OPERE AGGIUNTE AL CONTROLLO (${nuove.length}) ==\n` + nuove.map(([o, r]) => riga(o) + '\n' + (r.length ? r : ['nessuna opera originale né seguito su AniList']).map(x => '    ' + x).join('\n')).join('\n'));
    console.log(`\n== STATO CHE NON TORNA CON LA LEGGENDA (${strane.length}) ==`);
    strane.forEach(([o, t]) => console.log(riga(o) + '\n    ' + t));
    console.log(`\n== DA CONTROLLARE SUL WEB (${web.length}) ==`);
    web.forEach(o => console.log(riga(o) + '\n    ' + o.web));
    if (scollegate.length) console.log('\n== NON COLLEGATI AD ANILIST ==\n' + scollegate.map(riga).join('\n'));
    if (persi.length) console.log('\n== NON LETTI (controllo incompleto) ==\n' + persi.join('\n'));
}

function cmdAccetta(tranne) {
    const b = base(), u = leggi(ULTIMO);
    if (b.aggiornato && u.quando <= b.aggiornato) throw new Error('Niente da accettare: prima serve il comando "controlla".');
    if (!u.completo) throw new Error('L\'ultimo controllo è incompleto: collega di nuovo le opere non lette e ripeti "controlla".');
    // dopo aver corretto gli stati nel tracker servono di nuovo "lista" e "controlla", poi "accetta"
    b.media = u.media; b.accettate = u.stranezze;
    tranne.forEach(t => { if (!(t in b.accettate)) throw new Error('Non è tra gli stati che non tornano: ' + t); delete b.accettate[t]; });
    b.aggiornato = u.quando;
    scrivi(BASE, b);
    console.log('Base aggiornata al', u.quando, '- eccezioni accettate:', Object.keys(b.accettate).length);
}

function cambia(titolo, fatto) {
    const b = base(), o = b.opere.find(x => x.titolo === titolo) || b.opere.find(x => x.titolo.trim() === String(titolo).trim());
    if (!o) throw new Error('Titolo non trovato nella base: ' + titolo);
    fatto(o); scrivi(BASE, b); console.log('Salvato:', o.titolo);
}
const numeri = s => String(s || '').split(',').map(x => { const n = Number(x); if (!Number.isInteger(n) || n <= 0) throw new Error('Id non valido: ' + x); return n; });

(async () => {
    const [cmd, a, c, opz, e] = process.argv.slice(2);
    if (cmd === 'lista' && a) await cmdLista(a);
    else if (cmd === 'collega' && a && c) cambia(a, o => { o.ids = numeri(c); delete o.web; if (opz === '--fonte') o.fonti = numeri(e); });
    else if (cmd === 'web' && a && c) cambia(a, o => { o.ids = []; o.web = c; });
    else if (cmd === 'controlla') await cmdControlla();
    else if (cmd === 'accetta') cmdAccetta(a === '--tranne' ? process.argv.slice(4) : []);
    else { console.log('Uso: lista <file> | collega "<titolo>" <id,id> [--fonte <id,id>] | web "<titolo>" "<motivo>" | controlla | accetta [--tranne "<titolo>" ...]'); process.exitCode = 1; }
})().catch(err => { console.error('ERRORE:', err.message); process.exitCode = 1; });
