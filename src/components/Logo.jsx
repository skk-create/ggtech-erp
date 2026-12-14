// GGTECH-logo (huis met bliksem), nagetekend. Vervang door het originele bestand zodra dat er is.
export function LogoMark({ color = '#2f400c', className, title }) {
  return (
    <svg className={className} viewBox="462 128 350 228" role={title ? 'img' : undefined} aria-hidden={title ? undefined : true} aria-label={title}>
      <path d="M480 222 L632 170 M512 214 V338 H764 V214 M760 210 L796 230" fill="none" stroke={color} strokeWidth="18" strokeLinecap="square" />
      <polygon points="697,146 762,146 728,192 748,192 652,278 690,214 668,214" fill={color} />
    </svg>
  );
}

// Logo voor het inlogscherm (stil, zonder animatie).
export function AnimatedLogo() {
  return (
    <svg className="lg-logo" viewBox="462 128 350 228" role="img" aria-label="GGTECH-logo: huis met bliksem">
      <path className="lg-house" d="M480 222 L632 170 M512 214 V338 H764 V214 M760 210 L796 230" />
      <polygon className="lg-bolt" points="697,146 762,146 728,192 748,192 652,278 690,214 668,214" />
    </svg>
  );
}
