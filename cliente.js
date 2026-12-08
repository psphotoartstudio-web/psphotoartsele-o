// ===== Página do cliente: ver, favoritar, comentar e finalizar =====
const params = new URLSearchParams(location.search);
let codigo = params.get('g') || '';
let senha = '';
let galeria = null;
let fotos = [];
let filtro = 'todas';
let atual = -1;
let somenteLeitura = false;

function guardar(chave, valor) { try { sessionStorage.setItem(chave, valor); } catch (e) {} }
function ler(chave) { try { return sessionStorage.getItem(chave); } catch (e) { return null; } }

function avisar(texto) {
  const el = $('aviso');
  el.textContent = texto;
  el.classList.remove('oculto');
  clearTimeout(avisar.t);
  avisar.t = setTimeout(() => el.classList.add('oculto'), 3500);
}

function mensagemErro(err) {
  const m = (err && err.message) || '';
  if (m.includes('incorretos')) return 'Código ou senha incorretos.';
  if (m.includes('finalizada')) return 'Esta seleção já foi finalizada.';
  if (m.includes('download')) return 'O prazo para baixar as fotos terminou. Fale com o fotógrafo.';
  if (m.includes('Entrega')) return 'As fotos finais ainda não foram liberadas.';
  if (m.includes('Prazo')) return 'O prazo de seleção terminou. Fale com o fotógrafo.';
  return 'Algo deu errado. Tente de novo em instantes.';
}

// ----- Acesso -----
if (!codigo) $('campoCodigo').classList.remove('oculto');

$('formSenha').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!codigo) codigo = $('codigo').value.trim();
  senha = $('senha').value;
  await entrar();
});

async function entrar() {
  $('erroSenha').textContent = '';
  const { data, error } = await sb.rpc('abrir_galeria', { p_codigo: codigo, p_senha: senha });
  if (error) {
    $('erroSenha').textContent = mensagemErro(error);
    if (!params.get('g')) codigo = '';
    return;
  }
  guardar('senha_' + codigo, senha);
  galeria = data;
  registrarAcesso();
  fotos = data.fotos || [];
  somenteLeitura = !!data.finalizada_em || new Date() > new Date(data.prazo_selecao);
  $('telaSenha').classList.add('oculto');
  if (data.entrega_em) { await mostrarEntrega(); return; }
  $('telaGaleria').classList.remove('oculto');
  montarCabecalho();
  desenharGrade();
}

// Entra direto se a senha já foi digitada nesta aba
(async () => {
  const salva = codigo && ler('senha_' + codigo);
  if (salva) { senha = salva; await entrar(); }
})();

// ----- Registro de acesso (para o painel saber se o cliente já abriu) -----
async function registrarAcesso() {
  try {
    const { data: { session } } = await sb.auth.getSession(); // o fotógrafo testando não conta
    const jaContou = ler('acesso_' + codigo);
    const { data } = await sb.rpc('registrar_acesso', { p_codigo: codigo, p_senha: senha, p_contar: !session && !jaContou });
    guardar('acesso_' + codigo, '1');
    if (data && data.valor_extra != null) { galeria.valor_extra = Number(data.valor_extra); atualizarContador(); }
  } catch (e) { /* sem problema: só não registra */ }
}

// ----- Cabeçalho e contador -----
function montarCabecalho() {
  $('nomeGaleria').textContent = galeria.nome;
  const partes = [];
  if (galeria.cliente) partes.push(galeria.cliente);
  if (galeria.data_evento) partes.push(dataBR(galeria.data_evento + 'T12:00:00'));
  partes.push(fotos.length + ' fotos');
  if (galeria.finalizada_em) partes.push('Seleção finalizada em ' + dataBR(galeria.finalizada_em));
  else if (somenteLeitura) partes.push('Prazo de seleção encerrado');
  else partes.push('Escolha até ' + dataBR(galeria.prazo_selecao));
  $('detalheGaleria').innerHTML = partes.map((t) => `<span class="chip">${esc(t)}</span>`).join('');
  if (fotos.length) $('capa').style.backgroundImage = `url("${ampliada(fotos[0].caminho)}")`;

  if (somenteLeitura) {
    $('btnFinalizar').classList.add('oculto');
    $('btnSalvarComentario').classList.add('oculto');
    $('comentario').readOnly = true;
  }
  atualizarContador();
}

