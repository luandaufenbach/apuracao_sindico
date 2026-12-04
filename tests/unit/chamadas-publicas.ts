// Chamadas às rotas da API pública nos testes de integração: monta o
// Request, lê a resposta e prepara o cenário com o código da eleição.
import { eq } from "drizzle-orm";
import { expect } from "vitest";

import { GET as getEleicao } from "@/app/api/e/[codigo]/route";
import { GET as getApartamentos } from "@/app/api/e/[codigo]/apartamentos/route";
import { GET as getDica } from "@/app/api/e/[codigo]/apartamentos/[id]/dica/route";
import { GET as getTelao } from "@/app/api/e/[codigo]/telao/route";
import { POST as postVerificar } from "@/app/api/e/[codigo]/verificar/route";
import { POST as postVotar } from "@/app/api/e/[codigo]/votar/route";
import { db } from "@/db";
import { eleicao } from "@/db/schema";

import { type Cenario, criarCenario } from "./cenario";

// Corpo JSON livre: cada teste confere os campos que importam.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Corpo = Record<string, any>;
export type Resposta = { status: number; corpo: Corpo };

export const URL_BASE = "http://localhost/api/e";
export const IP = { "x-forwarded-for": "177.10.20.30" };
export const params = <P>(p: P) => ({ params: Promise.resolve(p) });

export async function ler(resposta: Promise<Response>): Promise<Resposta> {
  const r = await resposta;
  return { status: r.status, corpo: await r.json() };
}

export const post = (url: string, corpo: unknown) =>
  new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...IP },
    body: typeof corpo === "string" ? corpo : JSON.stringify(corpo),
  });
export const get = (url: string) => new Request(url, { headers: IP });

export const api = {
  eleicao: (codigo: string) =>
    ler(getEleicao(get(`${URL_BASE}/${codigo}`), params({ codigo }))),
  apartamentos: (codigo: string) =>
    ler(
      getApartamentos(
        get(`${URL_BASE}/${codigo}/apartamentos`),
        params({ codigo }),
      ),
    ),
  dica: (codigo: string, id: number | string) =>
    ler(
      getDica(
        get(`${URL_BASE}/${codigo}/apartamentos/${id}/dica`),
        params({ codigo, id: String(id) }),
      ),
    ),
  verificar: (codigo: string, corpo: unknown) =>
    ler(
      postVerificar(
        post(`${URL_BASE}/${codigo}/verificar`, corpo),
        params({ codigo }),
      ),
    ),
  votar: (codigo: string, corpo: unknown) =>
    ler(
      postVotar(post(`${URL_BASE}/${codigo}/votar`, corpo), params({ codigo })),
    ),
  telao: (codigo: string) =>
    ler(getTelao(get(`${URL_BASE}/${codigo}/telao`), params({ codigo }))),
};

export type Preparado = Cenario & { codigo: string };

export async function preparar(
  status?: Parameters<typeof criarCenario>[0],
): Promise<Preparado> {
  const c = await criarCenario(status);
  const [el] = await db
    .select({ codigo: eleicao.codigo })
    .from(eleicao)
    .where(eq(eleicao.id, c.eleicaoId));
  return { ...c, codigo: el.codigo };
}

export const mudarStatus = (c: Cenario, status: "encerrada" | "publicada") =>
  db.update(eleicao).set({ status }).where(eq(eleicao.id, c.eleicaoId));

export const formatarCpf = (d: string) =>
  `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;

/** Verifica o documento e devolve o token; falha o teste se não conferir. */
export async function tokenDe(
  c: Preparado,
  apartamentoId: number,
  documento: string,
) {
  const r = await api.verificar(c.codigo, { apartamentoId, documento });
  expect(r.corpo).toMatchObject({ ok: true });
  return r.corpo.token as string;
}

/** CPF válido, de ninguém do cenário, para contar tentativa. */
export const errar = (c: Preparado, apartamentoId: number) =>
  api.verificar(c.codigo, { apartamentoId, documento: c.doc.estranho });

export const SEM_CODIGO = "nao-existe-esta-eleicao";
