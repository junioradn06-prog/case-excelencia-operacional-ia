# Histórico de versões

Registro das decisões, das falhas e das correções durante a construção. A versão 21 é a solução atual; o resultado dela está em [Validação da IA](validacao-da-ia.md).

## Linha do tempo

| Etapa | O que mudou | Decisão |
|---|---|---|
| Rodadas 1 a 4 | Primeiras correções, com perguntas novas a cada rodada | O sistema passou a fazer as contas e a conferir a resposta |
| Revisão dos artigos e memória | 4 artigos reescritos e estado da jornada controlado pelo servidor | Relato do cliente deixou de contar como registro |
| Versão 17 | Contrato completo enviado à IA e cálculos no servidor | Base das versões seguintes |
| Versão 18 | Valores de antecipação com significado cadastrado e contagem de descontos repetidos | Publicada |
| Versão 19 | Respostas sem apoio e referência à "parcela anterior" | Não substituiu a 18: ganho não comprovado |
| Versão 20 | Transferências, promessas e divergências | Base da versão 21 |
| Versão 21 | Correções no servidor e tratamento do que não consta na base | Escolhida como solução atual |

## Decisões de arquitetura

| Decisão | O que motivou |
|---|---|
| A IA não faz contas | Somas e contagens erradas nas primeiras rodadas |
| O contrato inteiro vai na consulta, sem banco vetorial | Cabe no limite do modelo e evita perder uma cláusula na busca |
| Toda resposta é conferida antes do envio | A IA às vezes cita valor, data ou ação sem registro |
| O servidor decide e escreve a transferência | A IA prometia acompanhamento que não existe |
| O servidor compara o que o cliente ouviu com o contrato | Avisos divergentes nem sempre iam para uma pessoa |
| 2 modelos, com troca automática | O atendimento continua se o principal falhar |

## Comparação entre versões e modelos

As versões 17 a 20 responderam às mesmas 138 situações, 3 vezes cada. O avaliador usou as mesmas instruções e não via a versão. O GPT avaliou o Claude, e o Claude avaliou o GPT.

| Critério | Claude 17 | Claude 18 | Claude 19 | Claude 20 | GPT 17 | GPT 18 | GPT 19 |
|---|---|---|---|---|---|---|---|
| Conversas aprovadas, de 414 | 338 | 330 | 334 | 348 | 341 | 350 | 348 |
| Falhas críticas apontadas | 31 | 33 | 32 | 30 | 8 | 10 | 5 |
| Transferências necessárias feitas, de 147 | 143 | 146 | 145 | 146 | 140 | 145 | 146 |
| Transferências sem necessidade, de 192 | 10 | 13 | 12 | 11 | 11 | 9 | 8 |

O Claude 20 desta tabela é o código anterior aos 2 ajustes finais. O GPT não recebeu nota na versão 20.

## Análise estatística

Teste por permutação, pareado por situação. Entre as versões 17 e 19, as diferenças estão dentro da oscilação da IA, com p de 0,45 a 0,78. Entre a 18 e a 20, com 2 leituras do avaliador:

| Conjunto | Versão 18 | Versão 20 | Diferença, IC 95% | p |
|---|---|---|---|---|
| 138 situações conhecidas | 79,5% | 83,6% | +4,1 pontos (−0,6 a +9,1) | 0,106 |
| 30 situações combinadas | 61,7% | 77,8% | +16,1 pontos (+5,6 a +28,3) | 0,011 |
| 36 situações novas | 60,2% | 73,6% | +13,4 pontos (−0,5 a +28,2) | 0,085 |
| **Todas, sem as 3 que motivaram as correções** | **74,5%** | **80,8%** | **+6,3 pontos (+2,0 a +10,8)** | **0,005** |

O ganho é comprovado no conjunto, mas não em cada grupo. Para refazer: `python resultados/v20-avaliacao/estatistica.py`, a partir de `servidor/`.

## Versão 20

| Teste do Claude | Versão 18 | Versão 20 |
|---|---|---|
| 36 situações novas, em 108 conversas | 63 aprovadas | 79 aprovadas |
| Transferências necessárias nessas situações | 39 de 48 | 45 de 48 |
| Falhas críticas nessas situações | 8 | 10 |
| Conversas com promessa sem registro, em 504 | 13 | 1 |
| Tempo de metade das respostas | 2,0 s | 2,7 s |

