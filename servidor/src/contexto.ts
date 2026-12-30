// Registros do cliente: tudo o que a IA pode citar. Cada um tem um id, que a IA declara e o servidor confere.
import completo from "../dados/contrato-maria.json" with { type: "json" };
import { FAQ } from "./base.ts";
import { registrosProntos, type LerValor } from "./calculos.ts";
import type { Caso } from "./caso.ts";
import type { Calculado, IdCliente } from "./tipos.ts";

export type Registros = Map<string, Record<string, unknown>>;
/** O contrato completo, quando existe. O de Paulo não existe no sistema: nada é estimado. */
export const contratoDe = (id: IdCliente): unknown => (id === "maria" ? completo : null);

/** Datas AAAA-MM-DD viram dd/mm/aaaa, como o cliente lê. */
export const legivel = (v: unknown): unknown => typeof v === "string" ? v.replace(/\b(\d{4})-(\d\d)-(\d\d)\b/g, "$3/$2/$1").replace(/\b(\d{4})-(\d\d)\b(?!-)/g, "$2/$1")
  : Array.isArray(v) ? v.map(legivel) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, legivel(x)])) : v;
type Linha = Record<string, unknown>;

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
/** "2027-01-08" ou "2027-01" → "janeiro de 2027". */
const mesAno = (iso: string) => `${MESES[Number(iso.slice(5, 7)) - 1]} de ${iso.slice(0, 4)}`;
/** Valor de um registro por "id.campo", para o servidor fazer a conta que a IA pediu. */
export const lerValor = (registros: Registros): LerValor => (ref) => {
  const [id, ...caminho] = ref.replace(/[[\]]/g, "").split("."), campo = caminho.at(-1) ?? "";
  const v = caminho.reduce<unknown>((x, k) => x && typeof x === "object" ? (x as Linha)[k] : undefined, registros.get(id!));
  if (/^(?:quantidade|numero|primeira|ultima|parcelas?_total|dia)/.test(campo)) return null;
  const n = typeof v === "number" ? v : typeof v === "string" && /^R\$ [\d.]+,\d\d$/.test(v) ? Number(v.slice(3).replace(/\./g, "").replace(",", ".")) : null;
  return n === null ? null : { v: Math.round(n * 100), un: /pct|percentual/.test(campo) ? "pontos_percentuais" : "reais" };
};

export function montarRegistros(caso: Caso, calculos: Calculado[] = [], protocolo: string | null = null): Registros {
  const r: Registros = new Map(), por = (id: string, v: unknown) => r.set(id, legivel(v) as Linha), c = contratoDe(caso.id) as typeof completo | null;
  por("hoje", { data: caso.hoje });
  if (c) {
    const { numero, ...condicoes } = c.condicoes, prontos = registrosProntos(c) as { posicao_hoje: Linha; quitacao_hoje: Linha; quitar_depois_comparado_com_hoje: Linha[]; antecipar_ultimas_parcelas_hoje: Linha[]; diferencas: Record<string, Linha> };
    // A relação entre os valores vai escrita: sem ela, a IA supõe que o contratado já inclui juros.
    por("condicoes", { ...condicoes, numero_do_contrato: numero, relacao_entre_os_valores: "Valor contratado = valor liberado + IOF. Não inclui juros. Os juros são cobrados ao longo do prazo, dentro das parcelas: soma de todas as parcelas = valor contratado + juros." });
    const numero0 = (n: unknown) => `parcela de ${mesAno(c.parcelas.find((p) => p.numero === n)!.vencimento)}`;
    por("posicao_hoje", prontos.posicao_hoje); por("quitacao_hoje", prontos.quitacao_hoje);
    // O nome da parcela é sempre o mês do vencimento, e a relação com o desconto vai escrita.
    for (const p of c.parcelas) {
      const dia = caso.eventos.find((x) => x.parcela === p.numero)?.data, paga = p.situacao === "paga", { numero: n, ...resto } = p;
      por(`parcela_${p.numero}`, { nome: `parcela de ${mesAno(p.vencimento)}`, numero: n, ...resto, relacao: `${paga ? "paga pelo" : "será paga pelo"} desconto de ${mesAno(p.mes_do_desconto)}, ${paga ? (dia ? `que saiu em ${dia}` : "que já saiu") : dia ? `previsto para ${dia}` : "previsto, sem dia informado"}` });
    }
    for (const q of prontos.quitar_depois_comparado_com_hoje) por(`quitar_${String(q.data).slice(0, 7)}`, q);
    for (const a of prontos.antecipar_ultimas_parcelas_hoje) por(`antecipar_${a.quantidade_parcelas_antecipadas}`, { ...a, nomes: `da ${numero0(a.primeira_parcela_antecipada)} à ${numero0(a.ultima_parcela_antecipada)}` });
    for (const [k, d] of Object.entries(prontos.diferencas)) por(`diferenca_${k}`, d);
    for (const k of c.clausulas) por(`clausula_${k.id}`, { titulo: k.titulo, texto: k.texto });
  } else for (const p of caso.parcelas) {
    const [, mes, ano] = p.vencimento.split("/").map(Number) as [number, number, number];
    por("parcela_aberta", { nome: `parcela de ${p.mes} de ${ano}`, ...p, numero: "não consta", mes_do_beneficio_pela_regra: mes === 1 ? `12/${ano - 1}` : `${String(mes - 1).padStart(2, "0")}/${ano}` });
  }
  // O contrato completo já traz o calendário e as somas; os demais fatos valem para os 2 clientes.
  for (const f of caso.fatos) if (!["calendario", "somas", "parcela_aberta"].includes(f.id)) por(`fato_${f.id}`, { texto: f.texto });
  for (const f of caso.fatos) if (f.id === "parcela_aberta") por("fato_parcela_aberta", { texto: f.texto });
  for (const a of FAQ) if ((a.precisa !== "documento" || caso.temDocumento) && (a.precisa !== "andamento" || caso.andamento)) por(`faq_${a.id}`, { titulo: a.titulo, resposta: a.resposta });
  for (const x of calculos) por(x.id, { ...x.registro, explicacao: x.explicacao });
  if (protocolo) por("encaminhamento", { protocolo, texto: `Este caso JÁ FOI ENCAMINHADO para uma pessoa. O número de protocolo é ${protocolo}, e o cliente o vê na tela. Não consta início de análise, resultado nem prazo.` });
  return r;
}

