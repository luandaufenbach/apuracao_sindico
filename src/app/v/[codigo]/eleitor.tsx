"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useMemo } from "react";

import type { Apartamento, Eleicao, ErroApi } from "@/lib/api-publica";
import { deduzirVocabulario } from "@/lib/vocabulario";
import { Botao } from "@/ui/botao";
import { ProvedorVocabulario } from "@/ui/vocabulario";

import { TelaComprovante } from "./comprovante";
import { type Comprovante, useComprovantes } from "./comprovantes";
import e from "./eleitor.module.css";
import { Grade } from "./grade";
import { Inicio } from "./inicio";
import { Aviso, Carregando, Topo } from "./pecas";
import { buscaDe, ir, lerRota, type Rota, voltar } from "./rota";
import { ApartamentoNaoEncontrado, TelaApartamento } from "./tela-apartamento";
import {
  type SessaoDoEleitor,
  useDadosDaVotacao,
  useSessaoDoEleitor,
} from "./use-votacao";

/**
 * Fluxo do eleitor (docs/ESPECIFICACAO.md, "Fluxo do eleitor"): início, bloco,
 * apartamento, documento, candidato, confirmação e comprovante.
 */
export function Eleitor({ codigo }: { codigo: string }) {
  const busca = useSearchParams();
  const rota = lerRota(busca);
  const chaveRota = buscaDe(rota);
  // A grade é a tela que mostra quem já votou: a lista recarrega ao entrar nela.
  const chaveGrade = rota.tela === "grade" ? rota.bloco : null;
  const votacao = useDadosDaVotacao(codigo, chaveGrade);
  const comprovantes = useComprovantes(codigo);
  const sessao = useSessaoDoEleitor({
    marcar: votacao.marcar,
    encerrar: votacao.encerrar,
    guardar: comprovantes.guardar,
  });
  const { eleicao, apartamentos } = votacao;
  // Apartamento e bloco, lote e quadra...: pelos rótulos da própria votação.
  const vocabulario = useMemo(
    () => deduzirVocabulario(apartamentos ?? []),
    [apartamentos],
  );

  // Corpo em bloco: nos navegadores novos o scrollTo devolve uma Promise, que
  // o React tomaria por função de limpeza.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [chaveRota]);

  // Falha só vira tela de erro enquanto não há dados: uma recarga que falha
  // depois mantém a tela com o que já foi carregado.
  const falha =
    (!eleicao && votacao.falhaEleicao) ||
    (!apartamentos && votacao.falhaApartamentos) ||
    null;
  return (
    <ProvedorVocabulario value={vocabulario}>
      <main className={e.tela}>
        {falha || !eleicao || !apartamentos ? (
          <Abertura falha={falha} aoTentarDeNovo={votacao.tentarDeNovo} />
        ) : (
          <TelaDaRota
            codigo={codigo}
            rota={rota}
            eleicao={eleicao}
            apartamentos={apartamentos}
            comprovantes={comprovantes.lista}
            sessao={sessao}
          />
        )}
      </main>
    </ProvedorVocabulario>
  );
}

/** Antes dos dados: carregando, votação que não existe ou falha de rede. */
function Abertura({
  falha,
  aoTentarDeNovo,
}: {
  falha: ErroApi | null;
  aoTentarDeNovo: () => void;
}) {
  if (falha?.status === 404) {
    return (
      <>
        <Topo />
        <Aviso
          icone="triangle-alert"
          tom="aviso"
          titulo="Votação não encontrada"
        >
          Confira o link ou aponte a câmera de novo para o QR code do telão.
        </Aviso>
      </>
    );
  }
  if (falha) {
    return (
      <>
        <Topo />
        <Aviso
          icone="triangle-alert"
          tom="perigo"
          titulo="Não foi possível abrir a votação"
          acoes={
            <Botao
              variante="secundario"
              tamanho="g"
              larguraTotal
              iconeEsquerda="refresh-cw"
              onClick={aoTentarDeNovo}
            >
              Tentar de novo
            </Botao>
          }
        >
          {falha.message}
        </Aviso>
      </>
    );
  }
  return <Carregando />;
}

/** A tela da rota atual, com a votação e os apartamentos já carregados. */
function TelaDaRota({
  codigo,
  rota,
  eleicao,
  apartamentos,
  comprovantes,
  sessao,
}: {
  codigo: string;
  rota: Rota;
  eleicao: Eleicao;
  apartamentos: Apartamento[];
  comprovantes: Comprovante[];
  sessao: SessaoDoEleitor;
}) {
  const inicio: Rota = { tela: "inicio" };
  const telaInicio = (
    <Inicio
      eleicao={eleicao}
      apartamentos={apartamentos}
      comprovantes={comprovantes}
      aoEscolherBloco={(bloco) => ir({ tela: "grade", bloco })}
    />
  );

  if (rota.tela === "comprovante") {
    const atual = sessao.ultimo ?? comprovantes.at(-1);
    if (!atual) return telaInicio;
    return (
      <>
        <Topo />
        <TelaComprovante
          comprovante={atual}
          proximos={sessao.ultimo ? sessao.proximos : []}
          anteriores={comprovantes.filter((c) => c.codigo !== atual.codigo)}
          aoVotarProximo={(p) =>
            ir({
              tela: "apartamento",
              apartamentoId: p.apartamentoId,
              candidato: true,
            })
          }
          aoConcluir={() => ir(inicio)}
        />
      </>
    );
  }

  // Fora da votação aberta, o início explica o status e se atualiza sozinho.
  if (eleicao.status !== "aberta" || rota.tela === "inicio") return telaInicio;

  if (rota.tela === "grade") {
    if (!apartamentos.some((a) => a.bloco === rota.bloco)) return telaInicio;
    return (
      <>
        <Topo aoVoltar={() => voltar(inicio)} passo="Passo 1 de 3" />
        <Grade
          bloco={rota.bloco}
          apartamentos={apartamentos}
          aoEscolher={(a) =>
            ir({ tela: "apartamento", apartamentoId: a.id, candidato: false })
          }
        />
      </>
    );
  }

  const apartamento = apartamentos.find((a) => a.id === rota.apartamentoId);
  if (!apartamento) return <ApartamentoNaoEncontrado />;
  return (
    <TelaApartamento
      codigo={codigo}
      candidatos={eleicao.candidatos}
      apartamento={apartamento}
      candidato={rota.candidato}
      comprovantes={comprovantes}
      sessao={sessao}
    />
  );
}
