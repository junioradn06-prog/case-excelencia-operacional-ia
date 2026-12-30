"""Gera o contrato SINTÉTICO de Maria (demonstração). Só biblioteca padrão.

Uso: python gerar_contrato_maria.py [taxa_mes_pct=1.64] [saida.json]
Grava, por padrão, contrato-maria.json nesta pasta.

Convenção única (juros, quitação e CET): dias corridos, capitalização composta,
fator = (1 + taxa_mes) ^ (12 * dias / 365). Assim (1+mês)^12 é a taxa de 365 dias.
A parcela é dada (183,86). O valor contratado é o valor presente das 48 parcelas.
Arredondamento: centavos (metade para cima) em cada mês. O resíduo de centavos
acumulado entra nos juros da parcela 48; a parcela não muda.
"""
import json
import sys
from datetime import date
from decimal import Decimal as D, ROUND_HALF_UP, getcontext
from pathlib import Path

getcontext().prec = 34
PASTA = Path(__file__).resolve().parent
TAXA = D((sys.argv[1] if len(sys.argv) > 1 else "1.64").replace(",", "."))
SAIDA = Path(sys.argv[2]) if len(sys.argv) > 2 else PASTA / "contrato-maria.json"

# Premissas da data de contratação
CONTRATACAO = date(2025, 3, 7)     # sexta-feira, 32 dias antes da 1a parcela
TETO_INSS_MES = D("1.80")
IOF_DIA = D("0.000082")            # por dia, limitado a 365 dias
IOF_ADICIONAL = D("0.0038")        # uma vez, sobre o valor
OUTROS_CUSTOS = D("0.00")


def c(x):
    return D(x).quantize(D("0.01"), ROUND_HALF_UP)


def fator(taxa, dias):
    return (1 + taxa) ** (D(12) * dias / D(365))


def vp(taxa, itens, em):
    """Valor presente, na data `em`, de [(data, valor)]."""
    return sum((v / fator(taxa, (d - em).days) for d, v in itens), D(0))


base = json.loads((PASTA / "clientes.json").read_text(encoding="utf-8"))
HOJE = date.fromisoformat(base["data_da_demonstracao"])
maria = next(x for x in base["clientes"] if x["id"] == "maria")
orig = maria["parcelas"]
venc = [date.fromisoformat(p["vencimento"]) for p in orig]
PMT = D(str(maria["contrato"]["valor_parcela"]))
N = len(orig)
i = TAXA / 100
fluxo = [(d, PMT) for d in venc]

# 1. Valor contratado e cronograma
contratado = c(vp(i, fluxo, CONTRATACAO))
saldo, anterior, parcelas, ajuste = contratado, CONTRATACAO, [], D(0)
for k, d in enumerate(venc):
    juros = c(saldo * (fator(i, (d - anterior).days) - 1))
    if k == N - 1:
        ajuste = (PMT - saldo) - juros
        juros = PMT - saldo
    amort = PMT - juros
    saldo -= amort
    mes = f"{d.year - (d.month == 1)}-{(d.month - 2) % 12 + 1:02d}"
    parcelas.append(dict(numero=k + 1, vencimento=d.isoformat(), mes_do_desconto=mes, valor=PMT,
                         juros=juros, amortizacao=amort, saldo_depois=saldo, situacao=orig[k]["situacao"]))
    anterior = d

# 2. IOF (financiado: já está dentro do valor contratado)
iof_diario = sum((p["amortizacao"] * IOF_DIA * min((d - CONTRATACAO).days, 365)
                  for p, d in zip(parcelas, venc)), D(0))
iof = c(iof_diario + contratado * IOF_ADICIONAL)
liberado = contratado - iof - OUTROS_CUSTOS

# 3. CET: taxa que iguala o valor liberado ao fluxo das 48 parcelas
lo, hi = D(0), D("0.1")
for _ in range(100):
    m = (lo + hi) / 2
    lo, hi = (m, hi) if vp(m, fluxo, CONTRATACAO) > liberado else (lo, m)
cet = (lo + hi) / 2


def anual(x):
    return ((1 + x) ** 12 - 1) * 100


# 4. Posição de hoje, antecipação e quitação futura
pagas = [p for p in parcelas if p["situacao"] == "paga"]
abertas = [(d, v) for (d, v), p in zip(fluxo, parcelas) if p["situacao"] != "paga"]
soma = sum((v for _, v in abertas), D(0))
quit_hoje = c(vp(i, abertas, HOJE))
total = PMT * N
hoje = dict(data=HOJE.isoformat(), pagas=len(pagas), restantes=len(abertas), total_pago=PMT * len(pagas),
            soma_restantes=soma, total_contrato=total,
            pct_parcelas_pagas=(D(len(pagas)) / N * 100).quantize(D("0.1"), ROUND_HALF_UP),
            valor_quitacao=quit_hoje, economia_quitacao=soma - quit_hoje,
            juros_total_contrato=total - contratado, juros_ja_pagos=sum(p["juros"] for p in pagas))