const celula = (v: unknown) => v === null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
/** Famílias iguais viram tabela: o nome dos campos aparece 1 vez, e o contexto fica menor. */
export function textoDosRegistros(r: Registros): string {
  const familias = new Map<string, [string, Linha][]>();
  for (const [id, v] of r) { const f = /^(parcela|quitar|antecipar)_\d/.exec(id)?.[1] ?? id; familias.set(f, [...(familias.get(f) ?? []), [id, v]]); }
  return [...familias].map(([f, linhas]) => linhas.length < 2 ? `[${linhas[0]![0]}] ${JSON.stringify(linhas[0]![1])}`
    : `Tabela ${f}. id|${Object.keys(linhas[0]![1]).join("|")}\n${linhas.map(([id, v]) => `${id}|${Object.values(v).map(celula).join("|")}`).join("\n")}`).join("\n");
}

const reais = (v: unknown) => `R$ ${Number(v).toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
/** Como cada registro aparece nos Bastidores. null: não é um dado do cliente. */
export function rotular(id: string, registros: Registros, caso: Caso): [string, string] | null {
  const v = registros.get(id); if (!v || id === "hoje" || id.startsWith("faq_")) return null;
  const n = id.split("_")[1];
  if (id.startsWith("calculo_")) return ["Cálculo do servidor", String(v.explicacao)];
  if (id.startsWith("fato_")) { const f = caso.fatos.find((x) => x.id === id.slice(5)); return f ? [f.rotulo, f.curto ?? f.texto] : null; }
  if (id === "encaminhamento") return ["Encaminhamento", `Registrado: ${v.protocolo}`];
  if (id === "condicoes") return ["Condições do contrato", `${v.parcelas_total} parcelas de ${reais(v.valor_parcela)}; contratado ${reais(v.valor_contratado)}, liberado ${reais(v.valor_liberado)}; juros de ${String(v.taxa_mes_pct).replace(".", ",")}% ao mês`];
  if (id === "posicao_hoje") return ["Posição de hoje", `${v.quantidade_parcelas_pagas} pagas, ${v.quantidade_parcelas_restantes} a vencer; total pago ${reais(v.total_pago)}`];
  if (id === "quitacao_hoje") return ["Quitação hoje", `${reais(v.valor_quitacao_hoje)}, economia de ${reais(v.economia_quitando_hoje)}`];
  if (id === "parcela_aberta") return ["Parcela em aberto", `${v.valor}, vencimento em ${v.vencimento}`];
  if (id.startsWith("parcela_")) return [`Parcela ${n}`, `${reais(v.valor)}, vence em ${v.vencimento}, desconto em ${v.mes_do_desconto}, ${String(v.situacao).replace("_", " ")}`];
  if (id.startsWith("quitar_")) return [`Quitação em ${v.data}`, `${reais(v.valor_quitacao)}`];
  if (id.startsWith("antecipar_")) return [`Antecipar ${n} hoje`, `${reais(v.valor_a_pagar_hoje)}, economia de ${reais(v.economia_antecipando_hoje)}`];
  if (id.startsWith("clausula_")) return [`Cláusula ${n}`, String(v.titulo)];
  if (id.startsWith("diferenca_")) return [`Diferença: ${id.slice(10).replaceAll("_", " ")}`, v.unidade === "reais" ? reais(v.diferenca) : `${String(v.diferenca).replace(".", ",")} ponto percentual`];
  return null;
}