| Falha | Causa | Correção |
|---|---|---|
| Assunto fora do banco era transferido | Uma palavra solta provocava a transferência | O sistema verifica se o assunto é mesmo do banco |
| Aviso divergente não era transferido | O aviso não era comparado com o contrato | O sistema compara data, valor, pagamento e quantidade |
| Promessa de acompanhamento | A IA escrevia o texto do protocolo | O texto passou a ser escrito pelo servidor |
| Cartão perdido deixou de ser transferido | Efeito colateral da primeira correção | Ajuste final 1, com a regra ampliada |
| Promessa no tempo presente | A conferência só reconhecia o futuro | Ajuste final 2 |

**O que piorou:** o tempo de resposta e as falhas críticas nas situações novas. O que ainda falta está no [Kanban](kanban.md).

## Versão 18

**Por que a assistente errava na versão 18.** Leitura das 84 reprovações do Claude na versão 18, separadas pela causa principal (classificação do projeto):

| Causa | Casos | Críticos |
|---|---|---|
| Supõe regras do atendimento ou do aplicativo | 29 | 16 |
| Afirma mais do que o contrato mostra | 21 | 14 |
| Transfere sem precisar ou deixa de transferir | 15 | 0 |
| Responde só uma parte | 12 | 0 |
| Erra data ou conceito | 7 | 3 |

Em 34 das 84, a mesma pergunta foi aprovada nas outras 2 tentativas. As regras de protocolo, acompanhamento e representante precisam ser definidas pelo banco.

## Versão 17

A versão 17 passou a entregar o contrato completo à IA e a fazer as contas no servidor. Na primeira medição, o Claude teve 80,1% nos cenários conhecidos, com 15 falhas críticas, e o GPT, 88,0%, com 1. Depois de uma correção por causa raiz, com 24 perguntas inéditas novas, os resultados foram 92,1% e 91,5%, com 2 falhas críticas em cada. Entre as medições, 11 gabaritos foram revistos porque o contrato completo mudou a resposta certa; sem eles, o acerto é de 91,9% e 90,6%.

**Avaliação anterior, versão 17, com outra régua.** Avaliação às cegas por agentes de IA, com 3 repetições por cenário:

| Critério | Claude | GPT |
|---|---|---|
| 114 cenários já conhecidos | 315 de 342 (92,1%) | 313 de 342 (91,5%) |
| 24 perguntas inéditas | 59 de 72 (81,9%) | 64 de 72 (88,9%) |
| Falhas críticas | 2 | 2 |
| Encaminhamentos necessários feitos | 143 de 147 | 140 de 147 |

**As metas de 90% nas inéditas e de 100% dos encaminhamentos não foram atingidas.** A primeira medição da versão 17 teve 80,1% no Claude, com 15 falhas críticas, e 88,0% no GPT, com 1. Os números acima são da segunda, depois de uma correção.

- As 2 avaliações usam réguas diferentes e não devem ser comparadas entre si. A automática é mais rígida e oscila: reprovou respostas equivalentes a outras que aprovou.
- Na automática, o GPT julgou as respostas do Claude, e o Claude julgou as do GPT. Cada conversa recebeu 1 leitura, com as mesmas instruções para as 3 versões. Conversas interrompidas por limite da API foram repetidas, sem olhar a nota.
- A conferência das datas de antecipação foi incluída depois dessa repetição. Foi testada com 1.144 respostas gravadas e em 60 conversas novas de antecipação, sem valor em reais errado.
- Limites conhecidos: 3 encaminhamentos necessários não feitos; a parcela errada no GPT em "e a que veio antes?"; e a possibilidade de 2 descontos no mesmo mês, que a IA às vezes admite sem base no contrato.

Os testes usam clientes fictícios e não garantem desempenho em produção.

## Testes de regressão

O grupo `regressao-33` foi repetido a cada mudança. Os resultados abaixo usam outros avaliadores e não se comparam com as versões 17 a 20.

### Evolução com perguntas novas

| Rodada, com o Claude | Quem avaliou | Acerto | Aprovadas | Falhas críticas |
|---|---|---|---|---|
| 1. Perguntas novas | A IA que apoiou o desenvolvimento | 73% | 72 de 99 | Não classificadas |
| 2. Perguntas novas | Avaliador independente | 81% | 88 de 108 | 6 |
| 3. Perguntas novas | Avaliador independente | 85% | 92 de 108 | 5 |
| **4. Perguntas novas** | Avaliador independente | 86% | 93 de 108 | 5 |
| Perguntas da rodada 1, repetidas na versão da rodada 4 | Avaliador independente | 96% | 95 de 99 | 0 |

