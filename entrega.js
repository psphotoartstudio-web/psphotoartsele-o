// ===== Entrega final (painel do fotógrafo) =====
// As fotos finais ficam num espaço próprio (bucket "finais"), com nomes aleatórios.
// O cliente só recebe os endereços depois de digitar a senha, e dentro do prazo.

const TAMANHOS_FINAL = { grande: 3600, media: 2400, original: 0 };
let estadoEntrega = { fotos: [], comFinal: 0, faltando: [] };

function formatarTamanho(b) {
  return b >= 1e9 ? (b / 1e9).toFixed(1) + ' GB' : Math.max(1, Math.round(b / 1e6)) + ' MB';
}

async function removerFinais(caminhos) {
  const todos = caminhos.flatMap((c) => [c, c.replace(/\.jpg$/, '_t.jpg')]);
  for (let i = 0; i < todos.length; i += 100) {
    const { error } = await sb.storage.from('finais').remove(todos.slice(i, i + 100));
    if (error) throw error;
  }
}

// ----- Situação da entrega -----
async function carregarEntrega() {
  const g = galeriaAtual;
  if (!g) return;
  let fotos;
  try {
    fotos = await buscarTodas(() =>
      sb.from('fotos').select('id, nome_arquivo, favorita, final_caminho, final_nome, final_tamanho')
        .eq('galeria_id', g.id).eq('descartada', false).order('ordem', { ascending: true }).order('id'));
  } catch (e) { $('entResumo').textContent = 'Não foi possível carregar a entrega.'; return; }

  const comFinal = fotos.filter((f) => f.final_caminho);
  const faltando = fotos.filter((f) => f.favorita && !f.final_caminho);
  const bytes = comFinal.reduce((s, f) => s + (f.final_tamanho || 0), 0);
  estadoEntrega = { fotos, comFinal: comFinal.length, faltando };

  const entregue = !!g.entrega_em;
  const vencida = entregue && g.download_ate && new Date() > new Date(g.download_ate);
  let resumo = `${comFinal.length} fotos finais enviadas (${formatarTamanho(bytes)})`;
  if (entregue) {
    resumo += vencida
      ? ` · Entregue em ${dataBR(g.entrega_em)}. O prazo de download terminou em ${dataBR(g.download_ate)}.`
      : ` · Entregue em ${dataBR(g.entrega_em)}. O cliente pode baixar até ${dataBR(g.download_ate)}.`;
  }
  $('entResumo').textContent = resumo;

  $('entFaltando').textContent = faltando.length
    ? `Escolhidas pelo cliente e ainda sem arquivo final (${faltando.length}): ` +
      faltando.slice(0, 12).map((f) => f.nome_arquivo).join(', ') + (faltando.length > 12 ? '…' : '')
    : '';

  $('btnLiberar').classList.toggle('oculto', entregue);
  $('btnMsgEntrega').classList.toggle('oculto', !entregue);
  $('btnProrrogar').classList.toggle('oculto', !entregue);
  $('btnApagarFinais').classList.toggle('oculto', !comFinal.length);
  if (typeof desenharInstagram === 'function') desenharInstagram();
}

// ----- Enviar fotos finais -----
function acharFoto(arquivo, fotos) {
  const b = nomeBase(arquivo.name);
  let melhor = null;
  for (const f of fotos) {
    const base = nomeBase(f.nome_arquivo || '');
    if (!base) continue;
    const prox = b.charAt(base.length);
    if (b === base || (b.startsWith(base) && /[^a-z0-9]/.test(prox))) {
      if (!melhor || base.length > melhor.base.length) melhor = { f, base };
    }
  }
  return melhor && melhor.f;
}

async function prepararFinal(arquivo, tamanho) {
  const bmp = await createImageBitmap(arquivo, { imageOrientation: 'from-image' });
  const ehJpeg = arquivo.type === 'image/jpeg';
  let blob;
  if (tamanho === 'original' && ehJpeg) {
    blob = arquivo;
  } else {
    const maior = Math.max(bmp.width, bmp.height);
    const lado = TAMANHOS_FINAL[tamanho] || maior;
    const fator = Math.min(1, lado / maior);
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * fator); c.height = Math.round(bmp.height * fator);
    const ctx = c.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bmp, 0, 0, c.width, c.height);
    blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.92));
    c.width = c.height = 0;
    if (ehJpeg) blob = await copiarExif(arquivo, blob);
  }
  const mini = await reduzir(bmp, 500, false, 0.78, null);
  bmp.close();
  return { blob, mini };
}

