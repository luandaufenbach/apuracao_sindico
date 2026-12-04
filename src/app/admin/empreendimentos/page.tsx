import type { Metadata } from "next";
import Link from "next/link";

import { exigirUsuarioPagina } from "@/lib/auth";
import { listarEmpreendimentos } from "@/lib/cadastro";
import { quantidade } from "@/lib/vocabulario";
import { vocabularioDoEmpreendimento } from "@/lib/vocabulario-banco";

import estilos from "../admin.module.css";
import { Cabecalho } from "../pecas";
import { NovoEmpreendimento } from "./novo";

export const metadata: Metadata = { title: "Empreendimentos" };

export default async function Empreendimentos() {
  await exigirUsuarioPagina();
  const lista = await Promise.all(
    (await listarEmpreendimentos()).map(async (e) => ({
      ...e,
      vocabulario: await vocabularioDoEmpreendimento(e.id),
    })),
  );
  return (
    <main className={estilos.pagina}>
      <Cabecalho
        olho="Cadastro"
        titulo="Empreendimentos"
        sub="Unidades e compradores de cada empreendimento, importados da planilha ou digitados."
      />
      <div className={estilos.duas}>
        <section className={estilos.cartao}>
          {lista.length === 0 ? (
            <p className={estilos.vazio}>Nenhum empreendimento ainda.</p>
          ) : (
            <div className={estilos.lista}>
              {lista.map((e) => (
                <div key={e.id} className={estilos.linha}>
                  <div className={estilos.linhaPrincipal}>
                    <Link
                      href={`/admin/empreendimentos/${e.id}`}
                      className={estilos.linhaTitulo}
                    >
                      {e.nome}
                    </Link>
                    <span className={estilos.linhaMeta}>
                      {quantidade(e.apartamentos, e.vocabulario.unidade)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
        <NovoEmpreendimento />
      </div>
    </main>
  );
}
