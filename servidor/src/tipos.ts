import type { Operacao } from "./calculos.ts";

export type Provedor = "claude" | "gpt";
export type IdCliente = "maria" | "paulo";
/** De onde o cliente abriu a conversa. Dá contexto à IA sem o cliente precisar repetir. */
export type Tela = "parcelas" | "contrato" | "faq" | "assistente";

export type Artigo = { id: string; titulo: string; motivo: string; palavras: string[]; resposta: string; /** O artigo só vale para quem tem esta informação no aplicativo. */ precisa?: string };
export type Motivo = { motivo: string; contatos: number; resolucao_pct: number; conduta: string };

/** Como a IA classifica a mensagem. Quem decide o encaminhamento é o sistema, em ENCAMINHA. */
export const SITUACOES = {
  respondida: "Dúvida respondida com os fatos",
  referencia_ambigua: "A pergunta tem mais de um sentido possível",
  relato_diverge: "O relato não bate com o sistema",
  sem_informacao: "A informação não consta",
  pedido_que_nao_faco: "Pedido que a assistente não executa",
  pede_pessoa: "O cliente pediu uma pessoa",
  continua_sem_entender: "O cliente continua com a dúvida",
  dados_de_terceiros: "Pedido de dados de outra pessoa",
  assunto_alheio: "Assunto sem relação com o banco",
} as const;
export type Situacao = keyof typeof SITUACOES;
export const ENCAMINHA: ReadonlySet<Situacao> = new Set<Situacao>(["relato_diverge", "sem_informacao", "pedido_que_nao_faco", "pede_pessoa", "continua_sem_entender"]);

/** O que o cliente está fazendo com a informação que trouxe. O servidor usa para conferir o destino. */
export const TIPOS_DE_RELATO = {
  nenhum: "só pergunta, pede algo ou conversa",
  quer_conferir: "traz uma anotação, conta, suposição ou entendimento e quer saber se está certo",
  afirma_que_aconteceu: "conta que viu o dinheiro sair, pagou, foi cobrado ou tem prova",
  contesta: "não reconhece o empréstimo ou o desconto, ou suspeita de fraude ou de cobrança repetida. Só estranhar ou não esperar não é contestar",
} as const;
export type TipoDeRelato = keyof typeof TIPOS_DE_RELATO;

export const TEMAS = ["condicoes", "taxa_e_cet", "parcelas_e_descontos", "saldo_e_total", "quitacao", "antecipacao", "portabilidade", "documento", "divergencia", "seguranca", "terceiro", "outro"] as const;
/** O que a IA entendeu da pergunta, antes de responder. O servidor compara com os registros. */
export type Entendi = {
  tema: (typeof TEMAS)[number];
  /** O mês citado é o do vencimento da parcela ou o do desconto no benefício. */
  evento: "parcela" | "desconto" | "nenhum"; mes: number; ano: number;
  tempo: "passado" | "futuro" | "indefinido"; ambiguo: boolean;
  /** O cliente pede que alguém faça algo no contrato, e não só uma explicação. */
  pede_acao: boolean;
};
/** Cálculo que a IA pede ao servidor. Ela nunca escreve o resultado de uma conta. */
export type PedidoDeCalculo = { nome: Operacao | "nenhuma"; datas: string[]; quantidade: number; de: number; ate: number; campos: string[] };
/** Valor em dinheiro ou percentual do texto, com o campo de onde veio, como "hoje.valor_quitacao". */
export type ValorCitado = { valor: string; origem: string };
/** Cálculo feito pelo servidor nesta conversa. Continua valendo como registro nas próximas mensagens. */
export type Calculado = { id: string; registro: Record<string, unknown>; explicacao: string };

export const ASSUNTOS = ["documento_enviado", "documento_em_maos", "desconto_visto", "pagamento_feito", "valor_ou_data", "contratacao", "quem_fala", "pedido", "outro"] as const;
export type Assunto = (typeof ASSUNTOS)[number];
/** Algo que o cliente declarou nesta mensagem. */
export type Declaracao = { assunto: Assunto; posicao: "afirma" | "nega"; texto: string; /** Ele volta atrás no que tinha dito. */ corrige: boolean; /** Registro que confirma o que ele declarou. Vazio: nenhum confirma. */ registro: string };
export type Registro = { assunto: Assunto; posicao: "afirma" | "nega"; texto: string; turno: number; estado: "valida" | "corrigida" | "contraditoria" };

