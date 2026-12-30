"""Gabarito independente de calculos.test.ts. Uso: python testes/gerar_gabarito_calculos.py

Não importa o gerador do contrato nem lê os valores prontos dele (quitar_em, antecipar_ultimas, hoje,
juros, amortização). Parte só das condições e das datas e refaz a conta por outro caminho:
taxa diária e saldo levado dia a dia, em frações de centavo com Decimal.
"""
import json
from datetime import date, timedelta
from decimal import Decimal as D, ROUND_HALF_UP, getcontext
from itertools import combinations
from pathlib import Path

getcontext().prec = 50
P = Path(__file__).resolve().parent
k = json.loads((P.parent / "dados/contrato-maria.json").read_text(encoding="utf-8"))["condicoes"]
base = json.loads((P.parent / "dados/clientes.json").read_text(encoding="utf-8"))
ps = next(x for x in base["clientes"] if x["id"] == "maria")["parcelas"]
HOJE = date.fromisoformat(base["data_da_demonstracao"])
INICIO = date.fromisoformat(k["data_contratacao"])
venc = [date.fromisoformat(p["vencimento"]) for p in ps]
PMT = 18386
diaria = ((1 + D(str(k["taxa_mes_pct"])) / 100).ln() * 12 / 365).exp()


def cent(x):
    return int(D(x).quantize(D(1), ROUND_HALF_UP))


def trazer(numeros, em):
    """Volta dia a dia do último vencimento até `em`, somando cada parcela no seu dia."""
    dias, d, v = {venc[n - 1] for n in numeros}, venc[max(numeros) - 1], D(0)
    while d > em:
        v = (v + (PMT if d in dias else 0)) / diaria
        d -= timedelta(days=1)
    return cent(v)


contratado = cent(D(str(k["valor_contratado"])) * 100)
saldo, ant, linhas = contratado, INICIO, []
for n, d in enumerate(venc, 1):
    f = D(1)
    for _ in range((d - ant).days):
        f *= diaria
    j = cent(saldo * (f - 1)) if n < 48 else PMT - saldo
    saldo -= PMT - j
    linhas.append((j, PMT - j, saldo))
    ant = d
pagas = sum(d <= HOJE for d in venc)
abertas = list(range(pagas + 1, 49))


def pct(a, b):
    return float((D(a) * 100 / D(b)).quantize(D("0.1"), ROUND_HALF_UP))


def posicao(d):
    n = sum(v <= d for v in venc)
    j, a = sum(x[0] for x in linhas[:n]), sum(x[1] for x in linhas[:n])
    return dict(data=str(d), pagas=n, restantes=48 - n, total_pago=n * PMT, juros=j, principal=a,
                soma_restantes=(48 - n) * PMT, saldo=contratado - a, juros_restantes=sum(x[0] for x in linhas[n:]),
                pct_parcelas=pct(n, 48), pct_principal=pct(a, contratado))


def quitar(d):
    resto = [n for n in abertas if venc[n - 1] > d]
    v, antes = trazer(resto, d), len(abertas) - len(resto)
    return dict(data=str(d), valor=v, n_antes=antes, soma_antes=antes * PMT, desembolso=v + antes * PMT,
                quitadas=len(resto), economia=len(resto) * PMT - v)


datas = [HOJE] + [venc[n - 1] for n in abertas[:-1]]
q = [quitar(d) for d in datas]
comp = []
for a, b in combinations(q, 2):
    x = a["desembolso"] - b["desembolso"]
    comp.append(dict(a=a["data"], b=b["data"], diferenca=abs(x), maior=None if x == 0 else a["data"] if x > 0 else b["data"]))
ant_ = []
for n in range(1, len(abertas) + 1):
    v = trazer(abertas[-n:], HOJE)
    ant_.append(dict(n=n, paga=v, soma=n * PMT, economia=n * PMT - v, continuam=len(abertas) - n))
faixas = [dict(de=i, ate=f, soma=(f - i + 1) * PMT, juros=sum(x[0] for x in linhas[i - 1:f]), principal=sum(x[1] for x in linhas[i - 1:f]),
               pagas=max(0, min(f, pagas) - i + 1)) for i in range(1, 49) for f in range(i, 49)]
liberado, iof = (cent(D(str(k[c])) * 100) for c in ("valor_liberado", "iof"))
out = dict(unidade="centavos", quitar=q, comparar=comp, antecipar=ant_, posicoes=[posicao(d) for d in sorted(venc + [HOJE])], faixas=faixas,
           total_menos_liberado=dict(diferenca=48 * PMT - liberado, juros=48 * PMT - contratado, iof=iof))
(P / "calculos-gabarito.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8", newline="\n")
print({c: len(v) for c, v in out.items() if isinstance(v, list)})
