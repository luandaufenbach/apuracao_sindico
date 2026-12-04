"use client";

import Link from "next/link";
import { useState } from "react";

import type {
  Comparacao,
  MapeamentoColunas,
  OpcaoImportacao,
} from "@/lib/importacao";
import {
  concordar,
  deduzirVocabulario,
  genero,
  type Termo,
} from "@/lib/vocabulario";
import { Botao } from "@/ui/botao";

import estilos from "../../../admin.module.css";
import { chamarApi, ErroApi, mensagemDe } from "../../../cliente";
import { Alerta, Campo } from "../../../pecas";
import proprio from "./importar.module.css";
import { type Aba, Mapeamento } from "./mapeamento";
import { PreviaImportacao, type RespostaPrevia } from "./previa";

type Modelo = OpcaoImportacao["modelo"];

export function Importador({ empreendimentoId }: { empreendimentoId: number }) {
  const url = `/api/admin/empreendimentos/${empreendimentoId}/importacao`;
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [modelo, setModelo] = useState<Modelo>("controle_vendas");
  const [abas, setAbas] = useState<Aba[] | null>(null);
  const [mapa, setMapa] = useState<MapeamentoColunas | null>(null);
  const [resposta, setResposta] = useState<RespostaPrevia | null>(null);
  const [gravado, setGravado] = useState<Comparacao | null>(null);
  // Pela prévia: o que a planilha chama de lote e quadra, apartamento e bloco...
  const { unidade } = deduzirVocabulario(resposta?.previa.apartamentos ?? []);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState<string | null>(null);

  const opcao = (): OpcaoImportacao =>
    modelo === "manual" && mapa
      ? { modelo: "manual", mapeamento: mapa }
      : { modelo: "controle_vendas" };

  async function enviar<T>(etapa: string, extra?: OpcaoImportacao) {
    // Os botões só ligam com arquivo; sem ele, a mesma recusa do servidor.
    if (!arquivo) throw new ErroApi("Escolha o arquivo da planilha.", 400);
    const form = new FormData();
    form.set("arquivo", arquivo);
    form.set("etapa", etapa);
    if (extra) form.set("opcao", JSON.stringify(extra));
    return chamarApi<T>(url, { formulario: form });
  }

  async function executar(etapa: string, acao: () => Promise<void>) {
    setEnviando(etapa);
    setErro(null);
    try {
      await acao();
    } catch (falha) {
      setErro(mensagemDe(falha));
    } finally {
      setEnviando(null);
    }
  }

  function recomecar(novo: File | null, novoModelo = modelo) {
    setArquivo(novo);
    setModelo(novoModelo);
    setAbas(null);
    setMapa(null);
    setResposta(null);
    setGravado(null);
    setErro(null);
  }

  const lerEstrutura = () =>
    executar("estrutura", async () => {
      const { estrutura } = await enviar<{ estrutura: Aba[] }>("estrutura");
      setAbas(estrutura);
      const visiveis = estrutura.filter((a) => !a.oculta && a.amostra.length);
      setMapa({
        linhaCabecalho: 1,
        abas: visiveis.map((a) => a.nome),
        colunas: {
          bloco: null,
          unidade: 0,
          status: null,
          comprador1: 1,
          documento1: 2,
          comprador2: null,
          documento2: null,
        },
      });
    });

  const verPrevia = () =>
    executar("previa", async () => {
      setResposta(await enviar<RespostaPrevia>("previa", opcao()));
    });

  const confirmar = () =>
    executar("confirmar", async () => {
      const r = await enviar<{ comparacao: Comparacao }>("confirmar", opcao());
      setGravado(r.comparacao);
      setResposta(null);
    });

  if (gravado) {
    return (
      <ImportacaoGravada
        gravado={gravado}
        unidade={unidade}
        empreendimentoId={empreendimentoId}
      />
    );
  }

  return (
    <div className={estilos.pilha}>
      <ArquivoEModelo
        arquivo={arquivo}
        modelo={modelo}
        colunasLidas={abas !== null}
        enviando={enviando}
        erro={resposta ? null : erro}
        aoTrocar={recomecar}
        aoLerEstrutura={lerEstrutura}
        aoVerPrevia={verPrevia}
      />

      {modelo === "manual" && abas && mapa && (
        <Mapeamento
          abas={abas}
          mapa={mapa}
          aoMudar={(m) => {
            setMapa(m);
            setResposta(null);
          }}
          aoVerPrevia={verPrevia}
          carregando={enviando === "previa"}
        />
      )}

      {resposta && (
        <PreviaImportacao
          {...resposta}
          erro={erro}
          carregando={enviando === "confirmar"}
          aoConfirmar={confirmar}
        />
      )}
    </div>
  );
}

