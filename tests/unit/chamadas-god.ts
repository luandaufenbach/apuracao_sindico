// Passos comuns dos testes das rotas do godmode: monta o Request, lê a
// resposta, faz login e vota. Quem importa troca o `next/headers` por um pote
// de cookies em memória com vi.mock no próprio arquivo de teste.
import bcrypt from "bcryptjs";
import { and, eq } from "drizzle-orm";
import { expect } from "vitest";

import { GET as getRelatorio } from "@/app/api/admin/eleicoes/[id]/relatorio/route";
import { POST as postMesa } from "@/app/api/admin/eleicoes/[id]/voto-mesa/route";
import { POST as postLogin } from "@/app/api/admin/login/route";
import { db } from "@/db";
import { usuarioAdmin, voto } from "@/db/schema";
import { verificarDocumento, votar } from "@/lib/regras-voto";

import type { Cenario } from "./cenario";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Corpo = Record<string, any>;

export const BASE = "http://localhost:3000/api/admin";
const MESMA_ORIGEM = {
  origin: "http://localhost:3000",
  host: "localhost:3000",
};
export const params = <P>(p: P) => ({ params: Promise.resolve(p) });

export async function ler(resposta: Promise<Response>) {
  const r = await resposta;
  return { status: r.status, corpo: (await r.json()) as Corpo };
}

export const post = (url: string, corpo: unknown) =>
  new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...MESMA_ORIGEM },
    body: JSON.stringify(corpo),
  });
export const get = (url: string) =>
  new Request(url, { headers: { host: "localhost:3000" } });

const SENHA = "senha-de-teste-123";

export async function entrarComo(c: Cenario, quem: "operador" | "god") {
  const id = quem === "operador" ? c.operadorId : c.godId;
  const [u] = await db
    .update(usuarioAdmin)
    .set({ senhaHash: await bcrypt.hash(SENHA, 4) })
    .where(eq(usuarioAdmin.id, id))
    .returning({ email: usuarioAdmin.email });
  const r = await ler(
    postLogin(post(`${BASE}/login`, { email: u.email, senha: SENHA })),
  );
  expect(r.status).toBe(200);
}

export async function votarPeloDocumento(
  c: Cenario,
  apartamentoId: number,
  documento: string,
  candidato = 0,
): Promise<number> {
  const v = await verificarDocumento({
    eleicaoId: c.eleicaoId,
    apartamentoId,
    documento,
  });
  if (!v.ok) throw new Error(`verificação falhou: ${v.erro}`);
  const r = await votar({
    eleicaoId: c.eleicaoId,
    apartamentoId,
    compradorId: v.compradorId,
    candidatoId: c.candidatos[candidato],
  });
  if (!r.ok) throw new Error(`voto não gravou: ${r.erro}`);
  return r.votoId;
}

export const votosValidos = (c: Cenario, apartamentoId: number) =>
  db
    .select()
    .from(voto)
    .where(
      and(
        eq(voto.eleicaoId, c.eleicaoId),
        eq(voto.apartamentoId, apartamentoId),
        eq(voto.status, "valido"),
      ),
    );

export const naEleicao = (c: Cenario) => params({ id: String(c.eleicaoId) });
export const noVoto = (votoId: number) => params({ id: String(votoId) });

export const mesa = (c: Cenario, corpo: Corpo) =>
  ler(
    postMesa(
      post(`${BASE}/eleicoes/${c.eleicaoId}/voto-mesa`, {
        candidatoId: c.candidatos[1],
        nome: "Dono da permuta",
        documento: c.doc.estranho,
        motivo: "Permuta sem documento no cadastro",
        ...corpo,
      }),
      naEleicao(c),
    ),
  );

export const relatorio = async (c: Cenario) =>
  (
    await ler(
      getRelatorio(
        get(`${BASE}/eleicoes/${c.eleicaoId}/relatorio`),
        naEleicao(c),
      ),
    )
  ).corpo;
