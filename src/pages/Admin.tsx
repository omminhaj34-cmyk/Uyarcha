import { useState, Suspense, lazy, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { useCmsAccess } from "@/lib/cmsAccess";
import { CmsHeading } from "@/components/cms/CmsControls";
import { toast } from "sonner";
import {
    PlusCircle,
    Edit,
    Trash2,
    X,
    Save,
    Copy,
    CheckSquare,
    Eye,
    FileText,
    Download,
} from "lucide-react";
import { getImageUrl } from "@/lib/supabase";
import { categories } from "@/lib/constants";
import type { Article } from "@/types/post";

import "react-quill/dist/quill.snow.css";

const ReactQuill = lazy(() => import("react-quill"));

const quillModules = {
    toolbar: [
        [{ header: [1, 2, 3, 4, 5, false] }],
        ["bold", "italic", "underline"],
        [{ list: "ordered" }, { list: "bullet" }],
        ["link", "image"],
        ["clean"]
    ]
};

import { slugify } from "@/lib/db";
import { useAdminPosts, useDeletePost, useSavePost } from "@/hooks/useAdminPosts";
import { getPostContentForAdmin } from "@/queries/adminPosts";
import PageLoader from "@/components/PageLoader";
import ErrorFallback from "@/components/ErrorFallback";
import { sanitizeArticleContent } from "@/lib/sanitize";
import { postSchema } from "@/lib/validations/post";

const formatDate = (dateValue?: string | Date) => {
    if (!dateValue) return "—";
    try {
        const d = new Date(dateValue);
        if (isNaN(d.getTime())) return typeof dateValue === "string" ? dateValue.split("T")[0] : "—";
        return d.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
    } catch {
        return typeof dateValue === "string" ? dateValue.split("T")[0] : "—";
    }
};

const getStatusBadge = (status?: string) => {
    const s = status?.toLowerCase() || 'draft';
    if (s === 'published') {
        return (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/60 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/40">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400" />
                Published
            </span>
        );
    }
    if (s === 'scheduled') {
        return (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200/60 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800/40">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-600 dark:bg-blue-400" />
                Scheduled
            </span>
        );
    }
    return (
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200/60 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/40">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-600 dark:bg-amber-400" />
            Draft
        </span>
    );
};

const AdminArticles = () => {
    const { role } = useCmsAccess();
    const [params, setParams] = useSearchParams();
    const [isModalOpen, setIsModalOpen] = useState(params.has("new"));
    const [editingPost, setEditingPost] = useState<Partial<Article> | null>(null);
    const [formData, setFormData] = useState<Partial<Article>>(() => ({
        date: new Date().toISOString().slice(0, 10), category: categories[0], status: "published",
    }));
    const [tagsInput, setTagsInput] = useState("");
    const [imageFile, setImageFile] = useState<File | null>(null);
    const [imagePreview, setImagePreview] = useState<string | null>(null);

    const { 
        data: posts = [] as Partial<Article>[], 
        isLoading: isPostsLoading, 
        isError: isPostsError,
        refetch: refetchPosts
    } = useAdminPosts(true);
    
    const [isLoadingContent, setIsLoadingContent] = useState(false);

    const handleExport = () => {
        const dataStr = JSON.stringify(posts, null, 2);
        const dataUri = 'data:application/json;charset=utf-8,'+ encodeURIComponent(dataStr);
        const exportFileDefaultName = `uyarcha_backup_${new Date().toISOString().split('T')[0]}.json`;
        const linkElement = document.createElement('a');
        linkElement.setAttribute('href', dataUri);
        linkElement.setAttribute('download', exportFileDefaultName);
        linkElement.click();
        toast.success("Backup exported as JSON");
    };

    const closeModal = () => {
        setIsModalOpen(false);
        if (params.has("new")) setParams({}, { replace: true });
        setEditingPost(null);
        setImageFile(null);
        setImagePreview(null);
        setIsLoadingContent(false);
    };

    const saveMutation = useSavePost(editingPost, () => {
        try {
            localStorage.removeItem('uyarcha_admin_draft');
        } catch {
            // ignore
        }
        closeModal();
    });

    const deleteMutation = useDeletePost();

    const handleDelete = async (id: string) => {
        if (!window.confirm("Permanently delete this article?")) return;
        deleteMutation.mutate(id);
        toast.info("Deleting post...");
    };

    const handleSave = async (e?: React.FormEvent) => {
        if (e) e.preventDefault();
        
        const title = formData.title?.trim() || "";
        if (!title) {
            toast.error("Article title is required.");
            return;
        }
        if (title.length < 3) {
            toast.error("Title must be at least 3 characters.");
            return;
        }

        const content = formData.content?.trim() || "";
        const strippedContent = content.replace(/<[^>]*>/g, "").trim();
        if (!content || (!strippedContent && !content.includes("<img"))) {
            toast.error("Article content is required.");
            return;
        }

        const data: Partial<Article> = { ...formData };
        data.title = title;
        data.content = sanitizeArticleContent(content);
        data.category = formData.category || categories[0] || "General";
        data.tags = tagsInput.split(",").map((t: string) => t.trim()).filter(Boolean);
        data.author = data.author && !data.author.includes("@") ? data.author : "Uyarcha Editorial";
        data.excerpt = formData.excerpt?.trim() || "";
        data.seo_title = formData.seo_title?.trim() || null;
        data.seo_description = formData.seo_description?.trim() || "";
        data.seo_keywords = formData.seo_keywords?.trim() || null;
        data.featured = Boolean(formData.featured);

        const rawSlug = formData.slug?.trim() || title;
        data.slug = slugify(rawSlug);

        const publishDate = formData.date ? new Date(formData.date).toISOString() : new Date().toISOString();
        data.publish_date = publishDate;

        if (!data.status) data.status = 'published';

        const now = new Date();
        const pubDate = new Date(publishDate);
        if (pubDate > now && data.status !== 'draft') {
            data.status = 'scheduled';
        }

        const validation = postSchema.safeParse(data);
        if (!validation.success) {
            const firstError = validation.error.issues[0]?.message || "Validation failed";
            toast.error(firstError);
            return;
        }

        saveMutation.mutate({ data, imageFile });
    };

    const openModal = async (post?: Partial<Article>, duplicate = false) => {
        setIsModalOpen(true);
        if (post) {
            const postDate = (String(post.publish_date || post.date || new Date().toISOString())).split("T")[0];
            const dataBase = duplicate ? { ...post, id: undefined, title: post.title + " (Copy)", slug: "", status: "draft" as const } : post;
            
            setFormData({ ...dataBase, date: postDate, content: sanitizeArticleContent(dataBase.content) });
            setEditingPost(duplicate ? null : post);
            setImagePreview(getImageUrl(post?.image || ""));
            
            setIsLoadingContent(true);
            const fullPost = await getPostContentForAdmin(post.id);
            setIsLoadingContent(false);
            
            if (fullPost) {
                 setFormData(prev => ({ ...prev, content: sanitizeArticleContent(fullPost.content), excerpt: fullPost.excerpt, author: fullPost.author ?? prev.author, seo_title: fullPost.seo_title, seo_description: fullPost.seo_description, seo_keywords: fullPost.seo_keywords }));
                 setTagsInput(fullPost.tags?.join(", ") || "");
            }

        } else {
            setEditingPost(null);
            const today = new Date().toISOString().split("T")[0];
            
            const initialData: Partial<Article> = {
                title: "",
                slug: "",
                excerpt: "",
                content: "",
                author: "Uyarcha Editorial",
                date: today,
                category: categories[0],
                image: "",
                status: "published" as const,
                featured: false,
                publish_date: new Date().toISOString(),
            };

            setFormData(initialData);
            setImagePreview(null);
            setTagsInput("");
        }
    };

    const stats = useMemo(() => {
        return {
            total: posts.length,
            published: posts.filter(p => p.status === 'published').length,
            drafts: posts.filter(p => p.status === 'draft').length,
            views: posts.reduce((acc, p) => acc + (p.views || 0), 0)
        };
    }, [posts]);

    if (isPostsLoading) return <PageLoader message="Syncing dashboard metrics..." hideNavbar={true} hideFooter={true} />;
    if (isPostsError) return <ErrorFallback message="Failed to connect to database." onRetry={refetchPosts} />;

    return (
        <div className="space-y-5">
            <CmsHeading title="Articles" action={
                <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={handleExport} className="inline-flex items-center gap-2 rounded-lg border bg-card px-4 py-2.5 text-sm font-semibold hover:bg-muted">
                        <Download size={16} /> Export JSON
                    </button>
                    <button type="button" onClick={() => openModal()} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90">
                        <PlusCircle size={16} /> New article
                    </button>
                </div>
            } />
                        {/* 4 Statistics Cards */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5 lg:gap-6 mb-8">
                            <div className="bg-card border border-border p-6 rounded-xl shadow-xs hover:shadow-md transition-shadow flex flex-col justify-between min-h-[120px]">
                                <div className="flex items-center justify-between mb-3 text-muted-foreground">
                                    <span className="font-bold uppercase text-[11px] tracking-wider text-muted-foreground">
                                        Total Content
                                    </span>
                                    <div className="w-8 h-8 rounded-lg bg-secondary flex items-center justify-center text-muted-foreground">
                                        <FileText size={16} />
                                    </div>
                                </div>
                                <div className="text-3xl sm:text-4xl font-extrabold text-foreground tracking-tight">
                                    {stats.total}
                                </div>
                            </div>

                            <div className="bg-card border border-border p-6 rounded-xl shadow-xs hover:shadow-md transition-shadow flex flex-col justify-between min-h-[120px]">
                                <div className="flex items-center justify-between mb-3 text-muted-foreground">
                                    <span className="font-bold uppercase text-[11px] tracking-wider text-muted-foreground">
                                        Live Articles
                                    </span>
                                    <div className="w-8 h-8 rounded-lg bg-emerald-500/10 flex items-center justify-center text-emerald-600">
                                        <CheckSquare size={16} />
                                    </div>
                                </div>
                                <div className="text-3xl sm:text-4xl font-extrabold text-foreground tracking-tight">
                                    {stats.published}
                                </div>
                            </div>

                            <div className="bg-card border border-border p-6 rounded-xl shadow-xs hover:shadow-md transition-shadow flex flex-col justify-between min-h-[120px]">
                                <div className="flex items-center justify-between mb-3 text-muted-foreground">
                                    <span className="font-bold uppercase text-[11px] tracking-wider text-muted-foreground">
                                        Drafts
                                    </span>
                                    <div className="w-8 h-8 rounded-lg bg-amber-500/10 flex items-center justify-center text-amber-600">
                                        <Edit size={16} />
                                    </div>
                                </div>
                                <div className="text-3xl sm:text-4xl font-extrabold text-foreground tracking-tight">
                                    {stats.drafts}
                                </div>
                            </div>

                            <div className="bg-card border border-border p-6 rounded-xl shadow-xs hover:shadow-md transition-shadow flex flex-col justify-between min-h-[120px]">
                                <div className="flex items-center justify-between mb-3 text-muted-foreground">
                                    <span className="font-bold uppercase text-[11px] tracking-wider text-muted-foreground">
                                        Total Engagement
                                    </span>
                                    <div className="w-8 h-8 rounded-lg bg-accent/10 flex items-center justify-center text-accent">
                                        <Eye size={16} />
                                    </div>
                                </div>
                                <div className="text-3xl sm:text-4xl font-extrabold text-foreground tracking-tight">
                                    {stats.views.toLocaleString()}
                                </div>
                            </div>
                        </div>

                        {/* Article Table */}
                        <div className="bg-card border border-border rounded-xl shadow-xs overflow-hidden mb-12">
                            <div className="overflow-x-auto w-full">
                                <table className="w-full text-left border-collapse min-w-[700px]">
                                    <thead className="bg-muted/40 border-b border-border">
                                        <tr>
                                            <th className="py-4 px-6 font-bold text-xs uppercase tracking-wider text-muted-foreground w-[45%]">
                                                Article
                                            </th>
                                            <th className="py-4 px-5 font-bold text-xs uppercase tracking-wider text-muted-foreground">
                                                Status
                                            </th>
                                            <th className="py-4 px-5 font-bold text-xs uppercase tracking-wider text-muted-foreground">
                                                Views
                                            </th>
                                            <th className="py-4 px-5 font-bold text-xs uppercase tracking-wider text-muted-foreground">
                                                Date
                                            </th>
                                            <th className="py-4 px-6 font-bold text-xs uppercase tracking-wider text-muted-foreground text-right">
                                                Actions
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border">
                                        {posts.length === 0 ? (
                                            <tr>
                                                <td colSpan={5} className="py-16 px-6 text-center text-muted-foreground font-medium italic">
                                                    No articles yet. Click "New Post" above to start writing!
                                                </td>
                                            </tr>
                                        ) : (
                                            posts.map((post: Partial<Article>) => (
                                                <tr key={post.id} className="hover:bg-muted/30 transition-colors group">
                                                    <td className="py-4 px-6">
                                                        <div className="flex items-center gap-4">
                                                            <img 
                                                                src={post.image || "/placeholder.svg"} 
                                                                alt={post.title || "Article thumbnail"}
                                                                onError={(e) => { (e.target as HTMLImageElement).src = "/placeholder.svg"; }} 
                                                                className="w-12 h-12 rounded-lg object-cover bg-muted shrink-0 border border-border/60" 
                                                            />
                                                            <div className="min-w-0 flex-1">
                                                                <div 
                                                                    className="font-bold text-sm sm:text-base text-foreground truncate" 
                                                                    title={post.title}
                                                                >
                                                                    {post.title || "Untitled Article"}
                                                                </div>
                                                                <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mt-0.5">
                                                                    {post.category || "General"}
                                                                </div>
                                                            </div>
                                                        </div>
                                                    </td>

                                                    <td className="py-4 px-5 whitespace-nowrap">
                                                        {getStatusBadge(post.status)}
                                                    </td>

                                                    <td className="py-4 px-5 font-mono text-sm font-semibold text-foreground whitespace-nowrap">
                                                        {typeof post.views === 'number' ? post.views.toLocaleString() : '0'}
                                                    </td>

                                                    <td className="py-4 px-5 text-sm text-muted-foreground whitespace-nowrap">
                                                        {formatDate(post.publish_date || post.date)}
                                                    </td>

                                                    <td className="py-4 px-6 text-right whitespace-nowrap">
                                                        <div className="flex items-center justify-end gap-1.5">
                                                            <button 
                                                                type="button"
                                                                onClick={() => openModal(post, true)} 
                                                                className="p-2 text-muted-foreground hover:text-foreground hover:bg-secondary rounded-lg transition-colors" 
                                                                title="Duplicate article"
                                                                aria-label={`Duplicate ${post.title}`}
                                                            >
                                                                <Copy size={16} />
                                                            </button>
                                                            <button 
                                                                type="button"
                                                                onClick={() => openModal(post)} 
                                                                className="p-2 text-muted-foreground hover:text-accent hover:bg-secondary rounded-lg transition-colors" 
                                                                title="Edit article"
                                                                aria-label={`Edit ${post.title}`}
                                                            >
                                                                <Edit size={16} />
                                                            </button>
                                                            {role === "super_admin" && (
                                                            <button 
                                                                type="button"
                                                                onClick={() => handleDelete(post.id as string)} 
                                                                className="p-2 text-muted-foreground hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg transition-colors" 
                                                                title="Delete article"
                                                                aria-label={`Delete ${post.title}`}
                                                            >
                                                                <Trash2 size={16} />
                                                            </button>
                                                            )}
                                                        </div>
                                                    </td>
                                                </tr>
                                            ))
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>

                        {/* Article Create & Edit Modal */}
                        {isModalOpen && (
                            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
                                <div className="bg-background w-full max-w-5xl max-h-[90vh] overflow-hidden rounded-3xl shadow-2xl flex flex-col border border-border">
                                    <div className="p-6 border-b border-border flex justify-between items-center bg-card">
                                        <div>
                                            <h2 className="text-xl font-black text-foreground">{editingPost ? "Edit Article" : "Draft New Content"}</h2>
                                            <p className="text-[10px] text-muted-foreground uppercase font-black mt-0.5">Slug: {formData.slug || 'auto-generated'}</p>
                                        </div>
                                        <button onClick={closeModal} className="p-2 hover:bg-muted rounded-full transition-colors" aria-label="Close modal">
                                            <X size={20} />
                                        </button>
                                    </div>

                                    <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-6 sm:p-8 space-y-8">
                                        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                                            <div className="md:col-span-2 space-y-6">
                                                <div>
                                                    <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground block mb-2">Title</label>
                                                    <input 
                                                        value={formData.title || ""} 
                                                        onChange={(e) => setFormData({ ...formData, title: e.target.value })} 
                                                        className="w-full text-2xl sm:text-3xl font-black bg-transparent border-b border-border pb-2 outline-none placeholder:text-muted-foreground focus:border-accent transition-colors" 
                                                        placeholder="Title of your story..." 
                                                        required 
                                                    />
                                                </div>

                                                <div>
                                                    <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground block mb-2">Excerpt</label>
                                                    <textarea 
                                                        value={formData.excerpt || ""} 
                                                        onChange={(e) => setFormData({ ...formData, excerpt: e.target.value })} 
                                                        rows={2}
                                                        className="w-full bg-muted/20 border border-border rounded-xl p-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-accent" 
                                                        placeholder="Brief summary or excerpt of your article..." 
                                                    />
                                                </div>

                                                <div>
                                                    <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground block mb-2">Content</label>
                                                    <div className="border border-border rounded-2xl overflow-hidden min-h-[400px] relative bg-card">
                                                        {isLoadingContent && (
                                                            <div className="absolute inset-0 z-10 bg-background/50 backdrop-blur-sm flex items-center justify-center font-bold text-muted-foreground">
                                                                <div className="w-5 h-5 border-2 border-accent border-t-transparent rounded-full animate-spin mr-2" /> 
                                                                Loading full content...
                                                            </div>
                                                        )}
                                                        <Suspense fallback={<PageLoader />}>
                                                            <ReactQuill value={formData.content || ""} onChange={(val) => setFormData({ ...formData, content: val })} modules={quillModules} className="border-none ql-custom" />
                                                        </Suspense>
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="space-y-6 bg-muted/30 p-6 rounded-2xl border border-border h-fit">
                                                <div>
                                                    <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground block mb-2">Publishing settings</label>
                                                    <select value={formData.status} onChange={(e) => setFormData({ ...formData, status: e.target.value as any })} className="w-full bg-background border border-border rounded-xl p-3 text-sm font-bold appearance-none">
                                                        <option value="published">Published</option>
                                                        <option value="draft">Draft Only</option>
                                                        <option value="scheduled">Scheduled</option>
                                                    </select>
                                                </div>
                                                <div>
                                                    <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground block mb-2">Category</label>
                                                    <select value={formData.category} onChange={(e) => setFormData({ ...formData, category: e.target.value })} className="w-full bg-background border border-border rounded-xl p-3 text-sm font-bold">
                                                        {categories.map(c => <option key={c} value={c}>{c}</option>)}
                                                    </select>
                                                </div>
                                                <div>
                                                    <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground block mb-2">Tags (Comma-separated)</label>
                                                    <input 
                                                        value={tagsInput} 
                                                        onChange={(e) => setTagsInput(e.target.value)} 
                                                        placeholder="React, TypeScript, Web..." 
                                                        className="w-full bg-background border border-border rounded-xl p-3 text-xs font-medium" 
                                                    />
                                                </div>
                                                <div>
                                                    <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground block mb-2">Cover Image</label>
                                                    <div className="aspect-video bg-background border border-border rounded-xl mb-3 overflow-hidden">
                                                        {imagePreview ? <img src={imagePreview} className="w-full h-full object-cover" alt="Cover preview" /> : <div className="w-full h-full flex items-center justify-center text-muted-foreground italic text-xs">No image</div>}
                                                    </div>
                                                    <input
                                                        type="file"
                                                        accept="image/*"
                                                        onChange={(e) => {
                                                            if (e.target.files && e.target.files[0]) {
                                                                const file = e.target.files[0];
                                                                setImageFile(file);
                                                                setImagePreview(URL.createObjectURL(file));
                                                            }
                                                        }}
                                                        className="w-full text-xs"
                                                    />
                                                </div>
                                                <div className="flex items-center gap-3 bg-background p-3 rounded-xl border border-border">
                                                    <input type="checkbox" id="featured" checked={formData.featured} onChange={(e) => setFormData({ ...formData, featured: e.target.checked })} />
                                                    <label htmlFor="featured" className="text-xs font-bold cursor-pointer">Featured Story</label>
                                                </div>
                                                <div className="pt-4 border-t border-border mt-4 space-y-4">
                                                    <label className="text-[10px] font-black uppercase tracking-widest text-muted-foreground block">SEO Advanced</label>
                                                    <input value={formData.seo_title || ""} onChange={(e) => setFormData({ ...formData, seo_title: e.target.value })} className="w-full bg-background border border-border rounded-xl p-3 text-xs" placeholder="SEO Title override..." />
                                                    <textarea value={formData.seo_description || ""} onChange={(e) => setFormData({ ...formData, seo_description: e.target.value })} className="w-full bg-background border border-border rounded-xl p-3 text-xs min-h-[60px]" placeholder="Brief meta description..." />
                                                    <input value={formData.seo_keywords || ""} onChange={(e) => setFormData({ ...formData, seo_keywords: e.target.value })} className="w-full bg-background border border-border rounded-xl p-3 text-xs" placeholder="Keywords (comma separated)..." />
                                                </div>
                                            </div>
                                        </div>
                                    </form>

                                    <div className="p-6 border-t border-border bg-card flex justify-between items-center">
                                        <span className="text-xs text-muted-foreground font-medium italic">Save often to prevent loss.</span>
                                        <div className="flex gap-3">
                                            <button onClick={closeModal} className="px-6 py-2 border rounded-xl font-bold text-sm hover:bg-muted transition-colors">Dismiss</button>
                                            <button 
                                                type="button"
                                                onClick={() => handleSave()} 
                                                disabled={saveMutation.isPending} 
                                                className="px-8 py-2.5 bg-accent text-white rounded-xl font-bold text-sm hover:opacity-90 shadow-lg shadow-accent/20 flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
                                            >
                                                {saveMutation.isPending ? (
                                                    <>
                                                        <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                                        <span>Saving...</span>
                                                    </>
                                                ) : (
                                                    <>
                                                        <Save size={18} />
                                                        <span>{editingPost ? "Update Story" : formData.status === 'draft' ? "Save Draft" : "Publish Story"}</span>
                                                    </>
                                                )}
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}
        </div>
    );
};

export default AdminArticles;
