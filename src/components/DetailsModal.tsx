'use client';

import { BookOpen, Download, ExternalLink, Film, Gamepad2 } from 'lucide-react';
import Modal from './Modal';
import { CATEGORY_SINGULAR, getCover, isUploadedFile } from '@/lib/constants';
import type { ContentItem } from '@/lib/types';

interface DetailsModalProps {
  item: ContentItem | null;
  onClose: () => void;
  onOpen: (item: ContentItem) => void;
}

export default function DetailsModal({ item, onClose, onOpen }: DetailsModalProps) {
  if (!item) return null;
  const Icon = item.category === 'movies' ? Film : item.category === 'games' ? Gamepad2 : BookOpen;
  const uploaded = isUploadedFile(item);
  const ActionIcon = uploaded ? Download : ExternalLink;

  return (
    <Modal open={Boolean(item)} onClose={onClose} titleId="details-title" className="details-modal">
      <div className={`details-cover ${getCover(item)}`}>
        <span className="cover-chip">{CATEGORY_SINGULAR[item.category]}</span>
        <Icon className="cover-icon" strokeWidth={1.2} />
      </div>
      <div className="details-body">
        <span className="section-kicker">{item.meta}</span>
        <h2 id="details-title">{item.title}</h2>
        <p>{item.description}</p>
        <a
          className="btn btn-primary btn-full"
          href={item.url}
          onClick={event => { event.preventDefault(); onOpen(item); }}
          download={item.storage === 'local' ? item.fileName || item.title : undefined}
        >
          <ActionIcon className="icon" /> {uploaded ? 'تحميل الملف' : 'فتح المحتوى'}
        </a>
      </div>
    </Modal>
  );
}
