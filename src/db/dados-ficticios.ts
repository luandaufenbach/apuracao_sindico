// Dados fictícios do seed, sempre os mesmos: nomes de pessoas, CPFs válidos e
// sem repetição e CNPJs (numéricos ou alfanuméricos).
import { cpfValido, digitosCnpj, digitosCpf } from "../lib/documento";

// Sorteio determinístico (mulberry32): o seed gera sempre os mesmos dados.
let estado = 2026;
export function sorteio(): number {
  estado = (estado + 0x6d2b79f5) | 0;
  let t = Math.imul(estado ^ (estado >>> 15), 1 | estado);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const umDe = <T>(lista: readonly T[]): T =>
  lista[Math.floor(sorteio() * lista.length)];
export function embaralhar<T>(lista: T[]): T[] {
  for (let i = lista.length - 1; i > 0; i--) {
    const j = Math.floor(sorteio() * (i + 1));
    [lista[i], lista[j]] = [lista[j], lista[i]];
  }
  return lista;
}

const NOMES = [
  "Ana",
  "Bruno",
  "Carla",
  "Diego",
  "Elisa",
  "Fábio",
  "Gabriela",
  "Heitor",
  "Isabela",
  "João",
  "Karina",
  "Lucas",
  "Marina",
  "Nelson",
  "Olívia",
  "Paulo",
  "Renata",
  "Sérgio",
  "Tatiane",
  "Vitor",
];
const SOBRENOMES = [
  "Almeida",
  "Barros",
  "Cardoso",
  "Duarte",
  "Esteves",
  "Farias",
  "Gonçalves",
  "Horta",
  "Lacerda",
  "Moreira",
  "Nogueira",
  "Pacheco",
  "Queiroz",
  "Rezende",
  "Siqueira",
  "Teixeira",
  "Vasconcelos",
];
export const nomePessoa = () =>
  `${umDe(NOMES)} ${umDe(SOBRENOMES)} ${umDe(SOBRENOMES)}`;

const usados = new Set<string>();
export function novoCpf(): string {
  for (;;) {
    let base = "";
    for (let i = 0; i < 9; i++) base += Math.floor(sorteio() * 10);
    const cpf = base + digitosCpf(base);
    if (!usados.has(cpf) && cpfValido(cpf)) {
      usados.add(cpf);
      return cpf;
    }
  }
}
export function novoCnpj(alfanumerico: boolean): string {
  const caracteres = alfanumerico
    ? "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"
    : "0123456789";
  let raiz = "";
  for (let i = 0; i < 8; i++) raiz += umDe([...caracteres]);
  const base = `${raiz}0001`;
  return base + digitosCnpj(base);
}
