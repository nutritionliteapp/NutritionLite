/**
 * Confere o tipo REAL da imagem pelos primeiros bytes (a extensão e o mimeType enviados pelo cliente
 * podem mentir: um SVG ou um programa pode chegar com nome de .jpg).
 */
function tipoPelaAssinatura(buf) {
  if (!buf || buf.length < 4) return null;
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length > 8 && buf.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) return 'image/png';
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

module.exports = { tipoPelaAssinatura };
