import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Activity, Award, Bell, BookOpen, BriefcaseBusiness, ChartNoAxesCombined, ChevronRight, ExternalLink, FileStack, FileText,
  GraduationCap, LayoutDashboard, LogOut, Mail, Menu, Moon, PanelLeftClose, PanelLeftOpen, Search, Settings as SettingsIcon, Sun, Users as UsersIcon,
  type LucideIcon,
} from "lucide-react";
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import Seo from "@/components/Seo";
import AdminCertificateTable from "@/components/AdminCertificateTable";
import AdminJobsSection from "@/components/AdminJobsSection";
import { CmsEmpty, CmsHeading } from "@/components/cms/CmsControls";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cmsRoleNames, useCmsAccess, type CmsRole } from "@/lib/cmsAccess";
import { getCmsMetrics, type AcademicTable } from "@/lib/cmsApi";
import { cmsMetricsKey } from "@/lib/cmsQueryKeys";
import AdminArticles from "@/pages/Admin";
import AcademicPage from "@/pages/cms/AcademicPage";
import MediaLibrary from "@/pages/cms/MediaLibrary";
import { ActivityLog, Messages, Settings, Users } from "@/pages/cms/Management";
import NoteEditor from "@/pages/cms/NoteEditor";
import NotesTable from "@/pages/cms/NotesTable";
import Reporting, { Overview } from "@/pages/cms/Reporting";

interface Destination { label: string; path: string; icon: LucideIcon; access?: "editor" | "super_admin" }

const academics = [
  ["universities", "Universities"], ["schemes", "Schemes"], ["courses", "Courses"], ["branches", "Branches"],
  ["semesters", "Semesters"], ["subjects", "Subjects"], ["modules", "Modules"], ["categories", "Resource categories"],
] as const;
const groups: Array<{ title: string; items: Destination[] }> = [
  { title: "Overview", items: [{ label: "Dashboard", path: "/admin", icon: LayoutDashboard }] },
  { title: "Content", items: [
    { label: "Articles", path: "/admin/articles", icon: FileText, access: "editor" },
    { label: "Jobs", path: "/admin/jobs", icon: BriefcaseBusiness, access: "editor" },
    { label: "Internships", path: "/admin/internships", icon: GraduationCap, access: "editor" },
    { label: "Notes", path: "/admin/notes", icon: BookOpen },
    { label: "Certificates", path: "/admin/certificates", icon: Award, access: "editor" },
  ] },
  { title: "Academic", items: academics.map(([key, label]) => ({ label, path: `/admin/academic/${key}`, icon: GraduationCap, access: "editor" })) },
  { title: "Management", items: [
    { label: "Media library", path: "/admin/media", icon: FileStack },
    { label: "Contact messages", path: "/admin/messages", icon: Mail, access: "super_admin" },
    { label: "User management", path: "/admin/users", icon: UsersIcon, access: "super_admin" },
    { label: "Activity logs", path: "/admin/activity", icon: Activity },
  ] },
  { title: "Analytics", items: [
    { label: "Website traffic", path: "/admin/analytics", icon: ChartNoAxesCombined, access: "super_admin" },
    { label: "Popular content", path: "/admin/analytics/popular", icon: ChartNoAxesCombined, access: "super_admin" },
    { label: "Historical downloads", path: "/admin/analytics/downloads", icon: ChartNoAxesCombined, access: "super_admin" },
    { label: "Job apply clicks", path: "/admin/analytics/job-clicks", icon: ChartNoAxesCombined, access: "super_admin" },
    { label: "AdSense revenue", path: "/admin/analytics/adsense", icon: ChartNoAxesCombined, access: "super_admin" },
  ] },
  { title: "Settings", items: [
    { label: "General", path: "/admin/settings", icon: SettingsIcon, access: "super_admin" },
    { label: "SEO", path: "/admin/settings/seo", icon: SettingsIcon, access: "super_admin" },
    { label: "Advertisements", path: "/admin/settings/ads", icon: SettingsIcon, access: "super_admin" },
    { label: "Security", path: "/admin/settings/security", icon: SettingsIcon, access: "super_admin" },
  ] },
];

