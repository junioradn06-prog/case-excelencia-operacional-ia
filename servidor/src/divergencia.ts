// Divergência entre o que um documento, um aviso ou alguém do banco informou e o que consta no contrato.
// A IA extrai quem informou o quê; aqui o servidor confere com os registros e decide se há o que investigar. Sem IA e sem estado.
import type { Caso } from "./caso.ts";
import { rotular, type Registros } from "./contexto.ts";
import { ASSUNTOS_DIVERGENCIA, COMPARACOES, FONTES_EXTERNAS, type Divergencia } from "./tipos.ts";
import { descontosRelatados, normalizar, quantidadeDita, simplificar } from "./verificar.ts";

export const SEM_DIVERGENCIA: Divergencia = { fonte: "nenhuma", assunto: "nenhum", informado: "", registro: "", comparacao: "nenhuma" };
/** Campo ausente ou fora do formato vira "nenhuma": nunca derruba a resposta. */
export function lerDivergencia(x: unknown): Divergencia {
  const d = x as Partial<Divergencia> | null;
  if (!d || typeof d !== "object" || !Object.hasOwn(FONTES_EXTERNAS, d.fonte ?? "") || !ASSUNTOS_DIVERGENCIA.includes(d.assunto!) || !COMPARACOES.includes(d.comparacao!) || typeof d.informado !== "string") return SEM_DIVERGENCIA;
  return { fonte: d.fonte!, assunto: d.assunto!, informado: d.informado.trim().slice(0, 160), registro: typeof d.registro === "string" ? d.registro.replace(/[[\]]/g, "").split(".")[0]!.trim() : "", comparacao: d.comparacao! };
}

/** bate: algum registro do mesmo assunto diz igual. contradiz: nenhum diz. inconferivel: não há o que comparar. sem_apoio: o número não está no que o cliente escreveu. */
type Conferencia = "bate" | "sem_apoio" | "contradiz" | "inconferivel";
type Data = { d?: number; m?: number; a?: number };
const MESES = "janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro", NOMES = MESES.split("|");
const ano = (t?: string) => t ? { a: Number(t) + (t.length === 2 ? 2000 : 0) } : {};

/** Datas de um texto, completas ou não: 08/01/2027, 02/2029, "15 de janeiro", "dia 15", "março de 2029". */
function datas(texto: string): Data[] {
  const r: Data[] = []; let t = normalizar(texto).trim();
  const tira = (re: RegExp, f: (m: string[]) => Data) => { t = t.replace(re, (...m) => { r.push(f(m as string[])); return " "; }); };
  if (/^\d{1,2}$/.test(t)) return [{ d: Number(t) }];
  tira(/\b(\d{1,2})\/(\d{1,2})\/(\d{4}|\d\d)\b/g, (m) => ({ d: Number(m[1]), m: Number(m[2]), ...ano(m[3]) }));
  tira(/\b(\d{1,2})\/(\d{4})\b/g, (m) => ({ m: Number(m[1]), ...ano(m[2]) }));
  tira(/\b(\d{1,2})\/(\d{1,2})\b/g, (m) => ({ d: Number(m[1]), m: Number(m[2]) }));
  tira(new RegExp(`(?<![\\d.,]|r\\$ )\\b(\\d{1,2}) (?:de |do mes de )?(${MESES})(?: d[eo] (\\d{4}))?\\b`, "g"), (m) => ({ d: Number(m[1]), m: NOMES.indexOf(m[2]!) + 1, ...ano(typeof m[3] === "string" ? m[3] : undefined) }));
  tira(new RegExp(`\\b(${MESES})(?: d[eo] (\\d{4}))?\\b`, "g"), (m) => ({ m: NOMES.indexOf(m[1]!) + 1, ...ano(typeof m[2] === "string" ? m[2] : undefined) }));
  tira(/\bdias? (\d{1,2})\b/g, (m) => ({ d: Number(m[1]) }));
  return r;
}
/** Iguais em tudo o que as 2 dizem, com pelo menos 1 campo em comum. */
const mesma = (x: Data, y: Data) => { const k = (["d", "m", "a"] as const).filter((c) => x[c] !== undefined && y[c] !== undefined); return k.length > 0 && k.every((c) => x[c] === y[c]); };

