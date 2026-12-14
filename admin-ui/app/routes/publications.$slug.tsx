import type { AdminPublicationResponse } from "@raven/backend-ts/types";
import { Fragment, useRef, useState } from "react";
import { Link, useRevalidator } from "react-router";
import CopyableValue from "~/components/CopyableValue";
import EditPublicationJsonDialog, {
  type EditableJsonField,
} from "~/components/EditPublicationJsonDialog";
import {
  AuthorsTable,
  DoiStat,
  EditableJsonTable,
  OwnerStat,
  ROW_CLASSES,
  SectionTable,
  SocialPreviewImageTable,
  StacksMetadataTable,
  StatsBar,
} from "~/components/PublicationDetailSections";
import SiteAdminOnly from "~/components/SiteAdminOnly";
import PageHeader from "~/components/stacks-ui/PageHeader";
import PublicationStatusBadge from "~/components/stacks-ui/PublicationStatusBadge";
import { loadAdminPublication } from "~/lib/loadAdminPublication";
import { cn, formatDate, hashString } from "~/lib/utils";
import type { Route } from "./+types/publications.$slug";

function VersionsTable({
  slug,
  versions,
  removedVersion,
}: {
  slug: string;
  versions: AdminPublicationResponse["versions"];
  // Set for a removed publication: every version is labelled, and the last
  // one, which it was removed with, is labelled Removed.
  removedVersion?: number;
}) {
  return (
    <SectionTable
      title="Versions"
      columns={["Version", "DOI", "Date"]}
      colCount={3}
      emptyLabel="versions"
      isEmpty={versions.length === 0}
    >
      {versions.map((version) => {
        // Every cell links to the version, like the orgs list, so the whole
        // row is clickable; only the first link takes keyboard focus.
        const href = `/publications/${slug}/versions/${version.versionNumber}`;
        const linkLabel = `View version ${version.versionNumber}`;
        return (
          <tr key={version.id} className={cn("group", ROW_CLASSES)}>
            <td className="w-px whitespace-nowrap p-0">
              <Link
                to={href}
                className="flex h-12 items-center gap-2 pl-4 pr-12"
              >
                <span className="text-body-20 font-medium text-foreground group-hover:underline">
                  v{version.versionNumber}
                </span>
                {removedVersion === undefined ? (
                  version.state === "DRAFT" && (
                    <PublicationStatusBadge state={version.state} />
                  )
                ) : version.versionNumber === removedVersion ? (
                  <PublicationStatusBadge state="DELETED" />
                ) : (
                  <PublicationStatusBadge state={version.state} />
                )}
              </Link>
            </td>
            <td className="p-0">
              <Link
                to={href}
                aria-label={`${linkLabel}, DOI: ${version.doi ?? "none"}`}
                tabIndex={-1}
                className="flex h-12 items-center px-4"
              >
                <span
                  className={cn(
                    "text-caption-20 font-mono",
                    version.doi ? "text-carbon-400" : "text-carbon-300"
                  )}
                >
                  {version.doi ?? "No version DOI"}
                </span>
              </Link>
            </td>
            <td className="p-0">
              <Link
                to={href}
                aria-label={`${linkLabel}, date: ${formatDate(version.createdAt, "MMM DD YYYY")}`}
                tabIndex={-1}
                className="flex h-12 items-center justify-end px-4"
              >
                <span className="text-body-20 whitespace-nowrap text-carbon-400">
                  {formatDate(version.createdAt, "MMM DD YYYY")}
                </span>
              </Link>
            </td>
          </tr>
        );
      })}
    </SectionTable>
  );
}

// The comparison endpoint rebuilds metadata from a published version, so
// drafts and publications removed before they were published have none.
function metadataPendingMessage(
  publication: AdminPublicationResponse
): string | null {
  if (publication.versions.some((v) => v.state === "PUBLISHED")) return null;
  return publication.state === "DELETED"
    ? "Not available: the publication was removed before it was published."
    : "Available once the publication is published.";
}

export async function clientLoader({
  params,
  request,
}: Route.ClientLoaderArgs) {
  // The admin route serves the published content (or the draft, if never
  // published, or its last version, if removed) and lists its versions.
  return loadAdminPublication(params, request.signal);
}

