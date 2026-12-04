// Testes de integração das rotas do godmode: papel conferido no servidor nas
// rotas e nas páginas, e usuários do painel. O cookie da sessão fica num pote
// em memória no lugar do `cookies()` do Next.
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

import { GET as getAuditoria } from "@/app/api/admin/auditoria/route";
import { POST as postReabrir } from "@/app/api/admin/eleicoes/[id]/reabrir/route";
import { POST as postMesa } from "@/app/api/admin/eleicoes/[id]/voto-mesa/route";
import { GET as getVotos } from "@/app/api/admin/eleicoes/[id]/votos/route";
import { GET as getPorDocumento } from "@/app/api/admin/eleicoes/[id]/votos-por-documento/route";
import { POST as postExcluir } from "@/app/api/admin/empreendimentos/[id]/excluir/route";
import { GET as getEleicoes } from "@/app/api/admin/eleicoes/route";
import { POST as postLogin } from "@/app/api/admin/login/route";
import { POST as postDesativar } from "@/app/api/admin/usuarios/[id]/desativar/route";
import {
  GET as getUsuarios,
  POST as postUsuario,
} from "@/app/api/admin/usuarios/route";
import { POST as postAnular } from "@/app/api/admin/votos/[id]/anular/route";
import { POST as postMover } from "@/app/api/admin/votos/[id]/mover/route";
import { db } from "@/db";
import {
  eleicao,
  empreendimento,
  logAuditoria,
  usuarioAdmin,
  voto,
} from "@/db/schema";
import { exigirUsuarioPagina } from "@/lib/auth";

import { criarCenario, limparCenarios, registrarUsuario } from "./cenario";
import {
  BASE,
  type Corpo,
  entrarComo,
  get,
  ler,
  naEleicao,
  noVoto,
  params,
  post,
  relatorio,
  votarPeloDocumento,
  votosValidos,
} from "./chamadas-god";

afterAll(limparCenarios);
beforeEach(() => pote.clear());

describe("papel god conferido no servidor", () => {
  it("operador recebe 403 em todas as rotas god e nada muda", async () => {
    const c = await criarCenario();
    const votoId = await votarPeloDocumento(c, c.apto.a101, c.doc.a101);
    await entrarComo(c, "operador");
    const motivo = { motivo: "Tentativa do operador" };
    const e = `${BASE}/eleicoes/${c.eleicaoId}`;

    const respostas = await Promise.all([
      ler(
        postMesa(
          post(`${e}/voto-mesa`, {
            apartamentoIds: [c.apto.a401],
            candidatoId: c.candidatos[0],
            nome: "Alguém",
            documento: c.doc.estranho,
            ...motivo,
          }),
          naEleicao(c),
        ),
      ),
      ler(getPorDocumento(get(`${e}/votos-por-documento`), naEleicao(c))),
      ler(
        getVotos(get(`${e}/votos?apartamentoId=${c.apto.a101}`), naEleicao(c)),
      ),
      ler(postReabrir(post(`${e}/reabrir`, motivo), naEleicao(c))),
      ler(
        postExcluir(
          post(`${BASE}/empreendimentos/${c.empreendimentoId}/excluir`, {
            ...motivo,
            confirmacao: `x`,
          }),
          params({ id: String(c.empreendimentoId) }),
        ),
      ),
      ler(
        postAnular(
          post(`${BASE}/votos/${votoId}/anular`, motivo),
          noVoto(votoId),
        ),
      ),
      ler(
        postMover(
          post(`${BASE}/votos/${votoId}/mover`, {
            apartamentoDestinoId: c.apto.a401,
            ...motivo,
          }),
          noVoto(votoId),
        ),
      ),
      ler(getAuditoria(get(`${BASE}/auditoria?eleicaoId=${c.eleicaoId}`))),
      ler(getUsuarios(get(`${BASE}/usuarios`))),
      ler(
        postUsuario(
          post(`${BASE}/usuarios`, {
            nome: "Intruso",
            email: `intruso-${c.eleicaoId}@teste.test`,
            senha: "senha-longa-123",
            papel: "god",
            ...motivo,
          }),
        ),
      ),
      ler(
        postDesativar(
          post(`${BASE}/usuarios/${c.godId}/desativar`, motivo),
          params({ id: String(c.godId) }),
        ),
      ),
    ]);
    expect(respostas.map((r) => r.status)).toEqual(
      Array(respostas.length).fill(403),
    );
    // Nenhuma resposta vaza candidato ou documento.
    expect(JSON.stringify(respostas)).not.toMatch(/Candidato A|Candidato B/);

    const [v] = await db.select().from(voto).where(eq(voto.id, votoId));
    expect(v).toMatchObject({ status: "valido", apartamentoId: c.apto.a101 });
    expect(await votosValidos(c, c.apto.a401)).toHaveLength(0);
    const [god] = await db
      .select({ ativo: usuarioAdmin.ativo })
      .from(usuarioAdmin)
      .where(eq(usuarioAdmin.id, c.godId));
    expect(god.ativo).toBe(true);
    const intruso = await db
      .select()
      .from(usuarioAdmin)
      .where(eq(usuarioAdmin.email, `intruso-${c.eleicaoId}@teste.test`));
    expect(intruso).toHaveLength(0);
    expect(
      await db
        .select()
        .from(empreendimento)
        .where(eq(empreendimento.id, c.empreendimentoId)),
    ).toHaveLength(1);
  });

  it("sem sessão, as rotas god respondem 401", async () => {
    const c = await criarCenario();
    const r = await ler(
      getPorDocumento(
        get(`${BASE}/eleicoes/${c.eleicaoId}/votos-por-documento`),
        naEleicao(c),
      ),
    );
    expect(r.status).toBe(401);
  });
});

