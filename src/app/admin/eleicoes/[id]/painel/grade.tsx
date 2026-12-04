// Grade das unidades do painel ao vivo, por bloco, com a legenda das cores.
import { maiuscula, type Termo } from "@/lib/vocabulario";
import { Icone } from "@/ui/icone";

import estilos from "../../../admin.module.css";
import { rotuloCurto as curto } from "../../../formato";
import proprio from "./painel.module.css";
import { type Apto, nomeSituacao, situacao, SITUACOES } from "./situacao";

export function GradeApartamentos({
  blocos,
  unidade,
  aoAbrir,
}: {
  blocos: Map<string, Apto[]>;
  unidade: Termo;
  aoAbrir: (apartamentoId: number) => void;
}) {
  return (
    <section className={estilos.cartao}>
      <div className={estilos.cartaoCabeca}>
        <h2 className={estilos.cartaoTitulo}>{maiuscula(unidade.plural)}</h2>
        <ul className={proprio.legenda}>
          {SITUACOES.map((s) => (
            <li key={s}>
              <span className={`${proprio.amostra} ${proprio[s]}`} />
              {nomeSituacao(s, unidade)}
            </li>
          ))}
        </ul>
      </div>
      {[...blocos].map(([bloco, aptos]) => (
        <div key={bloco} className={proprio.bloco}>
          <h3 className={proprio.blocoTitulo}>
            {bloco}
            <span>
              {aptos.filter((a) => a.votouEm).length}/{aptos.length}
            </span>
          </h3>
          <div className={proprio.grade}>
            {aptos.map((a) => {
              const s = situacao(a);
              return (
                <button
                  key={a.id}
                  type="button"
                  className={`${proprio.apto} ${proprio[s]}`}
                  onClick={() => aoAbrir(a.id)}
                  aria-label={`${a.bloco}, ${a.rotulo}: ${nomeSituacao(s, unidade)}`}
                  title={`${a.rotulo}: ${nomeSituacao(s, unidade)}`}
                >
                  <span className={proprio.aptoTexto}>{curto(a.rotulo)}</span>
                  {s === "votou" && (
                    <Icone nome="check" tamanho={12} traco={2} />
                  )}
                  {s === "bloqueado" && (
                    <Icone nome="lock" tamanho={12} traco={2} />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </section>
  );
}
