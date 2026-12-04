// Votos por documento (godmode): cada documento com os apartamentos em que é
// comprador e quem votou em cada um, sem revelar o documento inteiro.
import { and, eq, isNotNull } from "drizzle-orm";

import { db } from "@/db";
import { apartamento, comprador, eleicao, voto } from "@/db/schema";

import { mascararDocumento } from "./documento";
import { ordemApartamento } from "./ordem-apartamento";
import { rotuloApto } from "./rotulo-apartamento";

type Origem = (typeof voto.$inferSelect)["origem"];

// --- Votos por documento -----------------------------------------------------

export type ApartamentoDoDocumento = {
  apartamentoId: number;
  rotulo: string;
  /** O documento é de um comprador deste apartamento. */
  noCadastro: boolean;
  /** Voto válido do apartamento, de quem quer que tenha votado. */
  voto: {
    horario: Date;
    nome: string;
    origem: Origem;
    /** O voto foi dado com este documento. */
    comEste: boolean;
  } | null;
};

export type VotosDoDocumento = {
  /** Identifica a linha sem revelar o documento. */
  chave: string;
  /** Mascarado: só os 3 primeiros caracteres. */
  documento: string;
  nome: string;
  /** Apartamentos em que o documento é de um comprador. */
  cadastro: number;
  /** Desses, quantos têm voto válido (de qualquer comprador ou da mesa). */
  votaram: number;
  /** Apartamentos fora do cadastro votados com o documento (mesa, voto movido). */
  foraDoCadastro: number;
  apartamentos: ApartamentoDoDocumento[];
};

/**
 * Cada documento do cadastro, e cada documento usado num voto válido (voto
 * pela mesa de quem não está no cadastro, voto movido), com os apartamentos e
 * quem votou em cada um. Do maior para o menor número de apartamentos.
 */
export async function votosPorDocumento(
  eleicaoId: number,
): Promise<VotosDoDocumento[] | null> {
  const [el] = await db
    .select({ empreendimentoId: eleicao.empreendimentoId })
    .from(eleicao)
    .where(eq(eleicao.id, eleicaoId));
  if (!el) return null;

  const aptos = await db
    .select({
      id: apartamento.id,
      bloco: apartamento.bloco,
      rotulo: apartamento.rotulo,
      votoId: voto.id,
      documento: voto.documento,
      nome: voto.nome,
      origem: voto.origem,
      horario: voto.criadoEm,
    })
    .from(apartamento)
    .leftJoin(
      voto,
      and(
        eq(voto.apartamentoId, apartamento.id),
        eq(voto.eleicaoId, eleicaoId),
        eq(voto.status, "valido"),
      ),
    )
    .where(eq(apartamento.empreendimentoId, el.empreendimentoId))
    .orderBy(...ordemApartamento);
  const compradores = await db
    .select({
      id: comprador.id,
      apartamentoId: comprador.apartamentoId,
      nome: comprador.nome,
      documento: comprador.documento,
    })
    .from(comprador)
    .innerJoin(apartamento, eq(apartamento.id, comprador.apartamentoId))
    .where(
      and(
        eq(apartamento.empreendimentoId, el.empreendimentoId),
        isNotNull(comprador.documento),
      ),
    )
    .orderBy(comprador.id);

  type Grupo = {
    chave: string;
    nomes: string[];
    cadastro: Set<number>;
    votados: Set<number>;
  };
  const grupos = new Map<string, Grupo>();
  const grupo = (documento: string, chave: string) => {
    let g = grupos.get(documento);
    if (!g) {
      g = { chave, nomes: [], cadastro: new Set(), votados: new Set() };
      grupos.set(documento, g);
    }
    return g;
  };
  for (const c of compradores) {
    if (!c.documento) continue;
    const g = grupo(c.documento, `c${c.id}`);
    g.cadastro.add(c.apartamentoId);
    if (!g.nomes.includes(c.nome)) g.nomes.push(c.nome);
  }
  for (const a of aptos) {
    if (a.votoId === null || a.documento === null || a.nome === null) continue;
    const g = grupo(a.documento, `v${a.votoId}`);
    g.votados.add(a.id);
    // Fora do cadastro, o nome é o informado no voto.
    if (g.cadastro.size === 0 && !g.nomes.includes(a.nome))
      g.nomes.push(a.nome);
  }

  const linhas = [...grupos].map(([documento, g]): VotosDoDocumento => {
    // Na ordem do painel, que é a ordem de aptos.
    const doGrupo = new Set([...g.cadastro, ...g.votados]);
    const apartamentos = aptos
      .filter((a) => doGrupo.has(a.id))
      .map((a) => ({
        apartamentoId: a.id,
        rotulo: rotuloApto(a),
        noCadastro: g.cadastro.has(a.id),
        voto: votoDoApartamento(a, documento),
      }));
    return {
      chave: g.chave,
      documento: mascararDocumento(documento),
      nome: g.nomes.join(" / "),
      cadastro: g.cadastro.size,
      votaram: apartamentos.filter((a) => a.noCadastro && a.voto).length,
      foraDoCadastro: apartamentos.filter((a) => !a.noCadastro).length,
      apartamentos,
    };
  });
  return linhas.sort(
    (a, b) =>
      b.cadastro - a.cadastro ||
      b.votaram - a.votaram ||
      b.foraDoCadastro - a.foraDoCadastro ||
      a.nome.localeCompare(b.nome, "pt-BR"),
  );
}

/** Linha de apartamento com o voto válido dele (colunas do left join). */
type AptoComVoto = {
  id: number;
  votoId: number | null;
  documento: string | null;
  nome: string | null;
  origem: Origem | null;
  horario: Date | null;
};

/** O voto válido do apartamento, se houver. */
function votoDoApartamento(
  a: AptoComVoto,
  documento: string,
): ApartamentoDoDocumento["voto"] {
  // Com voto, as colunas do voto nunca são nulas.
  if (a.votoId === null || a.horario === null) return null;
  if (a.nome === null || a.origem === null) return null;
  return {
    horario: a.horario,
    nome: a.nome,
    origem: a.origem,
    comEste: a.documento === documento,
  };
}