describe("páginas do godmode", () => {
  it("operador recebe 404 nas páginas que exigem god", async () => {
    const c = await criarCenario();
    await entrarComo(c, "operador");
    // A página do godmode e a de usuários abrem com exigirUsuarioPagina(["god"]).
    await expect(exigirUsuarioPagina(["god"])).rejects.toMatchObject({
      digest: "NEXT_HTTP_ERROR_FALLBACK;404",
    });
    pote.clear();
    await entrarComo(c, "god");
    await expect(exigirUsuarioPagina(["god"])).resolves.toMatchObject({
      id: c.godId,
      papel: "god",
    });
  });
});

describe("usuários do painel", () => {
  it("god cria e desativa com motivo; desativado perde o acesso", async () => {
    const c = await criarCenario();
    // Votação aberta há um minuto: ações de usuário entram no relatório.
    await db
      .update(eleicao)
      .set({ abertaEm: new Date(Date.now() - 60_000) })
      .where(eq(eleicao.id, c.eleicaoId));
    await entrarComo(c, "god");
    const email = `mesa-${c.eleicaoId}@teste.test`;
    const novo = {
      nome: "Mesa 2",
      email: `  ${email.toUpperCase()} `,
      senha: "senha-da-mesa-2",
      papel: "operador",
      motivo: "Segundo tablet na mesa",
    };

    for (const errado of [
      { ...novo, motivo: "" },
      { ...novo, senha: "curta" },
      { ...novo, papel: "admin" },
      { ...novo, email: "sem-arroba" },
    ]) {
      expect(
        (await ler(postUsuario(post(`${BASE}/usuarios`, errado)))).status,
      ).toBe(400);
    }

    const criado = await ler(postUsuario(post(`${BASE}/usuarios`, novo)));
    expect(criado.status).toBe(200);
    const id = criado.corpo.id as number;
    registrarUsuario(id);
    expect(
      (await ler(postUsuario(post(`${BASE}/usuarios`, novo)))).corpo.mensagem,
    ).toBe("Já existe um usuário com este e-mail.");

    const lista = await ler(getUsuarios(get(`${BASE}/usuarios`)));
    expect(lista.corpo.usuarios).toContainEqual({
      id,
      nome: "Mesa 2",
      email,
      papel: "operador",
      ativo: true,
    });
    // A senha nunca sai da API.
    expect(JSON.stringify(lista.corpo)).not.toMatch(/senha/i);

    const desativar = (alvo: number, motivo = "Tablet devolvido") =>
      ler(
        postDesativar(
          post(`${BASE}/usuarios/${alvo}/desativar`, { motivo }),
          params({ id: String(alvo) }),
        ),
      );
    expect((await desativar(c.godId)).status).toBe(400);
    expect((await desativar(id, " ")).status).toBe(400);

    // O novo usuário entra e usa o painel.
    pote.clear();
    expect(
      (
        await ler(
          postLogin(post(`${BASE}/login`, { email, senha: novo.senha })),
        )
      ).status,
    ).toBe(200);
    expect((await ler(getEleicoes(get(`${BASE}/eleicoes`)))).status).toBe(200);
    const sessaoDoNovo = new Map(pote);

    await entrarComo(c, "god");
    expect((await desativar(id)).status).toBe(200);
    expect((await desativar(id)).status).toBe(400);

    // A sessão aberta cai na hora e o login não entra mais.
    pote.clear();
    for (const [k, v] of sessaoDoNovo) pote.set(k, v);
    expect((await ler(getEleicoes(get(`${BASE}/eleicoes`)))).status).toBe(401);
    expect(
      (
        await ler(
          postLogin(post(`${BASE}/login`, { email, senha: novo.senha })),
        )
      ).status,
    ).toBe(401);

    const logs = await db
      .select({ acao: logAuditoria.acao, motivo: logAuditoria.motivo })
      .from(logAuditoria)
      .where(eq(logAuditoria.alvo, `usuario:${id}`))
      .orderBy(logAuditoria.id);
    expect(logs).toEqual([
      { acao: "usuario.criar", motivo: "Segundo tablet na mesa" },
      { acao: "usuario.desativar", motivo: "Tablet devolvido" },
    ]);

    // O banco é compartilhado: outras ações de usuário no mesmo minuto também
    // entrariam, por isso o filtro pelo alvo.
    await entrarComo(c, "god");
    const acoes = (await relatorio(c)).acoesGod as Corpo[];
    expect(acoes.filter((a) => a.alvo === `usuario:${id}`)).toMatchObject([
      {
        acao: "usuario.criar",
        motivo: "Segundo tablet na mesa",
        detalhe: "Mesa 2 (operador)",
      },
      { acao: "usuario.desativar", motivo: "Tablet devolvido" },
    ]);
  });
});
