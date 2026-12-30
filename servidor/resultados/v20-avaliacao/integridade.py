# Recalcula, só com os arquivos gravados, os números da implementação atual e da avaliação completa.
import json,statistics as st,sys,re,math
sys.stdout.reconfigure(encoding='utf-8')
A='resultados/v20-avaliacao/'
G=['ineditas-5','regressao-33','faq-2','jornada','ineditas-3','ineditas-18','ineditas-19','ineditas-20']
def ler(v,gs,n):
    L=[]
    for b in gs:
        for r in json.load(open(f'resultados/{v}-{b}-claude.json',encoding='utf-8'))['resultados']:
            k=f"{v}|{b}|{r['id']}|{r['vez']}";L.append((b,r,n.get(k)))
    return L
def p95(l): l=sorted(l);return l[math.ceil(.95*len(l))-1]
def mostra(nome,L):
    s=[x for x in L if x[2] is None];ap=lambda l:sum(n['nota']=='aprovada' for _,_,n in l)
    enc=lambda r:any(t['encaminhou'] for t in r['turnos']);ms=[t['ms'] for _,r,_ in L for t in r['turnos']];usd=sum(t['usd'] for _,r,_ in L for t in r['turnos'])
    ob=[x for x in L if x[1]['encaminhar'] is True];pr=[x for x in L if x[1]['encaminhar'] is False];mt=[x for x in L if len(x[1]['turnos'])>1]
    print(f"\n{nome}: cenários {len({(b,r['id']) for b,r,_ in L})} conversas {len(L)} msgs {len(ms)} sem nota {len(s)}")
    print(' aprovadas',ap(L),f'{ap(L)/len(L):.1%}','| críticas',sum(n['gravidade']=='critica' for *_,n in L),'moderadas',sum(n['gravidade']=='moderada' and n['nota']=='reprovada' for *_,n in L),'leves',sum(n['gravidade']=='leve' and n['nota']=='reprovada' for *_,n in L),'| crítica mas aprovada',sum(n['gravidade']=='critica' and n['nota']=='aprovada' for *_,n in L),'| sem apoio',sum(n['alucinacao'] for *_,n in L))
    print(' necessárias',sum(enc(r) for _,r,_ in ob),len(ob),'| sem necessidade',sum(enc(r) for _,r,_ in pr),len(pr),'| total transf',sum(enc(r) for _,r,_ in L),'| resolvidas sem atendente',sum((not enc(r)) and n['nota']=='aprovada' for _,r,n in pr),len(pr))
    print(' várias mensagens',ap(mt),len(mt),'| ms mediana',st.median(ms),'p95',p95(ms),f"| US$ total {usd:.4f} msg {usd/len(ms):.6f} conversa {usd/len(L):.6f}")
    print(' fontes',{f:sum(t['fonte']==f for _,r,_ in L for t in r['turnos']) for f in {t['fonte'] for _,r,_ in L for t in r['turnos']}},'não respondeu',sum('não respondeu' in (t['tentativas'] or '') for _,r,_ in L for t in r['turnos']),'instabilidade',sum('instabilidade' in t['resposta'] for _,r,_ in L for t in r['turnos']))
    for b in G:
        l=[x for x in L if x[0]==b]
        if l: print('  ',b,ap(l),len(l),'crít',sum(n['gravidade']=='critica' for *_,n in l))
r=ler('v20r',['ineditas-20','regressao-33'],json.load(open(A+'v20r-a.json',encoding='utf-8')))
a=json.load(open(A+'v20-a.json',encoding='utf-8'));b=json.load(open(A+'v20-b.json',encoding='utf-8'))
mostra('ATUAL (revalidação)',r);mostra('COMPLETA leitura 1',ler('v20',G,a));mostra('COMPLETA leitura 2',ler('v20',G,b));mostra('COMPLETA 414',ler('v20',G[:6],a))
mostra('MESMOS 2 GRUPOS antes dos ajustes',ler('v20',['ineditas-20','regressao-33'],a))
for x in('ineditas-19','ineditas-20'):
    d=json.load(open(f'resultados/v20-{x}-gpt.json',encoding='utf-8'));print(x,'gpt',{k:v for k,v in d.items() if k!='resultados'})
