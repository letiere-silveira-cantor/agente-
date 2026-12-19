import assert from "node:assert/strict";
import { test } from "node:test";
import { linkBibliotecaDeAnuncios, montarMensagemPlano, montarPromptPlano, normalizarPedido } from "../src/planos.js";

test("prompt do plano pede análise das lojas, os seis blocos e não inventa anúncios", () => {
  const prompt = montarPromptPlano("Loja de teste");
  assert.match(prompt, /curtidas \+ 2 × comentários/);
  assert.match(prompt, /Não afirme que uma loja está anunciando/);
  for (const bloco of ["🎯 DIAGNÓSTICO", "🗓️ CRONOGRAMA", "📱 STORIES", "🎬 REELS", "💰 TRÁFEGO PAGO", "✅ CHECKLIST"]) {
    assert.match(prompt, new RegExp(`\\*${bloco}\\*`, "u"));
  }
  assert.match(prompt, /Loja de teste/);
});

test("pedido do plano exige objetivo e limpa prazo e verba", () => {
  assert.throws(() => normalizarPedido({ objetivo: "  " }), /objetivo/);
  assert.deepEqual(normalizarPedido({ objetivo: " Black Friday ", prazoDias: "15", orcamento: "R$ 30/dia" }), {
    objetivo: "Black Friday",
    prazoDias: 15,
    orcamento: "R$ 30/dia",
  });
  assert.equal(normalizarPedido({ objetivo: "13º", prazoDias: 500 }).prazoDias, 0);
  assert.equal(normalizarPedido({ objetivo: "13º", prazoDias: "abc" }).prazoDias, 0);
});

test("mensagem do plano leva o pedido, os posts e avisa quando faltam dados", () => {
  const mensagem = montarMensagemPlano({
    hoje: "sexta-feira, 20 de novembro de 2026",
    pedido: { objetivo: "vender pro 13º", prazoDias: 0, orcamento: "" },
    datas: [{ nome: "Black Friday", data: "27/11/2026", diasAte: 7 }],
    referencias: [{ username: "loja_x", posts: [{ like_count: 90, permalink: "https://ig/p/1", timestamp: "2026-11-10T22:40:00+0000" }] }],
    proprios: [],
    estoque: "",
    transcricoes: "",
    avisos: [],
  });
  assert.match(mensagem, /Objetivo: vender pro 13º/);
  assert.match(mensagem, /decida pela data comercial/);
  assert.match(mensagem, /sugira uma faixa modesta/);
  assert.match(mensagem, /Black Friday: 27\/11\/2026 \(em 7 dia\(s\)\)/);
  assert.match(mensagem, /"like_count": 90/);
  assert.match(mensagem, /Estoque da semana\nNão informado/);
});

test("link da Biblioteca de Anúncios procura a conta no Brasil", () => {
  const url = new URL(linkBibliotecaDeAnuncios("loja_x"));
  assert.equal(url.hostname, "www.facebook.com");
  assert.equal(url.searchParams.get("q"), "loja_x");
  assert.equal(url.searchParams.get("country"), "BR");
});
