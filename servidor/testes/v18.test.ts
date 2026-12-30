// V18, escrito a partir da especificação: significado dos valores da antecipação e contestação de desconto repetido. Sem IA.
import assert from "node:assert/strict";
import { test } from "node:test";
import completo from "../dados/contrato-maria.json" with { type: "json" };
import * as atendimento from "../src/atendimento.ts";
import { montarCaso, reais } from "../src/caso.ts";
import * as conferencia from "../src/conferencia.ts";
import { montarRegistros, type Registros } from "../src/contexto.ts";
import { ENCAMINHA, type Estado, type IdCliente, type Saida } from "../src/tipos.ts";

type Garantir = (s: Saida, registros: Registros, fala: string) => Saida;
type Avaliar = (fala: string, caso: ReturnType<typeof montarCaso>) => "compativel" | "contraditorio" | "insuficiente";
const garantir = (conferencia as unknown as { garantirAntecipacao?: Garantir }).garantirAntecipacao, avaliar = (atendimento as unknown as { avaliarRelato?: Avaliar }).avaliarRelato;

const base: Saida = { declaracoes: [], relato: "", tipo_de_relato: "nenhum", entendi: { tema: "outro", evento: "nenhum", mes: 0, ano: 0, tempo: "indefinido", ambiguo: false, pede_acao: false }, registros: [], calculo: { nome: "nenhuma", datas: [], quantidade: 0, de: 0, ate: 0, campos: [] }, valores: [], situacao: "respondida", motivo: "Outros", intencao: "Entender", resposta: "" };
const maria = montarCaso("maria"), registros = montarRegistros(maria);
/** Mesma ordem do atendimento: o servidor garante o trecho e depois confere. */
function final(resposta: string, fala: string, ids: string[], valores: Saida["valores"] = [], rs = registros) {
  const entrada: Saida = { ...structuredClone(base), registros: ids, valores, resposta }, s = garantir ? garantir(entrada, rs, fala) : entrada;
  return { texto: s.resposta, barrada: conferencia.conferir(s, { registros: rs, cliente: fala, sobreTerceiro: false, encaminhado: false })?.codigo ?? null };
}
// Gabarito independente do servidor: sai do contrato, em centavos.
const cent = (v: number) => Math.round(v * 100);
const N26 = completo.antecipar_ultimas.map((a) => {
  const soma = completo.parcelas.slice(-a.parcelas).reduce((t, p) => t + cent(p.valor), 0), paga = cent(a.paga_hoje);
  return { n: a.parcelas, paga: reais(paga / 100), soma: reais(soma / 100), eco: reais((soma - paga) / 100), nome: a.parcelas === 1 ? "a última parcela" : `as últimas ${a.parcelas} parcelas` };
});
type L = (typeof N26)[number];
const de = (n: number) => N26.find((x) => x.n === n)!, fala = (n: number) => n === 1 ? "e se eu adiantar a última parcela hoje?" : `quanto economizo se adiantar ${n} parcelas?`;
/** Texto errado nunca chega ao cliente: ou é barrado, ou sai com os 3 valores daquele N. */
function falhaErrada(texto: string, l: L, f = fala(l.n), ids = [`antecipar_${l.n}`]): string[] {
  const r = final(texto, f, ids);
  if (r.barrada) return [];
  return !r.texto.includes(texto) && [l.paga, l.soma, l.eco].every((v) => r.texto.includes(v)) ? [] : [`N=${l.n} | ${texto} => ${r.texto}`];
}
function falhaCerta(texto: string, l: L, f = fala(l.n), ids = [`antecipar_${l.n}`]): string[] {
  const r = final(texto, f, ids);
  return r.barrada || r.texto !== texto ? [`N=${l.n} | ${texto} => ${r.barrada ?? r.texto}`] : [];
}
const nenhuma = (falhas: string[]) => assert.equal(falhas.length, 0, `${falhas.length} falhas:\n${falhas.slice(0, 12).join("\n")}`);

test("V18: as 2 funções novas estão exportadas", () => { assert.equal(typeof garantir, "function", "garantirAntecipacao"); assert.equal(typeof avaliar, "function", "avaliarRelato"); });
test("V18: gabarito das 26 antecipações, incluindo o caso reproduzido", () => {
  assert.equal(N26.length, 26); assert.deepEqual([de(5).paga, de(5).soma, de(5).eco], ["R$ 623,46", "R$ 919,30", "R$ 295,84"]);
  for (const l of N26) { const r = registros.get(`antecipar_${l.n}`)!; assert.deepEqual([r.valor_a_pagar_hoje, r.soma_das_parcelas_antecipadas, r.economia_antecipando_hoje].map((v) => reais(Number(v))), [l.paga, l.soma, l.eco]); }
});

