// Importação de CSV com mapeamento manual de colunas, e a gravação da
// importação no cadastro.
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { apartamento, comprador, empreendimento } from "@/db/schema";
import { EntradaInvalida } from "@/lib/erros";
import {
  analisarPlanilha,
  gravarImportacao,
  lerArquivo,
  lerCsv,
  letraColuna,
} from "@/lib/importacao";

import {
  criarCenario,
  limparCenarios,
  registrarEmpreendimento,
} from "./cenario";
import { previaControleVendas } from "./planilhas-de-teste";

afterAll(limparCenarios);

describe("CSV e mapeamento manual", () => {
  it("lê CSV com ; , aspas e Windows-1252", async () => {
    expect(lerCsv('a;"b;c";"d ""e"""\r\n1;2;3')).toEqual([
      ["a", "b;c", 'd "e"'],
      ["1", "2", "3"],
    ]);
    expect(lerCsv("x,y\n1,2\n")).toEqual([
      ["x", "y"],
      ["1", "2"],
    ]);
    // "Cônjuge" em Windows-1252: o ô é o byte 0xF4.
    const latin1 = new Uint8Array([
      ...new TextEncoder().encode("C"),
      0xf4,
      ...new TextEncoder().encode("njuge;x"),
    ]);
    const planilha = await lerArquivo("a.csv", latin1);
    expect(planilha.abas[0].linhas[0]).toEqual(["Cônjuge", "x"]);
  });

  it("usa as colunas escolhidas, com bloco de uma coluna", async () => {
    const csv = [
      "Torre;Apto;Proprietário;Documento",
      "Torre A;101;Fulano de Tal;529.982.247-25",
      "Torre A;102;Empresa Fictícia;11.222.333/0001-81",
      "Torre B;101;Sem Documento;",
      ";;;",
    ].join("\n");
    const planilha = await lerArquivo(
      "torres.csv",
      new TextEncoder().encode(csv),
    );
    const p = analisarPlanilha(planilha, {
      modelo: "manual",
      mapeamento: {
        linhaCabecalho: 1,
        abas: ["torres"],
        colunas: {
          bloco: 0,
          unidade: 1,
          status: null,
          comprador1: 2,
          documento1: 3,
          comprador2: null,
          documento2: null,
        },
      },
    });
    expect(p.apartamentos.map((a) => [a.bloco, a.numero, a.soMesa])).toEqual([
      ["Torre A", "101", false],
      ["Torre A", "102", false],
      ["Torre B", "101", true],
    ]);
    expect(p.resumo).toMatchObject({ porCpf: 1, porCnpj: 1, soMesa: 1 });
  });

  it("apartamento repetido vira erro na prévia", async () => {
    const planilha = await lerArquivo(
      "r.csv",
      new TextEncoder().encode("Bloco;Ap;Nome;CPF\nB1;101;A;\nB1;Ap 101;B;\n"),
    );
    const p = analisarPlanilha(planilha, {
      modelo: "manual",
      mapeamento: {
        linhaCabecalho: 1,
        abas: ["r"],
        colunas: {
          bloco: 0,
          unidade: 1,
          status: null,
          comprador1: 2,
          documento1: 3,
          comprador2: null,
          documento2: null,
        },
      },
    });
    expect(p.apartamentos).toHaveLength(1);
    expect(p.erros[0].motivo).toMatch(/repetido/);
  });

  it("recusa arquivo que não é .xlsx nem .csv", async () => {
    await expect(
      lerArquivo("planilha.pdf", new Uint8Array([1, 2, 3])),
    ).rejects.toBeInstanceOf(EntradaInvalida);
  });

  it("letraColuna", () => {
    expect([0, 5, 25, 26, 27].map(letraColuna)).toEqual([
      "A",
      "F",
      "Z",
      "AA",
      "AB",
    ]);
  });
});

describe("gravar a importação", () => {
  it("cria os 48 apartamentos e reimportar atualiza sem duplicar", async () => {
    const c = await criarCenario();
    const [emp] = await db
      .insert(empreendimento)
      .values({ nome: "Importação de teste" })
      .returning({ id: empreendimento.id });
    registrarEmpreendimento(emp.id);
    const previa = await previaControleVendas();

    const primeira = await gravarImportacao({
      empreendimentoId: emp.id,
      usuarioId: c.operadorId,
      previa,
      arquivo: "controle.xlsx",
    });
    expect(primeira).toMatchObject({ novos: 48, atualizados: 0 });

    const segunda = await gravarImportacao({
      empreendimentoId: emp.id,
      usuarioId: c.operadorId,
      previa,
      arquivo: "controle.xlsx",
    });
    expect(segunda).toMatchObject({ novos: 0, atualizados: 48 });

    const aptos = await db
      .select({ id: apartamento.id, rotulo: apartamento.rotulo })
      .from(apartamento)
      .where(eq(apartamento.empreendimentoId, emp.id));
    expect(aptos).toHaveLength(48);
    const compradores = await db
      .select({ documento: comprador.documento })
      .from(comprador)
      .innerJoin(apartamento, eq(apartamento.id, comprador.apartamentoId))
      .where(eq(apartamento.empreendimentoId, emp.id));
    expect(compradores).toHaveLength(
      previa.apartamentos.reduce((n, a) => n + a.compradores.length, 0),
    );
  });

  it("recusa importar com votação aberta no empreendimento", async () => {
    const c = await criarCenario("aberta");
    await expect(
      gravarImportacao({
        empreendimentoId: c.empreendimentoId,
        usuarioId: c.operadorId,
        previa: await previaControleVendas(),
        arquivo: "controle.xlsx",
      }),
    ).rejects.toThrow(/votação aberta/);
  });
});
