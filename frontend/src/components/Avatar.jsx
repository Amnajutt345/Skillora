import { useEffect, useState } from 'react';

// "Amna Munawar" -> "AM", "Ali" -> "A"
export function initialsOf(name) {
  const words = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  return words.slice(0, 2).map((w) => Array.from(w)[0]).join('').toUpperCase();
}

// Circular profile picture; falls back to the user's initials when there is no
// picture (or the picture cannot be displayed). `size`: sm | md | lg | xl.
export default function Avatar({ src, name, size = 'md', className = '' }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [src]);
  return (
    <span className={`avatar av-${size} ${className}`} role="img" aria-label={name ? `${name} profile picture` : 'Profile picture'}>
      {src && !broken ? <img src={src} alt="" onError={() => setBroken(true)} /> : <span aria-hidden="true">{initialsOf(name)}</span>}
    </span>
  );
}
