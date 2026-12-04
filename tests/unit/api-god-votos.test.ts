// Testes de integração das rotas do godmode que mexem em voto: anular, mover,
// voto pela mesa e a lista de votos por documento. O cookie da sessão fica num
// pote em memória no lugar do `cookies()` do Next.
import { eq } from "drizzle-orm";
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

import { GET as getVotos } from "@/app/api/admin/eleicoes/[id]/votos/route";
import { GET as getPorDocumento } from "@/app/api/admin/eleicoes/[id]/votos-por-documento/route";
import { POST as postAnular } from "@/app/api/admin/votos/[id]/anular/route";
import { POST as postMover } from "@/app/api/admin/votos/[id]/mover/route";
import { db } from "@/db";
import { eleicao, voto } from "@/db/schema";
import { verificarDocumento } from "@/lib/regras-voto";

import { criarCenario, limparCenarios } from "./cenario";
import {
  BASE,
  type Corpo,
  entrarComo,
  get,
  ler,
  mesa,
  naEleicao,
  noVoto,
  post,
  relatorio,
  votarPeloDocumento,
  votosValidos,
} from "./chamadas-god";

afterAll(limparCenarios);
beforeEach(() => pote.clear());

describe("anular e mover", () => {
  it("anular exige motivo, libera o apartamento e aparece no relatório", async () => {
    const c = await criarCenario();
    const votoId = await votarPeloDocumento(c, c.apto.a101, c.doc.a101);
    await entrarComo(c, "god");
    const anular = (motivo: string) =>
      ler(
        postAnular(
          post(`${BASE}/votos/${votoId}/anular`, { motivo }),
          noVoto(votoId),
        ),
      );

    expect((await anular("   ")).status).toBe(400);
    expect(await votosValidos(c, c.apto.a101)).toHaveLength(1);

    expect((await anular("Votou pelo apartamento errado")).status).toBe(200);
    const [anulado] = await db.select().from(voto).where(eq(voto.id, votoId));
    expect(anulado.status).toBe("anulado");
    expect((await anular("De novo")).status).toBe(409);

    // O apartamento vota de novo.
    await votarPeloDocumento(c, c.apto.a101, c.doc.a101, 1);
    expect(await votosValidos(c, c.apto.a101)).toHaveLength(1);

    expect((await relatorio(c)).acoesGod).toMatchObject([
      {
        acao: "voto.anular",
        motivo: "Votou pelo apartamento errado",
        usuario: "God",
        detalhe: "Bloco 01, Ap 101",
      },
    ]);
  });

  it("mover para apartamento que já tem voto válido falha", async () => {
    const c = await criarCenario();
    const votoId = await votarPeloDocumento(c, c.apto.a101, c.doc.a101);
    await votarPeloDocumento(c, c.apto.a102, c.doc.a102c1);
    await entrarComo(c, "god");
    const mover = (apartamentoDestinoId: number, motivo = "Apto trocado") =>
      ler(
        postMover(
          post(`${BASE}/votos/${votoId}/mover`, {
            apartamentoDestinoId,
            motivo,
          }),
          noVoto(votoId),
        ),
      );

    const ocupado = await mover(c.apto.a102);
    expect(ocupado.status).toBe(409);
    expect(ocupado.corpo.mensagem).toMatch(/destino já tem voto/);
    const [v] = await db.select().from(voto).where(eq(voto.id, votoId));
    expect(v).toMatchObject({ apartamentoId: c.apto.a101, status: "valido" });

    expect((await mover(c.apto.a401, "")).status).toBe(400);
    expect((await mover(c.apto.a401)).status).toBe(200);
    expect(await votosValidos(c, c.apto.a401)).toHaveLength(1);
    expect(await votosValidos(c, c.apto.a101)).toHaveLength(0);

    // A busca pelo apartamento de origem ainda acha o voto, com o histórico.
    const busca = await ler(
      getVotos(
        get(
          `${BASE}/eleicoes/${c.eleicaoId}/votos?apartamentoId=${c.apto.a101}`,
        ),
        naEleicao(c),
      ),
    );
    expect(busca.corpo.votos).toMatchObject([
      {
        id: votoId,
        apartamentoId: c.apto.a401,
        candidato: "Candidato A",
        historico: [
          {
            acao: "voto.mover",
            motivo: "Apto trocado",
            detalhe: "de Bloco 01, Ap 101 para Bloco 01, Ap 401",
          },
        ],
      },
    ]);

    expect((await relatorio(c)).acoesGod).toMatchObject([
      { acao: "voto.mover", motivo: "Apto trocado" },
    ]);
  });
});

