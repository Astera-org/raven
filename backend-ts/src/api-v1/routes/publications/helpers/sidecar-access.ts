import { type Publication } from "#src/db/schema.js";
import { type SidecarRow } from "#v1/db-repositories/sidecars-repository.js";

/**
 * Sidecars of a deleted publication stay readable only if it was
 * DOI-registered, as its versions do (see `readableVersionNumber`).
 */
export function hasReadableSidecars(
  publication: Pick<Publication, "state" | "doi">
): boolean {
  return publication.state !== "DELETED" || publication.doi != null;
}

/** Sidecars are only ever attached to published versions. */
export function isSidecarOfPublication(
  sidecar: Pick<SidecarRow, "publicationId" | "versionState">,
  publicationId: Publication["id"]
): boolean {
  return (
    sidecar.publicationId === publicationId &&
    sidecar.versionState === "PUBLISHED"
  );
}
