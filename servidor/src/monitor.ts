// Indicadores da demonstração. Lógica pura, sem depender da Cloudflare. Nada aqui guarda texto, nome, IP, sessão ou protocolo.
import type { Fonte, Modelo, Provedor, Situacao } from "./tipos.ts";

export type EstadoAtendimento = "resolvido" | "transferido" | "abandonado" | "inconclusivo" | "em_andamento";
export type Atendimento = { estado: EstadoAtendimento; perguntarResolucao: boolean };
/** Contadores com nome. O custo entra em bilionésimos de dólar, em número inteiro, para a soma ser exata. */
export type Contagem = Record<string, number>;
/** `usd` null: a chamada falhou e o custo não chegou ao servidor. */
export type Chamada = { modelo: Provedor; usd: number | null };
export type Monitor = {
  estado: EstadoAtendimento; motivo: string | null; perguntas: number; perguntou: boolean; disseNao: boolean; indisponivel: boolean;
  /** O que esta conversa já produziu, fora o estado e o motivo. */
  soma: Contagem;
  /** O que o agregado já recebeu, e o envio ainda sem confirmação. */
  enviado: Contagem; pendente: { id: string; dif: Contagem } | null; tentativas: number;
};
export type Agregado = { desde: string; soma: Contagem; recibos: [id: string, quando: number][] };

const ESTADOS: EstadoAtendimento[] = ["resolvido", "transferido", "abandonado", "inconclusivo", "em_andamento"];
export const FAIXAS_MS = [500, 1000, 1500, 2000, 2500, 3000, 3500, 4000, 5000, 6000, 8000, 10000, 12000, 15000, 20000, 28000];
export const SEM_MOTIVO = "Não classificado";
const MAX_PERGUNTAS = 2;
/** Um envio é repetido por até 2 h 30 depois da última mensagem. O recibo dura mais que isso. */
const RECIBO_MS = 6 * 3_600_000;
const nano = (usd: number) => Math.round(usd * 1e9);

export const novoMonitor = (): Monitor => ({ estado: "em_andamento", motivo: null, perguntas: 0, perguntou: false, disseNao: false, indisponivel: false, soma: {}, enviado: {}, pendente: null, tentativas: 0 });
export const atendimento = (m: Monitor, perguntarResolucao = false): Atendimento => ({ estado: m.estado, perguntarResolucao });

/** Anota o custo de cada chamada, inclusive o das respostas que a conferência barra. */
export const medir = (modelo: Modelo, chamadas: Chamada[]): Modelo => ({ ...modelo, async pedir(p) {
  const c: Chamada = { modelo: modelo.nome, usd: null };
  chamadas.push(c);
  const r = await modelo.pedir(p);
  c.usd = r.usd;
  return r;
} });
/** Custo das chamadas depois da 1ª da mensagem: nova tentativa e contingência. */
export const custoExtra = (chamadas: Chamada[]) => chamadas.slice(1).reduce((s, c) => s + (c.usd ?? 0), 0);

/** Só agradecimento ou despedida: todas as palavras estão na lista, sem pergunta nem número. Na dúvida, não é. */
export const soDespedida = (fala: string) => {
  const t = fala.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return /\b(?:obrigad[oa]|brigad[oa]|valeu|tchau|ate (?:logo|mais))\b/.test(t)
    && /^(?:(?:muito|obrigad[oa]|brigad[oa]|valeu|tchau|ate logo|ate mais|ok|por tudo|pela ajuda|bom dia|boa tarde|boa noite|e)(?:[\s,.!]+|$))+$/.test(t.trim());
};

export type Mensagem = { /** Só agradecimento ou despedida. */ despedida?: boolean; fonte: Fonte; situacao: Situacao | null; motivo: string; texto: string; transferido: boolean; ms: number; chamadas: Chamada[]; bloqueada: boolean; corrigida: boolean };

