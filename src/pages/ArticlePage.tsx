import { useParams, Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import Layout from "@/components/Layout";
import ArticleCard from "@/components/ArticleCard";
import Sidebar from "@/components/Sidebar";
import Seo from "@/components/Seo";
import { calculateReadTime, incrementViews, getRelatedPosts } from "@/lib/db";
import { getImageUrl } from "@/lib/supabase";
import { articlePath, SITE_URL } from "@/lib/seo";
import { useArticle } from "@/hooks/usePosts";
import { relatedPostsKey } from "@/queries/postKeys";
import PageLoader from "@/components/PageLoader";
import ErrorFallback from "@/components/ErrorFallback";
import { Facebook, Linkedin, Link2, Clock, Eye, Calendar, User } from "lucide-react";
import { articleText } from "@/lib/sanitize";
import { safeRichText } from "@/lib/safeRichText";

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
            <ErrorFallback 
                message={isError ? "We couldn't load this article. Please try again." : "We couldn't find the article you're looking for."}
                onRetry={refetch}
            />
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
  const excerpt = articleText(post.seo_description || post.excerpt) || bodyText;
  const description = excerpt.length > 160 ? `${excerpt.slice(0, 157).trimEnd()}…` : excerpt;
  const image = getImageUrl(post.image);
  const language = /[\u0d00-\u0d7f]/u.test(post.title) ? "ml" : "en";
  const published = new Date(post.publish_date || post.created_at);
  const publishedAt = Number.isNaN(published.getTime()) ? undefined : published.toISOString();

  return (
    <Layout>
      <Seo
        title={post.seo_title?.trim() || `${post.title} | Uyarcha`}
        description={description}
        path={articlePath(post.canonicalSlug || post.slug)}
        image={image || undefined}
        article={{ headline: post.title, publishedAt, author: post.author, language }}
      />

      <article className="container py-8 max-w-7xl" lang={language}>
        <nav aria-label="Breadcrumb" className="mb-8 flex flex-wrap items-baseline gap-x-2 text-sm text-muted-foreground">
          <Link to="/" className="hover:text-accent transition-colors">Home</Link>
          <span aria-hidden="true">/</span>
          <Link to="/blog" className="hover:text-accent transition-colors">Blog</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page" className="min-w-0 font-medium text-foreground [overflow-wrap:anywhere]">{post.title}</span>
        </nav>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-12">
          <div className="min-w-0 lg:col-span-2 space-y-8 [overflow-wrap:anywhere]">
            <header className="space-y-6">
              <span className="inline-block px-3 py-1 text-xs font-semibold rounded-full bg-accent text-accent-foreground">{post.category}</span>
              <h1 className="font-display text-4xl md:text-5xl font-bold tracking-tight text-foreground leading-tight">{post.title}</h1>
              
              <div className="flex flex-wrap items-center gap-6 text-sm text-muted-foreground pb-6 border-b border-border">
                {post.author && (
                  <div className="flex items-center gap-2">
                    <User size={16} />
                    <span className="font-medium text-foreground">{post.author}</span>
                  </div>
                )}
                <div className="flex items-center gap-2">
                    <Calendar size={16} />
                    <time dateTime={publishedAt}>{publishedAt && published.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" })}</time>
                </div>
                <div className="flex items-center gap-2">
                    <Clock size={16} />
                    <span>{post.readTime || calculateReadTime(bodyText)}</span>
                </div>
                <div className="flex items-center gap-2">
                    <Eye size={16} />
                    <span>{post.views || 0} views</span>
                </div>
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
                alt={post.title} 
                className="w-full h-full object-cover bg-muted" 
                onError={(e) => { (e.target as HTMLImageElement).src = "/placeholder.svg"; }}
                loading="eager"
              />
            </div>

            <div 
              data-article-content
              className="prose prose-lg dark:prose-invert max-w-none
                prose-headings:font-display prose-headings:font-bold 
                prose-p:leading-relaxed prose-img:rounded-xl"
              dangerouslySetInnerHTML={{ __html: richText.html }}
            />


            {post.tags && post.tags.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-12 border-t border-border">
                {post.tags.map(tag => (
                  <Link key={tag} to={`/blog?tag=${encodeURIComponent(tag)}`} className="px-3 py-1 bg-muted rounded-md text-sm text-muted-foreground hover:bg-accent hover:text-accent-foreground transition-colors">
                    #{tag}
                  </Link>
                ))}
              </div>
            )}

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
