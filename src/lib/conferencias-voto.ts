// O que as regras do voto conferem antes de agir: a eleição, o papel de quem
// age, o apartamento e o candidato, e os apartamentos de um documento (R6).
// Também os esquemas de entrada que mais de uma regra usa.
import { and, eq, inArray } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { z } from "zod";

import type { Executor } from "@/db";
import {
  apartamento,
  candidato,
  comprador,
  eleicao,
  situacaoApartamento,
  usuarioAdmin,
  voto,
} from "@/db/schema";

import { AcessoNegado, EntradaInvalida } from "./erros";
import { ordemApartamento } from "./ordem-apartamento";

/** Motivo das ações de godmode (R8): obrigatório e gravado no log. */
export const motivo = z.string().trim().min(1, "Informe o motivo.").max(500);
// O documento como a pessoa digitou; a normalização e o dígito verificador
// ficam com validarDocumento, porque documento inválido é resposta, não erro.
export const documentoDigitado = z.string().max(32);

export type EleicaoBase = {
  id: number;
  empreendimentoId: number;
  status: string;
};

export async function buscarEleicao(
  ex: Executor,
  eleicaoId: number,
  travar = false,
): Promise<EleicaoBase> {
  const consulta = ex
    .select({
      id: eleicao.id,
      empreendimentoId: eleicao.empreendimentoId,
      status: eleicao.status,
    })
    .from(eleicao)
    .where(eq(eleicao.id, eleicaoId));
  const [el] = travar ? await consulta.for("share") : await consulta;
  if (!el) throw new EntradaInvalida("Eleição não encontrada.");
  return el;
}

/** Relê o usuário no banco: precisa estar ativo e ter um dos papéis. */
export async function exigirPapel(
  ex: Executor,
  usuarioId: number,
  papeis: ("operador" | "god")[],
): Promise<void> {
  const [u] = await ex
    .select({ papel: usuarioAdmin.papel, ativo: usuarioAdmin.ativo })
    .from(usuarioAdmin)
    .where(eq(usuarioAdmin.id, usuarioId));
  if (!u?.ativo || !papeis.includes(u.papel)) throw new AcessoNegado();
}

export async function exigirApartamentos(
  ex: Executor,
  el: EleicaoBase,
  apartamentoIds: number[],
): Promise<void> {
  const achados = await ex
    .select({ id: apartamento.id })
    .from(apartamento)
    .where(
      and(
        inArray(apartamento.id, apartamentoIds),
        eq(apartamento.empreendimentoId, el.empreendimentoId),
      ),
    );
  if (achados.length !== new Set(apartamentoIds).size) {
    throw new EntradaInvalida("Unidade não encontrada neste empreendimento.");
  }
}

export async function exigirCandidato(
  ex: Executor,
  eleicaoId: number,
  candidatoId: number,
): Promise<void> {
  const [c] = await ex
    .select({ id: candidato.id })
    .from(candidato)
    .where(
      and(eq(candidato.id, candidatoId), eq(candidato.eleicaoId, eleicaoId)),
    );
  if (!c) throw new EntradaInvalida("Candidato não encontrado nesta eleição.");
}

// Junções com o apartamento corrente; a eleição vem como id ou como coluna.
export const votoValido = (eleicaoId: number | AnyPgColumn) =>
  and(
    eq(voto.apartamentoId, apartamento.id),
    eq(voto.eleicaoId, eleicaoId),
    eq(voto.status, "valido"),
  );
export const situacaoNaEleicao = (eleicaoId: number | AnyPgColumn) =>
  and(
    eq(situacaoApartamento.apartamentoId, apartamento.id),
    eq(situacaoApartamento.eleicaoId, eleicaoId),
  );

/** Apartamentos do empreendimento com um comprador desse documento (R6). */
export async function apartamentosDoDocumento(
  ex: Executor,
  el: EleicaoBase,
  documento: string,
) {
  const linhas = await ex
    .select({
      apartamentoId: apartamento.id,
      compradorId: comprador.id,
      bloco: apartamento.bloco,
      rotulo: apartamento.rotulo,
      votouEm: voto.criadoEm,
      bloqueado: situacaoApartamento.bloqueado,
    })
    .from(comprador)
    .innerJoin(apartamento, eq(apartamento.id, comprador.apartamentoId))
    .leftJoin(voto, votoValido(el.id))
    .leftJoin(situacaoApartamento, situacaoNaEleicao(el.id))
    .where(
      and(
        eq(comprador.documento, documento),
        eq(apartamento.empreendimentoId, el.empreendimentoId),
      ),
    )
    .orderBy(...ordemApartamento);
  // Um apartamento aparece uma vez, mesmo com dois compradores do mesmo documento.
  const vistos = new Set<number>();
  return linhas.filter(
    (l) => !vistos.has(l.apartamentoId) && vistos.add(l.apartamentoId),
  );
}
