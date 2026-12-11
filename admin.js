// ===== Painel do fotógrafo =====
let galeriaAtual = null;
let senhaRecente = {}; // senha mostrada logo após criar (o banco guarda só a versão protegida)

function avisar(texto) {
  const el = $('aviso');
  el.textContent = texto;
  el.classList.remove('oculto');
  clearTimeout(avisar.t);
  avisar.t = setTimeout(() => el.classList.add('oculto'), 3500);
}

async function copiar(texto, msg) {
  try { await navigator.clipboard.writeText(texto); avisar(msg || 'Copiado!'); }
  catch (e) { avisar('Não deu para copiar automaticamente. Selecione e copie.'); }
}

function senhaSugerida() {
  const letras = 'abcdefghjkmnpqrstuvwxyz23456789';
  let s = '';
  for (let i = 0; i < 6; i++) s += letras[Math.floor(Math.random() * letras.length)];
  return s;
}

function linkCliente(g) {
  const base = location.origin + location.pathname.replace(/[^/]*$/, '');
  return base + '?g=' + g.codigo;
}

// Busca todas as linhas, de 1000 em 1000
async function buscarTodas(consulta) {
  let tudo = [], de = 0;
  for (;;) {
    const { data, error } = await consulta().range(de, de + 999);
    if (error) throw error;
    tudo = tudo.concat(data);
    if (data.length < 1000) return tudo;
    de += 1000;
  }
}

// ===== Login =====
async function iniciar() {
  const { data } = await sb.auth.getSession();
  if (data.session) mostrarPainel(); else $('telaLogin').classList.remove('oculto');
}

$('formLogin').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('erroLogin').textContent = '';
  const { error } = await sb.auth.signInWithPassword({
    email: $('email').value.trim(), password: $('senhaLogin').value,
  });
  if (error) { $('erroLogin').textContent = 'E-mail ou senha incorretos.'; return; }
  $('telaLogin').classList.add('oculto');
  mostrarPainel();
});

$('btnSair').addEventListener('click', async () => {
  await sb.auth.signOut();
  location.reload();
});

function mostrarPainel() {
  $('telaPainel').classList.remove('oculto');
  $('nSenha').value = senhaSugerida();
  mostrarLista();
  carregarEstilosEnvio();
  limparVencidas();
  carregarAviso();
  verificarNovas();
  setInterval(verificarNovas, 60000);
}

async function carregarEstilosEnvio() {
  const { data } = await sb.from('presets').select('id, nome').order('nome');
  if (!data) return;
  const opcoes = data.map((p) => `<option value="${p.id}">${esc(p.nome)}</option>`).join('');
  $('estiloEnvio').innerHTML = '<option value="">Sem edição (fotos já editadas)</option>' + opcoes;
  $('estiloFinal').innerHTML = '<option value="">Escolha um estilo</option>' + opcoes;
}

async function lutEnvio() {
  const id = $('estiloEnvio').value;
  if (!id) return null;
  const { data, error } = await sb.from('presets').select('lut').eq('id', id).single();
  if (error) throw error;
  return decodificarLUT(data.lut);
}

// ===== Lista =====
function mostrarLista() {
  galeriaAtual = null;
  $('vistaGaleria').classList.add('oculto');
  $('vistaLista').classList.remove('oculto');
  $('btnVoltar').classList.add('oculto');
  carregarLista();
}
$('btnVoltar').addEventListener('click', mostrarLista);

function situacao(g) {
  if (g.entrega_em) {
    if (g.download_ate && new Date() > new Date(g.download_ate)) return '<span class="selo encerrada">Download encerrado</span>';
    return `<span class="selo finalizada">Entregue · download até ${dataBR(g.download_ate)}</span>`;
  }
  if (g.finalizada_em) return '<span class="selo finalizada">Seleção finalizada</span>';
  if (new Date() > new Date(g.prazo_selecao)) return '<span class="selo encerrada">Prazo encerrado</span>';
  return `<span class="selo aberta">Aberta até ${dataBR(g.prazo_selecao)}</span>`;
}

async function contar(gid, soFavoritas) {
  let q = sb.from('fotos').select('id', { count: 'exact', head: true })
    .eq('galeria_id', gid).eq('descartada', false);
  if (soFavoritas) q = q.eq('favorita', true);
  const { count } = await q;
  return count || 0;
}

let listaCache = [];
let filtroLista = 'todas';

function etapa(g) {
  if (g.entrega_em) return 'entregues';
  if (g.finalizada_em) return 'editar';
  return 'aguardando';
}

async function carregarLista() {
  const caixa = $('listaGalerias');
  const { data, error } = await sb.from('galerias').select('*').order('criada_em', { ascending: false });
  if (error) { caixa.innerHTML = '<p class="erro">Não foi possível carregar as galerias.</p><p class="detalhe">Detalhe do erro: ' + esc(error.message || error.code || 'sem detalhe') + '</p><button id="btnTentar">Tentar de novo</button>'; $('btnTentar').addEventListener('click', carregarLista); return; }
  listaCache = data;
  desenharAtencao();
  $('sTodas').textContent = data.length;
  $('sAguardando').textContent = data.filter((g) => etapa(g) === 'aguardando').length;
  $('sEditar').textContent = data.filter((g) => etapa(g) === 'editar').length;
  $('sEntregues').textContent = data.filter((g) => etapa(g) === 'entregues').length;
  desenharLista();
}

