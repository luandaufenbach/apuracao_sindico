"use client";

import { useDeferredValue, useState } from "react";

import { agrupar } from "@/lib/agrupar";
import type { ApartamentoCadastro } from "@/lib/cadastro";
import {
  concordar,
  deduzirVocabulario,
  genero,
  maiuscula,
  quantidade,
} from "@/lib/vocabulario";
import { Botao } from "@/ui/botao";
import { Icone } from "@/ui/icone";
import { Selo } from "@/ui/selo";

import estilos from "../../admin.module.css";
import { pontuarDocumento } from "../../formato";
import { type Edicao, EditarApartamento } from "./editar-apartamento";
import proprio from "./empreendimento.module.css";

const novaEdicao = (bloco = ""): Edicao => ({
  bloco,
  numero: "",
  rotulo: "",
  compradores: [{ nome: "", documento: "" }],
});

export function Apartamentos({
  empreendimentoId,
  apartamentos,
}: {
  empreendimentoId: number;
  apartamentos: ApartamentoCadastro[];
}) {
  const [busca, setBusca] = useState("");
  const termo = useDeferredValue(busca.trim().toLowerCase());
  const [edicao, setEdicao] = useState<Edicao | null>(null);
  const vocabulario = deduzirVocabulario(apartamentos);
  const { unidade } = vocabulario;

  const filtrados = termo
    ? apartamentos.filter((a) =>
        [
          a.bloco,
          a.rotulo,
          ...a.compradores.flatMap((c) => [c.nome, c.documento ?? ""]),
        ].some(
          (t) =>
            t.toLowerCase().includes(termo.replace(/[.\-/]/g, "")) ||
            t.toLowerCase().includes(termo),
        ),
      )
    : apartamentos;
  const blocos = agrupar(filtrados, (a) => a.bloco);

  return (
    <section className={estilos.cartao}>
      <div className={estilos.cartaoCabeca}>
        <h2 className={estilos.cartaoTitulo}>{maiuscula(unidade.plural)}</h2>
        <Botao
          variante="contorno"
          tamanho="p"
          iconeEsquerda="plus"
          onClick={() =>
            setEdicao(novaEdicao(apartamentos.at(-1)?.bloco ?? "Bloco 01"))
          }
        >
          {concordar(unidade, "Novo")} {unidade.singular}
        </Botao>
      </div>
      {apartamentos.length > 0 && (
        <label className={proprio.busca}>
          <Icone nome="search" tamanho={16} />
          <input
            className={`${estilos.controle} ${proprio.buscaCampo}`}
            type="search"
            placeholder={`Buscar por ${unidade.singular}, nome ou documento`}
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            aria-label={`Buscar ${unidade.singular}`}
          />
        </label>
      )}

      {apartamentos.length === 0 && (
        <p className={estilos.vazio}>
          Sem {unidade.plural}. Importe a planilha ou cadastre{" "}
          {genero(unidade, "um por um", "uma por uma")}.
        </p>
      )}
      {apartamentos.length > 0 && filtrados.length === 0 && (
        <p className={estilos.vazio}>Nada encontrado para “{busca}”.</p>
      )}

      {[...blocos].map(([bloco, aptos]) => (
        <div key={bloco} className={proprio.bloco}>
          <h3 className={proprio.blocoTitulo}>
            {bloco} <span>{quantidade(aptos.length, unidade)}</span>
          </h3>
          <div className={estilos.lista}>
            {aptos.map((a) => {
              const soMesa = !a.compradores.some((c) => c.documento);
              return (
                <div key={a.id} className={estilos.linha}>
                  <div className={proprio.rotulo}>{a.rotulo}</div>
                  <div className={estilos.linhaPrincipal}>
                    {a.compradores.length === 0 && (
                      <span className={estilos.linhaMeta}>Sem comprador</span>
                    )}
                    {a.compradores.map((c) => (
                      <span key={c.id} className={proprio.comprador}>
                        <span>{c.nome}</span>
                        <span className={estilos.linhaMeta}>
                          {c.documento
                            ? pontuarDocumento(c.documento)
                            : "sem documento"}
                        </span>
                      </span>
                    ))}
                  </div>
                  {soMesa && <Selo tom="aviso">Só pela mesa</Selo>}
                  <Botao
                    variante="fantasma"
                    tamanho="p"
                    onClick={() =>
                      setEdicao({
                        id: a.id,
                        bloco: a.bloco,
                        numero: a.numero,
                        rotulo: a.rotulo,
                        compradores: a.compradores.map((c) => ({
                          id: c.id,
                          nome: c.nome,
                          documento: pontuarDocumento(c.documento),
                        })),
                      })
                    }
                  >
                    Editar
                  </Botao>
                </div>
              );
            })}
          </div>
        </div>
      ))}

      {edicao && (
        <EditarApartamento
          vocabulario={vocabulario}
          key={edicao.id ?? "novo"}
          empreendimentoId={empreendimentoId}
          inicial={edicao}
          aoFechar={() => setEdicao(null)}
        />
      )}
    </section>
  );
}
