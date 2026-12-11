import { ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router";
import { User } from "../lib/api";
import Icon, { Logo } from "./Icon";
import { Avatar } from "./ui";

type Item = { to: string; icon: string; label: string; match: string[] };
const NAV: Item[] = [
  { to: "/", icon: "home", label: "Home", match: ["/"] },
  { to: "/send", icon: "swap", label: "Payments", match: ["/send", "/add-money", "/withdraw"] },
  { to: "/crypto", icon: "chart", label: "Crypto", match: ["/crypto"] },
  { to: "/activity", icon: "list", label: "Activity", match: ["/activity", "/tx"] },
  { to: "/settings", icon: "user", label: "Account", match: ["/settings", "/kyc"] },
];
const OPS: Item = { to: "/ops", icon: "ops", label: "Back office", match: ["/ops"] };

function useActive() {
  const { pathname } = useLocation();
  return (i: Item) => i.match.some((m) => (m === "/" ? pathname === "/" : pathname === m || pathname.startsWith(m + "/")));
}

export default function Layout({ user, children }: { user: User; children: ReactNode }) {
  const active = useActive();
  const nav = user.is_staff ? [...NAV, OPS] : NAV;
  return (
    <div className="shell">
      <aside className="sidebar">
        <Link to="/" className="brand"><Logo />Kobo Vault</Link>
        <nav aria-label="Main" className="stack tight">
          <div>
            {nav.map((n) => (
              <NavLink key={n.to} to={n.to} className={() => `nav-item ${active(n) ? "active" : ""}`} aria-current={active(n) ? "page" : undefined}>
                <Icon name={n.icon} size={19} weight={active(n) ? "fill" : "regular"} />{n.label}
              </NavLink>
            ))}
          </div>
        </nav>
        <div className="sidebar-foot">
          <div className="demo-pill" role="note"><Icon name="info" size={14} /><span>Demo bank. No real money moves; data resets daily.</span></div>
          <Link to="/settings" className="me">
            <Avatar name={user.full_name} size={32} />
            <div className="grow"><b>{user.full_name}</b><span>Tier {user.kyc_tier}{user.is_staff ? " · Staff" : ""}</span></div>
          </Link>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <Link to="/" className="brand"><Logo size={26} />Kobo Vault</Link>
          <Link to="/settings" aria-label="Account"><Avatar name={user.full_name} size={32} /></Link>
        </header>
        <main className="content">{children}</main>
      </div>

      <nav className="tabbar" aria-label="Main">
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} className={() => `tab ${active(n) ? "active" : ""}`} aria-current={active(n) ? "page" : undefined}>
            <Icon name={n.icon} size={22} weight={active(n) ? "fill" : "regular"} /><span>{n.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

/** Sub-navigation shared by the three payment screens. */
export function PaymentTabs() {
  return (
    <nav className="route-tabs" aria-label="Payments">
      <NavLink to="/send">Send</NavLink>
      <NavLink to="/add-money">Add money</NavLink>
      <NavLink to="/withdraw">Withdraw</NavLink>
    </nav>
  );
}
