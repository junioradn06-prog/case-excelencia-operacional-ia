// Regras de negócio: transforma os registros em fatos prontos. Tudo o que dá para calcular é calculado aqui, não pela IA.
import { fonte, type FonteDeDados } from "./consulta.ts";
import type { IdCliente } from "./tipos.ts";

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
export const data = (iso: string) => iso.split("-").reverse().join("/");
export const nomeMes = (iso: string) => MESES[Number(iso.slice(5, 7)) - 1]!;
const mesAno = (iso: string) => `${nomeMes(iso)} de ${iso.slice(0, 4)}`;
export const reais = (v: number) => `R$ ${v.toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
const porcento = (v: number) => `${v.toFixed(2).replace(".", ",")}%`;
const mesAnterior = (iso: string) => { const [a, m] = iso.split("-").map(Number); return m === 1 ? `${a! - 1}-12` : `${a}-${String(m! - 1).padStart(2, "0")}`; };
const soma = (v: number[]) => Math.round(v.reduce((s, x) => s + x, 0) * 100) / 100;

/** Um fato confirmado. `rotulo` aparece nos Bastidores; `texto` vai para a IA; `curto` é a versão dos Bastidores, quando o texto é longo. */
export type Fato = { id: string; rotulo: string; texto: string; curto?: string };
/** Textos usados para conferir números. O calendário fica fora: ele tem todos os números de 1 ao total. */
export const textoDosFatos = (c: Pick<Caso, "fatos">) => c.fatos.filter((f) => f.id !== "calendario").map((f) => f.texto).join("\n");
/** Um desconto no benefício, já ligado à parcela que ele paga. */
export type Evento = { mes: string; data: string | null; situacao: "realizado" | "previsto"; valor: string; parcela: number; mesParcela: string; vencimento: string };
export type Andamento = { total: number; pagas: number; restantes: number; percentual: string; metade: number; passouDaMetade: boolean; faltamParaMetade: number; valorPago: string; valorRestante: string; /** Pagas e restantes antes e depois de cada desconto conhecido. */ evolucao: { pagas: number; restantes: number }[]; /** Descontos que ainda vão sair, por ano. */ porAno: [string, number][]; /** Parcelas que ainda faltam, por ano de vencimento. */ porVencimento: [string, number][] };
export type Caso = {
  id: IdCliente; nome: string; hoje: string; produto: string; valorParcela: string; diaVencimento: number; temDocumento: boolean;
  andamento: Andamento | null; fim: string | null; ultimoDesconto: string | null; eventos: Evento[];
  /** Mês e situação de cada parcela conhecida. */
  parcelas: { numero: number | null; mes: string; vencimento: string; valor: string; situacao: "paga" | "a_vencer" | "em_aberto" }[];
  fatos: Fato[]; resumo: string;
};

export function montarCaso(id: IdCliente, f: FonteDeDados = fonte): Caso {
  const r = f.cliente(id), hoje = f.hoje(), c = r.contrato, total = c.parcelas_total;
  const pagas = r.parcelas.filter((p) => p.situacao === "paga"), faltam = r.parcelas.filter((p) => p.situacao !== "paga");
  // Só há andamento quando o contrato completo é conhecido.
  const andamento: Andamento | null = total && r.parcelas.length === total ? {
    total, pagas: pagas.length, restantes: total - pagas.length, percentual: porcento((100 * pagas.length) / total),
    metade: Math.ceil(total / 2), passouDaMetade: pagas.length > total / 2, faltamParaMetade: Math.max(0, Math.ceil(total / 2) - pagas.length),
    valorPago: reais(soma(pagas.map((p) => p.valor))), valorRestante: reais(soma(faltam.map((p) => p.valor))),
    evolucao: [-1, 0, ...r.descontos.filter((d) => d.situacao === "previsto").map((_, i) => i + 1)].map((k) => ({ pagas: pagas.length + k, restantes: total - pagas.length - k })),
    porAno: Object.entries(faltam.reduce<Record<string, number>>((o, p) => { const ano = mesAnterior(p.vencimento).slice(0, 4); o[ano] = (o[ano] ?? 0) + 1; return o; }, {})), porVencimento: [],
  } : null;
  if (andamento) andamento.porVencimento = Object.entries(faltam.reduce<Record<string, number>>((o, p) => { const ano = p.vencimento.slice(0, 4); o[ano] = (o[ano] ?? 0) + 1; return o; }, {}));
  const diasAte = (iso: string) => Math.round((Date.parse(iso) - Date.parse(hoje)) / 86_400_000);
  const ultima = andamento ? r.parcelas.at(-1)! : null;
  const eventos: Evento[] = r.descontos.map((d) => {
    const p = r.parcelas.find((x) => x.numero === d.parcela);
    if (!p || d.mes !== mesAnterior(p.vencimento)) throw new Error("desconto_sem_parcela");
    if ((d.situacao === "realizado") !== (p.situacao === "paga")) throw new Error("desconto_e_parcela_divergem");
    return { mes: nomeMes(d.mes), data: d.data && data(d.data), situacao: d.situacao as Evento["situacao"], valor: reais(p.valor), parcela: d.parcela, mesParcela: nomeMes(p.vencimento), vencimento: data(p.vencimento) };
  });

  const fatos: Fato[] = [], fato = (idf: string, rotulo: string, texto: string, curto?: string) => fatos.push({ id: idf, rotulo, texto, ...(curto ? { curto } : {}) });
  if (andamento && ultima) {
    const a = andamento, ultimoDesconto = mesAno(mesAnterior(ultima.vencimento));
    fato("contrato", "Contrato", `${c.produto}, ${a.total} parcelas de ${reais(c.valor_parcela)}. O valor da parcela é fixo e não muda.`);
    fato("pagas", "Parcelas pagas", `${a.pagas} parcelas pagas, que somam ${a.valorPago}.`);
    fato("restantes", "Parcelas restantes", `Faltam ${a.restantes} parcelas, que somam ${a.valorRestante}. É a soma das parcelas como estão no contrato, que já incluem os juros; não é o valor para quitar. São as de número ${faltam[0]!.numero} a ${ultima.numero}, contando as duas.`);
    fato("metade", "Andamento do contrato", `${a.percentual} das parcelas pagas. A metade são ${a.metade} parcelas. ${a.passouDaMetade ? "Já passou da metade." : a.faltamParaMetade ? `AINDA NÃO chegou à metade: faltam ${a.faltamParaMetade} parcelas para chegar.` : "Está exatamente na metade."}`);
    fato("fim", "Fim do contrato", `A última parcela vence em ${data(ultima.vencimento)}. O último desconto sai do benefício em ${ultimoDesconto}. Depois disso não há mais parcela.`);
    const prox = r.descontos.find((d) => d.situacao === "previsto" && d.data), antes = r.descontos.filter((d) => d.situacao === "realizado" && d.data).at(-1), meses = (Number(ultima.vencimento.slice(0, 4)) - Number(hoje.slice(0, 4))) * 12 + Number(ultima.vencimento.slice(5, 7)) - 1 - Number(hoje.slice(5, 7));
    const anos = Math.floor(meses / 12), resto = meses % 12;
    fato("contagem_dias", "Quanto tempo falta", `Contando de hoje, ${data(hoje)}: ${prox && antes ? `do desconto de ${data(antes.data!)} ao de ${data(prox.data!)} são ${diasAte(prox.data!) - diasAte(antes.data!)} dias; ` : ""}${prox ? `faltam ${diasAte(prox.data!)} dias para o próximo desconto, em ${data(prox.data!)}; ` : ""}faltam ${diasAte(faltam[0]!.vencimento)} dias para o próximo vencimento, em ${data(faltam[0]!.vencimento)}; faltam ${meses} meses para o mês do último desconto${anos ? `, ou ${anos} ${anos > 1 ? "anos" : "ano"}${resto ? ` e ${resto} ${resto > 1 ? "meses" : "mês"}` : ""}` : ""}.`);
    for (const e of eventos) {
      const quando = e.data ? `no dia ${e.data}` : "com dia ainda NÃO INFORMADO";
      fato(`desconto_${e.mes}`, `Desconto de ${e.mes}`, e.situacao === "realizado"
        ? `Dinheiro que saiu do benefício em ${e.mes}: ${e.valor}, ${quando}. JÁ REALIZADO. Pagou a parcela de ${e.mesParcela} de ${e.vencimento.slice(-4)}, nº ${e.parcela}, que vence em ${e.vencimento} e está PAGA.`
        : `Dinheiro que vai sair do benefício em ${e.mes}: ${e.valor}, ${quando}. PREVISTO, ainda não saiu. Vai pagar a parcela de ${e.mesParcela} de ${e.vencimento.slice(-4)}, nº ${e.parcela}, que vence em ${e.vencimento} e ainda NÃO está paga.`);
    }
    const passos = eventos.map((e, i) => ({ e, x: a.evolucao[i + a.evolucao.length - eventos.length]! }));
    fato("evolucao", "Contagem mês a mês", `Antes do desconto de ${nomeMes(r.descontos.filter((d) => d.situacao === "realizado").at(-1)!.mes)} eram ${a.evolucao[0]!.pagas} pagas e faltavam ${a.evolucao[0]!.restantes}. Hoje são ${a.pagas} pagas e faltam ${a.restantes}. ${passos.filter((s) => s.e.situacao === "previsto").map((s) => `Depois do desconto de ${s.e.mes}, serão ${s.x.pagas} pagas e vão faltar ${s.x.restantes}.`).join(" ")} Cada desconto diminui 1 na conta do que falta.`);
    fato("por_ano", "Descontos por ano", `Descontos que ainda vão sair do benefício: ${a.porAno.map(([ano, q]) => `${q} em ${ano}`).join(", ")}. Total: ${a.restantes}. Parcelas que ainda faltam, por ano de vencimento: ${a.porVencimento.map(([ano, q]) => `${q} em ${ano}`).join(", ")}. Total: ${a.restantes}.`);
    const porAnoTodas = [...new Set(r.parcelas.map((p) => p.vencimento.slice(0, 4)))].map((ano) => `${r.parcelas.filter((p) => p.vencimento.startsWith(ano)).length} em ${ano}`).join(", ");
    fato("calendario", "Número e mês de cada parcela", `Número, vencimento e mês em que o dinheiro sai do benefício. ${r.parcelas.map((p) => `Nº ${p.numero}: ${data(p.vencimento)}, sai em ${mesAno(mesAnterior(p.vencimento))}${p.situacao === "paga" ? "" : a.total - p.numero! > 1 ? `, depois dela faltam ${a.total - p.numero!}` : a.total === p.numero ? ", depois dela não falta nenhuma" : ", depois dela falta 1"}`).join("; ")}. Todas as parcelas do contrato, pagas ou não, por ano de vencimento: ${porAnoTodas}. As de número 1 a ${a.pagas} estão pagas; as outras ainda não.`,
      `Da nº 1, com vencimento em ${data(r.parcelas[0]!.vencimento)}, à nº ${ultima.numero}, em ${data(ultima.vencimento)}. As de nº 1 a ${a.pagas} estão pagas.`);
    fato("somas", "Somas de parcelas", `Somas prontas de parcelas ou descontos: ${Array.from({ length: 11 }, (_, i) => i + 2).map((q) => `${q} = ${reais(Math.round(q * c.valor_parcela * 100) / 100)}`).join("; ")}. Contrato inteiro, ${a.total} parcelas = ${reais(soma(r.parcelas.map((p) => p.valor)))}.`);
    fato("proximos", "Descontos seguintes", `Depois de ${eventos.at(-1)!.mes}, continua 1 desconto de ${reais(c.valor_parcela)} por mês, sempre pagando a parcela do mês seguinte, até ${ultimoDesconto}. Os dias ainda não foram informados.`);
  }
  if (!andamento) fato("contrato", "Contrato", `Consta um ${c.produto.toLowerCase().replace("inss", "INSS")} em nome deste cliente, com parcela de ${reais(c.valor_parcela)}. Os demais dados do contrato não estão disponíveis aqui.`);
  for (const p of r.parcelas.filter((x) => x.situacao === "em_aberto")) {
    const dias = Math.round((Date.parse(hoje) - Date.parse(p.vencimento)) / 86_400_000);
    fato("parcela_aberta", "Parcela em aberto", `Parcela de ${nomeMes(p.vencimento)}: ${reais(p.valor)}, venceu em ${data(p.vencimento)}, há ${dias} dias. Consta EM ABERTO, ou seja, NÃO consta como paga.`);
    fato("sem_registro", "Registro de pagamento", `Desconto e pagamento dessa parcela: NÃO CONFIRMADOS. Nenhum registro foi encontrado. ${reais(p.valor)} é o valor contratado da parcela, não a prova de que o desconto saiu. A falta de registro também não prova que o desconto não aconteceu, e o motivo dela é DESCONHECIDO.`);
  }
  fato("regra", "Regra do consignado", `Neste contrato, o valor é descontado direto do benefício do INSS. A parcela que vence no dia ${c.dia_vencimento} é descontada no benefício do mês anterior.`);
  if (c.documento_no_aplicativo) fato("documento", "Documento do contrato", "O contrato está no aplicativo, no botão Ver contrato, com as condições e as cláusulas.");
  else fato("documento", "Documento do contrato", "O documento do contrato deste cliente NÃO está no aplicativo. Não há botão para abrir.");
  fato("pessoa", "Falar com uma pessoa", "Na tela desta conversa há o botão \"Falar com uma pessoa\". Pedir por mensagem também funciona.");
  fato("sem_dado", "Informações que não constam", `Não constam: número do benefício, valor do benefício, outros contratos, dados de outras pessoas, descontos de outros bancos ou contratos, banco de origem, multa por atraso, telefones e outros canais, prazos de atendimento, documentos enviados pelo cliente${andamento ? "" : ", taxa de juros, CET, valor contratado, valor liberado, total de parcelas, quantas foram pagas, quantas faltam, data final, saldo, valor para quitar, próximos descontos e documento do contrato. As telas do aplicativo deste cliente também não mostram isso"}. Regras NÃO DISPONÍVEIS aqui, nem para confirmar nem para negar: se um familiar ou outra pessoa pode representar o cliente; onde e como acompanhar um pedido; quando e por qual meio haverá contato; se é para pagar ou esperar enquanto uma informação diferente não é conferida; funções do aplicativo que os registros não citam; outros procedimentos internos do banco.`);

  const realizado = eventos.filter((e) => e.situacao === "realizado").at(-1), previsto = eventos.find((e) => e.situacao === "previsto"), aberta = r.parcelas.find((p) => p.situacao === "em_aberto");
  return {
    id, nome: r.nome, hoje: data(hoje), produto: c.produto, valorParcela: reais(c.valor_parcela), diaVencimento: c.dia_vencimento, temDocumento: c.documento_no_aplicativo,
    andamento, fim: ultima && data(ultima.vencimento), ultimoDesconto: ultima && mesAno(mesAnterior(ultima.vencimento)), eventos, fatos,
    parcelas: r.parcelas.map((p) => ({ numero: p.numero, mes: nomeMes(p.vencimento), vencimento: data(p.vencimento), valor: reais(p.valor), situacao: p.situacao as Caso["parcelas"][number]["situacao"] })),
    resumo: aberta ? `Parcela de ${reais(aberta.valor)}, com vencimento em ${data(aberta.vencimento)}, em aberto e sem registro de desconto`
      : `Parcela de ${realizado!.mesParcela} paga pelo desconto de ${realizado!.data}; próximo desconto previsto para ${previsto!.data}, da parcela de ${previsto!.mesParcela}`,
  };
}
