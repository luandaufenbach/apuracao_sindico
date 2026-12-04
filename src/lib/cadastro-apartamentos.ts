// Apartamentos e compradores pelo painel: criar, editar e remover unidade.
// Toda ação grava log de auditoria.
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";

import { db, type Transacao } from "@/db";
import {
  apartamento,
  candidato,
  comprador,
  empreendimento,
  situacaoApartamento,
  voto,
} from "@/db/schema";

import { registrarAuditoria } from "./auditoria";
import { validarDocumento } from "./documento";
import { EntradaInvalida, idBanco, validar, violacaoUnica } from "./erros";
import { removerCompradores } from "./gravar-importacao";

// --- Apartamentos e compradores ---------------------------------------------

const texto = (max: number, mensagem: string) =>
  z.string().trim().min(1, mensagem).max(max);

const entradaApartamento = z.object({
  bloco: texto(50, "Informe o bloco ou a quadra."),
  numero: z
    .string()
    .trim()
    .regex(/^\d{1,6}$/, "O número da unidade só tem dígitos."),
  rotulo: texto(50, "Informe o rótulo (ex.: Ap 101)."),
  compradores: z
    .array(
      z.object({
        id: idBanco.optional(),
        nome: texto(200, "Informe o nome do comprador."),
        // Vazio: sem documento (o apartamento pode ficar só pela mesa).
        documento: z.string().trim().max(32),
      }),
    )
    .max(10),
});

export type EntradaApartamento = z.input<typeof entradaApartamento>;

function documentoDoCadastro(digitado: string, nome: string): string | null {
  if (!digitado) return null;
  const doc = validarDocumento(digitado);
  if (!doc) {
    throw new EntradaInvalida(
      `Documento de ${nome} inválido. Corrija ou deixe em branco (só pela mesa).`,
    );
  }
  return doc.documento;
}

type CompradorDigitado = {
  id: number | undefined;
  nome: string;
  documento: string | null;
};

/** Cria o apartamento (sem `apartamentoId`) ou edita o dado. Devolve o id. */
async function gravarApartamento(
  tx: Transacao,
  empreendimentoId: number,
  apartamentoId: number | undefined,
  a: { bloco: string; numero: string; rotulo: string },
): Promise<number> {
  const [emp] = await tx
    .select({ id: empreendimento.id })
    .from(empreendimento)
    .where(eq(empreendimento.id, empreendimentoId));
  if (!emp) throw new EntradaInvalida("Empreendimento não encontrado.");

  if (apartamentoId === undefined) {
    const [{ id }] = await tx
      .insert(apartamento)
      .values({
        empreendimentoId,
        bloco: a.bloco,
        numero: a.numero,
        rotulo: a.rotulo,
      })
      .returning({ id: apartamento.id });
    return id;
  }
  const feito = await tx
    .update(apartamento)
    .set({ bloco: a.bloco, numero: a.numero, rotulo: a.rotulo })
    .where(
      and(
        eq(apartamento.id, apartamentoId),
        eq(apartamento.empreendimentoId, empreendimentoId),
      ),
    )
    .returning({ id: apartamento.id });
  if (feito.length === 0) {
    throw new EntradaInvalida("Unidade não encontrada.");
  }
  return apartamentoId;
}

/**
 * Grava os compradores da lista no apartamento; quem sai da lista é apagado,
 * menos quem já votou. Devolve quantos saíram.
 */
async function gravarCompradoresDaUnidade(
  tx: Transacao,
  id: number,
  compradores: CompradorDigitado[],
): Promise<number> {
  const atuais = await tx
    .select({ id: comprador.id })
    .from(comprador)
    .where(eq(comprador.apartamentoId, id));
  const idsAtuais = new Set(atuais.map((c) => c.id));
  for (const c of compradores) {
    if (c.id !== undefined && !idsAtuais.has(c.id)) {
      throw new EntradaInvalida("Comprador não é desta unidade.");
    }
  }
  const mantidos = new Set(compradores.map((c) => c.id));
  const sair = atuais.filter((c) => !mantidos.has(c.id)).map((c) => c.id);
  if (sair.length > 0) await removerCompradores(tx, sair);
  for (const c of compradores) {
    if (c.id === undefined) {
      await tx.insert(comprador).values({
        apartamentoId: id,
        nome: c.nome,
        documento: c.documento,
      });
    } else {
      await tx
        .update(comprador)
        .set({ nome: c.nome, documento: c.documento })
        .where(eq(comprador.id, c.id));
    }
  }
  return sair.length;
}