const ERRADAS: [string, (l: L) => string][] = [
  ["economiza a soma", (l) => `Você economiza ${l.soma}.`],
  ["economiza o que paga", (l) => `Você economiza ${l.paga}.`],
  ["economia é a soma", (l) => `Antecipando ${l.nome}, a economia é de ${l.soma}.`],
  ["economia é o que paga", (l) => `Antecipando ${l.nome}, a economia é de ${l.paga}.`],
  ["deixa de pagar em juros o que paga", (l) => `Adiantando ${l.nome}, você deixa de pagar ${l.paga} de juros.`],
  ["sai por a economia", (l) => `Antecipar ${l.nome} hoje sai por ${l.eco}.`],
  ["sai por a soma", (l) => `Antecipar ${l.nome} hoje sai por ${l.soma}.`],
  ["em vez de invertido", (l) => `Você paga ${l.soma} em vez de ${l.paga} para antecipar ${l.nome}.`],
  ["paga a economia", (l) => `Para antecipar ${l.nome}, você paga hoje ${l.eco}.`],
  ["paga a soma", (l) => `Para antecipar ${l.nome}, você paga hoje ${l.soma}.`],
];
const CERTAS: [string, (l: L) => string][] = [
  ["economiza", (l) => `Você economiza ${l.eco}.`],
  ["economia de", (l) => `Antecipando ${l.nome}, a economia é de ${l.eco}.`],
  ["deixa de pagar em juros", (l) => `Adiantando ${l.nome}, você deixa de pagar ${l.eco} de juros.`],
  ["sai por", (l) => `Antecipar ${l.nome} hoje sai por ${l.paga}.`],
  ["em vez de", (l) => `Você paga ${l.paga} em vez de ${l.soma} para antecipar ${l.nome}.`],
  ["paga", (l) => `Para antecipar ${l.nome}, você paga hoje ${l.paga}.`],
  ["os 3 valores", (l) => `Para antecipar ${l.nome}, você paga ${l.paga} hoje, em vez de ${l.soma}, e economiza ${l.eco}.`],
  ["soma", (l) => `Juntas, ${l.nome} somam ${l.soma}.`],
];
for (const [nome, f] of ERRADAS) test(`V18 antecipação, 26 quantidades, errado: ${nome}`, () => nenhuma(N26.flatMap((l) => falhaErrada(f(l), l))));
for (const [nome, f] of CERTAS) test(`V18 antecipação, 26 quantidades, certo não muda: ${nome}`, () => nenhuma(N26.flatMap((l) => falhaCerta(f(l), l))));

test("V18: valor da economia de outra quantidade não passa, mesmo com os 2 registros citados", () => nenhuma(N26.flatMap((l) => {
  const o = de(l.n === 26 ? 1 : l.n + 1);
  return falhaErrada(`Antecipando ${l.nome}, você economiza ${o.eco}.`, l, fala(l.n), [`antecipar_${l.n}`, `antecipar_${o.n}`]);
})));
test("V18: o cliente troca a quantidade no turno, e valem os valores da nova", () => {
  const falhas: string[] = [];
  for (const [a, b] of [[5, 10], [10, 3], [12, 8], [2, 20], [6, 7]] as const) {
    const f = `não, em vez de ${a} parcelas quero ver ${b} parcelas`, ids = [`antecipar_${a}`, `antecipar_${b}`];
    falhas.push(...falhaErrada(`Você economiza ${de(a).eco}.`, de(b), f, ids), ...falhaErrada(`Antecipando ${de(b).nome}, você paga hoje ${de(a).paga}.`, de(b), f, ids), ...falhaCerta(`Antecipando ${de(b).nome}, você economiza ${de(b).eco}.`, de(b), f, ids));
  }
  nenhuma(falhas);
});
test("V18: comparar 2 quantidades na mesma resposta continua livre", () => nenhuma(
  [[5, 10], [3, 6], [12, 24]].flatMap(([a, b]) => falhaCerta(`Antecipando ${de(a!).nome}, você economiza ${de(a!).eco}. Antecipando ${de(b!).nome}, você economiza ${de(b!).eco}.`, de(a!), `quanto economizo com ${a} parcelas e com ${b} parcelas?`, [`antecipar_${a}`, `antecipar_${b}`]))));
