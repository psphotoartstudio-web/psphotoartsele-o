// ===== Fotos para o Instagram: escolher as melhores, preparar no formato certo e gerar legenda-rascunho =====
const IG = { sel: [], finais: [] };
const IG_MAX = 20; // limite de fotos de um carrossel

function desenharInstagram() {
  const comFinal = (estadoEntrega.fotos || []).filter((f) => f.final_caminho);
  IG.finais = comFinal;
  IG.sel = IG.sel.filter((id) => comFinal.some((f) => f.id === id));
  $('igVazio').classList.toggle('oculto', comFinal.length > 0);
  $('igCorpo').classList.toggle('oculto', !comFinal.length);
  const grade = $('igGrade');
  grade.innerHTML = '';
  comFinal.forEach((f) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ig-foto';
    b.dataset.id = f.id;
    b.innerHTML = `<img loading="lazy" src="${URL_FINAIS + f.final_caminho.replace(/\.jpg$/, '_t.jpg')}" alt=""><span class="ig-num"></span>`;
    b.addEventListener('click', () => alternarIG(f.id));
    grade.appendChild(b);
  });
  if (comFinal.length && !$('igLegenda').value) $('igLegenda').value = gerarLegenda();
  atualizarIG();
}

function alternarIG(id) {
  const i = IG.sel.indexOf(id);
  if (i >= 0) IG.sel.splice(i, 1);
  else if (IG.sel.length >= IG_MAX) { avisar(`O Instagram aceita até ${IG_MAX} fotos por publicação.`); return; }
  else IG.sel.push(id);
  atualizarIG();
}

function atualizarIG() {
  document.querySelectorAll('#igGrade .ig-foto').forEach((b) => {
    const p = IG.sel.findIndex((x) => String(x) === b.dataset.id);
    b.classList.toggle('marcada', p >= 0);
    b.querySelector('.ig-num').textContent = p >= 0 ? p + 1 : '';
  });
  $('igContagem').textContent = IG.sel.length
    ? `${IG.sel.length} de ${IG_MAX} fotos escolhidas (a ordem dos números é a ordem do carrossel)`
    : 'Clique nas fotos que você quer postar.';
  $('btnIgBaixar').disabled = !IG.sel.length;
}

// ----- Legenda-rascunho -----
const TEMAS_IG = [
  { re: /casament|noiv/i, tag: '#fotografiadecasamento', abertura: 'Um dia para guardar para sempre 💍' },
  { re: /batiz/i, tag: '#fotografiadebatizado', abertura: 'Um momento de fé e muito carinho 🤍' },
  { re: /15 anos|debut|anivers|festa|infantil|parab/i, tag: '#fotografiadefesta', abertura: 'Festa boa é festa bem registrada 🎉' },
  { re: /padel|futeb|v[ôo]lei|esporte|torneio|campeonato|jogo|corrida|beach|tennis|copa/i, tag: '#fotografiaesportiva', abertura: 'Garra, emoção e muito jogo 🔥' },
  { re: /corporativ|empresa|conven|palestra|workshop|formatura|congresso|feira/i, tag: '#fotografiacorporativa', abertura: 'Bastidores de um evento que deu muito certo 👏' },
  { re: /ensaio|book|gestante|fam[íi]lia/i, tag: '#ensaiofotografico', abertura: 'Um ensaio com muita verdade ✨' },
];

function gerarLegenda() {
  const g = galeriaAtual;
  const tema = TEMAS_IG.find((t) => t.re.test(g.nome)) || { tag: '#fotografiadeeventos', abertura: 'Mais um evento registrado com carinho 📸' };
  let cliente = $('igCliente').value.trim();
  if (cliente && !cliente.startsWith('@')) cliente = '@' + cliente;
  const local = $('igLocal').value.trim();
  const evento = g.nome + (local ? ' · ' + local : '');
  const zap = '(47) 98926-2019';
  const tags = `#psphotoart ${tema.tag} #brusque #guabiruba`;
  const tipo = $('igTipo').value;

  if (tipo === 'historia') {
    return `${tema.abertura}\n\n${evento}\n\n[Conte aqui o momento que mais marcou neste dia]\n\n[Uma frase sobre quem estava lá e o clima do evento]\n\n${cliente ? `Obrigado pela confiança, ${cliente}! 💙` : 'Obrigado pela confiança! 💙'}\n\nQuer o seu evento registrado assim? Chama no WhatsApp ${zap} 📲\n\n${tags}`;
  }
  if (tipo === 'contato') {
    return `Seu próximo evento merece um registro assim 📸\n\nEste foi: ${evento}.\nEventos sociais e corporativos em Guabiruba, Brusque e região.\n\nPedidos de orçamento pelo WhatsApp: ${zap}\n\n${cliente ? `Obrigado, ${cliente}! 💙\n\n` : ''}${tags}`;
  }
  return `${tema.abertura}\n\n${evento}${cliente ? `\nObrigado, ${cliente}! 💙` : ''}\n\nQuer registrar o seu momento? Chama no WhatsApp ${zap} 📲\n\n${tags}`;
}

