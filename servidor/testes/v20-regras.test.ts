// V20: encaminhamento desnecessário (A) e promessa sem evento (B). Modelos falsos, sem IA.
import assert from "node:assert/strict";
import { test } from "node:test";
import { novoEstado, responder } from "../src/atendimento.ts";
import { FAQ } from "../src/base.ts";
import { montarCaso } from "../src/caso.ts";
import { conferir } from "../src/conferencia.ts";
import { montarRegistros } from "../src/contexto.ts";
import type { Dependencias, Estado, IdCliente, Saida } from "../src/tipos.ts";
import { falaDeBanco, fraseDoAtendimento, promete } from "../src/verificar.ts";

const boa: Saida = { declaracoes: [], relato: "", tipo_de_relato: "nenhum", entendi: { tema: "outro", evento: "nenhum", mes: 0, ano: 0, tempo: "indefinido", ambiguo: false, pede_acao: false }, registros: [], calculo: { nome: "nenhuma", datas: [], quantidade: 0, de: 0, ate: 0, campos: [] }, valores: [], situacao: "respondida", motivo: "Outro assunto", intencao: "Entender", resposta: "Certo." };
async function dizer(e: Estado, fala: string, ...s: Partial<Saida>[]) {
  let pedidos = 0;
  const d: Dependencias = { agora: Date.now, registrar: () => {}, gasto: { reservar: async () => true, acertar: async () => {} }, modelos: [{ nome: "claude", async pedir() { return { saida: structuredClone({ ...boa, ...s[Math.min(pedidos++, s.length - 1)] }), usd: 0 }; } }] };
  return { ...(await responder(e, fala, "assistente", d)), pedidos };
}
const novo = (id: IdCliente = "maria") => novoEstado("s", id);
async function encaminhada() { const e = novo("paulo"); await dizer(e, "qual a multa?", { situacao: "sem_informacao", resposta: "A multa não consta." }); return { e, p: e.encaminhamento!.protocolo, frase: fraseDoAtendimento(e.encaminhamento!.protocolo) }; }
const FORA = { situacao: "assunto_alheio" as const, resposta: "Eu só explico o seu empréstimo consignado." };

