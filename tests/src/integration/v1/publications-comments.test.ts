import { escape } from "mysql2";
import { describe, expect, it } from "vitest";
import {
  execute,
  loggedInUser,
  makeUser,
  PERMISSION_DENIED,
  query,
  registerUserWithId,
  seedPublication,
  seedVerifiedUser,
  TestApiClient,
} from "./helpers.js";

type SeededPublication = Awaited<ReturnType<typeof seedPublication>>;
type SeededRow = { id: string; idInt: number };

const PUBLICATION_NOT_FOUND = {
  type: "application_error",
  errors: { publication: { message: "Publication not found" } },
};

const commentsPath = (idOrSlug: string, search = "") =>
  `/api/v1/publications/${idOrSlug}/comments${search}`;

/** As in publications-read.test.ts: CORS adds `Origin` to `Vary` as well. */
const varyFields = (resp: { headers: Record<string, string> }) =>
  (resp.headers["vary"] ?? "").split(",").map((field) => field.trim());

const itemIds = (resp: { body: { items: { id: string }[] } }) =>
  resp.body.items.map(({ id }) => id);

const parentIds = (resp: { body: { items: { parentId: string | null }[] } }) =>
  resp.body.items.map(({ parentId }) => parentId);

async function seedComment(
  pub: SeededPublication,
  authorIdInt: number,
  {
    createdAt,
    body = "A comment",
    state = "PUBLISHED",
    parent,
    anchor,
    version = { id: pub.versionId, idInt: pub.versionIdInt },
  }: {
    createdAt: string | null;
    body?: string;
    state?: string;
    parent?: SeededRow;
    anchor?: { anchorText: string; preText: string; postText: string };
    version?: SeededRow;
  }
): Promise<SeededRow> {
  const { insertId } = await execute(
    `INSERT INTO comments (id, publication_id_int, publication_id, version_id_int, version_id, user_id_int, user_id, parent_id_int, parent_id, body, anchor_text, pre_text, post_text, state, created_at)
     SELECT ULID(), ${pub.intId}, ${escape(pub.id)}, ${version.idInt}, ${escape(version.id)}, id_int, id, ${parent?.idInt ?? null}, ${escape(parent?.id ?? null)}, ${escape(body)}, ${escape(anchor?.anchorText ?? null)}, ${escape(anchor?.preText ?? null)}, ${escape(anchor?.postText ?? null)}, ${escape(state)}, ${escape(createdAt)}
     FROM users WHERE id_int = ${authorIdInt}`
  );
  const [row] = await query<{ id: string }>(
    `SELECT id FROM comments WHERE id_int = ${insertId}`
  );
  if (!row) throw new Error(`Comment ${insertId} was not seeded`);
  return { id: row.id, idInt: insertId };
}

/** A later version, leaving the publication's readable version as it was. */
async function seedVersion(
  pub: SeededPublication,
  versionNumber: number,
  state: "DRAFT" | "DELETED"
): Promise<SeededRow> {
  const { insertId } = await execute(
    `INSERT INTO versions (publication_id_int, version_number, title, state) VALUES (${pub.intId}, ${versionNumber}, 'Later version', ${escape(state)})`
  );
  await execute(
    `UPDATE publications SET latest_version_number = 1 WHERE id_int = ${pub.intId}`
  );
  const [row] = await query<{ id: string }>(
    `SELECT id FROM versions WHERE id_int = ${insertId}`
  );
  if (!row) throw new Error(`Version ${insertId} was not seeded`);
  return { id: row.id, idInt: insertId };
}

async function publishedPublication(slug: string) {
  const { client, userId } = await registerUserWithId();
  const pub = await seedPublication({
    slug,
    ownerId: userId,
    state: "PUBLISHED",
  });
  return { pub, owner: client, ownerIdInt: userId };
}

