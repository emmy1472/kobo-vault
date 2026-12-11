import { ReactNode } from "react";
import { NavLink } from "react-router";
import { logout, User } from "../lib/api";
import Icon, { Logo } from "./Icon";
import { Avatar } from "./ui";

const NAV = [
  { to: "/", icon: "home", label: "Home", end: true },
  { to: "/send", icon: "send", label: "Send" },
  { to: "/add-money", icon: "plus", label: "Add money" },
  { to: "/withdraw", icon: "bank", label: "Withdraw" },
  { to: "/crypto", icon: "chart", label: "Crypto" },
  { to: "/activity", icon: "list", label: "Activity" },
  { to: "/kyc", icon: "shield", label: "Verification" },
  { to: "/settings", icon: "settings", label: "Settings" },
];
const TABS = ["/", "/send", "/crypto", "/activity", "/settings"];

export default function Layout({ user, children }: { user: User; children: ReactNode }) {
  const nav = user.is_staff ? [...NAV, { to: "/ops", icon: "ops", label: "Back office" }] : NAV;
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand"><Logo /><div><b>Kobo Vault</b><span>Naira + crypto</span></div></div>
        <nav aria-label="Main">
          {nav.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className="nav-item"><Icon name={n.icon} /><span>{n.label}</span></NavLink>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div className="me">
            <Avatar name={user.full_name} size={34} />
            <div><b>{user.full_name}</b><span>Tier {user.kyc_tier}{user.is_staff ? " · Staff" : ""}</span></div>
          </div>
          <button className="btn ghost sm" onClick={logout}><Icon name="logout" size={16} />Log out</button>
        </div>
      </aside>

      <div className="main">
        <div className="demo-bar" role="note"><Icon name="alert" size={14} />Portfolio demo: no real money moves. Data resets daily.</div>
        <main className="content">{children}</main>
      </div>

      <nav className="tabbar" aria-label="Main">
        {nav.filter((n) => TABS.includes(n.to)).map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className="tab"><Icon name={n.icon} size={20} /><span>{n.label === "Settings" ? "More" : n.label}</span></NavLink>
        ))}
      </nav>
    </div>
  );
}
