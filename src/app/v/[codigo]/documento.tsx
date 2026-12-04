"use client";

import { type FormEvent, useEffect, useId, useState } from "react";

import {
  type Apartamento,
  apiPublica,
  type Dica,
  mensagemDe,
} from "@/lib/api-publica";
import { type TipoDocumento, validarDocumento } from "@/lib/documento";
import { concordar, genero, maiuscula, type Termo } from "@/lib/vocabulario";
import { Botao } from "@/ui/botao";
import { Icone } from "@/ui/icone";
import { useVocabulario } from "@/ui/vocabulario";

import { AvisoSoMesa } from "./avisos";
import { CampoDocumento } from "./campo-documento";
import e from "./eleitor.module.css";
import {
  formatarDocumento,
  nomeApartamento,
  TAMANHO,
  tentativasRestantes,
  tipoExibido,
} from "./formato";
import { Aviso, Cabeca, Carregando } from "./pecas";
import { type Sugestoes, TelaSugestoes } from "./sugestoes";
import { useSinalDaTela } from "./use-sinal-da-tela";

/** Recusas que mudam o apartamento ou a eleição, tratadas pela tela de cima. */
export type Recusa = "ja_votou" | "bloqueado" | "eleicao_fechada";

const INVALIDO = "Documento inválido. Confira os números.";

const juntar = (itens: string[]) =>
  itens.length === 1
    ? itens[0]
    : `${itens.slice(0, -1).join(", ")} ou ${itens.at(-1)}`;

/** O tipo do campo, se as dicas forem todas do mesmo tipo. */
function tipoDasDicas(dicas: Dica[]): TipoDocumento | null {
  const tipos = new Set(dicas.map((d) => d.tipo));
  return tipos.size === 1 ? dicas[0].tipo : null;
}

function textoDaDica(dicas: Dica[], unidade: Termo): string {
  if (dicas.length === 1) {
    return dicas[0].tipo === "cpf"
      ? "Os 3 primeiros números do CPF já estão no campo. Digite o resto."
      : `${maiuscula(unidade.singular)} ${concordar(unidade, "comprado")} por empresa. Os 3 primeiros caracteres do CNPJ já estão no campo.`;
  }
  const prefixos = (tipo: TipoDocumento) =>
    dicas
      .filter((d) => d.tipo === tipo)
      .map((d) => formatarDocumento(d.prefixo, tipo));
  const cpfs = prefixos("cpf");
  const cnpjs = prefixos("cnpj");
  if (cnpjs.length === 0) {
    return `Digite o CPF inteiro de um dos compradores. Começa com ${juntar(cpfs)}.`;
  }
  if (cpfs.length === 0) {
    return `Digite o CNPJ inteiro da empresa. Começa com ${juntar(cnpjs)}.`;
  }
  return `Digite o CPF ou o CNPJ inteiro de um dos compradores. O CPF começa com ${juntar(cpfs)} e o CNPJ, com ${juntar(cnpjs)}.`;
}

const ROTULO_CAMPO = {
  cpf: "CPF do comprador",
  cnpj: "CNPJ da empresa",
  ambos: "CPF ou CNPJ do comprador",
};

/**
 * "Complete o documento do comprador" (docs/ESPECIFICACAO.md, Fluxo do
 * eleitor, passos 4 e 5). Documento inválido e documento que não confere
 * aparecem no campo; documento de outro apartamento vira sugestão.
 */
export function Documento({
  codigo,
  apartamento,
  recado,
  aoVerificado,
  aoRecusado,
  aoOutroApartamento,
  aoInicio,
}: {
  codigo: string;
  apartamento: Apartamento;
  /** Aviso vindo de outra tela, como o token vencido. */
  recado: string | null;
  aoVerificado: (apartamentoId: number, token: string) => void;
  aoRecusado: (apartamentoId: number, erro: Recusa) => void;
  aoOutroApartamento: () => void;
  aoInicio: () => void;
}) {
  const [dicas, setDicas] = useState<Dica[] | null>(null);
  const [falhaDica, setFalhaDica] = useState<string | null>(null);
  const [tentativaDica, setTentativaDica] = useState(0);

  useEffect(() => {
    const controle = new AbortController();
    apiPublica.dica(codigo, apartamento.id, controle.signal).then(
      (r) => setDicas(r.dicas),
      (falha) => {
        if (!controle.signal.aborted) setFalhaDica(mensagemDe(falha));
      },
    );
    return () => controle.abort();
  }, [codigo, apartamento.id, tentativaDica]);

  const olho = nomeApartamento(apartamento);
  const { unidade } = useVocabulario();

  if (falhaDica) {
    return (
      <Aviso
        icone="triangle-alert"
        tom="perigo"
        olho={olho}
        titulo={`Não foi possível abrir ${genero(unidade, "o", "a")} ${unidade.singular}`}
        acoes={
          <Botao
            variante="secundario"
            tamanho="g"
            larguraTotal
            iconeEsquerda="refresh-cw"
            onClick={() => {
              setFalhaDica(null);
              setTentativaDica((n) => n + 1);
            }}
          >
            Tentar de novo
          </Botao>
        }
      >
        {falhaDica}
      </Aviso>
    );
  }
  if (!dicas) return <Carregando />;
  // Sem documento válido no cadastro, o apartamento só vota pela mesa.
  if (dicas.length === 0) {
    return (
      <AvisoSoMesa
        apartamento={apartamento}
        aoOutroApartamento={aoOutroApartamento}
        aoInicio={aoInicio}
      />
    );
  }

  return (
    <DigitarDocumento
      codigo={codigo}
      apartamento={apartamento}
      olho={olho}
      dicas={dicas}
      recado={recado}
      aoVerificado={aoVerificado}
      aoRecusado={aoRecusado}
      aoOutroApartamento={aoOutroApartamento}
    />
  );
}

