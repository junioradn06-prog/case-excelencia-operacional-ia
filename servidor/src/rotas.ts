// Rotas HTTP: origem, tamanho, formato e limites de uso.
import type { Recusa } from "./limites.ts";
import type { Atendimento, Indicadores } from "./monitor.ts";
import type { IdCliente, Resposta, Resultado, Tela } from "./tipos.ts";

const TELAS: Tela[] = ["parcelas", "contrato", "faq", "assistente"];
const MAX_CORPO = 4 * 1024, MAX_TEXTO = 500;

export class Recusado extends Error {
  status: number; codigo: string;
  constructor(status: number, codigo: string, mensagem: string) { super(mensagem); this.status = status; this.codigo = codigo; }
}

export type Servicos = {
  conversa(chave: string): { abrir(sessao: string, cliente: IdCliente): Promise<Resultado<{ sessao: string }>>; mensagem(sessao: string, texto: string, tela: Tela): Promise<Resultado<Resposta>>; confirmar?(sessao: string, resolveu: boolean): Promise<Resultado<{ atendimento: Atendimento }>> };
  contar(ip: string, tipo: "mensagem" | "conversa"): Promise<Recusa | null>;
  saude(): Promise<{ ia: "ok" | "indisponivel" }>;
  indicadores?(): Promise<Indicadores>;
  origens: string;
  registrar(evento: Record<string, unknown>): void;
};

const FALHA = "Algo não funcionou aqui. Tente de novo em instantes.";
const LIMITE: Record<Recusa, string> = {
  muitas_mensagens: "Foram muitas mensagens em pouco tempo. Espere 1 minuto e tente de novo.",
  limite_demonstracao: "A demonstração atingiu o limite de uso de hoje. Ela volta amanhã.",
};
const invalido = () => new Recusado(400, "pedido_invalido", FALHA);

export async function atender(req: Request, s: Servicos): Promise<Response> {
  const origem = req.headers.get("Origin");
  const liberada = origem !== null && origemPermitida(origem, s.origens);
  const cabecalhos: Record<string, string> = {
    "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", Vary: "Origin",
    ...(liberada ? { "Access-Control-Allow-Origin": origem } : {}),
  };
  const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: cabecalhos });
  try {
    if (origem !== null && !liberada) throw new Recusado(403, "origem_nao_permitida", FALHA);
    if (req.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: { ...cabecalhos, "Access-Control-Allow-Methods": "GET, POST", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "86400" } });
    }
    return json(await rotear(req, s, origem));
  } catch (erro) {
    if (erro instanceof Recusado) return json({ erro: { codigo: erro.codigo, mensagem: erro.message } }, erro.status);
    s.registrar({ evento: "erro_interno", tipo: erro instanceof Error ? erro.name : "desconhecido" });
    return json({ erro: { codigo: "falha_interna", mensagem: FALHA } }, 500);
  }
}

async function rotear(req: Request, s: Servicos, origem: string | null): Promise<unknown> {
  const { pathname } = new URL(req.url);
  if (req.method === "GET" && pathname === "/api/saude") return { ok: true, ...(await s.saude()) };
  if (req.method === "GET" && pathname === "/api/indicadores" && s.indicadores) return s.indicadores();
  if (!["/api/sessao", "/api/mensagem", "/api/confirmacao"].includes(pathname)) throw new Recusado(404, "rota_nao_encontrada", FALHA);
  if (req.method !== "POST") throw new Recusado(405, "metodo_nao_permitido", FALHA);
  if (origem === null) throw new Recusado(403, "origem_nao_permitida", FALHA);

  const corpo = await lerCorpo(req);
  const ip = req.headers.get("CF-Connecting-IP") ?? "local";
  const contar = async (tipo: "mensagem" | "conversa") => {
    const recusa = await s.contar(ip, tipo);
    if (recusa) throw new Recusado(429, recusa, LIMITE[recusa]);
  };

  if (pathname === "/api/sessao") {
    if (corpo.cliente !== "maria" && corpo.cliente !== "paulo") throw invalido();
    await contar("conversa");
    // Metade identifica a conversa, metade é segredo.
    const chave = aleatorio();
    return abrir(await s.conversa(chave).abrir(`${chave}.${aleatorio()}`, corpo.cliente));
  }
  const { sessao, texto, tela, resolveu } = corpo;
  if (typeof sessao !== "string" || !/^[0-9a-f]{32}\.[0-9a-f]{32}$/.test(sessao)) throw invalido();
  const conversa = () => s.conversa(sessao.split(".")[0]!);
  if (pathname === "/api/confirmacao") {
    if (typeof resolveu !== "boolean") throw invalido();
    await contar("mensagem");
    const c = conversa();
    if (!c.confirmar) throw new Recusado(404, "rota_nao_encontrada", FALHA);
    return abrir(await c.confirmar(sessao, resolveu));
  }
  if (typeof texto !== "string") throw invalido();
  const limpo = texto.trim();
  if (!limpo) throw new Recusado(400, "mensagem_vazia", "Escreva sua dúvida para eu poder ajudar.");
  if (limpo.length > MAX_TEXTO) throw new Recusado(413, "mensagem_longa", `Escreva sua dúvida em até ${MAX_TEXTO} letras.`);
  await contar("mensagem");
  return abrir(await conversa().mensagem(sessao, limpo, TELAS.find((x) => x === tela) ?? "assistente"));
}

async function lerCorpo(req: Request): Promise<Record<string, unknown>> {
  if (!req.headers.get("Content-Type")?.includes("application/json")) throw new Recusado(415, "formato_invalido", FALHA);
  if (Number(req.headers.get("Content-Length") ?? 0) > MAX_CORPO) throw new Recusado(413, "corpo_grande", FALHA);
  const bytes = await req.arrayBuffer();
  if (bytes.byteLength > MAX_CORPO) throw new Recusado(413, "corpo_grande", FALHA);
  try {
    const corpo: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (corpo && typeof corpo === "object" && !Array.isArray(corpo)) return corpo as Record<string, unknown>;
  } catch { /* cai no erro abaixo */ }
  throw invalido();
}

function abrir<T>(r: Resultado<T>): T {
  if (r.ok) return r.valor;
  throw new Recusado(r.status, r.codigo, r.mensagem);
}

/** Lista separada por vírgula. "http://localhost:*" aceita qualquer porta. */
export function origemPermitida(origem: string, lista: string): boolean {
  return lista.split(",").map((o) => o.trim()).filter(Boolean).some((o) =>
    o.endsWith(":*") ? origem.startsWith(o.slice(0, -1)) && /^\d+$/.test(origem.slice(o.length - 1)) : origem === o);
}
const aleatorio = () => crypto.randomUUID().replaceAll("-", "");
