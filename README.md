# Excelência Operacional e IA: contrato, parcelas e descontos

Case técnico sobre atendimento em empréstimo consignado. A proposta: o cliente encontra a explicação no aplicativo, tira a dúvida com uma assistente de IA e chega a uma pessoa quando não conseguir resolver.

**Página do case:** https://junioradn06-prog.github.io/case-excelencia-operacional-ia/

Clientes, contratos, artigos e regras da demonstração são fictícios. A página não representa um produto do Agibank.

## Como avaliar em 5 minutos

1. **Resumo executivo:** o problema, a escolha e a decisão solicitada.
2. **Demonstração:** toque em "Perguntar à assistente" e escreva uma pergunta com as suas palavras. Exemplos que a assistente responde com os dados da cliente Maria: "Quanto peguei e quanto recebi?", "Quanto já paguei?" e "Se eu quitar hoje, quanto economizo?". Abra **Como a resposta foi construída** para ver a origem de cada informação.
3. Ainda na Demonstração, toque em **Transferir para um atendente**: diga que a parcela já foi descontada e acompanhe a transferência simulada.
4. **Análise completa:** as 5 etapas do case, com metodologia, testes e plano de 90 dias, com uma frente por mês.

Não é preciso ter chave de API. Se a IA estiver fora do ar, a página avisa e mostra uma conversa roteirizada, identificada como contingência.

A documentação para avaliação técnica começa em [docs/documentacao-tecnica.md](docs/documentacao-tecnica.md). O andamento e os próximos passos estão no [Kanban do projeto](https://github.com/users/junioradn06-prog/projects/1/views/2).

## O problema e o ganho

- A planilha do case tem 818.430 contatos. Retirei 312.757 solicitações de empréstimo, que são registros de venda. Dos 505.673 contatos de atendimento que restam, 137.290 (27%) não foram resolvidos no primeiro contato.
- A solução começa por 3 motivos de contato: Cópia de Contrato, Parcelas Pagas e Valores debitados. Juntos, somam 79.691 contatos em 6 BUs e 18.945 casos não resolvidos, 14% dos 137.290. O piloto começa pela BU Consignado, que tem 9.327 desses contatos.
- No cenário base, a solução resolveria 22.009 desses contatos sem atendente, nas 6 BUs. São 1.060 horas por trimestre, o equivalente a 3,0 analistas. Com 10 motivos, o potencial chega a 1.910 horas, em uma faixa de 255 a 4.650 entre o cenário conservador e o otimista.

O ganho é uma simulação com premissas declaradas, não resultado medido. Veja a [metodologia](docs/metodologia.md).

## Decisões do projeto

| Decisão | Por que |
|---|---|
| Priorizar por impacto, estratégia, tempo e risco | O volume sozinho não mostra onde uma melhoria resolve mais |
| Começar por contrato, parcelas e descontos | Os 3 motivos usam os mesmos dados do empréstimo, e uma única solução atende aos 3 |
| Resolver primeiro na tela e deixar a IA para a dúvida que sobra | Uma dúvida simples não precisa de conversa |
| O sistema calcula e a IA explica | Valor, data e contagem não podem depender da interpretação da IA |
| Conferir toda resposta da IA antes de mostrá-la | Uma informação errada sobre dinheiro prejudica o cliente |
| Claude Haiku 5.5 como IA principal e GPT-6 Luna como reserva | O Claude foi preferido em 8 de 10 perguntas no teste cego, com 1 avaliador, e é mais rápido e barato. A reserva mantém o atendimento se a principal falhar. O GPT teve menos falhas em uma comparação anterior; por isso, as 2 serão comparadas com avaliação humana antes do piloto |
| A IA entra no piloto com 2 proteções | Ela transfere para uma pessoa o que não sabe responder, e todas as conversas da primeira semana são revisadas por pessoas. Para ampliar, a meta é 95% de aprovação e nenhuma falha crítica |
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

O sistema calcula parcelas, valores e datas. A IA interpreta a pergunta e explica, com os mesmos artigos que o cliente lê no aplicativo. Depois, o sistema confere a resposta com os registros do cliente antes de mostrá-la. Detalhes e troca pelas APIs do banco: [servidor/README.md](servidor/README.md).

## Validação da IA

Nos testes, a assistente teve 83,1% das conversas aprovadas e 4 falhas críticas. A meta é 95% e nenhuma falha crítica. Por isso, ela ainda não pode atender clientes sem acompanhamento. No piloto, ela transfere para uma pessoa o que não sabe responder, e todas as conversas da primeira semana são revisadas por pessoas. A transferência não impede toda resposta errada: nos testes, as 4 falhas críticas chegaram ao cliente.

| Indicador | Solução atual | Versão anterior, avaliação completa | Meta |
|---|---|---|---|
| Conversas de teste | 207, de 69 das 204 situações | 612, das 204 situações | |
| Conversas aprovadas | 83,1% | 81,2% | 95%; ambiciosa de 99% |
| Falhas críticas | 4 | 47 | Nenhuma |
| Transferências necessárias feitas | 78 de 78 | 215 de 219 | Todas |
| Transferências sem necessidade | 8 das 90 conversas que não precisavam de uma pessoa | 21 de 291 | Até 5% |

As 2 colunas não devem ser comparadas número a número: na solução atual, o avaliador automático recebeu também os registros do cliente. Com esse mesmo avaliador e nas mesmas 69 situações, a versão anterior teve 81,6% de aprovação e 16 falhas críticas.

Antes de cada resposta chegar ao cliente, o sistema confere o texto. Nos testes, ele barrou a primeira resposta da IA em 70 das 300 mensagens e pediu uma nova, quase sempre porque citava regra ou procedimento de atendimento sem registro.

Os testes usam clientes fictícios, e quem dá a nota é outra IA. Falta a avaliação por pessoas. Método, limitações e resultados por grupo: [Validação da IA](docs/validacao-da-ia.md). Evolução e comparações: [Histórico de versões](docs/historico-de-versoes.md).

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
