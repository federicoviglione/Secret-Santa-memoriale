import { getStore } from '@netlify/blobs';

// un cappello = un documento, letto e scritto con coerenza immediata (consistency: strong)
const cappelli = () => getStore({ name: 'cappelli', consistency: 'strong' });

const MAX_NOMI = 60;
const MAX_LUNGHEZZA = 30;
const MIN_PER_CHIUDERE = 3;
const TENTATIVI_SCRITTURA = 10;

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }
  });

class Rifiuto extends Error {
  constructor(messaggio, status = 409) { super(messaggio); this.status = status; }
}

async function impronta(s) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(s)));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}
const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function codiceCasuale(n) {
  const r = crypto.getRandomValues(new Uint8Array(n));
  return [...r].map(x => ALFABETO[x % ALFABETO.length]).join('');
}
const chiaveValida = k => typeof k === 'string' && /^[A-Za-z0-9_-]{20,100}$/.test(k);
const codiceValido = c => typeof c === 'string' && /^[A-HJ-NP-Z2-9]{6}$/.test(c);

function pulisciNome(s) {
  return String(s ?? '')
    .normalize('NFC')
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_LUNGHEZZA);
}
// "Fede", "fede" e "Fedè" contano come lo stesso nome
const perConfronto = s => s.toLocaleLowerCase('it').normalize('NFD').replace(/\p{M}/gu, '');

function interoCasuale(n) {
  const r = crypto.getRandomValues(new Uint32Array(1))[0];
  return Math.floor((r / 2 ** 32) * n);
}
// abbinamento uniforme: si rimescola finché nessuno pesca sé stesso
function abbina(ids) {
  for (;;) {
    const p = [...ids];
    for (let i = p.length - 1; i > 0; i--) {
      const j = interoCasuale(i + 1);
      [p[i], p[j]] = [p[j], p[i]];
    }
    if (p.every((x, i) => x !== ids[i])) return Object.fromEntries(ids.map((id, i) => [id, p[i]]));
  }
}

// quello che un telefono può vedere: mai le chiavi, mai gli abbinamenti degli altri
function vista(c, s, h) {
  const io = h ? s.nomi.find(n => n.k === h) : null;
  const nomeDi = id => (s.nomi.find(n => n.id === id) || {}).nome || null;
  const pescato = !!(io && s.pescati && s.pescati[io.id]);
  return {
    c,
    chiuso: !!s.chiuso,
    nomi: s.nomi.map(n => ({ id: n.id, nome: n.nome, pescato: !!(s.pescati && s.pescati[n.id]) })),
    io: io ? { id: io.id, nome: io.nome, pescato } : null,
    organizzatore: !!h && s.org === h,
    destinatario: s.chiuso && pescato ? nomeDi(s.abbinamenti[io.id]) : null
  };
}

const attesa = ms => new Promise(r => setTimeout(r, ms));

// leggi, cambia, scrivi solo se nessuno ha scritto nel frattempo; poi rileggi per controllare.
// Ogni "cambia" restituisce false quando il cambiamento c'è già: il giro finisce lì.
async function modifica(store, c, cambia) {
  for (let i = 0; i < TENTATIVI_SCRITTURA; i++) {
    const letto = await store.getWithMetadata(c, { type: 'json' });
    if (!letto || !letto.data) throw new Rifiuto('Questo cappello non esiste più.', 404);
    const s = structuredClone(letto.data);
    if (cambia(s) === false) return s;
    s.aggiornato = Date.now();
    const w = letto.etag
      ? await store.setJSON(c, s, { onlyIfMatch: letto.etag })
      : await store.setJSON(c, s);
    if (!w || !w.modified) await attesa(40 + Math.random() * 160);
  }
  throw new Rifiuto('Il cappello è affollato in questo momento: riprova.', 503);
}

