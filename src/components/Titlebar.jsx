import { LogoMark } from './Logo';

// Eigen titelbalk voor als het platform als app is geïnstalleerd (Chrome/Edge op Windows of Mac).
// In de browser en op de telefoon heeft hij hoogte 0 en is hij dus onzichtbaar.
// De knoppen minimaliseren/maximaliseren/sluiten tekent Windows of macOS er zelf overheen.
export default function TitleBar() {
  return (
    <div className="app-titlebar" aria-hidden="true">
      <div className="app-titlebar-inner">
        <LogoMark color="#9dd532" />
        <span><b>GGTECH</b> Bedrijfsbeheer</span>
      </div>
    </div>
  );
}