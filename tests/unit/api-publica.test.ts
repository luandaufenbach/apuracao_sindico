// Testes de integração da API pública: chamam os handlers das rotas contra o
// banco de dev, cada um num cenário próprio (ver cenario.ts). Aqui, as
// consultas (eleição, grade, dica, telão) e o que nunca sai delas (R10, R11).
import { eq } from "drizzle-orm";
import { decodeJwt } from "jose";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { comprador, voto } from "@/db/schema";
import { anularVoto } from "@/lib/regras-voto";

import { limparCenarios } from "./cenario";
import {
  api,
  type Corpo,
  errar,
  mudarStatus,
  preparar,
  type Resposta,
  SEM_CODIGO,
  tokenDe,
} from "./chamadas-publicas";

afterAll(limparCenarios);

describe("GET /api/e/[codigo]", () => {
  it("devolve empreendimento, título, status e candidatos em ordem", async () => {
    const c = await preparar();
    const r = await api.eleicao(c.codigo);
    expect(r.status).toBe(200);
    expect(r.corpo).toMatchObject({
      titulo: "Eleição de teste",
      status: "aberta",
    });
    expect(r.corpo.empreendimento).toMatch(/^Teste /);
    expect(r.corpo.candidatos).toEqual([
      {
        id: c.candidatos[0],
        nome: "Candidato A",
        foto: null,
        proposta: null,
        apartamento: null,
      },
      {
        id: c.candidatos[1],
        nome: "Candidato B",
        foto: null,
        proposta: null,
        apartamento: null,
      },
    ]);
  });

  it("mostra a eleição antes da abertura", async () => {
    const c = await preparar("rascunho");
    expect((await api.eleicao(c.codigo)).corpo.status).toBe("rascunho");
  });

  it("404 para código inexistente", async () => {
    const r = await api.eleicao(SEM_CODIGO);
    expect(r.status).toBe(404);
    expect(r.corpo.mensagem).toBeTruthy();
  });
});

describe("GET /api/e/[codigo]/apartamentos", () => {
  it("lista os apartamentos com jaVotou, bloqueado e soMesa", async () => {
    const c = await preparar();
    const antes = await api.apartamentos(c.codigo);
    expect(antes.status).toBe(200);
    expect(antes.corpo).toEqual(
      (["a101", "a102", "a201", "a202", "a301", "a401"] as const).map((k) => ({
        id: c.apto[k],
        bloco: "Bloco 01",
        rotulo: `Ap ${k.slice(1)}`,
        jaVotou: false,
        bloqueado: false,
        soMesa: k === "a401",
      })),
    );

    const token = await tokenDe(c, c.apto.a101, c.doc.a101);
    await api.votar(c.codigo, { token, candidatoId: c.candidatos[0] });
    for (let i = 0; i < 3; i++) await errar(c, c.apto.a301);

    const depois = (await api.apartamentos(c.codigo)).corpo as Corpo[];
    const de = (id: number) => depois.find((a) => a.id === id);
    expect(de(c.apto.a101)).toMatchObject({ jaVotou: true, bloqueado: false });
    expect(de(c.apto.a301)).toMatchObject({ jaVotou: false, bloqueado: true });
    expect(de(c.apto.a102)).toMatchObject({ jaVotou: false, bloqueado: false });
  });

  it("404 para código inexistente", async () => {
    expect((await api.apartamentos(SEM_CODIGO)).status).toBe(404);
  });
});

describe("GET /api/e/[codigo]/apartamentos/[id]/dica", () => {
  it("devolve só os 3 primeiros caracteres de cada documento", async () => {
    const c = await preparar();
    const dicas = async (id: number) => (await api.dica(c.codigo, id)).corpo;

    expect(await dicas(c.apto.a101)).toEqual({
      dicas: [{ tipo: "cpf", prefixo: c.doc.a101.slice(0, 3) }],
    });
    expect(await dicas(c.apto.a102)).toEqual({
      dicas: [
        { tipo: "cpf", prefixo: c.doc.a102c1.slice(0, 3) },
        { tipo: "cpf", prefixo: c.doc.a102c2.slice(0, 3) },
      ],
    });
    expect(await dicas(c.apto.a301)).toEqual({
      dicas: [{ tipo: "cnpj", prefixo: "12A" }],
    });
    // Só pela mesa: apartamento existe, sem dica. Documento inválido no
    // cadastro nunca confere, então também não vira dica.
    await db.insert(comprador).values({
      apartamentoId: c.apto.a401,
      nome: "Cadastro errado",
      documento: "12345678900",
    });
    expect(await dicas(c.apto.a401)).toEqual({ dicas: [] });
  });

  it("404 para apartamento de outro empreendimento ou id inválido", async () => {
    const c = await preparar();
    const outro = await preparar();
    for (const id of [outro.apto.a101, "abc", "0", "99999999999"]) {
      const r = await api.dica(c.codigo, id);
      expect(r.status, `id ${id}`).toBe(404);
    }
    expect((await api.dica(SEM_CODIGO, c.apto.a101)).status).toBe(404);
  });
});

