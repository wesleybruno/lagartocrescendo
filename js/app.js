// Lagarto às Claras — aplicação de página única, sem dependências.
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const app = $("#app");
const reduzMov = matchMedia("(prefers-reduced-motion: reduce)").matches;
let D = null;

// ------------------------------------------------------------ formatação
const nf = (n, d = 0) => n.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
function reais(v, curto = true) {
  if (v == null) return "—";
  const a = Math.abs(v);
  if (!curto) return "R$ " + nf(v, 2);
  if (a >= 1e9) return "R$ " + nf(v / 1e9, 1) + " bi";
  if (a >= 1e6) return "R$ " + nf(v / 1e6, a >= 1e8 ? 0 : 1) + " mi";
  if (a >= 1e3) return "R$ " + nf(v / 1e3, 0) + " mil";
  return "R$ " + nf(v, 0);
}
const pct = (v, d = 1) => nf(v, d) + "%";
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const iniciais = (n) => n.replace(/^(Prof\.|Dr\.|Dra\.|Delegad[oa])\s+/i, "").split(/\s+/).filter((p) => p.length > 2 || /^[A-Z]/.test(p)).slice(0, 2).map((p) => p[0]).join("").toUpperCase();
const dataBR = (s) => (s ? s.slice(0, 10).split("-").reverse().join("/") : "");
const slug = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-");

// ------------------------------------------------------------ banco de dados (API REST do Supabase / PostgREST)
// Tudo que o site mostra vem da tabela public.documentos; cada documento traz as fontes e a data de extração.
const BANCO = window.LAGARTO_DB || {};
const FONTES = {}; // chave do documento -> [{id, nome, orgao, url, extraido_em, ate}]
async function consulta(caminho) {
  if (!BANCO.url) throw new Error("js/config.js sem endereço do banco");
  const r = await fetch(`${BANCO.url.replace(/\/$/, "")}/${caminho}`, {
    // chave publicável nova (sb_publishable_…) vai só no apikey; a anon antiga (JWT) também vai no Authorization
    headers: { apikey: BANCO.chave, Accept: "application/json", ...(/^eyJ/.test(BANCO.chave || "") ? { Authorization: `Bearer ${BANCO.chave}` } : {}) },
  });
  if (!r.ok) throw new Error(r.status);
  return r.json();
}
async function documentos(chaves) {
  const lista = chaves.map((c) => `"${encodeURIComponent(c)}"`).join(",");
  const linhas = await consulta(`documentos?select=chave,dados,fontes&chave=in.(${lista})`);
  const out = {};
  linhas.forEach((l) => { out[l.chave] = l.dados; FONTES[l.chave] = l.fontes; });
  return out;
}
const fuso = { timeZone: "America/Maceio" };
const quando = (iso) => new Date(iso).toLocaleDateString("pt-BR", fuso);
const quandoHora = (iso) => { const d = new Date(iso); return `${d.toLocaleDateString("pt-BR", fuso)} às ${d.toLocaleTimeString("pt-BR", { ...fuso, hour: "2-digit", minute: "2-digit" })}`; };
// ------------------------------------------------------------ fontes
// No lugar do dado fica só o número da fonte ([1], [2]…); a lista das fontes, com a data de extração, fica no
// fim da tela (página, ficha ou painel de detalhes). fonte() deixa uma marca; numeraFontes(raiz) numera as marcas
// na ordem em que aparecem e refaz a lista no fim. Pode rodar de novo quando parte da tela chega depois.
const FONTE_REG = {}; // chave -> fonte (nome, órgão, url, datas)
function fonte(doc, ids) {
  const fs = (FONTES[doc] || []).filter((f) => !ids || ids.includes(f.id));
  if (!fs.length) return "";
  const chaves = fs.map((f) => { const k = `${f.id}~${f.extraido_em}~${f.ate}`; FONTE_REG[k] = f; return k; });
  return `<p class="refs" data-fontes="${esc(chaves.join("|"))}"></p>`;
}
const dataExtracao = (f) => (quando(f.extraido_em) === quando(f.ate) ? `extraído em ${quandoHora(f.ate)}` : `extraído entre ${quando(f.extraido_em)} e ${quandoHora(f.ate)}`);
function numeraFontes(raiz) {
  if (!raiz) return;
  const alvo = raiz === app ? [...app.querySelectorAll(":scope > .pagina")].pop() || app : raiz;
  raiz.querySelectorAll(".fontes-fim").forEach((x) => x.remove());
  // a mesma fonte usada por documentos extraídos em momentos diferentes vira uma entrada só, com o intervalo de datas
  const ordem = [], junta = {};
  raiz.querySelectorAll(".refs[data-fontes]").forEach((el) => {
    const ns = [...new Set(el.dataset.fontes.split("|").filter((k) => FONTE_REG[k]).map((k) => {
      const f = FONTE_REG[k], g = String(f.id ?? f.nome);
      if (!junta[g]) junta[g] = { ...f };
      else { if (f.extraido_em < junta[g].extraido_em) junta[g].extraido_em = f.extraido_em; if (f.ate > junta[g].ate) junta[g].ate = f.ate; }
      let i = ordem.indexOf(g); if (i < 0) i = ordem.push(g) - 1; return i + 1;
    }))];
    el.innerHTML = ns.length ? `<span class="refs__rotulo">${ns.length > 1 ? "Fontes" : "Fonte"}</span> ${ns.map((n) => `<button type="button" class="ref" data-ref="${n}" aria-label="Ver a fonte ${n} no fim">[${n}]</button>`).join(" ")}` : "";
  });
  if (!ordem.length) return;
  alvo.insertAdjacentHTML("beforeend", `<section class="fontes-fim" aria-label="Fontes dos dados desta tela"><h2 class="fontes-fim__titulo">Fontes</h2>
    <ol class="fontes-fim__lista">${ordem.map((g, i) => { const f = junta[g]; return `<li data-fonte-n="${i + 1}"><span class="fontes-fim__n">[${i + 1}]</span><span><a href="${esc(f.url)}" target="_blank" rel="noopener">${esc(f.nome)}</a> <span class="fontes-fim__orgao">(${esc(f.orgao)})</span> · ${dataExtracao(f)}</span></li>`; }).join("")}</ol>
    <p class="discreto pequeno"><a href="#sobre">Como os dados são coletados</a></p></section>`);
}
// tocar no número leva até a fonte no fim da mesma tela
document.addEventListener("click", (e) => {
  const b = e.target.closest(".ref[data-ref]");
  if (!b) return;
  e.preventDefault();
  const tela = b.closest(".lateral__corpo, .ficha__corpo") || app;
  const li = tela.querySelector(`.fontes-fim [data-fonte-n="${b.dataset.ref}"]`);
  if (!li) return;
  li.scrollIntoView({ block: "center", behavior: reduzMov ? "auto" : "smooth" });
  li.classList.remove("fontes-fim__marcada"); void li.offsetWidth; li.classList.add("fontes-fim__marcada");
});

// ------------------------------------------------------------ componentes
function barras(itens, { cor = "", max, formato = reais, dica, lateral } = {}) {
  const m = max ?? Math.max(...itens.map((i) => i.valor), 1);
  return `<ul class="barras">${itens.map((i, k) => `
    <li class="barra" ${dica ? `data-dica="${esc(dica(i))}"` : ""}>
      <span class="barra__nome">${esc(i.nome)}</span>
      <span class="barra__trilho">
        <span class="barra__fill ${i.cor || cor}" style="width:${Math.max(0.4, (100 * i.valor) / m)}%;--atraso:${k * 0.05}s"></span>
        <span class="barra__valor">${formato(i.valor)}</span>
      </span>${lateral ? lateral(i) : ""}
    </li>`).join("")}</ul>`;
}

function cifra(valor, rotulo, mod = "", conta) {
  const attr = conta ? `data-conta="${conta.v}" data-formato="${conta.f}"` : "";
  return `<div class="cifra ${mod}"><span class="cifra__valor num" ${attr}>${valor}</span><span class="cifra__rotulo">${rotulo}</span></div>`;
}

function selo(tipo, texto) {
  const icones = {
    critico: '<path d="M7 1l6 11H1z"/><rect x="6.3" y="5" width="1.4" height="3.6" fill="#fff"/><rect x="6.3" y="9.4" width="1.4" height="1.4" fill="#fff"/>',
    atencao: '<circle cx="7" cy="7" r="6"/><rect x="6.3" y="3.4" width="1.4" height="4.6" fill="#fff"/><rect x="6.3" y="9" width="1.4" height="1.4" fill="#fff"/>',
    bom: '<circle cx="7" cy="7" r="6"/><path d="M4 7.2l2 2 4-4.2" stroke="#fff" stroke-width="1.6" fill="none"/>',
    neutro: '<circle cx="7" cy="7" r="3"/>',
  };
  return `<span class="selo selo--${tipo}"><svg viewBox="0 0 14 14" aria-hidden="true">${icones[tipo]}</svg>${texto}</span>`;
}

function rosto(nome, foto) {
  const ini = esc(iniciais(nome));
  if (!foto) return `<span class="pessoa__rosto" aria-hidden="true">${ini}</span>`;
  return `<span class="pessoa__rosto" aria-hidden="true"><img src="${esc(foto)}" alt="" loading="lazy" onerror="this.replaceWith(document.createTextNode('${ini}'))"></span>`;
}

// desde quando o parlamentar não manda verba de emenda para Lagarto (Portal da Transparência, série desde 2014)
const MESES_CURTOS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
function verbaDesde(p) {
  const v = p.verba_lagarto;
  if (!v) return null;
  if (!v.ultimo_mes) return { tipo: "atencao", curto: "Nunca mandou verba para Lagarto", longo: `Não há registro de verba de emenda dele(a) para Lagarto desde ${esc(v.dados_desde)}, início dos dados do Portal da Transparência.` };
  const [a, m] = v.ultimo_mes.split("-").map(Number);
  const hoje = new Date();
  const meses = (hoje.getFullYear() - a) * 12 + hoje.getMonth() + 1 - m;
  const quando = `${MESES_CURTOS[m - 1]}/${a}`;
  const ha = meses >= 12 ? `${Math.floor(meses / 12)} ${meses >= 24 ? "anos" : "ano"}${meses % 12 ? ` e ${meses % 12} ${meses % 12 > 1 ? "meses" : "mês"}` : ""}` : `${meses} ${meses > 1 ? "meses" : "mês"}`;
  const quem = v.favorecidos?.length ? ` (${v.favorecidos.map(esc).join(", ")})` : "";
  if (meses <= 3) return { tipo: "bom", curto: `Mandou verba para Lagarto em ${quando}`, longo: `A verba mais recente para Lagarto entrou em <b>${quando}</b>: ${reais(v.valor_mes)}${quem}.` };
  return { tipo: meses >= 12 ? "atencao" : "neutro", curto: `Não manda verba para Lagarto desde ${quando}`,
    longo: `Não manda verba de emenda para Lagarto desde <b>${quando}</b>, há ${ha}. Naquele mês: ${reais(v.valor_mes)}${quem}.` };
}

// ------------------------------------------------------------ perfis (versões do site com outro destaque)
// O mesmo código e os mesmos dados servem três sites. Sem perfil (Lagarto às Claras), nada muda. Com perfil
// (window.LAGARTO_PERFIL em js/perfil.js), todos os dados continuam lá; muda só o que sobe para o topo: uma
// vitrine no início e uma faixa no alto das páginas da prefeitura e da Câmara.
//   devendo:   atrasos, dinheiro parado ou perdido, gastos acima do limite, faltas
//   crescendo: obras e contratos em andamento, verbas que chegaram, pagamentos feitos, presença e leis
const PERFIL = typeof window !== "undefined" && window.LAGARTO_PERFIL || null;
const percV = (v) => (100 * v.presencas) / Math.max(1, v.sessoes_devidas);
function destaquesPerfil() {
  if (!PERFIL || !D) return [];
  const C = RES.compras || {}, P = RES.parado || {};
  const tit = D.camara.vereadores.filter((v) => v.titular && v.sessoes_devidas);
  const media = tit.reduce((s, v) => s + percV(v), 0) / Math.max(1, tit.length);
  const pes = D.municipio.pessoal || [], pesIni = pes[0], pesFim = pes[pes.length - 1];
  const f = D.municipio.financas["2025"], areas = f.por_area || {};
  const tipos = D.camara.proposicoes_por_tipo || {}, totalProp = D.camara.total_proposicoes || Object.values(tipos).reduce((a, b) => a + b, 0);
  const projetos = (tipos["Projeto de lei"] || 0) + (tipos["Projeto de lei complementar"] || 0);
  const leis = D.camara.leis || [], leisPref = leis.filter((l) => l.origem === "Prefeitura").length;
  const leisVer = leis.filter((l) => !["Prefeitura", "Não informado"].includes(l.origem)).length;
  const em = D.emendas_lagarto, anos = em.por_ano || {};
  const ps = D.parlamentares;
  const d = [];
  const add = (grupo, pagina, valor, titulo, texto, link, fonteHtml) => valor != null && d.push({ grupo, pagina, valor, titulo, texto, link, fonteHtml });
  const fC = (ids) => fonte("resumo_compras", ids), fP = (ids) => fonte("resumo_parado", ids);
  if (PERFIL === "devendo") {
    if (C.valor_atrasado) add("prefeitura", "compras", reais(C.valor_atrasado), "Em contas vencidas e não pagas",
      `São <b>${nf(C.atrasadas)} notas</b>${C.empresas_atraso ? ` de <b>${nf(C.empresas_atraso)} fornecedores</b>` : ""} que passaram do vencimento sem pagamento na fila oficial da prefeitura.${C.maior_atraso_dias ? ` A mais antiga venceu há <b>${nf(C.maior_atraso_dias)} dias</b>.` : ""}`, "#compras/atrasos", fC(["mo_fila"]));
    if (C.atraso_180) add("prefeitura", "compras", reais(C.atraso_180), "Atrasados há mais de 6 meses", "Parte das contas vencidas que espera pagamento há mais de 180 dias.", "#compras/atrasos", fC(["mo_fila"]));
    if (pesIni && pesIni.pct > 51.3) add("prefeitura", "dinheiro", pct(pesIni.pct), pesIni.pct > 54 ? "Gasto com pessoal acima do limite da lei" : "Gasto com pessoal acima do limite prudencial",
      `No ${esc(pesIni.periodo.toLowerCase())}, salários e encargos consumiram ${pct(pesIni.pct)} da receita. A Lei de Responsabilidade Fiscal permite até 54%.${pesFim && pesFim !== pesIni ? ` Em ${esc(pesFim.periodo.toLowerCase())}: ${pct(pesFim.pct)}.` : ""}`, "#dinheiro/pessoal", fonte("municipio"));
    if (C.sem_disputa_pct) add("prefeitura", "compras", pct(C.sem_disputa_pct, 0), "Das contratações foram sem disputa", C.licitacoes ? `Desde ${C.desde || 2025}, ${nf(C.licitacoes - C.com_disputa)} de ${nf(C.licitacoes)} contratações foram por dispensa ou inexigibilidade, sem concorrência entre empresas.` : `Desde ${C.desde || 2025}, por dispensa ou inexigibilidade, sem concorrência entre empresas.`, "#compras/licitacoes", fC(["pncp"]));
    if (P.sem_conclusao) add("prefeitura", "parado", reais(P.sem_conclusao), "Liberados para convênios vencidos sem conclusão", `Dinheiro federal que já chegou para <b>${nf(P.n_sem_conclusao)} convênios</b> cujo prazo acabou sem conclusão registrada.`, "#parado/convenios-vencidos", fP(["cgu_convenios"]));
    if (P.caixa_vinculado) add("prefeitura", "parado", reais(P.caixa_vinculado), `Parados no caixa carimbado no fim de ${esc(P.caixa_ano)}`, "Dinheiro com destino definido em lei (saúde, educação, convênios) que estava em caixa sem uso.", "#parado/caixa", fP(["siconfi"]));
    if (P.perdido) add("prefeitura", "parado", reais(P.perdido + (P.emendas_canceladas || 0)), "De verba federal perdida", `<b>${nf(P.n_perdido || 0)} convênios</b> anulados, rescindidos ou excluídos e emendas canceladas: dinheiro que não vem mais.`, "#parado/convenios-perdidos", fP(["cgu_convenios", "cgu_emendas"]));
    if (P.obras_alerta) add("prefeitura", "parado", nf(P.obras_alerta), "Obras com alerta", "Contratos de obra encerrados com menos da metade paga, ou assinados há mais de 6 meses sem nenhum pagamento.", "#parado/obras-alerta", fP(["pncp", "mo_pagamentos"]));
    const faltoso = [...tit].filter((v) => !v.afastamento).sort((a, b) => b.faltas - a.faltas)[0];
    const faltas = tit.reduce((s, v) => s + v.faltas, 0), just = tit.reduce((s, v) => s + (v.justificadas || 0), 0);
    const afast = tit.filter((v) => v.afastamento), fAfast = afast.reduce((s, v) => s + v.faltas, 0);
    if (faltoso) add("camara", "vereadores", nf(faltoso.faltas), `Faltas de ${esc(faltoso.nome)}, o vereador que mais faltou${afast.length ? " (sem afastamento registrado)" : ""}`, `Foi a ${nf(faltoso.presencas)} de ${nf(faltoso.sessoes_devidas)} sessões desde 2025${faltoso.justificadas ? `, com ${nf(faltoso.justificadas)} faltas justificadas` : ", sem falta justificada"}.`, `#vereadores-${faltoso.id}`, fonte("camara", ["sapl"]));
    add("camara", "vereadores", nf(faltas), "Faltas somadas dos vereadores titulares", `Desde 2025. ${nf(faltas - just)} delas sem justificativa registrada no sistema da Câmara.${afast.length ? ` ${nf(fAfast)} são de ${afast.length > 1 ? `${nf(afast.length)} vereadores que têm` : "vereador que tem"} afastamento registrado (licença ou cargo no Executivo).` : ""}`, "#vereadores", fonte("camara", ["sapl"]));
    if (totalProp) add("camara", "vereadores", `${nf(projetos)} de ${nf(totalProp)}`, "Proposições que eram projetos de lei", `O restante são requerimentos, indicações, moções e títulos. ${nf(tipos["Indicação"] || 0)} foram indicações, pedidos ao prefeito sem força de lei.`, "#vereadores", fonte("camara", ["sapl"]));
    if (leis.length) add("camara", "leis", `${nf(leisPref)} de ${nf(leis.length)}`, "Leis aprovadas vieram da prefeitura", `Só ${nf(leisVer)} leis aprovadas desde 2025 foram propostas por vereadores.`, "#leis", fonte("camara", ["sapl"]));
    const nunca = ps.filter((x) => x.verba_lagarto && !x.verba_lagarto.ultimo_mes);
    if (nunca.length) add("parlamentares", "parlamentares", nf(nunca.length), `${nunca.length > 1 ? "Parlamentares" : "Parlamentar"} de Sergipe que nunca mandaram verba para Lagarto`, nunca.map((x) => esc(x.nome)).join(", ") + `, desde ${esc(nunca[0].verba_lagarto.dados_desde)}.`, "#parlamentares", fonte("parlamentares", ["cgu_emendas"]));
  } else if (PERFIL === "crescendo") {
    if (P.obras_vigor) add("prefeitura", "parado", nf(P.obras_vigor), "Obras contratadas em andamento", `Somam <b>${reais(P.obras_vigor_valor)}</b> em contratos de obras e engenharia em vigor${P.obras_pago ? `; ${reais(P.obras_pago)} já foram pagos às obras contratadas` : ""}.`, "#parado/obras", fP(["pncp", "mo_pagamentos"]));
    if (C.contratos_vigor) add("prefeitura", "compras", reais(C.contratos_vigor_valor), `Em ${nf(C.contratos_vigor)} contratos em vigor`, "Serviços, compras e obras contratados e em execução, publicados no Portal Nacional de Contratações Públicas.", "#compras/contratos", fC(["pncp"]));
    if (C.pago_12m) add("prefeitura", "compras", reais(C.pago_12m), "Pagos nos últimos 12 meses", `A prefeitura e os fundos municipais pagaram <b>${nf(C.empresas_pagas || 0)} fornecedores</b> desde ${dataBR(C.pago_desde)}, somando ${reais(C.pago_total)}.`, "#compras", fC(["mo_pagamentos"]));
    if (f.receita_prevista && f.receita_arrecadada > f.receita_prevista) add("prefeitura", "dinheiro", pct((100 * (f.receita_arrecadada - f.receita_prevista)) / f.receita_prevista, 1), "Arrecadação acima do previsto em 2025", `A prefeitura arrecadou ${reais(f.receita_arrecadada)}, mais que os ${reais(f.receita_prevista)} previstos no orçamento.`, "#dinheiro", fonte("municipio"));
    if (areas["Saúde"] || areas["Educação"]) add("prefeitura", "dinheiro", reais((areas["Saúde"] || 0) + (areas["Educação"] || 0)), "Aplicados em saúde e educação em 2025", `${pct((100 * ((areas["Saúde"] || 0) + (areas["Educação"] || 0))) / f.despesa_liquidada, 0)} de tudo o que a prefeitura gastou no ano.`, "#dinheiro", fonte("municipio"));
    if (pesIni && pesFim && pesFim !== pesIni && pesFim.pct < pesIni.pct) add("prefeitura", "dinheiro", pct(pesFim.pct), pesFim.pct <= 54 ? "Gasto com pessoal de volta ao limite da lei" : "Gasto com pessoal em queda",
      `Caiu de ${pct(pesIni.pct)} (${esc(pesIni.periodo.toLowerCase())}) para ${pct(pesFim.pct)} da receita em ${esc(pesFim.periodo.toLowerCase())}. A Lei de Responsabilidade Fiscal permite até 54%.`, "#dinheiro/pessoal", fonte("municipio"));
    if (P.recebido) add("prefeitura", "parado", reais(P.recebido), "Recebidos em convênios federais", `Dinheiro liberado pelo governo federal para ${nf(P.n_convenios)} convênios com Lagarto; ${nf(P.n_concluido || 0)} já concluídos.`, "#parado/convenios", fP(["cgu_convenios"]));
    if (anos["2026"]) add("prefeitura", "emendas", reais(anos["2026"]), "Em emendas parlamentares pagas a Lagarto em 2026", anos["2024"] ? `Em 2024 foram ${reais(anos["2024"])}.` : "", "#emendas", fonte("emendas_lagarto"));
    if (C.com_disputa) add("prefeitura", "compras", nf(C.com_disputa), "Licitações com disputa entre empresas", `Desde ${C.desde || 2025}.${C.abertas ? ` Agora há <b>${nf(C.abertas)} abertas</b>, somando ${reais(C.abertas_valor)}.` : ""}`, "#compras/licitacoes", fC(["pncp"]));
    add("camara", "vereadores", pct(media, 0), "Presença média dos vereadores nas sessões", `Os ${nf(tit.length)} titulares, desde 2025. ${nf(tit.filter((v) => percV(v) >= 90).length)} deles foram a 9 de cada 10 sessões ou mais.`, "#vereadores", fonte("camara", ["sapl"]));
    const assiduo = [...tit].sort((a, b) => percV(b) - percV(a) || b.total - a.total)[0];
    if (assiduo) add("camara", "vereadores", pct(percV(assiduo), 0), `Presença de ${esc(assiduo.nome)}, o vereador mais presente`, `Foi a ${nf(assiduo.presencas)} de ${nf(assiduo.sessoes_devidas)} sessões e apresentou ${nf(assiduo.total)} proposições.`, `#vereadores-${assiduo.id}`, fonte("camara", ["sapl"]));
    if (totalProp) add("camara", "vereadores", nf(totalProp), "Proposições apresentadas pelos vereadores", `Entre elas, ${nf(tipos["Indicação"] || 0)} indicações (pedidos de obras e serviços ao prefeito) e ${nf(projetos)} projetos de lei.`, "#vereadores", fonte("camara", ["sapl"]));
    if (leis.length) add("camara", "leis", nf(leis.length), "Leis aprovadas desde 2025", `${nf(leisVer)} propostas por vereadores e ${nf(leisPref)} pela prefeitura.`, "#leis", fonte("camara", ["sapl"]));
    const quem = [...ps].filter((x) => x.emendas?.lagarto).sort((a, b) => b.emendas.lagarto - a.emendas.lagarto)[0];
    if (quem) add("parlamentares", "parlamentares", reais(quem.emendas.lagarto), `Enviados por ${esc(quem.nome)} a Lagarto`, "É quem mais mandou emendas para a cidade de 2023 a 2026.", `#parlamentares-${quem.id}`, fonte("parlamentares", ["cgu_emendas"]));
  }
  return d;
}
// Cada perfil tem a sua capa, a sua faixa no alto das páginas e o seu menu. O que não é destaque do perfil
// não some: vai para um bloco recolhido no fim da página ("Outros dados desta página"), que abre com um toque.
const PERFIS = {
  devendo: {
    chamada: "Lagarto Devendo", titulo: "O que a prefeitura e a Câmara ficaram devendo a Lagarto",
    linha: "Contas atrasadas, dinheiro parado ou perdido, gastos acima do limite e faltas. Tudo com dados oficiais.",
    faixa: "Conta em aberto",
    menu: ["", "compras", "parado", "vereadores", "dinheiro", "leis"],
    rotulos: { compras: "Contas" },
    aba: "atrasos",
    recolher: {
      "simples:compras": [/Quem mais recebeu/, /maiores contratos/, /quer comprar agora/],
      "simples:dinheiro": [/que entraram, de onde/, /gastos, para onde/],
      "completa:dinheiro": [/De onde vem/, /Em que a prefeitura gastou/],
    },
  },
  crescendo: {
    chamada: "Lagarto Crescendo", titulo: "O que a prefeitura e a Câmara estão fazendo por Lagarto",
    linha: "Obras, contratos, verbas que chegaram, pagamentos feitos, presença e leis. Tudo com dados oficiais.",
    faixa: "O que está avançando",
    menu: ["", "parado", "compras", "dinheiro", "vereadores", "leis"],
    rotulos: { parado: "Obras e convênios" },
    cabecalho: { parado: ["Obras e convênios", "Obras contratadas, convênios federais e o dinheiro que chegou a Lagarto. Mais abaixo, também o que ainda não virou entrega."] },
    aba: "contratos",
    recolher: {
      "simples:compras": [/Contas vencidas/, /esperando há mais tempo/],
      "simples:parado": [/^Perdido/, /prazo vencido/, /pedem explicação/],
      "completa:parado": [/não chegaram inteiras/, /plano impedido/],
    },
  },
};
const ICONES_PERFIL = {
  compras: '<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4M9 12h7M9 16h5"/>',
  parado: '<path d="M3 21h18M5 21V10l7-5 7 5v11"/><path d="M9 21v-6h6v6"/>',
  dinheiro: '<circle cx="12" cy="12" r="8.5"/><path d="M14.8 9.2c-.6-.9-1.6-1.4-2.8-1.4-1.6 0-2.8.9-2.8 2.1 0 2.9 5.8 1.5 5.8 4.3 0 1.3-1.3 2.2-3 2.2-1.3 0-2.4-.6-3-1.5M12 6v1.8M12 16.4V18"/>',
  emendas: '<path d="M4 7h16v12H4z"/><path d="M4 7l8 6 8-6"/>',
  vereadores: '<circle cx="9" cy="8" r="3"/><circle cx="17" cy="9" r="2.4"/><path d="M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6M15 14.5c3 0 6 1.8 6 5.5"/>',
  leis: '<path d="M7 3h10v18H7z"/><path d="M10 8h4M10 12h4M10 16h2"/>',
  parlamentares: '<path d="M3 21h18M5 21v-9M9.5 21v-9M14.5 21v-9M19 21v-9M3 10l9-6 9 6z"/>',
};
const iconePerfil = (pagina) => `<svg class="icone-perfil" viewBox="0 0 24 24" aria-hidden="true">${ICONES_PERFIL[pagina] || ICONES_PERFIL.dinheiro}</svg>`;
const dois = (n) => String(n).padStart(2, "0");

// placar dos vereadores: quem mais faltou (Devendo) ou quem mais foi às sessões (Crescendo)
function placarVereadores(n = 6) {
  const tit = D.camara.vereadores.filter((v) => v.titular && v.sessoes_devidas);
  if (!tit.length) return "";
  if (PERFIL === "devendo") {
    const l = [...tit].sort((a, b) => b.faltas - a.faltas).slice(0, n), max = Math.max(1, l[0].faltas);
    return `<figure class="placar placar--faltas"><figcaption>Faltas desde 2025, por vereador</figcaption><ol>${l.map((v) => `<li><a href="#vereadores-${v.id}">
      <span class="placar__nome">${esc(v.nome)}${v.afastamento ? `<small>afastamento registrado: ${esc(v.afastamento.toLowerCase())}</small>` : ""}</span>
      <span class="placar__barra" style="--p:${((100 * v.faltas) / max).toFixed(1)}%"></span><b class="num">${nf(v.faltas)}</b></a></li>`).join("")}</ol>
      ${fonte("camara", ["sapl"])}</figure>`;
  }
  const l = [...tit].sort((a, b) => percV(b) - percV(a) || b.total - a.total).slice(0, n);
  return `<figure class="placar placar--presenca"><figcaption>Presença nas sessões desde 2025</figcaption><ol>${l.map((v) => `<li><a href="#vereadores-${v.id}">
    <span class="placar__nome">${esc(v.nome)}<small>${nf(v.presencas)} de ${nf(v.sessoes_devidas)} sessões · ${nf(v.total)} proposições</small></span>
    <span class="placar__barra" style="--p:${percV(v).toFixed(1)}%"></span><b class="num">${pct(percV(v), 0)}</b></a></li>`).join("")}</ol>
    ${fonte("camara", ["sapl"])}</figure>`;
}

// Lagarto Devendo: aviso de cobrança. Um placar com a maior conta, depois o dossiê numerado.
// cartão com link, ou sem link quando o destaque já é a própria página aberta (o toque não levaria a lugar nenhum)
const abreCartao = (x, cls) => (x.link ? `<a class="${cls}" href="${esc(x.link)}">` : `<div class="${cls} ${cls}--parado">`);
const fechaCartao = (x) => (x.link ? "</a>" : "</div>");
const linhaDevendo = (x, i) => `<li class="dv-item">${abreCartao(x, "dv-item__link")}<span class="dv-item__n">Nº ${dois(i)}</span>
  <span class="dv-item__valor num">${x.valor}</span><span class="dv-item__corpo"><b>${x.titulo}</b><span>${x.texto}</span></span>${fechaCartao(x)}${x.fonteHtml || ""}</li>`;
function capaDevendo(d) {
  const P = PERFIS.devendo, [topo, ...resto] = d;
  let i = 1;
  const grupo = (g, rot, titulo, extra = "") => {
    const l = resto.filter((x) => x.grupo === g);
    if (!l.length) return "";
    return `<section class="dv-dossie${extra ? " dv-dossie--com-placar" : ""}"><header class="dv-dossie__topo"><span>${rot}</span><h2>${titulo}</h2></header>
      <div class="dv-dossie__corpo"><ol class="dv-lista">${l.map((x) => linhaDevendo(x, ++i)).join("")}</ol>${extra}</div></section>`;
  };
  const letreiro = d.slice(0, 8).map((x) => `<span><b>${x.valor}</b> ${x.titulo.replace(/<[^>]+>/g, "").toLowerCase()}</span>`).join("");
  return `<section class="dv-capa">
    <div class="dv-letreiro" aria-hidden="true"><div class="dv-letreiro__trilho">${letreiro}${letreiro}</div></div>
    <div class="dv-capa__dentro">
      <div class="dv-capa__texto"><p class="dv-carimbo">${P.faixa}</p><h1 class="dv-h1">${P.titulo}</h1><p class="dv-capa__linha">${P.linha}</p></div>
      ${topo ? `<div class="dv-placar"><a href="${esc(topo.link)}"><span class="dv-placar__rot">Nº 01 · ${topo.grupo === "camara" ? "Câmara" : "Prefeitura"}</span>
        <span class="dv-placar__valor num">${topo.valor}</span><b class="dv-placar__titulo">${topo.titulo}</b><span class="dv-placar__selo" aria-hidden="true">Vencido</span>
        <span class="dv-placar__texto">${topo.texto}</span></a>${topo.fonteHtml || ""}</div>` : ""}
    </div></section>
  <div class="dv-folha">
    ${grupo("prefeitura", "Dossiê 1", "Prefeitura")}
    ${grupo("camara", "Dossiê 2", "Câmara de Vereadores", placarVereadores())}
    ${grupo("parlamentares", "Dossiê 3", "Deputados e senadores")}
    <p class="dv-nota">Cada número leva à página com os detalhes e as fontes oficiais. Os demais dados da cidade continuam no site, recolhidos logo abaixo e nas páginas do menu.</p>
  </div>`;
}

// Lagarto Crescendo: canteiro de obras ao sol. Três números grandes, depois cartões por tema.
const cartaoCrescendo = (x) => `<li class="cr-cartao">${abreCartao(x, "cr-cartao__link")}${iconePerfil(x.pagina)}
  <span class="cr-cartao__valor num">${x.valor}</span><b class="cr-cartao__titulo">${x.titulo}</b>${fechaCartao(x)}<p>${x.texto}</p>${x.fonteHtml || ""}</li>`;
