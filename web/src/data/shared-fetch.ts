import { dailyReferenceDate } from "./daily-artifact";

const shared = new WeakMap<typeof fetch, Map<string, Promise<Response>>>();

function requestsOf(fetcher: typeof fetch): Map<string, Promise<Response>> {
  let requests = shared.get(fetcher);
  if (!requests) {
    requests = new Map();
    shared.set(fetcher, requests);
  }
  return requests;
}

export function fetchShared(url: string): Promise<Response> {
  const requests = requestsOf(globalThis.fetch);
  const key = `${dailyReferenceDate()} ${url}`;
  let request = requests.get(key);
  if (!request) {
    request = globalThis.fetch(url);
    requests.set(key, request);
    const drop = () => {
      if (requests.get(key) === request) requests.delete(key);
    };
    request.then((response) => {
      if (!response.ok) drop();
    }, drop);
  }
  return request.then((response) => response.clone());
}
