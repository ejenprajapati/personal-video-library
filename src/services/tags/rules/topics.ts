/**
 * Versioned topic dictionary for smart-tag suggestions (ARCHITECTURE §10).
 *
 * Each rule maps normalised phrases to one or more display tags. This is
 * curated data, extended by code review — never title-template hardcoding
 * of individual known videos. Matching is whole-phrase against normalised
 * title/description/creator text.
 */

export interface TopicRule {
  phrases: string[];
  tags: string[];
  /** Multiplier on the field weight (title 3, creator 2, description 1). */
  weight?: number;
}

export const TOPIC_RULES: TopicRule[] = [
  // Programming languages & frameworks
  { phrases: ['python'], tags: ['Python', 'Programming'] },
  { phrases: ['javascript'], tags: ['JavaScript', 'Programming'] },
  { phrases: ['typescript'], tags: ['TypeScript', 'Programming'] },
  { phrases: ['java programming', 'java'], tags: ['Java', 'Programming'] },
  { phrases: ['c++', 'cpp'], tags: ['C++', 'Programming'] },
  { phrases: ['c#', 'csharp'], tags: ['C#', 'Programming'] },
  { phrases: ['rust programming', 'rust lang'], tags: ['Rust', 'Programming'] },
  { phrases: ['golang', 'go programming'], tags: ['Go', 'Programming'] },
  { phrases: ['django'], tags: ['Django', 'Programming'] },
  { phrases: ['flask'], tags: ['Flask', 'Programming', 'Web Development'] },
  { phrases: ['react', 'reactjs', 'react js'], tags: ['React', 'Web Development'] },
  { phrases: ['vue', 'vuejs', 'vue js'], tags: ['Vue', 'Web Development'] },
  { phrases: ['angular'], tags: ['Angular', 'Web Development'] },
  { phrases: ['node.js', 'nodejs', 'node js'], tags: ['Node.js', 'Web Development'] },
  { phrases: ['express.js', 'express js'], tags: ['Express', 'Web Development'] },
  { phrases: ['laravel'], tags: ['Laravel', 'Web Development'] },
  { phrases: ['spring boot', 'spring framework'], tags: ['Spring', 'Programming'] },
  { phrases: ['.net', 'dotnet', 'asp.net'], tags: ['.NET', 'Programming'] },
  { phrases: ['rest api', 'restful'], tags: ['REST API'] },
  { phrases: ['graphql'], tags: ['GraphQL', 'Web Development'] },
  { phrases: ['html', 'css'], tags: ['Web Development'] },
  { phrases: ['sql', 'mysql', 'postgresql', 'postgres'], tags: ['SQL', 'Database'] },
  { phrases: ['mongodb', 'mongo'], tags: ['MongoDB', 'Database'] },
  { phrases: ['database', 'databases'], tags: ['Database'] },
  { phrases: ['docker'], tags: ['Docker', 'DevOps'] },
  { phrases: ['kubernetes'], tags: ['Kubernetes', 'DevOps'] },
  { phrases: ['linux'], tags: ['Linux', 'Technology'] },
  { phrases: ['git', 'github'], tags: ['Git', 'Programming'] },
  {
    phrases: ['machine learning', 'deep learning'],
    tags: ['Machine Learning', 'AI'],
  },
  { phrases: ['artificial intelligence'], tags: ['AI', 'Technology'] },
  { phrases: ['data science'], tags: ['Data Science'] },
  { phrases: ['tensorflow'], tags: ['TensorFlow', 'Machine Learning'] },
  { phrases: ['pytorch'], tags: ['PyTorch', 'Machine Learning'] },
  { phrases: ['cybersecurity', 'cyber security'], tags: ['Cybersecurity', 'Technology'] },
  { phrases: ['web development', 'web dev'], tags: ['Web Development', 'Programming'] },
  { phrases: ['programming', 'coding', 'software development'], tags: ['Programming'] },
  { phrases: ['software engineering'], tags: ['Software Engineering', 'Programming'] },
  { phrases: ['ui design', 'ux design', 'figma'], tags: ['Design'] },

  // Technology / hardware
  { phrases: ['build a pc', 'building a pc', 'pc build'], tags: ['Hardware', 'Technology'] },
  { phrases: ['pc'], tags: ['Technology', 'Hardware'] },
  { phrases: ['graphics card', 'gpu'], tags: ['Hardware', 'Technology'] },
  { phrases: ['cpu', 'processor'], tags: ['Hardware', 'Technology'] },
  { phrases: ['smartphone', 'android phone', 'iphone'], tags: ['Technology', 'Mobile'] },
  { phrases: ['electric vehicle', 'ev car'], tags: ['Technology', 'Vehicles'] },

  // Intent formats
  { phrases: ['how to', 'how-to'], tags: ['Tutorial'] },
  { phrases: ['tutorial'], tags: ['Tutorial'] },
  { phrases: ['course', 'full course'], tags: ['Course'] },
  { phrases: ['lecture'], tags: ['Lecture', 'Education'] },
  { phrases: ['documentary'], tags: ['Documentary'] },
  { phrases: ['review'], tags: ['Review'] },
  { phrases: ['unboxing'], tags: ['Unboxing', 'Review'] },
  { phrases: ['walkthrough'], tags: ['Walkthrough', 'Gaming'] },
  { phrases: ['gameplay', 'lets play', "let's play"], tags: ['Gaming'] },
  { phrases: ['interview'], tags: ['Interview'] },
  { phrases: ['podcast'], tags: ['Podcast'] },
  { phrases: ['trailer'], tags: ['Trailer'] },

  // Genres / subjects
  { phrases: ['anime'], tags: ['Anime'] },
  { phrases: ['action'], tags: ['Action'] },
  { phrases: ['comedy', 'funny moments'], tags: ['Comedy'] },
  { phrases: ['romance', 'romantic'], tags: ['Romance'] },
  { phrases: ['thriller'], tags: ['Thriller'] },
  { phrases: ['horror'], tags: ['Horror'] },
  { phrases: ['sci-fi', 'science fiction'], tags: ['Sci-Fi'] },
  { phrases: ['fantasy'], tags: ['Fantasy'] },
  { phrases: ['drama'], tags: ['Drama'] },
  { phrases: ['history', 'historical'], tags: ['History'] },
  { phrases: ['science'], tags: ['Science'] },
  { phrases: ['math', 'mathematics', 'algebra', 'calculus'], tags: ['Mathematics', 'Education'] },
  { phrases: ['physics'], tags: ['Physics', 'Science'] },
  { phrases: ['chemistry'], tags: ['Chemistry', 'Science'] },
  { phrases: ['biology'], tags: ['Biology', 'Science'] },
  { phrases: ['cooking', 'recipe', 'recipes'], tags: ['Cooking'] },
  { phrases: ['travel vlog', 'travel guide'], tags: ['Travel'] },
  { phrases: ['fitness', 'workout'], tags: ['Fitness'] },
  { phrases: ['music theory', 'guitar tutorial', 'piano tutorial'], tags: ['Music'] },
];
