import { Link } from 'react-router-dom';

// The Skillora logo image with the name centred underneath. `to` is the landing
// page for visitors and the role dashboard for signed-in users.
export default function Logo({ to = '/', tone = 'dark', onClick }) {
  return (
    <Link to={to} className={`logo ${tone}`} onClick={onClick} aria-label="Skillora home">
      <img src="/logo.png" alt="" className="logo-img" />
      <span className="logo-name">Skillora</span>
    </Link>
  );
}