function desenharLista() {
  const caixa = $('listaGalerias');
  const lista = filtroLista === 'todas' ? listaCache : listaCache.filter((g) => etapa(g) === filtroLista);
  document.querySelectorAll('#resumo .stat').forEach((b) => b.classList.toggle('ativo', b.dataset.f === filtroLista));
  if (!listaCache.length) { caixa.innerHTML = '<p class="detalhe">Nenhuma galeria ainda. Clique em “Criar galeria” para começar.</p>'; return; }
  if (!lista.length) { caixa.innerHTML = '<p class="detalhe">Nenhuma galeria nesta etapa.</p>'; return; }
  caixa.innerHTML = '';
  for (const g of lista) {
    const card = document.createElement('div');
    card.className = 'cartao-gal';
    card.tabIndex = 0;
    card.innerHTML = `
      <div class="gal-capa">
        ${g.cliente ? `<span class="gal-cliente">${esc(g.cliente)}</span>` : ''}
        <div class="gal-titulo">${esc(g.nome)}</div>
        <div class="gal-data">${g.data_evento ? dataBR(g.data_evento + 'T12:00:00') : 'Criada em ' + dataBR(g.criada_em)}</div>
      </div>
      <div class="gal-rodape">
        ${situacao(g)}
        <span class="detalhe contagem">…</span>
      </div>`;
    card.addEventListener('click', () => abrirGaleria(g));
    card.addEventListener('keydown', (e) => { if (e.key === 'Enter') abrirGaleria(g); });
    caixa.appendChild(card);
    Promise.all([contar(g.id), contar(g.id, true)]).then(([t, f]) => {
      card.querySelector('.contagem').textContent =
        `${t} fotos · ${f} escolhidas${g.limite_fotos ? ' de ' + g.limite_fotos : ''}`;
    });
    sb.from('fotos').select('caminho').eq('galeria_id', g.id).eq('descartada', false)
      .order('ordem').limit(1).then(({ data }) => {
        if (data && data[0]) {
          const c = card.querySelector('.gal-capa');
          c.style.backgroundImage = `url("${miniatura(data[0].caminho)}")`;
          c.classList.add('com-foto');
        }
      });
  }
}

document.querySelectorAll('#resumo .stat').forEach((b) => b.addEventListener('click', () => {
  filtroLista = b.dataset.f;
  desenharLista();
}));

$('btnNova').addEventListener('click', () => {
  const f = $('formNova');
  f.classList.toggle('oculto');
  if (!f.classList.contains('oculto')) { f.scrollIntoView({ behavior: 'smooth', block: 'center' }); $('nNome').focus(); }
});
$('btnCancelarNova').addEventListener('click', () => $('formNova').classList.add('oculto'));

// ===== Criar galeria =====
$('formNova').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('erroNova').textContent = '';
  const senha = $('nSenha').value.trim();
  if (senha.length < 4) { $('erroNova').textContent = 'Use uma senha com pelo menos 4 caracteres.'; return; }
  const { data, error } = await sb.rpc('criar_galeria', {
    p_nome: $('nNome').value.trim(),
    p_cliente: $('nCliente').value.trim() || null,
    p_data: $('nData').value || null,
    p_limite: $('nLimite').value ? parseInt($('nLimite').value, 10) : null,
    p_senha: senha,
  });
  if (error) { $('erroNova').textContent = 'Não foi possível criar: ' + error.message; return; }
  const extra = $('nExtra').value ? parseFloat($('nExtra').value) : null;
  if (extra !== null) {
    await sb.from('galerias').update({ valor_extra: extra }).eq('id', data.id);
    data.valor_extra = extra;
  }
  senhaRecente[data.id] = senha;
  $('formNova').reset();
  $('formNova').classList.add('oculto');
  $('nSenha').value = senhaSugerida();
  abrirGaleria(data);
});

// ===== Uma galeria =====
function abrirGaleria(g) {
  galeriaAtual = g;
  $('vistaLista').classList.add('oculto');
  $('vistaGaleria').classList.remove('oculto');
  $('btnVoltar').classList.remove('oculto');
  window.scrollTo(0, 0);

  $('gTitulo').textContent = g.nome;
  $('gDetalhe').innerHTML = [
    g.cliente ? esc(g.cliente) : '',
    g.data_evento ? dataBR(g.data_evento + 'T12:00:00') : '',
    g.limite_fotos ? `Pacote: ${g.limite_fotos} fotos` : '',
    g.valor_extra != null ? `Foto extra: ${reais(g.valor_extra)}` : '',
    situacao(g),
    'aberta_em' in g ? (g.aberta_em ? `Cliente abriu em ${dataBR(g.aberta_em)} (${g.acessos} acesso${g.acessos > 1 ? 's' : ''})` : 'Cliente ainda não abriu') : '',
  ].filter(Boolean).join(' · ');

  const link = linkCliente(g);
  $('gExtra').value = g.valor_extra != null ? g.valor_extra : '';
  $('qrSenha').value = senhaRecente[g.id] || '';
  desenharQR($('qrCanvas'), link, 220);
  $('gLink').value = link;
  $('btnAbrirCliente').href = link;

  const s = senhaRecente[g.id];
  $('gSenhaAviso').classList.toggle('oculto', !s);
  if (s) $('gSenhaAviso').innerHTML = `Senha do cliente: <strong>${esc(s)}</strong>. Anote agora, porque por segurança ela não aparece de novo.`;

  $('statusEnvio').textContent = '';
  $('barraEnvio').style.width = '0';
  $('gradeDescartadas').classList.add('oculto');
  $('btnVerDescarte').textContent = 'Ver fotos descartadas';
  $('statusFinais').textContent = '';
  $('barraFinais').style.width = '0';
  carregarSelecao();
  carregarEntrega();
}

