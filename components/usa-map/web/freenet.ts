// Freenet transport for board posts. The component talks to the relay at
// `contract.freenet.relayPath` (same origin). The relay is the Freenet bridge:
// it holds the board contract state as a commutative merge and, when a Freenet
// node and board contract are configured, forwards that state to the node.
// The browser side depends only on this small Effect-based interface, so a
// direct Freenet node WebSocket transport can replace the HTTP relay without
// changing the map UI.
import { Effect } from "effect";
import { contract, type BoardPost, type BoardState } from "./rules.ts";

export type TransportMode = "freenet-relay" | "local-mirror";

export interface BoardFetchResult {
  ok: boolean;
  mode: TransportMode;
  state: BoardState | null;
  error?: string;
}

export interface FreenetTransport {
  readonly relayPath: string;
  readonly contractKey: string;
  fetchBoard(boardId: string): Effect.Effect<BoardFetchResult>;
  publishPost(post: BoardPost): Effect.Effect<BoardFetchResult>;
}

function relayUrl(base: string, boardId: string): string {
  return `${base.replace(/\/$/, "")}/${encodeURIComponent(boardId)}`;
}

function parseMode(value: unknown): TransportMode {
  return value === "freenet-relay" ? "freenet-relay" : "local-mirror";
}

/** HTTP relay transport used by the web component and tests. */
export function createRelayTransport(options: { relayPath?: string; contractKey?: string; fetchImpl?: typeof fetch } = {}): FreenetTransport {
  const relayPath = options.relayPath ?? contract.freenet.relayPath;
  const contractKey = options.contractKey ?? contract.freenet.contractKey;
  const doFetch = options.fetchImpl ?? ((...args: Parameters<typeof fetch>) => fetch(...args));

  const fetchBoard = (boardId: string) =>
    Effect.promise<BoardFetchResult>(async () => {
      try {
        const response = await doFetch(relayUrl(relayPath, boardId), {
          method: "GET",
          headers: { Accept: "application/json" },
        });
        if (!response.ok) return { ok: false, mode: "local-mirror", state: null, error: `Relay returned ${response.status}.` };
        const body = (await response.json()) as Partial<BoardState> & { transport?: string };
        const state: BoardState = {
          version: Number(body.version) || contract.freenet.stateVersion,
          boardId: String(body.boardId || boardId),
          updatedAt: Number(body.updatedAt) || 0,
          posts: Array.isArray(body.posts) ? (body.posts as BoardPost[]) : [],
        };
        return { ok: true, mode: parseMode(body.transport), state };
      } catch (error) {
        return { ok: false, mode: "local-mirror", state: null, error: error instanceof Error ? error.message : String(error) };
      }
    });

  const publishPost = (post: BoardPost) =>
    Effect.promise<BoardFetchResult>(async () => {
      try {
        const response = await doFetch(relayUrl(relayPath, post.boardId), {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify(post),
        });
        if (!response.ok) return { ok: false, mode: "local-mirror", state: null, error: `Relay returned ${response.status}.` };
        const body = (await response.json()) as Partial<BoardState> & { transport?: string };
        const state: BoardState = {
          version: Number(body.version) || contract.freenet.stateVersion,
          boardId: String(body.boardId || post.boardId),
          updatedAt: Number(body.updatedAt) || 0,
          posts: Array.isArray(body.posts) ? (body.posts as BoardPost[]) : [],
        };
        return { ok: true, mode: parseMode(body.transport), state };
      } catch (error) {
        return { ok: false, mode: "local-mirror", state: null, error: error instanceof Error ? error.message : String(error) };
      }
    });

  return { relayPath, contractKey, fetchBoard, publishPost };
}

/**
 * Freenet contract URI for a board key. Freenet contract keys are Base58
 * instance ids; when `contractKey` is configured the board is a sub-key of that
 * contract, otherwise the relay keeps a local mirror.
 */
export function freenetBoardAddress(boardId: string, contractKey: string = contract.freenet.contractKey): string {
  const key = contractKey.trim();
  if (!key) return `local:${boardId}`;
  return `freenet:${key}/${boardId}`;
}
