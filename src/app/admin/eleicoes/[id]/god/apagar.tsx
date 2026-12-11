"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Botao } from "@/ui/botao";

import estilos from "../../../admin.module.css";
import { chamarApi } from "../../../cliente";
import { DialogoMotivo } from "../../../motivo";
import { Alerta } from "../../../pecas";
import type { EleicaoGod } from "./tipos";

const plural = (n: number, um: string, varios: string) =>
  `${n} ${n === 1 ? um : varios}`;

/**
 * Apagar a eleição inteira, mesmo com votos. Só o godmode tem este botão; a
 * confirmação diz o que se perde e pede o motivo, que fica no log.
 */
export function Apagar({
  eleicao,
  votos,
  candidatos,
}: {
  eleicao: EleicaoGod;
  votos: number;
  candidatos: number;
}) {
  const router = useRouter();
  const [dialogo, setDialogo] = useState(false);

  return (
    <div className={estilos.pilha}>
      <section className={estilos.cartao}>
        <h2 className={estilos.cartaoTitulo}>Apagar eleição</h2>
        <p className={estilos.texto}>
          Apaga a eleição de vez, com os votos, os candidatos, as tentativas de
          documento e o link de votação. O log de auditoria fica.
        </p>
        <Botao
          variante="perigo"
          iconeEsquerda="trash-2"
          onClick={() => setDialogo(true)}
        >
          Apagar eleição
        </Botao>
      </section>

      {dialogo && (
        <DialogoMotivo
          perigo
          titulo="Apagar a eleição?"
          descricao={`"${eleicao.titulo}" será apagada de vez.`}
          rotuloConfirmar="Apagar eleição"
          aoFechar={() => setDialogo(false)}
          aoConfirmar={async (motivo) => {
            await chamarApi(`/api/admin/eleicoes/${eleicao.id}/apagar`, {
              corpo: { motivo },
            });
            router.replace("/admin/eleicoes");
            router.refresh();
          }}
        >
          <Alerta>
            Se apagar, perde tudo: {plural(votos, "voto", "votos")},{" "}
            {plural(candidatos, "candidato", "candidatos")}, as tentativas e o
            resultado. Não dá para desfazer.
            {eleicao.status === "aberta" &&
              " A votação está aberta: o link para de aceitar votos na hora."}
          </Alerta>
        </DialogoMotivo>
      )}
    </div>
  );
}
