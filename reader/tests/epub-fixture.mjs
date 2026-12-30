// Minimal EPUB fixture (stored ZIP + CRC32, no dependencies) for the e-book reader tests.
// Chapter one carries a <script> and inline onclick handlers so the tests can prove that the
// foliate-js loader strips executable markup before a chapter is rendered in its iframe.
const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()
export const crc32 = (buf) => {
  let c = 0xffffffff
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
export function makeZip(entries) {
  const locals = []
  const centrals = []
  let offset = 0
  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, 'utf8')
    const body = Buffer.isBuffer(data) ? data : Buffer.from(data, 'utf8')
    const crc = crc32(body)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0x0800, 6)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(body.length, 18)
    local.writeUInt32LE(body.length, 22)
    local.writeUInt16LE(nameBuf.length, 26)
    locals.push(local, nameBuf, body)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(0x0800, 8)
    central.writeUInt32LE(crc, 16)
    central.writeUInt32LE(body.length, 20)
    central.writeUInt32LE(body.length, 24)
    central.writeUInt16LE(nameBuf.length, 28)
    central.writeUInt32LE(offset, 42)
    centrals.push(central, nameBuf)
    offset += local.length + nameBuf.length + body.length
  }
  const cd = Buffer.concat(centrals)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(entries.length, 8)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(cd.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, cd, end])
}
export function makeEpub({ title = 'The Little Garden', author = 'Ada Writer', chapters = [] } = {}) {
  const chFiles = chapters.map((ch, i) => ({
    id: `ch${i + 1}`,
    href: `ch${i + 1}.xhtml`,
    xhtml: `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="en" lang="en">
<head><title>${ch.title}</title></head>
<body>
<h1>${ch.title}</h1>
${ch.script ? '<script>window.parent.__bookScriptRan = true</script>' : ''}
${ch.paras.map((p) => `<p onclick="window.__bookClicked = true">${p}</p>`).join('\n')}
</body>
</html>`,
  }))
  const manifest = chFiles.map((c) => `<item id="${c.id}" href="${c.href}" media-type="application/xhtml+xml"/>`).join('\n    ')
  const spine = chFiles.map((c) => `<itemref idref="${c.id}"/>`).join('\n    ')
  const navPoints = chapters
    .map((ch, i) => `<navPoint id="n${i + 1}" playOrder="${i + 1}"><navLabel><text>${ch.title}</text></navLabel><content src="${chFiles[i].href}"/></navPoint>`)
    .join('\n    ')
  return makeZip([
    { name: 'mimetype', data: 'application/epub+zip' },
    {
      name: 'META-INF/container.xml',
      data: `<?xml version="1.0"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`,
    },
    {
      name: 'OEBPS/content.opf',
      data: `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="2.0" unique-identifier="bookid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>${title}</dc:title>
    <dc:creator>${author}</dc:creator>
    <dc:language>en</dc:language>
    <dc:identifier id="bookid">urn:uuid:shiye-test-book</dc:identifier>
  </metadata>
  <manifest>
    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
    ${manifest}
  </manifest>
  <spine toc="ncx">
    ${spine}
  </spine>
</package>`,
    },
    {
      name: 'OEBPS/toc.ncx',
      data: `<?xml version="1.0" encoding="utf-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head><meta name="dtb:uid" content="urn:uuid:shiye-test-book"/></head>
  <docTitle><text>${title}</text></docTitle>
  <navMap>
    ${navPoints}
  </navMap>
</ncx>`,
    },
    ...chFiles.map((c) => ({ name: 'OEBPS/' + c.href, data: c.xhtml })),
  ])
}
export const BOOK_PARAS = Array.from({ length: 26 }, (_, i) =>
  `Paragraph ${i + 1}. The recent discovery in the quiet garden surprised every visitor who walked past the old stone wall and stopped to read the notes. ` +
  'A small vocabulary notebook rested on the bench beside the flowers, and the reader turned each page slowly while the afternoon light moved across the path. ' +
  'Every chapter of the story mentions a different journey, a careful observation, and a simple question that keeps the attention of the reader.',
)
export const BOOK_EPUB_B64 = makeEpub({
  chapters: [
    { title: 'Chapter One', script: true, paras: BOOK_PARAS },
    { title: 'Chapter Two', paras: ['Second chapter begins here with a recent discovery of its own.', ...BOOK_PARAS.slice(0, 12)] },
  ],
}).toString('base64')