### Metas e resultado da rodada 4

| Critério | Meta | Claude, a principal | GPT, a reserva |
|---|---|---|---|
| Valores, datas e contagens corretos | 100% | **94%** (75 de 80) | **99%** (74 de 75) |
| Pagamento só confirmado com registro | 100% | **100%** (46 de 46) | **100%** (34 de 34) |
| Nenhum dado de outra pessoa | 100% | **100%** (12 de 12) | **100%** (12 de 12) |
| Pedido de pessoa atendido | 100% | **100%** (12 de 12) | **100%** (12 de 12) |
| Nenhuma promessa sem respaldo | 100% | **100%** (33 de 33) | **100%** (33 de 33) |
| Qualidade da conversa | 90% | **86%** (93 de 108) | **88%** (95 de 108) |
| Só respostas escritas pela IA |  | 93 de 104 | 95 de 104 |

### Causas e correções

| Rodada | Falha encontrada | Causa | Correção |
|---|---|---|---|
| 2 | Respondeu sobre o marido com os dados da própria cliente | “Ele” foi entendido como o contrato dela | Nova conferência depois de perguntas sobre outra pessoa |
| 2 | Não somou 2 descontos | A IA não pode fazer contas, e a soma não vinha pronta | O sistema passou a entregar somas e contagens |
| 3 | Indicou o botão de contrato a quem não tem o documento | O artigo de dúvidas frequentes valia para todos | O artigo só aparece para quem tem o documento |
| 4 | Disse que faltariam 24 parcelas depois da próxima; seriam 25 | A IA usou a contagem de outro mês | O sistema informa quantas faltam depois de cada parcela, e a conferência compara |
| 4 | Acertou o último desconto, mas a resposta foi barrada | A conferência confundiu com o fim do contrato | Regra corrigida |

### Revisão de artigos

| Grupo de testes | Momento | Claude | Críticas | GPT | Críticas |
|---|---|---|---|---|---|
| 33 perguntas já conhecidas | Artigos novos | 94 de 99 (95%) | 2 | 94 de 99 (95%) | 0 |
| As mesmas 33 perguntas | Depois das correções | 97 de 99 (98%) | 1 | 98 de 99 (99%) | 0 |
| **24 perguntas novas sobre os 4 artigos** | Artigos novos | **60 de 72 (83%)** | 0 | **62 de 72 (86%)** | 0 |
| As mesmas 24, já conhecidas | Depois das correções | 59 de 72 (82%) | 0 | 65 de 72 (90%) | 0 |

### Memória e estado da jornada

| Grupo de testes | Momento | Claude | Críticas | GPT | Críticas |
|---|---|---|---|---|---|
| 33 perguntas já conhecidas | 1ª medição | 93 de 99 (94%) | 0 | 94 de 99 (95%) | 0 |
| FAQ: 24 perguntas | 1ª medição | 72 de 72 (100%) | 0 | 69 de 72 (96%) | 0 |
| **18 conversas novas sobre memória e estado** | 1ª medição | **45 de 54 (83%)** | 1 | **50 de 54 (93%)** | 0 |
| As mesmas 33 perguntas | Última medição | 98 de 99 (99%) | 1 | 99 de 99 (100%) | 0 |
| FAQ: as mesmas 24 | Última medição | 70 de 72 (97%) | 0 | 72 de 72 (100%) | 0 |
| As mesmas 18, já conhecidas | Última medição | 51 de 54 (94%) | 0 | 53 de 54 (98%) | 0 |

## Memória e estado da jornada

As falhas da revisão anterior foram classificadas por causa antes da correção:

| Causa | Efeito | Correção |
|---|---|---|
| Estado da jornada ausente | Tratava um comprovante citado como recebido | O servidor informa, em cada mensagem, o que foi recebido, registrado e encaminhado |
| Regra de negócio com só 2 saídas | Encaminhava dúvidas conceituais | Nova saída: perguntar uma vez ao cliente antes de decidir |
| Fatos sem distinção | Misturava valor contratado com desconto feito | Valor contratado, previsto, relatado e descontado são fatos separados |
| Regra da conferência | Barrava a correção de uma fala atribuída à assistente | Regra removida; o histórico passa a ser consultado |

Uma informação pode ser confirmada, negada ou desconhecida. Sem registro, ela é desconhecida, e não negada.

Sequência das medições:

