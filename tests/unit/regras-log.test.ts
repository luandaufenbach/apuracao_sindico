// Log de toda ação de operador ou god (R8) e ids fora do INT do
// PostgreSQL, que viram entrada inválida.
import { afterAll, describe, expect, it } from "vitest";

import { registrarAuditoria } from "@/lib/auditoria";
import { AcessoNegado, EntradaInvalida } from "@/lib/erros";
import {
  anularVoto,
  desbloquearApartamento,
  moverVoto,
  verificarDocumento,
} from "@/lib/regras-voto";

import { criarCenario, limparCenarios } from "./cenario";
import { logs, votoNo101, votosValidos } from "./votos-cenario";

afterAll(limparCenarios);

describe("R8: toda ação de operador ou god grava log", () => {
  it("anular, mover e desbloquear gravam usuário, alvo e motivo", async () => {
    const c = await criarCenario();
    const votoId = await votoNo101(c);
    await moverVoto({
      votoId,
      apartamentoDestinoId: c.apto.a102,
      usuarioId: c.godId,
      motivo: "Apto trocado",
    });
    await anularVoto({ votoId, usuarioId: c.godId, motivo: "Voto duplicado" });
    await desbloquearApartamento({
      eleicaoId: c.eleicaoId,
      apartamentoId: c.apto.a101,
      usuarioId: c.operadorId,
    });

    expect(await logs(c, "voto.mover")).toMatchObject([
      {
        usuarioId: c.godId,
        alvo: `voto:${votoId}`,
        motivo: "Apto trocado",
        dados: { de: c.apto.a101, para: c.apto.a102 },
      },
    ]);
    expect(await logs(c, "voto.anular")).toMatchObject([
      { usuarioId: c.godId, alvo: `voto:${votoId}`, motivo: "Voto duplicado" },
    ]);
    expect(await logs(c, "apto.desbloquear")).toMatchObject([
      { usuarioId: c.operadorId, alvo: `apartamento:${c.apto.a101}` },
    ]);
  });

  it("falha de documento grava log sem usuário (eleitor)", async () => {
    const c = await criarCenario();
    await verificarDocumento({
      eleicaoId: c.eleicaoId,
      apartamentoId: c.apto.a101,
      documento: c.doc.estranho,
    });
    expect(await logs(c, "documento.falha")).toMatchObject([
      { usuarioId: null, dados: { tentativas: 1, bloqueado: false } },
    ]);
  });

  it("ação de godmode sem motivo é recusada e não muda nada", async () => {
    const c = await criarCenario();
    const votoId = await votoNo101(c);
    await expect(
      anularVoto({ votoId, usuarioId: c.godId, motivo: "   " }),
    ).rejects.toBeInstanceOf(EntradaInvalida);
    await expect(
      registrarAuditoria({
        eleicaoId: c.eleicaoId,
        usuarioId: c.godId,
        acao: "eleicao.reabrir",
      }),
    ).rejects.toBeInstanceOf(EntradaInvalida);
    expect(await votosValidos(c, c.apto.a101)).toHaveLength(1);
    expect(await logs(c, "voto.anular")).toHaveLength(0);
  });

  it("operador não executa ação de godmode", async () => {
    const c = await criarCenario();
    const votoId = await votoNo101(c);
    await expect(
      anularVoto({ votoId, usuarioId: c.operadorId, motivo: "Tentativa" }),
    ).rejects.toBeInstanceOf(AcessoNegado);
    await expect(
      moverVoto({
        votoId,
        apartamentoDestinoId: c.apto.a401,
        usuarioId: c.operadorId,
        motivo: "Tentativa",
      }),
    ).rejects.toBeInstanceOf(AcessoNegado);
  });
});

describe("ids fora do INT do PostgreSQL", () => {
  it("id maior que 2147483647 é entrada inválida, não erro do banco", async () => {
    const c = await criarCenario();
    const gigante = 2_147_483_648;
    await expect(
      desbloquearApartamento({
        eleicaoId: c.eleicaoId,
        apartamentoId: gigante,
        usuarioId: c.operadorId,
      }),
    ).rejects.toBeInstanceOf(EntradaInvalida);
    await expect(
      anularVoto({ votoId: gigante, usuarioId: c.godId, motivo: "Teste" }),
    ).rejects.toBeInstanceOf(EntradaInvalida);
    await expect(
      registrarAuditoria({ eleicaoId: gigante, acao: "apto.desbloquear" }),
    ).rejects.toBeInstanceOf(EntradaInvalida);
  });

  it("2147483647 ainda é um id aceito", async () => {
    const c = await criarCenario();
    await expect(
      desbloquearApartamento({
        eleicaoId: c.eleicaoId,
        apartamentoId: 2_147_483_647,
        usuarioId: c.operadorId,
      }),
    ).rejects.toThrow("Unidade não encontrada neste empreendimento.");
  });
});
