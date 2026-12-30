import test from "node:test"; import assert from "node:assert/strict";
import { garantirDatas } from "../src/conferencia.ts"; import { montarRegistros } from "../src/contexto.ts"; import { montarCaso } from "../src/caso.ts";
const g = montarRegistros(montarCaso("maria"), []), M = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const mais = (k: number) => { const x = 2027 * 12 + 1 + k; return { data: `08/${String(x % 12 + 1).padStart(2, "0")}/${Math.floor(x / 12)}`, nome: `${M[x % 12]} de ${Math.floor(x / 12)}` }; };
const diz = (r: string, f = "quero antecipar") => garantirDatas({ resposta: r, registros: [] } as never, g, f).resposta;
test("de 1 a 25 parcelas: data certa fica, data errada é trocada pela do cálculo", () => {
  for (let n = 1; n <= 25; n++) {
    const certo = mais(25 - n), inicio = mais(26 - n), errado = mais(n === 1 ? 10 : 24 - n >= 0 ? 24 - n : 3), t = (d: string, i: string) => `Antecipando as ${n} últimas parcelas, de ${i} a março de 2029, você paga menos juros. O contrato terminaria em ${d}.`;
    if (n > 1) assert.equal(diz(t(certo.data, inicio.nome)), t(certo.data, inicio.nome));
    if (n > 1 && n < 25) assert.equal(diz(t(errado.data, mais(25 - n).nome)), t(certo.data, inicio.nome), String(n));
  }
});
test("última parcela, prazo original e outras datas", () => {
  assert.match(diz("Antecipar as 7 últimas parcelas custa R$ 887,41 e faz o contrato terminar mais cedo, com a última parcela em 08/08/2027."), /08\/08\/2028/);
  for (const x of ["Antecipando as 5 últimas, continuam 21 parcelas, com a última em 08/10/2028.", "Antecipando as 5 últimas, o fim passa de 08/03/2029 para 08/10/2028.", "Antecipando 5 parcelas ou 7 parcelas, o fim muda: 08/10/2028 e 08/08/2028.", "Faltam 26 parcelas, de fevereiro de 2027 a março de 2029.", "A última parcela vence em 08/03/2029.", "Antecipando só a última parcela, o contrato terminaria em 08/02/2029.", "Essa simulação é de hoje, 12/01/2027. O próximo vencimento é 08/02/2027."]) assert.equal(diz(x), x);
  assert.equal(diz("A última parcela vence em 08/03/2029.", "quando acaba?"), "A última parcela vence em 08/03/2029.");
});
test("intervalo em datas numéricas", () => {
  assert.match(diz("Para antecipar as 14 últimas parcelas hoje, são as parcelas de 08/01/2028 a 08/03/2029."), /08\/02\/2028 a 08\/03\/2029/);
  for (const x of ["As 6 últimas parcelas, de 08/10/2028 a 08/03/2029, somam R$ 1.103,16.", "Antecipando 5, faltariam as de 08/02/2027 a 08/10/2028."]) assert.equal(diz(x), x);
});
