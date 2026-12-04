// Prévia da importação: a leitura de cada linha como apartamento, com o que
// entra, o que fica de fora e por quê. Não grava nada.
import { normalizarDocumento, validarDocumento } from "./documento";
import { EntradaInvalida } from "./erros";
import type { Aba, Planilha } from "./ler-planilha";
import {
  type MapeamentoColunas,
  mapeamentoControleVendas,
  type OpcaoImportacao,
} from "./modelos-importacao";

// --- Prévia ------------------------------------------------------------------

export type CompradorImportado = { nome: string; documento: string | null };

export type ApartamentoImportado = {
  bloco: string;
  numero: string;
  rotulo: string;
  status: string | null;
  compradores: CompradorImportado[];
  soMesa: boolean;
  /** Onde está na planilha: `Bloco 01, linha 12`. */
  origem: string;
  avisos: string[];
};

export type LinhaIgnorada = { origem: string; motivo: string };

export type Previa = {
  apartamentos: ApartamentoImportado[];
  /** Linhas que não são apartamento (Box Extra) e ficam de fora. */
  ignorados: LinhaIgnorada[];
  /** Linhas com problema que impede a importação delas. */
  erros: LinhaIgnorada[];
  abasIgnoradas: string[];
  resumo: {
    apartamentos: number;
    porCpf: number;
    porCnpj: number;
    soMesa: number;
    comAviso: number;
    /** Documentos que aparecem em mais de um apartamento. */
    documentosEmVariosAptos: number;
  };
};

/** Linha que não vira apartamento: box (ignorada) ou com erro. */
type Descartada = LinhaIgnorada & { box: boolean };

const CESSAO = /^(.*?)\s*-\s*cess[ãa]o\b\s*(.*)$/i;

/**
 * CPF ou CNPJ que o Excel guardou como número e perdeu os zeros à esquerda.
 * Só vale se o documento completado passar no dígito verificador.
 */
function documentoSemZeroInicial(texto: string): string | null {
  const numeros = normalizarDocumento(texto);
  if (!/^\d{9,13}$/.test(numeros)) return null;
  const tamanho = numeros.length < 11 ? 11 : 14;
  return validarDocumento(numeros.padStart(tamanho, "0"))?.documento ?? null;
}

/** Documento como veio; inválido vira null com aviso (entra "só pela mesa"). */
function lerDocumento(
  texto: string,
  quem: string,
  avisos: string[],
): string | null {
  if (!texto) return null;
  const doc = validarDocumento(texto);
  if (doc) return doc.documento;
  const completado = documentoSemZeroInicial(texto);
  if (completado) {
    avisos.push(
      `Documento ${quem} sem o zero inicial (a planilha guardou como número): corrigido.`,
    );
    return completado;
  }
  const tamanho = normalizarDocumento(texto).length;
  const motivo =
    tamanho === 11 || tamanho === 14
      ? "dígito verificador errado"
      : `${tamanho} caracteres`;
  avisos.push(`Documento ${quem} inválido (${motivo}): entra sem documento.`);
  return null;
}

/** Lê a célula pela coluna do mapeamento; coluna sem mapeamento é "". */
type Celula = (coluna: number | null) => string;

/** A unidade da linha, ou por que a linha fica de fora (null: linha vazia). */
function lerUnidade(
  cel: Celula,
  m: MapeamentoColunas,
  blocoDaAba: string,
  origem: string,
): { unidade: string; numero: string; bloco: string } | Descartada | null {
  const unidade = cel(m.colunas.unidade);
  if (!unidade) {
    const vazia = !cel(m.colunas.comprador1) && !cel(m.colunas.documento1);
    if (vazia) return null; // linha vazia
    return { origem, motivo: "Linha sem unidade.", box: false };
  }
  if (/^box\b/i.test(unidade)) {
    return {
      origem,
      motivo: `${unidade}: box não é unidade e não vota.`,
      box: true,
    };
  }
  const numero = /\d+/.exec(unidade)?.[0];
  if (!numero) {
    return { origem, motivo: `${unidade}: unidade sem número.`, box: false };
  }
  const bloco = m.colunas.bloco === null ? blocoDaAba : cel(m.colunas.bloco);
  if (!bloco) {
    return {
      origem,
      motivo: `${unidade}: linha sem bloco ou quadra.`,
      box: false,
    };
  }
  return { unidade, numero, bloco };
}

/** O comprador da linha; na cessão, o nome é o do novo comprador. */
function lerComprador(
  nome1: string,
  doc1: string,
  avisos: string[],
): CompradorImportado | null {
  let nomeComprador = nome1;
  const cessao = CESSAO.exec(nome1);
  if (cessao) {
    nomeComprador = cessao[2] || cessao[1];
    avisos.push(
      "Unidade em cessão: confira se o CPF e o cônjuge já são do novo " +
        "comprador. Cônjuge do comprador antigo não pode continuar cadastrado.",
    );
  }
  const documento1 = lerDocumento(doc1, "do comprador", avisos);
  if (!nomeComprador && !documento1) return null;
  if (!nomeComprador) avisos.push("Comprador sem nome.");
  return {
    nome: nomeComprador || "Comprador sem nome",
    documento: documento1,
  };
}

function lerConjuge(
  nome2: string,
  doc2: string,
  avisos: string[],
): CompradorImportado | null {
  const documento2 = lerDocumento(doc2, "do cônjuge", avisos);
  if (!nome2 && !documento2) return null;
  if (!nome2) avisos.push("Cônjuge sem nome.");
  return {
    nome: nome2 || "Cônjuge sem nome",
    documento: documento2,
  };
}

