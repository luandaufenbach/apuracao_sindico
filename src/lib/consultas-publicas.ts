// Consultas da API pública (docs/ESPECIFICACAO.md, "API → Pública"): só
// leitura. As rotas em src/app/api/e montam a resposta; R10 vale para tudo
// que sai daqui: nenhum nome, telefone ou documento de comprador vai inteiro
// para a tela.
import { and, count, eq, isNotNull, notExists, sql } from "drizzle-orm";

import { db } from "@/db";
import {
  apartamento,
  candidato,
  comprador,
  eleicao,
  empreendimento,
  situacaoApartamento,
  voto,
} from "@/db/schema";

/** A eleição do link, com o nome do empreendimento. */
export async function buscarEleicaoPorCodigo(codigo: string) {
  const [el] = await db
    .select({
      id: eleicao.id,
      empreendimentoId: eleicao.empreendimentoId,
      empreendimento: empreendimento.nome,
      titulo: eleicao.titulo,
      status: eleicao.status,
    })
    .from(eleicao)
    .innerJoin(empreendimento, eq(empreendimento.id, eleicao.empreendimentoId))
    .where(eq(eleicao.codigo, codigo));
  return el;
}

/** Eleição como as consultas abaixo precisam. */
type Eleicao = { id: number; empreendimentoId: number };

/** Candidatos na ordem da cédula, com bloco e rótulo do apartamento. */
export function candidatosDaEleicao(eleicaoId: number) {
  return db
    .select({
      id: candidato.id,
      nome: candidato.nome,
      foto: candidato.foto,
      proposta: candidato.proposta,
      bloco: apartamento.bloco,
      rotulo: apartamento.rotulo,
    })
    .from(candidato)
    .leftJoin(apartamento, eq(apartamento.id, candidato.apartamentoId))
    .where(eq(candidato.eleicaoId, eleicaoId))
    .orderBy(candidato.ordem, candidato.id);
}

/** Grade de apartamentos com a situação de cada um na eleição. */
export function gradeDaEleicao(el: Eleicao) {
  // O índice um_voto_por_apto garante no máximo um voto válido por
  // apartamento, então as junções não repetem linhas.
  return db
    .select({
      id: apartamento.id,
      bloco: apartamento.bloco,
      rotulo: apartamento.rotulo,
      jaVotou: sql`${voto.id} is not null`.mapWith(Boolean),
      bloqueado: sql`coalesce(${situacaoApartamento.bloqueado}, false)`.mapWith(
        Boolean,
      ),
      // Sem comprador com documento: só vota pela mesa.
      soMesa: notExists(
        db
          .select({ id: comprador.id })
          .from(comprador)
          .where(
            and(
              eq(comprador.apartamentoId, apartamento.id),
              isNotNull(comprador.documento),
            ),
          ),
      ).mapWith(Boolean),
    })
    .from(apartamento)
    .leftJoin(
      voto,
      and(
        eq(voto.apartamentoId, apartamento.id),
        eq(voto.eleicaoId, el.id),
        eq(voto.status, "valido"),
      ),
    )
    .leftJoin(
      situacaoApartamento,
      and(
        eq(situacaoApartamento.apartamentoId, apartamento.id),
        eq(situacaoApartamento.eleicaoId, el.id),
      ),
    )
    .where(eq(apartamento.empreendimentoId, el.empreendimentoId))
    .orderBy(
      apartamento.bloco,
      sql`length(${apartamento.numero})`,
      apartamento.numero,
    );
}

/**
 * Documentos dos compradores do apartamento, um por linha. Sem linha: o
 * apartamento não é desta eleição. Apartamento sem documento vem com uma
 * linha de documento null.
 */
export function documentosDoApartamento(el: Eleicao, apartamentoId: number) {
  return db
    .select({ documento: comprador.documento })
    .from(apartamento)
    .leftJoin(
      comprador,
      and(
        eq(comprador.apartamentoId, apartamento.id),
        isNotNull(comprador.documento),
      ),
    )
    .where(
      and(
        eq(apartamento.id, apartamentoId),
        eq(apartamento.empreendimentoId, el.empreendimentoId),
      ),
    )
    .orderBy(comprador.id);
}

/** Quantos apartamentos há e quantos já votaram. */
export async function participacao(el: Eleicao) {
  // Um voto válido por apartamento (R1): contar votos é contar apartamentos.
  const [{ totalApartamentos, votaram }] = await db
    .select({ totalApartamentos: count(), votaram: count(voto.id) })
    .from(apartamento)
    .leftJoin(
      voto,
      and(
        eq(voto.apartamentoId, apartamento.id),
        eq(voto.eleicaoId, el.id),
        eq(voto.status, "valido"),
      ),
    )
    .where(eq(apartamento.empreendimentoId, el.empreendimentoId));
  return { totalApartamentos, votaram };
}

/** Votos válidos por candidato, na ordem da cédula. Só com a eleição publicada (R11). */
export function resultadoPorCandidato(eleicaoId: number) {
  return db
    .select({
      candidatoId: candidato.id,
      nome: candidato.nome,
      votos: count(voto.id),
    })
    .from(candidato)
    .leftJoin(
      voto,
      and(
        eq(voto.candidatoId, candidato.id),
        eq(voto.eleicaoId, eleicaoId),
        eq(voto.status, "valido"),
      ),
    )
    .where(eq(candidato.eleicaoId, eleicaoId))
    .groupBy(candidato.id)
    .orderBy(candidato.ordem, candidato.id);
}
