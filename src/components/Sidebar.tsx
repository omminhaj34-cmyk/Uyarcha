import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { categories, allTags, getPublishedPosts, getTrendingPosts } from "@/lib/db";

import { TrendingUp, Eye } from "lucide-react";
import { articlePath } from "@/lib/seo";
import { buildSupabaseSrcSet, imageAltFallback } from "@/lib/imageUtils";
import { formatDisplayDate, SHOW_VIEW_COUNTS } from "@/lib/siteConfig";
import { recentSidebarPostsKey, trendingSidebarPostsKey } from "@/queries/postKeys";

interface SidebarProps {
  hideTrending?: boolean;
  hideRecent?: boolean;
}

const Sidebar = ({ hideTrending = false, hideRecent = false }: SidebarProps = {}) => {
  const { data: recentPosts = [] } = useQuery({
  queryKey: recentSidebarPostsKey,
  queryFn: () => getPublishedPosts(),
  enabled: !hideRecent,
  staleTime: 0,
  refetchOnMount: true,
  refetchOnWindowFocus: true,
  refetchOnReconnect: true,
});

const { data: trendingPosts = [] } = useQuery({
  queryKey: trendingSidebarPostsKey,
  queryFn: () => getTrendingPosts(5),
  enabled: !hideTrending,
  staleTime: 0,
  refetchOnMount: true,
  refetchOnWindowFocus: true,
  refetchOnReconnect: true,
});

  return (
    <aside className="space-y-8">
      {/* Feature 4: Trending Posts */}
      {!hideTrending && trendingPosts.length > 0 && (
        <div className="bg-card rounded-lg border border-border p-5">
           <div className="flex items-center gap-2 mb-4 text-accent">
               <TrendingUp size={18} />
               <h3 className="font-display text-lg font-bold text-card-foreground">Trending Now</h3>
           </div>
           <div className="space-y-4">
             {trendingPosts.map(post => (
               <Link key={post.id} to={articlePath(post.slug)} className="group block">
                 <h4 className="text-sm font-semibold text-card-foreground group-hover:text-accent transition-colors line-clamp-2 leading-snug mb-1">{post.title}</h4>
                 <div className="flex items-center gap-2 text-[10px] text-muted-foreground uppercase tracking-wider font-bold">
                     <span>{post.category}</span>
                     {SHOW_VIEW_COUNTS && (
                       <>
                         <span>•</span>
                         <div className="flex items-center gap-1">
                             <Eye size={10} />
                             <span>{post.views || 0}</span>
                         </div>
                       </>
                     )}
                 </div>
               </Link>
             ))}
           </div>
        </div>
      )}

      {/* Recent Posts */}
      {!hideRecent && recentPosts.length > 0 && (
        <div className="bg-card rounded-lg border border-border p-5">
          <h3 className="font-display text-lg font-bold mb-4 text-card-foreground">Recent Posts</h3>
          <div className="space-y-4">
              {recentPosts.map(post => (
              <Link key={post.id} to={articlePath(post.slug)} className="flex gap-3 group">
                  <img
                    src={post.image || '/placeholder.svg'}
                    srcSet={buildSupabaseSrcSet(post.image, [128, 256])}
                    sizes="64px"
                    width={64}
                    height={64}
                    onError={(e) => {
                      e.currentTarget.srcset = '';
                      e.currentTarget.src = '/placeholder.svg';
                    }}
                    alt={imageAltFallback(post.title, "Article thumbnail")}
                    className="w-16 h-16 rounded-md object-cover flex-shrink-0"
                    loading="lazy"
                    decoding="async"
                  />
                  <div>
                  <h4 className="text-sm font-medium text-card-foreground group-hover:text-accent transition-colors line-clamp-2 leading-snug">{post.title || 'Untitled'}</h4>
                  <span className="text-xs text-muted-foreground mt-1 block">{formatDisplayDate(post.publish_date, "month-day")}</span>
                  </div>
              </Link>
              ))}
          </div>
        </div>
      )}

      {/* Categories */}
      <div className="bg-card rounded-lg border border-border p-5">
        <h3 className="font-display text-lg font-bold mb-4 text-card-foreground">Categories</h3>
        <div className="flex flex-wrap gap-2">
          {categories.map(cat => (
            <Link key={cat} to={`/blog/?category=${encodeURIComponent(cat)}`} className="px-3 py-1.5 text-xs font-medium rounded-full border border-border text-muted-foreground hover:bg-accent hover:text-accent-foreground hover:border-accent transition-colors">
              {cat}
            </Link>
          ))}
        </div>
      </div>

      {/* Popular Tags */}
      <div className="bg-card rounded-lg border border-border p-5">
        <h3 className="font-display text-lg font-bold mb-4 text-card-foreground">Popular Tags</h3>
        <div className="flex flex-wrap gap-2">
          {allTags.map(tag => (
            <Link key={tag} to={`/blog/?tag=${encodeURIComponent(tag)}`} className="px-2 py-1 text-xs font-medium bg-muted/50 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors">
              #{tag}
            </Link>
          ))}
        </div>
      </div>

    </aside>
  );
};

export default Sidebar;
