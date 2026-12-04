// Cartão de um voto encontrado na busca do godmode: candidato, quem votou,
// histórico e, se o voto é válido, os botões de mover e anular.
import { Botao } from "@/ui/botao";
import { Selo } from "@/ui/selo";

import estilos from "../../../admin.module.css";
import { dataHora, NOME_ACAO, NOME_ORIGEM } from "../../../formato";
import proprio from "./god.module.css";
import type { VotoGod } from "./tipos";

export type Acao = { tipo: "anular" | "mover"; voto: VotoGod };

export function CartaoVoto({
  voto: v,
  podeAnular,
  aoAgir,
}: {
  voto: VotoGod;
  podeAnular: boolean;
  aoAgir: (acao: Acao) => void;
}) {
  const valido = v.status === "valido";
  return (
    <section className={estilos.cartao}>
      <div className={estilos.cartaoCabeca}>
        <h3 className={estilos.cartaoTitulo}>{v.rotulo}</h3>
        <div className={proprio.selos}>
          <Selo tom={v.origem === "mesa" ? "aviso" : "neutro"}>
            {NOME_ORIGEM[v.origem]}
          </Selo>
          <Selo tom={valido ? "sucesso" : "perigo"}>
            {valido ? "Válido" : "Anulado"}
          </Selo>
        </div>
      </div>
      <div className={proprio.escolha}>
        <span className={estilos.olho}>Candidato escolhido</span>
        <span className={proprio.escolhaNome}>{v.candidato}</span>
      </div>
      <dl className={proprio.dados}>
        <div>
          <dt>Quem votou</dt>
          <dd>{v.nome}</dd>
        </div>
        <div>
          <dt>Documento</dt>
          <dd className={estilos.mono}>{v.documento}</dd>
        </div>
        <div>
          <dt>Horário</dt>
          <dd>{dataHora(v.horario)}</dd>
        </div>
        <div>
          <dt>Comprovante</dt>
          <dd className={proprio.codigo}>{v.comprovante}</dd>
        </div>
      </dl>
      {v.historico.length > 0 && (
        <div>
          <h4 className={estilos.olho}>Histórico</h4>
          <ul className={proprio.historico}>
            {v.historico.map((h) => (
              <li key={h.id}>
                <span className={estilos.linhaMeta}>
                  {dataHora(h.criadoEm)} · {h.usuario ?? "—"}
                </span>
                <span>
                  {NOME_ACAO[h.acao] ?? h.acao}
                  {h.detalhe && h.acao !== "voto.mesa" ? `: ${h.detalhe}` : ""}
                </span>
                {h.motivo && <span className={proprio.motivo}>{h.motivo}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
      {valido && (
        <div className={estilos.acoes}>
          <Botao
            variante="contorno"
            onClick={() => aoAgir({ tipo: "mover", voto: v })}
          >
            Mover
          </Botao>
          {podeAnular && (
            <Botao
              variante="contorno"
              onClick={() => aoAgir({ tipo: "anular", voto: v })}
            >
              Anular
            </Botao>
          )}
        </div>
      )}
    </section>
  );
}
