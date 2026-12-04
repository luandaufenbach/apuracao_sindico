// Testes de integração da API pública que mudam o banco: verificar o
// documento e votar, e a falta de limite por IP (R9). Cada teste usa um
// cenário próprio (ver cenario.ts).
import { afterAll, describe, expect, it } from "vitest";

import { lerToken } from "@/lib/token";

import { limparCenarios } from "./cenario";
import {
  api,
  errar,
  formatarCpf,
  mudarStatus,
  preparar,
  SEM_CODIGO,
  tokenDe,
} from "./chamadas-publicas";

afterAll(limparCenarios);

describe("POST /api/e/[codigo]/verificar", () => {
  it("documento certo, com ou sem pontuação, devolve o token", async () => {
    const c = await preparar();
    const r = await api.verificar(c.codigo, {
      apartamentoId: c.apto.a101,
      documento: formatarCpf(c.doc.a101),
    });
    expect(r.status).toBe(200);
    expect(r.corpo).toEqual({ ok: true, token: expect.any(String) });
    expect(await lerToken(r.corpo.token)).toEqual({
      eleicaoId: c.eleicaoId,
      apartamentoId: c.apto.a101,
      compradorId: c.comprador.c101,
    });

    // Apartamento com dois compradores: o token leva o que digitou.
    const token = await tokenDe(c, c.apto.a102, c.doc.a102c2);
    expect((await lerToken(token))?.compradorId).toBe(c.comprador.c102b);
  });

  it("documento inválido não conta tentativa; 3 falhas bloqueiam", async () => {
    const c = await preparar();
    const invalido = await api.verificar(c.codigo, {
      apartamentoId: c.apto.a101,
      documento: "123.456.789-00",
    });
    expect(invalido.corpo).toEqual({ ok: false, erro: "documento_invalido" });

    expect((await errar(c, c.apto.a101)).corpo).toEqual({
      ok: false,
      erro: "nao_confere",
      tentativasRestantes: 2,
    });
    expect((await errar(c, c.apto.a101)).corpo).toMatchObject({
      tentativasRestantes: 1,
    });
    expect((await errar(c, c.apto.a101)).corpo).toEqual({
      ok: false,
      erro: "bloqueado",
    });
    // Bloqueado: nem o documento certo passa.
    const certo = await api.verificar(c.codigo, {
      apartamentoId: c.apto.a101,
      documento: c.doc.a101,
    });
    expect(certo.corpo).toEqual({ ok: false, erro: "bloqueado" });
  });

  it("documento de outro apartamento sugere os apartamentos dele", async () => {
    const c = await preparar();
    const token = await tokenDe(c, c.apto.a202, c.doc.multi);
    await api.votar(c.codigo, { token, candidatoId: c.candidatos[0] });

    const r = await api.verificar(c.codigo, {
      apartamentoId: c.apto.a101,
      documento: c.doc.multi,
    });
    expect(r.corpo).toEqual({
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
          votouEm: expect.any(String),
        },
      ],
    });
    // Sugestão não conta tentativa.
    expect((await errar(c, c.apto.a101)).corpo.tentativasRestantes).toBe(2);
  });

  it("ja_votou e eleicao_fechada", async () => {
    const c = await preparar();
    const token = await tokenDe(c, c.apto.a101, c.doc.a101);
    await api.votar(c.codigo, { token, candidatoId: c.candidatos[0] });
    const r = await api.verificar(c.codigo, {
      apartamentoId: c.apto.a101,
      documento: c.doc.a101,
    });
    expect(r.corpo).toEqual({ ok: false, erro: "ja_votou" });

    for (const status of ["rascunho", "encerrada", "publicada"] as const) {
      const f = await preparar(status);
      const fechada = await api.verificar(f.codigo, {
        apartamentoId: f.apto.a101,
        documento: f.doc.a101,
      });
      expect(fechada.corpo, status).toEqual({
        ok: false,
        erro: "eleicao_fechada",
      });
    }
  });

  it("400 para entrada inválida e 404 para código inexistente", async () => {
    const c = await preparar();
    const outro = await preparar();
    const ruins: unknown[] = [
      "{não é json",
      {},
      { apartamentoId: c.apto.a101 },
      { apartamentoId: String(c.apto.a101), documento: c.doc.a101 },
      { apartamentoId: 2 ** 31, documento: c.doc.a101 },
      { apartamentoId: c.apto.a101, documento: "1".repeat(33) },
      // Apartamento de outro empreendimento.
      { apartamentoId: outro.apto.a101, documento: outro.doc.a101 },
    ];
    for (const corpo of ruins) {
      const r = await api.verificar(c.codigo, corpo);
      expect(r.status, JSON.stringify(corpo)).toBe(400);
      expect(r.corpo.mensagem).toBeTruthy();
    }
    const r = await api.verificar(SEM_CODIGO, {
      apartamentoId: c.apto.a101,
      documento: c.doc.a101,
    });
    expect(r.status).toBe(404);
  });
});

