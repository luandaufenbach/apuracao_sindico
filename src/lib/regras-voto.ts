// Regras do voto (docs/ESPECIFICACAO.md, "Regras que o código e os testes
// garantem"). As rotas resolvem sessão, token e papel; aqui ficam as regras e
// a gravação no banco. Toda entrada passa pelo Zod.
//
// Cada parte mora no seu módulo: o que as regras conferem antes de agir, a
// verificação do documento, a gravação dos votos e as ações do painel.
export { anularVoto, desbloquearApartamento, moverVoto } from "./acoes-painel";
export { exigirPapel, motivo } from "./conferencias-voto";
export {
  gerarComprovante,
  type ProximoApartamento,
  type ResultadoMesa,
  type ResultadoVoto,
  votar,
  votarPelaMesa,
} from "./gravar-votos";
export {
  LIMITE_TENTATIVAS,
  type ResultadoVerificacao,
  type Sugestao,
  verificarDocumento,
} from "./verificar-documento";
