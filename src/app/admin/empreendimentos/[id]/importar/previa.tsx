"use client";

// Passo 3 da importação: o resumo da prévia, as linhas com erro ou aviso e o
// botão de confirmar.
import type { Comparacao, Previa } from "@/lib/importacao";
import {
  deduzirVocabulario,
  genero,
  maiuscula,
  quantidade,
} from "@/lib/vocabulario";
import { Botao } from "@/ui/botao";
import { Selo } from "@/ui/selo";

import estilos from "../../../admin.module.css";
import { contar, pontuarDocumento } from "../../../formato";
import { Alerta } from "../../../pecas";
import proprio from "./importar.module.css";

export type RespostaPrevia = { previa: Previa; comparacao: Comparacao };

export function PreviaImportacao({
  previa,
  comparacao,
  erro,
  carregando,
  aoConfirmar,
}: RespostaPrevia & {
  erro: string | null;
  carregando: boolean;
  aoConfirmar: () => void;
}) {
  const { resumo } = previa;
  const { unidade } = deduzirVocabulario(previa.apartamentos);
  const comAviso = previa.apartamentos.filter((a) => a.avisos.length > 0);
  return (
    <section className={estilos.cartao}>
      <h2 className={estilos.cartaoTitulo}>3. Prévia</h2>
      <div className={estilos.numeros}>
        <Numero
          rotulo={maiuscula(unidade.plural)}
          valor={resumo.apartamentos}
          destaque
        />
        <Numero rotulo="Votam por CPF" valor={resumo.porCpf} />
        <Numero rotulo="Votam por CNPJ" valor={resumo.porCnpj} />
        <Numero rotulo="Só pela mesa" valor={resumo.soMesa} />
      </div>
      <p className={estilos.texto}>
        {comparacao.novos} novos e {comparacao.atualizados} já cadastrados
        (serão atualizados).{" "}
        {resumo.documentosEmVariosAptos > 0 &&
          `${contar(resumo.documentosEmVariosAptos, "documento aparece", "documentos aparecem")} em mais de ${genero(unidade, "um", "uma")} ${unidade.singular}, o que é normal. `}
        {previa.abasIgnoradas.length > 0 &&
          `Abas ignoradas: ${previa.abasIgnoradas.join(", ")}.`}
      </p>
      {comparacao.foraDaPlanilha.length > 0 && (
        <Alerta tom="aviso">
          {quantidade(comparacao.foraDaPlanilha.length, unidade)} do cadastro
          não estão na planilha e ficam como estão:{" "}
          {comparacao.foraDaPlanilha
            .slice(0, 10)
            .map((a) => `${a.bloco}, ${a.rotulo}`)
            .join("; ")}
          {comparacao.foraDaPlanilha.length > 10 && "..."}
        </Alerta>
      )}

      {previa.erros.length > 0 && (
        <Grupo
          titulo={`Linhas com erro, que ficam de fora (${previa.erros.length})`}
        >
          {previa.erros.map((e) => (
            <Item
              key={e.origem}
              origem={e.origem}
              textos={[e.motivo]}
              tom="perigo"
            />
          ))}
        </Grupo>
      )}
      {previa.ignorados.length > 0 && (
        <Grupo titulo={`Ignoradas (${previa.ignorados.length})`}>
          {previa.ignorados.map((e) => (
            <Item key={e.origem} origem={e.origem} textos={[e.motivo]} />
          ))}
        </Grupo>
      )}
      {comAviso.length > 0 && (
        <Grupo
          titulo={`${maiuscula(unidade.plural)} com aviso (${comAviso.length})`}
        >
          {comAviso.map((a) => (
            <Item
              key={a.origem}
              origem={`${a.bloco}, ${a.rotulo} · ${a.origem}`}
              textos={a.avisos}
              tom={a.soMesa ? "aviso" : "info"}
            />
          ))}
        </Grupo>
      )}

      <details className={proprio.todos}>
        <summary>
          Ver {genero(unidade, "os", "as")}{" "}
          {quantidade(previa.apartamentos.length, unidade)}
        </summary>
        <div className={estilos.lista}>
          {previa.apartamentos.map((a) => (
            <div key={a.origem} className={estilos.linha}>
              <span className={proprio.rotuloPrevia}>
                {a.bloco}, {a.rotulo}
              </span>
              <div className={estilos.linhaPrincipal}>
                {a.compradores.map((c, i) => (
                  <span key={i} className={proprio.compradorPrevia}>
                    {c.nome}{" "}
                    <span className={estilos.linhaMeta}>
                      {c.documento
                        ? pontuarDocumento(c.documento)
                        : "sem documento"}
                    </span>
                  </span>
                ))}
              </div>
              {a.status && <Selo>{a.status}</Selo>}
              {a.soMesa && <Selo tom="aviso">Só pela mesa</Selo>}
            </div>
          ))}
        </div>
      </details>

      {erro && <Alerta>{erro}</Alerta>}
      <div className={estilos.acoes}>
        <Botao
          carregando={carregando}
          disabled={resumo.apartamentos === 0}
          onClick={aoConfirmar}
        >
          Confirmar importação
        </Botao>
      </div>
    </section>
  );
}

function Numero({
  rotulo,
  valor,
  destaque,
}: {
  rotulo: string;
  valor: number;
  destaque?: boolean;
}) {
  return (
    <div
      className={`${estilos.numero} ${destaque ? estilos.numeroDestaque : ""}`}
    >
      <span className={estilos.olho}>{rotulo}</span>
      <span className={estilos.numeroValor}>{valor}</span>
    </div>
  );
}

function Grupo({
  titulo,
  children,
}: {
  titulo: string;
  children: React.ReactNode;
}) {
  return (
    <details className={proprio.grupo} open>
      <summary>{titulo}</summary>
      <div className={estilos.lista}>{children}</div>
    </details>
  );
}

function Item({
  origem,
  textos,
  tom = "neutro",
}: {
  origem: string;
  textos: string[];
  tom?: "neutro" | "aviso" | "perigo" | "info";
}) {
  return (
    <div className={estilos.linha}>
      <div className={estilos.linhaPrincipal}>
        <span className={estilos.linhaMeta}>{origem}</span>
        {textos.map((t) => (
          <span key={t} className={proprio[`texto_${tom}`]}>
            {t}
          </span>
        ))}
      </div>
    </div>
  );
}