function permitted(role: CmsRole, required?: Destination["access"]) {
  return !required || role === "super_admin" || (required === "editor" && role === "editor");
}

function Sidebar({ compact = false, close }: { compact?: boolean; close?: () => void }) {
  const { role, signOut } = useCmsAccess();
  return <div className="flex h-full min-h-0 flex-col bg-[#111827] text-slate-100">
    <Link to="/admin" onClick={close} className="flex h-[65px] shrink-0 items-center gap-3 border-b border-white/10 px-4" aria-label="Uyarcha dashboard">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#F59E0B] text-[#111827]"><BookOpen size={17} aria-hidden="true" /></span>
      {!compact && <span className="font-bold">Uyarcha <span className="ml-1 text-xs font-medium text-slate-400">Admin</span></span>}
    </Link>
    <nav className="min-h-0 flex-1 space-y-5 overflow-y-auto px-3 py-4" aria-label="Administration">
      {groups.map(({ title, items }) => {
        const allowed = items.filter((item) => permitted(role, item.access));
        if (!allowed.length) return null;
        return <div key={title} className="space-y-1">
          {!compact && <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{title}</p>}
          {allowed.map(({ label, path, icon: Icon }) => <NavLink key={path} to={path} onClick={close} end={path !== "/admin/notes"}
            aria-label={compact ? label : undefined} title={compact ? label : undefined}
            className={({ isActive }) => `flex items-center gap-3 rounded-lg px-2.5 py-2 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-400 ${isActive ? "bg-[#F59E0B] text-[#111827]" : "text-slate-300 hover:bg-white/10 hover:text-white"}`}>
            <Icon size={17} className="shrink-0" aria-hidden="true" />{!compact && label}
          </NavLink>)}
        </div>;
      })}
    </nav>
    <button className="flex shrink-0 items-center gap-3 border-t border-white/10 px-5 py-4 text-left text-sm text-slate-300 hover:bg-white/10"
      type="button" aria-label="Sign out" onClick={() => void signOut()}><LogOut size={16} className="shrink-0" />{!compact && "Sign out"}</button>
  </div>;
}

function CmsSearch() {
  const { role } = useCmsAccess();
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState("");
  const navigate = useNavigate();
  const choices = groups.flatMap((group) => group.items).filter((item) => permitted(role, item.access) && item.label.toLowerCase().includes(term.trim().toLowerCase())).slice(0, 9);
  return <Popover open={open} onOpenChange={setOpen}>
    <PopoverTrigger asChild><Button variant="outline" className="gap-2 sm:w-52 sm:justify-start" aria-label="Search CMS sections"><Search size={16} /><span className="hidden sm:inline">Search sections</span></Button></PopoverTrigger>
    <PopoverContent align="start" className="w-[min(21rem,calc(100vw-2rem))] space-y-2 p-3">
      <form onSubmit={(event) => { event.preventDefault(); if (choices[0]) { navigate(choices[0].path); setOpen(false); } }}>
        <Input autoFocus type="search" aria-label="Search CMS sections" placeholder="Find a section" value={term} onChange={(event) => setTerm(event.target.value)} />
      </form>
      {choices.length ? <nav className="grid" aria-label="Search results">
        {choices.map((item) => <Link key={item.path} to={item.path} onClick={() => setOpen(false)} className="flex items-center gap-2 rounded-md p-2 text-sm hover:bg-muted">
          <item.icon size={16} />{item.label}
        </Link>)}
      </nav> : <p className="p-2 text-sm text-muted-foreground">No matching sections.</p>}
    </PopoverContent>
  </Popover>;
}

