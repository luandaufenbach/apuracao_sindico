// Leitura do arquivo da importação: .xlsx (com exceljs) ou .csv, com limites
// contra arquivo enorme ou malformado. Só lê; a prévia e a gravação ficam em
// previa-importacao.ts e gravar-importacao.ts.
import ExcelJS from "exceljs";
import JSZip from "jszip";

import { EntradaInvalida } from "./erros";

/** Limites contra arquivo enorme ou malformado. */
export const TAMANHO_MAXIMO_ARQUIVO = 5 * 1024 * 1024;
const MAXIMO_LINHAS = 5000;
export const MAXIMO_COLUNAS = 60;

// --- Ler o arquivo -----------------------------------------------------------

export type Aba = {
  nome: string;
  oculta: boolean;
  /** linhas[0] é a linha 1 da planilha; colunas[0] é a coluna A. */
  linhas: string[][];
};

export type Planilha = { abas: Aba[] };

function textoCelula(valor: ExcelJS.CellValue): string {
  if (valor === null || valor === undefined) return "";
  if (typeof valor === "string") return valor;
  if (typeof valor === "number" || typeof valor === "boolean") {
    return String(valor);
  }
  if (valor instanceof Date) return valor.toISOString().slice(0, 10);
  return textoCelulaComposta(valor);
}

/** Célula que o exceljs entrega como objeto: texto rico, link ou fórmula. */
type CelulaComposta = Exclude<
  ExcelJS.CellValue,
  null | undefined | string | number | boolean | Date
>;

function textoCelulaComposta(valor: CelulaComposta): string {
  if ("richText" in valor) return valor.richText.map((t) => t.text).join("");
  // Link sem texto (comum em e-mail de planilha gerada fora do Excel) vira "".
  if ("hyperlink" in valor) {
    return textoCelula((valor.text ?? null) as ExcelJS.CellValue);
  }
  if ("formula" in valor || "sharedFormula" in valor) {
    return valor.result === undefined ? "" : textoCelula(valor.result);
  }
  return ""; // erro de fórmula
}

const limpar = (texto: string) => texto.replace(/\s+/g, " ").trim();

/** Vínculo de uma aba com os comentários de célula (ou o desenho deles). */
const VINCULO_COMENTARIO =
  /<Relationship\b[^>]*?\/relationships\/(?:comments|vmlDrawing)"[^>]*?(?:\/>|>\s*<\/Relationship>)/g;

/**
 * Planilha gerada fora do Excel pode guardar os comentários de célula num
 * caminho que o exceljs não acha (`/xl/comments/comment1.xml`), e aí ele quebra
 * ao abrir. Comentário nunca é importado: tira das abas o vínculo com eles.
 */
async function semComentarios(conteudo: Uint8Array): Promise<Buffer> {
  const zip = await JSZip.loadAsync(conteudo);
  for (const arquivo of zip.file(/^xl\/worksheets\/_rels\/[^/]+\.rels$/)) {
    const xml = await arquivo.async("string");
    zip.file(arquivo.name, xml.replace(VINCULO_COMENTARIO, ""));
  }
  return zip.generateAsync({ type: "nodebuffer" });
}

async function lerXlsx(conteudo: Uint8Array): Promise<Planilha> {
  const livro = new ExcelJS.Workbook();
  try {
    const limpo = await semComentarios(conteudo);
    await livro.xlsx.load(limpo as unknown as ExcelJS.Buffer);
  } catch {
    throw new EntradaInvalida("Não deu para ler o arquivo .xlsx.");
  }
  const abas = livro.worksheets.map((aba) => {
    const totalLinhas = Math.min(aba.rowCount, MAXIMO_LINHAS);
    const totalColunas = Math.min(aba.columnCount, MAXIMO_COLUNAS);
    const linhas: string[][] = [];
    for (let l = 1; l <= totalLinhas; l++) {
      const linha = aba.getRow(l);
      const celulas: string[] = [];
      for (let c = 1; c <= totalColunas; c++) {
        celulas.push(limpar(textoCelula(linha.getCell(c).value)));
      }
      linhas.push(celulas);
    }
    return { nome: limpar(aba.name), oculta: aba.state !== "visible", linhas };
  });
  return { abas };
}