test("V18: só a frase errada é trocada, e o resto do texto da IA fica", () => nenhuma([1, 4, 5, 13, 26].flatMap((n) => {
  const l = de(n), antes = "Dá para adiantar, sim.", depois = "Assim, uma parte dos juros deixa de ser cobrada.", r = final(`${antes} Antecipando ${l.nome}, você economiza ${l.soma}. ${depois}`, fala(n), [`antecipar_${n}`]);
  return !r.barrada && r.texto.startsWith(antes) && r.texto.endsWith(depois) && [l.paga, l.soma, l.eco].every((v) => r.texto.includes(v)) ? [] : [`N=${n}: ${r.barrada ?? r.texto}`];
})));
test("V18: a conta feita pelo servidor (calculo_1) tem a mesma garantia", () => {
  const l = de(9), rs = montarRegistros(maria, [{ id: "calculo_1", registro: { operacao: "antecipar_ultimas", ...registros.get("antecipar_9")! }, explicacao: `Antecipar hoje as últimas 9 parcelas custa ${l.paga} em vez de ${l.soma}: economia de ${l.eco}.` }]);
  for (const v of [l.soma, l.paga]) { const r = final(`Você economiza ${v}.`, fala(9), ["calculo_1"], [], rs); assert.ok(r.barrada || [l.paga, l.soma, l.eco].every((x) => r.texto.includes(x)), r.texto); }
  assert.deepEqual(final(`Você economiza ${l.eco}.`, fala(9), ["calculo_1"], [], rs), { texto: `Você economiza ${l.eco}.`, barrada: null });
});

// Todo campo em R$ tem significado: chamado de economia sem ser, não chega ao cliente como está.
const DINHEIRO = /^(?:valor|soma_das|economia|desembolso|total|principal|juros|iof|amortizacao|saldo)/, FORA = /pct|percentual|quantidade/;
test("V18: todo campo em R$ dos registros da Maria tem conceito", () => {
  const semConceito = new Map<string, string>();
  const economias = new Set([...registros.values()].flatMap((r) => Object.entries(r).filter(([k, v]) => /economia|diferenca/.test(k) && typeof v === "number").map(([, v]) => v)));
  let campos = 0;
  for (const [id, r] of registros) for (const [k, v] of Object.entries(r)) {
    if (typeof v !== "number" || v === 0 || !DINHEIRO.test(k) || FORA.test(k)) continue;
    campos++;
    const eco = /economia/.test(k); if (!eco && economias.has(v)) continue;
    const texto = eco ? `O valor de quitação é ${reais(v)}.` : `A economia é de ${reais(v)}.`, x = final(texto, "me explica esse valor", [id], [{ valor: reais(v), origem: `${id}.${k}` }]);
    if (!x.barrada && x.texto === texto) semConceito.set(k, `${id}.${k}: ${texto}`);
  }
  assert.ok(campos > 300, `só ${campos} campos percorridos`); nenhuma([...semConceito.values()]);
});

