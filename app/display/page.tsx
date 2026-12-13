"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { UsersRound } from "lucide-react";
import { RatingSummary, Results } from "@/components/results";
import { QuestionMedia } from "@/components/question-media";
import { currentRoom, withRoom, requestJson, type RoomState } from "@/lib/types";

type Floating = { id: string; emoji: string; left: number };
// Read-only presentation view for a shared screen; update results and reactions through polling.
export default function DisplayPage() {
  const [room, setRoom] = useState("main");
  useEffect(() => { setRoom(currentRoom()); }, []);
  const [state, setState] = useState<RoomState | null>(null);
  const [qr, setQr] = useState<{ roomId: string; dataUrl: string } | null>(null);
  const [error, setError] = useState("");
  const [floating, setFloating] = useState<Floating[]>([]);
  const seen = useRef<Set<string> | null>(null);
    // Track reaction IDs so previously rendered reactions are not animated again.
  const load = useCallback(async () => {
    try { const next = await requestJson<RoomState>(withRoom("/api/display", room)); if (next.roomId === currentRoom()) { setState(next); setError(""); } }
    catch (e) { setError((e as Error).message); }
  }, [room]);
  useEffect(() => { if (state?.closed) return; load(); const timer = setInterval(() => { if (!document.hidden) load(); }, 1000); return () => clearInterval(timer); }, [load, state?.closed]);
  useEffect(() => {
    setQr(null);
    if (room !== currentRoom()) return;
    let cancelled = false;
    const participantUrl = new URL(withRoom("/", room), window.location.origin).href;
    import("qrcode").then(({ default: QRCode }) => QRCode.toDataURL(participantUrl, { margin: 1, width: 280, color: { dark: "#142c53", light: "#ffffff" } })).then(dataUrl => {
      if (!cancelled) setQr({ roomId: room, dataUrl });
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [room]);
  useEffect(() => { seen.current = null; setFloating([]); }, [room]);
  useEffect(() => {
    if (!state) return;
    const recent = [...(state.reactions ?? [])].reverse();
    if (!seen.current) { seen.current = new Set(recent.map(r => r.id)); return; }
    const newItems = recent.filter(r => !seen.current!.has(r.id));
    for (const item of newItems) seen.current.add(item.id);
    if (seen.current.size > 500) seen.current = new Set(recent.map(r => r.id));
    if (newItems.length) setFloating(current => [...current, ...newItems.map((r, index) => ({ id: r.id, emoji: r.emoji, left: 8 + ((index * 37 + r.id.charCodeAt(0)) % 75) }))].slice(-50));
  }, [state?.reactions]);
  const question = state?.phase === "question" || state?.phase === "rating-summary" ? state.active : null;
  const screen = state?.phase ?? "start";
  const screenCopy = state?.closed ? ["That’s a wrap!", "This poll is closed. Thanks for joining."] : screen === "end" ? ["That’s a wrap!", "Thanks for joining WOW@UTN 2026."] : screen === "transition" ? ["Coming up next…", "Keep this page open for the next question."] : ["Welcome to UTN.", "Scan the code to join. The first question is coming up."];
  return <main className="site-shell display-shell">
    <header className="display-header"><a className="brand" href={withRoom("/", room)}><img src="/utn-logo.svg" alt="UTN" /><span>WOW@UTN 2026</span></a><div className="display-count"><UsersRound size={23}/> <strong>{state?.participantCount ?? 0}</strong> joined</div></header>
    <div className="display-body">
      <div className="display-main"><div className="eyebrow">{state?.roomTitle ?? "WOW@UTN 2026"} <span className="eyebrow-line"/></div>
        {question && state?.phase === "rating-summary" ? <><div className="display-question"><div><span className="micro-label">RATING SUMMARY</span><h1>{question.prompt}</h1><p className="summary-subtitle">Ratings from {question.rating_min} to {question.rating_max} · averages rounded to nearest {state.ratingRound === "half" ? "0.5" : "whole number"}</p></div></div><QuestionMedia type={question.media_type} url={question.media_url} alt={question.media_alt} className="display-question-media"/><div className="display-results rating-summary-panel">{state.showResults ? <RatingSummary stats={state.ratingSummary ?? []} sort={state.ratingSort} round={state.ratingRound} range={[question.rating_min, question.rating_max]}/> : <div className="display-hidden">Results will appear soon.</div>}</div></>
        : question ? <><div className="display-question"><div><span className={`status-pill ${state?.accepting ? "is-open" : ""}`}>{state?.accepting ? "Answers open" : "Answers closed"}</span><h1>{question.prompt}</h1>{question.type === "rating" && <div className="display-rating-item"><span>ITEM {(state?.ratingItemIndex ?? 0) + 1} OF {question.options.length}</span><h2>{question.options[state?.ratingItemIndex ?? 0]}</h2><p>Rate from {question.rating_min} to {question.rating_max}</p></div>}</div><span className="display-answer-count">{state?.answerCount ?? 0}<small>answers</small></span></div><QuestionMedia type={question.media_type} url={question.media_url} alt={question.media_alt} className="display-question-media"/><div className="display-results">{state?.showResults ? <Results question={question} answers={state?.answers ?? []} ratingRound={state?.ratingRound} large/> : <div className="display-hidden">Ratings are being collected. The host will reveal the result.</div>}</div></> : <div className="display-waiting"><h1>{screenCopy[0]}</h1><p>{screenCopy[1]}</p></div>}
        {error && <p className="error-message" role="alert">{error}</p>}
      </div>
      {!state?.closed && <aside className="display-side"><div className="join-card"><span className="micro-label">JOIN THE POLL</span>{qr?.roomId === room && <img src={qr.dataUrl} width="178" height="178" alt={`QR code to join ${state?.roomTitle ?? "this workspace"}`} />}<p>Scan with your phone to answer.</p><div className="display-url">{typeof window !== "undefined" ? window.location.host + withRoom("/", room) : ""}</div></div></aside>}
    </div>
    <div className="floating-reactions" aria-hidden="true">{floating.map(reaction => <span key={reaction.id} style={{ left: `${reaction.left}%` }} onAnimationEnd={() => setFloating(current => current.filter(r => r.id !== reaction.id))}>{reaction.emoji}</span>)}</div>
  </main>;
}
