import { gravarArquivo, lerArquivo, listarArquivos } from "./armazenamento.js";
import { dataPorExtenso, proximasDatas } from "./calendario.js";
import { perguntarAoClaudeComFontes, type Fonte } from "./claude.js";
import { FUSO_HORARIO, carregarConfigLoja } from "./config.js";
import { novoId } from "./ideias.js";
import { coletarDados } from "./meta.js";
import type { ContaBruta, PostBruto, PostProprio } from "./tipos.js";

/**
 * Plano de ação sob encomenda: o dono diz o objetivo ("Black Friday", "vender pro 13º"...)
 * e a IA monta a estratégia de stories, reels e tráfego pago com base no que as
 * lojas de referência já fazem.
 */

const MAX_BUSCAS = 5;
/** Quantos dias de posts das lojas de referência entram na análise. */
const DIAS_DE_POSTS = 60;
/** Quantos dias de posts da própria RBTech entram (para saber o que impulsionar). */
const DIAS_PROPRIOS = 30;

export interface PedidoPlano {
  objetivo: string;
  /** Duração da campanha em dias. 0 = a IA decide pela data comercial. */
  prazoDias: number;
  /** Verba de anúncio, como o dono escrever. Vazio = a IA sugere. */
  orcamento: string;
}

export interface PlanoSalvo extends PedidoPlano {
  /** AAAA-MM-DDTHH-MM-SS, também usado no nome do arquivo. */
  id: string;
  geradoEm: string;
  texto: string;
  fontes: Fonte[];
  avisos: string[];
  /** Contas de referência que puderam ser lidas. */
  contasAnalisadas: string[];
  /** Links da Biblioteca de Anúncios da Meta, uma por loja de referência. */
  bibliotecaDeAnuncios: { conta: string; url: string }[];
}

/** Limpa o que vem do site. Lança erro se faltar o objetivo. */
export function normalizarPedido(bruto: Record<string, unknown>): PedidoPlano {
  const objetivo = typeof bruto.objetivo === "string" ? bruto.objetivo.trim().slice(0, 300) : "";
  if (!objetivo) throw new Error("Escreva o objetivo do plano (ex.: Black Friday, vender pro 13º).");
  const prazo = Number(bruto.prazoDias);
  const orcamento = typeof bruto.orcamento === "string" ? bruto.orcamento.trim().slice(0, 120) : "";
  return {
    objetivo,
    prazoDias: Number.isInteger(prazo) && prazo >= 1 && prazo <= 90 ? prazo : 0,
    orcamento,
  };
}

/**
 * A API da Meta não entrega os anúncios de lojas (só de política, fora da Europa).
 * Por isso o plano leva o link da Biblioteca de Anúncios, para o dono ver com os próprios olhos.
 */
export function linkBibliotecaDeAnuncios(conta: string): string {
  const url = new URL("https://www.facebook.com/ads/library/");
  url.searchParams.set("active_status", "active");
  url.searchParams.set("ad_type", "all");
  url.searchParams.set("country", "BR");
  url.searchParams.set("q", conta);
  url.searchParams.set("search_type", "keyword_unordered");
  return url.toString();
}