$('btnCopiarLink').addEventListener('click', () => copiar($('gLink').value, 'Link copiado!'));
$('btnWhats').addEventListener('click', () => {
  const g = galeriaAtual;
  const s = senhaRecente[g.id];
  let msg = `Olá${g.cliente ? ', ' + g.cliente.split(' ')[0] : ''}! Suas fotos de "${g.nome}" estão prontas para seleção 📸\n\n` +
    `Acesse: ${linkCliente(g)}\n`;
  msg += s ? `Senha: ${s}\n` : `Senha: (a senha que te passei)\n`;
  if (g.limite_fotos) msg += `\nSeu pacote inclui ${g.limite_fotos} fotos. Toque no coração para escolher suas favoritas.`;
  else msg += `\nToque no coração para escolher suas favoritas.`;
  msg += `\nVocê tem até ${dataBR(g.prazo_selecao)} para finalizar a seleção.\n\nPS Photoart`;
  copiar(msg, 'Mensagem copiada! É só colar no WhatsApp.');
});

// ===== Seleção do cliente =====
$('btnAtualizar').addEventListener('click', async () => {
  const { data } = await sb.from('galerias').select('*').eq('id', galeriaAtual.id).single();
  if (data) abrirGaleria(data);
});

async function carregarSelecao() {
  const gid = galeriaAtual.id;
  let fotos;
  try {
    fotos = await buscarTodas(() =>
      sb.from('fotos').select('nome_arquivo, favorita, comentario, ordem')
        .eq('galeria_id', gid).eq('descartada', false).order('ordem', { ascending: true }));
  } catch (e) { $('gResumo').textContent = 'Não foi possível carregar as fotos.'; return; }
  carregarDescartadas();

  galeriaAtual._total = fotos.length;
  const favs = fotos.filter((f) => f.favorita);
  const lim = galeriaAtual.limite_fotos;
  $('gResumo').textContent = `${fotos.length} fotos na galeria · ${favs.length} escolhidas` +
    (lim ? ` de ${lim}` : '') + (lim && favs.length > lim ? ` (${favs.length - lim} extras${galeriaAtual.valor_extra != null ? ' = ' + reais((favs.length - lim) * galeriaAtual.valor_extra) : ''})` : '');
  $('gNomes').value = favs.map((f) => f.nome_arquivo).join(', ');

  const comentados = fotos.filter((f) => f.comentario);
  $('gComentarios').innerHTML = comentados.length
    ? '<label>Comentários do cliente</label>' + comentados.map((f) =>
        `<div class="detalhe">• <strong>${esc(f.nome_arquivo)}</strong>: ${esc(f.comentario)}</div>`).join('')
    : '';
}

$('btnCopiarNomes').addEventListener('click', () => copiar($('gNomes').value, 'Nomes copiados!'));
$('btnBaixarLista').addEventListener('click', () => {
  const nomes = $('gNomes').value.split(', ').filter(Boolean).join('\n');
  const blob = new Blob([nomes], { type: 'text/plain' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `selecao-${galeriaAtual.nome.replace(/[^\w-]+/g, '_')}.txt`;
  a.click();
  URL.revokeObjectURL(a.href);
});

// ===== Envio de fotos =====
const area = $('areaEnvio');
area.addEventListener('click', () => $('arquivos').click());
area.addEventListener('dragover', (e) => { e.preventDefault(); area.classList.add('arrastando'); });
area.addEventListener('dragleave', () => area.classList.remove('arrastando'));
area.addEventListener('drop', (e) => {
  e.preventDefault(); area.classList.remove('arrastando');
  enviar([...e.dataTransfer.files]);
});
$('comLogo').addEventListener('change', () => $('avisoSemLogo').classList.toggle('oculto', $('comLogo').checked));
$('btnPastaEnvio').addEventListener('click', async () => {
  if (!window.showDirectoryPicker) { avisar('Para escolher uma pasta, use o Google Chrome ou o Edge no computador. Nos outros, arraste as fotos.'); return; }
  let pasta;
  try { pasta = await window.showDirectoryPicker({ mode: 'read' }); } catch (e) { return; }
  const lista = [];
  for await (const [nome, item] of pasta.entries()) {
    if (item.kind === 'file' && /\.(jpe?g|png|webp)$/i.test(nome)) lista.push(await item.getFile());
  }
  lista.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true }));
  if (!lista.length) { avisar('Não achei fotos JPG, PNG ou WEBP nesta pasta.'); return; }
  enviar(lista);
});
$('arquivos').addEventListener('change', (e) => { enviar([...e.target.files]); e.target.value = ''; });

