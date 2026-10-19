/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Adresse de l'API. Par défaut « /api/v1 » (même origine que le site). */
  readonly VITE_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
