import { candidatosDaEleicao } from "@/lib/consultas-publicas";
import { vocabularioDoEmpreendimento } from "@/lib/vocabulario-banco";

import { eleicaoPorCodigo, responder } from "../comum";

/** Dados da eleição para a tela inicial e os cards de candidato. */
export async function GET(_req: Request, ctx: RouteContext<"/api/e/[codigo]">) {
  return responder(async () => {
    const el = await eleicaoPorCodigo(ctx.params);
    const candidatos = await candidatosDaEleicao(el.id);
    return {
      empreendimento: el.empreendimento,
      titulo: el.titulo,
      status: el.status,
      // Apartamento e bloco, lote e quadra...: o telão não recebe a lista de unidades.
      vocabulario: await vocabularioDoEmpreendimento(el.empreendimentoId),
      candidatos: candidatos.map(({ bloco, rotulo, ...c }) => ({
        ...c,
        apartamento: bloco && rotulo ? { bloco, rotulo } : null,
      })),
    };
  });
}