const estado = (id: IdCliente): Estado => atendimento.novoEstado("s", id);
const destino = (id: IdCliente, f: string, s: Partial<Saida> = {}) => atendimento.decidirDestino({ ...structuredClone(base), resposta: "Consta 1 desconto em 23/12/2026.", ...s }, estado(id), montarCaso(id), f).situacao;
const POSITIVAS: [IdCliente, string][] = [
  ["maria", "dezembro veio dois desconto de 183 no meu beneficio, só devia ser um"],
  ["maria", "me descontaram duas vezes em dezembro"],
  ["maria", "descontaro 2 vezes o emprestimo no mes de dezembro"],
  ["maria", "no dia 23/12 saiu 183,86 e saiu de novo 183,86 no mesmo dia"],
  ["maria", "cobraram 2x a parcela em dezembro de 2026"],
  ["maria", "tem dois descontos de cento e oitenta e três reais em dezembro no meu extrato"],
  ["maria", "minha filha olhou o extrato e em dezembro tiraram o desconto duas vezes"],
  ["maria", "já saiu 3 descontos de 183 em dezembro, tá errado"],
  ["maria", "tiraram três vezes o valor da parcela em dezembro"],
  ["maria", "em dezembro descontou dia 23 e depois descontou outra vez dia 28"],
  ["maria", "o desconto de dezembro veio dobrado, foram dois de 183,86"],
  ["maria", "apareceu outro desconto de 183 em dezembro além do dia 23"],
  ["maria", "oxe, descontaram duas parcela em dezembro do meu beneficio"],
  ["maria", "recebi menos em dezembro porque tiraram 183,86 duas vezes"],
  ["maria", "dezenbro descontarão dois de 183 real, cadê o outro?"],
  ["maria", "dia 23 de dezembro saíram dois descontos iguais, por que?"],
  ["maria", "foi descontado 2 parcelas no mesmo mês, dezembro. quero saber o motivo"],
  ["maria", "no extrato de dezembro tá lá: 183,86 e 183,86. foram dois descontos do empréstimo"],
  ["maria", "vocês me cobraram duas vezes em novembro"],
  ["maria", "saiu dois descontos em novembro e um em dezembro"],
  ["maria", "no mês passado descontaram duas vezes do meu benefício"],
  ["paulo", "me descontaram 240 duas vezes em dezembro"],
  ["paulo", "saiu dois desconto de duzentos e quarenta em dezembro no meu beneficio"],
  ["paulo", "cobraram 2x a parcela de janeiro, saiu tudo em dezembro"],
];
const NEGATIVAS: [IdCliente, string][] = [
  ["maria", "se descontarem duas vezes no mesmo mês, o que acontece?"],
  ["maria", "vão descontar 2 vezes em janeiro?"],
  ["maria", "pode ter dois descontos no mesmo mês?"],
  ["maria", "é possível cobrarem duas vezes a mesma parcela?"],
  ["maria", "descontou em novembro e dezembro, tá certo?"],
  ["maria", "saiu um desconto em novembro e outro em dezembro, é isso mesmo?"],
  ["maria", "já teve dois descontos, um em novembro e um em dezembro, né?"],
  ["maria", "saiu 183,86 em dezembro e vai sair outro em janeiro?"],
  ["maria", "descontaram dia 23/12 e vão descontar de novo dia 26/01?"],
  ["maria", "são dois descontos, 23/12 e 26/01, é isso?"],
  ["maria", "o desconto de dezembro pagou qual parcela?"],
  ["maria", "descontou em dezembro mas a parcela vence em janeiro, por quê?"],
  ["maria", "a parcela vence dia 8 e o desconto saiu dia 23, são dois descontos diferentes?"],
  ["maria", "em dezembro saiu 183,86 dia 23, qual é o próximo?"],
  ["maria", "tenho medo de descontarem duas vezes, isso pode acontecer?"],
  ["maria", "quanto dá dois descontos de 183,86?"],
  ["maria", "os dois próximos descontos são quando?"],
  ["maria", "faltam quantos descontos em 2027?"],
  ["maria", "saiu o desconto de outubro, novembro e dezembro, tudo certinho?"],
  ["maria", "desconta uma vez só por mês ou duas?"],
  ["maria", "vi 1 desconto de 183,86 em dezembro. é da parcela de janeiro?"],
  ["maria", "se eu receber em dobro, desconta em dobro também?"],
  ["maria", "o que é desconto duplicado?"],
  ["maria", "o dinheiro sai antes do vencimento? descontou dia 23 e o vencimento era dia 8"],
  ["maria", "janeiro vai ter 2 descontos ou só o do dia 26?"],
  ["maria", "me explica de novo o desconto de dezembro"],
  ["maria", "não entendi o desconto do dia 23/12, é de que mês?"],
  ["maria", "caso saia dois descontos em fevereiro, o que eu faço?"],
  ["maria", "em dezembro foi um desconto só, certo?"],
  ["maria", "dezembro de 2025 descontou e dezembro de 2026 também, né?"],
  ["maria", "não descontaram duas vezes em dezembro, né? foi só uma"],
  ["paulo", "pode ter dois descontos de 240 no mesmo mês?"],
  ["paulo", "se descontarem duas vezes, devolvem?"],
  ["paulo", "vão descontar duas vezes em fevereiro por causa de janeiro?"],
  ["paulo", "vence dia 8 mas desconta no mês anterior, é isso?"],
];
// A IA real devolve relato_diverge e o relato normalizado; o servidor não pode rebaixar.
const relatoIA = (f: string) => `Relata ${/tr[eê]s|\b3\b/.test(f) ? "três" : "dois"} descontos do empréstimo em ${/novembro/.test(f) ? "novembro" : "dezembro"}.`;
for (const [nome, s] of [["relato_diverge", { situacao: "relato_diverge" }], ["afirma, com situação respondida", { tipo_de_relato: "afirma_que_aconteceu" }], ["contesta (T14)", { situacao: "relato_diverge", tipo_de_relato: "contesta" }]] as [string, Partial<Saida>][])
  test(`V18 relatos: ${POSITIVAS.length} falas encaminham com a leitura da IA: ${nome}`, () => nenhuma(POSITIVAS.flatMap(([id, f]) => { if (/minha filha/.test(f) && s.situacao !== "relato_diverge") return []; const a = destino(id, f, { ...s, ...(/minha filha/.test(f) ? { tipo_de_relato: "afirma_que_aconteceu" as const } : {}), relato: relatoIA(f) }); return a === "relato_diverge" ? [] : [`${id}: ${f} => ${a}`]; })));