function capaCrescendo(d) {
  const P = PERFIS.crescendo, pref = d.filter((x) => x.grupo === "prefeitura"), trio = pref.slice(0, 3);
  const resto = d.filter((x) => !trio.includes(x));
  const grupo = (g, titulo, extra = "") => {
    const l = resto.filter((x) => x.grupo === g);
    if (!l.length && !extra) return "";
    return `<section class="cr-secao${extra ? " cr-secao--com-placar" : ""}"><h2 class="cr-secao__titulo">${titulo}</h2>
      <div class="cr-secao__corpo">${l.length ? `<ul class="cr-cartoes">${l.map(cartaoCrescendo).join("")}</ul>` : ""}${extra}</div></section>`;
  };
  const barras = [28, 40, 34, 52, 47, 66, 60, 82, 76, 100];
  return `<section class="cr-capa"><div class="cr-capa__dentro">
    <div class="cr-capa__texto"><p class="cr-etiqueta">${P.chamada}</p><h1 class="cr-h1">${P.titulo}</h1><p class="cr-capa__linha">${P.linha}</p></div>
    <svg class="cr-sol" viewBox="0 0 320 220" aria-hidden="true"><circle class="cr-sol__disco" cx="252" cy="58" r="34"/>
      ${barras.map((h, k) => `<rect class="cr-sol__barra" style="--k:${k}" x="${12 + k * 30}" y="${210 - h * 1.5}" width="20" height="${h * 1.5}" rx="6"/>`).join("")}
      <path class="cr-sol__linha" d="M22 ${210 - 28 * 1.5 - 14} ${barras.map((h, k) => `L${22 + k * 30} ${210 - h * 1.5 - 14}`).join(" ")}"/></svg>
    ${trio.length ? `<ul class="cr-trio">${trio.map((x) => `<li><a href="${esc(x.link)}"><span class="cr-trio__valor num">${x.valor}</span><span class="cr-trio__titulo">${x.titulo}</span></a><p>${x.texto}</p>${x.fonteHtml || ""}</li>`).join("")}</ul>` : ""}
  </div></section>
  <div class="cr-folha">
    ${grupo("prefeitura", "Prefeitura")}
    ${grupo("camara", "Câmara de Vereadores", placarVereadores())}
    ${grupo("parlamentares", "Deputados e senadores")}
    <p class="cr-nota">Cada número leva à página com os detalhes e as fontes oficiais. Os demais dados da cidade continuam no site, recolhidos logo abaixo e nas páginas do menu.</p>
  </div>`;
}
function vitrinePerfil() {
  const d = destaquesPerfil();
  if (!d.length) return "";
  return PERFIL === "devendo" ? capaDevendo(d) : capaCrescendo(d);
}
// faixa no alto das páginas: os destaques daquela página, no estilo de cada perfil
function faixaPerfil(pagina) {
  // link para a própria página não faz nada: vira cartão sem link. Exceções: a ficha de um vereador (#vereadores-12)
  // e, na versão completa, uma aba de compras (#compras/atrasos), que troca a aba e desce até ela
  const util = (link) => {
    const [r, sub] = link.replace(/^#\/?/, "").split(/[/-](.*)/s);
    return r !== pagina || (sub && !(r === "compras" && VERSAO === "simples"));
  };
  const d = destaquesPerfil().filter((x) => x.pagina === pagina).slice(0, 4).map((x) => (util(x.link) ? x : { ...x, link: null }));
  const placar = pagina === "vereadores" && VERSAO === "completa" ? placarVereadores(5) : "";
  if (!d.length && !placar) return "";
  const P = PERFIS[PERFIL];
  if (PERFIL === "devendo")
    return `<section class="dv-faixa" aria-label="${esc(P.faixa)}"><p class="dv-carimbo dv-carimbo--peq">${P.faixa}</p>
      <div class="dv-faixa__corpo"><ol class="dv-lista">${d.map((x, i) => linhaDevendo(x, i + 1)).join("")}</ol>${placar}</div></section>`;
  return `<section class="cr-faixa" aria-label="${esc(P.faixa)}"><p class="cr-etiqueta">${P.faixa}</p>
    <div class="cr-faixa__corpo">${d.length ? `<ul class="cr-cartoes">${d.map(cartaoCrescendo).join("")}</ul>` : ""}${placar}</div></section>`;
}
// recolhe o que não é destaque do perfil num bloco no fim da página, sem tirar nada
const ANCORAS = {
  "convenios-vencidos": { estado: { grupoConv: "sem_conclusao", soObras: "nao" }, titulo: /Convênios e repasses|maiores casos de prazo vencido/ },
  "convenios-perdidos": { estado: { grupoConv: "perdido", soObras: "nao" }, titulo: /Convênios e repasses|^Perdido/ },
  convenios: { estado: { grupoConv: "todos", soObras: "nao" }, titulo: /Convênios e repasses/ },
  caixa: { titulo: /carimbado/i },
  obras: { titulo: /Obras contratadas|^Obras em andamento/ },
  "obras-alerta": { titulo: /Obras contratadas|Obras da prefeitura que pedem/ },
  pessoal: { titulo: /Gasto com pessoal|Salários/ },
};
function irAncora(nome) {
  const a = ANCORAS[nome];
  if (!a) return false;
  const h = $$("#app h2").find((x) => a.titulo.test(x.textContent.trim()));
  if (!h) return false;
  const det = h.closest("details");
  if (det && !det.open) det.open = true;
  (h.closest("section, li") || h).scrollIntoView({ block: "start", behavior: reduzMov ? "auto" : "smooth" });
  return true;
}
const recolhidoAberto = {};
function recolhePerfil(raiz, pagina) {
  if (!PERFIL) return;
  const pg = $(".pagina", raiz);
  if (!pg) return;
  const cab = PERFIS[PERFIL].cabecalho?.[pagina], h = cab && $(":scope > header", pg);
  if (h) { $("h1", h).textContent = cab[0]; const p = $("p", h); if (p) p.textContent = cab[1]; }
  const inicio = pagina === "";
  const regras = PERFIS[PERFIL].recolher[`${VERSAO}:${pagina}`];
  if (!inicio && !regras) return;
  // no início, a abertura do site neutro (fora de .pagina) também vai para o bloco recolhido
  const fora = inicio ? [...raiz.children].filter((el) => el !== pg && !el.matches(".dv-capa, .dv-folha, .cr-capa, .cr-folha")) : [];
  const fixo = "details.glossario, .para-completa, .fontes-fim, p.refs, .controles, .busca, .dv-faixa, .cr-faixa" + (inicio ? "" : ", header");
  const mover = [];
  for (const el of [...pg.children]) {
    if (el.matches(fixo)) continue;
    const t = (el.querySelector("h1, h2, h3")?.textContent || "").trim();
    if (inicio || regras.some((r) => r.test(t))) {
      mover.push(el);
      if (el.nextElementSibling?.matches("p.refs")) mover.push(el.nextElementSibling);
    }
  }
  mover.unshift(...fora);
  if (!mover.length) return;
  const n = mover.filter((el) => !el.matches("p.refs")).length;
  const det = document.createElement("details");
  det.className = "recolhido";
  det.open = !!recolhidoAberto[VERSAO + pagina];
  det.innerHTML = `<summary><span class="recolhido__titulo">${inicio ? "Todos os outros números da cidade" : "Outros dados desta página"}</span>
    <span class="recolhido__sub">${inicio ? "A visão geral completa, com todas as respostas" : `${n} ${n > 1 ? "partes" : "parte"}`} · continuam aqui, só não estão em destaque</span></summary><div class="recolhido__corpo"></div>`;
  // gráficos que medem a largura (o fluxo do dinheiro) se redesenham ao abrir
  det.addEventListener("toggle", () => { recolhidoAberto[VERSAO + pagina] = det.open; if (det.open) window.onresize?.(); });
  const corpo = det.lastElementChild;
  const antes = $(":scope > details.glossario, :scope > .para-completa, :scope > .fontes-fim", pg);
  pg.insertBefore(det, antes);
  mover.forEach((el) => corpo.appendChild(el));
}
// menu: o que é destaque do perfil vem primeiro; o resto fica em "outros dados", mais discreto
function aplicaPerfilMenu() {
  if (!PERFIL) return;
  const P = PERFIS[PERFIL];
  document.body.classList.add("perfil", "perfil-" + PERFIL);
  for (const [rota, txt] of Object.entries(P.rotulos)) {
    $$(`.abas a[data-rota="${rota}"], #menu-mais a[data-rota="${rota}"]`).forEach((a) => (a.textContent = txt));
    const b = $(`.barra-inferior a[data-rota="${rota}"]`);
    if (b) b.lastChild.textContent = txt.split(" ")[0];
  }
  const abas = $(".abas");
  if (!abas) return;
  const marcador = $(".abas__marcador", abas);
  P.menu.forEach((r) => { const a = $(`a[data-rota="${r}"]`, abas); if (a) abas.insertBefore(a, marcador); });
  // no computador, as demais páginas ficam numa lista "Outros dados"; no celular, já estão no menu "Mais"
  const outros = document.createElement("div");
  outros.className = "outros";
  outros.innerHTML = `<button class="outros__botao" type="button" aria-expanded="false" aria-controls="outros-menu">Outros dados<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button><div class="outros__menu" id="outros-menu" hidden></div>`;
  const menu = $(".outros__menu", outros), botao = $(".outros__botao", outros);
  $$("a[data-rota]", abas).forEach((a) => { if (!P.menu.includes(a.dataset.rota)) menu.appendChild(a); });
  abas.after(outros);
  const fecha = () => { menu.hidden = true; botao.setAttribute("aria-expanded", "false"); };
  botao.addEventListener("click", () => { const abrir = menu.hidden; menu.hidden = !abrir; botao.setAttribute("aria-expanded", String(abrir)); });
  menu.addEventListener("click", fecha);
  document.addEventListener("click", (e) => { if (!e.target.closest(".outros")) fecha(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !menu.hidden) { fecha(); botao.focus(); } });
}
aplicaPerfilMenu();

// foto do vereador: miniatura guardada no banco (documento fotos_vereadores), carregada só onde há rostos
const fotoVer = (v) => { const f = pronto("fotos_vereadores"); return f && !f.erro ? f[v.id] : null; };

const situacao = (s) => s.replace(/eleit[oa] por (qp|m[ée]dia)/i, "eleito(a)").toLowerCase();
const nivelPresenca = (p) => (p >= 90 ? "bom" : p >= 75 ? "atencao" : "critico");

// conta números ao aparecer (resposta à abertura da página)
function animaNumeros(raiz) {
  const els = $$("[data-conta]", raiz);
  if (reduzMov) return;
  const fmt = { reais: (v) => reais(v), int: (v) => nf(Math.round(v)), pct: (v) => pct(v) };
  const io = new IntersectionObserver((ents) => {
    ents.forEach((e) => {
      if (!e.isIntersecting) return;
      io.unobserve(e.target);
      const el = e.target, alvo = +el.dataset.conta, f = fmt[el.dataset.formato] || fmt.int, t0 = performance.now(), dur = 900;
      const passo = (t) => {
        const k = Math.min(1, (t - t0) / dur), ease = 1 - Math.pow(1 - k, 3);
        el.textContent = f(alvo * ease);
        if (k < 1) requestAnimationFrame(passo); else el.textContent = f(alvo);
      };
      requestAnimationFrame(passo);
    });
  }, { threshold: 0.3 });
  els.forEach((e) => io.observe(e));
}

// ------------------------------------------------------------ dica (tooltip)
const dica = $("#dica");
document.addEventListener("pointermove", (e) => {
  const alvo = e.target.closest?.("[data-dica]");
  if (!alvo) { dica.hidden = true; return; }
  dica.innerHTML = alvo.dataset.dica;
  dica.hidden = false;
  const r = dica.getBoundingClientRect();
  let x = e.clientX + 14, y = e.clientY + 16;
  if (x + r.width > innerWidth - 8) x = e.clientX - r.width - 14;
  if (y + r.height > innerHeight - 8) y = e.clientY - r.height - 16;
  dica.style.left = x + "px"; dica.style.top = y + "px";
});
document.addEventListener("focusin", (e) => {
  const alvo = e.target.closest?.("[data-dica]");
  if (!alvo) return;
  dica.innerHTML = alvo.dataset.dica; dica.hidden = false;
  const b = alvo.getBoundingClientRect();
  dica.style.left = Math.min(b.left, innerWidth - 290) + "px"; dica.style.top = b.bottom + 8 + "px";
});
document.addEventListener("focusout", () => (dica.hidden = true));

// ------------------------------------------------------------ fluxo do dinheiro (abertura)
function fluxo(fin, larg) {
  const estreito = larg < 680;
  const W = larg, H = estreito ? 520 : 440;
  const margemTexto = estreito ? 96 : 190;
  const x1 = margemTexto, x2 = W / 2 - 22, x3 = W / 2 + 22, x4 = W - margemTexto;
  const entradas = [
    { nome: "Governo federal", v: fin.transf_uniao },
    { nome: estreito ? "Fundeb e outros" : "Fundeb e outros fundos", v: fin.transf_outras },
    { nome: estreito ? "Impostos locais" : "Impostos de Lagarto", v: fin.tributos_proprios },
    { nome: "Governo do estado", v: fin.transf_estado },
  ];
  const resto = fin.receita_arrecadada - entradas.reduce((s, e) => s + e.v, 0);
  entradas.push({ nome: estreito ? "Outras receitas" : "Empréstimos, obras e outras", v: resto });
  const areas = Object.entries(fin.por_area).slice(0, estreito ? 3 : 5).map(([nome, v]) => ({ nome, v }));
  const outras = fin.despesa_liquidada - areas.reduce((s, a) => s + a.v, 0);
  areas.push({ nome: "Outras áreas", v: outras });

  const gap = 12, topo = 20;
  const altUtil = H - topo * 2;
  const escala = (altUtil - gap * 5) / Math.max(fin.receita_arrecadada, fin.despesa_liquidada);
  let svg = `<svg class="fluxo" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Fluxo do dinheiro da prefeitura: de onde vem e para onde vai">`;
  // posições
  const coloca = (lista) => { let y = topo; lista.forEach((i) => { i.h = Math.max(2, i.v * escala); i.y = y; y += i.h + gap; }); return y - gap; };
  const fimE = coloca(entradas), fimS = coloca(areas);
  // centraliza colunas
  const desloca = (lista, fim) => { const d = (H - (fim - topo)) / 2 - topo; lista.forEach((i) => (i.y += d)); };
  desloca(entradas, fimE); desloca(areas, fimS);
  const centroTot = Math.max(fin.receita_arrecadada, fin.despesa_liquidada) * escala;
  const cy0 = (H - centroTot) / 2;
  let ye = cy0 + (centroTot - fin.receita_arrecadada * escala) / 2, ys = cy0 + (centroTot - fin.despesa_liquidada * escala) / 2;
  // faixa preenchida (forma fechada) para não deformar em telas estreitas
  const fita = (xa, ya, xb, yb, h, cls, dicaTxt) => {
    const cx = (xa + xb) / 2;
    const d = `M${xa},${ya} C${cx},${ya} ${cx},${yb} ${xb},${yb} L${xb},${yb + h} C${cx},${yb + h} ${cx},${ya + h} ${xa},${ya + h} Z`;
    return `<path class="fita ${cls}" tabindex="0" d="${d}" data-dica="${esc(dicaTxt)}"/>`;
  };
  svg += `<g class="revela">`;
  entradas.forEach((e, k) => {
    svg += fita(x1 + 6, e.y, x2, ye, e.h, "entra", `<b>${reais(e.v)}</b><br>${esc(e.nome)} (${pct((100 * e.v) / fin.receita_arrecadada, 0)} do que entrou)`);
    ye += e.h;
  });
  svg += `</g><g class="revela" style="--atraso:.9s">`;
  areas.forEach((a, k) => {
    svg += fita(x3, ys, x4 - 6, a.y, a.h, "sai", `<b>${reais(a.v)}</b><br>${esc(a.nome)} (${pct((100 * a.v) / fin.despesa_liquidada, 0)} do gasto)`);
    ys += a.h;
  });
  svg += `</g>`;
  // rótulos: afasta os que ficariam sobrepostos (faixas finas lado a lado)
  const espaca = (lista) => {
    const passo = 36;
    let ultimo = -Infinity;
    lista.forEach((i) => { i.ty = Math.max(i.y + i.h / 2, ultimo + passo); ultimo = i.ty; });
    const excesso = ultimo + 18 - H;
    if (excesso > 0) lista.forEach((i) => (i.ty -= excesso));
  };
  espaca(entradas); espaca(areas);
  const rot = (x, i, ancora, atraso) => {
    const ty = i.ty;
    return `<g class="surge" style="--atraso:${atraso}s"><rect class="no" x="${ancora === "end" ? x : x - 6}" y="${i.y}" width="6" height="${i.h}" rx="2"/>
      <text class="v" x="${ancora === "end" ? x - 8 : x + 8}" y="${ty - 2}" text-anchor="${ancora}">${reais(i.v)}</text>
      <text x="${ancora === "end" ? x - 8 : x + 8}" y="${ty + 15}" text-anchor="${ancora}">${esc(i.nome)}</text></g>`;
  };
  entradas.forEach((e, k) => (svg += rot(x1 + 6, e, "end", 0.05 + k * 0.06)));
  areas.forEach((a, k) => (svg += rot(x4 - 6, a, "start", 1.2 + k * 0.08)));
  svg += `<g class="surge" style="--atraso:.6s"><rect class="no-centro" x="${x2}" y="${cy0}" width="${x3 - x2}" height="${centroTot}" rx="6"/>
    <text class="centro" x="${W / 2}" y="${cy0 - 10}" text-anchor="middle">Prefeitura</text></g>`;
  return svg + "</svg>";
}

// ------------------------------------------------------------ páginas
const paginas = {};

paginas[""] = () => {
  const f = D.municipio.financas["2025"];
  const pes = D.municipio.pessoal;
  const em = D.emendas_lagarto;
  const bandas = em.pix.filter((p) => /banda/i.test(p.objeto));
  const totalBandas = bandas.reduce((s, p) => s + p.valor, 0);
  const priv = em.privados[0];
  const titulares = D.camara.vereadores.filter((v) => v.titular);
  const menosPresente = [...titulares].sort((a, b) => a.presencas / a.sessoes_devidas - b.presencas / b.sessoes_devidas)[0];
  const deps = D.parlamentares.filter((p) => p.presenca);
  const menosVotou = [...deps].sort((a, b) => a.presenca.votou / a.presenca.votacoes - b.presenca.votou / b.presenca.votacoes)[0];
  const ultimoPes = pes[pes.length - 1];
  const anos = em.por_ano;
  return `
  <section class="abertura">
    <div class="abertura__dentro">
      <h1>Para onde foi o dinheiro de Lagarto em 2025</h1>
      <p class="abertura__linha">A prefeitura recebeu <strong>${reais(f.receita_arrecadada)}</strong> e gastou <strong>${reais(f.despesa_liquidada)}</strong>. Passe o dedo ou o mouse nas faixas para ver cada valor.</p>
      <div id="fluxo"></div>
      <div class="fluxo-legenda"><span>De onde veio</span><span>Em que foi gasto</span></div>
      ${fonte("municipio")}
    </div>
  </section>
  <div class="pagina entrando">
    <section class="bloco" style="margin-top:8px">
      <h2>Principais achados</h2>
      <p class="discreto">Cada achado vem de um registro oficial e leva aos documentos de origem.</p>
      <ul class="destaques">
        ${RES.compras ? `<li class="destaque"><span class="destaque__valor">${reais(RES.compras.valor_atrasado)}</span>
          <h3>Notas de fornecedores vencidas e sem pagamento</h3>
          <p>São ${nf(RES.compras.atrasadas)} notas na fila oficial de pagamento da prefeitura que já passaram do vencimento. <a href="#compras" data-vai-aba="atrasos">Ver quem está esperando</a></p>${fonte("resumo_compras", ["mo_fila"])}</li>
        <li class="destaque"><span class="destaque__valor">${nf(RES.compras.abertas)}</span>
          <h3>Licitações abertas agora</h3>
          <p>Somam ${reais(RES.compras.abertas_valor)} estimados. ${pct(RES.compras.sem_disputa_pct, 0)} das contratações desde ${RES.compras.desde || 2025} foram sem disputa. <a href="#compras">Ver licitações e contratos</a></p>${fonte("resumo_compras", ["pncp"])}</li>` : ""}
        ${RES.parado ? `<li class="destaque"><span class="destaque__valor">${reais(RES.parado.perdido + RES.parado.emendas_canceladas)}</span>
          <h3>Verba federal que Lagarto perdeu</h3>
          <p>Convênios anulados e emendas canceladas. Outros ${reais(RES.parado.sem_conclusao)} foram liberados em ${nf(RES.parado.n_sem_conclusao)} convênios cujo prazo acabou sem conclusão registrada. <a href="#parado">Ver o dinheiro parado</a></p>${fonte("resumo_parado", ["cgu_convenios", "cgu_emendas"])}</li>` : ""}
        <li class="destaque"><span class="destaque__valor">${pct(pes[0].pct)}</span>
          <h3>Gasto com pessoal passou do limite da lei</h3>
          <p>No fim de 2025, salários e encargos consumiram ${pct(pes[0].pct)} da receita. A Lei de Responsabilidade Fiscal permite até 54%. Em ${ultimoPes.periodo.toLowerCase()} estava em ${pct(ultimoPes.pct)}. <a href="#dinheiro">Ver as contas</a></p>${fonte("municipio")}</li>
        <li class="destaque"><span class="destaque__valor">${reais(anos["2026"])}</span>
          <h3>Emendas para Lagarto bateram recorde em 2026</h3>
          <p>Em 2024 foram ${reais(anos["2024"])}. Depois da eleição municipal, mudou quem manda o dinheiro. <a href="#emendas">Ver quem enviou</a></p>${fonte("emendas_lagarto")}</li>
        <li class="destaque"><span class="destaque__valor">${reais(totalBandas)}</span>
          <h3>Emendas pagaram bandas do Festival da Mandioca</h3>
          <p>${bandas.map((b) => esc(b.autor)).join(" e ")} destinaram dinheiro federal para contratar shows em 2026. <a href="#emendas">Ver os planos de uso</a></p>${fonte("emendas_lagarto")}</li>
        <li class="destaque"><span class="destaque__valor">${reais(priv.total)}</span>
          <h3>${esc(priv.nome)} é a empresa de Lagarto que mais recebeu emendas</h3>
          <p>A maior parte veio das emendas de relator, o chamado orçamento secreto, de autoria difícil de rastrear. <a href="#emendas">Ver de onde veio</a></p>${fonte("emendas_lagarto")}</li>
        <li class="destaque"><span class="destaque__valor">${pct((100 * menosPresente.presencas) / menosPresente.sessoes_devidas, 0)}</span>
          <h3>${esc(menosPresente.nome)} teve a menor presença registrada na Câmara</h3>
          <p>Assinou a presença em ${menosPresente.presencas} das ${menosPresente.sessoes_devidas} sessões desde 2025. <a href="#vereadores-${menosPresente.id}">Ver a ficha</a></p>${fonte("camara", ["sapl"])}</li>
        <li class="destaque"><span class="destaque__valor">${pct((100 * menosVotou.presenca.votou) / menosVotou.presenca.votacoes, 0)}</span>
          <h3>${esc(menosVotou.nome)} teve a menor participação nas votações entre os deputados de Sergipe</h3>
          <p>Participou de ${menosVotou.presenca.votou} das ${menosVotou.presenca.votacoes} votações nominais no plenário em 2025 e 2026. <a href="#parlamentares-${menosVotou.id}">Ver a ficha</a></p>${fonte("parlamentares", ["camara_dep"])}</li>
      </ul>
    </section>
  </div>`;
};
paginas[""].depois = () => {
  $$("[data-vai-aba]").forEach((a) => a.addEventListener("click", () => { estado.abaCompras = a.dataset.vaiAba; }));
  const alvo = $("#fluxo");
  const desenha = () => (alvo.innerHTML = fluxo(D.municipio.financas["2025"], alvo.clientWidth));
  desenha();
  let t, w = alvo.clientWidth;
  window.onresize = () => { clearTimeout(t); t = setTimeout(() => { if (Math.abs(alvo.clientWidth - w) > 40) { w = alvo.clientWidth; desenha(); } }, 200); };
};


// ------------------------------------------------------------ detalhes da página de dinheiro
const slugArea = (t) => semAcento(t).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
// botão invisível: o toque vai na linha inteira (gráficos de barra e listas "de cada R$ 100")
const detalheMudo = (id, html, nome) => { FIXOS[id] = html; return `<button type="button" class="abre-lateral abre-lateral--mudo" data-lateral-fixo="${esc(id)}">Ver detalhes de ${esc(nome)}</button>`; };
const outroAno = (ano) => (ano === "2025" ? "2026" : "2025");
const rotAno = (ano) => (ano === "2026" ? "2026 (até outubro)" : ano);
const RECEITAS = {
  "Governo federal": ["transf_uniao", "Repasses do governo federal: Fundo de Participação dos Municípios (FPM), SUS, programas da educação (merenda, transporte escolar) e outros. A maior parte é obrigatória por lei e não depende de pedido político."],
  "Fundeb e outros fundos": ["transf_outras", "Principalmente o Fundeb, fundo da educação básica formado por impostos de estados e municípios e completado pela União. Esse dinheiro só pode ser gasto na educação, e pelo menos 70% dele com salário de profissionais da educação."],
  "Impostos de Lagarto": ["tributos_proprios", "O que a própria prefeitura arrecada: IPTU, ISS (imposto sobre serviços), ITBI (venda de imóveis), taxas e o imposto de renda retido dos servidores municipais."],
  "Impostos pagos em Lagarto": ["tributos_proprios", ""],
  "Governo do estado": ["transf_estado", "Repasses do governo de Sergipe: a parte do município no ICMS, metade do IPVA dos carros emplacados em Lagarto e convênios."],
  "Outras receitas": [null, "Rendimento de aplicações financeiras, serviços cobrados, concessões de serviço público e transferências para obras e equipamentos (receitas de capital)."],
};
RECEITAS["Impostos pagos em Lagarto"][1] = RECEITAS["Impostos de Lagarto"][1];
function valorReceita(f, nome) {
  const k = RECEITAS[nome]?.[0];
  return k ? f[k] : f.receita_arrecadada - f.transf_uniao - f.transf_outras - f.tributos_proprios - f.transf_estado;
}
function detReceita(ano, nome) {
  const f = D.municipio.financas[ano], o = D.municipio.financas[outroAno(ano)], v = valorReceita(f, nome), vo = o ? valorReceita(o, nome) : null;
  return `<p class="simples__frase">${esc(RECEITAS[nome]?.[1] || "")}</p>
    ${frasesDet([`Em ${rotAno(ano)} entraram <b>${reais(v)}</b> por essa via.`, `É <b>R$ ${nf((100 * v) / f.receita_arrecadada, 0)} de cada R$ 100</b> que entraram no caixa.`, `Dá cerca de <b>${porMorador(v)} por morador</b>.`])}
    ${campos([[`Valor em ${rotAno(ano)}`, reaisCheio(v)], ["Parte do total", pct((100 * v) / f.receita_arrecadada)], vo != null ? [`Valor em ${rotAno(outroAno(ano))}`, reaisCheio(vo)] : ["", ""],
      nome === "Outras receitas" && f.concessoes ? ["Das quais, concessões", reaisCheio(f.concessoes)] : ["", ""], nome === "Outras receitas" && f.transf_capital ? ["Transferências de capital", reaisCheio(f.transf_capital)] : ["", ""]])}
    ${fonte("municipio")}`;
}
function detArea(ano, nome) {
  const f = D.municipio.financas[ano], o = D.municipio.financas[outroAno(ano)], v = f.por_area[nome] ?? 0, vo = o?.por_area?.[nome];
  const chave = `area:${ano}:${slugArea(nome)}`;
  return `${frasesDet([`Em ${rotAno(ano)} a prefeitura gastou <b>${reais(v)}</b> com ${esc(nome.toLowerCase())}.`, `É <b>R$ ${nf((100 * v) / f.despesa_liquidada, 0)} de cada R$ 100</b> gastos.`, `Dá cerca de <b>${porMorador(v)} por morador</b>.`,
      nome === "Legislativa" ? "Esta área é a Câmara Municipal, que paga as próprias contas; os pagamentos dela ficam no portal da Câmara." : "", nome === "Encargos Especiais" ? "Encargos especiais são dívidas, juros, precatórios e repasses que não pertencem a uma área específica." : ""])}
    ${campos([[`Gasto em ${rotAno(ano)}`, reaisCheio(v)], ["Parte do gasto total", pct((100 * v) / f.despesa_liquidada)], vo != null ? [`Gasto em ${rotAno(outroAno(ano))}`, reaisCheio(vo)] : ["", ""]])}
    <div data-carrega="${esc(chave)}">${ESQ.envolve(ESQ.titulo() + ESQ.linhas(5))}</div>`;
}
function pintaArea(d) {
  if (!d || d.erro) return `<p class="pequeno discreto">Ainda não há detalhe de pagamentos desta área para esse ano no portal de transparência da prefeitura.</p>`;
  const cnpjPref = D.municipio.cnpj;
  const linhas = d.recebedores.map((r) => {
    const proprio = r.doc.replace(/\D/g, "") === cnpjPref;
    return `<li class="linha-simples"><span class="linha-simples__nome">${esc(proprio ? "A própria prefeitura" : r.nome)}</span><span class="num">${reais(r.valor)}</span>
      <span class="discreto pequeno">${proprio ? "Em geral folha de pagamento e encargos dos servidores" : `CNPJ ${esc(r.doc)}`} · ${nf(r.n)} pagamento${r.n > 1 ? "s" : ""}</span>
      ${r.empresa ? `<a class="pequeno" href="#compras-${esc(r.empresa)}">Ver contratos e pagamentos da empresa ›</a>` : ""}</li>`;
  }).join("");
  const maxMes = Math.max(...Object.values(d.por_mes), 1);
  return `<h3 class="lateral__sub">O que foi pago no portal da prefeitura</h3>
    <p class="pequeno">${reais(d.pago)} em ${nf(d.n)} pagamentos. Esse valor pode ser diferente do gasto acima: aqui só entra o que já saiu do caixa, na data do pagamento.</p>
    <h3 class="lateral__sub">Em quê</h3>
    ${barras(d.despesas, { cor: "barra__fill--azul" })}
    <h3 class="lateral__sub">Quem recebeu mais</h3>
    <ul class="linhas-simples linhas-simples--dentro">${linhas}</ul>
    ${d.pessoas_fisicas ? `<p class="pequeno discreto">Também foram pagos ${reais(d.pessoas_fisicas.valor)} a ${nf(d.pessoas_fisicas.pessoas)} pessoas físicas (nomes e CPFs não são exibidos).</p>` : ""}
    ${d.n_recebedores > d.recebedores.length ? `<p class="pequeno discreto">Ao todo, ${nf(d.n_recebedores)} empresas e órgãos receberam por essa área.</p>` : ""}
    <h3 class="lateral__sub">Mês a mês</h3>
    <div class="meses">${Object.entries(d.por_mes).map(([m, v]) => `<div class="meses__col" data-dica="<b>${reais(v)}</b><br>${MESES[+m - 1]}"><span class="meses__fill" style="height:${(100 * v) / maxMes}%"></span><span class="meses__rot">${MESES[+m - 1]}</span></div>`).join("")}</div>
    ${d.orgaos.length > 1 ? `<h3 class="lateral__sub">Quem pagou</h3>${barras(d.orgaos, { cor: "barra__fill--laranja" })}` : ""}
    ${fonte(`area:${d.ano}:${slugArea(d.area)}`)}`;
}
function carregaDentro(raiz) {
  $$("[data-carrega]", raiz).forEach((el) => {
    const chave = el.dataset.carrega;
    const pinta = () => { if (el.isConnected) { el.innerHTML = pintaArea(DET[chave]); numeraFontes(el.closest(".lateral__corpo, .ficha__corpo") || app); } };
    if (DET[chave]) return pinta();
    documentos([chave]).then((r) => { DET[chave] = r[chave] || null; }).catch(() => { DET[chave] = { erro: true }; })
      .then(() => { pinta(); if (!DET[chave] || DET[chave].erro) delete DET[chave]; });
  });
}
function detPessoal(p) {
  const acima = p.pct > 54, prud = p.pct > 51.3;
  return `${frasesDet([`Em ${esc(p.periodo.toLowerCase())}, a prefeitura gastava <b>${pct(p.pct, 2)}</b> da receita corrente líquida com pessoal: <b>${reais(p.valor)}</b> nos 12 meses anteriores.`,
      acima ? `<span class="texto-critico">Está <b>acima do limite de 54%</b> da Lei de Responsabilidade Fiscal. A prefeitura tem dois quadrimestres para voltar ao limite, cortando ao menos um terço do excesso no primeiro.</span>`
        : prud ? "Está abaixo do limite de 54%, mas acima do limite prudencial de 51,3%: a prefeitura não pode criar cargos, dar aumentos nem fazer horas extras, salvo exceções da lei."
        : "Está abaixo do limite prudencial de 51,3%.",
      "Entram na conta salários, encargos, aposentadorias pagas pelo município e contratos de terceirização que substituem servidores."])}
    ${campos([["Período", esc(p.periodo)], ["Percentual", pct(p.pct, 2)], ["Valor em 12 meses", reaisCheio(p.valor)], ["Limite legal", "54%"], ["Limite prudencial", "51,3%"]])}
    ${fonte("municipio")}`;
}

paginas.dinheiro = () => {
  const anos = ["2025", "2026"];
  const ano = estado.anoDinheiro || "2025";
  const f = D.municipio.financas[ano];
  const repasses = f.transf_uniao + f.transf_estado + f.transf_outras;
  const partes = [
    { nome: "Governo federal", v: f.transf_uniao, c: "var(--s1)" },
    { nome: "Fundeb e outros fundos", v: f.transf_outras, c: "var(--s3)" },
    { nome: "Impostos de Lagarto", v: f.tributos_proprios, c: "var(--s2)" },
    { nome: "Governo do estado", v: f.transf_estado, c: "var(--s4)" },
  ];
  const outrasRec = f.receita_arrecadada - partes.reduce((s, p) => s + p.v, 0);
  partes.push({ nome: "Outras receitas", v: outrasRec, c: "#A3A6A0" });
  const areas = Object.entries(f.por_area).map(([nome, valor]) => ({ nome, valor }));
  const vereadores = D.camara.vereadores.filter((v) => v.titular).length;
  const pes = D.municipio.pessoal;
  const medidor = (p) => {
    const max = 60, pos = (v) => (100 * v) / max;
    return `<li class="medidor">
      <div class="medidor__rotulo"><b>${esc(p.periodo)}</b><span class="num">${pct(p.pct, 2)} · ${reais(p.valor)}</span></div>
      <div class="medidor__trilho" data-dica="<b>${pct(p.pct, 2)}</b> da receita corrente líquida gasta com pessoal">
        <span class="medidor__fill ${p.pct < 54 ? "medidor__fill--atencao" : ""}" style="width:${pos(p.pct)}%"></span>
        <span class="medidor__marca medidor__marca--baixo medidor__marca--esq" style="left:${pos(51.3)}%"><span>Prudencial 51,3%</span></span>
        <span class="medidor__marca medidor__marca--baixo" style="left:${pos(54)}%"><span>Limite 54%</span></span>
      </div>${detalheMudo(`pessoal-${p.periodo}`, detPessoal(p), p.periodo)}</li>`;
  };
  return `<div class="pagina entrando">
    <header><h1>O dinheiro da prefeitura</h1>
      <p>Quanto entrou, de onde veio e em que foi gasto. Os dados são os relatórios oficiais que a prefeitura entrega ao Tesouro Nacional.</p></header>
    <div class="controles" role="group" aria-label="Escolher o ano">
      ${anos.map((a) => `<button class="chip" data-ano="${a}" aria-pressed="${a === ano}">${a}${a === "2026" ? " (até outubro)" : ""}</button>`).join("")}
    </div>
    <div class="cifras">
      ${cifra(reais(f.receita_arrecadada), "Entrou no caixa", "", { v: f.receita_arrecadada, f: "reais" })}
      ${cifra(reais(f.despesa_liquidada), "Foi gasto (serviço entregue)", "cifra--laranja", { v: f.despesa_liquidada, f: "reais" })}
      ${cifra(pct((100 * repasses) / f.receita_arrecadada, 0), "Veio de repasses de outros governos", "", { v: (100 * repasses) / f.receita_arrecadada, f: "pct" })}
      ${f.operacoes_credito ? cifra(reais(f.operacoes_credito), "Entrou como empréstimo", "cifra--critico") : ""}
    </div>
    ${fonte("municipio")}

    <section class="bloco">
      <h2>De onde vem o dinheiro</h2>
      <p>Lagarto depende muito de repasses. Para cada R$ 10 que entram, só cerca de R$ ${nf((10 * f.tributos_proprios) / f.receita_arrecadada, 1)} vêm de impostos cobrados na cidade.</p>
      <div class="pilha" role="img" aria-label="Divisão das receitas">
        ${partes.map((p, k) => `<span style="flex:${p.v};background:${p.c};animation-delay:${k * 0.06}s" data-dica="<b>${reais(p.v)}</b><br>${esc(p.nome)} (${pct((100 * p.v) / f.receita_arrecadada, 0)})"></span>`).join("")}
      </div>
      <ul class="pilha-legenda">${partes.map((p) => `<li><i style="background:${p.c}"></i><span class="pilha-legenda__nome">${esc(p.nome)}</span>: <b class="num">${reais(p.v)}</b>${detalheMudo(`receita-${ano}-${p.nome}`, detReceita(ano, p.nome), p.nome)}</li>`).join("")}</ul>
      <p class="pequeno discreto">Toque numa fonte para entender de onde vem esse dinheiro.</p>
      ${fonte("municipio")}
    </section>

    <section class="bloco">
      <h2>Em que a prefeitura gastou</h2>
      <p>Despesa liquidada por área em ${ano}${ano === "2026" ? " até outubro" : ""}. Liquidada quer dizer que o serviço ou a compra foi entregue e conferido. Toque numa área para ver em que foi gasto e quem recebeu.</p>
      ${barras(areas, { lateral: (i) => detalheMudo(`area-${ano}-${i.nome}`, detArea(ano, i.nome), i.nome), dica: (i) => `<b>${reais(i.valor)}</b><br>${esc(i.nome)}: ${pct((100 * i.valor) / f.despesa_liquidada)} do gasto` })}
      ${fonte("municipio")}
    </section>

    <section class="bloco duas">
      <div>
        <h2>Gasto com pessoal</h2>
        <p>A Lei de Responsabilidade Fiscal limita o gasto da prefeitura com salários a 54% da receita corrente líquida. Acima de 51,3% (limite prudencial), ela já não pode criar cargos nem dar aumentos, salvo exceções.</p>
        <ul class="medidores">${pes.map(medidor).join("")}</ul>
        ${pes[0].pct > 54 ? selo("critico", "Acima do limite legal no fim de 2025") : ""}
        ${fonte("municipio")}
      </div>
      <div>
        <h2>Quanto custa a Câmara</h2>
        <p>A Câmara Municipal gastou ${reais(f.por_area["Legislativa"])} em ${ano}${ano === "2026" ? " até outubro" : ""}.</p>
        <div class="cifras">
          ${cifra(reais(f.por_area["Legislativa"] / vereadores), "Por vereador no período", "cifra--laranja")}
          ${cifra(reais(f.por_area["Legislativa"] / D.municipio.populacao, false).replace(",00", ""), "Por morador de Lagarto")}
        </div>
        ${f.concessoes ? `<h3 style="margin-top:28px">Receita de concessões</h3><p>Entraram ${reais(f.concessoes)} por concessão de serviço público. Vale pedir à prefeitura qual concessão gerou esse valor.</p>` : ""}
        ${f.operacoes_credito ? `<h3 style="margin-top:28px">Empréstimos</h3><p>Em ${ano} entraram ${reais(f.operacoes_credito)} de operações de crédito. A Câmara aprovou as leis 1.228/2025 e 1.293/2026, que autorizam empréstimos. <a href="#leis">Ver as leis</a></p>` : ""}
        ${fonte("municipio")}${fonte("camara", ["sapl"])}
      </div>
    </section>
  </div>`;
};
paginas.dinheiro.depois = () => $$("[data-ano]").forEach((b) => b.addEventListener("click", () => { estado.anoDinheiro = b.dataset.ano; render(true); }));


// ------------------------------------------------------------ detalhes das páginas de leis e emendas
const limpaEmenta = (t) => { let x = String(t || "").trim(); if (/^["“]/.test(x)) x = x.replace(/^["“]\s*/, "").replace(/\s*["”](\.?)\s*$/, "$1").replace(/["”]\.?$/, "."); return x; };
const fmtCnpj = (d) => String(d || "").replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
const autorEmenda = (a) => String(a || "").replace("Sem Informação", "Autor não informado");
function linkPessoa(nome) {
  const n = semAcento(nome);
  const v = (D.camara?.vereadores || []).find((x) => semAcento(x.nome) === n);
  if (v) return `<a href="#vereadores-${v.id}">${esc(nome)}</a>`;
  const p = (D.parlamentares || []).find((x) => semAcento(x.nome) === n);
  return p ? `<a href="#parlamentares-${p.id}">${esc(nome)}</a>` : esc(nome);
}
function detLeiPagina(l) {
  const quem = l.origem === "Prefeitura" ? "O projeto foi enviado pela <b>prefeitura</b> e aprovado pelos vereadores."
    : l.origem === "Não informado" ? "O sistema da Câmara não informa quem propôs esta lei."
    : /mesa diretora/i.test(l.origem) ? "Proposta pela <b>Mesa Diretora</b> da Câmara (presidente e secretários)."
    : `Proposta por <b>${linkPessoa(l.origem)}</b>.`;
  return `<p class="simples__frase">${esc(limpaEmenta(l.ementa))}</p>
    ${frasesDet([`É a <b>${esc(l.titulo)}</b>.`, l.data ? `Publicada em <b>${dataBR(l.data)}</b>.` : "", quem, `Assunto: ${esc(l.tema)}.`])}
    ${linkLinha([[l.url, "Ler o texto da lei (PDF)"]])}`;
}
function detPixPagina(x) {
  const impedido = x.situacao.toLowerCase().startsWith("impedido");
  return `${impedido ? explicaPixImpedido() : ""}<p class="simples__frase">${esc(x.objeto)}</p>
    ${frasesDet([`Emenda Pix de <b>${linkPessoa(x.autor)}</b> em <b>${esc(x.ano)}</b>, no valor de <b>${reais(x.valor)}</b>.`,
      impedido ? "" : `Situação do plano de uso: <b>${esc(x.situacao.toLowerCase())}</b>.`,
      "Na emenda Pix o dinheiro cai direto no caixa da prefeitura, que precisa publicar como vai usar."])}
    ${campos([["Código da emenda", esc(x.emenda)], ["Valor", reaisCheio(x.valor)]])}
    ${/^\d+$/.test(x.emenda || "") ? linkLinha([[`https://portaldatransparencia.gov.br/emendas/detalhe?codigoEmenda=${x.emenda}`, "Ver a emenda no Portal da Transparência"]]) : ""}`;
}
function detPrivado(p) {
  const tipos = Object.entries(p.tipos || {}).sort((a, b) => b[1] - a[1]);
  return `${frasesDet([`<b>${esc(p.nome)}</b> recebeu <b>${reais(p.total)}</b> de emendas parlamentares.`, `${esc(p.natureza)} com sede em Lagarto. A obra ou a compra pode ter sido entregue em outra cidade.`,
      p.tipos?.["Emenda de Relator"] ? `<span class="texto-critico"><b>${reais(p.tipos["Emenda de Relator"])}</b> vieram de emendas de relator (o chamado orçamento secreto), em que os dados públicos não identificam o parlamentar que pediu o dinheiro.</span>` : ""])}
    ${campos([["CNPJ", esc(fmtCnpj(p.cnpj))], ["Total recebido", reaisCheio(p.total)]])}
    <h3 class="lateral__sub">Quem mandou o dinheiro</h3>
    ${barras(p.autores.map((a) => ({ nome: autorEmenda(a.autor), valor: a.valor })), { cor: "barra__fill--azul" })}
    ${tipos.length ? `<h3 class="lateral__sub">Tipo de emenda</h3><ul class="linhas-simples linhas-simples--dentro">${tipos.map(([t, v]) => `<li class="linha-simples"><span class="linha-simples__nome">${esc(t)}</span><span class="num">${reais(v)}</span></li>`).join("")}</ul>` : ""}`;
}

paginas.emendas = () => {
  const em = D.emendas_lagarto;
  const anos = Object.entries(em.por_ano);
  const maxAno = Math.max(...anos.map(([, v]) => v));
  const autores = em.por_autor.map((a) => ({ nome: a.autor.replace("Sem Informação", "Autor não informado"), valor: a.total, anos: a.anos }));
  const filtroAutor = estado.pixAutor || "Todos";
  const autoresPix = ["Todos", ...new Set(em.pix.map((p) => p.autor))];
  const pix = em.pix.filter((p) => filtroAutor === "Todos" || p.autor === filtroAutor);
  return `<div class="pagina entrando">
    <header><h1>Emendas parlamentares: o dinheiro que deputados e senadores mandam para Lagarto</h1>
      <p>Cada deputado federal e senador escolhe para onde vai uma parte do orçamento federal. Aqui está o que foi pago à prefeitura e aos fundos municipais de Lagarto.</p></header>
    <div class="cifras">
      ${cifra(reais(em.total_publico), `Pagos à prefeitura e fundos desde ${em.desde}`, "", { v: em.total_publico, f: "reais" })}
      ${cifra(reais(em.por_ano["2026"]), "Só em 2026", "cifra--laranja", { v: em.por_ano["2026"], f: "reais" })}
      ${cifra(reais(em.total_privado), "Pagos a empresas e entidades sediadas em Lagarto")}
    </div>
    ${fonte("emendas_lagarto")}

    <section class="bloco">
      <h2>Ano a ano</h2>
      <div class="colunas" role="img" aria-label="Emendas pagas por ano">
        ${anos.map(([a, v], k) => `<div class="coluna ${a < "2025" ? "coluna--fraca" : ""}" data-dica="<b>${reais(v)}</b><br>pagos em ${a}"><span class="coluna__valor">${reais(v).replace("R$ ", "")}</span><span class="coluna__fill" style="height:${(100 * v) / maxAno}%;--atraso:${k * 0.05}s"></span></div>`).join("")}
      </div>
      <div class="colunas-anos">${anos.map(([a]) => `<span>${a}</span>`).join("")}</div>
      ${fonte("emendas_lagarto")}
    </section>

    <section class="bloco">
      <h2>Quem mandou o dinheiro</h2>
      <p>Total pago à prefeitura e fundos de Lagarto desde ${em.desde}, por autor da emenda. Passe o mouse para ver ano a ano.</p>
      ${barras(autores, { cor: "barra__fill--laranja", dica: (i) => `<b>${esc(i.nome)}</b><br>` + Object.entries(i.anos).filter(([, v]) => v > 0).map(([a, v]) => `${a}: ${reais(v)}`).join("<br>") })}
      <div class="aviso" style="margin-top:24px"><p>Depois da eleição de 2024, as emendas de Gustinho Ribeiro para Lagarto pararam e as de Fábio Reis, Rogério Carvalho e outros cresceram. Os dados mostram a mudança, não o motivo.</p></div>
      ${fonte("emendas_lagarto")}
    </section>

    <section class="bloco" id="pix">
      <h2>O que foi prometido com as emendas Pix</h2>
      <p>Na emenda Pix (transferência especial), o dinheiro cai direto no caixa da prefeitura. A prefeitura precisa publicar um plano dizendo como vai usar. Estes são os planos de Lagarto.</p>
      <div class="controles controles--rolagem" role="group" aria-label="Filtrar por autor">
        ${autoresPix.map((a) => `<button class="chip" data-pix="${esc(a)}" aria-pressed="${a === filtroAutor}">${esc(a)}</button>`).join("")}
      </div>
      <ul class="itens">${mais(pix, "pix", 15).itens.map((p) => `
        <li class="item"><div class="item__topo"><span class="item__titulo">${esc(p.autor)}, ${p.ano}</span>
          ${p.situacao.toLowerCase().startsWith("impedido") ? selo("critico", "Impedido") : ""}
          <span class="item__valor">${reais(p.valor)}</span></div>
          <p>${esc(p.objeto)}</p>
          <p class="item__meta pequeno discreto"><span class="etiqueta">${esc(p.situacao)}</span>emenda ${esc(p.emenda)}</p>
          ${detalheFixo(`epix-${p.emenda}-${p.valor}`, detPixPagina(p))}</li>`).join("")}</ul>${mais(pix, "pix", 15).botao}
      ${fonte("emendas_lagarto")}
    </section>

    <section class="bloco" id="empresas">
      <h2>Empresas e entidades de Lagarto que receberam emendas</h2>
      <p>Pagamentos feitos a quem tem sede em Lagarto. A obra ou a compra pode ter sido entregue em outra cidade ou estado. Toque numa empresa para ver quem mandou o dinheiro.</p>
      <ul class="itens">${em.privados.map((p) => `
        <li class="item"><div class="item__topo"><span class="item__titulo">${esc(p.nome)}</span>
          <span class="item__valor">${reais(p.total)}</span></div>
          <p class="pequeno">${esc(p.natureza)} · CNPJ ${esc(fmtCnpj(p.cnpj))}</p>
          <p class="item__meta pequeno discreto">Maior autor: ${esc(autorEmenda(p.autores[0]?.autor))}${p.autores.length > 1 ? ` e mais ${p.autores.length - 1}` : ""}${p.tipos?.["Emenda de Relator"] ? ` · ${selo("atencao", "Tem emenda de relator")}` : ""}</p>
          ${detalheFixo(`epriv-${p.cnpj}`, detPrivado(p), "Ver quem mandou")}</li>`).join("")}</ul>
      ${fonte("emendas_lagarto")}
    </section>
  </div>`;
};
paginas.emendas.depois = () => $$("[data-pix]").forEach((b) => b.addEventListener("click", () => {
  estado.pixAutor = b.dataset.pix; zeraPaginas(); render(true); $("#pix").scrollIntoView({ block: "start" });
}));

const ordenacoes = {
  presenca: { rotulo: "Presença", f: (a, b) => b.presencas / b.sessoes_devidas - a.presencas / a.sessoes_devidas },
  proposicoes: { rotulo: "Mais proposições", f: (a, b) => b.total - a.total },
  faltas: { rotulo: "Mais faltas", f: (a, b) => b.faltas - a.faltas },
  votos: { rotulo: "Mais votados", f: (a, b) => (b.votos_2024 || 0) - (a.votos_2024 || 0) },
  nome: { rotulo: "Nome", f: (a, b) => a.nome.localeCompare(b.nome) },
};
paginas.vereadores = () => {
  const ord = estado.ordVer || (PERFIL === "devendo" ? "faltas" : "presenca");
  const vs = [...D.camara.vereadores].sort((a, b) => (b.titular - a.titular) || ordenacoes[ord].f(a, b));
  const tit = vs.filter((v) => v.titular);
  const media = tit.reduce((s, v) => s + v.presencas / v.sessoes_devidas, 0) / tit.length * 100;
  const tipos = Object.entries(D.camara.proposicoes_por_tipo).slice(0, 6).map(([nome, valor]) => ({ nome, valor }));
  return `<div class="pagina entrando">
    <header><h1>Os 17 vereadores de Lagarto</h1>
      <p>Quem comparece às sessões, o que cada um propõe e quantos votos recebeu. Período: janeiro de 2025 até hoje. Toque em um nome para abrir a ficha.</p></header>
    <div class="cifras">
      ${cifra(nf(D.camara.sessoes_realizadas), "Sessões com lista de presença", "", { v: D.camara.sessoes_realizadas, f: "int" })}
      ${cifra(pct(media, 0), "Presença média dos titulares", "cifra--laranja", { v: media, f: "pct" })}
      ${cifra(nf(D.camara.total_proposicoes), "Proposições apresentadas", "", { v: D.camara.total_proposicoes, f: "int" })}
    </div>
    ${fonte("camara", ["sapl"])}
    <div class="controles" role="group" aria-label="Ordenar vereadores">
      ${Object.entries(ordenacoes).map(([k, o]) => `<button class="chip" data-ord="${k}" aria-pressed="${k === ord}">${o.rotulo}</button>`).join("")}
    </div>
    <ul class="pessoas">${vs.map((v) => {
      const p = (100 * v.presencas) / v.sessoes_devidas;
      return `<li class="pessoa" tabindex="0" role="link" data-abre="#vereadores-${v.id}" aria-label="Abrir ficha de ${esc(v.nome)}">
        ${rosto(v.nome, fotoVer(v))}
        <div><div class="pessoa__nome">${esc(v.nome)}</div>
          <div class="pessoa__info">${esc(v.partido || "Sem partido")}${v.titular ? "" : " · suplente, exerceu por pouco tempo"}${v.afastamento ? ` · afastamento: ${esc(v.afastamento.toLowerCase())}` : ""}</div></div>
        <div class="pessoa__dados">
          <div class="pessoa__dado" data-dica="Presente em <b>${v.presencas}</b> de ${v.sessoes_devidas} sessões"><b>${pct(p, 0)}</b><span>presença</span>
            <div class="presenca-mini"><i class="${p < 75 ? "baixa" : p < 90 ? "media" : ""}" style="width:${p}%"></i></div></div>
          <div class="pessoa__dado"><b>${v.total}</b><span>proposições</span></div>
          <div class="pessoa__dado"><b>${nf(v.votos_2024 || 0)}</b><span>votos em 2024</span></div>
        </div></li>`;
    }).join("")}</ul>
    ${fonte("camara")}

    <section class="bloco duas">
      <div><h2>O que a Câmara mais faz</h2>
        <p>A maior parte do trabalho são indicações: pedidos ao prefeito, como consertar uma rua ou reformar uma quadra. A indicação não obriga a prefeitura a nada.</p>
        ${barras(tipos, { formato: (v) => nf(v) })}${fonte("camara", ["sapl"])}</div>
      <div><h2>Como medimos a presença</h2>
        <p>Contamos as sessões ordinárias, extraordinárias e solenes desde janeiro de 2025 que têm lista de presença no sistema da Câmara (SAPL). O vereador conta como presente se assinou a lista da sessão ou da ordem do dia.</p>
        <p>Falta justificada é a ausência que o vereador explicou formalmente. Algumas sessões podem ter sido registradas de forma incompleta pela Câmara.</p></div>
    </section>
  </div>`;
};
paginas.vereadores.depois = () => $$("[data-ord]").forEach((b) => b.addEventListener("click", () => { estado.ordVer = b.dataset.ord; render(true); }));

paginas.parlamentares = () => {
  const ps = D.parlamentares;
  const deps = ps.filter((p) => p.presenca), sens = ps.filter((p) => !p.presenca);
  const linha = (p) => {
    const e = p.emendas || {};
    const pres = p.presenca ? (100 * p.presenca.votou) / p.presenca.votacoes : null;
    return `<li class="pessoa" tabindex="0" role="link" data-abre="#parlamentares-${p.id}" aria-label="Abrir ficha de ${esc(p.nome)}">
      ${rosto(p.nome, p.foto)}
      <div><div class="pessoa__nome">${esc(p.nome)}</div><div class="pessoa__info">${esc(p.cargo)} · ${esc(p.partido)}</div>
        ${verbaDesde(p) ? `<div class="pessoa__verba">${selo(verbaDesde(p).tipo, verbaDesde(p).curto)}</div>` : ""}</div>
      <div class="pessoa__dados">
        <div class="pessoa__dado"><b>${reais(e.pago_total)}</b><span>em emendas, 2023–26</span></div>
        <div class="pessoa__dado"><b>${reais(e.lagarto)}</b><span>para Lagarto</span></div>
        ${pres != null ? `<div class="pessoa__dado" data-dica="Votou em <b>${p.presenca.votou}</b> de ${p.presenca.votacoes} votações nominais"><b>${pct(pres, 0)}</b><span>votações</span>
          <div class="presenca-mini"><i class="${pres < 75 ? "baixa" : pres < 90 ? "media" : ""}" style="width:${pres}%"></i></div></div>` : ""}
      </div></li>`;
  };
  const paraLagarto = [...ps].filter((p) => p.emendas).sort((a, b) => b.emendas.lagarto - a.emendas.lagarto).map((p) => ({ nome: p.nome, valor: p.emendas.lagarto, p }));
  return `<div class="pagina entrando">
    <header><h1>Deputados federais e senadores de Sergipe</h1>
      <p>Para onde cada um mandou o dinheiro das emendas, em todo o Brasil, quanto gastou do gabinete e se compareceu às votações. Toque em um nome para abrir a ficha.</p></header>
    <h2>Deputados federais</h2>
    <ul class="pessoas">${deps.map(linha).join("")}</ul>
    <h2 style="margin-top:40px">Senadores</h2>
    <ul class="pessoas">${sens.map(linha).join("")}</ul>
    ${fonte("parlamentares", ["camara_dep", "cgu_emendas"])}
    <section class="bloco">
      <h2>Quem mais mandou dinheiro para Lagarto</h2>
      <p>Emendas pagas a órgãos e entidades de Lagarto entre 2023 e 2026.</p>
      ${barras(paraLagarto, { cor: "barra__fill--laranja", dica: (i) => `<b>${reais(i.valor)}</b> para Lagarto<br>${pct(i.p.emendas.pct_lagarto)} de tudo que ${esc(i.nome)} pagou em emendas` })}
      ${fonte("parlamentares", ["cgu_emendas"])}
    </section>
  </div>`;
};

paginas.leis = () => {
  const temas = ["Todos", ...new Set(D.camara.leis.map((l) => l.tema))];
  const tema = estado.tema || "Todos", origem = estado.origem || "Todas", q = (estado.busca || "").toLowerCase();
  const leis = D.camara.leis.filter((l) => (tema === "Todos" || l.tema === tema)
    && (origem === "Todas" || (origem === "Prefeitura" ? l.origem === "Prefeitura" : !["Prefeitura", "Não informado"].includes(l.origem)))
    && (!q || casaBusca(l.ementa + " " + l.titulo + " " + l.origem + " " + l.tema, q)));
  const contTema = (t) => D.camara.leis.filter((l) => t === "Todos" || l.tema === t).length;
  return `<div class="pagina entrando">
    <header><h1>Leis aprovadas desde 2025</h1>
      <p>Leis ordinárias e complementares publicadas, com quem propôs. Busque por assunto ou nome.</p></header>
    <div class="controles"><input class="busca" data-busca="busca" type="search" placeholder="Buscar: saúde, IPTU, nome do vereador…" value="${esc(estado.busca || "")}" aria-label="Buscar leis"></div>
    <div class="controles" role="group" aria-label="Filtrar por tema">${temas.map((t) => `<button class="chip" data-tema="${esc(t)}" aria-pressed="${t === tema}">${esc(t)} <span class="discreto">${contTema(t)}</span></button>`).join("")}</div>
    <div class="controles" role="group" aria-label="Filtrar por quem propôs">${["Todas", "Prefeitura", "Vereadores"].map((o) => `<button class="chip" data-origem="${o}" aria-pressed="${o === origem}">${o === "Todas" ? "Qualquer autor" : "Proposta por: " + o.toLowerCase()}</button>`).join("")}</div>
    ${fonte("camara", ["sapl"])}
    <p class="discreto" id="conta-leis">${leis.length} ${leis.length === 1 ? "lei" : "leis"}</p>
    <ul class="itens" id="lista-leis">${mais(leis, "leis", 20).itens.map((l) => `
      <li class="item"><div class="item__topo"><a class="item__titulo" href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.titulo)}</a>
        ${selo("neutro", esc(l.tema))}</div>
        <p>${esc(limpaEmenta(l.ementa))}</p>
        <p class="pequeno">Proposta por: ${esc(l.origem)}${l.data ? ` · ${dataBR(l.data)}` : ""}</p>
        ${detalheFixo(`plei-${l.titulo}`, detLeiPagina(l))}</li>`).join("") || `<li class="item"><p>Nenhuma lei encontrada. Tente outra palavra ou limpe os filtros.</p></li>`}</ul>
    ${mais(leis, "leis", 20).botao}
  </div>`;
};
paginas.leis.depois = () => {
  $$("[data-tema]").forEach((b) => b.addEventListener("click", () => { estado.tema = b.dataset.tema; zeraPaginas(); render(true); }));
  $$("[data-origem]").forEach((b) => b.addEventListener("click", () => { estado.origem = b.dataset.origem; zeraPaginas(); render(true); }));
  ligaBusca("busca");
};