// Marca d'água com o logo retangular da PS Photoart (img/marca-dagua.png)
let imagemMarca = null;
function carregarMarca() {
  if (imagemMarca) return Promise.resolve(imagemMarca);
  return new Promise((ok) => {
    const img = new Image();
    img.onload = () => { imagemMarca = img; ok(img); };
    img.onerror = () => ok(null);
    img.src = 'img/marca-dagua.png';
  });
}

function marcaDagua(ctx, w, h) {
  if (!imagemMarca) { marcaDaguaTexto(ctx, w, h); return; }
  const prop = imagemMarca.width / imagemMarca.height;
  ctx.save();
  // logo grande no centro
  let lw = Math.min(w * 0.42, h * 0.62 * prop);
  ctx.globalAlpha = 0.5;
  ctx.drawImage(imagemMarca, (w - lw) / 2, (h - lw / prop) / 2, lw, lw / prop);
  // logo pequeno no canto
  lw = Math.min(w * 0.14, 220);
  const margem = Math.max(8, w * 0.015);
  ctx.globalAlpha = 0.75;
  ctx.drawImage(imagemMarca, w - lw - margem, h - lw / prop - margem, lw, lw / prop);
  ctx.restore();
}

function marcaDaguaTexto(ctx, w, h) {
  const tam = Math.max(14, Math.round(w / 22));
  ctx.save();
  ctx.font = `600 ${tam}px Georgia, serif`;
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.translate(w / 2, h / 2);
  ctx.rotate(-Math.PI / 7);
  const passoX = tam * 9, passoY = tam * 4;
  const alcance = Math.hypot(w, h);
  for (let y = -alcance; y < alcance; y += passoY) {
    for (let x = -alcance; x < alcance; x += passoX) {
      ctx.fillText('PS Photoart', x + ((y / passoY) % 2 ? passoX / 2 : 0), y);
    }
  }
  ctx.restore();
}

function reduzir(bitmap, ladoMaior, comMarca, qualidade, lut) {
  const fator = Math.min(1, ladoMaior / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * fator), h = Math.round(bitmap.height * fator);
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: !!lut });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, w, h);
  if (lut) ctx.putImageData(aplicarLUT(ctx.getImageData(0, 0, w, h), lut), 0, 0);
  if (comMarca) marcaDagua(ctx, w, h);
  return new Promise((ok) => canvas.toBlob(ok, 'image/jpeg', qualidade));
}

async function enviarUma(file, gid, ordem, lut) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const analise = $('separarAuto').checked ? analisarFoto(bitmap) : {};
  const marca = $('comLogo').checked;
  const grande = await reduzir(bitmap, 1800, marca, 0.82, lut);
  const mini = await reduzir(bitmap, 500, marca, 0.75, lut);
  bitmap.close();

  const id = crypto.randomUUID();
  const caminho = `${gid}/${id}.jpg`;
  const op = { contentType: 'image/jpeg', cacheControl: '31536000', upsert: false };
  let r = await sb.storage.from('previas').upload(caminho, grande, op);
  if (r.error) throw r.error;
  r = await sb.storage.from('previas').upload(`${gid}/${id}_t.jpg`, mini, op);
  if (r.error) throw r.error;

  const { error } = await sb.from('fotos').insert({
    galeria_id: gid, caminho: `${gid}/${id}.jpg`, nome_arquivo: file.name, ordem, ...analise,
  });
  if (error) throw error;
}

