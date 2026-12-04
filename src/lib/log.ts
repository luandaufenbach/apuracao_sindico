// Adaptador de log do servidor. Hoje escreve no console, que a Vercel guarda
// nos logs da função. É o único módulo do app que chama console direto.

/** Registra um erro inesperado (o 500 das rotas). */
export function registrarErro(erro: unknown): void {
  console.error(erro);
}