function Notifications() {
  const { role } = useCmsAccess();
  const dashboard = useQuery({ queryKey: [...cmsMetricsKey, role], queryFn: () => getCmsMetrics(role), enabled: role !== "contributor", refetchInterval: 60_000 });
  const reviews = dashboard.data?.reviews || 0;
  const mail = dashboard.data?.unread_messages || 0;
  return <Popover>
    <PopoverTrigger asChild><Button size="icon" variant="ghost" className="relative" aria-label={`Notifications${reviews + mail ? `, ${reviews + mail} pending` : ""}`}>
      <Bell size={19} />{reviews + mail > 0 && <span className="absolute right-2 top-2 size-2 rounded-full bg-amber-500" />}
    </Button></PopoverTrigger>
    <PopoverContent align="end" className="space-y-2">
      <h2 className="font-semibold">Notifications</h2>
      {dashboard.isError ? <p className="text-sm text-muted-foreground">Notifications are temporarily unavailable.</p> : reviews + mail === 0
        ? <p className="text-sm text-muted-foreground">You’re all caught up.</p> : <>
          {reviews > 0 && <Link className="block rounded-md p-2 text-sm hover:bg-muted" to="/admin/notes?status=review">{reviews} {reviews === 1 ? "draft" : "drafts"} awaiting review</Link>}
          {mail > 0 && <Link className="block rounded-md p-2 text-sm hover:bg-muted" to="/admin/messages">{mail} unread {mail === 1 ? "message" : "messages"}</Link>}
        </>}
    </PopoverContent>
  </Popover>;
}

function AdminContent() {
  const { role } = useCmsAccess();
  const editor = (content: React.ReactNode) => permitted(role, "editor") ? content : <AccessDenied />;
  const superAdmin = (content: React.ReactNode) => permitted(role, "super_admin") ? content : <AccessDenied />;
  return <Routes>
    <Route index element={<Overview />} />
    <Route path="login" element={<Navigate to="/admin" replace />} />
    <Route path="articles" element={editor(<AdminArticles />)} />
    <Route path="jobs" element={editor(<AdminJobsSection key="jobs" kind="jobs" />)} />
    <Route path="internships" element={editor(<AdminJobsSection key="internships" kind="internships" />)} />
    <Route path="certificates" element={editor(<AdminCertificateTable isLoggedIn canDelete={role === "super_admin"} />)} />
    <Route path="notes" element={<NotesTable />} />
    <Route path="notes/new" element={<NoteEditor />} />
    <Route path="notes/edit/:id" element={<NoteEditor />} />
    {academics.map(([key]) => <Route key={key} path={`academic/${key}`} element={editor(<AcademicPage key={key} table={(key === "categories" ? "note_categories" : key) as AcademicTable} />)} />)}
    <Route path="media" element={<MediaLibrary />} />
    <Route path="messages" element={superAdmin(<Messages />)} />
    <Route path="users" element={superAdmin(<Users />)} />
    <Route path="activity" element={<ActivityLog />} />
    <Route path="analytics" element={superAdmin(<Reporting report="traffic" />)} />
    <Route path="analytics/popular" element={superAdmin(<Reporting report="popular" />)} />
    <Route path="analytics/downloads" element={superAdmin(<Reporting report="downloads" />)} />
    <Route path="analytics/job-clicks" element={superAdmin(<Reporting report="applies" />)} />
    <Route path="analytics/adsense" element={superAdmin(<Reporting report="ads" />)} />
    <Route path="settings" element={superAdmin(<Settings area="general" />)} />
    <Route path="settings/seo" element={superAdmin(<Settings area="seo" />)} />
    <Route path="settings/ads" element={superAdmin(<Settings area="ads" />)} />
    <Route path="settings/security" element={superAdmin(<Settings area="security" />)} />
    <Route path="*" element={<CmsEmpty title="CMS page not found" detail="Choose a section from the administration menu." />} />
  </Routes>;
}

function AccessDenied() {
  return <><CmsHeading title="Access restricted" /><CmsEmpty title="This section requires a different CMS role." /></>;
}

