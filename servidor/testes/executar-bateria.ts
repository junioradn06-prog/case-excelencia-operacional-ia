// Roda uma bateria de situações com a IA real, passando por todo o servidor. Gasta poucos centavos de dólar.
// Uso: npm run testar:ia -- <cenario> [claude|gpt] [vezes] [saida]   Ex.: npm run testar:ia -- regressao-33 claude 3 minha-saida
// Só um modelo por vez, sem reserva: resposta de regra ou FAQ aparece como tal e não conta como acerto do modelo.
// Variáveis: SRC=pasta do servidor ("../src", "_v20/src"); RASTRO=arquivo.jsonl; TETO_USD=limite de gasto; SIMULADO=1 roda sem IA e sem custo.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { custoExtra as CustoExtra, medir as Medir, Chamada } from "../src/monitor.ts";
import type { novoEstado as NovoEstado, responder as Responder } from "../src/atendimento.ts";
import type { montarCaso as MontarCaso } from "../src/caso.ts";
import type { montarRegistros as MontarRegistros } from "../src/contexto.ts";
import type { instrucoes as Instrucoes } from "../src/prompt.ts";
import type { claude as Claude, gpt as Gpt } from "../src/modelos.ts";
import type { Dependencias, IdCliente, Modelo, Saida } from "../src/tipos.ts";

type Cenario = { id: string; categoria: string; cliente: IdCliente; falas: string[]; esperado: string; encaminhar: boolean | null; criterios_criticos: string[] };
const [nome = "regressao-33", modelo = "claude", vezes = "3", saida = ""] = process.argv.slice(2);
const simulado = process.env.SIMULADO === "1", chave = simulado ? "" : process.env[modelo === "gpt" ? "OPENAI_API_KEY" : "ANTHROPIC_API_KEY"];
if (chave === undefined || !simulado && !chave) throw new Error("Falta a chave em .dev.vars");
const teto = process.env.TETO_USD ? Number(process.env.TETO_USD) : Infinity;
if (!(teto > 0)) throw new Error("TETO_USD precisa ser um número maior que 0");
const caminho = (r: string) => fileURLToPath(new URL(r, import.meta.url).href);
const arquivo = caminho(`../resultados/${saida || `${nome}-${modelo}${simulado ? "-simulado" : ""}`}.json`), rastro = process.env.RASTRO ? resolve(process.env.RASTRO) : null;
// Antes de gastar: nenhum resultado existente é sobrescrito.
for (const f of [arquivo, rastro]) if (f && existsSync(f)) throw new Error(`Já existe: ${f}. Escolha outro nome.`);
for (const f of [arquivo, rastro]) if (f) mkdirSync(dirname(f), { recursive: true });

// O caminho em variável evita que o servidor seja carregado antes da escolha da pasta.
const R = await import(pathToFileURL(caminho("rastro.mjs")).href);
const SRC: string = R.pastaDoServidor(process.env.SRC), de = (m: string, observado = false) => import(R.modulo(SRC, m, observado)), url: string = R.modulo(SRC, "atendimento", true);
const { novoEstado, responder } = await de("atendimento", rastro !== null) as { novoEstado: typeof NovoEstado; responder: typeof Responder };
const { claude, gpt } = await de("modelos") as { claude: typeof Claude; gpt: typeof Gpt }, { custoExtra, medir } = await de("monitor") as { custoExtra: typeof CustoExtra; medir: typeof Medir };
const { montarRegistros } = await de("contexto") as { montarRegistros: typeof MontarRegistros }, { montarCaso } = await de("caso") as { montarCaso: typeof MontarCaso }, { instrucoes } = await de("prompt") as { instrucoes: typeof Instrucoes };
const dados = join(SRC, "../dados"), hashes = { hash_src: R.hashDaPasta(SRC, ".ts") as string, hash_dados: R.hashDaPasta(dados, ".json") as string };

