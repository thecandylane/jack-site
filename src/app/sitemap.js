import { allPosts } from '@/lib/posts';

const SITE = 'https://schliewesystems.com';

export default async function sitemap() {
  const posts = await allPosts();
  return [
    { url: SITE, changeFrequency: 'monthly', priority: 1 },
    { url: `${SITE}/blog`, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${SITE}/forge`, changeFrequency: 'monthly', priority: 0.9 },
    { url: `${SITE}/lab`, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${SITE}/music`, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${SITE}/air`, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${SITE}/you`, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${SITE}/headers`, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${SITE}/built-with`, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${SITE}/coolfolio`, changeFrequency: 'yearly', priority: 0.5 },
    { url: `${SITE}/pong`, changeFrequency: 'yearly', priority: 0.5 },
    { url: `${SITE}/farmmind`, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${SITE}/forge/quickjs`, changeFrequency: 'monthly', priority: 0.6 },
    ...posts.map((p) => ({ url: `${SITE}/blog/${p.slug}`, lastModified: p.date })),
  ];
}