export default function CmsLayout() {
  const { email, role, signOut } = useCmsAccess();
  const { pathname } = useLocation();
  const [drawer, setDrawer] = useState(false);
  const [compact, setCompact] = useState(false);
  const [dark, setDark] = useState(() => localStorage.getItem("uyarcha_cms_theme") === "dark");
  useEffect(() => {
    const root = document.documentElement;
    const previouslyDark = root.classList.contains("dark");
    root.classList.add("cms-root");
    root.classList.toggle("dark", dark);
    localStorage.setItem("uyarcha_cms_theme", dark ? "dark" : "light");
    return () => { root.classList.remove("cms-root"); root.classList.toggle("dark", previouslyDark); };
  }, [dark]);

  const normalized = pathname.replace(/\/+$/, "");
  const active = groups.flatMap((group) => group.items).find((item) => item.path === normalized);
  const notesEditor = normalized.startsWith("/admin/notes/");
  const section = active?.label || (notesEditor ? "Notes" : "Dashboard");
  return <div className="flex min-h-screen min-w-0 bg-background text-foreground">
    <Seo title={`${section} | Uyarcha Admin`} noIndex />
    <a href="#cms-main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-2 focus:z-[70] focus:rounded-md focus:bg-card focus:p-3">Skip to content</a>
    <aside className={`sticky top-0 hidden h-dvh shrink-0 overflow-hidden lg:block ${compact ? "w-[68px]" : "w-[260px]"}`}>
      <Sidebar compact={compact} />
    </aside>
    <Sheet open={drawer} onOpenChange={setDrawer}>
      <SheetContent side="left" className="w-[min(290px,90vw)] border-0 bg-[#111827] p-0 text-white [&>button]:text-white">
        <SheetHeader className="sr-only"><SheetTitle>Administration navigation</SheetTitle><SheetDescription>Choose a CMS section</SheetDescription></SheetHeader>
        <Sidebar close={() => setDrawer(false)} />
      </SheetContent>
    </Sheet>
    <div className="min-w-0 flex-1">
      <header className="sticky top-0 z-30 flex h-[65px] items-center justify-between gap-2 border-b border-border bg-card px-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-2">
          <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open navigation" onClick={() => setDrawer(true)}><Menu size={20} /></Button>
          <Button variant="ghost" size="icon" className="hidden lg:inline-flex" aria-label={compact ? "Expand sidebar" : "Collapse sidebar"}
            onClick={() => setCompact(!compact)}>{compact ? <PanelLeftOpen size={19} /> : <PanelLeftClose size={19} />}</Button>
          <CmsSearch />
        </div>
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <Button variant="ghost" asChild><a href="/" target="_blank" rel="noopener noreferrer" aria-label="View website">
            <ExternalLink size={16} className="sm:mr-2" /><span className="hidden sm:inline">View website</span>
          </a></Button>
          <Notifications />
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button size="icon" variant="outline" aria-label="Administrator profile" className="rounded-full bg-secondary font-bold">
              {(email || "U").charAt(0).toUpperCase()}
            </Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-52">
              <DropdownMenuLabel><span className="block break-all">{email || "Uyarcha"}</span><span className="text-xs font-normal text-muted-foreground">{cmsRoleNames[role]}</span></DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => setDark(!dark)}>{dark ? <Sun size={15} className="mr-2" /> : <Moon size={15} className="mr-2" />}{dark ? "Light mode" : "Dark mode"}</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void signOut()}><LogOut size={15} className="mr-2" />Sign out</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>
      <main id="cms-main" className="mx-auto min-w-0 max-w-[1600px] px-4 pb-10 pt-5 sm:px-6 lg:px-8" tabIndex={-1}>
        <nav aria-label="Breadcrumb" className="mb-5 flex items-center gap-2 text-sm text-muted-foreground">
          <Link to="/admin" className="hover:text-foreground">Administration</Link><ChevronRight size={13} />
          {notesEditor ? <><Link to="/admin/notes" className="hover:text-foreground">Notes</Link><ChevronRight size={13} />
            <span aria-current="page">{normalized.endsWith("/new") ? "Upload" : "Edit"}</span></> : <span aria-current="page">{section}</span>}
        </nav>
        <AdminContent />
      </main>
    </div>
  </div>;
}
