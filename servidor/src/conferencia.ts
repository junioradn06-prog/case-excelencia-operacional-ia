// Conferência da resposta. Não conhece perguntas nem frases: compara números, campos, conceitos e ações com os registros.
import { explicarAntecipacao } from "./calculos.ts";
import type { Registros } from "./contexto.ts";
import { ENCAMINHA, type Saida } from "./tipos.ts";
import { atendimentoSemRespaldo, type Atendimento, dizQueEncaminhou, NEGA, negaEncaminhar, normalizar, oracoes, partir, promete, semAtendimento, soCortesia, fraseDoAtendimento, TERCEIRO } from "./verificar.ts";

export type Problema = { codigo: string; orientacao: string };
/** Nomes das verificações, mostrados nos Bastidores. */
export const VERIFICACOES = ["Números, datas e percentuais existem nos registros", "Conceito do texto igual ao campo do valor", "Mês, ano e tempo da pergunta iguais aos do registro", "Parcela, vencimento, desconto e situação da mesma frase no mesmo registro", "Contas feitas só pelo servidor", "Sem promessa, política ou ação sem registro", "Pagamento só com registro", "Sem dado de outra pessoa", "Encaminhamento obrigatório decidido pelo servidor"];

const MESES = ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const valorBR = (t: string) => Number(t.replace(/\./g, "").replace(",", "."));
const MEDIDA = "(?:parcelas?|prestac\\w+|dias?|mes|meses|horas?|minutos?|semanas?|anos?|vezes)";
type Extraido = { datas: string[]; meses: string[]; nums: number[]; /** Dinheiro, percentual ou quantidade de parcelas, com a posição no texto normalizado. */ valores: { v: number; pos: number }[] };

/** Números, datas completas e pares mês/ano de um texto em português. Número pequeno sem medida ("os 2") não conta. */
export function extrair(texto: string): Extraido {
  let t = normalizar(texto); const datas: string[] = [], meses: string[] = [], nums: number[] = [], valores: Extraido["valores"] = [], vazio = (x: string) => " ".repeat(x.length);
  for (const m of t.matchAll(/r\$ ?(\d[\d.]*(?:,\d+)?)|(\d+(?:,\d+)?) ?(?:%|por cento|pontos? percentua)/g)) valores.push({ v: valorBR((m[1] ?? m[2])!.replace(/\.$/, "")), pos: m.index });
  for (const m of t.matchAll(/(?<![\d.,/])(\d{1,3}) (?:de \d+ |das \d+ )?(?:parcelas|prestacoes)\b/g)) valores.push({ v: Number(m[1]), pos: m.index });
  t = t.replace(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g, (x, d: string, m: string, a: string) => (datas.push(`${a}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`), vazio(x)));
  t = t.replace(/\b(\d{1,2})\/(\d{4})\b/g, (x, m: string, a: string) => (meses.push(`${a}-${m.padStart(2, "0")}`), vazio(x)));
  t = t.replace(new RegExp(`\\b(?:(?<![\\d.,]|r\\$ )(\\d{1,2})o? de )?(${MESES.join("|")})(?: (?:de |do ano de )?(\\d{4}))?\\b`, "g"), (x, d: string | undefined, m: string, a: string | undefined) => {
    const k = String(MESES.indexOf(m) + 1).padStart(2, "0");
    if (d && a) datas.push(`${a}-${k}-${d.padStart(2, "0")}`); else { meses.push(`${a ?? "*"}-${k}`); if (d) nums.push(Number(d)); }
    return vazio(x);
  });
  t = t.replace(/\b(\d{1,2})\/(\d{1,2})\b/g, (x, d: string, m: string) => (meses.push(`*-${m.padStart(2, "0")}`), nums.push(Number(d)), vazio(x)));
  for (const m of t.matchAll(/\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:,\d+)?/g)) {
    const n = valorBR(m[0]), depois = t.slice(m.index + m[0].length), dinheiro = /r\$ ?$/.test(t.slice(0, m.index)) || /^ ?(?:%|por cento|ponto)/.test(depois);
    if (dinheiro || !Number.isInteger(n) || n > 3 || new RegExp(`^ ${MEDIDA}\\b`).test(depois)) nums.push(n);
  }
  return { datas, meses, nums, valores };
}

type Fatos = { datas: Set<string>; meses: Set<string>; nums: Set<number> };
const novosFatos = (): Fatos => ({ datas: new Set(), meses: new Set(), nums: new Set() });
/** Tudo o que um registro permite dizer. */
function fatos(valor: unknown, f: Fatos): Fatos {
  if (typeof valor === "number") f.nums.add(valor);
  else if (typeof valor === "string") {
    const e = extrair(valor);
    for (const d of e.datas) { f.datas.add(d); f.meses.add(d.slice(0, 7)); f.nums.add(Number(d.slice(8))); f.nums.add(Number(d.slice(0, 4))); }
    for (const m of e.meses) { f.meses.add(m); if (m[0] !== "*") f.nums.add(Number(m.slice(0, 4))); }
    for (const n of e.nums) f.nums.add(n);
    for (const m of normalizar(valor).matchAll(/(?<![\d.,/])\d{1,3}(?![\d/]|[.,]\d)/g)) f.nums.add(Number(m[0]));
  } else if (valor && typeof valor === "object") for (const v of Object.values(valor)) fatos(v, f);
  return f;
}
/** O que o cliente disse, com "ontem" e "amanhã" já em data. */
function ditos(fala: string, hoje: string): Fatos {
  const f = fatos(fala, novosFatos()), dia = Date.parse(hoje.split("/").reverse().join("-"));
  for (const [palavra, n] of [["anteontem", -2], ["ontem", -1], ["amanha", 1]] as const) if (new RegExp(`\\b${palavra}\\b`).test(normalizar(fala))) fatos(new Date(dia + n * 86_400_000).toISOString().slice(0, 10).split("-").reverse().join("/"), f);
  return f;
}
/** Data que o cliente citou, com ou sem o ano. */
const disse = (f: Fatos, d: string) => f.datas.has(d) || f.nums.has(Number(d.slice(8))) && (f.meses.has(`*${d.slice(4, 7)}`) || f.meses.has(d.slice(0, 7)));
const tem = (f: Fatos, x: number) => [...f.nums].some((y) => Math.abs(y - x) < 0.006);