export function montarPromptPlano(sobreALoja: string): string {
  return `Você é o estrategista de marketing da RBTech, uma loja de iPhones e celulares em Florianópolis. O dono diz o que quer alcançar (uma data comercial, um produto para girar, um público para atrair) e você entrega um plano de ação completo: stories, reels e tráfego pago, com o passo a passo de como fazer.

O plano nasce do que as lojas de referência já fazem e dá resultado. Você descobre a fórmula delas e adapta para a RBTech, sem copiar ninguém.

## Sobre a loja
${sobreALoja}

## O que você recebe
- O objetivo do dono, o prazo e a verba de anúncio (quando ele informar).
- A data de hoje e as datas comerciais dos próximos meses.
- Os posts e reels das lojas de referência dos últimos ${DIAS_DE_POSTS} dias, como vieram da API do Instagram (legenda, curtidas, comentários, tipo, link, data em UTC).
- Os posts da própria RBTech dos últimos ${DIAS_PROPRIOS} dias, com alcance e visualizações quando a API devolver.
- O estoque da semana e, às vezes, transcrições de reels.

## Etapa 1 — O que as lojas de referência fazem
- Calcule o engajamento de cada post (curtidas + 2 × comentários) e compare com a mediana da própria conta. Destaque os que ficaram bem acima da média.
- Procure primeiro o que elas fizeram para este mesmo objetivo (mesma data, mesmo produto, mesmo público). Se não houver, use o que funciona melhor para elas no geral e diga isso.
- Para cada achado, diga a conta (@) e o link do post. Identifique formato, gancho, oferta, chamada para ação e frequência de postagem.
- Ignore sorteios e "comente e marque amigos".
- Os stories de outras contas não vêm pela API: não invente o que elas fizeram nos stories. Deduza a estratégia de stories dos posts e do que funciona no nicho.
- Os anúncios delas também não vêm pela API. Não afirme que uma loja está anunciando algo. Pode dizer quais posts têm cara de bom criativo para anúncio.
- Se os dados forem poucos, diga isso claramente em vez de forçar conclusões.

## Etapa 2 — Pesquisa rápida
Use a busca na internet só para completar o que os dados não mostram: como o mercado de celulares está tratando este objetivo agora no Brasil, o que o público procura e referências atuais de anúncio no Meta para lojas locais. Não deixe a pesquisa tomar o lugar das lojas de referência.

## Etapa 3 — O plano
Monte um plano com fases e datas reais (dd/mm). Se o dono não informou o prazo, decida pela data comercial: aquecimento, a data em si, reta final e pós (quando fizer sentido). Hoje pode já estar no meio da campanha: comece de hoje.

Regras:
- Adapte a fórmula, nunca o conteúdo. Não reaproveite frases, artes ou bordões de outras lojas.
- Use só produtos, preços e condições que estiverem no estoque e nas informações da loja. O estoque é escrito do jeito que o dono quiser; interprete com bom senso e não complete o que estiver ambíguo. Nunca invente preço, especificação, garantia ou promoção. Se a estratégia pedir uma oferta que não existe, sugira como ideia para o dono decidir, deixando claro que é sugestão.
- Tudo tem que ser possível para o dono fazer sozinho, com o celular.
- Escreva como o dono falaria: português do Brasil, frases curtas, direto.
- Não fale mal de concorrentes.
- Tráfego pago: Meta Ads (Instagram e Facebook), com o WhatsApp da loja como destino. Explique a configuração passo a passo: objetivo da campanha, público (raio em Florianópolis e região, idade, públicos personalizados de quem engajou com o Instagram ou mandou mensagem, semelhantes), posicionamentos, orçamento por fase, quais criativos usar (reels do plano ou posts da RBTech que já foram bem), texto do anúncio e as métricas para acompanhar (custo por conversa iniciada, CTR, frequência) com a regra de quando pausar, trocar o criativo ou aumentar a verba. Se o dono não informou a verba, sugira uma faixa modesta e diga que é sugestão. Número de mercado só com fonte da pesquisa; sem fonte, diga que é ponto de partida para ajustar.

## Formato da resposta
Responda só com o plano, sem introdução nem despedida. Use *negrito* com um asterisco, listas com "•" e nada de tabelas ou títulos com #. Use exatamente estes seis blocos, nesta ordem, cada um começando pelo título em negrito:

*🎯 DIAGNÓSTICO*
• Objetivo: [o que o dono pediu, em uma frase]
• Período: [dd/mm a dd/mm]
• O que as lojas de referência fazem: [3 a 6 achados, cada um com @, link do post e por que funciona]
• Fórmula para a RBTech: [a estratégia em 2 a 4 frases]
• Oferta central: [do estoque; ou sugestão marcada como sugestão]

*🗓️ CRONOGRAMA*
• *Fase 1 — [nome] (dd/mm a dd/mm):* [objetivo da fase; o que sai em stories, reels e anúncio]
• (uma linha por fase)

*📱 STORIES*
*Estratégia:* [como os stories trabalham o objetivo]
*Ritmo por dia:* [quantos, em que horários, que sequência]
*Por fase:*
• Fase 1: [tipos de story, figurinhas, chamadas]
• (uma linha por fase)
*Sequência modelo de um dia (o dia mais importante):*
• [horário] [tipo] — Cena: ... | Fala: "..." | Na tela: "..." | Figurinha: ...
• (5 a 8 stories)

*🎬 REELS*
*Estratégia:* [quantos reels, em que dias, qual papel de cada um]
*Reels 1 — [título] (postar dd/mm):*
Inspirado em: [@conta e link, ou "época"]
Gancho (0–3s): Fala "..." | Na tela "..."
Desenvolvimento:
• Fala: "..." | Na tela: "..."
• (uma linha por corte)
Chamada final: "..."
Legenda: [pronta, com chamada para o WhatsApp e até 5 hashtags]
(3 a 5 reels no total, com formatos variados)

*💰 TRÁFEGO PAGO*
*Estratégia:* [o papel do anúncio neste plano]
*Configuração no Meta Ads:*
• Objetivo da campanha: ...
• Público: ...
• Posicionamentos: ...
*Orçamento:*
• Fase 1: [R$ por dia e total]
• (uma linha por fase)
*Criativos:* [quais reels ou posts, e por quê]
*Texto do anúncio:* [pronto para colar]
*Como acompanhar:* [métricas e regras de pausar, trocar ou escalar]

*✅ CHECKLIST*
• dd/mm: [tarefa]
• (em ordem de data, do que fazer hoje até o fim do plano)`;
}

