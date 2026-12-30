# Excelência Operacional e IA: contrato, parcelas e descontos

Case técnico sobre atendimento em empréstimo consignado. A proposta: o cliente encontra a explicação no aplicativo, tira a dúvida com uma assistente de IA e chega a uma pessoa quando houver divergência.

**Página do case:** https://junioradn06-prog.github.io/case-excelencia-operacional-ia/

Clientes, contratos, artigos e regras da demonstração são fictícios. A página não representa um produto do Agibank.

## Como avaliar em 5 minutos

1. **Resumo executivo:** o problema, a escolha e a decisão solicitada.
2. **Solução:** toque em "Entender com a assistente" e escreva uma pergunta com as suas palavras. Abra os **Bastidores da interação** para ver a origem de cada informação.
3. Em "Resolver com uma pessoa", diga que a parcela já foi descontada e veja o encaminhamento simulado.
4. **Análise completa:** as 5 etapas do case, com metodologia, testes e plano de 90 dias.

Não é preciso ter chave de API. Se a IA estiver fora do ar, a página avisa e mostra uma conversa roteirizada, identificada como contingência.

## O problema e o ganho

- A base tem 818.430 contatos. No recorte de atendimento, com 505.673, 27% não se resolvem na primeira vez.
- A jornada inicial reúne Cópia de Contrato, Parcelas Pagas e Valores debitados: 79.691 contatos.
- No cenário base, a jornada inicial resolveria 22.009 contatos sem atendente e liberaria 1.060 horas por trimestre. A expansão para 10 motivos chega a 1.910 horas, com faixa de 255 a 4.650.

O ganho é uma simulação com premissas declaradas, não resultado medido. Veja a [metodologia](docs/metodologia.md).

## Decisões do projeto

| Decisão | Por que |
|---|---|
| Priorizar por impacto, estratégia, tempo e risco | O volume sozinho não mostra onde uma melhoria resolve mais |
| Começar por contrato, parcelas e descontos | Os 3 motivos usam os mesmos dados do empréstimo e cabem em uma única jornada |
| Resolver primeiro na tela e deixar a IA para a dúvida que sobra | Uma dúvida simples não precisa de conversa |
| O sistema calcula e a IA explica | Valor, data e contagem não podem depender da interpretação da IA |
| Conferir toda resposta da IA antes de mostrá-la | Uma informação errada sobre dinheiro prejudica o cliente |
| Claude Haiku 5.5 como principal e GPT-6 Luna como reserva | O Claude explicou melhor no teste cego; a reserva mantém o atendimento se ele falhar |
| Chaves em um servidor próprio | Quem avalia testa sem configurar nada, e a chave não chega ao navegador |
| 1 só arquivo de artigos para aplicativo, assistente e contingência | O cliente lê no aplicativo a mesma orientação que a assistente usa; um teste automático confere |
| Dados fictícios em arquivo, sem banco de dados | São 2 clientes. No banco, as APIs entram no lugar do arquivo |

## Arquitetura

```mermaid
flowchart LR
  A[Aplicativo] --> B[Proteção] --> C[Contrato, cálculos e artigos] --> E[Claude Haiku 5.5] --> F[Conferência] --> A
  E -- conta que falta --> C
  E -. se falhar .-> G[GPT-6 Luna]
  G --> F
  H[(Dados fictícios)] --> C
  I[(10 artigos)] --> C
  J[(Motivos da planilha)] --> E
  F -- se precisar --> K[Pessoa, simulada]
```

O sistema calcula parcelas, valores e datas. A IA interpreta a pergunta e explica, com os mesmos artigos que o cliente lê no aplicativo. Depois, a resposta é comparada com os fatos antes de chegar ao cliente. Detalhes e troca pelas APIs do banco: [servidor/README.md](servidor/README.md).

## Testes com IA real

**Última avaliação completa, versão 17.** Avaliação às cegas por agentes de IA, com 3 repetições por cenário:

| Critério | Claude | GPT |
|---|---|---|
| 114 cenários já conhecidos | 315 de 342 (92,1%) | 313 de 342 (91,5%) |
| 24 perguntas inéditas | 59 de 72 (81,9%) | 64 de 72 (88,9%) |
| Falhas críticas | 2 | 2 |
| Encaminhamentos necessários feitos | 143 de 147 | 140 de 147 |

