import { participacao, resultadoPorCandidato } from "@/lib/consultas-publicas";

import { eleicaoPorCodigo, responder } from "../../comum";

/** Só dados agregados; o resultado por candidato só com a eleição publicada (R11). */
export async function GET(
  _req: Request,
  ctx: RouteContext<"/api/e/[codigo]/telao">,
) {
  return responder(async () => {
    const el = await eleicaoPorCodigo(ctx.params);
    const { totalApartamentos, votaram } = await participacao(el);
    // O status vai junto para as telas acompanharem abertura e encerramento
    // sem consultar a rota da eleição, que traz as fotos dos candidatos.
    const { status } = el;
    if (status !== "publicada") return { status, totalApartamentos, votaram };

    const resultado = await resultadoPorCandidato(el.id);
    return { status, totalApartamentos, votaram, resultado };
  });
}
