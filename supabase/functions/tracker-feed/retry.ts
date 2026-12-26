/**
 * Nuovo tentativo sulle letture rifiutate a caso (Richiesta 94). Il gateway di
 * Supabase (visto il 26/12/2026) risponde ogni tanto 401 a una lettura, mentre le altre partite nello stesso istante con
 * la stessa chiave passano: bastava una su sette per far fallire tutto il riassunto.
 * Si riprovano solo GET e HEAD: la funzione non scrive mai, ma così è certo.
 */
const PAUSE_MS = [250, 750];

type Fetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export function fetchConNuovoTentativo(
  base: Fetch,
  attendi: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  avvisa: (messaggio: string) => void = console.warn,
): Fetch {
  return async (input, init) => {
    const metodo = (init?.method ?? 'GET').toUpperCase();
    let res = await base(input, init);
    if (metodo !== 'GET' && metodo !== 'HEAD') return res;
    for (const pausa of PAUSE_MS) {
      if (res.status !== 401) break;
      // Il testo dell'errore dice perché (nessun dato né chiave): serve a capire la causa.
      const motivo = (await res.text().catch(() => '')).slice(0, 200);
      avvisa(`tracker-feed: lettura rifiutata (401), riprovo. ${motivo}`);
      await attendi(pausa);
      res = await base(input, init);
    }
    return res;
  };
}
