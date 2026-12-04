// Vocabulário deduzido dos dados: apartamento e bloco, lote e quadra, ou o
// padrão (unidade e bloco) quando os rótulos não dizem o tipo.
import { describe, expect, it } from "vitest";

import {
  concordar,
  deduzirVocabulario,
  genero,
  maiuscula,
  quantidade,
  rotuloCurto,
  VOCABULARIO_PADRAO,
} from "@/lib/vocabulario";

const nomes = (v: ReturnType<typeof deduzirVocabulario>) => [
  v.unidade.singular,
  v.grupo.singular,
];

describe("deduzirVocabulario", () => {
  it("prédio: Ap e Bloco", () => {
    const v = deduzirVocabulario([
      { bloco: "Bloco 01", rotulo: "Ap 101" },
      { bloco: "Bloco 01", rotulo: "Ap 102 PCD" },
      { bloco: "Bloco 02", rotulo: "Apto. 201" },
    ]);
    expect(nomes(v)).toEqual(["apartamento", "bloco"]);
  });

  it("loteamento: Lote e Quadra, em qualquer caixa", () => {
    const v = deduzirVocabulario([
      { bloco: "Quadra A", rotulo: "LOTE Nº 01" },
      { bloco: "Quadra B", rotulo: "Lote 02" },
    ]);
    expect(nomes(v)).toEqual(["lote", "quadra"]);
    expect(v.grupo.feminino).toBe(true);
    expect(v.unidade.feminino).toBe(false);
  });

  it("casas em torres e rótulo só com número", () => {
    expect(
      nomes(
        deduzirVocabulario([
          { bloco: "Torre 1", rotulo: "Casa 3" },
          { bloco: "Torre 1", rotulo: "Casa 4" },
        ]),
      ),
    ).toEqual(["casa", "torre"]);
    expect(
      nomes(deduzirVocabulario([{ bloco: "Ala Norte", rotulo: "101" }])),
    ).toEqual(["unidade", "ala"]);
  });

  it("dados misturados ou vazios ficam no padrão", () => {
    expect(
      nomes(
        deduzirVocabulario([
          { bloco: "A", rotulo: "Casa 1" },
          { bloco: "B", rotulo: "Lote 2" },
        ]),
      ),
    ).toEqual(["unidade", "bloco"]);
    expect(deduzirVocabulario([])).toBe(VOCABULARIO_PADRAO);
  });
});

describe("textos", () => {
  const { unidade, grupo } = deduzirVocabulario([
    { bloco: "Quadra A", rotulo: "Lote 1" },
  ]);

  it("concordância, maiúscula e quantidade", () => {
    expect(`${genero(unidade, "Este", "Esta")} ${unidade.singular}`).toBe(
      "Este lote",
    );
    expect(`${genero(grupo, "Este", "Esta")} ${grupo.singular}`).toBe(
      "Esta quadra",
    );
    expect(maiuscula(VOCABULARIO_PADRAO.unidade.plural)).toBe("Unidades");
    expect([concordar(grupo, "bloqueado"), concordar(grupo, "todos")]).toEqual([
      "bloqueada",
      "todas",
    ]);
    expect(concordar(unidade, "bloqueado")).toBe("bloqueado");
    expect([quantidade(1, unidade), quantidade(3, unidade)]).toEqual([
      "1 lote",
      "3 lotes",
    ]);
  });

  it("rotuloCurto tira o tipo e deixa o número", () => {
    expect(
      [
        "LOTE Nº 12",
        "Ap 502 PCD",
        "Lote 01",
        "Casa 3A",
        "101",
        "Cobertura",
      ].map(rotuloCurto),
    ).toEqual(["12", "502 PCD", "01", "3A", "101", "Cobertura"]);
  });
});
