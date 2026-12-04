// Regras da verificação do documento: comprador do apartamento (R3),
// dígito verificador (R4), bloqueio na terceira falha (R5) e sugestão de
// outro apartamento (R6).
import { afterAll, describe, expect, it } from "vitest";

import { AcessoNegado, EntradaInvalida } from "@/lib/erros";
import {
  desbloquearApartamento,
  verificarDocumento,
  votar,
} from "@/lib/regras-voto";

import { criarCenario, limparCenarios } from "./cenario";
import { situacao, votosValidos } from "./votos-cenario";

afterAll(limparCenarios);

describe("R3: documento de um comprador do apartamento", () => {
  it("compara só letras e dígitos", async () => {
    const c = await criarCenario();
    const formatado = `${c.doc.a101.slice(0, 3)}.${c.doc.a101.slice(3, 6)}.${c.doc.a101.slice(6, 9)}-${c.doc.a101.slice(9)}`;
    expect(
      await verificarDocumento({
        eleicaoId: c.eleicaoId,
        apartamentoId: c.apto.a101,
        documento: formatado,
      }),
    ).toEqual({ ok: true, compradorId: c.comprador.c101 });
  });

  it("aceita qualquer um dos compradores e devolve o comprador certo", async () => {
    const c = await criarCenario();
    expect(
      await verificarDocumento({
        eleicaoId: c.eleicaoId,
        apartamentoId: c.apto.a102,
        documento: c.doc.a102c2,
      }),
    ).toEqual({ ok: true, compradorId: c.comprador.c102b });
  });

  it("aceita CNPJ alfanumérico com pontuação e minúsculas", async () => {
    const c = await criarCenario();
    expect(
      await verificarDocumento({
        eleicaoId: c.eleicaoId,
        apartamentoId: c.apto.a301,
        documento: "12.abc.345/01de-35",
      }),
    ).toEqual({ ok: true, compradorId: c.comprador.c301 });
  });

  it("documento válido de fora do empreendimento não confere", async () => {
    const c = await criarCenario();
    expect(
      await verificarDocumento({
        eleicaoId: c.eleicaoId,
        apartamentoId: c.apto.a101,
        documento: c.doc.estranho,
      }),
    ).toEqual({ ok: false, erro: "nao_confere", tentativasRestantes: 2 });
  });

  it("votar recusa comprador de outro apartamento", async () => {
    const c = await criarCenario();
    await expect(
      votar({
        eleicaoId: c.eleicaoId,
        apartamentoId: c.apto.a101,
        compradorId: c.comprador.c102a,
        candidatoId: c.candidatos[0],
      }),
    ).rejects.toBeInstanceOf(EntradaInvalida);
  });

  it("apartamento de outro empreendimento é entrada inválida", async () => {
    const c = await criarCenario();
    const outro = await criarCenario();
    await expect(
      verificarDocumento({
        eleicaoId: c.eleicaoId,
        apartamentoId: outro.apto.a101,
        documento: c.doc.a101,
      }),
    ).rejects.toBeInstanceOf(EntradaInvalida);
  });
});

describe("R4: dígito verificador inválido não conta tentativa", () => {
  it("cinco documentos inválidos não bloqueiam", async () => {
    const c = await criarCenario();
    const invalidos = [
      "111.444.777-36",
      "11144477",
      "123456789012",
      "",
      "ABCDEFGHIJK",
    ];
    for (const documento of invalidos) {
      expect(
        await verificarDocumento({
          eleicaoId: c.eleicaoId,
          apartamentoId: c.apto.a101,
          documento,
        }),
      ).toEqual({ ok: false, erro: "documento_invalido" });
    }
    expect(await situacao(c, c.apto.a101)).toBeUndefined();
  });
});

