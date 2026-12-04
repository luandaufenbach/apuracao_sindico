// Importação de apartamentos e compradores de .xlsx ou .csv
// (docs/ESPECIFICACAO.md, "Admin" e "Planilha Controle de Vendas"). Ler o
// arquivo e montar a prévia não grava nada; gravar é um passo à parte, depois
// que o operador confere a prévia.
//
// Cada etapa mora no seu módulo: ler o arquivo, os modelos de colunas, a
// prévia e a gravação.
export { letraColuna } from "./colunas";
export {
  type Comparacao,
  compararComCadastro,
  gravarImportacao,
  removerCompradores,
} from "./gravar-importacao";
export {
  type Aba,
  lerArquivo,
  lerCsv,
  type Planilha,
  TAMANHO_MAXIMO_ARQUIVO,
} from "./ler-planilha";
export {
  type MapeamentoColunas,
  mapeamentoColunas,
  mapeamentoControleVendas,
  type OpcaoImportacao,
  opcaoImportacao,
} from "./modelos-importacao";
export {
  analisarPlanilha,
  type ApartamentoImportado,
  type CompradorImportado,
  type LinhaIgnorada,
  type Previa,
} from "./previa-importacao";