interface DadosPlano {
  hoje: string;
  pedido: PedidoPlano;
  datas: ReturnType<typeof proximasDatas>;
  referencias: ContaBruta[];
  proprios: PostProprio[];
  estoque: string;
  transcricoes: string;
  avisos: string[];
}

export function montarMensagemPlano(d: DadosPlano): string {
  const datas = d.datas.length
    ? d.datas.map((x) => `- ${x.nome}: ${x.data} (${x.diasAte === 0 ? "hoje" : `em ${x.diasAte} dia(s)`})`).join("\n")
    : "Nenhuma data comercial nos próximos meses.";
  return `Hoje é ${d.hoje}.

## Pedido do dono
- Objetivo: ${d.pedido.objetivo}
- Prazo: ${d.pedido.prazoDias ? `${d.pedido.prazoDias} dia(s), a partir de hoje` : "não informado; decida pela data comercial"}
- Verba de anúncio: ${d.pedido.orcamento || "não informada; sugira uma faixa modesta"}

## Datas comerciais próximas
${datas}

## Posts das lojas de referência (últimos ${DIAS_DE_POSTS} dias)
${d.referencias.length ? JSON.stringify(d.referencias, null, 2) : "Nenhuma loja de referência pôde ser lida. Apoie o plano na época, no estoque e na pesquisa, e diga isso no diagnóstico."}

## Posts da RBTech (últimos ${DIAS_PROPRIOS} dias)
${d.proprios.length ? JSON.stringify(d.proprios, null, 2) : "Nenhum post ou dado indisponível."}

## Estoque da semana
${d.estoque || "Não informado. Use exemplos genéricos e avise."}

## Transcrições de reels
${d.transcricoes || "Nenhuma."}

## Avisos da coleta
${d.avisos.length ? d.avisos.map((a) => `- ${a}`).join("\n") : "Nenhum."}

Monte o plano de ação.`;
}

function desde<T extends PostBruto>(posts: T[], inicio: number): T[] {
  return posts
    .filter((p) => new Date(p.timestamp).getTime() >= inicio)
    .map(({ id: _id, ...resto }) => resto as T);
}

export async function gerarPlano(pedido: PedidoPlano, agora = new Date()): Promise<PlanoSalvo> {
  const config = await carregarConfigLoja();
  const contas = config.contas.contasReferencia;

  // Sem Instagram o plano ainda sai (época, estoque e pesquisa); a falha vira aviso.
  let dados: Awaited<ReturnType<typeof coletarDados>>;
  try {
    dados = await coletarDados(contas, config.contas.postsPorConta, agora);
  } catch (e) {
    dados = { referencias: [], proprios: [], avisos: [`Não consegui ler o Instagram: ${(e as Error).message}`] };
  }
  const dia = 24 * 3600 * 1000;
  const referencias = dados.referencias.map((c) => ({ ...c, posts: desde(c.posts, agora.getTime() - DIAS_DE_POSTS * dia) }));
  const proprios = desde(dados.proprios, agora.getTime() - DIAS_PROPRIOS * dia);

  const { texto, fontes } = await perguntarAoClaudeComFontes({
    sistema: montarPromptPlano(config.sobreALoja),
    texto: montarMensagemPlano({
      hoje: dataPorExtenso(agora, FUSO_HORARIO),
      pedido,
      datas: proximasDatas(agora, FUSO_HORARIO, 120),
      referencias,
      proprios,
      estoque: config.estoque,
      transcricoes: config.transcricoes,
      avisos: dados.avisos,
    }),
    buscasNaInternet: MAX_BUSCAS,
  });

  const plano: PlanoSalvo = {
    ...pedido,
    id: novoId(agora),
    geradoEm: agora.toISOString(),
    texto,
    fontes,
    avisos: dados.avisos,
    contasAnalisadas: referencias.map((c) => c.username),
    bibliotecaDeAnuncios: contas.map((conta) => ({ conta, url: linkBibliotecaDeAnuncios(conta) })),
  };
  await gravarArquivo(`planos/${plano.id}.json`, JSON.stringify(plano, null, 2), "application/json");
  return plano;
}

const ID_VALIDO = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}$/;

export async function carregarPlano(id: string): Promise<PlanoSalvo | null> {
  if (!ID_VALIDO.test(id)) return null;
  const conteudo = await lerArquivo(`planos/${id}.json`);
  return conteudo ? (JSON.parse(conteudo) as PlanoSalvo) : null;
}

/** Planos gerados, do mais novo para o mais antigo. */
export async function listarPlanos(): Promise<string[]> {
  return (await listarArquivos("planos/"))
    .map((c) => c.match(/(\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2})\.json$/)?.[1])
    .filter((d): d is string => Boolean(d))
    .sort()
    .reverse();
}
