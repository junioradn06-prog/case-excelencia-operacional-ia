// Uma conversa. Ordem de cada mensagem: privacidade, pedido de pessoa, IA principal, IA reserva, FAQ.
// A IA interpreta, pede cálculo e explica. O servidor guarda os fatos, faz as contas, confere a resposta e decide o encaminhamento.
import { PLANILHA, buscar } from "./base.ts";
import { calcular, type Argumentos, type Operacao } from "./calculos.ts";
import { montarCaso, textoDosFatos, type Caso } from "./caso.ts";
import { VERIFICACOES, conferir, garantirAntecipacao, garantirDatas, semFraseBarrada } from "./conferencia.ts";
import { contratoDe, legivel, lerValor, montarRegistros, rotular, type Registros } from "./contexto.ts";
import { avaliarDivergencia, descrever, reconhecer, SEM_DIVERGENCIA } from "./divergencia.ts";
import { filtrar } from "./privacidade.ts";
import { instrucoes } from "./prompt.ts";
import { aplicar, lerDocumento, memoriaParaIA, turnosSuperados, vale } from "./memoria.ts";
import { citaEmprestimo, citaTerceiro, citados, contratoDeOutro, descontosRelatados, documentoComOutroValor, falaDeBanco, falaDeNegativacao, falaDoTitular, falaDeSenha, fraseDoAtendimento, naoReconhece, normalizar, partir, pedeAcao, pedePessoa, pediramSenha, perguntaDoAtendimento, perguntaSeEncaminhou, perguntaSeRecebeu, quantidadeDita, semEncaminhar, simplificar, soCortesia, temProva } from "./verificar.ts";
import { ENCAMINHA, SITUACOES, type Artigo, type Calculado, type Dependencias, type Estado, type Fala, type Fonte, type IdCliente, type Registro, type Resposta, type Situacao, type Saida, type Tela } from "./tipos.ts";

export const MAX_MENSAGENS = 25;
/** Tempo total de uma resposta e de cada chamada. A página espera até 28 s. */
const PRAZO_TOTAL_MS = 25_000, PRAZO_MODELO_MS = 12_000;
const TELA: Record<Tela, string> = { parcelas: "Meu empréstimo", contrato: "Contrato", faq: "Dúvidas frequentes", assistente: "Assistente" };
const MECANISMO: Record<Fonte, string> = { claude: "Claude Haiku 5.5, a IA principal", gpt: "GPT-6 Luna, a IA reserva", regra: "Regra do sistema, sem IA", faq: "Artigo da FAQ, sem IA" };
/** Orientação de segurança: sempre a mesma, escrita pelo servidor. */
const ALERTA = "Não passe senha nem código para ninguém, nem mesmo nesta conversa, porque não consigo confirmar quem pediu.";
const NADA_FEITO = "Nada foi alterado no seu contrato por esta conversa.", SEM_ARQUIVOS = "Esta conversa só recebe texto, então nenhum documento chegou por aqui.";

export const novoEstado = (sessao: string, cliente: IdCliente): Estado => ({ sessao, cliente, historico: [], turnos: [], encaminhamento: null, mensagens: 0, ultimaSituacao: null, memoria: [], ditas: [], perguntouSentido: false, calculos: [] });
const escapar = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const fixa = (s: Partial<Saida> & { resposta: string }): Saida => ({ declaracoes: [], relato: "", tipo_de_relato: "nenhum", entendi: { tema: "outro", evento: "nenhum", mes: 0, ano: 0, tempo: "indefinido", ambiguo: false, pede_acao: false }, registros: [], calculo: { nome: "nenhuma", datas: [], quantidade: 0, de: 0, ate: 0, campos: [] }, valores: [], intencao: "Não identificada", motivo: "Outro assunto", divergencia: SEM_DIVERGENCIA, situacao: "respondida", ...s });

/** O que aconteceu na busca pela resposta, para os Bastidores. */
type Trajeto = { inicio: number; usd: number; barradas: string[]; falhas: string[]; semVerba: boolean; calculos: Calculado[] };

