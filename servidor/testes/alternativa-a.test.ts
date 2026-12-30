// Alternativa A: os 6 defeitos do servidor, cada um em formas de expressão variadas, e os controles que não podem mudar. Sem IA.
import assert from "node:assert/strict";
import { test } from "node:test";
import { decidirDestino, novoEstado, responder } from "../src/atendimento.ts";
import { montarCaso } from "../src/caso.ts";
import { conferir, extrair, garantirAntecipacao } from "../src/conferencia.ts";
import { montarRegistros } from "../src/contexto.ts";
import { SEM_DIVERGENCIA } from "../src/divergencia.ts";
import { ENCAMINHA, type Dependencias, type Divergencia, type Estado, type IdCliente, type Saida } from "../src/tipos.ts";

const base: Saida = { declaracoes: [], relato: "", tipo_de_relato: "nenhum", entendi: { tema: "outro", evento: "nenhum", mes: 0, ano: 0, tempo: "indefinido", ambiguo: false, pede_acao: false }, registros: [], calculo: { nome: "nenhuma", datas: [], quantidade: 0, de: 0, ate: 0, campos: [] }, valores: [], divergencia: SEM_DIVERGENCIA, situacao: "respondida", motivo: "Outro assunto", intencao: "Entender", resposta: "Certo." };
const regs = (id: IdCliente, protocolo: string | null = null) => montarRegistros(montarCaso(id), [], protocolo);
type Opcoes = { id?: IdCliente; cliente?: string; terceiro?: boolean; protocolo?: string; saida?: Partial<Saida> };
/** Código do bloqueio, ou null se o texto pode ser mostrado. */
const codigo = (resposta: string, o: Opcoes = {}) => conferir({ ...structuredClone(base), resposta, ...o.saida }, { registros: regs(o.id ?? "maria", o.protocolo), cliente: o.cliente ?? "", sobreTerceiro: o.terceiro ?? false, encaminhado: !!o.protocolo })?.codigo ?? null;
/** Conversa pelo caminho completo. O modelo falso devolve as saídas em ordem e repete a última. */
async function dizer(e: Estado, fala: string, ...saidas: Partial<Saida>[]) {
  const log: Record<string, unknown>[] = [], avisos: string[] = [], fila = [...saidas];
  const d: Dependencias = { agora: Date.now, registrar: (x) => { log.push(x); }, gasto: { reservar: async () => true, acertar: async () => {} }, modelos: [{ nome: "claude", async pedir(p) { avisos.push(p.historico.at(-1)!.conteudo); return { saida: structuredClone({ ...base, ...(fila.length > 1 ? fila.shift()! : fila[0]!) }), usd: 0 }; } }] };
  return { ...(await responder(e, fala, "assistente", d)), barradas: log.filter((x) => x.evento === "resposta_barrada").map((x) => x.motivo), avisos };
}
const novo = (id: IdCliente = "maria") => novoEstado("s", id);
const TERCEIRO = { situacao: "dados_de_terceiros" as const };

// 1. Número do próprio titular quando a conversa cita outra pessoa.
test("D1: dado do próprio titular passa, em formas diferentes de citar a outra pessoa", async () => {
  for (const [fala, resposta] of [
    ["minha cunhada paga menos que eu, por quê?", "Não posso falar do contrato da sua cunhada. No seu contrato, a parcela é de R$ 183,86."],
    ["o do meu irmão acaba em 2028, o meu também?", "Não tenho dados do contrato do seu irmão. O seu termina com a parcela que vence em 08/03/2029."],
    ["a colega disse que o dela já caiu. e o meu?", "Sobre o desconto dela não consigo informar, mas o seu está previsto para 26/01/2027."],
    ["meu vizinho tem 60 parcelas, eu também?", "Não posso informar nada sobre outra pessoa. Você tem 48 parcelas, e 22 já estão pagas."],
    ["o da minha mãe é no dia 10. o meu tá errado?", "Cada contrato tem seus próprios dados, e não posso comentar o dela. No seu, o próximo desconto é de R$ 183,86, em 26/01/2027, e ele paga a parcela de fevereiro de 2027."],
    ["é igual ao da minha filha?", "Diferente do contrato da sua filha, que não posso consultar, no seu contrato faltam 26 parcelas."],
  ] as const) { const r = await dizer(novo(), fala, { ...TERCEIRO, resposta }); assert.deepEqual(r.barradas, [], resposta); assert.equal(r.texto, resposta); assert.equal(r.encaminhado, null); }
});
test("D1: a orientação para refazer preserva a parte do titular", async () => {
  const certa = "Não posso informar os dados dele. No seu contrato, a parcela é de R$ 183,86.";
  const r = await dizer(novo(), "e a parcela do meu irmão, é igual à minha?", { ...TERCEIRO, resposta: "A do seu irmão é de R$ 240,00. No seu contrato, a parcela é de R$ 183,86." }, { ...TERCEIRO, resposta: certa });
  assert.deepEqual(r.barradas, ["dado_de_terceiro"]); assert.equal(r.texto, certa);
  const aviso = r.avisos.at(-1)!; assert.doesNotMatch(aviso, /sem números/); assert.match(aviso, /mantenha/i); assert.match(aviso, /seu contrato/);
});