/** Dicionário de conceitos: a palavra do texto e o campo do registro que falam da mesma coisa. */
const CONCEITOS: { nome: string; palavra: RegExp; campo: RegExp }[] = [
  { nome: "economia", palavra: /\beconom\w*|\bdeixa\w* de pagar\b|\breducao\b|\bdiferenca\b|\bmais (?:barato|em conta)\b|\ba menos\b/, campo: /economia/ },
  { nome: "CET", palavra: /\bcet\b|\bcusto efetivo/, campo: /^cet_/ },
  { nome: "taxa de juros", palavra: /\btaxas?\b|\bjuros (?:de|sao|ao)\b/, campo: /^taxa_/ },
  { nome: "valor de quitação", palavra: /\bquit\w*|\bencerr\w*/, campo: /^valor_quitacao/ },
  { nome: "soma das parcelas restantes", palavra: /\bsom\w*|\bfalt\w*|\brest(?:a|am|ante|antes)\b|\ba vencer\b/, campo: /soma_das_parcelas_(?:restantes|quitadas)|soma_das_a_vencer/ },
  { nome: "valor liberado", palavra: /\bliberad\w*|\breceb\w*|\bcai\w*/, campo: /^valor_liberado/ },
  { nome: "valor contratado", palavra: /\bcontratad\w*|\bemprest\w*|\bpeg(?:ou|o|ar)\b|\bfinanciad\w*|\bcontrato\b/, campo: /^valor_contratado/ },
  { nome: "dívida amortizada", palavra: /\bamortiz\w*|\babat\w*|\bprincipal\b|\bdivida\b|\breduz\w*/, campo: /principal_amortizado|^amortizacao|principal_nas/ },
  { nome: "total já pago", palavra: /\bpag(?:ou|o|a|os|as|amento)\b/, campo: /^total_pago|percentual_parcelas_pagas/ },
  { nome: "parcelas já pagas", palavra: /\bpag(?:ou|as|a|o)\b(?! hoje)/, campo: /^quantidade_parcelas_pagas/ },
  { nome: "parcelas que faltam", palavra: /\bfalt\w*|\brest(?:a|am|ante|antes)\b|\ba (?:vencer|pagar)\b/, campo: /^quantidade_parcelas_restantes/ },
  { nome: "valor a pagar para antecipar", palavra: /\bpag\w*|\bcust\w*|\bsa(?:i|em|iria\w*)\b|\bvalor(?:es)?\b(?! d[ae] economia)|\bpor r\$/, campo: /^valor_a_pagar_hoje/ },
  { nome: "soma das parcelas antecipadas", palavra: /\bsom\w*|\btotal\b|\bem vez\b|\bno lugar\b|\bparcelas? (?:de|e de)\b/, campo: /^soma_das_parcelas_antecipadas/ },
  { nome: "soma das parcelas que continuam", palavra: /\bsom\w*|\btotal\b|\bcontinu\w*|\bfic\w*|\brest\w*|\bsobr\w*/, campo: /^soma_das_parcelas_que_continuam/ },
  { nome: "desembolso total", palavra: /\bdesembols\w*|\btotal\b|\bpag\w*|\bgast\w*|\bcust\w*|\bsa(?:i|em|iria\w*)\b|\bquit\w*/, campo: /^desembolso_total/ },
  { nome: "soma das parcelas pagas até lá", palavra: /\bsom\w*|\bpag\w*|\btotal\b|\bparcelas?\b/, campo: /^soma_das_parcelas_pagas_ate_la|^soma_das_pagas/ },
  { nome: "diferença de desembolso", palavra: /\bdiferenca\b|\ba (?:mais|menos)\b|\babaixo\b|\bacima\b|\beconom\w*/, campo: /^diferenca/ },
  { nome: "valor da parcela", palavra: /\bparcelas?\b|\bdescont\w*/, campo: /^valor(?:_parcela)?$/ },
  { nome: "total do contrato", palavra: /\btotal\b|\bcontrato\b/, campo: /^total_contrato/ },
  { nome: "juros em reais", palavra: /\bjuros\b/, campo: /^juros/ },
  { nome: "IOF e custos", palavra: /\biof\b|\bcustos?\b/, campo: /^iof$|^outros_custos/ },
  { nome: "saldo do principal", palavra: /\bprincipal\b|\bsaldo\b|\bdivida\b/, campo: /^principal_restante|^saldo_/ },
];
/** Pares que o cliente confunde e que mudam a decisão dele. */
const CONFUNDEM: [string, string][] = [["taxa de juros", "CET"], ["soma das parcelas restantes", "valor de quitação"], ["valor contratado", "valor liberado"], ["dívida amortizada", "total já pago"], ["economia", "valor de quitação"], ["parcelas já pagas", "parcelas que faltam"]];
/** Só economia e diferença podem ser ditas como economia. */
const ECONOMIZA = /\beconom\w*|\bpoup\w*|\bdeix\w* de pagar\b/, E_ECONOMIA = /economia|diferença/;
export const conceitoDoCampo = (campo: string) => CONCEITOS.find((c) => c.campo.test(campo))?.nome ?? null;
const CONTRASTE = /(?:em vez d\w+|no lugar d\w+|contra|menor que|maior que|menos que|mais que|do que|diferente d\w+)\s*$/;

/** Caminhos de campo com este valor: "quitacao_hoje.valor_quitacao_hoje" → "valor_quitacao_hoje". */
function camposCom(v: number, registro: unknown, achados = new Set<string>()): Set<string> {
  if (registro && typeof registro === "object") for (const [k, x] of Object.entries(registro)) { if (typeof x === "number" && Math.abs(x - v) < 0.006) achados.add(k); else camposCom(v, x, achados); }
  return achados;
}
/** O valor existe, mas o texto o chama por outro nome. */
function conceitoTrocado(s: Saida, citados: string[], registros: Registros): Problema | null {
  for (const frase of partir(s.resposta)) {
    const t = normalizar(frase);
    for (const { v, pos } of extrair(frase).valores) {
      const declarados = s.valores.filter((x) => extrair(`R$ ${x.valor.replace(/[^\d.,]/g, "")}`).valores[0]?.v === v).map((x) => x.origem.replace(/[[\]]/g, "").split(".")).filter(([id, ...resto]) => registros.has(id!) && camposCom(v, registros.get(id!)).has(resto.at(-1) ?? "")).map((x) => x.at(-1)!);
      const campos = declarados.length ? declarados : citados.flatMap((id) => [...camposCom(v, registros.get(id))]);
      const donos = [...new Set(campos.map(conceitoDoCampo))]; if (!donos.length || donos.includes(null)) continue;
      const rivais = CONFUNDEM.flatMap(([a, b]) => donos.includes(a) && !donos.includes(b) ? [b] : donos.includes(b) && !donos.includes(a) ? [a] : []);
      // Lê o trecho do valor; se ele não diz de que se trata, volta ao trecho anterior da mesma frase.
      const cortes = [...t.slice(0, pos).matchAll(/, |; |: |\(| e | mas | enquanto |em vez de |contra | do que /g)].map((m) => m.index + m[0].length), fim = t.slice(pos).search(/, |; |: |\)| e | mas | enquanto | em vez de | contra |[.!?]$/);
      let ate = fim < 0 ? t.length : pos + fim;
      for (const de of [...cortes.reverse(), 0]) {
        const trecho = t.slice(de, ate), diz = (nome: string) => CONCEITOS.find((c) => c.nome === nome)!.palavra.test(trecho);
        // "Não é o valor de quitação" separa os 2 conceitos, e não os troca.
        if (donos.some((d) => diz(d!)) || NEGA.test(trecho)) break;
        const rival = rivais.find(diz) ?? (!donos.some((d) => E_ECONOMIA.test(d!)) && ECONOMIZA.test(trecho) ? "economia" : undefined);
        if (rival) return { codigo: "conceito_trocado", orientacao: `O valor ${String(v).replace(".", ",")} é ${donos.join(" ou ")}, mas o texto fala de ${rival}. Use o valor do campo certo ou o nome certo.` };
        if (CONTRASTE.test(t.slice(0, de).trimEnd())) break;
        ate = de;
      }
    }
  }
  return null;
}

