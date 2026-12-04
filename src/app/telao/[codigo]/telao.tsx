"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

import {
  apiPublica,
  type Eleicao,
  comoErroApi,
  type ErroApi,
  type StatusEleicao,
  type Telao as Placar,
} from "@/lib/api-publica";
import { maiuscula } from "@/lib/vocabulario";
import { Brilho } from "@/ui/brilho";
import { FotoCandidato } from "@/ui/foto-candidato";
import { useConsultaPeriodica } from "@/ui/use-consulta-periodica";

import { Qr } from "./qr";
import { porcentagem, Resultado } from "./resultado";
import t from "./telao.module.css";
import { useTelaAcesa } from "./use-tela-acesa";

/** Status e contagem: docs/ESPECIFICACAO.md, "Atualização ao vivo por polling a cada 2 s". */
const PLACAR_MS = 2000;
/** Com o resultado publicado. */
const PUBLICADA_MS = 30_000;
/** Nova tentativa quando a eleição não carrega (rede do evento instável). */
const NOVA_TENTATIVA_MS = 5000;

const STATUS: Record<StatusEleicao, { rotulo: string; classe: string }> = {
  rascunho: { rotulo: "Aguardando abertura", classe: t.statusRascunho },
  aberta: { rotulo: "Votação aberta", classe: t.statusAberta },
  encerrada: { rotulo: "Votação encerrada", classe: t.statusEncerrada },
  publicada: { rotulo: "Resultado publicado", classe: t.statusPublicada },
};

// A origem do link só existe no navegador: no servidor, o QR espera.
const semAssinatura = () => () => {};
const origemDoNavegador = () => window.location.origin;
const semOrigem = () => null;

/**
 * Telão (docs/ESPECIFICACAO.md, "Telão"): QR do link de voto, título,
 * candidatos e quantos apartamentos votaram. O resultado por candidato só
 * aparece quando a API passa a mandá-lo, com a eleição publicada (R11).
 */
export function Telao({ codigo }: { codigo: string }) {
  const origem = useSyncExternalStore(
    semAssinatura,
    origemDoNavegador,
    semOrigem,
  );
  const [eleicao, setEleicao] = useState<Eleicao | null>(null);
  const [falha, setFalha] = useState<ErroApi | null>(null);
  const [recarga, setRecarga] = useState(0);
  const [placar, setPlacar] = useState<Placar | null>(null);
  const [semConexao, setSemConexao] = useState(false);
  useTelaAcesa();

  // Fotos dos candidatos vêm junto: uma chamada ao abrir e outra quando a
  // votação abre (os candidatos podem mudar antes da abertura).
  useEffect(() => {
    const controle = new AbortController();
    let espera: ReturnType<typeof setTimeout> | undefined;
    const carregar = () =>
      apiPublica.eleicao(codigo, controle.signal).then(
        (el) => {
          setEleicao(el);
          setFalha(null);
        },
        (erro) => {
          if (controle.signal.aborted) return;
          const falhaApi = comoErroApi(erro);
          setFalha(falhaApi);
          if (falhaApi.status !== 404) {
            espera = setTimeout(carregar, NOVA_TENTATIVA_MS);
          }
        },
      );
    carregar();
    return () => {
      controle.abort();
      clearTimeout(espera);
    };
  }, [codigo, recarga]);

  // Publicada, o resultado quase não muda (só se um voto for anulado): consulta
  // mais devagar. Código inexistente: para.
  const publicada = placar?.status === "publicada";
  useConsultaPeriodica(
    async (sinal) => {
      try {
        const novo = await apiPublica.telao(codigo, sinal);
        setPlacar(novo);
        setSemConexao(false);
        // Saiu do rascunho: o status muda na hora (para não recarregar de novo
        // a cada consulta) e a eleição, com as fotos, recarrega uma vez.
        if (eleicao?.status === "rascunho" && novo.status !== "rascunho") {
          setEleicao((el) => el && { ...el, status: novo.status });
          setRecarga((n) => n + 1);
        }
      } catch {
        if (!sinal.aborted) setSemConexao(true);
      }
    },
    publicada ? PUBLICADA_MS : PLACAR_MS,
    falha?.status !== 404,
  );

  if (!eleicao) return <SemEleicao falha={falha} />;

  const { status, votaram, total } = contagemDoTelao(eleicao, placar);

  return (
    <Brilho variante="grade" className={t.fundo}>
      <main className={t.telao}>
        <header className={t.topo}>
          <span>{eleicao.empreendimento}</span>
          <span className={t.selos}>
            {semConexao && (
              <span className={t.semConexao}>
                Sem conexão · tentando de novo
              </span>
            )}
            <span className={`${t.status} ${STATUS[status].classe}`}>
              {STATUS[status].rotulo}
            </span>
          </span>
        </header>

        {placar?.resultado ? (
          <Resultado
            eleicao={eleicao}
            resultado={placar.resultado}
            votaram={votaram}
            total={total}
          />
        ) : (
          <Andamento
            eleicao={eleicao}
            status={status}
            votaram={votaram}
            total={total}
            origem={origem}
            codigo={codigo}
          />
        )}
      </main>
    </Brilho>
  );
}

