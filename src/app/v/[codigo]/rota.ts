// Onde o eleitor está, lido da URL: o voltar do celular volta um passo e
// recarregar a página mantém o lugar. Token e documento nunca vão para a URL.
import { z } from "zod/mini";

export type Rota =
  | { tela: "inicio" }
  | { tela: "grade"; bloco: string }
  | { tela: "apartamento"; apartamentoId: number; candidato: boolean }
  | { tela: "comprovante" };

const parametrosRota = z.object({
  bloco: z.optional(z.string().check(z.minLength(1), z.maxLength(100))),
  apto: z.optional(z.coerce.number().check(z.int(), z.positive())),
  etapa: z.optional(z.enum(["candidato", "comprovante"])),
});

/** Link com parâmetro inválido leva ao início. */
export function lerRota(busca: URLSearchParams): Rota {
  const lido = parametrosRota.safeParse(Object.fromEntries(busca));
  if (!lido.success) return { tela: "inicio" };
  const { bloco, apto, etapa } = lido.data;
  if (etapa === "comprovante") return { tela: "comprovante" };
  if (apto) {
    return {
      tela: "apartamento",
      apartamentoId: apto,
      candidato: etapa === "candidato",
    };
  }
  return bloco ? { tela: "grade", bloco } : { tela: "inicio" };
}

export function buscaDe(rota: Rota): string {
  const p = new URLSearchParams();
  if (rota.tela === "grade") p.set("bloco", rota.bloco);
  if (rota.tela === "apartamento") {
    p.set("apto", String(rota.apartamentoId));
    if (rota.candidato) p.set("etapa", "candidato");
  }
  if (rota.tela === "comprovante") p.set("etapa", "comprovante");
  const texto = p.toString();
  return texto ? `?${texto}` : "";
}

/**
 * Navega pela URL sem duplicar o histórico: destino igual à tela atual não
 * empilha nada, e destino igual à entrada anterior volta para ela. O estado
 * guarda a marca `apuracao` (a entrada anterior é a tela de antes) e a URL dela.
 */
export function ir(destino: Rota, modo: "empilhar" | "trocar" = "empilhar") {
  const atual = window.location.pathname + window.location.search;
  const url = window.location.pathname + buscaDe(destino);
  const estado = window.history.state;
  if (url === atual) return;
  if (estado?.apuracao === true && estado.anterior === url) {
    window.history.back();
  } else if (modo === "empilhar") {
    window.history.pushState({ apuracao: true, anterior: atual }, "", url);
  } else {
    window.history.replaceState(
      { apuracao: estado?.apuracao === true, anterior: estado?.anterior },
      "",
      url,
    );
  }
}

/** Voltar do app: a entrada anterior, se for desta votação; senão, a tela pai. */
export function voltar(pai: Rota) {
  if (window.history.state?.apuracao === true) window.history.back();
  else ir(pai, "trocar");
}
