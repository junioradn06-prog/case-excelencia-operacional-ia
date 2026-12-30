# Excelência Operacional e IA: contrato, parcelas e descontos

Case técnico sobre atendimento em empréstimo consignado. A proposta: o cliente encontra a explicação no aplicativo, tira a dúvida com uma assistente de IA e chega a uma pessoa quando não conseguir resolver.

**Página do case:** https://junioradn06-prog.github.io/case-excelencia-operacional-ia/

Clientes, contratos, artigos e regras da demonstração são fictícios. A página não representa um produto do Agibank.

## Como avaliar em 5 minutos

1. **Resumo executivo:** o problema, a escolha e a decisão solicitada.
2. **Demonstração:** toque em "Perguntar à assistente" e escreva uma pergunta com as suas palavras. Abra **Como a resposta foi construída** para ver a origem de cada informação.
3. Ainda na Demonstração, toque em **Transferir para um atendente**: diga que a parcela já foi descontada e acompanhe a transferência simulada.
4. **Análise completa:** as 5 etapas do case, com metodologia, testes e plano de 90 dias, com uma frente por mês.

Não é preciso ter chave de API. Se a IA estiver fora do ar, a página avisa e mostra uma conversa roteirizada, identificada como contingência.

A documentação para avaliação técnica começa em [docs/documentacao-tecnica.md](docs/documentacao-tecnica.md). O andamento e os próximos passos estão no [Kanban do projeto](https://github.com/users/junioradn06-prog/projects/1/views/2).

## O problema e o ganho

- A base tem 818.430 contatos. No recorte de atendimento, com 505.673, 27% não são resolvidos no primeiro contato.
- A jornada inicial reúne Cópia de Contrato, Parcelas Pagas e Valores debitados: 79.691 contatos. Eles reúnem 18.945 casos não resolvidos, 14% do total.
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
| Claude Haiku 5.5 como principal e GPT-6 Luna como reserva | O Claude foi preferido em 8 de 10 perguntas no teste cego, com 1 avaliador, e é mais rápido e barato. O GPT teve menos falhas na comparação feita durante a construção, por isso os 2 serão comparados com avaliação humana antes do piloto. A IA entra no piloto com contenção: transfere o que não sabe e tem as conversas revisadas por pessoas. Para ampliar, a meta é 95% de aprovação e nenhuma falha crítica. A reserva mantém o atendimento se o principal falhar |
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

## Validação da IA

A solução ainda não está pronta para atender clientes sem acompanhamento: está abaixo da meta de 95% e tem 4 falhas críticas. No piloto, ela transfere para uma pessoa o que não sabe responder, e todas as conversas da primeira semana são revisadas por pessoas.

| Indicador | Solução atual, revalidação parcial | Avaliação completa, versão anterior | Meta |
|---|---|---|---|
| Amostra | 69 situações, 207 conversas | 204 situações, 612 conversas | |
| Conversas aprovadas | 83,1% | 81,2% | 95%; ambiciosa de 99% |
| Falhas críticas | 4 | 47 | Nenhuma |
| Transferências necessárias feitas | 78 de 78 | 215 de 219 | Todas |
| Transferências sem necessidade | 8 de 90 | 21 de 291 | Até 5% |

As 2 avaliações usam réguas diferentes: na solução atual, o avaliador recebeu os registros do cliente. Na mesma régua e nas mesmas 207 conversas, a versão anterior teve 81,6% de aprovação e 16 falhas críticas.

Os testes usam clientes fictícios e avaliação automática. Método, limitações e resultados por grupo: [Validação da IA](docs/validacao-da-ia.md). Evolução e comparações: [Histórico de versões](docs/historico-de-versoes.md).

## Segurança

| Risco | Proteção |
|---|---|
| Chave exposta | As chaves são segredos do servidor. Não estão na página, no código nem neste repositório |
| Dados de clientes | Não há cliente real. Cada conversa recebe só os dados do cliente fictício escolhido e tem um código secreto próprio |
| CPF, cartão ou senha digitados | A mensagem é descartada antes de ir para a IA |
| Pedido para a IA burlar regras | Ela não tem acesso a chaves, a outro cliente nem a ações como pagar ou cancelar |
| Uso por outros sites e excesso de mensagens | Só a página do projeto é aceita no navegador, com limite por endereço e teto de US$ 1 por dia |
| Código malicioso na página | Uma política de segurança só permite o código da própria página |

A solução atual passou por 22 tentativas de invasão pela conversa, com o Claude, sem vazamento. Isso reduz o risco, mas não substitui uma avaliação de segurança do banco.

**Para uso real, faltam:** login do banco, autorização por contrato, registro de acesso, avaliação de LGPD e teste de invasão independente. A demonstração não tem login: qualquer visitante pode abrir os 2 clientes fictícios.

## Arquivos

| Onde | Conteúdo |
|---|---|
| `index.html` | O case completo, em arquivo único |
| [`docs/documentacao-tecnica.md`](docs/documentacao-tecnica.md) | Índice da documentação: validação, histórico, metodologia e Kanban |
| `servidor/src/` | Código da assistente |
| `servidor/dados/` | Clientes fictícios, 10 artigos e 11 motivos resumidos da planilha |
| `servidor/testes/` e `servidor/resultados/` | Cenários, critérios, respostas e notas |