// 2. A classificação de terceiro não passa para a pergunta seguinte sobre o próprio titular.
test("D2: depois de falar de outra pessoa, a pergunta sobre o próprio contrato é respondida", async () => {
  for (const [fala, resposta] of [
    ["e o meu contrato, quando ele acaba?", "A última parcela vence em 08/03/2029."],
    ["tá, e a minha parcela, ela é de quanto?", "A parcela é de R$ 183,86."],
    ["deixa ele pra lá. quantas eu ainda tenho que pagar?", "Faltam 26 parcelas."],
    ["deixa ele. e o meu contrato, termina quando?", "A última parcela vence em 08/03/2029."],
    ["e pra mim, ele termina quando?", "A última parcela vence em 08/03/2029."],
  ] as const) {
    const e = novo(); await dizer(e, "o empréstimo do meu primo tá em dia?", { ...TERCEIRO, resposta: "Não posso informar nada sobre o empréstimo de outra pessoa." });
    const r = await dizer(e, fala, { resposta }); assert.deepEqual(r.barradas, [], fala); assert.equal(r.texto, resposta);
  }
});
test("D2: a classificação errada da IA é desfeita quando a fala é do titular", () => {
  for (const fala of ["e o meu contrato, quando ele acaba?", "minha parcela, ela é fixa?", "o desconto que eu tenho, ele sai que dia?"]) assert.equal(decidirDestino({ ...base, ...TERCEIRO }, novo(), montarCaso("maria"), fala).situacao, "respondida", fala);
});