const numeros = (t: string) => [...t.matchAll(/\d[\d.]*(?:,\d+)?/g)].map((m) => Number(m[0].replace(/\.(?=\d{3})|\.$/g, "").replace(",", ".")));
/** Valores em reais ou percentuais, com a margem de quem arredonda ao falar. */
function valores(texto: string): { v: number; margem: number }[] {
  const t = normalizar(texto).replace(/\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b|\b\d{1,2}\/\d{4}\b/g, " ").replace(new RegExp(`(?<![\\d.,]|r\\$ )\\b\\d{1,2} de (?:${MESES})|\\bdia \\d{1,2}\\b|(?:${MESES}) de \\d{4}|\\b\\d+ ?(?:parcelas?|prestac\\w+|vezes|x|mes(?:es)?|dias?|anos?|descontos?)\\b`, "g"), " ");
  return [...t.matchAll(/(\d[\d.]*(?:,\d+)?)( mil\b)?/g)].map((m) => {
    const v = numeros(m[1]!)[0]! * (m[2] ? 1000 : 1);
    return { v, margem: m[2] ? 500 : /,\d\d/.test(m[1]!) ? 0.015 : v < 50 ? 0.051 : v >= 1000 && v % 100 === 0 ? 50 : 0.999 };
  });
}
/** Todos os números de um registro que são dinheiro ou percentual. */
const valoresDe = (x: unknown, campo = ""): number[] => /^(?:quantidade|numero|parcelas_total|primeira|ultima|data|vencimento)/.test(campo) ? [] : typeof x === "number" ? [x]
  : typeof x === "string" ? [...x.matchAll(/R\$ ([\d.]+,\d\d)|([\d.]+,\d+)%/g)].flatMap((m) => numeros(m[1] ?? m[2]!)) : x && typeof x === "object" ? Object.entries(x).flatMap(([k, v]) => valoresDe(v, k)) : [];

/** O que a fonte diz da parcela: paga, sem pagar, ou nada disso. */
function pagamentoDito(informado: string, desconto: boolean): "paga" | "atrasada" | "sem_pagar" | null {
  const t = simplificar(informado);
  if (/\b(?:nao|nenhuma?|sem) (?:\w+ ){0,3}(?:penden\w+|atras\w+|em aberto|debitos?|divida)\b|\bem dia\b/.test(t)) return "paga";
  if (/\b(?:atras\w+|vencid[ao]|inadimpl\w+|em debito)\b/.test(t)) return "atrasada";
  if (/\b(?:sem|falt\w+|nao|nunca)\b(?: \w+){0,4} (?:pag\w+|quit\w+|descont\w+|baix\w+|saiu|cai\w+|receb\w+)\b|\b(?:em aberto|penden\w+|dev(?:e|endo|ida)|a pagar)\b/.test(t) || !desconto && /\bcobr\w+/.test(t)) return "sem_pagar";
  if (/\b(?:vai|vao|sera\w*|previst\w+|proxim\w+)\b/.test(t)) return null;
  return /\b(?:pag[ao]s?|pagou|quitad\w+|baixad\w+|descontad\w+|descontou|descontaram|saiu|cobrad\w+)\b/.test(t) ? "paga" : null;
}

type Parcela = Caso["parcelas"][number];
/** A parcela de que a fonte fala: a do registro citado ou, sem ele, a do mês informado. */
function parcelaDe(d: Divergencia, caso: Caso): Parcela | null {
  if (d.registro === "parcela_aberta" || d.registro === "fato_parcela_aberta") return caso.parcelas.find((p) => p.situacao === "em_aberto") ?? null;
  const n = /^parcela_(\d+)$/.exec(d.registro)?.[1], evento = caso.eventos.find((e) => d.registro === `fato_desconto_${simplificar(e.mes)}`)?.parcela;
  if (n || evento) return caso.parcelas.find((p) => p.numero === (evento ?? Number(n))) ?? null;
  const dita = datas(d.informado).find((x) => x.m), candidatas = dita ? caso.parcelas.filter((p) => mesma(dita, datas(p.vencimento)[0]!)) : [];
  return candidatas.findLast((p) => p.situacao !== "a_vencer") ?? candidatas[0] ?? (caso.parcelas.length === 1 ? caso.parcelas[0]! : null);
}

function conferirPagamento(d: Divergencia, caso: Caso): Conferencia {
  const desconto = d.assunto === "desconto", dito = pagamentoDito(d.informado, desconto), p = parcelaDe(d, caso);
  if (!dito) return "inconferivel";
  // O desconto de um mês paga a parcela do mês seguinte: o que ainda não saiu está mesmo pendente.
  if (dito === "sem_pagar" && /descont/.test(simplificar(d.informado)) && caso.eventos.some((e) => e.situacao === "previsto" && datas(d.informado).some((x) => x.m === NOMES.indexOf(simplificar(e.mes)) + 1))) return "bate";
  // Atraso sem dizer de qual parcela, e nenhuma está em aberto.
  if (!p) return dito !== "paga" && caso.andamento && caso.parcelas.every((x) => x.situacao !== "em_aberto") ? "contradiz" : "inconferivel";
  if (dito === "paga") return p.situacao === "paga" ? "bate" : "contradiz";
  return p.situacao === "em_aberto" || p.situacao === "a_vencer" && dito === "sem_pagar" ? "bate" : "contradiz";
}

