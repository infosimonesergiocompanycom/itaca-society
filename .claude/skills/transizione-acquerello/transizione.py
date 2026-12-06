#!/usr/bin/env python3
"""Transizione ad acquerello fra due illustrazioni.

La prima illustrazione si "sdipinge" a zone, dai bordi verso il centro; resta la
carta nuda; la seconda si ricompone dalle strutture scure al colore.

Uso:
    python3 transizione.py A.png B.png uscita.mp4
    python3 transizione.py A.png B.png anteprima.jpg --anteprima
    python3 transizione.py - B.png uscita.mp4      # una sola immagine: dalla carta bianca al dipinto

Dipendenze: opencv-python-headless, numpy, scikit-image, ffmpeg nel PATH.
Le due immagini devono essere illustrazioni ad acquerello su carta chiara
(vedi SKILL.md per come ottenerle da una fotografia).
"""
import argparse
import subprocess

import cv2
import numpy as np
from skimage.segmentation import slic

# ---------------------------------------------------------------- impostazione
DEFAULTS = dict(
    larghezza=1080, altezza=1350, fps=30,
    tenuta_iniziale=0.3,   # secondi di A ferma
    dissolvenza=2.5,       # secondi in cui A si sdipinge
    pausa=-0.2,            # carta nuda fra le due (negativo = lieve sovrapposizione)
    ricomposizione=2.4,    # secondi in cui B si dipinge
    tenuta_finale=1.0,     # secondi di B ferma
    crf=15,
)
SOFT = 0.06                      # morbidezza del fronte della pennellata
CARTA = (0.905, 0.900, 0.890)    # tono della carta (B, G, R)
# fuoco verso cui A si ritira / da cui B cresce, e pesi distanza/luminosita
FUOCO_A = dict(cx=0.42, cy=0.50, w_raggio=0.62, w_luce=0.14, seme=5)
FUOCO_B = dict(cx=0.52, cy=0.52, w_raggio=0.36, w_luce=0.34, seme=9)


