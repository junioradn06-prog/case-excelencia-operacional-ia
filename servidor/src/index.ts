// Entrada do Worker: liga as peças à Cloudflare. As chaves são segredos do servidor e nunca saem daqui.
import { DurableObject } from "cloudflare:workers";
import { novoEstado, responder } from "./atendimento.ts";
import { ControleDeLimites, type EstadoLimites } from "./limites.ts";
import { claude, gpt } from "./modelos.ts";
import { soDespedida, aoConfirmar, aoResponder, aplicarNoAgregado, encerrar, indicadores, medir, novoMonitor, sincronizar, type Agregado, type Atendimento, type Chamada, type Contagem, type Indicadores, type Monitor } from "./monitor.ts";
import { atender } from "./rotas.ts";
import type { Dependencias, Estado, IdCliente, Resposta, Resultado, Tela } from "./tipos.ts";

export interface Env {
  CONVERSAS: DurableObjectNamespace<Conversa>;
  LIMITES: DurableObjectNamespace<Limites>;
  ANTHROPIC_API_KEY?: string;
  OPENAI_API_KEY?: string;
  ORIGENS: string;
  TETO_DIARIO_USD: string;
  /** Só para testar a reserva no computador: "claude" ou "claude,gpt" ficam fora do ar. */
  SIMULAR_FALHA?: string;
}

const OCIOSA_MS = 30 * 60_000;
/** Se o agregado não recebeu o fechamento da conversa: nova tentativa a cada 5 minutos, por até 2 horas. */
const REENVIO_MS = 5 * 60_000, MAX_REENVIOS = 24;
const EXPIRADA = { ok: false, status: 410, codigo: "conversa_expirada", mensagem: "Esta conversa terminou por falta de uso. Comece outra." } as const;
/** Uma linha por evento, sem texto da conversa, nome ou IP. */
const registrar = (evento: Record<string, unknown>) => console.log(JSON.stringify(evento));
const limites = (env: Env) => env.LIMITES.get(env.LIMITES.idFromName("global"));

function modelos(env: Env): Dependencias["modelos"] {
  const fora = (env.SIMULAR_FALHA ?? "").split(",");
  return [
    ...(env.ANTHROPIC_API_KEY ? [claude(env.ANTHROPIC_API_KEY)] : []),
    ...(env.OPENAI_API_KEY ? [gpt(env.OPENAI_API_KEY)] : []),
  ].map((m) => (fora.includes(m.nome) ? { ...m, pedir: async () => { throw new Error("falha_simulada"); } } : m));
}

export class Conversa extends DurableObject<Env> {
  private fila: Promise<unknown> = Promise.resolve();

  async abrir(sessao: string, cliente: IdCliente): Promise<Resultado<{ sessao: string }>> {
    await this.gravar(novoEstado(sessao, cliente));
    return { ok: true, valor: { sessao } };
  }

  /** Mensagens, confirmações e encerramento entram um depois do outro. */
  private emFila<T>(tarefa: () => Promise<T>): Promise<T> {
    const vez = this.fila.then(tarefa);
    this.fila = vez.catch(() => undefined);
    return vez;
  }

  mensagem(sessao: string, texto: string, tela: Tela): Promise<Resultado<Resposta & { atendimento: Atendimento }>> {
    return this.emFila(async () => {
      const e = await this.ctx.storage.get<Estado>("estado");
      if (!e || e.sessao !== sessao) return EXPIRADA;
      const m = await this.monitor(), chamadas: Chamada[] = [], eventos = new Set<unknown>(), l = limites(this.env);
      const valor = await responder(e, texto, tela, {
        agora: Date.now, modelos: modelos(this.env).map((x) => medir(x, chamadas)), registrar: (x) => { eventos.add(x.evento); registrar(x); },
        gasto: { reservar: () => l.reservar(), acertar: (c) => l.acertar(c) },
      });
      const atendimento = aoResponder(m, {
        despedida: soDespedida(texto),
        fonte: valor.fonte, situacao: e.ultimaSituacao, motivo: valor.bastidores.interpretacao.motivo, texto: valor.texto, transferido: e.encaminhamento !== null,
        ms: valor.bastidores.operacao.ms, chamadas, bloqueada: eventos.has("resposta_barrada"), corrigida: eventos.has("resposta_ajustada"),
      });
      await this.gravar(e, m);
      await this.enviar(m);
      return { ok: true, valor: { ...valor, atendimento } };
    });
  }