export function aoResponder(m: Monitor, r: Mensagem): Atendimento {
  const mais = (k: string, v = 1) => { m.soma[k] = (m.soma[k] ?? 0) + v; }, ia = r.fonte === "claude" || r.fonte === "gpt";
  mais("mensagens");
  mais(`mensagens|${ia ? r.fonte : "sem_ia"}`);
  const faixa = FAIXAS_MS.findIndex((f) => r.ms <= f);
  mais(`ms|${faixa < 0 ? FAIXAS_MS.length : faixa}`);
  for (const c of r.chamadas) {
    if (c.usd === null) mais("semCusto");
    else { mais("usd", nano(c.usd)); mais(`usd|${c.modelo}`, nano(c.usd)); }
  }
  mais("usdExtra", nano(custoExtra(r.chamadas)));
  // Cada mensagem entra em só 1 dos 2: houve resposta barrada, ou só correção de trecho.
  if (r.bloqueada) mais("bloqueadas"); else if (r.corrigida) mais("corrigidas");
  // "Obrigado" depois do "sim" não reabre. Encaminhamento prevalece sempre.
  const segue = m.estado === "resolvido" && r.despedida === true && !r.transferido;
  if (m.estado === "resolvido" && !segue) mais("reabertos");

  // Texto fixo do sistema não classifica o assunto: espera-se a 1ª mensagem lida pela IA ou pela FAQ.
  if (r.fonte !== "regra") m.motivo ??= r.motivo;
  m.indisponivel = r.fonte === "faq";
  // O "não" continua valendo para o encerramento até um novo "sim".
  if (!segue) m.estado = r.transferido ? "transferido" : "em_andamento";
  m.perguntou = !segue && ia && r.situacao === "respondida" && !r.transferido && !m.perguntou && m.perguntas < MAX_PERGUNTAS && !/\?["”')\s]*$/.test(r.texto);
  if (m.perguntou) m.perguntas++;
  return atendimento(m, m.perguntou);
}

/** Só vale como resposta à pergunta feita na última mensagem. Fora disso, nada muda. Pode ser trocada ou repetida. */
export function aoConfirmar(m: Monitor, resolveu: boolean): Atendimento {
  if (m.perguntou && m.estado !== "transferido") {
    m.disseNao = !resolveu;
    m.estado = resolveu ? "resolvido" : "em_andamento";
  }
  return atendimento(m);
}

/** Conversa parada por 30 minutos. */
export function encerrar(m: Monitor) {
  if (m.estado === "em_andamento") m.estado = m.disseNao || m.indisponivel ? "inconclusivo" : "abandonado";
}

/** Tudo o que esta conversa representa no agregado. Sem mensagem, não há atendimento. */
export function contribuicao(m: Monitor): Contagem {
  if (!m.soma.mensagens) return {};
  const motivo = `motivo|${m.motivo ?? SEM_MOTIVO}|`;
  return { ...m.soma, total: 1, [`estado|${m.estado}`]: 1, [`${motivo}atendimentos`]: 1, [`${motivo}mensagens`]: m.soma.mensagens, [`${motivo}usd`]: m.soma.usd ?? 0,
    ...(m.estado === "resolvido" ? { [`${motivo}resolvidos`]: 1 } : {}), ...(m.estado === "transferido" ? { [`${motivo}transferidos`]: 1 } : {}) };
}
function somar(a: Contagem, b: Contagem, sinal = 1): Contagem {
  const r = { ...a };
  for (const [k, v] of Object.entries(b)) r[k] = (r[k] ?? 0) + sinal * v;
  // Contador em 0 sai: senão a diferença nunca ficaria vazia.
  return Object.fromEntries(Object.entries(r).filter(([, v]) => v));
}

/** Envia só a diferença. O envio fica gravado antes de sair e leva um recibo: repetir não conta 2 vezes. */
export async function sincronizar(m: Monitor, gravar: () => Promise<void>, enviar: (id: string, dif: Contagem) => Promise<void>): Promise<boolean> {
  for (;;) {
    if (!m.pendente) {
      const dif = somar(contribuicao(m), m.enviado, -1);
      if (!Object.keys(dif).length) return true;
      m.pendente = { id: crypto.randomUUID(), dif };
      await gravar();
    }
    try { await enviar(m.pendente.id, m.pendente.dif); } catch { return false; }
    m.enviado = somar(m.enviado, m.pendente.dif);
    m.pendente = null;
    await gravar();
  }
}

export function aplicarNoAgregado(a: Agregado | undefined, id: string, dif: Contagem, agora: number): Agregado {
  const atual = a ?? { desde: new Date(agora).toISOString(), soma: {}, recibos: [] };
  if (atual.recibos.some(([r]) => r === id)) return atual;
  return { desde: atual.desde, soma: somar(atual.soma, dif), recibos: [...atual.recibos.filter(([, quando]) => agora - quando < RECIBO_MS), [id, agora]] };
}

/** O JSON público de /api/indicadores. */
export function indicadores(a: Agregado | undefined, tetoDiarioUSD: number, agora: number) {
  const n = (k: string) => a?.soma[k] ?? 0, usd = (k: string) => n(k) / 1e9;
  const motivos = [...new Set(Object.keys(a?.soma ?? {}).flatMap((k) => k.startsWith("motivo|") ? [k.split("|")[1]!] : []))].sort();
  return {
    desde: a?.desde ?? null, atualizado: new Date(agora).toISOString(), tetoDiarioUSD,
    atendimentos: { total: n("total"), ...Object.fromEntries(ESTADOS.map((e) => [e, n(`estado|${e}`)])) as Record<EstadoAtendimento, number> },
    reabertos: n("reabertos"), mensagens: n("mensagens"), usd: usd("usd"), usdExtra: usd("usdExtra"), chamadasSemCusto: n("semCusto"),
    ms: { faixas: FAIXAS_MS, contagem: [...FAIXAS_MS, 0].map((_, i) => n(`ms|${i}`)) },
    modelos: { claude: { mensagens: n("mensagens|claude"), usd: usd("usd|claude") }, gpt: { mensagens: n("mensagens|gpt"), usd: usd("usd|gpt") }, sem_ia: { mensagens: n("mensagens|sem_ia") } },
    bloqueadas: n("bloqueadas"), corrigidas: n("corrigidas"),
    motivos: Object.fromEntries(motivos.map((m) => [m, { atendimentos: n(`motivo|${m}|atendimentos`), resolvidos: n(`motivo|${m}|resolvidos`), transferidos: n(`motivo|${m}|transferidos`), mensagens: n(`motivo|${m}|mensagens`), usd: usd(`motivo|${m}|usd`) }])),
  };
}
export type Indicadores = ReturnType<typeof indicadores>;