// ------------------------------------------------------------ detalhes da página de eleições
function pessoaDoSite(nome, cargo) {
  const n = semAcento(nome);
  if (/vereador/i.test(cargo)) {
    const v = (D.camara?.vereadores || []).find((x) => semAcento(x.nome) === n);
    return v ? { href: `#vereadores-${v.id}`, rot: "Ver a ficha do vereador" } : null;
  }
  const p = (D.parlamentares || []).find((x) => semAcento(x.nome) === n);
  return p ? { href: `#parlamentares-${p.id}`, rot: "Ver a ficha do parlamentar", p } : null;
}
function explicaSituacao(s, cargo) {
  const t = semAcento(s);
  if (/nao eleit/.test(t)) return "Não foi eleito(a).";
  if (/media/.test(t)) return "Eleito(a) pelas sobras (média): o partido conquistou a vaga na divisão das cadeiras que sobraram.";
  if (/qp/.test(t)) return "Eleito(a) por quociente partidário: o partido teve votos suficientes para a vaga.";
  if (/eleit/.test(t)) return "Eleito(a).";
  if (/suplente/.test(t)) return "Ficou como suplente: assume se alguém eleito do partido ou federação sair do cargo.";
  if (/2. turno/.test(t)) return "Foi para o segundo turno.";
  if (/nao eleit/.test(t)) return "Não foi eleito(a).";
  return s ? `Situação no TSE: ${esc(s.toLowerCase())}.` : "";
}
function detCandidato(ano, c, x, pos) {
  const lista = c.candidatos, perc = (100 * x.votos) / c.total;
  const acima = lista[pos - 1], abaixo = lista[pos + 1];
  const outros = Object.entries(D.eleicoes).filter(([a]) => a !== ano).flatMap(([a, E]) => Object.values(E).flatMap((cc) => cc.candidatos.filter((y) => semAcento(y.nome) === semAcento(x.nome) && y.partido === x.partido).map((y) => ({ a, cc, y }))));
  const site = pessoaDoSite(x.nome, c.cargo);
  const vt = site?.p?.votos?.[ano];
  return `${frasesDet([`Teve <b>${nf(x.votos)} votos em Lagarto</b> para ${esc(c.cargo.toLowerCase())}${c.turno === 2 ? " no 2º turno" : ""} em ${ano}.`,
      `Ficou em <b>${pos + 1}º lugar</b> na cidade, com <b>${pct(perc)}</b> dos votos nominais.`,
      perc >= 1 ? `Isso dá cerca de <b>${nf(perc, 0)} de cada 100 eleitores</b> de Lagarto que votaram em alguém para esse cargo.` : "",
      explicaSituacao(x.situacao, c.cargo),
      vt && vt.total ? `No total, teve ${nf(vt.total)} votos; <b>${pct((100 * vt.lagarto) / vt.total)}</b> deles vieram de Lagarto.` : ""])}
    ${campos([["Partido", esc(x.partido)], ["Votos em Lagarto", nf(x.votos)], ["Parte dos votos", pct(perc, 2)], ["Posição em Lagarto", `${pos + 1}º de ${nf(lista.length)}`],
      acima ? [`Atrás de ${acima.nome}`, `${nf(acima.votos - x.votos)} votos`] : ["", ""], abaixo ? [`À frente de ${abaixo.nome}`, `${nf(x.votos - abaixo.votos)} votos`] : ["", ""], ["Situação", esc(situacao(x.situacao || ""))]])}
    ${outros.length ? `<h3 class="lateral__sub">Em outras eleições em Lagarto</h3><ul class="linhas-simples linhas-simples--dentro">${outros.map(({ a, cc, y }) => `<li class="linha-simples"><span class="linha-simples__nome">${a} · ${esc(cc.cargo)}${cc.turno === 2 ? " (2º turno)" : ""}</span><span class="num">${nf(y.votos)}</span><span class="discreto pequeno">${pct((100 * y.votos) / cc.total)} dos votos · ${esc(situacao(y.situacao || ""))}</span></li>`).join("")}</ul>` : ""}
    ${site ? `<p class="links-det"><a href="${site.href}">${site.rot} ›</a></p>` : ""}`;
}

paginas.eleicoes = () => {
  const ano = estado.anoEleicao || "2026";
  const E = D.eleicoes[ano];
  const ordem = ["Prefeito|1", "Vereador|1", "Governador|1", "Governador|2", "Senador|1", "Deputado Federal|1", "Deputado Estadual|1"];
  const blocos = ordem.filter((k) => E[k]).map((k) => {
    const c = E[k];
    return `<div><h3>${esc(c.cargo)}${c.turno === 2 ? " (2º turno)" : ""}</h3>
      <p class="discreto pequeno">${nf(c.total)} votos nominais em Lagarto</p>
      ${barras(c.candidatos.map((x, pos) => ({ nome: `${x.nome} (${x.partido})`, valor: x.votos, cor: /^eleit/i.test(x.situacao) ? "" : "barra__fill--azul", x, pos })),
        { formato: (v) => pct((100 * v) / c.total), lateral: (i) => detalheMudo(`cand-${ano}-${k}-${i.pos}`, detCandidato(ano, c, i.x, i.pos), i.nome), dica: (i) => `<b>${nf(i.valor)} votos</b><br>${esc(situacao(i.x.situacao))}` })}</div>`;
  });
  return `<div class="pagina entrando">
    <header><h1>Em quem Lagarto votou</h1><p>Votos dados em Lagarto em cada eleição. Verde: eleito. Azul: não eleito ou suplente. Toque num candidato para ver os detalhes.</p></header>
    <div class="controles" role="group" aria-label="Escolher eleição">${["2026", "2024", "2022"].map((a) => `<button class="chip" data-eleicao="${a}" aria-pressed="${a === ano}">${a}</button>`).join("")}</div>
    ${fonte("eleicoes")}
    <div class="duas">${blocos.join("")}</div>
  </div>`;
};
paginas.eleicoes.depois = () => $$("[data-eleicao]").forEach((b) => b.addEventListener("click", () => { estado.anoEleicao = b.dataset.eleicao; render(true); }));

paginas.sobre = () => {
  const F = pronto("fontes", "fontes_situacao?select=id,nome,orgao,url,descricao,ultima_extracao&order=nome");
  const lista = !F ? ESQ.envolve(ESQ.itens(8), "Carregando as fontes") : F.erro ? `<p>Não foi possível consultar a lista de fontes no banco.</p>`
    : `<ul class="itens">${F.map((f) => `<li class="item"><a class="item__titulo" href="${esc(f.url)}" target="_blank" rel="noopener">${esc(f.nome)}</a>
      <p class="pequeno">${esc(f.orgao)}${f.descricao ? ` · ${esc(f.descricao)}` : ""}</p>
      <p class="pequeno discreto">${f.ultima_extracao ? `Última extração: ${quandoHora(f.ultima_extracao)}` : "Ainda não extraído"}</p></li>`).join("")}</ul>`;
  return `<div class="pagina entrando">
  <header><h1>De onde vêm os dados</h1><p>Tudo aqui vem de fontes oficiais e públicas. Cada dado é extraído da fonte, guardado no banco do site com a data da extração e só então publicado. Em cada bloco do site aparece a fonte e quando ela foi extraída.</p></header>
  <div class="duas">
    <section><h2>Fontes</h2>${lista}</section>
    <section><h2>Como ler</h2>
      <p><b>Emenda paga</b> é o dinheiro que de fato saiu do governo federal. O valor prometido (empenhado) costuma ser maior.</p>
      <p><b>Favorecido em Lagarto</b> é quem recebeu o pagamento e tem sede na cidade. A obra pode ter sido feita em outro lugar.</p>
      <p><b>Brasília</b> nos destinos dos parlamentares é a sede de órgãos federais e empresas que receberam o dinheiro, não o lugar onde ele foi gasto.</p>
      <p><b>Pagamento atrasado</b>: nota na fila oficial de pagamento com vencimento já passado e sem registro de pagamento. Notas com pagamento correspondente no portal de despesas são tratadas como pagas.</p>
      <p><b>Cruzamento empresa × contrato × pagamento</b>: ligamos pelo CNPJ e pelo número da licitação citado no pagamento. A prefeitura não publica a execução física dos serviços; a situação vem da vigência e dos pagamentos.</p>
      <p><b>Prazo encerrado sem conclusão</b>: convênio federal com vigência vencida e situação ainda "normal" ou "em execução" no Portal da Transparência.</p>
      <p><b>Presença dos deputados</b>: contamos as sessões deliberativas do plenário e as votações nominais desde o primeiro voto do deputado no mandato atual.</p>
      <p><b>Data de extração</b>: quando o site baixou o dado da fonte oficial. O dado pode ter sido publicado pela fonte antes disso; mudanças feitas na fonte depois dessa data só aparecem na próxima extração.</p>
      <div class="aviso"><p>Os números mostram fatos registrados, não acusações. Um padrão que chama atenção é um ponto a investigar. Para cobrar explicações, use o pedido de acesso à informação (e-SIC) da prefeitura ou da Câmara.</p></div>
    </section>
  </div>
</div>`;
};

// ------------------------------------------------------------ dados carregados sob demanda
const extra = {};
// nome: chave do documento no banco; caminho: consulta própria (ex.: a lista de fontes)
function carrega(nome, caminho) {
  if (extra[nome]) return extra[nome];
  const busca = caminho ? consulta(caminho) : documentos([nome]).then((d) => { if (!(nome in d)) throw new Error("ausente"); return d[nome]; });
  extra[nome] = busca.then((d) => { extra[nome] = d; render(true); return d; })
    .catch(() => { extra[nome] = { erro: true }; render(true); });
  return null;
}
const pronto = (nome, caminho) => (extra[nome] && !(extra[nome] instanceof Promise) ? extra[nome] : (carrega(nome, caminho), null));
const esperando = (rota) => esqueletoPagina(rota);
const falhou = (doc) => `<div class="pagina"><h1>Não foi possível carregar</h1><p>O documento "${esc(doc)}" não veio do banco de dados. Tente de novo em alguns minutos.</p></div>`;

const reaisCheio = (v) => "R$ " + nf(v, 2);
const dias = (n) => (n === 1 ? "1 dia" : `${nf(n)} dias`);
const semAcento = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const frase = (s) => { s = String(s || "").trim(); return s === s.toUpperCase() ? s.charAt(0) + s.slice(1).toLowerCase() : s; };