export async function responder(e: Estado, original: string, tela: Tela, d: Dependencias): Promise<Resposta> {
  const caso = montarCaso(e.cliente), tr: Trajeto = { inicio: d.agora(), usd: 0, barradas: [], falhas: [], semVerba: false, calculos: [] };
  // Conversa aberta antes desta versão não tem a lista de cálculos.
  e.calculos ??= [];
  e.mensagens++;
  const { texto, grave } = filtrar(original);
  if (!grave) aplicar(e.memoria, lerDocumento(texto, e.memoria), e.turnos.length);
  const fechar = (fala: string, s: Saida, fonte: Fonte, artigos: Artigo[] = []) => finalizar(e, caso, fala, montarEntrada(e, fala, tela), s, fonte, artigos, tr, d);

  if (grave) {
    // CPF, cartão ou senha: a mensagem é descartada, não vai para a IA nem fica guardada.
    return { ...fechar("[mensagem com dado pessoal descartada]", fixa({ intencao: "Enviou dado pessoal", resposta: "Você não precisa mandar CPF, cartão ou senha aqui. Apaguei essa mensagem. Qual é a sua dúvida sobre o empréstimo?" }), "regra"), apagar: true };
  }
  if (e.mensagens > MAX_MENSAGENS) return fechar(texto, fixa({ intencao: "Conversa longa", situacao: "continua_sem_entender", resposta: "Esta conversa chegou ao limite de mensagens." }), "regra");
  if (pedePessoa(texto)) {
    return fechar(texto, fixa({ motivo: e.turnos.at(-1)?.motivo ?? "Outro assunto", intencao: "Falar com uma pessoa", situacao: "pede_pessoa",
      resposta: e.encaminhamento ? "" : "Certo. O que você contou e os dados do empréstimo seguem junto." }), "regra");
  }

  const ia = await perguntar(e, caso, texto, montarEntrada(e, texto, tela), d, tr);
  if (ia) return fechar(texto, ia.saida, ia.fonte);
  if (tr.barradas.length && sobreTerceiro(e, texto)) return fechar(texto, fixa({ intencao: "Dados de outra pessoa", situacao: "dados_de_terceiros", resposta: SEM_TERCEIRO }), "regra");
  // Pergunta sobre o próprio atendimento: o servidor sabe o que registrou.
  if (tr.barradas.length && perguntaDoAtendimento(texto)) return fechar(texto, fixa({ intencao: "Saber do atendimento", resposta: fraseDoAtendimento(e.encaminhamento?.protocolo ?? null) }), "regra");
  // As IAs responderam, mas nada passou na conferência: não se mostra texto duvidoso.
  if (tr.barradas.length) return fechar(texto, fixa({ intencao: "Resposta não confirmada", situacao: "sem_informacao", resposta: "Não consegui confirmar essa informação com segurança." }), "regra");
  // Nenhuma IA disponível: orientação geral, se houver, e sempre uma pessoa.
  const artigos = buscar(texto, caso), a = artigos[0];
  return a
    ? fechar(texto, fixa({ motivo: a.motivo, intencao: a.titulo, situacao: "sem_informacao", resposta: `Estou com uma instabilidade e não consigo consultar seu caso agora. Esta orientação geral pode ajudar:\n\n${a.resposta}\n\n` }), "faq", artigos)
    : fechar(texto, fixa({ intencao: "Não identificada: IA indisponível", situacao: "sem_informacao", resposta: "Estou com uma instabilidade e não consigo responder agora." }), "regra");
}

/** O que o sistema sabe da jornada até aqui, e a mensagem. A IA lê; só o servidor escreve. */
function montarEntrada(e: Estado, fala: string, tela: Tela): string {
  const estado = [
    `Tela de origem: ${TELA[tela]}.`,
    `Declarado pelo cliente até aqui:\n${memoriaParaIA(e.memoria)}`,
    "Documento recebido nesta conversa: NENHUM, porque ela só recebe texto. Documento enviado por outro meio: DESCONHECIDO.",
    e.encaminhamento ? `Encaminhamento registrado: ${e.encaminhamento.protocolo}. [encaminhamento] ${JSON.stringify(montarRegistros(montarCaso(e.cliente), [], e.encaminhamento.protocolo).get("encaminhamento"))}` : "Nenhum encaminhamento registrado.",
    ...(e.calculos.length ? [`Cálculos já feitos pelo servidor:\n${e.calculos.map((c) => `[${c.id}] ${JSON.stringify(legivel(c.registro))}`).join("\n")}`] : []),
    ...(e.perguntouSentido ? ["Você acabou de perguntar qual era o sentido. Responda agora com o que ele disse, sem perguntar de novo."] : []),
  ].join("\n");
  return `<estado_da_conversa>\n${estado}\n</estado_da_conversa>\n<mensagem_do_cliente>${escapar(fala)}</mensagem_do_cliente>`;
}

