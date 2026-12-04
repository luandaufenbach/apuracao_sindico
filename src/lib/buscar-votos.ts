// Busca de voto (godmode): os votos de um apartamento ou de um comprovante,
// com o candidato e o histórico de cada um no log.
import { and, desc, eq, inArray, or, sql } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import {
  apartamento,
  candidato,
  logAuditoria,
  usuarioAdmin,
  voto,
} from "@/db/schema";

import { descreverAcoes, idDoAlvo, numeros } from "./descrever-acoes";
import { mascararDocumento } from "./documento";
import { idBanco, validar } from "./erros";
import { rotuloApto } from "./rotulo-apartamento";

type Origem = (typeof voto.$inferSelect)["origem"];

// --- Buscar voto -------------------------------------------------------------

export const entradaBuscaVoto = z.union([
  z.object({ apartamentoId: idBanco }),
  z.object({
    // Como no comprovante do eleitor, sem diferença de caixa nem espaços.
    comprovante: z
      .string()
      .max(32)
      .transform((c) => c.toUpperCase().replace(/[^0-9A-Z]/g, ""))
      .pipe(z.string().length(6, "O comprovante tem 6 caracteres.")),
  }),
]);

export type HistoricoVoto = {
  id: number;
  acao: string;
  motivo: string | null;
  usuario: string | null;
  criadoEm: Date;
  detalhe: string | null;
};

export type VotoEncontrado = {
  id: number;
  apartamentoId: number;
  rotulo: string;
  candidato: string;
  nome: string;
  /** Mascarado: só os 3 primeiros caracteres. */
  documento: string;
  origem: Origem;
  comprovante: string;
  status: (typeof voto.$inferSelect)["status"];
  horario: Date;
  historico: HistoricoVoto[];
};

/**
 * Votos de um apartamento (inclusive anulados e os que foram movidos dali) ou
 * de um comprovante. É o único lugar do painel que mostra o candidato.
 */
export async function buscarVotos(
  eleicaoId: number,
  entrada: z.input<typeof entradaBuscaVoto>,
): Promise<VotoEncontrado[]> {
  const busca = validar(entradaBuscaVoto, entrada);

  let filtro;
  if ("apartamentoId" in busca) {
    const movidos = await db
      .select({ alvo: logAuditoria.alvo })
      .from(logAuditoria)
      .where(
        and(
          eq(logAuditoria.eleicaoId, eleicaoId),
          eq(logAuditoria.acao, "voto.mover"),
          sql`${logAuditoria.dados}->>'de' = ${String(busca.apartamentoId)}`,
        ),
      );
    const ids = movidos
      .map((m) => idDoAlvo(m.alvo, "voto"))
      .filter((n) => n !== null);
    filtro = or(
      eq(voto.apartamentoId, busca.apartamentoId),
      ids.length > 0 ? inArray(voto.id, ids) : undefined,
    );
  } else {
    filtro = eq(voto.comprovante, busca.comprovante);
  }

  const votos = await db
    .select({
      id: voto.id,
      apartamentoId: voto.apartamentoId,
      bloco: apartamento.bloco,
      rotulo: apartamento.rotulo,
      candidato: candidato.nome,
      nome: voto.nome,
      documento: voto.documento,
      origem: voto.origem,
      comprovante: voto.comprovante,
      status: voto.status,
      horario: voto.criadoEm,
    })
    .from(voto)
    .innerJoin(apartamento, eq(apartamento.id, voto.apartamentoId))
    .innerJoin(candidato, eq(candidato.id, voto.candidatoId))
    .where(and(eq(voto.eleicaoId, eleicaoId), filtro))
    .orderBy(desc(voto.criadoEm), desc(voto.id));
  if (votos.length === 0) return [];

  // Anular e mover apontam o voto no alvo; o voto pela mesa lista os votos
  // do lote em dados.votoIds.
  const ids = new Set(votos.map((v) => v.id));
  const logs = await db
    .select({
      id: logAuditoria.id,
      acao: logAuditoria.acao,
      alvo: logAuditoria.alvo,
      motivo: logAuditoria.motivo,
      dados: logAuditoria.dados,
      criadoEm: logAuditoria.criadoEm,
      usuario: usuarioAdmin.nome,
    })
    .from(logAuditoria)
    .leftJoin(usuarioAdmin, eq(usuarioAdmin.id, logAuditoria.usuarioId))
    .where(
      and(
        eq(logAuditoria.eleicaoId, eleicaoId),
        or(
          inArray(
            logAuditoria.alvo,
            [...ids].map((id) => `voto:${id}`),
          ),
          eq(logAuditoria.acao, "voto.mesa"),
        ),
      ),
    )
    .orderBy(logAuditoria.criadoEm, logAuditoria.id);
  const votosDoLog = (l: (typeof logs)[number]) =>
    l.acao === "voto.mesa"
      ? numeros(l.dados?.votoIds).filter((id) => ids.has(id))
      : [idDoAlvo(l.alvo, "voto")].filter((id) => id !== null);
  const relevantes = logs.filter((l) => votosDoLog(l).length > 0);
  const detalhes = await descreverAcoes(relevantes);

  return votos.map((v) => ({
    id: v.id,
    apartamentoId: v.apartamentoId,
    rotulo: rotuloApto(v),
    candidato: v.candidato,
    nome: v.nome,
    documento: mascararDocumento(v.documento),
    origem: v.origem,
    comprovante: v.comprovante,
    status: v.status,
    horario: v.horario,
    historico: relevantes
      .filter((l) => votosDoLog(l).includes(v.id))
      .map((l) => ({
        id: l.id,
        acao: l.acao,
        motivo: l.motivo,
        usuario: l.usuario,
        criadoEm: l.criadoEm,
        detalhe: detalhes.get(l.id) ?? null,
      })),
  }));
}
