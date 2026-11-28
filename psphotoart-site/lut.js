// ===== Estilo de edição: aprende com pares antes/depois e aplica em fotos =====
// O estilo vira uma "LUT 3D": uma tabela que diz, para cada cor de entrada, qual cor sai.

const LUT_N = 17;

function nomeBase(nome) {
  return nome.replace(/\.[^.]+$/, '').toLowerCase().trim();
}

// Junta cada foto editada com a original de mesmo nome
// (aceita sufixos que o Lightroom coloca, ex.: IMG_001-Editar.jpg)
function parearArquivos(antes, depois) {
  const originais = antes.map((f) => ({ f, base: nomeBase(f.name) }))
    .sort((a, b) => b.base.length - a.base.length);
  const pares = [], semPar = [];
  for (const d of depois) {
    const bd = nomeBase(d.name);
    const o = originais.find((x) => bd === x.base) || originais.find((x) => bd.startsWith(x.base));
    if (o) pares.push({ antes: o.f, depois: d }); else semPar.push(d.name);
  }
  return { pares, semPar };
}

function pixels(bitmap, ladoMaior) {
  const f = Math.min(1, ladoMaior / Math.max(bitmap.width, bitmap.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bitmap.width * f));
  c.height = Math.max(1, Math.round(bitmap.height * f));
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bitmap, 0, 0, c.width, c.height);
  return ctx.getImageData(0, 0, c.width, c.height).data;
}

function resolver4(A, b) { // sistema 4x4 por eliminação de Gauss
  const M = A.map((l, i) => [...l, b[i]]);
  for (let c = 0; c < 4; c++) {
    let p = c;
    for (let l = c + 1; l < 4; l++) if (Math.abs(M[l][c]) > Math.abs(M[p][c])) p = l;
    [M[c], M[p]] = [M[p], M[c]];
    if (Math.abs(M[c][c]) < 1e-12) return null;
    for (let l = 0; l < 4; l++) if (l !== c) {
      const k = M[l][c] / M[c][c];
      for (let j = c; j < 5; j++) M[l][j] -= k * M[c][j];
    }
  }
  return M.map((l, i) => l[4] / l[i]);
}