function conferirDatas(d: Divergencia, registros: Registros, caso: Caso, ditos: Set<number>): Conferencia {
  const lidas = datas(d.informado), falou = lidas.filter((x) => x.d === undefined || ditos.has(x.d));
  if (lidas.length && !falou.length) return "sem_apoio";
  const eventos = caso.eventos.flatMap((e) => e.data ? datas(e.data) : []);
  let temos = datas(JSON.stringify(registros.get(d.registro) ?? ""));
  if (!temos.length || /^(?:hoje|faq_)/.test(d.registro)) temos = [...caso.parcelas.flatMap((p) => datas(p.vencimento)), ...datas(JSON.stringify(registros.get("condicoes") ?? ""))];
  temos.push(...eventos);
  // Só o mês não basta quando o dia desse mês é conhecido.
  temos = temos.filter((x) => x.d !== undefined || !temos.some((y) => y.d !== undefined && y.m === x.m && (x.a === undefined || y.a === x.a)));
  return !falou.length ? "inconferivel" : falou.every((x) => temos.some((y) => mesma(x, y))) ? "bate" : "contradiz";
}

function conferirValores(d: Divergencia, registros: Registros, ditos: Set<number>): Conferencia {
  const lidos = valores(d.informado), falou = lidos.filter((x) => ditos.has(x.v) || ditos.has(x.v / 1000));
  if (lidos.length && !falou.length) return "sem_apoio";
  // Contratado, liberado, quitação, soma das parcelas, juros e CET são valores diferentes por regra: bater com um deles já explica.
  const temos = [...registros].filter(([id]) => id === d.registro || /^(?:condicoes|posicao_hoje|quitacao_hoje|parcela_aberta|diferenca_|calculo_)/.test(id)).flatMap(([, r]) => valoresDe(r));
  // O valor de quitação muda a cada dia.
  const folga = (x: number) => /^quit/.test(d.registro) ? x * 0.02 : 0;
  return !falou.length || !temos.length ? "inconferivel" : falou.every((x) => temos.some((y) => Math.abs(x.v - y) <= Math.max(x.margem, folga(y)))) ? "bate" : "contradiz";
}

function conferirQuantidade(d: Divergencia, caso: Caso, ditos: Set<number>): Conferencia {
  const a = caso.andamento, q = quantidadeDita(d.informado);
  if (!a) return "inconferivel";
  if (q.pagas !== null && ditos.has(q.pagas) || q.faltam !== null && ditos.has(q.faltam)) return (q.pagas === null || q.pagas === a.pagas) && (q.faltam === null || q.faltam === a.restantes) ? "bate" : "contradiz";
  const t = normalizar(d.informado), ns = [...t.matchAll(/\b(\d{1,3})\b(?! ?(?:anos?|dias?|de (?:janeiro|fevereiro)))/g)].map((m) => Number(m[1])).filter((n) => ditos.has(n));
  if (!ns.length || /\banos?\b|\d,\d/.test(t)) return "inconferivel";
  const temos = /\bfalt|\brest/.test(t) ? [a.restantes, a.total] : /\bpag/.test(t) ? [a.pagas, a.total] : [a.total, a.pagas, a.restantes];
  return ns.every((n) => temos.includes(n)) ? "bate" : "contradiz";
}

