# Metodologia e rastreabilidade dos dados

Como os dados, as contas e o ganho foram tratados. A avaliação da assistente está em [Validação da IA](validacao-da-ia.md) e a evolução do código, no [Histórico de versões](historico-de-versoes.md).

## 4 tipos de dado

| Tipo | O que inclui | Como foi tratado |
|---|---|---|
| Original | Planilha fornecida pelo Agibank: contatos, resolução, satisfação e áreas | Usada sem acrescentar nem alterar contatos |
| Derivado | Casos não resolvidos, insatisfação estimada, natureza da demanda e notas de prioridade | Calculado da planilha; natureza e notas de julgamento são classificação do projeto |
| Sintético | Clientes, contratos, artigos e perguntas de teste | Criado para a demonstração; não entra no diagnóstico nem no ganho |
| Premissas e simulações | Contatos evitados, horas e analistas | Volumes da planilha com premissas declaradas |

A planilha do case não está neste repositório.

## Dados fictícios e técnica

| Item | Arquivo | Técnica | Papel da IA |
|---|---|---|---|
| 2 clientes, com contrato, parcelas, pagamentos e descontos | `servidor/dados/clientes.json` | Casos construídos por regra: valor fixo, vencimento no dia 8 e desconto no mês anterior. `servidor/src/caso.ts` recusa registro incoerente | Apoio na criação dos registros |
| 10 artigos de dúvidas frequentes, na versão 3 | `servidor/dados/faq.json` | Redação própria, a partir dos motivos da planilha e de dúvidas públicas | Apoio na redação |
| Cenários de teste | `servidor/testes/cenarios/` | Perguntas por categoria de risco, com resultado esperado definido antes da execução | As rodadas independentes 2, 3 e 4 e as perguntas sobre os 4 artigos foram escritas por agentes de IA que não viram as instruções da assistente |

## Contas

| O que | Como |
|---|---|
| Resolução e Pareto | Casos não resolvidos = contatos × (1 − resolução), somados por motivo e por área |
| Natureza da demanda | Cada um dos 264 motivos foi classificado em solicitação, orientação ou reclamação |
| Priorização | Média de 4 critérios de 1 a 5. Impacto vem da planilha; estratégia, tempo e risco são julgamento do projeto |
| Teste da priorização: Monte Carlo | 10.000 simulações, semente 29122026. Os pesos dos 4 critérios variam e as notas de julgamento mudam até 1 ponto; o impacto é preservado |
| Ganho: 3 cenários | Conservador, base e otimista, com valores fixos. O tempo médio de atendimento é o mesmo nos 3; muda a parte do esforço evitada, além da adoção e da resolução |
| Sensibilidade | Uma premissa muda por vez, com as outras no cenário base. São 6: uso da tela, tempo de atendimento (±1 minuto), tempo retirado, uso da assistente, resolução pela IA e parte resolvível na tela |

No Monte Carlo, os 3 motivos da jornada aparecem juntos entre os 4 primeiros em **40%** das simulações. Separados: Valores debitados em 86%, Cópia de Contrato em 81% e Parcelas Pagas em 66%. Proposta em Andamento aparece em 96%.

A escolha dos 3 motivos também se apoia no uso dos mesmos dados: contrato, parcelas e descontos tratam do mesmo empréstimo.

## Benchmark de atendimento e autosserviço

Consulta em 29/12/2026 a páginas públicas de Agibank, Itaú, Bmg e Paraná Banco, em 3 canais separados: perguntas frequentes do site, página do banco no Reclame Aqui e blog. As fontes, com links, estão na página do case, na etapa Diagnóstico.