antecipar = []
for n in range(1, len(abertas) + 1):
    paga = c(vp(i, abertas[-n:], HOJE))
    antecipar.append(dict(parcelas=n, paga_hoje=paga, deixa_de_pagar=PMT * n, economia=PMT * n - paga))
# No dia de cada vencimento futuro, com a parcela do dia já paga
quitar = []
for k in range(len(abertas) - 1):
    d, resto = abertas[k][0], abertas[k + 1:]
    v = c(vp(i, resto, d))
    quitar.append(dict(data=d.isoformat(), valor=v, economia=PMT * len(resto) - v,
                       parcelas_quitadas=len(resto)))

condicoes = dict(numero=maria["contrato"]["id"], data_contratacao=CONTRATACAO.isoformat(),
                 valor_contratado=contratado, valor_liberado=liberado, iof=iof, outros_custos=OUTROS_CUSTOS,
                 parcelas_total=N, valor_parcela=PMT, taxa_mes_pct=TAXA, taxa_ano_pct=c(anual(i)),
                 cet_mes_pct=c(cet * 100), cet_ano_pct=c(anual(cet)),
                 sistema="Tabela Price (parcelas fixas), juros compostos por dias corridos",
                 primeira_parcela=orig[0]["vencimento"], ultima_parcela=orig[-1]["vencimento"],
                 forma_pagamento="Desconto no benefício do INSS, no mês anterior ao vencimento")


def br(x):
    return f"{x:,.2f}".replace(",", "_").replace(".", ",").replace("_", ".")


def dbr(s):
    return "/".join(reversed(s.split("-")))


Q = condicoes
CLAUSULAS = [
    ("1", "Objeto e valores", "valores", f"Este contrato trata de um empréstimo consignado de R$ {br(contratado)}, contratado em {dbr(Q['data_contratacao'])}. Desse valor, R$ {br(liberado)} foram liberados à cliente e R$ {br(iof)} correspondem ao IOF, imposto federal financiado junto com o empréstimo. Não há tarifa nem seguro."),
    ("2", "Juros e Custo Efetivo Total", "juros_cet", f"A taxa de juros é de {br(TAXA)}% ao mês, equivalente a {br(Q['taxa_ano_pct'])}% ao ano, e não muda durante o contrato. O Custo Efetivo Total (CET), que soma juros e IOF, é de {br(Q['cet_mes_pct'])}% ao mês, equivalente a {br(Q['cet_ano_pct'])}% ao ano."),
    ("3", "Parcelas e forma de pagamento", "pagamento", f"O pagamento é feito em {N} parcelas fixas de R$ {br(PMT)}, de {dbr(Q['primeira_parcela'])} a {dbr(Q['ultima_parcela'])}, por desconto no benefício do INSS. Cada parcela paga os juros do período e reduz o saldo devedor."),
    ("4", "Data do desconto e data do vencimento", "desconto_vencimento", "O desconto é feito no pagamento do benefício do mês anterior ao vencimento. A parcela vence no dia 8 do mês seguinte. O desconto e o vencimento em meses diferentes se referem à mesma parcela."),
    ("5", "Antecipação de parcelas", "antecipacao", "A cliente pode antecipar parcelas a qualquer momento, com redução proporcional dos juros. Nesta demonstração, a antecipação começa pelas últimas parcelas, e cada uma é trazida ao valor da data do pagamento pela taxa da cláusula 2."),
    ("6", "Quitação antecipada", "quitacao", "A cliente pode quitar todo o contrato antes do prazo. O valor de quitação é a soma das parcelas a vencer, trazidas à data do pagamento pela taxa da cláusula 2. Ele muda a cada dia e é menor que a soma das parcelas, porque os juros futuros deixam de ser cobrados. A cliente recebe o demonstrativo do cálculo antes de pagar."),
    ("7", "Portabilidade", "portabilidade", "A cliente pode transferir a dívida para outra instituição que ofereça condições melhores. A nova instituição quita o saldo devedor diretamente, e a cliente passa a pagar a ela. O valor e o prazo da nova operação não podem ser maiores que o saldo devedor e o prazo restante desta."),
    ("8", "Desconto não realizado e atraso", "atraso", "Se o desconto no benefício não for realizado, a parcela continua devida e deve ser regularizada pelos canais de atendimento. Esta demonstração não define multa nem juros de atraso."),
    ("9", "Encerramento do contrato", "encerramento", "O contrato termina com o pagamento da última parcela, com a quitação antecipada ou com a portabilidade concluída. Depois disso, não há novos descontos deste contrato. Um desconto feito após a quitação deve ser analisado e, se indevido, devolvido."),
    ("10", "Desistência", "desistencia", "A cliente pode desistir da contratação feita fora do estabelecimento comercial, como por telefone ou aplicativo, em até 7 dias do recebimento do crédito, com a devolução do valor recebido, atualizado."),
    ("11", "Canais e contestação", "canais", "A cliente pode pedir informações, o demonstrativo da dívida ou a análise de um desconto que não reconhece pelos canais de atendimento. O pedido recebe um número de protocolo."),
]
clausulas = [dict(id=a, titulo=b, tema=t, texto=x) for a, b, t, x in CLAUSULAS]
AVISO = ("Contrato fictício, criado para a demonstração. As cláusulas não reproduzem documento "
         "nem política do Agibank.")

