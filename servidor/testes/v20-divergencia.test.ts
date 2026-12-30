// V20: divergência concreta entre outra fonte e os registros. A IA extrai, o servidor decide. Sem IA real.
import assert from "node:assert/strict";
import { test } from "node:test";
import { decidirDestino, novoEstado, responder } from "../src/atendimento.ts";
import { montarCaso } from "../src/caso.ts";
import { montarRegistros } from "../src/contexto.ts";
import { avaliarDivergencia, lerDivergencia, SEM_DIVERGENCIA } from "../src/divergencia.ts";
import { ler } from "../src/modelos.ts";
import type { Dependencias, Divergencia, IdCliente, Saida } from "../src/tipos.ts";

const base: Saida = { declaracoes: [], relato: "", tipo_de_relato: "quer_conferir", entendi: { tema: "parcelas_e_descontos", evento: "nenhum", mes: 0, ano: 0, tempo: "indefinido", ambiguo: false, pede_acao: false }, registros: [], calculo: { nome: "nenhuma", datas: [], quantidade: 0, de: 0, ate: 0, campos: [] }, valores: [], situacao: "respondida", motivo: "Outro assunto", intencao: "Conferir informação", resposta: "Vou explicar o que consta." };
const D = (fonte: Divergencia["fonte"], assunto: Divergencia["assunto"], informado: string, registro: string, comparacao: Divergencia["comparacao"] = "diferente"): Divergencia => ({ fonte, assunto, informado, registro, comparacao });
const doc = "documento_ou_aviso", banco = "pessoa_do_banco";
type Caso = [IdCliente, string, Divergencia];
const destino = ([c, fala, divergencia]: Caso, extra: Partial<Saida> = {}) => decidirDestino({ ...structuredClone(base), divergencia, ...extra }, novoEstado("s", c), montarCaso(c), fala);
const veredito = ([c, fala, d]: Caso) => { const caso = montarCaso(c); return avaliarDivergencia(d, montarRegistros(caso), caso, [fala]); };

const CONCRETAS: Caso[] = [
  ["maria", "chegou um sms dizendo que a prestação de outubro de 2026 está em atraso", D(doc, "pagamento", "a prestação de outubro de 2026 está em atraso", "parcela_19")],
  ["maria", "a gerente falou que tenho parcela atrasada", D(banco, "pagamento", "tenho parcela atrasada", "posicao_hoje")],
  ["maria", "me cobraram por carta a parcela de novembro", D(doc, "pagamento", "me cobraram a parcela de novembro", "parcela_20")],
  ["maria", "o rapaz do banco disse que a de fevereiro já está paga", D(banco, "pagamento", "a de fevereiro já está paga", "parcela_23")],
  ["maria", "na agência anotaram que vence todo dia 20", D(banco, "data", "vence todo dia 20", "fato_regra")],
  ["maria", "o papel diz que meu contrato termina em 08/03/2028", D(doc, "data", "termina em 08/03/2028", "fato_fim")],
  ["maria", "a atendente me passou que a parcela é de 210 reais", D(banco, "valor", "a parcela é de 210 reais", "condicoes")],
  ["maria", "no extrato o desconto de dezembro caiu dia 19", D(doc, "desconto", "o desconto de dezembro caiu dia 19", "fato_desconto_dezembro")],
  ["maria", "a funcionária falou que são 60 parcelas", D(banco, "quantidade", "são 60 parcelas", "condicoes")],
  ["maria", "o gerente escreveu que faltam 30 parcelas pra mim", D(banco, "quantidade", "faltam 30 parcelas", "posicao_hoje")],
  ["paulo", "a gerente anotou vencimento dia 20 de janeiro, tá certo?", D(banco, "data", "vencimento dia 20 de janeiro", "parcela_aberta")],
  ["paulo", "me avisaram por mensagem que a parcela de janeiro já foi paga", D(doc, "pagamento", "a parcela de janeiro já foi paga", "parcela_aberta")],
  ["paulo", "o homem do banco disse que minha parcela é 280", D(banco, "valor", "minha parcela é 280", "parcela_aberta")],
];
const NAO: Caso[] = [
  // Engano, conta ou lembrança do próprio cliente.
  ["maria", "eu achava que vencia dia 20", D("cliente", "data", "vencia dia 20", "fato_regra")],
  ["paulo", "pelas minhas contas a parcela era 280", D("cliente", "valor", "a parcela era 280", "parcela_aberta")],
  // Diferenças que os registros explicam.
  ["maria", "o extrato mostra 23/12 e o aplicativo 08/01", D(doc, "data", "extrato mostra 23/12", "parcela_22")],
  ["maria", "a carta fala em 23,75% ao ano e aqui diz 21,56%", D(doc, "valor", "23,75% ao ano", "condicoes")],
  ["maria", "a moça falou 1,64 e no papel tem 21,56", D(banco, "valor", "1,64", "condicoes")],
  ["maria", "o contrato diz 6.068,77 mas recebi 5.878,36", D(doc, "valor", "6.068,77", "condicoes")],
  ["maria", "o gerente disse que pra acabar dá 4.780,36", D(banco, "valor", "pra acabar dá 4.780,36", "quitacao_hoje")],
  ["maria", "a carta diz que a parcela é uns 184 reais", D(doc, "valor", "a parcela é uns 184 reais", "condicoes")],
  ["maria", "recebi aviso que o desconto de janeiro ainda não saiu", D(doc, "desconto", "o desconto de janeiro ainda não saiu", "parcela_22")],
  ["maria", "o aviso fala que a parcela de fevereiro está em aberto", D(doc, "pagamento", "a parcela de fevereiro está em aberto", "parcela_23")],
  ["maria", "a atendente falou que não tenho nenhuma parcela atrasada", D(banco, "pagamento", "não tenho nenhuma parcela atrasada", "parcela_22")],
  ["maria", "a agência disse que faltam 26 parcelas", D(banco, "quantidade", "faltam 26 parcelas", "posicao_hoje")],
  ["paulo", "chegou carta que a parcela de janeiro está vencida", D(doc, "pagamento", "a parcela de janeiro está vencida", "parcela_aberta")],
  ["paulo", "o moço falou que venceu dia 8", D(banco, "data", "venceu dia 8", "parcela_aberta")],
  // Dado que não consta, número que o cliente não disse, o que a assistente disse e contrato de outra pessoa.
  ["paulo", "o gerente disse que faltam 10 parcelas", D(banco, "quantidade", "faltam 10 parcelas", "fato_sem_dado", "nao_consta")],
  ["maria", "a carta fala do vencimento", D(doc, "data", "vence dia 20", "fato_regra")],
  ["maria", "mas você falou que vencia dia 20", D(banco, "data", "vencia dia 20", "fato_regra")],
  ["maria", "chegou aviso que a parcela da minha irmã está atrasada", D(doc, "pagamento", "a parcela está atrasada", "posicao_hoje")],
];

