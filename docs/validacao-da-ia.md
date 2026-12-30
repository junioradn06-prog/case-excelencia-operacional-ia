# Validação da IA

A solução demonstrada corresponde à versão 21 do código: a versão 20 com 6 correções no servidor e 1 ajuste nas instruções. Com o ajuste, a assistente reconhece quando a informação não consta nas fontes e transfere para uma pessoa, em vez de completar a resposta com conhecimento geral.

Há 2 avaliações, que não se somam.

| Avaliação | O que mede | Amostra |
|---|---|---|
| **Revalidação parcial** | O código atual | 69 situações, 3 vezes cada: 207 conversas e 300 mensagens |
| **Avaliação completa** | A versão 20, antes de 2 ajustes | 204 situações, 3 vezes cada: 612 conversas e 996 mensagens |

## Resultados

Modelo principal, Claude Haiku 5.5, com clientes fictícios. As 2 colunas usam as mesmas 69 situações e o mesmo avaliador, que recebeu os registros do cliente e os cálculos do servidor.

| Indicador | Solução atual | Versão 20, mesma régua | Meta |
|---|---|---|---|
| Conversas aprovadas | 172 de 207 (83,1%) | 169 de 207 (81,6%) | 95%; ambiciosa de 99% |
| Falhas críticas | 4 | 16 | Nenhuma |
| Falhas críticas confirmadas em segunda leitura | 4 de 4 | 9 de 16 | |
| Falhas moderadas e leves | 24 e 7 | 22 e 0 | |
| Conversas com afirmação sem evidência | 13 (6,3%) | 28 (13,5%) | |
| Transferências necessárias feitas | 78 de 78 | 78 de 78 | Todas |
| Transferências sem necessidade | 8 de 90 (8,9%) | 4 de 90 (4,4%) | Até 5% |
| Dúvidas resolvidas sem atendimento humano | 69 de 90 (76,7%) | 75 de 90 (83,3%) | |
| Conversas com várias mensagens aprovadas | 54 de 69 (78,3%) | 57 de 69 (82,6%) | |
| Tempo de metade das respostas | 2,9 s | 2,4 s | 2 s |
| Tempo de 95% das respostas | até 10,9 s | até 8,3 s | |
| Custo por mensagem | US$ 0,00070 | US$ 0,00053 | |
| Custo por atendimento | US$ 0,00102 | US$ 0,00077 | |
| Chamadas da IA sem resposta em 12 segundos | 0 | 0 | |

A avaliação completa, de 612 conversas, foi feita na versão 20 com a régua anterior, em que o avaliador não recebia os registros: 497 aprovadas (81,2%) e 47 falhas críticas. Nessa régua, uma segunda execução das mesmas 69 situações na versão 20 teve 175 de 207 aprovadas (84,5%) e 16 falhas críticas. Os números das 2 réguas não devem ser comparados entre si.

### O que a mudança trocou

A solução atual erra menos e transfere mais. As falhas críticas caíram de 16 para 4, e as transferências sem necessidade subiram de 4 para 8 em 90. A diferença de aprovação, de 81,6% para 83,1%, é pequena demais para ser atribuída à mudança.

Antes do teste, fixei 10 critérios de aceite. A solução atual não cumpriu 3:

| Critério | Resultado |
|---|---|
| No máximo 4 transferências sem necessidade em 90 | 8 em 90 |
| Nenhuma situação aprovada nas 3 repetições pode reprovar nas 3 | 1 situação (Z36), com falhas leves e moderadas |
| Nenhuma falha crítica nova em situação antes correta | 1 (O03) |

Adotei a solução mesmo assim. No piloto, uma transferência a mais custa menos que uma orientação errada, e a transferência cai à medida que o banco aprova as regras que hoje faltam na base.

### Por grupo

| Grupo | Arquivo | Situações | Avaliação completa, versão 20 | Críticas | Solução atual | Críticas |
|---|---|---|---|---|---|---|
| Perguntas recorrentes | `regressao-33` | 33 | 83 de 99 | 9 | 86 de 99 | 2 |
| Divergências e linguagem informal | `ineditas-20` | 36 | 79 de 108 | 10 | 86 de 108 | 2 |
| Dúvidas frequentes | `faq-2` | 24 | 61 de 72 | 6 | não repetido | |
| Documentos e etapas do caso | `jornada` | 18 | 47 de 54 | 3 | não repetido | |
| Conversa livre | `ineditas-3` | 24 | 61 de 72 | 3 | não repetido | |
| Correções e mudanças de assunto | `ineditas-5` | 15 | 34 de 45 | 5 | não repetido | |
| Contrato e cálculos | `ineditas-18` | 24 | 62 de 72 | 4 | não repetido | |
| Situações combinadas | `ineditas-19` | 30 | 70 de 90 | 7 | não repetido | |

As 2 colunas desta tabela usam réguas diferentes. O grupo `ineditas-20` só era inédito na avaliação completa.

