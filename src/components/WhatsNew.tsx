import { Sparkles } from "lucide-react";
import { CHANGELOG, newer } from "../lib/changelog";
import { Modal } from "./Dialogs";

/** Nouveautés depuis la dernière version utilisée (ou les dernières versions). */
export function WhatsNewDialog({ since, onClose }: { since?: string; onClose: () => void }) {
  const fresh = since ? CHANGELOG.filter((r) => newer(r.version, since)) : [];
  const list = fresh.length ? fresh : CHANGELOG.slice(0, 3);
  return (
    <Modal title={`Quoi de neuf dans la ${__APP_VERSION__}`} onClose={onClose}>
      <div className="whatsnew">
        {list.map((r) => (
          <section key={r.version}>
            <h4>
              <Sparkles size={15} /> {r.version} · {r.title}
            </h4>
            <ul>
              {r.items.map((i) => (
                <li key={i}>{i}</li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <div className="modal-actions">
        <span className="grow" />
        <button className="primary" onClick={onClose}>
          C'est noté
        </button>
      </div>
    </Modal>
  );
}
