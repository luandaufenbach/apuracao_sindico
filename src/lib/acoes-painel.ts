// Ações do painel sobre a votação: desbloquear apartamento (operador ou god),
// anular e mover voto (só god, com motivo).
import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import { situacaoApartamento, voto } from "@/db/schema";

import { registrarAuditoria } from "./auditoria";
import {
  buscarEleicao,
  exigirApartamentos,
  exigirPapel,
  motivo,
} from "./conferencias-voto";
import { EntradaInvalida, idBanco, validar, violacaoUnica } from "./erros";

const id = idBanco;

const entradaDesbloquear = z.object({
  eleicaoId: id,
  apartamentoId: id,
  usuarioId: id,
});

/** Zera as tentativas e libera o apartamento (operador ou god). */
export async function desbloquearApartamento(
  entrada: z.input<typeof entradaDesbloquear>,
): Promise<void> {
  const e = validar(entradaDesbloquear, entrada);
  await exigirPapel(db, e.usuarioId, ["operador", "god"]);
  const el = await buscarEleicao(db, e.eleicaoId);
  await exigirApartamentos(db, el, [e.apartamentoId]);

  await db.transaction(async (tx) => {
    await tx
      .update(situacaoApartamento)
      .set({ tentativasFalhas: 0, bloqueado: false })
      .where(
        and(
          eq(situacaoApartamento.eleicaoId, el.id),
          eq(situacaoApartamento.apartamentoId, e.apartamentoId),
        ),
      );
    await registrarAuditoria(
      {
        eleicaoId: el.id,
        usuarioId: e.usuarioId,
        acao: "apto.desbloquear",
        alvo: `apartamento:${e.apartamentoId}`,
      },
      tx,
    );
  });
}

const entradaAnular = z.object({ votoId: id, usuarioId: id, motivo });

/**
 * Anula um voto válido (god, motivo obrigatório). O voto nunca é apagado
 * (R7): vira `anulado` e o apartamento fica livre para votar de novo. Com o
 * resultado publicado, não anula: o total que o telão mostra é o final.
 */
export async function anularVoto(
  entrada: z.input<typeof entradaAnular>,
): Promise<
  { ok: true } | { ok: false; erro: "ja_anulado" | "resultado_publicado" }
> {
  const e = validar(entradaAnular, entrada);
  await exigirPapel(db, e.usuarioId, ["god"]);

  return db.transaction(async (tx) => {
    const [ref] = await tx
      .select({ eleicaoId: voto.eleicaoId })
      .from(voto)
      .where(eq(voto.id, e.votoId));
    if (!ref) throw new EntradaInvalida("Voto não encontrado.");
    // A eleição trava antes do voto, na ordem de quem publica e de quem zera:
    // sem impasse, e ninguém publica no meio da anulação.
    const el = await buscarEleicao(tx, ref.eleicaoId, true);
    const [v] = await tx
      .select({
        eleicaoId: voto.eleicaoId,
        apartamentoId: voto.apartamentoId,
        status: voto.status,
      })
      .from(voto)
      .where(eq(voto.id, e.votoId))
      .for("update");
    if (!v) throw new EntradaInvalida("Voto não encontrado.");
    if (v.status !== "valido")
      return { ok: false, erro: "ja_anulado" } as const;
    if (el.status === "publicada") {
      return { ok: false, erro: "resultado_publicado" } as const;
    }

    await tx
      .update(voto)
      .set({ status: "anulado" })
      .where(eq(voto.id, e.votoId));
    await registrarAuditoria(
      {
        eleicaoId: v.eleicaoId,
        usuarioId: e.usuarioId,
        acao: "voto.anular",
        alvo: `voto:${e.votoId}`,
        motivo: e.motivo,
        dados: { apartamentoId: v.apartamentoId },
      },
      tx,
    );
    return { ok: true } as const;
  });
}

const entradaMover = z.object({
  votoId: id,
  apartamentoDestinoId: id,
  usuarioId: id,
  motivo,
});

/**
 * Move um voto válido para outro apartamento do empreendimento (god, motivo
 * obrigatório). Falha se o destino já tem voto válido (R1).
 */
export async function moverVoto(
  entrada: z.input<typeof entradaMover>,
): Promise<
  { ok: true } | { ok: false; erro: "ja_anulado" | "destino_ja_votou" }
> {
  const e = validar(entradaMover, entrada);
  await exigirPapel(db, e.usuarioId, ["god"]);

  try {
    return await db.transaction(async (tx) => {
      const [v] = await tx
        .select({
          eleicaoId: voto.eleicaoId,
          apartamentoId: voto.apartamentoId,
          compradorId: voto.compradorId,
          status: voto.status,
        })
        .from(voto)
        .where(eq(voto.id, e.votoId))
        .for("update");
      if (!v) throw new EntradaInvalida("Voto não encontrado.");
      if (v.status !== "valido")
        return { ok: false, erro: "ja_anulado" } as const;
      if (v.apartamentoId === e.apartamentoDestinoId) {
        throw new EntradaInvalida("O voto já é dessa unidade.");
      }
      const el = await buscarEleicao(tx, v.eleicaoId);
      await exigirApartamentos(tx, el, [e.apartamentoDestinoId]);

      await tx
        .update(voto)
        // O comprador é do apartamento de origem e sai do voto, que mantém nome
        // e documento de quem votou; o log guarda o vínculo antigo.
        .set({ apartamentoId: e.apartamentoDestinoId, compradorId: null })
        .where(eq(voto.id, e.votoId));
      await registrarAuditoria(
        {
          eleicaoId: v.eleicaoId,
          usuarioId: e.usuarioId,
          acao: "voto.mover",
          alvo: `voto:${e.votoId}`,
          motivo: e.motivo,
          dados: {
            de: v.apartamentoId,
            para: e.apartamentoDestinoId,
            compradorId: v.compradorId,
          },
        },
        tx,
      );
      return { ok: true } as const;
    });
  } catch (erro) {
    if (violacaoUnica(erro) === "um_voto_por_apto") {
      return { ok: false, erro: "destino_ja_votou" };
    }
    throw erro;
  }
}
