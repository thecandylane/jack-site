import { BUILT_WITH } from '@/lib/built-with';

/** One line at the foot of a page: what that part of the site is built with. */
export default function BuiltWith({ id }) {
  const { items } = BUILT_WITH.find((s) => s.id === id);
  return (
    <p className="muted small built-line">
      Built with {items.map((i, n) => <span key={i.name}>{n > 0 && ' · '}<a href={i.href}>{i.name}</a></span>)}. <a href={`/built-with#${id}`}>What each one does</a>
    </p>
  );
}
