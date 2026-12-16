import "server-only";
import { HISTORY_FROM, INDEXER_URL, REALMS } from "./config";
import { type HistoryRow, type IndexedTx, parseHistory } from "./history";

/** Movements per page. Also bounds the block-time lookup. */
const PAGE = 20;

async function query<T>(q: string, variables: Record<string, unknown> = {}): Promise<T> {
  if (!INDEXER_URL) throw new Error("no indexer for this chain");
  const r = await fetch(INDEXER_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query: q, variables }),
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  const j = (await r.json()) as { data?: T; errors?: unknown };
  if (!r.ok || j.errors || !j.data) throw new Error("the indexer refused the query");
  return j.data;
}

/** One page of an identity's account history, newest first. `before` is the
 *  `next` of the previous page; `next` is null on the last page. */
export async function readHistory(identity: string, before?: number): Promise<{ rows: HistoryRow[]; next: number | null }> {
  // One extra transaction tells whether there is another page.
  const d = await query<{ getTransactions: IndexedTx[] | null }>(
    `query($where: FilterTransaction!, $limit: Int) {
      getTransactions(where: $where, order: { heightAndIndex: DESC }, limit: $limit) {
        hash block_height
        response { events { ... on GnoEvent { type pkg_path attrs { key value } } } }
      }
    }`,
    {
      where: {
        success: { eq: true },
        block_height: { gt: HISTORY_FROM, ...(before ? { lt: before } : {}) },
        response: { events: { GnoEvent: { pkg_path: { eq: REALMS.account }, attrs: { value: { eq: identity } } } } },
      },
      limit: PAGE + 1,
    },
  );
  const all = d.getTransactions ?? [];
  let page = all;
  let next: number | null = null;
  if (all.length > PAGE) {
    // Pages split between blocks, so a block is never cut in half.
    const cut = all[PAGE].block_height as number;
    const whole = all.filter((t) => (t.block_height as number) > cut);
    page = whole.length ? whole : all;
    next = whole.length ? cut + 1 : cut;
  }
  const rows = parseHistory(page, REALMS.account, identity);
  const heights = [...new Set(rows.map((r) => r.height))];
  if (heights.length) {
    // Times are a nicety: without them the rows still show their block.
    const times = await query<Record<string, { height: number; time: string }[] | null>>(
      `{ ${heights.map((h) => `b${h}: getBlocks(where: { height: { eq: ${h} } }) { height time }`).join(" ")} }`,
    ).catch(() => null);
    for (const r of rows) {
      const t = Date.parse(times?.[`b${r.height}`]?.[0]?.time ?? "");
      r.time = Number.isFinite(t) ? t : null;
    }
  }
  return { rows, next };
}
