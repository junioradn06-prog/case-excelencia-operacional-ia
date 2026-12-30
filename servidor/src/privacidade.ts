// Filtro de dado pessoal. Roda antes da IA e antes de qualquer gravação.
export const REMOVIDO = "[dado removido]";

function cpfValido(d: string): boolean {
  const digito = (n: number) => {
    let soma = 0;
    for (let i = 0; i < n; i++) soma += Number(d[i]) * (n + 1 - i);
    return ((soma * 10) % 11) % 10;
  };
  return d.length === 11 && digito(9) === Number(d[9]) && digito(10) === Number(d[10]);
}

function luhn(d: string): boolean {
  let soma = 0;
  [...d].reverse().forEach((c, i) => {
    let n = Number(c) * (i % 2 ? 2 : 1);
    if (n > 9) n -= 9;
    soma += n;
  });
  return soma % 10 === 0;
}

export type Filtrado = {
  texto: string;
  /** CPF, cartão ou senha: a mensagem inteira é descartada e não vai para a IA. */
  grave: boolean;
  senha: boolean;
};

export function filtrar(original: string): Filtrado {
  let grave = false, senha = false;
  const marcar = () => { grave = true; return REMOVIDO; };
  let texto = original.normalize("NFKC");

  // "senha é X", "senha: X", "senha 4321". Não pega "não sei minha senha".
  texto = texto.replace(/(senha)(\s+(?:é|eh)\s+|\s*[:=]\s*|\s+(?:do cart[aã]o |do app )?(?=\d))(\S+)/gi, (_t, p: string, meio: string) => {
    grave = senha = true;
    return `${p}${meio}${REMOVIDO}`;
  });
  texto = texto.replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, REMOVIDO);
  // Cartão: 13 a 19 dígitos, com ou sem espaço, ponto ou traço.
  texto = texto.replace(/(?<!\d)\d(?:[ .-]?\d){12,18}(?!\d)/g, (t) => (luhn(t.replace(/\D/g, "")) ? marcar() : t));
  texto = texto.replace(/(?<!\d)\d{3}\.?\s?\d{3}\.?\s?\d{3}\s?-?\s?\d{2}(?!\d)/g, (t) =>
    /^\d{3}\.\d{3}\.\d{3}-\d{2}$/.test(t) || cpfValido(t.replace(/\D/g, "")) ? marcar() : t);
  // Telefone com DDD, com ou sem +55. Exige cara de telefone para não apagar valores.
  texto = texto.replace(/(?<!\d)(?:\+?55\s?)?\(?\d{2}\)?\s?9?\d{4}[-\s]?\d{4}(?!\d)/g, REMOVIDO);
  return { texto, grave, senha };
}
