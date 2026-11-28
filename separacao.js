// ===== Separação automática: tremidas, olhos fechados e repetidas =====
// Tudo roda no navegador do fotógrafo, durante o envio.

const SEPARACAO = {
  limiteTremida: 0.35,   // nitidez abaixo de 35% da mediana da galeria = tremida/desfocada
  limiteRepetida: 6,     // diferença máxima (de 64) para considerar duas fotos quase iguais
  limiteOlho: 0.6,       // quanto o olho precisa estar fechado (0 a 1)
  rostoMinimo: 0.06,     // só conta rostos com pelo menos 6% da largura da foto
};

let detectorRostos = null;
let detectorFalhou = false;

async function carregarDetector() {
  if (detectorRostos || detectorFalhou) return detectorRostos;
  try {
    const v = '0.10.14';
    const { FaceLandmarker, FilesetResolver } =
      await import(`https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${v}/vision_bundle.mjs`);
    const arquivos = await FilesetResolver.forVisionTasks(
      `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${v}/wasm`);
    detectorRostos = await FaceLandmarker.createFromOptions(arquivos, {
      baseOptions: {
        modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
      },
      runningMode: 'IMAGE',
      numFaces: 12,
      outputFaceBlendshapes: true,
    });
  } catch (e) {
    console.warn('Detector de olhos indisponível:', e);
    detectorFalhou = true;
  }
  return detectorRostos;
}

function desenhar(bitmap, ladoMaior) {
  const f = Math.min(1, ladoMaior / Math.max(bitmap.width, bitmap.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bitmap.width * f));
  c.height = Math.max(1, Math.round(bitmap.height * f));
  c.getContext('2d').drawImage(bitmap, 0, 0, c.width, c.height);
  return c;
}

function cinza(canvas) {
  const { width: w, height: h } = canvas;
  const px = canvas.getContext('2d').getImageData(0, 0, w, h).data;
  const g = new Float32Array(w * h);
  for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = 0.299 * px[j] + 0.587 * px[j + 1] + 0.114 * px[j + 2];
  return { g, w, h };
}

// Nitidez = variância do Laplaciano na região mais nítida (grade 4x4).
// Usar a região mais nítida evita descartar retratos com fundo desfocado.
function medirNitidez(bitmap) {
  const { g, w, h } = cinza(desenhar(bitmap, 512));
  const N = 4, soma = new Float64Array(N * N), soma2 = new Float64Array(N * N), cont = new Float64Array(N * N);
  for (let y = 1; y < h - 1; y++) {
    const ty = Math.min(N - 1, Math.floor(y * N / h));
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const l = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w];
      const t = ty * N + Math.min(N - 1, Math.floor(x * N / w));
      soma[t] += l; soma2[t] += l * l; cont[t]++;
    }
  }
  let max = 0;
  for (let t = 0; t < N * N; t++) {
    if (!cont[t]) continue;
    const m = soma[t] / cont[t];
    max = Math.max(max, soma2[t] / cont[t] - m * m);
  }
  return Math.round(max * 10) / 10;
}

// "Impressão digital" da foto (dHash de 64 bits, em hexadecimal)
function impressaoDigital(bitmap) {
  const c = document.createElement('canvas');
  c.width = 9; c.height = 8;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, 9, 8);
  const { g } = cinza(c);
  let bits = 0n;
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    bits = (bits << 1n) | (g[y * 9 + x] > g[y * 9 + x + 1] ? 1n : 0n);
  }
  return bits.toString(16).padStart(16, '0');
}

function diferenca(a, b) {
  let x = BigInt('0x' + a) ^ BigInt('0x' + b), n = 0;
  while (x) { n += Number(x & 1n); x >>= 1n; }
  return n;
}

// true = alguém de olho fechado; false = olhos abertos; null = sem rosto ou sem detector
function olhosFechados(bitmap) {
  if (!detectorRostos) return null;
  try {
    const r = detectorRostos.detect(desenhar(bitmap, 1024));
    if (!r.faceLandmarks || !r.faceLandmarks.length) return null;
    let algumRosto = false;
    for (let i = 0; i < r.faceLandmarks.length; i++) {
      const xs = r.faceLandmarks[i].map((p) => p.x);
      if (Math.max(...xs) - Math.min(...xs) < SEPARACAO.rostoMinimo) continue;
      algumRosto = true;
      const cats = (r.faceBlendshapes[i] || {}).categories || [];
      const nota = (nome) => (cats.find((c) => c.categoryName === nome) || {}).score || 0;
      if (nota('eyeBlinkLeft') > SEPARACAO.limiteOlho && nota('eyeBlinkRight') > SEPARACAO.limiteOlho) return true;
    }
    return algumRosto ? false : null;
  } catch (e) {
    return null;
  }
}

function analisarFoto(bitmap) {
  return {
    nitidez: medirNitidez(bitmap),
    dhash: impressaoDigital(bitmap),
    olhos_fechados: olhosFechados(bitmap),
  };
}

// Decide, para a galeria inteira, o que fica e o que vai para o descarte.
// Fotos que o fotógrafo recuperou à mão (manual = true) nunca são mexidas.
function decidirDescartes(fotos) {
  const lista = [...fotos].sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0));
  const motivo = new Map();

  const nits = lista.map((f) => f.nitidez).filter((n) => n != null).sort((a, b) => a - b);
  const mediana = nits.length ? nits[Math.floor(nits.length / 2)] : 0;
  const tremida = (f) => nits.length >= 8 && f.nitidez != null && f.nitidez < mediana * SEPARACAO.limiteTremida;

  for (const f of lista) {
    if (f.olhos_fechados) motivo.set(f.id, 'olhos fechados');
    else if (tremida(f)) motivo.set(f.id, 'tremida');
  }

  // Sequências de fotos quase iguais (comparando com as 3 anteriores, como numa rajada):
  // fica a melhor, as outras viram "repetida"
  const pai = lista.map((_, i) => i);
  const raiz = (i) => (pai[i] === i ? i : (pai[i] = raiz(pai[i])));
  for (let i = 0; i < lista.length; i++) {
    for (let j = Math.max(0, i - 3); j < i; j++) {
      const a = lista[i].dhash, b = lista[j].dhash;
      if (a && b && diferenca(a, b) <= SEPARACAO.limiteRepetida) pai[raiz(i)] = raiz(j);
    }
  }
  const grupos = new Map();
  lista.forEach((f, i) => {
    const r = raiz(i);
    if (!grupos.has(r)) grupos.set(r, []);
    grupos.get(r).push(f);
  });
  for (const grupo of grupos.values()) {
    if (grupo.length < 2) continue;
    const melhor = [...grupo].sort((a, b) =>
      (motivo.has(a.id) - motivo.has(b.id)) || ((b.nitidez || 0) - (a.nitidez || 0)))[0];
    for (const f of grupo) if (f !== melhor && !motivo.has(f.id)) motivo.set(f.id, 'repetida');
  }

  // Só devolve o que precisa mudar no banco
  const mudancas = [];
  for (const f of lista) {
    if (f.manual) continue;
    const m = motivo.get(f.id) || null;
    if (!!m !== !!f.descartada || (m && m !== f.motivo)) mudancas.push({ id: f.id, descartada: !!m, motivo: m });
  }
  return mudancas;
}
