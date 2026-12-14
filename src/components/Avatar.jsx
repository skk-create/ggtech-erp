// Ronde profielfoto, of de initialen als er (nog) geen foto is.
export function initialsOf(name) {
  return (name || '?').trim().split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
}

export default function Avatar({ url, name, size = 32, className = '' }) {
  const style = { width: size, height: size, fontSize: Math.round(size * 0.38) };
  if (url) {
    return <img className={`avatar avatar-img ${className}`} src={url} alt="" style={style} />;
  }
  return <span className={`avatar ${className}`} style={style} aria-hidden="true">{initialsOf(name)}</span>;
}