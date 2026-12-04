// Estados de tela cheia do apartamento escolhido: já votou, bloqueado e só
// pela mesa. As ações levam de volta à grade do bloco ou ao início.
import type { Apartamento } from "@/lib/api-publica";
import { concordar, genero, maiuscula } from "@/lib/vocabulario";
import { Botao } from "@/ui/botao";
import { useVocabulario } from "@/ui/vocabulario";

import type { Comprovante } from "./comprovantes";
import { formatarHora, nomeApartamento } from "./formato";
import { Aviso } from "./pecas";

type Acoes = { aoOutroApartamento: () => void; aoInicio: () => void };

function AcoesPadrao({ aoOutroApartamento, aoInicio }: Acoes) {
  const { unidade } = useVocabulario();
  return (
    <>
      <Botao
        variante="secundario"
        tamanho="g"
        larguraTotal
        onClick={aoOutroApartamento}
      >
        Escolher {concordar(unidade, "outro")} {unidade.singular}
      </Botao>
      <Botao variante="fantasma" tamanho="g" larguraTotal onClick={aoInicio}>
        Voltar ao início
      </Botao>
    </>
  );
}

export function AvisoJaVotou({
  apartamento,
  comprovante,
  conexaoCaiu,
  ...acoes
}: Acoes & {
  apartamento: Apartamento;
  /** Comprovante deste aparelho para o apartamento, se houver. */
  comprovante?: Comprovante;
  /** O voto foi enviado, a conexão caiu e o apartamento já aparece votado. */
  conexaoCaiu?: boolean;
}) {
  const olho = nomeApartamento(apartamento);
  const { unidade } = useVocabulario();
  const este = genero(unidade, "este", "esta");
  if (comprovante) {
    return (
      <Aviso
        icone="circle-check"
        tom="sucesso"
        olho={olho}
        titulo={`Você já votou por ${este} ${unidade.singular}`}
        acoes={<AcoesPadrao {...acoes} />}
      >
        Comprovante {comprovante.codigo}, registrado às{" "}
        {formatarHora(comprovante.horario)}.
      </Aviso>
    );
  }
  if (conexaoCaiu) {
    return (
      <Aviso
        icone="info"
        tom="info"
        olho={olho}
        titulo={`O voto ${genero(unidade, "deste", "desta")} ${unidade.singular} já foi registrado`}
        acoes={<AcoesPadrao {...acoes} />}
      >
        A conexão caiu antes do comprovante chegar. Procure a mesa para conferir
        o seu voto.
      </Aviso>
    );
  }
  return (
    <Aviso
      icone="circle-check"
      tom="aviso"
      olho={olho}
      titulo={`${maiuscula(este)} ${unidade.singular} já votou`}
      acoes={<AcoesPadrao {...acoes} />}
    >
      Cada {unidade.singular} vota uma vez. Se ninguém da sua família votou,
      procure a mesa.
    </Aviso>
  );
}

export function AvisoBloqueado({
  apartamento,
  ...acoes
}: Acoes & { apartamento: Apartamento }) {
  const { unidade } = useVocabulario();
  return (
    <Aviso
      icone="lock"
      tom="perigo"
      olho={nomeApartamento(apartamento)}
      titulo={`${maiuscula(unidade.singular)} ${concordar(unidade, "bloqueado")}. Procure a mesa.`}
      acoes={<AcoesPadrao {...acoes} />}
    >
      Três documentos não conferiram com os compradores. A mesa confere o
      documento e libera o voto.
    </Aviso>
  );
}

export function AvisoSoMesa({
  apartamento,
  ...acoes
}: Acoes & { apartamento: Apartamento }) {
  const { unidade } = useVocabulario();
  return (
    <Aviso
      icone="landmark"
      tom="aviso"
      olho={nomeApartamento(apartamento)}
      titulo={`${maiuscula(genero(unidade, "este", "esta"))} ${unidade.singular} vota na mesa`}
      acoes={<AcoesPadrao {...acoes} />}
    >
      Não há CPF ou CNPJ de comprador cadastrado para votar pelo celular.
      Procure a mesa do evento com um documento.
    </Aviso>
  );
}
