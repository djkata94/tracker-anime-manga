// node --test supabase/functions/tracker-feed/retry.test.ts
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { fetchConNuovoTentativo } from './retry.ts';

/** Finto fetch che risponde con gli stati dati, in ordine. */
function prova(stati: number[]) {
  const pause: number[] = [];
  let chiamate = 0;
  const f = fetchConNuovoTentativo(
    async () => new Response('x', { status: stati[chiamate++] }),
    async (ms) => void pause.push(ms),
    () => {},
  );
  return { f, pause, chiamate: () => chiamate };
}

describe('nuovo tentativo sulle letture', () => {
  it('riprova dopo un 401 e restituisce la risposta buona', async () => {
    const p = prova([401, 200]);
    assert.equal((await p.f('https://x/')).status, 200);
    assert.deepEqual(p.pause, [250]);
  });

  it('si ferma dopo due nuovi tentativi: un rifiuto vero resta un rifiuto', async () => {
    const p = prova([401, 401, 401, 200]);
    assert.equal((await p.f('https://x/', { method: 'HEAD' })).status, 401);
    assert.equal(p.chiamate(), 3);
  });

  it('non riprova altri errori né le scritture', async () => {
    const errore = prova([500, 200]);
    assert.equal((await errore.f('https://x/')).status, 500);
    const scrittura = prova([401, 200]);
    assert.equal((await scrittura.f('https://x/', { method: 'POST' })).status, 401);
    assert.equal(scrittura.chiamate(), 1);
  });
});
