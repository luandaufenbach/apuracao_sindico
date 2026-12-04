"use client";

// Quem vota pela mesa: nome, documento e motivo, com o que falta conferir.
import { useState } from "react";

import { Botao } from "@/ui/botao";
import { useVocabulario } from "@/ui/vocabulario";

import estilos from "../../../admin.module.css";
import { contar } from "../../../formato";
import { Alerta, Campo } from "../../../pecas";
import proprio from "./god.module.css";
import { type ApartamentoGod, nomeApto } from "./tipos";

/** Os campos de quem vota e se já pediu para conferir. */
export function useQuemVota() {
  const [nome, setNome] = useState("");
  const [documento, setDocumento] = useState("");
  const [motivo, setMotivo] = useState("");
  const [conferir, setConferir] = useState(false);
  return {
    nome,
    setNome,
    documento,
    setDocumento,
    motivo,
    setMotivo,
    conferir,
    setConferir,
  };
}

export type DadosQuemVota = ReturnType<typeof useQuemVota>;

export function QuemVota({
  idCabine,
  aberta,
  escolhidos,
  quem,
  docValido,
  problemas,
  aoContinuar,
}: {
  idCabine: string;
  aberta: boolean;
  escolhidos: ApartamentoGod[];
  quem: DadosQuemVota;
  docValido: boolean;
  problemas: string[];
  aoContinuar: () => void;
}) {
  const { unidade } = useVocabulario();
  return (
    <section className={estilos.cartao} aria-labelledby={`${idCabine}-quem`}>
      <h2 id={`${idCabine}-quem`} className={estilos.cartaoTitulo}>
        Quem vota
      </h2>
      {!aberta && (
        <Alerta tom="info">
          O voto pela mesa só vale com a votação aberta.
        </Alerta>
      )}
      <div>
        <p className={estilos.olho}>
          {contar(escolhidos.length, unidade.singular, unidade.plural)}
        </p>
        <p className={proprio.resumo}>
          {escolhidos.length === 0
            ? "Nenhum selecionado."
            : escolhidos.map(nomeApto).join(" · ")}
        </p>
      </div>
      <div className={estilos.formulario}>
        <Campo rotulo="Nome de quem vota">
          <input
            className={estilos.controle}
            value={quem.nome}
            onChange={(e) => quem.setNome(e.target.value)}
            maxLength={200}
            autoComplete="off"
          />
        </Campo>
        <Campo
          rotulo="CPF ou CNPJ"
          dica={
            quem.conferir && quem.documento && !docValido
              ? "Documento inválido. Confira os números."
              : "Documento de quem vota, conferido na mesa."
          }
        >
          <input
            className={estilos.controle}
            value={quem.documento}
            onChange={(e) => quem.setDocumento(e.target.value)}
            maxLength={32}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            aria-invalid={quem.conferir && !docValido}
          />
        </Campo>
        <Campo
          rotulo="Motivo"
          dica="Ex.: permuta sem documento no cadastro. Fica no log de auditoria."
        >
          <textarea
            className={estilos.controle}
            value={quem.motivo}
            onChange={(e) => quem.setMotivo(e.target.value)}
            maxLength={500}
            rows={3}
          />
        </Campo>
        {quem.conferir && problemas.length > 0 && (
          <Alerta tom="aviso">{problemas.join(" ")}</Alerta>
        )}
        <Botao
          larguraTotal
          tamanho="g"
          iconeDireita="arrow-right"
          disabled={!aberta}
          onClick={aoContinuar}
        >
          Escolher candidato
        </Botao>
      </div>
    </section>
  );
}
