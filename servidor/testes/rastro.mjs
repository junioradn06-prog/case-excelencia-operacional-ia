// Rastreamento dos testes. Observa, em memória, as funções que atendimento.ts importa. Nenhum arquivo de src muda.
// O gancho só age em quem importa "atendimento.ts?rastro". Sem esse sufixo, o servidor é carregado como sempre.
import { AsyncLocalStorage } from "node:async_hooks";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const TESTES = fileURLToPath(new URL(".", import.meta.url)), turnos = new AsyncLocalStorage();
export const NAO_RASTREAVEL = "não rastreável";
/** Só dados, textos fixos ou formato: não alteram a resposta nem decidem nada. */
const FORA = new Set(["tipos", "base", "prompt", "caso", "contexto"]);
/** Preparam texto para comparação. A saída nunca vai para o cliente. */
const AUXILIARES = new Set(["normalizar", "simplificar"]);
const DO_TEXTO = new Set(["semEncaminhar", "semAtendimento", "separarOperacao", "reconhecer"]);

export const sha = (x) => createHash("sha256").update(typeof x === "string" ? x : JSON.stringify(x)).digest("hex").slice(0, 16);
const copia = (x) => { if (x instanceof Map || typeof x === "function" || typeof x?.then === "function") return undefined; try { return structuredClone(x); } catch { return undefined; } };
/** Linha de atendimento.ts que fez a chamada. `n` = 1 pula a própria função de decisão. */
const linhaDoCodigo = (n = 0) => { const m = [...(new Error().stack ?? "").matchAll(/atendimento\.ts\?rastro:(\d+)/g)][n]; return m ? Number(m[1]) : null; };
/** Quem observa nunca interfere: um erro aqui não chega ao servidor. */
const anotar = (monta) => { const log = turnos.getStore(); if (!log) return; try { log.push(monta()); } catch { log.push({ f: "erro_do_rastro" }); } };

globalThis.__rastroEnvolver = (nome, f) => typeof f !== "function" ? f : (...a) => {
  if (!turnos.getStore()) return f(...a);
  // A entrada é copiada antes: o servidor altera alguns objetos depois da chamada.
  const ent = nome === "calcular" ? copia(a.slice(0, 2)) : copia(a[0]), linha = linhaDoCodigo(), sai = f(...a);
  anotar(() => ({ f: nome, ent, sai: copia(sai), linha }));
  return sai;
};
globalThis.__rastroDecisao = (situacao) => { const linha = linhaDoCodigo(1); anotar(() => ({ f: "decisao", situacao, linha })); };

const DECISAO = /const para = \((\w+): Situacao\): Saida => \(\{ \.\.\.s, \1 \}\);/;
/** Por pasta: se a linha da decisão pode ser observada, e o código, para citar o trecho. */
const codigo = new Map();
registerHooks({
  resolve(alvo, c, seguinte) {
    const m = /^\.\/([\w-]+)\.ts$/.exec(alvo);
    if (!m || FORA.has(m[1]) || !/\/atendimento\.ts\?rastro$/.test(c.parentURL ?? "")) return seguinte(alvo, c);
    return { url: `rastro:${encodeURIComponent(new URL(alvo, c.parentURL).href)}`, format: "module", shortCircuit: true };
  },
  load(url, c, seguinte) {
    if (url.startsWith("rastro:")) {
      const real = decodeURIComponent(url.slice(7)), nomes = [...new Set([...readFileSync(fileURLToPath(real), "utf8").matchAll(/^export (?:async )?(?:function|const) (\w+)/gm)].map((m) => m[1]))];
      return { format: "module", shortCircuit: true, source: `import * as o from ${JSON.stringify(real)};\nexport * from ${JSON.stringify(real)};\n${nomes.map((n) => `export const ${n} = __rastroEnvolver("${n}", o.${n});`).join("\n")}` };
    }
    const r = seguinte(url, c);
    if (!/\/atendimento\.ts\?rastro$/.test(url)) return r;
    const fonte = String(r.source), casou = DECISAO.test(fonte);
    codigo.set(url, { casou, linhas: fonte.split("\n") });
    // Uma troca opcional, na mesma linha, para saber qual regra decidiu. Se o código mudou, segue sem ela.
    return casou ? { ...r, source: fonte.replace(DECISAO, (_, s) => `const para = (${s}: Situacao): Saida => { (globalThis as any).__rastroDecisao(${s}); return { ...s, ${s} }; };`) } : r;
  },
});

