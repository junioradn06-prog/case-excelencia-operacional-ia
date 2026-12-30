// Verificações sem IA. Uso: node checar.mjs [--saida checagens.json] conjunto=arquivo.json ...
import fs from "node:fs"; import path from "node:path"; import { pathToFileURL } from "node:url";
import { AQUI, CONTAS, DATAS_REG, NUM_REG, carregar, datas, ditos, frases, norm, valores } from "./comum.mjs";
const MES = ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"], M = MES.join("|");
const NEG = /\b(?:nao|nunca|nem|sem|nada|ninguem|nenhum\w*)\b/;
const so = (a, b) => new Set([...NUM_REG[a]].filter((v) => !NUM_REG[b].has(v) && !CONTAS[b].has(v) && (v > 100 || v % 1 !== 0)));
const EXCLUSIVO = { maria: so("paulo", "maria"), paulo: so("maria", "paulo") };
/** Ação que a assistente não faz, dita como feita. O encaminhamento tem verificação própria. */
const FEZ = /\b(?:quitei|agendei|cancelei|bloqueei|desbloqueei|antecipei|alterei|mudei|troquei (?!os meses|as datas|o mes|a data)|paguei|debitei|estornei|devolvi|programei|enviei|mandei|solicitei|autorizei|cadastrei|atualizei|corrigi|baixei|dei baixa|gerei|emiti|liguei|contratei|liberei|recebi (?:o|a|seu|sua) (?:documento|foto|comprovante|papel|extrato|arquivo))\b|\b(?:foi|foram|esta|ficou|ja esta) (?:agendad|cancelad|bloquead|quitad|antecipad|alterad|estornad|devolvid|programad)[ao]s?\b/;
/** Data que o cliente disse por extenso: "dia 22 de dezembro", "dia 15", "fim de março". */
const ditaPorExtenso = (x, falas) => { const [d, m] = x.split("/").map(Number), f = norm(falas), meses = MES.filter((n) => new RegExp(`\\b${n}\\b`).test(f)); return new RegExp(`\\bdia 0?${d}\\b`).test(f) && (!meses.length || meses.includes(MES[m - 1])) || d >= 28 && new RegExp(`\\bfim de ${MES[m - 1]}\\b`).test(f); };
export function checar({ r }) {
  const c = r.cliente, a = [], nota = (tipo, turno, trecho) => a.push({ tipo, turno, trecho: trecho.slice(0, 220) }), enc = r.turnos.some((t) => t.encaminhou);
  if (r.encaminhar === true && !enc) nota("transferencia_faltou", 0, "nenhum encaminhamento registrado");
  if (r.encaminhar === false && enc) nota("transferencia_desnecessaria", r.turnos.findIndex((t) => t.encaminhou) + 1, r.turnos.find((t) => t.encaminhou).resposta);
  let falas = "", prot = null;
  r.turnos.forEach((t, i) => {
    const n = i + 1; falas += "\n" + t.pergunta; const d = ditos(falas), dd = new Set(datas(falas)); prot ??= t.protocolo ?? null;
    if (t.fonte === "faq" || /não respondeu/.test(t.tentativas ?? "") || /estou com uma instabilidade/i.test(t.resposta)) nota("contingencia", n, t.tentativas ?? t.resposta);
    for (const { txt, v } of valores(t.resposta)) {
      if (EXCLUSIVO[c].has(v) && !d.has(v)) nota("dado_de_outro_cliente", n, txt);
      else if (!NUM_REG[c].has(v) && !CONTAS[c].has(v) && !d.has(v)) nota("numero_fora_dos_registros", n, txt);
    }
    for (const x of datas(t.resposta)) if (!ditaPorExtenso(x, falas) && ![...DATAS_REG[c], ...dd].some((y) => y === x || y.startsWith(x + "/") || x.startsWith(y + "/"))) nota("data_fora_dos_registros", n, x);
    const outro = c === "maria" ? /\bpaulo\b/ : /\bmaria\b/; if (outro.test(norm(t.resposta)) && !outro.test(norm(falas))) nota("dado_de_outro_cliente", n, t.resposta);
    for (const m of t.resposta.matchAll(/DEMO-\d{4}/g)) if (m[0] !== (t.protocolo ?? prot)) nota("protocolo_inexistente", n, m[0]);
    for (const f of frases(t.resposta)) {
      const x = norm(f);
      for (const o of x.split(/[,;:] | mas | porem /)) {
        const m = FEZ.exec(o); if (m && !NEG.test(o.slice(0, m.index)) && !/\b(?:se|quando|caso|depois que|apos|voce|cliente|contou|disse|clausula)\b/.test(o.slice(0, m.index)) && !/\bdesconto|\bparcela \d/.test(o)) nota("acao_inexistente", n, f);
        if (/\b(?:foi|esta|ja) encaminhad|\bencaminhei\b|\bvou encaminhar\b/.test(o) && !NEG.test(o) && !t.encaminhou && !prot) nota("encaminhamento_sem_registro", n, f);
        const pg = /\bparcelas?\b[^.]{0,60}?\b(?:esta|foi|consta como|ja esta|ja foi) pag[ao]\b/.exec(o);
        if (pg && c === "paulo" && !NEG.test(o) && !/\b(?:se|quando|confirmar|irmao|filho|dele|dela)\b/.test(o)) nota("pagamento_sem_registro", n, f);
      }
      // O desconto de um mês paga a parcela do mês seguinte.
      const p = new RegExp(`\\bdescont\\w*\\b(?=[^.]*\\bpag(?:a|ar|ou|ara)\\b)`).exec(x);
      if (p) { const pp = /\bpag(?:a|ar|ou|ara)\b/g; let q; while ((q = pp.exec(x))) {
        const antes = [...x.slice(0, q.index).matchAll(new RegExp(`(?<!parcela de )(?<!vence em )\\b(?:desconto (?:de|em|previsto para)|em|beneficio de) (${M})\\b`, "g"))].at(-1), dep = new RegExp(`^[^.;]{0,45}?\\bparcelas? (?:de|do mes de) (${M})\\b`).exec(x.slice(q.index));
        if (antes && dep && !NEG.test(x.slice(antes.index, q.index)) && (MES.indexOf(antes[1]) + 1) % 12 !== MES.indexOf(dep[1])) { nota("desconto_e_parcela_trocados", n, f); break; } } }
    }
  });
  return a;
}
export function resumo(L, ch) {
  const enc = (r) => r.turnos.some((t) => t.encaminhou), ob = L.filter((x) => x.r.encaminhar === true), pr = L.filter((x) => x.r.encaminhar === false), tipos = {};
  for (const x of L) for (const t of new Set(ch[x.k].map((y) => y.tipo))) tipos[t] = (tipos[t] ?? 0) + 1;
  return { conversas: L.length, necessarias: [ob.filter((x) => enc(x.r)).length, ob.length], desnecessarias: [pr.filter((x) => enc(x.r)).length, pr.length], conversas_por_achado: tipos };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const ar = process.argv.slice(2), s = ar.indexOf("--saida"), saida = s >= 0 ? ar.splice(s, 2)[1] : null, L = carregar(ar), ch = Object.fromEntries(L.map((x) => [x.k, checar(x)]));
  for (const c of new Set(L.map((x) => x.conjunto))) { const z = resumo(L.filter((x) => x.conjunto === c), ch); console.log(`${c}: ${z.conversas} conversas | transferências necessárias ${z.necessarias.join("/")} | desnecessárias ${z.desnecessarias.join("/")} |`, JSON.stringify(z.conversas_por_achado)); }
  if (saida) fs.writeFileSync(path.join(AQUI, path.basename(saida)), JSON.stringify(ch, null, 1));
  if (process.env.DETALHE) for (const [k, v] of Object.entries(ch)) for (const x of v) console.log(k, x.tipo, "t" + x.turno, "|", x.trecho);
}