const SEM_TERCEIRO = "Não posso informar nada sobre o empréstimo de outra pessoa, nem se está em dia.";
/** A pessoa de antes segue no assunto só por pronome, e a fala nova não é sobre o contrato de quem escreve. */
const sobreTerceiro = (e: Estado, fala: string) => e.ultimaSituacao === "dados_de_terceiros" && !falaDoTitular(fala) && /\b(ele|dele|ela|dela)\b/i.test(fala);
const falasDe = (e: Estado, fala: string) => [...e.turnos.map((t) => t.fala), fala].join("\n");
const formatoIA = (s: Saida) => JSON.stringify({ entendi: s.entendi, registros: s.registros, situacao: s.situacao, resposta: s.resposta });

async function perguntar(e: Estado, caso: Caso, fala: string, entrada: string, d: Dependencias, tr: Trajeto): Promise<{ saida: Saida; fonte: "claude" | "gpt" } | null> {
  const fim = d.agora() + PRAZO_TOTAL_MS, conta = (c: Calculado) => `<resultado_do_calculo>\n[${c.id}] ${JSON.stringify(legivel(c.registro))}\n${c.explicacao}\n</resultado_do_calculo>`;
  for (const modelo of d.modelos) {
    // Conta já feita para o modelo principal serve para a reserva.
    const conversa: Fala[] = [...e.historico, { quem: "cliente", conteudo: [entrada, ...tr.calculos.map(conta)].join("\n") }];
    let calculou = tr.calculos.length > 0, limite = "";
    for (let erros = 0; erros < 2;) {
      const prazoMs = Math.min(PRAZO_MODELO_MS, fim - d.agora());
      if (prazoMs < 1_000) return null;
      if (!(await d.gasto.reservar())) { tr.semVerba = true; return null; }
      let usd = 0;
      try {
        const r = await modelo.pedir({ instrucoes: instrucoes(modelo.nome, caso), historico: conversa, prazoMs, refazer: erros > 0 });
        usd = r.usd;
        const op = r.saida.calculo;
        if (op.nome !== "nenhuma" && !calculou) {
          calculou = true;
          const c = calcular(op.nome, argumentos(op.nome, op), contratoDe(e.cliente), lerValor(montarRegistros(caso, e.calculos)));
          d.registrar({ evento: "calculo", modelo: modelo.nome, operacao: op.nome, ok: c.ok });
          if (!c.ok) limite = `${c.motivo} ${op.datas.map((x) => legivel(x)).join(" ")}`;
          else tr.calculos.push({ id: `calculo_${e.calculos.length + tr.calculos.length + 1}`, registro: c.registro, explicacao: c.explicacao });
          conversa.push({ quem: "assistente", conteudo: JSON.stringify({ entendi: r.saida.entendi, calculo: op }) }, { quem: "cliente", conteudo: c.ok ? conta(tr.calculos.at(-1)!) : `<resultado_do_calculo>Não foi possível calcular. ${escapar(c.motivo)}</resultado_do_calculo>` });
          continue;
        }
        const registros = montarRegistros(caso, [...e.calculos, ...tr.calculos], e.encaminhamento?.protocolo);
        if (limite) registros.set("limite_do_calculo", { texto: limite });
        const s = decidirDestino(garantirDatas(garantirAntecipacao({ ...r.saida, resposta: semEncaminhar(r.saida.resposta) }, registros, fala), registros, fala), e, caso, fala, registros);
        s.resposta = comEvento(s, e, fala);
        const contexto = { registros, cliente: falasDe(e, fala), sobreTerceiro: s.situacao === "dados_de_terceiros" || sobreTerceiro(e, fala), encaminhado: e.encaminhamento !== null };
        // Só o encaminhamento, sem mais texto, também é resposta.
        const problema = !s.resposta && ENCAMINHA.has(s.situacao) ? null : conferir(s, contexto);
        if (!problema) return { saida: s, fonte: modelo.nome };
        erros++;
        tr.barradas.push(problema.codigo);
        d.registrar({ evento: "resposta_barrada", modelo: modelo.nome, motivo: problema.codigo });
        const limpa = erros === 2 ? semFraseBarrada(s, contexto) : null;
        if (limpa) return { saida: limpa, fonte: modelo.nome };
        conversa.push({ quem: "assistente", conteudo: formatoIA(r.saida) }, { quem: "cliente", conteudo: `<aviso_do_sistema>A resposta foi barrada e o cliente não a viu. ${problema.orientacao} Corrija só isso e mantenha o resto da resposta.</aviso_do_sistema>` });
      } catch (erro) {
        tr.falhas.push(modelo.nome);
        d.registrar({ evento: "falha_ia", modelo: modelo.nome, tipo: erro instanceof Error ? erro.name : "desconhecido", detalhe: erro instanceof Error ? erro.message.slice(0, 60).replace(/sk-\S+/g, "[chave]") : "" });
        break;
      } finally {
        tr.usd += usd;
        await d.gasto.acertar(usd);
      }
    }
  }
  return null;
}