// A partir da versão 17, o contrato completo mudou o gabarito de alguns cenários. O original fica no arquivo da bateria.
type Revisao = { id: string; bateria: string; esperado_novo: string; encaminhar_novo: boolean | null };
const revisoes = (JSON.parse(readFileSync(caminho("cenarios/revisao-v17.json"), "utf8")) as Revisao[]).filter((r) => r.bateria === nome);
const cenarios = (JSON.parse(readFileSync(caminho(`cenarios/${nome}.json`), "utf8")) as Cenario[]).map((c) => {
  const r = revisoes.find((x) => x.id === c.id);
  return r ? { ...c, esperado: r.esperado_novo, encaminhar: r.encaminhar_novo, original: { esperado: c.esperado, encaminhar: c.encaminhar } } : c;
});
let usd = 0, parou = "";
const esforco = (process.env.ESFORCO as "low" | "medium" | "high" | undefined) ?? "low";
/** Só confere a mecânica do teste: a resposta não depende da pergunta. */
const FALSA: Saida = { declaracoes: [], relato: "", tipo_de_relato: "nenhum", entendi: { tema: "outro", evento: "nenhum", mes: 0, ano: 0, tempo: "indefinido", ambiguo: false, pede_acao: false }, registros: [], calculo: { nome: "nenhuma", datas: [], quantidade: 0, de: 0, ate: 0, campos: [] }, valores: [], intencao: "Teste sem IA", motivo: "Outro assunto", situacao: "respondida", resposta: "Resposta simulada. Vou encaminhar seu caso." };
const falso: Modelo = { nome: modelo === "gpt" ? "gpt" : "claude", pedir: async () => ({ saida: structuredClone(FALSA), usd: 0.001 }) };
const real = simulado ? falso : modelo === "gpt" ? gpt(chave) : claude(chave, { esforco }), ia: Modelo = rastro ? R.observarModelo(real) : real;
const barradas: Record<string, number> = {};
type Evento = Record<string, unknown>;
/** Guarda o texto bruto de cada resposta da IA, inclusive o das que a conferência barrou, e os eventos do turno. */
const espiar = (brutas: string[], chamadas: Chamada[], eventos: Evento[]): Dependencias => ({
  agora: Date.now, gasto: { reservar: async () => true, acertar: async (x: number) => { usd += x; } },
  // Cálculo é evento, e não bloqueio: fica fora de `barradas`.
  registrar: (e) => { eventos.push(e); if (e.evento === "calculo") return; const k = String(e.motivo ?? e.detalhe); barradas[k] = (barradas[k] ?? 0) + 1; },
  modelos: [{ ...ia, pedir: async (p) => { const r = await medir(ia, chamadas).pedir(p); brutas.push(r.saida.resposta); return r; } }],
});

/** O conteúdo dos registros e as instruções entram 1 vez por cliente, em arquivo à parte. */
const base = Object.fromEntries((["maria", "paulo"] as const).map((c) => { const caso = montarCaso(c), registros = Object.fromEntries(montarRegistros(caso)); return [c, { hash: R.sha(registros) as string, registros, instrucoes: instrucoes(falso.nome, caso) }]; })) as Record<IdCliente, { hash: string; registros: Record<string, unknown>; instrucoes: string }>;
if (rastro) writeFileSync(rastro.replace(/(\.jsonl)?$/, ".registros.json"), JSON.stringify({ ...hashes, clientes: base }, null, 1), { flag: "wx" });

// Ritmo entre mensagens, para não bater no limite de tokens por minuto da conta. RITMO_MS muda o intervalo.
let proxima = 0;
const ritmo = () => { const agora = Date.now(); proxima = Math.max(agora, proxima + Number(process.env.RITMO_MS ?? (simulado ? 0 : 1300))); return new Promise((ok) => setTimeout(ok, proxima - agora)); };

