import type { MediaType } from "@/lib/media";

export function QuestionMedia({ type, url, alt = "", className = "" }: { type: MediaType; url: string; alt?: string; className?: string }) {
  if (!type || !url) return null;
  return <div className={`question-media ${className}`}>
    {type === "video" ? <video key={url} src={url} controls playsInline preload="metadata" aria-label={alt || "Question video"} /> : <img src={url} alt={alt || "Question image"} loading="eager" />}
    {alt && <p className="media-caption">{alt}</p>}
  </div>;
}
