import {
  type Publication,
  type Version,
  versions,
  type VersionSidecar,
  versionSidecars,
} from "#src/db/schema.js";
import { and, asc, count, eq, type SQL } from "drizzle-orm";

import { BaseRepository } from "./base-repository.js";

export type SidecarSummaryRow = Omit<VersionSidecar, "sidecarData"> & {
  versionNumber: Version["versionNumber"];
};

export type SidecarRow = VersionSidecar & {
  publicationId: Publication["id"];
  versionNumber: Version["versionNumber"];
  versionState: Version["state"];
};

type SidecarListOptions = {
  type?: VersionSidecar["sidecarType"];
  /** Omit both to list every sidecar. */
  perPage?: number;
  offset?: number;
};

const summaryColumns = {
  id: versionSidecars.id,
  versionId: versionSidecars.versionId,
  versionNumber: versions.versionNumber,
  sidecarType: versionSidecars.sidecarType,
  createdAt: versionSidecars.createdAt,
  updatedAt: versionSidecars.updatedAt,
};

export class SidecarsRepository extends BaseRepository {
  async create(fields: {
    versionId: VersionSidecar["versionId"];
    sidecarType: VersionSidecar["sidecarType"];
    sidecarData: VersionSidecar["sidecarData"];
  }): Promise<SidecarRow> {
    const [{ id }] = (await this.db
      .insert(versionSidecars)
      .values(fields)
      .$returningId()) as [{ id: string }];
    return (await this.findById(id))!;
  }

  async findById(id: VersionSidecar["id"]): Promise<SidecarRow | null> {
    const [row] = await this.db
      .select({
        ...summaryColumns,
        sidecarData: versionSidecars.sidecarData,
        publicationId: versions.publicationId,
        versionState: versions.state,
      })
      .from(versionSidecars)
      .innerJoin(versions, eq(versions.id, versionSidecars.versionId))
      .where(eq(versionSidecars.id, id));
    return row ?? null;
  }

  /** Summaries of the sidecars on every published version of the publication. */
  async listByPublication(
    publicationId: Publication["id"],
    options: SidecarListOptions = {}
  ): Promise<SidecarSummaryRow[]> {
    return this.#listSummaries(publishedVersionsOf(publicationId), options);
  }

  async countByPublication(
    publicationId: Publication["id"],
    { type }: Pick<SidecarListOptions, "type"> = {}
  ): Promise<number> {
    return this.#count(publishedVersionsOf(publicationId), type);
  }

  async listByVersion(
    versionId: Version["id"],
    options: SidecarListOptions = {}
  ): Promise<SidecarSummaryRow[]> {
    return this.#listSummaries(
      eq(versionSidecars.versionId, versionId),
      options
    );
  }

  async countByVersion(
    versionId: Version["id"],
    { type }: Pick<SidecarListOptions, "type"> = {}
  ): Promise<number> {
    return this.#count(eq(versionSidecars.versionId, versionId), type);
  }

  /** `sidecarData` replaces the stored value whole. */
  async update(
    id: VersionSidecar["id"],
    fields: {
      sidecarType?: VersionSidecar["sidecarType"];
      sidecarData?: VersionSidecar["sidecarData"];
    }
  ): Promise<SidecarRow | null> {
    if (Object.keys(fields).length > 0) {
      await this.db
        .update(versionSidecars)
        .set(fields)
        .where(eq(versionSidecars.id, id));
    }
    return this.findById(id);
  }

  async delete(id: VersionSidecar["id"]): Promise<number> {
    const [result] = await this.db
      .delete(versionSidecars)
      .where(eq(versionSidecars.id, id));
    return result.affectedRows;
  }

  async #listSummaries(
    where: SQL,
    { type, perPage, offset = 0 }: SidecarListOptions
  ): Promise<SidecarSummaryRow[]> {
    const query = this.db
      .select(summaryColumns)
      .from(versionSidecars)
      .innerJoin(versions, eq(versions.id, versionSidecars.versionId))
      .where(withType(where, type))
      .orderBy(asc(versions.versionNumber), asc(versionSidecars.id));
    return perPage === undefined ? query : query.limit(perPage).offset(offset);
  }

  async #count(
    where: SQL,
    type: VersionSidecar["sidecarType"] | undefined
  ): Promise<number> {
    const [row] = await this.db
      .select({ total: count() })
      .from(versionSidecars)
      .innerJoin(versions, eq(versions.id, versionSidecars.versionId))
      .where(withType(where, type));
    return row?.total ?? 0;
  }
}

function publishedVersionsOf(publicationId: Publication["id"]): SQL {
  return and(
    eq(versions.publicationId, publicationId),
    eq(versions.state, "PUBLISHED")
  )!;
}

function withType(
  where: SQL,
  type: VersionSidecar["sidecarType"] | undefined
): SQL | undefined {
  return type === undefined
    ? where
    : and(where, eq(versionSidecars.sidecarType, type));
}