function atualizarContador() {
  const n = fotos.filter((f) => f.favorita).length;
  const lim = galeria.limite_fotos;
  const extras = lim ? Math.max(0, n - lim) : 0;
  const el = $('contador');
  let txt = lim ? `Você escolheu ${n} de ${lim} fotos` : `Você escolheu ${n} fotos`;
  if (extras) txt += ` · ${extras} extra${extras > 1 ? 's' : ''}` + (galeria.valor_extra ? ` (${reais(extras * galeria.valor_extra)})` : '');
  el.textContent = txt;
  el.classList.toggle('passou', extras > 0);
  $('trilhaSel').classList.toggle('oculto', !lim);
  $('trilhaSel').classList.toggle('passou', extras > 0);
  if (lim) $('barraSel').style.width = Math.min(100, 100 * n / lim) + '%';
  $('btnExtras').classList.toggle('oculto', !lim);
}

$('btnExtras').addEventListener('click', () => {
  const n = fotos.filter((f) => f.favorita).length;
  const lim = galeria.limite_fotos || 0;
  const extras = Math.max(0, n - lim);
  let msg = `Olá, Paulo! Aqui é ${galeria.cliente || 'o cliente'}, da galeria "${galeria.nome}".\n`;
  if (extras) {
    msg += `Escolhi ${n} fotos e meu pacote inclui ${lim}, então quero incluir ${extras} foto${extras > 1 ? 's' : ''} extra${extras > 1 ? 's' : ''}`;
    if (galeria.valor_extra) msg += ` (${reais(extras * galeria.valor_extra)})`;
    msg += '.';
  } else {
    msg += `Meu pacote inclui ${lim} fotos e gostaria de incluir fotos extras.`;
    if (galeria.valor_extra) msg += ` Pelo que vi, cada foto extra é ${reais(galeria.valor_extra)}.`;
  }
  window.open('https://wa.me/' + WHATS_FOTOGRAFO + '?text=' + encodeURIComponent(msg), '_blank', 'noopener');
});

// ----- Grade -----
function visiveis() {
  return filtro === 'favoritas' ? fotos.filter((f) => f.favorita) : fotos;
}

function desenharGrade() {
  const lista = visiveis();
  const grade = $('grade');
  grade.innerHTML = '';
  limparMosaico(grade);
  if (!lista.length) {
    grade.innerHTML = `<p class="detalhe">${filtro === 'favoritas' ? 'Você ainda não favoritou nenhuma foto.' : 'Ainda não há fotos nesta galeria.'}</p>`;
    return;
  }
  const nos = [];
  lista.forEach((f) => {
    const div = document.createElement('div');
    div.className = 'foto' + (f.favorita ? ' favorita' : '');
    div.dataset.id = f.id;
    f._no = div;
    div.innerHTML = `
      <img loading="lazy" src="${miniatura(f.caminho)}" alt="">
      ${f.comentario ? '<span class="tem-comentario">💬</span>' : ''}
      <button class="coracao" title="Favoritar">${f.favorita ? '♥' : '♡'}</button>`;
    div.querySelector('img').addEventListener('click', () => abrir(fotos.indexOf(f)));
    div.querySelector('.coracao').addEventListener('click', (e) => { e.stopPropagation(); alternar(f); });
    nos.push(div);
  });
  montarMosaico(grade, nos);
}

function atualizarCartao(f) {
  const div = f._no;
  if (!div) return;
  div.classList.toggle('favorita', f.favorita);
  div.querySelector('.coracao').textContent = f.favorita ? '♥' : '♡';
}