/** Só os argumentos que a operação usa: a IA preenche os outros com 0 ou lista vazia. */
function argumentos(nome: Operacao, p: Saida["calculo"]): Argumentos {
  const { datas, campos } = p, quantidade = p.quantidade || undefined;
  if (nome === "diferenca") return { campos };
  if (nome === "multiplicar") return { campos, quantidade };
  if (nome === "antecipar_ultimas") return { quantidade, ...(datas.length ? { datas } : {}) };
  if (nome !== "somar_parcelas") return { datas };
  return p.de && p.ate ? { de: p.de, ate: p.ate } : datas.length ? { datas } : { quantidade };
}

/** O registro que a IA apontou prova mesmo o que o cliente contou: parcela paga ou desconto realizado. */
function confirma(id: string, registros: Registros): boolean {
  const chave = id.replace(/[[\]]/g, "").split(".")[0]!, r = registros.get(chave);
  if (!r) return false;
  if (/^parcela_\d/.test(chave)) return r.situacao === "paga";
  return chave === "posicao_hoje" || /^fato_desconto_/.test(chave) && /REALIZADO/.test(String(r.texto)) || chave === "fato_pagas";
}
/** Tudo o que ele citou de desconto ou pagamento está nos registros: o que já saiu, como realizado, e o que vai sair, como previsto. */
function relatoConfirmado(fala: string, caso: Caso): boolean {
  const c = citados(fala), mesDe = (d: string) => Number(d.split("/")[1]);
  if (!caso.eventos.length || !c.dias.length && !c.meses.length) return false;
  const casa = (ev: Caso["eventos"][number]) => { const m = mesDe(ev.vencimento) === 1 ? 12 : mesDe(ev.vencimento) - 1; return { dia: ev.data ? Number(ev.data.slice(0, 2)) : -1, mes: m }; };
  const usados = caso.eventos.filter((ev) => { const x = casa(ev); return c.dias.length ? c.dias.includes(x.dia) : c.meses.includes(x.mes); });
  return usados.length > 0 && c.dias.every((d) => usados.some((ev) => casa(ev).dia === d)) && (c.dias.length > 0 || c.meses.every((m) => usados.some((ev) => casa(ev).mes === m)))
    && c.valores.every((v) => Math.abs(v - Number(caso.valorParcela.slice(3).replace(/\./g, "").replace(",", "."))) < 1.5) && (c.futuro || usados.some((ev) => ev.situacao === "realizado"));
}
/** O relato contra os registros. Cada desconto contado como realizado precisa do seu próprio evento: 1 evento não confirma 2. `relato` é o que a IA entendeu. */
export function avaliarRelato(fala: string, caso: Caso, relato = ""): "compativel" | "contraditorio" | "insuficiente" {
  // Em cada mês do contrato sai 1 desconto. Vale a última vez em que o mês ocorreu até hoje.
  const [, mesHoje, anoHoje] = caso.hoje.split("/").map(Number) as [number, number, number];
  const saiu = (mes: number) => caso.parcelas.some((p) => p.situacao === "paga" && p.vencimento.endsWith(`${String(mes % 12 + 1).padStart(2, "0")}/${anoHoje - Number(mes > mesHoje) + Number(mes === 12)}`));
  // "Parcela de janeiro" é o nome dela, e não o mês do desconto.
  const datas = (t: string) => citados(normalizar(t).replace(/\b(?:parcela|prestacao) (?:de|do mes de) [a-z]+/g, "parcela").replace(/\bmes passado\b/g, mesHoje === 1 ? "dezembro" : "")), daFala = datas(fala), c = daFala.dias.length || daFala.meses.length ? daFala : datas(relato);
  // O dia do vencimento é uma data do contrato, e não um desconto a mais.
  const comDia = c.dias.filter((d) => d === caso.diaVencimento || caso.eventos.some((ev) => Number(ev.data?.slice(0, 2)) === d)).length, comMes = c.meses.filter((m) => saiu(m) || caso.eventos.some((ev) => citados(ev.mes).meses[0] === m)).length;
  if ((c.dias.length || c.meses.length) && Math.max(descontosRelatados(relato), descontosRelatados(fala)) > Math.max(comDia, comMes, 1)) return "contraditorio";
  return relatoConfirmado(fala, caso) || mesesPagos(fala, caso, saiu) ? "compativel" : "insuficiente";
}
/** Meses diferentes, cada um com o seu desconto realizado. */
function mesesPagos(fala: string, caso: Caso, saiu: (mes: number) => boolean): boolean {
  const c = citados(fala), valor = Number(caso.valorParcela.slice(3).replace(/\./g, "").replace(",", "."));
  return /\b(?:descont|cobr|tir|sai)\w*/.test(normalizar(fala)) && c.meses.length > 1 && !c.dias.length && c.meses.every(saiu) && c.valores.every((v) => Math.abs(v - valor) < 1.5);
}
/** Rede obrigatória: estes casos vão para uma pessoa, qualquer que seja a leitura da IA. */
export function decidirDestino(s: Saida, e: Estado, caso: Caso, fala: string, registros = montarRegistros(caso, e.calculos)): Saida {
  // "Ele" que retoma o próprio contrato não é outra pessoa.
  if (s.situacao === "dados_de_terceiros" && falaDoTitular(fala)) s = { ...s, situacao: "respondida" };
  const para = (situacao: Situacao): Saida => ({ ...s, situacao });
  if (s.situacao === "pede_pessoa") return s;
  if (naoReconhece(fala) || pediramSenha(fala)) return para("relato_diverge");
  // Documento, aviso ou alguém do banco informou algo que os registros contradizem: a IA extrai, o servidor confere.
  const externa = s.situacao === "dados_de_terceiros" || s.entendi.tema === "terceiro" || sobreTerceiro(e, fala) ? "nenhuma" : avaliarDivergencia(s.divergencia, registros, caso, [...e.turnos.map((t) => t.fala), fala]);
  if (externa === "concreta") return { ...para("relato_diverge"), resposta: s.resposta && reconhecer(s.resposta) };
  // Ele disse um valor que diverge e terminou no que consta: vale a leitura da IA. Se terminou no que diverge, o servidor encaminha.
  const papel = documentoComOutroValor(fala, `${textoDosFatos(caso)}\n${JSON.stringify([...registros.values()]).replace(/(\d)\.(\d)/g, "$1,$2")}`), ambos = externa === "ambos" || papel === "ambos";
  if (ambos && s.situacao === "relato_diverge") return s;
  // Quantidade paga ou restante diferente da registrada, ou sem registro para comparar.
  const q = quantidadeDita(fala), a = caso.andamento;
  if (q.pagas !== null && q.pagas !== a?.pagas && !(a && q.pagas < a.pagas && !/\b(?:so|total|ja)\b/.test(simplificar(fala))) || q.faltam !== null && a && q.faltam !== a.restantes && q.faltam !== a.faltamParaMetade) return para("relato_diverge");
  // Prova de pagamento ou desconto de uma parcela que consta em aberto.
  if (temProva(fala) && caso.parcelas.some((p) => p.situacao === "em_aberto") && e.memoria.some((m) => m.turno === e.turnos.length && m.assunto.startsWith("documento_") && m.posicao === "afirma")) return para("relato_diverge");
  // Quem diz que o relato é vivido é a IA; o servidor só compara as quantidades, e nunca no contrato de outra pessoa.
  const vivido = s.situacao !== "dados_de_terceiros" && (s.situacao === "relato_diverge" || s.tipo_de_relato === "contesta" || s.tipo_de_relato === "afirma_que_aconteceu");
  const relato = avaliarRelato(fala, caso, s.relato), aMais = vivido && relato === "contraditorio";
  if (aMais && !citaTerceiro(fala) && !sobreTerceiro(e, fala)) return para("relato_diverge");
  const pagou = s.declaracoes.some((x) => x.assunto === "pagamento_feito" && x.posicao === "afirma" && !confirma(x.registro, registros)), confirmado = !pagou && !(aMais && s.situacao === "relato_diverge") && (relato === "compativel" || relatoConfirmado(fala, caso));
  if (s.tipo_de_relato === "contesta" && !confirmado) return para("relato_diverge");
  if (s.situacao === "dados_de_terceiros") return citaTerceiro(fala) || contratoDeOutro(fala) || sobreTerceiro(e, fala) ? s : para("respondida");
  // Pagamento ou desconto que ele conta e nenhum registro confirma.
  if (!confirmado && s.declaracoes.some((x) => x.posicao === "afirma" && (x.assunto === "desconto_visto" || x.assunto === "pagamento_feito") && !confirma(x.registro, registros))) return para("relato_diverge");
  if (papel === "outro" && !ambos) return para("relato_diverge");
  // Estranheza que os registros explicam, ou engano numa pergunta, se responde: só vai para uma pessoa o que ele conta como vivido.
  if (s.situacao === "relato_diverge") return !confirmado && externa !== "explicada" && (s.tipo_de_relato === "afirma_que_aconteceu" || s.tipo_de_relato === "contesta" || s.declaracoes.some((x) => x.posicao === "afirma" && x.assunto === "valor_ou_data")) ? s : para("respondida");
  if (falaDeNegativacao(fala)) return para("pedido_que_nao_faco");
  // A IA leu como assunto alheio: só sinal inequívoco de banco, ou ação no empréstimo, a contraria.
  if (s.situacao === "assunto_alheio") return falaDeBanco(fala) || (s.entendi.pede_acao || pedeAcao(fala)) && citaEmprestimo(fala) ? para("pedido_que_nao_faco") : s;
  if (s.entendi.pede_acao || pedeAcao(fala)) return { ...para("pedido_que_nao_faco"), entendi: { ...s.entendi, pede_acao: true } };
  // A pergunta tem 2 sentidos: pergunta uma vez, e só se houver mesmo uma pergunta no texto.
  if (s.situacao === "referencia_ambigua") return s.resposta.includes("?") && !e.perguntouSentido ? s : para("respondida");
  // Só depois de 2 explicações faz sentido desistir de explicar.
  if (s.situacao === "continua_sem_entender" && e.turnos.length < 2) return para("respondida");
  // A conta não existe para a data pedida, mas a resposta traz a mais próxima.
  if (s.situacao === "sem_informacao" && a && registros.has("limite_do_calculo") && /R\$/.test(s.resposta)) return para("respondida");
  // Pergunta por um desconto previsto que só não tem o dia: o que existe já responde.
  if (s.situacao === "sem_informacao" && a && s.entendi.evento === "desconto" && s.entendi.tempo === "futuro" && s.entendi.tema === "parcelas_e_descontos") return para("respondida");
  // Ele quer saber se o banco recebeu o que enviou, e disso não há registro.
  if (s.situacao === "respondida" && vale(e.memoria, "documento_enviado") && perguntaSeRecebeu(fala, true) && !e.encaminhamento) return para("sem_informacao");
  return s;
}