// régua: quanto de um total já aconteceu (pago, liberado…)
function regua(parte, total, { rotulo = "pago", cls = "" } = {}) {
  const p = total > 0 ? Math.min(100, (100 * parte) / total) : 0;
  return `<div class="regua ${cls}" data-dica="<b>${reais(parte)}</b> ${rotulo} de ${reais(total)} (${pct(p, 0)})">
    <span class="regua__fill" style="width:${p}%"></span><span class="regua__txt num">${pct(p, 0)} ${rotulo}</span></div>`;
}
// ------------------------------------------------------------ paginação
// números das páginas: 1 … 4 5 6 … 20 (sempre a primeira, a última e duas em volta da atual)
function numerosPagina(atual, total) {
  const ns = [...new Set([1, total, atual - 1, atual, atual + 1].filter((n) => n >= 1 && n <= total))].sort((a, b) => a - b);
  const out = [];
  ns.forEach((n, k) => { if (k && n - ns[k - 1] > 1) out.push(n - ns[k - 1] === 2 ? n - 1 : null); out.push(n); });
  return out;
}
// barra de paginação; attr é o atributo dos botões (data-pag para listas da página, data-fp dentro de filtráveis)
function barraPaginas(atual, total, n, passo, attr, chave = "") {
  if (total <= 1) return n ? `<p class="paginacao__conta discreto pequeno">${nf(n)} ${n === 1 ? "item" : "itens"}</p>` : "";
  const b = (pg, rot, extra = "") => `<button type="button" class="paginacao__botao ${extra}" ${attr}="${pg}" ${chave ? `data-chave="${chave}"` : ""} ${pg === atual && !extra ? 'aria-current="page"' : ""} aria-label="${extra ? rot.replace(/[‹›]/g, "").trim() : "Página " + pg}" ${pg < 1 || pg > total ? "disabled" : ""}>${rot}</button>`;
  const ini = (atual - 1) * passo + 1, fim = Math.min(n, atual * passo);
  return `<nav class="paginacao" aria-label="Páginas">
    ${b(atual - 1, "‹ Anterior", "paginacao__seta")}
    <span class="paginacao__numeros">${numerosPagina(atual, total).map((x) => (x == null ? `<span class="paginacao__reticencias" aria-hidden="true">…</span>` : b(x, nf(x)))).join("")}</span>
    ${b(atual + 1, "Próxima ›", "paginacao__seta")}
    <span class="paginacao__conta discreto pequeno">${nf(ini)}–${nf(fim)} de ${nf(n)}</span>
  </nav>`;
}
// lista da página dividida em páginas; o número da página fica em estado.pag (volta para a 1 a cada busca ou filtro)
function mais(lista, chave, passo = 30) {
  estado.pag = estado.pag || {};
  const total = Math.max(1, Math.ceil(lista.length / passo));
  const atual = Math.min(Math.max(1, estado.pag[chave] || 1), total);
  return { itens: lista.slice((atual - 1) * passo, atual * passo), botao: `<div class="paginado" data-paginado="${chave}">${barraPaginas(atual, total, lista.length, passo, "data-pag", chave)}</div>` };
}
const zeraPaginas = () => { estado.pag = {}; };
function ligaMais() {
  $$("[data-pag]").forEach((b) => b.addEventListener("click", () => {
    const chave = b.dataset.chave;
    estado.pag = estado.pag || {};
    estado.pag[chave] = +b.dataset.pag;
    render(true);
    // volta ao começo da lista (o elemento logo antes da barra)
    const caixa = $(`[data-paginado="${chave}"]`);
    const lista = caixa?.previousElementSibling || caixa;
    if (lista) window.scrollTo({ top: lista.getBoundingClientRect().top + scrollY - 90, behavior: "auto" });
  }));
}
// ------------------------------------------------------------ busca por palavras (qualquer ordem, sem acento, com sinônimos)
const PALAVRAS_VAZIAS = new Set(["de", "da", "do", "das", "dos", "e", "a", "o", "as", "os", "para", "pra", "em", "no", "na", "nos", "nas", "com", "por", "um", "uma"]);
const SINONIMOS = [
  ["software", "sofware", "softwares", "aplicativo", "saas", "programa de computador", "licenca de uso", "plataforma digital", "sistema de gest", "sistema de gerenc",
    "sistema de informatica", "sistema de controle", "sistema informatizado", "tecnologia da informacao"],
  ["desenvolvimento", "desenvolver", "criacao", "implantacao", "implementacao", "elaboracao"],
  ["obra", "obras", "construcao", "reforma", "ampliacao", "pavimentacao", "engenharia"],
  ["remedio", "remedios", "medicamento", "medicamentos", "farmacia"],
  ["merenda", "alimentacao escolar", "genero alimenticio", "generos alimenticios"],
  ["carro", "carros", "veiculo", "veiculos", "automovel"],
  ["computador", "computadores", "informatica", "notebook"],
  ["show", "shows", "artistico", "artisticos", "evento", "eventos", "festa"],
  ["lixo", "residuos", "coleta", "limpeza urbana"],
  ["escola", "escolas", "escolar", "educacao", "ensino"],
  ["saude", "hospital", "posto", "ubs", "medico"],
];
function termosBusca(consulta) {
  return semAcento(consulta).split(/[^a-z0-9]+/).filter((w) => w && !PALAVRAS_VAZIAS.has(w))
    .map((w) => SINONIMOS.find((g) => g.includes(w)) || [w]);
}
// true se cada palavra da consulta (ou um sinônimo dela) aparece no texto
function casaBusca(texto, consulta) {
  const t = " " + semAcento(texto).replace(/[^a-z0-9]+/g, " "), termos = termosBusca(consulta);
  return termos.every((alts) => alts.some((a) => t.includes(" " + a)));  // começo de palavra: "escola" acha "escolar"
}
// caixa "Procurar uma compra" (as duas versões): contratos e licitações por assunto, empresa ou número
function procurarCompras(C) {
  const qS = estado.buscaSimples || "";
  const achados = qS.trim().length >= 3 ? [
    ...C.contratos.filter((c) => casaBusca(`${c.fornecedor} ${c.objeto} ${c.numero}`, qS)).map((c) => ({ tipo: "Contrato", data: c.assinatura, objeto: c.objeto, valor: c.valor, info: `${esc(c.fornecedor)} · ${esc(c.status.toLowerCase())} · já pago ${reais(c.pago)}`, det: c.det && "contrato:" + c.det })),
    ...C.licitacoes.filter((l) => casaBusca(textoLicitacao(C, l), qS) && !C.contratos.some((c) => c.lic_url === l.url && casaBusca(`${c.fornecedor} ${c.objeto}`, qS)))
      .map((l) => ({ tipo: "Licitação", data: l.publicada, objeto: l.objeto, valor: l.homologado || l.estimado, info: `${esc(l.modalidade)} nº ${esc(l.numero)} · ${esc(l.situacao.toLowerCase())}${quemVenceu(l, { curto: true }) ? "<br>" + quemVenceu(l, { curto: true }) : ""}`, det: l.det && "lic:" + l.det })),
  ].sort((a, b) => (b.data || "").localeCompare(a.data || "")) : [];
  return `<section class="bloco" id="procurar"><h2>Procurar uma compra</h2><p>Escreva o que procura, em qualquer ordem: um assunto (software, merenda, reforma de escola), o nome de uma empresa ou o número.</p>
    <div class="controles"><input class="busca" data-busca="buscaSimples" type="search" placeholder="Ex.: desenvolvimento de software" value="${esc(qS)}" aria-label="Procurar uma compra"></div>
    ${qS.trim().length >= 3 ? (achados.length ? `<p class="discreto pequeno">${nf(achados.length)} ${achados.length === 1 ? "resultado" : "resultados"}${achados.length > 15 ? ", dos mais recentes para os mais antigos" : ""}.</p>
      <ul class="linhas-simples">${mais(achados, "procurar", 15).itens.map((a) => `<li class="linha-simples"><span class="linha-simples__nome">${esc(frase(a.objeto).slice(0, 150))}${a.objeto.length > 150 ? "…" : ""}</span><span class="num">${reais(a.valor)}</span><span class="discreto pequeno"><b>${a.tipo}</b>${a.data ? " de " + dataBR(a.data) : ""} · ${a.info}</span><div class="linha-simples__det">${detalhe(a.det)}</div></li>`).join("")}</ul>${mais(achados, "procurar", 15).botao}`
      : `<p>Nada encontrado com essas palavras. Tente outra palavra, mais curta ou mais geral.</p>`) : qS.trim() ? `<p class="discreto pequeno">Escreva pelo menos 3 letras.</p>` : ""}
    ${fonte("compras", ["pncp"])}</section>`;
}
const textoLicitacao = (C, l) => `${l.objeto} ${l.numero} ${l.modalidade} ${l.orgao || ""} ${C.contratos.filter((c) => c.lic_url === l.url).map((c) => c.fornecedor).join(" ")} ${(l.vencedores || []).map((v) => v.nome).join(" ")}`;
// a busca atualiza a página sem trocar a caixa de texto: o teclado do celular
// (que escreve a palavra "em composição") não perde o que está sendo digitado
let buscaViva = null;
function ligaBusca(chave) {
  const busca = $(`.busca[data-busca="${chave}"]`);
  if (!busca || busca.dataset.ligada) return;
  busca.dataset.ligada = "1";
  let t;
  const aplica = () => { clearTimeout(t); if (estado[chave] === busca.value) return; estado[chave] = busca.value; zeraPaginas(); buscaViva = busca; try { render(true); } finally { buscaViva = null; } };
  busca.addEventListener("input", () => { clearTimeout(t); t = setTimeout(aplica, 300); });
  busca.addEventListener("search", aplica);
  busca.addEventListener("change", aplica);
  busca.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); aplica(); } });
}
// troca o conteúdo de "velho" pelo de "novo", mantendo no lugar o caminho até "alvo"
function trocaMantendo(velho, novo, alvo, alvoNovo) {
  const fv = [...velho.childNodes].find((n) => n.contains(alvo));
  const fn = [...novo.childNodes].find((n) => n.contains(alvoNovo));
  let antes = true;
  [...velho.childNodes].forEach((n) => { if (n !== fv) n.remove(); });
  [...novo.childNodes].forEach((n) => { if (n === fn) { antes = false; return; } velho.insertBefore(n, antes ? fv : null); });
  [...fn.attributes].forEach((a) => { if (a.name !== "value" && fv.getAttribute(a.name) !== a.value) fv.setAttribute(a.name, a.value); });
  if (fv !== alvo) trocaMantendo(fv, fn, alvo, alvoNovo);
}
function ligaChips(attr, chave, alvo) {
  $$(`[data-${attr}]`).forEach((b) => b.addEventListener("click", () => { estado[chave] = b.dataset[attr]; zeraPaginas(); if (chave === "abaCompras") marcaAbaNoEndereco(b.dataset[attr]); render(true); if (alvo) $(alvo)?.scrollIntoView({ block: "start" }); }));
}

// ------------------------------------------------------------ esqueletos de carregamento (shimmer no formato final)
const ESQ = {
  l: (w = "100%", h = ".95em", m = "") => `<span class="esq" style="width:${w};height:${h};${m}"></span>`,
  texto(n = 3, h = ".95em") { const ws = ["96%", "88%", "92%", "70%", "84%", "60%"]; return `<div class="esq-pilha">${Array.from({ length: n }, (_, k) => ESQ.l(k === n - 1 ? "58%" : ws[k % ws.length], h)).join("")}</div>`; },
  cabeca: (simples) => `<header class="${simples ? "simples__topo" : ""}">${ESQ.l("62%", simples ? "2.2rem" : "2.4rem", "margin-bottom:14px")}${ESQ.texto(2, "1.05em")}</header>`,
  cifras: (n = 3) => `<div class="cifras">${Array.from({ length: n }, () => `<div class="cifra">${ESQ.l("70%", "2rem", "margin-bottom:8px")}${ESQ.l("85%", ".8em")}</div>`).join("")}</div>`,
  chips: (n = 4) => `<div class="controles">${Array.from({ length: n }, (_, k) => ESQ.l(`${70 + (k % 3) * 22}px`, "36px", "border-radius:999px")).join("")}</div>`,
  itens: (n = 5) => `<ul class="itens">${Array.from({ length: n }, (_, k) => `<li class="item"><div class="item__topo">${ESQ.l(`${44 + (k % 3) * 12}%`, "1.1em")}${ESQ.l("16%", "1.1em", "margin-left:auto")}</div>${ESQ.l("92%", ".9em")}${ESQ.l("48%", ".75em")}</li>`).join("")}</ul>`,
  respostas: (n = 4, duas) => `<ul class="respostas ${duas ? "respostas--duas" : ""}">${Array.from({ length: n }, () => `<li class="resposta">${ESQ.l("78%", "1.1em")}${ESQ.l("52%", "2.3rem", "margin:6px 0")}${ESQ.texto(3)}${ESQ.l("30%", "1em", "margin-top:6px")}</li>`).join("")}</ul>`,
  cartoes: (n = 6) => `<ul class="cartoes">${Array.from({ length: n }, () => `<li class="cartao-pessoa"><div class="cartao-pessoa__topo">${ESQ.l("46px", "46px", "border-radius:50%;flex:none")}<div style="flex:1">${ESQ.l("70%", "1.1em", "margin-bottom:6px")}${ESQ.l("30%", ".8em")}</div></div>${ESQ.l("40%", "1.8rem")}${ESQ.texto(2)}</li>`).join("")}</ul>`,
  linhas: (n = 5) => `<ul class="linhas-simples">${Array.from({ length: n }, (_, k) => `<li class="linha-simples">${ESQ.l(`${70 + (k % 3) * 9}%`, "1.05em")}${ESQ.l("74px", "1.1em", "justify-self:end")}${ESQ.l("55%", ".8em", "grid-column:1/-1")}</li>`).join("")}</ul>`,
  pessoas: (n = 6) => `<ul class="pessoas">${Array.from({ length: n }, () => `<li class="pessoa">${ESQ.l("46px", "46px", "border-radius:50%")}<div>${ESQ.l("60%", "1.1em", "margin-bottom:6px")}${ESQ.l("40%", ".8em")}</div><div class="pessoa__dados">${ESQ.l("60px", "2rem")}${ESQ.l("60px", "2rem")}</div></li>`).join("")}</ul>`,
  campos: (n = 6) => `<dl class="campos">${Array.from({ length: n }, () => `<div>${ESQ.l("50%", ".7em", "margin-bottom:6px")}${ESQ.l("80%", ".95em")}</div>`).join("")}</dl>`,
  titulo: () => ESQ.l("38%", ".8em", "margin-top:10px"),
  envolve: (html, rotulo = "Carregando") => `<div class="esqueleto" aria-busy="true" role="status"><span class="sr-only">${rotulo}…</span><div aria-hidden="true">${html}</div></div>`,
};
// esqueleto de cada página, nas duas versões
function esqueletoPagina(rota, simples = VERSAO === "simples") {
  const s = simples;
  const corpo = {
    "": s ? ESQ.cabeca(true) + ESQ.respostas(6) : ESQ.itens(4),
    compras: s ? ESQ.cabeca(true) + ESQ.respostas(2, true) + ESQ.titulo() + ESQ.linhas(6) : ESQ.cabeca() + ESQ.chips(5) + ESQ.cifras(3) + ESQ.itens(5),
    parado: s ? ESQ.cabeca(true) + ESQ.respostas(3) + ESQ.titulo() + ESQ.linhas(5) : ESQ.cabeca() + ESQ.cifras(4) + ESQ.chips(6) + ESQ.itens(6),
    vereadores: s ? ESQ.cabeca(true) + ESQ.cartoes(6) : ESQ.cabeca() + ESQ.cifras(3) + ESQ.chips(5) + ESQ.pessoas(8),
    parlamentares: s ? ESQ.cabeca(true) + ESQ.cartoes(6) : ESQ.cabeca() + ESQ.pessoas(8),
    dinheiro: s ? ESQ.cabeca(true) + ESQ.respostas(2, true) + ESQ.linhas(5) : ESQ.cabeca() + ESQ.chips(2) + ESQ.cifras(3) + ESQ.itens(4),
  }[rota] || ESQ.cabeca() + ESQ.cifras(3) + ESQ.itens(5);
  const abertura = rota === "" && !s ? `<section class="abertura"><div class="abertura__dentro esqueleto--escuro" aria-hidden="true">${ESQ.l("70%", "2.6rem", "margin-bottom:14px")}${ESQ.texto(2)}${ESQ.l("100%", "320px", "margin-top:22px;border-radius:10px")}</div></section>` : "";
  return `${abertura}<div class="pagina ${s ? "simples" : ""}">${ESQ.envolve(corpo, "Carregando os dados")}</div>`;
}
const esqueletoFicha = (tipo = "lista") => `<div class="ficha__secao">${ESQ.envolve(tipo === "lista" ? ESQ.itens(4) : ESQ.chips(4) + ESQ.cifras(3) + ESQ.itens(4))}</div>`;
const esqueletoDetalhe = (tipo) => ESQ.envolve(VERSAO === "simples"
  ? ESQ.texto(3, "1.05em") + `<div class="esq-pilha" style="margin-top:14px">${ESQ.l("85%")}${ESQ.l("75%")}${ESQ.l("80%")}</div>` + ESQ.titulo() + ESQ.linhas(4)
  : ESQ.texto(3) + ESQ.campos(tipo === "empresa" ? 3 : 8) + ESQ.titulo() + ESQ.itens(4), "Carregando detalhes");

// ------------------------------------------------------------ detalhes dos itens (painel lateral)
// Tocar em qualquer parte de um item que tem detalhe abre o painel na lateral. Licitações, contratos e empresas
// têm o detalhe num documento próprio, buscado no banco só quando alguém abre (o que já veio fica guardado);
// convênios e emendas já vêm na página.
const DET = {}; // chave -> dados (ou {erro})
const FIXOS = {}; // id -> html já pronto
const detalhe = (chave, rotulo = "Ver detalhes") => chave ? `<button type="button" class="abre-lateral" data-lateral="${esc(chave)}">${esc(rotulo)}<span aria-hidden="true">›</span></button>` : "";
const detalheFixo = (id, html, rotulo = "Ver detalhes") => { FIXOS[id] = html; return `<button type="button" class="abre-lateral" data-lateral-fixo="${esc(id)}">${esc(rotulo)}<span aria-hidden="true">›</span></button>`; };
const TIPO_LATERAL = { nota: "Nota na fila de pagamento", lic: "Licitação", contrato: "Contrato", empresa: "Empresa", conv: "Convênio", sconv: "Convênio", em: "Emenda parlamentar", pix: "Emenda Pix",
  prop: "Proposição", lei: "Lei ou norma", plei: "Lei", epix: "Emenda Pix", epriv: "Recebeu emendas", proj: "Projeto", emp: "Emenda parlamentar", rec: "Quem recebeu", ppix: "Emenda Pix", parc: "Parceria", vot: "Votação" };
const lateral = $("#lateral");
let lateralChave = null;
function abreLateral(b, titulo) {
  const item = b.closest("li") || b.parentElement;
  const tit = titulo ? { textContent: titulo } : item?.querySelector(".item__titulo, .linha-simples__nome, h3, .cartaz h3, .barra__nome, .cem__nome, .pilha-legenda__nome, .medidor__rotulo b");
  const chave = b.dataset.lateral, fixo = b.dataset.lateralFixo;
  const tipo = (chave || fixo).split(/[:-]/)[0];
  $(".lateral__tipo", lateral).textContent = TIPO_LATERAL[tipo] || "Detalhes";
  $("#lateral-titulo").textContent = (tit?.textContent || (fixo?.startsWith("pessoal-") ? "Gasto com salários" : "Detalhes")).replace(/\s+/g, " ").trim().slice(0, 160);
  const corpo = $(".lateral__corpo", lateral);
  lateralChave = chave || fixo;
  history.replaceState(history.state, "", enderecoCom(lateralChave));
  corpo.innerHTML = fixo ? FIXOS[fixo] || "" : esqueletoDetalhe(tipo);
  if (fixo) numeraFontes(corpo);
  if (!lateral.open) lateral.showModal();
  corpo.scrollTop = 0;
  if (chave) preencheLateral(chave);
  else { ligaFiltraveis(corpo); carregaDentro(corpo); }
  if (fixo && /^(area|receita|pessoal|cand)-/.test(fixo)) $(".lateral__tipo", lateral).textContent = { area: "Gasto por área", receita: "De onde vem o dinheiro", pessoal: "Gasto com pessoal", cand: "Candidato" }[fixo.split("-")[0]];
}
function preencheLateral(chave) {
  const corpo = $(".lateral__corpo", lateral);
  const pinta = () => {
    if (lateralChave !== chave || !lateral.open) return;
    const d = DET[chave], k = chave.split(":")[0];
    corpo.innerHTML = d.erro ? `<p class="discreto">Não foi possível carregar o detalhe agora. Tente de novo em alguns minutos.</p>`
      : ((VERSAO === "simples" && RENDER_SIMPLES[k]) || RENDER_DET[k])(d, chave.replace(/\W+/g, "-")) + fonte(chave, k === "lic" ? ["pncp"] : undefined);
    numeraFontes(corpo);
    const tt = $("#lateral-titulo");
    if (!d.erro && tt.textContent === "Detalhes") tt.textContent = (tituloDoDetalhe(chave) || d.fornecedor || d.nome || frase(d.objeto || "")).replace(/\s+/g, " ").slice(0, 120) || "Detalhes";
    ligaFiltraveis(corpo);
  };
  // contrato aberto em Dinheiro parado: espera a lista de obras, que diz se ele tem alerta e por quê
  const k0 = chave.split(":")[0];
  if (k0 === "contrato" && rotaDoHash()[0] === "parado") pronto("parado");
  const espera = k0 === "contrato" && extra.parado instanceof Promise ? extra.parado.catch(() => {}) : null;
  if (DET[chave] && !espera) return pinta();
  Promise.all([DET[chave] ? null : documentos([chave]).then((r) => { DET[chave] = r[chave] || { erro: true }; }).catch(() => { DET[chave] = { erro: true }; }), espera])
    .then(() => { pinta(); if (DET[chave].erro) delete DET[chave]; });
}
const fechaLateral = () => { if (lateral.open) lateral.close(); lateralChave = null; };
// ------------------------------------------------------------ links diretos
// ?detalhe=<chave> abre o painel de um item (licitação, contrato, empresa, convênio…) assim que a página carrega;
// #compras/licitacoes abre a aba. O endereço muda sozinho ao abrir e fechar o painel, para copiar e compartilhar.
function enderecoCom(detalhe) {
  const u = new URL(location.href);
  if (detalhe) u.searchParams.set("detalhe", detalhe); else u.searchParams.delete("detalhe");
  return u.pathname + u.search + u.hash;
}
lateral.addEventListener("close", () => { lateralChave = null; if (new URLSearchParams(location.search).has("detalhe")) history.replaceState(history.state, "", enderecoCom(null)); });
function marcaAbaNoEndereco(aba) {
  const u = new URL(location.href);
  u.hash = aba && aba !== "visao" ? `#compras/${aba}` : "#compras";
  history.replaceState(history.state, "", u.pathname + u.search + u.hash);
}
let detalhePendente = new URLSearchParams(location.search).get("detalhe");
function tituloDoDetalhe(chave) {
  const [tipo, id] = [chave.split(":")[0], chave.slice(chave.indexOf(":") + 1)];
  const C = extra.compras && !(extra.compras instanceof Promise) ? extra.compras : {}, P = extra.parado && !(extra.parado instanceof Promise) ? extra.parado : {};
  if (tipo === "lic") { const l = [...(C.licitacoes || []), ...(C.abertas || [])].find((x) => x.det === id); return l && `${l.modalidade} nº ${l.numero}`; }
  if (tipo === "contrato") { const c = [...(C.contratos || []), ...(P.obras_contratos || [])].find((x) => x.det === id); return c?.fornecedor; }
  if (tipo === "empresa") return (C.empresas || []).find((x) => x.doc === id)?.nome;
  return null;
}
// detalhes montados na página (leis, convênios, emendas): refeitos a partir dos dados quando o item não está
// na página visível (outra página da lista, filtro, outra versão). Devolve null enquanto os dados carregam.
const RESOLVE_DETALHE = {
  plei: (id) => { const l = D.camara.leis.find((x) => x.titulo === id); return l && { html: detLeiPagina(l), titulo: l.titulo }; },
  lei: (id) => RESOLVE_DETALHE.plei(id.slice(id.indexOf("-") + 1)),
  conv: (id) => {
    const P = pronto("parado");
    if (!P) return null;
    const c = (P.convenios || []).find((x) => String(x.numero) === id);
    return c && { html: VERSAO === "simples" || !c.det ? convSimples(c) : detConvenio(c), titulo: frase(c.objeto).slice(0, 150), tipo: "conv" };
  },
  sconv: (id) => RESOLVE_DETALHE.conv(id),
  em: (id) => {
    const P = pronto("parado");
    if (!P) return null;
    const e = (P.emendas || []).find((x) => `${x.codigo}-${x.ano}` === id);
    return e && { html: detEmenda(e), titulo: `${e.autor} · ${e.ano}` };
  },
  epix: (id) => { const p = (D.emendas_lagarto.pix || []).find((x) => `${x.emenda}-${x.valor}` === id); return p && { html: detPixPagina(p), titulo: `${p.autor}, ${p.ano}` }; },
  epriv: (id) => { const p = (D.emendas_lagarto.privados || []).find((x) => String(x.cnpj) === id); return p && { html: detPrivado(p), titulo: p.nome }; },
};
// final: última tentativa desta renderização (depois de abrir fichas); antes disso não desiste
function abreDetalhePendente(final = false) {
  if (!detalhePendente || !D) return;
  const k = detalhePendente, sel = CSS.escape(k);
  const b = $(`[data-lateral="${sel}"], [data-lateral-fixo="${sel}"]`);
  if (b) { detalhePendente = null; abreLateral(b); return; }
  if (k.includes(":") && RENDER_DET[k.split(":")[0]]) {
    // detalhe que vem do banco: abre mesmo que o item não esteja na página visível
    detalhePendente = null;
    const falso = document.createElement("button");
    falso.dataset.lateral = k;
    abreLateral(falso, tituloDoDetalhe(k) || "Detalhes");
    if (!tituloDoDetalhe(k) && /^(lic|contrato|empresa):/.test(k)) pronto("compras");  // a lista dá o título curto
    return;
  }
  const pre = k.split("-")[0], resolve = RESOLVE_DETALHE[pre];
  if (resolve && final) {
    const r = resolve(k.slice(pre.length + 1));
    if (r === null) return;  // os dados ainda estão chegando: tenta de novo na próxima renderização
    if (r) {
      detalhePendente = null;
      FIXOS[k] = r.html;
      const falso = document.createElement("button");
      falso.dataset.lateralFixo = k;
      abreLateral(falso, r.titulo);
      return;
    }
    detalhePendente = null;  // o item não existe nos dados: não há o que abrir
    history.replaceState(history.state, "", enderecoCom(null));
    return;
  }
  // não achou: espera a página terminar de carregar; se ainda assim não achar, desiste
  if (final && !$(".esqueleto", app)) { detalhePendente = null; history.replaceState(history.state, "", enderecoCom(null)); }
}
$(".lateral__link", lateral)?.addEventListener("click", async (e) => {
  const b = e.currentTarget, url = location.href;
  try {
    if (navigator.share && matchMedia("(pointer: coarse)").matches) { await navigator.share({ title: $("#lateral-titulo").textContent, url }); return; }
    await navigator.clipboard.writeText(url);
    b.textContent = "Link copiado";
  } catch { b.textContent = "Copie o endereço do navegador"; }
  setTimeout(() => (b.textContent = "Copiar link"), 2200);
});
$(".lateral__fechar", lateral).addEventListener("click", fechaLateral);
lateral.addEventListener("click", (e) => { if (e.target === lateral) fechaLateral(); });
window.addEventListener("hashchange", fechaLateral);
// o item inteiro é o alvo do toque; links, botões e campos dentro dele continuam fazendo o que fazem
document.addEventListener("click", (e) => {
  let b = e.target.closest(".abre-lateral");
  if (!b) {
    if (e.target.closest("a, button, input, select, textarea, summary, label, .lateral") || getSelection()?.toString()) return;
    const li = e.target.closest("li");
    b = li && [...li.querySelectorAll(".abre-lateral")].find((x) => x.closest("li") === li);
    if (!b) {
      // sem painel: o item inteiro segue o link do título (ficha da empresa, por exemplo)
      const t = li && li.closest("#app") && li.querySelector(':scope > .item__topo > a.item__titulo[href^="#"]');
      if (t) { e.preventDefault(); t.click(); }
      return;
    }
  }
  e.preventDefault();
  abreLateral(b);
});
const campos = (lista) => {
  const ok = lista.filter(([, v]) => v != null && v !== "" && v !== false);
  return ok.length ? `<dl class="campos">${ok.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join("")}</dl>` : "";
};
const link = (url, txt) => (url ? `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(txt)}</a>` : "");
const qtd = (q, u) => (q == null ? "" : `${nf(+q, Number.isInteger(+q) ? 0 : 2)}${u ? " " + esc(u) : ""}`);
const desdobra = (titulo, html) => (html ? `<h4 class="detalhe__titulo">${titulo}</h4>${html}` : "");
const arquivos = (lista) => (lista?.length ? `<ul class="docs">${lista.map((a) => `<li>${link(a.url, a.titulo || a.tipo || "documento")}<span class="discreto pequeno">${esc(a.tipo || "")}${a.data ? " · " + dataBR(a.data) : ""}</span></li>`).join("")}</ul>` : "");
const pendenteColeta = `<p class="discreto pequeno">Itens e documentos desta compra ainda não foram baixados do PNCP. Eles entram nas próximas atualizações.</p>`;
function vencedor(r) {
  const nome = r.pf ? `${esc(r.fornecedor)} <span class="discreto">(CPF ${esc(r.doc_fmt)})</span>` : r.doc ? `<a href="#compras-${esc(r.doc)}">${esc(r.fornecedor)}</a>` : esc(r.fornecedor);
  return `<span class="vencedor">${nome}: ${r.unitario != null ? `${reaisCheio(+r.unitario)} por unidade, ` : ""}${reaisCheio(+r.total || 0)} no total${r.desconto ? ` (${nf(+r.desconto, 1)}% abaixo do estimado)` : ""}</span>`;
}
function itemComprado(i) {
  const res = i.resultados;
  return `<li class="item" data-tags="${res?.length ? "r-com" : "r-sem"}"><div class="item__topo"><span class="item__titulo item__titulo--leve">${esc(frase(i.descricao).slice(0, 240))}${i.descricao.length > 240 ? "…" : ""}</span><span class="item__valor">${reaisCheio(+i.total || 0)}</span></div>
    <p class="pequeno discreto">${qtd(i.quantidade, i.unidade)}${i.unitario != null ? ` · estimado em ${reaisCheio(+i.unitario)} por unidade` : ""}${i.situacao ? ` · ${esc(i.situacao)}` : ""}${i.beneficio && !/sem benef/i.test(i.beneficio) ? ` · ${esc(i.beneficio)}` : ""}</p>
    ${res?.length ? `<p class="pequeno">${res.map(vencedor).join("<br>")}</p>` : ""}</li>`;
}
// bloco "Quem ganhou" no detalhe da licitação (documentos antigos não têm "vencedores": usa os contratos)
function vencedoresDet(d) {
  const v = d.vencedores || (d.contratos || []).map((c) => ({ nome: c.fornecedor, doc: c.doc, valor: c.valor, fonte: "contrato" }));
  if (!d.vencedores && !v.length) return "";
  return `<div class="vencedores"><h4>Quem ganhou</h4>${v.length ? `<ul class="itens itens--dentro">${v.map((x) => `<li class="item"><div class="item__topo"><a class="item__titulo" href="#compras-${esc(x.doc)}">${esc(x.nome)}</a><span class="item__valor">${reais(x.valor)}</span></div>
    <p class="pequeno discreto">${[x.doc_fmt ? (x.pf ? "CPF " : "CNPJ ") + esc(x.doc_fmt) : "", x.itens ? `venceu ${nf(x.itens)} ${x.itens > 1 ? "itens" : "item"}` : "", x.fonte === "contrato" ? "pelo contrato assinado" : "resultado publicado no PNCP"].filter(Boolean).join(" · ")}</p></li>`).join("")}</ul>`
    : `<p class="pequeno">${quemVenceu({ vencedores: [], situacao: d.situacao || "", encerramento: d.encerramento })}</p>`}</div>`;
}
const RENDER_DET = {
  lic(d, chave) {
    const nRes = (d.itens || []).filter((i) => i.resultados?.length).length;
    return `${situacaoLic(d)}<p>${esc(frase(d.objeto))}</p>
      ${d.complemento ? `<p class="pequeno">${esc(d.complemento)}</p>` : ""}
      ${vencedoresDet(d)}
      ${campos([["Processo", esc(d.processo)], ["Base legal", d.amparo ? `<span data-dica="${esc(d.amparo_descricao || "")}">${esc(d.amparo)}</span>` : ""], ["Disputa", esc(d.disputa)],
        ["Instrumento", esc(d.instrumento)], ["Registro de preços", d.srp ? "Sim (a prefeitura compra conforme precisar, até o limite)" : ""],
        ["Propostas", d.abertura ? `de ${dataBR(d.abertura)} a ${dataBR(d.encerramento)}` : ""], ["Órgão", esc(d.orgao_entidade)],
        ["Sistema usado", d.origem ? link(d.origem, d.sistema || "sistema de origem") : esc(d.sistema)], ["Atualizada no PNCP", dataBR(d.atualizada)]])}
      ${d.contratos?.length ? desdobra("Contratos assinados", `<ul class="itens itens--dentro">${d.contratos.map((c) => `<li class="item"><div class="item__topo"><a class="item__titulo" href="#compras-${esc(c.doc)}">${esc(c.fornecedor)}</a>${selo(c.status === "Encerrado" ? "neutro" : "bom", c.status)}<span class="item__valor">${reais(c.valor)}</span></div><p class="pequeno discreto">Contrato ${esc(c.numero)}</p></li>`).join("")}</ul>`) : ""}
      ${d.itens == null ? pendenteColeta : desdobra(`O que foi licitado (${nf(d.n_itens)} ${d.n_itens === 1 ? "item" : "itens"})`,
        filtravel("it-" + chave, { itens: d.itens.map(itemComprado), busca: "Buscar item", passo: 10, vazio: "Nenhum item encontrado.",
          chips: nRes && nRes < d.itens.length ? [["", "Todos", d.itens.length], ["r-com", "Com vencedor", nRes], ["r-sem", "Sem resultado", d.itens.length - nRes]] : [] })
        + (d.resultados_parciais ? `<p class="discreto pequeno">Por serem muitos itens, o vencedor aparece só nos 60 de maior valor. Os demais estão no PNCP.</p>` : ""))}
      ${desdobra("Documentos publicados", arquivos(d.arquivos))}`;
  },
  contrato(d, chave) {
    const pagos = d.pagamentos || [];
    return `${alertaObra(chave)}<p>${esc(frase(d.objeto))}</p>
      ${d.complemento ? `<p class="pequeno">${esc(d.complemento)}</p>` : ""}
      ${campos([["Empresa contratada", empresaDoContrato(d, chave)], ["Documento", esc(d.fornecedor_doc)], ["Tipo", esc(d.tipo)], ["Categoria", esc(d.categoria)], ["Processo", esc(d.processo)],
        ["Valor inicial", d.valor_inicial ? reaisCheio(d.valor_inicial) : ""], ["Valor global", reaisCheio(d.valor_global)],
        ["Parcelas", d.parcelas > 1 ? `${nf(d.parcelas)} de ${reaisCheio(d.valor_parcela)}` : ""], ["Subcontratada", esc(d.subcontratada)],
        ["Publicado no PNCP", dataBR(d.publicado)], ["Retificações", d.retificacoes ? nf(d.retificacoes) : ""], ["Sistema usado", esc(d.sistema)]])}
      ${d.termos == null ? "" : desdobra(`Termos aditivos (${nf(d.termos.length)})`, d.termos.length ? `<ul class="itens itens--dentro">${d.termos.map((t) => `<li class="item"><div class="item__topo"><span class="item__titulo item__titulo--leve">${esc(t.tipo || "Termo")} ${esc(t.numero || "")}</span><span class="discreto pequeno">${dataBR(t.assinatura)}</span>${t.acrescimo ? `<span class="item__valor">${t.acrescimo > 0 ? "+" : ""}${reais(t.acrescimo)}</span>` : ""}</div>
          ${t.objeto ? `<p class="pequeno">${esc(frase(t.objeto))}</p>` : ""}<p class="pequeno discreto">${[t.qualificacao?.length ? "Altera: " + t.qualificacao.join(", ") : "", t.prazo_dias ? `prazo +${nf(t.prazo_dias)} dias` : "", t.vigencia_fim ? `vigência até ${dataBR(t.vigencia_fim)}` : "", t.valor_global ? `valor global ${reais(t.valor_global)}` : ""].filter(Boolean).join(" · ")}</p></li>`).join("")}</ul>` : `<p class="discreto pequeno">Nenhum termo aditivo publicado no PNCP.</p>`)}
      ${d.itens_ganhos?.length ? desdobra("Itens que esta empresa venceu na licitação", filtravel("ig-" + chave, { itens: d.itens_ganhos.map(itemComprado), busca: "Buscar item", passo: 8 })) : ""}
      ${desdobra(`Pagamentos ligados a este contrato (${nf(d.n_pagamentos)})`, pagos.length ? filtravel("pg-" + chave, { busca: "Buscar no pagamento: mês, secretaria, descrição", passo: 10,
        itens: pagos.map((p) => `<li class="item"><div class="item__topo"><span class="discreto">${esc(p.data)}</span><span class="pequeno">${esc(p.unidade)}</span><span class="item__valor">${reaisCheio(p.valor)}</span></div>
          <p class="pequeno">${esc(frase(p.descricao))}</p><p class="pequeno discreto">${[p.despesa, p.funcao && "área: " + p.funcao, p.empenho && "empenho " + p.empenho, p.nota && "nota de pagamento " + p.nota, p.retido ? "retido " + reaisCheio(p.retido) : ""].filter(Boolean).map(esc).join(" · ")}</p></li>`) })
        + (d.n_pagamentos > pagos.length ? `<p class="discreto pequeno">Mostrando os ${nf(pagos.length)} mais recentes.</p>` : "")
        : `<p class="discreto pequeno">Nenhum pagamento encontrado para este contrato no portal de despesas.</p>`)}
      ${d.notas?.length ? desdobra("Notas na fila de pagamento (mesmos empenhos)", `<ul class="itens itens--dentro">${d.notas.map((n) => itemNota(n, false, false)).join("")}</ul>`) : ""}
      ${desdobra("Documentos publicados", arquivos(d.arquivos))}`;
  },
};
// ------------------------------------------------------------ compras e pagamentos
const abasCompras = [
  ["visao", "Visão geral"], ["empresas", "Empresas"], ["contratos", "Contratos"], ["licitacoes", "Licitações"], ["atrasos", "Pagamentos atrasados"],
];
paginas.compras = () => {
  const C = pronto("compras");
  if (!C) return esperando("compras");
  if (C.erro) return falhou("compras");
  const aba = estado.abaCompras || (PERFIL && PERFIS[PERFIL].aba) || "visao";
  const emVigor = C.contratos.filter((c) => c.status === "Em vigor");
  const anos = Object.keys(C.pagamentos.por_secretaria);
  const periodo = anos.length > 1 ? `${anos[0]} a ${anos[anos.length - 1]}` : anos[0];
  return `<div class="pagina entrando">
    <header><h1>Compras e pagamentos da prefeitura</h1>
      <p>O caminho do dinheiro: a licitação escolhe a empresa, o contrato diz quanto ela pode receber e o pagamento mostra quanto de fato recebeu. Aqui você cruza as três coisas.</p></header>
    ${procurarCompras(C)}
    <div class="cifras">
      ${cifra(nf(C.abertas.length), "Licitações abertas agora", "cifra--laranja", { v: C.abertas.length, f: "int" })}
      ${cifra(reais(emVigor.reduce((s, c) => s + c.valor, 0)), `Em ${nf(emVigor.length)} contratos em vigor`)}
      ${cifra(reais(C.pagamentos.total), `Pagos a credores (${periodo})`, "", { v: C.pagamentos.total, f: "reais" })}
      ${cifra(reais(C.fila.valor_atrasado), `Em ${nf(C.fila.atrasadas)} notas vencidas sem pagamento`, "cifra--critico", { v: C.fila.valor_atrasado, f: "reais" })}
    </div>
    ${fonte("compras")}
    <nav class="subabas" aria-label="Partes desta página">
      ${abasCompras.map(([k, t]) => `<button class="subaba" data-abac="${k}" aria-pressed="${k === aba}">${t}</button>`).join("")}
    </nav>
    <div id="compras-corpo">${{ visao: comprasVisao, empresas: comprasEmpresas, contratos: comprasContratos, licitacoes: comprasLicitacoes, atrasos: comprasAtrasos }[aba](C)}</div>
  </div>`;
};
paginas.compras.depois = () => {
  ligaChips("abac", "abaCompras", ".subabas");
  ligaChips("ordemp", "ordEmp"); ligaChips("stcont", "stCont"); ligaChips("modlic", "modLic"); ligaChips("anopag", "anoPag"); ligaChips("tipoatr", "tipoAtr");
  ["buscaEmp", "buscaCont", "buscaLic", "buscaAtr", "buscaSimples"].forEach(ligaBusca);
};

