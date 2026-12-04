import { gradeDaEleicao } from "@/lib/consultas-publicas";

import { eleicaoPorCodigo, responder } from "../../comum";

/** Grade de apartamentos com a situação de cada um na eleição. */
export async function GET(
  _req: Request,
  ctx: RouteContext<"/api/e/[codigo]/apartamentos">,
) {
  return responder(async () => {
    const el = await eleicaoPorCodigo(ctx.params);
    return gradeDaEleicao(el);
  });
}
