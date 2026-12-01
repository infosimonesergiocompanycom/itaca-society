---
name: transizione-acquerello
description: Crea un video in cui un'illustrazione ad acquerello si "sdipinge" fino alla carta nuda e una seconda si ricompone a pennellate. Da usare quando l'utente fornisce due foto o due illustrazioni e chiede la transizione ad acquerello, "lo stesso video" o "il modello dell'acquerello".
---

# Transizione ad acquerello

Modello messo a punto su due foto d'interni (sala da pranzo → salotto) per replicare un video di riferimento:
un acquerello che si ritira a zone verso il centro, la carta nuda per un istante, poi la seconda scena che
cresce dalle strutture scure al colore. Uscita predefinita: MP4 H.264, 1080×1350 (4:5), 30 fps, 6 secondi.

## Procedura

1. **Immagini di partenza.** Servono due illustrazioni ad acquerello su carta chiara, nello stesso formato del
   video. Un filtro applicato alla fotografia non basta: l'utente ha scartato due versioni fatte così perché il
   disegno non aveva la mano del riferimento.
   - Se l'utente dà già due illustrazioni, usa quelle.
   - Se dà due fotografie, falle ridipingere con un generatore immagine-su-immagine (in origine: Canva
     `generate-image` con la foto come `imageReferences`, una chiamata per foto, `aspectRatio` uguale al
     formato del video). Prima di caricare le foto su un servizio esterno, dillo all'utente.
   - Canva restituisce solo miniature: per l'alta risoluzione crea un design con le illustrazioni a tutta
     pagina (`create-design` con le due immagini come `references`, senza testo né cornici) ed esportalo in PNG
     con `export-design` alla dimensione del video.
2. **Anteprima.** `python3 transizione.py A.png B.png anteprima.jpg --anteprima` produce un foglio di
   fotogrammi: controlla ordine di sparizione e ricomposizione prima del render completo.
3. **Video.** `python3 transizione.py A.png B.png uscita.mp4`.
4. **Consegna.** Invia l'MP4 all'utente e segnala che una ridipintura generata interpreta i dettagli minuti:
   conviene verificare primo e ultimo fotogramma.

Dipendenze: `pip install opencv-python-headless numpy scikit-image`, più `ffmpeg`.

## Prompt per la ridipintura

> Ridipingi questa fotografia come un acquerello dipinto a mano su carta bianca ruvida, nello stile di uno
> sketch d'interni da taccuino di illustratore: stessa composizione, stessa prospettiva e stessi oggetti della
> foto. Campiture di acquerello trasparenti e irregolari, bordi morbidi e frastagliati, pigmento che si accumula
> ai margini delle pennellate, sottili contorni a penna seppia tracciati a mano libera e leggermente tremolanti.
> Molta carta bianca lasciata nuda: pareti, luci e riflessi restano bianchi o appena velati, il dipinto sfuma in
> modo irregolare verso i bordi del foglio senza cornice. Colori tenui e naturali, dettagli semplificati e
> suggeriti con poche pennellate, nessun aspetto fotografico, nessun testo, nessuna firma.

Per una foto scura aggiungi: «la scena va schiarita in chiave alta, la parete diventa una velatura chiara e
calda». Per uno stile più abbozzato chiedi meno dettaglio e più carta nuda.

## Regolazioni

Tutte da riga di comando, in secondi dove serve:

| Opzione | Predefinito | Effetto |
| --- | --- | --- |
| `--larghezza`, `--altezza` | 1080, 1350 | Formato (valori pari). 1920×1080 per l'orizzontale del riferimento. |
| `--tenuta-iniziale` | 0.3 | Prima immagine ferma. |
| `--dissolvenza` | 2.5 | Durata dello "sdipingere". |
| `--pausa` | -0.2 | Carta nuda fra le due; negativo = lieve sovrapposizione. |
| `--ricomposizione` | 2.4 | Durata della pittura della seconda immagine. |
| `--tenuta-finale` | 1.0 | Seconda immagine ferma. |
| `--fps`, `--crf` | 30, 15 | Fluidità e qualità di compressione. |

In testa a `transizione.py`: `FUOCO_A` e `FUOCO_B` spostano il punto verso cui la pittura si ritira o da cui
cresce (`cx`, `cy` fra 0 e 1) e il peso fra distanza dal fuoco e luminosità; `SOFT` regola la morbidezza del
bordo della pennellata; `CARTA` il tono del foglio.

## Come funziona

Ogni illustrazione è trattata come pigmento steso in moltiplicazione su un foglio sintetico (grana, fibre,
vignettatura). Una mappa d'ordine assegna a ogni pixel il momento in cui viene dipinto: l'immagine è divisa in
zone (superpixel) che si comportano come oggetti interi, ordinate per distanza dal fuoco e luminosità, con
rumore a blocchi che dà ai bordi la forma di un pennello piatto. La prima immagine percorre la mappa al
contrario e ingrigisce un attimo prima di sparire; la seconda la percorre in avanti.
