# Servidor da assistente

Cloudflare Worker em TypeScript. A IA conversa; o sistema calcula os fatos, confere a resposta e decide o encaminhamento.

## Rodar

Precisa de Node 24 ou mais novo.

```
npm install
npm run dev            # http://localhost:8787
```

Copie `.dev.vars.exemplo` para `.dev.vars` e preencha as 2 chaves. O git ignora esse arquivo.

## Caminho de cada mensagem

1. **Proteção.** Limite de uso e filtro de dado pessoal. Mensagem com CPF, cartão ou senha é descartada e não vai para a IA.
2. **Pedido direto de uma pessoa.** Encaminha na hora, sem IA.
3. **Registros.** `contexto.ts` monta o que a IA pode usar: condições, cláusulas, 48 parcelas, posição de hoje, quitação, antecipação, descontos e os 10 artigos da FAQ. O contrato cabe inteiro na consulta; por isso não há banco vetorial.
4. **IA.** O Claude Haiku 5.5 responde em formato fixo: declarações do cliente, relato, intenção, registros usados, origem de cada valor, situação e texto.
5. **Cálculo.** A IA não faz contas. Se faltar uma, ela pede a operação, `calculos.ts` calcula em centavos inteiros e a IA é chamada de novo com o resultado.
6. **Conferência.** `conferencia.ts` compara cada valor, data e conceito com os registros. Trecho errado de antecipação é trocado pelo cálculo do servidor. Nos demais casos, a resposta é barrada e refeita uma vez.
7. **Encaminhamento.** O sistema decide pela situação classificada e registra um protocolo de demonstração. O texto só diz que encaminhou se o registro existir.

Se o Claude falhar, o GPT-6 Luna assume com o mesmo histórico. Se os 2 falharem, responde o artigo da FAQ ou o caso vai para uma pessoa.

## Memória, estado da jornada e dados

| Dimensão | Onde fica | Quem escreve |
|---|---|---|
| Memória da conversa | Mensagens e respostas da sessão; o que o cliente declarou, com a marca de válido, corrigido ou contraditório | Cliente e assistente |
| Último evento citado | Desconto ou parcela de que a conversa falou por último. Continua valendo se o assunto mudar | Só o servidor |
| Estado da jornada | Documento citado ou dito como enviado, pergunta já feita e encaminhamento registrado | Só o servidor |
| Dados do cliente | Contrato, parcelas e descontos, em `dados/clientes.json` | Só o sistema; no banco, as APIs |

A cada mensagem, a IA recebe essas partes separadas. O estado diz também o que **não** aconteceu: nenhum documento recebido, nenhum pagamento, baixa ou aviso. Falta de registro é "não encontrei", e não "não aconteceu".

A IA informa o que o cliente fez com a informação: quer conferir, cita algo previsto, afirma que aconteceu ou contesta. O servidor compara isso com o destino. Conferir uma anotação não encaminha; na ambiguidade, a assistente pergunta uma vez; quem contesta ou conta que viu o dinheiro sair é encaminhado.

Cada conversa fica em uma sessão própria, ligada a 1 cliente, e é apagada depois de 30 minutos sem uso.

## O que a conferência barra

Número ou data sem origem; relato do cliente tratado como fato; desconto ligado à parcela errada; contagem errada; pagamento sem registro; dado de outra pessoa; promessa de prazo, contato, devolução ou resultado; canal inventado; encaminhamento ou documento citado sem registro; desconto afirmado sem registro; fala anterior que não está na conversa; dado que consta e a resposta diz que não tem; e destino que não combina com o relato.

Ela trabalha com regras de texto. Reduz o risco, mas não garante que todo erro seja percebido.

## Indicadores da demonstração

Cada conversa é 1 atendimento, com 1 situação: resolvido (o cliente respondeu "sim"), transferido, abandonado (30 minutos sem uso e sem confirmação), inconclusivo (respondeu "não" ou a IA ficou indisponível) ou em andamento. Não transferir não é o mesmo que resolver.

| Rota | O que faz |
|---|---|
| `POST /api/confirmacao` | Recebe a resposta a "Isso resolveu sua dúvida?". Só vale se a pergunta foi feita na última mensagem |
| `GET /api/indicadores` | Devolve só totais: situações, mensagens, custo, tempo por faixa e motivos |

`monitor.ts` faz a conta. A conversa envia ao total só a diferença desde o último envio, com um recibo: reabrir, transferir depois do "sim" ou repetir o envio não conta 2 vezes. Texto, nome, endereço de rede, sessão e protocolo não são guardados.

Limites: o custo é um valor mínimo, porque chamada que falha não informa quanto custou, e o teto diário também não a vê. As conversas da demonstração não têm nota de qualidade, porque o texto é apagado. O motivo é o que a IA classificou, sujeito a erro. Se o total ficar fora do ar por mais de 2 horas depois do encerramento, a última diferença se perde.

## Trocar os dados fictícios pelas APIs do banco

Só `src/consulta.ts` conhece a origem dos dados. Ele implementa esta interface:

```ts
interface FonteDeDados { hoje(): string; cliente(id): Registro }
```

Para usar dados reais, essa implementação passa a chamar as APIs de contrato, parcelas e descontos, de forma assíncrona e com a identidade do cliente autenticado no aplicativo. As regras, a conferência e a página continuam iguais. Também será preciso ligar o encaminhamento à fila de atendimento.

## Testar

| Comando | O que faz |
|---|---|
| `npm run testar` | Tipos e testes do código, sem gastar |
| `npm run testar:ia -- independente-4 claude 3` | Roda uma bateria 3 vezes com a IA real. Custa cerca de US$ 0,12 |

As notas e justificativas de cada rodada estão em `resultados/avaliacao-*.json`. As baterias rodam 1 modelo por vez, sem a reserva. Resposta de regra ou da FAQ aparece com essa fonte e não conta como acerto do modelo.

## Publicar

```
npx wrangler login
npx wrangler secret put ANTHROPIC_API_KEY
npx wrangler secret put OPENAI_API_KEY
npm run publicar
```

`ORIGENS`, no `wrangler.jsonc`, traz só o endereço da página publicada; no computador, o `.dev.vars` libera localhost. Origem desconhecida é recusada, inclusive arquivo local. Confira `/api/saude`: `ia` deve ser `ok`.

## Arquivos em `src/`

| Arquivo | Papel |
|---|---|
| `index.ts`, `rotas.ts` | Cloudflare, HTTP, origem e formato |
| `atendimento.ts` | Caminho de cada mensagem, encaminhamento e Bastidores |
| `consulta.ts` | Camada de consulta: único ponto ligado à origem dos dados |
| `caso.ts` | Regras de negócio e eventos de desconto ligados à parcela |
| `contexto.ts` | Registros que a IA recebe |
| `calculos.ts` | Contas em centavos inteiros |
| `conferencia.ts` | Conferência de valores, datas e conceitos |
| `memoria.ts` | O que o cliente declarou, com correções |
| `base.ts` | FAQ, motivos da planilha e busca |
| `prompt.ts`, `modelos.ts` | Instruções e as 2 IAs |
| `verificar.ts`, `privacidade.ts` | Conferência da resposta e filtro de dado pessoal |
| `limites.ts` | Uso por endereço e teto de gasto |
| `monitor.ts` | Situação do atendimento, custo e totais da demonstração |