/** A `created_at` by the database's clock, which the edit window uses. */
async function minutesAgo(minutes: number): Promise<string> {
  const [row] = await query<{ at: string }>(
    `SELECT DATE_FORMAT(NOW(3) - INTERVAL ${minutes} MINUTE, '%Y-%m-%d %H:%i:%s.%f') AS at`
  );
  if (!row) throw new Error("The database returned no time");
  return row.at;
}

describe("GET /api/v1/publications/{idOrSlug}/comments", () => {
  const anonymous = new TestApiClient();

  it("gates access as GET /p/{slug} does", async () => {
    const { client: owner, userId } = await registerUserWithId();
    const published = await seedPublication({
      slug: "commented",
      ownerId: userId,
      state: "PUBLISHED",
    });
    const tombstone = await seedPublication({
      slug: "removed-with-doi",
      ownerId: userId,
      state: "PUBLISHED",
    });
    const removed = await seedPublication({
      slug: "removed-without-doi",
      ownerId: userId,
      state: "PUBLISHED",
    });
    const unpublished = await seedPublication({
      slug: "unpublished",
      ownerId: userId,
    });
    await execute(
      `UPDATE publications SET state = 'DELETED', doi = '10.83972/removed' WHERE id = ${escape(tombstone.id)}`
    );
    await execute(
      `UPDATE publications SET state = 'DELETED' WHERE id = ${escape(removed.id)}`
    );
    const { client: reader } = await loggedInUser("reader");

    for (const key of [published.id, "commented", tombstone.id]) {
      const resp = await anonymous.get(commentsPath(key));
      expect(resp.status, key).toBe(200);
      expect(varyFields(resp), key).toEqual(
        expect.arrayContaining(["Cookie", "Authorization"])
      );
    }
    for (const key of [
      removed.id,
      "removed-without-doi",
      "no-such-pub",
      "01ARZ3NDEKTSV4RRFFQ69G5FAV",
    ]) {
      const resp = await anonymous.get(commentsPath(key));
      expect(resp.status, key).toBe(404);
      expect(resp.body, key).toEqual(PUBLICATION_NOT_FOUND);
    }
    for (const client of [anonymous, reader]) {
      const resp = await client.get(commentsPath(unpublished.id));
      expect(resp.status).toBe(403);
      expect(resp.body).toEqual(PERMISSION_DENIED);
    }
    const ownerResp = await owner.get(commentsPath("unpublished"));
    expect(ownerResp.status).toBe(200);
    expect(ownerResp.headers["cache-control"]).toBe("private, no-cache");
    expect(varyFields(ownerResp)).toEqual(
      expect.arrayContaining(["Cookie", "Authorization"])
    );
  });

  it("lists no comments for a deleted publication that kept its DOI, even to its owner", async () => {
    const { client: owner, userId } = await registerUserWithId();
    const pub = await seedPublication({
      slug: "deleted-with-comments",
      ownerId: userId,
      state: "PUBLISHED",
    });
    await seedComment(pub, userId, { createdAt: "2026-01-01 00:00:01.000" });
    await execute(
      `UPDATE publications SET state = 'DELETED', doi = '10.83972/deleted' WHERE id = ${escape(pub.id)}`
    );

    for (const client of [anonymous, owner]) {
      const resp = await client.get(commentsPath(pub.id, "?perPage=5"));
      expect(resp.status).toBe(200);
      expect(resp.body).toEqual({
        pagination: { total: 0, page: 1, perPage: 5 },
        items: [],
      });
    }
  });

  it("pages comments newest first and raises perPage to at least 1", async () => {
    const { pub, ownerIdInt } = await publishedPublication("paged");
    const oldest = await seedComment(pub, ownerIdInt, {
      createdAt: "2026-01-01 00:00:01.000",
    });
    const middle = await seedComment(pub, ownerIdInt, {
      createdAt: "2026-01-01 00:00:02.000",
    });
    const newest = await seedComment(pub, ownerIdInt, {
      createdAt: "2026-01-01 00:00:03.000",
    });

    const first = await anonymous.get(commentsPath("paged", "?perPage=2"));
    expect(first.status).toBe(200);
    expect(itemIds(first)).toEqual([newest.id, middle.id]);
    expect(first.body.pagination).toEqual({ total: 3, page: 1, perPage: 2 });

    const second = await anonymous.get(
      commentsPath("paged", "?page=2&perPage=2")
    );
    expect(itemIds(second)).toEqual([oldest.id]);
    expect(second.body.pagination).toEqual({ total: 3, page: 2, perPage: 2 });

    const raised = await anonymous.get(commentsPath("paged", "?perPage=0"));
    expect(itemIds(raised)).toEqual([newest.id]);
    expect(raised.body.pagination).toEqual({ total: 3, page: 1, perPage: 1 });
  });

  it("caps perPage at 100", async () => {
    const { pub, ownerIdInt } = await publishedPublication("crowded");
    const seeded: SeededRow[] = [];
    for (let i = 0; i < 101; i++) {
      const minute = String(Math.floor(i / 60)).padStart(2, "0");
      const second = String(i % 60).padStart(2, "0");
      seeded.push(
        await seedComment(pub, ownerIdInt, {
          createdAt: `2026-01-01 00:${minute}:${second}.000`,
        })
      );
    }

    const resp = await anonymous.get(commentsPath("crowded", "?perPage=500"));
    expect(resp.status).toBe(200);
    expect(itemIds(resp)).toEqual(
      seeded
        .slice(1)
        .reverse()
        .map(({ id }) => id)
    );
    expect(resp.body.pagination).toEqual({ total: 101, page: 1, perPage: 100 });
  });

  it("adds the visible ancestors of replies on the page, walking through hidden ones without returning them", async () => {
    const { pub, ownerIdInt } = await publishedPublication("threaded");
    const root = await seedComment(pub, ownerIdInt, {
      createdAt: "2026-01-01 00:00:01.000",
    });
    const reply = await seedComment(pub, ownerIdInt, {
      createdAt: "2026-01-01 00:00:02.000",
      parent: root,
    });
    const nested = await seedComment(pub, ownerIdInt, {
      createdAt: "2026-01-01 00:00:03.000",
      parent: reply,
    });
    const moderated = await seedComment(pub, ownerIdInt, {
      createdAt: "2026-01-01 00:00:04.000",
      state: "MODERATED",
      parent: root,
    });
    const orphan = await seedComment(pub, ownerIdInt, {
      createdAt: "2026-01-01 00:00:05.000",
      parent: moderated,
    });

    const first = await anonymous.get(commentsPath("threaded", "?perPage=1"));
    expect(first.status).toBe(200);
    expect(itemIds(first)).toEqual([orphan.id, root.id]);
    expect(parentIds(first)).toEqual([root.id, null]);
    expect(first.body.pagination).toEqual({ total: 4, page: 1, perPage: 1 });

    const second = await anonymous.get(
      commentsPath("threaded", "?page=2&perPage=1")
    );
    expect(itemIds(second)).toEqual([nested.id, reply.id, root.id]);
    expect(parentIds(second)).toEqual([reply.id, root.id, null]);
    expect(second.body.pagination).toEqual({ total: 4, page: 2, perPage: 1 });
  });

  it("follows ancestors at most 10 levels above the page", async () => {
    const { pub, ownerIdInt } = await publishedPublication("deep");
    const chain: SeededRow[] = [];
    for (let second = 10; second < 22; second++) {
      chain.push(
        await seedComment(pub, ownerIdInt, {
          createdAt: `2026-01-01 00:00:${second}.000`,
          parent: chain[chain.length - 1],
        })
      );
    }

    const resp = await anonymous.get(commentsPath("deep", "?perPage=1"));
    expect(resp.status).toBe(200);
    expect(itemIds(resp)).toEqual(
      chain
        .slice(1)
        .reverse()
        .map(({ id }) => id)
    );
    // The chain's top was not loaded, so only the last ancestor returned has
    // no known visible parent.
    expect(parentIds(resp)).toEqual([
      ...chain
        .slice(1, 11)
        .reverse()
        .map(({ id }) => id),
      null,
    ]);
  });

  it("doesn't follow a parent link into another publication", async () => {
    const { userId } = await registerUserWithId();
    const pub = await seedPublication({
      slug: "home",
      ownerId: userId,
      state: "PUBLISHED",
    });
    const elsewhere = await seedPublication({
      slug: "elsewhere",
      ownerId: userId,
      state: "PUBLISHED",
    });
    const foreign = await seedComment(elsewhere, userId, {
      createdAt: "2026-01-01 00:00:01.000",
      body: "Foreign comment",
    });
    const reply = await seedComment(pub, userId, {
      createdAt: "2026-01-01 00:00:02.000",
      parent: foreign,
    });

    const resp = await anonymous.get(commentsPath("home"));
    expect(resp.status).toBe(200);
    expect(itemIds(resp)).toEqual([reply.id]);
    expect(parentIds(resp)).toEqual([null]);
    expect(resp.text).not.toContain(foreign.id);
    expect(resp.text).not.toContain("Foreign comment");
  });

  it("hides comments on another publication's version, even from callers who can view drafts", async () => {
    const { client: owner, userId } = await registerUserWithId();
    const pub = await seedPublication({
      slug: "own-versions",
      ownerId: userId,
      state: "PUBLISHED",
    });
    const other = await seedPublication({
      slug: "other-versions",
      ownerId: userId,
      state: "PUBLISHED",
    });
    const onOwnVersion = await seedComment(pub, userId, {
      createdAt: "2026-01-01 00:00:01.000",
    });
    const onForeignVersion = await seedComment(pub, userId, {
      createdAt: "2026-01-01 00:00:02.000",
      version: { id: other.versionId, idInt: other.versionIdInt },
    });

    for (const client of [anonymous, owner]) {
      const resp = await client.get(commentsPath("own-versions"));
      expect(resp.status).toBe(200);
      expect(itemIds(resp)).toEqual([onOwnVersion.id]);
      expect(resp.body.pagination.total).toBe(1);
      expect(resp.text).not.toContain(onForeignVersion.id);
    }
  });

  it("lists comments on draft or discarded versions only to callers who can view drafts", async () => {
    const { client: owner, userId } = await registerUserWithId();
    const pub = await seedPublication({
      slug: "versioned",
      ownerId: userId,
      state: "PUBLISHED",
    });
    const draftVersion = await seedVersion(pub, 2, "DRAFT");
    const discardedVersion = await seedVersion(pub, 3, "DELETED");
    const onPublished = await seedComment(pub, userId, {
      createdAt: "2026-01-01 00:00:01.000",
    });
    const onDraft = await seedComment(pub, userId, {
      createdAt: "2026-01-01 00:00:02.000",
      version: draftVersion,
    });
    const onDiscarded = await seedComment(pub, userId, {
      createdAt: "2026-01-01 00:00:03.000",
      version: discardedVersion,
    });
    const replyToDraft = await seedComment(pub, userId, {
      createdAt: "2026-01-01 00:00:04.000",
      parent: onDraft,
    });
    const { client: reader } = await loggedInUser("reader");

    for (const client of [anonymous, reader]) {
      const resp = await client.get(commentsPath("versioned"));
      expect(resp.status).toBe(200);
      expect(itemIds(resp)).toEqual([replyToDraft.id, onPublished.id]);
      expect(parentIds(resp)).toEqual([null, null]);
      expect(resp.body.pagination.total).toBe(2);
    }

    const ownerResp = await owner.get(commentsPath("versioned"));
    expect(ownerResp.status).toBe(200);
    expect(itemIds(ownerResp)).toEqual([
      replyToDraft.id,
      onDiscarded.id,
      onDraft.id,
      onPublished.id,
    ]);
    expect(ownerResp.body.items[0].parentId).toBe(onDraft.id);
    expect(ownerResp.body.pagination.total).toBe(4);
    expect(ownerResp.headers["cache-control"]).toBe("private, no-cache");
    expect(varyFields(ownerResp)).toEqual(
      expect.arrayContaining(["Cookie", "Authorization"])
    );
  });

  it("redacts withdrawn comments and those by moderated or deleted authors, and never exposes usernames or emails", async () => {
    const { pub } = await publishedPublication("masked");
    const commenter = await loggedInUser("commenter");
    await execute(
      `UPDATE users SET orcid = '0000-0002-1825-0097' WHERE id_int = ${commenter.userId}`
    );
    const moderatedAuthor = await seedVerifiedUser(makeUser("moderatedauthor"));
    const deletedAuthor = await seedVerifiedUser(makeUser("deletedauthor"));
    await execute(
      `UPDATE users SET state = 'MODERATED' WHERE id_int = ${moderatedAuthor.idInt}`
    );
    await execute(
      `UPDATE users SET state = 'DELETED' WHERE id_int = ${deletedAuthor.idInt}`
    );
    const anchor = {
      anchorText: "cells",
      preText: "How ",
      postText: " divide",
    };
    const visible = await seedComment(pub, commenter.userId, {
      createdAt: "2026-01-01 00:00:04.000",
      body: "Visible",
      anchor,
    });
    const hiddenAnchor = {
      anchorText: "hidden quote",
      preText: "hidden before",
      postText: "hidden after",
    };
    const withdrawn = await seedComment(pub, commenter.userId, {
      createdAt: "2026-01-01 00:00:03.000",
      body: "Withdrawn original",
      state: "WITHDRAWN",
      anchor: hiddenAnchor,
    });
    const byModerated = await seedComment(pub, moderatedAuthor.idInt, {
      createdAt: "2026-01-01 00:00:02.000",
      body: "By a moderated author",
      anchor: hiddenAnchor,
    });
    const byDeleted = await seedComment(pub, deletedAuthor.idInt, {
      createdAt: "2026-01-01 00:00:01.000",
      body: "By a deleted author",
      anchor: hiddenAnchor,
    });
    const redacted = (
      { id }: SeededRow,
      second: string,
      body: string,
      state = "PUBLISHED"
    ) => ({
      id,
      parentId: null,
      versionId: pub.versionId,
      body,
      state,
      anchorText: null,
      preText: null,
      postText: null,
      createdAt: `2026-01-01T00:00:${second}.000Z`,
      updatedAt: null,
      author: null,
    });

    const resp = await anonymous.get(commentsPath("masked"));
    expect(resp.status).toBe(200);
    expect(resp.headers).not.toHaveProperty("cache-control");
    expect(resp.body.items).toEqual([
      {
        id: visible.id,
        parentId: null,
        versionId: pub.versionId,
        body: "Visible",
        state: "PUBLISHED",
        ...anchor,
        createdAt: "2026-01-01T00:00:04.000Z",
        updatedAt: null,
        author: {
          id: commenter.userIds.id,
          firstName: commenter.user.firstName,
          lastName: commenter.user.lastName,
          avatar: null,
          iconColor: expect.any(String),
          orcid: "0000-0002-1825-0097",
        },
      },
      redacted(
        withdrawn,
        "03",
        "Comment has been withdrawn by the author",
        "WITHDRAWN"
      ),
      redacted(byModerated, "02", "Comment is unavailable"),
      redacted(byDeleted, "01", "Comment is unavailable"),
    ]);
    for (const hidden of [
      "original",
      "moderated author",
      "deleted author",
      "hidden",
    ]) {
      expect(resp.text).not.toContain(hidden);
    }
    expect(resp.text).not.toContain("@example.com");
  });
});

