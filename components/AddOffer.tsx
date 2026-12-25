"use client";

import { useState } from "react";
import { api } from "./api";

const EMPTY = { title: "", company: "", location: "", salary: "", description: "" };

/** Puts an offer the user found on the board: from its link, or typed in for portals that cannot be read. */
export function AddOffer({ onAdded, onClose }: { onAdded: (id: string) => Promise<void> | void; onClose: () => void }) {
  const [url, setUrl] = useState("");
  const [manual, setManual] = useState(false);
  const [offer, setOffer] = useState(EMPTY);
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});
  const ready = manual ? !!offer.title.trim() && !!offer.company.trim() : !!url.trim();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ready || state.busy) return;
    setState({ busy: true });
    try {
      const r = await api<{ id?: string; reason?: string }>("/api/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(manual ? { url: url.trim() || undefined, offer } : { url: url.trim() }),
      });
      if (r.id) {
        await onAdded(r.id);
        onClose();
      } else {
        setManual(true);
        setState({ error: `Nie udało się odczytać linku (${r.reason}). Wklej dane oferty poniżej.` });
      }
    } catch (err) {
      setState({ error: (err as Error).message });
    }
  };
  const field = (key: keyof typeof EMPTY, label: string, placeholder?: string) => (
    <input type="text" aria-label={label} placeholder={placeholder ?? label} value={offer[key]} onChange={(e) => setOffer({ ...offer, [key]: e.target.value })} />
  );

  return (
    <form className="panel add-offer" onSubmit={submit} aria-label="Dodaj ofertę">
      <input autoFocus type="url" aria-label="Link do oferty" placeholder={manual ? "Link do oferty (jeśli masz)" : "Wklej link do oferty"} value={url} onChange={(e) => setUrl(e.target.value)} />
      {manual && (
        <>
          {field("title", "Stanowisko")}
          {field("company", "Firma")}
          {field("location", "Miejsce", "Miejsce, np. Kraków, hybrydowo")}
          {field("salary", "Widełki", "Widełki, np. 20-25k B2B")}
          <textarea aria-label="Treść ogłoszenia" placeholder="Treść ogłoszenia" rows={6} value={offer.description} onChange={(e) => setOffer({ ...offer, description: e.target.value })} />
        </>
      )}
      {state.error && <p className="error small">{state.error}</p>}
      <div className="actions-row">
        <button className="btn primary" disabled={!ready || state.busy}>
          {state.busy ? "Dodaję…" : "Dodaj"}
        </button>
        {!manual && (
          <button type="button" className="btn" onClick={() => setManual(true)}>
            Wpisz ręcznie
          </button>
        )}
        <button type="button" className="btn" onClick={onClose}>
          Anuluj
        </button>
      </div>
    </form>
  );
}
