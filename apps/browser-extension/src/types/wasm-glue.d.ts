declare module 'wasm-glue' {
  export default function init(input: any): Promise<any>;
  export function init_panic_hook(): void;
  export function init_scanner(): string | null;
  export function scan_url(input: string, context: number): string;
  export function pg_version(): string;
}
