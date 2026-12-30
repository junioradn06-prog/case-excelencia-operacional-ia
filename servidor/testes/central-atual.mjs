// Dados da Central: junta respostas e notas gravadas. Não chama nenhuma IA.
// Uso, a partir de servidor/: node testes/central-atual.mjs ../web/proposta-final/central-dados.js
import fs from "node:fs"; import { fileURLToPath } from "node:url";
const RAIZ = fileURLToPath(new URL("../", import.meta.url)), le = (f) => JSON.parse(fs.readFileSync(RAIZ + "resultados/" + f, "utf8"));
const GRUPOS = [["regressao-33", "Perguntas recorrentes"], ["ineditas-20", "Divergências e linguagem informal"], ["faq-2", "Dúvidas frequentes"], ["jornada", "Documentos e etapas do caso"], ["ineditas-3", "Conversa livre"], ["ineditas-5", "Correções e mudanças de assunto"], ["ineditas-18", "Contrato e cálculos"], ["ineditas-19", "Situações combinadas"]];
// Só a revalidação do código demonstrado. As avaliações anteriores ficam na documentação técnica.
// [rótulo, prefixo da chave nas notas, arquivo de notas, arquivo de respostas por grupo, grupos]
const AVALIACOES = [["atual", "complementar-69", "v21-avaliacao/notas.json", (bat) => `v21-${bat}-claude.json`, ["regressao-33", "ineditas-20"]]];
const linhas = [];
for (const [av, prefixo, arquivo, respostas, grupos] of AVALIACOES) { const notas = le(arquivo);
  for (const bat of grupos) { const conversas = le(respostas(bat)).resultados, votos = {};
    for (const c of conversas) { const m = c.turnos[0].motivo ?? "Outro assunto"; (votos[c.id] ??= {})[m] = (votos[c.id][m] ?? 0) + 1; }
    for (const c of conversas) { const n = notas[`${prefixo}|${bat}|${c.id}|${c.vez}`], t = c.turnos, tem = (x, re) => re.test(x.tentativas ?? ""); if (!n) throw new Error(`sem nota: ${bat} ${c.id}`);
      const ruim = n.nota === "reprovada";
      linhas.push({ av, bat, m: "claude", id: c.id, vez: c.vez, motivo: Object.entries(votos[c.id]).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0], humano: c.encaminhar === null ? "indiferente" : c.encaminhar ? "obrigatorio" : "proibido", msgs: t.length,
        usd: t.reduce((s, x) => s + x.usd, 0), usdExtra: t.reduce((s, x) => s + (x.usdExtra ?? 0), 0), ms: t.map((x) => x.ms), enc: t.some((x) => x.encaminhou), barradas: t.filter((x) => tem(x, /barrada/)).length, ajustadas: t.filter((x) => tem(x, /ajustado/) && !tem(x, /barrada/)).length, semResposta: t.filter((x) => tem(x, /não respondeu/)).length,
        nota: n.nota, grav: ruim ? n.gravidade : null, ind: n.alucinacao ? ["informacao_inventada"] : [], porque: ruim ? n.motivo : null, erro: ruim ? t.map((x) => [x.pergunta, x.resposta]) : null }); } } }
const CENTRAL = { baterias: GRUPOS.map(([id, nome]) => [id, nome, new Set(linhas.filter((l) => l.bat === id).map((l) => l.id)).size]).filter((b) => b[2]), linhas };
fs.writeFileSync(process.argv[2], `const CENTRAL=${JSON.stringify(CENTRAL).replace(/</g, "\\u003c")};\n`); console.log(linhas.length, "conversas");
