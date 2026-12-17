/** The DAWG dictionary now lives in the pure engine so the installed client
 *  can deserialize and query the same artifact (ADR-0031). */
export * from "@wortschatz/engine/dictionary";
export * from "./curation.js";