$('filtroTodas').addEventListener('click', () => trocarFiltro('todas'));
$('filtroFavoritas').addEventListener('click', () => trocarFiltro('favoritas'));
function trocarFiltro(novo) {
  filtro = novo;
  $('filtroTodas').classList.toggle('ativo', novo === 'todas');
  $('filtroFavoritas').classList.toggle('ativo', novo === 'favoritas');
  desenharGrade();
}

// ----- Favoritar -----
async function alternar(f) {
  if (somenteLeitura) { avisar('A seleção não pode mais ser alterada.'); return; }
  f.favorita = !f.favorita;
  atualizarCartao(f); atualizarContador(); atualizarVisualizador();
  const { error } = await sb.rpc('marcar_foto', {
    p_codigo: codigo, p_senha: senha, p_foto: f.id, p_favorita: f.favorita, p_comentario: null,
  });
  if (error) {
    f.favorita = !f.favorita;
    atualizarCartao(f); atualizarContador(); atualizarVisualizador();
    avisar(mensagemErro(error));
  } else if (filtro === 'favoritas' && !f.favorita) {
    desenharGrade();
  }
}

// ----- Tela cheia -----
function abrir(i) {
  atual = i;
  $('visualizador').classList.remove('oculto');
  document.body.style.overflow = 'hidden';
  atualizarVisualizador();
}
function fechar() {
  $('visualizador').classList.add('oculto');
  document.body.style.overflow = '';
  atual = -1;
}
function mover(passo) {
  const lista = visiveis();
  if (!lista.length) return;
  let pos = lista.indexOf(fotos[atual]);
  pos = (pos + passo + lista.length) % lista.length;
  atual = fotos.indexOf(lista[pos]);
  atualizarVisualizador();
}
function atualizarVisualizador() {
  if (atual < 0) return;
  const f = fotos[atual];
  $('imgGrande').src = ampliada(f.caminho);
  $('btnFavoritarGrande').textContent = f.favorita ? '♥ Favorita' : '♡ Favoritar';
  $('btnFavoritarGrande').classList.toggle('principal', f.favorita);
  $('comentario').value = f.comentario || '';
  const lista = visiveis();
  const pos = lista.indexOf(f);
  $('posicao').textContent = `${pos + 1} de ${lista.length} · ${fotos.filter((x) => x.favorita).length} escolhidas`;
  desenharTira(lista, pos);
  // pré-carrega a próxima
  const prox = lista[(lista.indexOf(f) + 1) % lista.length];
  if (prox) new Image().src = ampliada(prox.caminho);
}

function desenharTira(lista, pos) {
  const t = $('tira');
  t.innerHTML = '';
  const ini = Math.max(0, pos - 15), fim = Math.min(lista.length, pos + 16);
  for (let i = ini; i < fim; i++) {
    const f = lista[i];
    const b = document.createElement('button');
    b.className = 'mini' + (i === pos ? ' atual' : '') + (f.favorita ? ' fav' : '');
    b.innerHTML = `<img src="${miniatura(f.caminho)}" alt="">`;
    b.addEventListener('click', () => { atual = fotos.indexOf(f); atualizarVisualizador(); });
    t.appendChild(b);
  }
  const at = t.querySelector('.atual');
  if (at) t.scrollLeft = at.offsetLeft - t.clientWidth / 2 + at.clientWidth / 2;
}

$('btnFechar').addEventListener('click', fechar);
$('btnAnterior').addEventListener('click', () => mover(-1));
$('btnProxima').addEventListener('click', () => mover(1));
$('btnFavoritarGrande').addEventListener('click', () => alternar(fotos[atual]));

document.addEventListener('keydown', (e) => {
  if (atual < 0 || document.activeElement === $('comentario')) return;
  if (e.key === 'Escape') fechar();
  if (e.key === 'ArrowLeft') mover(-1);
  if (e.key === 'ArrowRight') mover(1);
  if (e.key === ' ' || e.key.toLowerCase() === 'f') { e.preventDefault(); alternar(fotos[atual]); }
});

