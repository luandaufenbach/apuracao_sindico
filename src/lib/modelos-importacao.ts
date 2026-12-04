// Modelos de colunas da importação: o mapeamento manual e o da planilha
// "Controle de Vendas". Sem banco: a tela importa os mesmos tipos.
import { z } from "zod";

import { MAXIMO_COLUNAS, type Planilha } from "./ler-planilha";

// --- Modelos de colunas -----------------------------------------------------

const coluna = z
  .int()
  .min(0)
  .max(MAXIMO_COLUNAS - 1);

export const mapeamentoColunas = z.object({
  /** Linha do cabeçalho (1 = primeira); os dados começam na seguinte. 0 = sem cabeçalho. */
  linhaCabecalho: z.int().min(0).max(100),
  /** Abas lidas. As demais são ignoradas e aparecem na prévia. */
  abas: z.array(z.string().max(100)).min(1, "Escolha ao menos uma aba."),
  colunas: z.object({
    /** Sem coluna de bloco, o bloco é o nome da aba. */
    bloco: coluna.nullable(),
    unidade: coluna,
    status: coluna.nullable(),
    comprador1: coluna,
    documento1: coluna,
    comprador2: coluna.nullable(),
    documento2: coluna.nullable(),
  }),
});

export type MapeamentoColunas = z.infer<typeof mapeamentoColunas>;

export const opcaoImportacao = z.discriminatedUnion("modelo", [
  z.object({ modelo: z.literal("controle_vendas") }),
  z.object({ modelo: z.literal("manual"), mapeamento: mapeamentoColunas }),
]);

export type OpcaoImportacao = z.infer<typeof opcaoImportacao>;

/**
 * Planilha "Controle de Vendas": uma aba por bloco ou quadra (`Bloco 01`,
 * `Quadra 01`; o nome da aba vira o bloco), cabeçalho na linha 6 e
 * colunas pela posição (há dois cabeçalhos "CPF"): A unidade, B status,
 * E comprador, F CPF/CNPJ, H cônjuge, I CPF do cônjuge.
 */
export function mapeamentoControleVendas(
  planilha: Planilha,
): MapeamentoColunas {
  return {
    linhaCabecalho: 6,
    abas: planilha.abas
      .filter((a) => !a.oculta && /^(?:bloco|quadra)\s*\d+$/i.test(a.nome))
      .map((a) => a.nome),
    colunas: {
      bloco: null,
      unidade: 0,
      status: 1,
      comprador1: 4,
      documento1: 5,
      comprador2: 7,
      documento2: 8,
    },
  };
}