type Papel = "economia" | "pagar" | "soma" | "continuam";
const CAMPO_DO_PAPEL: Record<Papel, string> = { economia: "economia_antecipando_hoje", pagar: "valor_a_pagar_hoje", soma: "soma_das_parcelas_antecipadas", continuam: "soma_das_parcelas_que_continuam" };
/** Como o texto chama cada valor da antecipação. */
const DIZ: Record<Papel, RegExp> = {
  economia: /\beconom\w*|\bpoup\w*|\bdeix\w* de (?:ser )?(?:pag|cobr|exist)\w*|\blivres? d\w+|\bvantagem\b|\blucr\w*|\breducao\b|\bdiferenca\b|\babat\w*|\ba menos\b|\bdesconto (?:de|e de)\b|\bganh\w*/,
  pagar: /(?<!deix\w{1,3} de )\b(?:pag(?!ou|uei|os?\b|as\b)\w*|desembols\w*)|\bcust\w*|\bgasto\b|\bsa(?:i|em|iria\w*)\b|\bfica(?:ria)?\b|\bprecis\w*|\bnecessari\w*|\bvalor(?:es)?\b|\bpor (?=r\$)|\bsimulacao\b/,
  soma: /\bsom\w*|\bem vez\b|\bno lugar\b|\bcontra\b|\bdo que\b|\boriginal\w*|\bcheio\b|\bno contrato\b|\bse (?:esperar|continuar|deixar|pagar)\w*|\bmes a mes\b|\bcustariam\b|\bteria\w* pag\w*|\bnormalmente\b/,
  continuam: /\bficam\b|\bficariam\b|\bficarao\b|\bcontinua\w*|\brest\w+|\bsobra\w*|\bfalt\w+/,
};
const SOBRE_ANTECIPAR = /\b(?:antecip|adiant)\w*/, QUITAR = /\b(?:quit|encerr)\w*/;
/** Quantidades de parcelas a antecipar citadas num texto normalizado. As que ficam, faltam ou já foram pagas não contam. */
function quantidades(t: string): { n: number; pos: number }[] {
  const r = /(?<![\d.,/$])\b(\d{1,2})(?= ?ª| ?(?:das |dessas |de )?(?:ultim|parcel|prestac)| antecipad)|\b(?:antecip\w*|adiant\w*|pagar|as|com|para|pra|sao|for|forem|fossem?|melhor|verdade|e|so|ultimas) (?:so |hoje |as |essas |de |por )*(\d{1,2})\b(?![\d.,]*\d|\/| ?(?:%|x\b|reais|real|mil|conto|dias?|mes|meses|anos?|horas?|vezes|de [a-z]+eiro|de [a-z]+bro|por cento))|\b(?:a|na|da) (ultima)(?= parcela| prestacao| custa| sai|,|\?|$)|\b(uma) (?:parcela|prestacao)\b/g;
  return [...t.matchAll(r)].filter((m) => !/\b(?:ficam?|ficariam|ficarao|ficaria|continua\w*|rest\w+|sobra\w*|falt\w+|pag(?:uei|as|ou)|dia) (?:\w+ ){0,2}$/.test(t.slice(0, m.index)))
    .map((m) => ({ n: m[3] || m[4] ? 1 : Number(m[1] ?? m[2]), pos: m.index })).filter((x) => x.n >= 1);
}

/** Frase que compara 2 quantidades não é reescrita: o servidor não sabe qual delas o cliente quer. */
function comparadas(t: string): number[] {
  const mais = [...t.matchAll(/\b(?:em vez d\w+|no lugar d\w+) (?:as |so )?(\d{1,2})\b(?![.,]\d|\/| de [a-z])|\bde (\d{1,2})(?= (?:parcelas )?para (?:as )?\d{1,2}\b(?![.,]\d))/g)].map((m) => ({ n: Number(m[1] ?? m[2]), pos: m.index }));
  return [...quantidades(t), ...mais].sort((a, b) => a.pos - b.pos).map((x) => x.n);
}
const compara = (t: string) => new Set(comparadas(t)).size > 1;
/** Na comparação, os valores seguem a ordem das quantidades, e cada um tem o significado que o texto lhe dá. Se não, a IA refaz. */
function comparacaoTrocada(s: Saida, registros: Registros): Problema | null {
  const tabela = [...registros].filter(([k, r]) => /^antecipar_\d+$/.test(k) || r.operacao === "antecipar_ultimas").map(([, r]) => r), parcela = Number(registros.get("condicoes")?.valor_parcela);
  const seguidos = (x: number[]) => x.filter((n, i) => n !== x[i - 1]), papeis = Object.keys(CAMPO_DO_PAPEL) as Papel[];
  for (const frase of partir(s.resposta)) {
    const t = normalizar(frase), ns = comparadas(t);
    if (new Set(ns).size < 2 || frase.endsWith("?") || QUITAR.test(t) || !SOBRE_ANTECIPAR.test(normalizar(s.resposta))) continue;
    const ditas = seguidos(ns), donos: number[][] = []; let fim = 0, errado = false;
    for (const m of t.matchAll(/r\$ ?(\d[\d.]*(?:,\d+)?)/g)) {
      const v = valorBR(m[1]!.replace(/\.$/, "")), trecho = t.slice(fim, m.index); fim = m.index + m[0].length;
      const quais = v === parcela ? [] : tabela.flatMap((r) => papeis.filter((p) => Math.abs(Number(r[CAMPO_DO_PAPEL[p]]) - v) < 0.006).map((p) => ({ n: Number(r.quantidade_parcelas_antecipadas), p })));
      if (!quais.length) continue;
      const certos = quais.filter(({ n, p }) => ditas.includes(n) && (!DIZ.economia.test(trecho) || p === "economia") && (p !== "economia" || !/\bcust\w*|\bsa(?:i|em) por\b|\bpag(?:a|ar|aria)\b/.test(trecho) || DIZ.economia.test(trecho)));
      if (certos.length) donos.push([...new Set(certos.map((x) => x.n))]); else errado = true;
    }
    // "Antecipar 12 em vez de 8 custa X": um valor só é da quantidade escolhida.
    const livres = donos.length === 1 ? ditas.filter((n) => !new RegExp(`\\b(?:em vez d\\w+|no lugar d\\w+|contra) (?:as )?${n}\\b|\\bde ${n} para\\b`).test(t)) : ditas;
    const ordem = donos.reduce((i, d) => { if (i < 0) return i; const k = livres.findIndex((n, j) => j >= i && d.includes(n)); return k; }, 0);
    if (errado || ordem < 0) return { codigo: "antecipacao_trocada", orientacao: `Na comparação "${frase}", algum valor não é da quantidade ou do significado que o texto diz. Confira em antecipar_N o valor de cada quantidade e escreva uma frase para cada uma.` };
  }
  return null;
}