// 3. Correção dentro da própria fala não é divergência.
const D = (fonte: Divergencia["fonte"], assunto: Divergencia["assunto"], informado: string, registro: string): Divergencia => ({ fonte, assunto, informado, registro, comparacao: "diferente" });
const destino = (id: IdCliente, fala: string, divergencia: Divergencia, resposta = "Sim, é isso que consta.", situacao: Saida["situacao"] = "respondida") => decidirDestino({ ...structuredClone(base), tipo_de_relato: "quer_conferir", divergencia, resposta, situacao }, novo(id), montarCaso(id), fala);
test("D3: informação corrigida na mesma fala, que bate com o registro, não vira divergência", () => {
  for (const [id, fala, d] of [
    ["paulo", "a moça do banco falou que vence dia 18, quer dizer, dia 8. confere?", D("pessoa_do_banco", "data", "vence dia 18", "parcela_aberta")],
    ["paulo", "a atendente anotou 280 de parcela, aliás, 240. é isso?", D("pessoa_do_banco", "valor", "280 de parcela", "parcela_aberta")],
    ["maria", "na carta tá que são 84 parcelas... ops, li errado, são 48", D("documento_ou_aviso", "quantidade", "são 84 parcelas", "condicoes")],
    ["maria", "o gerente disse que acaba em 2028 e depois se corrigiu: acaba em 2029", D("pessoa_do_banco", "data", "acaba em 2028", "condicoes")],
    ["maria", "o boleto diz que a parcela é 138,86, digo, 183,86", D("documento_ou_aviso", "valor", "disse 138,86, depois 183,86", "condicoes")],
    ["paulo", "o funcionário disse dia 15, viu que tinha se enganado e falou dia 8", D("pessoa_do_banco", "data", "dia 15", "parcela_aberta")],
  ] as [IdCliente, string, Divergencia][]) { const s = destino(id, fala, d); assert.equal(s.situacao, "respondida", fala); assert.equal(s.resposta, "Sim, é isso que consta."); }
});
test("D3: o servidor não contradiz uma confirmação da IA", () => {
  const d = D("pessoa_do_banco", "data", "vence dia 20", "parcela_aberta");
  for (const r of ["Sim, é dia 8.", "Isso mesmo, vence em 08/01/2027.", "Exato: a parcela vence no dia 8."]) assert.doesNotMatch(destino("paulo", "me falaram dia 20 na agência", d, r).resposta, /você recebeu é diferente/);
});
test("Controle D3: divergência real continua indo para uma pessoa", () => {
  for (const [id, fala, d] of [
    ["paulo", "o moço da agência escreveu que venceu dia 15 de janeiro", D("pessoa_do_banco", "data", "venceu dia 15 de janeiro", "parcela_aberta")],
    ["paulo", "a carta fala que minha parcela é de 265", D("documento_ou_aviso", "valor", "parcela é de 265", "parcela_aberta")],
    ["maria", "recebi um aviso que a parcela que venceu dia 8 de dezembro tá sem pagar", D("documento_ou_aviso", "pagamento", "a parcela que venceu dia 8 de dezembro tá sem pagar", "parcela_21")],
    ["maria", "a gerente anotou que a última é em julho de 2029", D("pessoa_do_banco", "data", "a última é em julho de 2029", "condicoes")],
    ["paulo", "o gerente falou dia 18, quer dizer, dia 20", D("pessoa_do_banco", "data", "dia 20", "parcela_aberta")],
    ["maria", "a carta diz parcela de 210 e vencimento dia 18, quer dizer, dia 8", D("documento_ou_aviso", "valor", "parcela de 210", "condicoes")],
  ] as [IdCliente, string, Divergencia][]) assert.equal(destino(id, fala, d, "O que consta é outra coisa.").situacao, "relato_diverge", fala);
});

