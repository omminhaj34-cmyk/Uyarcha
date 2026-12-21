import { useParams, Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import Layout from "@/components/Layout";
import ArticleCard from "@/components/ArticleCard";
import Sidebar from "@/components/Sidebar";
import Seo from "@/components/Seo";
import { calculateReadTime, incrementViews, getRelatedPosts } from "@/lib/db";
import { getImageUrl } from "@/lib/supabase";
import { articlePath, authorPath, SITE_URL } from "@/lib/seo";
import {
  DEFAULT_ARTICLE_AUTHOR,
  DEFAULT_ARTICLE_AUTHOR_BIO,
  formatDisplayDate,
  isUpdatedAfterPublished,
  resolveArticleAuthor,
  SHOW_VIEW_COUNTS,
} from "@/lib/siteConfig";
import { useStudySettings } from "@/lib/studyApi";
import { getAuthorById, getAuthorBySlug } from "@/queries/authors";
import { useArticle } from "@/hooks/usePosts";
import { relatedPostsKey } from "@/queries/postKeys";
import PageLoader from "@/components/PageLoader";
import ErrorFallback from "@/components/ErrorFallback";
import { Facebook, Linkedin, Link2, Clock, Eye, Calendar, User } from "lucide-react";
import { articleText } from "@/lib/sanitize";
import { safeRichText } from "@/lib/safeRichText";
import { buildSupabaseSrcSet, imageAltFallback } from "@/lib/imageUtils";
import AdSlot from "@/components/AdSlot";

const XIcon = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
  </svg>
);
import { toast } from "sonner";


