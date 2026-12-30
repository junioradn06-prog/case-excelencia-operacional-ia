// Leitura da mensagem do cliente por palavras: rede de proteção que funciona mesmo se a IA errar ou estiver fora do ar.
export const simplificar = (t: string) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();

const UNIDADES = ["zero", "uma?", "dois|duas", "tres", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze", "doze", "treze", "quatorze|catorze", "quinze", "dezesseis", "dezessete", "dezoito", "dezenove"];
const DEZENAS = ["vinte", "trinta", "quarenta", "cinquenta", "sessenta", "setenta", "oitenta", "noventa"];
/** Minúsculas, sem acento, com pontuação, e números por extenso em algarismos ("um/uma" fica: costuma ser artigo). */
export function normalizar(t: string): string {
  let s = t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ");
  DEZENAS.forEach((d, i) => {
    const base = 20 + 10 * i;
    UNIDADES.forEach((u, n) => { if (n >= 1 && n <= 9) s = s.replace(new RegExp(`\\b${d} e (?:${u})\\b`, "g"), String(base + n)); });
    s = s.replace(new RegExp(`\\b${d}\\b`, "g"), String(base));
  });
  UNIDADES.forEach((u, n) => { if (n >= 2) s = s.replace(new RegExp(`\\b(?:${u})\\b`, "g"), String(n)); });
  return s;
}
export const NEGA = /\b(nao|nem|nunca|sem|nenhum|nenhuma)\b/;
export const partir = (t: string) => t.split(/(?<=[.!?])\s+|\n+/).map((f) => f.trim()).filter(Boolean);
const DOC = "(?:comprovantes?|documentos?|extratos?|fotos?|prints?|papel|papeis|arquivos?|anexos?|imagem|imagens|recibos?|carta|copia)";
const OFERTA = /\b(?:vou|irei|posso|estou) (?:\w+ )?(?:encaminh|pass(?:ar|ando) (?:seu |o |voce )(?:caso|pedido|relato|problema|assunto|atendimento|para|pra)\b|transfer)|\bquer que eu (?:encaminh|pass|transfir)|\bse (?:voce )?(?:quiser|preferir)\b.{0,60}\b(?:encaminh|pessoa|atendente)/;
/** O encaminhamento é escrito pelo servidor. Se a IA também o ofereceu, só essa oração sai: o que ela explicou na mesma frase fica. */
export const semEncaminhar = (resposta: string) => partir(resposta).flatMap((f) => {
  if (!OFERTA.test(normalizar(f))) return [f];
  const partes = f.split(/,? (?=(?:(?:e|mas|porém|então|por isso|ent[ãa]o) )?(?:(?:eu )?(?:vou|irei|posso|estou)|se (?:você )?(?:quiser|preferir)|quer que eu)\b)/i), fica = partes.filter((p) => !OFERTA.test(normalizar(p)) && !/^(?:(?:e|mas|porem|entao|por isso) ?)?(?:se (?:voce )?(?:quiser|preferir)\b.*)?$/.test(normalizar(p)));
  const texto = fica.join(", ").replace(/^como /i, "").replace(/[,;:.]+$/, "");
  // "Se quiser", "para resolver isso": dependem da oração que saiu.
  return /\w+ \w+/.test(texto) && !/^(?:se|quando|para|por isso|assim|ent[ãa]o)\b/i.test(texto) ? [`${texto.charAt(0).toUpperCase()}${texto.slice(1)}.`] : [];
}).join(" ");

/** "Já estão com ele?", "chegou aí?": o cliente quer saber se o banco recebeu o documento. */
export function perguntaSeRecebeu(fala: string, citouDocumento: boolean): boolean {
  if (!citouDocumento) return false;
  const t = simplificar(fala);
  if (/\b(pagamento|desconto|dinheiro|parcela|valor)\b/.test(t) && !new RegExp(`\\b${DOC}\\b`).test(t)) return false;
  return new RegExp(`\\b(?:tao?|tam|esta|estao|ficou|ficaram|tem|teem)\\b (?:\\w+ ){0,2}com (?:ele|ela|eles|elas|isso|(?:o |a |os |as |meu |minha )?${DOC})\\b|\\b(?:receberam|recebeu|recebido|chegou|chegaram|pegaram)\\b`).test(t);
}
const OUTRA_PESSOA = "outr[ao]s? pesso\\w+|filh\\w+|marido|espos\\w+|mulher|irma\\w*|irmao|mae|pai|pais|vizinh\\w+|net[ao]s?|genro|nora|sogr\\w+|ti[ao]s?|amig\\w+|cunhad\\w+|prim[ao]s?|av[oó]|comadre|compadre|patroa|velho|velha|maria|paulo|dona \\w+";
/** Quem não é o titular, nomeado ou subentendido: "sua vizinha", "o dela", "outro cliente". */
export const TERCEIRO = `(?:${OUTRA_PESSOA}|colegas?|parentes?|familiar(?:es)?|conhecid[ao]s?|namorad\\w+|patrao|outr[ao]s? clientes?|(?:[oa]s?|aos?|d[oa]s?|n[oa]s?|pel[oa]s?|pr[oa]s?) del[ea]s?)`;
/** A fala menciona outra pessoa. */
export const citaTerceiro = (fala: string) => new RegExp(`\\b(?:ele|ela|eles|elas|dele|dela|deles|alguem|seu \\w+|${OUTRA_PESSOA})\\b`).test(simplificar(fala));
/** "Contrato do Zé", "dívida da Neide": de alguém com nome, e não do mês, do banco ou do próprio contrato. */
export const contratoDeOutro = (fala: string) => /\b(?:emprestimos?|contrato|consignado|parcelas?|prestac\w+|descontos?|divida|saldo|quitacao) d[aeo] (?!(?:meus?|minhas?|mes|ano|dia|banco|agi\w*|inss|beneficio|contrato|emprestimo|consignado|parcelas?|prestac\w+|descontos?|valor|juros|total|aposentadoria|pensao|extrato|carta|papel|aplicativo|app|que|qual|quanto|quem|novo|r|um|uma|hoje|ontem|amanha|agora|\w*(?:eiro|bro|ril|aio|nho|lho|sto|rco)|\d+)\b)[a-z]{2,}/.test(simplificar(fala));
const MEU = /\b(?:meus?|minhas?) (?:\w+ )?(?:emprestimos?|contrato|consignado|parcelas?|prestac\w+|descontos?|divida|beneficio|saldo|vencimento|taxa|juros|quitacao)\b|\b(?:[oa]s?|[dn][oa]s?|pr[oa]) (?:meus?|minhas?)(?=$| (?:e|ta|esta|vence|acaba|termina|tem|fica|sai|cai)\b)|\bque eu (?:ainda |ja )?(?:tenho|pago|paguei|devo|fiz|peguei)\b/;
/** A pergunta é sobre o contrato de quem fala: "ele", em "meu contrato, quando ele acaba?", retoma o contrato. Citar a si mesmo ("eu pago as contas dele") não basta. */
export function falaDoTitular(fala: string): boolean {
  const t = simplificar(fala), frases = partir(fala), pergunta = frases.findLast((f) => f.endsWith("?")), p = simplificar(pergunta ?? frases.at(-1) ?? ""), PESSOA = /\bd?el[ea]s?\b/;
  if (new RegExp(`\\b${TERCEIRO}\\b|\\bseu \\w+`).test(t) || contratoDeOutro(fala)) return false;
  const meu = MEU.exec(p), pessoa = PESSOA.exec(p);
  if (meu) return !(pessoa && pessoa.index < meu.index);
  return /^(?:e |mas )?(?:pra|para) mim,/.test(normalizar(pergunta ?? "")) || !!pergunta && /\b(?:eu|mim|comigo)\b/.test(p) && !pessoa && !/\b(?:pra|para|por) el[ea]\b/.test(t);
}
/** Pergunta se deve passar a senha ou um código, ou conta que pediram. */
export const falaDeSenha = (fala: string) => /\b(senha|codigo|token)\b/.test(simplificar(fala));

/** Não reconhece o empréstimo ou o desconto, ou suspeita de fraude: encaminha sempre. */
export const naoReconhece = (texto: string) => /\b(?:nao|nunca|num) (?:\w+ )?(?:fiz|contratei|pedi|assinei|autorizei|reconheco)\b.{0,25}\b(?:emprestimo|contrato|desconto|consignado|divida|portabilidade)|\b(?:emprestimo|contrato|desconto|consignado|divida)\b.{0,30}\b(?:nao|nunca|num) (?:\w+ )?(?:fiz|contratei|pedi|assinei|autorizei|reconheco|e meu)\b|\b(?:nao|num) f(?:ui|oi) eu (?:que |quem )?(?:fiz|fez|contratei|contratou|pedi|pediu|assinei|assinou)\b(?=.{0,30}\b(?:emprestimo|contrato|consignado|divida)\b|(?<=\b(?:emprestimo|contrato|consignado|divida)\b.{0,80}))|\b(?:golpe|fraude|fui enganad[oa]|falsificaram)\b/.test(simplificar(texto));

export const reais = (t: string) => [...normalizar(t).replace(/\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g, " ").matchAll(/\d[\d.]*(?:,\d{1,2})?/g)].map((m) => Number(m[0].replace(/\.(?=\d{3})|\.$/g, "").replace(",", ".")));
/** O cliente cita um documento ou aviso com um valor, da parcela ou do desconto, que não existe nos fatos. "ambos": disse outro e terminou em um que existe. Aceita arredondamento. */
export function documentoComOutroValor(fala: string, fatos: string): "nao" | "outro" | "ambos" {
  const t = normalizar(fala);
  if (!/\b(carta|aviso|avisaram|mensagem|sms|e-?mail|extrato|boleto|papel|documento|notificacao|comunicado|holerite|demonstrativo|contracheque)\b/.test(t) || !/\b(parcela|prestacao|descont\w*|cobr\w*|mensalidade)\b/.test(t)) return "nao";
  const temos = reais(fatos), ditos = reais(fala).filter((n) => n >= 50 && !(Number.isInteger(n) && n >= 1990 && n <= 2099));
  const consta = ditos.map((n) => temos.some((x) => Math.abs(x - n) < 1));
  return consta.every(Boolean) ? "nao" : consta.at(-1) ? "ambos" : "outro";
}
/** Quantas parcelas o cliente afirma ter pago ou faltar. Pergunta e hipótese não contam. */
export function quantidadeDita(fala: string): { pagas: number | null; faltam: number | null } {
  const t = partir(normalizar(fala)).filter((f) => !/\b(?:se eu|quando eu|quanto|quantas|depois que)\b/.test(f)).join(" "), un = "(?:parcelas?|prestac\\w+|meses|vezes)";
  const p = new RegExp(`\\b(?:paguei|pagamos|quitei|tenho pagas?|foram pagas)(?: \\w+){0,2} (\\d{1,3}) ${un}|\\b(\\d{1,3}) ${un} (?:ja )?(?:pagas|que (?:eu )?ja paguei)`).exec(t), f = new RegExp(`\\bfalt\\w+ (?:so |apenas |somente )?(\\d{1,3})(?: ${un}|[.,!]|$)`).exec(t);
  return { pagas: p ? Number(p[1] ?? p[2]) : null, faltam: f && !fala.trim().endsWith("?") ? Number(f[1]) : null };
}
/** Diz ter ou ter mandado prova de pagamento ou de desconto. */
export const temProva = (fala: string) => { const t = simplificar(fala); return /\b(?:comprovantes?|recibos?)\b/.test(t) || new RegExp(`\\b${DOC}\\b`).test(t) && /\b(?:pag\w+|pagu\w+|descont\w+)\b/.test(t); };
/** Dias e valores que o cliente citou, para saber se os registros confirmam o que ele viu. */
export function citados(fala: string): { dias: number[]; meses: number[]; valores: number[]; futuro: boolean } {
  const n = normalizar(fala), M = ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  return {
    dias: [...n.matchAll(/\b(?:dia |no )(\d{1,2})\b(?! ?(?:parcelas|reais|vezes))|\b(\d{1,2})\/\d{1,2}\b/g)].map((m) => Number(m[1] ?? m[2])), meses: M.flatMap((m, i) => new RegExp(`\\b${m}\\b`).test(n) ? [i + 1] : []),
    valores: reais(fala).filter((v) => v >= 50 && !(Number.isInteger(v) && v >= 1990 && v <= 2099)), futuro: /\b(?:vai|vao|vem|proxim\w+|previst\w+|de novo|dinovo|ainda|agora)\b/.test(n),
  };
}
/** Quantos descontos o texto conta como ocorridos, 0 se não diz. Serve à fala do cliente e ao relato escrito pela IA. Hipótese, futuro e pergunta não contam. */
export function descontosRelatados(texto: string): number {
  const COISA = "(?:descont\\w*|debitos?|cobrancas?)", TIROU = /\b(?:descont|debit|cobr|tir(?:a|o)|sa(?:iu|ir)|lev(?:a|o)|ve?i(?:o|e)|ca(?:iu|ir))\w*/;
  return Math.max(0, ...partir(normalizar(texto)).map((frase) => {
    if (/\b(?:se|caso|quando|pode\w*|sera|vai|vao|previst\w+|proxim\w+|medo|nao (?:foram|houve|teve|sai\w+|descont\w+|tir\w+|cobr\w+))\b/.test(frase) || frase.endsWith("?") && !/\b(?:por ?que|pq|cade|como assim)\b/.test(frase)) return 0;
    const ns = [...frase.matchAll(new RegExp(`(?<![\\d.,/$]|dia )\\b(\\d) ?(?:(?:\\w+ )?${COISA}|(parcelas?|prestac\\w+|x\\b|ve(?:z|i)\\w*|de (?:r\\$ ?)?\\d{3}))`, "g"))]
      .filter((m) => !m[2] || TIROU.test(frase) && !/\b(?:antecip|adiant|falt|rest|pag|quit|ligu|pergunt)\w*(?: \w+){0,2} $/.test(frase.slice(0, m.index))).map((m) => Number(m[1]));
    // "2 em novembro e 1 em dezembro" são 3.
    const porMes = [...frase.matchAll(/\b(\d|uma?) (?:descontos? )?em (?=[a-z]+(?:eiro|bro|ril|aio|nho|lho|sto|rco)\b)/g)].reduce((x, m) => x + (Number(m[1]) || 1), 0);
    return Math.max(0, porMes, ...ns, new RegExp(`\\b(?:outr[oa]|segund[oa]|mais uma?) (?:${COISA}|parcela)|\\b(?:repetid|dobrad|duplicad)\\w*|\\bem (?:dobro|duplicidade)\\b`).test(frase) && (TIROU.test(frase) || new RegExp(COISA).test(frase)) ? 2 : 0);
  }));
}
/** Pedido direto e inequívoco de uma pessoa: transfere sem passar pela IA. Os demais casos a IA interpreta. */
export function pedePessoa(texto: string): boolean {
  const t = simplificar(texto), quem = "(?:atendente|humano|pessoa|alguem|gerente|analista|operador|atendimento humano)";
  if (/\bnao (quero|preciso|precisa)( de)?( falar| conversar| passar)?( com| para| pra)?( um| uma| nenhum| nenhuma)? (atendente|humano|pessoa|gerente|analista)/.test(t)) return false;
  // "falar com alguém que mexeu na minha conta", "pessoa que vai falar por mim": não é pedido direto.
  const fim = "(?! que\\b| da minha\\b| do meu\\b)";
  return new RegExp(`\\b(?:falar|conversar|atendid[oa]) (?:logo |direto |agora )?(?:com|por) (?:um |uma |o |a |algum |alguma )?${quem}\\b${fim}`).test(t)
    || new RegExp(`\\b(?:passa|passe|passar|chama|chame|chamar|transfere|transfira|transferir)\\b(?: \\w+){0,3} ${quem}\\b${fim}`).test(t) && !/\bdados\b|\bcontrato\b/.test(t)
    || /\b(quero|preciso|prefiro)( de)?( um| uma)? (atendente|atendimento humano|humano)\b/.test(t) || new RegExp(`\\bquero uma pessoa\\b${fim}`).test(t)
    || new RegExp(`\\b(?:encaminh\\w+|mand[ae]\\w*|pass[ae]\\w*) (?:o |a )?(?:meu |minha |esse |isso )?(?:caso|problema|situacao|isso)?(?: \\w+){0,2} (?:para|pra|pro|a|ao) (?:um |uma |o |a )?${quem}\\b${fim}`).test(t) && !/\b(?:ja|foi|sera|vai|vao|vc|voce) (?:\w+ )?(?:encaminh|mand|pass)/.test(t)
    || new RegExp(`^${quem}(?: por favor| pfv?)?$`).test(t)
    || /\bnao quero (?:mais )?(?:falar |papo |conversar |conversa )?(?:com )?(?:um |uma |o |a )?(robo|maquina|bot|assistente virtual)\b/.test(t);
}
/** Nome negativado: ninguém confirma nem descarta por aqui. */
export const falaDeNegativacao = (fala: string) => /\b(?:serasa|spc|negativad\w*|negativar\w*|nome (?:\w+ )?(?:suj\w+|limpo|restrito)|suj\w+ (?:o )?(?:meu )?nome)\b/.test(simplificar(fala));
/** Pede que algo seja feito no contrato: verbo de pedido seguido de uma operação. "Quanto", "como" e "posso" são pergunta. */
export const pedeAcao = (fala: string) => /\b(?:quero|queria|pode|poderia|pfv|favor|faz|faca|manda|trata de) (?:(?:ja|logo|agora|me|por|favor) )?(?:quit\w+|cancel\w+|antecip\w+|adiant\w+|baix(?:a|ar|e)|lanc\w+|estorn\w+|devolv\w+|alter\w+|mudar?|transfer\w+)\b/.test(simplificar(fala)) && !/\b(?:quanto|como|se eu|saber|simul\w+)\b/.test(simplificar(fala));
/** Conta que alguém pediu a senha ou um código: suspeita de golpe, segue para uma pessoa. */
export const pediramSenha = (fala: string) => falaDeSenha(fala) && /\b(?:pedi(?:u|ram|ro|ndo)|querem|quer|exigi\w+|lig(?:ou|aram|aro)|mand(?:ou|aram|aro)|solicit\w+)\b/.test(simplificar(fala));

/** Sinal inequívoco de produto ou problema bancário. "Conta", "cartão" e "seguro" sozinhos não provam: "conta de luz", "cartão de vacina". */
export function falaDeBanco(fala: string): boolean {
  const t = simplificar(fala), DO = "d[aeo]s? (?!banco\\b|agi)";
  // "Conta" seguida de "de luz", "do celular", "da internet" é de outra coisa, qualquer que seja ela.
  const conta = `(?<!\\b(?:em|por|de) )contas?\\b(?! ${DO})`, cartao = `cart(?:ao|oes)\\b(?! ${DO})`, RISCO = "(?:bloque|desbloque|invad|hacke|clon|trav|rouba|furta|zera|encerra|cancela|suspen)\\w*";
  return [
    // Produto do banco sem complemento de outra coisa: "perdi meu cartão da conta", e não "cartão de vacina" ou "seguro do carro".
    /\b(?:cart(?:ao|oes)|seguros?|investimentos?|poupanca)\b(?! d[aeo]s? (?!banco\b|agi|voces\b|credito\b|debito\b|contas?\b(?! d[aeo]s? )|beneficio\b|inss\b|emprestimo\b|consignado\b|contrato\b))|\bcontas? (?:de voces|com voces|ai)\b/,
    /\bpix\b|\b(?:fraud\w*|golp\w*)\b|\bcdb\b/,
    /\bcontas? (?:corrente|digital|salario|poupanca|bancaria|conjunta|(?:d[eo]|no|neste|nesse) (?:banco|agi\w*))\b/, /\bcart(?:ao|oes) (?:de (?:credito|debito)|d[eo] (?:banco|agi\w*|beneficio)|consignado)\b/,
    new RegExp(`\\b${conta}(?: \\w+){0,4} ${RISCO}|\\b${RISCO}(?: \\w+){0,2} ${conta}|\\b(?:entr|mex|acess)\\w*(?: \\w+){0,2} ${conta}`),
    new RegExp(`\\b(?:saldo|extrato|dinheiro|transferencia|saque|deposito|limite|senha|ca(?:iu|ir)|debit\\w*|sumi\\w*|abrir|encerrar)(?: \\w+){0,4} ${conta}`),
    new RegExp(`\\b(?:meus?|outro|novo|segunda via do|limite do|fatura do|senha do|anuidade do) ${cartao}|\\b${cartao}(?: \\w+){0,3} ${RISCO}|\\b${RISCO}(?: \\w+){0,2} ${cartao}`),
    /\bseguros? (?:prestamista|d[eo] (?:banco|agi\w*|emprestimo|consignado|contrato))\b|\bseguros?\b(?! d[aeo]s? )(?: \w+){0,4} (?:descont|cobr)\w*|\b(?:descont|cobr|cancel)\w*(?: \w+){0,3} seguro\b(?! d[aeo]s? )/,
    /\b(?:minha|na|da) poupanca\b|\binvest\w*(?: \w+){0,2} (?:n|d|com )[eo]s?s?t?e? ?(?:banco|agi\w*)\b|\bmeus? investimentos?\b/, /\bvoces (?:tem|fazem|oferecem|vendem|trabalham com)(?: \w+){0,2} (?:cart(?:ao|oes)|seguros?|investimentos?|poupanca|conta)\b(?! d[aeo]s? )/,
  ].some((r) => r.test(t));
}
/** O pedido de ação é sobre o empréstimo, e não sobre o contrato ou a parcela de outra coisa. */
export const citaEmprestimo = (fala: string) => /\b(?:emprestimos?|consignado|(?:contrato|parcelas?|prestac\w+|desconto|beneficio)(?! d[aeo]s? (?!emprestimo|banco|agi|inss|consignado|[a-z]+(?:eiro|bro|ril)\b)))\b/.test(simplificar(fala));

// O que se diz do serviço de atendimento é escrito pelo servidor, a partir do evento registrado. A IA fala do contrato.
const CASO = "(?:caso|relato|pedido|pergunta|solicitac\\w+|reclamac\\w+|contestac\\w+|correcao|encaminhamento)", CONTRATUAL = /\b(?:clausula|canais|contrato preve)\b/;
const GENTE = "(?:alguem|(?:uma |a |essa )?pessoa|ela|(?:o |a |um |uma )?atendentes?|(?:a |nossa )?equipe|(?:o |um )?analista|(?:o )?banco|eles)", CONTATO = "(?:lig(?:ar|uem|ue|arao)|retorn\\w+|respond\\w+|avis\\w+|notific\\w+|procur\\w+|contat\\w+|entr\\w+ em contato|dar (?:um |uma )?(?:retorno|resposta))";
/** Promessa de acompanhamento, retorno, aviso, prazo ou resolução. Nenhum destes eventos existe no servidor. */
const PROMESSA = [
  /\bacompanh\w+\b(?! (?:\w+ ){0,3}(?:parcelas?|descontos?|contrato|emprestimo|vencimentos?)\b).{0,40}\b(?:tela|numero|protocolo|caso|pedido|andamento|solicitacao|encaminhamento|aplicativo|por (?:ele|ela|aqui))\b|\b(?:protocolo|numero|caso|pedido|andamento)\b.{0,60}\bacompanh\w+|\bacompanh\w+-l[oa]\b/,
  /\bretorno\b(?! d[eo] (?:emprestimo|investimento))|\bentr(?:ar|arao|ara|em|e) em contato com (?:voce|o senhor|a senhora)\b/,
  new RegExp(`\\b(?:voce|o senhor|a senhora) (?:sera|vai ser|vai receber|recebera) (?:\\w+ ){0,3}(?:avis|notific|contat|inform|respost|resultado|mensagem|ligacao|chamad)\\w*|\\b${GENTE} (?:ja |logo )?(?:vai|vao|ira|irao) (?:\\w+ ){0,2}(?:${CONTATO}|analis\\w+|confer\\w+|verific\\w+|resolv\\w+|levant\\w+|apur\\w+|cuidar|olhar|ver)\\b`),
  new RegExp(`\\b(?:vao|vai|ira|irao|vamos|iremos) (?:te |lhe |me |se )?${CONTATO}\\b`),
  /\b(?:assim que|logo que|quando)\b.{0,90}\b(?:aparec(?:e|em|era|erao)|voce (?:ve|vera)|vera|constara|mostrara|vai (?:aparecer|constar|ver|mostrar)|podera (?:ver|consultar)|sera (?:mostrad|atualizad|informad|exibid)\w*|avis\w+)\b/,
  /\b(?:conferencia|analise|verificacao|apuracao|correcao)\b (?:\w+ ){0,2}(?:sera|vai ser) (?:feit|realizad|conclu)\w*/,
  /\b(?:aparecera|aparecerao|constara|voce (?:vera|vai ver)|vai aparecer)\b.{0,50}\b(?:aplicativo|tela|aqui|conversa)\b/,
  /\b(?:prazo|previsao|tempo) (?:de|para|da|pra) (?:a |o |uma )?(?:retorno|resposta|contato|atendimento|analise|solucao|conclusao|resolucao)\b/,
  new RegExp(`\\b${CASO}\\b.{0,40}\\b(?:sera|serao|esta sendo|vai ser|foi|ja) (?:\\w+ )?(?:resolv|solucion|analis|avali|conferid|corrigid|respondid|tratad|priorizad)\\w*`),
];
/** Dizer que o encaminhamento já existe, ou que não é possível. Só o servidor encaminha, e só ele sabe se encaminhou. */
const JA_ENCAMINHOU = new RegExp(`\\bencaminhad[ao]s?\\b|\\b${CASO}\\b.{0,30}\\b(?:enviad|repassad|registrad|protocolad|transferid)[ao]|\\babri(?:mos)? (?:um |uma |o |seu )?(?:protocolo|chamado|${CASO})\\b|\\b(?:seu|o|numero de) protocolo (?:e|foi)\\b`);
const NEGA_ENCAMINHAR = /\b(?:nao|nem) (?:\w+ ){0,3}(?:encaminh(?:ar|o)|transfer(?:ir|e)|transfiro|passar (?:seu|o) (?:caso|pedido|relato))\b/;
export const dizQueEncaminhou = (oracao: string) => { const n = normalizar(oracao); return JA_ENCAMINHOU.test(n) && !NEGA.test(n) && !CONTRATUAL.test(n) && !/\b(?:se|quando|caso) (?:for|voce|o|a)\b/.test(n); };
export const negaEncaminhar = (oracao: string) => NEGA_ENCAMINHAR.test(normalizar(oracao));
const algum = (rs: RegExp[], n: string) => rs.some((r) => r.test(n)), DO_CLIENTE = /\bvoce (?:\w+ ){0,2}(?:disse|contou|informou|falou|relat\w+|perguntou|recebeu)\b|\b(?:disse|disseram|falou|falaram|prometeu|prometeram) que\b/;
export const promete = (oracao: string) => { const n = normalizar(oracao); return !NEGA.test(n) && !DO_CLIENTE.test(n) && !CONTRATUAL.test(n) && algum(PROMESSA, n); };
/** Orações independentes: depois de ";", de ", e/mas/então" ou onde começa a falar do caso. */
export const oracoes = (frase: string) => frase.split(/(?<=;) |(?<=,) (?=(?:e|mas|por[ée]m|ent[ãa]o|por isso|pois|sendo que) )|(?<=,) (?=(?:o |seu |esse |o seu |sua )(?:caso|relato|pedido|protocolo|pergunta|que você relatou) )| (?=e (?:o |seu |o seu |sua |você pode )(?:caso|relato|pedido|protocolo|pergunta|acompanh))/i);
/** O que a IA diz do atendimento, do andamento, do desfecho ou do que o cliente deve fazer junto ao banco. */
const SOBRE_CASO = new RegExp(`\\bdemo-\\d+|\\b${CASO}\\b.{0,50}\\bencaminh\\w+|\\bencaminh\\w+.{0,50}\\b(?:${CASO}|pessoa|atendente|atendimento|banco)\\b|\\bencaminhamentos?\\b|\\b(?:numero|seu|o) (?:de |do )?protocolo\\b`);
const DEPOIS_DE_ENCAMINHAR = [
  /\bandamento\b(?! d[eo] (?:contrato|emprestimo))|\bencaminhad[ao]\b|\b(?:inicio|comeco) d[ae] analise\b|\b(?:comecou|comecar|comecado) a analis\w+|\ba analise (?:ja|comecou)\b|\bem analise\b|\bpe esta a analise\b/,
  /\bo que (?:acontece|aconteceu|vai acontecer) depois\b(?! d[ae] (?:quit|antecip|ultima|parcela))|\bnao sei como (?:isso|ele|ela) (?:vai ser|sera)\b|\bquando (?:a |ela|alguem|uma |essa )?(?:pessoa|vao|ela|alguem)\b/,
  /\b(?:guard\w+|anot\w+) (?:\w+ ){0,2}(?:numero|protocolo)\b|\b(?:esse|o) numero (?:\w+ ){0,3}tela\b|^(?:ele|ela) (?:tambem )?(?:aparece|esta) na (?:sua )?tela/,
  new RegExp(`\\b(?:sua |seu |essa |esse |a |o )${CASO} (?:\\w+ ){0,2}(?:registrad|anotad|acrescentad|incluid|resolvid)|\\b(?:voce|senhor|senhora) (?:ja |logo )?(?:sera|vai ser) (?:atendid|chamad|avisad)|\\b(?:ja|logo|em breve|amanha|hoje)\\b.{0,15}\\bresolvid[ao]\\b`),
];
const SERVICO = /\b(?:por mensagem|pessoa|atendentes?|atendimento|alguem|encaminh\w+|gerente|equipe|analise|analista)\b/, MANDA = /\b(?:fale|procure|ligue|contate|acione)\b.{0,60}\b(?:canal|canais|banco|central)\b/, FAZER = /\b(?:consig\w+|poss[oa]|pode\w*|precis\w+|tenho como|da para|fal[ea]\w*|procur\w+|solicit\w+|pe[cd]\w+|acion\w+|contate|entre em contato|registr\w+|lig(?:a|ue|ar)|cuid\w+|resolv\w+|retorn\w+|respond\w+|viu|devolv\w+)\b/;
/** A negação recai sobre saber, ver ou constar: "não consta onde acompanhar". "Não se preocupe" e "não precisa" não são isso. */
const NAO_SABE = /\b(?:nao|nem) (?:\w+ ){0,2}?(?:consta\w*|sei|encontr\w+|localiz\w+|vejo|h(?:a|avia|ouve) (?:\w+ ){0,2}(?:registr|encaminhamento|informac|prazo)\w*|(?:consigo|posso|tenho como|da para) (?:\w+ )?(?:confirm|dizer|inform|ver|saber|verific|afirm|consult|garant|respond)\w*|tenho (?:\w+ ){0,2}(?:informac\w+|registros?|dados?|acesso))\b/;
/** O que os textos oficiais dizem do atendimento: quem avalia é uma pessoa, e o pedido de análise, antecipação ou quitação é feito no atendimento. */
const AVALIA = /^(?:e |mas |porque |so |isso )?(?:so )?uma pessoa (?:do banco )?(?:precisa|pode|tem que) (?:avaliar|conferir|analisar|verificar)\b[^,]*$|\b(?:pedido|analise|antecip\w+|quit\w+)\b.*\b(?:pelo|com o|ao) atendimento(?: do banco)?$/;
/** O evento registrado, dito sem acréscimo. */
const VERDADE = new RegExp(`^(?:(?:e |mas )?(?:o |seu |esse |o seu |sua |este )?${CASO} (?:ja )?(?:foi|esta) (?:registrad[ao](?: e encaminhad[ao])?|encaminhad[ao]))?(?: para uma pessoa)?(?:,? ?(?:com |sob )?o? ?(?:numero (?:de |do )?)?protocolo(?: e| do seu caso e)? demo-\\d+)?(?:,? que aparece nesta conversa)?$`);
export type Atendimento = { /** O caso já tem protocolo. */ encaminhado: boolean; /** Já está ou vai agora para uma pessoa. */ vai: boolean; /** Textos dos registros. */ oficial: string };
/** A oração fala do atendimento sem nenhum registro que a sustente. */
function semRespaldo(oracao: string, a: Atendimento): boolean {
  const n = normalizar(oracao).replace(/[.!;,: ]+$/, "").trim();
  if (a.vai && negaEncaminhar(n) || !a.encaminhado && dizQueEncaminhou(n)) return true;
  if (n.length > 15 && a.oficial.includes(n) || AVALIA.test(n) || a.encaminhado && VERDADE.test(n)) return false;
  // Depois de reconhecer o que não consta, a frase não pode emendar uma promessa.
  if (NAO_SABE.test(n)) return n.split(", ").some((p) => !NAO_SABE.test(p) && /\b(?:vai|vao|sera|serao|liga|fala|cuida|resolve|retorna|procure|ligue|solicite|peca)\b/.test(p) && !AVALIA.test(p) && (algum(PROMESSA, p) || a.vai && SERVICO.test(p) && FAZER.test(p)));
  if (/\bclausula\b|\bcanais de atendimento\b/.test(n) || DO_CLIENTE.test(n) && !/\bencaminhad[ao]\b/.test(n)) return false;
  return /\bdemo-\d+/.test(n) || !new RegExp(`\\b${DOC}\\b`).test(n) && (algum(PROMESSA, n) || SOBRE_CASO.test(n) || a.vai && algum(DEPOIS_DE_ENCAMINHAR, n)) || a.vai && !/\d/.test(n) && (SERVICO.test(n) && FAZER.test(n) || MANDA.test(n));
}
const pergunta = (frase: string) => frase.endsWith("?") && !/\b(?:quer|gostaria|posso|prefere)\b/.test(normalizar(frase));
/** Primeira oração sobre o atendimento que nenhum registro sustenta. */
export const atendimentoSemRespaldo = (frase: string, a: Atendimento) => pergunta(frase) || a.oficial.includes(normalizar(frase).replace(/[.!]+$/, "")) ? undefined : oracoes(frase).find((o) => semRespaldo(o, a));
/** Rede da última tentativa: tira só a oração sem respaldo. Fica a que traz dado do contrato ou reconhece o que não consta. */
export function semAtendimento(resposta: string, a: Atendimento): string {
  return resposta.split("\n").map((linha) => partir(linha).flatMap((frase) => {
    if (!atendimentoSemRespaldo(frase, a)) return [frase];
    const fica = oracoes(frase).filter((o) => !semRespaldo(o, a) && (NAO_SABE.test(normalizar(o)) || /\d|\b(?:parcelas?|descontos?|contrato|emprestimo|juros|taxa|cet|pagamento|beneficio|documento|valor)\b/.test(normalizar(o)))).map((o) => o.trim()).join(" ").replace(/^(?:e|mas|porém|então|por isso|pois|sendo que),? /i, "").replace(/[,;:.]+$/, "");
    return fica && !/^(?:se|como|quando|enquanto|mesmo|embora|que|para|sobre|assim que)\b/i.test(fica) ? [`${fica.charAt(0).toUpperCase()}${fica.slice(1)}.`] : [];
  }).join(" ")).join("\n").replace(/\n{3,}/g, "\n\n").trim().replace(/^(?:enquanto isso|até lá|mas|também), */i, "").replace(/^./, (x) => x.toUpperCase());
}
/** "Já passaram meu caso?" */
export const perguntaSeEncaminhou = (fala: string) => /\bja\b.{0,25}\b(?:pass|encaminh|mand|envi|analis|olh|vi)\w*\b.{0,20}\b(?:caso|pedido|relato|problema)\b/.test(normalizar(fala));
/** O cliente quer saber do atendimento: encaminhamento, protocolo, andamento ou retorno. */
export const perguntaDoAtendimento = (fala: string) => { const t = simplificar(fala); return perguntaSeEncaminhou(fala) || /\b(?:protocolo|encaminh\w+|andamento|retorno|resolvid[ao]|proximo passo)\b|\be agora\b.{0,12}\b(?:o que|que|como)\b|\b(?:eles|voces|alguem) (?:me )?ligam?\b|\bo que acontece$/.test(t) || new RegExp(`\\b(?:vao|vai|iam|quando|ja|alguem)\\b(?: \\w+){0,4} (?:${CONTATO}|analis\\w+|resolv\\w+|olh\\w+|verific\\w+)\\b`).test(t) || new RegExp(`\\b(?:acompanh\\w+|cade|como (?:esta|ta|anda|ficou)|prazo|demora|quanto tempo)\\b.{0,30}\\b${CASO}\\b`).test(t); };
/** O texto que sobrou não responde nada: "Entendo sua preocupação." */
export const soCortesia = (texto: string) => !texto || partir(texto).length === 1 && texto.length < 70 && !/\d/.test(texto) && /^(?:entend|compreend|certo|sim\b|nao[.!]|obrigad|desculp|sinto|claro|ola|oi\b|tudo bem|ok\b)/.test(normalizar(texto));
/** O que o servidor diz do atendimento: só os eventos que ele registrou. */
export const fraseDoAtendimento = (protocolo: string | null) => protocolo
  ? `Seu caso foi encaminhado para uma pessoa, com o protocolo ${protocolo}, que aparece nesta conversa. Não tenho informação sobre andamento, prazo ou retorno.`
  : "Nesta conversa ainda não há encaminhamento registrado.";
