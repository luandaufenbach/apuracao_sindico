// Testes de integração da rota que apaga a eleição pelo godmode: só o god,
// com motivo, mesmo com votos. O cookie da sessão fica num pote em memória no
// lugar do `cookies()` do Next.
import { and, count, eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const pote = vi.hoisted(() => new Map<string, string>());
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      const value = pote.get(name);
      return value === undefined ? undefined : { name, value };
    },
    getAll: () => [...pote].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string, opcoes?: { maxAge?: number }) => {
      if (!value || opcoes?.maxAge === 0) pote.delete(name);
      else pote.set(name, value);
    },
    delete: (name: string) => pote.delete(name),
  }),
}));

import { POST as postApagar } from "@/app/api/admin/eleicoes/[id]/apagar/route";
import { db } from "@/db";
import {
  apartamento,
  candidato,
  eleicao,
  logAuditoria,
  situacaoApartamento,
  voto,
} from "@/db/schema";
import { anularVoto } from "@/lib/acoes-painel";
import { listarAuditoria } from "@/lib/godmode";
import { verificarDocumento } from "@/lib/regras-voto";

import { type Cenario, criarCenario, limparCenarios } from "./cenario";
import {
  BASE,
  entrarComo,
  ler,
  naEleicao,
  votarPeloDocumento,
} from "./chamadas-god";

afterAll(limparCenarios);
beforeEach(() => pote.clear());

const apagar = (c: Cenario, motivo: string) =>
  ler(
    postApagar(
      new Request(`${BASE}/eleicoes/${c.eleicaoId}/apagar`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
          host: "localhost:3000",
        },
        body: JSON.stringify({ motivo }),
      }),
      naEleicao(c),
    ),
  );

const existe = async (c: Cenario) =>
  (
    await db
      .select({ n: count() })
      .from(eleicao)
      .where(eq(eleicao.id, c.eleicaoId))
  )[0].n === 1;

describe("apagar eleição", () => {
  it("operador recebe 403 e god sem motivo recebe 400; nada muda", async () => {
    const c = await criarCenario();
    await votarPeloDocumento(c, c.apto.a101, c.doc.a101);

    await entrarComo(c, "operador");
    expect((await apagar(c, "Tentativa do operador")).status).toBe(403);
    pote.clear();
    await entrarComo(c, "god");
    expect((await apagar(c, "   ")).status).toBe(400);

    expect(await existe(c)).toBe(true);
    const [{ n }] = await db
      .select({ n: count() })
      .from(voto)
      .where(eq(voto.eleicaoId, c.eleicaoId));
    expect(n).toBe(1);
  });

  it("god apaga com votos, candidatos e tentativas; o log fica", async () => {
    const c = await criarCenario();
    await votarPeloDocumento(c, c.apto.a101, c.doc.a101);
    const anulado = await votarPeloDocumento(c, c.apto.a102, c.doc.a102c1, 1);
    await anularVoto({
      votoId: anulado,
      usuarioId: c.godId,
      motivo: "Voto de teste",
    });
    await votarPeloDocumento(c, c.apto.a102, c.doc.a102c2);
    // Documento que não confere: grava tentativa e log de falha.
    const falha = await verificarDocumento({
      eleicaoId: c.eleicaoId,
      apartamentoId: c.apto.a301,
      documento: c.doc.estranho,
    });
    expect(falha.ok).toBe(false);

    await entrarComo(c, "god");
    const r = await apagar(c, "Eleição criada errada");
    expect(r).toEqual({
      status: 200,
      corpo: {
        titulo: "Eleição de teste",
        votos: 2,
        anulados: 1,
        candidatos: 2,
      },
    });

    expect(await existe(c)).toBe(false);
    for (const [tabela, coluna] of [
      [voto, voto.eleicaoId],
      [candidato, candidato.eleicaoId],
      [situacaoApartamento, situacaoApartamento.eleicaoId],
      [logAuditoria, logAuditoria.eleicaoId],
    ] as const) {
      const [{ n }] = await db
        .select({ n: count() })
        .from(tabela)
        .where(eq(coluna, c.eleicaoId));
      expect(n).toBe(0);
    }
    // O cadastro do empreendimento não muda.
    const [{ aptos }] = await db
      .select({ aptos: count() })
      .from(apartamento)
      .where(eq(apartamento.empreendimentoId, c.empreendimentoId));
    expect(aptos).toBe(6);

    // Os logs antigos ficam, desligados da eleição; a exclusão entra no log.
    const [{ anulacoes }] = await db
      .select({ anulacoes: count() })
      .from(logAuditoria)
      .where(
        and(
          eq(logAuditoria.acao, "voto.anular"),
          eq(logAuditoria.alvo, `voto:${anulado}`),
        ),
      );
    expect(anulacoes).toBe(1);
    const { itens } = await listarAuditoria({
      usuarioId: c.godId,
      godmode: true,
    });
    expect(itens[0]).toMatchObject({
      acao: "eleicao.apagar",
      eleicaoId: null,
      alvo: `eleicao:${c.eleicaoId}`,
      motivo: "Eleição criada errada",
      detalhe: '"Eleição de teste" · 2 votos, 1 anulado, 2 candidatos',
    });

    // Apagar de novo: a eleição não existe mais.
    expect((await apagar(c, "De novo")).status).toBe(400);
  });
});
