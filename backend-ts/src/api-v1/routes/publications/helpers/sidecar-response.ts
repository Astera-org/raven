import { dbDateToIso8601 } from "#src/lib/dates.js";
import {
  type SidecarRow,
  type SidecarSummaryRow,
} from "#v1/db-repositories/sidecars-repository.js";
import {
  type Sidecar,
  type SidecarSummary,
} from "#v1/routes/publications/route-responses/sidecar.js";

export function toSidecarSummary(row: SidecarSummaryRow): SidecarSummary {
  return {
    id: row.id,
    type: row.sidecarType,
    versionNumber: row.versionNumber,
    createdAt: dbDateToIso8601(row.createdAt),
    updatedAt: dbDateToIso8601(row.updatedAt),
  };
}

export function toSidecar(row: SidecarRow): Sidecar {
  return { ...toSidecarSummary(row), data: row.sidecarData };
}