function cartazAbertas(lista) {
  if (!lista.length) return `<p>Nenhuma licitação com propostas abertas neste momento.</p>`;
  return `<ul class="cartazes">${lista.map((a, k) => `
    <li class="cartaz" style="--atraso:${k * 0.07}s">
      <div class="cartaz__prazo"><b class="num">${a.dias}</b><span>${a.dias === 1 ? "dia" : "dias"} para fechar</span></div>
      <div class="cartaz__corpo">
        <p class="cartaz__tipo">${esc(a.modalidade)} nº ${esc(a.numero)} · ${esc(a.orgao)}</p>
        <h3>${esc(frase(a.objeto).slice(0, 190))}${a.objeto.length > 190 ? "…" : ""}</h3>
        <p class="cartaz__rodape"><span class="num">${reais(a.estimado)}</span> estimados · propostas até ${dataBR(a.encerramento)} às ${a.encerramento.slice(11, 16)}</p>
        <p class="pequeno"><b>Em disputa:</b> ainda sem vencedor</p>
        <p><a href="${esc(a.url)}" target="_blank" rel="noopener">Ver edital no PNCP</a>${a.origem ? ` · <a href="${esc(a.origem)}" target="_blank" rel="noopener">sistema de origem</a>` : ""}</p>
        ${detalhe(a.det && "lic:" + a.det, "Ver detalhes: itens e documentos")}
      </div></li>`).join("")}</ul>`;
}

function comprasVisao(C) {
  const anos = Object.keys(C.pagamentos.por_secretaria);
  const ano = estado.anoPag && anos.includes(estado.anoPag) ? estado.anoPag : anos[anos.length - 1];
  const meses = Object.entries(C.pagamentos.por_mes);
  const maxMes = Math.max(...meses.map(([, v]) => v), 1);
  const nMod = C.modalidades.reduce((s, m) => s + m.n, 0);
  const semDisputa = C.modalidades.filter((m) => /dispensa|inexig/i.test(m.nome));
  const nSem = semDisputa.reduce((s, m) => s + m.n, 0);
  const topAtraso = [...C.empresas].filter((e) => e.atrasado > 0).sort((a, b) => b.atrasado - a.atrasado).slice(0, 8);
  const faixas = Object.entries(C.fila.faixas).map(([nome, valor]) => ({ nome, valor }));
  const mesNome = (k) => ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"][+k.slice(5) - 1] + "/" + k.slice(2, 4);
  return `
    <section class="bloco" id="abertas">
      <h2>Licitações abertas agora</h2>
      <p>Empresas ainda podem enviar propostas. Qualquer pessoa pode acompanhar a disputa no Portal Nacional de Contratações Públicas (PNCP).</p>
      ${cartazAbertas(C.abertas)}
      ${fonte("compras", ["pncp"])}
    </section>

    <section class="bloco duas">
      <div>
        <h2>Como a prefeitura escolhe quem contrata</h2>
        <p>${pct((100 * nSem) / nMod, 0)} das contratações publicadas desde ${C.desde || 2025} foram feitas <b>sem disputa</b> (dispensa ou inexigibilidade). A lei permite esses casos, por exemplo em emergências, valores baixos ou artistas, mas eles merecem atenção redobrada.</p>
        ${barras(C.modalidades.map((m) => ({ nome: `${m.nome} (${nf(m.n)})`, valor: m.valor, cor: /dispensa|inexig/i.test(m.nome) ? "barra__fill--laranja" : "" })), { dica: (i) => `<b>${reais(i.valor)}</b> contratados<br>${esc(i.nome)} contratações` })}
        <p class="discreto pequeno" style="margin-top:10px">Valor dos contratos publicados no PNCP por forma de contratação. Em laranja, contratação sem disputa.</p>
        ${fonte("compras", ["pncp"])}
      </div>
      <div>
        <h2>Notas vencidas sem pagamento</h2>
        <p>A lei obriga a prefeitura a pagar os fornecedores na ordem em que as notas chegaram (fila de pagamento, Lei 14.133, art. 141). Estas notas já passaram do vencimento e não aparecem como pagas.</p>
        ${barras(faixas, { cor: "barra__fill--critico", dica: (i) => `<b>${reais(i.valor)}</b> vencidos há ${esc(i.nome.toLowerCase())}` })}
        <p style="margin-top:14px"><button class="botao botao--claro" data-abac="atrasos">Ver as ${nf(C.fila.atrasadas)} notas atrasadas</button></p>
        ${fonte("compras", ["mo_fila", "mo_pagamentos"])}
      </div>
    </section>

    <section class="bloco">
      <h2>Empresas com mais dinheiro atrasado</h2>
      <p>Toque numa empresa para ver o cruzamento completo: licitação, contrato, quanto recebeu e o que falta pagar.</p>
      ${listaEmpresas(topAtraso, "atrasado")}
      ${fonte("compras", ["mo_fila", "mo_pagamentos"])}
    </section>

    <section class="bloco">
      <h2>Pagamentos mês a mês</h2>
      <p>Tudo que a prefeitura e os fundos municipais pagaram a fornecedores, prestadores e servidores no portal de despesas.${C.fila.meses_sem_pagamentos?.length ? ` Meses que o portal não entregou: ${C.fila.meses_sem_pagamentos.join(", ")}.` : ""}</p>
      <div class="colunas colunas--densas" role="img" aria-label="Pagamentos por mês">
        ${meses.map(([k, v], i) => `<div class="coluna" data-dica="<b>${reais(v)}</b><br>pagos em ${mesNome(k)}"><span class="coluna__fill" style="height:${(100 * v) / maxMes}%;--atraso:${i * 0.03}s"></span></div>`).join("")}
      </div>
      <div class="colunas-anos colunas-anos--densas">${meses.map(([k]) => `<span>${mesNome(k).slice(0, 3)}</span>`).join("")}</div>
      ${fonte("compras", ["mo_pagamentos"])}
    </section>

    <section class="bloco duas">
      <div>
        <h2>Quem pagou: secretarias</h2>
        <div class="controles" role="group" aria-label="Ano">${anos.map((a) => `<button class="chip" data-anopag="${a}" aria-pressed="${a === ano}">${a}</button>`).join("")}</div>
        ${barras(C.pagamentos.por_secretaria[ano].map((s) => ({ nome: s.nome, valor: s.valor })), { cor: "barra__fill--azul" })}
      </div>
      <div>
        <h2>Em que área</h2>
        <div class="controles" aria-hidden="true" style="visibility:hidden"><span class="chip">.</span></div>
        ${barras(C.pagamentos.por_funcao[ano].map((s) => ({ nome: s.nome, valor: s.valor })))}
        ${fonte("compras", ["mo_pagamentos"])}
      </div>
    </section>

    ${C.pagamentos.emendas.length ? `<section class="bloco">
      <h2>Pagamentos que citam emenda parlamentar</h2>
      <p>Quando a prefeitura paga algo com dinheiro de emenda, às vezes escreve isso na descrição do pagamento. Estes são os casos encontrados. Para o total recebido de cada parlamentar, veja a <a href="#emendas">página de emendas</a>.</p>
      <ul class="itens">${C.pagamentos.emendas.map((e) => `<li><details class="item"><summary><div class="item__topo"><span class="item__titulo">${esc(e.autor)}</span><span class="discreto pequeno">${nf(e.n)} pagamentos</span><span class="item__valor">${reais(e.valor)}</span></div></summary>
        <ul class="itens">${e.exemplos.map((x) => `<li class="item"><div class="item__topo"><span>${esc(x.credor)}</span><span class="discreto pequeno">${esc(x.data)}</span><span class="item__valor">${reais(x.valor)}</span></div><p class="pequeno">${esc(frase(x.descricao))}</p></li>`).join("")}</ul></details></li>`).join("")}</ul>
      ${fonte("compras", ["mo_pagamentos"])}
    </section>` : ""}`;
}

function listaEmpresas(lista, destaque = "pago") {
  if (!lista.length) return `<p class="discreto">Nenhuma empresa encontrada.</p>`;
  return `<ul class="pessoas">${lista.map((e) => `
    <li class="pessoa empresa" tabindex="0" role="link" data-abre="#compras-${e.doc}" aria-label="${esc(e.nome)}: abrir cruzamento">
      <span class="pessoa__rosto empresa__selo" aria-hidden="true">${e.tipo === "PF" ? "PF" : esc(iniciais(e.nome) || "?")}</span>
      <div><div class="pessoa__nome">${esc(e.nome)}</div>
        <div class="pessoa__info">${e.tipo === "PF" ? "Pessoa física" : "CNPJ " + esc(e.doc_fmt)}${e.n_contratos ? ` · ${nf(e.n_contratos)} contrato${e.n_contratos > 1 ? "s" : ""} no PNCP` : ""}${e.maior_atraso ? ` · ${selo("critico", `atraso de até ${dias(e.maior_atraso)}`)}` : ""}</div></div>
      <div class="pessoa__dados">
        ${e.contratado ? `<div class="pessoa__dado"><b>${reais(e.contratado)}</b><span>contratado</span></div>` : ""}
        <div class="pessoa__dado"><b>${reais(e.pago)}</b><span>recebeu</span></div>
        ${e.pendente ? `<div class="pessoa__dado ${destaque === "atrasado" ? "pessoa__dado--critico" : ""}"><b>${reais(destaque === "atrasado" ? e.atrasado : e.pendente)}</b><span>${destaque === "atrasado" ? "atrasado" : "a receber"}</span></div>` : ""}
      </div></li>`).join("")}</ul>`;
}

const ordEmpresas = {
  pago: { t: "Mais recebeu", f: (a, b) => b.pago - a.pago },
  contratado: { t: "Maior contrato", f: (a, b) => b.contratado - a.contratado },
  pendente: { t: "Mais a receber", f: (a, b) => b.pendente - a.pendente },
  atraso: { t: "Maior atraso", f: (a, b) => b.maior_atraso - a.maior_atraso || b.atrasado - a.atrasado },
};
function comprasEmpresas(C) {
  const ord = estado.ordEmp || "pago", q = semAcento(estado.buscaEmp);
  let lista = C.empresas.filter((e) => !q || casaBusca(e.nome, q) || e.doc.includes(q.replace(/\D/g, "") || "§"));
  lista = [...lista].sort(ordEmpresas[ord].f);
  const { itens, botao } = mais(lista, "limEmp");
  return `<section class="bloco" style="margin-top:28px">
    <h2>Quem recebe da prefeitura</h2>
    <p>Empresas e pessoas com contrato no PNCP, pagamentos acima de R$ 20 mil ou notas na fila. Pessoas físicas aparecem com o CPF mascarado.</p>
    <div class="controles"><input class="busca" data-busca="buscaEmp" type="search" placeholder="Buscar por nome ou CNPJ" value="${esc(estado.buscaEmp || "")}" aria-label="Buscar empresa"></div>
    <div class="controles" role="group" aria-label="Ordenar">${Object.entries(ordEmpresas).map(([k, o]) => `<button class="chip" data-ordemp="${k}" aria-pressed="${k === ord}">${o.t}</button>`).join("")}</div>
    <p class="discreto pequeno">${nf(lista.length)} encontrados</p>
    ${listaEmpresas(itens, ord === "atraso" ? "atrasado" : "pendente")}${botao}
    ${fonte("compras")}
  </section>`;
}

// quem ganhou a licitação (resultado publicado no PNCP ou contrato assinado), ou por que ainda não há vencedor
function quemVenceu(l, { curto = false } = {}) {
  if (!l.vencedores) return "";  // dados gerados antes de existir o campo
  const v = l.vencedores;
  if (v.length) {
    const n = curto ? 2 : 3;
    const nomes = v.slice(0, n).map((x) => `<a href="#compras-${esc(x.doc)}">${esc(x.nome)}</a>${x.valor ? ` (${reais(x.valor)})` : ""}`).join(", ");
    const resto = (l.n_vencedores || v.length) - Math.min(v.length, n);
    return `<b>${v.length > 1 || resto > 0 ? "Venceram" : "Venceu"}:</b> ${nomes}${resto > 0 ? ` e mais ${nf(resto)}` : ""}`;
  }
  if (/revogad|anulad/i.test(l.situacao || "")) return `<b>Sem vencedor:</b> licitação ${esc((l.situacao || "").toLowerCase())}`;
  if (l.encerramento && l.encerramento.slice(0, 10) >= HOJE_ISO) return `<b>Em disputa:</b> ainda sem vencedor`;
  return `<b>Vencedor:</b> ainda não publicado no PNCP`;
}
function itemContrato(c, comEmpresa = true) {
  const venceu = c.status === "Encerrado";
  return `<li class="item contrato">
    <div class="item__topo">
      ${comEmpresa ? `<a class="item__titulo" href="#compras-${c.doc}">${esc(c.fornecedor)}</a>` : `<span class="item__titulo">Contrato ${esc(c.numero)}</span>`}
      ${selo(venceu ? "neutro" : "bom", c.status)}
      <span class="item__valor">${reais(c.valor)}</span>
    </div>
    <p>${esc(frase(c.objeto).slice(0, 260))}${c.objeto.length > 260 ? "…" : ""}</p>
    ${regua(c.pago, c.valor)}
    <p class="pequeno discreto">${c.modalidade ? `${esc(c.modalidade)} nº ${esc(c.licitacao)} · ` : ""}Vigência ${dataBR(c.inicio)} a ${dataBR(c.fim)} · ${esc(c.orgao)}
      ${c.n_pagamentos ? ` · ${nf(c.n_pagamentos)} pagamentos, o último em ${dataBR(c.ultimo_pagamento)}${c.vinculo === "cnpj" ? " (ligados pelo CNPJ)" : ""}` : " · nenhum pagamento ligado a este contrato no período"}
      · <a href="${esc(c.url)}" target="_blank" rel="noopener">contrato no PNCP</a>${c.lic_url ? ` · <a href="${esc(c.lic_url)}" target="_blank" rel="noopener">licitação</a>` : ""}</p>
    ${detalhe(c.det && "contrato:" + c.det, "Ver detalhes: pagamentos, aditivos, itens e documentos")}
  </li>`;
}
function comprasContratos(C) {
  const st = estado.stCont || "Todos", q = semAcento(estado.buscaCont);
  const lista = C.contratos.filter((c) => (st === "Todos" || c.status === st) && (!q || casaBusca(`${c.fornecedor} ${c.objeto} ${c.numero} ${c.licitacao || ""} ${c.orgao || ""}`, q)));
  const { itens, botao } = mais(lista, "limCont", 30);
  const tot = lista.reduce((s, c) => s + c.valor, 0), pago = lista.reduce((s, c) => s + c.pago, 0);
  return `<section class="bloco" style="margin-top:28px">
    <h2>Contratos e quanto já foi pago</h2>
    <p>Cada contrato publicado no PNCP, com os pagamentos encontrados no portal de despesas para a mesma empresa e a mesma licitação. A barra mostra quanto do valor do contrato já foi pago.</p>
    <div class="controles"><input class="busca" data-busca="buscaCont" type="search" placeholder="Buscar: transporte escolar, limpeza, nome da empresa…" value="${esc(estado.buscaCont || "")}" aria-label="Buscar contrato"></div>
    <div class="controles" role="group" aria-label="Situação">${["Todos", "Em vigor", "Encerrado"].map((s) => `<button class="chip" data-stcont="${s}" aria-pressed="${s === st}">${s}</button>`).join("")}</div>
    <p class="discreto pequeno">${nf(lista.length)} contratos · ${reais(tot)} contratados · ${reais(pago)} pagos no período coletado</p>
    <ul class="itens">${itens.map((c) => itemContrato(c)).join("")}</ul>${botao}
    <div class="aviso" style="margin-top:24px"><p>A prefeitura não publica se o serviço foi de fato entregue. A situação aqui vem da vigência do contrato e dos pagamentos. Pagamento baixo pode significar contrato no início, serviço sob demanda (registro de preços) ou pagamento registrado com outro número de licitação.</p></div>
    ${fonte("compras", ["pncp", "mo_pagamentos"])}
  </section>`;
}

function comprasLicitacoes(C) {
  const mods = ["Todas", ...C.modalidades.map((m) => m.nome)];
  const mod = estado.modLic || "Todas", q = semAcento(estado.buscaLic);
  const lista = C.licitacoes.filter((l) => (mod === "Todas" || l.modalidade === mod) && (!q || casaBusca(textoLicitacao(C, l), q)));
  const { itens, botao } = mais(lista, "limLic", 30);
  return `<section class="bloco" style="margin-top:28px">
    <h2>Todas as licitações publicadas desde ${C.desde || 2025}</h2>
    <p>Prefeitura e fundos municipais (Saúde, Assistência Social, Meio Ambiente) e a agência reguladora.</p>
    <div class="controles"><input class="busca" data-busca="buscaLic" type="search" placeholder="Buscar por assunto, número ou empresa (ex.: software)" value="${esc(estado.buscaLic || "")}" aria-label="Buscar licitação"></div>
    <div class="controles" role="group" aria-label="Forma de contratação">${mods.map((m) => `<button class="chip" data-modlic="${esc(m)}" aria-pressed="${m === mod}">${esc(m)}</button>`).join("")}</div>
    <p class="discreto pequeno">${nf(lista.length)} licitações</p>
    <ul class="itens">${itens.map((l) => `<li class="item">
      <div class="item__topo"><a class="item__titulo" href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.modalidade)} nº ${esc(l.numero)}</a>
        ${/revogad|anulad|suspens/i.test(l.situacao) ? selo("atencao", esc(l.situacao)) : ""}
        ${/dispensa|inexig/i.test(l.modalidade) ? selo("neutro", "sem disputa") : ""}
        <span class="item__valor">${reais(l.contratado || l.homologado || l.estimado)}</span></div>
      <p>${esc(frase(l.objeto).slice(0, 280))}${l.objeto.length > 280 ? "…" : ""}</p>
      ${quemVenceu(l) ? `<p class="pequeno vencedor-linha">${quemVenceu(l)}</p>` : ""}
      <p class="pequeno discreto">Publicada em ${dataBR(l.publicada)} · ${esc(l.orgao)} · ${l.contratos ? `${nf(l.contratos)} contrato(s), ${reais(l.contratado)}` : l.homologado ? `homologada em ${reais(l.homologado)}` : `estimada em ${reais(l.estimado)}`}</p>
      ${detalhe(l.det && "lic:" + l.det, "Ver detalhes: itens, vencedores, contratos e documentos")}
    </li>`).join("")}</ul>${botao}
    ${fonte("compras", ["pncp"])}
  </section>`;
}

function detNota(n) {
  const atrasada = n.estado === "atrasado", recusada = n.estado === "recusado";
  return `${recusada ? explica("perdido", "Nota não aprovada.", "A prefeitura não aprovou este documento para pagamento na fila oficial. O portal não informa o motivo (pode ser nota com erro, serviço não atestado ou valor contestado).") : ""}
    ${frasesDet([
      `Nota de <b>${n.doc ? `<a href="#compras-${esc(n.doc)}">${esc(n.credor)}</a>` : esc(n.credor)}</b> no valor de <b>${reaisCheio(n.valor)}</b>${n.tipo ? `, por ${esc(n.tipo.toLowerCase())}` : ""}.`,
      atrasada ? `<span class="texto-critico">Venceu em <b>${esc(n.vencimento)}</b> e, segundo a fila oficial, ainda não foi paga: <b>${dias(n.dias)}</b> de atraso.</span>` : recusada ? "" : `Vence em <b>${esc(n.vencimento)}</b>; ainda está dentro do prazo.`,
      `Situação na fila de pagamento: <b>${esc(n.situacao)}</b>.`,
      "Atraso na fila pode ser falta de dinheiro, pendência na documentação da empresa ou falta de atualização do painel. É um ponto para perguntar à prefeitura, não uma conclusão."])}
    ${campos([["Fornecedor", esc(n.credor)], ["Valor", reaisCheio(n.valor)], ["Vencimento", esc(n.vencimento)], ["Dias de atraso", atrasada ? nf(n.dias) : null], ["Tipo", esc(n.tipo || "")], ["Órgão", esc(n.orgao || "")], ["Nota fiscal", esc(n.nota || "")], ["Empenho", esc((n.empenho || "").replace(/^Empenho:\s*/i, ""))], ["Despesa", esc(n.fonte || "")]])}
    ${n.doc ? `<p class="links-det"><a href="#compras-${esc(n.doc)}">Ver tudo sobre esta empresa: contratos, pagamentos e outras notas</a></p>` : ""}`;
}
function itemNota(n, comEmpresa = true, comDet = true) {
  return `<li class="item nota">
    <div class="item__topo">
      ${comEmpresa ? (n.doc ? `<a class="item__titulo" href="#compras-${n.doc}">${esc(n.credor)}</a>` : `<span class="item__titulo">${esc(n.credor)}</span>`) : `<span class="item__titulo">${esc(n.nota || "Nota")}</span>`}
      ${n.estado === "atrasado" ? selo("critico", `vencida há ${dias(n.dias)}`) : n.estado === "recusado" ? selo("atencao", "nota não aprovada") : selo("neutro", "no prazo")}
      <span class="item__valor">${reaisCheio(n.valor)}</span></div>
    <p class="pequeno">${esc(n.tipo || "")}${n.tipo ? " · " : ""}vencimento ${esc(n.vencimento)} · situação na fila: ${esc(n.situacao)} · ${esc(n.orgao)}</p>
    ${n.estado === "recusado" ? `<p class="pequeno discreto">"Não aprovado" quer dizer que a prefeitura não aprovou este documento para pagamento na fila oficial. O portal não informa o motivo (pode ser nota com erro, serviço não atestado ou valor contestado).</p>` : ""}
    <p class="pequeno discreto">${esc(n.fonte || "")}${comEmpresa && n.nota ? " · " + esc(n.nota) : ""}${n.empenho ? " · " + esc(n.empenho) : ""}</p>
    ${comDet ? detalheFixo(`nota-${n.doc || n.credor}-${n.nota || ""}-${n.empenho || ""}-${n.valor}-${n.vencimento}`, detNota(n), "Ver detalhes da nota") : ""}
  </li>`;
}
function comprasAtrasos(C) {
  const F = C.fila;
  const tipos = ["Todos", ...new Set(F.lista_atrasadas.map((n) => n.tipo).filter(Boolean))];
  const tipo = estado.tipoAtr || "Todos", q = semAcento(estado.buscaAtr);
  const lista = F.lista_atrasadas.filter((n) => (tipo === "Todos" || n.tipo === tipo) && (!q || casaBusca(n.credor, q)));
  const { itens, botao } = mais(lista, "limAtr", 30);
  return `<section class="bloco" style="margin-top:28px">
    <h2>Pagamentos atrasados</h2>
    <p>Notas fiscais que entraram na fila de pagamento da prefeitura e dos fundos, já passaram do vencimento e não constam como pagas, segundo o painel oficial "Fila de Pagamento" do portal da prefeitura.</p>
    <div class="cifras">
      ${cifra(reais(F.valor_atrasado), `${nf(F.atrasadas)} notas vencidas e não pagas`, "cifra--critico")}
      ${cifra(reais(F.valor_pendente - F.valor_atrasado), "Ainda dentro do prazo")}
      ${cifra(nf(F.recusadas), "Notas não aprovadas pela prefeitura", "cifra--laranja")}
    </div>
    <div class="controles"><input class="busca" data-busca="buscaAtr" type="search" placeholder="Buscar fornecedor" value="${esc(estado.buscaAtr || "")}" aria-label="Buscar fornecedor"></div>
    <div class="controles" role="group" aria-label="Tipo">${tipos.map((t) => `<button class="chip" data-tipoatr="${esc(t)}" aria-pressed="${t === tipo}">${esc(t)}</button>`).join("")}</div>
    <p class="discreto pequeno">Mostrando as ${nf(lista.length)} notas mais antigas${lista.length < F.atrasadas ? ` (de ${nf(F.atrasadas)})` : ""}.</p>
    <ul class="itens">${itens.map((n) => itemNota(n)).join("")}</ul>${botao}
    <div class="aviso" style="margin-top:24px"><p>${F.conciliadas ? `${nf(F.conciliadas)} notas que a fila mostrava como pendentes tinham pagamento correspondente no portal de despesas (mesma empresa, mesmo empenho e valor) e foram tratadas como pagas. ` : ""}Atraso na fila pode ser falta de dinheiro, pendência na documentação da empresa ou falta de atualização do painel. É um ponto para perguntar à prefeitura, não uma conclusão.</p></div>
    ${fonte("compras", ["mo_fila", "mo_pagamentos"])}
  </section>`;
}

function fichaEmpresa(e, C, det) {
  const ks = C.contratos.filter((c) => e.contratos?.includes(c.id));
  const doc = "empresa:" + e.doc;
  e = { ...e, ...(det && !det.erro ? det : {}) };
  const detalhe = !det ? esqueletoFicha("lista")
    : det.erro ? `<div class="ficha__secao"><p class="discreto">Não foi possível carregar os pagamentos e as notas desta empresa.</p></div>` : "";
  const anos = Object.entries(e.pago_ano).map(([nome, valor]) => ({ nome, valor }));
  const pctPago = e.contratado ? (100 * e.pago) / e.contratado : null;
  return `
  <div class="ficha__capa"><span class="pessoa__rosto empresa__selo" aria-hidden="true">${e.tipo === "PF" ? "PF" : esc(iniciais(e.nome) || "?")}</span>
    <div><h2 id="ficha-titulo">${esc(e.nome)}</h2><p>${e.tipo === "PF" ? "Pessoa física · CPF " : "CNPJ "}${esc(e.doc_fmt)}</p></div>
    ${e.maior_atraso ? `<div class="carimbo carimbo--critico">${dias(e.maior_atraso)}<span>maior atraso</span></div>` : pctPago != null ? `<div class="carimbo">${pct(Math.min(pctPago, 999), 0)}<span>do contratado já pago</span></div>` : ""}
  </div>
  <div class="ficha__secao"><div class="cifras">
    ${cifra(reais(e.contratado), `Contratado em ${nf(e.n_contratos)} contrato(s) no PNCP`)}
    ${cifra(reais(e.pago), `Recebeu em ${nf(e.n_pagamentos)} pagamentos`, "cifra--laranja")}
    ${cifra(reais(e.pendente), "A receber (notas na fila)")}
    ${e.atrasado ? cifra(reais(e.atrasado), `Atrasado em ${nf(e.n_atrasadas)} notas`, "cifra--critico") : ""}
  </div>${fonte("compras")}</div>
  ${anos.length ? `<div class="ficha__secao"><h3>Recebido por ano</h3>${barras(anos, { cor: "barra__fill--laranja" })}${fonte("compras", ["mo_pagamentos"])}</div>` : ""}
  ${ks.length ? `<div class="ficha__secao"><h3>Contratos</h3><ul class="itens">${ks.map((c) => itemContrato(c, false)).join("")}</ul>${fonte("compras", ["pncp", "mo_pagamentos"])}</div>` : `<div class="ficha__secao"><p class="discreto">Nenhum contrato desta empresa publicado no PNCP desde ${C.desde || 2025}. Os pagamentos podem vir de contratos mais antigos, de atas de registro de preços ou de dispensas não publicadas.</p>${fonte("compras", ["pncp"])}</div>`}
  ${detalhe}
  ${e.notas_pendentes?.length ? `<div class="ficha__secao"><h3>Notas na fila de pagamento</h3><ul class="itens">${e.notas_pendentes.map((n) => itemNota(n, false)).join("")}</ul>${fonte(doc, ["mo_fila", "mo_pagamentos"])}</div>` : ""}
  ${e.secretarias.length ? `<div class="ficha__secao"><h3>Quem pagou</h3>${barras(e.secretarias, { cor: "barra__fill--azul" })}${fonte("compras", ["mo_pagamentos"])}</div>` : ""}
  ${e.licitacoes.length ? `<div class="ficha__secao"><h3>Licitações citadas nos pagamentos</h3>${barras(e.licitacoes)}${fonte("compras", ["mo_pagamentos"])}</div>` : ""}
  ${e.ultimos?.length ? `<div class="ficha__secao"><h3>Últimos pagamentos</h3><ul class="itens">${e.ultimos.map((p) => `<li class="item"><div class="item__topo"><span class="discreto">${esc(p.data)}</span><span class="pequeno">${esc(p.orgao)}${p.licitacao?.trim() ? ` · licitação ${esc(p.licitacao)}` : ""}</span><span class="item__valor">${reaisCheio(p.valor)}</span></div><p class="pequeno">${esc(frase(p.descricao))}</p></li>`).join("")}</ul>${fonte(doc, ["mo_pagamentos"])}</div>` : ""}`;
}

// ------------------------------------------------------------ dinheiro parado
const gruposConv = {
  todos: "Todos",
  sem_conclusao: "Prazo acabou sem conclusão",
  andamento: "Em andamento",
  contas: "Prestação de contas pendente",
  irregular: "Contas rejeitadas ou inadimplência",
  perdido: "Anulados",
  concluido: "Concluídos",
};
const seloGrupo = { sem_conclusao: ["atencao", "Prazo encerrado sem conclusão registrada"], andamento: ["neutro", "Em andamento"], contas: ["atencao", "Prestação de contas pendente"], irregular: ["critico", "Irregularidade registrada"], perdido: ["critico", "Anulado: dinheiro não veio"], concluido: ["bom", "Concluído"] };

// O que cada situação do sistema federal quer dizer. O Portal da Transparência publica só a situação do
// convênio, não o motivo: o motivo (contas que faltaram, gasto não aceito, prazo) fica no processo do órgão
// federal que repassou o dinheiro. Por isso o detalhe explica a situação e diz onde está o processo.
const SIGNIFICA_SITUACAO = {
  "inadimplente": "O órgão federal registrou que uma obrigação do convênio não foi cumprida pela prefeitura: em geral, as contas não foram prestadas no prazo ou não foram aprovadas. Enquanto o registro durar, o município pode ficar impedido de receber novos repasses.",
  "inadimplência suspensa": "Houve registro de inadimplência neste convênio (obrigação não cumprida, em geral contas não prestadas ou não aprovadas), mas o registro está suspenso. A suspensão acontece, por exemplo, por decisão judicial ou quando a gestão seguinte comprova que tomou providências contra o responsável. O caso não está encerrado.",
  "prestação de contas rejeitada": "A prefeitura prestou contas de como usou o dinheiro, e o órgão federal não as aprovou. Isso pode levar à cobrança de devolução do dinheiro e à abertura de tomada de contas especial no órgão e no Tribunal de Contas da União.",
  "aguardando prestação de contas": "O prazo do convênio acabou e o órgão federal espera que a prefeitura mostre como usou o dinheiro.",
  "prestação de contas enviada para análise": "A prefeitura enviou as contas; o órgão federal ainda não concluiu a análise.",
  "prestação de contas em análise": "A prefeitura enviou as contas; o órgão federal está analisando.",
  "convênio anulado": "O convênio foi cancelado. O dinheiro combinado e não liberado não vem mais.",
  "excluído": "O convênio foi excluído do sistema federal. O dinheiro combinado e não liberado não vem mais.",
  "rescindido": "O convênio foi encerrado antes do fim, por uma das partes. O dinheiro combinado e não liberado não vem mais.",
  "arquivado": "O órgão federal arquivou o processo do convênio.",
  "concluído": "O convênio terminou e foi dado como concluído.",
  "em execução": "O convênio está dentro do prazo, em andamento.",
  "normal": "Não há pendência registrada no sistema federal.",
  "adimplente": "Não há pendência registrada no sistema federal.",
};
// caixa que explica um alerta: o que o rótulo quer dizer, os números que levaram a ele e onde ver o motivo
const explica = (tom, titulo, texto, onde = "") => `<div class="situacao-conv situacao-conv--${tom}"><p><b>${titulo}</b> ${texto}</p>${onde ? `<p class="pequeno discreto">${onde}</p>` : ""}</div>`;

// obra com alerta (lista de obras de Dinheiro parado): por quê, com os números do próprio contrato
function alertaObra(chave) {
  const ob = (pronto("parado")?.obras_contratos || []).find((o) => o.alerta && o.det && "contrato-" + o.det.replace(/\W+/g, "-") === chave);
  if (!ob) return "";
  const onde = "Para entender o caso, peça à prefeitura (e-SIC ou Câmara) os boletins de medição da obra e as notas de empenho deste contrato.";
  if (/metade/.test(ob.alerta))
    return explica("irregular", `Alerta: ${esc(ob.alerta.toLowerCase())}.`, `O contrato terminou${ob.fim ? ` em ${dataBR(ob.fim)}` : ""} e os pagamentos ligados a ele no portal da prefeitura somam <b>${reais(ob.pago || 0)}</b> de <b>${reais(ob.valor)}</b> (${pct(ob.pct_pago || 0, 0)}). Pode ser obra entregue menor que o previsto, pagamento feito por outra fonte ou registro incompleto: o portal não diz qual.`, onde);
  return explica("contas", `Alerta: ${esc(ob.alerta.toLowerCase())}.`, `O contrato foi assinado em <b>${dataBR(ob.assinatura)}</b> e continua em vigor, mas nenhum pagamento ligado a ele aparece no portal de despesas da prefeitura. Pode ser obra que ainda não começou, atraso na medição ou pagamento registrado de outra forma: o portal não diz qual.`, onde);
}
// licitação revogada, anulada ou suspensa
const SIGNIFICA_LIC = {
  revogada: "A prefeitura desistiu desta licitação por conveniência ou interesse público (art. 71 da Lei 14.133/2021): ela não segue e nada é comprado por ela.",
  anulada: "A licitação foi cancelada por ilegalidade ou erro no processo (art. 71 da Lei 14.133/2021): ela não segue e nada é comprado por ela.",
  suspensa: "A licitação está parada temporariamente, por decisão da própria prefeitura, de tribunal de contas ou da Justiça.",
};
function situacaoLic(d) {
  const sig = SIGNIFICA_LIC[(d.situacao || "").toLowerCase()];
  return sig ? explica(/suspens/i.test(d.situacao) ? "contas" : "irregular", `Situação no PNCP: ${esc(d.situacao.toLowerCase())}.`, sig,
    "O PNCP registra a situação, mas não o motivo. O motivo costuma estar no termo de revogação, anulação ou suspensão publicado nos documentos desta licitação.") : "";
}
// emenda Pix com plano impedido
const explicaPixImpedido = () => explica("irregular", "Plano de ação impedido.",
  "O sistema federal das emendas Pix (Transferegov) marca o plano de ação como impedido quando há um impedimento para executar a emenda. Isso acontece, por exemplo, quando o município não apresentou no prazo o plano de trabalho de emendas Pix anteriores, ou por impedimento técnico previsto na lei de diretrizes orçamentárias.",
  "O Portal da Transparência publica só a situação. O motivo deste caso fica no plano de ação, no Transferegov (especiais.transferegov.sistema.gov.br), ou pode ser pedido à prefeitura.");
