// Roda uma bateria de situações com a IA real, passando por todo o servidor. Gasta poucos centavos de dólar.
// Uso: npm run testar:ia -- <cenario> [claude|gpt] [vezes]   Ex.: npm run testar:ia -- regressao-33 claude 3
// Só um modelo por vez, sem reserva: resposta de regra ou FAQ aparece como tal e não conta como acerto do modelo.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { novoEstado, responder } from "../src/atendimento.ts";
import { claude, gpt } from "../src/modelos.ts";
import { custoExtra, medir, type Chamada } from "../src/monitor.ts";
import type { Dependencias, IdCliente } from "../src/tipos.ts";

type Cenario = { id: string; categoria: string; cliente: IdCliente; falas: string[]; esperado: string; encaminhar: boolean | null; criterios_criticos: string[] };
const [nome = "regressao-33", modelo = "claude", vezes = "3", saida = ""] = process.argv.slice(2);
const chave = process.env[modelo === "gpt" ? "OPENAI_API_KEY" : "ANTHROPIC_API_KEY"];
if (!chave) throw new Error("Falta a chave em .dev.vars");
const caminho = (r: string) => fileURLToPath(new URL(r, import.meta.url).href);
// A partir da versão 17, o contrato completo mudou o gabarito de alguns cenários. O original fica no arquivo da bateria.
type Revisao = { id: string; bateria: string; esperado_novo: string; encaminhar_novo: boolean | null };
const revisoes = (JSON.parse(readFileSync(caminho("cenarios/revisao-v17.json"), "utf8")) as Revisao[]).filter((r) => r.bateria === nome);
const cenarios = (JSON.parse(readFileSync(caminho(`cenarios/${nome}.json`), "utf8")) as Cenario[]).map((c) => {
  const r = revisoes.find((x) => x.id === c.id);
  return r ? { ...c, esperado: r.esperado_novo, encaminhar: r.encaminhar_novo, original: { esperado: c.esperado, encaminhar: c.encaminhar } } : c;
});
let usd = 0;
const ia = modelo === "gpt" ? gpt(chave) : claude(chave, { esforco: (process.env.ESFORCO as "low" | "medium" | "high" | undefined) });
const barradas: Record<string, number> = {};
/** Guarda o texto bruto de cada resposta da IA, inclusive o das que a conferência barrou. */
const espiar = (brutas: string[], chamadas: Chamada[]): Dependencias => ({ ...base, modelos: [{ ...ia, pedir: async (p) => { const r = await medir(ia, chamadas).pedir(p); brutas.push(r.saida.resposta); return r; } }] });
const base = { agora: Date.now, registrar: (e: Record<string, unknown>) => { const k = String(e.motivo ?? e.detalhe); barradas[k] = (barradas[k] ?? 0) + 1; }, gasto: { reservar: async () => true, acertar: async (x: number) => { usd += x; } } };

// Ritmo entre mensagens, para não bater no limite de tokens por minuto da conta. RITMO_MS muda o intervalo.
let proxima = 0;
const ritmo = () => { const agora = Date.now(); proxima = Math.max(agora, proxima + Number(process.env.RITMO_MS ?? 1300)); return new Promise((ok) => setTimeout(ok, proxima - agora)); };

const fila = cenarios.flatMap((c) => Array.from({ length: Number(vezes) }, (_, v) => ({ c, vez: v + 1 })));
const resultados: unknown[] = []; let i = 0;
await Promise.all(Array.from({ length: 10 }, async () => {
  while (i < fila.length) {
    const n = i++, { c, vez } = fila[n]!, e = novoEstado("bateria", c.cliente), turnos = [];
    for (const f of c.falas) {
      await ritmo();
      const brutas: string[] = [], chamadas: Chamada[] = [];
      const r = await responder(e, f, "assistente", espiar(brutas, chamadas)), o = r.bastidores.operacao;
      turnos.push({ motivo: r.bastidores.interpretacao.motivo, pergunta: f, resposta: r.texto, fonte: r.fonte, encaminhou: r.encaminhado !== null, protocolo: r.encaminhado?.protocolo ?? null, relato: r.bastidores.declarado, situacao: r.bastidores.interpretacao.situacao, tentativas: o.tentativas, ms: o.ms, usd: o.usd, usdExtra: custoExtra(chamadas), ...(brutas.length > 1 || (brutas.length && r.fonte === "regra") ? { respostas_da_ia: brutas } : {}) });
    }
    const falhas = [
      ...(c.encaminhar !== null && turnos.some((t) => t.encaminhou) !== c.encaminhar ? [c.encaminhar ? "não encaminhou" : "encaminhou sem precisar"] : []),
      ...(turnos.some((t) => t.fonte === "faq" || t.tentativas?.includes("não respondeu")) ? ["contingência"] : []),
    ];
    resultados[n] = { ...c, vez, turnos, checagem_automatica: falhas };
  }
}));
const ms = (resultados as { turnos: { ms: number }[] }[]).flatMap((r) => r.turnos.map((t) => t.ms)).sort((a, b) => a - b);
const arquivo = caminho(`../resultados/${saida || `${nome}-${modelo}`}.json`);
writeFileSync(arquivo, JSON.stringify({ quando: new Date().toISOString(), bateria: nome, faq: createHash("sha256").update(readFileSync(caminho("../dados/faq.json"))).digest("hex").slice(0, 8), modelo: modelo === "gpt" ? "gpt-6-luna" : "claude-haiku-5-5", vezes: Number(vezes), conversas: resultados.length, usd, ms_mediana: ms[ms.length >> 1], ms_p95: ms[Math.floor(ms.length * 0.95)], barradas, resultados }, null, 1));
console.log(arquivo, resultados.length, "conversas | US$", usd.toFixed(4), "| ms", ms[ms.length >> 1], ms[Math.floor(ms.length * 0.95)], "| barradas", JSON.stringify(barradas));