  confirmar(sessao: string, resolveu: boolean): Promise<Resultado<{ atendimento: Atendimento }>> {
    return this.emFila(async () => {
      const e = await this.ctx.storage.get<Estado>("estado");
      if (!e || e.sessao !== sessao) return EXPIRADA;
      const m = await this.monitor(), atendimento = aoConfirmar(m, resolveu);
      await this.gravar(e, m);
      await this.enviar(m);
      return { ok: true, valor: { atendimento } };
    });
  }

  private async monitor() { return (await this.ctx.storage.get<Monitor>("monitor")) ?? novoMonitor(); }
  private async gravar(estado: Estado, monitor = novoMonitor()) {
    await this.ctx.storage.put({ estado, monitor });
    await this.ctx.storage.setAlarm(Date.now() + OCIOSA_MS);
  }
  /** Falha no agregado não chega ao cliente: a diferença fica guardada e segue na próxima vez. */
  private async enviar(m: Monitor) {
    const ok = await sincronizar(m, () => this.ctx.storage.put("monitor", m), (id, dif) => limites(this.env).somar(id, dif));
    if (!ok) registrar({ evento: "falha_agregado" });
    return ok;
  }

  /** 30 minutos sem uso: o atendimento é fechado e a conversa é apagada. */
  override alarm() {
    return this.emFila(async () => {
      // Uma mensagem entrou antes na fila e marcou outro horário: a conversa continua.
      if ((await this.ctx.storage.getAlarm()) !== null) return;
      const m = await this.monitor();
      encerrar(m);
      // O texto sai já. Só os números esperam, se o agregado não responder.
      await this.ctx.storage.delete("estado");
      await this.ctx.storage.put("monitor", m);
      if ((await this.enviar(m)) || ++m.tentativas > MAX_REENVIOS) return this.ctx.storage.deleteAll();
      await this.ctx.storage.put("monitor", m);
      await this.ctx.storage.setAlarm(Date.now() + REENVIO_MS);
    });
  }
}

export class Limites extends DurableObject<Env> {
  private controle: ControleDeLimites;
  private teto: number;
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const teto = Number(env.TETO_DIARIO_USD);
    this.teto = Number.isFinite(teto) ? teto : 0;
    this.controle = new ControleDeLimites({ ler: () => ctx.storage.get<EstadoLimites>("estado"), gravar: (e) => ctx.storage.put("estado", e) }, this.teto);
  }
  contar(ip: string, tipo: "mensagem" | "conversa") { return this.controle.contar(ip, tipo); }
  reservar() { return this.controle.reservar(); }
  acertar(custo: number) { return this.controle.acertar(custo); }
  temVerba() { return this.controle.temVerba(); }
  /** Indicadores: chave própria, que não zera na virada do dia. */
  async somar(id: string, dif: Contagem) { await this.ctx.storage.put("indicadores", aplicarNoAgregado(await this.ctx.storage.get<Agregado>("indicadores"), id, dif, Date.now())); }
  async indicadores() { return indicadores(await this.ctx.storage.get<Agregado>("indicadores"), this.teto, Date.now()); }
}

/** Consulta pública: cada instância relê o agregado no máximo a cada 5 segundos. */
let lido: { quando: number; valor: Indicadores } | null = null;
async function lerIndicadores(env: Env): Promise<Indicadores> {
  if (!lido || Date.now() - lido.quando > 5_000) lido = { quando: Date.now(), valor: await limites(env).indicadores() };
  return lido.valor;
}

export default {
  fetch(req, env) {
    return atender(req, {
      conversa: (chave) => env.CONVERSAS.get(env.CONVERSAS.idFromName(chave)) as never,
      contar: (ip, tipo) => limites(env).contar(ip, tipo),
      saude: async () => ({ ia: modelos(env).length && (await limites(env).temVerba()) ? "ok" : "indisponivel" }),
      indicadores: () => lerIndicadores(env), origens: env.ORIGENS, registrar,
    });
  },
} satisfies ExportedHandler<Env>;