// pares: [{antes: File, depois: File}] → { lut, usados, ignorados }
async function aprenderEstilo(pares, aoProgredir) {
  const N = LUT_N, N3 = N * N * N;
  const somaW = new Float64Array(N3), somaD = new Float64Array(N3 * 3);
  const XtX = [0, 1, 2, 3].map(() => [0, 0, 0, 0]);
  const XtY = [0, 1, 2].map(() => [0, 0, 0, 0]);
  let usados = 0; const ignorados = [];

  for (let p = 0; p < pares.length; p++) {
    const { antes, depois } = pares[p];
    try {
      const ba = await createImageBitmap(antes, { imageOrientation: 'from-image' });
      const bd = await createImageBitmap(depois, { imageOrientation: 'from-image' });
      const ra = ba.width / ba.height, rd = bd.width / bd.height;
      if (Math.abs(ra - rd) / ra > 0.02) {
        ignorados.push(depois.name + ' (foi cortada na edição)');
        ba.close(); bd.close(); continue;
      }
      const pa = pixels(ba, 320), pd = pixels(bd, 320);
      ba.close(); bd.close();
      if (pa.length !== pd.length) { ignorados.push(depois.name + ' (tamanhos diferentes)'); continue; }

      for (let i = 0; i < pa.length; i += 4) {
        const r = pa[i] / 255, g = pa[i + 1] / 255, b = pa[i + 2] / 255;
        const R = pd[i] / 255, G = pd[i + 1] / 255, B = pd[i + 2] / 255;
        // modelo geral (cor de saída como combinação da cor de entrada)
        const x = [r, g, b, 1], y = [R, G, B];
        for (let a = 0; a < 4; a++) {
          for (let c = 0; c < 4; c++) XtX[a][c] += x[a] * x[c];
          for (let c = 0; c < 3; c++) XtY[c][a] += x[a] * y[c];
        }
        // distribui a diferença nas 8 células vizinhas da tabela
        const fx = r * (N - 1), fy = g * (N - 1), fz = b * (N - 1);
        const x0 = Math.min(N - 2, fx | 0), y0 = Math.min(N - 2, fy | 0), z0 = Math.min(N - 2, fz | 0);
        const dx = fx - x0, dy = fy - y0, dz = fz - z0;
        const dR = R - r, dG = G - g, dB = B - b;
        for (let k = 0; k < 8; k++) {
          const ix = x0 + (k & 1), iy = y0 + ((k >> 1) & 1), iz = z0 + (k >> 2);
          const w = ((k & 1) ? dx : 1 - dx) * ((k & 2) ? dy : 1 - dy) * ((k & 4) ? dz : 1 - dz);
          if (w <= 0) continue;
          const cel = ix + iy * N + iz * N * N;
          somaW[cel] += w;
          somaD[cel * 3] += w * dR; somaD[cel * 3 + 1] += w * dG; somaD[cel * 3 + 2] += w * dB;
        }
      }
      usados++;
    } catch (e) {
      ignorados.push(depois.name + ' (não deu para abrir)');
    }
    if (aoProgredir) aoProgredir(p + 1, pares.length);
    await new Promise((ok) => setTimeout(ok, 0));
  }
  if (!usados) return { lut: null, usados, ignorados };

  const coef = [0, 1, 2].map((c) => resolver4(XtX, XtY[c]) || [c === 0 ? 1 : 0, c === 1 ? 1 : 0, c === 2 ? 1 : 0, 0]);

  // cores com poucos exemplos seguem o modelo geral; com muitos, seguem os exemplos
  const PRIOR = 25;
  let delta = new Float64Array(N3 * 3);
  for (let iz = 0; iz < N; iz++) for (let iy = 0; iy < N; iy++) for (let ix = 0; ix < N; ix++) {
    const cel = ix + iy * N + iz * N * N;
    const e = [ix / (N - 1), iy / (N - 1), iz / (N - 1)];
    for (let c = 0; c < 3; c++) {
      const geral = coef[c][0] * e[0] + coef[c][1] * e[1] + coef[c][2] * e[2] + coef[c][3] - e[c];
      delta[cel * 3 + c] = (somaD[cel * 3 + c] + PRIOR * geral) / (somaW[cel] + PRIOR);
    }
  }
  // suaviza para não criar saltos de cor
  for (let passo = 0; passo < 2; passo++) {
    const novo = new Float64Array(N3 * 3);
    for (let iz = 0; iz < N; iz++) for (let iy = 0; iy < N; iy++) for (let ix = 0; ix < N; ix++) {
      const cel = ix + iy * N + iz * N * N;
      let w = 2; const s = [2 * delta[cel * 3], 2 * delta[cel * 3 + 1], 2 * delta[cel * 3 + 2]];
      for (const [ax, ay, az] of [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]]) {
        const jx = ix + ax, jy = iy + ay, jz = iz + az;
        if (jx < 0 || jy < 0 || jz < 0 || jx >= N || jy >= N || jz >= N) continue;
        const v = jx + jy * N + jz * N * N;
        s[0] += delta[v * 3]; s[1] += delta[v * 3 + 1]; s[2] += delta[v * 3 + 2]; w++;
      }
      novo[cel * 3] = s[0] / w; novo[cel * 3 + 1] = s[1] / w; novo[cel * 3 + 2] = s[2] / w;
    }
    delta = novo;
  }

  const lut = new Float32Array(N3 * 3);
  for (let iz = 0; iz < N; iz++) for (let iy = 0; iy < N; iy++) for (let ix = 0; ix < N; ix++) {
    const cel = ix + iy * N + iz * N * N;
    const e = [ix / (N - 1), iy / (N - 1), iz / (N - 1)];
    for (let c = 0; c < 3; c++) lut[cel * 3 + c] = Math.min(1, Math.max(0, e[c] + delta[cel * 3 + c]));
  }
  return { lut, usados, ignorados };
}

