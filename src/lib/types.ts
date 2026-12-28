export type Category = 'movies' | 'games' | 'stories' | 'research';

export interface ContentItem {
  id: string;
  title: string;
  category: Category;
  description: string;
  url: string;
  meta: string;
  cover?: string;
  source: 'demo' | 'user';
  fileName?: string;
  storage?: 'external' | 'local';
  createdAt?: string;
  ownerId?: string;
  visibility?: 'public' | 'private';
}

export interface ContentMetadata {
  title: string;
  category: Category;
  description: string;
}
