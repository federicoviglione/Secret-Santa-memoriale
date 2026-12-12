# Il cappello di Natale, sito

Secret Santa in un solo file (`index.html`) più una funzione che tiene i cappelli
condivisi fra i telefoni.

## Come sta in piedi

- `index.html`: tutta la pagina, con il cappello.
- `santa.mjs`: legge e scrive i cappelli. La pagina la chiama su `/api/santa`.
- I dati stanno in Netlify Blobs, l'archivio incluso nel piano, nell'archivio `cappelli`:
  un documento per cappello, scritto solo se nessuno l'ha cambiato nel frattempo.
- Nessuna password: ogni telefono crea da solo una chiave segreta e la manda con ogni richiesta.
  Chi crea il cappello è l'organizzatore: solo lui lo chiude e lo riapre.
- Alla chiusura il server abbina i nomi (nessuno pesca sé stesso) e a ogni telefono
  manda solo il nome che ha pescato lui.
- Per cambiare telefono o browser: "Copia il tuo link personale".

## Pubblicare

1. Su Netlify: Add new site, Import an existing project, scegli questo repository.
2. Build command: lascialo vuoto. Publish directory: `.`
3. Deploy.

Il sito è online su un indirizzo `qualcosa.netlify.app`: da lì si crea il cappello
e si manda il suo link agli amici.

## Provare in locale

Aprire `index.html` con un doppio clic mostra la grafica, ma il cappello non si
condivide: serve il sito online.
