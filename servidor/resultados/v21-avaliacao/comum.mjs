// Base comum da régua. Registros, extração e cálculos vêm SEMPRE da cópia congelada (_v20): a régua não muda com a versão medida.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
export const AQUI = path.dirname(fileURLToPath(import.meta.url)), RAIZ = path.resolve(AQUI, "../..");
export const doRaiz = (...p) => path.join(RAIZ, ...p), ler = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const src = (pasta, m) => import(pathToFileURL(path.join(pasta, m + ".ts")).href);
/** Pasta de onde saem os registros, igual para todos os conjuntos. */
export const PASTA = process.env.REGISTROS_DE ? path.resolve(process.env.REGISTROS_DE) : doRaiz("_v20/src");
const [{ montarCaso }, { montarRegistros, textoDosRegistros, contratoDe, lerValor }, { calcular }] = await Promise.all(["caso", "contexto", "calculos"].map((m) => src(PASTA, m)));
export const CASO = { maria: montarCaso("maria"), paulo: montarCaso("paulo") };
export const REG = { maria: montarRegistros(CASO.maria), paulo: montarRegistros(CASO.paulo) };
export const TEXTO_REG = { maria: textoDosRegistros(REG.maria), paulo: textoDosRegistros(REG.paulo) };

export const reais = (v) => `R$ ${v.toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`;
export const norm = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export const frases = (t) => t.split(/(?<=[.!?])\s+(?=[A-ZÀ-Ú"“])|\n+/).map((x) => x.trim()).filter(Boolean);

/** "conjunto=arquivo.json" → conversas com chave conjunto|bateria|id|vez. */
export function carregar(args) {
  const L = [], vistas = new Set();
  for (const a of args) {
    const i = a.indexOf("="); if (i < 1) throw new Error(`Use conjunto=arquivo.json, e não "${a}"`);
    const conjunto = a.slice(0, i), arq = a.slice(i + 1), d = ler(path.isAbsolute(arq) ? arq : doRaiz(arq));
    for (const r of d.resultados) {
      const bateria = path.basename(r.bateria ?? d.bateria).replace(/^amostra-/, ""), k = `${conjunto}|${bateria}|${r.id}|${r.vez}`;
      if (vistas.has(k)) throw new Error(`Conversa repetida: ${k}`);
      vistas.add(k); L.push({ k, conjunto, bateria, sit: `${bateria}|${r.id}`, r });
    }
  }
  return L;
}

// Tudo o que as operações do servidor podem devolver para o contrato: serve para explicar um valor que não está nos registros iniciais.
const br2 = (n) => Math.round(n * 100) / 100;
function contas(cliente) {
  const m = new Map(), por = (r) => { if (r.ok) (function anda(v) { if (typeof v === "number") { const k = br2(v); const l = m.get(k) ?? m.set(k, new Set()).get(k); if (l.size < 2) l.add(r.explicacao); } else if (v && typeof v === "object") Object.values(v).forEach(anda); })(r.registro); };
  const c = contratoDe(cliente), le = lerValor(REG[cliente]), t = c?.parcelas?.length ?? 60;
  if (c) {
    const datas = c.quitar_em.map((q) => q.data);
    for (const d of ["hoje", ...datas]) por(calcular("quitar_em", { datas: [d] }, c, le));
    for (const p of c.parcelas) por(calcular("posicao_em", { datas: [p.vencimento] }, c, le));
    for (let i = 1; i <= 26; i++) { por(calcular("antecipar_ultimas", { quantidade: i }, c, le)); por(calcular("somar_parcelas", { quantidade: i }, c, le)); }
    for (let a = 1; a <= t; a++) for (let b = a; b <= t; b++) por(calcular("somar_parcelas", { de: a, ate: b }, c, le));
    const ds = ["hoje", ...datas]; for (let i = 0; i < ds.length; i++) for (let j = i + 1; j < ds.length; j++) por(calcular("comparar_quitacao", { datas: [ds[i], ds[j]] }, c, le));
    const ants = [...REG[cliente].keys()].filter((k) => k.startsWith("antecipar_"));
    for (let i = 0; i < ants.length; i++) for (let j = i + 1; j < ants.length; j++) for (const f of ["valor_a_pagar_hoje", "economia_antecipando_hoje"]) por(calcular("diferenca", { campos: [`${ants[i]}.${f}`, `${ants[j]}.${f}`] }, c, le));
    for (let i = 1; i < t; i++) for (const f of ["juros", "amortizacao"]) por(calcular("diferenca", { campos: [`parcela_${i}.${f}`, `parcela_${i + 1}.${f}`] }, c, le));
    for (let n = 1; n <= t; n++) por(calcular("multiplicar", { campos: ["condicoes.valor_parcela"], quantidade: n }, c, le));
  } else for (let n = 1; n <= t; n++) por(calcular("multiplicar", { campos: ["parcela_aberta.valor"], quantidade: n }, c, le));
  return m;
}
export const CONTAS = { maria: contas("maria"), paulo: contas("paulo") };

/** Dinheiro e percentuais escritos num texto. */
export function valores(t) { return [...t.matchAll(/R\$\s?(\d[\d.]*(?:,\d+)?)|(\d+(?:[.,]\d+)?)\s?%/g)].map((m) => { const x = (m[1] ?? m[2]).replace(/\.$/, ""); return { txt: m[0], v: br2(Number(m[1] ? x.replace(/\./g, "").replace(",", ".") : x.replace(",", "."))) }; }); }
export const datas = (t) => [...t.matchAll(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/g)].map((m) => `${m[1].padStart(2, "0")}/${m[2].padStart(2, "0")}${m[3] ? "/" + (m[3].length === 2 ? "20" + m[3] : m[3]) : ""}`);
const numerosDe = (v, s = new Set()) => { if (typeof v === "number") s.add(br2(v)); else if (typeof v === "string") { for (const x of valores(v)) s.add(x.v); for (const m of v.matchAll(/\d+(?:,\d+)?/g)) if (/^\d+(,\d+)?$/.test(v.trim())) s.add(br2(Number(m[0].replace(",", ".")))); } else if (v && typeof v === "object") Object.values(v).forEach((x) => numerosDe(x, s)); return s; };
export const NUM_REG = { maria: numerosDe([...REG.maria.values()]), paulo: numerosDe([...REG.paulo.values()]) };
export const DATAS_REG = { maria: new Set(datas(TEXTO_REG.maria)), paulo: new Set(datas(TEXTO_REG.paulo)) };
/** Números que o cliente escreveu, com ou sem R$. */
export const ditos = (falas) => new Set([...falas.matchAll(/\d[\d.]*(?:,\d+)?/g)].map((m) => br2(Number(m[0].replace(/\.$/, "").replace(/\.(?=\d{3}\b)/g, "").replace(",", ".")))));
/** Contas do servidor que explicam valores ausentes dos registros iniciais. Igual para todos os conjuntos: não depende do que cada execução gravou. */
export function contasDoTexto(cliente, texto, falas = "") {
  const d = ditos(falas), s = new Set();
  for (const { v } of valores(texto)) if (!NUM_REG[cliente].has(v) && !d.has(v)) for (const e of CONTAS[cliente].get(v) ?? []) s.add(e);
  return [...s].slice(0, 4);
}

// Frases do servidor: as que existem, literais, no código que escreve respostas, em qualquer das versões medidas.
const FONTES_S = ["_v20/src", "src", ...(fs.existsSync(doRaiz("_experimentos/lacunas/src")) ? ["_experimentos/lacunas/src"] : [])].flatMap((p) => ["atendimento.ts", "verificar.ts", "divergencia.ts"].map((f) => doRaiz(p, f))).filter((f) => fs.existsSync(f));
const CODIGO = FONTES_S.map((f) => fs.readFileSync(f, "utf8")).join("\n").split("\n").filter((l) => !/^\s*(\/\/|\/?\*)/.test(l)).join("\n").replace(/\\"/g, '"');
const DO_CALCULO = /^(?:Antecipar hoje (?:a última parcela|as últimas \d+ parcelas) (?:custa|gera)\b|Continuam? \d+ parcelas?, com a última em )/;
export const doServidor = (frase) => { const x = frase.replace(/DEMO-\d{4}/g, "${protocolo}").trim(); return x.length > 24 && CODIGO.includes(x) || DO_CALCULO.test(x); };
export const marcar = (texto) => frases(texto).map((f) => doServidor(f) ? `«${f}»` : f).join(" ");
