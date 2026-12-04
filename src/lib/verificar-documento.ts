// Verificação do documento do eleitor: confere o comprador do apartamento
// (R3), recusa documento inválido (R4), sugere o apartamento certo (R6) e conta
// as falhas até bloquear (R5).
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import { apartamento, eleicao, situacaoApartamento, voto } from "@/db/schema";

import { registrarAuditoria } from "./auditoria";
import {
  apartamentosDoDocumento,
  documentoDigitado,
  type EleicaoBase,
  situacaoNaEleicao,
  votoValido,
} from "./conferencias-voto";
import { validarDocumento } from "./documento";
import { EntradaInvalida, idBanco, validar } from "./erros";

/** Documentos válidos que não conferem até bloquear o apartamento (R5). */
export const LIMITE_TENTATIVAS = 3;

const id = idBanco;

export type Sugestao = {
  apartamentoId: number;
  bloco: string;
  rotulo: string;
  /** Horário do voto, se o apartamento já votou. */
  votouEm: Date | null;
};

export type ResultadoVerificacao =
  | { ok: true; compradorId: number }
  | {
      ok: false;
      erro: "eleicao_fechada" | "ja_votou" | "bloqueado" | "documento_invalido";
    }
  | { ok: false; erro: "nao_confere"; tentativasRestantes: number }
  | { ok: false; erro: "outro_apto"; sugestoes: Sugestao[] };

const entradaVerificar = z.object({
  eleicaoId: id,
  apartamentoId: id,
  documento: documentoDigitado,
});

/**
 * Confere se o documento é de um comprador do apartamento (R3). Documento com
 * dígito verificador inválido (R4) ou de outro apartamento (R6) não conta
 * tentativa; os demais contam, e na 3ª falha o apartamento bloqueia (R5).
 */
export async function verificarDocumento(
  entrada: z.input<typeof entradaVerificar>,
): Promise<ResultadoVerificacao> {
  const { eleicaoId, apartamentoId, documento } = validar(
    entradaVerificar,
    entrada,
  );

  // Eleição, apartamento, bloqueio e voto numa consulta só.
  const [apto] = await db
    .select({
      empreendimentoId: eleicao.empreendimentoId,
      status: eleicao.status,
      apartamentoId: apartamento.id,
      bloqueado: situacaoApartamento.bloqueado,
      votouEm: voto.criadoEm,
    })
    .from(eleicao)
    .leftJoin(
      apartamento,
      and(
        eq(apartamento.id, apartamentoId),
        eq(apartamento.empreendimentoId, eleicao.empreendimentoId),
      ),
    )
    .leftJoin(situacaoApartamento, situacaoNaEleicao(eleicao.id))
    .leftJoin(voto, votoValido(eleicao.id))
    .where(eq(eleicao.id, eleicaoId));
  if (!apto) throw new EntradaInvalida("Eleição não encontrada.");
  if (apto.status !== "aberta") return { ok: false, erro: "eleicao_fechada" };
  if (!apto.apartamentoId) {
    throw new EntradaInvalida("Unidade não encontrada nesta eleição.");
  }
  const el: EleicaoBase = {
    id: eleicaoId,
    empreendimentoId: apto.empreendimentoId,
    status: apto.status,
  };
  if (apto.votouEm) return { ok: false, erro: "ja_votou" };
  if (apto.bloqueado) return { ok: false, erro: "bloqueado" };

  const doc = validarDocumento(documento);
  if (!doc) return { ok: false, erro: "documento_invalido" };

  const donos = await apartamentosDoDocumento(db, el, doc.documento);
  const daqui = donos.find((d) => d.apartamentoId === apartamentoId);
  if (daqui) return { ok: true, compradorId: daqui.compradorId };
  if (donos.length > 0) {
    return {
      ok: false,
      erro: "outro_apto",
      sugestoes: donos.map(({ apartamentoId, bloco, rotulo, votouEm }) => ({
        apartamentoId,
        bloco,
        rotulo,
        votouEm,
      })),
    };
  }

  return registrarFalha(el, apartamentoId);
}

// R5: o contador sobe no próprio banco (upsert com incremento), então falhas
// simultâneas nunca se perdem nem passam do limite sem bloquear. Falha que
// chega com o apartamento já bloqueado não sobe o contador: ele para no limite.
async function registrarFalha(
  el: EleicaoBase,
  apartamentoId: number,
): Promise<ResultadoVerificacao> {
  return db.transaction(async (tx) => {
    const [s] = await tx
      .insert(situacaoApartamento)
      .values({
        eleicaoId: el.id,
        apartamentoId,
        tentativasFalhas: 1,
        bloqueado: LIMITE_TENTATIVAS <= 1,
      })
      .onConflictDoUpdate({
        target: [
          situacaoApartamento.eleicaoId,
          situacaoApartamento.apartamentoId,
        ],
        set: {
          tentativasFalhas: sql`case when ${situacaoApartamento.bloqueado} then ${situacaoApartamento.tentativasFalhas} else ${situacaoApartamento.tentativasFalhas} + 1 end`,
          bloqueado: sql`${situacaoApartamento.bloqueado} or ${situacaoApartamento.tentativasFalhas} + 1 >= ${LIMITE_TENTATIVAS}`,
        },
      })
      .returning({
        tentativas: situacaoApartamento.tentativasFalhas,
        bloqueado: situacaoApartamento.bloqueado,
      });
    await registrarAuditoria(
      {
        eleicaoId: el.id,
        acao: "documento.falha",
        alvo: `apartamento:${apartamentoId}`,
        dados: { tentativas: s.tentativas, bloqueado: s.bloqueado },
      },
      tx,
    );
    return s.bloqueado
      ? { ok: false, erro: "bloqueado" }
      : {
          ok: false,
          erro: "nao_confere",
          tentativasRestantes: LIMITE_TENTATIVAS - s.tentativas,
        };
  });
}
