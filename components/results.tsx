"use client";
import type { Answer, Question } from "@/lib/types";
import { formatAverageBeforeRounding, formatRating, formatRoundedAverage, sortRatings, summarizeRatings, type RatingRound, type RatingSort, type RatingStat } from "@/lib/rating";

export function selectedOptions(value: string): string[] {
  try { const parsed = JSON.parse(value); return Array.isArray(parsed) ? parsed.filter(v => typeof v === "string") : []; }
  catch { return []; }
}
export function answerLabel(question: Question, value: string) {
  return question.type === "multi" ? selectedOptions(value).join(", ") : value;
}

export function Results({ question, answers, large = false, ratingRound = "half", onHide }: { question: Question; answers: Answer[]; large?: boolean; ratingRound?: RatingRound; onHide?: (id: string, hidden: boolean) => void }) {
  const visible = answers.filter(a => !a.hidden);
  if (!visible.length) return <div className="empty-results">Responses will appear here as people answer.</div>;
  if (question.type === "rating") {
    const stat = summarizeRatings(["Current item"], visible.map(a => ({ item_index: 0, value: Number(a.value) })))[0];
    return <div className="rating-current"><p className="average"><strong>{formatRoundedAverage(stat.average, ratingRound)}</strong><span>average rounded to nearest {ratingRound === "half" ? "0.5" : "whole number"} · {stat.count} {stat.count === 1 ? "response" : "responses"}</span></p><div className="rating-meter"><div style={{ width: `${Math.max(0, Math.min(100, ((stat.average ?? question.rating_min) - question.rating_min) / (question.rating_max - question.rating_min) * 100))}%` }} /></div><div className="rating-ends"><span>{question.rating_min}</span><span>{question.rating_max}</span></div><p className="chart-note">Average before rounding {formatAverageBeforeRounding(stat.average)} · Median {formatRating(stat.median)} · Mode {stat.modes.length ? stat.modes.join(", ") : "—"}</p></div>;
  }
  if (question.type === "poll" || question.type === "multi") {
    const counts = question.options.map(option => ({ option, count: visible.filter(a => question.type === "multi" ? selectedOptions(a.value).includes(option) : a.value === option).length }));
    const max = Math.max(1, ...counts.map(v => v.count));
    return <div><div className={large ? "bar-list bar-list-large" : "bar-list"}>{counts.map(({ option, count }) => <div className="bar-row" key={option}><div className="bar-label"><span>{option}</span><strong>{count}</strong></div><div className="bar-track"><div className="bar-fill" style={{ width: `${count ? Math.max(3, count / max * 100) : 0}%` }} /></div></div>)}</div>{question.type === "multi" && <p className="chart-note">People could choose more than one option.</p>}</div>;
  }
  if (question.type === "number") {
    const nums = visible.map(a => Number(a.value)).filter(n => Number.isFinite(n));
    const counts = new Map<number, number>(); nums.forEach(n => counts.set(n, (counts.get(n) ?? 0) + 1));
    const entries = [...counts.entries()].sort((a, b) => a[0] - b[0]);
    const max = Math.max(...entries.map(e => e[1]));
    const avg = nums.reduce((a, b) => a + b, 0) / nums.length;
    return <div><p className="average"><strong>{Number.isInteger(avg) ? avg : avg.toFixed(1)}</strong><span>average answer</span></p><div className="number-chart">{entries.map(([num, n]) => <div className="number-column" key={num}><span>{n}</span><div style={{ height: `${Math.max(12, n / max * 150)}px` }} /><b>{num}</b></div>)}</div></div>;
  }
  if (question.type === "word") {
    const frequencies = new Map<string, number>();
    visible.forEach(a => { const key = a.value.toLocaleLowerCase().trim(); frequencies.set(key, (frequencies.get(key) ?? 0) + 1); });
    return <div className={large ? "word-cloud word-cloud-large" : "word-cloud"}>{visible.map(a => <span key={a.id} className="word-entry">{a.name && <small className="word-name">{a.name}</small>}<span className="cloud-word" style={{ fontSize: `${Math.min(large ? 2.45 : 2.3, (1 + Math.log2((frequencies.get(a.value.toLocaleLowerCase().trim()) ?? 1) + 1) * .28) * (large ? 1.12 : 1))}rem` }}>{a.value}</span></span>)}</div>;
  }
  return <div className="text-grid">{visible.map(answer => <div className="text-answer" key={answer.id}>{answer.name && <span className="answer-author">{answer.name}</span>}<p>{answer.value}</p>{onHide && <button className="text-link" onClick={() => onHide(answer.id, true)}>Hide</button>}</div>)}</div>;
}

export function RatingSummary({ stats, sort, round, range }: { stats: RatingStat[]; sort: RatingSort; round: RatingRound; range: [number, number] }) {
  const ordered = sortRatings(stats, sort);
  return <div className="rating-summary-list">{ordered.map((item, position) => <div className="rating-summary-row" key={item.index}><div className="rating-summary-main"><span className="rating-rank">{sort === "original" ? String(item.index + 1).padStart(2, "0") : String(position + 1).padStart(2, "0")}</span><div className="rating-summary-label"><strong>{item.label}</strong><span>{item.count} {item.count === 1 ? "rating" : "ratings"} · average before rounding {formatAverageBeforeRounding(item.average)} · median {formatRating(item.median)} · mode {item.modes.length ? item.modes.join(", ") : "—"}</span></div><strong className="rating-summary-average" aria-label={`Average rounded to nearest ${round === "half" ? "0.5" : "whole number"}: ${formatRoundedAverage(item.average, round)}`}>{formatRoundedAverage(item.average, round)}</strong></div><div className="rating-meter"><div style={{ width: `${item.average == null ? 0 : Math.max(0, Math.min(100, (item.average - range[0]) / (range[1] - range[0]) * 100))}%` }} /></div></div>)}</div>;
}

export function ReactionRail({ reactions, onReact, className = "" }: { reactions: Array<{ id: string; emoji: string }>; onReact?: (emoji: string) => void; className?: string }) {
  return <aside className={`reaction-rail ${className}`} aria-label="Emoji reactions"><div className="reaction-buttons">{onReact && ["👏", "🎉", "❤️", "🤯", "🙌", "✨"].map(emoji => <button key={emoji} type="button" aria-label={`React ${emoji}`} onClick={() => onReact(emoji)}>{emoji}</button>)}</div><div className="reaction-stream" aria-live="off">{reactions.slice(0, 8).map(reaction => <span key={reaction.id}>{reaction.emoji}</span>)}</div></aside>;
}
