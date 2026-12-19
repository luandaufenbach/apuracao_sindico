import type { Viewport } from "next";

import estilos from "./layout.module.css";

export const viewport: Viewport = { themeColor: "#000000" };

// O telão fica no tema escuro, inclusive no carregamento: é a vitrine do
// evento, lida de longe numa TV. O resto do app é claro.
export default function LayoutTelao({ children }: LayoutProps<"/telao">) {
  return (
    <div data-theme="dark" className={estilos.escuro}>
      {children}
    </div>
  );
}