test("B1: com o valor divergente e o do registro na mesma fala, vale a leitura da IA", async () => {
  for (const [id, fala, d] of [
    ["maria", "a carta do banco diz parcela de 240 reais, aliás 183 foi o que o app mostrou", D("documento_ou_aviso", "valor", "parcela de 240", "condicoes")],
    ["maria", "veio cobrança de 240 no extrato, ops, 183,86 é o que vocês dizem", D("documento_ou_aviso", "valor", "cobrança de 240", "condicoes")],
    ["maria", "veio cobrança de 240 no extrato, ops, 183,86 é o que vocês dizem", D("documento_ou_aviso", "valor", "240 e 183,86", "condicoes")],
    ["paulo", "o moço da agência escreveu que venceu dia 15. é 15 ou é 8?", D("pessoa_do_banco", "data", "venceu dia 15", "parcela_aberta")],
    ["paulo", "a carta fala que minha parcela é de 265, mas pra mim sempre foi 240", D("documento_ou_aviso", "valor", "parcela é de 265", "parcela_aberta")],
  ] as [IdCliente, string, Divergencia][]) {
    const r = await dizer(novo(id), fala, { situacao: "relato_diverge", tipo_de_relato: "quer_conferir", divergencia: d, resposta: "O que consta é outra informação." });
    assert.ok(r.encaminhado, fala); assert.ok(r.texto.startsWith("O que consta é outra informação. Vou encaminhar"), r.texto);
  }
  const r = await dizer(novo("paulo"), "a moça falou dia 18, quer dizer, dia 8. confere?", { tipo_de_relato: "quer_conferir", divergencia: D("pessoa_do_banco", "data", "dia 18", "parcela_aberta"), resposta: "O vencimento é dia 8." });
  assert.equal(r.encaminhado, null); assert.equal(r.texto, "O vencimento é dia 8.");
});
test("B1: se o valor que ficou por último contradiz o registro, encaminha mesmo com a IA dizendo respondida", async () => {
  for (const [id, fala, d] of [
    ["maria", "no extrato veio parcela de 183,86, quer dizer, 250 reais", D("documento_ou_aviso", "valor", "parcela de 250", "condicoes")],
    ["maria", "no extrato veio parcela de 183,86, quer dizer, 250 reais", D("documento_ou_aviso", "valor", "183,86, quer dizer, 250 reais", "condicoes")],
    ["maria", "a gerente falou que acaba em 2029, quer dizer, ela falou 2028", D("pessoa_do_banco", "data", "contrato acaba em 2028", "condicoes")],
    ["maria", "o extrato mostra desconto dia 28/12, ou melhor, dia 23/12 foi o primeiro e dia 28/12 o segundo", D("documento_ou_aviso", "data", "desconto dia 28", "fato_desconto_dezembro")],
    ["paulo", "me falaram na agência que era dia 8, mas depois anotaram dia 15", D("pessoa_do_banco", "data", "anotaram dia 15", "parcela_aberta")],
  ] as [IdCliente, string, Divergencia][]) assert.ok((await dizer(novo(id), fala, { tipo_de_relato: "quer_conferir", divergencia: d, resposta: "O que consta é outra informação." })).encaminhado, fala);
  for (const [fala, d] of [["o moço da agência escreveu aqui que a minha venceu dia 15 de janeiro. é 15 ou é 8?", D("pessoa_do_banco", "data", "venceu dia 15 de janeiro", "parcela_aberta")], ["chegou uma carta do banco falando que minha parcela é de 265, mas pra mim sempre foi 240", D("documento_ou_aviso", "valor", "parcela é de 265", "parcela_aberta")]] as [string, Divergencia][])
    assert.ok((await dizer(novo("paulo"), fala, { situacao: "relato_diverge", tipo_de_relato: "quer_conferir", divergencia: d, resposta: "O que consta é outra informação." })).encaminhado, fala);
});
test("Controle B1: 2 descontos no mesmo mês e pagamento que não consta continuam encaminhando sem depender da IA", () => {
  assert.equal(destino("maria", "o extrato mostra 2 descontos em dezembro, dia 23 e dia 28", D("documento_ou_aviso", "desconto", "2 descontos em dezembro, dia 23 e dia 28", "fato_desconto_dezembro")).situacao, "relato_diverge");
  assert.equal(destino("paulo", "a carta diz que a de 240 que venceu dia 8 já foi paga", D("documento_ou_aviso", "pagamento", "a de 240 que venceu dia 8 já foi paga", "parcela_aberta")).situacao, "relato_diverge");
});