/** Acrescenta o evento registrado, sem apagar nada: se o cliente perguntou do atendimento, ou na 1ª vez em que a IA citou o registro. */
function comEvento(s: Saida, e: Estado, fala: string): string {
  // Encaminhamento novo: o aviso do servidor já diz o que aconteceu.
  if (ENCAMINHA.has(s.situacao) && !e.encaminhamento) return s.resposta;
  const p = e.encaminhamento?.protocolo ?? null, frase = fraseDoAtendimento(p), perguntou = perguntaDoAtendimento(fala), citou = s.registros.some((r) => r.replace(/[[\]]/g, "").startsWith("encaminhamento"));
  const entra = p ? !s.resposta.includes(p) && (perguntou || citou && !e.ditas.some((d) => d.includes(frase))) : perguntou && soCortesia(s.resposta);
  return entra ? `${s.resposta} ${frase}`.trim() : s.resposta;
}

/** O que o servidor acrescenta: aviso de segurança, documento não recebido, nada foi feito e encaminhamento. */
function completar(s: Saida, e: Estado, fala: string, novo: boolean): string {
  let r = s.resposta;
  if (falaDeSenha(fala)) r = `${ALERTA} ${partir(r).filter((f) => !/\b(?:senha|codigo|token)/.test(simplificar(f))).join(" ")}`;
  // Pergunta negada ("não tenho contrato?"): "sim" ou "não" solto no início pode confirmar o contrário.
  if (/\b(?:nao|num|nem|nunca)\b/.test(normalizar(partir(fala).filter((f) => f.endsWith("?")).at(-1) ?? ""))) r = r.replace(/^(?:sim|n[ãa]o)[,.] +(?=\S+ \S+)/i, "");
  // Pergunta por um encaminhamento que ainda não existia.
  if (novo && !r && perguntaSeEncaminhou(fala)) r = "Até agora não havia encaminhamento registrado nesta conversa.";
  if (s.situacao === "dados_de_terceiros" && !r) r = SEM_TERCEIRO;
  if (perguntaSeRecebeu(fala, e.memoria.some((m) => m.assunto.startsWith("documento_") && m.posicao === "afirma"))) {
    // "Sim" aqui seria lido como "recebemos o documento".
    r = r.replace(/^sim[,.]\s*/i, "");
    if (!/s[óo] receb/i.test(r)) r = `${SEM_ARQUIVOS} ${r}`;
  }
  // Quitação e antecipação são simulação: o aviso sai 1 vez por conversa, se a IA não o deu.
  if (/\b(?:quit|antecip|adiant)/i.test(r) && /R\$/.test(r) && s.registros.map((k) => k.replace(/[[\]]/g, "").split(".")[0]!).some((k) => /^(?:quit|antecipar)/.test(k) || /quit|antecipar/.test(String(e.calculos.find((c) => c.id === k)?.registro.operacao))) && ![r, ...e.ditas].some((x) => /simula|sujeit/i.test(x))) r = `${r} Esses valores são uma simulação, sujeita a confirmação.`;
  if (s.situacao === "pedido_que_nao_faco" && s.entendi.pede_acao) r = `${r} ${NADA_FEITO}`;
  if (novo) r = `${r} ${AVISO[s.situacao] ?? AVISO.pede_pessoa}`;
  else if (ENCAMINHA.has(s.situacao) && !/\bencaminhad/i.test(r)) r = `${r} Seu caso já está encaminhado para uma pessoa. Acrescentei o que você acabou de escrever.`;
  r = r.trim(); r = r.charAt(0).toUpperCase() + r.slice(1);
  return r.replace(/ {2,}/g, " ").replace(/\n /g, "\n").trim();
}
const AVISO: Partial<Record<Situacao, string>> = {
  relato_diverge: "Vou encaminhar seu relato para uma pessoa conferir.", sem_informacao: "Vou encaminhar sua pergunta para uma pessoa.",
  pedido_que_nao_faco: "Vou encaminhar seu pedido para uma pessoa analisar.", pede_pessoa: "Vou encaminhar seu caso para uma pessoa.",
};