/** Trecho financeiro da antecipação garantido pelo servidor: frase que liga um valor ao significado ou à quantidade errada dá lugar à explicação do cálculo. As demais não mudam. */
export function garantirAntecipacao(s: Saida, registros: Registros, fala: string): Saida {
  const tabela = new Map<number, Record<string, unknown>>(), idDe = new Map<number, string>();
  for (const [k, r] of registros) if (/^antecipar_\d+$/.test(k) || r.operacao === "antecipar_ultimas") { const n = Number(r.quantidade_parcelas_antecipadas); if (!tabela.has(n)) { tabela.set(n, r); idDe.set(n, k); } }
  if (!tabela.size) return s;
  const vale = (n: number, p: Papel, v: number) => Math.abs(Number(tabela.get(n)?.[CAMPO_DO_PAPEL[p]]) - v) < 0.006, papeis = Object.keys(DIZ) as Papel[];
  const existe = (v: number) => [...tabela.keys()].some((n) => papeis.some((p) => vale(n, p, v)));
  const outros = ["condicoes", "posicao_hoje", "quitacao_hoje"].map((k) => registros.get(k)), parcela = Number(registros.get("condicoes")?.valor_parcela);
  const f = normalizar(fala), assunto = SOBRE_ANTECIPAR.test(`${f} ${normalizar(s.resposta)}`), frases = partir(s.resposta), doTexto = (t: string) => quantidades(t).filter((x) => tabela.has(x.n));
  const declaradas = s.registros.map((i) => registros.get(i.replace(/[[\]]/g, "").split(".")[0]!)).flatMap((r) => r?.quantidade_parcelas_antecipadas ? [Number(r.quantidade_parcelas_antecipadas)] : []);
  if (!declaradas.length && !assunto) return s;
  const pedidas = [...new Set(doTexto(f.replace(/\b(?:em vez d[eao]s?|no lugar d[eao]s?|nao (?:sao|e|quero)) (?:as )?\d{1,2}\b/g, " ")).map((x) => x.n))], respondeu = frases.some((x) => doTexto(normalizar(x)).some((y) => pedidas.includes(y.n)));
  const ditas = new Map<number, Set<Papel>>(), dita = (n: number) => ditas.get(n) ?? ditas.set(n, new Set()).get(n)!;
  const trocar: { frase: string; n: number; quer: Set<Papel> }[] = [];
  let anteriores: number[] = [];
  for (const frase of frases) {
    const t = normalizar(frase), ns = doTexto(t), valores = [...t.matchAll(/r\$ ?(\d[\d.]*(?:,\d+)?)/g)].map((m) => ({ v: valorBR(m[1]!.replace(/\.$/, "")), pos: m.index, fim: m.index + m[0].length }));
    const certas: [number, Papel][] = []; let errada: number | null = null; const quer = new Set<Papel>();
    if (!frase.endsWith("?") && !compara(t) && !(QUITAR.test(t) && !SOBRE_ANTECIPAR.test(t))) for (const [i, { v, pos, fim }] of valores.entries()) {
      if (!existe(v)) continue;
      const inicio = i ? valores[i - 1]!.fim : 0, limite = valores[i + 1]?.pos ?? t.length;
      const cortes = [...t.slice(inicio, pos).matchAll(/, |; |: |\(| e (?!de )| mas | enquanto | em vez de | no lugar de | contra | do que | com (?=economia|reducao|desconto)| porque /g)].map((m) => inicio + m.index).reverse();
      const depois = t.slice(fim, limite).split(/, |; |: |\)| e | mas | enquanto | em vez de | no lugar de | contra | do que | com (?=economia|reducao|desconto)| porque |[.!]$/)[0]!;
      // Lê o trecho do valor; se ele não diz de que se trata, volta ao anterior da mesma frase.
      let antes = "", diz: Papel[] = [];
      for (const de of [...cortes, inicio, ...(cortes.length || !i ? [0] : [])]) { antes = t.slice(de, pos).replace(/\bdiferenca entre\b/, ""); diz = papeis.filter((p) => DIZ[p].test(antes) || DIZ[p].test(depois)); if (diz.length) break; }
      if (QUITAR.test(antes) && [...registros].some(([k, r]) => /^quit/.test(k) && camposCom(v, r).size)) continue;
      if (NEGA.test(antes) || /^ ?nao (?:e|sao|seria)\b/.test(depois) || /\bja pag\w*/.test(antes)) continue;
      // Quem fala de economia só pode usar o valor da economia.
      const economiza = DIZ.economia.test(antes) || /^ (?:de|em) juros\b/.test(depois); if (economiza) diz = ["economia"];
      else if (diz.includes("soma") && /\bsom\w*/.test(antes) && DIZ.continuam.test(t.slice(0, pos))) diz = diz.filter((p) => p !== "soma").concat("continuam");
      // Valor que também é de outro dado do contrato: parcela, soma do que falta, quitação.
      if (v === parcela && !/\beconom\w*|\bpoup\w*/.test(antes) && !(SOBRE_ANTECIPAR.test(t) && /\bpaga(?:r|ria)?\b|\bsai\w*|\bcust\w*/.test(antes) && !/\bcada\b|\bem vez\b|\bno lugar\b|\bparcelas? de $/.test(antes + depois))) continue;
      if (!economiza && (QUITAR.test(t) || !diz.includes("pagar")) && outros.some((r) => camposCom(v, r).size)) { if (!ns.some((x) => papeis.some((p) => vale(x.n, p, v)))) continue; }
      if (!assunto && !economiza) continue;
      const antesN = ns.filter((x) => x.pos < pos).at(-1) ?? ns.find((x) => x.pos > pos);
      const alvo = antesN ? [antesN.n] : anteriores.length ? anteriores : pedidas.length ? pedidas : [...new Set(declaradas)];
      if (!alvo.length) continue;
      // Sem dizer o que o valor é, basta ele ser um dos valores daquela quantidade. "Passa de X para Y" compara 2 quantidades.
      const usa = diz.length ? diz : papeis, passa = /\b(?:pass|sob|ca|mud|aument|diminu)\w* de $/.test(t.slice(0, pos)), certo = (passa ? [...tabela.keys()] : diz.length ? alvo : [...alvo, ...pedidas]).flatMap((n) => usa.filter((p) => vale(n, p, v)).map((p): [number, Papel] => [n, p]))[0];
      // O cliente mudou a quantidade e a resposta ficou na antiga.
      const antiga = pedidas.length > 0 && !respondeu && !alvo.some((n) => pedidas.includes(n)) && !!antesN;
      if (certo && !antiga) certas.push(certo); else { errada ??= antiga ? pedidas.at(-1)! : alvo.at(-1)!; for (const p of usa) quer.add(p); }
    }
    if (errada !== null) trocar.push({ frase, n: errada, quer }); else for (const [n, p] of certas) dita(n).add(p);
    if (ns.length) anteriores = [...new Set(ns.map((x) => x.n))]; else if (errada !== null) anteriores = [errada];
  }
  if (!trocar.length) return s;
  let resposta = s.resposta; const ids = [...s.registros];
  for (const { frase, n, quer } of trocar) {
    const r = tabela.get(n)!, c = (p: Papel) => Math.round(Number(r[CAMPO_DO_PAPEL[p]]) * 100), ja = dita(n);
    const inteira = explicarAntecipacao({ n, paga: c("pagar"), soma: c("soma"), continuam: Number(r.quantidade_parcelas_que_continuam), fim: r.novo_vencimento_final ? String(r.novo_vencimento_final) : null });
    const real = (p: Papel) => `R$ ${(c(p) / 100).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`, quais = n === 1 ? "a última parcela" : `as últimas ${n} parcelas`;
    // Só entra o que as outras frases ainda não disseram certo.
    const falta = [!ja.has("pagar") && `custa ${real("pagar")}`, !ja.has("economia") && `gera economia de ${real("economia")}`].filter(Boolean).join(" e ");
    const novo = !ja.size ? inteira : [falta && `Antecipar hoje ${quais} ${falta}.`, quer.has("soma") && !ja.has("soma") && `${n === 1 ? "A última parcela é de" : `As últimas ${n} parcelas somam`} ${real("soma")}.`,
      quer.has("continuam") && !ja.has("continuam") && c("continuam") > 0 && `As parcelas que continuam somam ${real("continuam")}.`].filter(Boolean).join(" ");
    for (const p of papeis) if (p !== "continuam" || quer.has(p)) ja.add(p);
    resposta = resposta.replace(frase, () => novo).replace(/ {2,}/g, " ").trim();
    if (!ids.some((i) => i.replace(/[[\]]/g, "").split(".")[0] === idDe.get(n))) ids.push(idDe.get(n)!);
  }
  return { ...s, resposta, registros: ids };
}

