/**
 * The lore pages of the Chronicles of Monad notebook, in reading order.
 * Each entry is one chapter: a title, an optional byline, and its paragraphs.
 */
export interface Chronicle {
  title: string;
  author?: string;
  paragraphs: string[];
}

export const CHRONICLES: Chronicle[] = [
  {
    title: 'The Founding of Monad',
    paragraphs: [
      'Founded by refugees fleeing the collapsing Shenzantine Empire, the nation of Monad began on a large island in the gulf between Snezhnaya and continental Teyvat.',
      'More pages of the chronicle will be written here.',
    ],
  },
];