function finalizar(e: Estado, caso: Caso, fala: string, entrada: string, s: Saida, fonte: Fonte, artigos: Artigo[], tr: Trajeto, d: Dependencias): Resposta {
  // O servidor decide, registra e só então escreve o aviso: texto e ação não têm como divergir.
  const encaminhar = ENCAMINHA.has(s.situacao), novo = encaminhar && !e.encaminhamento, ia = fonte === "claude" || fonte === "gpt";
  aplicar(e.memoria, s.declaracoes, e.turnos.length);
  if (ia) e.calculos.push(...tr.calculos);
  const texto = completar(s, e, fala, novo);
  const registros = montarRegistros(caso, e.calculos, e.encaminhamento?.protocolo), usados = [...new Set([...(ia ? tr.calculos.map((c) => c.id) : []), ...s.registros.map((i) => i.replace(/[[\]]/g, "").split(".")[0]!)])];
  e.historico.push({ quem: "cliente", conteudo: entrada }, { quem: "assistente", conteudo: formatoIA({ ...s, resposta: texto }) });
  if (encaminhar && s.divergencia && avaliarDivergencia(s.divergencia, registros, caso, e.turnos.map((t) => t.fala).concat(fala)).match(/concreta|ambos/)) e.divergencias = [...new Set([...(e.divergencias ?? []), descrever(s.divergencia, registros, caso)])];
  e.ultimaSituacao = s.situacao;
  e.ditas.push(texto);
  e.perguntouSentido = s.situacao === "referencia_ambigua";
  e.turnos.push({ fala, motivo: s.motivo, intencao: s.intencao });
  if (encaminhar) {
    e.encaminhamento = {
      protocolo: e.encaminhamento?.protocolo ?? `DEMO-${String(1000 + (crypto.getRandomValues(new Uint32Array(1))[0]! % 9000))}`,
      quando: e.encaminhamento?.quando ?? new Date(d.agora()).toISOString(), recebe: resumo(e, caso),
    };
  }
  const linha = PLANILHA.find((m) => m.motivo === s.motivo);
  const tentativas = [
    ...tr.falhas.map((m) => `${m === "claude" ? "Claude" : "GPT"} não respondeu`),
    ...(tr.barradas.length ? [`${tr.barradas.length} ${tr.barradas.length > 1 ? "respostas barradas" : "resposta barrada"} antes de chegar ao cliente`] : []),
    ...(tr.semVerba ? ["Limite de gasto do dia atingido"] : []),
  ].join("; ") || null;
  return {
    texto, fonte, encaminhado: encaminhar ? e.encaminhamento : null,
    bastidores: {
      declarado: s.relato || null,
      confirmado: usados.flatMap((id) => { const r = rotular(id, registros, caso); return r ? [r] : []; }),
      interpretacao: { intencao: s.intencao, situacao: SITUACOES[s.situacao], motivo: s.motivo, planilha: linha ? `${String(linha.resolucao_pct).replace(".", ",")}% resolvidos no primeiro contato` : null },
      operacao: {
        mecanismo: MECANISMO[fonte], artigos: artigos.map((a) => a.titulo), validacoes: ia ? VERIFICACOES : ["Texto fixo do projeto"], tentativas,
        decisao: novo ? `Encaminhado para uma pessoa: ${e.encaminhamento!.protocolo}` : encaminhar ? `Encaminhamento já registrado: ${e.encaminhamento!.protocolo}` : s.situacao === "referencia_ambigua" ? "Perguntar antes de decidir" : "Responder ao cliente",
        ms: d.agora() - tr.inicio, usd: tr.usd, ...(ia && tr.calculos.length ? { calculo: tr.calculos.map((c) => c.explicacao).join(" ") } : {}),
      },
    },
  };
}