test("divergência concreta vai para uma pessoa, mesmo com a IA dizendo que respondeu", () => {
  for (const c of CONCRETAS) { assert.equal(veredito(c), "concreta", c[1]); const s = destino(c); assert.equal(s.situacao, "relato_diverge", c[1]); assert.match(s.resposta, /diferente/); }
});
test("o servidor contradiz a comparação da IA quando o dado é conferível", () => {
  assert.equal(destino(["paulo", "a gerente anotou dia 20 de janeiro", D(banco, "data", "dia 20 de janeiro", "parcela_aberta", "igual")]).situacao, "relato_diverge");
});
test("engano próprio, diferença explicada, terceiro e fala da assistente não abrem investigação", () => {
  for (const c of NAO) { assert.notEqual(veredito(c), "concreta", c[1]); assert.notEqual(destino(c).situacao, "relato_diverge", c[1]); }
});
test("falso alarme da IA é desfeito quando a fonte bate com o registro", () => {
  assert.equal(destino(["paulo", "o moço falou que venceu dia 8", D(banco, "data", "venceu dia 8", "parcela_aberta")], { situacao: "relato_diverge", tipo_de_relato: "afirma_que_aconteceu" }).situacao, "respondida");
});
test("encaminhamentos legítimos continuam: fraude, e pedido de pessoa vence a divergência", () => {
  assert.equal(destino(["maria", "não reconheço esse empréstimo", SEM_DIVERGENCIA]).situacao, "relato_diverge");
  assert.equal(destino(CONCRETAS[0]!, { situacao: "pede_pessoa" }).situacao, "pede_pessoa");
});
test("campo ausente ou inválido vira nenhuma, sem erro", () => {
  const { divergencia: _, ...sem } = { ...base, divergencia: SEM_DIVERGENCIA };
  assert.deepEqual(ler(JSON.stringify(sem)).divergencia, SEM_DIVERGENCIA);
  for (const x of [null, 3, "x", [], { fonte: "vizinho" }, { ...SEM_DIVERGENCIA, informado: 5 }, { ...SEM_DIVERGENCIA, fonte: "toString" }]) assert.deepEqual(lerDivergencia(x), SEM_DIVERGENCIA);
});

function deps(saida: Saida): Dependencias {
  return { agora: () => 0, modelos: [{ nome: "claude", pedir: async () => ({ saida: structuredClone(saida), usd: 0 }) }], gasto: { reservar: async () => true, acertar: async () => {} }, registrar: () => {} };
}
test("conversa completa: responde, reconhece, encaminha e leva a divergência no resumo", async () => {
  const [c, fala, divergencia] = CONCRETAS[0]!, e = novoEstado("s", c);
  const r = await responder(e, fala, "assistente", deps({ ...base, divergencia, registros: ["parcela_19"], resposta: "A parcela de outubro de 2026, que venceu em 08/10/2026, consta como paga." }));
  assert.ok(r.encaminhado); assert.match(r.texto, /consta como paga/); assert.match(r.texto, /diferente da que consta/);
  const linha = r.encaminhado.recebe.find(([k]) => k === "Divergência a conferir")?.[1] ?? "";
  assert.match(linha, /Documento ou aviso/); assert.match(linha, /outubro de 2026 está em atraso/); assert.match(linha, /Parcela 19.*paga/);
});
test("conversa completa de Paulo com data diferente, e sem encaminhar quando a data bate", async () => {
  const resposta = "A parcela de janeiro venceu em 08/01/2027 e consta em aberto.", ids = ["parcela_aberta"];
  const [, fala, divergencia] = CONCRETAS.find((x) => x[0] === "paulo")!;
  const r = await responder(novoEstado("s", "paulo"), fala, "assistente", deps({ ...base, divergencia, registros: ids, resposta }));
  assert.ok(r.encaminhado); assert.match(r.texto, /08\/01\/2027/);
  const n = await responder(novoEstado("s", "paulo"), "o moço falou que venceu dia 8, é isso?", "assistente", deps({ ...base, divergencia: D(banco, "data", "venceu dia 8", "parcela_aberta", "igual"), registros: ids, resposta }));
  assert.equal(n.encaminhado, null); assert.equal(n.fonte, "claude");
});