describe("resultado publicado", () => {
  it("não anula mais: o total do telão é o final", async () => {
    const c = await criarCenario();
    const votoId = await votarPeloDocumento(c, c.apto.a101, c.doc.a101);
    await db
      .update(eleicao)
      .set({ status: "publicada" })
      .where(eq(eleicao.id, c.eleicaoId));
    await entrarComo(c, "god");
    const r = await ler(
      postAnular(
        post(`${BASE}/votos/${votoId}/anular`, { motivo: "Tarde demais" }),
        noVoto(votoId),
      ),
    );
    expect(r.status).toBe(409);
    expect(r.corpo.mensagem).toMatch(/publicado/);
    expect(await votosValidos(c, c.apto.a101)).toHaveLength(1);
  });
});

describe("voto pela mesa em lote", () => {
  it("grava um voto por apartamento e recusa apartamento que já votou", async () => {
    const c = await criarCenario();
    await votarPeloDocumento(c, c.apto.a101, c.doc.a101);
    await entrarComo(c, "god");

    const recusa = await mesa(c, {
      apartamentoIds: [c.apto.a401, c.apto.a101],
    });
    expect(recusa.status).toBe(409);
    expect(recusa.corpo.mensagem).toBe(
      "Bloco 01, Ap 101 já votou. Nenhum voto foi gravado.",
    );
    expect(await votosValidos(c, c.apto.a401)).toHaveLength(0);

    expect(
      (await mesa(c, { apartamentoIds: [c.apto.a401], motivo: " " })).status,
    ).toBe(400);
    expect(
      (
        await mesa(c, {
          apartamentoIds: [c.apto.a401],
          documento: "111.111.111-11",
        })
      ).status,
    ).toBe(400);

    const lote = await mesa(c, { apartamentoIds: [c.apto.a401, c.apto.a301] });
    expect(lote.status).toBe(200);
    expect(lote.corpo.votos).toHaveLength(2);
    for (const apto of [c.apto.a401, c.apto.a301]) {
      const votos = await votosValidos(c, apto);
      expect(votos).toHaveLength(1);
      expect(votos[0]).toMatchObject({
        origem: "mesa",
        compradorId: null,
        nome: "Dono da permuta",
        documento: c.doc.estranho,
        candidatoId: c.candidatos[1],
      });
    }
    expect(
      (await mesa(c, { apartamentoIds: [c.apto.a401] })).corpo.mensagem,
    ).toMatch(/Ap 401 já votou/);

    const [acao] = (await relatorio(c)).acoesGod;
    expect(acao).toMatchObject({
      acao: "voto.mesa",
      motivo: "Permuta sem documento no cadastro",
    });
    expect(acao.detalhe).toContain("Bloco 01, Ap 301");
    expect(acao.detalhe).toContain("Bloco 01, Ap 401");

    // A busca por comprovante mostra o candidato e o motivo da mesa.
    const busca = await ler(
      getVotos(
        get(
          `${BASE}/eleicoes/${c.eleicaoId}/votos?comprovante=${lote.corpo.votos[0].comprovante.toLowerCase()}`,
        ),
        naEleicao(c),
      ),
    );
    expect(busca.corpo.votos).toMatchObject([
      {
        candidato: "Candidato B",
        origem: "mesa",
        historico: [
          { acao: "voto.mesa", motivo: "Permuta sem documento no cadastro" },
        ],
      },
    ]);
    expect(busca.corpo.votos[0].documento).toBe(
      `${c.doc.estranho.slice(0, 3)}.***.***-**`,
    );
  });

  it("com a votação fechada, recusa sem gravar", async () => {
    const c = await criarCenario("encerrada");
    await entrarComo(c, "god");
    const r = await mesa(c, { apartamentoIds: [c.apto.a401] });
    expect(r.status).toBe(409);
    expect(await votosValidos(c, c.apto.a401)).toHaveLength(0);
  });

  it("apartamento bloqueado vota pela mesa ('procure a mesa')", async () => {
    const c = await criarCenario();
    for (let i = 0; i < 3; i++) {
      await verificarDocumento({
        eleicaoId: c.eleicaoId,
        apartamentoId: c.apto.a102,
        documento: c.doc.estranho,
      });
    }
    await entrarComo(c, "god");
    expect((await mesa(c, { apartamentoIds: [c.apto.a102] })).status).toBe(200);
    expect(await votosValidos(c, c.apto.a102)).toMatchObject([
      { origem: "mesa" },
    ]);
  });
});

