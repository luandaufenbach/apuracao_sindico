// Consultas e votos prontos sobre o cenário, para os testes das regras do
// voto (docs/ESPECIFICACAO.md, "Regras que o código e os testes garantem").
import { and, eq } from "drizzle-orm";

import { db } from "@/db";
import { logAuditoria, situacaoApartamento, voto } from "@/db/schema";
import { votar } from "@/lib/regras-voto";

import { type Cenario } from "./cenario";

export const votosValidos = (c: Cenario, apartamentoId: number) =>
  db
    .select()
    .from(voto)
    .where(
      and(
        eq(voto.eleicaoId, c.eleicaoId),
        eq(voto.apartamentoId, apartamentoId),
        eq(voto.status, "valido"),
      ),
    );

export const situacao = async (c: Cenario, apartamentoId: number) =>
  (
    await db
      .select()
      .from(situacaoApartamento)
      .where(
        and(
          eq(situacaoApartamento.eleicaoId, c.eleicaoId),
          eq(situacaoApartamento.apartamentoId, apartamentoId),
        ),
      )
  )[0];

export const logs = (c: Cenario, acao: string) =>
  db
    .select()
    .from(logAuditoria)
    .where(
      and(eq(logAuditoria.eleicaoId, c.eleicaoId), eq(logAuditoria.acao, acao)),
    );

export const votar101 = (c: Cenario, candidato = 0) =>
  votar({
    eleicaoId: c.eleicaoId,
    apartamentoId: c.apto.a101,
    compradorId: c.comprador.c101,
    candidatoId: c.candidatos[candidato],
  });

export async function votoNo101(c: Cenario): Promise<number> {
  const r = await votar101(c);
  if (!r.ok) throw new Error(`voto não gravou: ${r.erro}`);
  return r.votoId;
}
