import { useState } from "react";
import { sendFeedback } from "../api";

export function BattleRating({ sent, onSent }: { sent: boolean; onSent: () => void }) {
  const [rating, setRating] = useState(0);
  const [status, setStatus] = useState<"ready" | "sending" | "error">("ready");

  async function submit() {
    setStatus("sending");
    try {
      await sendFeedback(rating, "gameplay");
      onSent();
    } catch {
      setStatus("error");
    }
  }

  return <section className="field-rating" aria-label="Battle rating">
    {sent ? <p role="status">Thanks for rating this battle.</p> : <>
      <fieldset disabled={status === "sending"}>
        <legend>How was this battle?</legend>
        <div className="field-actions">
          {[1, 2, 3, 4, 5].map(value => <label key={value} className="field-rating-choice">
            <input type="radio" name="field-battle-rating" checked={rating === value} value={value}
              aria-label={`Rate ${value} out of 5`} onChange={() => setRating(value)} />{value}
          </label>)}
          <button className="parchment-button parchment-button-small parchment-button-secondary" disabled={!rating} onClick={() => void submit()}>{status === "sending" ? "Sending…" : "Send rating"}</button>
        </div>
      </fieldset>
      <small>Optional. Sends your score and the gameplay category.</small>
      {status === "error" && <p role="status">Couldn’t send your rating. Try again if you like.</p>}
    </>}
  </section>;
}