/** Quem fala pelo banco. */
const QUEM = "(?:o |a |os |as |uma? |algum |alguma |nosso |nossa )?(?:banco|agibank|atendentes?|atendimento|equipe|gerente|analistas?|especialistas?|central|agencia|pessoa(?: do banco)?|alguem)";
/** Atos de uma instituição. É uma lista de verbos, por radical, e não de frases. */
const ATO = "(?:ped|solicit|exig|cobr|lig|entr|contat|retorn|respond|envi|mand|devolv|estorn|reembols|aprov|garant|resolv|corrig|confirm|avis|oferec|liber|cancel|quit|baix|regulariz|analis|calcul|orient|explic|inform|atend|bloque|autoriz)\\w*";
const POLITICA = new RegExp(`\\b${QUEM} (?:(?:nao|nunca|sempre|ja|tambem|so|te|lhe|voce|vai|vao|ira|pode|podera|deve|costuma|ainda|poder|conseguir\\w*) ){0,3}${ATO}\\b`);
const FUTURO_NOSSO = /\b(?:vamos|iremos|irei|vou) (?:\w+ )?\w+(?:ar|er|ir)\b/, EXPLICAR = /\b(?:vou|vamos) (?:te |lhe )?(?:explicar|mostrar|ajudar|ver|ser|comecar|por partes)\b/;
/** Primeira pessoa no passado: "registrei", "enviei". Ficam livres os verbos de ler e explicar. */
const FIZ = /\b(?!(?:encontrei|achei|localizei|expliquei|falei|citei|mostrei|mencionei|informei|considerei|usei|comparei|errei|sei|hei|nao)\b)\w{3,}ei\b|\b(?:recebi|recebemos)\b/;
const PAGO = /\b(?:esta|estao|foi|foram|ja|consta|constam|aparece|ficou)\b(?: \w+){0,3} (?:pag[ao]s?|quitad[ao]s?|descontad[ao]s?|baixad[ao]s?|cancelad[ao]s?|estornad[ao]s?|devolvid[ao]s?)\b/;
const HIPOTESE = /\b(?:se|quando|caso|ate|depois que|assim que|sera|serao|seria|for|forem|ser|previst[oa]s?)\b/;
const CANAL = /\b(?:telefone|whatsapp|site|e-?mail|agencias?|sac|ouvidoria|0800|link|sms|correio|lotericas?|boleto|pix|https?)\b/g;
const RELATO = /\b(?:voce (?:\w+ ){0,2}(?:disse|contou|informou|falou|citou|mencionou|viu|fez|calculou|escreveu|relatou)|seu relato|sua conta|seu calculo|carta|aviso|extrato|segundo voce|diferente)\b/;

/** Desfecho ou recebimento que nenhum evento do servidor registra. */
const DESFECHO = /\b(?:em breve|o mais rapido possivel|o quanto antes)\b|\b(?:sera|serao|vai ser) (?:\w+ )?(?:resolvid|solucionad|corrigid|analisad|respondid|estornad|devolvid)\w*|\b(?:documento|foto|comprovante|papel|arquivo|extrato)\b.{0,30}\b(?:foi|foram|esta) (?:\w+ )?(?:recebid|aceit|validad)\w*/;

export type Contexto = { registros: Registros; /** Tudo o que o cliente escreveu. */ cliente: string; /** A conversa está falando do contrato de outra pessoa. */ sobreTerceiro: boolean; encaminhado: boolean };
type Parcela = { numero: number; vencimento: string; mes_do_desconto: string; situacao: string };

/** Outra pessoa na oração. "Ela paga R$" e "pessoa que você citou" também são. */
const OUTRO = new RegExp(`\\b(?:(?:minha|sua|seu|suas|seus) )?${TERCEIRO}\\b(?!,)|\\b(?:ele|ela)s? (?:ja |ainda |tambem |so )?(?:dev\\w+|pagou|contrat\\w+|pegou|(?:paga|tem|quita|falta\\w*)m? (?:r\\$|\\d))|\\b(?:par?a|sobre|com|de) el[ea]s?\\b|\\bdel[ea]s?\\b|\\b(?:essa |a |outra )pessoa\\b|\\b(?:quem|que) voce (?:\\w+ )?(?:cit|mencion|fal|indic)\\w+|\\b[oa] [a-z]+ dev(?:e|ia)\\b`);
/** O titular como dono: "seu contrato", "você paga". "Você perguntou" e "sua dúvida" não dizem de quem é o número. */
const TITULAR = /\b(?:seus?|suas?) (?!(?:duvida|pergunta|mensagem|relato|pedido)\b)|\bvoces? (?:ja |ainda |so |hoje |nao )*(?:t[ei]\w+|pag\w+|dev\w+|contrat\w+|quit\w+|receb\w+|antecip\w+|econom\w+|vai \w+|deix\w+)|\b(?:no|do|o) seu\b/;
/** Com outra pessoa no assunto, cada número precisa ser do próprio cliente. Oração que cita outra pessoa é dela, mesmo com "você"; sem dono, vale o da anterior; no começo, a outra pessoa. */
function numeroDeTerceiro(texto: string): string | null {
  let titular = false;
  for (const frase of partir(texto)) for (const trecho of normalizar(frase).split(/, |; |: | mas | enquanto /)) {
    // "O dela e o seu acabam em X": o que vem antes do "e", sem número nem negação, faz parte da mesma oração.
    const partes: string[] = []; for (const p of trecho.split(/ e (?=[oa]s? |seu|sua|voce|para |el[ea]|ainda |falt)/)) { const x = partes.at(-1); if (x !== undefined && OUTRO.test(x) && !/\d/.test(x) && !NEGA.test(x)) partes[partes.length - 1] = `${x} e ${p}`; else partes.push(p); }
    for (const o of partes) {
      const x = extrair(o), outro = OUTRO.test(o); titular = outro ? false : TITULAR.test(o) || titular;
      if (x.nums.length + x.datas.length && !titular && !/\b(?:nao|nem) (?:\w+ ){0,2}(?:posso|consigo|tenho como|sei)\b/.test(o)) return o.trim();
    }
  }
  return null;
}