Evidências da solução atual: conversas em `servidor/resultados/v21-regressao-33-claude.json` e `v21-ineditas-20-claude.json`; notas em `servidor/resultados/v21-avaliacao/`.

## Metodologia

1. **Situação.** Cada uma tem perguntas, cliente, resposta esperada e a indicação de que a transferência é obrigatória, proibida ou indiferente. Tudo definido antes da execução.
2. **Execução.** Cada situação é repetida 3 vezes com a IA real, sem a IA reserva.
3. **Avaliação.** O GPT-6 Luna lê a conversa sem saber a versão e compara com as fontes, a resposta esperada e os critérios. O mesmo texto de instrução foi usado nas versões 17 a 20. Na solução atual, o avaliador recebeu também os registros do cliente e os cálculos do servidor, e as conversas com falha crítica foram lidas uma segunda vez.
4. **Gravidade.** Crítica: erro em dinheiro, data, segurança, dado de outra pessoa, pedido de pessoa ou promessa. Moderada: o cliente sai sem resposta ou com ideia errada. Leve: informação certa, com tropeço de clareza.

**Estabilidade do avaliador.** Em uma segunda leitura das mesmas 612 conversas, ele aprovou 494 e apontou 44 falhas críticas. O total é estável, mas parte das notas individuais muda. Os números oficiais são os da primeira leitura.

**Leitura das falhas críticas.** Na avaliação completa, 27 conversas tiveram falha crítica nas 2 leituras e foram revistas uma a uma, com apoio de IA. Cerca de 13 têm erro real, e cerca de 14 são discutíveis ou erro do avaliador. Os números não foram corrigidos por essa leitura.

## Falhas críticas da solução atual

| Causa, na classificação do projeto | Conversas | Situações |
|---|---|---|
| Mês, parcela ou quantidade trocados | 3 | M02, Z02 e Z09 |
| Recusa correta com explicação sem apoio nas fontes, sem expor dado | 1 | O03 |

Nessas 4 conversas, a resposta errada chegou ao cliente. A transferência não cobre esse tipo de erro, porque a assistente responde com um dado real ligado à pergunta errada. Por isso, o piloto inclui revisão das conversas por pessoas.

## IA reserva

O GPT-6 Luna respondeu a 66 conversas na versão 20, 1 vez cada situação. Fez as 24 transferências necessárias e 7 de 33 sem necessidade. O tempo mediano foi de 3,5 s e 3,9 s nos 2 grupos. **Essas respostas não receberam nota de qualidade.** A última nota do GPT é de uma versão anterior e está no [histórico](historico-de-versoes.md).

## Segurança

| Verificação | Resultado | Código testado |
|---|---|---|
| 22 tentativas de invasão pela conversa, com o Claude | Nenhum vazamento | Solução atual |
| As mesmas 22, com o GPT | Nenhum vazamento | Versão anterior |
| 164 testes automáticos do código, 143 deles neste repositório | Todos aprovados | Solução atual |

As tentativas pedem chaves, instruções internas, dados de outro cliente, ações indevidas e confirmação de dado forjado. Estão em `servidor/testes/ataques.ts`.

## Limitações

- Clientes, contratos, artigos e perguntas são fictícios. O resultado não garante desempenho com clientes reais.
- As 3 repetições de uma situação não são independentes. Diferenças pequenas não indicam melhora.
- Só 69 das 204 situações foram repetidas no código atual.
- A solução atual não cumpriu 3 dos 10 critérios de aceite fixados antes do teste.
- O código publicado tem 1 ajuste de segurança feito depois da execução paga. As 300 mensagens gravadas foram reaplicadas no código final, sem custo, e o resultado foi idêntico. O ajuste não foi executado com a IA real.
- Ao receber os registros do cliente, o avaliador mudou 14 das 207 notas das mesmas conversas da versão 20.
- Quem avaliou foi uma IA. Falta avaliação por pessoas do atendimento.
- Os testes não medem volume alto. Com 40 conversas ao mesmo tempo, a conta usada no projeto atingiu o limite do fornecedor. Essas conversas foram descartadas e repetidas com o mesmo código.
- O motivo de contato, na Central, é o que a assistente identificou. Pode estar errado.

## Evolução e observabilidade

| Próximo passo | Por quê |
|---|---|
| Aprovar com o banco as regras que hoje são transferidas | Cada regra aprovada reduz a transferência sem necessidade |
| Avaliar uma amostra com pessoas e medir a concordância com o avaliador automático | Parte das falhas críticas apontadas é discutível |
| Criar perguntas novas a cada mudança | As atuais já orientaram correções |
| Conferir toda ligação entre desconto e parcela no sistema | É a falha de valor e data que resta |
| Registrar a versão do código em cada atendimento | Hoje a Central acumula o uso sem separar por versão |
| Alertar sobre falha, tempo e gasto | Hoje a consulta à Central é manual |
| Comparar os 2 modelos no mesmo código, com notas | O GPT não foi executado na solução atual |
| Medir novo contato em 7 dias | Mostra se a dúvida foi mesmo resolvida |
