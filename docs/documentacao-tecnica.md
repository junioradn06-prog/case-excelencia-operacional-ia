# Documentação técnica

Ponto de partida para quem quer verificar como a solução foi construída e avaliada.

| Para verificar | Onde está |
|---|---|
| Resultados da solução atual, método, segurança e limitações | [Validação da IA](validacao-da-ia.md) |
| Decisões, falhas, correções e comparações durante a construção | [Histórico de versões](historico-de-versoes.md) |
| Origem dos dados, contas do diagnóstico, priorização e ganho | [Metodologia](metodologia.md) |
| Arquitetura, regras, memória e como executar | [Servidor da assistente](../servidor/README.md) |
| Tarefas e melhorias pendentes | [Kanban](kanban.md) |

## Evidências

| Evidência | Pasta |
|---|---|
| Situações de teste, com a resposta esperada | [`servidor/testes/cenarios/`](../servidor/testes/cenarios) |
| Critérios de avaliação | [`criterios-da-avaliacao.md`](../servidor/testes/criterios-da-avaliacao.md) e [`criterios-v17.md`](../servidor/testes/criterios-v17.md) |
| Conversas completas e notas, com justificativa | [`servidor/resultados/`](../servidor/resultados) |
| Testes automáticos do código | [`servidor/testes/`](../servidor/testes), nos arquivos `*.test.ts` |
| Conversas e notas da solução atual | `v21-regressao-33-claude.json`, `v21-ineditas-20-claude.json` e [`servidor/resultados/v21-avaliacao/`](../servidor/resultados/v21-avaliacao) |
| Recálculo dos indicadores e da estatística | `integridade.py` e `estatistica.py`, em [`servidor/resultados/v20-avaliacao/`](../servidor/resultados/v20-avaliacao) |

## Refazer as contas sem gastar com IA

A partir da pasta `servidor`:

```
npm install
npm run testar
python resultados/v20-avaliacao/integridade.py
python resultados/v20-avaliacao/estatistica.py
```

Os 2 últimos comandos leem só arquivos gravados.
