import type { ReactNode } from "react";

import estilos from "./brilho.module.css";

/**
 * Glow do Lumen: fundo com gradiente e grão; os filhos ficam por cima.
 * `escuro` vira um trecho do tema escuro dentro da página clara.
 */
export function Brilho({
  variante = "horizonte",
  grao = true,
  escuro = false,
  className,
  children,
}: {
  variante?: "horizonte" | "halo" | "grade";
  grao?: boolean;
  escuro?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div
      data-theme={escuro ? "dark" : undefined}
      className={[estilos.brilho, estilos[variante], className]
        .filter(Boolean)
        .join(" ")}
    >
      <span className={estilos.camada} aria-hidden="true" />
      {grao && <span className={estilos.grao} aria-hidden="true" />}
      {children}
    </div>
  );
}
