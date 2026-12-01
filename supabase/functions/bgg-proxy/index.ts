// Edge Function bgg-proxy (Richiesta 70): il sito cerca i giochi da tavolo su
// BoardGameGeek (XML API2) passando da qui. Il token BGG resta un secret del
// server (BGG_TOKEN), mai nel codice del sito: lo chiedono i termini di BGG,
// che vogliono anche le chiamate dal server e non dal browser.
// Risponde solo a utenti che hanno fatto l'accesso al tracker.
// Si pubblica con deploy_edge_function, verify_jwt false (il controllo
// dell'accesso è fatto qui sotto, come in tmdb-proxy).
//
// Azioni:
//  - search {query}: fino a 20 giochi ed espansioni con copertina piccola,
//    giocatori, durata ed età (una ricerca + un "thing" con tutti gli ID);
//  - detail {id}: i dati completi di un gioco, con i nomi alternativi (BGG non
//    dice la lingua dei nomi: il titolo italiano lo sceglie l'utente) e, per
//    le espansioni, il gioco base.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { XMLParser } from 'npm:fast-xml-parser@4.5.0';

const BGG = 'https://boardgamegeek.com/xmlapi2/'; // senza www: lo chiede BGG

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '',
  htmlEntities: true,
  isArray: (nome: string) => ['item', 'name', 'link'].includes(nome),
});

function numero(v: any): number | null {
  const n = parseInt(v && typeof v === 'object' ? v.value : v, 10);
  return isNaN(n) || n <= 0 ? null : n;
}

function decodifica(testo: string): string {
  // BGG a volte manda entità doppie (es. "&amp;#039;"): ne resta una da sciogliere
  return String(testo || '')
    .replace(/&#(\d+);/g, (_m, c) => String.fromCharCode(parseInt(c, 10)))
    .replace(/&quot;/g, '"').replace(/&amp;/g, '&').trim();
}

async function chiediBgg(percorso: string, token: string): Promise<any> {
  const resp = await fetch(BGG + percorso, { headers: { Authorization: 'Bearer ' + token } });
  if (resp.status === 401 || resp.status === 403) throw new Error('BGG_TOKEN non valido o scaduto (risposta ' + resp.status + ').');
  if (resp.status === 429) throw new Error('BoardGameGeek: troppe richieste, riprova tra qualche secondo.');
  if (!resp.ok) throw new Error('BoardGameGeek ha risposto ' + resp.status + '.');
  return parser.parse(await resp.text());
}

// Un <item> del "thing" in un oggetto semplice
function daThing(it: any) {
  const nomi = (it.name || []);
  const primario = nomi.find((n: any) => n.type === 'primary') || nomi[0] || {};
  const alternativi = nomi.filter((n: any) => n.type !== 'primary').map((n: any) => decodifica(n.value)).filter(Boolean);
  const basi = (it.link || [])
    .filter((l: any) => l.type === 'boardgameexpansion' && String(l.inbound) === 'true')
    .map((l: any) => ({ id: parseInt(l.id, 10), nome: decodifica(l.value) }));
  const voti = it.statistics && it.statistics.ratings && it.statistics.ratings.usersrated;
  return {
    id: parseInt(it.id, 10),
    tipo: it.type === 'boardgameexpansion' ? 'espansione' : 'gioco',
    titolo: decodifica(primario.value),
    nomiAlternativi: Array.from(new Set(alternativi)),
    anno: numero(it.yearpublished),
    copertina: it.image ? String(it.image).trim() : '',
    miniatura: it.thumbnail ? String(it.thumbnail).trim() : '',
    giocatoriMin: numero(it.minplayers),
    giocatoriMax: numero(it.maxplayers),
    durata: numero(it.playingtime),
    durataMin: numero(it.minplaytime),
    durataMax: numero(it.maxplaytime),
    etaMin: numero(it.minage),
    basi: basi,
    numeroVoti: numero(voti) || 0,
  };
}

Deno.serve(async (req) => {
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  };
  const rispondi = (dati: any, status = 200) => new Response(JSON.stringify(dati), {
    status, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    // Verifica del login, come in tmdb-proxy
    const authHeader = req.headers.get('Authorization') || '';
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      { global: { headers: { Authorization: authHeader } } }
    );
    const { data: userData, error: userError } = await supabaseClient.auth.getUser();
    if (userError || !userData || !userData.user) {
      return rispondi({ error: 'Accesso non autorizzato: effettua il login.' }, 401);
    }

    const token = (Deno.env.get('BGG_TOKEN') || '').trim();
    if (!token) return rispondi({ error: 'Token BoardGameGeek non configurato sul server (BGG_TOKEN).' }, 500);

    const body = await req.json().catch(() => ({}));
    const action = body.action;

    if (action === 'search') {
      const query = String(body.query || '').trim();
      if (!query) return rispondi([]);
      const ricerca = await chiediBgg('search?type=boardgame,boardgameexpansion&query=' + encodeURIComponent(query), token);
      const trovati = (ricerca.items && ricerca.items.item) || [];
      // la stessa espansione può comparire due volte (boardgame + boardgameexpansion)
      const ids: number[] = [];
      trovati.forEach((t: any) => {
        const id = parseInt(t.id, 10);
        if (!isNaN(id) && !ids.includes(id)) ids.push(id);
      });
      // nomi che contengono la ricerca per primi, poi l'ordine di BGG; al massimo 20 (limite del "thing")
      const q = query.toLowerCase();
      const nomeDi = (id: number) => {
        const t = trovati.find((x: any) => parseInt(x.id, 10) === id);
        const n = t && t.name && t.name[0];
        return decodifica(n ? n.value : '').toLowerCase();
      };
      const scelti = ids
        .map((id, i) => ({ id, i, p: nomeDi(id) === q ? 0 : (nomeDi(id).startsWith(q) ? 1 : (nomeDi(id).includes(q) ? 2 : 3)) }))
        .sort((a, b) => a.p - b.p || a.i - b.i)
        .slice(0, 20)
        .map((x) => x.id);
      if (scelti.length === 0) return rispondi([]);
      const dettagli = await chiediBgg('thing?stats=1&id=' + scelti.join(','), token);
      const giochi = ((dettagli.items && dettagli.items.item) || []).map(daThing);
      // i più conosciuti (più voti su BGG) in cima, a parità di pertinenza del nome
      const pertinenza = (g: any) => {
        const t = g.titolo.toLowerCase();
        const tutti = [t].concat(g.nomiAlternativi.map((n: string) => n.toLowerCase()));
        if (tutti.includes(q)) return 0;
        if (tutti.some((n: string) => n.startsWith(q))) return 1;
        if (tutti.some((n: string) => n.includes(q))) return 2;
        return 3;
      };
      giochi.sort((a: any, b: any) => pertinenza(a) - pertinenza(b) || b.numeroVoti - a.numeroVoti);
      return rispondi(giochi);
    }

    if (action === 'detail') {
      const id = parseInt(body.id, 10);
      if (isNaN(id)) return rispondi({ error: 'ID BoardGameGeek mancante.' }, 400);
      const dettagli = await chiediBgg('thing?id=' + id, token);
      const it = ((dettagli.items && dettagli.items.item) || [])[0];
      if (!it) return rispondi({ error: 'Gioco non trovato su BoardGameGeek.' }, 404);
      return rispondi(daThing(it));
    }

    return rispondi({ error: 'Azione non riconosciuta.' }, 400);
  } catch (err) {
    return rispondi({ error: (err && (err as Error).message) || String(err) }, 502);
  }
});
