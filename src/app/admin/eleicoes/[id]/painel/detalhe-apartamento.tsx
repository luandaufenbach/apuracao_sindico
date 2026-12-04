"use client";

// Detalhe de uma unidade do painel ao vivo e o botão de desbloquear.
import { useState } from "react";

import type { Termo } from "@/lib/vocabulario";
import { Botao } from "@/ui/botao";
import { Dialogo } from "@/ui/dialogo";

import { chamarApi, mensagemDe } from "../../../cliente";
import { hora, NOME_ORIGEM } from "../../../formato";
import proprio from "./painel.module.css";
import { type Apto, nomeSituacao, situacao } from "./situacao";

export function DetalheApartamento({
  selecionado,
  limiteTentativas,
  unidade,
  eleicaoId,
  aoFechar,
  aoDesbloquear,
}: {
  selecionado: Apto;
  limiteTentativas: number;
  unidade: Termo;
  eleicaoId: number;
  aoFechar: () => void;
  aoDesbloquear: () => Promise<void>;
}) {
  return (
    <Dialogo
      aberto
      aoFechar={aoFechar}
      titulo={`${selecionado.bloco}, ${selecionado.rotulo}`}
      descricao={nomeSituacao(situacao(selecionado), unidade)}
      rodape={
        selecionado.bloqueado && !selecionado.votouEm ? (
          <Desbloquear
            eleicaoId={eleicaoId}
            apartamentoId={selecionado.id}
            aoDesbloquear={aoDesbloquear}
          />
        ) : (
          <Botao variante="contorno" onClick={aoFechar}>
            Fechar
          </Botao>
        )
      }
    >
      <dl className={proprio.detalhes}>
        {selecionado.votouEm && (
          <>
            <div>
              <dt>Votou às</dt>
              <dd>{hora(selecionado.votouEm)}</dd>
            </div>
            <div>
              <dt>Quem votou</dt>
              <dd>{selecionado.nome}</dd>
            </div>
            <div>
              <dt>Origem</dt>
              <dd>{selecionado.origem && NOME_ORIGEM[selecionado.origem]}</dd>
            </div>
          </>
        )}
        {!selecionado.votouEm && (
          <div>
            <dt>Tentativas que não conferiram</dt>
            <dd>
              {selecionado.tentativas} de {limiteTentativas}
            </dd>
          </div>
        )}
        {selecionado.soMesa && (
          <div>
            <dt>Documento</dt>
            <dd>Sem documento válido: vota pela mesa</dd>
          </div>
        )}
      </dl>
    </Dialogo>
  );
}

export function Desbloquear({
  eleicaoId,
  apartamentoId,
  aoDesbloquear,
}: {
  eleicaoId: number;
  apartamentoId: number;
  aoDesbloquear: () => Promise<void>;
}) {
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  return (
    <span className={proprio.desbloquear}>
      <Botao
        tamanho="p"
        iconeEsquerda="lock"
        carregando={enviando}
        onClick={async () => {
          setEnviando(true);
          setErro(null);
          try {
            await chamarApi(`/api/admin/eleicoes/${eleicaoId}/desbloquear`, {
              corpo: { apartamentoId },
            });
            await aoDesbloquear();
          } catch (falha) {
            setErro(mensagemDe(falha));
          } finally {
            setEnviando(false);
          }
        }}
      >
        Desbloquear
      </Botao>
      {erro && <span className={proprio.erroCurto}>{erro}</span>}
    </span>
  );
}