// Deslizar no celular
let toqueX = null;
$('imgGrande').addEventListener('touchstart', (e) => { toqueX = e.touches[0].clientX; }, { passive: true });
$('imgGrande').addEventListener('touchend', (e) => {
  if (toqueX === null) return;
  const dx = e.changedTouches[0].clientX - toqueX;
  if (Math.abs(dx) > 50) mover(dx < 0 ? 1 : -1);
  toqueX = null;
});

$('btnSalvarComentario').addEventListener('click', async () => {
  const f = fotos[atual];
  const texto = $('comentario').value.trim();
  const { error } = await sb.rpc('marcar_foto', {
    p_codigo: codigo, p_senha: senha, p_foto: f.id, p_favorita: f.favorita, p_comentario: texto,
  });
  if (error) { avisar(mensagemErro(error)); return; }
  f.comentario = texto;
  avisar('Comentário salvo.');
  desenharGrade();
});

// ----- Finalizar -----
$('btnFinalizar').addEventListener('click', async () => {
  const n = fotos.filter((f) => f.favorita).length;
  if (!n) { avisar('Escolha pelo menos uma foto antes de finalizar.'); return; }
  const lim = galeria.limite_fotos;
  let msg = `Finalizar com ${n} fotos escolhidas? Depois disso não dá mais para alterar.`;
  if (lim && n > lim) msg = `Você escolheu ${n} fotos, e o pacote inclui ${lim}. As ${n - lim} fotos extras ${galeria.valor_extra ? 'somam ' + reais((n - lim) * galeria.valor_extra) : 'podem ter custo adicional'}. Finalizar mesmo assim?`;
  if (!confirm(msg)) return;
  const { error } = await sb.rpc('finalizar_selecao', { p_codigo: codigo, p_senha: senha });
  if (error) { avisar(mensagemErro(error)); return; }
  galeria.finalizada_em = new Date().toISOString();
  somenteLeitura = true;
  montarCabecalho();
  avisar('Seleção enviada para o fotógrafo. Obrigado!');
});


// ===== Entrega final: baixar as fotos editadas =====
let entrega = null;
const urlFinal = (f) => URL_FINAIS + f.caminho;
const urlDownload = (f) => urlFinal(f) + '?download=' + encodeURIComponent(f.nome || 'foto.jpg');

async function mostrarEntrega() {
  $('telaEntrega').classList.remove('oculto');
  $('entTitulo').textContent = galeria.nome;
  const { data, error } = await sb.rpc('abrir_entrega', { p_codigo: codigo, p_senha: senha });
  if (error) {
    $('entDetalhe').textContent = mensagemErro(error);
    $('btnBaixarTodas').classList.add('oculto');
    return;
  }
  entrega = data;
  const n = data.finais.length;
  $('entTitulo').textContent = 'Suas fotos estão prontas';
  $('entDetalhe').textContent = [galeria.nome, galeria.cliente, `${n} fotos`,
    data.download_ate ? 'Baixe até ' + dataBR(data.download_ate) : ''].filter(Boolean).join(' · ');
  if (!n) { $('btnBaixarTodas').classList.add('oculto'); $('gradeEntrega').innerHTML = '<p class="detalhe">Nenhuma foto disponível ainda.</p>'; return; }

  const nos = [];
  data.finais.forEach((f) => {
    const div = document.createElement('div');
    div.className = 'foto';
    div.innerHTML = `<img loading="lazy" src="${URL_FINAIS + f.caminho.replace(/\.jpg$/, '_t.jpg')}" alt="">
      <a class="baixar" href="${urlDownload(f)}" title="Baixar esta foto">Baixar</a>`;
    div.querySelector('img').addEventListener('click', () => window.open(urlFinal(f), '_blank', 'noopener'));
    div.querySelector('.baixar').addEventListener('click', (e) => e.stopPropagation());
    nos.push(div);
  });
  montarMosaico($('gradeEntrega'), nos);
}

function progressoEntrega(feitos, total) {
  $('entProgresso').classList.remove('oculto');
  $('entBarra').style.width = (100 * feitos / total) + '%';
  $('entTexto').textContent = `${feitos} de ${total}`;
}