export default function PublicationDetailPage({
  loaderData,
}: Route.ComponentProps) {
  const revalidator = useRevalidator();
  const [editingField, setEditingField] = useState<EditableJsonField | null>(
    null
  );
  const doiMetadataMenuRef = useRef<HTMLButtonElement>(null);
  const socialPreviewMenuRef = useRef<HTMLButtonElement>(null);
  // Pub Metadata only fetches when its key changes, and its comparison is
  // built from the stored DOI metadata, so each save remounts it.
  const [doiMetadataSaves, setDoiMetadataSaves] = useState(0);

  if (loaderData.forbidden) {
    return (
      <div className="p-8">
        <SiteAdminOnly />
      </div>
    );
  }

  const { publication } = loaderData;
  const versionCount = publication.versions.length;
  const orgs = [...publication.orgs].sort((a, b) => a.priority - b.priority);

  return (
    <div className="p-8">
      <Link
        to="/publications"
        className="text-body-20 font-mono mb-6 inline-block text-carbon-400 transition-colors hover:text-foreground"
      >
        ‹ Back to publications
      </Link>

      <PageHeader>
        <div className="max-w-4xl">
          <PageHeader.Title
            title={publication.title || "Untitled"}
            subtitle={
              <span className="text-caption-20 flex flex-wrap items-center gap-x-2 font-mono text-carbon-400">
                <span>
                  <CopyableValue
                    value={publication.slug}
                    label={`${publication.slug}`}
                    copyLabel="Copy slug"
                  />
                  <span aria-hidden> · </span>
                  <CopyableValue
                    value={publication.id}
                    label={publication.id}
                    copyLabel="Copy publication id"
                  />
                  <span aria-hidden> · </span>
                  {versionCount} {versionCount === 1 ? "version" : "versions"}
                </span>
              </span>
            }
          />
        </div>
        <PageHeader.Action>
          <PublicationStatusBadge state={publication.state} />
        </PageHeader.Action>
      </PageHeader>

      <StatsBar
        stats={[
          {
            label: "Organization",
            value:
              orgs.length === 0 ? (
                <span className="text-caption-20 text-carbon-300">—</span>
              ) : (
                <span className="text-caption-20 text-foreground">
                  {orgs.map((org, i) => (
                    <Fragment key={org.orgId}>
                      {i > 0 && ", "}
                      <Link
                        to={`/orgs/${org.slug}`}
                        className="hover:underline"
                      >
                        {org.name}
                      </Link>
                    </Fragment>
                  ))}
                </span>
              ),
          },
          {
            label: "Owner",
            value: <OwnerStat owner={publication.owner} />,
          },
          {
            label: "Concept DOI",
            value: (
              <DoiStat doi={publication.doi} fallback="No canonical DOI" />
            ),
          },
          {
            label: "Comments",
            value: (
              <span className="text-caption-20 font-mono text-foreground">
                {publication.commentsCount}
              </span>
            ),
          },
        ]}
      />

      <VersionsTable
        slug={publication.slug}
        versions={publication.versions}
        removedVersion={
          publication.state === "DELETED"
            ? publication.versionNumber
            : undefined
        }
      />

      <AuthorsTable contributors={publication.contributors} />

      <EditableJsonTable
        title="Metadata Configuration"
        value={publication.doiMetadata}
        onEdit={() => setEditingField("doiMetadata")}
        triggerRef={doiMetadataMenuRef}
        copyLabel="Copy metadata configuration"
        menuLabel="More metadata configuration actions"
      />

      <StacksMetadataTable
        key={`${publication.doi ?? publication.id}:${doiMetadataSaves}`}
        title="Pub Metadata"
        doiType="canonical"
        doi={publication.doi}
        pendingMessage={metadataPendingMessage(publication)}
        noDoiMessage="Available once the publication has a concept DOI."
      />

      <div className="grid gap-x-4 xl:grid-cols-2">
        <EditableJsonTable
          title="Social Preview"
          value={publication.socialPreview}
          onEdit={() => setEditingField("socialPreview")}
          triggerRef={socialPreviewMenuRef}
          copyLabel="Copy social preview settings"
          menuLabel="More social preview actions"
        />

        <SocialPreviewImageTable
          slug={publication.slug}
          isPublished={publication.state === "PUBLISHED"}
          cacheKey={hashString(
            JSON.stringify([
              publication.socialPreview,
              publication.title,
              publication.versionNumber,
            ])
          )}
        />
      </div>

      <EditPublicationJsonDialog
        open={editingField === "doiMetadata"}
        publication={publication}
        field="doiMetadata"
        title="Edit metadata configuration"
        description="Changes apply to this publication's metadata configuration."
        onClose={() => setEditingField(null)}
        returnFocusRef={doiMetadataMenuRef}
        onSaved={async () => {
          await revalidator.revalidate();
          setDoiMetadataSaves((saves) => saves + 1);
          setEditingField(null);
        }}
      />

      <EditPublicationJsonDialog
        open={editingField === "socialPreview"}
        publication={publication}
        field="socialPreview"
        title="Edit social preview"
        description="Replaces what the publication's preview image shows; fields left out are cleared. It takes effect right away."
        onClose={() => setEditingField(null)}
        returnFocusRef={socialPreviewMenuRef}
        onSaved={async () => {
          await revalidator.revalidate();
          setEditingField(null);
        }}
      />
    </div>
  );
}