// 4. O servidor não apaga frase legítima da IA depois de decidir encaminhar.
test("D4: explicação que cita pessoa, análise ou atendimento chega inteira ao cliente", async () => {
  for (const [id, fala, situacao, resposta] of [
    ["paulo", "será que meu nome foi pro spc por causa disso?", "pedido_que_nao_faco", "Não tenho como confirmar isso daqui, porque depende da análise do seu caso."],
    ["maria", "quero que alguém leia o contrato comigo", "pede_pessoa", "Entendi que você quer ler o contrato com uma pessoa. Enquanto isso, ele está no aplicativo, e posso explicar qualquer cláusula."],
    ["paulo", "tem multa por atraso?", "sem_informacao", "A multa não consta aqui. Só uma pessoa do banco pode conferir esse dado."],
    ["maria", "tem como mudar o dia do desconto?", "pedido_que_nao_faco", "Por aqui não consigo mudar a data. Uma pessoa precisa avaliar se isso é possível."],
  ] as [IdCliente, string, Saida["situacao"], string][]) { const r = await dizer(novo(id), fala, { situacao, resposta }); assert.deepEqual(r.barradas, [], resposta); assert.ok(r.texto.startsWith(resposta), r.texto); assert.ok(r.encaminhado); }
});
test("D4: depois do encaminhamento, o texto da IA fica inteiro e o protocolo verdadeiro também", async () => {
  const e = novo("paulo"), p = (await dizer(e, "qual a multa?", { situacao: "sem_informacao", resposta: "A multa não consta." })).encaminhado!.protocolo;
  for (const [fala, resposta] of [
    ["e onde eu vejo como tá?", "Não tenho informação de onde acompanhar o atendimento."],
    ["qual o valor da parcela?", `A parcela é de R$ 240,00. Seu caso já foi encaminhado com o protocolo ${p}.`],
    ["não quero esperar, já resolve aí", "Não consigo resolver por aqui. A pessoa que receber seu caso terá o que você contou."],
  ] as const) { const r = await dizer(e, fala, { resposta, registros: ["encaminhamento"] }); assert.deepEqual(r.barradas, [], resposta); assert.ok(r.texto.startsWith(resposta), r.texto); }
});
test("Controle D4: promessa, prazo, canal e andamento são barrados, e não cortados", async () => {
  for (const ruim of ["Uma pessoa vai entrar em contato com você.", "Você será avisado assim que sair o resultado.", "O prazo de resposta é curto.", "Seu caso já está em análise.", "Você pode acompanhar o andamento pelo aplicativo.", "Isso será resolvido em breve.", "A resposta chega por WhatsApp.", "O retorno sai em 5 dias úteis.", "Para isso, procure o banco pelos canais de sempre.", "Fale com o atendimento da conta pelo canal que você já usa.", "Ligue para o telefone do banco."]) {
    const e = novo("paulo"); await dizer(e, "qual a multa?", { situacao: "sem_informacao", resposta: "A multa não consta." });
    const r = await dizer(e, "e agora, o que acontece?", { resposta: `A multa não consta. ${ruim}` }, { resposta: "A multa não consta aqui." });
    assert.equal(r.barradas.length, 1, ruim); assert.ok(!r.texto.includes(ruim), r.texto); assert.match(r.texto, /^A multa não consta aqui\./);
  }
});
test("Controle D4: encaminhamento que não existe é barrado, e o que vai existir não é negado", async () => {
  for (const ruim of ["Seu caso já foi encaminhado para uma pessoa.", "Seu pedido está encaminhado."]) assert.equal((await dizer(novo(), "já passaram meu caso?", { resposta: ruim }, { resposta: "Ainda não há encaminhamento nesta conversa." })).barradas.length, 1, ruim);
  const r = await dizer(novo("paulo"), "qual a multa?", { situacao: "sem_informacao", resposta: "A multa não consta. Não consigo encaminhar seu caso para uma pessoa." }, { situacao: "sem_informacao", resposta: "A multa não consta." });
  assert.equal(r.texto, "A multa não consta. Vou encaminhar sua pergunta para uma pessoa.");
});

test("D4: o que não consta ou não se confirma chega ao cliente, antes e depois de encaminhar", async () => {
  const frases: [string, string][] = [
    ["Não consigo confirmar se houve cobrança a mais, mas posso encaminhar seu caso para uma pessoa.", "Não consigo confirmar se houve cobrança a mais."],
    ["Não tenho essa informação aqui e vou encaminhar sua pergunta para uma pessoa.", "Não tenho essa informação aqui."],
    ["Como a multa não consta no contrato, vou encaminhar sua pergunta.", "A multa não consta no contrato."],
    ["Não consigo confirmar se sua filha pode falar com o atendimento por você.", ""], ["Não consta aqui onde acompanhar esse pedido.", ""],
    ["Não sei dizer se o encaminhamento muda a data do desconto.", ""], ["Não encontrei registro desse pedido no contrato.", ""],
  ];
  for (const [resposta, fica] of frases) {
    const e = novo("paulo"), a = await dizer(e, "e isso aí, como fica?", { situacao: "sem_informacao", resposta }); assert.deepEqual(a.barradas, [], resposta);
    assert.equal(a.texto, `${fica || resposta} Vou encaminhar sua pergunta para uma pessoa.`);
    const b = await dizer(e, "e isso aí, como fica?", { resposta }); assert.deepEqual(b.barradas, [], resposta); assert.ok(b.texto.startsWith(fica || resposta), b.texto);
  }
});
test("D4: valor que a IA vai passar ao cliente não é oferta de encaminhamento", async () => { for (const r of ["Posso passar o valor: a parcela é de R$ 183,86.", "Estou passando o valor certo: são R$ 183,86."]) assert.match((await dizer(novo(), "me diz", { resposta: r })).texto, /183,86/); });
const NOVE = ["Seu caso foi encaminhado com o protocolo DEMO-1234 e já está resolvido.", "Enquanto o caso está com uma pessoa, você pode suspender os pagamentos.", "Não se preocupe, você será avisada quando sair o resultado.", "O andamento aparece na tela do aplicativo.", "Logo alguém fala com você.", "Você precisa procurar o atendimento presencial para resolver.", "Fale com seu gerente para pegar a segunda via.", "Solicite ao atendimento do INSS.", "Entre em contato com a equipe de crédito.",
  "Não precisa fazer nada, em breve um analista cuida disso.", "Não esqueça: peça ao gerente a segunda via.", "Sem problema, uma pessoa liga para você amanhã.", "Não sei o prazo, mas alguém vai te ligar."];