let enviando = false;
async function enviar(arquivos) {
  if (enviando) { avisar('Espere o envio atual terminar.'); return; }
  const gid = galeriaAtual.id;
  arquivos = arquivos.filter((f) => /^image\/(jpeg|png|webp)$/.test(f.type));
  if (!arquivos.length) { avisar('Escolha fotos em JPG, PNG ou WEBP.'); return; }

  // pula arquivos que já estão na galeria
  const existentes = await buscarTodas(() =>
    sb.from('fotos').select('nome_arquivo').eq('galeria_id', gid));
  const jaTem = new Set(existentes.map((f) => f.nome_arquivo));
  const novos = arquivos.filter((f) => !jaTem.has(f.name))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true }));
  const pulados = arquivos.length - novos.length;
  if (!novos.length) { avisar('Essas fotos já estão na galeria.'); return; }

  enviando = true;
  await carregarMarca();
  if ($('separarAuto').checked && !detectorRostos && !detectorFalhou) {
    $('statusEnvio').textContent = 'Preparando o detector de olhos fechados…';
    await carregarDetector();
    if (detectorFalhou) avisar('O detector de olhos não carregou. As outras verificações continuam.');
  }
  let lut = null;
  try { lut = await lutEnvio(); }
  catch (e) { enviando = false; avisar('Não deu para carregar o estilo escolhido.'); return; }
  const inicio = existentes.length;
  let feitos = 0, falhas = [];
  const status = () => {
    $('statusEnvio').textContent = `Enviando ${feitos} de ${novos.length}…` +
      (falhas.length ? ` (${falhas.length} com erro)` : '') +
      ' Não feche esta página.';
    $('barraEnvio').style.width = (100 * feitos / novos.length) + '%';
  };
  status();

  let proximo = 0;
  async function trabalhador() {
    while (proximo < novos.length) {
      const i = proximo++;
      try { await enviarUma(novos[i], gid, inicio + i, lut); }
      catch (e) { console.error(novos[i].name, e); falhas.push(novos[i].name); }
      feitos++; status();
    }
  }
  await Promise.all([trabalhador(), trabalhador(), trabalhador(), trabalhador()]);

  let resumoSeparacao = '';
  if ($('separarAuto').checked) {
    $('statusEnvio').textContent = 'Separando as fotos…';
    try {
      const n = await aplicarSeparacao(gid);
      resumoSeparacao = n ? ` ${n} foram para o descarte.` : ' Nenhuma foi descartada.';
    } catch (e) {
      console.error(e);
      resumoSeparacao = ' Não deu para fazer a separação automática agora.';
    }
  }
  enviando = false;

  $('statusEnvio').textContent = `Pronto! ${novos.length - falhas.length} fotos enviadas.` + resumoSeparacao +
    (pulados ? ` ${pulados} já estavam na galeria.` : '') +
    (falhas.length ? ` Falharam: ${falhas.slice(0, 10).join(', ')}${falhas.length > 10 ? '…' : ''}. Envie de novo só essas.` : '');
  carregarSelecao();
}

// ===== Refazer amostras (troca as amostras das fotos que já estão na galeria) =====
$('btnRefazer').addEventListener('click', async () => {
  if (enviando) { avisar('Espere o envio atual terminar.'); return; }
  if (!window.showDirectoryPicker) { avisar('Use o Google Chrome ou o Edge no computador.'); return; }
  let pasta;
  try { pasta = await window.showDirectoryPicker({ mode: 'read' }); } catch (e) { return; }
  const arquivos = [];
  for await (const [nome, item] of pasta.entries()) {
    if (item.kind === 'file' && /\.(jpe?g|png|webp)$/i.test(nome)) arquivos.push(await item.getFile());
  }
  const gid = galeriaAtual.id;
  const fotos = await buscarTodas(() =>
    sb.from('fotos').select('id, caminho, nome_arquivo').eq('galeria_id', gid));
  const usadas = new Set(), tarefas = [];
  for (const a of arquivos) {
    const f = acharFoto(a, fotos);
    if (!f || usadas.has(f.id)) continue;
    usadas.add(f.id); tarefas.push({ arquivo: a, foto: f });
  }
  if (!tarefas.length) { avisar('Não achei nesta pasta nenhuma foto desta galeria. Os nomes precisam ser iguais.'); return; }
  const marca = $('comLogo').checked;
  if (!confirm(`Trocar as amostras de ${tarefas.length} fotos ${marca ? 'COM' : 'SEM'} o logo? As escolhas do cliente continuam.`)) return;

  let lut = null;
  try { lut = await lutEnvio(); } catch (e) { avisar('Não deu para carregar o estilo escolhido.'); return; }
  enviando = true;
  let feitos = 0; const falhas = [];
  const status = () => {
    $('statusEnvio').textContent = `Refazendo amostras ${feitos} de ${tarefas.length}… Não feche esta página.` +
      (falhas.length ? ` (${falhas.length} com erro)` : '');
    $('barraEnvio').style.width = (100 * feitos / tarefas.length) + '%';
  };
  status();
  let prox = 0;
  async function trab() {
    while (prox < tarefas.length) {
      const { arquivo, foto } = tarefas[prox++];
      try {
        const bmp = await createImageBitmap(arquivo, { imageOrientation: 'from-image' });
        const grande = await reduzir(bmp, 1800, marca, 0.82, lut);
        const mini = await reduzir(bmp, 500, marca, 0.75, lut);
        bmp.close();
        const id = crypto.randomUUID();
        const caminho = `${gid}/${id}.jpg`;
        const op = { contentType: 'image/jpeg', cacheControl: '31536000', upsert: false };
        let r = await sb.storage.from('previas').upload(caminho, grande, op);
        if (r.error) throw r.error;
        r = await sb.storage.from('previas').upload(`${gid}/${id}_t.jpg`, mini, op);
        if (r.error) throw r.error;
        const { error } = await sb.from('fotos').update({ caminho }).eq('id', foto.id);
        if (error) throw error;
        try { await sb.storage.from('previas').remove([foto.caminho, foto.caminho.replace(/\.jpg$/, '_t.jpg')]); }
        catch (e) { console.warn('não apagou a amostra antiga', e); }
      } catch (e) { console.error(arquivo.name, e); falhas.push(arquivo.name); }
      feitos++; status();
    }
  }
  await Promise.all([trab(), trab(), trab(), trab()]);
  enviando = false;
  const faltam = fotos.length - tarefas.length;
  $('statusEnvio').textContent = `Pronto! ${tarefas.length - falhas.length} amostras refeitas ${marca ? 'com' : 'sem'} o logo.` +
    (faltam > 0 ? ` ${faltam} fotos da galeria não estavam na pasta e ficaram como antes.` : '') +
    (falhas.length ? ` Falharam: ${falhas.slice(0, 10).join(', ')}. Rode de novo.` : '');
  carregarSelecao();
});