$('btnBaixarTodas').addEventListener('click', async () => {
  if (!entrega || !entrega.finais.length) return;
  const itens = entrega.finais.map((f) => ({ nome: f.nome || 'foto.jpg', url: urlFinal(f) }));
  const total = entrega.finais.reduce((s, f) => s + (f.tamanho || 0), 0);
  const nomeZip = (galeria.nome || 'fotos').replace(/[\\/:*?"<>|]+/g, '_') + '.zip';
  const botao = $('btnBaixarTodas');

  if (window.showSaveFilePicker && total < 3.9e9 && itens.length < 60000) {
    let arquivo;
    try {
      arquivo = await window.showSaveFilePicker({
        suggestedName: nomeZip, types: [{ description: 'Arquivo ZIP', accept: { 'application/zip': ['.zip'] } }],
      });
    } catch (e) { return; } // cancelou
    botao.disabled = true;
    const w = await arquivo.createWritable();
    try {
      await gerarZip(itens, (b) => w.write(b), progressoEntrega);
      await w.close();
      avisar('Pronto! O arquivo ZIP foi salvo.');
    } catch (e) {
      console.error(e);
      try { await w.abort(); } catch (_) {}
      avisar('Não foi possível baixar tudo. Tente de novo ou baixe uma por uma.');
    }
    botao.disabled = false;
    return;
  }

  // Celular ou arquivo muito grande: baixa uma por uma
  if (!confirm(`Seu navegador vai baixar ${itens.length} fotos, uma de cada vez. Se ele pedir permissão para vários downloads, toque em Permitir. Continuar?`)) return;
  botao.disabled = true;
  for (let i = 0; i < entrega.finais.length; i++) {
    const a = document.createElement('a');
    a.href = urlDownload(entrega.finais[i]);
    document.body.appendChild(a); a.click(); a.remove();
    progressoEntrega(i + 1, itens.length);
    await new Promise((ok) => setTimeout(ok, 900));
  }
  botao.disabled = false;
});


// ===== Proteção contra captura de tela (dificulta; não existe bloqueio 100% em site) =====
(function protecao() {
  const html = document.documentElement;
  let segurando = false, timer = null;
  const ativa = () => $('telaEntrega').classList.contains('oculto') && !$('telaGaleria').classList.contains('oculto');

  function embacar(on) {
    if (on && !ativa()) return;
    html.classList.toggle('embacado', on);
    $('avisoCaptura').classList.toggle('oculto', !on);
  }
  function embacarPor(ms) {
    embacar(true);
    clearTimeout(timer);
    timer = setTimeout(() => { if (!segurando && document.hasFocus()) embacar(false); }, ms);
  }

  // Tecla Windows/Cmd (começa Win+Shift+S, Cmd+Shift+3/4/5): embaça antes da captura
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Meta' || e.key === 'OS') { segurando = true; embacar(true); }
    if (e.key === 'PrintScreen') { embacarPor(2500); try { navigator.clipboard.writeText(' ').catch(() => {}); } catch (x) {} }
    if ((e.ctrlKey || e.metaKey) && ['p', 's'].includes(e.key.toLowerCase()) && ativa()) e.preventDefault();
  });
  document.addEventListener('keyup', (e) => {
    if (e.key === 'Meta' || e.key === 'OS') { segurando = false; embacarPor(800); }
    if (e.key === 'PrintScreen') { embacarPor(2500); try { navigator.clipboard.writeText(' ').catch(() => {}); } catch (x) {} }
  });

  // Saiu da janela/aba (ferramenta de recorte, gravador, troca de app): embaça até voltar
  window.addEventListener('blur', () => embacar(true));
  window.addEventListener('focus', () => { segurando = false; embacar(false); });
  document.addEventListener('visibilitychange', () => embacar(document.hidden));

  // Sem botão direito, arrastar ou segurar para salvar nas fotos da seleção
  document.addEventListener('contextmenu', (e) => { if (ativa() && e.target.closest('#telaGaleria, #visualizador')) e.preventDefault(); });
  document.addEventListener('dragstart', (e) => { if (ativa()) e.preventDefault(); });
})();
