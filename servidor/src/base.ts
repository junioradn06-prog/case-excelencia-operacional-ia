// Base de conhecimento: artigos da FAQ e resumo da planilha do case.
import faq from "../dados/faq.json" with { type: "json" };
import planilha from "../dados/base.json" with { type: "json" };
import type { Caso } from "./caso.ts";
import type { Artigo, Motivo } from "./tipos.ts";
import { simplificar } from "./verificar.ts";

export const FAQ: Artigo[] = faq;
export const PLANILHA: Motivo[] = planilha;
export const OUTRO = "Outro assunto";
export const MOTIVOS = [...PLANILHA.map((m) => m.motivo), OUTRO];

/** Busca simples (RAG por palavras): devolve até 2 artigos ligados à mensagem, do mais ao menos parecido. */
export function buscar(texto: string, caso?: Pick<Caso, "temDocumento" | "andamento">, max = 2): Artigo[] {
  const t = ` ${simplificar(texto)} `;
  // Artigo que depende de uma tela que este cliente não tem fica de fora.
  return FAQ.filter((a) => !caso || (a.precisa !== "documento" || caso.temDocumento) && (a.precisa !== "andamento" || caso.andamento))
    .map((artigo) => ({
      artigo,
      // Expressão com mais de uma palavra é sinal mais forte.
      pontos: artigo.palavras.reduce((s, p) => s + (t.includes(` ${simplificar(p)} `) ? p.split(" ").length : 0), 0),
    }))
    .filter((x) => x.pontos > 0)
    .sort((a, b) => b.pontos - a.pontos)
    .slice(0, max)
    .map((x) => x.artigo);
}