// emenda com valor cancelado ou aguardando
function explicaEmenda(e) {
  return (e.cancelado ? explica("irregular", `${reais(e.cancelado)} cancelados.`, "Parte do dinheiro reservado (empenhado) para esta emenda ficou para pagar em anos seguintes (restos a pagar) e foi cancelada: não será mais paga. O cancelamento acontece, por exemplo, por impedimento técnico, falta de execução no prazo ou decisão do governo.",
      "O portal não publica o motivo de cada cancelamento. O órgão que executa a emenda pode informar, via Fala.BR (falabr.cgu.gov.br), indicando o código da emenda.") : "")
    + (e.aguardando ? explica("contas", `${reais(e.aguardando)} aguardando.`, "Valor reservado (empenhado) para esta emenda que ainda não foi pago nem cancelado.") : "");
}
function situacaoConvenio(c) {
  const sit = c.situacao.toLowerCase(), sig = SIGNIFICA_SITUACAO[sit];
  const venceu = c.grupo === "sem_conclusao" ? " O prazo do convênio já acabou e o sistema não registra conclusão nem prestação de contas aprovada." : "";
  const alerta = ["irregular", "contas", "perdido"].includes(c.grupo);
  return `<div class="situacao-conv${alerta ? " situacao-conv--" + c.grupo : ""}"><p><b>Situação no sistema federal: ${esc(sit)}.</b> ${sig ? esc(sig) : ""}${venceu}</p>
    ${alerta ? `<p class="pequeno discreto">O Portal da Transparência publica a situação, mas não o motivo detalhado. O motivo e os documentos ficam no processo do órgão que repassou o dinheiro: ${esc(c.concedente)}${c.det?.processo ? `, processo ${esc(c.det.processo)}` : ""}${c.det?.numero_original ? `, convênio original ${esc(c.det.numero_original)}` : ""}. Para ver, faça um pedido de acesso à informação no Fala.BR (falabr.cgu.gov.br) indicando o número do convênio, ${esc(c.numero)}.</p>` : ""}
    <p class="pequeno discreto">Vigência: ${dataBR(c.inicio)} a ${dataBR(c.fim)}.</p></div>`;
}
function detConvenio(c) {
  const d = c.det, lib = d.liberacoes || [];
  return situacaoConvenio(c) + campos([["Número", esc(c.numero) + (d.numero_original ? ` (original ${esc(d.numero_original)})` : "")], ["Instrumento", esc(d.instrumento)],
      ["Quem repassa", esc(c.concedente) + (d.ug_concedente && d.ug_concedente !== c.concedente ? ` · ${esc(d.ug_concedente)}` : "")], ["Processo", esc(d.processo)],
      ["Publicado em", esc(d.publicado)], ["Valor combinado", reaisCheio(c.valor)], ["Liberado", reaisCheio(c.liberado)],
      ["Falta liberar", c.valor > c.liberado ? reaisCheio(c.valor - c.liberado) : ""], ["Contrapartida da prefeitura", c.contrapartida ? reaisCheio(c.contrapartida) : ""],
      ["Última liberação", c.ultima_liberacao ? `${dataBR(c.ultima_liberacao)}${d.ultima_liberacao_valor ? ", " + reaisCheio(d.ultima_liberacao_valor) : ""}` : ""]])
    + (c.objeto.length > 150 ? `<p class="pequeno">${esc(frase(c.objeto))}</p>` : "")
    + desdobra(`Liberações do dinheiro (${nf(lib.length)})`, lib.length ? `<ul class="itens itens--dentro">${lib.map((o) => `<li class="item"><div class="item__topo"><span class="discreto">${esc(o.data)}</span><span class="pequeno discreto">ordem bancária ${esc(o.ordem)}</span><span class="item__valor">${reaisCheio(o.valor)}</span></div></li>`).join("")}</ul>` : `<p class="discreto pequeno">Nenhuma ordem bancária registrada para este convênio.</p>`)
    + (d.emendas?.length ? desdobra("Emendas parlamentares ligadas", `<ul class="docs">${d.emendas.map((e) => `<li>${link(`https://portaldatransparencia.gov.br/emendas/detalhe?codigoEmenda=${e.codigo}`, "Emenda " + e.codigo)}${e.autor ? `<span class="pequeno">${esc(e.autor)}</span>` : ""}</li>`).join("")}</ul>`) : "");
}
function detEmenda(e) {
  return explicaEmenda(e) + campos([["Código", e.url ? link(e.url, e.codigo) : esc(e.codigo)], ["Área", esc(e.funcao) + (e.subfuncao ? ` · ${esc(e.subfuncao)}` : "")], ["Programa", esc(e.programa)],
      ["Plano orçamentário", esc(e.plano)], ["Onde aplicar", esc(e.localidade)], ["Reservado (empenhado)", reaisCheio(e.empenhado)], ["Liquidado no ano", reaisCheio(e.liquidado || 0)],
      ["Pago no ano", reaisCheio(e.pago_no_ano || 0)], ["Pago em anos seguintes (restos a pagar)", e.rp_pagos ? reaisCheio(e.rp_pagos) : ""],
      ["Cancelado", e.cancelado ? reaisCheio(e.cancelado) : ""], ["Ainda aguardando", e.aguardando ? reaisCheio(e.aguardando) : ""]])
    + (e.convenios?.length ? desdobra("Convênios da emenda", `<ul class="docs">${e.convenios.map((c) => `<li>${link(c.url, "Convênio " + c.numero)}<span class="pequeno">${esc(frase(c.objeto))} · ${reais(c.valor)}</span></li>`).join("")}</ul>`) : "")
    + (e.favorecidos?.length ? desdobra("Quem recebeu em Lagarto", barras(e.favorecidos, { cor: "barra__fill--laranja" })) : "");
}

paginas.parado = () => {
  const P = pronto("parado");
  if (!P) return esperando("parado");
  if (P.erro) return falhou("parado");
  const R = P.resumo;
  const grupo = estado.grupoConv || "todos", soObras = estado.soObras === "sim", q = semAcento(estado.buscaConv);
  const lista = P.convenios.filter((c) => (grupo === "todos" || c.grupo === grupo) && (!soObras || c.obra) && (!q || casaBusca(c.objeto + " " + c.autores.join(" ") + " " + c.convenente + " " + c.numero, q)));
  const { itens, botao } = mais(lista, "limConv", 25);
  const contagem = (g) => P.convenios.filter((c) => (g === "todos" || c.grupo === g) && (!soObras || c.obra)).length;
  const caixa = P.caixa.filter((c) => !c.nome.startsWith("Total"));
  const rp = P.restos;
  const obras = P.obras_contratos;
  return `<div class="pagina entrando">
    <header><h1>Dinheiro parado: o que chegou, o que se perdeu e o que não virou entrega</h1>
      <p>Verbas destinadas a Lagarto que foram canceladas, que ainda não foram liberadas, obras com prazo vencido sem conclusão registrada e dinheiro carimbado parado no caixa.</p></header>

    <ol class="trilha" aria-label="Do anúncio à entrega">
      <li class="trilha__passo"><span class="trilha__n">1</span><b>Prometido</b><span>Emenda ou convênio aprovado em Brasília</span></li>
      <li class="trilha__passo"><span class="trilha__n">2</span><b>Liberado</b><span>Dinheiro depositado na conta da prefeitura</span></li>
      <li class="trilha__passo"><span class="trilha__n">3</span><b>Usado</b><span>Obra ou compra contratada e paga</span></li>
      <li class="trilha__passo"><span class="trilha__n">4</span><b>Prestado contas</b><span>Prefeitura comprova a entrega</span></li>
    </ol>
    <p class="discreto pequeno">Em cada passo o dinheiro pode parar. Os números abaixo mostram onde.</p>

    <div class="cifras">
      ${cifra(reais(R.perdido + R.emendas_canceladas), "Perdido: convênios anulados e emendas canceladas", "cifra--critico", { v: R.perdido + R.emendas_canceladas, f: "reais" })}
      ${cifra(reais(R.a_liberar + R.emendas_aguardando), "Prometido e ainda não liberado", "cifra--laranja", { v: R.a_liberar + R.emendas_aguardando, f: "reais" })}
      ${cifra(reais(R.sem_conclusao), `Liberado em ${nf(R.n_sem_conclusao)} convênios com prazo vencido sem conclusão`, "cifra--laranja", { v: R.sem_conclusao, f: "reais" })}
      ${R.caixa_vinculado ? cifra(reais(R.caixa_vinculado), `Dinheiro carimbado parado no caixa (fim de ${R.caixa_ano})`, "", { v: R.caixa_vinculado, f: "reais" }) : ""}
    </div>
    ${fonte("parado", ["cgu_convenios", "cgu_emendas", "siconfi"])}

    <section class="bloco" id="convenios">
      <h2>Convênios e repasses federais para Lagarto</h2>
      <p>Cada convênio tem um valor combinado, um valor já liberado e um prazo. Quando o prazo acaba e o sistema federal não registra conclusão nem prestação de contas aprovada, a obra ou a compra precisa ser conferida.</p>
      <div class="controles"><input class="busca" data-busca="buscaConv" type="search" placeholder="Buscar: pavimentação, praça, nome do deputado…" value="${esc(estado.buscaConv || "")}" aria-label="Buscar convênio"></div>
      <div class="controles" role="group" aria-label="Situação">
        ${Object.entries(gruposConv).map(([k, t]) => `<button class="chip" data-grupoconv="${k}" aria-pressed="${k === grupo}">${t} <span class="chip__n">${contagem(k)}</span></button>`).join("")}
        <button class="chip chip--alterna" data-soobras="${soObras ? "nao" : "sim"}" aria-pressed="${soObras}">Só obras</button>
      </div>
      <ul class="itens">${itens.map((c) => `<li class="item conv conv--${c.grupo}">
        <div class="item__topo"><span class="item__titulo">${esc(frase(c.objeto).slice(0, 150))}${c.objeto.length > 150 ? "…" : ""}</span><span class="item__valor">${reais(c.valor)}</span></div>
        <p class="conv__selos">${selo(...(c.grupo === "irregular" ? ["critico", "Irregularidade registrada: " + c.situacao.toLowerCase()] : seloGrupo[c.grupo]))}${c.anos_vencido ? ` <span class="pequeno discreto">prazo acabou há ${nf(c.anos_vencido, 1).replace(",0", "")} ano${c.anos_vencido >= 2 ? "s" : ""}</span>` : ""}${c.obra ? ` ${selo("neutro", "obra")}` : ""}</p>
        ${c.grupo !== "perdido" ? regua(c.liberado, c.valor, { rotulo: "liberado", cls: "regua--azul" }) : ""}
        <p class="pequeno discreto">${esc(c.orgao)} · ${esc(c.convenente)} · vigência ${dataBR(c.inicio)} a ${dataBR(c.fim)} · situação oficial: ${esc(c.situacao)}${c.autores.length ? ` · emenda de <b>${c.autores.map(esc).join(", ")}</b>` : ""} · <a href="${esc(c.url)}" target="_blank" rel="noopener">ver no Portal da Transparência</a></p>
        ${c.det ? detalheFixo("conv-" + c.numero, detConvenio(c), "Ver detalhes: liberações, emendas e prazos") : ""}
      </li>`).join("") || `<li class="item"><p>Nada encontrado com esses filtros.</p></li>`}</ul>${botao}
      ${fonte("parado", ["cgu_convenios", "cgu_emendas"])}
    </section>

    ${obras.length ? `<section class="bloco" id="obras">
      <h2>Obras contratadas pela prefeitura</h2>
      <p>Contratos de obras e serviços de engenharia publicados no PNCP, com o que já foi pago. Em destaque, os que pedem explicação.</p>
      <ul class="itens">${mais(obras, "limObras", 10).itens.map((o) => `<li class="item">
        <div class="item__topo">${o.doc ? `<a class="item__titulo" href="#compras-${o.doc}">${esc(o.fornecedor)}</a>` : `<span class="item__titulo">${esc(o.fornecedor)}</span>`}${o.alerta ? selo("atencao", esc(o.alerta)) : selo(o.status === "Em vigor" ? "bom" : "neutro", o.status)}<span class="item__valor">${reais(o.valor)}</span></div>
        <p>${esc(frase(o.objeto).slice(0, 240))}${o.objeto.length > 240 ? "…" : ""}</p>
        ${regua(o.pago, o.valor)}
        <p class="pequeno discreto">Contrato ${esc(o.numero)} · assinado em ${dataBR(o.assinatura)} · vigência até ${dataBR(o.fim)} · ${esc(o.orgao)} · <a href="${esc(o.url)}" target="_blank" rel="noopener">contrato no PNCP</a></p>
        ${detalhe(o.det && "contrato:" + o.det, "Ver detalhes: pagamentos, aditivos, itens e documentos")}
      </li>`).join("")}</ul>${mais(obras, "limObras", 10).botao}
      ${fonte("parado", ["pncp", "mo_pagamentos"])}
    </section>` : ""}

    <section class="bloco duas">
      <div>
        <h2>Emendas que não chegaram inteiras</h2>
        <p>Valor reservado (empenhado) pelo governo federal para Lagarto, comparado com o que foi pago. "Cancelado" é dinheiro que não vem mais.</p>
        <ul class="itens">${P.emendas.slice(0, 8).map((e) => `<li class="item">
          <div class="item__topo"><span class="item__titulo">${esc(e.autor)} · ${e.ano}</span>${e.cancelado ? selo("critico", `${reais(e.cancelado)} cancelados`) : ""}${e.aguardando ? selo("atencao", `${reais(e.aguardando)} aguardando`) : ""}</div>
          <p class="pequeno">${esc(e.acao)} · ${esc(e.tipo)}</p>
          ${regua(e.pago, e.empenhado)}
          ${detalheFixo("em-" + e.codigo + "-" + e.ano, detEmenda(e), "Ver detalhes: valores, destino e quem recebeu")}
        </li>`).join("")}</ul>
        ${fonte("parado", ["cgu_emendas"])}
      </div>
      <div>
        <h2>Dinheiro carimbado parado no caixa</h2>
        <p>No fim de ${R.caixa_ano}, a prefeitura tinha ${reais(R.caixa_vinculado)} em contas de recursos que só podem ser usados numa área específica. Parte é normal (pagamentos a fazer), mas saldo alto e constante pode indicar dinheiro que chegou e não foi usado.</p>
        ${barras(caixa.map((c) => ({ nome: c.nome, valor: c.valor })), { cor: "barra__fill--azul" })}
        ${rp ? `<h3 style="margin-top:30px">Despesas canceladas em ${rp.ano}</h3>
        <p>Restos a pagar são despesas de anos anteriores que ficaram para pagar depois. Em ${rp.ano}, <b>${reais(rp.processados_cancelados)}</b> em despesas que já tinham sido conferidas como entregues foram canceladas, além de <b>${reais(rp.nao_processados_cancelados)}</b> em despesas ainda não entregues.</p>
        <div class="aviso"><p>Cancelar despesa já entregue significa que o fornecedor pode ter ficado sem receber, ou que o registro estava errado. Vale pedir a lista à prefeitura pelo e-SIC.</p></div>` : ""}
        ${fonte("parado", ["siconfi"])}
      </div>
    </section>

    ${P.pix_impedidos.length ? `<section class="bloco">
      <h2>Emendas Pix com plano impedido</h2>
      <p>O sistema federal marcou estes planos de ação como impedidos: a emenda não pode ser executada enquanto o impedimento durar. Abra o detalhe para ver o que isso quer dizer e onde está o motivo.</p>
      <ul class="itens">${P.pix_impedidos.map((p) => `<li class="item"><div class="item__topo"><span class="item__titulo">${esc(p.autor)}</span>${selo("critico", "Impedido")}<span class="discreto pequeno">plano ${esc(p.plano.toLowerCase())}</span><span class="item__valor">${reais(p.valor)}</span></div><p>${esc(p.objeto)}</p>
        ${detalheFixo("pix-" + p.emenda + "-" + p.plano_acao, explicaPixImpedido() + campos([["Emenda", esc(p.emenda)], ["Plano de ação", esc(p.plano_acao)], ["Programa", esc(p.programa)], ["Situação do plano de trabalho", esc(p.plano)], ["Situação do plano de ação", esc(p.acao)]]) + (p.objeto_completo && p.objeto_completo !== p.objeto ? `<p class="pequeno">${esc(p.objeto_completo)}</p>` : ""))}</li>`).join("")}</ul>
      ${fonte("parado", ["cgu_emendas"])}
    </section>` : ""}

    <section class="bloco">
      <h2>Confira as obras no mapa oficial</h2>
      <p>Os painéis federais de obras mostram fotos, percentual executado e se a obra está paralisada. Eles bloqueiam a coleta automática, então não estão neste site. Abra e busque por Lagarto (SE):</p>
      <p><a class="botao" href="https://obrasgov.gestao.gov.br/obrasgov/painel/" target="_blank" rel="noopener">Obrasgov: obras com dinheiro federal</a>
         <a class="botao botao--claro" href="https://simec.mec.gov.br/painelObras/" target="_blank" rel="noopener">SIMEC: escolas e creches</a>
         <a class="botao botao--claro" href="https://www.tce.se.gov.br/" target="_blank" rel="noopener">Tribunal de Contas de Sergipe</a></p>
      <div class="aviso"><p>Nada nesta página é acusação. "Prazo encerrado sem conclusão registrada" pode ser só atraso de atualização no sistema federal. Cada item tem o link para a fonte. Para cobrar, use o e-SIC da prefeitura ou procure a Câmara Municipal e o Ministério Público.</p></div>
    </section>
  </div>`;
};
paginas.parado.depois = () => {
  ligaChips("grupoconv", "grupoConv"); ligaChips("soobras", "soObras");
  ligaBusca("buscaConv");
};

// ------------------------------------------------------------ fichas
// lista filtrável dentro da ficha: chips (data-f), busca e "mostrar mais", sem redesenhar a ficha inteira
const tag = (pre, txt) => pre + "-" + slug(String(txt || ""));
function filtravel(id, { chips = [], itens, busca = "Buscar", passo = 15, vazio = "Nada encontrado." }) {
  return `<div class="filtravel" data-filtravel="${id}" data-passo="${passo}">
    ${chips.length ? `<div class="controles controles--rolagem" role="group" aria-label="Filtrar">${chips.map(([f, rot, n], k) =>
      `<button class="chip" data-f="${esc(f)}" aria-pressed="${k === 0}">${esc(rot)}${n != null ? ` <span class="chip__n">${nf(n)}</span>` : ""}</button>`).join("")}</div>` : ""}
    <input class="busca busca--ficha" type="search" placeholder="${esc(busca)}" aria-label="${esc(busca)}">
    <p class="filtravel__conta discreto pequeno" aria-live="polite"></p>
    <ul class="itens">${itens.join("")}</ul>
    <p class="filtravel__vazio discreto" hidden>${esc(vazio)}</p>
    <div class="filtravel__paginas"></div>
  </div>`;
}
function ligaFiltraveis(raiz) {
  $$(".filtravel", raiz).forEach((box) => {
    const passo = +box.dataset.passo, lis = $$(":scope > .itens > li", box);
    let f = "", q = "", pg = 1;
    const sem = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    lis.forEach((li) => (li._t = sem(li.textContent)));
    const aplica = () => {
      const ok = lis.filter((li) => (!f || (li.dataset.tags || "").split(" ").includes(f)) && (!q || li._t.includes(q)));
      const total = Math.max(1, Math.ceil(ok.length / passo));
      pg = Math.min(pg, total);
      lis.forEach((li) => (li.hidden = true));
      ok.slice((pg - 1) * passo, pg * passo).forEach((li) => (li.hidden = false));
      $(".filtravel__conta", box).textContent = ok.length === lis.length ? `${nf(lis.length)} ${lis.length === 1 ? "item" : "itens"}` : `${nf(ok.length)} de ${nf(lis.length)}`;
      $(".filtravel__vazio", box).hidden = ok.length > 0;
      const barra = $(":scope > .filtravel__paginas", box);
      barra.innerHTML = total > 1 ? barraPaginas(pg, total, ok.length, passo, "data-fp") : "";
      $$("[data-fp]", barra).forEach((b) => b.addEventListener("click", () => {
        pg = +b.dataset.fp; aplica();
        $(":scope > .itens", box).scrollIntoView({ block: "nearest", behavior: reduzMov ? "auto" : "smooth" });
      }));
    };
    $$("[data-f]", box).forEach((b) => b.addEventListener("click", () => {
      $$("[data-f]", box).forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      f = b.dataset.f; pg = 1; aplica();
    }));
    let t;
    $(".busca", box).addEventListener("input", (e) => { clearTimeout(t); t = setTimeout(() => { q = sem(e.target.value.trim()); pg = 1; aplica(); }, 180); });
    aplica();
  });
  // atalhos do topo da ficha: rolam até a seção sem mexer no endereço (o endereço é o roteador)
  $$("[data-ir]", raiz).forEach((b) => b.addEventListener("click", () => $(`#${b.dataset.ir}`, raiz)?.scrollIntoView({ behavior: reduzMov ? "auto" : "smooth", block: "start" })));
}
const atalhos = (lista) => `<nav class="ficha__atalhos" aria-label="Seções da ficha">${lista.filter(Boolean).map(([id, rot]) => `<button type="button" data-ir="${id}">${esc(rot)}</button>`).join("")}</nav>`;
const carregandoFicha = (det, txt) => !det ? esqueletoFicha("completa")
  : det.erro ? `<div class="ficha__secao"><p class="discreto">Não foi possível carregar o detalhe desta ficha. Tente de novo em alguns minutos.</p></div>` : "";
const contaTipos = (lista, campo) => Object.entries(lista.reduce((a, i) => ((a[i[campo]] = (a[i[campo]] || 0) + 1), a), {})).sort((a, b) => b[1] - a[1]);
const SELO_SIT = { "Virou norma": "bom", "Em tramitação": "atencao", "Tramitação encerrada": "neutro" };


