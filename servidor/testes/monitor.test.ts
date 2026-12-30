// Indicadores da demonstração: estado do atendimento, soma sem dupla contagem e rotas. Sem gastar com IA.
import assert from "node:assert/strict";
import { test } from "node:test";
import { novoEstado, responder } from "../src/atendimento.ts";
import { soDespedida, FAIXAS_MS, SEM_MOTIVO, aoConfirmar, aoResponder, aplicarNoAgregado, custoExtra, encerrar, indicadores, medir, novoMonitor, sincronizar, type Agregado, type Chamada, type Mensagem } from "../src/monitor.ts";
import { atender, type Servicos } from "../src/rotas.ts";
import type { Modelo, Saida } from "../src/tipos.ts";

const msg = (x: Partial<Mensagem> = {}): Mensagem => ({ fonte: "claude", situacao: "respondida", motivo: "Valores debitados", texto: "Explicação.", transferido: false, ms: 1800, chamadas: [{ modelo: "claude", usd: 0.001 }], bloqueada: false, corrigida: false, ...x });
const PESSOA = msg({ fonte: "regra", situacao: "pede_pessoa", motivo: "Outro assunto", transferido: true, ms: 0, chamadas: [] });
const FAQ = msg({ fonte: "faq", chamadas: [{ modelo: "claude", usd: null }, { modelo: "gpt", usd: null }] });

/** Agregado em memória, com falha opcional: antes de gravar, ou depois de gravar e sem avisar. */
function central() {
  let a: Agregado | undefined;
  const c = { falha: "" as "" | "antes" | "depois", enviar: async (id: string, dif: Record<string, number>) => {
    if (c.falha === "antes") throw new Error("fora do ar");
    a = aplicarNoAgregado(a, id, dif, 0);
    if (c.falha === "depois") throw new Error("resposta perdida");
  }, ler: () => indicadores(a, 1, 0) };
  return c;
}
function conversa(c: ReturnType<typeof central>) {
  const m = novoMonitor(), envia = () => sincronizar(m, async () => {}, c.enviar);
  return { m, envia, fala: async (x: Partial<Mensagem> = {}) => { const r = aoResponder(m, msg(x)); await envia(); return r; }, confirma: async (s: boolean) => { const r = aoConfirmar(m, s); await envia(); return r; }, fecha: async () => { encerrar(m); return envia(); } };
}
type Lido = ReturnType<typeof indicadores>;
function confere(i: Lido) {
  const { total, ...estados } = i.atendimentos, soma = (v: number[]) => v.reduce((a, b) => a + b, 0), mot = Object.values(i.motivos);
  assert.equal(soma(Object.values(estados)), total);
  assert.equal(soma(mot.map((x) => x.atendimentos)), total);
  assert.equal(soma(mot.map((x) => x.resolvidos)), estados.resolvido);
  assert.equal(soma(mot.map((x) => x.transferidos)), estados.transferido);
  assert.equal(soma(mot.map((x) => x.mensagens)), i.mensagens);
  assert.equal(soma(i.ms.contagem), i.mensagens);
  assert.equal(i.modelos.claude.mensagens + i.modelos.gpt.mensagens + i.modelos.sem_ia.mensagens, i.mensagens);
  assert.ok(Math.abs(i.modelos.claude.usd + i.modelos.gpt.usd - i.usd) < 1e-12);
  assert.ok(Math.abs(soma(mot.map((x) => x.usd)) - i.usd) < 1e-12);
  assert.ok(i.usdExtra <= i.usd + 1e-12);
}
async function caso(passos: (Partial<Mensagem> | boolean | "fecha")[]) {
  const c = central(), k = conversa(c);
  for (const p of passos) { await (p === "fecha" ? k.fecha() : typeof p === "boolean" ? k.confirma(p) : k.fala(p)); confere(c.ler()); }
  const { atendimentos: { total, ...e }, reabertos } = c.ler();
  assert.equal(total, 1);
  return { estado: Object.entries(e).filter(([, v]) => v).map(([n]) => n).join(), reabertos };
}

