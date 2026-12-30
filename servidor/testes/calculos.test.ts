// Motor de cálculos contra o gabarito independente em Python (testes/gerar_gabarito_calculos.py). Exige 100%.
import { test } from "node:test"; import assert from "node:assert/strict"; import { readFileSync } from "node:fs"; import { fileURLToPath } from "node:url";
import { calcular, camposComparaveis, OPERACOES, registrosProntos, type Argumentos, type Operacao } from "../src/calculos.ts";
const ler = (p: string): any => JSON.parse(readFileSync(fileURLToPath(new URL(p, import.meta.url).href), "utf8"));
const C = ler("../dados/contrato-maria.json"), G = ler("./calculos-gabarito.json"), HOJE = "2027-01-12";
const c = (v: unknown): number => { assert.equal(typeof v, "number"); const x = Math.round((v as number) * 100); assert.equal(x / 100, v); return x; };
const ok = (op: Operacao, a: Argumentos): any => { const r = calcular(op, a, C); assert.ok(r.ok, `${op} ${JSON.stringify(a)}: ${r.ok ? "" : r.motivo}`); assert.ok(r.explicacao.length > 20 && !/NaN|undefined|null/.test(r.explicacao), r.explicacao); return r.registro; };
const erro = (op: Operacao, a: Argumentos, re: RegExp, contrato: unknown = C) => { const r = calcular(op, a, contrato); assert.equal(r.ok, false, `${op} ${JSON.stringify(a)}`); if (!r.ok) assert.match(r.motivo, re); };