/** O que o telão mostra agora: o status do placar e a contagem. */
function contagemDoTelao(eleicao: Eleicao, placar: Placar | null) {
  return {
    status: placar?.status ?? eleicao.status,
    votaram: placar?.votaram ?? 0,
    total: placar?.totalApartamentos ?? 0,
  };
}

/** Antes de a eleição carregar: carregando, código errado ou falha de rede. */
function SemEleicao({ falha }: { falha: ErroApi | null }) {
  return (
    <main className={t.centro}>
      {falha?.status === 404 ? (
        <>
          <h1 className={t.centroTitulo}>Eleição não encontrada</h1>
          <p className={t.centroTexto}>Confira o código no link do telão.</p>
        </>
      ) : falha ? (
        <>
          <h1 className={t.centroTitulo}>Não foi possível abrir o telão</h1>
          <p className={t.centroTexto}>{falha.message} Tentando de novo.</p>
        </>
      ) : (
        <p className={t.centroTexto} role="status">
          Carregando
        </p>
      )}
    </main>
  );
}

/** Votação em andamento: contagem, QR do link de voto e os candidatos. */
function Andamento({
  eleicao,
  status,
  votaram,
  total,
  origem,
  codigo,
}: {
  eleicao: Eleicao;
  status: StatusEleicao;
  votaram: number;
  total: number;
  origem: string | null;
  codigo: string;
}) {
  const fracao = total > 0 ? votaram / total : 0;
  const link = origem && `${origem}/v/${encodeURIComponent(codigo)}`;
  const mostrarQr = link && (status === "rascunho" || status === "aberta");
  return (
    <>
      <section className={t.meio}>
        <div>
          <h1 className={t.titulo}>{eleicao.titulo}</h1>
          <div className={t.contagem}>
            <p className={t.numeros}>
              {votaram}
              <span className={t.total}>de {total}</span>
            </p>
            <p className={t.legenda}>
              {eleicao.vocabulario.unidade.plural} votaram
            </p>
            <div
              className={t.barra}
              role="progressbar"
              aria-label={`${maiuscula(eleicao.vocabulario.unidade.plural)} que votaram`}
              aria-valuemin={0}
              aria-valuemax={total}
              aria-valuenow={votaram}
            >
              <div
                className={t.preenchido}
                style={{ width: `${fracao * 100}%` }}
              />
            </div>
            <span className={t.porcentagem}>{porcentagem.format(fracao)}</span>
          </div>
        </div>
        {mostrarQr && (
          <div className={t.qrCaixa}>
            <Qr texto={link} className={t.qr} />
            <p className={t.qrTexto}>Aponte a câmera do celular para votar</p>
            <p className={t.url}>{link.replace(/^https?:\/\//, "")}</p>
          </div>
        )}
        {status === "encerrada" && (
          <div className={t.aguardaResultado}>
            <p className={t.aguardaTitulo}>Votação encerrada</p>
            <p className={t.aguardaTexto}>
              O resultado aparece aqui quando for publicado.
            </p>
          </div>
        )}
      </section>
      <ul className={t.candidatos} aria-label="Candidatos">
        {eleicao.candidatos.map((c) => (
          <li key={c.id} className={t.candidato}>
            <FotoCandidato
              candidato={c}
              classeFoto={t.foto}
              classeIniciais={t.iniciais}
            />
            <span>
              <span className={t.nome}>{c.nome}</span>
              {c.apartamento && (
                <span className={t.apto}>
                  {c.apartamento.bloco} · {c.apartamento.rotulo}
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