- **Como lemos:** para cada tema pós-contratação, registramos se a página orienta, se oferece caminho digital, se manda ao atendimento ou se não localizamos conteúdo. Não há nota nem ranking.
- **Limites:** não entramos em área logada nem testamos os serviços até o fim. "Não localizamos" vale para as fontes consultadas. Não foi possível acessar o blog do Paraná Banco durante a pesquisa, e ele não foi avaliado.
- **Prazos do Itaú:** o site conta até 7 dias úteis após receber o valor; o Reclame Aqui, até 5 dias úteis após a liquidação. Os marcos são diferentes e há ressalva por convênio, por isso não tratamos como contradição.
- **Uso:** apoia hipóteses e o conteúdo dos artigos. Não explica a causa dos 79.691 contatos e não altera cálculo, prioridade ou ganho. Informação de outro banco não entra na base da assistente.

O conceito de liquidação antecipada do artigo sobre quitar segue a [página do Banco Central](https://www.bcb.gov.br/meubc/faqs/p/o-que-e-a-liquidacao-antecipada).

## Revisão de 4 artigos

| Artigo | Antes | Depois |
|---|---|---|
| Desconto antes do vencimento | Dizia "você não paga 2 vezes", sem consultar o caso | Explica a regra deste contrato, com exemplo de mês |
| Parece que descontaram 2 vezes | Afirmava que cada desconto paga uma parcela diferente | Mostra como conferir e quando pedir análise |
| Já descontaram, mas aparece em aberto | Prometia encaminhar o caso | Explica a diferença entre registros; quem encaminha é o sistema |
| Quitar ou adiantar | Só tratava do valor para quitar | Diferencia adiantar e quitar e cita a redução proporcional dos juros |

Versões usadas nos testes: 1 nas rodadas 1 a 3; 2 na rodada 4 e na regressão dela, com ajuste no nome de um botão e no filtro de 2 artigos; 3 na revisão, gravada no campo `faq` dos resultados. Depois da primeira medição da versão 3, só as palavras de busca de um artigo mudaram.

## O que depende de homologação do banco

Os 10 artigos são fictícios. Antes de um uso real, as áreas responsáveis precisam confirmar:

| Artigo | O que confirmar |
|---|---|
| Desconto antes do vencimento | Regra que liga cada desconto à parcela, por convênio |
| Parece que descontaram 2 vezes | Critério para tratar como cobrança duplicada e prazo de análise |
| Já descontaram, mas aparece em aberto | Tempo entre o desconto no benefício e o registro no banco |
| Quitar ou adiantar | Canal, cálculo, validade do valor, ordem das parcelas antecipadas e prazo de baixa |
| Nome sujo | Regra de atraso e de negativação |
| Desconto que não reconheço | Procedimento de contestação e prazo |
| Contrato, valor da parcela, fim do empréstimo e novo empréstimo | Onde o documento fica, exceções e canais |

## Evidência externa

Relatos públicos do Reclame Aqui e páginas públicas do banco ajudaram a formular hipóteses. São evidência qualitativa: não medem frequência, não representam todos os clientes e não alteram nenhum número da planilha.

## Contrato fictício de Maria

| Etapa | Como foi feito |
|---|---|
| Geração | Programa `servidor/dados/gerar_contrato_maria.py`: parcela de R$ 183,86 em 48 vezes, com taxa de 1,64% ao mês, IOF e data de contratação como premissas; o CET é calculado |
| Cálculo | Juros compostos por dias corridos. O valor contratado é o valor presente das 48 parcelas |
| Conferência | Segundo programa, independente, em `servidor/testes/gerar_gabarito_calculos.py`, comparado com o cálculo do servidor |
| Cláusulas | Textos próprios. Não reproduzem documento do banco |

Quitação e antecipação são simulações com essas premissas. Paulo continua com o contrato incompleto, para mostrar o que acontece quando falta informação.

## Limitações

- A planilha não informa período, canal, tempo de atendimento, custo nem causa. O trimestre é premissa do projeto.
- A satisfação é uma taxa, sem o número de respostas. Cartões Múltiplos não tem esse dado.
- Hora liberada não é economia garantida nem redução de quadro.
- A base é sintética. O piloto precisa confirmar os resultados com dados reais.
