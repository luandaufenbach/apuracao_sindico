// Gravação dos votos: o do eleitor e o da mesa (R12), com a eleição travada
// durante a gravação (R2), um voto válido por apartamento (R1) e o comprovante
// sorteado.
import { randomInt } from "node:crypto";

import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { db, type Transacao } from "@/db";
import { apartamento, comprador, situacaoApartamento, voto } from "@/db/schema";

import { registrarAuditoria } from "./auditoria";
import {
  apartamentosDoDocumento,
  buscarEleicao,
  documentoDigitado,
  type EleicaoBase,
  exigirApartamentos,
  exigirCandidato,
  exigirPapel,
  motivo,
  situacaoNaEleicao,
} from "./conferencias-voto";
import { validarDocumento } from "./documento";
import { EntradaInvalida, idBanco, validar, violacaoUnica } from "./erros";

const id = idBanco;

// Sem 0/O/1/I, para ninguém confundir ao conferir o comprovante.
const ALFABETO_COMPROVANTE = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

export function gerarComprovante(): string {
  let codigo = "";
  for (let i = 0; i < 6; i++) {
    codigo += ALFABETO_COMPROVANTE[randomInt(ALFABETO_COMPROVANTE.length)];
  }
  return codigo;
}

type NovoVoto = Omit<
  typeof voto.$inferInsert,
  "id" | "eleicaoId" | "comprovante" | "status" | "criadoEm"
>;
type VotoGravado = {
  id: number;
  apartamentoId: number;
  documento: string;
  comprovante: string;
  criadoEm: Date;
};

/**
 * Grava os votos numa transação. R2: trava a eleição em modo compartilhado e
 * só grava se ela estiver aberta; quem encerra a votação espera os votos em
 * andamento terminarem. R1: o índice um_voto_por_apto barra o segundo voto
 * válido do apartamento, mesmo simultâneo, e isso vira `ja_votou`.
 */
async function gravarVotos<Recusa extends string = never>(
  eleicaoId: number,
  // Devolve os votos a gravar, ou uma recusa que encerra sem gravar nada.
  montar: (
    tx: Transacao,
    el: EleicaoBase,
  ) => Promise<NovoVoto[] | { erro: Recusa }>,
  depois?: (
    tx: Transacao,
    el: EleicaoBase,
    votos: VotoGravado[],
  ) => Promise<void>,
): Promise<
  | { ok: true; el: EleicaoBase; votos: VotoGravado[] }
  | { ok: false; erro: "eleicao_fechada" | "ja_votou" | Recusa }
> {
  for (let tentativa = 1; ; tentativa++) {
    try {
      return await db.transaction(async (tx) => {
        const el = await buscarEleicao(tx, eleicaoId, true);
        if (el.status !== "aberta") {
          return { ok: false, erro: "eleicao_fechada" } as const;
        }
        const novos = await montar(tx, el);
        if (!Array.isArray(novos)) {
          return { ok: false, erro: novos.erro } as const;
        }
        const votos = await tx
          .insert(voto)
          .values(
            novos.map((n) => ({
              ...n,
              eleicaoId,
              comprovante: gerarComprovante(),
            })),
          )
          .returning({
            id: voto.id,
            apartamentoId: voto.apartamentoId,
            documento: voto.documento,
            comprovante: voto.comprovante,
            criadoEm: voto.criadoEm,
          });
        await depois?.(tx, el, votos);
        return { ok: true, el, votos } as const;
      });
    } catch (erro) {
      const restricao = violacaoUnica(erro);
      if (restricao === "um_voto_por_apto")
        return { ok: false, erro: "ja_votou" };
      // Comprovante repetido (1 em ~10⁹): sorteia de novo.
      if (restricao === "voto_comprovante_unique" && tentativa < 5) continue;
      throw erro;
    }
  }
}

export type ProximoApartamento = {
  apartamentoId: number;
  compradorId: number;
  bloco: string;
  rotulo: string;
};

export type ResultadoVoto =
  | {
      ok: true;
      votoId: number;
      comprovante: string;
      horario: Date;
      /** Outros apartamentos do mesmo documento que ainda não votaram. */
      proximos: ProximoApartamento[];
    }
  | { ok: false; erro: "eleicao_fechada" | "ja_votou" | "bloqueado" };

const entradaVotar = z.object({
  eleicaoId: id,
  apartamentoId: id,
  compradorId: id,
  candidatoId: id,
});

/**
 * Voto do eleitor, com o comprador já verificado (vem do token). Apartamento
 * bloqueado depois da verificação também recusa: só a mesa resolve (R5).
 */
