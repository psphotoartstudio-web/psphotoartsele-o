// ===== Gerador de ZIP no navegador (sem compressão: JPG já é comprimido) =====
// Baixa as fotos uma a uma e escreve direto no arquivo, sem encher a memória.

const TABELA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) c = TABELA_CRC[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

function dosDataHora(d) {
  return {
    hora: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
    data: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}

function nomeUnico(nome, usados) {
  nome = nome.replace(/[\\/:*?"<>|]+/g, '_');
  let final = nome, n = 2;
  const ponto = nome.lastIndexOf('.');
  const base = ponto > 0 ? nome.slice(0, ponto) : nome, ext = ponto > 0 ? nome.slice(ponto) : '';
  while (usados.has(final.toLowerCase())) final = `${base} (${n++})${ext}`;
  usados.add(final.toLowerCase());
  return final;
}

// itens: [{nome, url}] · escrever: async (Uint8Array) => void · aoProgredir(feitos, total)
async function gerarZip(itens, escrever, aoProgredir) {
  const enc = new TextEncoder();
  const { hora, data } = dosDataHora(new Date());
  const usados = new Set();
  const central = [];
  let offset = 0;

  for (let i = 0; i < itens.length; i++) {
    const resp = await fetch(itens[i].url);
    if (!resp.ok) throw new Error('Falha ao baixar ' + itens[i].nome);
    const dados = new Uint8Array(await resp.arrayBuffer());
    const crc = crc32(dados);
    const nome = enc.encode(nomeUnico(itens[i].nome, usados));

    const cab = new DataView(new ArrayBuffer(30));
    cab.setUint32(0, 0x04034b50, true);
    cab.setUint16(4, 20, true);
    cab.setUint16(6, 0x0800, true);          // nomes em UTF-8
    cab.setUint16(8, 0, true);               // sem compressão
    cab.setUint16(10, hora, true);
    cab.setUint16(12, data, true);
    cab.setUint32(14, crc, true);
    cab.setUint32(18, dados.length, true);
    cab.setUint32(22, dados.length, true);
    cab.setUint16(26, nome.length, true);
    cab.setUint16(28, 0, true);
    await escrever(new Uint8Array(cab.buffer));
    await escrever(nome);
    await escrever(dados);

    central.push({ nome, crc, tam: dados.length, offset });
    offset += 30 + nome.length + dados.length;
    if (aoProgredir) aoProgredir(i + 1, itens.length);
  }

  let tamCentral = 0;
  for (const e of central) {
    const h = new DataView(new ArrayBuffer(46));
    h.setUint32(0, 0x02014b50, true);
    h.setUint16(4, 20, true);
    h.setUint16(6, 20, true);
    h.setUint16(8, 0x0800, true);
    h.setUint16(10, 0, true);
    h.setUint16(12, hora, true);
    h.setUint16(14, data, true);
    h.setUint32(16, e.crc, true);
    h.setUint32(20, e.tam, true);
    h.setUint32(24, e.tam, true);
    h.setUint16(28, e.nome.length, true);
    h.setUint32(42, e.offset, true);
    await escrever(new Uint8Array(h.buffer));
    await escrever(e.nome);
    tamCentral += 46 + e.nome.length;
  }

  const fim = new DataView(new ArrayBuffer(22));
  fim.setUint32(0, 0x06054b50, true);
  fim.setUint16(8, central.length, true);
  fim.setUint16(10, central.length, true);
  fim.setUint32(12, tamCentral, true);
  fim.setUint32(16, offset, true);
  await escrever(new Uint8Array(fim.buffer));
}