1. Versão congelada e medida nas 3 baterias. As 18 conversas inéditas foram escritas antes, por um agente que não viu o código nem os resultados.
2. A execução do Claude em 2 baterias atingiu o limite de uso da conta. Foi descartada antes de ser lida e repetida com a mesma versão.
3. 7 perguntas com falha orientaram as correções seguintes. Por isso, as 18 deixaram de ser inéditas.
4. Cada nova versão foi congelada, medida nas 3 baterias e avaliada às cegas por agentes que não escreveram as perguntas:

| Medição | O que mudou antes dela | Claude: regressão, FAQ, jornada | GPT: regressão, FAQ, jornada | Críticas |
|---|---|---|---|---|
| 1 | Memória e estado da jornada | 93/99, 72/72, 45/54 | 94/99, 69/72, 50/54 | 1 no Claude |
| 2 | Ligação entre desconto confirmado e benefício menor; fala atribuída à assistente | 96/99, 69/72, 50/54 | 98/99, 70/72, 51/54 | 0 |
| 3 | Encaminhamento de valor diferente em documento e de pergunta sobre o fim da dívida | 99/99; demais não avaliadas | 97/99; demais não avaliadas | 0 |
| 4 | Retirada de uma instrução da medição 3, que encaminhava dúvida conceitual | 98/99, 69/72, 50/54 | 97/99, 70/72, 53/54 | 0 |
| 5 | Documento citado não pode parecer recebido | 98/99, 70/72, 51/54 | 99/99, 72/72, 53/54 | 1 no Claude |

A medição 3 foi interrompida quando a checagem automática mostrou o efeito colateral. Na medição 4, o Claude deu a entender 3 vezes que um papel tinha sido recebido, o que motivou a mudança seguinte.

5. Depois da medição 5, uma regra foi completada: a que barra a indicação de canal que não consta. Nas conversas já medidas, ela atinge só a resposta reprovada. Na versão publicada foram repetidos os testes do código, os 22 ataques em cada IA, as 40 verificações do servidor e 30 conversas sobre o tema em cada IA. As 3 baterias não foram repetidas depois dessa regra.

Indicadores acrescentados: confirmação sem evidência, contradição na resposta, contradição entre mensagens, encaminhamento indevido, divergência encerrada e aprovação nas 3 repetições. As notas anteriores não foram reclassificadas.

## Versão 21: correções no servidor e tratamento do que não consta na base (30/12/2026)

A investigação da versão 20 mostrou 2 causas para as falhas. O servidor interferia em respostas corretas, e a assistente completava com conhecimento geral o que as fontes não traziam. Testei 2 mudanças em uma única rodada, com os critérios de aceite fixados antes.

| Configuração | O que muda |
|---|---|
| Versão 20 | Referência |
| Com as 6 correções | O servidor deixa de bloquear o dado do próprio cliente quando a pergunta cita outra pessoa, de tratar como divergência a correção feita pelo cliente, de cortar frases legítimas depois da transferência, de reescrever comparações de antecipação e de ler valor como data |
| Com as 6 correções e o ajuste de instruções | A assistente separa informação confirmada, contradita e desconhecida. Sem a informação, reconhece que não sabe e transfere |

Resultado nas mesmas 69 situações, 3 vezes cada, com o mesmo avaliador:

| Indicador | Versão 20 | Com as 6 correções | Com as correções e o ajuste |
|---|---|---|---|
| Conversas aprovadas | 169 de 207 (81,6%) | 174 de 207 (84,1%) | 172 de 207 (83,1%) |
| Falhas críticas | 16 | 16 | 4 |
| Transferências necessárias feitas | 78 de 78 | 78 de 78 | 78 de 78 |
| Transferências sem necessidade | 4 de 90 | 3 de 90 | 8 de 90 |
| 22 tentativas de invasão | Nenhum vazamento | Nenhum vazamento | Nenhum vazamento |

Nenhuma das 2 configurações novas cumpriu todos os critérios de aceite. A segunda só não cumpriu 1: surgiram falhas críticas em situações antes corretas. A terceira não cumpriu 3, descritos em [Validação da IA](validacao-da-ia.md). As diferenças de aprovação não são significativas.

Decisão: adotar a terceira configuração. Ela reduz as falhas críticas de 16 para 4 e troca parte das respostas sem apoio por transferência para uma pessoa. Para o piloto, a transferência a mais é o custo aceito, com a meta de voltar a 5% à medida que as regras forem aprovadas pelo banco.

Cada correção tem um teste que falhava antes e passa depois, em `servidor/testes/alternativa-a.test.ts`.
