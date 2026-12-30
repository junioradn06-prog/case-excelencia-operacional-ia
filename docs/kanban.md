# Kanban do projeto

Quadro completo, com descrição, fase, responsável e critério de pronto: [GitHub Projects](https://github.com/users/junioradn06-prog/projects/1/views/2).

| Coluna | O que reúne |
|---|---|
| Concluído | Diagnóstico, priorização, pesquisa no Reclame Aqui, benchmark, processo, aplicativo, artigos, assistente, segurança, testes, Central e simulação |
| Em andamento | Publicação e preparação para a banca |
| Próximos passos, com o banco | Melhorias da assistente antes de produção e as 3 frentes do plano de 90 dias |
| Backlog | O que vem depois do dia 90 |

## Plano de 90 dias

Uma frente por mês. As causas de cada frente são investigadas no mês anterior. Os responsáveis são sugestões de papel; o banco precisa indicar as pessoas.

| Período | Entrega | Responsável sugerido | Critério de pronto |
|---|---|---|---|
| Dias 1 a 7 | Medição da situação atual | Excelência Operacional | Resolução, retorno em 7 dias e tempo medidos |
| Dias 1 a 7 | Validação do processo e dos artigos | Atendimento, Produto e Jurídico | Textos aprovados pela área dona |
| Dias 1 a 7 | Comparação das 2 IAs, com avaliação humana | Excelência Operacional e Atendimento | IA principal confirmada com notas de pessoas |
| Dias 8 a 14 | Contenção da assistente | Excelência Operacional e Atendimento | A assistente transfere o que não sabe, e todas as conversas da 1ª semana são revisadas por pessoas |
| Dias 8 a 28 | Calibração semanal da assistente | Excelência Operacional e Atendimento | Meta para ampliar: 95% de aprovação e nenhuma falha crítica, em avaliação por pessoas. Meta ambiciosa: 99% |
| Dias 1 a 7 | Integração com os dados do contrato | Tecnologia e Segurança | Aprovação de segurança e privacidade |
| Dias 8 a 28 | Piloto no Consignado, com revisões nos dias 14, 21 e 28 | Excelência Operacional e Atendimento | Decisão até o dia 30: ampliar, ajustar ou encerrar |
| Dias 31 a 60 | Ampliação para Crédito Pessoal | Produto e Atendimento | Solução em uso, sem piora na satisfação |
| Dias 31 a 60 | Piloto de Proposta em Andamento | Produto e Excelência Operacional | Decisão de ampliar, ajustar ou encerrar |
| Dias 61 a 90 | Conta Digital: orientação e falhas | Produto Conta Digital e Tecnologia | Decisão sobre a orientação e plano de correção com responsável |

O dia 1 começa com a equipe definida e o acesso aos dados liberado.

## Calibração da assistente no piloto

Nos testes, a assistente teve 83,1% das conversas aprovadas e 4 falhas críticas. Ela entra no piloto com contenção e é calibrada a cada semana, até a meta de 95%.

| Melhoria | Exemplo do teste | Critério de pronto |
|---|---|---|
| Corrigir erros de mês e de quantidade | Disse que o desconto de fevereiro paga a parcela de fevereiro. O certo é a de março | Nenhum erro de data, valor ou quantidade em 100 conversas revisadas por pessoas |
| Aprovar com o banco as regras que faltam na base | A cliente perguntou se a filha pode falar com o banco por ela. A assistente disse que não tem essa regra e transferiu | Regra aprovada pela área dona e incluída na base; a pergunta deixa de ser transferida |
| Reduzir transferências sem necessidade | Transferiu a pergunta sobre contar com o benefício inteiro em janeiro, depois de já ter informado o desconto previsto. Foram 8 em 90 conversas | No máximo 5% sem necessidade, sem perder nenhuma necessária |
| Chegar a 95% de aprovação | 83,1% nos testes automatizados | 95% em avaliação por pessoas, com perguntas novas, e nenhuma falha crítica. Meta ambiciosa: 99% |
| Preparar para horário de pico | 40 conversas ao mesmo tempo passaram do limite da conta usada no projeto | Resposta típica em até 2 segundos no volume previsto |

## Riscos acompanhados

| Risco | Sinal de alerta | Resposta |
|---|---|---|
| Resposta errada da IA | Falha crítica na revisão das conversas | Pausar o tema, corrigir e testar de novo |
| Cliente retido na assistente | Pedido de pessoa não atendido ou abandono | Transferir na hora e revisar a regra |
| Uso menor que o previsto | Poucas aberturas da tela ou da assistente | Rever o acesso e refazer a simulação |
| Prejuízo a clientes idosos | Resultado pior nesse grupo | Interromper a ampliação para o grupo |
| Dados que não batem entre sistemas | Aumento desses casos | Transferir para uma pessoa e tratar a origem |
