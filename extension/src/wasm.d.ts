// The build puts this file into the script as bytes.
declare module "*.wasm" {
  const bytes: Uint8Array<ArrayBuffer>;
  export default bytes;
}

/** False in the Dross people install: tools/build.mjs leaves the second look out. */
declare const SECOND_LOOK: boolean;
