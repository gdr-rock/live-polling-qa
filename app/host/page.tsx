"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Download, ExternalLink, Eye, EyeOff, LockKeyhole, Pause, Pencil, Play, Plus, Trash2, UsersRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { RatingSummary, Results, answerLabel } from "@/components/results";
import { QuestionMedia } from "@/components/question-media";
import { uploadTypes } from "@/lib/media";
import { currentRoom, withRoom, post, requestJson, type Question, type RoomState } from "@/lib/types";

const blank: Question = { id: "", prompt: "", type: "poll", options: ["", ""], sort_order: 0, rating_min: 1, rating_max: 5, media_type: "", media_url: "", media_alt: "" };
// The host controls the room lifecycle, question editor and results visibility.
export default function HostPage() {
  const [room, setRoom] = useState("main");
  const [newRoom, setNewRoom] = useState("");
  const [creatingRoom, setCreatingRoom] = useState(false);
  const [newItem, setNewItem] = useState("");
  const [newEditingItem, setNewEditingItem] = useState("");
  const [renamingIndex, setRenamingIndex] = useState<number | null>(null);
  const [renameValue, setRenameValue] = useState("");
  useEffect(() => { setRoom(currentRoom()); }, []);
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [code, setCode] = useState("");
  const [state, setState] = useState<RoomState | null>(null);
  const [editing, setEditing] = useState<Question | null>(null);
  const [previewing, setPreviewing] = useState<Question | null>(null);
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaPreview, setMediaPreview] = useState("");
  useEffect(() => {
    if (!mediaFile) { setMediaPreview(""); return; }
    const url = URL.createObjectURL(mediaFile); setMediaPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [mediaFile]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
    // Refresh host state while the admin view is open.
  const load = useCallback(async () => { try { const next = await requestJson<RoomState>(withRoom("/api/host", room)); if (next.roomId === currentRoom()) { setState(next); setAuthenticated(true); setError(""); } } catch (e) { if ((e as Error).message === "Host access required") setAuthenticated(false); else setError((e as Error).message); } }, [room]);
  useEffect(() => { load(); const timer = setInterval(() => { if (authenticated && !document.hidden) load(); }, 3000); return () => clearInterval(timer); }, [load, authenticated]);
  useEffect(() => {
    if (!authenticated) return;
    const context = (document as Document & { modelContext?: { registerTool: (tool: unknown, options: { signal: AbortSignal }) => void | Promise<void> } }).modelContext;
    if (!context?.registerTool) return;
    const lifecycle = new AbortController();
    const register = (tool: unknown) => void Promise.resolve(context.registerTool(tool, { signal: lifecycle.signal })).catch(() => {});
    register({ name: "save_welcome_question", title: "Save welcome question", description: "Create or update one question in the host's editable question set.", inputSchema: { type: "object", properties: { id: { type: "string" }, prompt: { type: "string" }, type: { type: "string", enum: ["poll", "multi", "word", "number", "text", "rating"] }, options: { type: "array", items: { type: "string" } }, ratingMin: { type: "integer" }, ratingMax: { type: "integer" }, mediaType: { type: "string", enum: ["", "image", "video"] }, mediaUrl: { type: "string" }, mediaAlt: { type: "string" } }, required: ["prompt", "type"], additionalProperties: false }, annotations: { readOnlyHint: false, untrustedContentHint: false }, async execute(input: unknown) { const data = input as Record<string, unknown>; if (typeof data.prompt !== "string" || !data.prompt.trim()) throw new Error("A prompt is required"); const next = await post({ action: "save", ...data }, withRoom("/api/host", room)); setState(next); return { saved: true, questionCount: next.questions?.length }; } });
    register({ name: "open_welcome_question", title: "Open welcome question", description: "Make an existing question live and start accepting answers.", inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"], additionalProperties: false }, annotations: { readOnlyHint: false, untrustedContentHint: false }, async execute(input: unknown) { const id = (input as { id?: unknown })?.id; if (typeof id !== "string" || !id) throw new Error("A question ID is required"); const next = await post({ action: "activate", id }, withRoom("/api/host", room)); setState(next); return { opened: next.active?.id, accepting: next.accepting }; } });
    return () => lifecycle.abort();
  }, [authenticated, room]);
    // Central handler for authenticated workspace and question actions.
  async function act(payload: Record<string, unknown>) {
    setBusy(true); setError("");
    try { const next = await post(payload, withRoom("/api/host", room)); setState(next); if (next.roomId !== room) switchRoom(next.roomId); return true; }
    catch (e) { setError((e as Error).message); return false; }
    finally { setBusy(false); }
  }
  function switchRoom(id: string) { setRoom(id); setState(null); window.history.replaceState(null, "", withRoom("/host", id)); }
  async function createRoom(e: React.FormEvent) { e.preventDefault(); if (await act({ action: "createRoom", title: newRoom })) { setNewRoom(""); setCreatingRoom(false); } }
  async function login(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError("");
    try { await requestJson("/api/host/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) }); setCode(""); setAuthenticated(true); await load(); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  async function logout() { await fetch("/api/host/login", { method: "DELETE" }); setAuthenticated(false); setState(null); }
    // Validate editor input and send media/question metadata to the server.
  async function saveQuestion(e: React.FormEvent) {
    e.preventDefault(); if (!editing) return;
    setBusy(true); setError("");
    try {
      let mediaType = editing.media_type;
      let mediaUrl = editing.media_url;
      if (mediaFile) {
        const form = new FormData(); form.append("file", mediaFile);
        const uploaded = await requestJson<{ mediaType: "image" | "video"; mediaUrl: string }>("/api/host/media", { method: "POST", body: form });
        mediaType = uploaded.mediaType; mediaUrl = uploaded.mediaUrl;
      }
      const next = await post({ action: "save", id: editing.id, prompt: editing.prompt, type: editing.type, options: editing.options, ratingMin: editing.rating_min, ratingMax: editing.rating_max, mediaType, mediaUrl, mediaAlt: editing.media_alt }, withRoom("/api/host", room));
      setState(next); setEditing(null); setMediaFile(null);
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }
  async function changeSavedRatingItem(payload: Record<string, unknown>) {
    setBusy(true); setError("");
    try {
      const next = await post(payload, withRoom("/api/host", room));
      setState(next);
      setEditing(current => {
        if (!current) return current;
        const updated = next.questions?.find(q => q.id === current.id);
        return updated ? { ...current, options: [...updated.options] } : current;
      });
      return true;
    } catch (e) { setError((e as Error).message); return false; }
    finally { setBusy(false); }
  }
  async function addEditorItem() {
    if (!editing || editing.type !== "rating") return;
    const label = newEditingItem.trim();
    if (!label || label.length > 80 || editing.options.includes(label) || editing.options.length >= 30) { setError("Add a distinct item (up to 30)."); return; }
    if (ratingLocked) {
      if (!(await changeSavedRatingItem({ action: "addRatingItem", id: editing.id, label }))) return;
    } else setEditing({ ...editing, options: [...editing.options.filter(Boolean), label] });
    setNewEditingItem(""); setError("");
  }
  async function removeEditorItem(index: number) {
    if (!editing || editing.type !== "rating") return;
    if (editing.options.length <= 1) { setError("Keep at least one item in this rating question."); return; }
    if (ratingLocked) {
      if (!window.confirm(`Remove “${editing.options[index]}”? Ratings for this item will be deleted.`)) return;
      await changeSavedRatingItem({ action: "removeRatingItem", id: editing.id, index });
    } else { setEditing({ ...editing, options: editing.options.filter((_, position) => position !== index) }); setError(""); }
  }
  async function renameEditorItem(index: number) {
    if (!editing || editing.type !== "rating") return;
    const label = renameValue.trim();
    if (!label || label.length > 80 || editing.options.some((item, position) => position !== index && item === label)) { setError("Use a distinct name of up to 80 characters."); return; }
    if (ratingLocked) {
      if (!(await changeSavedRatingItem({ action: "renameRatingItem", id: editing.id, index, label }))) return;
    } else setEditing({ ...editing, options: editing.options.map((item, position) => position === index ? label : item) });
    setRenamingIndex(null); setRenameValue(""); setError("");
  }
  async function moveEditorItem(index: number, direction: "up" | "down") {
    if (!editing || editing.type !== "rating") return;
    const target = index + (direction === "up" ? -1 : 1);
    if (target < 0 || target >= editing.options.length) return;
    if (ratingLocked) {
      await changeSavedRatingItem({ action: "moveRatingItem", id: editing.id, index, direction });
    } else {
      const options = [...editing.options]; [options[index], options[target]] = [options[target], options[index]];
      setEditing({ ...editing, options }); setError("");
    }
  }
  const active = state?.active;
  const ratingLocked = !!editing?.id && state?.questions?.find(q => q.id === editing.id)?.type === "rating";
  const questions = state?.questions ?? [];
  const selectedIndex = questions.findIndex(q => q.id === state?.selectedQuestionId);
  const previous = selectedIndex > 0 ? questions[selectedIndex - 1] : null;
  const next = questions[selectedIndex + 1] ?? null;
  return <main className="site-shell host-shell">
    <header className="topbar"><a className="brand" href="/"><img src="/utn-logo.svg" alt="UTN" /><span>WOW@UTN 2026</span></a><span className="host-tag"><LockKeyhole size={14} /> Host workspace</span></header>
    {authenticated === null ? <div className="host-login"><p>Opening host workspace…</p></div> : !authenticated ? <div className="host-login"><div className="eyebrow">HOST ACCESS</div><h1>Run the room.</h1><p>Enter the shared host code to edit questions and control the live round.</p><form onSubmit={login}><Input type="password" autoComplete="off" autoFocus aria-label="Shared host code" value={code} onChange={e => setCode(e.target.value)} placeholder="Shared host code" /><Button disabled={busy || !code}>Unlock workspace</Button></form>{error && <p className="error-message" role="alert">{error}</p>}<a className="quiet-link" href="/">Back to participant view</a></div> :
    <div className="host-wrap">
      <div className="host-heading"><div><div className="eyebrow">HOST WORKSPACE</div><h1>{state?.roomTitle ?? "WOW@UTN 2026"}</h1><p>Edit the questions, open one at a time, and watch answers arrive.</p></div><div className="host-actions"><a className="outline-link" href={withRoom("/display", room)} target="_blank" rel="noreferrer">Open projector view <ExternalLink size={16}/></a><Button variant="ghost" onClick={logout}>Lock</Button></div></div>
      <section className="workspace-bar" aria-label="Workspace controls"><div className="workspace-picker"><label htmlFor="room-select">Workspace</label><NativeSelect id="room-select" value={room} onChange={e => switchRoom(e.target.value)}>{state?.rooms?.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</NativeSelect><Button variant="outline" onClick={() => setCreatingRoom(true)}><Plus size={16}/> New workspace</Button><Button variant={state?.closed ? "default" : "outline"} disabled={busy || !state} onClick={() => act({action: state?.closed ? "reopenRoom" : "closeRoom"})}>{state?.closed ? "Reopen workspace" : "Close workspace"}</Button></div><div className="workspace-links"><a className="outline-link" href={withRoom("/", room)} target="_blank" rel="noreferrer">Participant link <ExternalLink size={15}/></a><a className="outline-link" href={`${withRoom("/api/host/export", room)}`} download><Download size={15}/> Export this workspace</a><a className="quiet-link" href={`${withRoom("/api/host/export", room)}&scope=all`} download>Export all workspaces</a></div></section>
      {state?.closed && <p className="workspace-closed-note">Workspace closed. Participant and projector pages have stopped updating. Reload those pages if you reopen it.</p>}
      <section className="screen-controls" aria-label="Projector screens"><div><span className="micro-label">PROJECTOR SCREEN</span><p>Choose a screen between questions, or use Previous and Next to open a question.</p></div><div className="screen-buttons"><Button size="sm" variant={state?.phase === "start" ? "default" : "outline"} disabled={busy || state?.closed} onClick={() => act({action:"phase",phase:"start"})}>Start</Button><Button size="sm" variant={state?.phase === "transition" ? "default" : "outline"} disabled={busy || state?.closed} onClick={() => act({action:"phase",phase:"transition"})}>Transition</Button><Button size="sm" variant={state?.phase === "end" ? "default" : "outline"} disabled={busy || state?.closed} onClick={() => act({action:"phase",phase:"end"})}>End</Button><span className="screen-divider" /><Button size="sm" variant="outline" disabled={busy || state?.closed || !previous} onClick={() => previous && act({action:"activate",id:previous.id})}><ChevronLeft size={16}/> Previous</Button><Button size="sm" variant="outline" disabled={busy || state?.closed || !next} onClick={() => next && act({action:"activate",id:next.id})}>Next <ChevronRight size={16}/></Button></div></section>
      <div className="host-stats"><span><UsersRound size={18}/> <strong>{state?.participantCount ?? 0}</strong> joined</span><span><strong>{state?.answerCount ?? 0}</strong> answers to selected question</span></div>
      <div className="host-grid">
        <section className="question-list-panel"><div className="panel-title"><div><span className="micro-label">QUESTION SET</span><h2>Questions <small>{state?.questions?.length ?? 0}</small></h2></div><Button size="sm" onClick={() => { setError(""); setNewEditingItem(""); setRenamingIndex(null); setMediaFile(null); setEditing({ ...blank, options: ["", ""] }); }}><Plus size={16}/> Add</Button></div>
          <div className="question-list">{state?.questions?.map((question, index) => <div className={`question-item ${state.phase === "question" && active?.id === question.id ? "current" : ""}`} key={question.id}>
            <span className="item-index">{String(index + 1).padStart(2, "0")}</span><div className="item-copy"><strong>{question.prompt}</strong><span>{question.type === "poll" ? "One option" : question.type === "multi" ? "Multiple options" : question.type === "rating" ? `Rating · ${question.options.length} items · ${question.rating_min}–${question.rating_max}` : question.type === "word" ? "Word cloud" : question.type === "number" ? "Number" : "Short answer"}{question.media_type && " · Media"}</span></div>
            <div className="item-actions"><button title="Move up" aria-label={`Move question ${index + 1} up`} disabled={index === 0 || busy} onClick={() => act({ action: "move", id: question.id, direction: "up" })}><ArrowUp size={15}/></button><button title="Move down" aria-label={`Move question ${index + 1} down`} disabled={index === (state.questions?.length ?? 0) - 1 || busy} onClick={() => act({ action: "move", id: question.id, direction: "down" })}><ArrowDown size={15}/></button><button title="Edit question" aria-label={`Edit question ${index + 1}`} onClick={() => { setError(""); setNewEditingItem(""); setRenamingIndex(null); setMediaFile(null); setEditing({ ...question, options: [...question.options] }); }}><Pencil size={15}/></button></div>
            <div className="item-launch"><Button size="sm" variant="ghost" onClick={() => setPreviewing(question)}>Preview</Button><Button size="sm" variant={state.phase === "question" && active?.id === question.id ? "secondary" : "outline"} onClick={() => act({ action: "activate", id: question.id })} disabled={busy || state?.closed}>{state.phase === "question" && active?.id === question.id ? "Live" : "Open"}</Button></div>
          </div>)}</div>
        </section>
        <section className="host-live-panel"><div className="panel-title"><div><span className="micro-label">{state?.phase === "question" && !state?.closed ? "LIVE NOW" : "LAST QUESTION"}</span><h2>{active ? active.prompt : "No question open"}</h2></div><span className={`status-pill ${state?.accepting ? "is-open" : ""}`}>{state?.closed ? "Closed" : state?.accepting ? "Accepting" : "Paused"}</span></div>
          {active ? <>
          {active.type === "rating" && <div className="rating-host-flow">
            <div className="rating-host-current"><span className="micro-label">ITEM {(state?.ratingItemIndex ?? 0) + 1} / {active.options.length}</span><strong>{active.options[state?.ratingItemIndex ?? 0]}</strong></div>
            <div className="rating-host-buttons"><Button size="sm" variant="outline" disabled={busy || state?.closed || !state?.ratingItemIndex} onClick={() => act({action:"ratingItem",index:(state?.ratingItemIndex ?? 0)-1})}><ChevronLeft size={15}/> Previous item</Button><Button size="sm" variant="outline" disabled={busy || state?.closed || (state?.ratingItemIndex ?? 0) >= active.options.length-1} onClick={() => act({action:"ratingItem",index:(state?.ratingItemIndex ?? 0)+1})}>Next item <ChevronRight size={15}/></Button><Button size="sm" disabled={busy || state?.closed} onClick={() => act({action:"ratingSummary"})}>Show all ratings</Button></div>
            <div className="rating-add-form"><Input aria-label="New rating item" maxLength={80} placeholder="Add another item to rate…" value={newItem} onChange={e => setNewItem(e.target.value)} onKeyDown={async e => { if (e.key === "Enter") { e.preventDefault(); if (await act({action:"addRatingItem",id:active.id,label:newItem})) setNewItem(""); } }}/><Button type="button" variant="outline" disabled={busy || !newItem.trim()} onClick={async () => { if (await act({action:"addRatingItem",id:active.id,label:newItem})) setNewItem(""); }}>Add item</Button><Button type="button" variant="ghost" onClick={() => { setNewEditingItem(""); setRenamingIndex(null); setMediaFile(null); setEditing({ ...active, options: [...active.options] }); setError(""); }}>Manage list</Button></div>
            <div className="rating-sort-control"><label htmlFor="rating-sort">Summary order</label><NativeSelect id="rating-sort" value={state?.ratingSort ?? "original"} onChange={e => act({action:"ratingSort",sort:e.target.value})}><option value="original">Original order</option><option value="average">Highest average first</option><option value="median">Highest median first</option><option value="mode">Highest mode first</option></NativeSelect></div>
            <div className="rating-sort-control"><label htmlFor="rating-round">Display average</label><NativeSelect id="rating-round" value={state?.ratingRound ?? "half"} onChange={e => act({action:"ratingRound",round:e.target.value})}><option value="half">Nearest 0.5</option><option value="integer">Nearest whole number</option></NativeSelect></div>
          </div>}
          <div className="host-controls"><Button onClick={() => act({ action: "accepting", value: !state?.accepting })} disabled={busy || state?.closed || state?.phase !== "question"} variant={state?.accepting ? "outline" : "default"}>{state?.accepting ? <><Pause size={16}/> Pause answers</> : <><Play size={16}/> Accept answers</>}</Button><Button variant="outline" disabled={busy || state?.closed || state?.phase === "rating-summary"} onClick={() => act({ action: "showResults", value: !state?.showResults })}>{state?.showResults ? <><EyeOff size={16}/> Hide results</> : <><Eye size={16}/> Show results</>}</Button>{(state?.phase === "question" || state?.phase === "rating-summary") && <Button variant="outline" disabled={busy || state?.closed} onClick={() => act({ action: "closeQuestion" })}>Close question → Transition</Button>}</div>
          <div className="host-results">{active.type === "rating" && state?.phase === "rating-summary" ? <RatingSummary stats={state.ratingSummary ?? []} sort={state.ratingSort} round={state.ratingRound} range={[active.rating_min, active.rating_max]}/> : <Results question={active} answers={state?.answers ?? []} ratingRound={state?.ratingRound} onHide={(id, hidden) => act({ action: "hideAnswer", id, hidden })}/>}</div>
          {state?.phase !== "rating-summary" && <div className="responses-list"><div className="section-heading"><h3>{active.type === "rating" ? "Ratings for this item" : "Incoming answers"}</h3><span>{state?.allAnswers?.length ?? 0}</span></div>{state?.allAnswers?.slice(0, 20).map(a => <div key={a.id} className={`response-line ${a.hidden ? "muted-response" : ""}`}><span>{a.name && <small className="response-name">{a.name}</small>}{answerLabel(active, a.value)}</span>{active.type !== "rating" && <button onClick={() => act({ action: "hideAnswer", id: a.id, hidden: !a.hidden })}>{a.hidden ? "Show" : "Hide"}</button>}</div>)}{!state?.allAnswers?.length && <p className="small-muted">Waiting for the first response.</p>}</div>}
          <Button variant="ghost" size="sm" className="reset-button" onClick={() => { if (window.confirm("Clear all answers to this question? This cannot be undone.")) act({ action: "clearAnswers", id: active.id }); }}>Clear this question’s answers</Button></> : <div className="host-empty"><span>✳</span><p>Choose “Open” beside a question to start. Students will see it automatically.</p></div>}
        </section>
      </div>
      {error && <p className="error-message" role="alert">{error}</p>}
      <div className="host-footer"><p className="host-footnote">Written replies appear immediately. Use Hide on any answer you don’t want shown. The projector view can stay open in another tab.</p><Button variant="ghost" size="sm" onClick={() => { if (window.confirm("Reset this workspace? This clears its answers, names, participant count and reactions. Questions remain.")) act({ action: "resetRoom" }); }}>Reset workspace data</Button></div>
    </div>}
    <Dialog open={creatingRoom} onOpenChange={setCreatingRoom}><DialogContent className="editor-dialog"><DialogHeader><DialogTitle>New workspace</DialogTitle></DialogHeader><form onSubmit={createRoom} className="editor-form"><label>Workspace name<Input required maxLength={80} placeholder="e.g. Welcome group B" value={newRoom} onChange={e => setNewRoom(e.target.value)}/></label><p className="form-hint">This workspace starts with an empty question set and its own participant link.</p><Button disabled={busy || !newRoom.trim()}>Create workspace</Button></form></DialogContent></Dialog>
    <Dialog open={!!editing} onOpenChange={open => { if (!open) { setEditing(null); setMediaFile(null); setNewEditingItem(""); setRenamingIndex(null); setError(""); } }}>
      <DialogContent className="editor-dialog"><DialogHeader><DialogTitle>{editing?.id ? "Edit question" : "Add question"}</DialogTitle></DialogHeader>
        {editing && <form onSubmit={saveQuestion} className="editor-form">
          <label>Question<Textarea required maxLength={180} value={editing.prompt} onChange={e => setEditing({ ...editing, prompt: e.target.value })} placeholder="Ask your question…" /></label>
          <div className="editor-media"><label htmlFor="media-type">Media with question (optional)</label><NativeSelect id="media-type" value={editing.media_type} onChange={e => { setMediaFile(null); setEditing({ ...editing, media_type: e.target.value as Question["media_type"], media_url: "", media_alt: "" }); }}><option value="">No media</option><option value="image">Photo or GIF</option><option value="video">Video</option></NativeSelect>
            {editing.media_type && <><label htmlFor="media-file">Upload a file <span className="form-hint">JPG, PNG, WebP, GIF (8 MB max) or MP4/WebM (25 MB max)</span></label><Input id="media-file" type="file" accept={editing.media_type === "image" ? "image/jpeg,image/png,image/webp,image/gif" : "video/mp4,video/webm"} onChange={e => { const file = e.target.files?.[0]; if (!file) return; const allowed = uploadTypes[file.type]; if (!allowed || allowed.type !== editing.media_type || file.size > allowed.max) { setError("Choose a supported file within the size limit."); e.target.value = ""; return; } setError(""); setMediaFile(file); }} /><label>Or use an HTTPS media URL<Input type="url" maxLength={2048} placeholder={editing.media_type === "image" ? "https://example.com/photo.gif" : "https://example.com/video.mp4"} value={mediaFile ? "" : editing.media_url} onChange={e => { setMediaFile(null); setEditing({ ...editing, media_url: e.target.value }); }} /></label><label>Caption / description<Input maxLength={160} placeholder="Describe the media briefly" value={editing.media_alt} onChange={e => setEditing({ ...editing, media_alt: e.target.value })}/></label><QuestionMedia type={editing.media_type} url={mediaPreview || editing.media_url} alt={editing.media_alt} className="editor-media-preview" /></>}
          </div>
          <label>Answer format<NativeSelect value={editing.type} onChange={e => setEditing({ ...editing, type: e.target.value as Question["type"], options: e.target.value === "rating" ? editing.options.filter(Boolean) : editing.options })} className="w-full"><option value="poll">One option</option><option value="multi">Multiple options</option><option value="word">Word cloud</option><option value="number">Number</option><option value="text">Short answer</option><option value="rating">Rating series</option></NativeSelect></label>
          {(editing.type === "poll" || editing.type === "multi") && <label>Options <span className="form-hint">One per line</span><Textarea required rows={5} value={editing.options.join("\n")} onChange={e => setEditing({ ...editing, options: e.target.value.split("\n") })} placeholder={"Option one\nOption two"}/></label>}
          {editing.type === "rating" && <div className="rating-editor-list"><div className="section-heading"><h3>Items to rate</h3><span>{editing.options.length} / 30</span></div>
            {editing.options.map((item, index) => <div className="rating-editor-item" key={index}>
              <span className="rating-editor-number">{index + 1}</span>
              {renamingIndex === index ? <div className="rating-rename"><Input aria-label={`Name for item ${index + 1}`} maxLength={80} value={renameValue} onChange={e => setRenameValue(e.target.value)} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); void renameEditorItem(index); } if (e.key === "Escape") setRenamingIndex(null); }}/><Button type="button" size="sm" disabled={busy || !renameValue.trim()} onClick={() => renameEditorItem(index)}>Save name</Button><Button type="button" size="sm" variant="ghost" onClick={() => setRenamingIndex(null)}>Cancel</Button></div> : <><strong>{item}</strong><div className="rating-editor-actions"><Button type="button" size="sm" variant="ghost" disabled={busy || renamingIndex !== null || index === 0} onClick={() => moveEditorItem(index, "up")} aria-label={`Move ${item} up`} title="Move up"><ArrowUp size={15}/></Button><Button type="button" size="sm" variant="ghost" disabled={busy || renamingIndex !== null || index === editing.options.length - 1} onClick={() => moveEditorItem(index, "down")} aria-label={`Move ${item} down`} title="Move down"><ArrowDown size={15}/></Button><Button type="button" size="sm" variant="ghost" disabled={busy || renamingIndex !== null} onClick={() => { setRenamingIndex(index); setRenameValue(item); setError(""); }} aria-label={`Rename ${item}`}><Pencil size={15}/> Rename</Button><Button type="button" size="sm" variant="ghost" disabled={busy || renamingIndex !== null || editing.options.length <= 1} onClick={() => removeEditorItem(index)} aria-label={`Remove ${item}`}><Trash2 size={15}/> Remove</Button></div></>}
            </div>)}
            <div className="rating-add-form"><Input aria-label="New item to rate" maxLength={80} placeholder="New item to rate" value={newEditingItem} onChange={e => setNewEditingItem(e.target.value)} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); void addEditorItem(); } }}/><Button type="button" variant="outline" disabled={busy || !newEditingItem.trim() || editing.options.length >= 30} onClick={addEditorItem}><Plus size={16}/> Add item</Button></div><p className="form-hint">Use the arrows to change the order. Ratings stay with their item when moved or renamed. Removing an item deletes its ratings.</p></div>}
          {editing.type === "rating" && <div className="rating-range-fields"><label>Minimum<Input type="number" min={0} max={99} disabled={ratingLocked} value={editing.rating_min} onChange={e => setEditing({ ...editing, rating_min: Number(e.target.value) })}/></label><label>Maximum<Input type="number" min={1} max={100} disabled={ratingLocked} value={editing.rating_max} onChange={e => setEditing({ ...editing, rating_max: Number(e.target.value) })}/></label><p className="form-hint">Whole-number ratings. Each item is shown one at a time.</p></div>}
          {error && <p className="error-message" role="alert">{error}</p>}
          <div className="editor-actions">{editing.id && <Button type="button" variant="destructive" onClick={() => { if (window.confirm("Delete this question and its answers?")) { act({ action: "delete", id: editing.id }); setEditing(null); } }}><Trash2 size={15}/> Delete</Button>}<Button type="submit" disabled={busy || (editing.type === "rating" && !editing.options.length)}>Save question</Button></div>
        </form>}
      </DialogContent>
    </Dialog>
    <Dialog open={!!previewing} onOpenChange={open => { if (!open) setPreviewing(null); }}><DialogContent className="editor-dialog question-preview-dialog"><DialogHeader><DialogTitle>Question preview</DialogTitle></DialogHeader>{previewing && <div className="question-preview"><span className="micro-label">PREVIEW ONLY · NOT LIVE</span><h2>{previewing.prompt}</h2><QuestionMedia type={previewing.media_type} url={previewing.media_url} alt={previewing.media_alt}/>{previewing.type === "rating" ? <><h3>{previewing.options[0]}</h3><p>Rate from {previewing.rating_min} to {previewing.rating_max}. {previewing.options.length} {previewing.options.length === 1 ? "item" : "items"} in this series.</p></> : (previewing.type === "poll" || previewing.type === "multi") ? <div className="preview-options">{previewing.options.map(option => <span key={option}>{option}</span>)}</div> : <p>{previewing.type === "word" ? "Participants enter a word or short phrase." : previewing.type === "number" ? "Participants enter a number." : "Participants enter a short answer."}</p>}<Button type="button" variant="outline" onClick={() => setPreviewing(null)}>Close preview</Button></div>}</DialogContent></Dialog>
  </main>;
}