describe("GET /api/e/[codigo]/telao", () => {
  it("conta apartamentos que votaram", async () => {
    const c = await preparar();
    expect((await api.telao(c.codigo)).corpo).toEqual({
      status: "aberta",
      totalApartamentos: 6,
      votaram: 0,
    });
    for (const [apto, doc] of [
      [c.apto.a101, c.doc.a101],
      [c.apto.a301, c.doc.cnpj],
    ] as const) {
      const token = await tokenDe(c, apto, doc);
      await api.votar(c.codigo, { token, candidatoId: c.candidatos[0] });
    }
    expect((await api.telao(c.codigo)).corpo).toEqual({
      status: "aberta",
      totalApartamentos: 6,
      votaram: 2,
    });
  });

  it("voto anulado deixa de contar e libera o apartamento", async () => {
    const c = await preparar();
    const token = await tokenDe(c, c.apto.a101, c.doc.a101);
    await api.votar(c.codigo, { token, candidatoId: c.candidatos[0] });
    const [v] = await db
      .select({ id: voto.id })
      .from(voto)
      .where(eq(voto.eleicaoId, c.eleicaoId));
    const anulado = await anularVoto({
      votoId: v.id,
      usuarioId: c.godId,
      motivo: "teste",
    });
    expect(anulado).toEqual({ ok: true });

    const grade = (await api.apartamentos(c.codigo)).corpo as Corpo[];
    expect(grade.find((a) => a.id === c.apto.a101)?.jaVotou).toBe(false);
    await mudarStatus(c, "publicada");
    expect((await api.telao(c.codigo)).corpo).toMatchObject({
      votaram: 0,
      resultado: [{ votos: 0 }, { votos: 0 }],
    });
  });

  it("404 para código inexistente", async () => {
    expect((await api.telao(SEM_CODIGO)).status).toBe(404);
  });
});

describe("R10: nada de nome nem documento na API pública", () => {
  it("nenhuma resposta do fluxo inteiro tem nome ou documento de comprador", async () => {
    const c = await preparar();
    const respostas: Resposta[] = [
      await api.eleicao(c.codigo),
      await api.apartamentos(c.codigo),
    ];
    for (const id of Object.values(c.apto)) {
      respostas.push(await api.dica(c.codigo, id));
    }
    respostas.push(
      await api.verificar(c.codigo, {
        apartamentoId: c.apto.a101,
        documento: c.doc.multi,
      }),
      await errar(c, c.apto.a102),
    );
    const token = await tokenDe(c, c.apto.a201, c.doc.multi);
    const votou = await api.votar(c.codigo, {
      token,
      candidatoId: c.candidatos[0],
    });
    respostas.push(votou);
    respostas.push(
      await api.votar(c.codigo, { token, candidatoId: c.candidatos[0] }),
    );
    await mudarStatus(c, "publicada");
    respostas.push(await api.telao(c.codigo));

    const texto = JSON.stringify(respostas);
    const nomes = [
      "Comprador",
      "Cônjuge",
      "Investidor",
      "Empresa Fictícia",
      "Permuta",
    ];
    for (const proibido of [...Object.values(c.doc), ...nomes]) {
      expect(texto).not.toContain(proibido);
    }
    // Do documento, só os 3 primeiros caracteres na dica.
    for (const r of respostas) {
      for (const d of r.corpo.dicas ?? []) expect(d.prefixo).toHaveLength(3);
    }
    // Os tokens só levam ids.
    for (const t of [token, votou.corpo.proximos[0].token]) {
      expect(Object.keys(decodeJwt(t)).sort()).toEqual(
        ["apartamentoId", "compradorId", "eleicaoId", "exp", "iat"].sort(),
      );
    }
  });
});

describe("R11: resultado só com a eleição publicada", () => {
  it("telão sem resultado até publicar, com resultado depois", async () => {
    const c = await preparar();
    const votos: [number, string, number][] = [
      [c.apto.a101, c.doc.a101, c.candidatos[1]],
      [c.apto.a102, c.doc.a102c1, c.candidatos[1]],
      [c.apto.a301, c.doc.cnpj, c.candidatos[1]],
    ];
    for (const [apto, doc, candidatoId] of votos) {
      const token = await tokenDe(c, apto, doc);
      await api.votar(c.codigo, { token, candidatoId });
    }

    const aberta = await api.telao(c.codigo);
    expect(aberta.corpo.status).toBe("aberta");
    expect(aberta.corpo).not.toHaveProperty("resultado");
    await mudarStatus(c, "encerrada");
    const encerrada = await api.telao(c.codigo);
    expect(encerrada.corpo.status).toBe("encerrada");
    expect(encerrada.corpo).not.toHaveProperty("resultado");
    expect(JSON.stringify(encerrada.corpo)).not.toContain("Candidato");

    await mudarStatus(c, "publicada");
    expect((await api.telao(c.codigo)).corpo).toEqual({
      status: "publicada",
      totalApartamentos: 6,
      votaram: 3,
      resultado: [
        { candidatoId: c.candidatos[0], nome: "Candidato A", votos: 0 },
        { candidatoId: c.candidatos[1], nome: "Candidato B", votos: 3 },
      ],
    });
  });

  it("eleição em rascunho também não mostra resultado", async () => {
    const c = await preparar("rascunho");
    expect((await api.telao(c.codigo)).corpo).toEqual({
      status: "rascunho",
      totalApartamentos: 6,
      votaram: 0,
    });
  });
});
