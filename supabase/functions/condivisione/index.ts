// Edge Function condivisione (Richiesta 75): schede delle opere condivise
// con un link corto (?s=CODICE), che scadono dopo 30 giorni.
// Si pubblica con deploy_edge_function, verify_jwt false: l'azione "leggi"
// deve funzionare anche per chi non ha un account (es. la ragazza dell'owner).
//
// Azioni:
//  - leggi {codice}: SENZA accesso. Restituisce UNA scheda conoscendone il
//    codice (10 lettere/cifre casuali), solo se non è scaduta. Legge con la
//    chiave di servizio la tabella condivisioni, che per il pubblico resta
//    chiusa (RLS "solo le proprie righe", nessun permesso ad anon): così
//    nessuno può sfogliare le schede degli altri.
//  - copertina {url}: CON accesso. Scarica l'immagine di copertina e la
//    restituisce al sito, per allegarla al messaggio di WhatsApp: molti siti
//    (Hardcover, BoardGameGeek...) non permettono al browser di scaricarla.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const MAX_IMMAGINE = 6 * 1024 * 1024; // 6 MB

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
    const body = await req.json().catch(() => ({}));
    const action = body.action;

    if (action === 'leggi') {
      const codice = String(body.codice || '');
      if (!/^[A-Za-z0-9]{10}$/.test(codice)) return rispondi({ error: 'Link non valido.' }, 400);
      const admin = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '');
      const { data, error } = await admin.from('condivisioni')
        .select('tipo, dati, scade_il')
        .eq('codice', codice)
        .gt('scade_il', new Date().toISOString())
        .maybeSingle();
      if (error) throw error;
      if (!data) return rispondi({ error: 'Questo link non esiste più: le schede condivise durano 30 giorni.' }, 404);
      return rispondi(data);
    }

    // Da qui in giù serve l'accesso al tracker, come in tmdb-proxy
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

    if (action === 'copertina') {
      let url: URL;
      try { url = new URL(String(body.url || '')); } catch (_e) { return rispondi({ error: 'Indirizzo non valido.' }, 400); }
      if (url.protocol !== 'https:' && url.protocol !== 'http:') return rispondi({ error: 'Indirizzo non valido.' }, 400);
      const resp = await fetch(url.toString(), { headers: { 'User-Agent': 'Mozilla/5.0 (NERD.TRACKER)' } });
      const tipo = resp.headers.get('content-type') || '';
      if (!resp.ok || !tipo.startsWith('image/')) return rispondi({ error: 'Copertina non disponibile.' }, 404);
      const byte = new Uint8Array(await resp.arrayBuffer());
      if (byte.length > MAX_IMMAGINE) return rispondi({ error: 'Copertina troppo grande.' }, 413);
      return new Response(byte, { headers: { ...corsHeaders, 'Content-Type': tipo, 'Cache-Control': 'private, max-age=3600' } });
    }

    return rispondi({ error: 'Azione non riconosciuta.' }, 400);
  } catch (err) {
    return rispondi({ error: (err && (err as Error).message) || String(err) }, 502);
  }
});