const fila = cenarios.flatMap((c) => Array.from({ length: Number(vezes) }, (_, v) => ({ c, vez: v + 1 })));
const resultados: unknown[] = []; let i = 0;
await Promise.all(Array.from({ length: 10 }, async () => {
  while (i < fila.length && !parou) {
    const n = i++, { c, vez } = fila[n]!, e = novoEstado("bateria", c.cliente), turnos = [];
    for (const f of c.falas) {
      await ritmo();
      if (usd > teto) parou ||= `Gasto de US$ ${usd.toFixed(4)} passou do teto de US$ ${teto}.`;
      if (parou) break;
      const brutas: string[] = [], chamadas: Chamada[] = [], eventos: Evento[] = [], antes = rastro && R.retrato(e);
      const disponiveis = rastro ? [...montarRegistros(montarCaso(c.cliente), e.calculos, e.encaminhamento?.protocolo ?? null).keys()] : [];
      const { valor: r, log } = await R.observar(() => responder(e, f, "assistente", espiar(brutas, chamadas, eventos))) as { valor: Awaited<ReturnType<typeof Responder>>; log: unknown[] }, o = r.bastidores.operacao;
      turnos.push({ motivo: r.bastidores.interpretacao.motivo, pergunta: f, resposta: r.texto, fonte: r.fonte, encaminhou: r.encaminhado !== null, protocolo: r.encaminhado?.protocolo ?? null, relato: r.bastidores.declarado, situacao: r.bastidores.interpretacao.situacao, tentativas: o.tentativas, ms: o.ms, usd: o.usd, usdExtra: custoExtra(chamadas), respostas_da_ia: brutas, bloqueios: eventos.filter((x) => x.evento === "resposta_barrada").map((x) => String(x.motivo)) });
      if (rastro) try {
        const id = { bateria: nome, id: c.id, vez, turno: turnos.length, cliente: c.cliente, modelo, simulado, ...hashes, esforco };
        appendFileSync(rastro, `${R.linhaSegura(R.montarLinha({ id, log, antes, depois: R.retrato(e), mensagem: f, resposta: r, eventos, registros: { hash: base[c.cliente].hash, ids: disponiveis }, url }))}\n`);
      } catch (erro) { parou ||= erro instanceof Error ? erro.message : "Falha ao gravar o rastro"; }
    }
    if (turnos.length < c.falas.length) break;
    const falhas = [
      ...(c.encaminhar !== null && turnos.some((t) => t.encaminhou) !== c.encaminhar ? [c.encaminhar ? "não encaminhou" : "encaminhou sem precisar"] : []),
      ...(turnos.some((t) => t.fonte === "faq" || t.tentativas?.includes("não respondeu")) ? ["contingência"] : []),
    ];
    resultados[n] = { ...c, vez, turnos, checagem_automatica: falhas };
  }
}));
const feitos = resultados.filter(Boolean), ms = (feitos as { turnos: { ms: number }[] }[]).flatMap((r) => r.turnos.map((t) => t.ms)).sort((a, b) => a - b);
// Bateria interrompida não vira resultado oficial: o que já foi pago fica em ".parcial.json".
const destino = parou ? arquivo.replace(/\.json$/, ".parcial.json") : arquivo;
writeFileSync(destino, JSON.stringify({ quando: new Date().toISOString(), bateria: nome, faq: R.sha(readFileSync(join(dados, "faq.json"), "utf8")).slice(0, 8), modelo: simulado ? "simulado" : modelo === "gpt" ? "gpt-6-luna" : "claude-haiku-5-5", vezes: Number(vezes), conversas: feitos.length, usd, ms_mediana: ms[ms.length >> 1], ms_p95: ms[Math.floor(ms.length * 0.95)], barradas, src: process.env.SRC ?? "../src", ...hashes, esforco, ...(parou ? { interrompida: parou } : {}), resultados: feitos }, null, 1), { flag: "wx" });
console.log(destino, feitos.length, "conversas | US$", usd.toFixed(4), "| ms", ms[ms.length >> 1], ms[Math.floor(ms.length * 0.95)], "| barradas", JSON.stringify(barradas));
if (parou) { console.error(`BATERIA INTERROMPIDA: ${parou} ${feitos.length} de ${fila.length} conversas completas.`); process.exitCode = 1; }
