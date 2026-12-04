"use client";

// Estado do fluxo do eleitor: os dados da votação, que a tela recarrega, e o
// que o eleitor tem em mãos neste aparelho (tokens, recados, comprovante).
import { startTransition, useEffect, useRef, useState } from "react";

import {
  type Apartamento,
  apiPublica,
  comoErroApi,
  type Eleicao,
  type ErroApi,
  type Proximo,
  type RespostaVotar,
} from "@/lib/api-publica";
import { useConsultaPeriodica } from "@/ui/use-consulta-periodica";

import type { Comprovante } from "./comprovantes";
import type { Recusa } from "./documento";
import { ir, lerRota } from "./rota";

const TOKEN_VENCIDO =
  "A confirmação do documento venceu. Digite o documento de novo.";

/** Cópia do registro sem a chave. */
function sem<T>(registro: Record<number, T>, chave: number) {
  const { [chave]: _removido, ...copia } = registro;
  return copia;
}

/** Intervalo da tela de espera, antes da abertura. */
const ESPERA_MS = 5000;

/**
 * A eleição e os apartamentos, com as falhas de cada carga. `chaveGrade` é o
 * bloco aberto na grade, ou null fora dela.
 */
export function useDadosDaVotacao(codigo: string, chaveGrade: string | null) {
  const [eleicao, setEleicao] = useState<Eleicao | null>(null);
  const [falhaEleicao, setFalhaEleicao] = useState<ErroApi | null>(null);
  const [apartamentos, setApartamentos] = useState<Apartamento[] | null>(null);
  const [falhaApartamentos, setFalhaApartamentos] = useState<ErroApi | null>(
    null,
  );
  const apartamentosCarregados = useRef(false);
  // Sobe para carregar tudo de novo: "Tentar de novo" e a abertura da votação.
  const [recarga, setRecarga] = useState(0);

  // Fotos dos candidatos vêm junto: uma chamada ao abrir e outra quando a
  // votação abre (os candidatos podem ter mudado antes da abertura).
  useEffect(() => {
    const controle = new AbortController();
    apiPublica.eleicao(codigo, controle.signal).then(
      (el) => {
        setEleicao(el);
        setFalhaEleicao(null);
      },
      (falha) => {
        if (!controle.signal.aborted) setFalhaEleicao(comoErroApi(falha));
      },
    );
    return () => controle.abort();
  }, [codigo, recarga]);

  // A grade muda enquanto os outros votam: carrega ao abrir a página e ao
  // entrar na grade de um bloco. Nas outras telas, valem as marcas de
  // `marcar` e as recusas do verificar e do votar.
  useEffect(() => {
    if (chaveGrade === null && apartamentosCarregados.current) return;
    const controle = new AbortController();
    apiPublica.apartamentos(codigo, controle.signal).then(
      (lista) => {
        apartamentosCarregados.current = true;
        setApartamentos(lista);
        setFalhaApartamentos(null);
      },
      (falha) => {
        if (!controle.signal.aborted) setFalhaApartamentos(comoErroApi(falha));
      },
    );
    return () => controle.abort();
  }, [codigo, chaveGrade, recarga]);

  // Antes da abertura, a rota do telão (leve, sem fotos) diz quando a votação
  // abre. Aí o status muda na hora, o que para a consulta, e a eleição é
  // recarregada uma vez (os candidatos podem ter mudado antes da abertura).
  useConsultaPeriodica(
    async (sinal) => {
      const { status } = await apiPublica.telao(codigo, sinal);
      if (status === "rascunho") return;
      setEleicao((el) => el && { ...el, status });
      setRecarga((n) => n + 1);
    },
    ESPERA_MS,
    eleicao?.status === "rascunho",
  );

  const marcar = (id: number, mudanca: Partial<Apartamento>) =>
    setApartamentos(
      (lista) =>
        lista?.map((a) => (a.id === id ? { ...a, ...mudanca } : a)) ?? lista,
    );

  const encerrar = () =>
    setEleicao((el) => el && { ...el, status: "encerrada" });

  function tentarDeNovo() {
    setFalhaEleicao(null);
    setFalhaApartamentos(null);
    setRecarga((n) => n + 1);
  }

  return {
    eleicao,
    falhaEleicao,
    apartamentos,
    falhaApartamentos,
    marcar,
    encerrar,
    tentarDeNovo,
  };
}