# 5. Testes de coerência
testes = [
    ("48 parcelas de 183,86, iguais às da base", N == 48 and PMT == D("183.86") and all(D(str(o["valor"])) == PMT for o in orig)),
    ("primeira 08/04/2025, última 08/03/2029, vencimento dia 8", venc[0] == date(2025, 4, 8) and venc[-1] == date(2029, 3, 8) and all(d.day == 8 for d in venc)),
    ("22 pagas e 26 a vencer", len(pagas) == 22 and len(abertas) == 26),
    ("mês do desconto confere com a base", all(parcelas[x["parcela"] - 1]["mes_do_desconto"] == x["mes"] for x in maria["descontos"])),
    ("taxa e CET mensais abaixo do teto do INSS (1,80%)", TAXA < TETO_INSS_MES and c(cet * 100) < TETO_INSS_MES),
    ("cada parcela = juros + amortização, ambos positivos", all(p["juros"] + p["amortizacao"] == PMT and p["juros"] > 0 and p["amortizacao"] > 0 for p in parcelas)),
    ("soma das amortizações = valor contratado", sum(p["amortizacao"] for p in parcelas) == contratado),
    ("soma dos juros = total - contratado", sum(p["juros"] for p in parcelas) == total - contratado),
    ("saldo final 0,00", parcelas[-1]["saldo_depois"] == 0),
    (f"ajuste de centavos na parcela 48 pequeno (R$ {ajuste})", abs(ajuste) <= D("0.20")),
    ("liberado + IOF + outros custos = contratado", liberado + iof + OUTROS_CUSTOS == contratado),
    ("total pago = 22 x 183,86", hoje["total_pago"] == 22 * PMT),
    ("total pago + restantes = total do contrato", hoje["total_pago"] + soma == total),
    ("economia = restantes - quitação", hoje["economia_quitacao"] == soma - quit_hoje and quit_hoje < soma),
    ("quitação hoje = saldo após a 22ª + juros de 4 dias (até 0,10)", abs(quit_hoje - parcelas[21]["saldo_depois"] * fator(i, (HOJE - venc[21]).days)) <= D("0.10")),
    ("antecipar as 26 = quitar", antecipar[-1]["paga_hoje"] == quit_hoje),
    ("quitação futura = saldo do cronograma (até 0,20)", all(abs(q["valor"] - parcelas[22 + k]["saldo_depois"]) <= D("0.20") for k, q in enumerate(quitar))),
    ("economia cresce ao antecipar mais e cai ao esperar", all(a["economia"] < b["economia"] for a, b in zip(antecipar, antecipar[1:])) and all(a["economia"] > b["economia"] for a, b in zip(quitar, quitar[1:]))),
    ("CET maior que a taxa de juros", cet > i),
    ("CET zera o fluxo da cliente", abs(vp(cet, fluxo, CONTRATACAO) - liberado) < D("0.0001")),
]
print(f"taxa {TAXA}% a.m.")
for nome, ok in testes:
    print("OK   " if ok else "FALHA", nome)
    assert ok, nome

principal = sum(p["amortizacao"] for p in pagas)
prontos = dict(
    principal_amortizado=principal, percentual_principal_amortizado=(principal / contratado * 100).quantize(D("0.1"), ROUND_HALF_UP),
    percentual_parcelas_pagas=hoje["pct_parcelas_pagas"], total_pago=hoje["total_pago"], juros_pagos=hoje["juros_ja_pagos"],
    juros_restantes=hoje["juros_total_contrato"] - hoje["juros_ja_pagos"], soma_das_parcelas_restantes=soma,
    principal_restante=contratado - principal, valor_quitacao_hoje=quit_hoje, economia_quitando_hoje=soma - quit_hoje,
    diferenca_total_do_contrato_e_valor_liberado=dict(diferenca=total - liberado, juros=total - contratado, iof=iof, outros_custos=OUTROS_CUSTOS))
assert total - liberado == (total - contratado) + iof + OUTROS_CUSTOS
SAIDA.write_text(json.dumps(dict(aviso=AVISO, condicoes=condicoes, parcelas=parcelas, hoje=hoje,
                                 antecipar_ultimas=antecipar, quitar_em=quitar, clausulas=clausulas,
                                 calculos_prontos=prontos),
                            ensure_ascii=False, indent=1, default=float) + "\n", encoding="utf-8", newline="\n")
print("gravado:", SAIDA)