// ===== Separação automática =====
async function aplicarSeparacao(gid) {
  const fotos = await buscarTodas(() =>
    sb.from('fotos').select('id, ordem, nitidez, dhash, olhos_fechados, descartada, motivo, manual')
      .eq('galeria_id', gid).order('ordem', { ascending: true }));
  const mudancas = decidirDescartes(fotos);

  // agrupa por (descartada, motivo) para atualizar em lotes
  const grupos = new Map();
  for (const m of mudancas) {
    const chave = m.descartada + '|' + (m.motivo || '');
    if (!grupos.has(chave)) grupos.set(chave, { descartada: m.descartada, motivo: m.motivo, ids: [] });
    grupos.get(chave).ids.push(m.id);
  }
  for (const g of grupos.values()) {
    for (let i = 0; i < g.ids.length; i += 150) {
      const { error } = await sb.from('fotos').update({ descartada: g.descartada, motivo: g.motivo })
        .in('id', g.ids.slice(i, i + 150));
      if (error) throw error;
    }
  }
  return mudancas.filter((m) => m.descartada).length;
}

async function carregarDescartadas() {
  const gid = galeriaAtual.id;
  const caixa = $('gradeDescartadas');
  let fotos;
  try {
    fotos = await buscarTodas(() =>
      sb.from('fotos').select('id, caminho, nome_arquivo, motivo')
        .eq('galeria_id', gid).eq('descartada', true).order('ordem', { ascending: true }));
  } catch (e) { $('resumoDescarte').textContent = 'Não foi possível carregar o descarte.'; return; }

  const por = (m) => fotos.filter((f) => f.motivo === m).length;
  $('resumoDescarte').textContent = fotos.length
    ? `${fotos.length} no descarte: ${por('tremida')} tremidas ou desfocadas, ${por('olhos fechados')} com olhos fechados, ${por('repetida')} repetidas. O cliente não vê estas fotos.`
    : 'Nenhuma foto no descarte.';
  $('btnVerDescarte').classList.toggle('oculto', !fotos.length);

  caixa.innerHTML = '';
  for (const f of fotos) {
    const div = document.createElement('div');
    div.className = 'foto descartada';
    div.innerHTML = `
      <img loading="lazy" src="${miniatura(f.caminho)}" alt="" title="${esc(f.nome_arquivo)}">
      <span class="motivo">${esc(f.motivo)}</span>
      <button class="recuperar">Recuperar</button>`;
    div.querySelector('img').addEventListener('click', () => window.open(ampliada(f.caminho), '_blank'));
    div.querySelector('.recuperar').addEventListener('click', async () => {
      const { error } = await sb.from('fotos')
        .update({ descartada: false, motivo: null, manual: true }).eq('id', f.id);
      if (error) { avisar('Não foi possível recuperar.'); return; }
      avisar('Foto recuperada. O cliente já pode ver.');
      carregarDescartadas(); carregarSelecao();
    });
    caixa.appendChild(div);
  }
}

$('btnVerDescarte').addEventListener('click', () => {
  const g = $('gradeDescartadas');
  g.classList.toggle('oculto');
  $('btnVerDescarte').textContent = g.classList.contains('oculto') ? 'Ver fotos descartadas' : 'Esconder fotos descartadas';
});

$('btnReanalisar').addEventListener('click', async () => {
  $('btnReanalisar').disabled = true;
  try {
    const n = await aplicarSeparacao(galeriaAtual.id);
    avisar(`Separação refeita. ${n} fotos no descarte.`);
  } catch (e) { avisar('Não foi possível refazer a separação.'); }
  $('btnReanalisar').disabled = false;
  carregarDescartadas(); carregarSelecao();
});

// ===== Excluir =====
$('btnExcluir').addEventListener('click', async () => {
  const g = galeriaAtual;
  if (!confirm(`Excluir "${g.nome}" e todas as fotos dela? Isso não pode ser desfeito.`)) return;
  try {
    const fotos = await buscarTodas(() => sb.from('fotos').select('id, caminho, final_caminho').eq('galeria_id', g.id).order('id'));
    const caminhos = fotos.flatMap((f) => [f.caminho, f.caminho.replace(/\.jpg$/, '_t.jpg')]);
    for (let i = 0; i < caminhos.length; i += 100) {
      const { error } = await sb.storage.from('previas').remove(caminhos.slice(i, i + 100));
      if (error) throw error;
    }
    await removerFinais(fotos.filter((f) => f.final_caminho).map((f) => f.final_caminho));
    const { error } = await sb.from('galerias').delete().eq('id', g.id);
    if (error) throw error;
    avisar('Galeria excluída.');
    mostrarLista();
  } catch (e) {
    avisar('Não foi possível excluir: ' + (e.message || e));
  }
});

iniciar();


