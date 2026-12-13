import { dailyReferenceDate } from "./daily-artifact";

const FRESH_MS = 60_000;

interface SharedRequest {
  request: Promise<Response>;
  settledAt?: number;
}

const shared = new WeakMap<typeof fetch, Map<string, SharedRequest>>();

function requestsOf(fetcher: typeof fetch): Map<string, SharedRequest> {
  let requests = shared.get(fetcher);
  if (!requests) {
    requests = new Map();
    shared.set(fetcher, requests);
  }
  return requests;
}

function isFresh(entry: SharedRequest | undefined): entry is SharedRequest {
  return entry !== undefined && (entry.settledAt === undefined || Date.now() - entry.settledAt < FRESH_MS);
}

export function fetchShared(url: string): Promise<Response> {
  const requests = requestsOf(globalThis.fetch);
  const day = dailyReferenceDate();
  const key = `${day} ${url}`;
  let entry = requests.get(key);
  if (!isFresh(entry)) {
    for (const old of requests.keys()) if (!old.startsWith(`${day} `)) requests.delete(old);
    const request = globalThis.fetch(url);
    const created: SharedRequest = { request };
    entry = created;
    requests.set(key, created);
    const drop = () => {
      if (requests.get(key) === created) requests.delete(key);
    };
    request.then((response) => {
      if (response.ok) created.settledAt = Date.now();
      else drop();
    }).catch(drop);
  }
  return entry.request.then((response) => response.clone());
}
