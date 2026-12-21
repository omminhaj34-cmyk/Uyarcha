import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CmsConfirm, CmsEmpty, CmsError, CmsField, CmsHeading, CmsLoading, CmsPager, cmsInput, cmsPanel, type ConfirmDetails } from "@/components/cms/CmsControls";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cmsRoleNames, useCmsAccess, type CmsRole } from "@/lib/cmsAccess";
import { cmsDate, cmsPageSize, listActivity } from "@/lib/cmsApi";
import { refreshCmsOverview } from "@/lib/cmsQueryKeys";
import {
  DEFAULT_ARTICLE_AUTHOR,
  DEFAULT_CERTIFICATES_LABEL,
  DEFAULT_CERTIFICATES_VISIBLE,
  DEFAULT_JOBS_LABEL,
  DEFAULT_SITE_TAGLINE,
} from "@/lib/siteConfig";
import { type StudySettings } from "@/lib/study";
import { getStudySettings, requireData, requireRpcData, studySettingsKey } from "@/lib/studyApi";
import { supabase } from "@/lib/supabase";

type MessageStatus = "unread" | "read" | "archived";
interface Message {
  id: string; name: string; email: string; subject: string; message: string; status: MessageStatus;
  delivery: "pending" | "sent" | "failed"; created_at: string;
}

export function Messages() {
  const [page, setPage] = useState(0);
  const [status, setStatus] = useState<MessageStatus | "all">("all");
  const [open, setOpen] = useState<Message | null>(null);
  const client = useQueryClient();
  const inbox = useQuery({
    queryKey: ["cms-inbox", page, status],
    queryFn: async () => {
      let query = supabase.from("contact_messages").select("*");
      if (status !== "all") query = query.eq("status", status);
      return requireData(await query.order("created_at", { ascending: false }).order("id")
        .range(page * cmsPageSize, (page + 1) * cmsPageSize).returns<Message[]>());
    },
  });
  const update = useMutation({
    mutationFn: async (next: MessageStatus) => requireData(await supabase.from("contact_messages")
      .update({ status: next }).eq("id", open.id).select("*").single<Message>()),
    onSuccess: (record) => {
      setOpen(record);
      void client.invalidateQueries({ queryKey: ["cms-inbox"] });
      refreshCmsOverview(client);
      toast.success("Message updated");
    },
  });
  return <div className="space-y-5">
    <CmsHeading title="Contact messages" description="Messages submitted through the public contact form." />
    <CmsField label="Inbox filter" className="max-w-56"><select className={cmsInput} value={status} onChange={(event) => { setStatus(event.target.value as typeof status); setPage(0); }}>
      <option value="all">All messages</option><option value="unread">Unread</option><option value="read">Read</option><option value="archived">Archived</option>
    </select></CmsField>
    {inbox.isPending ? <CmsLoading /> : inbox.isError ? <CmsError error={inbox.error} retry={() => inbox.refetch()} /> : !inbox.data.length ? <CmsEmpty title="No messages in this view" /> : (
      <ul className={`${cmsPanel} divide-y divide-border`}>
        {inbox.data.slice(0, cmsPageSize).map((item) => <li key={item.id}>
          <button type="button" className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3 text-left hover:bg-muted/30"
            onClick={() => { update.reset(); setOpen(item); }}>
            <span className="min-w-0 break-words"><span className="block font-medium">{item.subject}</span><span className="text-sm text-muted-foreground">{item.name}</span></span>
            <span className="flex items-center gap-2 text-xs text-muted-foreground">{cmsDate(item.created_at)} <Badge variant={item.status === "unread" ? "default" : "secondary"}>{item.status}</Badge></span>
          </button>
        </li>)}
      </ul>
    )}
    <CmsPager page={page} hasNext={(inbox.data?.length ?? 0) > cmsPageSize} setPage={setPage} />
    <Dialog open={Boolean(open)} onOpenChange={(next) => { if (!next) setOpen(null); }}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader><DialogTitle>{open?.subject}</DialogTitle>
          <DialogDescription>{open && `${open.name} · ${open.email} · ${cmsDate(open.created_at)}`}</DialogDescription></DialogHeader>
        <p className="whitespace-pre-wrap break-words text-sm">{open?.message}</p>
        <p className="text-xs text-muted-foreground">Email delivery {open?.delivery}</p>
        {update.error && <CmsError error={update.error} />}
        {open && <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={update.isPending} onClick={() => update.mutate(open.status === "unread" ? "read" : "unread")}>{open.status === "unread" ? "Mark read" : "Mark unread"}</Button>
          {open.status !== "archived" && <Button variant="outline" disabled={update.isPending} onClick={() => update.mutate("archived")}>Archive</Button>}
          <Button asChild><a href={`mailto:${encodeURIComponent(open.email).replace("%40", "@")}?subject=${encodeURIComponent(`Re: ${open.subject}`)}`}>Reply by email</a></Button>
        </div>}
      </DialogContent>
    </Dialog>
  </div>;
}

interface UserRow { id: string; email: string | null; cms_role: CmsRole | null; created_at: string }

