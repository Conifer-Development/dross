// The build puts this file into the script as bytes.
declare module "*.wasm" {
  const bytes: Uint8Array<ArrayBuffer>;
  export default bytes;
}

/** tools/build.mjs excludes the second look from standard builds. */
declare const SECOND_LOOK: boolean;
