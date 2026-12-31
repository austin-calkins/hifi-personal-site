/** Each model and light map's content hash, filled in by tools/asset-versions.js in a build. */
declare const __ASSET_VERSIONS__: Record<string, string> | undefined;

/** The address of a file in public/. A version in it lets the server cache it for good. */
export function assetUrl(path: string) {
  const version = typeof __ASSET_VERSIONS__ === "undefined" ? undefined : __ASSET_VERSIONS__[path];
  return `${import.meta.env.BASE_URL}${path}${version ? `?v=${version}` : ""}`;
}
