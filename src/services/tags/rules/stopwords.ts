/** English stopwords removed from free-token suggestion candidates.
 * Phrase rules match against full text before stopword removal, so
 * multi-word phrases containing stopwords ("how to", "build a pc")
 * still match. */

export const STOPWORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'if', 'then', 'else', 'when', 'while',
  'how', 'what', 'why', 'when', 'where', 'who', 'which', 'this', 'that',
  'these', 'those', 'is', 'are', 'was', 'were', 'be', 'been', 'being', 'am',
  'do', 'does', 'did', 'done', 'have', 'has', 'had', 'having', 'can', 'could',
  'will', 'would', 'shall', 'should', 'may', 'might', 'must', 'to', 'of',
  'in', 'on', 'at', 'for', 'with', 'by', 'from', 'up', 'down', 'out', 'over',
  'under', 'again', 'further', 'once', 'here', 'there', 'all', 'any', 'both',
  'each', 'few', 'more', 'most', 'other', 'some', 'such', 'no', 'nor', 'not',
  'only', 'own', 'same', 'so', 'than', 'too', 'very', 'just', 'as', 'it',
  'its', 'i', 'you', 'he', 'she', 'we', 'they', 'me', 'him', 'her', 'us',
  'them', 'my', 'your', 'his', 'our', 'their', 'yourself', 'yourselfs',
  'about', 'into', 'through', 'during', 'before', 'after', 'above', 'below',
  'between', 'because', 'until', 'per', 'via',
]);

/** Over-generic tokens that make meaningless tags on their own. */
export const GENERIC_TAG_STOPLIST = new Set([
  'watch', 'online', 'video', 'videos', 'full', 'hd', '4k', 'official',
  'trailer', 'episode', 'episodes', 'season', 'series', 'movie', 'movies',
  'download', 'free', 'new', 'best', 'top', 'part', 'link', 'stream',
  'streaming', 'home', 'page', 'site', 'website',
]);