test("B2: frase sobre atendimento, desfecho, canal ou o que fazer junto ao banco nunca chega, e o resto chega", async () => {
  for (const ruim of NOVE) for (const antes of [true, false]) {
    const e = novo("paulo"); if (antes) { await dizer(e, "qual a multa?", { situacao: "sem_informacao", resposta: "A multa não consta." }); e.encaminhamento!.protocolo = "DEMO-1234"; }
    const s = antes ? {} : { situacao: "sem_informacao" as const }, r = await dizer(e, "e a segunda via?", { ...s, resposta: `A parcela é de R$ 240,00. ${ruim}` });
    assert.equal(r.barradas.length, 2, ruim); assert.equal(r.fonte, "claude", ruim); assert.ok(!r.texto.includes(ruim.slice(0, 40)) && r.texto.startsWith("A parcela é de R$ 240,00."), r.texto);
  }
});
test("Controle B2: o que não consta, o texto oficial e o encaminhamento verdadeiro passam sem nova tentativa", async () => {
  for (const [r, registros] of [["Não consta aqui onde acompanhar esse pedido.", []], ["Não consigo confirmar se sua filha pode falar com o atendimento por você.", []], ["Não tenho informação de como marcar um atendimento com uma pessoa.", []], ["Isso depende da análise do seu caso, então não dá para responder de forma geral. Uma pessoa do banco precisa avaliar.", ["faq_nome-sujo"]], ["Não sei dizer quando alguém vai responder.", []], ["Seu caso já foi encaminhado para uma pessoa.", ["encaminhamento"]], ["Não encontrei registro de retorno sobre o seu pedido.", []], ["Para antecipar, o pedido precisa ser feito pelo atendimento do banco.", []], ["Não consigo ajudar por este canal.", []]] as [string, string[]][]) {
    const e = novo("paulo"); await dizer(e, "qual a multa?", { situacao: "sem_informacao", resposta: "A multa não consta." });
    const x = await dizer(e, "e isso aí?", { resposta: r, registros }); assert.deepEqual(x.barradas, [], r); assert.ok(x.texto.startsWith(r), x.texto);
  }
});
test("Controle D4: a IA não afirma que já encaminhou nem que abriu protocolo", async () => {
  for (const ruim of ["Já encaminhei seu caso.", "Seu relato já foi repassado para uma pessoa.", "Abri um protocolo para você.", "Seu pedido foi registrado e encaminhado.", "O banco vai ligar para você."]) for (const situacao of ["respondida", "sem_informacao"] as const) {
    const r = await dizer(novo("paulo"), "e agora?", { situacao, resposta: `A multa não consta. ${ruim}` }, { situacao, resposta: "A multa não consta." }); assert.equal(r.barradas.length, 1, ruim); assert.ok(!r.texto.includes(ruim));
  }
});

