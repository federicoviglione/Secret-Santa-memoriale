# Il cappello di Natale, sito

Secret Santa in un solo file (`index.html`) più una funzione che tiene il cappello
condiviso fra i telefoni.

## Come sta in piedi

- `index.html`: tutta la pagina: il cappello, il campo per i nomi e il tasto Pesca.
- `santa.mjs`: legge e scrive il cappello. La pagina la chiama su `/api/santa`.
- I dati stanno in Netlify Blobs, nell'archivio `cappello`: un solo cappello per il sito.
- Si scrivono i nomi (anche tutti da un telefono solo, anche separati da virgole).
  Chi pesca tocca il suo nome: alla prima pesca il server abbina tutti i nomi
  (nessuno pesca sé stesso) e da lì non si aggiungono più nomi.
- Ogni telefono ricorda il nome che ha pescato.

## Pubblicare

1. Su Netlify: Add new site, Import an existing project, scegli questo repository.
2. Build command: lascialo vuoto. Publish directory: `.`
3. Deploy.

Il sito è online su un indirizzo `qualcosa.netlify.app`: quello è il link da mandare agli amici.

## Provare in locale

Aprire `index.html` con un doppio clic mostra la grafica, ma il cappello non si
condivide: serve il sito online.

## Anteprima

Il sito vero sta nel ramo `anteprima` e si vede nelle anteprime di Netlify (gratis).
Il ramo `main` non si pubblica: la sua build si ferma apposta, così non consuma crediti.