const areaFinais = $('areaFinais');
areaFinais.addEventListener('click', () => $('arquivosFinais').click());
areaFinais.addEventListener('dragover', (e) => { e.preventDefault(); areaFinais.classList.add('arrastando'); });
areaFinais.addEventListener('dragleave', () => areaFinais.classList.remove('arrastando'));
areaFinais.addEventListener('drop', (e) => {
  e.preventDefault(); areaFinais.classList.remove('arrastando');
  enviarFinais([...e.dataTransfer.files]);
});
$('arquivosFinais').addEventListener('change', (e) => { enviarFinais([...e.target.files]); e.target.value = ''; });

let enviandoFinais = false;

// Envia uma foto final (e a miniatura) para o espaço "finais" e registra no banco
async function subirFinal(gid, foto, nomeArquivo, blob, mini) {
  const id = crypto.randomUUID();
  const caminho = `${gid}/${id}.jpg`;
  const op = { contentType: 'image/jpeg', cacheControl: '3600', upsert: false };
  let r = await sb.storage.from('finais').upload(caminho, blob, op);
  if (r.error) throw r.error;
  r = await sb.storage.from('finais').upload(`${gid}/${id}_t.jpg`, mini, op);
  if (r.error) throw r.error;
  const { error } = await sb.from('fotos')
    .update({ final_caminho: caminho, final_nome: nomeArquivo, final_tamanho: blob.size })
    .eq('id', foto.id);
  if (error) throw error;
  if (foto.final_caminho) { try { await removerFinais([foto.final_caminho]); } catch (e) { console.warn(e); } }
}
async function enviarFinais(arquivos) {
  if (enviandoFinais) { avisar('Espere o envio atual terminar.'); return; }
  arquivos = arquivos.filter((f) => /^image\/(jpeg|png|webp)$/.test(f.type));
  if (!arquivos.length) { avisar('Escolha fotos em JPG, PNG ou WEBP.'); return; }

  const gid = galeriaAtual.id;
  const fotos = estadoEntrega.fotos;
  const tamanho = $('tamanhoFinal').value;

  const usadas = new Set(), tarefas = [], semPar = [];
  for (const a of arquivos.sort((x, y) => x.name.localeCompare(y.name, 'pt-BR', { numeric: true }))) {
    const f = acharFoto(a, fotos);
    if (!f) { semPar.push(a.name); continue; }
    if (usadas.has(f.id)) { semPar.push(a.name + ' (repetida)'); continue; }
    usadas.add(f.id);
    tarefas.push({ arquivo: a, foto: f });
  }
  if (!tarefas.length) {
    $('statusFinais').textContent = 'Nenhuma dessas fotos tem o mesmo nome de uma foto da galeria. Confira os nomes dos arquivos.';
    return;
  }

  enviandoFinais = true;
  let feitos = 0; const falhas = [];
  const status = () => {
    $('statusFinais').textContent = `Enviando ${feitos} de ${tarefas.length}… Não feche esta página.` +
      (falhas.length ? ` (${falhas.length} com erro)` : '');
    $('barraFinais').style.width = (100 * feitos / tarefas.length) + '%';
  };
  status();

  let proxima = 0;
  async function trabalhador() {
    while (proxima < tarefas.length) {
      const { arquivo, foto } = tarefas[proxima++];
      try {
        const { blob, mini } = await prepararFinal(arquivo, tamanho);
        await subirFinal(gid, foto, arquivo.name, blob, mini);
      } catch (e) {
        console.error(arquivo.name, e);
        falhas.push(arquivo.name);
      }
      feitos++; status();
    }
  }
  await Promise.all([trabalhador(), trabalhador(), trabalhador()]);
  enviandoFinais = false;

  $('statusFinais').textContent = `Pronto! ${tarefas.length - falhas.length} fotos finais enviadas.` +
    (semPar.length ? ` Sem foto correspondente na galeria: ${semPar.slice(0, 5).join(', ')}${semPar.length > 5 ? '…' : ''}.` : '') +
    (falhas.length ? ` Falharam: ${falhas.slice(0, 8).join(', ')}${falhas.length > 8 ? '…' : ''}. Envie de novo só essas.` : '');
  carregarEntrega();
}

