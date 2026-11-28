// ===== Editor de estilo =====
let presets = [];
const cacheLUT = new Map();

function avisar(texto) {
  const el = $('aviso');
  el.textContent = texto;
  el.classList.remove('oculto');
  clearTimeout(avisar.t);
  avisar.t = setTimeout(() => el.classList.add('oculto'), 4000);
}

async function iniciar() {
  const { data } = await sb.auth.getSession();
  if (!data.session) { location.href = 'admin.html'; return; }
  if (!window.showDirectoryPicker) $('avisoNavegador').classList.remove('oculto');
  carregarPresets();
}

async function lutDe(id) {
  if (cacheLUT.has(id)) return cacheLUT.get(id);
  const { data, error } = await sb.from('presets').select('lut').eq('id', id).single();
  if (error) throw error;
  const lut = decodificarLUT(data.lut);
  cacheLUT.set(id, lut);
  return lut;
}

// ===== 1. Aprender =====
function mostrarPares() {
  const antes = [...$('pAntes').files], depois = [...$('pDepois').files];
  if (!antes.length || !depois.length) { $('pPares').textContent = ''; return; }
  const { pares, semPar } = parearArquivos(antes, depois);
  $('pPares').textContent = `${pares.length} pares encontrados.` +
    (semPar.length ? ` Sem original correspondente: ${semPar.slice(0, 5).join(', ')}${semPar.length > 5 ? '…' : ''}` : '') +
    (pares.length && pares.length < 10 ? ' Dica: com 20 ou mais pares o resultado fica mais fiel.' : '');
}
$('pAntes').addEventListener('change', mostrarPares);
$('pDepois').addEventListener('change', mostrarPares);

$('btnAprender').addEventListener('click', async () => {
  const nome = $('pNome').value.trim();
  if (!nome) { avisar('Dê um nome ao estilo.'); return; }
  const { pares } = parearArquivos([...$('pAntes').files], [...$('pDepois').files]);
  if (!pares.length) { avisar('Nenhum par encontrado. Confira se os nomes dos arquivos batem.'); return; }

  $('btnAprender').disabled = true;
  const r = await aprenderEstilo(pares, (feitos, total) => {
    $('pStatus').textContent = `Estudando as fotos: ${feitos} de ${total}…`;
    $('pBarra').style.width = (100 * feitos / total) + '%';
  });
  $('btnAprender').disabled = false;

  if (!r.lut) { $('pStatus').textContent = 'Não deu para aprender: ' + r.ignorados.join('; '); return; }
  const { data, error } = await sb.from('presets')
    .insert({ nome, tamanho: LUT_N, lut: codificarLUT(r.lut), pares: r.usados })
    .select('id, nome, pares, criado_em').single();
  if (error) { $('pStatus').textContent = 'Aprendeu, mas não deu para salvar: ' + error.message; return; }
  cacheLUT.set(data.id, r.lut);

  $('pStatus').textContent = `Estilo "${nome}" salvo, aprendido com ${r.usados} pares.` +
    (r.ignorados.length ? ` Ignorados: ${r.ignorados.slice(0, 5).join('; ')}${r.ignorados.length > 5 ? '…' : ''}` : '');
  $('pNome').value = ''; $('pAntes').value = ''; $('pDepois').value = ''; $('pPares').textContent = '';
  await carregarPresets();
  abrirComparacao(data);
});