const ArticlePage = () => {
  const { slug = "" } = useParams();
  const { data: post, isLoading, isError, refetch } = useArticle(slug);

  const richText = safeRichText(post?.content);
  const contentValid = richText.success === true;
  const { data: siteSettings } = useStudySettings();
  const defaultAuthor = siteSettings?.default_author?.trim() || DEFAULT_ARTICLE_AUTHOR;
  const linkedByIdQuery = useQuery({
    queryKey: ["author-by-id", post?.author_id],
    queryFn: () => getAuthorById(post!.author_id!),
    enabled: Boolean(post?.author_id && !post?.author_profile && contentValid),
  });
  const linkedProfile = post?.author_profile ?? linkedByIdQuery.data ?? null;
  const initialAuthor = post
    ? resolveArticleAuthor({ author: post.author, author_profile: linkedProfile }, defaultAuthor, DEFAULT_ARTICLE_AUTHOR_BIO)
    : null;
  const shouldLookupFallbackAuthor = Boolean(post && contentValid && initialAuthor && !initialAuthor.isLinked);

  const { data: authorProfile } = useQuery({
    queryKey: ["author-profile", initialAuthor?.slug ?? "uyarcha-team", defaultAuthor],
    queryFn: () => getAuthorBySlug(initialAuthor!.slug, defaultAuthor),
    enabled: shouldLookupFallbackAuthor,
  });

  const resolvedAuthor = post
    ? resolveArticleAuthor(
        {
          author: post.author,
          author_profile: linkedProfile ?? authorProfile ?? null,
        },
        defaultAuthor,
        DEFAULT_ARTICLE_AUTHOR_BIO,
      )
    : null;
  const displayAuthor = resolvedAuthor?.name || defaultAuthor;
  const resolvedAuthorSlug = resolvedAuthor?.slug || "uyarcha-team";

  const { data: relatedPosts = [] } = useQuery({
    queryKey: relatedPostsKey(post?.category, post?.id),
    queryFn: () => getRelatedPosts(post?.category || "", post?.id || ""),
    enabled: !!post && contentValid,
  });

  // Feature 2: View Counter with Session Guard
  useEffect(() => {
    if (post?.id && contentValid) {
      const viewedKey = `viewed_${post.id}`;
      if (!sessionStorage.getItem(viewedKey)) {
        incrementViews(post.id);
        sessionStorage.setItem(viewedKey, 'true');
      }
    }
  }, [post?.id, contentValid]);

  if (isLoading) return <PageLoader message="Opening the article..." />;
  
  if (!post) {
    return (
        <Layout>
            <Seo title={isError ? "Article unavailable | Uyarcha" : "Article not found | Uyarcha"} noIndex={true} />
            <div className="container max-w-4xl py-14 space-y-6">
              <ErrorFallback
                  message={isError ? "We couldn't load this article. Please try again." : "We couldn't find the article you're looking for."}
                  onRetry={refetch}
              />
              <div className="flex flex-wrap gap-3 justify-center">
                <Link to="/" className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">Back to Home</Link>
                <Link to="/blog/" className="rounded-lg border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground hover:bg-secondary">Browse Blog</Link>
                <Link to="/jobs/" reloadDocument className="rounded-lg border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground hover:bg-secondary">Explore Jobs</Link>
              </div>
            </div>
        </Layout>
    );
  }

  if (richText.success === false) {
    return (
      <Layout>
        <Seo
          title="Article temporarily unavailable | Uyarcha"
          noIndex={true}
        />

        <div className="container max-w-3xl py-12">
          <ErrorFallback
            message="This article is temporarily unavailable. Please try again later."
            onRetry={refetch}
          />

          <div className="mt-6 text-center">
            <Link
              to="/blog/"
              className="text-sm font-semibold text-accent hover:underline"
            >
              Browse other articles
            </Link>
          </div>
        </div>
      </Layout>
    );
  }

  const path = articlePath(post.slug);
  const shareUrl = new URL(path, SITE_URL).href;
  const shareTitle = post.title;

  const copyToClipboard = () => {
    if (typeof navigator !== 'undefined') {
        navigator.clipboard.writeText(shareUrl);
        toast.success("Link copied to clipboard!");
    }
  };

  const bodyText = articleText(richText.html);
  const wordCount = bodyText ? bodyText.split(/\s+/).filter(Boolean).length : 0;
  const excerpt = articleText(post.seo_description || post.excerpt) || bodyText;
  const description = excerpt.length > 160 ? `${excerpt.slice(0, 157).trimEnd()}…` : excerpt;
  const image = getImageUrl(post.image);
  const language = /[\u0d00-\u0d7f]/u.test(post.title) ? "ml" : "en";
  const published = new Date(post.publish_date || post.created_at);
  const publishedAt = Number.isNaN(published.getTime()) ? undefined : published.toISOString();
  const modified = new Date(post.updated_at || post.publish_date || post.created_at);
  const modifiedAt = Number.isNaN(modified.getTime()) ? publishedAt : modified.toISOString();
  const hasUpdatedDate = Boolean(publishedAt && isUpdatedAfterPublished(published, post.updated_at));
  const targetAuthorPath = authorPath(resolvedAuthorSlug);
  const bioProfile = resolvedAuthor ?? {
    slug: resolvedAuthorSlug,
    name: displayAuthor,
    role: "Author",
    bio: DEFAULT_ARTICLE_AUTHOR_BIO,
  };

  return (
    <Layout>
      <Seo
        title={post.seo_title?.trim() || `${post.title} | Uyarcha`}
        description={description}
        path={articlePath(post.canonicalSlug || post.slug)}
        image={image || undefined}
        article={{
          headline: post.title,
          publishedAt,
          modifiedAt,
          author: displayAuthor,
          authorSlug: resolvedAuthorSlug,
          language,
        }}
        breadcrumbs={[
          { label: "Home", path: "/" },
          { label: "Blog", path: "/blog/" },
          { label: post.title, path: articlePath(post.canonicalSlug || post.slug) },
        ]}
      />

      <article className="container py-8 max-w-7xl" lang={language}>
        <nav aria-label="Breadcrumb" className="mb-8 flex flex-wrap items-baseline gap-x-2 text-sm text-muted-foreground">
          <Link to="/" className="hover:text-accent transition-colors">Home</Link>
          <span aria-hidden="true">/</span>
          <Link to="/blog/" className="hover:text-accent transition-colors">Blog</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page" className="min-w-0 font-medium text-foreground [overflow-wrap:anywhere]">{post.title}</span>
        </nav>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-12">
          <div className="min-w-0 lg:col-span-2 space-y-8 [overflow-wrap:anywhere]">
            <header className="space-y-6">
              <span className="inline-block px-3 py-1 text-xs font-semibold rounded-full bg-accent text-accent-foreground">{post.category}</span>
              <h1 className="font-display text-4xl md:text-5xl font-bold tracking-tight text-foreground leading-tight">{post.title}</h1>
              
              <div className="flex flex-wrap items-center gap-6 text-sm text-muted-foreground pb-6 border-b border-border">
                <div className="flex items-center gap-2">
                  <User size={16} aria-hidden="true" />
                  <Link
                    to={targetAuthorPath}
                    className="font-medium text-foreground hover:text-accent hover:underline"
                  >
                    {displayAuthor}
                  </Link>
                </div>
                <div className="flex items-center gap-2">
                    <Calendar size={16} />
                    <time dateTime={publishedAt}>{publishedAt && formatDisplayDate(published, "long")}</time>
                    {hasUpdatedDate && modifiedAt && (
                      <time dateTime={modifiedAt} className="text-muted-foreground">
                        · Updated {formatDisplayDate(modified, "long")}
                      </time>
                    )}
                </div>
                <div className="flex items-center gap-2">
                    <Clock size={16} />
                    <span>{post.readTime || calculateReadTime(bodyText)}</span>
                </div>
                {SHOW_VIEW_COUNTS && (
                  <div className="flex items-center gap-2">
                      <Eye size={16} />
                      <span>{post.views || 0} views</span>
                  </div>
                )}
              </div>

              {/* Feature 11: Share Buttons */}
              <div className="flex items-center gap-3 pt-2">
                <button onClick={copyToClipboard} className="p-2 rounded-full border border-border hover:bg-muted transition-colors" title="Copy link">
                    <Link2 size={18} />
                </button>
                <a href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(shareTitle)}&url=${encodeURIComponent(shareUrl)}`} target="_blank" rel="noopener noreferrer" className="p-2 rounded-full border border-border hover:bg-black hover:text-white transition-all flex items-center justify-center">
                    <XIcon className="w-[18px] h-[18px]" />
                </a>
                <a href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`} target="_blank" rel="noopener noreferrer" className="p-2 rounded-full border border-border hover:text-blue-600 hover:border-blue-600 transition-all">
                    <Facebook size={18} />
                </a>
                <a href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(shareUrl)}`} target="_blank" rel="noopener noreferrer" className="p-2 rounded-full border border-border hover:text-blue-700 hover:border-blue-700 transition-all">
                    <Linkedin size={18} />
                </a>
              </div>
            </header>

            <div className="rounded-2xl overflow-hidden aspect-video shadow-2xl">
              <img 
                src={image || "/placeholder.svg"}
                srcSet={buildSupabaseSrcSet(image, [400, 800, 1200], "cover")}
                sizes="(max-width: 1024px) 100vw, 66vw"
                width={1200}
                height={675}
                alt={imageAltFallback(post.title, "Article cover image")}
                className="w-full h-full object-cover bg-muted" 
                onError={(e) => {
                  const target = e.target as HTMLImageElement;
                  target.srcset = "";
                  target.src = "/placeholder.svg";
                }}
                loading="eager"
                decoding="async"
                fetchPriority="high"
              />
            </div>

            <div 
              data-article-content
              className="prose prose-lg dark:prose-invert max-w-none
                prose-headings:font-display prose-headings:font-bold 
                prose-p:leading-relaxed prose-img:rounded-xl"
              dangerouslySetInnerHTML={{ __html: richText.html }}
            />

            <AdSlot slotId="article-in-content" wordCount={wordCount} />


            {post.tags && post.tags.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-12 border-t border-border">
                {post.tags.map(tag => (
                  <Link key={tag} to={`/blog/?tag=${encodeURIComponent(tag)}`} className="px-3 py-1 bg-muted rounded-md text-sm text-muted-foreground hover:bg-accent hover:text-accent-foreground transition-colors">
                    #{tag}
                  </Link>
                ))}
              </div>
            )}

            {/* Author Bio Box */}
            <section
              aria-label="About the author"
              className="mt-10 rounded-2xl border border-border bg-card p-6 flex flex-col sm:flex-row gap-4 items-start"
            >
              <div className="w-12 h-12 rounded-full bg-accent/10 text-accent flex items-center justify-center shrink-0">
                <User className="w-6 h-6" aria-hidden="true" />
              </div>
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    to={targetAuthorPath}
                    className="font-display text-lg font-bold text-foreground hover:text-accent hover:underline"
                  >
                    {bioProfile.name}
                  </Link>
                  {bioProfile.role && (
                    <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-secondary text-muted-foreground">
                      {bioProfile.role}
                    </span>
                  )}
                </div>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  {bioProfile.bio}
                </p>
                <Link
                  to={targetAuthorPath}
                  className="inline-block text-xs font-semibold text-accent hover:underline pt-1"
                >
                  View author profile
                </Link>
              </div>
            </section>

            {/* Feature 3: Related Articles */}
            <section className="pt-16 mt-16 border-t border-border">
                <h3 className="font-display text-2xl font-bold mb-8">Related Articles</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {relatedPosts.slice(0, 4).map(p => (
                        <ArticleCard key={p.id} article={p} />
                    ))}
                </div>
            </section>
          </div>
          
          <div className="space-y-12">
            <Sidebar />
          </div>
        </div>
      </article>
    </Layout>
  );
};

export default ArticlePage;
