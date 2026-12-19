"use strict";

/**
 * Briefing: o plano de ação como documento, para ler, imprimir, salvar em PDF ou baixar em HTML.
 * O texto do plano vem no formato do WhatsApp (*negrito*, listas com "•"); aqui ele vira títulos e listas.
 */

const BLOCOS = /\n(?=\*(?:🎯|🗓|📱|🎬|💰|✅))/u;
const tirarAsteriscos = (t) => t.replace(/^\*|\*$/g, "").trim();

/** Uma seção do plano em HTML: 1ª linha é o título, "•" vira lista, linha toda em negrito vira subtítulo. */
function montarSecao(texto) {
  const [titulo, ...linhas] = texto.split("\n");
  const secao = el("section", { class: "secao" }, el("h2", {}, tirarAsteriscos(titulo)));
  let lista = null;
  for (const bruta of linhas) {
    const linha = bruta.trim();
    if (!linha) { lista = null; continue; }
    if (/^\(.*\)$/.test(linha)) continue; // instrução do modelo que escapou, ex.: "(uma linha por fase)"
    const item = linha.match(/^[•\-–]\s+(.*)$/);
    if (item) {
      if (!lista) secao.append((lista = el("ul")));
      lista.append(el("li", {}, whatsappParaNos(item[1])));
      continue;
    }
    lista = null;
    if (/^\*[^*\n]+\*$/.test(linha)) secao.append(el("h3", {}, tirarAsteriscos(linha).replace(/:$/, "")));
    else secao.append(el("p", {}, whatsappParaNos(linha)));
  }
  return secao;
}

/** Valor de uma linha "• Rótulo: valor" do diagnóstico, sem asteriscos. */
function campoDoTexto(texto, rotulo) {
  const m = texto.match(new RegExp(`${rotulo}:\\*?\\s*([^\\n]+)`, "i"));
  return m ? m[1].replace(/\*/g, "").trim() : "";
}

function dataHora(iso) {
  return new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function montarBriefing(plano) {
  const periodo = campoDoTexto(plano.texto, "Período");
  const ficha = [
    ["Período", periodo || (plano.prazoDias ? `${plano.prazoDias} dias` : "pela data comercial")],
    ["Verba de anúncio", plano.orcamento || "sugerida no plano"],
    ["Lojas analisadas", plano.contasAnalisadas?.length ? plano.contasAnalisadas.map((c) => `@${c}`).join(", ") : "nenhuma lida"],
    ["Gerado em", dataHora(plano.geradoEm)],
  ];

  const capa = el("header", { class: "capa" },
    el("div", { class: "capa-topo" },
      el("img", { class: "capa-logo", src: "/logo-rbtech.png", alt: "RBTech Celulares", width: "466", height: "324" }),
      el("span", { class: "capa-selo" }, "Briefing de campanha"),
    ),
    el("h1", {}, plano.objetivo),
    el("p", { class: "capa-sub" }, "Plano de ação de stories, reels e tráfego pago, a partir do que as lojas de referência fazem."),
  );
  const dl = el("dl", { class: "ficha" }, ficha.map(([dt, dd]) => el("div", {}, el("dt", {}, dt), el("dd", {}, dd))));

  const secoes = plano.texto.split(BLOCOS).map((s) => s.trim()).filter(Boolean).map(montarSecao);

  const anexos = [];
  if (plano.avisos?.length) {
    anexos.push(el("div", { class: "anexo" }, el("h2", {}, "Avisos da coleta"), el("ul", {}, plano.avisos.map((a) => el("li", {}, a)))));
  }
  if (plano.bibliotecaDeAnuncios?.length) {
    anexos.push(el("div", { class: "anexo" },
      el("h2", {}, "Anúncios das lojas de referência"),
      el("p", {}, "O Instagram não libera os anúncios de outras lojas para robôs. Confira na Biblioteca de Anúncios da Meta:"),
      el("ul", {}, plano.bibliotecaDeAnuncios.map((b) => el("li", {}, el("a", { href: b.url, target: "_blank", rel: "noopener noreferrer" }, `@${b.conta}`)))),
    ));
  }
  if (plano.fontes?.length) {
    anexos.push(el("div", { class: "anexo" },
      el("h2", {}, "Fontes da pesquisa"),
      el("ul", {}, plano.fontes.map((f) => el("li", {}, el("a", { href: f.url, target: "_blank", rel: "noopener noreferrer" }, f.titulo)))),
    ));
  }

  $("#briefing").replaceChildren(
    capa,
    dl,
    el("div", { class: "conteudo" }, ...secoes, ...anexos),
    el("footer", { class: "rodape" }, `RBTech · Agente de conteúdo · plano de ${dataHora(plano.geradoEm)}`),
  );
  document.title = `Briefing RBTech - ${plano.objetivo}`.slice(0, 120);
}

/** Lê uma imagem como data URL, para o HTML baixado abrir sem internet e sem login. */
async function comoDataUrl(caminho) {
  const blob = await (await fetch(caminho)).blob();
  return new Promise((resolver) => {
    const leitor = new FileReader();
    leitor.onload = () => resolver(leitor.result);
    leitor.readAsDataURL(blob);
  });
}

const escaparHtml = (t) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

/** Monta um .html único (estilo e logo embutidos) e baixa. */
async function baixarHtml(plano) {
  const [css, logo] = await Promise.all([fetch("/briefing.css").then((r) => r.text()), comoDataUrl("/logo-rbtech.png")]);
  const copia = $("#briefing").cloneNode(true);
  for (const img of copia.querySelectorAll("img")) img.src = logo;
  const html = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escaparHtml(document.title)}</title>
<link href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<style>${css}</style>
</head>
<body>
${copia.outerHTML}
</body>
</html>`;
  const nome = `briefing-${plano.id.slice(0, 10)}-${plano.objetivo.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "plano"}.html`;
  const link = el("a", { href: URL.createObjectURL(new Blob([html], { type: "text/html" })), download: nome });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}

(async () => {
  const id = new URLSearchParams(location.search).get("id") || "";
  try {
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}$/.test(id)) throw new Error("Plano não encontrado. Abra o briefing pela aba Plano.");
    const plano = await api(`/api/painel/historico?tipo=planos&data=${encodeURIComponent(id)}`);
    montarBriefing(plano);
    const pdf = $("#salvar-pdf");
    const html = $("#baixar-html");
    pdf.disabled = html.disabled = false;
    pdf.addEventListener("click", () => window.print());
    html.addEventListener("click", () => baixarHtml(plano).catch((e) => avisar(e.message)));
  } catch (e) {
    $("#briefing").replaceChildren(el("p", { class: "estado" }, e.message));
  }
})();
