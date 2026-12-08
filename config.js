// Conexão com o Supabase (estes dados podem ficar públicos)
const SUPABASE_URL = 'https://ryukjywhtlwpotedxqrs.supabase.co';
const SUPABASE_KEY = 'sb_publishable_nuwU9jXqJnmDXq5clCMLBw_8NUQsY9W';

const sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const URL_FOTOS = SUPABASE_URL + '/storage/v1/object/public/previas/';
const URL_FINAIS = SUPABASE_URL + '/storage/v1/object/public/finais/';

const $ = (id) => document.getElementById(id);
const miniatura = (caminho) => URL_FOTOS + caminho.replace(/\.jpg$/, '_t.jpg');
const ampliada = (caminho) => URL_FOTOS + caminho;
const dataBR = (d) => new Date(d).toLocaleDateString('pt-BR');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Mosaico: colunas que respeitam a proporção de cada foto, carregando aos poucos (rápido com 2.000 fotos)
const _mosaicos = new Map();
function colunasMosaico() { const w = window.innerWidth; return w >= 1500 ? 5 : w >= 1100 ? 4 : w >= 760 ? 3 : 2; }
function _colunaMenor(cols) { let m = cols[0]; for (const c of cols) if (c.offsetHeight < m.offsetHeight) m = c; return m; }
function _mais(st, ate) {
  const fim = Math.min(st.nos.length, ate);
  for (; st.feitos < fim; st.feitos++) _colunaMenor(st.cols).appendChild(st.nos[st.feitos]);
  st.sentinela.classList.toggle('oculto', st.feitos >= st.nos.length);
}
function _desenhar(cont, st) {
  const ate = Math.max(st.feitos, st.lote);
  cont.innerHTML = '';
  const n = colunasMosaico();
  cont.dataset.cols = n;
  st.cols = Array.from({ length: n }, () => { const c = document.createElement('div'); c.className = 'coluna'; cont.appendChild(c); return c; });
  st.feitos = 0;
  _mais(st, ate);
}
function limparMosaico(cont) {
  const st = _mosaicos.get(cont);
  if (!st) return;
  st.obs.disconnect(); st.sentinela.remove(); _mosaicos.delete(cont);
}
function montarMosaico(cont, nos, lote = 60) {
  limparMosaico(cont);
  const st = { nos, lote, feitos: 0, cols: [] };
  st.sentinela = document.createElement('div');
  st.sentinela.className = 'mosaico-fim';
  cont.after(st.sentinela);
  st.obs = new IntersectionObserver((es) => {
    if (es.some((e) => e.isIntersecting) && st.feitos < st.nos.length) {
      _mais(st, st.feitos + st.lote);
      st.obs.unobserve(st.sentinela); st.obs.observe(st.sentinela);
    }
  }, { rootMargin: '1200px' });
  _mosaicos.set(cont, st);
  _desenhar(cont, st);
  st.obs.observe(st.sentinela);
}
let _tmrMosaico;
window.addEventListener('resize', () => {
  clearTimeout(_tmrMosaico);
  _tmrMosaico = setTimeout(() => {
    _mosaicos.forEach((st, cont) => {
      if (cont.isConnected && cont.offsetParent !== null && +cont.dataset.cols !== colunasMosaico()) _desenhar(cont, st);
    });
  }, 200);
});

// WhatsApp do fotógrafo (para o cliente pedir fotos extras)
const WHATS_FOTOGRAFO = '5547989262019';
const reais = (v) => 'R$ ' + Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
