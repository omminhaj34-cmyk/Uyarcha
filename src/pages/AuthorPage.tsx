import { useContext } from "react";
import { QueryClientContext, useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { Globe, User } from "lucide-react";
import ArticleCard from "@/components/ArticleCard";
import Layout from "@/components/Layout";
import PageLoader from "@/components/PageLoader";
import Seo from "@/components/Seo";
import { authorPath } from "@/lib/seo";
import { authorSlug, DEFAULT_ARTICLE_AUTHOR } from "@/lib/siteConfig";
import { getStudySettings, studySettingsKey } from "@/lib/studyApi";
import { getAuthorBySlug, getPostsByAuthorSlug } from "@/queries/authors";

export default function AuthorPage() {
  const { slug = "" } = useParams();
  const normalizedSlug = authorSlug(slug);
  const hasQueryClient = Boolean(useContext(QueryClientContext));

  const settingsQuery = useQuery({
    queryKey: studySettingsKey,
    queryFn: getStudySettings,
    enabled: hasQueryClient,
    retry: false,
  });

  const defaultAuthorName =
    settingsQuery.data?.default_author?.trim() || DEFAULT_ARTICLE_AUTHOR;

  const authorQuery = useQuery({
    queryKey: ["author-profile", normalizedSlug, defaultAuthorName],
    queryFn: () => getAuthorBySlug(normalizedSlug, defaultAuthorName),
    enabled: Boolean(slug.trim()),
  });

  const postsQuery = useQuery({
    queryKey: ["author-posts", normalizedSlug, defaultAuthorName],
    queryFn: () => getPostsByAuthorSlug(normalizedSlug, defaultAuthorName),
    enabled: Boolean(slug.trim()),
  });

  if (authorQuery.isLoading || postsQuery.isLoading) {
    return <PageLoader message="Loading author profile..." />;
  }

  const author = authorQuery.data;
  const posts = postsQuery.data ?? [];

  if (!author || (!posts.length && normalizedSlug !== authorSlug(defaultAuthorName))) {
    return (
      <Layout>
        <Seo
          title="Author not found | Uyarcha"
          description="The requested author profile could not be found."
          noIndex
        />
        <div className="container max-w-4xl py-16 space-y-5">
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-foreground">
            Author not found
          </h1>
          <p className="text-muted-foreground">
            We couldn&#39;t find published articles for this author profile.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link to="/" className="rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground">
              Back to Home
            </Link>
            <Link to="/blog/" className="rounded-lg border border-border bg-card px-5 py-2.5 text-sm font-semibold text-foreground hover:bg-secondary">
              Browse Blog
            </Link>
            <Link to="/jobs/" reloadDocument className="rounded-lg border border-border bg-card px-5 py-2.5 text-sm font-semibold text-foreground hover:bg-secondary">
              Explore Jobs
            </Link>
          </div>
        </div>
      </Layout>
    );
  }

  const path = authorPath(author.slug);

  return (
    <Layout>
      <Seo
        title={`${author.name} | Uyarcha`}
        description={author.bio}
        path={path}
        breadcrumbs={[
          { label: "Home", path: "/" },
          { label: "Blog", path: "/blog/" },
          { label: author.name, path },
        ]}
      />
      <div className="container max-w-6xl py-10 sm:py-14 space-y-12">
        <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <Link to="/" className="hover:text-accent">Home</Link>
          <span aria-hidden="true">/</span>
          <Link to="/blog/" className="hover:text-accent">Blog</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page" className="font-medium text-foreground">{author.name}</span>
        </nav>

        <section className="rounded-2xl border border-border bg-card p-6 sm:p-8 flex flex-col sm:flex-row gap-6 items-start">
          {author.avatar_url ? (
            <img
              src={author.avatar_url}
              alt={author.name}
              width={80}
              height={80}
              className="w-20 h-20 rounded-full object-cover border border-border shrink-0"
            />
          ) : (
            <div className="w-16 h-16 rounded-full bg-accent/10 text-accent flex items-center justify-center shrink-0">
              <User className="w-8 h-8" aria-hidden="true" />
            </div>
          )}
          <div className="space-y-2">
            <h1 className="font-display text-3xl sm:text-4xl font-bold text-foreground">
              {author.name}
            </h1>
            {author.role && (
              <p className="text-sm font-semibold text-accent">{author.role}</p>
            )}
            <p className="text-muted-foreground max-w-2xl leading-relaxed">
              {author.bio}
            </p>
            {author.website_url && (
              <a
                href={author.website_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-sm font-medium text-accent hover:underline pt-1"
              >
                <Globe className="w-4 h-4" aria-hidden="true" />
                <span>Website</span>
              </a>
            )}
          </div>
        </section>

        <section aria-label={`Articles by ${author.name}`} className="space-y-6">
          <h2 className="font-display text-2xl font-bold text-foreground">
            Articles by {author.name} ({posts.length})
          </h2>
          {posts.length === 0 ? (
            <p className="text-muted-foreground">No published articles yet.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {posts.map((post) => (
                <ArticleCard key={post.id} article={post} />
              ))}
            </div>
          )}
        </section>
      </div>
    </Layout>
  );
}
