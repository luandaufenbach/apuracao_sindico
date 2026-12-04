"use client";

// Escolha das unidades sem voto para o voto pela mesa, com filtro por
// situação e seleção em lote.
import { type Dispatch, type SetStateAction, useState } from "react";

import { agrupar } from "@/lib/agrupar";
import { concordar, genero, maiuscula, type Termo } from "@/lib/vocabulario";
import { Botao } from "@/ui/botao";
import { Icone } from "@/ui/icone";
import { useVocabulario } from "@/ui/vocabulario";

import estilos from "../../../admin.module.css";
import { rotuloCurto } from "../../../formato";
import proprio from "./god.module.css";
import { type ApartamentoGod, nomeApto } from "./tipos";

type Filtro = "mesa" | "bloqueados" | "todos";
const FILTROS: { valor: Filtro; rotulo: string }[] = [
  { valor: "mesa", rotulo: "só pela mesa" },
  { valor: "bloqueados", rotulo: "bloqueados" },
  { valor: "todos", rotulo: "todos sem voto" },
];
const passa = (a: ApartamentoGod, f: Filtro) =>
  f === "todos" || (f === "mesa" ? a.soMesa : a.bloqueado);

// Filtros e contagens concordam com a unidade: `Bloqueadas`, `Todas sem voto`.
export const nomeFiltro = (rotulo: string, unidade: Termo) =>
  maiuscula(rotulo.replace(/^S+/, (p) => concordar(unidade, p)));

export function SelecaoApartamentos({
  idCabine,
  livres,
  selecionados,
  setSelecionados,
}: {
  idCabine: string;
  /** Unidades sem voto. */
  livres: ApartamentoGod[];
  selecionados: ReadonlySet<number>;
  setSelecionados: Dispatch<SetStateAction<ReadonlySet<number>>>;
}) {
  const { unidade } = useVocabulario();
  const [filtro, setFiltro] = useState<Filtro>("mesa");
  const visiveis = livres.filter((a) => passa(a, filtro));

  function alternar(id: number) {
    setSelecionados((s) => {
      const novo = new Set(s);
      if (!novo.delete(id)) novo.add(id);
      return novo;
    });
  }

  return (
    <section className={estilos.cartao} aria-labelledby={`${idCabine}-aptos`}>
      <div className={estilos.cartaoCabeca}>
        <h2 id={`${idCabine}-aptos`} className={estilos.cartaoTitulo}>
          {maiuscula(unidade.plural)} sem voto
        </h2>
        <div className={proprio.segmentado} role="group" aria-label="Mostrar">
          {FILTROS.map((f) => (
            <button
              key={f.valor}
              type="button"
              aria-pressed={filtro === f.valor}
              onClick={() => setFiltro(f.valor)}
            >
              {nomeFiltro(f.rotulo, unidade)}
              <span>{livres.filter((a) => passa(a, f.valor)).length}</span>
            </button>
          ))}
        </div>
      </div>
      {visiveis.length === 0 ? (
        <p className={estilos.vazio}>
          {filtro === "mesa"
            ? `${genero(unidade, "Nenhum", "Nenhuma")} ${unidade.singular} só pela mesa sem voto.`
            : filtro === "bloqueados"
              ? `${genero(unidade, "Nenhum", "Nenhuma")} ${unidade.singular} ${concordar(unidade, "bloqueado")}.`
              : `${maiuscula(concordar(unidade, "todos"))} ${genero(unidade, "os", "as")} ${unidade.plural} já votaram.`}
        </p>
      ) : (
        <>
          <div className={proprio.acoesSelecao}>
            <Botao
              variante="contorno"
              tamanho="p"
              onClick={() =>
                setSelecionados(
                  (s) => new Set([...s, ...visiveis.map((a) => a.id)]),
                )
              }
            >
              Marcar os {visiveis.length}
            </Botao>
            {selecionados.size > 0 && (
              <Botao
                variante="fantasma"
                tamanho="p"
                onClick={() => setSelecionados(new Set())}
              >
                Limpar seleção
              </Botao>
            )}
          </div>
          {[...agrupar(visiveis, (a) => a.bloco)].map(([bloco, aptos]) => (
            <div key={bloco} className={proprio.bloco}>
              <h3 className={proprio.blocoTitulo}>{bloco}</h3>
              <div className={proprio.grade}>
                {aptos.map((a) => {
                  const marcado = selecionados.has(a.id);
                  return (
                    <button
                      key={a.id}
                      type="button"
                      className={proprio.apto}
                      aria-pressed={marcado}
                      aria-label={`${nomeApto(a)}${a.bloqueado ? `, ${concordar(unidade, "bloqueado")}` : ""}${a.soMesa ? ", só pela mesa" : ""}`}
                      onClick={() => alternar(a.id)}
                    >
                      {marcado && <Icone nome="check" tamanho={12} traco={2} />}
                      <span className={proprio.aptoTexto}>
                        {rotuloCurto(a.rotulo)}
                      </span>
                      {a.bloqueado && !marcado && (
                        <Icone nome="lock" tamanho={12} traco={2} />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </>
      )}
    </section>
  );
}
