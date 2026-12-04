// Gravação da importação: compara a prévia com o cadastro do empreendimento e
// grava, numa transação, apartamentos e compradores.
import { eq, inArray, sql } from "drizzle-orm";

import { db, type Executor, type Transacao } from "@/db";
import { apartamento, comprador, eleicao, voto } from "@/db/schema";

import { agrupar } from "./agrupar";
import { registrarAuditoria } from "./auditoria";
import { EntradaInvalida, idBanco, validar } from "./erros";
import { ordemApartamento } from "./ordem-apartamento";
import type { CompradorImportado, Previa } from "./previa-importacao";

// --- Comparar e gravar -------------------------------------------------------

const chaveApto = (a: { bloco: string; numero: string }) =>
  `${a.bloco}/${a.numero}`;

export type Comparacao = {
  novos: number;
  atualizados: number;
  /** No cadastro e fora da planilha: ficam como estão. */
  foraDaPlanilha: { bloco: string; rotulo: string }[];
};

type ApartamentoAtual = {
  id: number;
  bloco: string;
  numero: string;
  rotulo: string;
};

const apartamentosAtuais = (ex: Executor, empreendimentoId: number) =>
  ex
    .select({
      id: apartamento.id,
      bloco: apartamento.bloco,
      numero: apartamento.numero,
      rotulo: apartamento.rotulo,
    })
    .from(apartamento)
    .where(eq(apartamento.empreendimentoId, empreendimentoId))
    .orderBy(...ordemApartamento);

function comparar(atuais: ApartamentoAtual[], previa: Previa): Comparacao {
  const naPlanilha = new Set(previa.apartamentos.map(chaveApto));
  const noCadastro = new Set(atuais.map(chaveApto));
  const atualizados = previa.apartamentos.filter((a) =>
    noCadastro.has(chaveApto(a)),
  ).length;
  return {
    novos: previa.apartamentos.length - atualizados,
    atualizados,
    foraDaPlanilha: atuais
      .filter((a) => !naPlanilha.has(chaveApto(a)))
      .map(({ bloco, rotulo }) => ({ bloco, rotulo })),
  };
}

/** O que a importação muda no cadastro atual do empreendimento. */
export async function compararComCadastro(
  empreendimentoId: number,
  previa: Previa,
): Promise<Comparacao> {
  return comparar(await apartamentosAtuais(db, empreendimentoId), previa);
}

/** Trava as eleições do empreendimento: ninguém abre votação no meio. */
async function exigirSemVotacaoAberta(
  tx: Transacao,
  empreendimentoId: number,
): Promise<void> {
  const eleicoes = await tx
    .select({ status: eleicao.status })
    .from(eleicao)
    .where(eq(eleicao.empreendimentoId, empreendimentoId))
    .for("update");
  if (eleicoes.some((e) => e.status === "aberta")) {
    throw new EntradaInvalida(
      "Há votação aberta neste empreendimento. Encerre antes de importar.",
    );
  }
}

/**
 * Atualiza os rótulos que mudaram e cria os apartamentos novos. Devolve o id
 * de cada apartamento da prévia, na mesma ordem.
 */
async function gravarApartamentos(
  tx: Transacao,
  empreendimentoId: number,
  atuais: ApartamentoAtual[],
  previa: Previa,
): Promise<number[]> {
  const idPorChave = new Map(atuais.map((a) => [chaveApto(a), a.id]));

  // Rótulos que mudaram, num UPDATE só.
  const rotuloAtual = new Map(atuais.map((a) => [chaveApto(a), a.rotulo]));
  const rotulos = previa.apartamentos.filter((a) => {
    const atual = rotuloAtual.get(chaveApto(a));
    return atual !== undefined && atual !== a.rotulo;
  });
  if (rotulos.length > 0) {
    await tx.execute(sql`
      update ${apartamento} as a set rotulo = v.rotulo
      from (values ${sql.join(
        rotulos.map(
          (r) => sql`(${idPorChave.get(chaveApto(r))}::int, ${r.rotulo}::text)`,
        ),
        sql`, `,
      )}) as v(id, rotulo)
      where a.id = v.id`);
  }

  const novos = previa.apartamentos.filter(
    (a) => !idPorChave.has(chaveApto(a)),
  );
  if (novos.length > 0) {
    const inseridos = await tx
      .insert(apartamento)
      .values(
        novos.map(({ bloco, numero, rotulo }) => ({
          empreendimentoId,
          bloco,
          numero,
          rotulo,
        })),
      )
      .returning({
        id: apartamento.id,
        bloco: apartamento.bloco,
        numero: apartamento.numero,
      });
    for (const a of inseridos) idPorChave.set(chaveApto(a), a.id);
  }

  return previa.apartamentos.map((a) => {
    const id = idPorChave.get(chaveApto(a));
    // Todo apartamento da prévia já existia ou acabou de ser criado.
    if (id === undefined) throw new Error(`Unidade sem id: ${chaveApto(a)}.`);
    return id;
  });
}

type CompradorAtual = {
  id: number;
  apartamentoId: number;
  nome: string;
  documento: string | null;
};

/** O que muda nos compradores: quem atualiza, quem entra e quem sai. */
type MudancasCompradores = {
  atualizar: { id: number; nome: string; documento: string | null }[];
  inserir: (CompradorImportado & { apartamentoId: number })[];
  remover: number[];
};

