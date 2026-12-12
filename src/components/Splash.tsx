import logoUrl from "../assets/logo.webp";

/** Écran de démarrage : logo animé, étincelles, barre de chargement. */
export default function Splash({ status, leaving }: { status: string; leaving: boolean }) {
  return (
    <div className={`splash ${leaving ? "leaving" : ""}`}>
      <div className="splash-glow" />
      <div className="splash-card">
        <div className="splash-logo">
          <div className="splash-ring" />
          <img src={logoUrl} alt="" draggable={false} />
          {[0, 1, 2, 3, 4].map((i) => (
            <span key={i} className={`spark s${i}`} />
          ))}
        </div>
        <h1>
          TCG Texture Studio <span className="tag">Ultimate</span>
        </h1>
        <p className="muted">L'éditeur de textures pour TCG Card Shop Simulator</p>
        <div className="splash-bar">
          <div />
        </div>
        <p className="small muted splash-status">{status}</p>
        <p className="small muted splash-version">v{__APP_VERSION__}</p>
      </div>
    </div>
  );
}
