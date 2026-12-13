import { Helmet } from "react-helmet-async";
import { SITE_URL, serializeJson } from "@/lib/seo";

interface SeoProps {
  title: string;
  description?: string;
  path?: string;
  image?: string;
  article?: {
    headline: string;
    publishedAt?: string;
    author?: string;
    language: string;
  };
  breadcrumbs?: Array<{ label: string; path: string }>;
  resource?: { datePublished: string; subject?: string; category?: string; author?: string };
  noIndex?: boolean;
}

export default function Seo({ title, description, path, image, article, breadcrumbs, resource, noIndex }: SeoProps) {
  const canonical = path ? new URL(path, SITE_URL).href : undefined;
  const socialImage = image || `${SITE_URL}/favicon.jpeg`;
  const structuredData = article && canonical ? {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: article.headline,
    description,
    mainEntityOfPage: canonical,
    datePublished: article.publishedAt,
    inLanguage: article.language,
    image,
    author: article.author ? { "@type": "Person", name: article.author } : undefined,
    publisher: { "@type": "Organization", name: "Uyarcha", url: SITE_URL },
  } : undefined;
  const breadcrumbData = breadcrumbs?.length > 1 ? {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: breadcrumbs.map(({ label, path }, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: label,
      item: new URL(path, SITE_URL).href,
    })),
  } : undefined;
  const resourceData = resource && canonical ? {
    "@context": "https://schema.org",
    "@type": "LearningResource",
    name: title,
    description,
    url: canonical,
    datePublished: resource.datePublished,
    about: resource.subject,
    learningResourceType: resource.category,
    isAccessibleForFree: true,
    author: resource.author ? { "@type": "Person", name: resource.author } : undefined,
  } : undefined;

  return (
    <Helmet defer={false}>
      <title>{title}</title>
      {noIndex && <meta name="robots" content="noindex, follow" />}
      {description && <meta name="description" content={description} />}
      {canonical && <link rel="canonical" href={canonical} />}
      {canonical && <meta property="og:url" content={canonical} />}
      {canonical && <meta property="og:site_name" content="Uyarcha" />}
      {canonical && <meta property="og:type" content={article ? "article" : "website"} />}
      {canonical && <meta property="og:title" content={title} />}
      {description && <meta property="og:description" content={description} />}
      {canonical && <meta property="og:image" content={socialImage} />}
      {article?.publishedAt && <meta property="article:published_time" content={article.publishedAt} />}
      {canonical && <meta name="twitter:card" content={image ? "summary_large_image" : "summary"} />}
      {canonical && <meta name="twitter:title" content={title} />}
      {description && <meta name="twitter:description" content={description} />}
      {canonical && <meta name="twitter:image" content={socialImage} />}
      {structuredData && <script type="application/ld+json">{serializeJson(structuredData)}</script>}
      {breadcrumbData && <script type="application/ld+json">{serializeJson(breadcrumbData)}</script>}
      {resourceData && <script type="application/ld+json">{serializeJson(resourceData)}</script>}
    </Helmet>
  );
}
