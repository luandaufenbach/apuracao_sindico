// Planilhas fictícias para os testes da importação: a prévia da "Controle
// de Vendas" gerada por código e um .xlsx como os gerados fora do Excel.
import ExcelJS from "exceljs";
import JSZip from "jszip";

import { analisarPlanilha, lerArquivo, type Previa } from "@/lib/importacao";

import { gerarPlanilhaControleVendas } from "../fixtures/planilha-controle-vendas";

export async function previaControleVendas(): Promise<Previa> {
  const planilha = await lerArquivo(
    "controle.xlsx",
    await gerarPlanilhaControleVendas(),
  );
  return analisarPlanilha(planilha, { modelo: "controle_vendas" });
}

/** O apartamento da prévia; falha o teste se ele não está lá. */
export const achar = (p: Previa, bloco: string, numero: string) => {
  const apartamento = p.apartamentos.find(
    (a) => a.bloco === bloco && a.numero === numero,
  );
  if (!apartamento) throw new Error(`${bloco}, ${numero} fora da prévia.`);
  return apartamento;
};

/** Um arquivo de dentro do .xlsx; falha o teste se ele não existe. */
function noZip(zip: JSZip, caminho: string) {
  const arquivo = zip.file(caminho);
  if (!arquivo) throw new Error(`${caminho} não está no .xlsx.`);
  return arquivo;
}

/**
 * .xlsx como os gerados fora do Excel: comentário em `xl/comments/comment1.xml`,
 * vínculo da aba com caminho absoluto e e-mail como link sem texto. O exceljs
 * sozinho quebra ao abrir.
 */
export async function xlsxGeradoForaDoExcel(): Promise<Uint8Array> {
  const livro = new ExcelJS.Workbook();
  const aba = livro.addWorksheet("Quadra 01");
  aba.getCell("A1").value = "Unidade";
  aba.getCell("B1").value = "Email";
  aba.getCell("A2").value = "Lote 01";
  aba.getCell("A2").note = "Comentário fictício";
  aba.getCell("B2").value = {
    text: "fulano@exemplo.test",
    hyperlink: "mailto:fulano@exemplo.test",
  };
  const zip = await JSZip.loadAsync(await livro.xlsx.writeBuffer());
  // O link fica, mas a célula dele fica vazia: o exceljs lê como link sem texto.
  const xmlAba = "xl/worksheets/sheet1.xml";
  zip.file(
    xmlAba,
    (await noZip(zip, xmlAba).async("string")).replace(
      /<c r="B2"[^>]*?(?:\/>|>.*?<\/c>)/,
      '<c r="B2"/>',
    ),
  );
  const caminhos: [string, string][] = [
    ["xl/comments1.xml", "xl/comments/comment1.xml"],
    ["xl/drawings/vmlDrawing1.vml", "xl/drawings/commentsDrawing1.vml"],
  ];
  for (const [de, para] of caminhos) {
    zip.file(para, await noZip(zip, de).async("uint8array"));
    zip.remove(de);
  }
  const trocar = async (arquivo: string, de: string, para: string) =>
    zip.file(
      arquivo,
      (await noZip(zip, arquivo).async("string")).replace(de, para),
    );
  const rels = "xl/worksheets/_rels/sheet1.xml.rels";
  await trocar(rels, "../comments1.xml", "/xl/comments/comment1.xml");
  await trocar(
    rels,
    "../drawings/vmlDrawing1.vml",
    "/xl/drawings/commentsDrawing1.vml",
  );
  await trocar(
    "[Content_Types].xml",
    "/xl/comments1.xml",
    "/xl/comments/comment1.xml",
  );
  return zip.generateAsync({ type: "uint8array" });
}