// ===== 2. Lista =====
async function carregarPresets() {
  const caixa = $('listaPresets');
  const { data, error } = await sb.from('presets').select('id, nome, pares, criado_em').order('nome');
  if (error) { caixa.innerHTML = '<p class="erro">Não foi possível carregar os estilos.</p>'; return; }
  presets = data;

  $('eEstilo').innerHTML = data.length
    ? data.map((p) => `<option value="${p.id}">${esc(p.nome)}</option>`).join('')
    : '<option value="">Nenhum estilo ainda</option>';

  if (!data.length) { caixa.innerHTML = '<p class="detalhe">Nenhum estilo ainda. Ensine o primeiro acima.</p>'; return; }
  caixa.innerHTML = '';
  for (const p of data) {
    const div = document.createElement('div');
    div.className = 'cartao linha-galeria';
    div.innerHTML = `
      <div style="flex:1;min-width:180px">
        <div class="titulo">${esc(p.nome)}</div>
        <div class="detalhe">Aprendido com ${p.pares} pares · ${dataBR(p.criado_em)}</div>
      </div>
      <button data-a="ver">Testar numa foto</button>
      <button data-a="cube">Baixar .cube</button>
      <button data-a="apagar" class="perigo">Apagar</button>`;
    div.querySelector('[data-a=ver]').addEventListener('click', () => abrirComparacao(p));
    div.querySelector('[data-a=cube]').addEventListener('click', async () => {
      const lut = await lutDe(p.id);
      const blob = new Blob([gerarCube(lut, 'PS Photoart ' + p.nome)], { type: 'text/plain' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `PS Photoart - ${p.nome.replace(/[\\/:*?"<>|]+/g, '_')}.cube`;
      a.click(); URL.revokeObjectURL(a.href);
    });
    div.querySelector('[data-a=apagar]').addEventListener('click', async () => {
      if (!confirm(`Apagar o estilo "${p.nome}"?`)) return;
      const { error } = await sb.from('presets').delete().eq('id', p.id);
      if (error) { avisar('Não foi possível apagar.'); return; }
      cacheLUT.delete(p.id);
      $('comparacao').classList.add('oculto');
      carregarPresets();
    });
    caixa.appendChild(div);
  }
}

// ===== Comparação antes/depois =====
let presetComparado = null;
function abrirComparacao(p) {
  presetComparado = p;
  $('cTitulo').textContent = `Testar o estilo "${p.nome}"`;
  $('comparacao').classList.remove('oculto');
  $('comparacao').scrollIntoView({ behavior: 'smooth', block: 'center' });
  if ($('cFoto').files[0]) mostrarComparacao();
}
$('cFoto').addEventListener('change', mostrarComparacao);
$('cDivisor').addEventListener('input', () => {
  $('cAntesCaixa').style.width = $('cDivisor').value + '%';
  ajustarComparacao();
});
function ajustarComparacao() { $('cAntes').style.width = $('cPalco').clientWidth + 'px'; }
window.addEventListener('resize', ajustarComparacao);

async function mostrarComparacao() {
  const f = $('cFoto').files[0];
  if (!f || !presetComparado) return;
  const lut = await lutDe(presetComparado.id);
  const bmp = await createImageBitmap(f, { imageOrientation: 'from-image' });
  const fator = Math.min(1, 1400 / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * fator), h = Math.round(bmp.height * fator);
  for (const id of ['cAntes', 'cDepois']) {
    const c = $(id); c.width = w; c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(bmp, 0, 0, w, h);
    if (id === 'cDepois') ctx.putImageData(aplicarLUT(ctx.getImageData(0, 0, w, h), lut), 0, 0);
  }
  bmp.close();
  $('cPalco').classList.remove('oculto');
  $('cPalco').style.aspectRatio = `${w} / ${h}`;
  $('cAntesCaixa').style.width = $('cDivisor').value + '%';
  ajustarComparacao();
}

// ===== 3. Editar em lote =====
$('eIntensidade').addEventListener('input', () => { $('eIntValor').textContent = $('eIntensidade').value + '%'; });

$('btnPasta').addEventListener('click', async () => {
  const id = $('eEstilo').value;
  if (!id) { avisar('Crie um estilo primeiro.'); return; }
  if (!window.showDirectoryPicker) { avisar('Use o Google Chrome ou o Edge no computador para esta parte.'); return; }

  let pasta;
  try { pasta = await window.showDirectoryPicker({ mode: 'readwrite' }); }
  catch (e) { return; } // cancelou

  const filtro = new Set($('eLista').value.split(/[\s,;]+/).map((n) => n.trim().toLowerCase()).filter(Boolean));
  const filtroBase = new Set([...filtro].map(nomeBase));
  const arquivos = [];
  for await (const [nome, item] of pasta.entries()) {
    if (item.kind !== 'file' || !/\.jpe?g$/i.test(nome)) continue;
    if (filtro.size && !filtro.has(nome.toLowerCase()) && !filtroBase.has(nomeBase(nome))) continue;
    arquivos.push(item);
  }
  arquivos.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true }));
  if (!arquivos.length) {
    avisar(filtro.size ? 'Nenhuma foto da lista foi encontrada nesta pasta.' : 'Nenhuma foto JPG nesta pasta.');
    return;
  }

  const preset = presets.find((p) => p.id === id);
  const lut = await lutDe(id);
  const intensidade = $('eIntensidade').value / 100;
  const saida = await pasta.getDirectoryHandle('Editadas', { create: true });

  $('btnPasta').disabled = true;
  const falhas = [];
  for (let i = 0; i < arquivos.length; i++) {
    $('eStatus').textContent = `Editando ${i + 1} de ${arquivos.length} com o estilo "${preset.nome}"… Não feche esta página.`;
    $('eBarra').style.width = (100 * i / arquivos.length) + '%';
    try {
      const arq = await arquivos[i].getFile();
      const bmp = await createImageBitmap(arq, { imageOrientation: 'from-image' });
      const c = document.createElement('canvas');
      c.width = bmp.width; c.height = bmp.height;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(bmp, 0, 0);
      bmp.close();
      ctx.putImageData(aplicarLUT(ctx.getImageData(0, 0, c.width, c.height), lut, intensidade), 0, 0);
      let blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.95));
      c.width = c.height = 0;
      blob = await copiarExif(arq, blob);
      const destino = await saida.getFileHandle(arq.name, { create: true });
      const w = await destino.createWritable();
      await w.write(blob); await w.close();
    } catch (e) {
      console.error(arquivos[i].name, e);
      falhas.push(arquivos[i].name);
    }
  }
  $('eBarra').style.width = '100%';
  $('btnPasta').disabled = false;
  $('eStatus').textContent = `Pronto! ${arquivos.length - falhas.length} fotos editadas na pasta "Editadas".` +
    (falhas.length ? ` Falharam: ${falhas.slice(0, 10).join(', ')}${falhas.length > 10 ? '…' : ''}` : '');
});

iniciar();
