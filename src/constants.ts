/** Shared constants for the lnm-writer MCP server. */

export const SERVER_NAME = "lnm-writer";
export const SERVER_VERSION = "0.1.0";

/**
 * Maximum characters returned by any single tool call. Guidance documents in
 * this server are long-form prose, so a hard ceiling keeps a single call from
 * consuming an agent's whole context window. Tools that hit the ceiling say so
 * explicitly and tell the caller how to fetch the rest.
 */
export const CHARACTER_LIMIT = 25000;

/** URI scheme used for guidance documents exposed as MCP resources. */
export const RESOURCE_SCHEME = "lnm";