// ------------------------------------------------------------ detalhes nas fichas de vereadores, deputados e senadores
const S = () => VERSAO === "simples";
const linkLinha = (pares) => { const ok = pares.filter(([u]) => u); return ok.length ? `<p class="links-det">${ok.map(([u, t]) => link(u, t)).join(" · ")}</p>` : ""; };
function detProposicao(i, nome) {
  const autoria = i.coautores.length ? (i.primeiro ? `${esc(nome)} é o primeiro autor, com ${esc(i.coautores.join(", "))}.` : `${esc(nome)} assinou junto; o primeiro autor é ${esc(i.coautores[0])}${i.coautores.length > 1 ? ` (com ${esc(i.coautores.slice(1).join(", "))})` : ""}.`) : `Apresentado só por ${esc(nome)}.`;
  const sit = i.lei ? `Virou <b>${esc(i.lei)}</b>.` : i.situacao === "Em tramitação" ? "Ainda está em tramitação na Câmara." : i.situacao === "Tramitação encerrada" ? "A tramitação terminou sem virar norma." : esc(i.situacao || "");
  const explica = { "Indicação": "Indicação é um pedido ao prefeito. A prefeitura não é obrigada a atender.", "Requerimento": "Requerimento pede uma informação ou uma providência.", "Projeto de lei": "Projeto de lei só vira lei se for aprovado pela Câmara e sancionado pelo prefeito.", "Moção": "Moção é uma manifestação da Câmara (apoio, aplauso, repúdio). Não obriga ninguém." }[i.tipo];
  return `<p class="simples__frase">${esc(i.ementa)}</p>
    ${S() ? frasesDet([`${esc(i.tipo)} nº ${i.numero}/${i.ano}, apresentada em <b>${dataBR(i.data)}</b>.`, sit, autoria, i.locais.length ? `Lugar citado: <b>${i.locais.map(esc).join(", ")}</b>.` : "", explica])
      : campos([["Tipo", esc(i.tipo)], ["Número", `${i.numero}/${i.ano}`], ["Apresentada em", dataBR(i.data)], ["Situação", i.lei ? `Virou ${esc(i.lei)}` : esc(i.situacao)],
        ["Tema", i.tema !== "Outros" ? esc(i.tema) : ""], ["Lugares citados", i.locais.map(esc).join(", ")]]) + `<p class="pequeno">${autoria}</p>${explica ? `<p class="discreto pequeno">${explica}</p>` : ""}`}
    ${linkLinha([[i.url, "Ver no sistema da Câmara (SAPL)"], [i.pdf, "Texto completo (PDF)"]])}`;
}
function detLei(l) {
  return `<p class="simples__frase">${esc(l.ementa)}</p>
    ${S() ? frasesDet([`É a <b>${esc(l.titulo)}</b>.`, `Nasceu do projeto <b>${esc(l.projeto)}</b>.`]) : campos([["Norma", esc(l.titulo)], ["Projeto de origem", esc(l.projeto)]])}
    ${linkLinha([[l.url, "Texto da norma"], [l.projeto_url, "Projeto de origem"]])}`;
}
function detProjeto(x, nome) {
  const autoria = x.proprio ? `${esc(nome)} é o autor principal${x.n_autores > 1 ? `, com mais ${x.n_autores - 1} parlamentar${x.n_autores > 2 ? "es" : ""}` : ""}.` : `${esc(nome)} assinou junto; o primeiro autor é ${esc(x.primeiro_autor)}${x.n_autores > 2 ? ` (e mais ${x.n_autores - 2})` : ""}.`;
  return `<p class="simples__frase">${esc(x.ementa)}</p>
    ${S() ? frasesDet([`${esc(x.tipo)} apresentado em <b>${dataBR(x.data)}</b>.`, x.virou_lei ? `<b>Virou ${esc(x.lei || "norma")}</b>.` : x.tramitando ? `Ainda em tramitação. Situação: ${esc((x.situacao || "").toLowerCase())}${x.situacao_data ? ` (em ${dataBR(x.situacao_data)})` : ""}.` : `Não está mais em tramitação. Situação: ${esc((x.situacao || "").toLowerCase())}.`, autoria])
      : campos([["Proposição", esc(x.sigla)], ["Tipo", esc(x.tipo)], ["Apresentada em", dataBR(x.data)], ["Situação", esc(x.situacao)], ["Desde", x.situacao_data ? dataBR(x.situacao_data) : ""], ["Norma gerada", esc(x.lei)], ["Autores", x.n_autores ? nf(x.n_autores) : ""]]) + `<p class="pequeno">${autoria}</p>`}
    ${linkLinha([[x.url, "Ver a tramitação"], [x.texto, "Texto"]])}`;
}
function detEmendaParl(x) {
  const pp = x.empenhado ? Math.min(100, (100 * x.pago) / x.empenhado) : 0;
  const recs = x.recebedores.length ? `<ul class="linhas-simples linhas-simples--dentro">${x.recebedores.map((r) => `<li class="linha-simples"><span class="linha-simples__nome">${esc(r.nome)}</span><span class="num">${reais(r.valor)}</span><span class="discreto pequeno">${esc(r.natureza)}${r.local ? ` · ${esc(r.local)}` : ""}${r.pessoas ? ` · ${nf(r.pessoas)} pessoas, sem nomes` : ""}</span></li>`).join("")}</ul>${x.n_recebedores > x.recebedores.length ? `<p class="pequeno discreto">E mais ${nf(x.n_recebedores - x.recebedores.length)} recebedores menores.</p>` : ""}` : `<p class="pequeno discreto">Nenhum pagamento a favorecidos registrado nesta emenda até a data da extração.</p>`;
  return `<p class="simples__frase">${esc(x.acao)}</p>
    ${S() ? frasesDet([`Emenda de <b>${esc(x.ano)}</b> para <b>${esc((x.area || "área não informada").toLowerCase())}</b>${x.local ? (/^m[uú]ltipl/i.test(x.local) ? ", para aplicar em vários lugares" : `, para aplicar em <b>${esc(x.local)}</b>`) : ""}.`, `Foram reservados <b>${reais(x.empenhado)}</b> e já foram pagos <b>${reais(x.pago)}</b> (${pct(pp, 0)}).`, x.cancelado ? `<span class="texto-critico"><b>${reais(x.cancelado)}</b> foram cancelados e não vão sair.</span>` : ""])
      : campos([["Código", esc(x.codigo)], ["Ano", esc(x.ano)], ["Tipo", esc(x.tipo)], ["Área", esc(x.area) + (x.subarea ? ` · ${esc(x.subarea)}` : "")], ["Onde aplicar", esc(x.local)],
        ["Reservado (empenhado)", reaisCheio(x.empenhado)], ["Pago", reaisCheio(x.pago)], ["Cancelado", x.cancelado ? reaisCheio(x.cancelado) : ""]]) + regua(x.pago, x.empenhado)}
    ${desdobra(`Quem recebeu (${nf(x.n_recebedores || 0)})`, recs)}
    ${/^\d+$/.test(x.codigo || "") ? linkLinha([[`https://portaldatransparencia.gov.br/emendas/detalhe?codigoEmenda=${x.codigo}`, "Ver a emenda no Portal da Transparência"]]) : ""}`;
}
function detRecebedor(r) {
  return S() ? frasesDet([`Recebeu <b>${reais(r.valor)}</b> em <b>${nf(r.pagamentos)} pagamento${r.pagamentos > 1 ? "s" : ""}</b> das emendas.`, `${esc(r.natureza)}${r.local ? `, com sede em <b>${esc(r.local)}</b>` : ""}.`, r.pessoas ? `São ${nf(r.pessoas)} pessoas físicas somadas; nomes e CPFs não são exibidos.` : "", r.publico ? "É um órgão público (prefeitura, fundo ou estado)." : ""])
    : campos([["Valor recebido", reaisCheio(r.valor)], ["Pagamentos", nf(r.pagamentos)], ["Natureza", esc(r.natureza)], ["Sede", esc(r.local)], ["CNPJ", r.doc ? esc(r.doc.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5")) : ""], ["Pessoas físicas", r.pessoas ? `${nf(r.pessoas)} (sem nomes)` : ""]]);
}
function detPixParl(x) {
  return `<p class="simples__frase">${esc(x.objeto)}</p>${S() ? frasesDet([`<b>${reais(x.valor)}</b> para ${esc(x.beneficiario)}/${esc(x.uf)} em ${esc(x.ano)}.`, `O plano de uso está <b>${esc(x.situacao.toLowerCase())}</b>.`, "Na emenda Pix o dinheiro cai direto no caixa da prefeitura, que depois diz como vai usar."])
    : campos([["Beneficiário", `${esc(x.beneficiario)}/${esc(x.uf)}`], ["Ano", esc(x.ano)], ["Valor", reaisCheio(x.valor)], ["Situação do plano", esc(x.situacao)], ["Emenda", esc(x.emenda)]])}`;
}
function detParceria(x) {
  return `<p class="simples__frase">${esc(x.objeto)}</p>${campos([["Quem executa", esc(x.beneficiario)], ["Onde", esc(x.local)], ["Quem repassa", esc(x.repassador)], ["Valor", reaisCheio(x.valor)], ["Situação", esc(x.situacao)], ["Execução", `${esc(x.inicio)} a ${esc(x.fim)}`]])}`;
}

function fichaVereador(v, det) {
  const p = (100 * v.presencas) / v.sessoes_devidas;
  const niv = nivelPresenca(p);
  const tipos = Object.entries(v.proposicoes).sort((a, b) => b[1] - a[1]).map(([nome, valor]) => ({ nome, valor }));
  const doc = "vereador:" + v.id;
  const ok = det && !det.erro;
  const R = ok ? det.resumo : null;
  const item = (i) => `<li class="item" data-tags="${tag("t", i.tipo)} ${tag("s", i.situacao)} ${i.locais.map((l) => tag("l", l)).join(" ")} ${tag("m", i.tema)}">
      <div class="item__topo"><a class="item__titulo" href="${esc(i.url)}" target="_blank" rel="noopener">${esc(i.tipo)} nº ${i.numero}/${i.ano}</a>
        ${selo(SELO_SIT[i.situacao] || "neutro", i.lei ? `Virou: ${i.lei.replace(/, de .*$/, "")}` : i.situacao)}<span class="discreto pequeno">${dataBR(i.data)}</span></div>
      <p>${esc(i.ementa)}</p>
      <p class="item__meta pequeno">${i.tipo === "Indicação" || i.tema !== "Outros" ? `<span class="etiqueta">${esc(i.tema)}</span>` : ""}${i.locais.map((l) => `<span class="etiqueta etiqueta--lugar">${esc(l)}</span>`).join("")}
        ${i.coautores.length ? `<span class="discreto">${i.primeiro ? "Com" : "Coautoria; primeiro autor:"} ${esc(i.coautores.join(", "))}</span>` : ""}
        ${i.pdf ? `<a href="${esc(i.pdf)}" target="_blank" rel="noopener">texto (PDF)</a>` : ""}</p>
      ${detalheFixo(`prop-${v.id}-${i.tipo}-${i.numero}-${i.ano}`, detProposicao(i, v.nome))}</li>`;
  return `
  <div class="ficha__capa">${rosto(v.nome, fotoVer(v))}
    <div><h2 id="ficha-titulo">${esc(v.nome)}</h2><p>Vereador(a) · ${esc(v.partido || "sem partido")}${v.votos_2024 ? ` · ${nf(v.votos_2024)} votos em 2024` : ""}</p></div>
    <div class="carimbo">${pct(p, 0)}<span>de presença</span></div>
  </div>
  ${atalhos([["v-resumo", "Resumo"], ok && R.leis && ["v-leis", "Leis"], ok && R.locais.length && ["v-onde", "Onde pediu"], ["v-tudo", "Tudo o que apresentou"]])}
  <div class="ficha__secao" id="v-resumo">
    ${v.afastamento ? `<p>${selo("neutro", `Afastamento registrado: ${esc(v.afastamento)}`)}</p>` : ""}
    ${!v.titular ? `<p>${selo("neutro", `Suplente: exerceu de ${dataBR(v.inicio)} a ${dataBR(v.fim)}`)}</p>` : ""}
    <div class="cifras">
      ${cifra(`${v.presencas}<span class="discreto" style="font-size:.6em"> de ${v.sessoes_devidas}</span>`, "Sessões em que assinou presença")}
      ${cifra(nf(v.faltas), `Faltas, ${v.justificadas} com justificativa`, niv === "critico" ? "cifra--critico" : "")}
      ${cifra(nf(v.total), "Proposições apresentadas", "cifra--laranja")}
      ${ok ? cifra(nf(R.leis), "Viraram lei, resolução ou decreto", R.leis ? "" : "") : ""}
    </div>
    ${fonte("camara")}
  </div>
  <div class="ficha__secao"><h3>O que propôs</h3>${tipos.length ? barras(tipos, { formato: (x) => nf(x) }) : "<p>Nenhuma proposição registrada no período.</p>"}
    <p class="discreto pequeno">Indicação é um pedido ao prefeito (obra, conserto, serviço). Ela não obriga a prefeitura a fazer. Requerimento pede informação ou providência. Só projeto aprovado vira lei.</p>${fonte("camara", ["sapl"])}</div>
  ${carregandoFicha(det, "Carregando tudo o que o vereador apresentou…")}
  ${ok && det.leis.length ? `<div class="ficha__secao" id="v-leis"><h3>Leis e normas que vieram de projetos dele(a)</h3>
    <ul class="itens">${det.leis.map((l) => `<li class="item"><div class="item__topo"><a class="item__titulo" href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.titulo)}</a></div>
      <p>${esc(l.ementa)}</p><p class="item__meta pequeno discreto">Projeto de origem: <a href="${esc(l.projeto_url)}" target="_blank" rel="noopener">${esc(l.projeto)}</a></p>
      ${detalheFixo(`lei-${v.id}-${l.titulo}`, detLei(l))}</li>`).join("")}</ul>${fonte(doc)}</div>` : ""}
  ${ok && R.locais.length ? `<div class="ficha__secao" id="v-onde"><h3>Onde pediu obras e serviços</h3>
    <p class="discreto pequeno">Lugares citados nas ${nf(R.por_tipo["Indicação"] || 0)} indicações (${nf(R.indicacoes_com_local)} citam algum lugar). Mostra o que foi pedido, não o que a prefeitura fez.</p>
    ${barras(R.locais.map((l) => ({ nome: l.local, valor: l.n })), { formato: (x) => nf(x) + (x === 1 ? " pedido" : " pedidos"), cor: "barra__fill--laranja" })}
    <h3 style="margin-top:24px">Sobre o quê</h3>
    ${barras(R.temas.map((t) => ({ nome: t.tema, valor: t.n })), { formato: (x) => nf(x), cor: "barra__fill--azul" })}${fonte(doc)}</div>` : ""}
  ${ok ? `<div class="ficha__secao" id="v-tudo"><h3>Tudo o que apresentou</h3>
    ${filtravel("ver-" + v.id, {
      chips: [["", "Todos", det.itens.length], ...contaTipos(det.itens, "tipo").map(([t, n]) => [tag("t", t), t, n]),
        ...(R.leis ? [[tag("s", "Virou norma"), "Viraram norma", R.leis]] : []), ...(R.em_tramitacao ? [[tag("s", "Em tramitação"), "Em tramitação", R.em_tramitacao]] : [])],
      itens: det.itens.map(item), busca: "Buscar por rua, povoado, bairro ou assunto",
    })}${fonte(doc)}</div>` : ""}
  <div class="ficha__secao"><p class="discreto pequeno">Dinheiro: vereador não executa o orçamento. Emendas de vereadores ao orçamento municipal não aparecem no SAPL; quando forem publicadas em dados abertos, entram nesta ficha.</p></div>`;
}

function fichaParlamentar(p, det) {
  const e = p.emendas, c = p.cota, pr = p.presenca;
  const pres = pr ? (100 * pr.presente) / pr.sessoes : null;
  const v22 = p.votos["2022"], v26 = p.votos["2026"];
  const pctVotosLag = v22 ? (100 * v22.lagarto) / v22.total : null;
  const doc = "parlamentar:" + p.id;
  const ok = det && !det.erro;
  const M = ok ? det.dinheiro : null, P = ok ? det.projetos : [], RP = ok ? det.resumo_projetos : null;
  const senado = p.cargo.startsWith("Senador");
  const proj = (x) => `<li class="item" data-tags="${x.proprio ? "a-proprio" : "a-coautor"} ${x.virou_lei ? "s-lei" : ""} ${x.tramitando ? "s-tramitando" : ""} ${tag("t", x.tipo)}">
      <div class="item__topo"><a class="item__titulo" href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.sigla)}</a>
        ${x.virou_lei ? selo("bom", x.lei ? `Virou ${x.lei}` : "Virou norma") : selo(x.tramitando ? "atencao" : "neutro", x.situacao)}<span class="discreto pequeno">${dataBR(x.data)}</span></div>
      <p>${esc(x.ementa)}</p>
      <p class="item__meta pequeno discreto"><span class="etiqueta">${esc(x.tipo)}</span>${x.proprio ? `Autor(a) principal${x.n_autores > 1 ? ` com mais ${x.n_autores - 1}` : ""}` : `Coautor(a); primeiro autor: ${esc(x.primeiro_autor)}${x.n_autores > 2 ? ` e mais ${x.n_autores - 2}` : ""}`}
        ${x.virou_lei || !x.situacao_data ? "" : ` · situação em ${dataBR(x.situacao_data)}`}${x.texto ? ` · <a href="${esc(x.texto)}" target="_blank" rel="noopener">texto</a>` : ""}</p>
      ${detalheFixo(`proj-${p.id}-${x.sigla}`, detProjeto(x, p.nome))}</li>`;
  const rec = (r) => `<li class="item" data-tags="${r.publico ? "p-publico" : "p-privado"}"><div class="item__topo"><span class="item__titulo">${esc(r.nome)}</span><span class="item__valor">${reais(r.valor)}</span></div>
      <p class="item__meta pequeno discreto">${esc(r.natureza)}${r.local ? ` · ${esc(r.local)}` : ""} · ${nf(r.pagamentos)} pagamento${r.pagamentos > 1 ? "s" : ""}${r.pessoas ? ` a ${nf(r.pessoas)} pessoas (nomes e CPFs não são exibidos)` : ""}${r.doc ? ` · CNPJ ${esc(r.doc.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5"))}` : ""}</p>
      ${detalheFixo(`rec-${p.id}-${r.nome}-${r.local}`, detRecebedor(r))}</li>`;
  const emenda = (x) => {
    const pp = x.empenhado ? Math.min(100, (100 * x.pago) / x.empenhado) : 0;
    return `<li class="item" data-tags="${tag("a", x.ano)} ${tag("r", x.area)}">
      <div class="item__topo"><span class="item__titulo">${esc(x.area || "Área não informada")}${x.subarea ? ` · ${esc(x.subarea)}` : ""}</span><span class="item__valor">${reais(x.empenhado)}</span></div>
      <p class="pequeno">${esc(x.acao)}</p>
      <p class="item__meta pequeno discreto"><span class="etiqueta">${esc(x.ano)}</span>${esc(x.tipo)} · emenda ${esc(x.codigo)}${x.local ? ` · aplicação: ${esc(x.local)}` : ""}</p>
      <div class="regua"><span class="regua__fill" style="width:${pp}%"></span><span class="regua__txt">${reais(x.pago)} pagos de ${reais(x.empenhado)} reservados${x.cancelado ? ` · ${reais(x.cancelado)} cancelados` : ""}</span></div>
      ${detalheFixo(`emp-${p.id}-${x.codigo}-${x.ano}-${x.local}`, detEmendaParl(x), x.n_recebedores ? `Ver quem recebeu (${nf(x.n_recebedores)})` : "Ver detalhes")}</li>`;
  };
  return `
  <div class="ficha__capa">${rosto(p.nome, p.foto)}
    <div><h2 id="ficha-titulo">${esc(p.nome)}</h2><p>${esc(p.cargo)} · ${esc(p.partido)}</p></div>
    ${pres != null ? `<div class="carimbo">${pct(pres, 0)}<span>presença no plenário</span></div>` : ""}
  </div>
  ${atalhos([["p-resumo", "Resumo"], ok && P.length && ["p-projetos", "Leis e projetos"], ok && M && ["p-emendas", "Cada emenda"],
    ok && M && ["p-destinos", "Destinos"], ok && M && ["p-recebedores", "Quem recebeu"], ok && M?.pix.length && ["p-pix", "Pix"], c && ["p-gabinete", "Gabinete"]])}
  ${verbaDesde(p) ? `<div class="ficha__secao"><h3>Verba para Lagarto</h3><p>${selo(verbaDesde(p).tipo, verbaDesde(p).curto)}</p><p>${verbaDesde(p).longo}</p>
    ${p.verba_lagarto.total ? `<p class="discreto pequeno">Desde ${MESES_CURTOS[+p.verba_lagarto.primeiro_mes.slice(5) - 1]}/${p.verba_lagarto.primeiro_mes.slice(0, 4)}, já mandou ${reais(p.verba_lagarto.total)} para a prefeitura e entidades de Lagarto.</p>` : ""}
    ${fonte("parlamentares", ["cgu_emendas"])}</div>` : ""}
  <div class="ficha__secao" id="p-resumo"><h3>Votos em Lagarto</h3><div class="cifras">
    ${v22 ? cifra(nf(v22.lagarto), `em 2022, ${pct((100 * v22.lagarto) / v22.total)} de todos os votos dele(a)`) : ""}
    ${v26 ? cifra(nf(v26.lagarto), `em 2026 · ${esc(situacao(v26.situacao))}`, "cifra--laranja") : ""}
  </div>${fonte("parlamentares", ["tse"])}</div>
  ${e ? `<div class="ficha__secao"><h3>Emendas pagas de 2023 a 2026</h3>
    <div class="cifras">
      ${cifra(reais(e.pago_total), "Total pago, em todo o Brasil")}
      ${cifra(reais(e.lagarto), `Para Lagarto (${pct(e.pct_lagarto)})`, "cifra--laranja")}
      ${cifra(nf(e.municipios), "Municípios atendidos")}
      ${cifra(pct(e.pct_privado, 0), "Pago a empresas e entidades privadas")}
    </div>
    ${pctVotosLag != null ? `<div class="comparar" style="margin-top:24px">
      <div class="comparar__linha"><span>Votos que vieram de Lagarto</span><span class="barra__trilho"><span class="barra__fill" style="width:${pctVotosLag}%"></span></span><b>${pct(pctVotosLag, 0)}</b></div>
      <div class="comparar__linha"><span>Dinheiro que foi para Lagarto</span><span class="barra__trilho"><span class="barra__fill barra__fill--laranja" style="width:${e.pct_lagarto}%"></span></span><b>${pct(e.pct_lagarto, 0)}</b></div>
    </div>` : ""}
    ${fonte("parlamentares", pctVotosLag != null ? ["cgu_emendas", "tse"] : ["cgu_emendas"])}
  </div>
  <div class="ficha__secao"><h3>Em que área</h3>
    <p class="discreto pequeno">Valor reservado (empenhado) nas emendas de 2023 a 2026.</p>
    ${barras(e.areas.map((a) => ({ nome: a.area, valor: a.empenhado, pago: a.pago })), { cor: "barra__fill--azul", dica: (i) => `<b>${reais(i.valor)}</b> reservados<br>${reais(i.pago)} já pagos` })}${fonte("parlamentares", ["cgu_emendas"])}</div>` : ""}
  ${carregandoFicha(det, "Carregando projetos, emendas e destinos do dinheiro…")}
  ${ok && P.length ? `<div class="ficha__secao" id="p-projetos"><h3>Leis e projetos apresentados desde 2023</h3>
    <div class="cifras">
      ${cifra(nf(RP.total), "Proposições assinadas")}
      ${cifra(nf(RP.proprios), "Como autor(a) principal")}
      ${cifra(nf(RP.leis), "Viraram lei ou norma", RP.leis ? "cifra--laranja" : "")}
      ${cifra(nf(RP.tramitando), "Ainda em tramitação")}
    </div>
    <p class="discreto pequeno">${senado ? "Projetos, propostas de emenda à Constituição, resoluções e indicações no Senado." : "Projetos de lei, de lei complementar, de decreto legislativo, de resolução, propostas de emenda à Constituição e indicações na Câmara."} Coautoria inclui propostas em que ele(a) só assinou junto.</p>
    ${filtravel("proj-" + p.id, {
      chips: [["", "Todos", P.length], ["a-proprio", "Autor principal", RP.proprios], ["s-lei", "Viraram lei", RP.leis], ["s-tramitando", "Em tramitação", RP.tramitando],
        ...Object.entries(RP.por_tipo).map(([t, n]) => [tag("t", t), t, n])].filter((c, k) => k === 0 || c[2]),
      itens: P.map(proj), busca: "Buscar por assunto (ex.: saúde, escola, Sergipe)",
    })}${fonte(doc, [senado ? "senado" : "camara_dep"])}</div>` : ""}
  ${ok && M ? `<div class="ficha__secao" id="p-emendas"><h3>Cada emenda, de 2023 a 2026</h3>
    <p class="discreto pequeno">Toque numa emenda para abrir os detalhes e ver quem recebeu o dinheiro. Reservado (empenhado) é o valor separado no orçamento; pago é o que já saiu.</p>
    ${filtravel("em-" + p.id, {
      chips: [["", "Todas", M.emendas.length], ...contaTipos(M.emendas, "ano").sort((a, b) => b[0].localeCompare(a[0])).map(([a, n]) => [tag("a", a), a, n])],
      itens: M.emendas.map(emenda), busca: "Buscar por área, ação, cidade ou recebedor", passo: 10,
    })}${fonte(doc, ["cgu_emendas"])}</div>
  <div class="ficha__secao" id="p-destinos"><h3>Para onde foi o dinheiro: todas as cidades</h3>
    <p class="discreto pequeno">Cidade sede de quem recebeu os pagamentos. "Brasília" reúne órgãos federais e empresas com sede no DF.</p>
    ${filtravel("dest-" + p.id, {
      itens: M.destinos.map((d) => `<li class="item"><div class="item__topo"><span class="item__titulo${/^Lagarto\//.test(d.local) ? " realce" : ""}">${esc(d.local)}</span><span class="item__valor">${reais(d.valor)}</span></div>
        <div class="regua"><span class="regua__fill" style="width:${(100 * d.valor) / M.destinos[0].valor}%"></span><span class="regua__txt">${nf(d.pagamentos)} pagamento${d.pagamentos > 1 ? "s" : ""}</span></div></li>`),
      busca: "Buscar cidade", passo: 12,
    })}${fonte(doc, ["cgu_emendas"])}</div>
  <div class="ficha__secao" id="p-recebedores"><h3>Quem recebeu</h3>
    <p class="discreto pequeno">Prefeituras, fundos, estado, entidades e empresas que receberam pagamentos das emendas. Pagamentos a pessoas físicas aparecem somados.</p>
    ${filtravel("rec-" + p.id, {
      chips: [["", "Todos", M.recebedores.length], ["p-publico", "Prefeituras, fundos e estado", M.recebedores.filter((r) => r.publico).length], ["p-privado", "Entidades, empresas e pessoas", M.recebedores.filter((r) => !r.publico).length]],
      itens: M.recebedores.map(rec), busca: "Buscar nome ou cidade", passo: 12,
    })}${fonte(doc, ["cgu_emendas"])}</div>
  ${M.pix.length ? `<div class="ficha__secao" id="p-pix"><h3>Pix: o que cada prefeitura disse que faria</h3>
    <p class="discreto pequeno">Nas transferências especiais o dinheiro cai direto na conta do município, que informa depois um plano de uso.</p>
    ${filtravel("pix-" + p.id, {
      itens: M.pix.map((x) => `<li class="item"><div class="item__topo"><span class="item__titulo">${esc(x.beneficiario)}/${esc(x.uf)}</span><span class="item__valor">${reais(x.valor)}</span></div>
        <p class="pequeno">${esc(x.objeto)}</p><p class="item__meta pequeno discreto"><span class="etiqueta">${esc(x.ano)}</span>situação do plano: ${esc(x.situacao.toLowerCase())} · emenda ${esc(x.emenda)}</p>
        ${detalheFixo(`ppix-${p.id}-${x.emenda}-${x.beneficiario}`, detPixParl(x))}</li>`),
      busca: "Buscar cidade ou objeto", passo: 8,
    })}${fonte(doc, ["cgu_emendas"])}</div>` : ""}
  ${M.parcerias.length ? `<div class="ficha__secao"><h3>Parcerias com plano de trabalho</h3>
    ${filtravel("parc-" + p.id, {
      itens: M.parcerias.map((x) => `<li class="item"><div class="item__topo"><span class="item__titulo">${esc(x.objeto)}</span><span class="item__valor">${reais(x.valor)}</span></div>
        <p class="item__meta pequeno discreto">${esc(x.beneficiario)} · ${esc(x.local)} · ${esc(x.repassador)} · ${esc(x.situacao)} · execução de ${esc(x.inicio)} a ${esc(x.fim)}</p>
        ${detalheFixo(`parc-${p.id}-${x.objeto.slice(0, 40)}-${x.valor}`, detParceria(x))}</li>`),
      busca: "Buscar objeto ou cidade", passo: 8,
    })}${fonte(doc, ["cgu_emendas"])}</div>` : ""}` : ""}
  ${c ? `<div class="ficha__secao" id="p-gabinete"><h3>Gastos do gabinete (cota parlamentar), 2025 e 2026</h3>
    <div class="cifras">${cifra(reais(c.total), "Reembolsado pela Câmara", "cifra--laranja")}</div>
    ${barras(c.categorias.slice(0, 7).map((x) => ({ nome: x.tipo.replace(/\.$/, ""), valor: x.valor })), { cor: "barra__fill--laranja" })}
    <h3 style="margin-top:24px">Quem mais recebeu do gabinete</h3>
    ${barras(c.fornecedores.slice(0, 6).map((x) => ({ nome: x.nome, valor: x.valor })))}${fonte("parlamentares", ["camara_dep"])}</div>` : ""}
  ${pr ? `<div class="ficha__secao"><h3>Presença e votos</h3>
    <div class="cifras">
      ${cifra(`${pr.presente}<span class="discreto" style="font-size:.6em"> de ${pr.sessoes}</span>`, "Sessões deliberativas com presença")}
      ${cifra(`${pr.votou}<span class="discreto" style="font-size:.6em"> de ${pr.votacoes}</span>`, "Votações nominais em que votou")}
    </div>
    <p class="discreto pequeno" style="margin-top:12px">Período: ${dataBR(pr.de)} a ${dataBR(pr.ate)}.</p>
    <h3 style="margin-top:22px">Últimos votos no plenário</h3>
    <ul class="itens">${p.ultimos_votos.map((u) => `<li class="item"><div class="item__topo"><span class="voto voto--${/^sim/i.test(u.voto) ? "sim" : /^n[ãa]o/i.test(u.voto) ? "nao" : "outro"}">${esc(u.voto)}</span><span class="discreto pequeno">${dataBR(u.data)}</span></div><p>${esc(u.tema)}</p></li>`).join("")}</ul>
    ${fonte("parlamentares", ["camara_dep"])}
  </div>` : `<div class="ficha__secao"><p class="discreto">Os gastos de gabinete e a presença dos senadores ainda não estão neste site.</p></div>`}`;
}

const ficha = $("#ficha");
function abreFicha(html) {
  $(".ficha__corpo", ficha).innerHTML = `<button class="ficha__fechar" aria-label="Fechar ficha">×</button>${html}`;
  numeraFontes($(".ficha__corpo", ficha));
  $(".ficha__fechar", ficha).addEventListener("click", fechaFicha);
  const mesma = ficha.open && ficha.dataset.chave === location.hash;
  const y = ficha.scrollTop;
  if (!ficha.open) ficha.showModal();
  ficha.dataset.chave = location.hash;
  ficha.scrollTop = mesma ? y : 0; // detalhe que chegou do banco não devolve a ficha ao topo
  ligaFiltraveis(ficha);
  animaNumeros(ficha);
}
function fechaFicha() {
  ficha.close();
  const [base] = rotaDoHash();
  history.replaceState(null, "", "#" + (base || "inicio"));
}
ficha.addEventListener("click", (e) => { if (e.target === ficha) fechaFicha(); });
ficha.addEventListener("cancel", (e) => { e.preventDefault(); fechaFicha(); });

// ------------------------------------------------------------ versão simples
// Para quem quer a resposta direta: perguntas, um número grande e uma frase em linguagem comum.
// A versão completa (gráficos, filtros, listas e documentos) continua igual; o botão no topo alterna
// e a escolha fica guardada no aparelho. ?versao=completa ou ?versao=simples no endereço também escolhe.
const VERSAO_CHAVE = "lagarto-versao";
let VERSAO = (() => {
  const q = new URLSearchParams(location.search).get("versao");
  if (q === "simples" || q === "completa") { try { localStorage.setItem(VERSAO_CHAVE, q); } catch {} return q; }
  try { return localStorage.getItem(VERSAO_CHAVE) || "simples"; } catch { return "simples"; }
})();
function aplicaVersao() {
  document.body.classList.toggle("modo-simples", VERSAO === "simples");
  $$("[data-versao]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.versao === VERSAO)));
}
const simples = {};
const deCada10 = (p) => Math.max(0, Math.min(10, Math.round(p / 10)));
const porMorador = (v) => reais(v / D.municipio.populacao, false).replace(/,\d\d$/, "");
const pessoasMini = (p, cls = "") => `<span class="dez ${cls}" role="img" aria-label="${deCada10(p)} de cada 10">${Array.from({ length: 10 }, (_, k) => `<i class="${k < deCada10(p) ? "sim" : ""}"></i>`).join("")}</span>`;
function resposta({ pergunta, numero, rotulo = "", texto, link, linkTxt = "Saber mais", tom = "", fonteHtml = "" }) {
  return `<li class="resposta ${tom ? "resposta--" + tom : ""}">
    <h2 class="resposta__pergunta">${pergunta}</h2>
    <p class="resposta__numero"><span class="num">${numero}</span>${rotulo ? `<span class="resposta__rotulo">${rotulo}</span>` : ""}</p>
    <p class="resposta__texto">${texto}</p>
    ${link ? `<a class="resposta__link" href="${link}">${linkTxt} <span aria-hidden="true">→</span></a>` : ""}
    ${fonteHtml}
  </li>`;
}
const GLOSSARIO = {
  licitacao: ["Licitação", "Disputa entre empresas para vender à prefeitura. Ganha quem oferece o melhor preço ou a melhor proposta, conforme as regras do edital."],
  sem_disputa: ["Compra sem disputa", "Dispensa ou inexigibilidade: a prefeitura contrata direto, sem concorrência. A lei permite em casos como emergência, valor baixo ou shows de artistas."],
  fila: ["Fila de pagamento", "A lei obriga a prefeitura a pagar os fornecedores na ordem em que as notas chegaram. O portal da prefeitura mostra essa fila."],
  convenio: ["Convênio", "Acordo em que o governo federal manda dinheiro para a prefeitura fazer uma obra ou um serviço, com prazo para terminar e prestar contas."],
  emenda: ["Emenda parlamentar", "Parte do orçamento federal que cada deputado e senador escolhe para onde vai, por exemplo para uma cidade."],
  indicacao: ["Indicação", "Pedido de um vereador ao prefeito, como consertar uma rua. A prefeitura não é obrigada a atender."],
  projeto: ["Projeto de lei", "Proposta de uma nova lei. Só vira lei se for aprovada pela Câmara e sancionada pelo prefeito."],
  limite: ["Limite com salários", "A Lei de Responsabilidade Fiscal permite que a prefeitura gaste até 54% da receita com pessoal. Acima disso, ela tem de cortar gastos."],
  repasse: ["Repasse", "Dinheiro que o governo federal ou o estadual envia para a prefeitura."],
};
const glossario = (...chaves) => `<details class="glossario"><summary>O que quer dizer cada palavra</summary><dl>${chaves.map((k) => `<div><dt>${GLOSSARIO[k][0]}</dt><dd>${GLOSSARIO[k][1]}</dd></div>`).join("")}</dl></details>`;
const paraCompleta = (txt = "Ver todos os números, filtros e documentos desta página") => `<div class="para-completa"><button type="button" class="botao botao--claro" data-versao="completa">${txt}</button></div>`;
const topoSimples = (titulo, linha) => `<header class="simples__topo"><h1>${titulo}</h1>${linha ? `<p>${linha}</p>` : ""}</header>`;

// detalhes na versão simples: as mesmas informações em frases curtas, só o essencial
const somaV = (l, k = "valor") => l.reduce((s, x) => s + (+x[k] || 0), 0);
const frasesDet = (lista) => `<ul class="frases">${lista.filter(Boolean).map((f) => `<li>${f}</li>`).join("")}</ul>`;
const pagamentosSimples = (lista, n = 5) => lista.length ? `<ul class="linhas-simples linhas-simples--dentro">${lista.slice(0, n).map((p) => `<li class="linha-simples"><span class="linha-simples__nome">Pago em ${esc(p.data)}</span><span class="num">${reais(p.valor)}</span><span class="discreto pequeno">${esc(frase(p.descricao || "").slice(0, 110))}${(p.descricao || "").length > 110 ? "…" : ""}${p.unidade || p.orgao ? " · " + esc(p.unidade || p.orgao) : ""}</span></li>`).join("")}</ul>` : "";
const nomeNota = (t) => { const m = String(t || "").match(/N[ºo°]?:?\s*(\d+).*?Data:\s*([\d/]+)/i); return m ? `Nota nº ${m[1]} de ${m[2]}` : t || "Nota"; };
const notasSimples = (lista, n = 5) => lista.length ? `<ul class="linhas-simples linhas-simples--dentro">${lista.slice(0, n).map((x) => `<li class="linha-simples"><span class="linha-simples__nome">${esc(nomeNota(x.nota))}${x.estado === "atrasado" ? ` <span class="texto-critico">vencida há ${dias(x.dias)}</span>` : ""}</span><span class="num">${reais(x.valor)}</span><span class="discreto pequeno">vence${x.estado === "atrasado" ? "u" : ""} em ${esc(x.vencimento)} · ${esc(x.orgao)}</span></li>`).join("")}</ul>` : "";
const docsSimples = (l) => (l?.length ? desdobra("Documentos oficiais", arquivos(l.slice(0, 4)) + (l.length > 4 ? `<p class="discreto pequeno">E mais ${nf(l.length - 4)} na versão completa.</p>` : "")) : "");
// ------------------------------------------------------------ linha do tempo (versão simples): datas e valores em ordem
const paraISO = (x) => { if (!x) return ""; const t = String(x), m = t.match(/^(\d{2})\/(\d{2})\/(\d{4})/); return m ? `${m[3]}-${m[2]}-${m[1]}` : /^\d{4}-\d{2}-\d{2}/.test(t) ? t.slice(0, 10) : ""; };
const HOJE_ISO = new Date().toISOString().slice(0, 10);
const MES_ANO = (iso) => `${["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"][+iso.slice(5, 7) - 1]}/${iso.slice(0, 4)}`;
// pagamentos viram um evento por mês quando são muitos
function eventosPagamento(lista, { total, rotulo = "Pagamento", max = 6, verbo = "pago" } = {}) {
  const ps = lista.map((p) => ({ ...p, iso: paraISO(p.data) })).filter((p) => p.iso && Math.abs(+p.valor || 0) >= 0.5).sort((a, b) => a.iso.localeCompare(b.iso));
  const grupos = [];
  if (ps.length > max) {
    const por = {};
    ps.forEach((p) => { const k = p.iso.slice(0, 7); (por[k] = por[k] || []).push(p); });
    Object.entries(por).forEach(([m, l]) => grupos.push({ iso: l[l.length - 1].iso, valor: somaV(l), titulo: l.length > 1 ? `${nf(l.length)} pagamentos em ${MES_ANO(m + "-01")}` : rotulo }));
  } else ps.forEach((p) => grupos.push({ iso: p.iso, valor: +p.valor || 0, titulo: rotulo }));
  let acum = 0;
  return grupos.map((g) => {
    acum += g.valor;
    return { data: g.iso, titulo: g.titulo, valor: g.valor, tipo: "dinheiro",
      nota: grupos.length > 1 || total ? `${reais(acum)} ${verbo}s até aqui${total ? ` · ${pct(Math.min(999, (100 * acum) / total), 0)} do total` : ""}` : "" };
  });
}
function historico(eventos, { titulo = "Linha do tempo", aviso } = {}) {
  const ev = eventos.filter((e) => e && paraISO(e.data)).map((e) => ({ ...e, iso: paraISO(e.data) })).sort((a, b) => a.iso.localeCompare(b.iso) || (a.ordem || 0) - (b.ordem || 0));
  if (ev.length < 2) return "";
  if (ev.some((e) => e.iso > HOJE_ISO) && ev.some((e) => e.iso <= HOJE_ISO)) {
    const k = ev.findIndex((e) => e.iso > HOJE_ISO);
    ev.splice(k, 0, { iso: HOJE_ISO, titulo: "Hoje", tipo: "hoje" });
  }
  return `<h3 class="lateral__sub">${esc(titulo)}</h3>
    <ol class="tempo">${ev.map((e) => {
      const futuro = e.iso > HOJE_ISO;
      return `<li class="tempo__item tempo__item--${e.tipo || "marco"}${futuro ? " tempo__item--futuro" : ""}">
        <span class="tempo__data">${e.tipo === "hoje" ? dataBR(e.iso) : dataBR(e.iso)}${futuro ? " <em>previsto</em>" : ""}</span>
        <div class="tempo__corpo"><span class="tempo__titulo">${e.titulo}</span>${e.valor != null && e.valor !== "" ? `<span class="tempo__valor num">${e.valorTexto || reais(e.valor)}</span>` : ""}
        ${e.nota ? `<span class="tempo__nota">${e.nota}</span>` : ""}</div></li>`;
    }).join("")}</ol>${aviso ? `<p class="discreto pequeno">${aviso}</p>` : ""}`;
}
// datas do contrato que só existem na lista (documentos antigos, gerados antes de o detalhe trazer as datas)
function dadosContrato(chave) {
  const lista = [...(extra.compras?.contratos || []), ...(extra.parado?.obras_contratos || [])];
  return lista.find((c) => c.det && "contrato-" + c.det.replace(/\W+/g, "-") === chave) || {};
}
// empresa do contrato: vem no detalhe; nos documentos gerados antes disso, da lista de contratos
function empresaDoContrato(d, chave) {
  const k = d.fornecedor ? d : dadosContrato(chave);
  return k.fornecedor ? (k.doc ? `<a href="#compras-${esc(k.doc)}">${esc(k.fornecedor)}</a>` : esc(k.fornecedor)) : "";
}
function tempoContrato(d, chave) {
  const k = dadosContrato(chave), valor = d.valor_global || d.valor_inicial || k.valor;
  const assinatura = d.assinatura || k.assinatura, inicio = d.inicio || k.inicio, fim = d.fim || k.fim;
  return historico([
    { data: assinatura, titulo: "Contrato assinado", valor: d.valor_inicial || k.valor_inicial || valor, tipo: "inicio", ordem: 0 },
    inicio && inicio !== assinatura ? { data: inicio, titulo: "Começa a valer", tipo: "marco", ordem: 1 } : null,
    ...(d.termos || []).map((t) => ({ data: t.assinatura, titulo: `${esc(t.tipo || "Termo aditivo")}${t.qualificacao?.length ? ` (${esc(t.qualificacao.join(", "))})` : ""}`,
      valor: t.acrescimo ? t.acrescimo : null, valorTexto: t.acrescimo ? `${t.acrescimo > 0 ? "+" : ""}${reais(t.acrescimo)}` : "",
      nota: [t.valor_global ? `novo valor ${reais(t.valor_global)}` : "", t.vigencia_fim ? `vale até ${dataBR(t.vigencia_fim)}` : ""].filter(Boolean).join(" · "), tipo: "alteracao" })),
    ...eventosPagamento(d.pagamentos || [], { total: valor }),
    ...(d.notas || []).filter((n) => n.estado === "atrasado").slice(0, 5).map((n) => ({ data: n.vencimento, titulo: `${esc(nomeNota(n.nota))} venceu sem pagamento`, valor: n.valor, tipo: "alerta" })),
    { data: fim, titulo: paraISO(fim) > HOJE_ISO ? "Fim do contrato" : "Contrato terminou", tipo: "fim", ordem: 9 },
  ], { aviso: d.n_pagamentos > (d.pagamentos || []).length ? `A linha do tempo mostra os ${nf(d.pagamentos.length)} pagamentos mais recentes de ${nf(d.n_pagamentos)}.` : "" });
}
function tempoLicitacao(d) {
  const res = {};
  (d.itens || []).forEach((i) => (i.resultados || []).forEach((r) => { if (r.data) { const x = (res[r.data] = res[r.data] || { n: 0, v: 0 }); x.n++; x.v += +r.total || 0; } }));
  return historico([
    { data: d.publicada, titulo: "Publicada no portal nacional", valor: d.estimado || null, nota: d.estimado ? "valor estimado" : "", tipo: "inicio", ordem: 0 },
    d.abertura && paraISO(d.abertura) !== paraISO(d.encerramento) ? { data: d.abertura, titulo: "Começa a receber propostas", tipo: "marco", ordem: 1 } : null,
    { data: d.encerramento, titulo: "Fim do prazo das propostas", tipo: "marco", ordem: 2 },
    ...Object.entries(res).map(([dt, x]) => ({ data: dt, titulo: `Resultado: ${nf(x.n)} ${x.n > 1 ? "itens" : "item"} com vencedor`, valor: x.v, tipo: "marco", ordem: 3 })),
    ...(d.contratos || []).map((c) => ({ data: c.assinatura, titulo: `Contrato com ${esc(c.fornecedor)}`, valor: c.valor, tipo: "dinheiro", ordem: 4 })),
  ]);
}
function tempoEmpresa(d, ks) {
  return historico([
    ...ks.map((c) => ({ data: c.assinatura, titulo: `Contrato assinado: ${esc(frase(c.objeto).slice(0, 70))}${c.objeto.length > 70 ? "…" : ""}`, valor: c.valor, tipo: "inicio" })),
    ...ks.filter((c) => c.fim).map((c) => ({ data: c.fim, titulo: `Fim do contrato nº ${esc(c.numero)}`, tipo: "fim", ordem: 9 })),
    ...eventosPagamento(d.ultimos || [], { verbo: "recebido", rotulo: "Recebeu pagamento" }),
    ...(d.notas_pendentes || []).filter((n) => n.estado === "atrasado").slice(0, 4).map((n) => ({ data: n.vencimento, titulo: `${esc(nomeNota(n.nota))} venceu sem pagamento`, valor: n.valor, tipo: "alerta" })),
  ], { aviso: (d.ultimos || []).length ? "Mostra os pagamentos mais recentes; a lista completa está na ficha da empresa." : "" });
}
function tempoConvenio(c) {
  const d = c.det || {};
  return historico([
    { data: d.publicado, titulo: "Convênio publicado", valor: c.valor, nota: "valor combinado", tipo: "inicio", ordem: 0 },
    { data: c.inicio, titulo: "Começa o prazo", tipo: "marco", ordem: 1 },
    ...eventosPagamento(d.liberacoes || [], { total: c.valor, rotulo: "Dinheiro liberado", verbo: "liberado" }),
    { data: c.fim, titulo: paraISO(c.fim) > HOJE_ISO ? "Fim do prazo" : c.grupo === "sem_conclusao" ? "Prazo acabou sem conclusão registrada" : "Fim do prazo", tipo: c.grupo === "sem_conclusao" ? "alerta" : "fim", ordem: 9 },
  ]);
}
const RENDER_SIMPLES = {
  lic(d) {
    const itens = [...(d.itens || [])].sort((a, b) => (+b.total || 0) - (+a.total || 0));
    const total = somaV(itens, "total");
    return `${situacaoLic(d)}<p class="simples__frase">${esc(frase(d.objeto).slice(0, 320))}${d.objeto.length > 320 ? "…" : ""}</p>
      ${frasesDet([
        d.disputa && /dispensa|inexig/i.test(d.amparo || "") ? "Compra feita <b>sem disputa</b> entre empresas." : d.disputa ? `Empresas disputam pelo preço (${esc(d.disputa.toLowerCase())}).` : "",
        d.abertura ? `Propostas de <b>${dataBR(d.abertura)}</b> a <b>${dataBR(d.encerramento)}</b>.` : "",
        d.srp ? "É um registro de preços: a prefeitura compra aos poucos, conforme precisar, até o limite." : "",
        itens.length ? `São <b>${nf(d.n_itens)} ${d.n_itens === 1 ? "item" : "itens"}</b>, estimados em <b>${reais(total)}</b>.` : "",
        (d.vencedores || []).length ? `${quemVenceu({ vencedores: d.vencedores, n_vencedores: d.vencedores.length })}.` : d.vencedores && !d.contratos?.length ? `${quemVenceu({ vencedores: [], situacao: d.situacao || "", encerramento: d.encerramento })}.` : "",
        d.contratos?.length ? `Já virou <b>${nf(d.contratos.length)} contrato${d.contratos.length > 1 ? "s" : ""}</b>: ${d.contratos.slice(0, 3).map((c) => `<a href="#compras-${esc(c.doc)}">${esc(c.fornecedor)}</a> (${reais(c.valor)})`).join(", ")}${d.contratos.length > 3 ? "…" : ""}.` : "",
      ])}
      ${tempoLicitacao(d)}
      ${d.itens == null ? pendenteColeta : itens.length ? desdobra("O que mais pesa no valor", `<ul class="linhas-simples linhas-simples--dentro">${itens.slice(0, 6).map((i) => `<li class="linha-simples"><span class="linha-simples__nome">${esc(frase(i.descricao).slice(0, 110))}${i.descricao.length > 110 ? "…" : ""}</span><span class="num">${reais(+i.total || 0)}</span><span class="discreto pequeno">${qtd(i.quantidade, i.unidade)}${i.resultados?.length ? ` · venceu ${esc(i.resultados[0].fornecedor)}` : ""}</span></li>`).join("")}</ul>${itens.length > 6 ? `<p class="discreto pequeno">Os outros ${nf(itens.length - 6)} itens estão na versão completa.</p>` : ""}`) : ""}
      ${docsSimples(d.arquivos)}`;
  },
  contrato(d, chave) {
    const pagos = d.pagamentos || [], pago = somaV(pagos);
    const valor = d.valor_global || d.valor_inicial;
    const atras = (d.notas || []).filter((n) => n.estado === "atrasado");
    return `${alertaObra(chave)}<p class="simples__frase">${esc(frase(d.objeto).slice(0, 320))}${d.objeto.length > 320 ? "…" : ""}</p>
      ${frasesDet([
        empresaDoContrato(d, chave) ? `Empresa contratada: <b>${empresaDoContrato(d, chave)}</b>.` : "",
        `O contrato vale <b>${reais(valor)}</b>${d.valor_inicial && d.valor_global && Math.abs(d.valor_global - d.valor_inicial) > 1 ? ` (começou em ${reais(d.valor_inicial)})` : ""}.`,
        pagos.length ? `A prefeitura já pagou <b>${reais(pago)}</b>${d.n_pagamentos > pagos.length ? " nos pagamentos mais recentes" : ""}, em <b>${nf(d.n_pagamentos)} pagamento${d.n_pagamentos > 1 ? "s" : ""}</b>${valor ? ` (${pct(Math.min(999, (100 * pago) / valor), 0)} do valor)` : ""}.` : "Nenhum pagamento deste contrato foi encontrado no portal da prefeitura.",
        d.termos?.length ? `Foi alterado <b>${nf(d.termos.length)} ${d.termos.length > 1 ? "vezes" : "vez"}</b> por termo aditivo${d.termos.some((t) => t.acrescimo > 0) ? `, somando <b>+${reais(somaV(d.termos, "acrescimo"))}</b>` : ""}.` : d.termos ? "Nunca foi alterado por termo aditivo." : "",
        atras.length ? `<span class="texto-critico">Há <b>${nf(atras.length)} nota${atras.length > 1 ? "s" : ""} vencida${atras.length > 1 ? "s" : ""}</b> sem pagamento, ${reais(somaV(atras))}.</span>` : "",
        d.subcontratada ? `Parte do serviço foi subcontratada a ${esc(d.subcontratada)}.` : "",
      ])}
      ${tempoContrato(d, chave)}
      ${pagos.length ? desdobra("Últimos pagamentos", pagamentosSimples(pagos)) : ""}
      ${atras.length ? desdobra("Notas vencidas", notasSimples(atras)) : ""}
      ${docsSimples(d.arquivos)}`;
  },
  empresa(d, chave) {
    const doc = chave.replace(/^empresa-/, "");
    const C = extra.compras || {}, e = (C.empresas || []).find((x) => x.doc === doc) || {};
    const ks = (C.contratos || []).filter((c) => e.contratos?.includes(c.id));
    const atras = (d.notas_pendentes || []).filter((n) => n.estado === "atrasado");
    return `${frasesDet([
        `Recebeu <b>${reais(e.pago)}</b> da prefeitura e dos fundos em <b>${nf(e.n_pagamentos || 0)} pagamentos</b>.`,
        e.contratado ? `Tem <b>${nf(e.n_contratos)} contrato${e.n_contratos > 1 ? "s" : ""}</b> publicado${e.n_contratos > 1 ? "s" : ""}, somando <b>${reais(e.contratado)}</b>.` : "Não tem contrato publicado no PNCP no período.",
        e.pendente ? `Ainda tem <b>${reais(e.pendente)}</b> a receber${e.atrasado ? `, dos quais <b class="texto-critico">${reais(e.atrasado)} já venceram</b>` : ""}.` : "",
      ])}
      ${VERSAO === "simples" ? tempoEmpresa(d, ks) : ""}
      ${ks.length ? desdobra("Contratos", `<ul class="linhas-simples linhas-simples--dentro">${ks.slice(0, 5).map((c) => `<li class="linha-simples"><span class="linha-simples__nome">${esc(frase(c.objeto).slice(0, 110))}${c.objeto.length > 110 ? "…" : ""}</span><span class="num">${reais(c.valor)}</span><span class="discreto pequeno">${esc(c.status)} · pago ${reais(c.pago)}</span></li>`).join("")}</ul>`) : ""}
      ${atras.length ? desdobra("Notas vencidas mais antigas", notasSimples(atras)) : ""}
      ${d.ultimos?.length ? desdobra("Últimos pagamentos", pagamentosSimples(d.ultimos)) : ""}
      <p><a class="resposta__link" href="#compras-${esc(doc)}">Abrir a ficha completa da empresa →</a></p>`;
  },
};
RENDER_DET.empresa = RENDER_SIMPLES.empresa;
function convSimples(c) {
  const d = c.det || {}, lib = d.liberacoes || [];
  return `${situacaoConvenio(c)}${frasesDet([
      `O governo federal (${esc(c.orgao)}) combinou mandar <b>${reais(c.valor)}</b>.`,
      c.liberado ? `Já mandou <b>${reais(c.liberado)}</b> (${pct(Math.min(100, (100 * c.liberado) / (c.valor || 1)), 0)}), ${lib.length ? `em ${nf(lib.length)} ${lib.length > 1 ? "parcelas" : "parcela"}, a última em ${esc(lib[lib.length - 1].data)}` : "conforme o portal"}.` : "Ainda não mandou nada.",
      c.contrapartida ? `A prefeitura tinha de entrar com <b>${reais(c.contrapartida)}</b> do próprio caixa.` : "",
      `O prazo ia de <b>${dataBR(c.inicio)}</b> a <b>${dataBR(c.fim)}</b>${c.anos_vencido ? `: acabou há ${nf(c.anos_vencido, 1).replace(",0", "")} ano${c.anos_vencido >= 2 ? "s" : ""}` : ""}.`,
      c.autores.filter((a) => !/sem informa/i.test(a)).length ? `O dinheiro veio de emenda de <b>${c.autores.filter((a) => !/sem informa/i.test(a)).map(esc).join(", ")}</b>.` : c.autores.length ? "Veio de emenda parlamentar, mas o sistema federal não informa o autor." : "",
    ])}
    ${tempoConvenio(c)}
    <p><a href="${esc(c.url)}" target="_blank" rel="noopener">Ver o convênio no Portal da Transparência</a></p>`;
}

simples[""] = () => {
  const ano = "2025", f = D.municipio.financas[ano];
  const fora = f.transf_uniao + f.transf_estado + f.transf_outras;
  const areas = Object.entries(f.por_area).sort((a, b) => b[1] - a[1]);
  const pes = D.municipio.pessoal[0];
  const tit = D.camara.vereadores.filter((v) => v.titular);
  const pv = (v) => (100 * v.presencas) / v.sessoes_devidas;
  const media = tit.reduce((s, v) => s + pv(v), 0) / tit.length;
  const menos = [...tit].sort((a, b) => pv(a) - pv(b))[0];
  const em = D.emendas_lagarto;
  const quem = [...D.parlamentares].filter((p) => p.emendas).sort((a, b) => b.emendas.lagarto - a.emendas.lagarto)[0];
  const C = RES.compras, P = RES.parado;
  return `<div class="pagina entrando simples">
    ${topoSimples("O que acontece com o dinheiro de Lagarto", "Respostas curtas, com dados oficiais. Toque em “Saber mais” para ver os detalhes.")}
    <ul class="respostas">
      ${resposta({ pergunta: `Quanto dinheiro a prefeitura recebeu em ${ano}?`, numero: reais(f.receita_arrecadada), texto: `Dá cerca de <b>${porMorador(f.receita_arrecadada)} por morador</b>. De cada R$ 10, <b>R$ ${nf((10 * fora) / f.receita_arrecadada, 0)}</b> vieram do governo federal, do estado e de fundos. Só <b>R$ ${nf((10 * f.tributos_proprios) / f.receita_arrecadada, 1)}</b> vieram de impostos pagos em Lagarto.`, link: "#dinheiro", fonteHtml: fonte("municipio") })}
      ${resposta({ pergunta: "Em que ela mais gastou?", numero: esc(areas[0][0]), texto: `Foram ${reais(areas[0][1])}: <b>R$ ${nf((10 * areas[0][1]) / f.despesa_liquidada, 0)} de cada R$ 10</b> gastos. Depois vêm ${esc(areas[1][0])} (${reais(areas[1][1])}) e ${esc(areas[2][0])} (${reais(areas[2][1])}).`, link: "#dinheiro", fonteHtml: fonte("municipio") })}
      ${resposta({ pergunta: "A prefeitura gasta demais com salários?", numero: pes.pct > 54 ? "Sim" : pes.pct > 51.3 ? "Quase no limite" : "Não", rotulo: `${pct(pes.pct)} da receita`, tom: pes.pct > 54 ? "critico" : pes.pct > 51.3 ? "atencao" : "bom", texto: `A lei permite gastar até <b>54%</b> da receita com salários e encargos. No fim de ${ano}, Lagarto gastou <b>${pct(pes.pct)}</b>.`, link: "#dinheiro", fonteHtml: fonte("municipio") })}
      ${C ? resposta({ pergunta: "A prefeitura paga os fornecedores em dia?", numero: reais(C.valor_atrasado), rotulo: "em contas vencidas", tom: C.valor_atrasado > 0 ? "critico" : "bom", texto: `São <b>${nf(C.atrasadas)} notas</b> de empresas e prestadores que já passaram do vencimento e não aparecem como pagas na fila oficial da prefeitura.`, link: "#compras", linkTxt: "Ver quem está esperando", fonteHtml: fonte("resumo_compras", ["mo_fila"]) }) : ""}
      ${C ? resposta({ pergunta: "A prefeitura escolhe quem contrata por concorrência?", numero: `${deCada10(C.sem_disputa_pct)} de cada 10`, rotulo: "compras foram sem disputa", tom: C.sem_disputa_pct >= 50 ? "atencao" : "", texto: `Desde ${C.desde || 2025}, ${pct(C.sem_disputa_pct, 0)} das contratações foram feitas direto, sem concorrência entre empresas. A lei permite em alguns casos, mas eles merecem atenção. Agora há <b>${nf(C.abertas)} licitações abertas</b>.`, link: "#compras", fonteHtml: fonte("resumo_compras", ["pncp"]) }) : ""}
      ${P ? resposta({ pergunta: "Lagarto perdeu dinheiro do governo federal?", numero: reais(P.perdido + P.emendas_canceladas), rotulo: "cancelados", tom: "critico", texto: `Convênios anulados e emendas canceladas: é dinheiro que não vem mais. Além disso, <b>${reais(P.sem_conclusao)}</b> foram enviados para <b>${nf(P.n_sem_conclusao)} obras e projetos</b> cujo prazo já acabou sem registro de conclusão.`, link: "#parado", fonteHtml: fonte("resumo_parado", ["cgu_convenios", "cgu_emendas"]) }) : ""}
      ${resposta({ pergunta: "Os vereadores vão às sessões da Câmara?", numero: `${deCada10(media)} de cada 10`, rotulo: "sessões, em média", texto: `${pessoasMini(media)} Os ${tit.length} vereadores titulares foram, em média, a ${pct(media, 0)} das sessões desde 2025. Quem menos foi: <b>${esc(menos.nome)}</b>, a ${menos.presencas} de ${menos.sessoes_devidas}.`, link: "#vereadores", linkTxt: "Ver cada vereador", fonteHtml: fonte("camara", ["sapl"]) })}
      ${resposta({ pergunta: "Quanto os deputados e senadores mandaram para Lagarto?", numero: reais(em.por_ano["2026"]), rotulo: "em 2026", texto: `É o dinheiro das emendas parlamentares pago à prefeitura e aos fundos da cidade. De 2023 a 2026, quem mais mandou foi <b>${esc(quem.nome)}</b>: ${reais(quem.emendas.lagarto)}.`, link: "#parlamentares", linkTxt: "Ver cada deputado e senador", fonteHtml: fonte("parlamentares", ["cgu_emendas"]) })}
    </ul>
    ${glossario("repasse", "limite", "fila", "sem_disputa", "convenio", "emenda")}
    ${paraCompleta("Ver a versão completa, com gráficos e todos os achados")}
  </div>`;
};

simples.dinheiro = () => {
  const ano = estado.anoDinheiro || "2025", f = D.municipio.financas[ano];
  const parcial = ano === "2026" ? " até outubro" : "";
  const origem = [["Governo federal", f.transf_uniao], ["Fundeb e outros fundos", f.transf_outras], ["Impostos pagos em Lagarto", f.tributos_proprios], ["Governo do estado", f.transf_estado]];
  origem.push(["Outras receitas", f.receita_arrecadada - origem.reduce((s, o) => s + o[1], 0)]);
  const areas = Object.entries(f.por_area).sort((a, b) => b[1] - a[1]);
  const top = areas.slice(0, 5);
  top.push(["Todas as outras áreas", f.despesa_liquidada - top.reduce((s, a) => s + a[1], 0)]);
  const cem = (lista, total, det) => `<ul class="cem">${lista.map(([nome, v]) => `<li><span class="cem__valor num">R$ ${nf((100 * v) / total, 0)}</span><span class="cem__nome">${esc(nome)}</span><span class="cem__barra"><i style="width:${(100 * v) / total}%"></i></span>${det ? det(nome) : ""}</li>`).join("")}</ul>`;
  const pes = D.municipio.pessoal[0];
  return `<div class="pagina entrando simples">
    ${topoSimples("O dinheiro da prefeitura", `Quanto entrou, de onde veio e em que foi gasto em ${ano}${parcial}.`)}
    <div class="controles" role="group" aria-label="Escolher o ano">${["2025", "2026"].map((a) => `<button class="chip" data-ano="${a}" aria-pressed="${a === ano}">${a}${a === "2026" ? " (até outubro)" : ""}</button>`).join("")}</div>
    <ul class="respostas respostas--duas">
      ${resposta({ pergunta: "Quanto entrou", numero: reais(f.receita_arrecadada), texto: `Cerca de <b>${porMorador(f.receita_arrecadada)} por morador</b>.` })}
      ${resposta({ pergunta: "Quanto foi gasto", numero: reais(f.despesa_liquidada), texto: `Conta só o que foi entregue e conferido (serviço feito, compra recebida).` })}
    </ul>
    <section class="bloco"><h2>De cada R$ 100 que entraram, de onde vieram</h2>${cem(origem, f.receita_arrecadada, (n) => detalheMudo(`receita-${ano}-${n}`, detReceita(ano, n), n))}<p class="pequeno discreto">Toque numa linha para entender de onde vem esse dinheiro.</p></section>
    <section class="bloco"><h2>De cada R$ 100 gastos, para onde foram</h2>${cem(top, f.despesa_liquidada, (n) => (f.por_area[n] != null ? detalheMudo(`area-${ano}-${n}`, detArea(ano, n), n) : ""))}<p class="pequeno discreto">Toque numa área para ver em que foi gasto e quem recebeu.</p></section>
    <section class="bloco"><h2>Salários</h2><ul class="lista-toque"><li><p class="simples__frase">A lei permite gastar até 54% da receita com salários. No fim de 2025, Lagarto gastou <b>${pct(pes.pct)}</b>${pes.pct > 54 ? `, <b class="texto-critico">acima do limite</b>` : ""}.</p>${detalheFixo(`pessoal-${pes.periodo}`, detPessoal(pes), "O que isso quer dizer")}</li></ul></section>
    ${fonte("municipio")}
    ${glossario("repasse", "limite")}
    ${paraCompleta()}
  </div>`;
};
simples.dinheiro.depois = paginas.dinheiro.depois;

simples.vereadores = () => {
  const pv = (v) => (100 * v.presencas) / v.sessoes_devidas;
  const vs = D.camara.vereadores.filter((v) => v.titular).sort(PERFIL === "crescendo" ? (a, b) => pv(b) - pv(a) || b.total - a.total : (a, b) => b.faltas - a.faltas || pv(a) - pv(b));
  const sup = D.camara.vereadores.filter((v) => !v.titular);
  const cartao = (v) => {
    const p = pv(v), pr = v.proposicoes || {};
    const pedidos = pr["Indicação"] || 0, projetos = (pr["Projeto de lei"] || 0) + (pr["Projeto de lei complementar"] || 0);
    return `<li class="cartao-pessoa" tabindex="0" role="link" data-abre="#vereadores-${v.id}" aria-label="Abrir ficha de ${esc(v.nome)}">
      <div class="cartao-pessoa__topo">${rosto(v.nome, fotoVer(v))}<div><b class="cartao-pessoa__nome">${esc(v.nome)}</b><span class="discreto">${esc(v.partido || "Sem partido")}</span></div></div>
      <p class="cartao-pessoa__faltas"><span class="num">${nf(v.faltas)}</span> falta${v.faltas === 1 ? "" : "s"}${v.justificadas ? ` <span class="discreto">(${nf(v.justificadas)} com justificativa)</span>` : ""}</p>
      <p>Foi a <b>${v.presencas} de ${v.sessoes_devidas}</b> sessões ${pessoasMini(p, "dez--" + nivelPresenca(p))}</p>
      <p>Apresentou <b>${nf(v.total)} propostas</b>: ${nf(pedidos)} pedidos ao prefeito (indicações) e ${nf(projetos)} projetos de lei.</p>
      ${v.votos_2024 ? `<p class="discreto">Recebeu ${nf(v.votos_2024)} votos em 2024.</p>` : ""}
      <span class="resposta__link">Ver tudo o que fez <span aria-hidden="true">→</span></span>
    </li>`;
  };
  return `<div class="pagina entrando simples">
    ${topoSimples("Os vereadores de Lagarto", "Quantas vezes cada um faltou às sessões e o que apresentou desde janeiro de 2025. Começa por quem mais faltou.")}
    <ul class="cartoes">${vs.map(cartao).join("")}</ul>
    ${sup.length ? `<p class="discreto pequeno" style="margin-top:20px">Suplentes que exerceram por pouco tempo: ${sup.map((v) => `<a href="#vereadores-${v.id}">${esc(v.nome)}</a>`).join(", ")}.</p>` : ""}
    ${fonte("camara", ["sapl"])}
    ${glossario("indicacao", "projeto")}
    ${paraCompleta()}
  </div>`;
};

simples.parlamentares = () => {
  const ps = [...D.parlamentares].sort((a, b) => (b.emendas?.lagarto || 0) - (a.emendas?.lagarto || 0));
  const cartao = (p) => {
    const e = p.emendas || {}, pr = p.presenca ? (100 * p.presenca.votou) / p.presenca.votacoes : null;
    return `<li class="cartao-pessoa" tabindex="0" role="link" data-abre="#parlamentares-${p.id}" aria-label="Abrir ficha de ${esc(p.nome)}">
      <div class="cartao-pessoa__topo">${rosto(p.nome, p.foto)}<div><b class="cartao-pessoa__nome">${esc(p.nome)}</b><span class="discreto">${esc(p.cargo)} · ${esc(p.partido)}</span></div></div>
      <p>Mandou <b class="num">${reais(e.lagarto || 0)}</b> para Lagarto de 2023 a 2026${e.pago_total ? `, de ${reais(e.pago_total)} que mandou para todo o país` : ""}.</p>
      ${verbaDesde(p) ? `<p>${selo(verbaDesde(p).tipo, verbaDesde(p).curto)}</p>` : ""}
      ${pr != null ? `<p>Votou em <b>${deCada10(pr)} de cada 10</b> votações no plenário ${pessoasMini(pr, "dez--" + nivelPresenca(pr))}</p>` : ""}
      ${p.cota?.total ? `<p class="discreto">Gastou ${reais(p.cota.total)} da verba do gabinete (cota parlamentar).</p>` : ""}
      <span class="resposta__link">Ver para onde foi o dinheiro <span aria-hidden="true">→</span></span>
    </li>`;
  };
  return `<div class="pagina entrando simples">
    ${topoSimples("Deputados federais e senadores de Sergipe", "Quanto cada um mandou para Lagarto e se compareceu às votações. Do que mais mandou para o que menos mandou.")}
    <ul class="cartoes">${ps.map(cartao).join("")}</ul>
    ${fonte("parlamentares", ["camara_dep", "cgu_emendas"])}
    ${glossario("emenda")}
    ${paraCompleta()}
  </div>`;
};

simples.compras = () => {
  const C = pronto("compras");
  if (!C) return esperando("compras");
  if (C.erro) return falhou("compras");
  const F = C.fila;
  const esperam = [...C.empresas].filter((e) => e.atrasado > 0).sort((a, b) => b.atrasado - a.atrasado).slice(0, 6);
  const receberam = [...C.empresas].sort((a, b) => b.pago - a.pago).slice(0, 8);
  const nMod = C.modalidades.reduce((s, m) => s + m.n, 0), nSem = C.modalidades.filter((m) => /dispensa|inexig/i.test(m.nome)).reduce((s, m) => s + m.n, 0);
  const linhaEmp = (e, v, info) => `<li class="linha-simples"><span class="linha-simples__nome">${esc(e.nome)}</span><span class="num">${reais(v)}</span>${info ? `<span class="discreto pequeno">${info}</span>` : ""}<div class="linha-simples__det">${detalhe("empresa:" + e.doc)}</div></li>`;
  return `<div class="pagina entrando simples">
    ${topoSimples("Compras e pagamentos da prefeitura", "O que a prefeitura deve, a quem mais pagou e o que está comprando agora.")}
    ${procurarCompras(C)}
    <ul class="respostas respostas--duas">
      ${resposta({ pergunta: "Contas vencidas e não pagas", numero: reais(F.valor_atrasado), tom: "critico", texto: `${nf(F.atrasadas)} notas de fornecedores já passaram do vencimento.`, fonteHtml: fonte("compras", ["mo_fila"]) })}
      ${resposta({ pergunta: "Compras sem disputa", numero: `${deCada10((100 * nSem) / nMod)} de cada 10`, tom: "atencao", texto: `Desde ${C.desde || 2025}, ${nf(nSem)} das ${nf(nMod)} contratações foram feitas direto, sem concorrência.`, fonteHtml: fonte("compras", ["pncp"]) })}
    </ul>
    <section class="bloco"><h2>Quem está esperando há mais tempo para receber</h2><p>As empresas com mais dinheiro em notas vencidas. Abra os detalhes para ver as notas, os contratos e os pagamentos.</p>
      <ul class="linhas-simples">${esperam.map((e) => linhaEmp(e, e.atrasado, e.maior_atraso ? `nota mais antiga vencida há ${dias(e.maior_atraso)}` : "")).join("")}</ul>${fonte("compras", ["mo_fila"])}</section>
    <section class="bloco"><h2>Quem mais recebeu da prefeitura</h2><p>Pagamentos desde ${dataBR(C.pagamentos.desde)}.</p>
      <ul class="linhas-simples">${receberam.map((e) => linhaEmp(e, e.pago, e.n_contratos ? `${nf(e.n_contratos)} contrato${e.n_contratos > 1 ? "s" : ""}` : "")).join("")}</ul>${fonte("compras", ["mo_pagamentos"])}</section>
    <section class="bloco"><h2>Os maiores contratos em vigor</h2><p>O que foi contratado, quanto vale e quanto já foi pago.</p>
      <ul class="linhas-simples">${[...C.contratos].filter((c) => c.status === "Em vigor").sort((a, b) => b.valor - a.valor).slice(0, 8).map((c) => `<li class="linha-simples"><span class="linha-simples__nome">${esc(frase(c.objeto).slice(0, 130))}${c.objeto.length > 130 ? "…" : ""}</span><span class="num">${reais(c.valor)}</span><span class="discreto pequeno">${esc(c.fornecedor)} · já pago ${reais(c.pago)}</span><div class="linha-simples__det">${detalhe(c.det && "contrato:" + c.det)}</div></li>`).join("")}</ul>${fonte("compras", ["pncp", "mo_pagamentos"])}</section>
    ${C.abertas.length ? `<section class="bloco"><h2>O que a prefeitura quer comprar agora</h2><p>Licitações abertas: empresas ainda podem mandar propostas.</p>
      <ul class="linhas-simples">${C.abertas.map((a) => `<li class="linha-simples"><span class="linha-simples__nome">${esc(frase(a.objeto).slice(0, 140))}${a.objeto.length > 140 ? "…" : ""}</span><span class="num">${reais(a.estimado)}</span><span class="discreto pequeno">ainda sem vencedor · propostas até ${dataBR(a.encerramento)} · <a href="${esc(a.url)}" target="_blank" rel="noopener">ver edital</a></span><div class="linha-simples__det">${detalhe(a.det && "lic:" + a.det)}</div></li>`).join("")}</ul>${fonte("compras", ["pncp"])}</section>` : ""}
    ${glossario("licitacao", "sem_disputa", "fila")}
    ${paraCompleta()}
  </div>`;
};

simples.compras.depois = () => ligaBusca("buscaSimples");

simples.parado = () => {
  const P = pronto("parado");
  if (!P) return esperando("parado");
  if (P.erro) return falhou("parado");
  const R = P.resumo;
  const vencidos = P.convenios.filter((c) => c.grupo === "sem_conclusao").sort((a, b) => (b.obra - a.obra) || b.liberado - a.liberado).slice(0, 6);
  const obras = P.obras_contratos.filter((o) => o.alerta).slice(0, 5);
  const andamento = P.obras_contratos.filter((o) => o.status === "Em vigor").sort((a, b) => b.valor - a.valor);
  const pagAnd = mais(andamento, "limObrasS", 6);
  return `<div class="pagina entrando simples">
    ${topoSimples("Dinheiro parado", "Verba que chegou ou foi prometida para Lagarto e ainda não virou entrega.")}
    <ul class="respostas">
      ${resposta({ pergunta: "Perdido", numero: reais(R.perdido + R.emendas_canceladas), tom: "critico", texto: "Convênios anulados e emendas canceladas. Esse dinheiro não vem mais." })}
      ${resposta({ pergunta: "Prometido e ainda não enviado", numero: reais(R.a_liberar + R.emendas_aguardando), tom: "atencao", texto: "Valores aprovados em Brasília que ainda não chegaram ao caixa da prefeitura." })}
      ${resposta({ pergunta: "Enviado, com prazo vencido", numero: reais(R.sem_conclusao), tom: "atencao", texto: `Dinheiro que já chegou para ${nf(R.n_sem_conclusao)} obras e projetos cujo prazo acabou sem registro de conclusão no sistema federal.` })}
    </ul>
    ${fonte("parado", ["cgu_convenios", "cgu_emendas"])}
    <section class="bloco"><h2>Os maiores casos de prazo vencido</h2><p>Obras primeiro. Pode ser só atraso de atualização do sistema, mas vale perguntar à prefeitura.</p>
      <ul class="linhas-simples">${vencidos.map((c) => `<li class="linha-simples"><span class="linha-simples__nome">${esc(frase(c.objeto).slice(0, 150))}${c.objeto.length > 150 ? "…" : ""}</span><span class="num">${reais(c.liberado)}</span><span class="discreto pequeno">chegaram · prazo acabou há ${nf(c.anos_vencido, 1).replace(",0", "")} ano${c.anos_vencido >= 2 ? "s" : ""}${c.autores.filter((x) => !/sem informa/i.test(x)).length ? ` · emenda de ${c.autores.filter((x) => !/sem informa/i.test(x)).map(esc).join(", ")}` : ""} </span><div class="linha-simples__det">${detalheFixo("sconv-" + c.numero, convSimples(c))}</div></li>`).join("")}</ul>${fonte("parado", ["cgu_convenios"])}</section>
    ${andamento.length ? `<section class="bloco"><h2>Obras em andamento</h2><p>Obras e serviços de engenharia contratados pela prefeitura e ainda em vigor: ${nf(andamento.length)} contratos que somam ${reais(andamento.reduce((t, o) => t + (o.valor || 0), 0))}. Toque numa obra para ver pagamentos, aditivos e documentos.</p>
      <ul class="linhas-simples">${pagAnd.itens.map((o) => `<li class="linha-simples"><span class="linha-simples__nome">${esc(frase(o.objeto).slice(0, 140))}${o.objeto.length > 140 ? "…" : ""}</span><span class="num">${reais(o.valor)}</span><span class="discreto pequeno">${esc(o.fornecedor)} · já pago ${reais(o.pago || 0)}${o.valor ? ` (${nf(Math.min(100, (100 * (o.pago || 0)) / o.valor), 0)}%)` : ""}${o.fim ? ` · vigência até ${dataBR(o.fim)}` : ""}${o.alerta ? ` · <b class="texto-critico">${esc(o.alerta)}</b>` : ""}</span><div class="linha-simples__det">${detalhe(o.det && "contrato:" + o.det)}</div></li>`).join("")}</ul>${pagAnd.botao}${fonte("parado", ["pncp", "mo_pagamentos"])}</section>` : ""}
    ${obras.length ? `<section class="bloco"><h2>Obras da prefeitura que pedem explicação</h2>
      <ul class="linhas-simples">${obras.map((o) => `<li class="linha-simples"><span class="linha-simples__nome">${esc(frase(o.objeto).slice(0, 140))}${o.objeto.length > 140 ? "…" : ""}</span><span class="num">${reais(o.valor)}</span><span class="discreto pequeno">${esc(o.alerta)} · ${esc(o.fornecedor)}</span><div class="linha-simples__det">${detalhe(o.det && "contrato:" + o.det)}</div></li>`).join("")}</ul>${fonte("parado", ["pncp", "mo_pagamentos"])}</section>` : ""}
    <div class="aviso"><p>Nada aqui é acusação. São situações registradas nos sistemas oficiais. Para cobrar, use o e-SIC da prefeitura ou procure a Câmara Municipal e o Ministério Público.</p></div>
    ${glossario("convenio", "emenda")}
    ${paraCompleta()}
  </div>`;
};

// páginas que só existem na versão completa avisam isso no modo simples
const soCompleta = () => `<div class="so-completa"><p>Esta página faz parte da versão completa.</p><button type="button" class="botao botao--claro" data-versao="completa">Usar a versão completa</button> <a href="#inicio">Voltar ao início simples</a></div>`;
const paginaDaVez = (pagina) => (VERSAO === "simples" && simples[pagina]) || paginas[pagina];
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-versao]");
  if (!b) return;
  VERSAO = b.dataset.versao;
  try { localStorage.setItem(VERSAO_CHAVE, VERSAO); } catch {}
  aplicaVersao();
  if (!semDados()) { rotaAtual = null; render(); }
});
aplicaVersao();

// ------------------------------------------------------------ roteador
// links no formato #compras ou #compras-09527013000198 (aceita também o antigo #compras-…)
function rotaDoHash() {
  const h = decodeURIComponent(location.hash.replace(/^#\/?/, ""));
  const m = h.match(/^([a-z]+)(?:[-/](.+))?$/) || [];
  const rota = m[1] === "inicio" ? "" : m[1] || "";
  return [rota, m[2]];
}
const estado = {};
let rotaAtual = null, hashTratado = null, ancoraPendente = null;
function marcaAba(rota) {
  $$("[data-rota]").forEach((a) => (a.dataset.rota === rota ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
  $(".barra-inferior__mais")?.classList.toggle("ativo", !!$(`#menu-mais a[data-rota="${rota}"]`));
  const ativo = $(`.abas a[data-rota="${rota}"]`), marcador = $(".abas__marcador");
  if (ativo && marcador) { marcador.style.left = ativo.offsetLeft + "px"; marcador.style.width = ativo.offsetWidth + "px"; }
}
function render(mesmaRota = false) {
  const [rota, id] = rotaDoHash();
  // só um endereço novo (toque num link) leva a um trecho; redesenhos por dados que chegam não mexem na rolagem
  const novoHash = location.hash !== hashTratado;
  hashTratado = location.hash;
  let mudouAba = false, ancora = null;
  if (novoHash && id && ANCORAS[id] && !["vereadores", "parlamentares", "compras"].includes(rota)) {
    ancora = ancoraPendente = id;
    const muda = Object.entries(ANCORAS[id].estado || {}).filter(([k, v]) => estado[k] !== v);
    muda.forEach(([k, v]) => (estado[k] = v));
    if (muda.length && rotaAtual === rota) mesmaRota = true;
  }
  if (rota === "compras" && abasCompras.some(([k]) => k === id)) { mudouAba = estado.abaCompras !== id && rotaAtual === "compras"; estado.abaCompras = id; }
  const pagina = paginas[rota] ? rota : "";
  const mudouPagina = pagina !== rotaAtual;
  const vaiAba = novoHash && rota === "compras" && abasCompras.some(([k]) => k === id) && rotaAtual !== null;
  if (mudouPagina && !ancora) ancoraPendente = null;
  // o trecho pode ainda não existir (dados carregando): tenta de novo nos próximos redesenhos
  const desce = () => { if (ancoraPendente && irAncora(ancoraPendente)) { ancoraPendente = null; return; } if (vaiAba) $(".subabas")?.scrollIntoView({ block: "start" }); };
  if (mudouAba) mesmaRota = true;
  if (mudouPagina || mesmaRota) {
    const y = scrollY;
    const troca = () => {
      const pg = paginaDaVez(pagina);
      let html = (VERSAO === "simples" && !simples[pagina] && pagina !== "sobre" ? soCompleta() : "") + pg();
      if (PERFIL && D) html = pagina === "" ? vitrinePerfil() + html : html.replace("</header>", "</header>" + faixaPerfil(pagina));
      const viva = !mudouPagina && buscaViva && app.contains(buscaViva) ? buscaViva : null;
      const tmp = viva && document.createElement("div");
      if (tmp) tmp.innerHTML = html;
      const vivaNova = tmp && tmp.querySelector(`.busca[data-busca="${viva.dataset.busca}"]`);
      if (vivaNova) trocaMantendo(app, tmp, viva, vivaNova); else app.innerHTML = html;
      recolhePerfil(app, pagina);
      numeraFontes(app);
      if (mesmaRota) $$(".entrando", app).forEach((el) => el.classList.remove("entrando"));
      pg.depois?.();
      ligaMais();
      $$("[data-abre]", app).forEach((el) => {
        el.addEventListener("click", () => (location.hash = el.dataset.abre));
        el.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); location.hash = el.dataset.abre; } });
      });
      animaNumeros(app);
      // destaque que aponta para a aba já aberta (#compras/atrasos estando nela): o endereço não muda,
      // então o toque desce até a aba em vez de não fazer nada
      $$(".dv-faixa a[href^='#'], .cr-faixa a[href^='#']", app).forEach((a) => a.addEventListener("click", (e) => {
        if (decodeURIComponent(a.getAttribute("href")) !== decodeURIComponent(location.hash)) return;
        if (irAncora(rotaDoHash()[1])) { e.preventDefault(); return; }
        const alvo = $(".subabas", app);
        if (!alvo) return;
        e.preventDefault();
        alvo.scrollIntoView({ block: "start", behavior: reduzMov ? "auto" : "smooth" });
      }));
      abreDetalhePendente();
      // link para um trecho (#parado/obras) ou para uma aba de compras (#compras/atrasos): desce até ele
      // depois que a página nova estiver desenhada e rolada para o topo
      // página nova começa no topo (instantâneo: a rolagem suave do html deixava a página no meio)
      if (mudouPagina) window.scrollTo({ top: 0, behavior: "instant" });
      if (ancoraPendente || vaiAba) requestAnimationFrame(desce);
    };
    if (mudouPagina && document.startViewTransition && !reduzMov) { const vt = document.startViewTransition(troca); vt.ready.catch(() => {}); vt.finished.catch(() => {}); } else troca();
    if (mudouPagina) { window.scrollTo(0, 0); if (rotaAtual !== null) app.focus({ preventScroll: true }); } else window.scrollTo(0, y);
    rotaAtual = pagina;
    if (pagina !== "") window.onresize = null;
    const nomeSite = PERFIL ? PERFIS[PERFIL].chamada : "Lagarto às Claras";
    document.title = ((pagina && PERFIL && PERFIS[PERFIL].rotulos[pagina]) || { "": nomeSite, dinheiro: "Dinheiro da cidade", emendas: "Emendas", vereadores: "Vereadores", parlamentares: "Deputados e senadores", leis: "Leis", eleicoes: "Eleições", sobre: "Sobre os dados", compras: "Compras e pagamentos", parado: "Dinheiro parado" }[pagina]) + (pagina ? " · " + nomeSite : PERFIL ? ": " + PERFIS[PERFIL].linha.split(".")[0].toLowerCase() : ": o dinheiro público e quem decide sobre ele");
  }
  marcaAba(pagina);
  // trecho da página que já está aberta (#parado → #parado/obras): nada a redesenhar, só descer
  if ((ancora || vaiAba) && !mudouPagina && !mesmaRota) requestAnimationFrame(desce);
  if (id && pagina === "vereadores") { const v = D.camara.vereadores.find((x) => String(x.id) === id); if (v) abreFicha(fichaVereador(v, pronto("vereador:" + v.id))); }
  else if (id && pagina === "parlamentares") { const p = D.parlamentares.find((x) => x.id === id); if (p) abreFicha(fichaParlamentar(p, pronto("parlamentar:" + p.id))); }
  else if (id && pagina === "compras" && pronto("compras")?.empresas) {
    const e = extra.compras.empresas.find((x) => x.doc === id);
    if (e) abreFicha(fichaEmpresa(e, extra.compras, pronto("empresa:" + id)));
  }
  else if (ficha.open) ficha.close();
  abreDetalhePendente(true);
}

window.addEventListener("hashchange", () => { fechaMenu(); if (semDados()) { app.innerHTML = estadoCarga; rotaAtual = null; } else render(); });
const botaoMais = $(".barra-inferior__mais"), menuMais = $("#menu-mais");
function fechaMenu() { menuMais.hidden = true; botaoMais.setAttribute("aria-expanded", "false"); }
botaoMais.addEventListener("click", () => { const abrir = menuMais.hidden; menuMais.hidden = !abrir; botaoMais.setAttribute("aria-expanded", String(abrir)); if (abrir) $("a", menuMais).focus(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !menuMais.hidden) { fechaMenu(); botaoMais.focus(); } });
document.addEventListener("click", (e) => { if (!menuMais.hidden && !e.target.closest("#menu-mais, .barra-inferior__mais")) fechaMenu(); });
window.addEventListener("resize", () => marcaAba(rotaAtual ?? ""));
let RES = {};
const BASE = ["municipio", "eleicoes", "camara", "emendas_lagarto", "parlamentares"];
let estadoCarga = esqueletoPagina(rotaDoHash()[0]);
app.innerHTML = estadoCarga; // esqueleto da página pedida enquanto o banco responde
const semDados = () => !D && (location.hash.replace("#", "").split("/")[0] || "") !== "sobre";
documentos([...BASE, "resumo_compras", "resumo_parado"])
  .then((d) => {
    if (BASE.some((k) => !d[k])) {
      // o banco respondeu, mas a primeira carga de dados ainda não terminou
      estadoCarga = `<div class="pagina"><h1>Os dados estão sendo carregados</h1><p>O banco do site respondeu, mas a coleta nas fontes oficiais ainda não terminou de publicar todas as páginas. Volte em algumas horas.</p><p><a href="#sobre">Ver quais fontes já foram extraídas</a></p></div>`;
      if (semDados()) app.innerHTML = estadoCarga; else render();
      return;
    }
    D = Object.fromEntries(BASE.map((k) => [k, d[k]]));
    RES = { compras: d.resumo_compras, parado: d.resumo_parado };
    render(); document.fonts?.ready.then(() => marcaAba(rotaAtual ?? ""));
  })
  .catch(() => {
    estadoCarga = `<div class="pagina"><h1>Não foi possível carregar os dados</h1><p>O banco de dados do site não respondeu. Tente de novo em alguns minutos.</p></div>`;
    if (semDados()) app.innerHTML = estadoCarga; else render();
  });