// Cada comprador da planilha atualiza o do cadastro com o mesmo documento
// ou, sem documento igual, com o mesmo nome. Nunca pela posição: a linha
// de quem já votou não pode virar outra pessoa. Quem não casa sai do
// cadastro, menos quem já votou (removerCompradores recusa).
function casarCompradores(
  previa: Previa,
  aptoIds: number[],
  porApto: Map<number, CompradorAtual[]>,
): MudancasCompradores {
  const mudancas: MudancasCompradores = {
    atualizar: [],
    inserir: [],
    remover: [],
  };
  previa.apartamentos.forEach((a, i) => {
    const apartamentoId = aptoIds[i];
    const livres = [...(porApto.get(apartamentoId) ?? [])];
    const tirar = (achar: (v: (typeof livres)[number]) => boolean) => {
      const k = livres.findIndex(achar);
      return k < 0 ? undefined : livres.splice(k, 1)[0];
    };
    // Primeiro todos os pares por documento, depois por nome.
    const pares = a.compradores.map((c) =>
      c.documento ? tirar((v) => v.documento === c.documento) : undefined,
    );
    a.compradores.forEach((c, j) => {
      const velho = pares[j] ?? tirar((v) => v.nome === c.nome);
      if (!velho) mudancas.inserir.push({ apartamentoId, ...c });
      else if (velho.nome !== c.nome || velho.documento !== c.documento) {
        mudancas.atualizar.push({ id: velho.id, ...c });
      }
    });
    mudancas.remover.push(...livres.map((c) => c.id));
  });
  return mudancas;
}

/** Grava os compradores da prévia. Devolve quantos saíram do cadastro. */
async function gravarCompradores(
  tx: Transacao,
  previa: Previa,
  aptoIds: number[],
): Promise<number> {
  const existentes = await tx
    .select({
      id: comprador.id,
      apartamentoId: comprador.apartamentoId,
      nome: comprador.nome,
      documento: comprador.documento,
    })
    .from(comprador)
    .where(inArray(comprador.apartamentoId, aptoIds))
    .orderBy(comprador.id);
  const porApto = agrupar(existentes, (c) => c.apartamentoId);
  const { atualizar, inserir, remover } = casarCompradores(
    previa,
    aptoIds,
    porApto,
  );

  if (atualizar.length > 0) {
    await tx.execute(sql`
      update ${comprador} as c set nome = v.nome, documento = v.documento
      from (values ${sql.join(
        atualizar.map(
          (c) => sql`(${c.id}::int, ${c.nome}::text, ${c.documento}::varchar)`,
        ),
        sql`, `,
      )}) as v(id, nome, documento)
      where c.id = v.id`);
  }
  if (inserir.length > 0) await tx.insert(comprador).values(inserir);
  if (remover.length > 0) {
    await removerCompradores(tx, remover);
  }
  return remover.length;
}

/** Grava a prévia: cria apartamentos novos e atualiza os que já existem. */
export async function gravarImportacao(entrada: {
  empreendimentoId: number;
  usuarioId: number;
  previa: Previa;
  arquivo: string;
}): Promise<Comparacao> {
  const empreendimentoId = validar(idBanco, entrada.empreendimentoId);
  const { previa } = entrada;
  if (previa.apartamentos.length === 0) {
    throw new EntradaInvalida("A planilha não tem unidades para importar.");
  }

  return db.transaction(async (tx) => {
    await exigirSemVotacaoAberta(tx, empreendimentoId);
    const atuais = await apartamentosAtuais(tx, empreendimentoId);
    const comparacao = comparar(atuais, previa);
    const aptoIds = await gravarApartamentos(
      tx,
      empreendimentoId,
      atuais,
      previa,
    );
    const compradoresRemovidos = await gravarCompradores(tx, previa, aptoIds);

    await registrarAuditoria(
      {
        usuarioId: entrada.usuarioId,
        acao: "importacao.confirmar",
        alvo: `empreendimento:${empreendimentoId}`,
        dados: {
          arquivo: entrada.arquivo.slice(0, 200),
          novos: comparacao.novos,
          atualizados: comparacao.atualizados,
          compradoresRemovidos,
          ...previa.resumo,
        },
      },
      tx,
    );
    return comparacao;
  });
}

/**
 * Apaga compradores; quem já votou não sai (o voto aponta para ele). Trava as
 * linhas antes de conferir: um voto em andamento termina antes e é visto.
 */
export async function removerCompradores(
  tx: Transacao,
  ids: number[],
): Promise<void> {
  await tx
    .select({ id: comprador.id })
    .from(comprador)
    .where(inArray(comprador.id, ids))
    .for("update");
  const comVoto = await tx
    .selectDistinct({ bloco: apartamento.bloco, rotulo: apartamento.rotulo })
    .from(voto)
    .innerJoin(comprador, eq(comprador.id, voto.compradorId))
    .innerJoin(apartamento, eq(apartamento.id, comprador.apartamentoId))
    .where(inArray(voto.compradorId, ids));
  if (comVoto.length > 0) {
    const aptos = comVoto.map((r) => `${r.bloco}, ${r.rotulo}`).join("; ");
    throw new EntradaInvalida(
      `Comprador que já votou não pode sair do cadastro (${aptos}).`,
    );
  }
  await tx.delete(comprador).where(inArray(comprador.id, ids));
}