// ----- Liberar, avisar, prorrogar, apagar -----
$('btnLiberar').addEventListener('click', async () => {
  if (!estadoEntrega.comFinal) { avisar('Envie as fotos finais primeiro.'); return; }
  const falta = estadoEntrega.faltando.length;
  let msg = `Liberar ${estadoEntrega.comFinal} fotos para o cliente baixar por 3 meses?`;
  if (falta) msg = `Ainda faltam ${falta} fotos escolhidas pelo cliente sem arquivo final. Liberar mesmo assim? Dá para enviar o resto depois.`;
  if (!confirm(msg)) return;
  const ate = new Date(); ate.setMonth(ate.getMonth() + 3);
  const { data, error } = await sb.from('galerias')
    .update({ entrega_em: new Date().toISOString(), download_ate: ate.toISOString() })
    .eq('id', galeriaAtual.id).select().single();
  if (error) { avisar('Não foi possível liberar a entrega.'); return; }
  avisar('Entrega liberada! Copie a mensagem para o cliente.');
  abrirGaleria(data);
});

$('btnMsgEntrega').addEventListener('click', () => {
  const g = galeriaAtual;
  const s = senhaRecente[g.id];
  const msg = `Olá${g.cliente ? ', ' + g.cliente.split(' ')[0] : ''}! Suas fotos finais de "${g.nome}" estão prontas 📸\n\n` +
    `Acesse: ${linkCliente(g)}\n` + (s ? `Senha: ${s}\n` : `Senha: (a mesma da seleção)\n`) +
    `\nVocê pode baixar todas de uma vez ou uma por uma, até ${dataBR(g.download_ate)}.\n\nPS Photoart`;
  copiar(msg, 'Mensagem copiada! É só colar no WhatsApp.');
});

$('btnProrrogar').addEventListener('click', async () => {
  const base = Math.max(Date.now(), new Date(galeriaAtual.download_ate || 0).getTime());
  const novo = new Date(base + 30 * 86400000);
  const { data, error } = await sb.from('galerias').update({ download_ate: novo.toISOString() })
    .eq('id', galeriaAtual.id).select().single();
  if (error) { avisar('Não foi possível prorrogar.'); return; }
  avisar(`Prazo prorrogado até ${dataBR(novo)}.`);
  abrirGaleria(data);
});

$('btnApagarFinais').addEventListener('click', async () => {
  if (!confirm('Apagar todos os arquivos finais desta galeria? O cliente não conseguirá mais baixar.')) return;
  try {
    const fotos = await buscarTodas(() =>
      sb.from('fotos').select('id, final_caminho').eq('galeria_id', galeriaAtual.id)
        .not('final_caminho', 'is', null).order('id'));
    await removerFinais(fotos.map((f) => f.final_caminho));
    let r = await sb.from('fotos').update({ final_caminho: null, final_nome: null, final_tamanho: null })
      .eq('galeria_id', galeriaAtual.id);
    if (r.error) throw r.error;
    r = await sb.from('galerias').update({ entrega_em: null, download_ate: null })
      .eq('id', galeriaAtual.id).select().single();
    if (r.error) throw r.error;
    avisar('Arquivos finais apagados.');
    abrirGaleria(r.data);
  } catch (e) { avisar('Não foi possível apagar: ' + (e.message || e)); }
});

// ----- Limpeza automática: apaga os arquivos finais depois do prazo -----
async function limparVencidas() {
  try {
    const { data: gs } = await sb.from('galerias').select('id, nome').lt('download_ate', new Date().toISOString());
    if (!gs || !gs.length) return;
    let limpas = 0;
    for (const g of gs) {
      const fotos = await buscarTodas(() =>
        sb.from('fotos').select('id, final_caminho').eq('galeria_id', g.id)
          .not('final_caminho', 'is', null).order('id'));
      if (!fotos.length) continue;
      await removerFinais(fotos.map((f) => f.final_caminho));
      const { error } = await sb.from('fotos').update({ final_caminho: null, final_nome: null, final_tamanho: null })
        .eq('galeria_id', g.id);
      if (error) throw error;
      limpas++;
    }
    if (limpas) avisar(`${limpas} galeria(s) com prazo de download vencido tiveram os arquivos finais apagados para liberar espaço.`);
  } catch (e) { console.warn('Limpeza das entregas vencidas:', e); }
}
