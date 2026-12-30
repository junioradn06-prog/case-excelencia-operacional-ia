// Motor de cálculos do contrato. A IA pede a operação; só este arquivo faz conta.
// Contas em centavos inteiros. Na saída, valores em reais com 2 casas (ex.: 3875.47), como em contrato-maria.json.
// Valor de quitação nunca é calculado aqui: vem do JSON gerado em Python com Decimal (dados/gerar_contrato_maria.py).

export type Operacao = "comparar_quitacao" | "quitar_em" | "antecipar_ultimas" | "somar_parcelas" | "diferenca" | "multiplicar" | "posicao_em";
export type Argumentos = { datas?: string[]; quantidade?: number; de?: number; ate?: number; campos?: string[] };
export type Resultado = { ok: true; registro: Record<string, unknown>; explicacao: string } | { ok: false; motivo: string };
export type ParcelaContrato = { numero: number; vencimento: string; mes_do_desconto: string; valor: number; juros: number; amortizacao: number; saldo_depois: number; situacao: string };
export type ContratoCompleto = {
  condicoes: { valor_contratado: number; valor_liberado: number; iof: number; outros_custos: number; valor_parcela: number; parcelas_total: number; taxa_mes_pct: number; taxa_ano_pct: number; cet_mes_pct: number; cet_ano_pct: number; ultima_parcela: string };
  parcelas: ParcelaContrato[];
  hoje: { data: string; valor_quitacao: number };
  antecipar_ultimas: { parcelas: number; paga_hoje: number }[];
  quitar_em: { data: string; valor: number }[];
};

/** Valor já registrado na conversa, lido por "id.campo". Em centavos ou centésimos de ponto. */
export type ValorRegistrado = { v: number; un: "reais" | "pontos_percentuais" };
export type LerValor = (ref: string) => ValorRegistrado | null;

export const OPERACOES: readonly Operacao[] = ["comparar_quitacao", "quitar_em", "antecipar_ultimas", "somar_parcelas", "diferenca", "multiplicar", "posicao_em"];

const cent = (reais: number): number => Math.round(reais * 100);
const reais = (centavos: number): number => centavos / 100;
const soma = (ns: number[]): number => ns.reduce((a, b) => a + b, 0);
const pct = (parte: number, todo: number): number => Math.round((parte * 1000) / todo) / 10;
const br = (centavos: number): string => {
  const a = Math.abs(centavos), i = String(Math.floor(a / 100)).replace(/\B(?=(\d{3})+$)/g, ".");
  return `R$ ${i},${String(a % 100).padStart(2, "0")}`;
};
const dbr = (d: string): string => d.split("-").reverse().join("/");
const plural = (n: number): string => (n === 1 ? "1 parcela" : `${n} parcelas`);
const inteiro = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n);
const nao = (motivo: string): Resultado => ({ ok: false, motivo });

function completo(c: unknown): c is ContratoCompleto {
  const x = c as Partial<ContratoCompleto> | null | undefined;
  return !!x && typeof x === "object" && !!x.condicoes && !!x.hoje && Array.isArray(x.parcelas) && x.parcelas.length > 0
    && Array.isArray(x.quitar_em) && Array.isArray(x.antecipar_ultimas);
}

/** Aceita "hoje", "AAAA-MM" (vira o vencimento daquele mês; o mês de hoje vira hoje) e "AAAA-MM-DD". */
function lerData(c: ContratoCompleto, v: unknown): { data: string } | { motivo: string } {
  const t = typeof v === "string" ? v.trim().toLowerCase() : "";
  if (t === "hoje") return { data: c.hoje.data };
  const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(t);
  const real = m && new Date(`${m[1]}-${m[2]}-${m[3] ?? "01"}T00:00:00Z`);
  if (!m || !real || Number.isNaN(real.getTime()) || real.toISOString().slice(0, 10) !== `${m[1]}-${m[2]}-${m[3] ?? "01"}`)
    return { motivo: "Data não reconhecida. Use \"hoje\", o mês (AAAA-MM) ou a data (AAAA-MM-DD)." };
  if (m[3]) return { data: t };
  if (t === c.hoje.data.slice(0, 7)) return { data: c.hoje.data };
  const p = c.parcelas.find((q) => q.vencimento.startsWith(t));
  return p ? { data: p.vencimento } : { motivo: `Não há parcela deste contrato com vencimento em ${t.slice(5)}/${t.slice(0, 4)}.` };
}

