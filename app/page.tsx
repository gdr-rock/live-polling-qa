"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ReactionRail, selectedOptions } from "@/components/results";
import { QuestionMedia } from "@/components/question-media";
import { currentRoom, withRoom, post, requestJson, type RoomState } from "@/lib/types";

// Participant view: join a workspace, answer the active question and send reactions.
export default function ParticipantPage() {
  const [room, setRoom] = useState("main");
  useEffect(() => { setRoom(currentRoom()); }, []);
  const [state, setState] = useState<RoomState | null>(null);
  const [value, setValue] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [editingName, setEditingName] = useState(false);
  const [editingAnswer, setEditingAnswer] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
    // Poll the room state with a small random delay to spread participant traffic.
  const load = useCallback(async () => {
    if (room !== currentRoom()) return;
    try { const next = await requestJson<RoomState>(withRoom("/api/room", room)); if (next.roomId === currentRoom()) { setState(next); setError(""); } }
    catch (e) { setError((e as Error).message); }
  }, [room]);
  useEffect(() => { if (state?.closed) return; load(); const timer = setInterval(() => { if (!document.hidden) load(); }, 5000 + Math.floor(Math.random() * 1500)); return () => clearInterval(timer); }, [load, state?.closed]);
  useEffect(() => {
    setValue(state?.active?.type === "multi" ? "" : state?.myAnswer ?? "");
    setSelected(state?.active?.type === "multi" && state.myAnswer ? selectedOptions(state.myAnswer) : []);
    setEditingAnswer(false);
  }, [state?.active?.id, state?.ratingItemIndex, state?.joined]);
  useEffect(() => {
    const context = (document as Document & { modelContext?: { registerTool: (tool: unknown, options: { signal: AbortSignal }) => void | Promise<void> } }).modelContext;
    if (!context?.registerTool) return;
    const lifecycle = new AbortController();
    void Promise.resolve(context.registerTool({
      name: "submit_current_answer", title: "Answer the welcome question",
      description: "Submit or update this participant's answer to the currently open question. Use an array for a multiple options question.",
      inputSchema: { type: "object", properties: { value: { oneOf: [{ type: "string" }, { type: "array", items: { type: "string" } }] } }, required: ["value"], additionalProperties: false },
      annotations: { readOnlyHint: false, untrustedContentHint: false },
      async execute(input: unknown) {
        const answer = (input as { value?: unknown })?.value;
        if (!(typeof answer === "string" && answer.trim()) && !(Array.isArray(answer) && answer.length)) throw new Error("An answer is required");
        const current = await requestJson<RoomState>(withRoom("/api/room", room));
        const next = await post({ action: "answer", value: answer, itemIndex: current.active?.type === "rating" ? current.ratingItemIndex : undefined, itemLabel: current.active?.type === "rating" ? current.active.options[current.ratingItemIndex] : undefined }, withRoom("/api/room", room));
        setState(next); setEditingAnswer(false);
        return { received: true, question: next.active?.prompt, answerCount: next.answerCount };
      },
    }, { signal: lifecycle.signal })).catch(() => {});
    return () => lifecycle.abort();
  }, [room]);
    // Every mutation returns the updated room state so the UI can acknowledge the action.
  async function send(action: Record<string, unknown>) {
    setBusy(true); setError("");
    try {
      const next = await post(action, withRoom("/api/room", room));
      setState(next);
      if (action.action === "name") setEditingName(false);
      if (action.action === "answer") setEditingAnswer(false);
      return true;
    } catch (e) { setError((e as Error).message); return false; }
    finally { setBusy(false); }
  }
    // Reactions use a separate action; the server rate-limits repeated clicks.
  async function react(emoji: string) {
    try { await post({ action: "reaction", emoji }, withRoom("/api/room", room)); }
    catch (e) { if ((e as Error).message !== "Please wait a moment") setError((e as Error).message); }
  }
  const question = state?.active;
  const answered = state?.myAnswer != null;
  const isMulti = question?.type === "multi";
  const hasAnswer = isMulti ? selected.length > 0 : !!value.trim();
  return <main className="site-shell participant-shell">
    <header className="topbar"><a className="brand" href={withRoom("/", room)} aria-label="WOW at UTN 2026"><img src="/utn-logo.svg" alt="UTN" /><span>WOW@UTN 2026</span></a></header>
    <div className="participant-content">
      <div className="eyebrow">{state?.roomTitle ?? "WOW@UTN 2026"} <span className="eyebrow-line" /></div>
      <section className="participant-main">
        <div className="participant-heading"><h1>Let’s get to know each other.</h1></div>
        {!state ? <div className="question-card soft-status">{error || "Loading the room…"}</div> : state.closed ? <div className="question-card waiting"><h2>This poll is closed.</h2><p>Thanks for taking part.</p></div> : !state.joined ? <div className="question-card join-form-card">
          <h2>Join the poll</h2><p>Choose a name or nickname if you like. It will appear above your written answers.</p>
          <form onSubmit={e => { e.preventDefault(); send({ action: "join", name }); }}>
            <Input aria-label="Name or nickname, optional" maxLength={32} placeholder="Name or nickname (optional)" value={name} onChange={e => setName(e.target.value)} />
            <Button disabled={busy}>Join now</Button>
          </form>
        </div> : <>
          <div className="name-row">{editingName ? <form onSubmit={e => { e.preventDefault(); send({ action: "name", name }); }}><Input aria-label="Your name or nickname" maxLength={32} placeholder="Name or nickname (optional)" value={name} onChange={e => setName(e.target.value)} /><Button disabled={busy}>Save</Button><Button type="button" variant="ghost" onClick={() => setEditingName(false)}>Cancel</Button></form> : <button className="name-button" onClick={() => { setName(state.name ?? ""); setEditingName(true); }}>{state.name ? `Joining as ${state.name} · edit` : "Add a name or nickname (optional)"}</button>}</div>
          <div className="question-layout"><div className="question-card">
            {!question ? <div className="waiting"><h2>{state.phase === "end" ? "Thanks for joining!" : state.phase === "rating-summary" ? "See the ratings on screen." : state.phase === "transition" ? "Next up…" : "The round will begin shortly."}</h2><p>{state.phase === "end" ? "We hope you enjoy WOW@UTN 2026." : "Stay on this page. The next question will appear automatically."}</p></div> : <>
              <h2>{question.prompt}</h2>
              <QuestionMedia type={question.media_type} url={question.media_url} alt={question.media_alt} />
              {question.type === "rating" && <div className="rating-item-heading"><h3>{question.options[state.ratingItemIndex ?? 0]}</h3><p>Choose a whole number from {question.rating_min} to {question.rating_max}.</p></div>}
              {answered && !editingAnswer ? <div className="answer-receipt"><span className="saved-hint">✓ Your answer was received</span><strong>{isMulti ? selectedOptions(state.myAnswer ?? "").join(", ") : state.myAnswer}</strong>{state.accepting && <Button type="button" variant="outline" size="sm" onClick={() => setEditingAnswer(true)}>Edit answer</Button>}</div> : state.accepting ? <form onSubmit={e => { e.preventDefault(); if (hasAnswer) send({ action: "answer", value: isMulti ? selected : value, itemIndex: question.type === "rating" ? state.ratingItemIndex : undefined, itemLabel: question.type === "rating" ? question.options[state.ratingItemIndex] : undefined }); }} className="answer-form">
                {question.type === "rating" ? (question.rating_max - question.rating_min <= 10 ? <div className="rating-scale" role="group" aria-label={`Rate ${question.options[state.ratingItemIndex ?? 0]}`}>{Array.from({ length: question.rating_max - question.rating_min + 1 }, (_, i) => i + question.rating_min).map(n => <button type="button" key={n} aria-pressed={value === String(n)} className={`rating-choice ${value === String(n) ? "selected" : ""}`} onClick={() => setValue(String(n))}>{n}</button>)}</div> : <Input aria-label={`Rating from ${question.rating_min} to ${question.rating_max}`} type="number" min={question.rating_min} max={question.rating_max} step={1} value={value} onChange={e => setValue(e.target.value)} />)
                : question.type === "poll" || isMulti ? <><div className="answer-options">{question.options.map(option => <button type="button" key={option} aria-pressed={isMulti ? selected.includes(option) : value === option} className={`option-button ${(isMulti ? selected.includes(option) : value === option) ? "selected" : ""}`} onClick={() => isMulti ? setSelected(current => current.includes(option) ? current.filter(v => v !== option) : [...current, option]) : setValue(option)}><span className={isMulti ? "option-checkbox" : "option-radio"} />{option}</button>)}</div>{isMulti && <p className="answer-hint">Choose as many as you like.</p>}</> : question.type === "text" ? <Textarea aria-label="Your answer" placeholder="Share a short answer…" maxLength={180} value={value} onChange={e => setValue(e.target.value)} /> : <Input aria-label="Your answer" type={question.type === "number" ? "number" : "text"} min={question.type === "number" ? 0 : undefined} max={question.type === "number" ? 999 : undefined} maxLength={question.type === "word" ? 40 : undefined} placeholder={question.type === "number" ? "Enter a number" : "A word or short phrase"} value={value} onChange={e => setValue(e.target.value)} />}
                <div className="answer-actions"><Button disabled={busy || !hasAnswer} className="submit-button">{answered ? "Save change" : "Send answer"}</Button>{editingAnswer && <Button type="button" variant="ghost" disabled={busy} onClick={() => { setValue(isMulti ? "" : state.myAnswer ?? ""); setSelected(isMulti ? selectedOptions(state.myAnswer ?? "") : []); setEditingAnswer(false); }}>Cancel</Button>}</div>
              </form> : <p className="closed-note">Voting is paused. The host will open the next question soon.</p>}
            </>}
          </div><ReactionRail reactions={[]} onReact={react} /></div>
        </>}
        {error && <p className="error-message" role="alert">{error}</p>}
      </section>
      <footer className="footer-note">You can edit a submitted answer while voting is open.</footer>
    </div>
  </main>;
}