/** Excel no Brasil salva CSV em Windows-1252 e com `;`; aceita os dois jeitos. */
function decodificarTexto(conteudo: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(conteudo);
  } catch {
    return new TextDecoder("windows-1252").decode(conteudo);
  }
}

/** O separador que mais aparece na primeira linha: `;`, `,` ou tab. */
function detectarSeparador(texto: string): string {
  const primeira = texto.slice(0, texto.search(/\r?\n|$/));
  const conta = (c: string) => primeira.split(c).length - 1;
  return [";", ",", "\t"].reduce((a, b) => (conta(b) > conta(a) ? b : a));
}

/** Estado da leitura do CSV, caractere a caractere. */
type LeituraCsv = {
  separador: string;
  linhas: string[][];
  linha: string[];
  campo: string;
  aspas: boolean;
};

/**
 * Caractere dentro de aspas: `""` vira uma aspa e `"` sozinha fecha o campo.
 * Devolve quantos caracteres a mais consumiu.
 */
function caractereEntreAspas(
  l: LeituraCsv,
  c: string,
  proximo: string | undefined,
): number {
  if (c === '"' && proximo === '"') {
    l.campo += '"';
    return 1;
  }
  if (c === '"') l.aspas = false;
  else l.campo += c;
  return 0;
}

/** Fecha a linha no `\n`, no `\r` ou no `\r\n`. Devolve quantos caracteres a mais consumiu. */
function fimDeLinha(
  l: LeituraCsv,
  c: string,
  proximo: string | undefined,
): number {
  l.linha.push(l.campo);
  l.linhas.push(l.linha);
  l.linha = [];
  l.campo = "";
  return c === "\r" && proximo === "\n" ? 1 : 0;
}

export function lerCsv(texto: string): string[][] {
  texto = texto.replace(/^\uFEFF/, "");
  const l: LeituraCsv = {
    separador: detectarSeparador(texto),
    linhas: [],
    linha: [],
    campo: "",
    aspas: false,
  };
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (l.aspas) i += caractereEntreAspas(l, c, texto[i + 1]);
    else if (c === '"' && l.campo === "") l.aspas = true;
    else if (c === l.separador) {
      l.linha.push(l.campo);
      l.campo = "";
    } else if (c === "\n" || c === "\r") {
      i += fimDeLinha(l, c, texto[i + 1]);
      if (l.linhas.length >= MAXIMO_LINHAS) break;
    } else l.campo += c;
  }
  if (l.campo !== "" || l.linha.length > 0) {
    l.linhas.push([...l.linha, l.campo]);
  }
  return l.linhas.map((x) => x.slice(0, MAXIMO_COLUNAS).map(limpar));
}

/** Lê .xlsx ou .csv. O CSV vira uma aba só, com o nome do arquivo. */
export async function lerArquivo(
  nomeArquivo: string,
  conteudo: Uint8Array,
): Promise<Planilha> {
  if (conteudo.byteLength > TAMANHO_MAXIMO_ARQUIVO) {
    throw new EntradaInvalida("O arquivo passa de 5 MB.");
  }
  const extensao = nomeArquivo.toLowerCase().split(".").pop();
  if (extensao === "xlsx") return lerXlsx(conteudo);
  if (extensao === "csv") {
    const nome = limpar(nomeArquivo.replace(/\.csv$/i, "")) || "CSV";
    return {
      abas: [
        { nome, oculta: false, linhas: lerCsv(decodificarTexto(conteudo)) },
      ],
    };
  }
  throw new EntradaInvalida("Envie um arquivo .xlsx ou .csv.");
}
