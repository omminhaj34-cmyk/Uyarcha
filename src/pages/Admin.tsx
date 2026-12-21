import { useState, Suspense, lazy, useMemo, useRef, useEffect } from "react";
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
import { DEFAULT_ARTICLE_AUTHOR, SITE_TIME_ZONE } from "@/lib/siteConfig";
import { useStudySettings } from "@/lib/studyApi";
import type { Article } from "@/types/post";

import "react-quill-new/dist/quill.snow.css";

const ReactQuill = lazy(() => import("react-quill-new"));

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
import { getPostContentForAdmin, exportAllAdminPosts } from "@/queries/adminPosts";
import PageLoader from "@/components/PageLoader";
import ErrorFallback from "@/components/ErrorFallback";
import { sanitizeArticleContent } from "@/lib/sanitize";
import { postSchema } from "@/lib/validations/post";

const formatDate = (dateValue?: string | Date) => {
    if (!dateValue) return "—";
    try {
        const d = new Date(dateValue);
        if (isNaN(d.getTime())) return typeof dateValue === "string" ? dateValue.split("T")[0] : "—";
        return d.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: SITE_TIME_ZONE });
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
    const { data: siteSettings } = useStudySettings();
    const defaultAuthor = siteSettings?.default_author?.trim() || DEFAULT_ARTICLE_AUTHOR;
    const initialData = (): Partial<Article> => ({
        title: "", slug: "", content: "", excerpt: "", author: defaultAuthor,
        category: categories[0] || "General", status: "draft", image: "", featured: false,
    });
    const [formData, setFormData] = useState<Partial<Article>>(initialData);
    const [tagsInput, setTagsInput] = useState("");
    const [imageFile, setImageFile] = useState<File | null>(null);
    const [objectUrl, setObjectUrl] = useState<string | null>(null);
    const [dateInput, setDateInput] = useState("");
    const [dateChanged, setDateChanged] = useState(false);
    const [isLoadingContent, setIsLoadingContent] = useState(false);
    const [loadError, setLoadError] = useState("");
    const [exporting, setExporting] = useState(false);
    const request = useRef(0);
    const saving = useRef(false);
    const source = useRef<{ post: Partial<Article>; duplicate: boolean } | null>(null);
    const fileInput = useRef<HTMLInputElement>(null);
    const { data: posts = [], isLoading: isPostsLoading, isError: isPostsError, refetch: refetchPosts } = useAdminPosts(true);
    useEffect(() => {
        if (!imageFile) { setObjectUrl(null); return; }
        const url = URL.createObjectURL(imageFile);
        setObjectUrl(url);
        return () => URL.revokeObjectURL(url);
    }, [imageFile]);
    useEffect(() => () => { request.current++; }, []);
    const imagePreview = imageFile ? objectUrl : formData.image ? getImageUrl(formData.image) : null;
    const localDate = (value?: string | Date) => {
        if (!value) return "";
        const d = new Date(value);
        if (!Number.isFinite(d.getTime())) return "";
        return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    };
    const handleExport = async () => {
        if (exporting) return;
        setExporting(true);
        try {
            const rows = await exportAllAdminPosts();
            const url = URL.createObjectURL(new Blob([JSON.stringify(rows, null, 2)], { type: "application/json" }));
            const link = document.createElement("a");
            link.href = url;
            link.download = `uyarcha_articles_${new Date().toISOString().slice(0, 10)}.json`;
            document.body.appendChild(link);
            link.click(); link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            toast.success(`Exported ${rows.length} articles.`);
        } catch (error) { toast.error(error instanceof Error ? error.message : "Export failed."); }
        finally { setExporting(false); }
    };
    const closeModal = () => {
        if (saving.current) return;
        request.current++;
        setIsModalOpen(false);
        if (params.has("new")) { const next = new URLSearchParams(params); next.delete("new"); setParams(next, { replace: true }); }
        setEditingPost(null); setImageFile(null); setIsLoadingContent(false); setLoadError("");
    };
    const saveMutation = useSavePost(editingPost, () => {
        saving.current = false;
        closeModal();
    });
    const deleteMutation = useDeletePost();
    const handleDelete = (id: string) => {
        if (role !== "super_admin" || saving.current || deleteMutation.isPending || !id) return;
        if (window.confirm("Permanently delete this article?")) deleteMutation.mutate(id);
    };
    const handleSave = (e?: React.FormEvent) => {
        e?.preventDefault();
        if (saving.current || isLoadingContent || loadError || saveMutation.isPending) return;
        try {
            const title = formData.title?.trim() || "";
            const content = sanitizeArticleContent(formData.content || "");
            const body = new DOMParser().parseFromString(content, "text/html").body;
            if (!body.textContent?.trim() && !body.querySelector("img[src]")) throw new Error("Article content is required.");
            const status = formData.status || "draft";
            let publish_date = formData.publish_date ? new Date(formData.publish_date).toISOString() : null;
            if (dateChanged) publish_date = dateInput ? new Date(dateInput).toISOString() : null;
            if (status === "scheduled" && (!publish_date || (new Date(publish_date).getTime() <= Date.now() && !(editingPost?.status === "scheduled" && !dateChanged)))) throw new Error("Select a future publication date.");
            if (status === "published" && publish_date && new Date(publish_date).getTime() > Date.now()) throw new Error("Use Scheduled status for future publication, or clear the date to publish now.");
            const validation = postSchema.safeParse({ ...formData, title, content, status, publish_date,
                slug: formData.slug || slugify(title).slice(0, 120).replace(/-+$/, ""),
                tags: tagsInput.split(",").map(t => t.trim()).filter(Boolean),
                author: formData.author?.trim() || defaultAuthor,
            });
            if (!validation.success) throw new Error(validation.error.issues[0]?.message || "Validation failed.");
            saving.current = true;
            saveMutation.mutate({ data: validation.data, imageFile, postId: editingPost?.id }, {
                onSettled: () => { saving.current = false; },
            });
        } catch (error) { saving.current = false; toast.error(error instanceof Error ? error.message : "Invalid article."); }
    };
    const openModal = async (post?: Partial<Article>, duplicate = false) => {
        if (saving.current || saveMutation.isPending) return;
        const token = ++request.current;
        source.current = post ? { post, duplicate } : null;
        setImageFile(null); setTagsInput(""); setLoadError(""); setDateChanged(false);
        setIsModalOpen(true); setEditingPost(post && !duplicate ? post : null);
        setFormData(initialData()); setDateInput("");
        setIsLoadingContent(Boolean(post));
        if (!post) return;
        try {
            if (!post.id) throw new Error("Article ID is required.");
            const full = await getPostContentForAdmin(post.id);
            if (token !== request.current) return;
            const merged = { ...post, ...full, content: sanitizeArticleContent(full.content || "") } as Partial<Article>;
            if (duplicate) {
                merged.id = undefined; merged.slug = ""; merged.title = `${post.title || "Article"} (Copy)`; merged.status = "draft"; merged.publish_date = undefined; merged.featured = false;
            }
            setFormData(merged); setDateInput(localDate(merged.publish_date)); setTagsInput(merged.tags?.join(", ") || "");
        } catch (error) {
            if (token === request.current) setLoadError(error instanceof Error ? error.message : "Unable to load article.");
        } finally { if (token === request.current) setIsLoadingContent(false); }
    };
    const editorBlocked = isLoadingContent || Boolean(loadError) || saveMutation.isPending;

    const stats = useMemo(() => {
        return {
            total: posts.length,
            published: posts.filter(p => p.status === 'published').length,
            drafts: posts.filter(p => p.status === 'draft').length,
            views: posts.reduce((acc, p) => acc + (p.views || 0), 0)
        };
    }, [posts]);

    if (isPostsLoading && !isModalOpen) return <PageLoader message="Syncing dashboard metrics..." hideNavbar={true} hideFooter={true} />;
    if (isPostsError && !posts.length && !isModalOpen) return <ErrorFallback message="Failed to connect to database." onRetry={refetchPosts} />;

    return (
        <div className="space-y-5">
            <CmsHeading title="Articles" action={
                <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={handleExport} disabled={exporting} className="inline-flex items-center gap-2 rounded-lg border bg-card px-4 py-2.5 text-sm font-semibold hover:bg-muted">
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
                                                                src={post.image ? getImageUrl(post.image) : "/placeholder.svg"}
                                                                alt={post.title || "Article thumbnail"}
                                                                onError={(e) => { if (!e.currentTarget.src.endsWith("/placeholder.svg")) e.currentTarget.src = "/placeholder.svg"; }}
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
                                        <button onClick={closeModal} disabled={saveMutation.isPending} className="p-2 hover:bg-muted rounded-full transition-colors" aria-label="Close modal">
                                            <X size={20} />
                                        </button>
                                    </div>

                                    <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-6 sm:p-8 space-y-8">
                                        {loadError && <div role="alert" className="text-red-600">{loadError} <button type="button" onClick={() => { if (source.current) void openModal(source.current.post, source.current.duplicate); }}>Retry</button></div>}
                                        <fieldset disabled={editorBlocked} className="grid grid-cols-1 md:grid-cols-3 gap-8">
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
                                                    <div className="border border-border rounded-2xl min-w-0 relative bg-card">
                                                        {isLoadingContent && (
                                                            <div className="absolute inset-0 z-10 bg-background/50 backdrop-blur-sm flex items-center justify-center font-bold text-muted-foreground">
                                                                <div className="w-5 h-5 border-2 border-accent border-t-transparent rounded-full animate-spin mr-2" />
                                                                Loading full content...
                                                            </div>
                                                        )}
                                                        <Suspense fallback={<PageLoader />}>
                                                            <ReactQuill readOnly={editorBlocked} value={formData.content || ""} onChange={(val) => setFormData(prev => ({ ...prev, content: val }))} modules={quillModules} className="border-none ql-custom cms-rich-text" useSemanticHTML={false} />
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
                                                    <label className="block mt-3 text-xs">Publication date and time (local)</label>
                                                    <input type="datetime-local" value={dateInput} onChange={e => { setDateInput(e.target.value); setDateChanged(true); }} className="w-full bg-background border rounded-xl p-3 text-sm" />
                                                    <p className="text-xs mt-1">Leave blank to publish now, or select a future date for Scheduled.</p>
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
                                                        ref={fileInput}
                                                        type="file"
                                                        accept="image/jpeg,image/png,image/webp,image/gif"
                                                        onChange={(e) => {
                                                            if (e.target.files && e.target.files[0]) {
                                                                const file = e.target.files[0];
                                                                if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.type) || file.size > 5 * 1024 * 1024 || !file.size) { toast.error("Choose a JPEG, PNG, WebP or GIF up to 5 MB."); e.target.value = ""; return; }
                                                                setImageFile(file);
                                                            }
                                                        }}
                                                        className="w-full text-xs"
                                                    />
                                                    <button type="button" className="text-xs text-red-600 mt-2" onClick={() => { setImageFile(null); setFormData(prev => ({ ...prev, image: "" })); if (fileInput.current) fileInput.current.value = ""; }}>Remove cover image</button>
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
                                        </fieldset>
                                    </form>

                                    <div className="shrink-0 min-w-0 p-3 sm:p-6 border-t border-border bg-card flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3">
                                        <span className="min-w-0 text-xs text-muted-foreground font-medium italic">Save often to prevent loss.</span>
                                        <div className="grid grid-cols-2 sm:flex gap-2 sm:gap-3 w-full sm:w-auto min-w-0">
                                            <button onClick={closeModal} disabled={saveMutation.isPending} className="min-w-0 min-h-[44px] px-3 sm:px-6 py-2 border rounded-xl font-bold text-sm hover:bg-muted transition-colors">Dismiss</button>
                                            <button
                                                type="button"
                                                onClick={() => handleSave()}
                                                disabled={editorBlocked}
                                                className="min-w-0 min-h-[44px] px-3 sm:px-8 py-2.5 bg-accent text-white rounded-xl font-bold text-sm hover:opacity-90 shadow-lg shadow-accent/20 flex items-center justify-center gap-1.5 sm:gap-2 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
                                            >
                                                {saveMutation.isPending ? (
                                                    <>
                                                        <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                                        <span>Saving...</span>
                                                    </>
                                                ) : (
                                                    <>
                                                        <Save size={18} />
                                                        <span>{editingPost ? "Update Story" : formData.status === 'draft' ? "Save Draft" : formData.status === "scheduled" ? "Schedule Story" : "Publish Story"}</span>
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
