// Exclusão de empreendimento pelo godmode: apaga apartamentos, compradores e
// eleições juntos, só se nenhuma eleição tem voto.
import { count, eq, inArray } from "drizzle-orm";
import { z } from "zod";

import { db, type Transacao } from "@/db";
import {
  apartamento,
  candidato,
  comprador,
  eleicao,
  empreendimento,
  logAuditoria,
  situacaoApartamento,
  voto,
} from "@/db/schema";

import { registrarAuditoria } from "./auditoria";
import { EntradaInvalida, idBanco, validar } from "./erros";
import { exigirPapel, motivo } from "./regras-voto";

const entradaExcluirEmpreendimento = z.object({
  empreendimentoId: idBanco,
  usuarioId: idBanco,
  motivo,
  // O nome digitado de novo confirma a exclusão.
  confirmacao: z.string().trim().max(200),
});

/**
 * Trava e apaga as eleições do empreendimento. Recusa se alguma tem voto.
 * Devolve os ids apagados.
 */
async function apagarEleicoes(
  tx: Transacao,
  empreendimentoId: number,
): Promise<number[]> {
  const eleIds = (
    await tx
      .select({ id: eleicao.id })
      .from(eleicao)
      .where(eq(eleicao.empreendimentoId, empreendimentoId))
      .for("update")
  ).map((el) => el.id);
  if (eleIds.length > 0) {
    const [votos] = await tx
      .select({ n: count() })
      .from(voto)
      .where(inArray(voto.eleicaoId, eleIds));
    if (votos.n > 0) {
      throw new EntradaInvalida(
        "O empreendimento tem eleição com votos e não pode ser excluído.",
      );
    }
    await tx
      .update(logAuditoria)
      .set({ eleicaoId: null })
      .where(inArray(logAuditoria.eleicaoId, eleIds));
    await tx
      .delete(situacaoApartamento)
      .where(inArray(situacaoApartamento.eleicaoId, eleIds));
    await tx.delete(candidato).where(inArray(candidato.eleicaoId, eleIds));
    await tx.delete(eleicao).where(inArray(eleicao.id, eleIds));
  }
  return eleIds;
}

/** Apaga apartamentos e compradores. Devolve quantos de cada saíram. */
async function apagarApartamentos(
  tx: Transacao,
  empreendimentoId: number,
): Promise<{ apartamentos: number; compradores: number }> {
  const aptIds = (
    await tx
      .select({ id: apartamento.id })
      .from(apartamento)
      .where(eq(apartamento.empreendimentoId, empreendimentoId))
  ).map((a) => a.id);
  let compradores = 0;
  if (aptIds.length > 0) {
    // Candidato de eleição de outro empreendimento perde só o apartamento.
    await tx
      .update(candidato)
      .set({ apartamentoId: null })
      .where(inArray(candidato.apartamentoId, aptIds));
    compradores = (
      await tx
        .delete(comprador)
        .where(inArray(comprador.apartamentoId, aptIds))
        .returning({ id: comprador.id })
    ).length;
    await tx
      .delete(apartamento)
      .where(eq(apartamento.empreendimentoId, empreendimentoId));
  }
  return { apartamentos: aptIds.length, compradores };
}

/**
 * Exclui um empreendimento com apartamentos, compradores e eleições (god,
 * motivo obrigatório). Recusa se alguma eleição tem voto, válido ou anulado:
 * voto nunca é apagado (R7). O log de auditoria das eleições fica, desligado
 * delas.
 */
export async function excluirEmpreendimento(
  entrada: z.input<typeof entradaExcluirEmpreendimento>,
): Promise<void> {
  const e = validar(entradaExcluirEmpreendimento, entrada);
  await db.transaction(async (tx) => {
    await exigirPapel(tx, e.usuarioId, ["god"]);
    // Trava o empreendimento (ninguém cria eleição nem apartamento nele) e as
    // eleições (voto em andamento termina antes, e nenhum novo começa).
    const [emp] = await tx
      .select({ nome: empreendimento.nome })
      .from(empreendimento)
      .where(eq(empreendimento.id, e.empreendimentoId))
      .for("update");
    if (!emp) throw new EntradaInvalida("Empreendimento não encontrado.");
    if (e.confirmacao !== emp.nome.trim()) {
      throw new EntradaInvalida(
        "Digite o nome do empreendimento exatamente como aparece para confirmar.",
      );
    }
    const eleIds = await apagarEleicoes(tx, e.empreendimentoId);
    const apagados = await apagarApartamentos(tx, e.empreendimentoId);
    await tx
      .delete(empreendimento)
      .where(eq(empreendimento.id, e.empreendimentoId));

    await registrarAuditoria(
      {
        usuarioId: e.usuarioId,
        acao: "empreendimento.excluir",
        alvo: `empreendimento:${e.empreendimentoId}`,
        motivo: e.motivo,
        dados: {
          nome: emp.nome,
          apartamentos: apagados.apartamentos,
          compradores: apagados.compradores,
          eleicoes: eleIds.length,
        },
      },
      tx,
    );
  });
}