const abertas = (c: ContratoCompleto): ParcelaContrato[] => c.parcelas.filter((p) => p.situacao !== "paga");

type Quitacao = { data: string; valor: number; pagas: ParcelaContrato[]; restantes: ParcelaContrato[] };
/** Quitação numa data: hoje ou um vencimento futuro, com a parcela do dia já paga. */
function quitacao(c: ContratoCompleto, v: unknown): Quitacao | { motivo: string } {
  const l = lerData(c, v);
  if ("motivo" in l) return l;
  const { data } = l, ab = abertas(c), ultima = c.parcelas[c.parcelas.length - 1]!.vencimento;
  if (data < c.hoje.data) return { motivo: `A data ${dbr(data)} já passou. A quitação só é calculada a partir de hoje, ${dbr(c.hoje.data)}.` };
  if (data >= ultima) return { motivo: `Em ${dbr(ultima)} vence a última parcela. Dessa data em diante não há o que antecipar.` };
  const valor = data === c.hoje.data ? c.hoje.valor_quitacao : c.quitar_em.find((q) => q.data === data)?.valor;
  if (valor === undefined) {
    const s = c.quitar_em.map((q) => q.data);
    const perto = [c.quitar_em.filter((q) => q.data < data).at(-1), c.quitar_em.find((q) => q.data > data)].filter((q) => q !== undefined);
    return { motivo: `Não há valor de quitação para ${dbr(data)}. As datas disponíveis são hoje e o dia de cada vencimento, de ${dbr(s[0]!)} a ${dbr(s[s.length - 1]!)}. As mais próximas: ${perto.map((q) => `${dbr(q.data)}, ${br(cent(q.valor))}`).join("; ")}.` };
  }
  return { data, valor: cent(valor), pagas: ab.filter((p) => p.vencimento <= data), restantes: ab.filter((p) => p.vencimento > data) };
}

const somaValor = (ps: ParcelaContrato[]): number => soma(ps.map((p) => cent(p.valor)));

function opcao(c: ContratoCompleto, q: Quitacao) {
  const pago = somaValor(q.pagas), restantes = somaValor(q.restantes), total = pago + q.valor;
  return {
    total,
    registro: {
      data: q.data,
      valor_quitacao: reais(q.valor),
      quantidade_parcelas_pagas_ate_la: q.pagas.length,
      soma_das_parcelas_pagas_ate_la: reais(pago),
      desembolso_total: reais(total),
      quantidade_parcelas_quitadas: q.restantes.length,
      soma_das_parcelas_quitadas: reais(restantes),
      economia_quitando_nessa_data: reais(restantes - q.valor),
    } as Record<string, unknown>,
  };
}

function comparar(c: ContratoCompleto, datas: unknown): Resultado {
  if (!Array.isArray(datas) || datas.length !== 2) return nao("Para comparar, informe exatamente 2 datas de quitação.");
  const a = quitacao(c, datas[0]), b = quitacao(c, datas[1]);
  if ("motivo" in a) return nao(a.motivo);
  if ("motivo" in b) return nao(b.motivo);
  if (a.data === b.data) return nao("As 2 datas são iguais. Informe 2 datas diferentes para comparar.");
  const [q1, q2] = a.data < b.data ? [a, b] : [b, a];
  const o1 = opcao(c, q1), o2 = opcao(c, q2), dif = Math.abs(o1.total - o2.total);
  const maior = o1.total === o2.total ? null : o1.total > o2.total ? q1.data : q2.data;
  const menor = maior === null ? null : maior === q1.data ? q2.data : q1.data;
  const conta = (q: Quitacao, t: number): string => q.pagas.length
    ? `${plural(q.pagas.length)} (${br(somaValor(q.pagas))}) mais a quitação de ${br(q.valor)}, total de ${br(t)}`
    : `quitação de ${br(q.valor)}, sem outra parcela antes`;
  return {
    ok: true,
    registro: {
      operacao: "comparar_quitacao", data_de_referencia: c.hoje.data, opcoes: [o1.registro, o2.registro],
      diferenca_de_desembolso: reais(dif), maior_desembolso: maior, menor_desembolso: menor,
      base_do_desembolso: "Tudo o que sai a partir de hoje: parcelas até a data mais a quitação. Não inclui as parcelas já pagas.",
    },
    explicacao: `Quitando em ${dbr(q1.data)}: ${conta(q1, o1.total)}. Quitando em ${dbr(q2.data)}: ${conta(q2, o2.total)}. `
      + (maior === null ? "O desembolso é igual." : `Quitar em ${dbr(maior)} custa ${br(dif)} a mais.`),
  };
}