/**
 * O que o eleitor tem em mãos neste aparelho e o que fazer com cada resposta
 * do verificar e do votar: guardar o token, marcar o apartamento e navegar.
 */
export function useSessaoDoEleitor(votacao: {
  marcar: (id: number, mudanca: Partial<Apartamento>) => void;
  encerrar: () => void;
  guardar: (comprovante: Comprovante) => void;
}) {
  // Por apartamento: o token do voto (10 min) e avisos para a tela dele.
  const [tokens, setTokens] = useState<Record<number, string>>({});
  const [recados, setRecados] = useState<Record<number, string>>({});
  const [conexaoCaiu, setConexaoCaiu] = useState<Record<number, boolean>>({});
  const [ultimo, setUltimo] = useState<Comprovante | null>(null);
  const [proximos, setProximos] = useState<Proximo[]>([]);

  function aoVerificado(apartamentoId: number, token: string) {
    setTokens((t) => ({ ...t, [apartamentoId]: token }));
    setRecados((r) => sem(r, apartamentoId));
    ir({ tela: "apartamento", apartamentoId, candidato: true });
  }

  function aoRecusado(apartamentoId: number, erro: Recusa, caiu = false) {
    if (erro === "eleicao_fechada") {
      votacao.encerrar();
      ir({ tela: "inicio" }, "trocar");
      return;
    }
    votacao.marcar(
      apartamentoId,
      erro === "ja_votou" ? { jaVotou: true } : { bloqueado: true },
    );
    if (caiu) setConexaoCaiu((c) => ({ ...c, [apartamentoId]: true }));
    // Pela URL de agora, não pela da renderização em que o envio começou.
    const agora = lerRota(new URLSearchParams(window.location.search));
    const naTela =
      agora.tela === "apartamento" && agora.apartamentoId === apartamentoId;
    ir(
      { tela: "apartamento", apartamentoId, candidato: false },
      naTela ? "trocar" : "empilhar",
    );
  }

  function aoTokenVencido(apartamentoId: number) {
    setTokens((t) => sem(t, apartamentoId));
    setRecados((r) => ({ ...r, [apartamentoId]: TOKEN_VENCIDO }));
    ir({ tela: "apartamento", apartamentoId, candidato: false }, "trocar");
  }

  function aoVotar(
    apartamento: Apartamento,
    voto: Extract<RespostaVotar, { ok: true }>,
  ) {
    const novo: Comprovante = {
      codigo: voto.comprovante,
      horario: voto.horario,
      apartamentoId: apartamento.id,
      bloco: apartamento.bloco,
      rotulo: apartamento.rotulo,
    };
    votacao.guardar(novo);
    // Junto com a troca de URL (que o Next faz em transição): sem isso, um
    // quadro mostraria "já votou" antes do comprovante.
    startTransition(() => {
      setUltimo(novo);
      setProximos(voto.proximos);
      setTokens((t) => ({
        ...sem(t, apartamento.id),
        ...Object.fromEntries(
          voto.proximos.map((p) => [p.apartamentoId, p.token]),
        ),
      }));
      votacao.marcar(apartamento.id, { jaVotou: true });
      ir({ tela: "comprovante" }, "trocar");
    });
  }

  return {
    tokens,
    recados,
    conexaoCaiu,
    ultimo,
    proximos,
    aoVerificado,
    aoRecusado,
    aoTokenVencido,
    aoVotar,
  };
}

export type SessaoDoEleitor = ReturnType<typeof useSessaoDoEleitor>;
