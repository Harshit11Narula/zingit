/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_PROJECT_TITLE: string;
  readonly VITE_API_URL: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