function quitarEm(c: ContratoCompleto, datas: unknown): Resultado {
  if (!Array.isArray(datas) || datas.length !== 1) return nao("Informe 1 data de quitação. Para 2 datas, use a comparação.");
  const q = quitacao(c, datas[0]);
  if ("motivo" in q) return nao(q.motivo);
  const o = opcao(c, q), s = somaValor(q.restantes);
  return {
    ok: true, registro: { operacao: "quitar_em", ...o.registro },
    explicacao: `Em ${dbr(q.data)}, a quitação é de ${br(q.valor)} e encerra ${plural(q.restantes.length)}, que somam ${br(s)}. A economia é de ${br(s - q.valor)}.`
      + (q.pagas.length ? ` Isso supõe pagar antes ${plural(q.pagas.length)}, no total de ${br(somaValor(q.pagas))}.` : ""),
  };
}

function antecipar(c: ContratoCompleto, n: unknown, datas: unknown): Resultado {
  const ab = abertas(c);
  if (!inteiro(n) || n < 1 || n > ab.length) return nao(`Informe quantas das últimas parcelas antecipar, de 1 a ${ab.length}.`);
  if (Array.isArray(datas) && datas.length) {
    const l = datas.length === 1 ? lerData(c, datas[0]) : { motivo: "Informe no máximo 1 data." };
    if ("motivo" in l) return nao(l.motivo);
    if (l.data !== c.hoje.data) return nao("A antecipação de parte das parcelas só é calculada para pagamento hoje.");
  }
  const linha = c.antecipar_ultimas.find((x) => x.parcelas === n);
  if (!linha) return nao(`Não há cálculo pronto para antecipar ${plural(n)}.`);
  const alvo = ab.slice(-n), fica = ab.slice(0, -n), paga = cent(linha.paga_hoje), s = somaValor(alvo);
  return {
    ok: true,
    registro: {
      operacao: "antecipar_ultimas", data: c.hoje.data, quantidade_parcelas_antecipadas: n,
      primeira_parcela_antecipada: alvo[0]!.numero, ultima_parcela_antecipada: alvo[n - 1]!.numero,
      valor_a_pagar_hoje: reais(paga), soma_das_parcelas_antecipadas: reais(s), economia_antecipando_hoje: reais(s - paga),
      quantidade_parcelas_que_continuam: fica.length, soma_das_parcelas_que_continuam: reais(somaValor(fica)),
      novo_vencimento_final: fica.length ? fica[fica.length - 1]!.vencimento : null,
    },
    explicacao: explicarAntecipacao({ n, paga, soma: s, continuam: fica.length, fim: fica.length ? dbr(fica[fica.length - 1]!.vencimento) : null }),
  };
}
/** Texto único da antecipação, em centavos: serve ao cálculo e ao trecho que o servidor garante na resposta. */
export function explicarAntecipacao(a: { n: number; paga: number; soma: number; continuam: number; fim: string | null }): string {
  return `Antecipar hoje ${a.n === 1 ? "a última parcela" : `as últimas ${a.n} parcelas`} custa ${br(a.paga)} em vez de ${br(a.soma)}: economia de ${br(a.soma - a.paga)}. `
    + (a.continuam ? `${a.continuam === 1 ? "Continua" : "Continuam"} ${plural(a.continuam)}, com a última em ${a.fim}.` : "Isso quita o contrato.");
}

