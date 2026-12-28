// Freenet relay store for the USA location boards. The relay keeps board
// contract state as a commutative merge (newest entry per post id) and media
// bytes on disk under .data/usa-map/freenet. It is the local mirror the
// browser talks to; a Freenet bridge can forward the same state to a node
// contract when one is configured.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { contract, mergePosts, sampleBoards, sampleBoardPosts } from "../components/usa-map/web/rules.ts";

export function createUsaStore({ dir }) {
  const mediaDir = join(dir, "media");
  mkdirSync(mediaDir, { recursive: true });
  const boardsFile = join(dir, "boards.json");
  const mediaIndexFile = join(mediaDir, "index.json");
  let boards = {};
  let mediaIndex = {};
  try {
    boards = JSON.parse(readFileSync(boardsFile, "utf8")) ?? {};
  } catch {
    boards = {};
  }
  try {
    mediaIndex = JSON.parse(readFileSync(mediaIndexFile, "utf8")) ?? {};
  } catch {
    mediaIndex = {};
  }
  const persistBoards = () => writeFileSync(boardsFile, JSON.stringify(boards));
  const persistMedia = () => writeFileSync(mediaIndexFile, JSON.stringify(mediaIndex));
  const transport = contract.freenet.contractKey ? "freenet-relay" : "local-mirror";

  // Seed the sample boards once. mergePosts is idempotent, so a restart keeps
  // the seed posts and any posts people added on top of them.
  let seeded = false;
  for (const sample of sampleBoards) {
    const current = Array.isArray(boards[sample.boardId]) ? boards[sample.boardId] : [];
    const merged = mergePosts(current, sampleBoardPosts(sample), contract);
    if (JSON.stringify(merged) !== JSON.stringify(current)) {
      boards[sample.boardId] = merged;
      seeded = true;
    }
  }
  if (seeded && Object.keys(boards).length > 0) persistBoards();

  return {
    transport,
    getBoard(boardId) {
      const posts = Array.isArray(boards[boardId]) ? boards[boardId] : [];
      return { version: contract.freenet.stateVersion, boardId, updatedAt: Date.now(), posts, transport };
    },
    publish(boardId, incoming) {
      const current = Array.isArray(boards[boardId]) ? boards[boardId] : [];
      const list = (Array.isArray(incoming) ? incoming : [incoming]).filter(
        (post) => post && post.boardId === boardId,
      );
      const merged = mergePosts(current, list, contract);
      boards[boardId] = merged;
      persistBoards();
      return { version: contract.freenet.stateVersion, boardId, updatedAt: Date.now(), posts: merged, transport };
    },
    saveMedia(buffer, { id, mime, encrypted }) {
      let mediaId = String(id || "");
      if (!/^[a-z0-9]{6,40}$/.test(mediaId)) mediaId = randomUUID().replace(/-/g, "").slice(0, 24);
      writeFileSync(join(mediaDir, `${mediaId}.bin`), buffer);
      mediaIndex[mediaId] = {
        id: mediaId,
        mime: String(mime || "application/octet-stream").slice(0, 80),
        size: buffer.length,
        encrypted: Boolean(encrypted),
        createdAt: Date.now(),
      };
      persistMedia();
      return mediaIndex[mediaId];
    },
    getMedia(id) {
      const mediaId = String(id || "");
      if (!/^[a-z0-9]{6,40}$/.test(mediaId)) return null;
      const meta = mediaIndex[mediaId];
      const path = join(mediaDir, `${mediaId}.bin`);
      if (!meta || !existsSync(path)) return null;
      return { meta, bytes: readFileSync(path) };
    },
  };
}
