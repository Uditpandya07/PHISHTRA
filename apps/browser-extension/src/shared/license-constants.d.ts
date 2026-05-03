/**
 * Build-time global declarations for license constants.
 *
 * `LICENSING_SERVICE_URL_BUILD` is injected by esbuild's `define` option
 * at build time. When not defined (e.g., in dev/watch mode), the runtime
 * default in `license-constants.ts` is used.
 */
declare const LICENSING_SERVICE_URL_BUILD: string | undefined;