function ImportacaoGravada({
  gravado,
  unidade,
  empreendimentoId,
}: {
  gravado: Comparacao;
  unidade: Termo;
  empreendimentoId: number;
}) {
  return (
    <section className={estilos.cartao}>
      <Alerta tom="sucesso">
        Importação gravada: {gravado.novos} {unidade.plural}{" "}
        {concordar(unidade, "novos")} e {gravado.atualizados}{" "}
        {concordar(unidade, "atualizados")}.
      </Alerta>
      <div className={estilos.acoes}>
        <Link
          href={`/admin/empreendimentos/${empreendimentoId}`}
          className={proprio.link}
        >
          Ver {genero(unidade, "os", "as")} {unidade.plural}
        </Link>
      </div>
    </section>
  );
}

/** Passo 1: o arquivo e o modelo de colunas. Trocar qualquer um recomeça. */
function ArquivoEModelo({
  arquivo,
  modelo,
  colunasLidas,
  enviando,
  erro,
  aoTrocar,
  aoLerEstrutura,
  aoVerPrevia,
}: {
  arquivo: File | null;
  modelo: Modelo;
  colunasLidas: boolean;
  enviando: string | null;
  erro: string | null;
  aoTrocar: (arquivo: File | null, modelo?: Modelo) => void;
  aoLerEstrutura: () => void;
  aoVerPrevia: () => void;
}) {
  return (
    <section className={estilos.cartao}>
      <h2 className={estilos.cartaoTitulo}>1. Arquivo e modelo</h2>
      <div className={estilos.grade2}>
        <Campo rotulo="Planilha" dica=".xlsx ou .csv, até 5 MB.">
          <input
            className={`${estilos.controle} ${proprio.arquivo}`}
            type="file"
            accept=".xlsx,.csv"
            onChange={(e) => aoTrocar(e.target.files?.[0] ?? null)}
          />
        </Campo>
        <Campo rotulo="Modelo de colunas">
          <select
            className={estilos.controle}
            value={modelo}
            onChange={(e) => aoTrocar(arquivo, e.target.value as Modelo)}
          >
            <option value="controle_vendas">Controle de Vendas (padrão)</option>
            <option value="manual">Outra planilha: mapear colunas</option>
          </select>
        </Campo>
      </div>
      <p className={estilos.texto}>
        {modelo === "controle_vendas"
          ? "Uma aba por bloco ou quadra (Bloco 01, Quadra 01...), cabeçalho na linha 6, unidade na coluna A, comprador em E e F, cônjuge em H e I. As outras colunas nunca são importadas."
          : "Escolha a linha do cabeçalho e as colunas de cada informação. O bloco ou a quadra vem de uma coluna ou do nome da aba."}
      </p>
      <div className={estilos.acoes}>
        {modelo === "manual" && !colunasLidas ? (
          <Botao
            disabled={!arquivo}
            carregando={enviando === "estrutura"}
            onClick={aoLerEstrutura}
          >
            Ler colunas
          </Botao>
        ) : (
          modelo === "controle_vendas" && (
            <Botao
              disabled={!arquivo}
              carregando={enviando === "previa"}
              onClick={aoVerPrevia}
            >
              Ver prévia
            </Botao>
          )
        )}
      </div>
      {erro && <Alerta>{erro}</Alerta>}
    </section>
  );
}
