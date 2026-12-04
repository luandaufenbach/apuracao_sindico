"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { validarDocumento } from "@/lib/documento";
import { genero, type Termo } from "@/lib/vocabulario";
import { useVocabulario } from "@/ui/vocabulario";

import estilos from "../../../admin.module.css";
import { chamarApi, ErroApi } from "../../../cliente";
import {
  Cabine,
  type Comprovante,
  ConfirmarVoto,
  type Etapa,
  useCabine,
  useEnvio,
} from "./mesa-cabine";
import { QuemVota, useQuemVota } from "./mesa-quem-vota";
import { SelecaoApartamentos } from "./mesa-selecao";
import {
  type ApartamentoGod,
  type CandidatoGod,
  type EleicaoGod,
  nomeApto,
} from "./tipos";

/** O que falta para ir à cabine; vazio quando o lote está pronto. */
function problemasDoLote(
  lote: {
    escolhidos: number;
    nome: string;
    docValido: boolean;
    motivo: string;
  },
  unidade: Termo,
): string[] {
  return [
    lote.escolhidos === 0 &&
      `Selecione ao menos ${genero(unidade, "um", "uma")} ${unidade.singular}.`,
    !lote.nome.trim() && "Informe o nome de quem vota.",
    !lote.docValido && "Informe um CPF ou CNPJ válido.",
    !lote.motivo.trim() && "Informe o motivo.",
  ].filter((p): p is string => !!p);
}

/**
 * Voto pela mesa em lote (R12). O god escolhe os apartamentos sem voto e
 * informa quem vota e o motivo; a pessoa escolhe o candidato na cabine, que
 * ocupa a tela inteira do tablet e não mostra o resto do painel. Grava um voto
 * por apartamento, todos ou nenhum.
 */
export function Mesa({
  eleicao,
  candidatos,
  apartamentos,
}: {
  eleicao: EleicaoGod;
  candidatos: CandidatoGod[];
  apartamentos: ApartamentoGod[];
}) {
  const router = useRouter();
  const idCabine = useId();
  const { unidade } = useVocabulario();
  const [selecionados, setSelecionados] = useState<ReadonlySet<number>>(
    () => new Set(),
  );
  const quem = useQuemVota();
  const [etapa, setEtapa] = useState<Etapa>("dados");
  const envio = useEnvio();
  const cabine = useCabine(etapa !== "dados");

  const livres = apartamentos.filter((a) => !a.votou);
  // Apartamento que votou por outro caminho sai da seleção sozinho.
  const escolhidos = livres.filter((a) => selecionados.has(a.id));
  const docValido = validarDocumento(quem.documento) !== null;
  const aberta = eleicao.status === "aberta";
  const problemas = problemasDoLote(
    {
      escolhidos: escolhidos.length,
      nome: quem.nome,
      docValido,
      motivo: quem.motivo,
    },
    unidade,
  );

  function continuar() {
    quem.setConferir(true);
    envio.setErro(null);
    if (aberta && problemas.length === 0) setEtapa("cabine");
  }

  function concluir() {
    setSelecionados(new Set());
    quem.setNome("");
    quem.setDocumento("");
    quem.setMotivo("");
    quem.setConferir(false);
    envio.setEscolhido(null);
    envio.setFeitos([]);
    envio.setErro(null);
    setEtapa("dados");
  }

  async function votar() {
    if (!envio.escolhido) return;
    envio.setEnviando(true);
    envio.setErro(null);
    try {
      const r = await chamarApi<{ votos: Omit<Comprovante, "rotulo">[] }>(
        `/api/admin/eleicoes/${eleicao.id}/voto-mesa`,
        {
          corpo: {
            apartamentoIds: escolhidos.map((a) => a.id),
            candidatoId: envio.escolhido.id,
            nome: quem.nome.trim(),
            documento: quem.documento,
            motivo: quem.motivo.trim(),
          },
        },
      );
      const rotulos = new Map(apartamentos.map((a) => [a.id, nomeApto(a)]));
      envio.setFeitos(
        r.votos.map((v) => ({
          ...v,
          rotulo: rotulos.get(v.apartamentoId) ?? "",
        })),
      );
      envio.setEscolhido(null);
      setEtapa("feito");
      router.refresh();
    } catch (falha) {
      if (falha instanceof ErroApi) {
        envio.setErro(falha.message);
        envio.setRecusado(true);
        // Algum apartamento votou ou a votação fechou: a lista se atualiza.
        if (falha.status === 409) router.refresh();
      } else {
        envio.setErro(
          "Sem conexão com o servidor. O voto pode ter sido gravado: confira em Buscar voto antes de tentar de novo.",
        );
      }
    } finally {
      envio.setEnviando(false);
    }
  }

  const listaEscolhidos = (
    etapa === "feito"
      ? envio.feitos.map((f) => f.rotulo)
      : escolhidos.map(nomeApto)
  ).join(" · ");

  return (
    <div className={estilos.duas}>
      <SelecaoApartamentos
        idCabine={idCabine}
        livres={livres}
        selecionados={selecionados}
        setSelecionados={setSelecionados}
      />

      <QuemVota
        idCabine={idCabine}
        aberta={aberta}
        escolhidos={escolhidos}
        quem={quem}
        docValido={docValido}
        problemas={problemas}
        aoContinuar={continuar}
      />

      <Cabine
        refCabine={cabine}
        idCabine={idCabine}
        etapa={etapa}
        enviando={envio.enviando}
        feitos={envio.feitos}
        escolhidos={escolhidos}
        nome={quem.nome}
        listaEscolhidos={listaEscolhidos}
        candidatos={candidatos}
        aoEscolher={(c) => {
          envio.setErro(null);
          envio.setRecusado(false);
          envio.setEscolhido(c);
        }}
        aoVoltar={() => setEtapa("dados")}
        aoConcluir={concluir}
      />

      {envio.escolhido && (
        <ConfirmarVoto
          escolhido={envio.escolhido}
          enviando={envio.enviando}
          recusado={envio.recusado}
          erro={envio.erro}
          listaEscolhidos={listaEscolhidos}
          aoVoltar={() => envio.setEscolhido(null)}
          aoConfirmar={votar}
        />
      )}
    </div>
  );
}
