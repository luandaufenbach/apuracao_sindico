// Situação de cada unidade no painel ao vivo, com o nome que a tela mostra.
import type { DadosPainel } from "@/lib/painel";
import { concordar, maiuscula, type Termo } from "@/lib/vocabulario";

import type { Json } from "../../../formato";

export type Dados = Json<DadosPainel>;
export type Apto = Dados["apartamentos"][number];

export type Situacao = "votou" | "bloqueado" | "mesa" | "falta";
export const situacao = (a: Apto): Situacao =>
  a.votouEm ? "votou" : a.bloqueado ? "bloqueado" : a.soMesa ? "mesa" : "falta";
export const SITUACOES: Situacao[] = ["votou", "bloqueado", "mesa", "falta"];
/** `Bloqueado` ou `Bloqueada`, conforme a unidade. */
export const nomeSituacao = (s: Situacao, unidade: Termo) =>
  ({
    votou: "Votou",
    bloqueado: maiuscula(concordar(unidade, "bloqueado")),
    mesa: "Só pela mesa",
    falta: "Falta votar",
  })[s];