/** Faixa por número (de, ate), por 2 vencimentos (datas) ou pelas próximas N em aberto (quantidade). */
function somar(c: ContratoCompleto, a: Argumentos): Resultado {
  const temFaixa = a.de != null || a.ate != null, temDatas = Array.isArray(a.datas) && a.datas.length > 0, temQtd = a.quantidade != null;
  if (Number(temFaixa) + Number(temDatas) + Number(temQtd) !== 1)
    return nao("Informe só 1 critério: número da primeira e da última parcela, 2 meses de vencimento ou a quantidade de próximas parcelas.");
  const total = c.parcelas.length;
  let ps: ParcelaContrato[];
  if (temFaixa) {
    const { de, ate } = a;
    if (!inteiro(de) || !inteiro(ate) || de < 1 || ate > total || de > ate) return nao(`Informe a primeira e a última parcela, em ordem, de 1 a ${total}.`);
    ps = c.parcelas.filter((p) => p.numero >= de && p.numero <= ate);
  } else if (temDatas) {
    if (a.datas!.length !== 2) return nao("Informe 2 datas: o primeiro e o último vencimento da faixa.");
    const d = a.datas!.map((x) => (typeof x === "string" && x.trim() === c.hoje.data.slice(0, 7) ? { data: c.parcelas.find((p) => p.vencimento.startsWith(x.trim()))?.vencimento ?? c.hoje.data } : lerData(c, x)));
    const [i, f] = d;
    if ("motivo" in i!) return nao(i.motivo);
    if ("motivo" in f!) return nao(f.motivo);
    if (i!.data > f!.data) return nao("A primeira data da faixa é posterior à última.");
    ps = c.parcelas.filter((p) => p.vencimento >= i!.data && p.vencimento <= f!.data);
    if (!ps.length) return nao("Nenhuma parcela vence nesse intervalo.");
  } else {
    const ab = abertas(c);
    if (!inteiro(a.quantidade) || a.quantidade < 1 || a.quantidade > ab.length) return nao(`Informe de 1 a ${ab.length} próximas parcelas.`);
    ps = ab.slice(0, a.quantidade);
  }
  const pagas = ps.filter((p) => p.situacao === "paga"), aVencer = ps.filter((p) => p.situacao !== "paga"), s = somaValor(ps), p0 = ps[0]!, p1 = ps[ps.length - 1]!;
  return {
    ok: true,
    registro: {
      operacao: "somar_parcelas", primeira_parcela: p0.numero, ultima_parcela: p1.numero, primeiro_vencimento: p0.vencimento, ultimo_vencimento: p1.vencimento,
      quantidade_parcelas: ps.length, soma_das_parcelas: reais(s),
      juros_nas_parcelas: reais(soma(ps.map((p) => cent(p.juros)))), principal_nas_parcelas: reais(soma(ps.map((p) => cent(p.amortizacao)))),
      quantidade_pagas: pagas.length, soma_das_pagas: reais(somaValor(pagas)), quantidade_a_vencer: aVencer.length, soma_das_a_vencer: reais(somaValor(aVencer)),
    },
    explicacao: `${ps.length === 1 ? `A parcela ${p0.numero}, com vencimento em ${dbr(p0.vencimento)}, é de` : `As parcelas ${p0.numero} a ${p1.numero}, com vencimento de ${dbr(p0.vencimento)} a ${dbr(p1.vencimento)}, somam`} ${br(s)}. ${!pagas.length ? (ps.length === 1 ? "Ainda vai vencer" : "Todas ainda vão vencer") : !aVencer.length ? (ps.length === 1 ? "Já está paga" : "Todas já estão pagas") : `${pagas.length} já ${pagas.length === 1 ? "paga" : "pagas"} e ${aVencer.length} a vencer`}.`,
  };
}

function posicao(c: ContratoCompleto, data: string) {
  const pagas = c.parcelas.filter((p) => p.vencimento <= data), rest = c.parcelas.filter((p) => p.vencimento > data);
  const contratado = cent(c.condicoes.valor_contratado), principal = soma(pagas.map((p) => cent(p.amortizacao)));
  return {
    pagas, rest, principal, totalPago: somaValor(pagas), restantes: somaValor(rest),
    juros: soma(pagas.map((p) => cent(p.juros))), jurosRest: soma(rest.map((p) => cent(p.juros))), saldo: contratado - principal, contratado,
  };
}

