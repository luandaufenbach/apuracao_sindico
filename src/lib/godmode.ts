// Godmode (docs/ESPECIFICACAO.md, "Godmode" e "Quem vê o quê"): só o papel
// god. Aqui ficam as consultas que ligam voto a quem votou e a candidato, a
// auditoria e a ação sobre a eleição inteira (reabrir). Anular,
// mover e voto pela mesa ficam em regras-voto.ts.
//
// Votos por documento, busca de voto e a descrição das ações do log moram em
// módulos próprios; este módulo continua exportando tudo.
import { and, desc, eq, inArray, like, lt } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import {
  apartamento,
  eleicao,
  logAuditoria,
  usuarioAdmin,
  voto,
} from "@/db/schema";

import { GRUPOS_ACAO } from "./acoes";
import { ACOES_GOD, registrarAuditoria } from "./auditoria";
import { descreverAcoes } from "./descrever-acoes";
import { EntradaInvalida, idBanco, validar } from "./erros";
import { ordemApartamento } from "./ordem-apartamento";
import { exigirPapel, motivo } from "./regras-voto";
import { rotuloApto } from "./rotulo-apartamento";

export {
  buscarVotos,
  entradaBuscaVoto,
  type HistoricoVoto,
  type VotoEncontrado,
} from "./buscar-votos";
export { apagarEleicao, type EleicaoApagada } from "./apagar-eleicao";
export { descreverAcoes } from "./descrever-acoes";
export {
  type ApartamentoDoDocumento,
  type VotosDoDocumento,
  votosPorDocumento,
} from "./votos-por-documento";

/** Rótulos dos apartamentos da lista que já têm voto válido na eleição. */
export async function apartamentosComVoto(
  eleicaoId: number,
  apartamentoIds: number[],
): Promise<string[]> {
  if (apartamentoIds.length === 0) return [];
  const linhas = await db
    .select({ bloco: apartamento.bloco, rotulo: apartamento.rotulo })
    .from(voto)
    .innerJoin(apartamento, eq(apartamento.id, voto.apartamentoId))
    .where(
      and(
        eq(voto.eleicaoId, eleicaoId),
        eq(voto.status, "valido"),
        inArray(voto.apartamentoId, apartamentoIds),
      ),
    )
    .orderBy(...ordemApartamento);
  return linhas.map(rotuloApto);
}

// --- Reabrir -----------------------------------------------------------------

const entradaAcaoEleicao = z.object({
  eleicaoId: idBanco,
  usuarioId: idBanco,
  motivo,
});

/** Volta uma votação encerrada para aberta (god, motivo obrigatório). */
export async function reabrirEleicao(
  entrada: z.input<typeof entradaAcaoEleicao>,
): Promise<void> {
  const e = validar(entradaAcaoEleicao, entrada);
  await db.transaction(async (tx) => {
    await exigirPapel(tx, e.usuarioId, ["god"]);
    const [el] = await tx
      .select({ status: eleicao.status, encerradaEm: eleicao.encerradaEm })
      .from(eleicao)
      .where(eq(eleicao.id, e.eleicaoId))
      .for("update");
    if (!el) throw new EntradaInvalida("Eleição não encontrada.");
    if (el.status !== "encerrada") {
      throw new EntradaInvalida(
        `Só votação encerrada reabre; esta eleição está ${el.status}.`,
      );
    }
    // O horário do encerramento sai da eleição e fica no log; o próximo
    // encerramento grava o novo.
    await tx
      .update(eleicao)
      .set({ status: "aberta", encerradaEm: null })
      .where(eq(eleicao.id, e.eleicaoId));
    await registrarAuditoria(
      {
        eleicaoId: e.eleicaoId,
        usuarioId: e.usuarioId,
        acao: "eleicao.reabrir",
        alvo: `eleicao:${e.eleicaoId}`,
        motivo: e.motivo,
        dados: {
          de: "encerrada",
          para: "aberta",
          encerradaEm: el.encerradaEm?.toISOString() ?? null,
        },
      },
      tx,
    );
  });
}

// --- Auditoria -----------------------------------------------------------------

export const filtrosAuditoria = z.object({
  eleicaoId: idBanco.optional(),
  grupo: z.enum(GRUPOS_ACAO).optional(),
  /** Só as ações de godmode, que exigem motivo. */
  godmode: z.boolean().optional(),
  usuarioId: idBanco.optional(),
  /** Página seguinte: linhas com id menor que este. */
  antes: z.int().positive().optional(),
  limite: z.int().min(1).max(200).default(50),
});

export type ItemAuditoria = {
  id: number;
  eleicaoId: number | null;
  eleicao: string | null;
  acao: string;
  alvo: string | null;
  motivo: string | null;
  dados: Record<string, unknown> | null;
  criadoEm: Date;
  /** Null: ação do eleitor. */
  usuario: string | null;
  detalhe: string | null;
};

/** Log de auditoria, do mais novo para o mais antigo, em páginas. */
export async function listarAuditoria(
  entrada: z.input<typeof filtrosAuditoria>,
): Promise<{ itens: ItemAuditoria[]; proximo: number | null }> {
  const f = validar(filtrosAuditoria, entrada);
  const linhas = await db
    .select({
      id: logAuditoria.id,
      eleicaoId: logAuditoria.eleicaoId,
      eleicao: eleicao.titulo,
      acao: logAuditoria.acao,
      alvo: logAuditoria.alvo,
      motivo: logAuditoria.motivo,
      dados: logAuditoria.dados,
      criadoEm: logAuditoria.criadoEm,
      usuario: usuarioAdmin.nome,
    })
    .from(logAuditoria)
    .leftJoin(usuarioAdmin, eq(usuarioAdmin.id, logAuditoria.usuarioId))
    .leftJoin(eleicao, eq(eleicao.id, logAuditoria.eleicaoId))
    .where(
      and(
        f.eleicaoId ? eq(logAuditoria.eleicaoId, f.eleicaoId) : undefined,
        f.grupo ? like(logAuditoria.acao, `${f.grupo}.%`) : undefined,
        f.godmode ? inArray(logAuditoria.acao, [...ACOES_GOD]) : undefined,
        f.usuarioId ? eq(logAuditoria.usuarioId, f.usuarioId) : undefined,
        f.antes ? lt(logAuditoria.id, f.antes) : undefined,
      ),
    )
    .orderBy(desc(logAuditoria.id))
    .limit(f.limite + 1);
  const itens = linhas.slice(0, f.limite);
  const detalhes = await descreverAcoes(itens);
  return {
    itens: itens.map((l) => ({ ...l, detalhe: detalhes.get(l.id) ?? null })),
    proximo: linhas.length > f.limite ? itens[itens.length - 1].id : null,
  };
}
