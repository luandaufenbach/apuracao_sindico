"use client";

// Vocabulário do empreendimento para as telas de cliente: quem tem a lista de
// unidades deduz e envolve as telas; os componentes de baixo só leem.
import { createContext, useContext } from "react";

import { type Vocabulario, VOCABULARIO_PADRAO } from "@/lib/vocabulario";

const Contexto = createContext<Vocabulario>(VOCABULARIO_PADRAO);

/** `<ProvedorVocabulario value={deduzirVocabulario(unidades)}>`. */
export const ProvedorVocabulario = Contexto;

export const useVocabulario = () => useContext(Contexto);