describe("canEdit and canWithdraw on GET /api/v1/publications/{idOrSlug}/comments", () => {
  const permissions = (resp: {
    body: { items: { id: string; canEdit?: boolean; canWithdraw?: boolean }[] };
  }) =>
    resp.body.items.map(({ id, canEdit, canWithdraw }) => ({
      id,
      canEdit,
      canWithdraw,
    }));

  it("lets the author edit and withdraw a published comment under an hour old with no replies", async () => {
    const { pub, owner, ownerIdInt } =
      await publishedPublication("perms-author");
    const fresh = await seedComment(pub, ownerIdInt, {
      createdAt: await minutesAgo(5),
    });
    await execute(
      `UPDATE comments SET updated_at = '2026-01-01 00:00:05.123' WHERE id = ${escape(fresh.id)}`
    );

    const resp = await owner.get(commentsPath("perms-author"));
    expect(resp.status).toBe(200);
    expect(permissions(resp)).toEqual([
      { id: fresh.id, canEdit: true, canWithdraw: true },
    ]);
    expect(resp.body.items[0].updatedAt).toBe("2026-01-01T00:00:05.123Z");
  });

  it("lets the author withdraw but not edit a comment over an hour old or without created_at", async () => {
    const { pub, owner, ownerIdInt } =
      await publishedPublication("perms-expired");
    const expired = await seedComment(pub, ownerIdInt, {
      createdAt: await minutesAgo(61),
    });
    const undated = await seedComment(pub, ownerIdInt, { createdAt: null });

    const resp = await owner.get(commentsPath("perms-expired"));
    expect(resp.status).toBe(200);
    expect(permissions(resp)).toEqual([
      { id: expired.id, canEdit: false, canWithdraw: true },
      { id: undated.id, canEdit: false, canWithdraw: true },
    ]);
  });

  it("lets the author withdraw but not edit a comment with a reply, even a hidden one", async () => {
    const { pub, owner, ownerIdInt } =
      await publishedPublication("perms-replied");
    const replied = await seedComment(pub, ownerIdInt, {
      createdAt: await minutesAgo(10),
    });
    const hiddenReplied = await seedComment(pub, ownerIdInt, {
      createdAt: await minutesAgo(8),
    });
    const replier = await loggedInUser("replier");
    const reply = await seedComment(pub, replier.userId, {
      createdAt: await minutesAgo(5),
      parent: replied,
    });
    await seedComment(pub, replier.userId, {
      createdAt: await minutesAgo(3),
      state: "MODERATED",
      parent: hiddenReplied,
    });

    const resp = await owner.get(commentsPath("perms-replied"));
    expect(resp.status).toBe(200);
    expect(permissions(resp)).toEqual([
      { id: reply.id, canEdit: false, canWithdraw: false },
      { id: hiddenReplied.id, canEdit: false, canWithdraw: true },
      { id: replied.id, canEdit: false, canWithdraw: true },
    ]);
  });

  it("denies both on another user's comment and on the author's own withdrawn comment", async () => {
    const { pub, owner, ownerIdInt } =
      await publishedPublication("perms-others");
    const fresh = await seedComment(pub, ownerIdInt, {
      createdAt: await minutesAgo(5),
    });
    const withdrawn = await seedComment(pub, ownerIdInt, {
      createdAt: await minutesAgo(4),
      state: "WITHDRAWN",
    });
    const { client: reader } = await loggedInUser("reader");

    const readerResp = await reader.get(commentsPath("perms-others"));
    expect(readerResp.status).toBe(200);
    expect(permissions(readerResp)).toEqual([
      { id: withdrawn.id, canEdit: false, canWithdraw: false },
      { id: fresh.id, canEdit: false, canWithdraw: false },
    ]);
    expect(readerResp.headers["cache-control"]).toBe("private, no-cache");

    const ownerResp = await owner.get(commentsPath("perms-others"));
    expect(permissions(ownerResp)).toEqual([
      { id: withdrawn.id, canEdit: false, canWithdraw: false },
      { id: fresh.id, canEdit: true, canWithdraw: true },
    ]);
  });
});
