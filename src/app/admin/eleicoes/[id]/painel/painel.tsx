"use client";

import Link from "next/link";
import { useState } from "react";

import { agrupar } from "@/lib/agrupar";
import {
  concordar,
  deduzirVocabulario,
  genero,
  maiuscula,
  type Termo,
} from "@/lib/vocabulario";
import { Selo } from "@/ui/selo";
import { useConsultaPeriodica } from "@/ui/use-consulta-periodica";

import estilos from "../../../admin.module.css";
import { chamarApi } from "../../../cliente";
import { hora, type Json, NOME_ORIGEM } from "../../../formato";
import { Alerta, Cabecalho, LinkBotao, SeloStatus } from "../../../pecas";
import { DetalheApartamento, Desbloquear } from "./detalhe-apartamento";
import { GradeApartamentos } from "./grade";
import proprio from "./painel.module.css";
import type { Apto, Dados } from "./situacao";

export type { Json };

const INTERVALO = 2000;

export function Painel({ inicial }: { inicial: Dados }) {
  const [dados, setDados] = useState(inicial);
  const [offline, setOffline] = useState(false);
  const [aberto, setAberto] = useState<number | null>(null);
  const url = `/api/admin/eleicoes/${inicial.eleicao.id}/painel`;

  const atualizar = async (sinal?: AbortSignal) => {
    try {
      setDados(await chamarApi<Dados>(url, { metodo: "GET" }, sinal));
      setOffline(false);
    } catch (erro) {
      if (!sinal?.aborted) setOffline(true);
      throw erro;
    }
  };
  useConsultaPeriodica(atualizar, INTERVALO);

  const { eleicao, contadores } = dados;
  const { unidade } = deduzirVocabulario(dados.apartamentos);
  const blocos = agrupar(dados.apartamentos, (a) => a.bloco);
  const bloqueados = dados.apartamentos.filter(
    (a) => a.bloqueado && !a.votouEm,
  );
  const soMesa = dados.apartamentos.filter((a) => a.soMesa && !a.votouEm);
  const selecionado = dados.apartamentos.find((a) => a.id === aberto) ?? null;
  const porcento =
    contadores.total === 0
      ? 0
      : Math.round((contadores.votaram / contadores.total) * 100);

  return (
    <main className={estilos.pagina}>
      <Cabecalho
        olho={
          <>
            <Link href="/admin/eleicoes">Eleições</Link>
            <span>/</span>
            <Link href={`/admin/eleicoes/${eleicao.id}`}>{eleicao.titulo}</Link>
            <span>/</span>
            <SeloStatus status={eleicao.status} />
          </>
        }
        titulo="Painel ao vivo"
        sub={`${eleicao.empreendimento}. Atualiza a cada 2 segundos.`}
        acoes={
          <>
            <LinkBotao
              href={`/telao/${eleicao.codigo}`}
              icone="external-link"
              externo
            >
              Telão
            </LinkBotao>
            <LinkBotao href={`/admin/eleicoes/${eleicao.id}`}>
              Configuração
            </LinkBotao>
          </>
        }
      />

      <div className={estilos.pilha}>
        {offline && (
          <Alerta tom="aviso">
            Sem conexão com o servidor. Os números podem estar atrasados;
            tentando de novo.
          </Alerta>
        )}
        {eleicao.status !== "aberta" && (
          <Alerta tom="info">
            {eleicao.status === "rascunho"
              ? "A votação ainda não foi aberta."
              : "A votação está encerrada."}
          </Alerta>
        )}

        <Numeros
          contadores={contadores}
          porcento={porcento}
          unidade={unidade}
        />

        <div className={estilos.duas}>
          <GradeApartamentos
            blocos={blocos}
            unidade={unidade}
            aoAbrir={setAberto}
          />

          <Pendencias
            eleicaoId={eleicao.id}
            bloqueados={bloqueados}
            ultimos={dados.ultimos}
            soMesa={soMesa}
            unidade={unidade}
            aoDesbloquear={() => atualizar()}
          />
        </div>
      </div>

      {selecionado && (
        <DetalheApartamento
          selecionado={selecionado}
          limiteTentativas={dados.limiteTentativas}
          unidade={unidade}
          eleicaoId={eleicao.id}
          aoFechar={() => setAberto(null)}
          aoDesbloquear={async () => {
            await atualizar();
            setAberto(null);
          }}
        />
      )}
    </main>
  );
}

