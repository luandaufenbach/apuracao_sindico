// Regras do voto: um voto válido por apartamento (R1), só com a eleição
// aberta (R2), voto anulado nunca apagado (R7) e voto pela mesa (R12).
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { eleicao, voto } from "@/db/schema";
import { AcessoNegado, violacaoUnica } from "@/lib/erros";
import {
  anularVoto,
  gerarComprovante,
  moverVoto,
  verificarDocumento,
  votar,
  votarPelaMesa,
} from "@/lib/regras-voto";

import { type Cenario, criarCenario, limparCenarios } from "./cenario";
import { logs, votar101, votoNo101, votosValidos } from "./votos-cenario";

afterAll(limparCenarios);

describe("R1: um voto válido por apartamento", () => {
  it("o índice um_voto_por_apto barra o segundo voto válido direto no banco", async () => {
    const c = await criarCenario();
    const linha = {
      eleicaoId: c.eleicaoId,
      apartamentoId: c.apto.a101,
      candidatoId: c.candidatos[0],
      documento: c.doc.a101,
      nome: "Comprador 101",
      origem: "documento" as const,
    };
    await db.insert(voto).values({ ...linha, comprovante: gerarComprovante() });
    const erro = await db
      .insert(voto)
      .values({ ...linha, comprovante: gerarComprovante() })
      .catch((e: unknown) => e);
    expect(violacaoUnica(erro)).toBe("um_voto_por_apto");
    // Voto anulado não conta para o índice.
    await db
      .insert(voto)
      .values({ ...linha, comprovante: gerarComprovante(), status: "anulado" });
    expect(await votosValidos(c, c.apto.a101)).toHaveLength(1);
  });

  it("segundo voto no mesmo apartamento vira ja_votou", async () => {
    const c = await criarCenario();
    const primeiro = await votar101(c);
    expect(primeiro).toMatchObject({ ok: true, proximos: [] });
    if (primeiro.ok)
      expect(primeiro.comprovante).toMatch(/^[2-9A-HJ-NP-Z]{6}$/);
    expect(await votar101(c, 1)).toEqual({ ok: false, erro: "ja_votou" });
    const [v] = await votosValidos(c, c.apto.a101);
    expect(v.candidatoId).toBe(c.candidatos[0]);
  });

  it("dois votos simultâneos no mesmo apartamento: só um grava", async () => {
    const c = await criarCenario();
    const resultados = await Promise.all([votar101(c, 0), votar101(c, 1)]);
    expect(resultados.filter((r) => r.ok)).toHaveLength(1);
    expect(resultados.filter((r) => !r.ok)).toEqual([
      { ok: false, erro: "ja_votou" },
    ]);
    expect(await votosValidos(c, c.apto.a101)).toHaveLength(1);
  });

  it("dez votos simultâneos no mesmo apartamento: só um grava", async () => {
    const c = await criarCenario();
    const resultados = await Promise.all(
      Array.from({ length: 10 }, (_, i) => votar101(c, i % 2)),
    );
    expect(resultados.filter((r) => r.ok)).toHaveLength(1);
    expect(await votosValidos(c, c.apto.a101)).toHaveLength(1);
  });

  it("quem tem vários apartamentos vota uma vez por apartamento", async () => {
    const c = await criarCenario();
    const r201 = await votar({
      eleicaoId: c.eleicaoId,
      apartamentoId: c.apto.a201,
      compradorId: c.comprador.c201,
      candidatoId: c.candidatos[0],
    });
    expect(r201).toMatchObject({
      ok: true,
      proximos: [{ apartamentoId: c.apto.a202, compradorId: c.comprador.c202 }],
    });
    const r202 = await votar({
      eleicaoId: c.eleicaoId,
      apartamentoId: c.apto.a202,
      compradorId: c.comprador.c202,
      candidatoId: c.candidatos[1],
    });
    expect(r202).toMatchObject({ ok: true, proximos: [] });
    expect(await votosValidos(c, c.apto.a201)).toHaveLength(1);
    expect(await votosValidos(c, c.apto.a202)).toHaveLength(1);
  });
});

describe("R2: só aceita voto com a eleição aberta", () => {
  it.each(["rascunho", "encerrada", "publicada"] as const)(
    "eleição %s recusa verificar e votar",
    async (status) => {
      const c = await criarCenario(status);
      expect(
        await verificarDocumento({
          eleicaoId: c.eleicaoId,
          apartamentoId: c.apto.a101,
          documento: c.doc.a101,
        }),
      ).toEqual({ ok: false, erro: "eleicao_fechada" });
      expect(await votar101(c)).toEqual({ ok: false, erro: "eleicao_fechada" });
      expect(await votosValidos(c, c.apto.a101)).toHaveLength(0);
    },
  );

  it("confere o status na hora de gravar, não na verificação", async () => {
    const c = await criarCenario();
    const v = await verificarDocumento({
      eleicaoId: c.eleicaoId,
      apartamentoId: c.apto.a101,
      documento: c.doc.a101,
    });
    expect(v.ok).toBe(true);
    await db
      .update(eleicao)
      .set({ status: "encerrada" })
      .where(eq(eleicao.id, c.eleicaoId));
    expect(await votar101(c)).toEqual({ ok: false, erro: "eleicao_fechada" });
    expect(await votosValidos(c, c.apto.a101)).toHaveLength(0);
  });
});