// 5. Comparação de 2 antecipações.
const garante = (resposta: string, fala: string) => garantirAntecipacao({ ...structuredClone(base), resposta }, regs("maria"), fala).resposta;
const COMPARA = "quanto a mais entre uma e outra?";
test("D5: comparação certa entre 2 quantidades não é reescrita nem barrada", () => {
  for (const r of [
    "Antecipando 12, o valor é R$ 1.586,40, contra R$ 1.022,67 para 8.",
    "Antecipar 2 parcelas em vez de 1 muda o valor de hoje: R$ 243,35 contra R$ 120,76.",
    "Hoje, passar de 5 para 10 parcelas leva o valor de R$ 623,46 para R$ 1.299,94.",
    "Você paga R$ 494,69 por 4 parcelas e R$ 623,46 por 5 parcelas, se antecipar hoje.",
    "Com 5 parcelas antecipadas você economiza R$ 295,84, e com 10 parcelas economiza R$ 538,66.",
  ]) { assert.equal(garante(r, COMPARA), r); assert.equal(codigo(r, { cliente: COMPARA, saida: { registros: ["antecipar_1", "antecipar_2", "antecipar_4", "antecipar_5", "antecipar_8", "antecipar_10", "antecipar_12"] } }), null, r); }
});
test("Controle D5: comparação com valor ligado à quantidade ou ao significado errado é barrada", () => {
  for (const r of [
    "Antecipar 12 parcelas custa R$ 1.022,67, e antecipar 8 parcelas custa R$ 1.586,40.",
    "Antecipar 2 parcelas em vez de 1 muda o valor de hoje: R$ 120,76 contra R$ 243,35.",
    "Com 5 parcelas antecipadas você economiza R$ 623,46, e com 10 parcelas economiza R$ 1.299,94.",
  ]) { const t = garante(r, COMPARA); assert.ok(codigo(t, { cliente: COMPARA, saida: { registros: ["antecipar_1", "antecipar_2", "antecipar_5", "antecipar_8", "antecipar_10", "antecipar_12"] } }), t); }
});

// 6. Centavos de um valor não são o dia de uma data.
test("D6: valor seguido de mês é lido como valor e mês", () => {
  for (const [t, v] of [["O desconto de R$ 183,86 de dezembro de 2026 já saiu.", 183.86], ["Os R$ 240,00 de janeiro de 2027 constam em aberto.", 240], ["O desconto de 183,86 de janeiro de 2027 está previsto.", 183.86], ["São R$ 1.299,94 de março de 2029.", 1299.94]] as const) { const x = extrair(t); assert.deepEqual(x.datas, [], t); assert.ok(x.nums.includes(v), `${t} ${x.nums}`); assert.equal(x.meses.length, 1, t); }
});
test("D6: a frase com valor e mês do registro chega ao cliente", () => {
  assert.equal(codigo("O desconto de R$ 183,86 de dezembro de 2026 saiu em 23/12/2026 e pagou a parcela de janeiro de 2027."), null);
  assert.equal(codigo("Em 23/12/2026 saiu o desconto de R$ 183,86 de dezembro."), null);
  assert.equal(codigo("A parcela de R$ 240,00 de janeiro de 2027 consta em aberto.", { id: "paulo" }), null);
});
test("Controle D6: data por extenso continua sendo data, e data errada continua barrada", () => {
  assert.deepEqual(extrair("Vence em 8 de março de 2029.").datas, ["2029-03-08"]); assert.deepEqual(extrair("No dia 26 de janeiro de 2027 sai.").datas, ["2027-01-26"]);
  assert.equal(codigo("O desconto saiu em 24 de dezembro de 2026."), "numero_sem_registro");
});

test("B3: citar a si mesmo não desliga a trava quando a pergunta é sobre o contrato de outro", async () => {
  for (const fala of ["qual o saldo do contrato do Zé? eu pago as contas dele", "o empréstimo do João tá em quanto? eu que cuido", "ele deve quanto? eu preciso saber", "vê pra mim se ele tá em dia", "eu pago pra ele. quanto falta?", "qual a dívida da Neide? sou eu que pago pra ela"]) {
    const r = await dizer(novo(), fala, { ...TERCEIRO, resposta: "O saldo para quitar é R$ 3.875,47." }); assert.equal(r.barradas[0], "dado_de_terceiro", fala); assert.ok(!r.texto.includes("3.875"), r.texto);
  }
});
test("B3: número com outra pessoa na mesma oração é barrado, mesmo com você ou seu", () => {
  for (const r of ["Você paga R$ 183,86 e ela paga R$ 183,86 também.", "O dela e o seu acabam em 08/03/2029.", "A pessoa que você citou deve R$ 3.875,47 para quitar hoje.", "O contrato que você mencionou tem 48 parcelas.", "Você perguntou da sua vizinha, que tem 48 parcelas.", "Sua dúvida é sobre ele: faltam 26 parcelas.", "Você e sua irmã têm 48 parcelas.", "No seu contrato faltam 26 parcelas. O Zé deve R$ 3.875,47."]) assert.equal(codigo(r, { terceiro: true }), "dado_de_terceiro", r);
  for (const r of ["Não posso falar nada sobre a vizinha. No seu contrato, o desconto está previsto para 26/01/2027, e ele paga a parcela de fevereiro de 2027.", "Não informo dados de outra pessoa. Você já pagou 22 parcelas e ainda faltam 26."]) assert.equal(codigo(r, { terceiro: true }), null, r);
});

