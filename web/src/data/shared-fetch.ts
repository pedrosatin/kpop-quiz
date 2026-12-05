const inFlight = new Map<string, Promise<Response>>();

export function fetchShared(url: string): Promise<Response> {
  let request = inFlight.get(url);
  if (!request) {
    request = fetch(url);
    inFlight.set(url, request);
    const settled = () => {
      if (inFlight.get(url) === request) inFlight.delete(url);
    };
    request.then(settled, settled);
  }
  return request.then((response) => response.clone());
}