// Aplica a LUT nos pixels (RGBA) de um ImageData, com intensidade de 0 a 1
function aplicarLUT(dados, lut, intensidade = 1) {
  const N = LUT_N, NN = N * N, esc = (N - 1) / 255, px = dados.data, s = intensidade;
  for (let i = 0; i < px.length; i += 4) {
    const r = px[i], g = px[i + 1], b = px[i + 2];
    const fx = r * esc, fy = g * esc, fz = b * esc;
    const x0 = Math.min(N - 2, fx | 0), y0 = Math.min(N - 2, fy | 0), z0 = Math.min(N - 2, fz | 0);
    const dx = fx - x0, dy = fy - y0, dz = fz - z0;
    const c000 = (x0 + y0 * N + z0 * NN) * 3, c100 = c000 + 3, c010 = c000 + N * 3, c110 = c010 + 3;
    const c001 = c000 + NN * 3, c101 = c001 + 3, c011 = c001 + N * 3, c111 = c011 + 3;
    for (let c = 0; c < 3; c++) {
      const a = lut[c000 + c] + (lut[c100 + c] - lut[c000 + c]) * dx;
      const bb = lut[c010 + c] + (lut[c110 + c] - lut[c010 + c]) * dx;
      const cc = lut[c001 + c] + (lut[c101 + c] - lut[c001 + c]) * dx;
      const d = lut[c011 + c] + (lut[c111 + c] - lut[c011 + c]) * dx;
      const e = a + (bb - a) * dy, f = cc + (d - cc) * dy;
      const v = (e + (f - e) * dz) * 255;
      px[i + c] = px[i + c] + s * (v - px[i + c]);
    }
  }
  return dados;
}

// Guarda a LUT como texto (para salvar no banco)
function codificarLUT(lut) {
  const u = new Uint16Array(lut.length);
  for (let i = 0; i < lut.length; i++) u[i] = Math.round(lut[i] * 65535);
  const bytes = new Uint8Array(u.buffer);
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
}

function decodificarLUT(texto) {
  const bin = atob(texto), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const u = new Uint16Array(bytes.buffer), lut = new Float32Array(u.length);
  for (let i = 0; i < u.length; i++) lut[i] = u[i] / 65535;
  return lut;
}

// Arquivo .cube (Photoshop, Lightroom via perfil, Premiere, DaVinci, CapCut…)
function gerarCube(lut, nome) {
  const linhas = [`TITLE "${nome.replace(/"/g, '')}"`, `LUT_3D_SIZE ${LUT_N}`, 'DOMAIN_MIN 0 0 0', 'DOMAIN_MAX 1 1 1'];
  for (let i = 0; i < lut.length; i += 3) {
    linhas.push(`${lut[i].toFixed(6)} ${lut[i + 1].toFixed(6)} ${lut[i + 2].toFixed(6)}`);
  }
  return linhas.join('\n') + '\n';
}

// Copia os dados da câmera (data, modelo, lente…) da foto original para a editada
async function copiarExif(original, novoBlob) {
  try {
    const o = new Uint8Array(await original.arrayBuffer());
    if (o[0] !== 0xFF || o[1] !== 0xD8) return novoBlob;
    let p = 2, exif = null;
    while (p + 4 < o.length && o[p] === 0xFF) {
      const marca = o[p + 1], tam = (o[p + 2] << 8) | o[p + 3];
      if (marca === 0xDA) break;
      if (marca === 0xE1 && o[p + 4] === 0x45 && o[p + 5] === 0x78 && o[p + 6] === 0x69 && o[p + 7] === 0x66) {
        exif = o.slice(p, p + 2 + tam); break;
      }
      p += 2 + tam;
    }
    if (!exif) return novoBlob;

    // a foto já sai "em pé": zera a orientação para não girar de novo
    const t = 10, le = exif[t] === 0x49;
    const r16 = (i) => le ? exif[i] | (exif[i + 1] << 8) : (exif[i] << 8) | exif[i + 1];
    const r32 = (i) => le
      ? (exif[i] | (exif[i + 1] << 8) | (exif[i + 2] << 16) | (exif[i + 3] << 24)) >>> 0
      : ((exif[i] << 24) | (exif[i + 1] << 16) | (exif[i + 2] << 8) | exif[i + 3]) >>> 0;
    const ifd = t + r32(t + 4), n = r16(ifd);
    for (let k = 0; k < n; k++) {
      const e = ifd + 2 + k * 12;
      if (r16(e) === 0x0112) { if (le) { exif[e + 8] = 1; exif[e + 9] = 0; } else { exif[e + 8] = 0; exif[e + 9] = 1; } }
    }

    const novo = new Uint8Array(await novoBlob.arrayBuffer());
    let pos = 2;
    if (novo[2] === 0xFF && novo[3] === 0xE0) pos = 4 + ((novo[4] << 8) | novo[5]);
    return new Blob([novo.slice(0, pos), exif, novo.slice(pos)], { type: 'image/jpeg' });
  } catch (e) {
    return novoBlob;
  }
}