/** Por que o documento digitado não vale: falta caractere ou o dígito não confere. */
function motivoInvalido(tipoCampo: TipoDocumento | null, valor: string) {
  const tipoAtual = tipoExibido(tipoCampo, valor);
  const faltam = TAMANHO[tipoAtual] - valor.length;
  const item = tipoAtual === "cpf" ? "número" : "caractere";
  return faltam <= 0
    ? INVALIDO
    : faltam === 1
      ? `Falta 1 ${item}.`
      : `Faltam ${faltam} ${item}s.`;
}

/** O campo do documento e, se ele for de outro apartamento, as sugestões. */
function DigitarDocumento({
  codigo,
  apartamento,
  olho,
  dicas,
  recado,
  aoVerificado,
  aoRecusado,
  aoOutroApartamento,
}: {
  codigo: string;
  apartamento: Apartamento;
  olho: string;
  /** Ao menos uma: sem dica, o apartamento só vota pela mesa. */
  dicas: Dica[];
  recado: string | null;
  aoVerificado: (apartamentoId: number, token: string) => void;
  aoRecusado: (apartamentoId: number, erro: Recusa) => void;
  aoOutroApartamento: () => void;
}) {
  // Com um comprador, o campo já vem com os 3 primeiros caracteres.
  const prefixo = dicas.length === 1 ? dicas[0].prefixo : "";
  const [valor, setValor] = useState(prefixo);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [sugestoes, setSugestoes] = useState<Sugestoes | null>(null);
  const idCampo = useId();
  const idTexto = useId();
  const sinalDaTela = useSinalDaTela();
  const { unidade } = useVocabulario();
  const tipoCampo = tipoDasDicas(dicas);

  async function enviar(ev: FormEvent) {
    ev.preventDefault();
    // O dígito verificador se confere aqui mesmo: não conta tentativa (R4).
    // Vale CPF ou CNPJ, qualquer que seja a dica (R6).
    const doc = validarDocumento(valor);
    if (!doc) {
      setErro(motivoInvalido(tipoCampo, valor));
      return;
    }
    const sinal = sinalDaTela();
    setEnviando(true);
    setErro(null);
    try {
      const r = await apiPublica.verificar(
        codigo,
        apartamento.id,
        doc.documento,
        sinal,
      );
      if (r.ok) return aoVerificado(apartamento.id, r.token);
      switch (r.erro) {
        case "documento_invalido":
          return setErro(INVALIDO);
        case "nao_confere":
          return setErro(
            `Documento não confere. ${tentativasRestantes(r.tentativasRestantes)}`,
          );
        case "outro_apto":
          return setSugestoes({
            lista: r.sugestoes,
            documento: doc.documento,
            tipo: doc.tipo,
          });
        default:
          return aoRecusado(apartamento.id, r.erro);
      }
    } catch (falha) {
      if (!sinal?.aborted) setErro(mensagemDe(falha));
    } finally {
      setEnviando(false);
    }
  }

  const linhaErro = erro && (
    <p id={idTexto} className={e.erro} role="alert">
      <Icone nome="circle-x" tamanho={16} />
      {erro}
    </p>
  );

  if (sugestoes) {
    return (
      <TelaSugestoes
        codigo={codigo}
        olho={olho}
        sugestoes={sugestoes}
        idTexto={idTexto}
        aoVerificado={aoVerificado}
        aoRecusado={aoRecusado}
        aoDigitarOutro={() => {
          setSugestoes(null);
          setErro(null);
          setValor(prefixo);
        }}
        aoOutroApartamento={aoOutroApartamento}
      />
    );
  }

  return (
    <>
      <Cabeca olho={olho} titulo="Complete o documento do comprador">
        {textoDaDica(dicas, unidade)}
      </Cabeca>
      <form className={e.formulario} onSubmit={enviar} noValidate>
        {recado && (
          <p className={e.recado} role="status">
            <Icone nome="info" tamanho={16} />
            {recado}
          </p>
        )}
        <CampoDocumento
          id={idCampo}
          rotulo={ROTULO_CAMPO[tipoCampo ?? "ambos"]}
          tipo={tipoCampo}
          valor={valor}
          aoMudar={(novo) => {
            setValor(novo);
            setErro(null);
          }}
          invalido={!!erro}
          descricao={erro ? idTexto : undefined}
        />
        {linhaErro}
        <Botao
          type="submit"
          tamanho="g"
          larguraTotal
          carregando={enviando}
          iconeDireita="arrow-right"
        >
          Continuar
        </Botao>
      </form>
      <p className={e.nota}>
        O documento serve só para conferir o comprador e não fica salvo neste
        aparelho.
      </p>
    </>
  );
}