function comparar(d: Divergencia, registros: Registros, caso: Caso, falas: string): Conferencia {
  const ditos = new Set(numeros(normalizar(falas).replace(/\//g, " ")));
  if (d.assunto === "pagamento") return conferirPagamento(d, caso);
  if (d.assunto === "data") return conferirDatas(d, registros, caso, ditos);
  if (d.assunto === "valor") return conferirValores(d, registros, ditos);
  if (d.assunto === "quantidade") return conferirQuantidade(d, caso, ditos);
  // Desconto: 1 por mês, no dia, no valor e na situação registrados.
  const meses = new Set(datas(d.informado).flatMap((x) => x.m ?? [])).size;
  if (descontosRelatados(d.informado) > Math.max(1, meses)) return "contradiz";
  const partes = [conferirPagamento(d, caso), conferirDatas(d, registros, caso, ditos), conferirValores(d, registros, ditos)];
  return partes.includes("contradiz") ? "contradiz" : partes.includes("bate") ? "bate" : "inconferivel";
}

/** O que a própria assistente disse não é fonte externa. */
const daAssistente = (fala: string) => { const t = simplificar(fala); return /\b(?:voce|vc|oce|ce) (?:\w+ ){0,3}(?:falou|disse|respondeu|escreveu|informou|explicou)\b/.test(t) && !/\b(?:agencia|gerente|funcionari\w+|atendente|aviso|carta|mensagem|sms|email|extrato|boleto|papel|documento|cobranca)\b/.test(t); };
const PARENTE = /\b(?:parcela|prestacao|emprestimo|contrato|consignado|beneficio|desconto) (?:d[aoe]|em nome d[aoe]) (?:meu |minha )?(?:marido|espos\w+|mulher|filh\w+|mae|pai|irma\w*|vizinh\w+|net[ao]|sogr\w+|ti[ao]|amig\w+|cunhad\w+|prim[ao])\b/;

const PEDACO = new RegExp(`(?:dias? )?\\d[\\d.,/]*(?: de (?:${MESES})(?: d[eo] \\d{4})?)?|(?:${MESES})(?: d[eo] \\d{4})?`, "g");
/** O valor divergente foi dito, mas o último da fala é o do registro: pode ser correção, comparação ou contestação. Quantidade de descontos e situação de pagamento não são valor. */
function terminaNoRegistro(d: Divergencia, registros: Registros, caso: Caso, fala: string): boolean {
  if (d.assunto !== "data" && d.assunto !== "valor" && d.assunto !== "quantidade") return false;
  const consta = JSON.stringify(registros.get(d.registro) ?? "");
  const lidos = [...normalizar(fala).matchAll(PEDACO)].map((m) => m[0].replace(/[.,/]+$/, "")).map((x) => d.assunto === "data" && /^20\d\d$/.test(x) ? consta.includes(x) ? "bate" : "contradiz" : comparar({ ...d, informado: x }, registros, caso, x));
  return lidos.findLast((x) => x === "bate" || x === "contradiz") === "bate";
}

export type Veredito = "nenhuma" | "explicada" | "concreta" | /** Disse outro valor e terminou no do registro: quem lê a frase decide. */ "ambos";
/** Há divergência concreta, que uma pessoa precisa conferir? `falas` traz só o que o cliente escreveu, a atual por último. */
export function avaliarDivergencia(x: Divergencia | undefined, registros: Registros, caso: Caso, falas: string[]): Veredito {
  const d = lerDivergencia(x), fala = falas.at(-1) ?? "";
  if ((d.fonte !== "documento_ou_aviso" && d.fonte !== "pessoa_do_banco") || !d.informado || d.assunto === "nenhum" || d.assunto === "outro") return "nenhuma";
  if (daAssistente(fala) || PARENTE.test(simplificar(fala))) return "nenhuma";
  const c = comparar(d, registros, caso, falas.join("\n"));
  if (c === "bate") return "explicada";
  if (c === "sem_apoio") return "nenhuma";
  if (terminaNoRegistro(d, registros, caso, fala)) return "ambos";
  // O registro não traz esse dado: falta informação, e não há contradição. A situação da parcela sempre consta.
  if (d.comparacao === "nao_consta" && !(c === "contradiz" && d.assunto === "pagamento")) return "nenhuma";
  if (c === "contradiz") return "concreta";
  // Sem número nem situação para o servidor conferir, vale a comparação da IA, se ela apontou um registro do contrato.
  return d.comparacao === "diferente" && registros.has(d.registro) && !/^(?:hoje$|faq_|encaminhamento$)/.test(d.registro) ? "concreta" : "nenhuma";
}

/** Só entra depois de o servidor confirmar a diferença, e nunca ao lado de um "sim": o cliente leria as 2 coisas. */
export const reconhecer = (resposta: string) => /^(?:sim|isso|exat\w+|corret\w+|certo|confere|perfeito)\b|\b(?:diferen\w+|diverg\w+|nao (?:bate|coincide|confere))\b/.test(simplificar(resposta)) ? resposta : `${resposta} A informação que você recebeu é diferente da que consta aqui.`.trim();

/** Uma linha para quem vai conferir: quem informou, o quê, e o que consta. */
export function descrever(d: Divergencia, registros: Registros, caso: Caso): string {
  const consta = rotular(d.registro, registros, caso);
  return `${FONTES_EXTERNAS[d.fonte]}, segundo o cliente: “${d.informado}”. No sistema: ${consta ? `${consta[0]}: ${consta[1]}` : caso.resumo}`.replace(/(?<![.])$/, ".");
}