test("Estado do atendimento em cada caminho, sempre 1 por conversa", async () => {
  const casos: [string, Parameters<typeof caso>[0], string, number][] = [
    ["sim", [{}, true], "resolvido", 0],
    ["sim e encerramento", [{}, true, "fecha"], "resolvido", 0],
    ["sim repetido", [{}, true, true, true], "resolvido", 0],
    ["não", [{}, false], "em_andamento", 0],
    ["não e encerramento", [{}, false, "fecha"], "inconclusivo", 0],
    ["não trocado por sim", [{}, false, true, "fecha"], "resolvido", 0],
    ["sim e nova dúvida", [{}, true, {}], "em_andamento", 1],
    ["sim, nova dúvida e encerramento", [{}, true, {}, "fecha"], "abandonado", 1],
    ["sim 2 vezes, com dúvida no meio", [{}, true, {}, {}, true], "resolvido", 1],
    ["sim e pedido de pessoa", [{}, true, PESSOA], "transferido", 1],
    ["transferência antes do sim", [{}, PESSOA, true, "fecha"], "transferido", 0],
    ["pergunta depois de transferir", [PESSOA, { transferido: true }, true, "fecha"], "transferido", 0],
    ["sem confirmação", [{}, {}, "fecha"], "abandonado", 0],
    ["IA fora do ar na última resposta", [{}, FAQ, "fecha"], "inconclusivo", 0],
    ["IA fora do ar e depois volta", [FAQ, {}, "fecha"], "abandonado", 0],
    ["sim e agradecimento", [{}, true, { despedida: true }, { despedida: true }, "fecha"], "resolvido", 0],
    ["sim, agradecimento e nova dúvida", [{}, true, { despedida: true }, {}], "em_andamento", 1],
    ["sim, agradecimento e pedido de pessoa", [{}, true, { ...PESSOA, despedida: true }], "transferido", 1],
    ["não e agradecimento", [{}, false, { despedida: true }, "fecha"], "inconclusivo", 0],
    ["não e nova mensagem", [{}, false, {}], "em_andamento", 0],
    ["não, nova mensagem e fim", [{}, false, {}, {}, "fecha"], "inconclusivo", 0],
    ["não, nova mensagem e sim", [{}, false, {}, {}, true, "fecha"], "resolvido", 0],
    ["sim sem ter sido perguntado", [{}, {}, true], "em_andamento", 0],
  ];
  for (const [nome, passos, estado, reabertos] of casos) assert.deepEqual(await caso(passos), { estado, reabertos }, nome);
});
test("Despedida: só agradecimento simples; na dúvida, reabre", () => {
  for (const t of ["obrigado", "Obrigada!", "valeu", "Tchau", "Muito obrigado, tchau!", "ok, obrigada pela ajuda", "até mais", "Obrigado e boa noite."]) assert.ok(soDespedida(t), t);
  for (const t of ["ok", "obrigado?", "valeu, mas não entendi", "obrigado, e a parcela de janeiro?", "não, obrigado", "tchau, quero falar com uma pessoa", "obrigado 183,86", "boa noite", "obrigado por nada", ""]) assert.ok(!soDespedida(t), t);
});
test("Só pergunta depois de explicar, nunca em 2 seguidas e no máximo 2 vezes", () => {
  const p = (...x: Partial<Mensagem>[]) => { const m = novoMonitor(); return x.map((y) => aoResponder(m, msg(y)).perguntarResolucao); };
  assert.deepEqual(p({}, {}, {}, {}, {}), [true, false, true, false, false]);
  assert.deepEqual(p({ situacao: "referencia_ambigua" }, { situacao: "referencia_ambigua" }, { situacao: "assunto_alheio" }, {}), [false, false, false, true]);
  assert.deepEqual(p(FAQ, PESSOA, { transferido: true }), [false, false, false]);
  assert.deepEqual(p({ fonte: "regra" }, { texto: "Você fala da parcela de janeiro?" }), [false, false]);
});
test("Conversa sem mensagem não vira atendimento, e o agregado vazio não tem erro de conta", async () => {
  const c = central(), k = conversa(c);
  await k.confirma(true); await k.fecha();
  const i = c.ler();
  assert.equal(i.desde, null); assert.equal(i.atendimentos.total, 0); assert.equal(i.usd, 0); assert.deepEqual(i.motivos, {}); assert.equal(i.ms.contagem.length, i.ms.faixas.length + 1);
  confere(i); assert.doesNotMatch(JSON.stringify(i), /NaN|Infinity/);
});
test("Motivo é o da 1ª mensagem classificada e não muda depois", async () => {
  const c = central(), k = conversa(c);
  await k.fala({ fonte: "regra", motivo: "Outro assunto", chamadas: [] }); assert.deepEqual(Object.keys(c.ler().motivos), [SEM_MOTIVO]);
  await k.fala({ motivo: "Portabilidade" }); await k.fala({ motivo: "Contrato" });
  assert.deepEqual(Object.keys(c.ler().motivos), ["Portabilidade"]); assert.equal(c.ler().motivos.Portabilidade!.mensagens, 3); confere(c.ler());
});
test("Falha no envio: a nova tentativa entrega tudo, sem contar 2 vezes", async () => {
  for (const falha of ["antes", "depois"] as const) {
    const c = central(), k = conversa(c);
    await k.fala(); c.falha = falha;
    await k.confirma(true); await k.fala(); assert.equal(await k.fecha(), false);
    c.falha = ""; assert.equal(await k.envia(), true); assert.equal(await k.envia(), true);
    const i = c.ler(); assert.equal(i.atendimentos.total, 1); assert.equal(i.atendimentos.abandonado, 1); assert.equal(i.mensagens, 2); assert.equal(i.reabertos, 1); assert.equal(i.usd, 0.002); confere(i);
  }
});
test("Tempo de resposta entra em 1 faixa, inclusive no limite e acima da última", () => {
  const m = novoMonitor();
  for (const ms of [0, 500, 501, 28000, 28001]) aoResponder(m, msg({ ms }));
  assert.deepEqual([m.soma["ms|0"], m.soma["ms|1"], m.soma[`ms|${FAIXAS_MS.length - 1}`], m.soma[`ms|${FAIXAS_MS.length}`]], [2, 1, 1, 1]);
});
test("Resposta barrada também custa, e o que vem depois da 1ª chamada é custo extra", async () => {
  const boa: Saida = { declaracoes: [], relato: "", tipo_de_relato: "nenhum", entendi: { tema: "outro", evento: "nenhum", mes: 0, ano: 0, tempo: "indefinido", ambiguo: false, pede_acao: false }, registros: ["parcela_22"], calculo: { nome: "nenhuma", datas: [], quantidade: 0, de: 0, ate: 0, campos: [] }, valores: [], situacao: "respondida", motivo: "Valores debitados", intencao: "Entender", resposta: "" };
  const falso = (nome: "claude" | "gpt", usd: number, roteiro: (string | Error)[]): Modelo => ({ nome, async pedir() { const r = roteiro.shift()!; if (r instanceof Error) throw r; return { saida: { ...boa, resposta: r }, usd }; } });
  const roda = async (modelos: Modelo[]) => {
    const chamadas: Chamada[] = [], eventos: unknown[] = []; let gasto = 0;
    const r = await responder(novoEstado("s", "maria"), "Por que descontou antes?", "assistente", { agora: Date.now, modelos: modelos.map((m) => medir(m, chamadas)), registrar: (x) => { eventos.push(x.evento); }, gasto: { reservar: async () => true, acertar: async (u) => { gasto += u; } } });
    return { r, chamadas, eventos, gasto };
  };
  const a = await roda([falso("claude", 0.001, ["O valor é R$ 999,99.", "A parcela 22 está paga."])]);
  assert.equal(a.chamadas.length, 2); assert.ok(a.eventos.includes("resposta_barrada")); assert.equal(a.gasto, 0.002); assert.equal(custoExtra(a.chamadas), 0.001);
  const b = await roda([falso("claude", 0.001, [new Error("prazo")]), falso("gpt", 0.003, ["A parcela 22 está paga."])]);
  assert.equal(b.r.fonte, "gpt"); assert.deepEqual(b.chamadas, [{ modelo: "claude", usd: null }, { modelo: "gpt", usd: 0.003 }]); assert.equal(custoExtra(b.chamadas), 0.003);
});
test("500 conversas sorteadas, com falhas de envio: as somas fecham e batem com a conta à parte", async () => {
  let semente = 7; const sorte = (n: number) => (semente = (semente * 48271) % 2147483647) % n;
  const c = central(), certo = { mensagens: 0, nano: 0, extra: 0 }, ks = Array.from({ length: 500 }, () => conversa(c));
  for (let i = 0; i < 6000; i++) {
    const k = ks[sorte(500)]!; c.falha = (["", "", "antes", "depois"] as const)[sorte(4)]!;
    if (sorte(3) === 0) await k.confirma(sorte(2) === 0);
    else {
      const chamadas: Chamada[] = Array.from({ length: sorte(4) }, (_, j) => ({ modelo: j > 1 ? "gpt" : "claude", usd: sorte(5) ? sorte(900_000) / 1e9 : null }));
      certo.mensagens++; chamadas.forEach((x, j) => { const v = Math.round((x.usd ?? 0) * 1e9); certo.nano += v; if (j) certo.extra += v; });
      await k.fala({ ...[msg(), PESSOA, FAQ][sorte(3)]!, transferido: k.m.estado === "transferido" || sorte(6) === 0, motivo: ["Contrato", "Portabilidade"][sorte(2)]!, ms: sorte(30_000), chamadas });
    }
  }
  c.falha = ""; for (const k of ks) assert.equal(await k.fecha(), true);
  const i = c.ler(); confere(i);
  assert.equal(i.atendimentos.total, ks.filter((k) => k.m.soma.mensagens).length); assert.equal(i.atendimentos.em_andamento, 0);
  assert.equal(i.mensagens, certo.mensagens); assert.equal(Math.round(i.usd * 1e9), certo.nano); assert.equal(Math.round(i.usdExtra * 1e9), certo.extra);
});
test("Rotas: a confirmação exige origem, sessão e resposta válidas e conta no limite de uso", async () => {
  let recusa: "muitas_mensagens" | null = null; const contados: string[] = [];
  const s: Servicos = { origens: "https://exemplo.github.io", registrar() {}, contar: async (_, t) => { contados.push(t); return recusa; }, saude: async () => ({ ia: "ok" }), indicadores: async () => indicadores(undefined, 1, 0),
    conversa: () => ({ abrir: async (x) => ({ ok: true, valor: { sessao: x } }), mensagem: async () => ({ ok: false, status: 410, codigo: "x", mensagem: "x" }), confirmar: async (_, r) => r ? { ok: true, valor: { atendimento: { estado: "resolvido", perguntarResolucao: false } } } : { ok: false, status: 410, codigo: "conversa_expirada", mensagem: "x" } }) };
  const pede = (rota: string, corpo?: unknown, origem: string | null = "https://exemplo.github.io") => atender(new Request(`http://x${rota}`, { method: corpo ? "POST" : "GET", headers: { "content-type": "application/json", ...(origem ? { origin: origem } : {}) }, ...(corpo ? { body: JSON.stringify(corpo) } : {}) }), s);
  const sessao = `${"a".repeat(32)}.${"b".repeat(32)}`, C = "/api/confirmacao";
  const ok = await pede(C, { sessao, resolveu: true }); assert.equal(ok.status, 200); assert.deepEqual(await ok.json(), { atendimento: { estado: "resolvido", perguntarResolucao: false } }); assert.deepEqual(contados, ["mensagem"]);
  assert.equal((await pede(C, { sessao, resolveu: false })).status, 410);
  for (const x of [{ sessao, resolveu: "true" }, { sessao }, { sessao: "abc", resolveu: true }, { resolveu: true }]) assert.equal((await pede(C, x)).status, 400);
  assert.equal((await pede(C, { sessao, resolveu: true }, "https://outro.com")).status, 403); assert.equal((await pede(C, { sessao, resolveu: true }, null)).status, 403); assert.equal((await pede(C)).status, 405);
  recusa = "muitas_mensagens"; assert.equal((await pede(C, { sessao, resolveu: true })).status, 429);
  const i = await pede("/api/indicadores"); assert.equal(i.status, 200); assert.equal(i.headers.get("cache-control"), "no-store"); assert.equal((await pede("/api/indicadores", undefined, "https://outro.com")).status, 403);
});
