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
/** O encaminhamento é escrito pelo servidor. Se a IA também escreveu, a frase dela sai. */
export const semEncaminhar = (resposta: string) => partir(resposta).filter((f) => !/\b(?:vou|irei|posso|estou) (?:\w+ )?(?:encaminh|pass(?:ar|ando) (?:seu|o|voce)|transfer)|\bquer que eu (?:encaminh|pass|transfir)|\bse (?:voce )?(?:quiser|preferir)\b.{0,60}\b(?:encaminh|pessoa|atendente)/.test(normalizar(f))).join(" ");

/** "Já estão com ele?", "chegou aí?": o cliente quer saber se o banco recebeu o documento. */
export function perguntaSeRecebeu(fala: string, citouDocumento: boolean): boolean {
  if (!citouDocumento) return false;
  const t = simplificar(fala);
  if (/\b(pagamento|desconto|dinheiro|parcela|valor)\b/.test(t) && !new RegExp(`\\b${DOC}\\b`).test(t)) return false;
  return new RegExp(`\\b(?:tao?|tam|esta|estao|ficou|ficaram|tem|teem)\\b (?:\\w+ ){0,2}com (?:ele|ela|eles|elas|isso|(?:o |a |os |as |meu |minha )?${DOC})\\b|\\b(?:receberam|recebeu|recebido|chegou|chegaram|pegaram)\\b`).test(t);
}
/** A fala menciona outra pessoa. */
export const citaTerceiro = (fala: string) => /\b(?:ele|ela|eles|elas|dele|dela|deles|outr[ao]s? pesso\w+|alguem|filh\w+|marido|espos\w+|mulher|irma\w*|irmao|mae|pai|pais|vizinh\w+|net[ao]s?|genro|nora|sogr\w+|ti[ao]s?|amig\w+|cunhad\w+|prim[ao]s?|av[oó]|comadre|compadre|patroa|velho|velha|maria|paulo|seu \w+|dona \w+)\b/.test(simplificar(fala));
/** Pergunta se deve passar a senha ou um código, ou conta que pediram. */
export const falaDeSenha = (fala: string) => /\b(senha|codigo|token)\b/.test(simplificar(fala));

/** Não reconhece o empréstimo ou o desconto, ou suspeita de fraude: encaminha sempre. */
export const naoReconhece = (texto: string) => /\b(?:nao|nunca|num) (?:\w+ )?(?:fiz|contratei|pedi|assinei|autorizei|reconheco)\b.{0,25}\b(?:emprestimo|contrato|desconto|consignado|divida|portabilidade)|\b(?:emprestimo|contrato|desconto|consignado|divida)\b.{0,30}\b(?:nao|nunca|num) (?:\w+ )?(?:fiz|contratei|pedi|assinei|autorizei|reconheco|e meu)\b|\b(?:nao|num) f(?:ui|oi) eu (?:que |quem )?(?:fiz|fez|contratei|contratou|pedi|pediu|assinei|assinou)\b(?=.{0,30}\b(?:emprestimo|contrato|consignado|divida)\b|(?<=\b(?:emprestimo|contrato|consignado|divida)\b.{0,80}))|\b(?:golpe|fraude|fui enganad[oa]|falsificaram)\b/.test(simplificar(texto));

export const reais = (t: string) => [...normalizar(t).replace(/\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g, " ").matchAll(/\d[\d.]*(?:,\d{1,2})?/g)].map((m) => Number(m[0].replace(/\.(?=\d{3})|\.$/g, "").replace(",", ".")));
/** O cliente cita um documento ou aviso com um valor, da parcela ou do desconto, que não existe nos fatos. Aceita arredondamento. */
export function documentoComOutroValor(fala: string, fatos: string): boolean {
  const t = normalizar(fala);
  if (!/\b(carta|aviso|avisaram|mensagem|sms|e-?mail|extrato|boleto|papel|documento|notificacao|comunicado|holerite|demonstrativo|contracheque)\b/.test(t) || !/\b(parcela|prestacao|descont\w*|cobr\w*|mensalidade)\b/.test(t)) return false;
  const temos = reais(fatos), ditos = reais(fala).filter((n) => n >= 50 && !(Number.isInteger(n) && n >= 1990 && n <= 2099));
  return ditos.some((n) => !temos.some((x) => Math.abs(x - n) < 1));
}
/** Frase da IA sobre conseguir, pedir ou como pedir atendimento. Quando o servidor encaminha, ela sobra ou contradiz o aviso. */
export const semAtendimento = (resposta: string) => partir(resposta).filter((f) => {
  const n = normalizar(f);
  return /\d/.test(n) || !(/\b(?:por mensagem|pessoa|atendentes?|atendimento|alguem|encaminh\w+|gerente|equipe|analise)\b/.test(n) && /\b(?:consig\w+|poss[oa]|pode\w*|precis\w+|tenho como|da para|fal[ea]\w*|procur\w+|solicit\w+|pe[cd]\w+|acion\w+|contate|entre em contato|registr\w+)\b/.test(n));
}).join(" ");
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