/** "../src" parte de testes/; "_v20/src" e "_experimentos/lacunas/src" partem de servidor/. */
export const pastaDoServidor = (src = "../src") => resolve(src.startsWith(".") ? TESTES : join(TESTES, ".."), src);
export const modulo = (pasta, nome, rastro = false) => pathToFileURL(join(pasta, `${nome}.ts`)).href + (rastro ? "?rastro" : "");
export const hashDaPasta = (pasta, fim) => sha(readdirSync(pasta).filter((f) => f.endsWith(fim)).sort().map((f) => `${f}\n${readFileSync(join(pasta, f), "utf8").replace(/\r/g, "")}`).join("\n"));

/** Roda uma mensagem e devolve o que foi observado. Cada conversa em paralelo tem a sua anotação. */
export async function observar(tarefa) { const log = []; return { valor: await turnos.run(log, tarefa), log }; }
/** Anota a entrada e a resposta estruturada de cada chamada à IA. */
export const observarModelo = (m) => ({ ...m, async pedir(p) {
  const base = { f: "pedir", modelo: m.nome, entrada: p.historico.at(-1)?.conteudo ?? "", falas_no_historico: p.historico.length, hash_instrucoes: sha(p.instrucoes), refazer: p.refazer === true };
  try { const r = await m.pedir(p); anotar(() => ({ ...base, saida: copia(r.saida), usd: r.usd })); return r; }
  catch (erro) { anotar(() => ({ ...base, falhou: erro instanceof Error ? erro.name : "erro" })); throw erro; }
} });
/** O histórico repete as entradas e as respostas já gravadas nos turnos anteriores: fica só o tamanho. */
export const retrato = (e) => { const { historico, ...resto } = structuredClone(e); return { ...resto, falas_no_historico: historico.length }; };

const texto = (x) => typeof x === "string" ? x : typeof x?.resposta === "string" ? x.resposta : typeof x?.texto === "string" ? x.texto : null;
/** O que mudou entre 2 pontos observados, sem função visível: o nome vem da posição no fluxo. */
const interno = (de, para) => para === "final" ? "completar" : para === "conferir" ? "comEvento" : ["semAtendimento", "separarOperacao", "reconhecer"].includes(para) && de !== "ia" ? "decidirDestino" : "não identificada";

