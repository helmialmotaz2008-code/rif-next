'use client';

import { BookOpen, Clock, Download, ExternalLink, Eye, Film, Gamepad2 } from 'lucide-react';
import { CATEGORY_SINGULAR, getCover, isUploadedFile } from '@/lib/constants';
import type { ContentItem } from '@/lib/types';

interface ContentCardProps {
  item: ContentItem;
  onDetails: (item: ContentItem) => void;
  onOpen: (item: ContentItem) => void;
  views?: number;
}

export default function ContentCard({ item, onDetails, onOpen, views }: ContentCardProps) {
  const Icon = item.category === 'movies' ? Film : item.category === 'games' ? Gamepad2 : BookOpen;
  const uploaded = isUploadedFile(item);
  const ActionIcon = uploaded ? Download : ExternalLink;
  const downloadName = item.storage === 'local' ? item.fileName || item.title : undefined;

  return (
    <article className="content-card">
      <a className={`card-cover ${getCover(item)}`} href={item.url} onClick={event => { event.preventDefault(); onOpen(item); }} aria-label={`افتح ${item.title}`}>
        <span className="cover-chip">{CATEGORY_SINGULAR[item.category]}</span>
        {item.source === 'demo' && <span className="card-source">تجريبي</span>}
        <Icon className="cover-icon" strokeWidth={1.25} />
        <span className="cover-name">{item.title}</span>
      </a>
      <div className="card-body">
        <div className="card-meta"><Clock className="icon" /><span>{item.meta}</span>{views !== undefined && <span className="card-views"><Eye className="icon" /> {views.toLocaleString('ar')}</span>}</div>
        <h3 dir="auto">{item.title}</h3>
        <p>{item.description}</p>
        <div className="card-actions">
          <a className="btn btn-primary" href={item.url} onClick={event => { event.preventDefault(); onOpen(item); }} download={downloadName}>
            <ActionIcon /> {uploaded ? 'تحميل' : 'فتح'}
          </a>
          <button className="details-btn" type="button" onClick={() => onDetails(item)}>التفاصيل</button>
        </div>
      </div>
    </article>
  );
}