$('btnIgLegenda').addEventListener('click', () => {
  if ($('igLegenda').value.trim() && !confirm('Gerar uma nova legenda e substituir o texto atual?')) return;
  $('igLegenda').value = gerarLegenda();
});
$('btnIgCopiar').addEventListener('click', () => copiar($('igLegenda').value, 'Legenda copiada! Ajuste e cole no Instagram.'));

// ----- Preparar as fotos no formato do Instagram -----
function prepararIG(bmp, formato) {
  const paraBlob = (c) => new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.92));
  const c = document.createElement('canvas');
  if (formato === 'original') {
    const f = Math.min(1, 1440 / Math.max(bmp.width, bmp.height));
    c.width = Math.round(bmp.width * f); c.height = Math.round(bmp.height * f);
    const ctx = c.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bmp, 0, 0, c.width, c.height);
    return paraBlob(c);
  }
  const W = 1080, H = 1350; // retrato 4:5
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  if (formato === 'corte') {
    const e = Math.max(W / bmp.width, H / bmp.height);
    const w = bmp.width * e, h = bmp.height * e;
    ctx.drawImage(bmp, (W - w) / 2, -(h - H) * 0.4, w, h); // mantém um pouco mais do alto (rostos)
  } else {
    const e = Math.max(W / bmp.width, H / bmp.height) * 1.12;
    ctx.filter = 'blur(40px) brightness(0.85)';
    ctx.drawImage(bmp, (W - bmp.width * e) / 2, (H - bmp.height * e) / 2, bmp.width * e, bmp.height * e);
    ctx.filter = 'none';
    const f = Math.min(W / bmp.width, H / bmp.height);
    const w = bmp.width * f, h = bmp.height * f;
    ctx.drawImage(bmp, (W - w) / 2, (H - h) / 2, w, h);
  }
  return paraBlob(c);
}

let preparandoIG = false;
$('btnIgBaixar').addEventListener('click', async () => {
  if (preparandoIG || !IG.sel.length) return;
  preparandoIG = true;
  $('btnIgBaixar').disabled = true;
  const urls = [];
  try {
    const itens = [];
    for (let i = 0; i < IG.sel.length; i++) {
      const f = IG.finais.find((x) => x.id === IG.sel[i]);
      $('igStatus').textContent = `Preparando foto ${i + 1} de ${IG.sel.length}…`;
      const resp = await fetch(URL_FINAIS + f.final_caminho);
      if (!resp.ok) throw new Error('Não foi possível baixar a foto ' + (i + 1));
      const bmp = await createImageBitmap(await resp.blob(), { imageOrientation: 'from-image' });
      const blob = await prepararIG(bmp, $('igFormato').value);
      bmp.close();
      const url = URL.createObjectURL(blob); urls.push(url);
      itens.push({ nome: String(i + 1).padStart(2, '0') + '.jpg', url });
    }
    const url = URL.createObjectURL(new Blob([$('igLegenda').value], { type: 'text/plain;charset=utf-8' }));
    urls.push(url);
    itens.push({ nome: 'legenda.txt', url });
    const partes = [];
    await gerarZip(itens, async (b) => { partes.push(b); });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(partes, { type: 'application/zip' }));
    a.download = 'instagram-' + String(galeriaAtual.nome).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() + '.zip';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    $('igStatus').textContent = 'Pronto! O arquivo traz as fotos numeradas e a legenda. Descompacte e poste na ordem dos números.';
  } catch (e) {
    $('igStatus').textContent = 'Não foi possível preparar: ' + (e.message || e);
  } finally {
    urls.forEach((u) => URL.revokeObjectURL(u));
    preparandoIG = false;
    atualizarIG();
  }
});
