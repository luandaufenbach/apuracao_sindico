import { z } from "zod";

import { apagarEleicao } from "@/lib/godmode";

import { idDaRota, lerCorpo, rotaGod } from "../../../comum";

const corpoMotivo = z.object({ motivo: z.string() });

/** Apaga a eleição com votos, candidatos e tentativas (só god, com motivo). */
export async function POST(
  req: Request,
  ctx: RouteContext<"/api/admin/eleicoes/[id]/apagar">,
) {
  return rotaGod(req, async (usuario) => {
    const { motivo } = await lerCorpo(req, corpoMotivo);
    return apagarEleicao({
      eleicaoId: await idDaRota(ctx.params),
      usuarioId: usuario.id,
      motivo,
    });
  });
}
