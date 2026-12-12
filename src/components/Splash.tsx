export default function Splash({ status, leaving }: { status: string; leaving: boolean }) {
  return (
    <div className={`splash ${leaving ? "leaving" : ""}`}>
      <div className="splash-card">
        <div className="splash-logo">
          <div className="splash-cards">
            <span />
            <span />
            <span />
          </div>
        </div>
        <h1>
          TCG Texture Studio <span className="tag">Ultimate</span>
        </h1>
        <p className="muted">L'éditeur de textures pour TCG Card Shop Simulator</p>
        <div className="splash-bar">
          <div />
        </div>
        <p className="small muted">{status}</p>
        <p className="small muted splash-version">v{__APP_VERSION__}</p>
      </div>
    </div>
  );
}
