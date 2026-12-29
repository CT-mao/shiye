// Patch Windows file-URL path handling (new URL(...).pathname gives "/D:/..." on Windows) in local copies.
const fs = require('fs')
const edits = [
  ['web/pv/pv.mjs', [
    ['const loc = (u) => (isNode && u.protocol === "file:" ? decodeURIComponent(u.pathname) : u.href);',
     'const winPath = (u) => decodeURIComponent(u.pathname).replace(/^\\/([A-Za-z]:)/, "$1");\nconst loc = (u) => (isNode && u.protocol === "file:" ? winPath(u) : u.href);'],
    ['return fs.readFileSync(decodeURIComponent(u.pathname), "utf8");', 'return fs.readFileSync(winPath(u), "utf8");'],
  ]],
  ['web/v2/paradee.mjs', [
    ['const loc = (u) => (isNode && u.protocol === "file:" ? decodeURIComponent(u.pathname) : u.href);',
     'const winPath = (u) => decodeURIComponent(u.pathname).replace(/^\\/([A-Za-z]:)/, "$1");\nconst loc = (u) => (isNode && u.protocol === "file:" ? winPath(u) : u.href);'],
    ['return fs.readFileSync(decodeURIComponent(u.pathname), "utf8");', 'return fs.readFileSync(winPath(u), "utf8");'],
  ]],
  ['web/pv/engine/pdn.mjs', [
    ['new URL(relaxed ? "pdn_r.wasm" : "pdn.wasm", here).pathname',
     'decodeURIComponent(new URL(relaxed ? "pdn_r.wasm" : "pdn.wasm", here).pathname).replace(/^\\/([A-Za-z]:)/, "$1")'],
  ]],
  ['web/v2/engine/pdn.mjs', [
    ['new URL(relaxed ? "pdn_r.wasm" : "pdn.wasm", here).pathname',
     'decodeURIComponent(new URL(relaxed ? "pdn_r.wasm" : "pdn.wasm", here).pathname).replace(/^\\/([A-Za-z]:)/, "$1")'],
  ]],
]
for (const [file, reps] of edits) {
  let s = fs.readFileSync(file, 'utf8')
  for (const [from, to] of reps) {
    if (!s.includes(from)) { console.log('NOT FOUND in', file, ':', from.slice(0, 60)); continue }
    s = s.split(from).join(to)
  }
  fs.writeFileSync(file, s)
  console.log('patched', file)
}
