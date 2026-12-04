"use client";

// Passo 2 da importação de outra planilha: abas, linha do cabeçalho e a
// coluna de cada informação, com as primeiras linhas da aba para conferir.
import type { MapeamentoColunas } from "@/lib/importacao";
import { letraColuna } from "@/lib/colunas";
import { Botao } from "@/ui/botao";
import { Selo } from "@/ui/selo";

import estilos from "../../../admin.module.css";
import { Campo } from "../../../pecas";
import proprio from "./importar.module.css";

/** Aba lida na etapa `estrutura`, com as primeiras linhas. */
export type Aba = { nome: string; oculta: boolean; amostra: string[][] };

type Colunas = MapeamentoColunas["colunas"];
const CAMPOS: { chave: keyof Colunas; rotulo: string; opcional: boolean }[] = [
  { chave: "unidade", rotulo: "Unidade (Ap 101, Lote 12)", opcional: false },
  { chave: "comprador1", rotulo: "Comprador", opcional: false },
  { chave: "documento1", rotulo: "CPF ou CNPJ do comprador", opcional: false },
  { chave: "comprador2", rotulo: "Cônjuge", opcional: true },
  { chave: "documento2", rotulo: "CPF do cônjuge", opcional: true },
  { chave: "status", rotulo: "Status (informativo)", opcional: true },
];

export function Mapeamento({
  abas,
  mapa,
  aoMudar,
  aoVerPrevia,
  carregando,
}: {
  abas: Aba[];
  mapa: MapeamentoColunas;
  aoMudar: (m: MapeamentoColunas) => void;
  aoVerPrevia: () => void;
  carregando: boolean;
}) {
  const primeira = abas.find((a) => mapa.abas.includes(a.nome)) ?? abas[0];
  const cabecalho =
    mapa.linhaCabecalho > 0
      ? (primeira?.amostra[mapa.linhaCabecalho - 1] ?? [])
      : [];
  const totalColunas = Math.max(
    1,
    ...abas.flatMap((a) => a.amostra.map((l) => l.length)),
  );
  const opcoes = Array.from({ length: totalColunas }, (_, i) => (
    <option key={i} value={i}>
      {letraColuna(i)}
      {cabecalho[i] ? ` · ${cabecalho[i]}` : ""}
    </option>
  ));
  const mudarColuna = (chave: keyof Colunas, valor: string) =>
    aoMudar({
      ...mapa,
      colunas: {
        ...mapa.colunas,
        [chave]: valor === "" ? null : Number(valor),
      },
    });

  return (
    <section className={estilos.cartao}>
      <h2 className={estilos.cartaoTitulo}>2. Colunas</h2>
      <fieldset className={proprio.abas}>
        <legend className={estilos.rotuloCampo}>Abas a importar</legend>
        {abas.map((a) => (
          <label key={a.nome} className={estilos.marcar}>
            <input
              type="checkbox"
              checked={mapa.abas.includes(a.nome)}
              onChange={(e) =>
                aoMudar({
                  ...mapa,
                  abas: e.target.checked
                    ? [...mapa.abas, a.nome]
                    : mapa.abas.filter((n) => n !== a.nome),
                })
              }
            />
            {a.nome}
            {a.oculta && <Selo>Oculta</Selo>}
          </label>
        ))}
      </fieldset>
      <div className={estilos.grade3}>
        <Campo
          rotulo="Linha do cabeçalho"
          dica="Os dados começam na linha seguinte. 0: sem cabeçalho."
        >
          <input
            className={estilos.controle}
            type="number"
            min={0}
            max={100}
            value={mapa.linhaCabecalho}
            onChange={(e) =>
              aoMudar({
                ...mapa,
                linhaCabecalho: Math.max(
                  0,
                  Math.min(100, Number(e.target.value) || 0),
                ),
              })
            }
          />
        </Campo>
        <Campo rotulo="Bloco ou quadra">
          <select
            className={estilos.controle}
            value={mapa.colunas.bloco ?? ""}
            onChange={(e) => mudarColuna("bloco", e.target.value)}
          >
            <option value="">Nome da aba</option>
            {opcoes}
          </select>
        </Campo>
        {CAMPOS.map((c) => (
          <Campo key={c.chave} rotulo={c.rotulo}>
            <select
              className={estilos.controle}
              value={mapa.colunas[c.chave] ?? ""}
              onChange={(e) => mudarColuna(c.chave, e.target.value)}
            >
              {c.opcional && <option value="">Não tem</option>}
              {opcoes}
            </select>
          </Campo>
        ))}
      </div>
      {primeira && (
        <AmostraAba
          aba={primeira}
          totalColunas={totalColunas}
          linhaCabecalho={mapa.linhaCabecalho}
        />
      )}
      <div className={estilos.acoes}>
        <Botao
          disabled={mapa.abas.length === 0}
          carregando={carregando}
          onClick={aoVerPrevia}
        >
          Ver prévia
        </Botao>
      </div>
    </section>
  );
}

/** As primeiras linhas da aba, com a linha do cabeçalho marcada. */
function AmostraAba({
  aba,
  totalColunas,
  linhaCabecalho,
}: {
  aba: Aba;
  totalColunas: number;
  linhaCabecalho: number;
}) {
  return (
    <div className={proprio.amostraCaixa}>
      <p className={estilos.linhaMeta}>{aba.nome}: primeiras linhas</p>
      <div className={proprio.rolagem}>
        <table className={proprio.amostra}>
          <thead>
            <tr>
              <th />
              {Array.from({ length: totalColunas }, (_, i) => (
                <th key={i}>{letraColuna(i)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {aba.amostra.map((linha, i) => (
              <tr
                key={i}
                className={
                  i + 1 === linhaCabecalho ? proprio.linhaCabecalho : ""
                }
              >
                <th>{i + 1}</th>
                {Array.from({ length: totalColunas }, (_, j) => (
                  <td key={j}>{linha[j] ?? ""}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
