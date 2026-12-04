// Vocabulário de um empreendimento lido do banco, para as telas do servidor e
// para as rotas que não mandam a lista de unidades (eleição, telão).
import { eq } from "drizzle-orm";

import { db, type Executor } from "@/db";
import { apartamento } from "@/db/schema";

import { deduzirVocabulario, type Vocabulario } from "./vocabulario";

export async function vocabularioDoEmpreendimento(
  empreendimentoId: number,
  executor: Executor = db,
): Promise<Vocabulario> {
  const unidades = await executor
    .select({ bloco: apartamento.bloco, rotulo: apartamento.rotulo })
    .from(apartamento)
    .where(eq(apartamento.empreendimentoId, empreendimentoId));
  return deduzirVocabulario(unidades);
}
