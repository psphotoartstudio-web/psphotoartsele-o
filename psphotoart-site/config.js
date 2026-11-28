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

// Mosaico: colunas que respeitam a proporção de cada foto (horizontal ou vertical)
const _mosaicos = new Map();
function colunasMosaico() { const w = window.innerWidth; return w >= 1500 ? 5 : w >= 1100 ? 4 : w >= 760 ? 3 : 2; }
function montarMosaico(cont, nos) {
  _mosaicos.set(cont, nos);
  cont.innerHTML = '';
  const n = colunasMosaico();
  cont.dataset.cols = n;
  const cols = Array.from({ length: n }, () => { const c = document.createElement('div'); c.className = 'coluna'; cont.appendChild(c); return c; });
  nos.forEach((no, i) => cols[i % n].appendChild(no));
}
let _tmrMosaico;
window.addEventListener('resize', () => {
  clearTimeout(_tmrMosaico);
  _tmrMosaico = setTimeout(() => {
    _mosaicos.forEach((nos, cont) => {
      if (cont.isConnected && cont.offsetParent !== null && +cont.dataset.cols !== colunasMosaico()) montarMosaico(cont, nos);
    });
  }, 200);
});