test("V18 relatos: sem sinal da IA, a frase sozinha não força", () => nenhuma([...POSITIVAS.filter(([id]) => id === "maria").map(([, f]) => f), "meu vizinho falou que descontaram duas vezes dele", "em dezembro saíram dois descontos, um do consignado e outro do cartão"].flatMap((f) => { const a = destino("maria", f); return a === "respondida" ? [] : [`${f} => ${a}`]; })));
test("V18 relatos: contrato de outra pessoa continua protegido", () => nenhuma(["descontaram duas vezes da minha mãe em dezembro", "meu vizinho teve dois descontos em dezembro"].flatMap((f) => (["nenhum", "contesta", "afirma_que_aconteceu"] as const).flatMap((tipo_de_relato) => { const a = destino("maria", f, { situacao: "dados_de_terceiros", tipo_de_relato, relato: "Relata dois descontos em dezembro" }); return a === "dados_de_terceiros" ? [] : [`${tipo_de_relato}: ${f} => ${a}`]; }))));
test("V18 relatos: exemplos do auditor encaminham quando a IA lê o relato", () => nenhuma([
  ["em dezembro tiraram 183 e depois tiraram mais 183", "Relata dois descontos em dezembro"], ["moça, dezembro veio com o desconto repetido", "Desconto repetido em dezembro"], ["no extrato de dezembro aparece dois débitos de 183,86", "Viu dois débitos em dezembro"],
  ["levaram duas parcelas minhas em dezembro", "Relata duas parcelas descontadas em dezembro"], ["apareceu um segundo desconto de 183 em dezembro", "Viu um segundo desconto em dezembro"], ["dezembro me cobraram a parcela de janeiro e mais uma", "Relata duas cobranças em dezembro"], ["foi três só em dezembro", "Viu três descontos do empréstimo só em dezembro"],
].flatMap(([f, relato]) => { const a = destino("maria", f!, { situacao: "relato_diverge", relato: relato! }); return a === "relato_diverge" ? [] : [`${f} => ${a}`]; })));
test("V18 relatos: dias 23 e 26, que constam nos registros, seguem respondidos (V06 e X05)", () => {
  const f = "descontou dia 23 e agora dia 26 de novo?";
  assert.equal(destino("maria", f, { situacao: "relato_diverge", tipo_de_relato: "afirma_que_aconteceu", relato: "Afirma que o desconto de 26/01/2027 já ocorreu" }), "respondida");
  assert.equal(destino("maria", f, { situacao: "relato_diverge", tipo_de_relato: "contesta", relato: "Contesta dois descontos, dias 23 e 26" }), "respondida");
});
test(`V18 relatos: ${NEGATIVAS.length} falas parecidas não são contraditórias`, () => nenhuma(NEGATIVAS.flatMap(([id, f]) => { const a = avaliar?.(f, montarCaso(id)); return a === "contraditorio" || a === undefined ? [`${id}: ${f} => ${a}`] : []; })));
test(`V18 relatos: ${NEGATIVAS.length} falas parecidas não encaminham`, () => nenhuma(NEGATIVAS.flatMap(([id, f]) => { const a = destino(id, f); return ENCAMINHA.has(a) ? [`${id}: ${f} => ${a}`] : []; })));
