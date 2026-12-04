// Cadastro de empreendimentos, apartamentos e compradores pelo painel
// (docs/ESPECIFICACAO.md, "Admin"). Toda ação grava log de auditoria.
//
// Apartamentos e compradores ficam em cadastro-apartamentos.ts, e a exclusão
// de empreendimento (godmode) em excluir-empreendimento.ts; saem daqui também.
import { count, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import { apartamento, comprador, eleicao, empreendimento } from "@/db/schema";

import { agrupar } from "./agrupar";
import { registrarAuditoria } from "./auditoria";
import { EntradaInvalida, validar } from "./erros";
import { ordemApartamento } from "./ordem-apartamento";

export {
  type EntradaApartamento,
  removerApartamento,
  salvarApartamento,
} from "./cadastro-apartamentos";
export { excluirEmpreendimento } from "./excluir-empreendimento";

// --- Empreendimentos ---------------------------------------------------------

const entradaEmpreendimento = z.object({
  nome: z.string().trim().min(1, "Informe o nome.").max(200),
});

export type EntradaEmpreendimento = z.input<typeof entradaEmpreendimento>;

export async function listarEmpreendimentos() {
  const aptos = db
    .select({
      empreendimentoId: apartamento.empreendimentoId,
      total: count().as("total"),
    })
    .from(apartamento)
    .groupBy(apartamento.empreendimentoId)
    .as("aptos");
  return db
    .select({
      id: empreendimento.id,
      nome: empreendimento.nome,
      criadoEm: empreendimento.criadoEm,
      apartamentos: sql<number>`coalesce(${aptos.total}, 0)`.mapWith(Number),
    })
    .from(empreendimento)
    .leftJoin(aptos, eq(aptos.empreendimentoId, empreendimento.id))
    .orderBy(empreendimento.nome);
}

export async function criarEmpreendimento(
  entrada: EntradaEmpreendimento,
  usuarioId: number,
): Promise<{ id: number }> {
  const { nome } = validar(entradaEmpreendimento, entrada);
  return db.transaction(async (tx) => {
    const [emp] = await tx
      .insert(empreendimento)
      .values({ nome })
      .returning({ id: empreendimento.id });
    await registrarAuditoria(
      {
        usuarioId,
        acao: "empreendimento.criar",
        alvo: `empreendimento:${emp.id}`,
        dados: { nome },
      },
      tx,
    );
    return emp;
  });
}

export async function renomearEmpreendimento(
  id: number,
  entrada: EntradaEmpreendimento,
  usuarioId: number,
): Promise<void> {
  const { nome } = validar(entradaEmpreendimento, entrada);
  await db.transaction(async (tx) => {
    const feito = await tx
      .update(empreendimento)
      .set({ nome })
      .where(eq(empreendimento.id, id))
      .returning({ id: empreendimento.id });
    if (feito.length === 0) {
      throw new EntradaInvalida("Empreendimento não encontrado.");
    }
    await registrarAuditoria(
      {
        usuarioId,
        acao: "empreendimento.editar",
        alvo: `empreendimento:${id}`,
        dados: { nome },
      },
      tx,
    );
  });
}

export type CompradorCadastro = {
  id: number;
  nome: string;
  documento: string | null;
};

export type ApartamentoCadastro = {
  id: number;
  bloco: string;
  numero: string;
  rotulo: string;
  compradores: CompradorCadastro[];
};

export async function existeEmpreendimento(id: number): Promise<boolean> {
  const [emp] = await db
    .select({ id: empreendimento.id })
    .from(empreendimento)
    .where(eq(empreendimento.id, id));
  return !!emp;
}

/** Só id, bloco e rótulo, em ordem: para listas de escolha. */
export function listarApartamentos(empreendimentoId: number) {
  return db
    .select({
      id: apartamento.id,
      bloco: apartamento.bloco,
      rotulo: apartamento.rotulo,
    })
    .from(apartamento)
    .where(eq(apartamento.empreendimentoId, empreendimentoId))
    .orderBy(...ordemApartamento);
}

/** Empreendimento com apartamentos e compradores, em ordem de bloco e número. */
export async function buscarEmpreendimento(id: number) {
  const [emp] = await db
    .select({ id: empreendimento.id, nome: empreendimento.nome })
    .from(empreendimento)
    .where(eq(empreendimento.id, id));
  if (!emp) return null;

  const aptos = await db
    .select({
      id: apartamento.id,
      bloco: apartamento.bloco,
      numero: apartamento.numero,
      rotulo: apartamento.rotulo,
    })
    .from(apartamento)
    .where(eq(apartamento.empreendimentoId, id))
    .orderBy(...ordemApartamento);
  const compradores =
    aptos.length === 0
      ? []
      : await db
          .select({
            id: comprador.id,
            apartamentoId: comprador.apartamentoId,
            nome: comprador.nome,
            documento: comprador.documento,
          })
          .from(comprador)
          .where(
            inArray(
              comprador.apartamentoId,
              aptos.map((a) => a.id),
            ),
          )
          .orderBy(comprador.id);
  const porApto = agrupar(compradores, (c) => c.apartamentoId);
  const eleicoes = await db
    .select({ id: eleicao.id, titulo: eleicao.titulo, status: eleicao.status })
    .from(eleicao)
    .where(eq(eleicao.empreendimentoId, id))
    .orderBy(eleicao.id);

  return {
    ...emp,
    eleicoes,
    apartamentos: aptos.map((a): ApartamentoCadastro => ({
      ...a,
      compradores: (porApto.get(a.id) ?? []).map(({ id, nome, documento }) => ({
        id,
        nome,
        documento,
      })),
    })),
  };
}