describe("R7: voto anulado nunca é apagado", () => {
  it("anular mantém o voto e libera o apartamento", async () => {
    const c = await criarCenario();
    const votoId = await votoNo101(c);
    expect(
      await anularVoto({
        votoId,
        usuarioId: c.godId,
        motivo: "Votou pelo apto errado",
      }),
    ).toEqual({ ok: true });
    const [anulado] = await db.select().from(voto).where(eq(voto.id, votoId));
    expect(anulado.status).toBe("anulado");

    expect((await votar101(c, 1)).ok).toBe(true);
    expect(
      await anularVoto({ votoId, usuarioId: c.godId, motivo: "De novo" }),
    ).toEqual({ ok: false, erro: "ja_anulado" });
  });

  it("mover leva o voto para apartamento livre e falha se o destino já votou", async () => {
    const c = await criarCenario();
    const votoId = await votoNo101(c);
    expect(
      await moverVoto({
        votoId,
        apartamentoDestinoId: c.apto.a401,
        usuarioId: c.godId,
        motivo: "Mesa registrou no apto errado",
      }),
    ).toEqual({ ok: true });
    const [movido] = await votosValidos(c, c.apto.a401);
    // O comprador era do 101: sai do voto, que mantém quem votou.
    expect(movido).toMatchObject({ compradorId: null, documento: c.doc.a101 });
    expect(await votosValidos(c, c.apto.a101)).toHaveLength(0);

    const outro = await votoNo101(c);
    expect(
      await moverVoto({
        votoId: outro,
        apartamentoDestinoId: c.apto.a401,
        usuarioId: c.godId,
        motivo: "Teste",
      }),
    ).toEqual({ ok: false, erro: "destino_ja_votou" });
    const [v] = await db.select().from(voto).where(eq(voto.id, outro));
    expect(v).toMatchObject({ apartamentoId: c.apto.a101, status: "valido" });
  });
});

describe("R12: voto pela mesa", () => {
  const mesa = (c: Cenario, apartamentoIds: number[], usuarioId = c.godId) =>
    votarPelaMesa({
      eleicaoId: c.eleicaoId,
      apartamentoIds,
      candidatoId: c.candidatos[0],
      nome: "Dono da permuta",
      documento: c.doc.estranho,
      motivo: "Permuta sem documento",
      usuarioId,
    });

  it("grava um voto por apartamento, com origem mesa e log", async () => {
    const c = await criarCenario();
    const r = await mesa(c, [c.apto.a401, c.apto.a301]);
    expect(r.ok && r.votos).toHaveLength(2);
    const [v] = await votosValidos(c, c.apto.a401);
    expect(v).toMatchObject({
      origem: "mesa",
      compradorId: null,
      nome: "Dono da permuta",
      documento: c.doc.estranho,
    });
    const votoIds = r.ok
      ? r.votos.map((x) => x.votoId).sort((a, b) => a - b)
      : [];
    expect(await logs(c, "voto.mesa")).toMatchObject([
      {
        usuarioId: c.godId,
        motivo: "Permuta sem documento",
        dados: { votoIds },
      },
    ]);
  });

  it("lotes simultâneos com apartamentos em comum: só um grava", async () => {
    const c = await criarCenario();
    const resultados = await Promise.all([
      mesa(c, [c.apto.a301, c.apto.a401]),
      mesa(c, [c.apto.a401, c.apto.a301]),
    ]);
    expect(resultados.filter((r) => r.ok)).toHaveLength(1);
    expect(resultados.filter((r) => !r.ok)).toEqual([
      { ok: false, erro: "ja_votou" },
    ]);
    expect(await votosValidos(c, c.apto.a401)).toHaveLength(1);
  });

  it("se um apartamento já votou, não grava nenhum", async () => {
    const c = await criarCenario();
    await votoNo101(c);
    expect(await mesa(c, [c.apto.a401, c.apto.a101])).toEqual({
      ok: false,
      erro: "ja_votou",
    });
    expect(await votosValidos(c, c.apto.a401)).toHaveLength(0);
  });

  it("só god vota pela mesa", async () => {
    const c = await criarCenario();
    await expect(mesa(c, [c.apto.a401], c.operadorId)).rejects.toBeInstanceOf(
      AcessoNegado,
    );
  });
});
