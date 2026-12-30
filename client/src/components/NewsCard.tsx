import { ExternalLink } from 'lucide-react';
import React from 'react';
import type { NewsItem } from '../../../shared/src/insights/playerNews';

export function timeAgo(ms: number): string {
  const minutes = Math.max(0, Math.round((Date.now() - ms) / 60_000));
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 24 * 60) return `${Math.round(minutes / 60)}h ago`;
  return `${Math.round(minutes / 1440)}d ago`;
}

interface Props {
  item: NewsItem;
  playerName?: string;
  onOpenPlayer?: () => void;
}

export const NewsCard: React.FC<Props> = ({ item, playerName, onOpenPlayer }) => (
  <article className="border-b border-black/[0.08] pb-3 text-sm last:border-0">
    <div className="flex items-center gap-2 text-xs text-[#5B616E]">
      {playerName && (
        <button onClick={onOpenPlayer} className="-my-2 min-h-11 text-sm font-bold text-[#B3401D]">
          {playerName}
        </button>
      )}
      <span>
        {item.kind === 'note' ? 'RotoWire' : 'ESPN'} · {timeAgo(item.publishedAt)}
      </span>
    </div>
    <h4 className="mt-0.5 font-semibold text-[#16181D]">{item.headline}</h4>
    {item.body && item.body !== item.headline && (
      <p className="mt-1 leading-relaxed text-[#3F4552]">{item.body}</p>
    )}
    {item.url && (
      <a
        href={item.url}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-1 inline-flex min-h-11 items-center gap-1.5 font-semibold text-[#2557A7]"
      >
        Read on ESPN <ExternalLink className="h-3.5 w-3.5" />
      </a>
    )}
  </article>
);
