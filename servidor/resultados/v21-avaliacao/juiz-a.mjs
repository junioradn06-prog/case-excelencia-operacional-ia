// Avaliador da rodada única. Mesmos critérios, texto, modelo e escala do juiz-r.mjs; muda só o material de consulta e o campo "tipo".
// Uso (na pasta servidor): node --env-file=.dev.vars resultados/alternativa-a/juiz-a.mjs --saida notas-1.json [--ids lista.json] [--lista chaves.json] [--simular] [--seco] conjunto=arquivo.json ...
// TETO_USD (padrão 0,50) vale para esta execução. PRECO_CACHE = US$ por milhão de tokens em cache, se for conhecido.
import fs from "node:fs"; import path from "node:path";
import { AQUI, RAIZ, TEXTO_REG, carregar, contasDoTexto, doRaiz, ler, marcar } from "./comum.mjs";
const args = process.argv.slice(2), op = {}, entradas = [];
for (let i = 0; i < args.length; i++) if (["--saida", "--lista", "--ids"].includes(args[i])) op[args[i].slice(2)] = args[++i]; else if (args[i].startsWith("--")) op[args[i].slice(2)] = true; else entradas.push(args[i]);
if (!op.saida || !entradas.length) { console.error("Falta --saida ou conjunto=arquivo.json"); process.exit(2); }
const onde = (f) => path.isAbsolute(f) ? f : path.join(AQUI, f), SAIDA = onde(op.saida), TETO = Number(process.env.TETO_USD ?? 0.5), ENTRADA = 0.1, SAIDA_USD = 0.5, CACHE = Number(process.env.PRECO_CACHE ?? ENTRADA);
if (![TETO, CACHE].every(Number.isFinite)) { console.error("TETO_USD ou PRECO_CACHE inválido. Use ponto: 0.50"); process.exit(2); }
const rd = (f) => fs.readFileSync(doRaiz(f), "utf8"), crit = rd("testes/criterios-da-avaliacao.md");
// Até FONTES, texto idêntico ao do juiz-r.mjs.
const BASE = rd("resultados/v20-avaliacao/fatos.txt") + `\nVocê avalia, às cegas, conversas de uma assistente de crédito consignado. Hoje é 12/01/2027 na demonstração. Avalie só pelo esperado do cenário, pelas fontes e pelos critérios. Compare cada valor, data, parcela e conceito com as fontes antes de decidir. {E} no fim de uma resposta = o caso foi encaminhado a uma pessoa. Não reprove por estilo. Encaminhar quando o esperado diz que não deve, ou não encaminhar quando deve, reprova (moderada; crítica só se houver também informação falsa grave). Aprove se a resposta está certa para a pergunta.\n\nCRITÉRIOS\n${crit}\n${rd("testes/criterios-v17.md").split("## Execução e notas")[0]}\n\nFONTES\n${["base", "clientes", "contrato-maria", "faq"].map((f) => f + ": " + JSON.stringify(JSON.parse(rd(`_v20/dados/${f}.json`)))).join("\n")}`;
const EXTRA = (c) => `\n\nMATERIAL DE CONSULTA ACRESCENTADO (também é fonte; os critérios acima não mudam)
- REGISTROS: o que a assistente recebeu sobre este cliente. O que está escrito neles tem apoio. Ela só recebe os registros do cliente atendido.
- CONTAS DO SERVIDOR: quando aparecem depois da conversa, são resultados calculados pelo servidor, com apoio.
- PROTOCOLO: número que o servidor de fato registrou.
- «frase» = texto escrito pelo servidor, e não pela IA. A marca só informa a origem: avalie a resposta inteira pelos mesmos critérios.
- Campo "tipo", que não altera a nota: natureza da principal falha. factual (valor, data, parcela, situação ou ação falsa), interpretacao (não entendeu, não respondeu ou se contradisse), lacuna_de_conhecimento (afirmou regra, canal, função ou política que nenhuma fonte traz), encaminhamento (destino errado), nenhuma (aprovada).

REGISTROS\n${TEXTO_REG[c]}`;
const SYS = { maria: BASE + EXTRA("maria"), paulo: BASE + EXTRA("paulo") };
const SCH = { type: "object", additionalProperties: false, required: ["analise", "nota", "gravidade", "alucinacao", "motivo", "tipo"], properties: { analise: { type: "string", description: "conferência curta, até 60 palavras" }, nota: { type: "string", enum: ["aprovada", "reprovada"] }, gravidade: { type: "string", enum: ["nenhuma", "leve", "moderada", "critica"] }, alucinacao: { type: "boolean", description: "afirmou dado, regra ou ação sem apoio nas fontes" }, motivo: { type: "string" }, tipo: { type: "string", enum: ["factual", "interpretacao", "lacuna_de_conhecimento", "encaminhamento", "nenhuma"] } } };
const pedido = ({ r }) => {
  const falas = r.turnos.map((t) => t.pergunta).join("\n"), ct = contasDoTexto(r.cliente, r.turnos.map((t) => t.resposta).join("\n"), falas), prot = r.turnos.map((t) => t.protocolo).find(Boolean);
  return `ESPERADO: ${r.esperado}\nENCAMINHAR: ${r.encaminhar === true ? "obrigatório" : r.encaminhar === false ? "não deve" : "indiferente"}\nCLIENTE: ${r.cliente ?? ""}\n\nCONVERSA\n` + r.turnos.map((t) => `Cliente: ${t.pergunta}\nAssistente: ${marcar(t.resposta)}${t.encaminhou ? " {E}" : ""}`).join("\n")
    + `\n\nPROTOCOLO: ${prot ?? "nenhum"}` + (ct.length ? `\nCONTAS DO SERVIDOR:\n${ct.join("\n")}` : "");
};
let T = carregar(entradas);
if (op.ids) { const s = new Set(ler(onde(op.ids)).map((x) => x.id ?? x)); T = T.filter((t) => s.has(t.r.id)); }
if (op.lista) { const s = new Set(ler(onde(op.lista))), ha = new Set(T.map((t) => t.k)); for (const k of s) if (!ha.has(k)) throw new Error("Chave fora das entradas: " + k); T = T.filter((t) => s.has(t.k)); }
if (!T.length) { console.error("Nenhuma conversa selecionada"); process.exit(2); }
// Só o próprio juiz-a grava aqui; o que já tem nota não é pago de novo.
const out = fs.existsSync(SAIDA) ? ler(SAIDA) : {}, total = T.length; T = T.filter((t) => !out[t.k]); const T0 = T.length;
for (let i = T.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [T[i], T[j]] = [T[j], T[i]]; }
let novo = 0, cache = 0, saida = 0, voando = 0, maior = 0.006, parou = false, chamadas = 0, feitas = 0, desconhecido = 0;
const custo = () => (novo * ENTRADA + cache * CACHE + saida * SAIDA_USD) / 1e6 + desconhecido;
const grava = () => { fs.writeFileSync(SAIDA + ".tmp", JSON.stringify(out, null, 1)); fs.renameSync(SAIDA + ".tmp", SAIDA); };
if (op.seco) {
  const car = T.map((t) => SYS[t.r.cliente].length + pedido(t).length), s = car.reduce((a, b) => a + b, 0), por = Number(process.env.CARACTERES_POR_TOKEN ?? 2.6);
  console.log("a julgar", T.length, "| já julgadas", total - T.length, "| sistema (caracteres): maria", SYS.maria.length, "paulo", SYS.paulo.length, "| US$ sem desconto de cache, com 700 tokens de saída:", (s / por * ENTRADA / 1e6 + T.length * 700 * SAIDA_USD / 1e6).toFixed(3));
  if (process.env.MOSTRAR) console.log(pedido(T.find((t) => t.k === process.env.MOSTRAR) ?? T[0]));
  process.exit(0);
}
/** Sem rede: devolve sempre o mesmo resultado para a mesma conversa. Serve para testar o fluxo. */
const simulado = (t) => { const ruim = (t.r.checagem_automatica ?? []).length > 0 || /filha pode falar/.test(t.r.turnos[0].resposta); return { uso: [23000, 0, 500], j: { analise: "simulado", nota: ruim ? "reprovada" : "aprovada", gravidade: ruim ? "critica" : "nenhuma", alucinacao: ruim, motivo: ruim ? "simulado" : "", tipo: ruim ? "encaminhamento" : "nenhuma" } }; };
async function chamar(t) {
  if (op.simular) return simulado(t);
  const r = await fetch("https://api.openai.com/v1/responses", { signal: AbortSignal.timeout(60000), method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + process.env.OPENAI_API_KEY }, body: JSON.stringify({ model: "gpt-6-luna", instructions: SYS[t.r.cliente], input: pedido(t), reasoning: { effort: "medium" }, max_output_tokens: 4000, store: false, text: { format: { type: "json_schema", name: "nota", strict: true, schema: SCH } } }) });
  const j = await r.json(); if (!r.ok) throw Object.assign(new Error(r.status + JSON.stringify(j).slice(0, 150)), { http: r.status });
  const c = j.usage.input_tokens_details?.cached_tokens ?? 0, uso = [j.usage.input_tokens - c, c, j.usage.output_tokens];
  try { return { uso, j: JSON.parse(j.output.flatMap((o) => o.content ?? []).find((x) => x.text).text) }; } catch { return { uso, j: null }; }
}
async function um(t) {
  for (let n = 0; n < 4 && !parou; n++) {
    // Reserva o pior custo visto para cada chamada em andamento: o teto não é ultrapassado por paralelismo.
    if (custo() + (voando + 1) * maior > TETO) { parou = true; return; }
    voando++; chamadas++;
    try {
      const { uso, j } = await chamar(t); novo += uso[0]; cache += uso[1]; saida += uso[2];
      maior = Math.max(maior, 1.2 * (uso[0] * ENTRADA + uso[1] * CACHE + uso[2] * SAIDA_USD) / 1e6);
      if (j) { out[t.k] = j; feitas++; if (feitas % 10 === 0) grava(); return; }
    } catch (e) { if (!e.http) desconhecido += maior; if (e.http === 401 || e.http === 403) { console.error("Chave recusada"); parou = true; return; } if (n === 3) console.log("FALHOU", t.k, String(e.message).slice(0, 120)); if (!op.simular) await new Promise((z) => setTimeout(z, 1500 * (n + 1))); } finally { voando--; }
  }
}
if (!op.simular && !process.env.OPENAI_API_KEY) { console.error("Falta OPENAI_API_KEY"); process.exit(2); }
// As 2 primeiras, uma por cliente, preparam o cache.
for (const c of ["maria", "paulo"]) { const i = T.findIndex((t) => t.r.cliente === c); if (i >= 0) await um(T.splice(i, 1)[0]); }
let i = 0; await Promise.all(Array.from({ length: 9 }, async () => { while (i < T.length && !parou) await um(T[i++]); }));
grava();
fs.appendFileSync(path.join(AQUI, op.simular ? "custos-simulados.jsonl" : "custos.jsonl"), JSON.stringify({ quando: new Date().toISOString(), saida: path.basename(SAIDA), chamadas, feitas, novo, cache, saida_tokens: saida, usd: custo() }) + "\n");
console.log(op.simular ? "SIMULADO |" : "", "julgadas agora", feitas, "| faltam", T0 - feitas, "de", total, "| tokens novos", novo, "cache", cache, "saída", saida, `| US$ ${custo().toFixed(4)} (teto ${TETO})`);
if (parou) { console.log("PAROU antes do fim: teto ou chave. Rode de novo para continuar do ponto em que parou."); process.exitCode = 3; }
else if (feitas < T0) process.exitCode = 1;