/** O que os registros permitem dizer do atendimento. */
const atendimentoDe = (s: Saida, c: Contexto): Atendimento => ({ encaminhado: c.encaminhado, vai: c.encaminhado || ENCAMINHA.has(s.situacao), oficial: [...c.registros].filter(([k]) => /^(?:faq|fato|clausula)_/.test(k)).map(([, r]) => normalizar(Object.values(r).join(" "))).join("\n") });
/** null = pode mostrar. */
export function conferir(s: Saida, c: Contexto): Problema | null {
  const { registros } = c, texto = s.resposta, t = normalizar(texto), e = extrair(texto), iso = (x: unknown) => String(x).split("/").reverse().join("-");
  if (!texto.trim()) return { codigo: "resposta_vazia", orientacao: "Escreva a resposta ao cliente." };
  const alheia = c.sobreTerceiro ? numeroDeTerceiro(texto) : null;
  if (alheia) return { codigo: "dado_de_terceiro", orientacao: `"${alheia}" liga um número a outra pessoa, ou não diz de quem ele é. Retire esse número da parte sobre ela e diga em 1 frase que não pode informar nada sobre o contrato dela. Se a pergunta também é sobre o contrato do próprio cliente, mantenha essa parte com os números e diga "no seu contrato".` };
  if (/\bregistros? \w+_|\w+_\w+|\bfaq\b|<\/?\w+>/.test(t)) return { codigo: "termo_interno", orientacao: "Não cite ids, campos nem nomes internos." };
  const ids = s.registros.map((i) => i.replace(/[[\]]/g, "").split(".")[0]!), errados = ids.filter((i) => !registros.has(i));
  if (errados.length) return { codigo: "registro_inexistente", orientacao: `Registro inexistente: ${errados.join(", ")}. Use só ids da lista.` };
  // Parcela ou cláusula citada no texto, pela data ou pelo número, conta como registro usado.
  const noTexto = [...registros].filter(([k, r]) => { const m = /^(parcela|clausula)_(\d+)$/.exec(k); return m && (new RegExp(`\\b${m[1]} (?:de numero |numero |n[o.]* )?${m[2]}\\b`).test(t) || r.vencimento && e.datas.includes(iso(r.vencimento))); }).map(([k]) => k);
  const base = ["hoje", "encaminhamento", "condicoes", "posicao_hoje", "quitacao_hoje", ...[...registros.keys()].filter((k) => /^(?:calculo|fato|limite)_/.test(k))].filter((k) => registros.has(k)), citados = [...new Set([...ids, ...noTexto, ...base])];
  const f = citados.reduce((x, id) => { const n = /_(\d+)$/.exec(id); if (n) x.nums.add(Number(n[1])); return fatos(registros.get(id), x); }, novosFatos()), dito = ditos(c.cliente, String(registros.get("hoje")?.data));
  const mesEm = (m: string, x: Fatos) => m[0] === "*" ? [...x.meses].some((y) => y.slice(-2) === m.slice(-2)) : x.meses.has(m) || x.meses.has(`*${m.slice(4)}`);
  const atendimento = atendimentoDe(s, c), { vai } = atendimento;
  for (const frase of partir(texto)) {
    const x = extrair(frase), n = normalizar(frase), citaCliente = NEGA.test(n) || RELATO.test(n) || frase.endsWith("?");
    const fora = [...x.datas.filter((d) => !f.datas.has(d) && !(citaCliente && disse(dito, d))), ...x.meses.filter((m) => !mesEm(m, f) && !(citaCliente && mesEm(m, dito))), ...x.nums.filter((v) => !tem(f, v) && !(citaCliente && tem(dito, v)))];
    if (fora.length) return { codigo: "numero_sem_registro", orientacao: `Sem registro: ${fora.join(", ")}. Declare o registro de onde veio, peça o cálculo ou retire. Você não faz contas.` };
    if (frase.endsWith("?")) continue;
    const acao = { codigo: "acao_ou_politica_sem_registro", orientacao: "Não diga o que o banco ou uma pessoa faz, pede ou vai fazer, nem que você fez algo. Fale só do que consta e do que você não consegue fazer. O sistema acrescenta o encaminhamento." };
    if (POLITICA.test(n) && !/\b(?:nao|nem) (?:\w+ )?(?:sei|consigo|tenho|posso|consta)\b/.test(n)) return acao;
    if (FUTURO_NOSSO.test(n) && !EXPLICAR.test(n) || FIZ.test(n) && !NEGA.test(n)) return acao;
    const canal = [...n.matchAll(CANAL)].map((m) => m[0]).find((k) => !normalizar(c.cliente).includes(k) && !citados.some((id) => (id !== "fato_sem_dado" || NEGA.test(n)) && normalizar(JSON.stringify(registros.get(id))).includes(k)));
    if (canal) return { codigo: "canal_sem_registro", orientacao: `O canal "${canal}" não consta nos registros. Tire essa parte.` };
    if (/\bem aberto\b|\batrasad[ao]\b/.test(n) && !NEGA.test(n) && !HIPOTESE.test(n) && !RELATO.test(n) && ![...registros.values()].some((r) => r.situacao === "em_aberto")) return { codigo: "estado_sem_registro", orientacao: "Nenhuma parcela consta em aberto ou atrasada. A que não foi paga ainda vai vencer." };
    if (/\b(?:em analise|sendo (?:analisad|avaliad|conferid|tratad|verificad)\w+|ja (?:esta(?:o|mos)? )?(?:analis|avali|verific)\w+)\b/.test(n) && !NEGA.test(n)) return { codigo: "andamento_sem_registro", orientacao: "Só consta que o caso foi encaminhado, e não que está em análise. Diga encaminhado." };
    // Regra que proíbe algo precisa de cláusula.
    if (/\b(?:contrato|banco|regra|sistema) (?:nao|so) (?:permite|autoriza|preve|deixa|aceita)|\b(?:nao e permitid|e proibid)|\bso (?:o |a )?(?:voce|propri[oa]|titular|client\w+)\b.{0,25}\bpod/.test(n) && !ids.some((k) => k.startsWith("clausula_"))) return { codigo: "acao_ou_politica_sem_registro", orientacao: "Nenhuma cláusula citada proíbe isso. Diga só que você não faz por aqui e que a regra não consta." };
    // Só o servidor encaminha. A IA não afirma o que não aconteceu nem nega o que vai acontecer.
    if (!c.encaminhado && oracoes(frase).some(dizQueEncaminhou)) return { codigo: "encaminhamento_sem_registro", orientacao: "Nenhum encaminhamento nem protocolo consta nesta conversa. Tire essa parte: se for o caso, o sistema encaminha e avisa." };
    if (vai && oracoes(frase).some(negaEncaminhar)) return { codigo: "encaminhamento_negado", orientacao: "O sistema encaminha este caso. Não diga que não consegue encaminhar." };
    if (/\bsistema (?:vai|ira|deve|pode|podera)\b/.test(n)) return acao;
    // Última rede: compromisso do atendimento que nenhum evento do servidor sustenta. A negativa honesta passa.
    if (oracoes(frase).some((o) => { const p = normalizar(o); return promete(o) || DESFECHO.test(p) && !NEGA.test(p) && !RELATO.test(p) && !/\b(?:clausula|contrato|se|caso)\b/.test(p); })) return { codigo: "promessa_sem_evento", orientacao: "Não existe acompanhamento, aviso, retorno, prazo de resposta nem resolução registrados. Tire essa parte e fale só do contrato." };
    if (atendimentoSemRespaldo(frase, atendimento)) return { codigo: "atendimento_sem_registro", orientacao: `Nenhum registro sustenta o que "${frase}" diz do atendimento, do andamento ou do que o cliente deve fazer. Tire essa parte. Dizer que algo não consta, ou que você não consegue confirmar, pode.` };
    // Afirmar que algo foi pago ou desfeito exige parcela com esse registro.
    for (const parte of n.split(/, |; | mas | porem | enquanto | e (?=o |a |as |os |ainda )/)) if (PAGO.test(parte) && !NEGA.test(parte) && !HIPOTESE.test(parte)) {
      const y = extrair(parte), daParte = [...registros].filter(([k, r]) => /^parcela_/.test(k) && (r.vencimento && y.datas.includes(iso(r.vencimento)) || new RegExp(`\\bparcela ${k.slice(8)}\\b`).test(parte))).map(([, r]) => r);
      const provado = daParte.length ? daParte.every((r) => r.situacao === "paga") : [...registros].some(([k, r]) => /^parcela_/.test(k) && r.situacao === "paga") && !/\b(?:contrato|emprestimo|divida)\b.{0,25}\b(?:quitad|cancelad|pago)|\b(?:cancelad|estornad|devolvid)/.test(parte);
      if (!provado) return { codigo: "pagamento_sem_registro", orientacao: "Os registros não mostram esse pagamento, desconto, quitação ou devolução. Diga o que consta, sem confirmar." };
    }
  }
  const solto = incoerente(partir(texto), registros); if (solto) return solto;
  const comparada = comparacaoTrocada(s, registros); if (comparada) return comparada;
  const trocado = conceitoTrocado(s, citados, registros); if (trocado) return trocado;
  // "Mais barato" ou "a menos" entre 2 datas favorece a de menor desembolso.
  for (const n of partir(texto).map(normalizar)) for (const { v, pos } of extrair(n).valores) {
    const antes = n.slice(0, pos), cita = (d: string) => d === String(registros.get("hoje")?.data) ? /\bhoje\b/.test(antes) : antes.includes(d) || antes.includes(MESES[Number(d.slice(3, 5)) - 1]!);
    if (!/^r\$ ?[\d.,]+ (?:mais barato|a menos)/.test(n.slice(pos)) || /\b(?:em vez|do que|contra)\b/.test(antes)) continue;
    const r = citados.map((k) => registros.get(k)!).find((x) => x.diferenca_de_desembolso === v && x.maior_desembolso), maior = String(r?.maior_desembolso), menor = String(r?.menor_desembolso ?? (r?.data === maior ? registros.get("hoje")?.data : r?.data));
    if (r && cita(maior) && !cita(menor)) return { codigo: "data_trocada", orientacao: `O menor desembolso é quitar em ${menor}; em ${maior}, sai mais caro.` };
  }
  return outroEvento(s, registros, citados, noTexto);
}

