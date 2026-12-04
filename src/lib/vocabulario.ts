// Vocabulário das telas. Cada empreendimento chama as unidades e os grupos do
// jeito que estão nos dados importados: "Ap 101" no "Bloco 01" é apartamento
// e bloco; "Lote 12" na "Quadra A" é lote e quadra. O banco e o código
// continuam com `apartamento` e `bloco`; só o texto da tela muda.

export type Termo = {
  /** `lote` */
  singular: string;
  /** `lotes` */
  plural: string;
  /** Concordância: `a unidade`, `o lote`. */
  feminino: boolean;
};

export type Vocabulario = { unidade: Termo; grupo: Termo };

const termo = (singular: string, plural: string, feminino: boolean): Termo => ({
  singular,
  plural,
  feminino,
});

export const UNIDADE = termo("unidade", "unidades", true);
export const BLOCO = termo("bloco", "blocos", false);

/** Sem dados para deduzir (ou dados misturados): unidade e bloco. */
export const VOCABULARIO_PADRAO: Vocabulario = {
  unidade: UNIDADE,
  grupo: BLOCO,
};

const TIPOS_UNIDADE: [RegExp, Termo][] = [
  [/^ap(?:to|artamento)?\b/i, termo("apartamento", "apartamentos", false)],
  [/^lote\b/i, termo("lote", "lotes", false)],
  [/^casa\b/i, termo("casa", "casas", true)],
  [/^sala\b/i, termo("sala", "salas", true)],
  [/^loja\b/i, termo("loja", "lojas", true)],
  [/^unidade\b/i, UNIDADE],
];

const TIPOS_GRUPO: [RegExp, Termo][] = [
  [/^bloco\b/i, BLOCO],
  [/^quadra\b/i, termo("quadra", "quadras", true)],
  [/^torre\b/i, termo("torre", "torres", true)],
  [/^rua\b/i, termo("rua", "ruas", true)],
  [/^ala\b/i, termo("ala", "alas", true)],
  [/^pr[eé]dio\b/i, termo("prédio", "prédios", false)],
];

/** O termo que descreve mais da metade dos textos; senão, o padrão. */
function termoDaMaioria(
  textos: readonly string[],
  tipos: [RegExp, Termo][],
  padrao: Termo,
): Termo {
  const contagem = new Map<Termo, number>();
  for (const texto of textos) {
    const achado = tipos.find(([regra]) => regra.test(texto.trim()));
    if (achado) contagem.set(achado[1], (contagem.get(achado[1]) ?? 0) + 1);
  }
  for (const [t, n] of contagem) if (n * 2 > textos.length) return t;
  return padrao;
}

/** Deduz o vocabulário pelos rótulos e blocos do empreendimento. */
export function deduzirVocabulario(
  unidades: readonly { bloco: string; rotulo: string }[],
): Vocabulario {
  if (unidades.length === 0) return VOCABULARIO_PADRAO;
  const grupos = [...new Set(unidades.map((u) => u.bloco))];
  return {
    unidade: termoDaMaioria(
      unidades.map((u) => u.rotulo),
      TIPOS_UNIDADE,
      UNIDADE,
    ),
    grupo: termoDaMaioria(grupos, TIPOS_GRUPO, BLOCO),
  };
}

/** `lote` vira `Lote`. */
export const maiuscula = (texto: string) =>
  texto.charAt(0).toUpperCase() + texto.slice(1);

/** Escolhe a forma pela concordância: `genero(t, "este", "esta")`. */
export const genero = (t: Termo, masculino: string, feminino: string) =>
  t.feminino ? feminino : masculino;

/** Adjetivo no gênero do termo: `concordar(casa, "bloqueado")` é `bloqueada`. */
export const concordar = (t: Termo, masculino: string) =>
  t.feminino ? masculino.replace(/o(s?)$/, "a$1") : masculino;

/** Rótulo sugerido para unidade nova: `Ap 101`, `Lote 12`, `Unidade 7`. */
export const rotuloPadrao = (t: Termo, numero: string) =>
  `${t.singular === "apartamento" ? "Ap" : maiuscula(t.singular)} ${numero}`;

/** `1 lote`, `3 lotes`. */
export const quantidade = (n: number, t: Termo) =>
  `${n} ${n === 1 ? t.singular : t.plural}`;

/**
 * Rótulo sem o tipo da unidade, para caber na grade: `LOTE Nº 12` vira `12`,
 * `Ap 502 PCD` vira `502 PCD`. Rótulo sem número fica como está.
 */
export function rotuloCurto(rotulo: string): string {
  const inicio = rotulo.search(/\d/);
  return inicio > 0 ? rotulo.slice(inicio) : rotulo;
}
