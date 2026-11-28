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