function registroPosicao(c: ContratoCompleto, data: string): Record<string, unknown> {
  const p = posicao(c, data);
  return {
    data, tipo: data > c.hoje.data ? "prevista" : "realizada",
    quantidade_parcelas_pagas: p.pagas.length, quantidade_parcelas_restantes: p.rest.length,
    percentual_parcelas_pagas: pct(p.pagas.length, c.parcelas.length), percentual_principal_amortizado: pct(p.principal, p.contratado),
    total_pago: reais(p.totalPago), principal_amortizado: reais(p.principal), juros_pagos: reais(p.juros),
    soma_das_parcelas_restantes: reais(p.restantes), principal_restante: reais(p.saldo), juros_restantes: reais(p.jurosRest),
  };
}

function posicaoEm(c: ContratoCompleto, datas: unknown): Resultado {
  if (!Array.isArray(datas) || datas.length !== 1) return nao("Informe 1 data ou mês para a posição do contrato.");
  const l = lerData(c, datas[0]);
  if ("motivo" in l) return nao(l.motivo);
  const { data } = l;
  if (data !== c.hoje.data && !c.parcelas.some((p) => p.vencimento === data))
    return nao(`A posição está disponível para hoje e para o dia de cada vencimento, de ${dbr(c.parcelas[0]!.vencimento)} a ${dbr(c.parcelas[c.parcelas.length - 1]!.vencimento)}.`);
  const p = posicao(c, data), futura = data > c.hoje.data;
  return {
    ok: true, registro: { operacao: "posicao_em", ...registroPosicao(c, data) },
    explicacao: `Em ${dbr(data)}${futura ? ", se todas as parcelas até lá forem pagas" : ""}: ${plural(p.pagas.length)} de ${c.parcelas.length}, total de ${br(p.totalPago)} (${br(p.principal)} reduziram a dívida e ${br(p.juros)} foram juros). Restam ${plural(p.rest.length)}, que somam ${br(p.restantes)}.`,
  };
}

type Campo = { v: number; un: "reais" | "pontos_percentuais_ao_mes" | "pontos_percentuais_ao_ano"; nome: string };
/** Campos que `diferenca` aceita. Valores em centavos ou centésimos de ponto percentual. */
function campos(c: ContratoCompleto): Record<string, Campo> {
  const k = c.condicoes, p = posicao(c, c.hoje.data), q = cent(c.hoje.valor_quitacao), total = somaValor(c.parcelas);
  const r = (v: number, nome: string): Campo => ({ v, un: "reais", nome });
  return {
    valor_contratado: r(cent(k.valor_contratado), "valor contratado"), valor_liberado: r(cent(k.valor_liberado), "valor liberado"), iof: r(cent(k.iof), "IOF"),
    valor_parcela: r(cent(k.valor_parcela), "valor da parcela"), total_contrato: r(total, "total do contrato"), juros_total_contrato: r(total - p.contratado, "total de juros do contrato"),
    total_pago: r(p.totalPago, "total já pago"), principal_amortizado: r(p.principal, "principal amortizado"), juros_pagos: r(p.juros, "juros já pagos"),
    soma_das_parcelas_restantes: r(p.restantes, "soma das parcelas restantes"), principal_restante: r(p.saldo, "principal restante"), juros_restantes: r(p.jurosRest, "juros das parcelas restantes"),
    valor_quitacao_hoje: r(q, "valor de quitação hoje"), economia_quitando_hoje: r(p.restantes - q, "economia ao quitar hoje"),
    taxa_mes_pct: { v: cent(k.taxa_mes_pct), un: "pontos_percentuais_ao_mes", nome: "taxa de juros ao mês" }, cet_mes_pct: { v: cent(k.cet_mes_pct), un: "pontos_percentuais_ao_mes", nome: "CET ao mês" },
    taxa_ano_pct: { v: cent(k.taxa_ano_pct), un: "pontos_percentuais_ao_ano", nome: "taxa de juros ao ano" }, cet_ano_pct: { v: cent(k.cet_ano_pct), un: "pontos_percentuais_ao_ano", nome: "CET ao ano" },
  };
}
export const camposComparaveis = (contrato: unknown): string[] => (completo(contrato) ? Object.keys(campos(contrato)) : []);

