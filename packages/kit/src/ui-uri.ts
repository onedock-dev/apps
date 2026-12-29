/**
 * Length in lowercase hex characters of the content hash embedded in versioned
 * `ui://` resource URIs (40 bits -> ~1T distinct values).
 */
export const UI_URI_HASH_LENGTH = 10;

/**
 * Synchronous, zero-dependency deterministic content hash (cyrb53-based, 40-bit
 * hex prefix) safe to run at Cloudflare Worker module load time without async
 * Web Crypto or Node APIs.
 */
export function hashUiHtml(html: string): string {
  let h1 = 0xdeadbeef ^ html.length;
  let h2 = 0x41c6ce57 ^ html.length;
  for (let i = 0; i < html.length; i++) {
    const ch = html.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const hi = (h2 >>> 0).toString(16).padStart(8, "0");
  const lo = (h1 >>> 0).toString(16).padStart(8, "0");
  return (hi + lo).slice(0, UI_URI_HASH_LENGTH);
}

function splitBaseUiUri(baseUri: string): { prefix: string; suffix: string } {
  const htmlIdx = baseUri.lastIndexOf(".html");
  if (htmlIdx !== -1 && htmlIdx === baseUri.length - 5) {
    return {
      prefix: baseUri.slice(0, htmlIdx),
      suffix: ".html",
    };
  }
  return { prefix: baseUri, suffix: "" };
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Returns a versioned `ui://` URI embedding a short deterministic content hash
 * derived from `html`.
 *
 * Examples:
 * - `ui://onedock/store.html` -> `ui://onedock/store-<hash>.html`
 * - `ui://utm-studio/index.html` -> `ui://utm-studio/index-<hash>.html`
 */
export function buildVersionedUiUri(baseUri: string, html: string): string {
  if (!baseUri.startsWith("ui://")) {
    throw new Error(`Expected ui:// base URI, got: ${baseUri}`);
  }
  const { prefix, suffix } = splitBaseUiUri(baseUri);
  const hash = hashUiHtml(html);
  return `${prefix}-${hash}${suffix}`;
}

/**
 * Strictly checks whether `requestedUri` refers to the same UI resource as
 * `baseUri` — either the exact unversioned `baseUri` or any content-hashed
 * variant (`<prefix>-<10 lowercase hex chars><suffix>`).
 */
export function matchesUiResourceUri(
  requestedUri: string,
  baseUri: string
): boolean {
  if (!requestedUri.startsWith("ui://") || !baseUri.startsWith("ui://")) {
    return false;
  }
  const { prefix, suffix } = splitBaseUiUri(baseUri);
  const pattern = new RegExp(
    `^${escapeRegExp(prefix)}(?:-[0-9a-f]{${UI_URI_HASH_LENGTH}})?${escapeRegExp(suffix)}$`
  );
  return pattern.test(requestedUri);
}

/**
 * Strips a trailing `-<10 lowercase hex chars>` content hash from a `ui://` URI
 * (before an optional `.html` suffix), returning the base URI.
 *
 * Examples:
 * - `ui://acme/widget-a1b2c3d4e5.html` -> `ui://acme/widget.html`
 * - `ui://acme/widget.html` -> `ui://acme/widget.html`
 */
export function stripUiResourceUriHash(uri: string): string {
  if (!uri.startsWith("ui://")) return uri;
  const { prefix, suffix } = splitBaseUiUri(uri);
  const hashSuffixRe = new RegExp(`-[0-9a-f]{${UI_URI_HASH_LENGTH}}$`);
  const stripped = prefix.replace(hashSuffixRe, "");
  return `${stripped}${suffix}`;
}

/**
 * Returns true if `requestedUri` is either the base URI or any 10-hex-hash
 * variant of `currentUri` (even when `currentUri` itself already contains a
 * 10-hex content hash).
 */
export function matchesVersionedUiResourceUri(
  requestedUri: string,
  currentUri: string
): boolean {
  if (!requestedUri.startsWith("ui://") || !currentUri.startsWith("ui://")) {
    return false;
  }
  const baseUri = stripUiResourceUriHash(currentUri);
  return matchesUiResourceUri(requestedUri, baseUri);
}