test("quitar hoje x março, pela regra geral", () => {
  const r = calcular("comparar_quitacao", { datas: ["hoje", "2027-03"] }, C); assert.ok(r.ok);
  const [h, m] = (r.registro as any).opcoes;
  assert.deepEqual([h.valor_quitacao, h.desembolso_total, m.valor_quitacao, m.soma_das_parcelas_pagas_ate_la, m.desembolso_total], [3875.47, 3875.47, 3620.66, 367.72, 3988.38]);
  assert.deepEqual([r.registro.diferenca_de_desembolso, r.registro.maior_desembolso, r.registro.menor_desembolso], [112.91, "2027-03-08", HOJE]);
  assert.match(r.explicacao, /R\$ 112,91 a mais/);
});
test("quitação em todas as datas suportadas", () => {
  assert.equal(G.quitar.length, 26);
  for (const g of G.quitar) { const r = ok("quitar_em", { datas: [g.data] }); assert.deepEqual([c(r.valor_quitacao), r.quantidade_parcelas_pagas_ate_la, c(r.soma_das_parcelas_pagas_ate_la), c(r.desembolso_total), r.quantidade_parcelas_quitadas, c(r.economia_quitando_nessa_data)], [g.valor, g.n_antes, g.soma_antes, g.desembolso, g.quitadas, g.economia]); }
});
test("todas as combinações de 2 datas, nas 2 ordens", () => {
  assert.equal(G.comparar.length, 325);
  const q = new Map<string, any>(G.quitar.map((x: any) => [x.data, x]));
  for (const g of G.comparar) for (const datas of [[g.a, g.b], [g.b, g.a]]) {
    const r = ok("comparar_quitacao", { datas });
    assert.deepEqual([c(r.diferenca_de_desembolso), r.maior_desembolso], [g.diferenca, g.maior]);
    assert.deepEqual(r.opcoes.map((o: any) => [o.data, c(o.valor_quitacao), c(o.desembolso_total)]), [g.a, g.b].map((d) => [d, q.get(d).valor, q.get(d).desembolso]));
  }
});
test("todas as antecipações", () => {
  assert.equal(G.antecipar.length, 26);
  for (const g of G.antecipar) { const r = ok("antecipar_ultimas", { quantidade: g.n }); assert.deepEqual([c(r.valor_a_pagar_hoje), c(r.soma_das_parcelas_antecipadas), c(r.economia_antecipando_hoje), r.quantidade_parcelas_que_continuam, r.ultima_parcela_antecipada, r.primeira_parcela_antecipada], [g.paga, g.soma, g.economia, g.continuam, 48, 49 - g.n]); }
});
test("posição em cada mês e hoje", () => {
  assert.equal(G.posicoes.length, 49);
  for (const g of G.posicoes) {
    const r = ok("posicao_em", { datas: [g.data] });
    assert.deepEqual([r.quantidade_parcelas_pagas, r.quantidade_parcelas_restantes, c(r.total_pago), c(r.juros_pagos), c(r.principal_amortizado), c(r.soma_das_parcelas_restantes), c(r.principal_restante), c(r.juros_restantes), r.percentual_parcelas_pagas, r.percentual_principal_amortizado, r.tipo],
      [g.pagas, g.restantes, g.total_pago, g.juros, g.principal, g.soma_restantes, g.saldo, g.juros_restantes, g.pct_parcelas, g.pct_principal, g.data > HOJE ? "prevista" : "realizada"]);
  }
});
test("soma de todas as faixas, por número e por vencimento, e das próximas parcelas", () => {
  assert.equal(G.faixas.length, 1176);
  const v = C.parcelas.map((p: any) => p.vencimento);
  for (const g of G.faixas) for (const a of [{ de: g.de, ate: g.ate }, { datas: [v[g.de - 1], v[g.ate - 1]] }, { datas: [v[g.de - 1].slice(0, 7), v[g.ate - 1].slice(0, 7)] }]) {
    const r = ok("somar_parcelas", a), n = g.ate - g.de + 1;
    assert.deepEqual([r.primeira_parcela, r.ultima_parcela, r.quantidade_parcelas, c(r.soma_das_parcelas), c(r.juros_nas_parcelas), c(r.principal_nas_parcelas), r.quantidade_pagas, r.quantidade_a_vencer], [g.de, g.ate, n, g.soma, g.juros, g.principal, g.pagas, n - g.pagas]);
  }
  for (let n = 1; n <= 26; n++) { const r = ok("somar_parcelas", { quantidade: n }); assert.deepEqual([r.primeira_parcela, r.ultima_parcela, c(r.soma_das_parcelas)], [23, 22 + n, n * 18386]); }
});
test("diferença: composição do total, percentuais e todos os pares da mesma unidade", () => {
  const r = ok("diferenca", { campos: ["total_contrato", "valor_liberado"] }), t = G.total_menos_liberado;
  assert.deepEqual([c(r.diferenca), c(r.composicao.juros_total_contrato), c(r.composicao.iof), c(r.composicao.outros_custos)], [t.diferenca, t.juros, t.iof, 0]); assert.equal(t.diferenca, t.juros + t.iof);
  assert.equal(ok("diferenca", { campos: ["taxa_mes_pct", "cet_mes_pct"] }).diferenca, 0.15);
  const un = (n: string) => (n.endsWith("mes_pct") ? "m" : n.endsWith("ano_pct") ? "a" : "r"), ns = camposComparaveis(C);
  for (const a of ns) for (const b of ns) if (a !== b) { if (un(a) !== un(b)) erro("diferenca", { campos: [a, b] }, /unidades/); else { const x = ok("diferenca", { campos: [a, b] }); assert.equal(c(x.diferenca), Math.abs(c(x.valores[a]) - c(x.valores[b]))); } }
});
test("registros prontos batem com o gabarito e com o Python do contrato", () => {
  const r = registrosProntos(C) as any, p = C.calculos_prontos, h = r.posicao_hoje;
  for (const k of ["principal_amortizado", "percentual_principal_amortizado", "percentual_parcelas_pagas", "total_pago", "juros_pagos", "juros_restantes", "soma_das_parcelas_restantes", "principal_restante"]) assert.equal(h[k], p[k], k);
  assert.deepEqual([r.quitacao_hoje.valor_quitacao_hoje, r.quitacao_hoje.economia_quitando_hoje], [3875.47, 904.89]);
  assert.equal(r.quitar_depois_comparado_com_hoje.length, 25); assert.equal(r.antecipar_ultimas_parcelas_hoje.length, 26);
  for (const x of r.quitar_depois_comparado_com_hoje) assert.equal(c(x.diferenca_de_desembolso), G.comparar.find((g: any) => g.a === HOJE && g.b === x.data).diferenca);
  assert.equal(r.diferencas.total_do_contrato_e_valor_liberado.diferenca, p.diferenca_total_do_contrato_e_valor_liberado.diferenca);
});
test("o que não é suportado devolve o motivo, sem estimar", () => {
  erro("quitar_em", { datas: ["2027-03-15"] }, /datas disponíveis/); erro("quitar_em", { datas: ["2026-12"] }, /já passou/); erro("quitar_em", { datas: ["2027-01-08"] }, /já passou/);
  erro("quitar_em", { datas: ["2029-03"] }, /última parcela/); erro("quitar_em", { datas: ["2031-01"] }, /Não há parcela/); erro("quitar_em", { datas: ["2027-02-30"] }, /não reconhecida/);
  erro("quitar_em", { datas: ["março"] }, /não reconhecida/); erro("quitar_em", {}, /1 data/); erro("quitar_em", { datas: ["hoje", "2027-03"] }, /comparação/);
  erro("comparar_quitacao", { datas: ["hoje"] }, /2 datas/); erro("comparar_quitacao", { datas: ["hoje", "2027-01"] }, /iguais/); erro("comparar_quitacao", { datas: ["hoje", "2027-03-15"] }, /datas disponíveis/); erro("comparar_quitacao", { datas: ["hoje", "2027-02", "2027-03"] }, /2 datas/);
  for (const n of [0, -1, 27, 1.5, NaN, "3" as any, undefined]) erro("antecipar_ultimas", { quantidade: n }, /de 1 a 26/); erro("antecipar_ultimas", { quantidade: 3, datas: ["2027-03"] }, /hoje/);
  erro("somar_parcelas", { de: 10, ate: 5 }, /em ordem/); erro("somar_parcelas", { de: 0, ate: 5 }, /1 a 48/); erro("somar_parcelas", { de: 1 }, /1 a 48/); erro("somar_parcelas", { quantidade: 27 }, /1 a 26/); erro("somar_parcelas", {}, /1 critério/); erro("somar_parcelas", { de: 1, ate: 2, quantidade: 3 }, /1 critério/); erro("somar_parcelas", { datas: ["2027-05", "2027-03"] }, /posterior/);
  erro("posicao_em", { datas: ["2027-03-20"] }, /cada vencimento/); erro("posicao_em", { datas: ["2025-03"] }, /Não há parcela/);
  erro("diferenca", { campos: ["valor_liberado", "multa"] }, /não disponível/); erro("diferenca", { campos: ["valor_liberado", "constructor"] }, /não disponível/); erro("diferenca", { campos: ["iof", "iof"] }, /diferentes/);
  erro("portabilidade" as any, {}, /não disponível/); erro("quitar_em", null as any, /1 data/);
});
test("contrato incompleto não gera cálculo", () => {
  const paulo = ler("../dados/clientes.json").clientes.find((x: any) => x.id === "paulo");
  for (const x of [null, undefined, paulo, paulo.contrato]) { for (const op of OPERACOES.filter((x) => x !== "multiplicar")) { const r = calcular(op, { datas: ["hoje"] }, x); assert.ok(!r.ok && /incompleto/.test(r.motivo)); } assert.deepEqual(registrosProntos(x), {}); }
});
test("valores já registrados: diferença entre contas anteriores e valor vezes quantidade, com ou sem contrato completo", () => {
  const v: Record<string, number> = { "antecipar_7.economia": 39961, "antecipar_2.economia": 12437, "parcela_aberta.valor": 24000 }, le = (r: string) => r in v ? { v: v[r]!, un: "reais" as const } : null;
  const d = calcular("diferenca", { campos: ["antecipar_7.economia", "antecipar_2.economia"] }, null, le); assert.ok(d.ok && d.registro.diferenca === 275.24);
  const m = calcular("multiplicar", { campos: ["parcela_aberta.valor"], quantidade: 3 }, null, le); assert.ok(m.ok && m.registro.resultado === 720);
  for (const r of [calcular("multiplicar", { campos: ["x.y"], quantidade: 3 }, null, le), calcular("multiplicar", { campos: ["parcela_aberta.valor"], quantidade: 0 }, null, le), calcular("diferenca", { campos: ["x.y", "parcela_aberta.valor"] }, null, le)]) assert.equal(r.ok, false);
});