/**
 * Cria (sem `apartamentoId`) ou edita um apartamento com os compradores. Os
 * compradores que saem da lista são apagados, menos quem já votou.
 */
export async function salvarApartamento(
  entrada: {
    empreendimentoId: number;
    apartamentoId?: number;
    usuarioId: number;
  } & EntradaApartamento,
): Promise<{ id: number }> {
  const { empreendimentoId, apartamentoId, usuarioId } = entrada;
  const a = validar(entradaApartamento, entrada);
  const compradores = a.compradores.map((c) => ({
    id: c.id,
    nome: c.nome,
    documento: documentoDoCadastro(c.documento, c.nome),
  }));

  try {
    return await db.transaction(async (tx) => {
      const id = await gravarApartamento(
        tx,
        empreendimentoId,
        apartamentoId,
        a,
      );
      const removidos = await gravarCompradoresDaUnidade(tx, id, compradores);

      await registrarAuditoria(
        {
          usuarioId,
          acao: apartamentoId === undefined ? "apto.criar" : "apto.editar",
          alvo: `apartamento:${id}`,
          dados: {
            bloco: a.bloco,
            numero: a.numero,
            rotulo: a.rotulo,
            compradores: compradores.length,
            compradoresRemovidos: removidos,
          },
        },
        tx,
      );
      return { id };
    });
  } catch (erro) {
    if (violacaoUnica(erro)) {
      throw new EntradaInvalida(
        `Já existe a unidade ${a.numero} em ${a.bloco} neste empreendimento.`,
      );
    }
    throw erro;
  }
}

/** Remove um apartamento sem voto, candidato nem situação em eleição. */
export async function removerApartamento(entrada: {
  empreendimentoId: number;
  apartamentoId: number;
  usuarioId: number;
}): Promise<void> {
  const { empreendimentoId, apartamentoId, usuarioId } = entrada;
  await db.transaction(async (tx) => {
    const [apto] = await tx
      .select({
        id: apartamento.id,
        rotulo: apartamento.rotulo,
        bloco: apartamento.bloco,
      })
      .from(apartamento)
      .where(
        and(
          eq(apartamento.id, apartamentoId),
          eq(apartamento.empreendimentoId, empreendimentoId),
        ),
      )
      .for("update");
    if (!apto) throw new EntradaInvalida("Unidade não encontrada.");
    const [usos] = await tx
      .select({
        votos:
          sql<number>`(select count(*) from ${voto} where ${voto.apartamentoId} = ${apartamentoId})`.mapWith(
            Number,
          ),
        candidatos:
          sql<number>`(select count(*) from ${candidato} where ${candidato.apartamentoId} = ${apartamentoId})`.mapWith(
            Number,
          ),
        situacoes:
          sql<number>`(select count(*) from ${situacaoApartamento} where ${situacaoApartamento.apartamentoId} = ${apartamentoId})`.mapWith(
            Number,
          ),
      })
      .from(apartamento)
      .where(eq(apartamento.id, apartamentoId));
    if (usos.votos + usos.candidatos + usos.situacoes > 0) {
      throw new EntradaInvalida(
        "Esta unidade já tem voto, candidato ou tentativa numa eleição e não pode sair.",
      );
    }
    await tx
      .delete(comprador)
      .where(eq(comprador.apartamentoId, apartamentoId));
    await tx.delete(apartamento).where(eq(apartamento.id, apartamentoId));
    await registrarAuditoria(
      {
        usuarioId,
        acao: "apto.remover",
        alvo: `apartamento:${apartamentoId}`,
        dados: { bloco: apto.bloco, rotulo: apto.rotulo },
      },
      tx,
    );
  });
}
