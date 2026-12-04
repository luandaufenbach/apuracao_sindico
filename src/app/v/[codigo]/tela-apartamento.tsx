"use client";

// A tela de uma unidade: avisos (já votou, bloqueada, só pela mesa), o
// documento do comprador ou a escolha do candidato, conforme o caso.
import type { Apartamento, Eleicao } from "@/lib/api-publica";
import { genero, maiuscula } from "@/lib/vocabulario";
import { Botao } from "@/ui/botao";
import { useVocabulario } from "@/ui/vocabulario";

import { AvisoBloqueado, AvisoJaVotou, AvisoSoMesa } from "./avisos";
import { Candidatos } from "./candidatos";
import type { Comprovante } from "./comprovantes";
import { Documento } from "./documento";
import { Aviso, Topo } from "./pecas";
import { ir, type Rota, voltar } from "./rota";
import type { SessaoDoEleitor } from "./use-votacao";

const inicio: Rota = { tela: "inicio" };

/** O link aponta para uma unidade que não é desta votação. */
export function ApartamentoNaoEncontrado() {
  const { unidade } = useVocabulario();
  return (
    <>
      <Topo aoVoltar={() => voltar(inicio)} />
      <Aviso
        icone="triangle-alert"
        tom="aviso"
        titulo={`${maiuscula(unidade.singular)} não ${genero(unidade, "encontrado", "encontrada")}`}
        acoes={
          <Botao
            variante="secundario"
            tamanho="g"
            larguraTotal
            onClick={() => ir(inicio)}
          >
            Voltar ao início
          </Botao>
        }
      >
        O link não corresponde a {genero(unidade, "nenhum", "nenhuma")}{" "}
        {unidade.singular} desta votação.
      </Aviso>
    </>
  );
}

type PropsApartamento = {
  codigo: string;
  candidatos: Eleicao["candidatos"];
  apartamento: Apartamento;
  comprovantes: Comprovante[];
  sessao: SessaoDoEleitor;
};

export function TelaApartamento({
  candidato,
  ...props
}: PropsApartamento & {
  /** A rota pede a escolha do candidato (passo 3). */
  candidato: boolean;
}) {
  const { apartamento, sessao } = props;
  const grade: Rota = { tela: "grade", bloco: apartamento.bloco };
  const token = sessao.tokens[apartamento.id];
  const naCandidatura = candidato && token;
  const emAviso =
    apartamento.jaVotou || apartamento.bloqueado || apartamento.soMesa;
  return (
    <>
      <Topo
        aoVoltar={() =>
          voltar(
            naCandidatura
              ? {
                  tela: "apartamento",
                  apartamentoId: apartamento.id,
                  candidato: false,
                }
              : grade,
          )
        }
        passo={
          emAviso ? undefined : naCandidatura ? "Passo 3 de 3" : "Passo 2 de 3"
        }
      />
      <ConteudoDoApartamento
        {...props}
        token={naCandidatura ? token : null}
        acoes={{
          aoOutroApartamento: () => ir(grade),
          aoInicio: () => ir(inicio),
        }}
      />
    </>
  );
}

function ConteudoDoApartamento({
  codigo,
  candidatos,
  apartamento,
  comprovantes,
  sessao,
  token,
  acoes,
}: PropsApartamento & {
  /** O token do voto, só na escolha do candidato. */
  token: string | null;
  acoes: { aoOutroApartamento: () => void; aoInicio: () => void };
}) {
  if (apartamento.jaVotou) {
    return (
      <AvisoJaVotou
        apartamento={apartamento}
        // O mais novo: depois de um voto anulado, o mesmo aparelho vota de novo.
        comprovante={comprovantes.findLast(
          (c) => c.apartamentoId === apartamento.id,
        )}
        conexaoCaiu={sessao.conexaoCaiu[apartamento.id]}
        {...acoes}
      />
    );
  }
  if (apartamento.bloqueado) {
    return <AvisoBloqueado apartamento={apartamento} {...acoes} />;
  }
  if (apartamento.soMesa) {
    return <AvisoSoMesa apartamento={apartamento} {...acoes} />;
  }
  if (token) {
    return (
      <Candidatos
        key={apartamento.id}
        codigo={codigo}
        apartamento={apartamento}
        token={token}
        candidatos={candidatos}
        aoVotar={sessao.aoVotar}
        aoRecusado={sessao.aoRecusado}
        aoTokenVencido={sessao.aoTokenVencido}
      />
    );
  }
  return (
    <Documento
      key={apartamento.id}
      codigo={codigo}
      apartamento={apartamento}
      recado={sessao.recados[apartamento.id] ?? null}
      aoVerificado={sessao.aoVerificado}
      aoRecusado={sessao.aoRecusado}
      {...acoes}
    />
  );
}