export function Users() {
  const access = useCmsAccess();
  const client = useQueryClient();
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState("");
  const [confirm, setConfirm] = useState<ConfirmDetails | null>(null);
  const users = useQuery({
    queryKey: ["cms-users", page, search], queryFn: async () => requireRpcData<UserRow[]>(await supabase.rpc("cms_users", {
      p_search: search, p_offset: page * cmsPageSize,
    })),
  });
  const edit = useMutation({
    mutationFn: async ({ id, role }: { id: string; role: CmsRole | null }) => requireData(await supabase.rpc("cms_set_role", { p_id: id, p_role: role })),
    onSuccess: () => { void client.invalidateQueries({ queryKey: ["cms-users"] }); void client.invalidateQueries({ queryKey: ["cms-activity"] }); toast.success("CMS access updated"); },
    onError: (error) => toast.error(error.message),
  });
  return <div className="space-y-5">
    <CmsHeading title="User management" description="Set CMS roles for accounts created in Supabase Auth." />
    <CmsField label="Find an account" className="max-w-sm"><Input type="search" value={search} placeholder="Search by email" onChange={(event) => { setSearch(event.target.value); setPage(0); }} /></CmsField>
    {users.isPending ? <CmsLoading /> : users.isError ? <CmsError error={users.error} retry={() => users.refetch()} /> : !users.data.length ? <CmsEmpty title="No accounts match" /> : (
      <div className={`${cmsPanel} overflow-x-auto`}><table className="w-full text-left text-sm">
        <thead className="border-b bg-muted/60 text-muted-foreground"><tr>{["Account", "Created", "CMS role"].map((label) => <th key={label} scope="col" className="p-4">{label}</th>)}</tr></thead>
        <tbody className="divide-y">{users.data.slice(0, cmsPageSize).map((user) => <tr key={user.id}>
          <th scope="row" className="min-w-48 p-4 font-medium">{user.email || user.id}{user.id === access.id && <span className="ml-2 text-xs text-muted-foreground">(you)</span>}</th>
          <td className="whitespace-nowrap p-4">{cmsDate(user.created_at)}</td>
          <td className="min-w-40 p-4"><select aria-label={`CMS role for ${user.email || user.id}`} value={user.cms_role || ""} className={cmsInput}
            disabled={user.id === access.id || edit.isPending} onChange={(event) => {
              const role = (event.target.value || null) as CmsRole | null;
              setConfirm({ title: "Change CMS access?", label: "Update access", description: `${user.email || user.id} will have ${role ? cmsRoleNames[role] : "no CMS access"}.`,
                run: () => edit.mutate({ id: user.id, role }), dangerous: !role });
            }}>
            <option value="">No CMS access</option>
            {Object.entries(cmsRoleNames).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select></td>
        </tr>)}</tbody>
      </table></div>
    )}
    <CmsPager page={page} hasNext={(users.data?.length ?? 0) > cmsPageSize} setPage={setPage} />
    <CmsConfirm details={confirm} close={() => setConfirm(null)} />
  </div>;
}

export function ActivityLog() {
  const [page, setPage] = useState(0);
  const activity = useQuery({ queryKey: ["cms-activity", page], queryFn: () => listActivity(page) });
  return <div className="space-y-5">
    <CmsHeading title="Activity logs" description="Changes made in the CMS." />
    {activity.isPending ? <CmsLoading /> : activity.isError ? <CmsError error={activity.error} retry={() => activity.refetch()} /> : !activity.data.length ? <CmsEmpty title="No activity yet" /> : (
      <div className={`${cmsPanel} overflow-x-auto`}><table className="w-full text-left text-sm">
        <thead className="border-b bg-muted/60 text-muted-foreground"><tr>{["Action", "Area", "Record", "Actor", "Time"].map((label) => <th key={label} scope="col" className="p-4">{label}</th>)}</tr></thead>
        <tbody className="divide-y">{activity.data.slice(0, cmsPageSize).map((item) => <tr key={item.id}>
          <th scope="row" className="p-4 font-medium capitalize">{item.action}</th><td className="p-4 capitalize">{item.entity.replace(/_/g, " ")}</td>
          <td className="p-4">{item.label || item.entity_id}</td><td className="p-4 font-mono text-xs">{item.actor_id || "System"}</td>
          <td className="whitespace-nowrap p-4">{new Date(item.created_at).toLocaleString()}</td>
        </tr>)}</tbody>
      </table></div>
    )}
    <CmsPager page={page} hasNext={(activity.data?.length ?? 0) > cmsPageSize} setPage={setPage} />
  </div>;
}

type SettingsArea = "general" | "seo" | "ads" | "security";
const settingsTitles = { general: "General settings", seo: "SEO settings", ads: "Advertising settings", security: "Security settings" };

function SettingsForm({ source, area }: { source: StudySettings; area: Exclude<SettingsArea, "security"> }) {
  const client = useQueryClient();
  const [settings, setSettings] = useState(source);
  const update = useMutation({
    mutationFn: async () => {
      const changes: Record<Exclude<SettingsArea, "security">, Partial<StudySettings>> = {
        general: {
          notes_heading: settings.notes_heading.trim(),
          notes_intro: settings.notes_intro.trim(),
          footer_tagline: (settings.footer_tagline ?? DEFAULT_SITE_TAGLINE).trim(),
          jobs_label: (settings.jobs_label ?? DEFAULT_JOBS_LABEL).trim(),
          certificates_badge_label: (settings.certificates_badge_label ?? DEFAULT_CERTIFICATES_LABEL).trim(),
        },
        seo: {
          notes_index_enabled: settings.notes_index_enabled,
          certificates_visible: settings.certificates_visible ?? DEFAULT_CERTIFICATES_VISIBLE,
          default_author: (settings.default_author ?? DEFAULT_ARTICLE_AUTHOR).trim(),
        },
        ads: { ads_enabled: settings.ads_enabled },
      };
      return requireData(await supabase.from("site_settings").update(changes[area]).eq("id", 1).select("*").single<StudySettings>());
    },
    onSuccess: (value) => {
      client.setQueryData(studySettingsKey, value);
      void client.invalidateQueries({ queryKey: ["cms-activity"] });
      toast.success("Settings saved");
    },
  });
  return <form className={`${cmsPanel} max-w-2xl space-y-4 p-5`} onSubmit={(event) => { event.preventDefault(); update.mutate(); }}>
    {area === "general" && <>
      <CmsField label="Notes landing page title"><Input required maxLength={90} value={settings.notes_heading} onChange={(event) => setSettings({ ...settings, notes_heading: event.target.value })} /></CmsField>
      <CmsField label="Notes landing page description"><Textarea required maxLength={300} value={settings.notes_intro} onChange={(event) => setSettings({ ...settings, notes_intro: event.target.value })} /></CmsField>
      <CmsField label="Site tagline"><Textarea required minLength={10} maxLength={320} value={settings.footer_tagline ?? DEFAULT_SITE_TAGLINE} onChange={(event) => setSettings({ ...settings, footer_tagline: event.target.value })} /></CmsField>
      <CmsField label="Jobs listing label"><Input required maxLength={40} value={settings.jobs_label ?? DEFAULT_JOBS_LABEL} onChange={(event) => setSettings({ ...settings, jobs_label: event.target.value })} /></CmsField>
      <CmsField label="Certificates badge label"><Input required maxLength={60} value={settings.certificates_badge_label ?? DEFAULT_CERTIFICATES_LABEL} onChange={(event) => setSettings({ ...settings, certificates_badge_label: event.target.value })} /></CmsField>
    </>}
    {area === "seo" && <>
      <label className="flex items-start gap-2 text-sm"><input className="mt-0.5" type="checkbox" checked={settings.notes_index_enabled}
        onChange={(event) => setSettings({ ...settings, notes_index_enabled: event.target.checked })} /> Allow search engines to index the Notes portal</label>
      <label className="flex items-start gap-2 text-sm"><input className="mt-0.5" type="checkbox" checked={settings.certificates_visible ?? DEFAULT_CERTIFICATES_VISIBLE}
        onChange={(event) => setSettings({ ...settings, certificates_visible: event.target.checked })} /> Show public Certificates page (uncheck to hide with noindex)</label>
      <CmsField label="Default article author"><Input required minLength={2} maxLength={120} value={settings.default_author ?? DEFAULT_ARTICLE_AUTHOR} onChange={(event) => setSettings({ ...settings, default_author: event.target.value })} /></CmsField>
      <p className="text-sm text-muted-foreground">Each resource also has its own indexing and canonical settings.</p>
    </>}
    {area === "ads" && <>
      <label className="flex items-start gap-2 text-sm"><input className="mt-0.5" type="checkbox" checked={settings.ads_enabled}
        onChange={(event) => setSettings({ ...settings, ads_enabled: event.target.checked })} /> Load the verified AdSense tag on public pages</label>
      <p className="text-sm text-muted-foreground">Notes pages read this setting on request. Other public pages use it at the next Cloudflare build. Auto Ads placement is managed in AdSense.</p>
    </>}
    {update.error && <CmsError error={update.error} />}
    <Button type="submit" disabled={update.isPending}>{update.isPending ? "Saving…" : "Save settings"}</Button>
  </form>;
}

export function Settings({ area }: { area: SettingsArea }) {
  const settings = useQuery({ queryKey: studySettingsKey, queryFn: getStudySettings, enabled: area !== "security" });
  if (area === "security") return <div className="space-y-5"><CmsHeading title={settingsTitles.security} />
    <p className={`${cmsPanel} max-w-2xl p-5 text-sm text-muted-foreground`}>CMS access requires Supabase Auth and an authenticator code. Account roles are managed under User management.</p>
  </div>;
  return <div className="space-y-5"><CmsHeading title={settingsTitles[area]} />
    {settings.isPending ? <CmsLoading /> : settings.isError ? <CmsError error={settings.error} retry={() => settings.refetch()} /> : (
      <SettingsForm key={area} source={settings.data} area={area} />
    )}
  </div>;
}
