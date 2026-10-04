"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="container page-section">
      <p className="eyebrow">SAFFRON CO.</p>
      <h1>A little pause.</h1>
      <p>We couldn't load this page. Please try again in a moment.</p>
      <button className="button primary" onClick={reset}>
        Try again
      </button>
      <a className="button outline" href="/">
        Back to the store
      </a>
    </main>
  );
}
