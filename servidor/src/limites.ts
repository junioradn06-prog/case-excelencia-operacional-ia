// Contadores de uso e de gasto. Um único objeto para toda a demonstração.
export const LIMITES = {
  mensagensPorMinuto: 30,
  mensagensPorDia: 200,
  conversasPorMinuto: 30,
  /** Por endereço: ninguém esgota sozinho a demonstração dos outros. */
  conversasPorDiaPorIp: 40,
  conversasPorDia: 600,
  reservaPorChamadaUSD: 0.01,
};

export type Recusa = "muitas_mensagens" | "limite_demonstracao";
type Uso = { minuto: number; mensagens: number; conversas: number; mensagensNoDia: number; conversasNoDia: number };
export type EstadoLimites = { dia: string; sal: string; gasto: number; reservado: number; conversas: number; ips: Record<string, Uso> };
export type Guarda = { ler(): Promise<EstadoLimites | undefined>; gravar(e: EstadoLimites): Promise<void> };

/** Dia no horário de Brasília. */
const diaDe = (ms: number) => new Date(ms - 3 * 3_600_000).toISOString().slice(0, 10);

/** Em IPv6, uma pessoa tem um bloco inteiro de endereços: conta-se o bloco /64. */
export function redeDe(ip: string): string {
  if (!ip.includes(":")) return ip;
  const [antes = "", depois] = ip.toLowerCase().split("::"), a = antes ? antes.split(":") : [], b = depois ? depois.split(":") : [];
  const grupos = depois === undefined ? a : [...a, ...Array<string>(Math.max(0, 8 - a.length - b.length)).fill("0"), ...b];
  return grupos.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":");
}

export class ControleDeLimites {
  private guarda: Guarda;
  private teto: number;
  private agora: () => number;
  constructor(guarda: Guarda, tetoDiarioUSD: number, agora: () => number = Date.now) {
    this.guarda = guarda;
    this.teto = tetoDiarioUSD;
    this.agora = agora;
  }

  private async hoje(): Promise<EstadoLimites> {
    const dia = diaDe(this.agora());
    const salvo = await this.guarda.ler();
    // Novo dia: contadores zerados e outro sal, então o resumo do IP não atravessa dias.
    if (salvo?.dia === dia) return salvo;
    const novo: EstadoLimites = { dia, sal: crypto.randomUUID(), gasto: 0, reservado: 0, conversas: 0, ips: {} };
    await this.guarda.gravar(novo);
    return novo;
  }

  /** null = pode seguir. O IP nunca é gravado aberto. */
  async contar(ip: string, tipo: "mensagem" | "conversa"): Promise<Recusa | null> {
    const chave = await this.resumir(ip, (await this.hoje()).sal);
    const e = await this.hoje();
    const minuto = Math.floor(this.agora() / 60_000);
    const uso = (e.ips[chave] ??= { minuto, mensagens: 0, conversas: 0, mensagensNoDia: 0, conversasNoDia: 0 });
    if (uso.minuto !== minuto) Object.assign(uso, { minuto, mensagens: 0, conversas: 0 });

    if (tipo === "mensagem") {
      if (uso.mensagens >= LIMITES.mensagensPorMinuto) return "muitas_mensagens";
      if (uso.mensagensNoDia >= LIMITES.mensagensPorDia) return "limite_demonstracao";
      uso.mensagens++;
      uso.mensagensNoDia++;
    } else {
      if (uso.conversas >= LIMITES.conversasPorMinuto) return "muitas_mensagens";
      if (uso.conversasNoDia >= LIMITES.conversasPorDiaPorIp || e.conversas >= LIMITES.conversasPorDia) return "limite_demonstracao";
      uso.conversas++;
      uso.conversasNoDia++;
      e.conversas++;
    }
    await this.guarda.gravar(e);
    return null;
  }

  private async resumir(ip: string, sal: string): Promise<string> {
    const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(sal + redeDe(ip)));
    return [...new Uint8Array(bytes).slice(0, 8)].map((b) => b.toString(16).padStart(2, "0")).join("");
  }

  /** Reserva antes de chamar a API, para chamadas simultâneas não passarem do teto. */
  async reservar(): Promise<boolean> {
    const e = await this.hoje();
    if (e.gasto + e.reservado + LIMITES.reservaPorChamadaUSD > this.teto) return false;
    e.reservado += LIMITES.reservaPorChamadaUSD;
    await this.guarda.gravar(e);
    return true;
  }

  async acertar(custo: number): Promise<void> {
    const e = await this.hoje();
    e.reservado = Math.max(0, e.reservado - LIMITES.reservaPorChamadaUSD);
    e.gasto += custo;
    await this.guarda.gravar(e);
  }

  async temVerba(): Promise<boolean> {
    const e = await this.hoje();
    return e.gasto + e.reservado + LIMITES.reservaPorChamadaUSD <= this.teto;
  }
}