function Numeros({
  contadores,
  porcento,
  unidade,
}: {
  contadores: Dados["contadores"];
  porcento: number;
  unidade: Termo;
}) {
  return (
    <>
      <div className={estilos.numeros}>
        <div className={`${estilos.numero} ${estilos.numeroDestaque}`}>
          <span className={estilos.olho}>Votaram</span>
          <span className={estilos.numeroValor}>
            {contadores.votaram}
            <span className={proprio.de}> de {contadores.total}</span>
          </span>
        </div>
        <div className={estilos.numero}>
          <span className={estilos.olho}>Faltam</span>
          <span className={estilos.numeroValor}>{contadores.faltam}</span>
        </div>
        <div className={estilos.numero}>
          <span className={estilos.olho}>
            {maiuscula(concordar(unidade, "bloqueados"))}
          </span>
          <span
            className={`${estilos.numeroValor} ${contadores.bloqueados > 0 ? proprio.alarme : ""}`}
          >
            {contadores.bloqueados}
          </span>
        </div>
        <div className={estilos.numero}>
          <span className={estilos.olho}>Só pela mesa</span>
          <span className={estilos.numeroValor}>{contadores.soMesa}</span>
        </div>
      </div>
      <div
        className={proprio.barra}
        role="progressbar"
        aria-valuenow={porcento}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`${maiuscula(unidade.plural)} que votaram`}
      >
        <span style={{ width: `${porcento}%` }} />
      </div>
    </>
  );
}

/** Coluna ao lado da grade: quem está bloqueado, os últimos votos e quem só vota pela mesa. */
function Pendencias({
  eleicaoId,
  bloqueados,
  ultimos,
  soMesa,
  unidade,
  aoDesbloquear,
}: {
  eleicaoId: number;
  bloqueados: Apto[];
  ultimos: Dados["ultimos"];
  soMesa: Apto[];
  unidade: Termo;
  aoDesbloquear: () => Promise<void>;
}) {
  return (
    <div className={estilos.pilha}>
      <section className={estilos.cartao}>
        <h2 className={estilos.cartaoTitulo}>
          {maiuscula(concordar(unidade, "bloqueados"))} ({bloqueados.length})
        </h2>
        {bloqueados.length === 0 ? (
          <p className={estilos.texto}>
            {genero(unidade, "Nenhum", "Nenhuma")} {unidade.singular}{" "}
            {genero(unidade, "bloqueado", "bloqueada")}.
          </p>
        ) : (
          <div className={estilos.lista}>
            {bloqueados.map((a) => (
              <div key={a.id} className={estilos.linha}>
                <span className={estilos.linhaPrincipal}>
                  {a.bloco}, {a.rotulo}
                </span>
                <Desbloquear
                  eleicaoId={eleicaoId}
                  apartamentoId={a.id}
                  aoDesbloquear={aoDesbloquear}
                />
              </div>
            ))}
          </div>
        )}
      </section>

      <section className={estilos.cartao}>
        <h2 className={estilos.cartaoTitulo}>Últimos votos</h2>
        {ultimos.length === 0 ? (
          <p className={estilos.texto}>Nenhum voto ainda.</p>
        ) : (
          <div className={estilos.lista}>
            {ultimos.map((v) => (
              <div key={v.votoId} className={estilos.linha}>
                <div className={estilos.linhaPrincipal}>
                  <span>
                    {v.bloco}, {v.rotulo}
                  </span>
                  <span className={estilos.linhaMeta}>{v.nome}</span>
                </div>
                <span className={estilos.mono}>{hora(v.horario)}</span>
                <Selo tom={v.origem === "mesa" ? "aviso" : "neutro"}>
                  {NOME_ORIGEM[v.origem]}
                </Selo>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className={estilos.cartao}>
        <h2 className={estilos.cartaoTitulo}>
          Só pela mesa, sem voto ({soMesa.length})
        </h2>
        {soMesa.length === 0 ? (
          <p className={estilos.texto}>Nenhum pendente.</p>
        ) : (
          <p className={proprio.listaCurta}>
            {soMesa.map((a) => `${a.bloco}, ${a.rotulo}`).join(" · ")}
          </p>
        )}
      </section>
    </div>
  );
}
