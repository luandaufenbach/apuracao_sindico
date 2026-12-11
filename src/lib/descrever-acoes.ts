// Descrição das ações do log de auditoria: um texto curto de cada ação, com os
// apartamentos pelo rótulo no lugar dos ids que o log guarda. Serve ao
// relatório, à auditoria e ao histórico de cada voto.
import { inArray } from "drizzle-orm";

import { db } from "@/db";
import { apartamento } from "@/db/schema";

import { rotuloApto } from "./rotulo-apartamento";

async function rotulosDosApartamentos(
  ids: number[],
): Promise<Map<number, string>> {
  if (ids.length === 0) return new Map();
  const linhas = await db
    .select({
      id: apartamento.id,
      bloco: apartamento.bloco,
      rotulo: apartamento.rotulo,
    })
    .from(apartamento)
    .where(inArray(apartamento.id, [...new Set(ids)]));
  return new Map(linhas.map((a) => [a.id, rotuloApto(a)]));
}

// --- Descrição das ações -------------------------------------------------------

type LinhaLog = {
  id: number;
  acao: string;
  alvo: string | null;
  dados: Record<string, unknown> | null;
};

const numero = (v: unknown) =>
  typeof v === "number" && Number.isInteger(v) ? v : null;
export const numeros = (v: unknown) =>
  Array.isArray(v) ? v.map(numero).filter((n): n is number => n !== null) : [];
const texto = (v: unknown) => (typeof v === "string" ? v : null);

/** `voto:12` com tipo `voto` vira 12. */
export function idDoAlvo(alvo: string | null, tipo: string): number | null {
  const m = alvo?.match(/^([a-z_]+):(\d{1,10})$/);
  return m && m[1] === tipo ? Number(m[2]) : null;
}

/**
 * Texto curto de cada ação, para o relatório e a auditoria: apartamentos pelo
 * rótulo, no lugar dos ids que o log guarda.
 */
export async function descreverAcoes(
  linhas: LinhaLog[],
): Promise<Map<number, string | null>> {
  const ids: number[] = [];
  for (const l of linhas) {
    const d = l.dados ?? {};
    ids.push(...numeros(d.apartamentoIds));
    for (const v of [d.apartamentoId, d.de, d.para]) {
      const n = numero(v);
      if (n !== null) ids.push(n);
    }
    const alvo = idDoAlvo(l.alvo, "apartamento");
    if (alvo !== null) ids.push(alvo);
  }
  const rotulos = await rotulosDosApartamentos(ids);
  const apto = (v: unknown) => {
    const n = numero(v);
    return n === null ? null : (rotulos.get(n) ?? `unidade ${n}`);
  };
  return new Map(linhas.map((l) => [l.id, descrever(l, apto)]));
}

/** Rótulo do apartamento pelo id; null se o valor não é id. */
type Apto = (v: unknown) => string | null;
type Descricao = (
  d: Record<string, unknown>,
  l: LinhaLog,
  apto: Apto,
) => string | null;

function descreverFalha(
  d: Record<string, unknown>,
  l: LinhaLog,
  apto: Apto,
): string | null {
  const a = apto(idDoAlvo(l.alvo, "apartamento"));
  const n = numero(d.tentativas);
  if (!a || n === null) return a;
  return `${a} · ${n} ${n === 1 ? "tentativa" : "tentativas"}${d.bloqueado === true ? ", bloqueado" : ""}`;
}

function descreverUsuario(d: Record<string, unknown>): string | null {
  const nome = texto(d.nome);
  const papel = texto(d.papel);
  if (!nome) return null;
  return papel ? `${nome} (${papel === "god" ? "god" : "operador"})` : nome;
}

/** `"Título" · 12 votos, 1 anulado, 2 candidatos`; logs antigos só com o título. */
function descreverEleicaoApagada(d: Record<string, unknown>): string | null {
  const titulo = texto(d.titulo);
  if (!titulo) return null;
  const partes = (
    [
      [d.votos, "voto", "votos"],
      [d.anulados, "anulado", "anulados"],
      [d.candidatos, "candidato", "candidatos"],
    ] as const
  ).flatMap(([v, um, varios]) => {
    const n = numero(v);
    return n === null ? [] : [`${n} ${n === 1 ? um : varios}`];
  });
  return partes.length > 0
    ? `"${titulo}" · ${partes.join(", ")}`
    : `"${titulo}"`;
}

/** Como cada ação vira texto. Ação fora desta lista fica sem descrição. */
const DESCRICOES = new Map<string, Descricao>([
  [
    "voto.mesa",
    (d, _l, apto) => {
      const rotulos = numeros(d.apartamentoIds).map(apto);
      return rotulos.length > 0 ? rotulos.join("; ") : null;
    },
  ],
  ["voto.anular", (d, _l, apto) => apto(d.apartamentoId)],
  [
    "voto.mover",
    (d, _l, apto) => {
      const de = apto(d.de);
      const para = apto(d.para);
      return de && para ? `de ${de} para ${para}` : null;
    },
  ],
  ["apto.desbloquear", (_d, l, apto) => apto(idDoAlvo(l.alvo, "apartamento"))],
  ["documento.falha", descreverFalha],
  [
    "eleicao.reabrir",
    (d) => {
      const de = texto(d.de);
      const para = texto(d.para);
      return de && para ? `de ${de} para ${para}` : null;
    },
  ],
  ["eleicao.apagar", descreverEleicaoApagada],
  [
    "eleicao.zerar",
    (d) => {
      const n = numero(d.votos);
      return n === null
        ? null
        : `${n} ${n === 1 ? "voto apagado" : "votos apagados"}`;
    },
  ],
  ["usuario.criar", descreverUsuario],
  ["usuario.desativar", descreverUsuario],
]);

function descrever(l: LinhaLog, apto: Apto): string | null {
  const descricao = DESCRICOES.get(l.acao);
  return descricao ? descricao(l.dados ?? {}, l, apto) : null;
}
