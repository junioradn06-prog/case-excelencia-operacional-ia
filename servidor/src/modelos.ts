// Os 2 modelos, com a mesma entrada e a mesma saída. Principal: Claude Haiku 5.5. Reserva: GPT-6 Luna.
import Anthropic from "@anthropic-ai/sdk";
import { MOTIVOS } from "./base.ts";
import { OPERACOES } from "./calculos.ts";
import { lerDivergencia } from "./divergencia.ts";
import { ASSUNTOS, ASSUNTOS_DIVERGENCIA, COMPARACOES, FONTES_EXTERNAS, SITUACOES, TEMAS, TIPOS_DE_RELATO, type Fala, type Modelo, type Saida } from "./tipos.ts";

const MAX_SAIDA = 4000;
// US$ por milhão de tokens, conferido em 28/12/2026. Os 2 modelos têm o mesmo preço.
const ENTRADA = 0.1, SAIDA = 0.5;
const custo = (ent: number, sai: number) => (ent * ENTRADA + sai * SAIDA) / 1e6;

export class ErroIA extends Error {}

const objeto = (properties: Record<string, unknown>) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });
const texto = { type: "string" }, numero = { type: "integer" }, logico = { type: "boolean" }, lista = (items: unknown) => ({ type: "array", items }), um = (...x: readonly string[]) => ({ type: "string", enum: x });
/** Primeiro o que a IA entendeu e os registros; depois o texto. A ordem dos campos é a ordem em que ela escreve. */
const FORMATO = objeto({
  declaracoes: lista(objeto({ assunto: um(...ASSUNTOS), posicao: um("afirma", "nega"), texto, corrige: logico, registro: texto })),
  relato: texto, tipo_de_relato: um(...Object.keys(TIPOS_DE_RELATO)),
  entendi: objeto({ tema: um(...TEMAS), evento: um("parcela", "desconto", "nenhum"), mes: numero, ano: numero, tempo: um("passado", "futuro", "indefinido"), ambiguo: logico, pede_acao: logico }),
  registros: lista(texto),
  calculo: objeto({ nome: um("nenhuma", ...OPERACOES), datas: lista(texto), quantidade: numero, de: numero, ate: numero, campos: lista(texto) }),
  intencao: { type: "string", description: "O que o cliente quer saber, em até 8 palavras" }, motivo: um(...MOTIVOS),
  divergencia: objeto({ fonte: um(...Object.keys(FONTES_EXTERNAS)), assunto: um(...ASSUNTOS_DIVERGENCIA), informado: texto, registro: texto, comparacao: um(...COMPARACOES) }), situacao: um(...Object.keys(SITUACOES)),
  resposta: { type: "string", description: "Texto que o cliente vai ler. Vazio só quando pede cálculo" },
  valores: lista(objeto({ valor: texto, origem: texto })),
});

const textos = (x: unknown) => Array.isArray(x) ? x.filter((i): i is string => typeof i === "string") : [];
export function ler(bruto: string): Saida {
  let s: Partial<Saida>;
  try { s = JSON.parse(bruto) as Partial<Saida>; } catch { throw new ErroIA("formato"); }
  if (!s || typeof s.resposta !== "string" || !s.situacao || !(s.situacao in SITUACOES) || !s.tipo_de_relato || !(s.tipo_de_relato in TIPOS_DE_RELATO) || typeof s.intencao !== "string" || typeof s.relato !== "string" || !Array.isArray(s.declaracoes) || !s.entendi || !s.calculo) throw new ErroIA("formato");
  return {
    declaracoes: s.declaracoes.filter((d) => ASSUNTOS.includes(d?.assunto) && typeof d.texto === "string" && (d.posicao === "afirma" || d.posicao === "nega")).slice(0, 4), relato: s.relato.trim().slice(0, 160), tipo_de_relato: s.tipo_de_relato,
    entendi: s.entendi, registros: textos(s.registros), calculo: { ...s.calculo, datas: textos(s.calculo.datas), campos: textos(s.calculo.campos) }, intencao: s.intencao.slice(0, 90),
    motivo: MOTIVOS.includes(s.motivo ?? "") ? s.motivo! : "Outro assunto", divergencia: lerDivergencia(s.divergencia), situacao: s.situacao, resposta: s.resposta.trim(), valores: Array.isArray(s.valores) ? s.valores.filter((v) => typeof v?.valor === "string" && typeof v.origem === "string") : [],
  };
}

const mensagens = (h: Fala[]) => h.map((f) => ({ role: f.quem === "cliente" ? "user" as const : "assistant" as const, content: f.conteudo }));

export function claude(chave: string, { esforco = "low", ...extra }: { fetch?: typeof fetch; esforco?: "low" | "medium" | "high" } = {}): Modelo {
  const api = new Anthropic({ apiKey: chave, maxRetries: 0, ...extra });
  return {
    nome: "claude",
    async pedir({ instrucoes, historico, prazoMs, refazer }) {
      const r = await api.messages.create({
        model: "claude-haiku-5-5", max_tokens: MAX_SAIDA, system: [{ type: "text", text: instrucoes, cache_control: { type: "ephemeral" } }], messages: mensagens(historico),
        output_config: { effort: refazer && esforco === "low" ? "medium" : esforco, format: { type: "json_schema", schema: FORMATO } },
      }, { signal: AbortSignal.timeout(prazoMs) });
      if (r.stop_reason !== "end_turn") throw new ErroIA(r.stop_reason ?? "sem_resposta");
      const bruto = r.content.filter((b) => b.type === "text").map((b) => b.text).join("");
      return { saida: ler(bruto), // As instruções ficam em cache por 5 minutos: gravar custa 1,25 vez a entrada, e reler, 10%.
        usd: custo(r.usage.input_tokens + (r.usage.cache_creation_input_tokens ?? 0) * 1.25 + (r.usage.cache_read_input_tokens ?? 0) * 0.1, r.usage.output_tokens) };
    },
  };
}

type RespostaOpenAI = {
  status: string; usage: { input_tokens: number; output_tokens: number };
  output: { type: string; content?: { type: string; text?: string }[] }[];
};

export function gpt(chave: string, buscarUrl: typeof fetch = fetch): Modelo {
  return {
    nome: "gpt",
    async pedir({ instrucoes, historico, prazoMs, refazer }) {
      const r = await buscarUrl("https://api.openai.com/v1/responses", {
        method: "POST", signal: AbortSignal.timeout(prazoMs),
        headers: { "content-type": "application/json", authorization: `Bearer ${chave}` },
        body: JSON.stringify({
          model: "gpt-6-luna", instructions: instrucoes, input: mensagens(historico), reasoning: { effort: refazer ? "medium" : "low" }, max_output_tokens: MAX_SAIDA, store: false,
          text: { format: { type: "json_schema", name: "atendimento", strict: true, schema: FORMATO } },
        }),
      });
      if (!r.ok) throw new ErroIA(`http_${r.status}`);
      const j = await r.json() as RespostaOpenAI;
      if (j.status !== "completed") throw new ErroIA(j.status);
      const bruto = j.output.filter((x) => x.type === "message").flatMap((x) => x.content ?? []).filter((x) => x.type === "output_text").map((x) => x.text ?? "").join("");
      return { saida: ler(bruto), usd: custo(j.usage.input_tokens, j.usage.output_tokens) };
    },
  };
}
