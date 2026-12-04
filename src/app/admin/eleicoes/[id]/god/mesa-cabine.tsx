"use client";

// A cabine do voto pela mesa: ocupa a tela do tablet, mostra os candidatos e,
// depois do voto, os comprovantes. A confirmação é outro diálogo por cima.
import { type RefObject, useEffect, useRef, useState } from "react";

import { concordar, genero, maiuscula } from "@/lib/vocabulario";
import { Botao } from "@/ui/botao";
import { Dialogo } from "@/ui/dialogo";
import { FotoCandidato } from "@/ui/foto-candidato";
import { Icone } from "@/ui/icone";
import { useVocabulario } from "@/ui/vocabulario";

import estilos from "../../../admin.module.css";
import { contar, hora } from "../../../formato";
import { Alerta } from "../../../pecas";
import proprio from "./god.module.css";
import { nomeFiltro } from "./mesa-selecao";
import type { ApartamentoGod, CandidatoGod } from "./tipos";

export type Etapa = "dados" | "cabine" | "feito";
export type Comprovante = {
  apartamentoId: number;
  rotulo: string;
  comprovante: string;
  horario: string;
};

/** O envio do lote: candidato escolhido, resposta do servidor e comprovantes. */
export function useEnvio() {
  const [escolhido, setEscolhido] = useState<CandidatoGod | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  // Recusado pelo servidor: a lista pode ter mudado (algum apartamento votou),
  // então a pessoa volta à cabine e confirma de novo vendo o lote novo.
  const [recusado, setRecusado] = useState(false);
  const [feitos, setFeitos] = useState<Comprovante[]>([]);
  return {
    escolhido,
    setEscolhido,
    enviando,
    setEnviando,
    erro,
    setErro,
    recusado,
    setRecusado,
    feitos,
    setFeitos,
  };
}

/** A cabine é um `<dialog>` em tela cheia que abre e fecha junto com a etapa. */
export function useCabine(naCabine: boolean) {
  const cabine = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = cabine.current;
    if (!d) return;
    if (naCabine && !d.open) d.showModal();
    if (!naCabine && d.open) d.close();
  }, [naCabine]);
  return cabine;
}

export function Cabine({
  refCabine,
  idCabine,
  etapa,
  enviando,
  feitos,
  escolhidos,
  nome,
  listaEscolhidos,
  candidatos,
  aoEscolher,
  aoVoltar,
  aoConcluir,
}: {
  refCabine: RefObject<HTMLDialogElement | null>;
  idCabine: string;
  etapa: Etapa;
  enviando: boolean;
  feitos: Comprovante[];
  escolhidos: ApartamentoGod[];
  nome: string;
  listaEscolhidos: string;
  candidatos: CandidatoGod[];
  aoEscolher: (candidato: CandidatoGod) => void;
  aoVoltar: () => void;
  aoConcluir: () => void;
}) {
  const { unidade } = useVocabulario();
  return (
    <dialog
      ref={refCabine}
      className={proprio.cabine}
      aria-labelledby={`${idCabine}-titulo`}
      onCancel={(e) => {
        if (enviando) e.preventDefault();
      }}
      onClose={(e) => {
        if (e.target !== e.currentTarget) return;
        if (etapa === "feito") aoConcluir();
        else if (etapa === "cabine") aoVoltar();
      }}
    >
      <div className={proprio.cabineConteudo}>
        <p className={estilos.olho}>
          Voto pela mesa ·{" "}
          {contar(
            etapa === "feito" ? feitos.length : escolhidos.length,
            unidade.singular,
            unidade.plural,
          )}
        </p>
        {etapa === "feito" ? (
          <>
            <span className={proprio.seloOk}>
              <Icone nome="circle-check" tamanho={28} />
            </span>
            <h2 id={`${idCabine}-titulo`} className={proprio.cabineTitulo}>
              Voto registrado
            </h2>
            <p className={estilos.sub}>
              {contar(feitos.length, "voto gravado", "votos gravados")} pela
              mesa. Guarde os comprovantes.
            </p>
            <ul className={proprio.comprovantes}>
              {feitos.map((f) => (
                <li key={f.apartamentoId}>
                  <span>{nomeFiltro(f.rotulo, unidade)}</span>
                  <span className={proprio.codigo}>{f.comprovante}</span>
                  <span className={estilos.mono}>{hora(f.horario)}</span>
                </li>
              ))}
            </ul>
            <Botao larguraTotal tamanho="g" onClick={aoConcluir}>
              Concluir
            </Botao>
          </>
        ) : (
          <>
            <h2 id={`${idCabine}-titulo`} className={proprio.cabineTitulo}>
              Escolha o candidato
            </h2>
            {escolhidos.length === 0 ? (
              <Alerta tom="aviso">
                {maiuscula(genero(unidade, "os", "as"))} {unidade.plural}{" "}
                {concordar(unidade, "selecionados")} já votaram. Volte e confira
                a seleção.
              </Alerta>
            ) : (
              <p className={estilos.sub}>
                {nome.trim()} vota por {listaEscolhidos}.
              </p>
            )}
            <div className={proprio.candidatos}>
              {candidatos.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={proprio.candidato}
                  disabled={escolhidos.length === 0}
                  onClick={() => aoEscolher(c)}
                >
                  <FotoCandidato
                    candidato={c}
                    classeFoto={proprio.foto}
                    classeIniciais={proprio.iniciais}
                  />
                  <span>
                    <span className={proprio.candidatoNome}>{c.nome}</span>
                    {c.apartamento && (
                      <span className={proprio.candidatoApto}>
                        {c.apartamento}
                      </span>
                    )}
                  </span>
                  {c.proposta && (
                    <span className={proprio.proposta}>{c.proposta}</span>
                  )}
                </button>
              ))}
            </div>
            <Botao
              variante="contorno"
              iconeEsquerda="arrow-left"
              onClick={aoVoltar}
            >
              Voltar
            </Botao>
          </>
        )}
      </div>
    </dialog>
  );
}

export function ConfirmarVoto({
  escolhido,
  enviando,
  recusado,
  erro,
  listaEscolhidos,
  aoVoltar,
  aoConfirmar,
}: {
  escolhido: CandidatoGod;
  enviando: boolean;
  recusado: boolean;
  erro: string | null;
  listaEscolhidos: string;
  aoVoltar: () => void;
  aoConfirmar: () => void;
}) {
  const { unidade } = useVocabulario();
  return (
    <Dialogo
      aberto
      aoFechar={aoVoltar}
      fixo={enviando}
      titulo={`Confirmar voto em ${escolhido.nome}?`}
      descricao={`${genero(unidade, "Pelos", "Pelas")} ${unidade.plural} ${listaEscolhidos}: um voto por ${unidade.singular}.`}
      rodape={
        <>
          <Botao variante="contorno" onClick={aoVoltar} disabled={enviando}>
            Voltar
          </Botao>
          <Botao
            carregando={enviando}
            disabled={recusado}
            onClick={aoConfirmar}
          >
            Confirmar voto
          </Botao>
        </>
      }
    >
      {erro && <Alerta>{erro}</Alerta>}
    </Dialogo>
  );
}