export async function votar(
  entrada: z.input<typeof entradaVotar>,
): Promise<ResultadoVoto> {
  const e = validar(entradaVotar, entrada);

  const r = await gravarVotos(e.eleicaoId, async (tx, el) => {
    const [c] = await tx
      .select({
        nome: comprador.nome,
        documento: comprador.documento,
        bloqueado: situacaoApartamento.bloqueado,
      })
      .from(comprador)
      .innerJoin(apartamento, eq(apartamento.id, comprador.apartamentoId))
      .leftJoin(situacaoApartamento, situacaoNaEleicao(el.id))
      .where(
        and(
          eq(comprador.id, e.compradorId),
          eq(comprador.apartamentoId, e.apartamentoId),
          eq(apartamento.empreendimentoId, el.empreendimentoId),
        ),
      );
    if (!c?.documento) {
      throw new EntradaInvalida("Comprador não encontrado nesta unidade.");
    }
    if (c.bloqueado) return { erro: "bloqueado" as const };
    await exigirCandidato(tx, el.id, e.candidatoId);
    return [
      {
        apartamentoId: e.apartamentoId,
        candidatoId: e.candidatoId,
        compradorId: e.compradorId,
        documento: c.documento,
        nome: c.nome,
        origem: "documento",
      },
    ];
  });
  if (!r.ok) return r;

  const [v] = r.votos;
  const proximos = (await apartamentosDoDocumento(db, r.el, v.documento))
    .filter(
      (a) => !a.votouEm && !a.bloqueado && a.apartamentoId !== e.apartamentoId,
    )
    .map(({ apartamentoId, compradorId, bloco, rotulo }) => ({
      apartamentoId,
      compradorId,
      bloco,
      rotulo,
    }));
  return {
    ok: true,
    votoId: v.id,
    comprovante: v.comprovante,
    horario: v.criadoEm,
    proximos,
  };
}

export type ResultadoMesa =
  | {
      ok: true;
      votos: {
        votoId: number;
        apartamentoId: number;
        comprovante: string;
        horario: Date;
      }[];
    }
  | { ok: false; erro: "eleicao_fechada" | "ja_votou" | "documento_invalido" };

const entradaMesa = z.object({
  eleicaoId: id,
  apartamentoIds: z
    .array(id)
    .min(1)
    .max(500)
    .refine((ids) => new Set(ids).size === ids.length, "Unidade repetida."),
  candidatoId: id,
  nome: z.string().trim().min(1, "Informe o nome de quem vota.").max(200),
  documento: documentoDigitado,
  motivo,
  usuarioId: id,
});

/**
 * Voto pela mesa, só pelo godmode (R12): um voto por apartamento, todos ou
 * nenhum. Se algum apartamento já votou, nada é gravado.
 */
export async function votarPelaMesa(
  entrada: z.input<typeof entradaMesa>,
): Promise<ResultadoMesa> {
  const e = validar(entradaMesa, entrada);
  await exigirPapel(db, e.usuarioId, ["god"]);
  const doc = validarDocumento(e.documento);
  if (!doc) return { ok: false, erro: "documento_invalido" };

  const r = await gravarVotos(
    e.eleicaoId,
    async (tx, el) => {
      await exigirApartamentos(tx, el, e.apartamentoIds);
      await exigirCandidato(tx, el.id, e.candidatoId);
      // Em ordem crescente: dois lotes simultâneos com apartamentos em comum
      // disputam o mesmo apartamento primeiro, em vez de travar um ao outro.
      const ordenados = [...e.apartamentoIds].sort((a, b) => a - b);
      return ordenados.map((apartamentoId) => ({
        apartamentoId,
        candidatoId: e.candidatoId,
        compradorId: null,
        documento: doc.documento,
        nome: e.nome,
        origem: "mesa" as const,
      }));
    },
    (tx, el, votos) =>
      registrarAuditoria(
        {
          eleicaoId: el.id,
          usuarioId: e.usuarioId,
          acao: "voto.mesa",
          motivo: e.motivo,
          dados: {
            apartamentoIds: votos.map((v) => v.apartamentoId),
            votoIds: votos.map((v) => v.id),
          },
        },
        tx,
      ),
  );
  if (!r.ok) return r;
  return {
    ok: true,
    votos: r.votos.map((v) => ({
      votoId: v.id,
      apartamentoId: v.apartamentoId,
      comprovante: v.comprovante,
      horario: v.criadoEm,
    })),
  };
}