export function montarPassos(log, final, fonte) {
  const passos = [], bloqueios = [];
  let atual = null, ultima = "ia", tentativa = 0, situacao = null, barrada = false;
  const muda = (etapa, depois, extra) => { if (depois !== atual) passos.push({ tentativa, etapa, antes: atual, depois, ...extra }); atual = depois; };
  const lacuna = (chegou, para) => { if (chegou !== atual) muda(interno(ultima, para), chegou, { observacao: "função interna: só antes e depois" }); };
  log.forEach((x, i) => {
    if (x.f === "pedir") { if (x.saida) { tentativa++; atual = x.saida.resposta; situacao = x.saida.situacao; ultima = "ia"; barrada = false; } return; }
    if (atual === null || AUXILIARES.has(x.f) || x.f === "calcular") return;
    const ent = texto(x.ent);
    if (x.f === "conferir") {
      if (ent === null) return;
      lacuna(ent, "conferir"); ultima = "conferir";
      if (x.ent.situacao !== situacao) passos.push({ tentativa, etapa: "decidirDestino", situacao_antes: situacao, situacao_depois: x.ent.situacao });
      situacao = x.ent.situacao; barrada = !!x.sai;
      if (x.sai) bloqueios.push({ tentativa, codigo: x.sai.codigo, orientacao: x.sai.orientacao });
      return;
    }
    const sai = texto(x.sai), objeto = typeof x.ent?.resposta === "string" && typeof x.sai?.resposta === "string";
    if (ent === null || sai === null) return;
    // Função nova do servidor: conta como etapa se recebeu a resposta e se o que ela devolveu seguiu adiante.
    if (!objeto && !DO_TEXTO.has(x.f) && !(ent === atual && sai !== ent && log.slice(i + 1).some((y) => texto(y.ent) === sai))) return;
    lacuna(ent, x.f); muda(x.f, sai); ultima = x.f;
  });
  if (fonte === "regra" || fonte === "faq") passos.push({ tentativa, etapa: "texto fixo do servidor", antes: null, depois: final, ...(barrada ? { observacao: "nenhuma resposta da IA passou na conferência" } : {}) });
  else if (atual !== null) lacuna(final, "final");
  return { passos, bloqueios };
}

/** Uma linha do rastro. `antes` e `depois` são retratos do estado. */
export function montarLinha({ id, log, antes, depois, mensagem, resposta, eventos, registros, url }) {
  const pedidos = log.filter((x) => x.f === "pedir"), { passos, bloqueios } = montarPassos(log, resposta.texto, resposta.fonte), c = codigo.get(url), ia = ["claude", "gpt"].includes(resposta.fonte);
  const inicio = log.findLastIndex((x) => x.f === "pedir"), ultimo = log.slice(inicio + 1).filter((x) => x.f === "decisao").at(-1);
  // Regras de reconhecimento que deram positivo. O nome é o da função do servidor.
  const sinais = log.filter((x) => x.sai === true || x.f === "avaliarDivergencia" && x.sai !== "nenhuma" || x.f === "quantidadeDita" && (x.sai?.pagas !== null || x.sai?.faltam !== null)).map((x) => ({ regra: x.f, resultado: x.sai, linha: x.linha }));
  return {
    ...id, hash_instrucoes: pedidos[0]?.hash_instrucoes ?? null, mensagem, estado_antes: antes, registros,
    chamadas: pedidos.map(({ f, hash_instrucoes, ...x }) => x),
    calculos: log.filter((x) => x.f === "calcular").map((x) => ({ pedido: { operacao: x.ent?.[0] ?? null, argumentos: x.ent?.[1] ?? null }, resultado: x.sai })),
    passos, bloqueios,
    decisao: { fonte: resposta.fonte, situacao_da_ia: ia ? pedidos.filter((x) => x.saida).at(-1)?.saida.situacao ?? null : null, situacao_final: depois.ultimaSituacao,
      linha: ia && ultimo ? ultimo.linha : null, regra: !ia ? "texto fixo do servidor" : !c?.casou ? NAO_RASTREAVEL : ultimo ? c.linhas[ultimo.linha - 1]?.trim().slice(0, 240) ?? NAO_RASTREAVEL : "nenhuma troca registrada", sinais },
    eventos, estado_depois: depois, final: resposta.texto, encaminhou: resposta.encaminhado !== null,
    ...(log.some((x) => x.f === "erro_do_rastro") ? { erro_do_rastro: true } : {}),
  };
}

/** Só clientes fictícios e nenhum padrão de chave. A mensagem de erro não repete o conteúdo. */
export function linhaSegura(linha) {
  if (linha.cliente !== "maria" && linha.cliente !== "paulo") throw new Error("Rastro recusado: cliente fora dos dados fictícios");
  const t = JSON.stringify(linha);
  if (/\bsk-|\bBearer\b/i.test(t)) throw new Error("Rastro recusado: há um padrão de chave na linha");
  return t;
}