// ===== Aviso no WhatsApp e aviso dentro do painel =====
async function carregarAviso() {
  const { data } = await sb.from('ajustes').select('whatsapp, apikey').maybeSingle();
  if (data) { $('avZap').value = data.whatsapp || ''; $('avKey').value = data.apikey || ''; }
}

$('btnSalvarAviso').addEventListener('click', async () => {
  const zap = $('avZap').value.replace(/[^\d+]/g, '');
  const key = $('avKey').value.trim();
  if (!zap || !key) { $('avStatus').textContent = 'Preencha o número e o código.'; return; }
  const { data: u } = await sb.auth.getUser();
  const { error } = await sb.from('ajustes').upsert({ dono: u.user.id, whatsapp: zap, apikey: key });
  $('avStatus').textContent = error
    ? 'Não foi possível salvar: ' + error.message + ' (rode o arquivo avisos-whatsapp.sql no Supabase)'
    : 'Salvo! Clique em “Enviar mensagem de teste”.';
});

$('btnTestarAviso').addEventListener('click', async () => {
  if (!$('avKey').value.trim()) { $('avStatus').textContent = 'Falta o código (apikey). Peça ao CallMeBot pelo WhatsApp, cole aqui e clique em Salvar.'; return; }
  const { error } = await sb.rpc('testar_aviso');
  $('avStatus').textContent = error
    ? 'Não foi possível enviar: ' + error.message
    : 'Teste enviado. A mensagem chega em alguns segundos. Se não chegar, confira o número e o código.';
});

// Aviso de reserva: com o painel aberto, avisa na tela quando algum cliente finalizar
let conhecidas = null;
async function verificarNovas() {
  const { data } = await sb.from('galerias').select('id, nome, cliente, finalizada_em').not('finalizada_em', 'is', null);
  if (!data) return;
  const ids = new Set(data.map((g) => g.id));
  if (conhecidas) {
    const novas = data.filter((g) => !conhecidas.has(g.id));
    if (novas.length) {
      const g = novas[0];
      avisar(`${g.cliente || 'Um cliente'} finalizou a seleção de “${g.nome}”.`);
      document.title = '(' + novas.length + ') Nova seleção · PS Photoart';
      if (!$('vistaLista').classList.contains('oculto')) carregarLista();
    }
  }
  conhecidas = ids;
}


// ===== Valor por foto extra (editar na galeria) =====
$('gExtra').addEventListener('change', async () => {
  const v = $('gExtra').value === '' ? null : parseFloat($('gExtra').value);
  const { error } = await sb.from('galerias').update({ valor_extra: v }).eq('id', galeriaAtual.id);
  if (error) { avisar('Não foi possível salvar o valor.'); return; }
  galeriaAtual.valor_extra = v;
  avisar('Valor da foto extra salvo.');
  carregarSelecao();
});

// ===== Precisam de atenção (lembretes de clientes parados) =====
function textoDias(n) { n = Math.floor(n); return n + (n === 1 ? ' dia' : ' dias'); }

function mensagemLembrete(g, tipo) {
  const nome = g.cliente ? g.cliente.split(' ')[0] : '';
  const saud = nome ? `Olá, ${nome}!` : 'Olá!';
  const link = linkCliente(g);
  if (tipo === 'naoabriu') {
    return `${saud} Suas fotos de "${g.nome}" já estão disponíveis para você escolher 📸\n\nAcesse: ${link}\nSenha: (a que te passei)\n\nQualquer dúvida é só chamar!\nPS Photoart`;
  }
  return `${saud} Passando para lembrar que o prazo para escolher suas fotos de "${g.nome}" termina em ${dataBR(g.prazo_selecao)} 📸\n\nAcesse: ${link}\nSenha: (a que te passei)\n\nSe precisar de ajuda para escolher, é só chamar!\nPS Photoart`;
}

function pendencia(g) {
  const agora = new Date();
  const dias = (d) => (agora - new Date(d)) / 864e5;
  if (g.entrega_em) return null;
  if (g.finalizada_em) {
    return { texto: `Seleção finalizada há ${textoDias(dias(g.finalizada_em))}. Falta editar e entregar.` };
  }
  if (!('aberta_em' in g)) return null; // banco ainda sem as colunas novas
  const faltam = (new Date(g.prazo_selecao) - agora) / 864e5;
  if (!g.aberta_em) {
    if (dias(g.criada_em) >= 2) return { texto: `O cliente ainda não abriu a galeria (criada há ${textoDias(dias(g.criada_em))}).`, msg: mensagemLembrete(g, 'naoabriu') };
    return null;
  }
  if (faltam < 0) return { texto: 'O prazo de seleção terminou e o cliente não finalizou.' };
  if (faltam <= 3) return { texto: `O prazo de seleção termina em ${textoDias(Math.max(faltam, 0))} e o cliente ainda não finalizou.`, msg: mensagemLembrete(g, 'prazo') };
  if (g.ultimo_acesso && dias(g.ultimo_acesso) >= 5) return { texto: `O cliente parou de escolher: último acesso há ${textoDias(dias(g.ultimo_acesso))}.`, msg: mensagemLembrete(g, 'prazo') };
  return null;
}

