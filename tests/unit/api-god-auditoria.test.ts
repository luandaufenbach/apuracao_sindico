// Testes de integração das rotas do godmode que ficam na trilha de auditoria:
// reabrir a votação, excluir empreendimento e a consulta da auditoria. O
// cookie da sessão fica num pote em memória no lugar do `cookies()` do Next.
import { eq, inArray } from "drizzle-orm";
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

import { GET as getAuditoria } from "@/app/api/admin/auditoria/route";
import { POST as postReabrir } from "@/app/api/admin/eleicoes/[id]/reabrir/route";
import { POST as postExcluir } from "@/app/api/admin/empreendimentos/[id]/excluir/route";
import { POST as postAnular } from "@/app/api/admin/votos/[id]/anular/route";
import { db } from "@/db";
import {
  apartamento,
  candidato,
  comprador,
  eleicao,
  empreendimento,
  logAuditoria,
  situacaoApartamento,
} from "@/db/schema";
import { verificarDocumento } from "@/lib/regras-voto";

import { type Cenario, criarCenario, limparCenarios } from "./cenario";
import {
  BASE,
  type Corpo,
  entrarComo,
  get,
  ler,
  mesa,
  naEleicao,
  noVoto,
  params,
  post,
  relatorio,
  votarPeloDocumento,
} from "./chamadas-god";

afterAll(limparCenarios);
beforeEach(() => pote.clear());

describe("reabrir", () => {
  it("reabre só votação encerrada, com motivo", async () => {
    const c = await criarCenario("encerrada");
    await entrarComo(c, "god");
    const reabrir = (motivo: string) =>
      ler(
        postReabrir(
          post(`${BASE}/eleicoes/${c.eleicaoId}/reabrir`, { motivo }),
          naEleicao(c),
        ),
      );
    expect((await reabrir("")).status).toBe(400);
    const r = await reabrir("Fila na mesa no encerramento");
    expect(r).toEqual({ status: 200, corpo: { status: "aberta" } });
    const [el] = await db
      .select({ status: eleicao.status, encerradaEm: eleicao.encerradaEm })
      .from(eleicao)
      .where(eq(eleicao.id, c.eleicaoId));
    expect(el).toEqual({ status: "aberta", encerradaEm: null });
    expect((await reabrir("De novo")).status).toBe(400);

    expect((await relatorio(c)).acoesGod).toMatchObject([
      {
        acao: "eleicao.reabrir",
        motivo: "Fila na mesa no encerramento",
        detalhe: "de encerrada para aberta",
      },
    ]);
  });
});

