// Resultado no telão, com a eleição publicada: votos de cada candidato, do
// mais votado para o menos votado.
import type { Eleicao, Telao as Placar } from "@/lib/api-publica";
import { FotoCandidato } from "@/ui/foto-candidato";

import t from "./telao.module.css";

export const porcentagem = new Intl.NumberFormat("pt-BR", {
  style: "percent",
  maximumFractionDigits: 0,
});

export function Resultado({
  eleicao,
  resultado,
  votaram,
  total,
}: {
  eleicao: Eleicao;
  resultado: NonNullable<Placar["resultado"]>;
  votaram: number;
  total: number;
}) {
  // Do mais votado para o menos votado; no empate, a ordem da cédula.
  const linhas = [...resultado].sort((a, b) => b.votos - a.votos);
  const maximo = linhas[0]?.votos ?? 0;
  const empate =
    maximo > 0 && linhas.filter((l) => l.votos === maximo).length > 1;
  return (
    <section className={t.resultado} aria-label="Resultado">
      <h1 className={t.titulo}>{eleicao.titulo}</h1>
      {linhas.map((l) => {
        const candidato = eleicao.candidatos.find(
          (c) => c.id === l.candidatoId,
        );
        const lider = maximo > 0 && l.votos === maximo;
        return (
          <div
            key={l.candidatoId}
            className={`${t.linha} ${lider ? t.vencedor : ""}`}
          >
            <FotoCandidato
              candidato={candidato ?? { nome: l.nome, foto: null }}
              classeFoto={t.foto}
              classeIniciais={t.iniciais}
            />
            <div className={t.linhaMeio}>
              <span className={t.linhaNome}>
                {l.nome}
                {lider && (
                  <span className={`${t.marca} ${empate ? t.marcaEmpate : ""}`}>
                    {empate ? "Empate" : "Mais votado"}
                  </span>
                )}
              </span>
              <div className={t.barraVotos}>
                <span
                  style={{
                    width: `${maximo > 0 ? (l.votos / maximo) * 100 : 0}%`,
                  }}
                />
              </div>
            </div>
            <span className={t.votos}>
              {l.votos}
              <small>
                {l.votos === 1 ? "voto" : "votos"} ·{" "}
                {porcentagem.format(votaram > 0 ? l.votos / votaram : 0)}
              </small>
            </span>
          </div>
        );
      })}
      <p className={t.rodapeResultado}>
        {votaram} de {total} {eleicao.vocabulario.unidade.plural} votaram
      </p>
    </section>
  );
}