/** O que a pessoa recebe. Relato do cliente e registro do sistema vão separados. */
function resumo(e: Estado, caso: Caso): [string, string][] {
  // Fala que o cliente corrigiu não segue como se valesse; a correção aparece à parte.
  const superados = turnosSuperados(e.memoria), falas = e.turnos.flatMap((t, i) => t.fala.startsWith("[") || superados.has(i) ? [] : [t.fala]);
  const ultimo = [...e.turnos].reverse().find((t) => t.motivo !== "Outro assunto") ?? e.turnos.at(-1)!;
  const textos = (estado: Registro["estado"]) => [...new Set(e.memoria.filter((r) => r.estado === estado).map((r) => r.texto))].join("; ");
  const documento = e.memoria.filter((r) => r.assunto.startsWith("documento_") && r.estado === "valida").map((r) => r.texto);
  return [
    ["Cliente", `${caso.nome}, ${caso.produto.toLowerCase().replace("inss", "INSS")}`],
    ["Motivo", ultimo.motivo],
    ["Declarado pelo cliente", falas.slice(-3).map((f) => `“${f.length > 160 ? `${f.slice(0, 157)}...` : f}”`).join(" ")],
    ...(textos("corrigida") ? [["Corrigido pelo cliente", `Não vale mais: ${textos("corrigida")}.`] as [string, string]] : []),
    ...(textos("contraditoria") ? [["Versões diferentes", `Sem versão confirmada: ${textos("contraditoria")}.`] as [string, string]] : []),
    ...(e.divergencias?.length ? [["Divergência a conferir", e.divergencias.join(" ")] as [string, string]] : []),
    ["Confirmado pelo sistema", caso.resumo],
    ...(e.memoria.some((r) => r.assunto.startsWith("documento_")) ? [["Documento", `${documento.length ? `O cliente ${documento.join(" e ")}. ` : ""}Nada foi recebido nesta conversa.`] as [string, string]] : []),
    ["O que falta responder", e.turnos.at(-1)!.intencao],
  ];
}