export default async (req) => {
  const store = cappelli();
  const segreta = req.headers.get('x-santa-key') || '';
  const h = chiaveValida(segreta) ? await impronta(segreta) : null;

  try {
    if (req.method === 'GET') {
      const c = new URL(req.url).searchParams.get('c');
      if (!codiceValido(c)) return json({ errore: 'Link non valido.' }, 400);
      const s = await store.get(c, { type: 'json' });
      if (!s) return json({ errore: 'Questo cappello non esiste.' }, 404);
      return json(vista(c, s, h));
    }

    if (req.method !== 'POST') return json({ errore: 'Metodo non ammesso.' }, 405);

    let body;
    try { body = await req.json(); } catch { return json({ errore: 'Richiesta non valida.' }, 400); }
    const azione = body && body.azione;
    if (!h) return json({ errore: 'Questo telefono non ha una chiave valida: ricarica la pagina.' }, 400);

    // nuovo cappello: chi lo crea è l'organizzatore
    if (azione === 'crea') {
      const ora = Date.now();
      const nuovo = { v: 1, creato: ora, aggiornato: ora, org: h, nomi: [], chiuso: false, abbinamenti: null, pescati: {} };
      for (let i = 0; i < 5; i++) {
        const c = codiceCasuale(6);
        const w = await store.setJSON(c, nuovo, { onlyIfNew: true });
        if (w && w.modified) return json(vista(c, nuovo, h));
      }
      return json({ errore: 'Non sono riuscito a creare il cappello: riprova.' }, 503);
    }

    const c = body.c;
    if (!codiceValido(c)) return json({ errore: 'Link non valido.' }, 400);

    if (azione === 'entra') {
      const nome = pulisciNome(body.nome);
      if (!nome) return json({ errore: 'Scrivi il tuo nome.' }, 400);
      const s = await modifica(store, c, s => {
        if (s.chiuso) throw new Rifiuto('Il cappello è già chiuso: chiedi all\'organizzatore di riaprirlo.');
        const mio = s.nomi.find(n => n.k === h);
        const doppione = s.nomi.find(n => n.k !== h && perConfronto(n.nome) === perConfronto(nome));
        if (doppione) throw new Rifiuto(`C'è già un "${doppione.nome}" nel cappello: aggiungi l'iniziale del cognome.`);
        if (mio) {
          if (mio.nome === nome) return false;
          mio.nome = nome;                    // stesso telefono: cambia solo il nome
          return;
        }
        if (s.nomi.length >= MAX_NOMI) throw new Rifiuto(`Il cappello è pieno: ${MAX_NOMI} nomi.`);
        s.nomi.push({ id: codiceCasuale(8), nome, k: h, entrato: Date.now() });
      });
      return json(vista(c, s, h));
    }

    if (azione === 'togli') {
      const s = await modifica(store, c, s => {
        if (s.chiuso) throw new Rifiuto('Il cappello è chiuso: prima va riaperto.');
        const i = s.nomi.findIndex(n => n.id === body.id);
        if (i < 0) return false;
        if (s.nomi[i].k !== h && s.org !== h) throw new Rifiuto('Puoi togliere solo il tuo nome.', 403);
        s.nomi.splice(i, 1);
      });
      return json(vista(c, s, h));
    }

    // chiudere: si abbinano i nomi che l'organizzatore ha visto e confermato, non altri
    if (azione === 'chiudi') {
      const visti = Array.isArray(body.ids) ? [...body.ids].map(String).sort() : [];
      const s = await modifica(store, c, s => {
        if (s.org !== h) throw new Rifiuto('Solo chi ha creato il cappello può chiuderlo.', 403);
        if (s.chiuso) return false;
        if (s.nomi.length < MIN_PER_CHIUDERE) throw new Rifiuto(`Servono almeno ${MIN_PER_CHIUDERE} nomi.`);
        const ora = s.nomi.map(n => n.id).sort();
        if (ora.join(',') !== visti.join(',')) throw new Rifiuto('Nel frattempo i nomi sono cambiati: controlla e riprova.');
        s.abbinamenti = abbina(s.nomi.map(n => n.id));
        s.pescati = {};
        s.chiuso = true;
      });
      return json(vista(c, s, h));
    }

    if (azione === 'riapri') {
      const s = await modifica(store, c, s => {
        if (s.org !== h) throw new Rifiuto('Solo chi ha creato il cappello può riaprirlo.', 403);
        if (!s.chiuso) return false;
        s.chiuso = false;
        s.abbinamenti = null;
        s.pescati = {};
      });
      return json(vista(c, s, h));
    }

    if (azione === 'pesca') {
      const s = await modifica(store, c, s => {
        if (!s.chiuso) throw new Rifiuto('Il cappello non è ancora chiuso: aspettate che ci siano tutti.');
        const mio = s.nomi.find(n => n.k === h);
        if (!mio || !s.abbinamenti || !s.abbinamenti[mio.id]) throw new Rifiuto('Il tuo nome non è nel cappello.', 403);
        if (s.pescati[mio.id]) return false;
        s.pescati[mio.id] = Date.now();
      });
      return json(vista(c, s, h));
    }

    return json({ errore: 'Azione sconosciuta.' }, 400);
  } catch (e) {
    if (e instanceof Rifiuto) return json({ errore: e.message }, e.status);
    console.error(e);
    return json({ errore: 'Qualcosa è andato storto: riprova.' }, 500);
  }
};
