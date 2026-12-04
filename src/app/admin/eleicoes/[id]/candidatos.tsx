"use client";

import { useState } from "react";

import type { StatusEleicao } from "@/lib/eleicoes";
import type { Termo } from "@/lib/vocabulario";
import { Botao } from "@/ui/botao";
import { FotoCandidato } from "@/ui/foto-candidato";

import estilos from "../../admin.module.css";
import { type Edicao, EditarCandidato } from "./editar-candidato";
import proprio from "./eleicao.module.css";

type Candidato = {
  id: number;
  nome: string;
  apartamentoId: number | null;
  bloco: string | null;
  rotulo: string | null;
  foto: string | null;
  proposta: string | null;
  ordem: number;
};

export function Candidatos({
  eleicaoId,
  status,
  candidatos,
  apartamentos,
  unidade,
}: {
  eleicaoId: number;
  status: StatusEleicao;
  candidatos: Candidato[];
  apartamentos: { id: number; nome: string }[];
  /** Como o empreendimento chama as unidades (apartamento, lote...). */
  unidade: Termo;
}) {
  const [edicao, setEdicao] = useState<Edicao | null>(null);
  const rascunho = status === "rascunho";
  const editavel = rascunho || status === "aberta";

  return (
    <section className={estilos.cartao}>
      <div className={estilos.cartaoCabeca}>
        <h2 className={estilos.cartaoTitulo}>Candidatos</h2>
        {rascunho && (
          <Botao
            variante="contorno"
            tamanho="p"
            iconeEsquerda="plus"
            onClick={() =>
              setEdicao({
                nome: "",
                apartamentoId: null,
                foto: null,
                proposta: "",
                ordem: (candidatos.at(-1)?.ordem ?? 0) + 1,
              })
            }
          >
            Novo candidato
          </Botao>
        )}
      </div>
      {!rascunho && (
        <p className={estilos.texto}>
          {editavel
            ? "Com a votação aberta, dá para corrigir nome, foto e proposta, mas não incluir nem tirar candidatos."
            : "Depois de encerrada, os candidatos não mudam."}
        </p>
      )}
      {candidatos.length === 0 ? (
        <p className={estilos.vazio}>Nenhum candidato ainda.</p>
      ) : (
        <div className={estilos.lista}>
          {candidatos.map((c) => (
            <div key={c.id} className={`${estilos.linha} ${proprio.candidato}`}>
              <FotoCandidato
                candidato={c}
                classeFoto={proprio.foto}
                classeIniciais={proprio.iniciais}
              />
              <div className={estilos.linhaPrincipal}>
                <span className={estilos.linhaTitulo}>{c.nome}</span>
                <span className={estilos.linhaMeta}>
                  Nº {c.ordem}
                  {c.rotulo && ` · ${c.bloco}, ${c.rotulo}`}
                </span>
                {c.proposta && (
                  <span className={proprio.proposta}>{c.proposta}</span>
                )}
              </div>
              {editavel && (
                <Botao
                  variante="fantasma"
                  tamanho="p"
                  onClick={() =>
                    setEdicao({
                      id: c.id,
                      nome: c.nome,
                      apartamentoId: c.apartamentoId,
                      foto: c.foto,
                      proposta: c.proposta ?? "",
                      ordem: c.ordem,
                    })
                  }
                >
                  Editar
                </Botao>
              )}
            </div>
          ))}
        </div>
      )}
      {edicao && (
        <EditarCandidato
          key={edicao.id ?? "novo"}
          eleicaoId={eleicaoId}
          inicial={edicao}
          podeRemover={rascunho}
          apartamentos={apartamentos}
          unidade={unidade}
          aoFechar={() => setEdicao(null)}
        />
      )}
    </section>
  );
}