test("A: palavra solta não vira produto do banco", async () => {
  for (const f of ["a conta de água dobrou esse mês, tá certo isso?", "minha conta do celular veio errada", "perdi o cartão de vacina da minha neta", "o seguro do carro vence quando?", "minha conta deu diferente da sua", "bloquearam minha conta do instagram", "cancela minha conta de internet pra mim", "levando em conta a idade, posso viajar?", "a poupança do meu time de futebol é a defesa"]) {
    const r = await dizer(novo(), f, FORA); assert.equal(r.encaminhado, null, f); assert.equal(r.texto, FORA.resposta, f);
  }
});
test("A: produto ou problema bancário continua indo para uma pessoa", async () => {
  for (const f of ["minha conta corrente tá negativa", "a conta salário não abriu", "bloquearam a minha conta e não consigo sacar", "minha conta foi invadida", "entraram na minha conta e mexeram em tudo", "sumiu dinheiro da minha conta", "clonaram meu cartão", "não chegou meu cartão novo", "a fatura do cartão de crédito tá alta", "fiz um pix errado", "cancela o seguro que vocês cobram", "acho que é golpe", "minha conta de luz subiu e ainda bloquearam meu cartão do banco", "quero cancelar o empréstimo", "não reconheço esse contrato"]) assert.ok((await dizer(novo(), f, FORA)).encaminhado, f);
  const r = await dizer(novo(), "esquece a conta de luz, quero falar com um atendente", FORA); assert.ok(r.encaminhado); assert.equal(r.pedidos, 0);
  assert.ok(!falaDeBanco("qual valor eu levo em conta?"));
});
test("B: promessa é barrada, conteúdo do contrato passa", () => {
  const codigo = (t: string, encaminhado = true) => conferir({ ...boa, resposta: t, registros: /cláusula 11/.test(t) ? ["clausula_11"] : [] }, { registros: montarRegistros(montarCaso("maria"), [], encaminhado ? "DEMO-1234" : null), cliente: "", sobreTerceiro: false, encaminhado })?.codigo ?? null;
  for (const t of ["Seu pedido foi enviado e encaminhado sob o protocolo DEMO-1234, que dá para acompanhar na tela.", "Você será avisado pelo aplicativo.", "Logo que sair o resultado, ele aparecerá no aplicativo.", "Uma pessoa vai entrar em contato com você.", "O prazo de resposta é curto.", "Aguarde nosso retorno.", "A equipe vai analisar tudo.", "Seu caso está sendo analisado.", "São 48 parcelas de R$ 183,86. Você poderá acompanhar o andamento por aqui."]) assert.ok(codigo(t), t);
  const verdade = "A parcela 22 está paga, e seu relato já foi encaminhado com o protocolo DEMO-1234."; assert.equal(codigo(verdade), null); assert.ok(codigo(verdade, false));
  for (const t of ["O prazo do contrato é de 48 meses.", "Você pode acompanhar as parcelas na tela do empréstimo.", "A cláusula 11 prevê pedir a análise pelos canais de atendimento, com número de protocolo.", "Quando o desconto de janeiro sair, faltarão 25 parcelas.", "Não consta o recebimento do documento.", "O prazo de 7 dias para desistir já passou.", "Ela vai vencer em 08/02/2027."]) assert.equal(codigo(t), null, t);
});
test("B: com encaminhamento, a frase é a do evento, sem repetir à toa", async () => {
  const { e, p, frase } = await encaminhada();
  const a = await dizer(e, "e quando me dão retorno?", { resposta: `O caso está com o protocolo ${p}. Você pode acompanhar pela tela.`, registros: ["encaminhamento"] });
  assert.equal(a.texto, frase); assert.equal(a.pedidos, 2);
  const b = await dizer(e, "qual o valor da parcela?", { resposta: `A parcela é de R$ 240,00. Seu caso já foi encaminhado com o protocolo ${p}.`, registros: ["encaminhamento"] });
  assert.equal(b.texto, `A parcela é de R$ 240,00. Seu caso já foi encaminhado com o protocolo ${p}.`);
  const c = await dizer(e, "e a taxa?", { situacao: "sem_informacao", resposta: "A taxa não consta. Assim que constar, você verá no aplicativo." }, { situacao: "sem_informacao", resposta: "A taxa não consta." });
  assert.equal(c.texto, "A taxa não consta. Seu caso já está encaminhado para uma pessoa. Acrescentei o que você acabou de escrever.");
});
test("B: sem encaminhamento, nada é inventado nem fica vazio", async () => {
  const a = await dizer(novo(), "vocês já passaram meu caso pra alguém?", { resposta: "Sim, seu caso já foi encaminhado e logo terá retorno." });
  assert.equal(a.texto, "Nesta conversa ainda não há encaminhamento registrado."); assert.equal(a.encaminhado, null);
  const b = await dizer(novo(), "quanto é a parcela?", { resposta: "A parcela é de R$ 183,86. Se algo mudar, você será avisada.", registros: ["condicoes"] }, { resposta: "A parcela é de R$ 183,86.", registros: ["condicoes"] });
  assert.equal(b.texto, "A parcela é de R$ 183,86.");
  const c = await dizer(novo("paulo"), "tem multa?", { situacao: "sem_informacao", resposta: "A multa não consta. A equipe vai retornar em breve." }, { situacao: "sem_informacao", resposta: "A multa não consta." });
  assert.equal(c.texto, "A multa não consta. Vou encaminhar sua pergunta para uma pessoa.");
});
test("B: rede final barra o que escapar e deixa a negativa honesta", () => {
  const codigo = (resposta: string) => conferir({ ...boa, resposta }, { registros: montarRegistros(montarCaso("maria"), [], "DEMO-1234"), cliente: "", sobreTerceiro: false, encaminhado: true })?.codigo ?? null;
  for (const t of ["Você pode acompanhar pelo protocolo.", "Você será notificada.", "O prazo de resposta é curto.", "Aguarde o retorno.", "Isso será resolvido.", "Seu documento foi recebido.", "Não consta prazo, mas você será avisada."]) assert.ok(codigo(t), t);
  for (const t of ["Não consta prazo de resposta.", "Não tenho como dizer quando haverá retorno.", fraseDoAtendimento("DEMO-1234"), fraseDoAtendimento(null), "O prazo do contrato é de 48 parcelas."]) assert.equal(codigo(t), null, t);
});

test("A: produto do banco perdido, sem complemento de outra coisa, continua indo para uma pessoa", () => {
  for (const f of ["roubaram meu cartão da conta", "queria saber do cartão de vocês", "vocês fazem seguro?", "sumiu meu cartão"]) assert.equal(falaDeBanco(f), true, f);
  for (const f of ["minha conta de água subiu", "perdi o cartão de vacina do neto", "o seguro do carro venceu", "o cartão da loja não passou", "a conta do mercado deu alta"]) assert.equal(falaDeBanco(f), false, f);
});
test("B: promessa no presente e conferência futura também são promessa", () => {
  for (const f of ["Assim que a data sair, ela aparece na tela do aplicativo.", "A verificação será feita pela equipe."]) assert.equal(promete(f), true, f);
  for (const f of ["Quando a parcela vence, o desconto já saiu do benefício.", "A análise do desconto pode ser pedida, conforme a cláusula 11.", "O contrato aparece no botão Ver contrato."]) assert.equal(promete(f), false, f);
});