describe("R5: três documentos que não conferem bloqueiam", () => {
  it("bloqueia na 3ª falha até o operador desbloquear", async () => {
    const c = await criarCenario();
    const tentar = (documento: string) =>
      verificarDocumento({
        eleicaoId: c.eleicaoId,
        apartamentoId: c.apto.a101,
        documento,
      });

    expect(await tentar(c.doc.estranho)).toMatchObject({
      tentativasRestantes: 2,
    });
    expect(await tentar(c.doc.estranho)).toMatchObject({
      tentativasRestantes: 1,
    });
    expect(await tentar(c.doc.estranho)).toEqual({
      ok: false,
      erro: "bloqueado",
    });
    // Bloqueado, nem o documento certo passa.
    expect(await tentar(c.doc.a101)).toEqual({ ok: false, erro: "bloqueado" });
    expect(await situacao(c, c.apto.a101)).toMatchObject({
      tentativasFalhas: 3,
      bloqueado: true,
    });

    await desbloquearApartamento({
      eleicaoId: c.eleicaoId,
      apartamentoId: c.apto.a101,
      usuarioId: c.operadorId,
    });
    expect(await situacao(c, c.apto.a101)).toMatchObject({
      tentativasFalhas: 0,
      bloqueado: false,
    });
    expect(await tentar(c.doc.a101)).toEqual({
      ok: true,
      compradorId: c.comprador.c101,
    });
  });

  it("falhas simultâneas sobem o contador sem perder nenhuma e param em 3", async () => {
    const c = await criarCenario();
    const resultados = await Promise.all(
      Array.from({ length: 6 }, () =>
        verificarDocumento({
          eleicaoId: c.eleicaoId,
          apartamentoId: c.apto.a101,
          documento: c.doc.estranho,
        }),
      ),
    );
    const restantes = resultados
      .filter((r) => !r.ok && r.erro === "nao_confere")
      .map((r) => (r as { tentativasRestantes: number }).tentativasRestantes)
      .sort();
    expect(restantes).toEqual([1, 2]);
    const s = await situacao(c, c.apto.a101);
    expect(s.bloqueado).toBe(true);
    // Falha que chega com o apartamento já bloqueado não conta.
    expect(s.tentativasFalhas).toBe(3);
    expect(
      resultados.filter((r) => !r.ok && r.erro === "bloqueado"),
    ).toHaveLength(4);
  });

  it("só operador ou god ativo desbloqueia", async () => {
    const c = await criarCenario();
    await expect(
      desbloquearApartamento({
        eleicaoId: c.eleicaoId,
        apartamentoId: c.apto.a101,
        usuarioId: c.godInativoId,
      }),
    ).rejects.toBeInstanceOf(AcessoNegado);
  });

  it("apartamento bloqueado não vota nem aparece nos próximos", async () => {
    const c = await criarCenario();
    for (let i = 0; i < 3; i++) {
      await verificarDocumento({
        eleicaoId: c.eleicaoId,
        apartamentoId: c.apto.a202,
        documento: c.doc.estranho,
      });
    }
    const r201 = await votar({
      eleicaoId: c.eleicaoId,
      apartamentoId: c.apto.a201,
      compradorId: c.comprador.c201,
      candidatoId: c.candidatos[0],
    });
    expect(r201).toMatchObject({ ok: true, proximos: [] });
    expect(
      await votar({
        eleicaoId: c.eleicaoId,
        apartamentoId: c.apto.a202,
        compradorId: c.comprador.c202,
        candidatoId: c.candidatos[0],
      }),
    ).toEqual({ ok: false, erro: "bloqueado" });
    expect(await votosValidos(c, c.apto.a202)).toHaveLength(0);
  });
});

describe("R6: documento de outro apartamento sugere o certo", () => {
  it("lista todos os apartamentos do documento e não conta tentativa", async () => {
    const c = await criarCenario();
    const r = await verificarDocumento({
      eleicaoId: c.eleicaoId,
      apartamentoId: c.apto.a101,
      documento: c.doc.multi,
    });
    expect(r).toEqual({
      ok: false,
      erro: "outro_apto",
      sugestoes: [
        {
          apartamentoId: c.apto.a201,
          bloco: "Bloco 01",
          rotulo: "Ap 201",
          votouEm: null,
        },
        {
          apartamentoId: c.apto.a202,
          bloco: "Bloco 01",
          rotulo: "Ap 202",
          votouEm: null,
        },
      ],
    });
    expect(await situacao(c, c.apto.a101)).toBeUndefined();
  });

  it("mostra o horário de quem já votou", async () => {
    const c = await criarCenario();
    await votar({
      eleicaoId: c.eleicaoId,
      apartamentoId: c.apto.a201,
      compradorId: c.comprador.c201,
      candidatoId: c.candidatos[0],
    });
    const r = await verificarDocumento({
      eleicaoId: c.eleicaoId,
      apartamentoId: c.apto.a101,
      documento: c.doc.multi,
    });
    if (r.ok || r.erro !== "outro_apto") throw new Error("esperava outro_apto");
    expect(r.sugestoes[0].votouEm).toBeInstanceOf(Date);
    expect(r.sugestoes[1].votouEm).toBeNull();
  });
});
