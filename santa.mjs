import { getStore } from '@netlify/blobs';

// un solo cappello per tutto il sito, letto e scritto con coerenza immediata
const archivio = () => getStore({ name: 'cappello', consistency: 'strong' });
const CHIAVE = 'cappello';

const MAX_NOMI = 60;
const MAX_LUNGHEZZA = 30;
const MIN_PER_PESCARE = 3;
const TENTATIVI = 10;

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }
  });

class Rifiuto extends Error {
  constructor(messaggio, status = 409) { super(messaggio); this.status = status; }
}

const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function codiceCasuale(n) {
  const r = crypto.getRandomValues(new Uint8Array(n));
  return [...r].map(x => ALFABETO[x % ALFABETO.length]).join('');
}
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

const vuoto = () => ({ nomi: [], chiuso: false, abbinamenti: null, pescati: {} });

// quello che vede chiunque: mai gli abbinamenti
function vista(s) {
  return {
    chiuso: !!s.chiuso,
    nomi: s.nomi.map(n => ({ id: n.id, nome: n.nome, pescato: !!s.pescati[n.id] }))
  };
}

const attesa = ms => new Promise(r => setTimeout(r, ms));

// leggi, cambia, scrivi solo se nessuno ha scritto nel frattempo; poi rileggi per controllare.
// "cambia" restituisce false quando il cambiamento c'è già: il giro finisce lì.
async function modifica(store, cambia) {
  for (let i = 0; i < TENTATIVI; i++) {
    const letto = await store.getWithMetadata(CHIAVE, { type: 'json' });
    const s = letto && letto.data ? structuredClone(letto.data) : vuoto();
    if (cambia(s) === false) return s;
    const w = letto && letto.etag
      ? await store.setJSON(CHIAVE, s, { onlyIfMatch: letto.etag })
      : letto
        ? await store.setJSON(CHIAVE, s)
        : await store.setJSON(CHIAVE, s, { onlyIfNew: true });
    if (!w || !w.modified) await attesa(40 + Math.random() * 160);
  }
  throw new Rifiuto('Il cappello è affollato in questo momento: riprova.', 503);
}

export default async (req) => {
  const store = archivio();
  try {
    if (req.method === 'GET') {
      const s = await store.get(CHIAVE, { type: 'json' });
      return json(vista(s || vuoto()));
    }
    if (req.method !== 'POST') return json({ errore: 'Metodo non ammesso.' }, 405);

    let body;
    try { body = await req.json(); } catch { return json({ errore: 'Richiesta non valida.' }, 400); }
    const azione = body && body.azione;
    // ogni richiesta ha un segno suo: così, rileggendo, si riconosce il proprio cambiamento
    const segno = codiceCasuale(10);

    if (azione === 'aggiungi') {
      const richiesti = [...new Set((Array.isArray(body.nomi) ? body.nomi : []).map(pulisciNome).filter(Boolean))];
      if (!richiesti.length) return json({ errore: 'Scrivi un nome.' }, 400);
      let gia = [];
      const s = await modifica(store, s => {
        if (s.chiuso) throw new Rifiuto('Si è già cominciato a pescare: non si aggiungono più nomi.');
        gia = [];
        let cambiato = false;
        for (const nome of richiesti) {
          const c = s.nomi.find(n => perConfronto(n.nome) === perConfronto(nome));
          if (c) { if (c.r !== segno) gia.push(c.nome); continue; }
          if (s.nomi.length >= MAX_NOMI) throw new Rifiuto(`Il cappello è pieno: ${MAX_NOMI} nomi.`);
          s.nomi.push({ id: codiceCasuale(8), nome, r: segno });
          cambiato = true;
        }
        if (!cambiato) return false;
      });
      return json({ ...vista(s), gia });
    }

    if (azione === 'togli') {
      const s = await modifica(store, s => {
        if (s.chiuso) throw new Rifiuto('Si è già cominciato a pescare: i nomi non si tolgono più.');
        const i = s.nomi.findIndex(n => n.id === body.id);
        if (i < 0) return false;
        s.nomi.splice(i, 1);
      });
      return json(vista(s));
    }

    // pescare: la prima pesca chiude il cappello e abbina tutti i nomi
    if (azione === 'pesca') {
      let mio = null;
      const s = await modifica(store, s => {
        const io = s.nomi.find(n => n.id === body.id);
        if (!io) throw new Rifiuto('Questo nome non è nel cappello.', 404);
        if (s.pescati[io.id]) {
          if (s.pescati[io.id].r === segno) { mio = io; return false; }
          throw new Rifiuto(`${io.nome} ha già pescato.`);
        }
        if (!s.chiuso) {
          if (s.nomi.length < MIN_PER_PESCARE) throw new Rifiuto(`Servono almeno ${MIN_PER_PESCARE} nomi.`);
          s.abbinamenti = abbina(s.nomi.map(n => n.id));
          s.chiuso = true;
        }
        s.pescati[io.id] = { t: Date.now(), r: segno };
      });
      const dest = s.nomi.find(n => n.id === s.abbinamenti[mio.id]);
      return json({ ...vista(s), destinatario: dest ? dest.nome : null });
    }

    return json({ errore: 'Azione sconosciuta.' }, 400);
  } catch (e) {
    if (e instanceof Rifiuto) return json({ errore: e.message }, e.status);
    console.error(e);
    return json({ errore: 'Qualcosa è andato storto: riprova.' }, 500);
  }
};