function diferenca(c: ContratoCompleto, nomes: unknown): Resultado {
  const t = campos(c);
  if (!Array.isArray(nomes) || nomes.length !== 2 || nomes[0] === nomes[1]) return nao("Informe 2 campos diferentes para calcular a diferença.");
  const falta = nomes.find((n) => typeof n !== "string" || !Object.hasOwn(t, n));
  if (falta !== undefined) return nao(`Campo não disponível: ${String(falta).slice(0, 40)}. Use: ${Object.keys(t).join(", ")}.`);
  const [na, nb] = nomes as [string, string], a = t[na]!, b = t[nb]!;
  if (a.un !== b.un) return nao(`Os campos ${na} e ${nb} têm unidades diferentes e não podem ser comparados.`);
  const d = Math.abs(a.v - b.v), maior = a.v === b.v ? null : a.v > b.v ? na : nb;
  const difTexto = a.un === "reais" ? br(d) : `${(d / 100).toFixed(2).replace(".", ",")} ${d < 200 ? "ponto percentual" : "pontos percentuais"}`;
  const registro: Record<string, unknown> = { operacao: "diferenca", campos: [na, nb], valores: { [na]: reais(a.v), [nb]: reais(b.v) }, unidade: a.un, diferenca: reais(d), maior_campo: maior };
  let extra = "";
  if ([na, nb].includes("total_contrato") && [na, nb].includes("valor_liberado")) {
    const custos = cent(c.condicoes.outros_custos);
    registro.composicao = { juros_total_contrato: reais(t.juros_total_contrato!.v), iof: reais(t.iof!.v), outros_custos: reais(custos) };
    extra = ` Ela é formada por ${br(t.juros_total_contrato!.v)} de juros e ${br(t.iof!.v)} de IOF${custos ? `, mais ${br(custos)} de outros custos` : ""}.`;
  }
  const valor = (x: Campo): string => (x.un === "reais" ? br(x.v) : `${(x.v / 100).toFixed(2).replace(".", ",")}%`);
  return { ok: true, registro, explicacao: `${a.nome[0]!.toUpperCase()}${a.nome.slice(1)}: ${valor(a)}. ${b.nome[0]!.toUpperCase()}${b.nome.slice(1)}: ${valor(b)}. A diferença é de ${difTexto}.${extra}` };
}

/** Diferença entre 2 valores quaisquer já registrados, inclusive de contas anteriores. Não depende do contrato completo. */
function diferencaRegistrada(nomes: string[], ler: LerValor): Resultado {
  if (nomes.length !== 2 || nomes[0] === nomes[1]) return nao("Informe 2 campos diferentes para calcular a diferença.");
  const [a, b] = nomes.map(ler) as [ValorRegistrado | null, ValorRegistrado | null];
  if (!a || !b) return nao(`Campo não disponível: ${nomes[a ? 1 : 0]!.slice(0, 60)}. Use "id.campo" de um valor dos registros.`);
  if (a.un !== b.un) return nao("Os 2 valores têm unidades diferentes e não podem ser comparados.");
  const d = Math.abs(a.v - b.v), mostra = (v: number) => a.un === "reais" ? br(v) : `${(v / 100).toFixed(2).replace(".", ",")}%`;
  return {
    ok: true, registro: { operacao: "diferenca", campos: nomes, valores: [reais(a.v), reais(b.v)], unidade: a.un, diferenca: reais(d), maior_valor: reais(Math.max(a.v, b.v)) },
    explicacao: `${mostra(a.v)} e ${mostra(b.v)}: ${d ? `a diferença é de ${a.un === "reais" ? br(d) : `${(d / 100).toFixed(2).replace(".", ",")} ponto percentual`}. O maior é ${mostra(Math.max(a.v, b.v))}` : "são iguais"}.`,
  };
}
/** Valor registrado vezes uma quantidade. É só a conta: não afirma quantas parcelas existem. */
function multiplicar(nomes: string[] | undefined, n: unknown, ler: LerValor): Resultado {
  if (nomes?.length !== 1 || !inteiro(n) || n < 1 || n > 1000) return nao("Informe 1 campo, como \"id.campo\", e a quantidade, de 1 a 1000.");
  const a = ler(nomes[0]!);
  if (!a || a.un !== "reais") return nao("Informe um valor em reais que esteja nos registros.");
  return { ok: true, registro: { operacao: "multiplicar", quantidade: n, valor_unitario: reais(a.v), resultado: reais(a.v * n) }, explicacao: `${n} vezes ${br(a.v)} são ${br(a.v * n)}. É só a multiplicação: não é valor de quitação nem diz quantas parcelas faltam.` };
}