def fbm(shape, scale, seed, octaves=4):
    rng = np.random.default_rng(seed)
    h, w = shape
    out = np.zeros(shape, np.float32)
    amp, tot = 1.0, 0.0
    for o in range(octaves):
        s = max(2, int(scale / (2 ** o)))
        small = rng.random((h // s + 2, w // s + 2)).astype(np.float32)
        out += amp * cv2.resize(small, (w, h), interpolation=cv2.INTER_CUBIC)
        tot += amp
        amp *= 0.5
    out /= tot
    return (out - out.min()) / (out.max() - out.min() + 1e-6)


def smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def paper(W, H, seed=7):
    """Foglio chiaro con grana, fibre e una lieve vignettatura."""
    rng = np.random.default_rng(seed)
    grain = cv2.GaussianBlur(rng.random((H, W)).astype(np.float32), (0, 0), 0.8)
    grain = (grain - grain.mean()) / grain.std()
    fib = fbm((H, W), 6, seed + 1, 3) - 0.5
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    r = np.hypot((xx - W / 2) / (W / 2), (yy - H / 2) / (H / 2))
    vig = 1 - 0.07 * smooth(r, 0.5, 1.45)
    p = (1 + 0.012 * grain + 0.02 * fib) * vig
    return np.clip(p[..., None] * np.array(CARTA, np.float32)[None, None, :], 0, 1)


def layers(path, W, H):
    """Illustrazione -> strato di pigmento (1 = carta nuda), luminosita, bordi."""
    img = cv2.imread(path)
    if img is None:
        raise SystemExit(f"Immagine non leggibile: {path}")
    h, w = img.shape[:2]
    s = max(W / w, H / h)  # riempie il formato, ritaglio centrato
    interp = cv2.INTER_AREA if s < 1 else cv2.INTER_LANCZOS4
    img = cv2.resize(img, (int(round(w * s)), int(round(h * s))), interpolation=interp)
    y0, x0 = (img.shape[0] - H) // 2, (img.shape[1] - W) // 2
    img = img[y0:y0 + H, x0:x0 + W].astype(np.float32) / 255
    white = np.percentile(img.reshape(-1, 3), 93.0, axis=0)  # il bianco del foglio d'origine
    k = np.clip(img / white, 0, 1)
    lum = cv2.cvtColor((k * 255).astype(np.uint8), cv2.COLOR_BGR2GRAY).astype(np.float32) / 255
    g = cv2.GaussianBlur(lum, (0, 0), 1.2)
    edge = np.clip(np.hypot(cv2.Sobel(g, cv2.CV_32F, 1, 0), cv2.Sobel(g, cv2.CV_32F, 0, 1)) * 2.2, 0, 1)
    return k, lum, edge


def order_map(k, lum, edge, cx, cy, w_raggio, w_luce, seme):
    """Ordine di pittura per pixel: 0 = dipinto per primo, 1 = per ultimo."""
    H, W = lum.shape
    rng = np.random.default_rng(seme)
    seg = slic((k[..., ::-1] * 255).astype(np.uint8), n_segments=200, compactness=9, start_label=0)
    n = seg.max() + 1
    flat = seg.ravel()
    cnt = np.bincount(flat, minlength=n).astype(np.float32)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    mean = lambda v: np.bincount(flat, v.ravel(), minlength=n) / cnt
    s_lum, s_x, s_y = mean(lum), mean(xx), mean(yy)
    rad = lambda x, y: np.hypot((x - W * cx) / (W * 0.62), (y - H * cy) / (H * 0.62))
    s_rad, p_rad = rad(s_x, s_y), rad(xx, yy)
    s_rnd = rng.random(n).astype(np.float32)
    # ogni zona e' riempita da una pennellata con una direzione propria
    ang = rng.random(n).astype(np.float32) * np.pi
    proj = ((xx - s_x[seg]) * np.cos(ang)[seg] + (yy - s_y[seg]) * np.sin(ang)[seg]) / np.sqrt(cnt)[seg]

    def blocks(cell, sd):  # morsi di pennello piatto, netti e frastagliati
        r = np.random.default_rng(sd).random((H // cell + 2, W // (cell * 2) + 2)).astype(np.float32)
        return cv2.GaussianBlur(cv2.resize(r, (W, H), interpolation=cv2.INTER_NEAREST), (0, 0), 1.3)

    blk = 0.5 * blocks(34, seme + 20) + 0.3 * blocks(15, seme + 21) + 0.2 * blocks(7, seme + 22)
    speck = cv2.GaussianBlur(rng.random((H, W)).astype(np.float32), (0, 0), sigmaX=2.5, sigmaY=0.8)
    speck = (speck - speck.min()) / (speck.max() - speck.min())
    A = (w_raggio * (0.82 * s_rad[seg] + 0.18 * p_rad) + w_luce * (0.7 * s_lum[seg] + 0.3 * lum)
         + 0.20 * s_rnd[seg] + 0.06 * proj + 0.20 * blk + 0.05 * speck)
    A -= 0.09 * smooth(edge, 0.10, 0.55)  # i contorni precedono di poco il riempimento
    lo, hi = np.percentile(A, 1), np.percentile(A, 99)
    return cv2.GaussianBlur(np.clip((A - lo) / (hi - lo), 0, 1), (0, 0), 0.8)


def main():
    ap = argparse.ArgumentParser(description="Transizione ad acquerello fra due illustrazioni")
    ap.add_argument("a", help="illustrazione che scompare; \"-\" per partire dalla carta bianca")
    ap.add_argument("b", help="illustrazione che appare")
    ap.add_argument("uscita", help="file .mp4 (oppure .jpg con --anteprima)")
    ap.add_argument("--anteprima", action="store_true", help="foglio di fotogrammi al posto del video")
    for name, val in DEFAULTS.items():
        ap.add_argument(f"--{name.replace('_', '-')}", type=type(val), default=val)
    o = ap.parse_args()
    W, H, FPS = o.larghezza, o.altezza, o.fps
    if W % 2 or H % 2:
        raise SystemExit("Larghezza e altezza devono essere pari (H.264).")

    P = paper(W, H)
    solo = o.a == "-"
    k2, l2, e2 = layers(o.b, W, H)
    if solo:  # nessuna prima immagine: carta bianca, poi B si dipinge
        k1, A1 = np.ones_like(k2), np.zeros_like(l2)
        o.dissolvenza, o.pausa = 0.0, 0.0
    else:
        k1, l1, e1 = layers(o.a, W, H)
        A1 = order_map(k1, l1, e1, **FUOCO_A)
    A2 = order_map(k2, l2, e2, **FUOCO_B)
    g1 = (k1 @ np.array([0.114, 0.587, 0.299], np.float32))[..., None]

    t_d0 = o.tenuta_iniziale
    t_b0 = t_d0 + o.dissolvenza + o.pausa
    total = t_b0 + o.ricomposizione + o.tenuta_finale
    nfr = int(round(total * FPS))
    step = 6 if o.anteprima else 1
    frames, ff = [], None
    if not o.anteprima:
        ff = subprocess.Popen(
            ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}",
             "-r", str(FPS), "-i", "-", "-c:v", "libx264", "-preset", "slow", "-crf", str(o.crf),
             "-pix_fmt", "yuv420p", "-movflags", "+faststart", o.uscita], stdin=subprocess.PIPE)
    rng = np.random.default_rng(1)
    for i in range(0, nfr, step):
        t = i / FPS
        # A se ne va: prima la periferia e le velature chiare, per ultimo il centro
        u = 0.0 if solo else np.clip((t - t_d0) / o.dissolvenza, 0, 1) ** 0.9 * (1 + 2 * SOFT)
        a1 = smooth(((1 - A1) + SOFT - u) / SOFT, 0, 1) if u > 0 else np.ones_like(A1)
        # B arriva
        v = np.clip((t - t_b0) / o.ricomposizione, 0, 1)
        v = v * v * (3 - 2 * v) * (1 + 2 * SOFT)
        a2 = smooth((v - A2) / SOFT, 0, 1) if v > 0 else np.zeros_like(A2)
        m1, m2 = a1[..., None], a2[..., None]
        lift = smooth(1 - a1, 0.0, 0.5)[..., None] * 0.85  # il pigmento ingrigisce mentre viene tolto
        col1 = k1 * (1 - lift) + g1 * lift
        frame = P * (1 - m1 + m1 * col1) * (1 - m2 + m2 * k2)
        frame = frame + rng.normal(0, 0.006, (H, W, 1)).astype(np.float32)  # grana viva
        img = (np.clip(frame, 0, 1) * 255).astype(np.uint8)
        if o.anteprima:
            frames.append(cv2.resize(img, (W // 4, H // 4), interpolation=cv2.INTER_AREA))
        else:
            ff.stdin.write(img.tobytes())
    if o.anteprima:
        cols = 8
        while len(frames) % cols:
            frames.append(np.zeros_like(frames[0]))
        sheet = np.vstack([np.hstack(frames[r:r + cols]) for r in range(0, len(frames), cols)])
        cv2.imwrite(o.uscita, sheet, [cv2.IMWRITE_JPEG_QUALITY, 85])
    else:
        ff.stdin.close()
        if ff.wait() != 0:
            raise SystemExit("ffmpeg ha restituito un errore.")
    print(f"{o.uscita}: {nfr} fotogrammi, {total:.2f} s, {W}x{H}")


if __name__ == "__main__":
    main()