describe("excluir empreendimento", () => {
  const nomeDe = async (c: Cenario) =>
    (
      await db
        .select({ nome: empreendimento.nome })
        .from(empreendimento)
        .where(eq(empreendimento.id, c.empreendimentoId))
    )[0]?.nome;
  const excluir = (c: Cenario, corpo: Corpo) =>
    ler(
      postExcluir(
        post(`${BASE}/empreendimentos/${c.empreendimentoId}/excluir`, corpo),
        params({ id: String(c.empreendimentoId) }),
      ),
    );

  it("recusa com voto, mesmo anulado, sem motivo ou com o nome errado", async () => {
    const c = await criarCenario();
    const nome = await nomeDe(c);
    if (!nome) throw new Error("cenário sem empreendimento");
    const votoId = await votarPeloDocumento(c, c.apto.a101, c.doc.a101);
    await entrarComo(c, "god");
    const motivo = "Cadastro duplicado";

    expect((await excluir(c, { motivo: "", confirmacao: nome })).status).toBe(
      400,
    );
    expect(
      (await excluir(c, { motivo, confirmacao: "Outro nome" })).status,
    ).toBe(400);
    const comVoto = await excluir(c, { motivo, confirmacao: nome });
    expect(comVoto).toEqual({
      status: 400,
      corpo: {
        mensagem:
          "O empreendimento tem eleição com votos e não pode ser excluído.",
      },
    });

    await ler(
      postAnular(
        post(`${BASE}/votos/${votoId}/anular`, { motivo: "Conferência" }),
        noVoto(votoId),
      ),
    );
    expect((await excluir(c, { motivo, confirmacao: nome })).status).toBe(400);
    expect(await nomeDe(c)).toBe(nome);
  });

  it("sem voto, apaga tudo junto e o log fica, desligado da eleição", async () => {
    const c = await criarCenario();
    const nome = await nomeDe(c);
    if (!nome) throw new Error("cenário sem empreendimento");
    // Tentativa errada: grava situação e log na eleição, sem voto.
    await verificarDocumento({
      eleicaoId: c.eleicaoId,
      apartamentoId: c.apto.a102,
      documento: c.doc.estranho,
    });
    await entrarComo(c, "god");

    const r = await excluir(c, {
      motivo: "Importado no empreendimento errado",
      confirmacao: ` ${nome} `,
    });
    expect(r).toEqual({ status: 200, corpo: { ok: true } });

    const aptoIds = Object.values(c.apto);
    expect(await nomeDe(c)).toBeUndefined();
    expect(
      await db
        .select()
        .from(apartamento)
        .where(eq(apartamento.empreendimentoId, c.empreendimentoId)),
    ).toHaveLength(0);
    expect(
      await db
        .select()
        .from(comprador)
        .where(inArray(comprador.apartamentoId, aptoIds)),
    ).toHaveLength(0);
    expect(
      await db.select().from(eleicao).where(eq(eleicao.id, c.eleicaoId)),
    ).toHaveLength(0);
    expect(
      await db
        .select()
        .from(candidato)
        .where(eq(candidato.eleicaoId, c.eleicaoId)),
    ).toHaveLength(0);
    expect(
      await db
        .select()
        .from(situacaoApartamento)
        .where(eq(situacaoApartamento.eleicaoId, c.eleicaoId)),
    ).toHaveLength(0);

    const logs = await db
      .select()
      .from(logAuditoria)
      .where(
        inArray(logAuditoria.alvo, [
          `apartamento:${c.apto.a102}`,
          `empreendimento:${c.empreendimentoId}`,
        ]),
      );
    expect(logs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ acao: "documento.falha", eleicaoId: null }),
        expect.objectContaining({
          acao: "empreendimento.excluir",
          usuarioId: c.godId,
          motivo: "Importado no empreendimento errado",
          dados: { nome, apartamentos: 6, compradores: 7, eleicoes: 1 },
        }),
      ]),
    );

    // A exclusão aparece na auditoria, entre as ações de godmode.
    const auditoria = (
      await ler(getAuditoria(get(`${BASE}/auditoria?godmode=1`)))
    ).corpo;
    expect(
      auditoria.itens.find(
        (i: Corpo) => i.alvo === `empreendimento:${c.empreendimentoId}`,
      ),
    ).toMatchObject({ acao: "empreendimento.excluir", usuario: "God" });

    // Sem eleição, o log do eleitor não sai sozinho na limpeza do cenário.
    await db
      .delete(logAuditoria)
      .where(eq(logAuditoria.alvo, `apartamento:${c.apto.a102}`));
  });
});

describe("auditoria", () => {
  it("filtra por eleição, godmode e grupo, em páginas", async () => {
    const c = await criarCenario();
    const votoId = await votarPeloDocumento(c, c.apto.a101, c.doc.a101);
    await verificarDocumento({
      eleicaoId: c.eleicaoId,
      apartamentoId: c.apto.a102,
      documento: c.doc.estranho,
    });
    await entrarComo(c, "god");
    await mesa(c, { apartamentoIds: [c.apto.a401] });
    await ler(
      postAnular(
        post(`${BASE}/votos/${votoId}/anular`, { motivo: "Conferência" }),
        noVoto(votoId),
      ),
    );
    const auditoria = async (filtros: string) =>
      (
        await ler(
          getAuditoria(
            get(`${BASE}/auditoria?eleicaoId=${c.eleicaoId}&${filtros}`),
          ),
        )
      ).corpo;

    const god = await auditoria("godmode=1");
    expect(god.itens.map((i: Corpo) => i.acao)).toEqual([
      "voto.anular",
      "voto.mesa",
    ]);
    expect(god.itens.every((i: Corpo) => i.motivo && i.usuario === "God")).toBe(
      true,
    );

    const eleitor = await auditoria("grupo=documento");
    expect(eleitor.itens).toMatchObject([
      {
        acao: "documento.falha",
        usuario: null,
        detalhe: "Bloco 01, Ap 102 · 1 tentativa",
      },
    ]);

    const primeira = await auditoria("limite=1");
    expect(primeira.itens).toHaveLength(1);
    expect(primeira.proximo).toBe(primeira.itens[0].id);
    const segunda = await auditoria(`limite=1&antes=${primeira.proximo}`);
    expect(segunda.itens[0].id).toBeLessThan(primeira.itens[0].id);

    const invalido = await ler(getAuditoria(get(`${BASE}/auditoria?grupo=x`)));
    expect(invalido.status).toBe(400);
  });
});