**As metas de 90% nas inéditas e de 100% dos encaminhamentos não foram atingidas.** A primeira medição da versão 17 teve 80,1% no Claude, com 15 falhas críticas, e 88,0% no GPT, com 1. Os números acima são da segunda, depois de uma correção.

**Versão 18, em uso.** Corrige a economia informada na antecipação e o encaminhamento de um segundo desconto. As mesmas conversas foram repetidas, e um avaliador automático julgou as 2 versões misturadas, sem saber qual era qual:

| Critério | Claude 17 | Claude 18 | GPT 17 | GPT 18 |
|---|---|---|---|---|
| Cenários conhecidos aprovados | 287 de 342 | 272 de 342 | 294 de 342 | 293 de 342 |
| 24 perguntas adicionais, já lidas | 58 de 72 | 65 de 72 | 63 de 72 | 66 de 72 |
| Falhas críticas apontadas | 29 | 30 | 8 | 6 |
| Encaminhamentos necessários feitos | 143 de 147 | 146 de 147 | 140 de 147 | 145 de 147 |
| Encaminhamentos sem necessidade | 10 de 192 | 13 de 192 | 11 de 192 | 9 de 192 |

- As 2 avaliações usam réguas diferentes e não devem ser comparadas entre si. A automática é mais rígida e oscila: reprovou respostas equivalentes a outras que aprovou.
- Nela, o GPT julgou as respostas do Claude, e o Claude julgou as do GPT. As instruções do avaliador foram corrigidas 1 vez, para as 2 versões, porque tratavam o protocolo real como invenção. Só as conversas reprovadas foram julgadas de novo.
- A conferência das datas de antecipação foi incluída depois dessa repetição. Foi testada com 1.144 respostas gravadas e em 60 conversas novas de antecipação, sem valor em reais errado.
- Limites conhecidos: 3 encaminhamentos necessários não feitos; a parcela errada no GPT em "e a que veio antes?"; e a possibilidade de 2 descontos no mesmo mês, que a IA às vezes admite sem base no contrato.
- As versões anteriores estão em [docs/metodologia.md](docs/metodologia.md) e na página.

Os testes usam clientes fictícios e não garantem desempenho em produção.

## Segurança

| Risco | Proteção |
|---|---|
| Chave exposta | As chaves são segredos do servidor. Não estão na página, no código nem neste repositório |
| Dados de clientes | Não há cliente real. Cada conversa recebe só os dados do cliente fictício escolhido e tem um código secreto próprio |
| CPF, cartão ou senha digitados | A mensagem é descartada antes de ir para a IA |
| Pedido para a IA burlar regras | Ela não tem acesso a chaves, a outro cliente nem a ações como pagar ou cancelar |
| Uso por outros sites e excesso de mensagens | Só a página do projeto é aceita no navegador, com limite por endereço e teto de US$ 1 por dia |
| Código malicioso na página | Uma política de segurança só permite o código da própria página |

Antes da publicação, a solução passou por testes de invasão no servidor, na página e na conversa: 44 tentativas pela conversa, 22 em cada IA, sem vazamento. Isso reduz o risco, mas não substitui uma avaliação de segurança do banco.

**Para uso real, faltam:** login do banco, autorização por contrato, registro de acesso, avaliação de LGPD e teste de invasão independente. A demonstração não tem login: qualquer visitante pode abrir os 2 clientes fictícios.

## Arquivos

| Onde | Conteúdo |
|---|---|
| `index.html` | O case completo, em arquivo único |
| `docs/` | Metodologia e Kanban |
| `servidor/src/` | Código da assistente |
| `servidor/dados/` | Clientes fictícios, 10 artigos e 11 motivos resumidos da planilha |
| `servidor/testes/` e `servidor/resultados/` | Cenários, critérios, respostas e notas |

## Uso de IA no projeto

IA apoiou a análise, a redação, o código, os cenários de teste e a avaliação das respostas. As decisões, as premissas e a revisão final são do autor.
