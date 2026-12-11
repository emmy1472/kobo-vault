import {
  ArrowDown, ArrowLeft, ArrowsClockwise, ArrowsLeftRight, ArrowUp, Backspace, Bank, BookOpen, CaretRight, ChartBar,
  ChartLineUp, Check, CheckCircle, Copy, CreditCard, DeviceMobile, DownloadSimple, Eye, EyeSlash, Gift, GithubLogo,
  House, Info, ListBullets, Lock, MagnifyingGlass, PaperPlaneTilt, Plus, Printer, ShareNetwork, ShieldCheck, SignOut,
  User, Warning, X, XCircle, type Icon as PhosphorIcon,
} from "@phosphor-icons/react";

// One name -> icon map, so pages ask for meaning ("send") rather than a drawing.
const ICONS: Record<string, PhosphorIcon> = {
  home: House, send: PaperPlaneTilt, plus: Plus, bank: Bank, chart: ChartLineUp, list: ListBullets, shield: ShieldCheck,
  user: User, back: ArrowLeft, next: CaretRight, check: Check, checkCircle: CheckCircle, x: X, xCircle: XCircle, copy: Copy,
  eye: Eye, eyeOff: EyeSlash, lock: Lock, alert: Warning, info: Info, search: MagnifyingGlass, download: DownloadSimple,
  print: Printer, refresh: ArrowsClockwise, logout: SignOut, swap: ArrowsLeftRight, gift: Gift, card: CreditCard,
  book: BookOpen, github: GithubLogo, ops: ChartBar, install: DeviceMobile, backspace: Backspace, share: ShareNetwork,
  in: ArrowDown, out: ArrowUp,
};

export default function Icon({ name, size = 18, weight = "regular" }: { name: string; size?: number; weight?: "regular" | "bold" | "fill" }) {
  const C = ICONS[name] ?? Info;
  return <C size={size} weight={weight} aria-hidden="true" />;
}

/** The Kobo Vault mark: a K cut from a rounded square, with a coin for the kobo. */
export function Logo({ size = 28, inverse = false }: { size?: number; inverse?: boolean }) {
  const tile = inverse ? "#ecebe7" : "var(--ink)";
  const cut = inverse ? "#121417" : "var(--bg)";
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill={tile} />
      <path d="M10 8h3.4v6.6L19.3 8h4.1l-6.5 7.2 6.9 8.8h-4.2l-5-6.6-1.2 1.3V24H10z" fill={cut} />
      <circle cx="24.5" cy="24.5" r="3" fill="#3cb886" />
    </svg>
  );
}
