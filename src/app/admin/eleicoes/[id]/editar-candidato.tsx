"use client";

// Diálogo de criar ou editar candidato, com a foto reduzida no navegador.
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";

import { maiuscula, type Termo } from "@/lib/vocabulario";
import { Botao } from "@/ui/botao";
import { Dialogo } from "@/ui/dialogo";
import { FotoCandidato } from "@/ui/foto-candidato";

import estilos from "../../admin.module.css";
import { chamarApi, mensagemDe } from "../../cliente";
import { Alerta, Campo } from "../../pecas";
import proprio from "./eleicao.module.css";

/** O candidato no formulário; sem `id`, é um candidato novo. */
export type Edicao = {
  id?: number;
  nome: string;
  apartamentoId: number | null;
  foto: string | null;
  proposta: string;
  ordem: number;
};

const LADO_FOTO = 400;
const LIMITE_PROPOSTA = 300;

/** Corta no centro e reduz para 400 × 400 px em JPEG. */
async function redimensionarFoto(arquivo: File): Promise<string> {
  const imagem = await createImageBitmap(arquivo);
  const lado = Math.min(imagem.width, imagem.height);
  const tela = document.createElement("canvas");
  tela.width = LADO_FOTO;
  tela.height = LADO_FOTO;
  const ctx = tela.getContext("2d");
  if (!ctx) throw new Error("Sem canvas");
  ctx.drawImage(
    imagem,
    (imagem.width - lado) / 2,
    (imagem.height - lado) / 2,
    lado,
    lado,
    0,
    0,
    LADO_FOTO,
    LADO_FOTO,
  );
  imagem.close();
  return tela.toDataURL("image/jpeg", 0.85);
}

export function EditarCandidato({
  eleicaoId,
  inicial,
  podeRemover,
  apartamentos,
  unidade,
  aoFechar,
}: {
  eleicaoId: number;
  inicial: Edicao;
  podeRemover: boolean;
  apartamentos: { id: number; nome: string }[];
  unidade: Termo;
  aoFechar: () => void;
}) {
  const router = useRouter();
  const [c, setC] = useState(inicial);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState<"salvar" | "remover" | null>(null);
  const [lendoFoto, setLendoFoto] = useState(false);
  const base = `/api/admin/eleicoes/${eleicaoId}/candidatos`;

  async function escolherFoto(arquivo: File | undefined) {
    if (!arquivo) return;
    setLendoFoto(true);
    setErro(null);
    try {
      setC((x) => ({ ...x, foto: null }));
      const foto = await redimensionarFoto(arquivo);
      setC((x) => ({ ...x, foto }));
    } catch {
      setErro("Não deu para ler a imagem. Use uma foto JPG ou PNG.");
    } finally {
      setLendoFoto(false);
    }
  }

  async function enviar(acao: "salvar" | "remover") {
    setEnviando(acao);
    setErro(null);
    try {
      if (acao === "salvar") {
        await chamarApi(c.id ? `${base}/${c.id}` : base, {
          corpo: {
            nome: c.nome,
            apartamentoId: c.apartamentoId,
            foto: c.foto,
            proposta: c.proposta,
            ordem: c.ordem,
          },
        });
      } else {
        await chamarApi(`${base}/${c.id}`, { metodo: "DELETE" });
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
      titulo={c.id ? "Editar candidato" : "Novo candidato"}
    >
      <form
        id="form-candidato"
        className={estilos.formulario}
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          enviar("salvar");
        }}
      >
        <CampoFoto
          nome={c.nome}
          foto={c.foto}
          lendoFoto={lendoFoto}
          aoEscolher={escolherFoto}
          aoTirar={() => setC({ ...c, foto: null })}
        />
        <Campo rotulo="Nome">
          <input
            className={estilos.controle}
            value={c.nome}
            onChange={(e) => setC({ ...c, nome: e.target.value })}
            required
            maxLength={120}
          />
        </Campo>
        <div className={estilos.grade2}>
          <Campo rotulo={maiuscula(unidade.singular)} dica="Opcional.">
            <select
              className={estilos.controle}
              value={c.apartamentoId ?? ""}
              onChange={(e) =>
                setC({
                  ...c,
                  apartamentoId: e.target.value ? Number(e.target.value) : null,
                })
              }
            >
              <option value="">Sem {unidade.singular}</option>
              {apartamentos.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.nome}
                </option>
              ))}
            </select>
          </Campo>
          <Campo rotulo="Ordem de exibição">
            <input
              className={estilos.controle}
              type="number"
              min={0}
              max={999}
              value={c.ordem}
              onChange={(e) =>
                setC({ ...c, ordem: Number(e.target.value) || 0 })
              }
            />
          </Campo>
        </div>
        <Campo
          rotulo="Proposta"
          dica={`${c.proposta.length} de ${LIMITE_PROPOSTA} caracteres.`}
        >
          <textarea
            className={estilos.controle}
            value={c.proposta}
            onChange={(e) => setC({ ...c, proposta: e.target.value })}
            maxLength={LIMITE_PROPOSTA}
            rows={4}
          />
        </Campo>
        {erro && <Alerta>{erro}</Alerta>}
      </form>
      <RodapeCandidato
        podeRemover={!!c.id && podeRemover}
        enviando={enviando}
        lendoFoto={lendoFoto}
        aoRemover={() => enviar("remover")}
        aoFechar={aoFechar}
      />
    </Dialogo>
  );
}

function CampoFoto({
  nome,
  foto,
  lendoFoto,
  aoEscolher,
  aoTirar,
}: {
  nome: string;
  foto: string | null;
  lendoFoto: boolean;
  aoEscolher: (arquivo: File | undefined) => void;
  aoTirar: () => void;
}) {
  return (
    <div className={proprio.fotoCampo}>
      <FotoCandidato
        candidato={{ nome: nome || "?", foto }}
        classeFoto={proprio.fotoGrande}
        classeIniciais={proprio.iniciaisGrande}
      />
      <div className={estilos.campo}>
        <span className={estilos.rotuloCampo}>Foto</span>
        <input
          className={proprio.arquivoFoto}
          type="file"
          accept="image/*"
          onChange={(e) => aoEscolher(e.target.files?.[0])}
        />
        <span className={estilos.dica}>
          {lendoFoto
            ? "Preparando a foto..."
            : "Cortada no centro e reduzida para 400 × 400 px."}
        </span>
        {foto && (
          <Botao variante="fantasma" tamanho="p" onClick={aoTirar}>
            Tirar foto
          </Botao>
        )}
      </div>
    </div>
  );
}

function RodapeCandidato({
  podeRemover,
  enviando,
  lendoFoto,
  aoRemover,
  aoFechar,
}: {
  podeRemover: boolean;
  enviando: "salvar" | "remover" | null;
  lendoFoto: boolean;
  aoRemover: () => void;
  aoFechar: () => void;
}) {
  return (
    <div className={proprio.rodapeDialogo}>
      {podeRemover && (
        <Botao
          variante="fantasma"
          carregando={enviando === "remover"}
          disabled={enviando === "salvar"}
          onClick={aoRemover}
        >
          Remover
        </Botao>
      )}
      <span className={proprio.espaco} />
      <Botao variante="contorno" onClick={aoFechar} disabled={!!enviando}>
        Cancelar
      </Botao>
      <Botao
        type="submit"
        form="form-candidato"
        carregando={enviando === "salvar"}
        disabled={lendoFoto}
      >
        Salvar
      </Botao>
    </div>
  );
}