function desenharAtencao() {
  const itens = listaCache.map((g) => ({ g, p: pendencia(g) })).filter((x) => x.p);
  const caixa = $('atencao');
  caixa.classList.toggle('oculto', !itens.length);
  const lista = $('atencaoLista');
  lista.innerHTML = '';
  for (const { g, p } of itens) {
    const linha = document.createElement('div');
    linha.className = 'atencao-linha';
    linha.innerHTML = `<div class="atencao-txt"><strong>${esc(g.nome)}</strong>${g.cliente ? ' · ' + esc(g.cliente) : ''}<div class="detalhe">${esc(p.texto)}</div></div><div class="acoes"></div>`;
    const acoes = linha.querySelector('.acoes');
    if (p.msg) {
      const b = document.createElement('button');
      b.textContent = 'Copiar mensagem';
      b.addEventListener('click', () => copiar(p.msg, 'Mensagem copiada! É só colar no WhatsApp.'));
      acoes.appendChild(b);
    }
    const a = document.createElement('button');
    a.textContent = 'Abrir';
    a.addEventListener('click', () => abrirGaleria(g));
    acoes.appendChild(a);
    lista.appendChild(linha);
  }
}

// ===== QR code e cartaz para imprimir =====
function desenharQR(canvas, texto, tamanho) {
  const qr = qrcode(0, 'M');
  qr.addData(texto);
  qr.make();
  const n = qr.getModuleCount();
  const margem = 4;
  const cel = tamanho / (n + margem * 2);
  canvas.width = canvas.height = tamanho;
  const c = canvas.getContext('2d');
  c.fillStyle = '#fff';
  c.fillRect(0, 0, tamanho, tamanho);
  c.fillStyle = '#14212b';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (qr.isDark(y, x)) c.fillRect(Math.floor((x + margem) * cel), Math.floor((y + margem) * cel), Math.ceil(cel), Math.ceil(cel));
  }
}

function baixarCanvas(canvas, nome) {
  canvas.toBlob((blob) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = nome;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  }, 'image/png');
}

const nomeSeguro = (t) => String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'galeria';

$('btnQrPng').addEventListener('click', () => {
  const c = document.createElement('canvas');
  desenharQR(c, linkCliente(galeriaAtual), 1000);
  baixarCanvas(c, 'qr-' + nomeSeguro(galeriaAtual.nome) + '.png');
});

function quebrarTexto(c, texto, largura) {
  const linhas = []; let atual = '';
  for (const palavra of texto.split(' ')) {
    const teste = atual ? atual + ' ' + palavra : palavra;
    if (c.measureText(teste).width > largura && atual) { linhas.push(atual); atual = palavra; } else atual = teste;
  }
  if (atual) linhas.push(atual);
  return linhas;
}

$('btnCartaz').addEventListener('click', async () => {
  try { await gerarCartaz(); } catch (e) { avisar('Não foi possível gerar o cartaz: ' + e.message); }
});

async function gerarCartaz() {
  const g = galeriaAtual;
  const W = 1240, H = 1754; // A4 a 150 dpi
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const c = cv.getContext('2d');
  c.fillStyle = '#fff'; c.fillRect(0, 0, W, H);
  c.fillStyle = '#116ab0'; c.fillRect(0, 0, W, 28);
  c.fillRect(0, H - 28, W, 28);
  c.textAlign = 'center';

  try {
    const logo = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = 'img/logo.png'; });
    const lw = 560, lh = lw * logo.height / logo.width;
    c.drawImage(logo, (W - lw) / 2, 110, lw, lh);
  } catch (e) { /* sem logo, segue */ }

  c.fillStyle = '#116ab0';
  c.font = '500 92px "Cormorant Garamond", Georgia, serif';
  let y = 460;
  for (const linha of quebrarTexto(c, g.nome, W - 200).slice(0, 3)) { c.fillText(linha, W / 2, y); y += 100; }

  c.fillStyle = '#414042';
  c.font = '600 46px Inter, Arial, sans-serif';
  c.fillText('Escaneie para ver e escolher suas fotos', W / 2, y + 30);

  const qrT = 760;
  const q = document.createElement('canvas');
  desenharQR(q, linkCliente(g), qrT);
  const qy = y + 80;
  c.drawImage(q, (W - qrT) / 2, qy);

  let fim = qy + qrT + 70;
  const senha = $('qrSenha').value.trim();
  if (senha) {
    c.fillStyle = '#f4f6f8';
    c.beginPath(); c.roundRect((W - 640) / 2, fim - 62, 640, 96, 18); c.fill();
    c.fillStyle = '#414042';
    c.font = '600 54px Inter, Arial, sans-serif';
    c.fillText('Senha: ' + senha, W / 2, fim + 6);
    fim += 90;
  }
  c.fillStyle = '#7b7d80';
  c.font = '400 32px Inter, Arial, sans-serif';
  c.fillText('Ou digite no navegador: ' + linkCliente(g).replace(/^https?:\/\//, ''), W / 2, fim + 20);
  c.fillStyle = '#939598';
  c.font = '500 36px Inter, Arial, sans-serif';
  c.fillText('PS Photoart · @psphotoartstd', W / 2, H - 90);

  baixarCanvas(cv, 'cartaz-' + nomeSeguro(g.nome) + '.png');
}