export function calcular(op: Operacao, args: Argumentos, contrato: unknown, ler: LerValor = () => null): Resultado {
  const doContrato = completo(contrato) ? campos(contrato) : {}, valor: LerValor = (ref) => { const x = Object.hasOwn(doContrato, ref) ? doContrato[ref]! : null; return x ? { v: x.v, un: x.un === "reais" ? "reais" : "pontos_percentuais" } : ler(ref); };
  if (op === "multiplicar") return multiplicar(args?.campos, args?.quantidade, valor);
  if (op === "diferenca" && args?.campos?.some((n) => typeof n === "string" && !Object.hasOwn(doContrato, n) && valor(n))) return diferencaRegistrada(args.campos, valor);
  if (!completo(contrato)) return nao("O contrato deste cliente está incompleto no sistema. Sem ele, não é possível fazer o cálculo.");
  const a: Argumentos = args && typeof args === "object" ? args : {};
  switch (op) {
    case "comparar_quitacao": return comparar(contrato, a.datas);
    case "quitar_em": return quitarEm(contrato, a.datas);
    case "antecipar_ultimas": return antecipar(contrato, a.quantidade, a.datas);
    case "somar_parcelas": return somar(contrato, a);
    case "diferenca": return diferenca(contrato, a.campos);
    case "posicao_em": return posicaoEm(contrato, a.datas);
    default: return nao("Operação não disponível.");
  }
}

/** Cálculos comuns, prontos para o contexto da IA. Vazio se o contrato estiver incompleto. */
export function registrosProntos(contrato: unknown): Record<string, unknown> {
  if (!completo(contrato)) return {};
  const c = contrato, t = campos(c), hoje = c.hoje.data;
  const reg = (r: Resultado): Record<string, unknown> => { if (!r.ok) throw new Error(r.motivo); return r.registro; };
  const dif = (a: string, b: string): Record<string, unknown> => reg(diferenca(c, [a, b]));
  const k = c.condicoes;
  return {
    posicao_hoje: {
      ...registroPosicao(c, hoje), valor_contratado: k.valor_contratado, valor_liberado: k.valor_liberado, iof: k.iof,
      total_contrato: reais(t.total_contrato!.v), juros_total_contrato: reais(t.juros_total_contrato!.v),
    },
    quitacao_hoje: { data: hoje, valor_quitacao_hoje: c.hoje.valor_quitacao, soma_das_parcelas_restantes: reais(t.soma_das_parcelas_restantes!.v), economia_quitando_hoje: reais(t.economia_quitando_hoje!.v) },
    quitar_depois_comparado_com_hoje: c.quitar_em.map((q) => {
      const r = reg(comparar(c, [hoje, q.data])), o = (r.opcoes as Record<string, unknown>[])[1]!;
      return { ...o, desembolso_total_quitando_hoje: c.hoje.valor_quitacao, diferenca_de_desembolso: r.diferenca_de_desembolso, maior_desembolso: r.maior_desembolso };
    }),
    antecipar_ultimas_parcelas_hoje: c.antecipar_ultimas.map((x) => {
      const { operacao: _o, data: _d, ...r } = reg(antecipar(c, x.parcelas, undefined));
      return r;
    }),
    diferencas: {
      total_do_contrato_e_valor_liberado: dif("total_contrato", "valor_liberado"),
      valor_contratado_e_valor_liberado: dif("valor_contratado", "valor_liberado"),
      parcelas_restantes_e_quitacao_hoje: dif("soma_das_parcelas_restantes", "valor_quitacao_hoje"),
      cet_e_taxa_de_juros_ao_mes: dif("cet_mes_pct", "taxa_mes_pct"),
    },
  };
}
