"use client";

export default function AppError({ reset }: { reset: () => void }) {
  return <section className="narrow" role="alert">
    <h1>Couldn’t load this page</h1>
    <p>The service may be temporarily unavailable.</p>
    <button onClick={reset}>Try again</button>
  </section>;
}
