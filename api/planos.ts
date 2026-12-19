import { exigirLogin } from "../src/auth.js";
import { comErros } from "../src/http.js";
import { gerarPlano, normalizarPedido } from "../src/planos.js";

/** POST { objetivo, prazoDias?, orcamento? }: gera um plano de ação (stories, reels e tráfego pago). */
export const POST = comErros(async (request) => {
  const bloqueio = exigirLogin(request);
  if (bloqueio) return bloqueio;
  const corpo = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  let pedido;
  try {
    pedido = normalizarPedido(corpo);
  } catch (e) {
    return Response.json({ erro: (e as Error).message }, { status: 400 });
  }
  const plano = await gerarPlano(pedido);
  return Response.json({ ok: true, plano });
});
