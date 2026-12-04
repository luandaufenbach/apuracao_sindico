"use client";

// Documento de outro apartamento (R6): a tela sugere por qual apartamento
// votar e confere de novo o documento, sem a pessoa digitar outra vez.
import { useState } from "react";

import { apiPublica, mensagemDe, type Sugestao } from "@/lib/api-publica";
import type { TipoDocumento } from "@/lib/documento";
import { concordar, genero } from "@/lib/vocabulario";
import { Botao } from "@/ui/botao";
import { Icone } from "@/ui/icone";
import { useVocabulario } from "@/ui/vocabulario";

import type { Recusa } from "./documento";
import e from "./eleitor.module.css";
import { formatarHora, NOME_TIPO, nomeApartamento } from "./formato";
import { Cabeca } from "./pecas";
import { useSinalDaTela } from "./use-sinal-da-tela";

export type Sugestoes = {
  lista: Sugestao[];
  documento: string;
  tipo: TipoDocumento;
};

export function TelaSugestoes({
  codigo,
  olho,
  sugestoes,
  idTexto,
  aoVerificado,
  aoRecusado,
  aoDigitarOutro,
  aoOutroApartamento,
}: {
  codigo: string;
  olho: string;
  sugestoes: Sugestoes;
  idTexto: string;
  aoVerificado: (apartamentoId: number, token: string) => void;
  aoRecusado: (apartamentoId: number, erro: Recusa) => void;
  aoDigitarOutro: () => void;
  aoOutroApartamento: () => void;
}) {
  const [erro, setErro] = useState<string | null>(null);
  const [aceitando, setAceitando] = useState<number | null>(null);
  const sinalDaTela = useSinalDaTela();
  const { unidade, grupo } = useVocabulario();
  const pelo = genero(unidade, "pelo", "pela");

  // O documento é de um comprador do apartamento sugerido: confere de novo
  // para pegar o token dele, sem a pessoa digitar outra vez.
  async function aceitar(s: Sugestao, documento: string) {
    const sinal = sinalDaTela();
    setAceitando(s.apartamentoId);
    setErro(null);
    try {
      const r = await apiPublica.verificar(
        codigo,
        s.apartamentoId,
        documento,
        sinal,
      );
      if (r.ok) return aoVerificado(s.apartamentoId, r.token);
      if (
        r.erro === "ja_votou" ||
        r.erro === "bloqueado" ||
        r.erro === "eleicao_fechada"
      ) {
        return aoRecusado(s.apartamentoId, r.erro);
      }
      setErro("Não foi possível confirmar o documento. Tente de novo.");
    } catch (falha) {
      if (!sinal?.aborted) setErro(mensagemDe(falha));
    } finally {
      setAceitando(null);
    }
  }

  const nome = NOME_TIPO[sugestoes.tipo];
  const [unica] = sugestoes.lista.length === 1 ? sugestoes.lista : [];
  const jaVotou = (s: Sugestao) =>
    s.votouEm &&
    `${genero(unidade, "O", "A")} ${s.rotulo} já votou às ${formatarHora(s.votouEm)}. Procure a mesa.`;
  return (
    <>
      <Cabeca
        olho={olho}
        titulo={
          unica
            ? `Este ${nome} é ${genero(grupo, "do", "da")} ${nomeApartamento(unica)}`
            : `Este ${nome} é de ${concordar(unidade, "outros")} ${unidade.plural}`
        }
      >
        {unica
          ? jaVotou(unica) || `Votar ${pelo} ${unica.rotulo}?`
          : `Escolha por qual ${unidade.singular} votar. Quem tem mais de ${genero(unidade, "um", "uma")} vota ${genero(unidade, "um por um", "uma por uma")}.`}
      </Cabeca>
      {!unica && (
        <div className={e.sugestoes}>
          {sugestoes.lista.map((s) => (
            <div key={s.apartamentoId} className={e.sugestao}>
              <span className={e.sugestaoNome}>{nomeApartamento(s)}</span>
              {s.votouEm ? (
                <p className={e.sugestaoVotou}>{jaVotou(s)}</p>
              ) : (
                <Botao
                  variante="contorno"
                  larguraTotal
                  tamanho="g"
                  iconeDireita="arrow-right"
                  carregando={aceitando === s.apartamentoId}
                  disabled={aceitando !== null}
                  onClick={() => aceitar(s, sugestoes.documento)}
                >
                  Votar {pelo} {s.rotulo}
                </Botao>
              )}
            </div>
          ))}
        </div>
      )}
      {erro && (
        <p id={idTexto} className={e.erro} role="alert">
          <Icone nome="circle-x" tamanho={16} />
          {erro}
        </p>
      )}
      <div className={e.acoes}>
        {unica && !unica.votouEm && (
          <Botao
            larguraTotal
            tamanho="g"
            carregando={aceitando !== null}
            onClick={() => aceitar(unica, sugestoes.documento)}
          >
            Votar {pelo} {unica.rotulo}
          </Botao>
        )}
        <Botao
          variante="contorno"
          tamanho="g"
          larguraTotal
          disabled={aceitando !== null}
          onClick={aoDigitarOutro}
        >
          Digitar outro documento
        </Botao>
        <Botao
          variante="fantasma"
          tamanho="g"
          larguraTotal
          disabled={aceitando !== null}
          onClick={aoOutroApartamento}
        >
          Escolher {concordar(unidade, "outro")} {unidade.singular}
        </Botao>
      </div>
    </>
  );
}
