// Camada de consulta: o único lugar que lê os dados dos clientes.
// Em produção, só `fonte` muda: em vez do JSON, chama as APIs do banco e devolve os mesmos registros.
import registros from "../dados/clientes.json" with { type: "json" };
import type { IdCliente } from "./tipos.ts";

export type Parcela = { numero: number | null; vencimento: string; valor: number; situacao: string };
export type Desconto = { parcela: number; mes: string; data: string | null; situacao: string };
export type Registro = {
  id: string; nome: string;
  contrato: { id: string; produto: string; parcelas_total: number | null; valor_parcela: number; dia_vencimento: number; documento_no_aplicativo: boolean };
  parcelas: Parcela[]; descontos: Desconto[];
};
export interface FonteDeDados { hoje(): string; cliente(id: IdCliente): Registro }

export const fonte: FonteDeDados = {
  hoje: () => registros.data_da_demonstracao,
  cliente(id) {
    const r = registros.clientes.find((c) => c.id === id);
    if (!r) throw new Error("cliente_nao_encontrado");
    return r;
  },
};
