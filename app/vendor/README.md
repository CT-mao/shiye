# Vendored files

## `phonemizer-1.2.1.js`

eSpeak NG fallback for the Phonon voices (words missing from the misaki lexicon, mostly names).
The same file `mesm-tts/web/espeak.mjs` loads from jsDelivr; it is vendored here so the app works offline.

| | |
|---|---|
| Source | https://cdn.jsdelivr.net/npm/phonemizer@1.2.1/dist/phonemizer.js |
| Package | `phonemizer@1.2.1` — Apache-2.0 — https://github.com/westonruter/phonemizer |
| Contains | eSpeak NG compiled to WebAssembly — GPL-3.0-or-later — https://github.com/espeak-ng/espeak-ng |
| Size | 1,322,380 bytes |
| SHA-256 | `193481f474f7c1ea81df3195d18b45df8ef7254dbdccb3f193d60215c4897bec` |
| Format | self-contained ES module (`export { phonemize }`), wasm inlined as a `data:` URL |

`scripts/build.mjs` copies it to `dist/tts/phonemizer.js`, where `dist/tts/espeak.mjs` imports it.
