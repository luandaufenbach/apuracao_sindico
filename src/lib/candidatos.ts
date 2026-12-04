// Candidatos da eleição pelo painel: criar, editar e remover. Toda ação grava
// log de auditoria.
import { and, count, eq } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import { apartamento, candidato, eleicao, voto } from "@/db/schema";

import { registrarAuditoria } from "./auditoria";
import { EntradaInvalida, idBanco, validar } from "./erros";

// --- Candidatos --------------------------------------------------------------

/** Foto já redimensionada no navegador para 400 px: até ~150 KB em JPEG. */
const TAMANHO_MAXIMO_FOTO = 200_000;

export const entradaCandidato = z.object({
  nome: z.string().trim().min(1, "Informe o nome.").max(120),
  apartamentoId: idBanco.nullable(),
  foto: z
    .string()
    .max(TAMANHO_MAXIMO_FOTO, "A foto está grande demais.")
    .regex(
      /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/,
      "Foto em formato inválido.",
    )
    .nullable(),
  proposta: z
    .string()
    .trim()
    .max(300, "A proposta tem no máximo 300 caracteres."),
  ordem: z.int().min(0).max(999),
});

export type EntradaCandidato = z.input<typeof entradaCandidato>;

/** Cria (sem `candidatoId`) ou edita um candidato. Depois de encerrada, não muda. */
export async function salvarCandidato(
  entrada: {
    eleicaoId: number;
    candidatoId?: number;
    usuarioId: number;
  } & EntradaCandidato,
): Promise<{ id: number }> {
  const { eleicaoId, candidatoId, usuarioId } = entrada;
  const c = validar(entradaCandidato, entrada);
  return db.transaction(async (tx) => {
    const [el] = await tx
      .select({
        status: eleicao.status,
        empreendimentoId: eleicao.empreendimentoId,
      })
      .from(eleicao)
      .where(eq(eleicao.id, eleicaoId))
      .for("share");
    if (!el) throw new EntradaInvalida("Eleição não encontrada.");
    if (el.status !== "rascunho" && el.status !== "aberta") {
      throw new EntradaInvalida(
        "Depois de encerrada, os candidatos não mudam.",
      );
    }
    if (candidatoId === undefined && el.status !== "rascunho") {
      throw new EntradaInvalida(
        "Candidato novo só entra com a eleição em rascunho.",
      );
    }
    if (c.apartamentoId !== null) {
      const [apto] = await tx
        .select({ id: apartamento.id })
        .from(apartamento)
        .where(
          and(
            eq(apartamento.id, c.apartamentoId),
            eq(apartamento.empreendimentoId, el.empreendimentoId),
          ),
        );
      if (!apto) {
        throw new EntradaInvalida(
          "Unidade não encontrada neste empreendimento.",
        );
      }
    }
    const valores = { ...c, proposta: c.proposta || null };
    let id: number;
    if (candidatoId === undefined) {
      [{ id }] = await tx
        .insert(candidato)
        .values({ ...valores, eleicaoId })
        .returning({ id: candidato.id });
    } else {
      const feito = await tx
        .update(candidato)
        .set(valores)
        .where(
          and(
            eq(candidato.id, candidatoId),
            eq(candidato.eleicaoId, eleicaoId),
          ),
        )
        .returning({ id: candidato.id });
      if (feito.length === 0) {
        throw new EntradaInvalida("Candidato não encontrado nesta eleição.");
      }
      id = candidatoId;
    }
    await registrarAuditoria(
      {
        eleicaoId,
        usuarioId,
        acao:
          candidatoId === undefined ? "candidato.criar" : "candidato.editar",
        alvo: `candidato:${id}`,
        dados: {
          nome: c.nome,
          apartamentoId: c.apartamentoId,
          ordem: c.ordem,
          foto: c.foto !== null,
        },
      },
      tx,
    );
    return { id };
  });
}

/** Remove um candidato; só com a eleição em rascunho (ainda sem votos). */
export async function removerCandidato(entrada: {
  eleicaoId: number;
  candidatoId: number;
  usuarioId: number;
}): Promise<void> {
  const { eleicaoId, candidatoId, usuarioId } = entrada;
  await db.transaction(async (tx) => {
    const [el] = await tx
      .select({ status: eleicao.status })
      .from(eleicao)
      .where(eq(eleicao.id, eleicaoId))
      .for("update");
    if (!el) throw new EntradaInvalida("Eleição não encontrada.");
    if (el.status !== "rascunho") {
      throw new EntradaInvalida("Candidato só sai com a eleição em rascunho.");
    }
    const [{ votos }] = await tx
      .select({ votos: count() })
      .from(voto)
      .where(eq(voto.candidatoId, candidatoId));
    if (votos > 0) {
      throw new EntradaInvalida("Este candidato tem votos e não pode sair.");
    }
    const feito = await tx
      .delete(candidato)
      .where(
        and(eq(candidato.id, candidatoId), eq(candidato.eleicaoId, eleicaoId)),
      )
      .returning({ nome: candidato.nome });
    if (feito.length === 0) {
      throw new EntradaInvalida("Candidato não encontrado nesta eleição.");
    }
    await registrarAuditoria(
      {
        eleicaoId,
        usuarioId,
        acao: "candidato.remover",
        alvo: `candidato:${candidatoId}`,
        dados: { nome: feito[0].nome },
      },
      tx,
    );
  });
}
