// Apagar a eleição inteira pelo godmode (docs/ESPECIFICACAO.md, "Godmode" e
// R7): só o god, com motivo. Diferente de anular, apaga de vez os votos
// (válidos e anulados), as tentativas, os candidatos e a própria eleição. O
// log de auditoria da eleição fica, desligado dela, e a exclusão entra no log.
import { count, eq, sql } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import {
  candidato,
  eleicao,
  empreendimento,
  logAuditoria,
  situacaoApartamento,
  voto,
} from "@/db/schema";

import { registrarAuditoria } from "./auditoria";
import { EntradaInvalida, idBanco, validar } from "./erros";
import { exigirPapel, motivo } from "./regras-voto";

const entradaApagar = z.object({
  eleicaoId: idBanco,
  usuarioId: idBanco,
  motivo,
});

export type EleicaoApagada = {
  titulo: string;
  votos: number;
  anulados: number;
  candidatos: number;
};

/**
 * Apaga a eleição com tudo o que depende dela, mesmo com votos. A trava de
 * escrita espera os votos que estão sendo gravados (eles travam a eleição em
 * modo compartilhado); quem tentar votar depois recebe "eleição não
 * encontrada".
 */
export async function apagarEleicao(
  entrada: z.input<typeof entradaApagar>,
): Promise<EleicaoApagada> {
  const e = validar(entradaApagar, entrada);
  return db.transaction(async (tx) => {
    await exigirPapel(tx, e.usuarioId, ["god"]);
    const [el] = await tx
      .select({
        titulo: eleicao.titulo,
        status: eleicao.status,
        teste: eleicao.teste,
        empreendimentoId: eleicao.empreendimentoId,
      })
      .from(eleicao)
      .where(eq(eleicao.id, e.eleicaoId))
      .for("update");
    if (!el) throw new EntradaInvalida("Eleição não encontrada.");

    const [totais] = await tx
      .select({
        votos: count(),
        anulados:
          sql<number>`count(*) filter (where ${voto.status} = 'anulado')`.mapWith(
            Number,
          ),
      })
      .from(voto)
      .where(eq(voto.eleicaoId, e.eleicaoId));
    const [{ candidatos }] = await tx
      .select({ candidatos: count() })
      .from(candidato)
      .where(eq(candidato.eleicaoId, e.eleicaoId));
    const [emp] = await tx
      .select({ nome: empreendimento.nome })
      .from(empreendimento)
      .where(eq(empreendimento.id, el.empreendimentoId));

    await tx
      .update(logAuditoria)
      .set({ eleicaoId: null })
      .where(eq(logAuditoria.eleicaoId, e.eleicaoId));
    await tx.delete(voto).where(eq(voto.eleicaoId, e.eleicaoId));
    await tx
      .delete(situacaoApartamento)
      .where(eq(situacaoApartamento.eleicaoId, e.eleicaoId));
    await tx.delete(candidato).where(eq(candidato.eleicaoId, e.eleicaoId));
    await tx.delete(eleicao).where(eq(eleicao.id, e.eleicaoId));

    const apagada = {
      titulo: el.titulo,
      votos: totais.votos - totais.anulados,
      anulados: totais.anulados,
      candidatos,
    };
    await registrarAuditoria(
      {
        usuarioId: e.usuarioId,
        acao: "eleicao.apagar",
        alvo: `eleicao:${e.eleicaoId}`,
        motivo: e.motivo,
        dados: {
          ...apagada,
          status: el.status,
          teste: el.teste,
          empreendimento: emp?.nome ?? null,
        },
      },
      tx,
    );
    return apagada;
  });
}