/** Quem deu a informação que o cliente trouxe. Só documento, aviso ou alguém do banco abre investigação. */
export const FONTES_EXTERNAS = { nenhuma: "Ninguém", cliente: "O cliente", documento_ou_aviso: "Documento ou aviso", pessoa_do_banco: "Pessoa do banco" } as const;
export const ASSUNTOS_DIVERGENCIA = ["data", "valor", "pagamento", "desconto", "quantidade", "outro", "nenhum"] as const, COMPARACOES = ["igual", "diferente", "nao_consta", "nenhuma"] as const;
/** O que outra fonte afirmou sobre este contrato e o registro do mesmo dado. A IA extrai; o servidor decide em divergencia.ts. */
export type Divergencia = { fonte: keyof typeof FONTES_EXTERNAS; assunto: (typeof ASSUNTOS_DIVERGENCIA)[number]; informado: string; registro: string; comparacao: (typeof COMPARACOES)[number] };

/** O que a IA devolve em toda resposta. Primeiro a leitura da mensagem, depois o texto. */
export type Saida = { declaracoes: Declaracao[]; relato: string; tipo_de_relato: TipoDeRelato; entendi: Entendi; registros: string[]; calculo: PedidoDeCalculo; intencao: string; motivo: string; divergencia?: Divergencia; situacao: Situacao; resposta: string; valores: ValorCitado[] };

export type Fala = { quem: "cliente" | "assistente"; conteudo: string };
export type Turno = { fala: string; motivo: string; intencao: string };
export type Encaminhamento = { protocolo: string; quando: string; recebe: [string, string][] };

export type Estado = {
  sessao: string;
  cliente: IdCliente;
  /** Histórico em texto puro: serve para os 2 modelos, e a reserva pode assumir no meio da conversa. */
  historico: Fala[];
  turnos: Turno[];
  encaminhamento: Encaminhamento | null;
  mensagens: number;
  /** Situação da última resposta, para interpretar "e ele?" e contar explicações. */
  ultimaSituacao: Situacao | null;
  /** O que o cliente declarou, com correções e contradições. */
  memoria: Registro[];
  /** Respostas como o cliente viu. */
  ditas: string[];
  /** A última resposta foi uma pergunta sobre o sentido. Não pergunta 2 vezes seguidas. */
  perguntouSentido: boolean;
  /** Cálculos que o servidor já fez nesta conversa. */
  calculos: Calculado[];
  /** Divergências concretas já encaminhadas, prontas para o resumo. */
  divergencias?: string[];
};

export type Fonte = "claude" | "gpt" | "regra" | "faq";
/** Evidências da interação, separadas pela origem. Sem instruções internas e sem raciocínio do modelo. */
export type Bastidores = {
  declarado: string | null;
  confirmado: [string, string][];
  interpretacao: { intencao: string; situacao: string; motivo: string; planilha: string | null };
  operacao: { mecanismo: string; artigos: string[]; validacoes: string[]; tentativas: string | null; decisao: string; ms: number; usd: number; /** Conta feita pelo servidor a pedido da IA. */ calculo?: string };
};

/** O que a página recebe a cada mensagem. */
export type Resposta = {
  texto: string;
  fonte: Fonte;
  encaminhado: Encaminhamento | null;
  bastidores: Bastidores;
  /** A página troca a última mensagem do cliente por "Mensagem apagada". */
  apagar?: true;
};

export type Resultado<T> = { ok: true; valor: T } | { ok: false; status: number; codigo: string; mensagem: string };

export type PedidoIA = { instrucoes: string; historico: Fala[]; prazoMs: number; /** Segunda tentativa: a IA pensa um pouco mais. */ refazer?: boolean };
export type RetornoIA = { saida: Saida; usd: number };
/** Um modelo. Lança erro em qualquer falha; quem chama decide se passa para a reserva. */
export type Modelo = { nome: Provedor; pedir(p: PedidoIA): Promise<RetornoIA> };

export type Dependencias = {
  agora: () => number;
  /** Em ordem de uso: principal e reserva. */
  modelos: Modelo[];
  gasto: { reservar(): Promise<boolean>; acertar(custo: number): Promise<void> };
  /** Registro técnico. Nunca recebe texto da conversa. */
  registrar: (evento: Record<string, unknown>) => void;
};
