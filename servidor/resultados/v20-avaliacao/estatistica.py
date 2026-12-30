"""Compara as versões 18 e 20 do Claude. Uso, a partir de servidor/: python resultados/v20-avaliacao/estatistica.py
Teste por permutação pareado por situação: as repetições e as 2 leituras do avaliador viram 1 taxa por situação."""
import json, random, sys
sys.stdout.reconfigure(encoding="utf-8")
random.seed(7)
j = lambda f: json.load(open("resultados/" + f, encoding="utf-8"))
v20 = [j("v20-avaliacao/v20-a.json"), j("v20-avaliacao/v20-b.json")]
NOTAS = {"v18": [j("v19-avaliacao/claude-ref.json"), j("v20-avaliacao/v18-claude.json")], "v18z": v20, "v20": v20}
SEIS = ["ineditas-5", "regressao-33", "faq-2", "jornada", "ineditas-3", "ineditas-18"]
MOTIVARAM = {"U16", "U18", "U27"}
def taxas(v, grupos, fora=()):
    d = {}
    for b in grupos:
        p = "v18z" if v == "v18" and b == "ineditas-20" else v
        for r in j(f"{p}-{b}-claude.json")["resultados"]:
            if r["id"] in fora: continue
            n = [x[f"{p}|{b}|{r['id']}|{r['vez']}"]["nota"] == "aprovada" for x in NOTAS[p]]
            d.setdefault((b, r["id"]), []).append(sum(n) / len(n))
    return {k: sum(x) / len(x) for k, x in d.items()}
def teste(nome, grupos, fora=()):
    a, b = taxas("v18", grupos, fora), taxas("v20", grupos, fora); D = [b[k] - a[k] for k in a]; o = sum(D) / len(D); M = 20000
    p = sum(abs(sum(x if random.random() < .5 else -x for x in D) / len(D)) >= abs(o) - 1e-12 for _ in range(M)) / M
    bs = sorted(sum(random.choices(D, k=len(D))) / len(D) for _ in range(5000))
    print(f"{nome}: {sum(a.values())/len(a):.1%} -> {sum(b.values())/len(b):.1%}, diferença {o:+.1%}, IC 95% [{bs[125]:+.1%}; {bs[4875]:+.1%}], p = {p:.4f}, {len(D)} situações")
teste("138 situações conhecidas", SEIS); teste("30 situações combinadas", ["ineditas-19"]); teste("36 situações novas", ["ineditas-20"])
teste("Tudo, sem as 3 que motivaram as correções", SEIS + ["ineditas-19", "ineditas-20"], MOTIVARAM)
