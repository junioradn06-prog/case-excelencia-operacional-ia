// Memória da conversa: o que o cliente declarou, com correções e contradições. Declaração nunca altera o registro do banco.
import { simplificar } from "./verificar.ts";
import { ASSUNTOS, type Assunto, type Declaracao, type Registro } from "./tipos.ts";

const DOC = "(?:comprovantes?|documentos?|extratos?|fotos?|prints?|papel|papeis|arquivos?|anexos?|imagem|imagens|recibos?|carta|copia)";
/** O cliente volta atrás no que disse. */
export const retifica = (fala: string) => /\b(me confundi|confundi|me enganei|enganei|errei|engano|falei errado|disse errado|quis dizer|corrigindo|na verdade|pensando bem|retiro o que)\b/.test(simplificar(fala));

/** Assuntos com uma só versão válida. Nos demais, declarações diferentes podem valer juntas. */
const UNICOS: ReadonlySet<Assunto> = new Set<Assunto>(["documento_enviado", "documento_em_maos", "desconto_visto", "pagamento_feito", "contratacao", "quem_fala"]);

export function registrar(memoria: Registro[], d: Declaracao, turno: number): void {
  const vivos = memoria.filter((r) => r.assunto === d.assunto && r.estado !== "corrigida");
  if (vivos.some((r) => r.posicao === d.posicao && (UNICOS.has(d.assunto) || simplificar(r.texto) === simplificar(d.texto)) && !d.corrige)) {
    // A mesma versão de novo: só atualiza o texto se já não havia contradição.
    const r = vivos.at(-1)!; if (r.estado === "valida" && d.texto && UNICOS.has(d.assunto) && r.turno === turno) r.texto = d.texto;
    return;
  }
  const oposta = vivos.filter((r) => r.posicao !== d.posicao);
  const estado = d.corrige || !UNICOS.has(d.assunto) || !oposta.length ? "valida" : "contraditoria";
  if (d.corrige) for (const r of UNICOS.has(d.assunto) ? vivos : vivos.slice(-1)) r.estado = "corrigida";
  else if (estado === "contraditoria") for (const r of oposta) r.estado = "contraditoria";
  memoria.push({ assunto: d.assunto, posicao: d.posicao, texto: d.texto.slice(0, 120), turno, estado });
}
/** Descarta o que veio neste turno, para a interpretação da IA substituir a leitura por palavras do mesmo assunto. */
export function aplicar(memoria: Registro[], ds: Declaracao[], turno: number): void {
  for (const d of ds) if (ASSUNTOS.includes(d.assunto) && d.texto.trim()) {
    // A leitura por palavras já registrou este assunto neste turno: vale a dela, que segue a fala ao pé da letra.
    if (memoria.some((r) => r.turno === turno && r.assunto === d.assunto && UNICOS.has(d.assunto))) continue;
    registrar(memoria, d, turno);
  }
}
export const vale = (m: Registro[], a: Assunto, posicao: Registro["posicao"] = "afirma") => m.some((r) => r.assunto === a && r.posicao === posicao && r.estado === "valida");

/** Leitura por palavras só para documentos: funciona também quando a IA está fora do ar. */
export function lerDocumento(fala: string, memoria: Registro[]): Declaracao[] {
  const t = simplificar(fala), doc = new RegExp(`\\b${DOC}\\b`).exec(t)?.[0], sabido = memoria.some((r) => r.assunto.startsWith("documento_"));
  if (!doc && !sabido || /\b(ver|via|abrir|cade|onde)\b.{0,20}\b(documento|contrato|copia)\b/.test(t)) return [];
  const nome = doc ?? "documento", corrige = retifica(fala), ds: Declaracao[] = [];
  const nega = /\b(?:nao|nem|nunca) (?:\w+ )?(?:mandei|enviei|anexei|mandamos|enviamos|entreguei)\b|\bainda nao (?:foi )?(?:mand|envi|entreg)/.test(t);
  const envio = /\b(mandei|enviei|anexei|mandamos|enviamos|entreguei|deixei)\b/.test(t);
  if (nega) ds.push({ registro: "", assunto: "documento_enviado", posicao: "nega", texto: `não enviou o documento (${nome})`, corrige: corrige || /\bainda nao\b/.test(t) });
  else if (envio) ds.push({ registro: "", assunto: "documento_enviado", posicao: "afirma", texto: `diz que enviou o documento (${nome})`, /* Antes não tinha enviado e agora enviou: a versão nova vale. */ corrige: corrige || vale(memoria, "documento_enviado", "nega") });
  if (doc && /\b(?:nao|nem) (?:\w+ )?(?:tenho|achei|encontrei|guardei|tirei)\b/.test(t)) ds.push({ registro: "", assunto: "documento_em_maos", posicao: "nega", texto: `não tem o documento (${nome})`, corrige });
  else if (doc && /\b(tenho|to com|estou com|aqui|guardei|guardado|guardadinh\w|achei|vi|mostra|mostrando|diz|olhei|peguei|tirei)\b/.test(t)) ds.push({ registro: "", assunto: "documento_em_maos", posicao: "afirma", texto: `tem ou viu um documento (${nome})`, corrige: false });
  return ds;
}

const NOME: Record<Registro["estado"], string> = { valida: "vale", corrigida: "corrigida pelo cliente, não vale mais", contraditoria: "contraditória, sem versão confirmada" };
/** Para a IA: o que vale, o que foi corrigido e o que está em conflito. */
export const memoriaParaIA = (m: Registro[]) => m.length ? m.map((r) => `- ${r.texto} (${NOME[r.estado]})`).join("\n") : "- nada declarado";
/** Falas em que tudo o que foi declarado acabou corrigido. Não seguem para o atendente como se valessem. */
export const turnosSuperados = (m: Registro[]) => new Set([...new Set(m.map((r) => r.turno))].filter((t) => m.filter((r) => r.turno === t).every((r) => r.estado === "corrigida")));
