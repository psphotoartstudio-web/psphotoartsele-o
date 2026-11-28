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
  fotos = data.fotos || [];
  somenteLeitura = !!data.finalizada_em || new Date() > new Date(data.prazo_selecao);
  $('telaSenha').classList.add('oculto');
  $('telaGaleria').classList.remove('oculto');
  montarCabecalho();
  desenharGrade();
}

// Entra direto se a senha já foi digitada nesta aba
(async () => {
  const salva = codigo && ler('senha_' + codigo);
  if (salva) { senha = salva; await entrar(); }
})();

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
  $('detalheGaleria').textContent = partes.join(' · ');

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
  const el = $('contador');
  el.textContent = lim ? `Você escolheu ${n} de ${lim} fotos` : `Você escolheu ${n} fotos`;
  el.classList.toggle('passou', !!lim && n > lim);
}

// ----- Grade -----
function visiveis() {
  return filtro === 'favoritas' ? fotos.filter((f) => f.favorita) : fotos;
}

function desenharGrade() {
  const lista = visiveis();
  const grade = $('grade');
  grade.innerHTML = '';
  if (!lista.length) {
    grade.innerHTML = `<p class="detalhe">${filtro === 'favoritas' ? 'Você ainda não favoritou nenhuma foto.' : 'Ainda não há fotos nesta galeria.'}</p>`;
    return;
  }
  const frag = document.createDocumentFragment();
  lista.forEach((f) => {
    const div = document.createElement('div');
    div.className = 'foto' + (f.favorita ? ' favorita' : '');
    div.dataset.id = f.id;
    div.innerHTML = `
      <img loading="lazy" src="${miniatura(f.caminho)}" alt="">
      ${f.comentario ? '<span class="tem-comentario">💬</span>' : ''}
      <button class="coracao" title="Favoritar">${f.favorita ? '♥' : '♡'}</button>`;
    div.querySelector('img').addEventListener('click', () => abrir(fotos.indexOf(f)));
    div.querySelector('.coracao').addEventListener('click', (e) => { e.stopPropagation(); alternar(f); });
    frag.appendChild(div);
  });
  grade.appendChild(frag);
}

function atualizarCartao(f) {
  const div = document.querySelector(`.foto[data-id="${f.id}"]`);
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
  $('posicao').textContent = `${lista.indexOf(f) + 1} de ${lista.length}`;
  // pré-carrega a próxima
  const prox = lista[(lista.indexOf(f) + 1) % lista.length];
  if (prox) new Image().src = ampliada(prox.caminho);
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
  if (e.key === ' ') { e.preventDefault(); alternar(fotos[atual]); }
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
  if (lim && n > lim) msg = `Você escolheu ${n} fotos, e o pacote inclui ${lim}. As ${n - lim} fotos extras podem ter custo adicional. Finalizar mesmo assim?`;
  if (!confirm(msg)) return;
  const { error } = await sb.rpc('finalizar_selecao', { p_codigo: codigo, p_senha: senha });
  if (error) { avisar(mensagemErro(error)); return; }
  galeria.finalizada_em = new Date().toISOString();
  somenteLeitura = true;
  montarCabecalho();
  avisar('Seleção enviada para o fotógrafo. Obrigado!');
});
