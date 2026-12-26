'use client';

const PILLS = { red: ['The city', '/'], blue: ['The OG site', '/og'] };

// The red pill is the home page with the city, the blue one the home page from before it (app/og). The choice is kept, and the
// script in layout.js sends a visitor who took the blue one from `/` to `/og` before the first paint.
export default function Pills({ took }) {
  const take = (pill) => {
    if (pill === took) return;
    try { localStorage.setItem('pill', pill); } catch {}
    location.href = PILLS[pill][1];
  };
  return (
    <div className="pills" role="group" aria-label="Which home page">
      {Object.entries(PILLS).map(([pill, [name]]) => <button key={pill} type="button" title={`The ${pill} pill`} aria-pressed={took === pill} onClick={() => take(pill)}><i className={pill} aria-hidden="true" />{name}</button>)}
    </div>
  );
}