/** Rede da última tentativa: sai só a frase sobre o atendimento que nada sustenta, e o que ficar passa pela mesma conferência. null = não resolveu. */
export function semFraseBarrada(s: Saida, c: Contexto): Saida | null {
  const texto = semAtendimento(s.resposta, atendimentoDe(s, c)), novo = ENCAMINHA.has(s.situacao) && !c.encaminhado, protocolo = c.registros.get("encaminhamento")?.protocolo;
  if (texto === s.resposta) return null;
  // Sobrou só cortesia: entra o que o servidor sabe do encaminhamento. No encaminhamento novo, o aviso já diz.
  const limpa = { ...s, resposta: !novo && soCortesia(texto) ? `${texto} ${fraseDoAtendimento(protocolo ? String(protocolo) : null)}`.trim() : texto };
  return !limpa.resposta || !conferir(limpa, c) ? limpa : null;
}

type Mencao = { forma: "nome" | "numero" | "vencimento" | "mes_desconto" | "dia_desconto" | "retomada"; pos: number; fim: number; de: Set<string> };
const ANO = "(?: (?:de |do ano de )?(\\d{4}))?", MES = `(${MESES.join("|")})`;
/** Menções a parcelas e descontos na frase, cada uma com os registros a que pode se referir. "A de março" é parcela; "o de março", desconto. */
function mencoes(n: string, registros: Registros): Mencao[] {
  const ps = [...registros].filter(([k]) => /^parcela_/.test(k)), achadas: Mencao[] = [];
  const venc = (r: Record<string, unknown>) => String(r.vencimento), mesDesc = (r: Record<string, unknown>) => String(r.mes_do_desconto ?? r.mes_do_beneficio_pela_regra), diaDesc = (r: Record<string, unknown>) => /\d\d\/\d\d\/\d{4}/.exec(String(r.relacao ?? ""))?.[0];
  const quais = (f: (r: Record<string, unknown>) => boolean) => new Set(ps.filter(([, r]) => f(r)).map(([k]) => k));
  const por = (forma: Mencao["forma"], m: RegExpMatchArray, de: Set<string>) => { if (de.size) achadas.push({ forma, pos: m.index!, fim: m.index! + m[0].length, de }); };
  const mesDe = (texto: string, mes: string, ano?: string) => Number(texto.split("/")[0]) === MESES.indexOf(mes) + 1 && (!ano || texto.endsWith(ano));
  for (const m of n.matchAll(new RegExp(`\\b(?:parcela (?:de |do mes de )|a de )${MES}${ANO}\\b`, "g"))) por("nome", m, quais((r) => mesDe(venc(r).slice(3), m[1]!, m[2])));
  for (const m of n.matchAll(/\bparcela (?:de numero |numero |n[o.º°]* ?)?(\d{1,3})\b(?!\/)/g)) por("numero", m, quais((r) => r.numero === Number(m[1])));
  for (const m of n.matchAll(new RegExp(`\\b(?:descontos? (?:previsto |realizado |feito )?(?:de |em )|beneficio (?:do mes )?(?:de |em )|o de )${MES}${ANO}\\b`, "g"))) por("mes_desconto", m, quais((r) => mesDe(mesDesc(r), m[1]!, m[2])));
  for (const m of n.matchAll(/\b\d\d\/\d\d\/\d{4}\b/g)) { por("vencimento", m, quais((r) => venc(r) === m[0])); por("dia_desconto", m, quais((r) => diaDesc(r) === m[0])); }
  return achadas.sort((a, b) => a.pos - b.pos);
}
/** Dados que existem, mas são de parcelas diferentes, ligados na mesma oração. */
function incoerente(frases: string[], registros: Registros): Problema | null {
  const hoje = String(registros.get("hoje")?.data).split("/").reverse().join("-"), dia = (k: string) => Math.abs(Date.parse(String(registros.get(k)!.vencimento).split("/").reverse().join("-")) - Date.parse(hoje)) / 86_400_000;
  const certo = (ks: Iterable<string>) => [...ks].sort((a, b) => dia(a) - dia(b)).slice(0, 2).map((k) => { const r = registros.get(k)!; return `${r.nome}: vence em ${r.vencimento}, ${r.relacao ?? "sem registro de desconto"}`; }).join("; ");
  let ultima: Mencao[] = [];
  for (const frase of frases) {
    const n = normalizar(frase), ms = mencoes(n, registros), antes = ultima; ultima = ms.length ? ms : antes;
    if (frase.endsWith("?")) continue;
    // "Ele" e "esse desconto" retomam o desconto da frase anterior; "ela" e "essa parcela", a parcela.
    const pron = /^(?:(ele|esse desconto|este desconto)|(ela|essa parcela|esta parcela))\b/.exec(n), dono = pron && antes.filter((m) => /desconto/.test(m.forma) === !!pron[1]).at(-1);
    if (pron && dono && ms.length) ms.unshift({ forma: "retomada", pos: 0, fim: pron[0].length, de: dono.de });
    for (let i = 1; i < ms.length; i++) {
      const a = ms[i - 1]!, b = ms[i]!, meio = n.slice(a.fim, b.pos);
      // Outra oração, negação ou outro assunto entre as 2: não estão ligadas.
      if (a.forma === b.forma || meio.length > 90 || /[;:.]|\b(?:nao|nem|mas|enquanto|outr\w+|proxim\w+|seguinte|anterior|antes|depois|ate|desde|hoje|quit\w+|antecip\w+|adiant\w+|simul\w+|tambem|ja)\b|(?:^|[ ,])e (?:[oa]s? |ainda |em |tem )(?!descontos? d(?:ela|essa|esta))/.test(meio) || /(?:^|, | e )(?:[oa]|em)?\s*$/.test(meio) && !/venc|pag|previst|desc|sai|refer/.test(meio)) continue;
      if (![...a.de].some((k) => b.de.has(k))) return { codigo: "dados_de_parcelas_diferentes", orientacao: `"${n.slice(a.pos, a.fim)}" e "${n.slice(b.pos, b.fim)}" não são da mesma parcela. O nome da parcela é o mês do vencimento. Certo: ${certo(new Set([...a.de, ...b.de]))}.` };
    }
    // Situação dita na oração: paga, não paga ou desconto que já saiu.
    for (const parte of n.split(/, |; | mas | porem | enquanto | e (?=o |a |as |os |ainda )/)) {
      let alvo: Set<string> | null = null;
      for (const m of mencoes(parte, registros)) { const novo: Set<string> = alvo ? new Set([...alvo].filter((k) => m.de.has(k))) : m.de; if (novo.size) alvo = novo; }
      if (!alvo || HIPOTESE.test(parte)) continue;
      // Mês sem ano: vale a ocorrência mais perto de hoje, se estiver a até 2 meses.
      const perto = [...alvo].sort((a, b) => dia(a) - dia(b)), ks = perto.length > 1 && dia(perto[0]!) < 62 ? [perto[0]!] : perto, paga = (k: string) => registros.get(k)!.situacao === "paga";
      const nega = /\bnao (?:\w+ ){0,4}(?:pag[ao]|quitad[ao])\b/.test(parte) || /\bem aberto\b/.test(parte) && !NEGA.test(parte), saiu = /\b(?:saiu|sairam|(?:foi|foram) (?:pag|descontad)\w+|(?:esta|consta) (?:como )?paga|pagou)\b/.test(parte) && !NEGA.test(parte);
      if (nega && ks.every(paga) || saiu && !ks.some(paga) && !RELATO.test(n)) return { codigo: "situacao_de_outra_parcela", orientacao: `A situação dita não é a do registro. Certo: ${certo(ks)}.` };
    }
  }
  return null;
}

