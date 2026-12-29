import type { Category, ContentItem } from './types';

export const MAX_FILE_SIZE = 200 * 1024 * 1024;

export const CATEGORY_LABELS: Record<Category, string> = {
  movies: 'أفلام',
  games: 'ألعاب',
  stories: 'قصص',
  research: 'أبحاث علمية',
};

export const CATEGORY_SINGULAR: Record<Category, string> = {
  movies: 'فيلم',
  games: 'لعبة',
  stories: 'قصة',
  research: 'بحث علمي',
};

const COVERS = ['bunny', 'sintel', 'strategy', 'fantasy', 'alice', 'frankenstein'];

export function getCover(item: ContentItem) {
  if (item.cover && COVERS.includes(item.cover)) return `cover-${item.cover}`;
  return `cover-auto-${item.category}`;
}

export function isUploadedFile(item: ContentItem) {
  return item.storage === 'local' || item.url.startsWith('/api/files/');
}