describe("votos por documento", () => {
  it("documento mascarado, apartamentos do cadastro e quem votou", async () => {
    const c = await criarCenario();
    await votarPeloDocumento(c, c.apto.a201, c.doc.multi);
    await votarPeloDocumento(c, c.apto.a102, c.doc.a102c2);
    await entrarComo(c, "god");
    await mesa(c, { apartamentoIds: [c.apto.a401] });

    const r = await ler(
      getPorDocumento(
        get(`${BASE}/eleicoes/${c.eleicaoId}/votos-por-documento`),
        naEleicao(c),
      ),
    );
    expect(r.status).toBe(200);
    const docs = r.corpo.documentos as Corpo[];
    // Nenhum documento inteiro sai da API.
    const texto = JSON.stringify(docs);
    for (const d of Object.values(c.doc)) expect(texto).not.toContain(d);

    // Do maior para o menor: o investidor tem 2 apartamentos.
    expect(docs[0]).toMatchObject({
      documento: `${c.doc.multi.slice(0, 3)}.***.***-**`,
      nome: "Investidor",
      cadastro: 2,
      votaram: 1,
      foraDoCadastro: 0,
    });
    expect(docs[0].apartamentos).toMatchObject([
      {
        rotulo: "Bloco 01, Ap 201",
        noCadastro: true,
        voto: { nome: "Investidor", origem: "documento", comEste: true },
      },
      { rotulo: "Bloco 01, Ap 202", noCadastro: true, voto: null },
    ]);

    // O 102 votou com o cônjuge: o outro comprador vê o voto, de outra pessoa.
    const comprador102 = docs.find((d) => d.nome === "Comprador 102");
    if (!comprador102) throw new Error("Comprador 102 fora da lista");
    expect(comprador102).toMatchObject({ cadastro: 1, votaram: 1 });
    expect(comprador102.apartamentos[0].voto).toMatchObject({
      nome: "Cônjuge 102",
      comEste: false,
    });

    // Quem votou pela mesa sem estar no cadastro também aparece.
    // Fora do cadastro não conta como "votaram", que é só do cadastro.
    expect(docs.find((d) => d.nome === "Dono da permuta")).toMatchObject({
      cadastro: 0,
      votaram: 0,
      foraDoCadastro: 1,
      apartamentos: [{ rotulo: "Bloco 01, Ap 401", noCadastro: false }],
    });
    // CNPJ alfanumérico também é mascarado.
    expect(docs.find((d) => d.nome === "Empresa Fictícia Ltda")).toMatchObject({
      documento: "12.A**.***/****-**",
    });
  });
});
