"use client";

// Diálogo de criar, editar ou remover unidade, com os compradores.
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";

import {
  concordar,
  maiuscula,
  rotuloPadrao,
  type Vocabulario,
} from "@/lib/vocabulario";
import { Botao } from "@/ui/botao";
import { Dialogo } from "@/ui/dialogo";
import { Icone } from "@/ui/icone";

import estilos from "../../admin.module.css";
import { chamarApi, mensagemDe } from "../../cliente";
import { Alerta, Campo } from "../../pecas";
import proprio from "./empreendimento.module.css";

export type Edicao = {
  /** Sem id: apartamento novo. */
  id?: number;
  bloco: string;
  numero: string;
  rotulo: string;
  compradores: { id?: number; nome: string; documento: string }[];
};

type CompradorEdicao = Edicao["compradores"][number];

export function EditarApartamento({
  empreendimentoId,
  inicial,
  vocabulario: { unidade, grupo },
  aoFechar,
}: {
  empreendimentoId: number;
  inicial: Edicao;
  vocabulario: Vocabulario;
  aoFechar: () => void;
}) {
  const router = useRouter();
  const [a, setA] = useState(inicial);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState<"salvar" | "remover" | null>(null);
  const [confirmarRemocao, setConfirmarRemocao] = useState(false);
  const base = `/api/admin/empreendimentos/${empreendimentoId}/apartamentos`;

  const mudarComprador = (
    i: number,
    campo: "nome" | "documento",
    valor: string,
  ) =>
    setA((x) => ({
      ...x,
      compradores: x.compradores.map((c, j) =>
        j === i ? { ...c, [campo]: valor } : c,
      ),
    }));

  async function enviar(acao: "salvar" | "remover") {
    setEnviando(acao);
    setErro(null);
    try {
      if (acao === "salvar") {
        await chamarApi(a.id ? `${base}/${a.id}` : base, {
          corpo: {
            bloco: a.bloco,
            numero: a.numero,
            rotulo: a.rotulo || rotuloPadrao(unidade, a.numero),
            compradores: a.compradores,
          },
        });
      } else {
        await chamarApi(`${base}/${a.id}`, { metodo: "DELETE" });
      }
      aoFechar();
      router.refresh();
    } catch (falha) {
      setErro(mensagemDe(falha));
      setEnviando(null);
    }
  }

  return (
    <Dialogo
      aberto
      aoFechar={aoFechar}
      fixo={enviando !== null}
      titulo={
        a.id
          ? `Editar ${inicial.bloco}, ${inicial.rotulo}`
          : `${concordar(unidade, "Novo")} ${unidade.singular}`
      }
      descricao="Documento em branco: o comprador só vota pela mesa."
    >
      <form
        id="form-apartamento"
        className={estilos.formulario}
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          enviar("salvar");
        }}
      >
        <div className={estilos.grade3}>
          <Campo rotulo={maiuscula(grupo.singular)}>
            <input
              className={estilos.controle}
              value={a.bloco}
              onChange={(e) => setA({ ...a, bloco: e.target.value })}
              required
              maxLength={50}
            />
          </Campo>
          <Campo rotulo="Número">
            <input
              className={estilos.controle}
              value={a.numero}
              onChange={(e) => setA({ ...a, numero: e.target.value })}
              required
              inputMode="numeric"
              pattern="\d{1,6}"
              title="Só dígitos"
            />
          </Campo>
          <Campo rotulo="Rótulo">
            <input
              className={estilos.controle}
              value={a.rotulo}
              onChange={(e) => setA({ ...a, rotulo: e.target.value })}
              placeholder={rotuloPadrao(unidade, a.numero || "101")}
              maxLength={50}
            />
          </Campo>
        </div>

        <CamposCompradores
          compradores={a.compradores}
          aoMudar={mudarComprador}
          aoTirar={(i) =>
            setA({
              ...a,
              compradores: a.compradores.filter((_, j) => j !== i),
            })
          }
          aoAdicionar={() =>
            setA({
              ...a,
              compradores: [...a.compradores, { nome: "", documento: "" }],
            })
          }
        />

        {erro && <Alerta>{erro}</Alerta>}
        {confirmarRemocao && (
          <Alerta tom="aviso">
            Remover {inicial.bloco}, {inicial.rotulo} e os compradores? Só dá
            para remover {unidade.singular} sem voto, candidato ou tentativa.
          </Alerta>
        )}
      </form>
      <RodapeApartamento
        podeRemover={!!a.id}
        confirmarRemocao={confirmarRemocao}
        enviando={enviando}
        aoPedirRemocao={() => setConfirmarRemocao(true)}
        aoRemover={() => enviar("remover")}
        aoFechar={aoFechar}
      />
    </Dialogo>
  );
}

function CamposCompradores({
  compradores,
  aoMudar,
  aoTirar,
  aoAdicionar,
}: {
  compradores: CompradorEdicao[];
  aoMudar: (i: number, campo: "nome" | "documento", valor: string) => void;
  aoTirar: (i: number) => void;
  aoAdicionar: () => void;
}) {
  return (
    <>
      {compradores.map((c, i) => (
        <fieldset key={c.id ?? `novo-${i}`} className={proprio.compradorForm}>
          <legend className={proprio.legenda}>
            Comprador {i + 1}
            <button
              type="button"
              className={proprio.tirar}
              onClick={() => aoTirar(i)}
              aria-label={`Tirar comprador ${i + 1}`}
            >
              <Icone nome="x" tamanho={16} />
            </button>
          </legend>
          <Campo rotulo="Nome">
            <input
              className={estilos.controle}
              value={c.nome}
              onChange={(e) => aoMudar(i, "nome", e.target.value)}
              required
              maxLength={200}
            />
          </Campo>
          <Campo rotulo="CPF ou CNPJ">
            <input
              className={estilos.controle}
              value={c.documento}
              onChange={(e) => aoMudar(i, "documento", e.target.value)}
              maxLength={32}
              autoComplete="off"
              spellCheck={false}
            />
          </Campo>
        </fieldset>
      ))}
      <Botao
        variante="fantasma"
        tamanho="p"
        iconeEsquerda="plus"
        onClick={aoAdicionar}
        disabled={compradores.length >= 10}
      >
        Adicionar comprador
      </Botao>
    </>
  );
}

function RodapeApartamento({
  podeRemover,
  confirmarRemocao,
  enviando,
  aoPedirRemocao,
  aoRemover,
  aoFechar,
}: {
  podeRemover: boolean;
  confirmarRemocao: boolean;
  enviando: "salvar" | "remover" | null;
  aoPedirRemocao: () => void;
  aoRemover: () => void;
  aoFechar: () => void;
}) {
  return (
    <div className={proprio.rodapeDialogo}>
      {podeRemover &&
        (confirmarRemocao ? (
          <Botao
            variante="contorno"
            carregando={enviando === "remover"}
            onClick={aoRemover}
          >
            Confirmar remoção
          </Botao>
        ) : (
          <Botao variante="fantasma" onClick={aoPedirRemocao}>
            Remover
          </Botao>
        ))}
      <span className={proprio.espaco} />
      <Botao variante="contorno" onClick={aoFechar} disabled={!!enviando}>
        Cancelar
      </Botao>
      <Botao
        type="submit"
        form="form-apartamento"
        carregando={enviando === "salvar"}
      >
        Salvar
      </Botao>
    </div>
  );
}