describe("POST /api/e/[codigo]/votar", () => {
  it("vota, devolve comprovante e os próximos apartamentos com token", async () => {
    const c = await preparar();
    const token = await tokenDe(c, c.apto.a201, c.doc.multi);
    const r = await api.votar(c.codigo, {
      token,
      candidatoId: c.candidatos[0],
    });
    expect(r.status).toBe(200);
    expect(r.corpo).toEqual({
      ok: true,
      comprovante: expect.stringMatching(/^[2-9A-HJ-NP-Z]{6}$/),
      horario: expect.any(String),
      proximos: [
        {
          apartamentoId: c.apto.a202,
          bloco: "Bloco 01",
          rotulo: "Ap 202",
          token: expect.any(String),
        },
      ],
    });
    expect(Number.isNaN(Date.parse(r.corpo.horario))).toBe(false);

    const proximo = r.corpo.proximos[0].token;
    expect(await lerToken(proximo)).toEqual({
      eleicaoId: c.eleicaoId,
      apartamentoId: c.apto.a202,
      compradorId: c.comprador.c202,
    });
    const segundo = await api.votar(c.codigo, {
      token: proximo,
      candidatoId: c.candidatos[1],
    });
    expect(segundo.corpo).toMatchObject({ ok: true, proximos: [] });
  });

  it("token reaproveitado ou dois cliques simultâneos: só um voto grava", async () => {
    const c = await preparar();
    const token = await tokenDe(c, c.apto.a101, c.doc.a101);
    const corpo = { token, candidatoId: c.candidatos[0] };
    const [a, b] = await Promise.all([
      api.votar(c.codigo, corpo),
      api.votar(c.codigo, corpo),
    ]);
    expect([a.corpo.ok, b.corpo.ok].sort()).toEqual([false, true]);
    expect([a.corpo, b.corpo]).toContainEqual({ ok: false, erro: "ja_votou" });

    const de_novo = await api.votar(c.codigo, corpo);
    expect(de_novo.corpo).toEqual({ ok: false, erro: "ja_votou" });
    expect((await api.telao(c.codigo)).corpo.votaram).toBe(1);
  });

  it("apartamento bloqueado depois da verificação recusa o voto", async () => {
    const c = await preparar();
    const token = await tokenDe(c, c.apto.a102, c.doc.a102c1);
    for (let i = 0; i < 3; i++) await errar(c, c.apto.a102);
    const r = await api.votar(c.codigo, {
      token,
      candidatoId: c.candidatos[0],
    });
    expect(r.corpo).toEqual({ ok: false, erro: "bloqueado" });
  });

  it("eleição encerrada depois da verificação recusa o voto", async () => {
    const c = await preparar();
    const token = await tokenDe(c, c.apto.a101, c.doc.a101);
    await mudarStatus(c, "encerrada");
    const r = await api.votar(c.codigo, {
      token,
      candidatoId: c.candidatos[0],
    });
    expect(r.corpo).toEqual({ ok: false, erro: "eleicao_fechada" });
  });

  it("401 para token inválido ou de outra eleição", async () => {
    const c = await preparar();
    const outro = await preparar();
    const deOutra = await tokenDe(outro, outro.apto.a101, outro.doc.a101);
    for (const token of ["x.y.z", deOutra]) {
      const r = await api.votar(c.codigo, {
        token,
        candidatoId: c.candidatos[0],
      });
      expect(r.status).toBe(401);
      expect(r.corpo.mensagem).toBeTruthy();
    }
  });

  it("400 para entrada inválida e 404 para código inexistente", async () => {
    const c = await preparar();
    const outro = await preparar();
    const token = await tokenDe(c, c.apto.a101, c.doc.a101);
    const ruins: unknown[] = [
      "nada",
      { token },
      { token: "", candidatoId: c.candidatos[0] },
      { token, candidatoId: "1" },
      // Candidato de outra eleição.
      { token, candidatoId: outro.candidatos[0] },
    ];
    for (const corpo of ruins) {
      const r = await api.votar(c.codigo, corpo);
      expect(r.status, JSON.stringify(corpo)).toBe(400);
    }
    const r = await api.votar(SEM_CODIGO, {
      token,
      candidatoId: c.candidatos[0],
    });
    expect(r.status).toBe(404);
    // Nada disso gastou o voto.
    expect((await api.telao(c.codigo)).corpo.votaram).toBe(0);
  });
});

describe("R9: sem limite por IP", () => {
  it("muitas pessoas no mesmo IP votam normalmente", async () => {
    const c = await preparar();
    // Bloqueio é por apartamento, não por IP.
    for (let i = 0; i < 3; i++) await errar(c, c.apto.a102);

    const leituras = await Promise.all(
      Array.from({ length: 30 }, () => api.apartamentos(c.codigo)),
    );
    expect(leituras.every((r) => r.status === 200)).toBe(true);

    for (const [apto, doc] of [
      [c.apto.a101, c.doc.a101],
      [c.apto.a201, c.doc.multi],
      [c.apto.a301, c.doc.cnpj],
    ] as const) {
      const token = await tokenDe(c, apto, doc);
      const r = await api.votar(c.codigo, {
        token,
        candidatoId: c.candidatos[0],
      });
      expect(r.status).toBe(200);
      expect(r.corpo.ok).toBe(true);
    }
  });
});
