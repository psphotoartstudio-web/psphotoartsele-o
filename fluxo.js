// ===== Editar com o seu estilo e enviar como foto final, tudo de uma vez =====
let editandoEnvio = false;

async function lutPorId(id) {
  const { data, error } = await sb.from('presets').select('lut').eq('id', id).single();
  if (error) throw error;
  return decodificarLUT(data.lut);
}

$('fIntensidade').addEventListener('input', () => { $('fIntValor').textContent = $('fIntensidade').value + '%'; });

$('btnEditarEnviar').addEventListener('click', async () => {
  if (!window.showDirectoryPicker) { avisar('Use o Google Chrome ou o Edge no computador para esta parte.'); return; }
  if (!$('estiloFinal').value) { avisar('Escolha um estilo de edição. Se ainda não tem, crie em “Estilos de edição”.'); return; }
  const guardar = $('fSalvarCopia').checked;
  let pasta;
  try { pasta = await window.showDirectoryPicker({ mode: guardar ? 'readwrite' : 'read' }); }
  catch (e) { return; } // cancelou
  const arquivos = [];
  for await (const [nome, item] of pasta.entries()) {
    if (item.kind === 'file' && /\.jpe?g$/i.test(nome)) arquivos.push(await item.getFile());
  }
  const saida = guardar ? await pasta.getDirectoryHandle('Editadas', { create: true }) : null;
  await editarEEnviar(arquivos, saida);
});

// Edita uma foto e devolve o arquivo final e a miniatura limpa
async function editarUma(arquivo, lut, intensidade, tamanho, saida) {
  const bmp = await createImageBitmap(arquivo, { imageOrientation: 'from-image' });
  const maior = Math.max(bmp.width, bmp.height);
  const lado = TAMANHOS_FINAL[tamanho] || maior;
  const paraBlob = (c, q) => new Promise((ok) => c.toBlob(ok, 'image/jpeg', q));
  const editada = (w, h) => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bmp, 0, 0, w, h);
    ctx.putImageData(aplicarLUT(ctx.getImageData(0, 0, w, h), lut, intensidade), 0, 0);
    return c;
  };

  let final;
  if (saida || lado >= maior) {
    // edita no tamanho cheio (para guardar a cópia em alta e/ou entregar no original)
    const cheio = editada(bmp.width, bmp.height);
    if (saida) {
      const copia = await copiarExif(arquivo, await paraBlob(cheio, 0.95));
      const h = await saida.getFileHandle(arquivo.name, { create: true });
      const w = await h.createWritable();
      await w.write(copia); await w.close();
    }
    if (lado >= maior) final = cheio;
    else {
      const f = lado / maior;
      final = document.createElement('canvas');
      final.width = Math.round(bmp.width * f); final.height = Math.round(bmp.height * f);
      const ctx = final.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(cheio, 0, 0, final.width, final.height);
      cheio.width = cheio.height = 0;
    }
  } else {
    // mais rápido: reduz primeiro e edita no tamanho final
    const f = lado / maior;
    final = editada(Math.round(bmp.width * f), Math.round(bmp.height * f));
  }
  bmp.close();
  const blob = await copiarExif(arquivo, await paraBlob(final, 0.92));
  const mini = await reduzir(final, 500, false, 0.78, null);
  final.width = final.height = 0;
  return { blob, mini };
}

async function editarEEnviar(arquivos, saida) {
  if (editandoEnvio || enviandoFinais) { avisar('Espere o envio atual terminar.'); return; }
  const gid = galeriaAtual.id;
  const soEscolhidas = $('fSoEscolhidas').checked;
  const candidatas = soEscolhidas ? estadoEntrega.fotos.filter((f) => f.favorita) : estadoEntrega.fotos;
  if (!candidatas.length) { $('statusFinais').textContent = 'O cliente ainda não escolheu nenhuma foto.'; return; }

  const usadas = new Set(), tarefas = [];
  arquivos.sort((x, y) => x.name.localeCompare(y.name, 'pt-BR', { numeric: true }));
  for (const a of arquivos) {
    const f = acharFoto(a, candidatas);
    if (!f || usadas.has(f.id)) continue;
    usadas.add(f.id);
    tarefas.push({ arquivo: a, foto: f });
  }
  const faltam = candidatas.filter((f) => !usadas.has(f.id));
  if (!tarefas.length) {
    $('statusFinais').textContent = 'Não achei nesta pasta nenhuma das fotos da galeria. Escolha a pasta com os originais (os nomes precisam ser iguais).';
    return;
  }

  let lut;
  try { lut = await lutPorId($('estiloFinal').value); }
  catch (e) { $('statusFinais').textContent = 'Não foi possível carregar o estilo de edição.'; return; }
  const intensidade = $('fIntensidade').value / 100;
  const tamanho = $('tamanhoFinal').value;

  editandoEnvio = true;
  let feitos = 0; const falhas = [];
  const status = () => {
    $('statusFinais').textContent = `Editando e enviando ${feitos} de ${tarefas.length}… Não feche esta página.` +
      (falhas.length ? ` (${falhas.length} com erro)` : '');
    $('barraFinais').style.width = (100 * feitos / tarefas.length) + '%';
  };
  status();

  let proxima = 0;
  async function trabalhador() {
    while (proxima < tarefas.length) {
      const { arquivo, foto } = tarefas[proxima++];
      try {
        const { blob, mini } = await editarUma(arquivo, lut, intensidade, tamanho, saida);
        await subirFinal(gid, foto, arquivo.name, blob, mini);
      } catch (e) {
        console.error(arquivo.name, e);
        falhas.push(arquivo.name);
      }
      feitos++; status();
    }
  }
  await Promise.all([trabalhador(), trabalhador()]);
  editandoEnvio = false;

  $('statusFinais').textContent = `Pronto! ${tarefas.length - falhas.length} fotos editadas e enviadas como finais.` +
    (saida ? ' Uma cópia em alta ficou na pasta “Editadas”.' : '') +
    (faltam.length ? ` Não achei na pasta: ${faltam.slice(0, 6).map((f) => f.nome_arquivo).join(', ')}${faltam.length > 6 ? '…' : ''}.` : '') +
    (falhas.length ? ` Falharam: ${falhas.slice(0, 8).join(', ')}${falhas.length > 8 ? '…' : ''}. Rode de novo para refazer.` : '') +
    ' Confira as fotos e clique em “Liberar entrega ao cliente”.';
  carregarEntrega();
}