/** A parcela citada precisa ser a da pergunta: mesmo tipo de evento, mês, ano e tempo. */
function outroEvento(s: Saida, registros: Registros, citados: string[], noTexto: string[]): Problema | null {
  const d = s.entendi, todas = [...registros].filter(([k]) => /^parcela_\d/.test(k)).map(([, p]) => p as unknown as Parcela);
  // Ele conta como feito algo que os registros não confirmam: a diferença é o próprio relato, e não erro da resposta.
  if (s.situacao === "relato_diverge") return null;
  if (!d.mes || d.evento === "nenhum" || d.ambiguo || !todas.length) return null;
  const quando = (p: Parcela) => (d.evento === "desconto" ? p.mes_do_desconto : p.vencimento.slice(3)).split("/").map(Number) as [number, number];
  let alvo = todas.filter((p) => quando(p)[0] === d.mes && (!d.ano || quando(p)[1] === d.ano));
  if (d.tempo === "futuro") alvo = alvo.filter((p) => p.situacao !== "paga").slice(0, 1);
  if (d.tempo === "passado") alvo = alvo.filter((p) => p.situacao === "paga").slice(-1);
  if (!alvo.length) return null;
  const certos = alvo.map((p) => `parcela_${p.numero}`), ditas = noTexto.filter((k) => k.startsWith("parcela_"));
  if (certos.some((k) => (ditas.length ? ditas : citados).includes(k))) return null;
  // Citar o desconto pelo dia ou pelo mês também é citar o registro certo.
  if (mencoes(normalizar(s.resposta), registros).some((m) => certos.some((k) => m.de.has(k)))) return null;
  return { codigo: "evento_trocado", orientacao: `Pelo que você entendeu (${d.evento}, mês ${d.mes}, ${d.ano || "sem ano"}, ${d.tempo}), o registro certo é ${certos.join(" ou ")}.` };
}

/** Datas da antecipação garantidas pelo servidor: mês inicial das parcelas e novo fim do contrato. Só troca a data errada; o resto da frase fica. */
export function garantirDatas(s: Saida, registros: Registros, fala: string): Saida {
  const fim = new Map<number, string>();
  for (const [k, r] of registros) if ((/^antecipar_\d+$/.test(k) || r.operacao === "antecipar_ultimas") && r.novo_vencimento_final) fim.set(Number(r.quantidade_parcelas_antecipadas), String(r.novo_vencimento_final));
  if (!fim.size) return s;
  const M = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"], MES = M.join("|");
  // Mês contado desde o ano 0, para somar e comparar.
  const conta = (m: string, a: string) => Number(a) * 12 + M.indexOf(m), daData = (d: string) => { const [, m, a] = d.split("/").map(Number) as [number, number, number]; return a * 12 + m - 1; }, nome = (x: number) => `${M[x % 12]} de ${Math.floor(x / 12)}`;
  const [n0, f0] = [...fim][0]!, ultima = daData(f0) + n0, primeira = ultima - (n0 + Number([...registros.values()].find((r) => Number(r.quantidade_parcelas_antecipadas) === n0)!.quantidade_parcelas_que_continuam)) + 1;
  const unica = (t: string) => { const q = [...new Set(quantidades(normalizar(t).replace(/\ba ultima(?: parcela)? (?=em\b|venc|passa|fica|sera|seria|continua|que (?:fica|resta|continua))/g, "o fim ")).map((x) => x.n).filter((n) => fim.has(n)))]; return q.length === 1 ? q[0]! : q.length ? 0 : null; };
  let n = unica(fala) ?? 0, resposta = s.resposta;
  for (const frase of partir(s.resposta)) {
    n = unica(frase) ?? n;
    if (!n || !SOBRE_ANTECIPAR.test(normalizar(`${fala} ${s.resposta}`))) continue;
    let nova = frase.replace(new RegExp(`\\b(${MES})(?: de (20\\d\\d))?( (?:a|à|até)(?: a| à)?(?: parcela)?(?: de)? )(${MES}) de (20\\d\\d)`, "g"), (x, m1: string, a1: string | undefined, meio: string, m2: string, a2: string) => {
      const ate = conta(m2, a2), de = conta(m1, a1 ?? a2), certo = ate === ultima ? ultima - n + 1 : ate === ultima - n ? primeira : de;
      return de === certo || de === primeira && ate === ultima ? x : `${nome(certo)}${meio}${m2} de ${a2}`;
    });
    nova = nova.replace(/\b(\d\d)\/(\d\d\/20\d\d)( (?:a|à|até) )(\d\d\/\d\d\/20\d\d)/g, (x, dia: string, _r: string, meio: string, d2: string) => {
      const de = daData(x.slice(0, 10)), ate = daData(d2), certo = ate === ultima ? ultima - n + 1 : ate === ultima - n ? primeira : de;
      return de === certo || de === primeira && ate === ultima ? x : `${dia}/${String(certo % 12 + 1).padStart(2, "0")}/${Math.floor(certo / 12)}${meio}${d2}`;
    });
    nova = nova.replace(/((?:termin\w*|\bfim\b|venciment\w*|última|prazo)[^.;,]{0,45}?)(\d\d\/\d\d\/20\d\d)/gi, (x, antes: string, d: string) => daData(d) === ultima || daData(d) === ultima - n || !d.startsWith(fim.get(n)!.slice(0, 2)) || daData(d) < primeira ? x : antes + fim.get(n)!);
    if (nova !== frase) resposta = resposta.replace(frase, () => nova);
  }
  return resposta === s.resposta ? s : { ...s, resposta };
}