function lerApartamento(
  celulas: string[],
  m: MapeamentoColunas,
  blocoDaAba: string,
  origem: string,
): ApartamentoImportado | Descartada | null {
  const cel: Celula = (c) => (c === null ? "" : (celulas[c] ?? ""));
  const lida = lerUnidade(cel, m, blocoDaAba, origem);
  if (!lida || !("numero" in lida)) return lida;

  const avisos: string[] = [];
  // O comprador vem antes do cônjuge, também na ordem dos avisos.
  const comprador = lerComprador(
    cel(m.colunas.comprador1),
    cel(m.colunas.documento1),
    avisos,
  );
  const conjuge = lerConjuge(
    cel(m.colunas.comprador2),
    cel(m.colunas.documento2),
    avisos,
  );
  const compradores: CompradorImportado[] = [];
  if (comprador) compradores.push(comprador);
  if (conjuge) compradores.push(conjuge);

  if (compradores.length === 0) avisos.push("Unidade sem comprador.");
  // Este aviso fica por último: o resumo conta à parte quem só tem ele.
  const soMesa = !compradores.some((c) => c.documento);
  if (soMesa) avisos.push("Sem documento válido: só vota pela mesa.");

  const status = cel(m.colunas.status).toUpperCase() || null;
  return {
    bloco: lida.bloco,
    numero: lida.numero,
    rotulo: lida.unidade,
    status,
    compradores,
    soMesa,
    origem,
    avisos,
  };
}

/** O mapeamento do modelo escolhido e as abas lidas; recusa se não há nenhuma. */
function abasLidas(planilha: Planilha, opcao: OpcaoImportacao) {
  const m =
    opcao.modelo === "controle_vendas"
      ? mapeamentoControleVendas(planilha)
      : opcao.mapeamento;
  const lidas = planilha.abas.filter((a) => m.abas.includes(a.nome));
  if (lidas.length === 0) {
    throw new EntradaInvalida(
      opcao.modelo === "controle_vendas"
        ? 'Nenhuma aba "Bloco 01", "Quadra 01"... no arquivo. Use o mapeamento manual.'
        : "Nenhuma das abas escolhidas está no arquivo.",
    );
  }
  return { m, lidas };
}

/** As linhas das abas separadas: o que vira apartamento e o que fica de fora. */
type Separadas = Pick<Previa, "apartamentos" | "ignorados" | "erros">;

/** Põe a linha lida na lista certa; unidade repetida vira erro. */
function separar(
  s: Separadas,
  vistos: Map<string, string>,
  lido: ApartamentoImportado | Descartada,
  origem: string,
): void {
  if (!("numero" in lido)) {
    const { box, ...linha } = lido;
    (box ? s.ignorados : s.erros).push(linha);
    return;
  }
  const chave = `${lido.bloco}/${lido.numero}`;
  const anterior = vistos.get(chave);
  if (anterior) {
    s.erros.push({
      origem,
      motivo: `${lido.bloco}, ${lido.rotulo} repetido (já está em ${anterior}).`,
    });
    return;
  }
  vistos.set(chave, origem);
  s.apartamentos.push(lido);
}

/** Separa as linhas das abas em apartamentos, ignorados (box) e erros. */
function separarLinhas(lidas: Aba[], m: MapeamentoColunas): Separadas {
  const separadas: Separadas = { apartamentos: [], ignorados: [], erros: [] };
  const vistos = new Map<string, string>();
  for (const aba of lidas) {
    for (let i = m.linhaCabecalho; i < aba.linhas.length; i++) {
      const origem = `${aba.nome}, linha ${i + 1}`;
      const lido = lerApartamento(aba.linhas[i], m, aba.nome, origem);
      if (lido) separar(separadas, vistos, lido, origem);
    }
  }
  return separadas;
}

function resumir(apartamentos: ApartamentoImportado[]): Previa["resumo"] {
  const aptosPorDocumento = new Map<string, number>();
  for (const a of apartamentos) {
    for (const d of new Set(a.compradores.map((c) => c.documento))) {
      if (d) aptosPorDocumento.set(d, (aptosPorDocumento.get(d) ?? 0) + 1);
    }
  }
  const temCnpj = (a: ApartamentoImportado) =>
    a.compradores.some((c) => c.documento?.length === 14);
  const votam = apartamentos.filter((a) => !a.soMesa);

  return {
    apartamentos: apartamentos.length,
    porCnpj: votam.filter(temCnpj).length,
    porCpf: votam.filter((a) => !temCnpj(a)).length,
    soMesa: apartamentos.length - votam.length,
    comAviso: apartamentos.filter((a) => a.avisos.length > (a.soMesa ? 1 : 0))
      .length,
    documentosEmVariosAptos: [...aptosPorDocumento.values()].filter(
      (n) => n > 1,
    ).length,
  };
}

/** Monta a prévia: o que entra, o que fica de fora e por quê. Não grava nada. */
export function analisarPlanilha(
  planilha: Planilha,
  opcao: OpcaoImportacao,
): Previa {
  const { m, lidas } = abasLidas(planilha, opcao);
  const { apartamentos, ignorados, erros } = separarLinhas(lidas, m);
  return {
    apartamentos,
    ignorados,
    erros,
    abasIgnoradas: planilha.abas
      .filter((a) => !m.abas.includes(a.nome))
      .map((a) => a.nome),
    resumo: resumir(apartamentos),
  };
}