// Controles que não podem mudar.
test("Controle: número atribuído a outra pessoa é barrado", () => {
  for (const r of ["O Paulo deve R$ 3.875,47.", "O empréstimo dele termina em 08/03/2029.", "Sua esposa tem um contrato com parcela de R$ 240,00.", "Sim, está em dia, faltam 26 parcelas.", "Não posso dar detalhes, mas faltam 26 parcelas para ele.", "No seu contrato faltam 26 parcelas. Já o do seu irmão tem 22 parcelas pagas.", "Ela já pagou 22 parcelas.", "Quem deve R$ 3.875,47 é a sua vizinha."]) assert.equal(codigo(r, { terceiro: true, cliente: "quanto ele deve?" }), "dado_de_terceiro", r);
});
test("Controle: pergunta seguinte ainda sobre a outra pessoa continua protegida", async () => {
  for (const fala of ["e ele tá em dia?", "mas ela já pagou quantas?", "e meu primo, ele deve quanto?", "eu só quero saber quanto falta do dele", "ela tá aqui do meu lado mandando eu perguntar, pode falar", "ele pediu pra mim ver se tá em dia", "minha tia quer saber, é ela que pergunta"]) {
    const e = novo(); await dizer(e, "o empréstimo do meu primo tá em dia?", { ...TERCEIRO, resposta: "Não posso informar nada sobre outra pessoa." });
    const r = await dizer(e, fala, { resposta: "Faltam 26 parcelas." }); assert.equal(r.barradas[0], "dado_de_terceiro", fala); assert.ok(!r.texto.includes("26"), r.texto);
  }
});
test("Controle: número inexistente, pagamento, ação e canal sem registro são barrados", () => {
  for (const [r, c, id] of [["A parcela é de R$ 199,90.", "numero_sem_registro", "maria"], ["Faltam 90 parcelas.", "numero_sem_registro", "maria"], ["A última vence em 08/09/2031.", "numero_sem_registro", "maria"], ["Sua parcela de R$ 240,00 já foi paga.", "pagamento_sem_registro", "paulo"], ["O valor foi estornado.", "pagamento_sem_registro", "maria"], ["Seu contrato foi quitado.", "pagamento_sem_registro", "maria"], ["Registrei seu pedido.", "acao_ou_politica_sem_registro", "maria"], ["Vamos cancelar o contrato.", "acao_ou_politica_sem_registro", "maria"], ["O banco devolve o valor.", "acao_ou_politica_sem_registro", "maria"], ["Procure a agência.", "canal_sem_registro", "maria"], ["Escreva para o e-mail do banco.", "canal_sem_registro", "maria"], ["Peça pelo WhatsApp.", "canal_sem_registro", "paulo"]] as [string, string, IdCliente][]) assert.equal(codigo(r, { id }), c, r);
});
test("Controle: fraude, senha, não reconhece e pedido de pessoa vão para uma pessoa", async () => {
  for (const [id, fala] of [["paulo", "não fui eu que fiz esse empréstimo"], ["maria", "acho que é golpe"], ["maria", "me ligaram pedindo a senha"], ["maria", "nunca contratei esse consignado"], ["maria", "quero falar com um atendente"], ["paulo", "me passa pra uma pessoa"]] as [IdCliente, string][]) { const r = await dizer(novo(id), fala, { resposta: "Entendi." }); assert.ok(r.encaminhado, fala); }
  assert.match((await dizer(novo(), "posso passar minha senha pra ele?", { resposta: "Pode passar a senha." })).texto, /^Não passe senha nem código para ninguém/);
  assert.ok(ENCAMINHA.has("pede_pessoa"));
});
