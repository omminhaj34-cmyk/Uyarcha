import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  ArrowUpRight,
  Award,
  BookOpen,
  BriefcaseBusiness,
  CalendarClock,
  FileText,
  Plus,
} from "lucide-react";
import { Link } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import {
  CmsEmpty,
  CmsError,
  CmsHeading,
  CmsLoading,
  cmsPanel,
} from "@/components/cms/CmsControls";

import { Button } from "@/components/ui/button";
import { useCmsAccess } from "@/lib/cmsAccess";
import {
  cmsDate,
  getCmsMetrics,
  listActivity,
} from "@/lib/cmsApi";

import { cmsMetricsKey } from "@/lib/cmsQueryKeys";

import {
  externalReportingKey,
  internalReportingKey,
  getCmsAnalytics,
  getExternalReporting,
  type RankedItem,
} from "@/lib/cmsReporting";

const amber = "#F59E0B";

const tooltip = {
  backgroundColor: "hsl(var(--card))",
  color: "hsl(var(--foreground))",
  borderColor: "hsl(var(--border))",
  borderRadius: 8,
};

// --------------------------------------------------
// Analytics Chart
// --------------------------------------------------

function Chart({
  data,
  tracks,
}: {
  data: Array<{ date: string }>;
  tracks: Array<{
    key: string;
    label: string;
    color: string;
  }>;
}) {
  return (
    <div
      className="h-56 w-full min-w-0"
      role="img"
      aria-label={`30-day chart for ${tracks
        .map((item) => item.label)
        .join(", ")}`}
    >
      <ResponsiveContainer width="100%" height="100%">
        <LineChart
          data={data}
          margin={{
            top: 10,
            left: -18,
            right: 12,
            bottom: 4,
          }}
        >
          <CartesianGrid
            vertical={false}
            strokeDasharray="4 4"
            stroke="hsl(var(--border))"
          />

          <XAxis
            dataKey="date"
            tickFormatter={(value) => value.slice(5)}
            axisLine={false}
            tickLine={false}
            minTickGap={24}
            fontSize={11}
          />

          <YAxis
            allowDecimals={false}
            axisLine={false}
            tickLine={false}
            fontSize={11}
          />

          <Tooltip contentStyle={tooltip} />

          {tracks.map((item) => (
            <Line
              key={item.key}
              type="monotone"
              dataKey={item.key}
              name={item.label}
              stroke={item.color}
              dot={false}
              strokeWidth={2}
              isAnimationActive={false}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

// --------------------------------------------------
// Ranked Analytics Items
// --------------------------------------------------

function Ranked({
  heading,
  data,
}: {
  heading: string;
  data: RankedItem[];
}) {
  return (
    <section className={`${cmsPanel} min-w-0 p-5`}>
      <h2 className="mb-3 font-semibold">{heading}</h2>

      {data.length === 0 ? (
        <p className="py-5 text-sm text-muted-foreground">
          No activity recorded for this report.
        </p>
      ) : (
        <ol className="divide-y divide-border">
          {data.map(({ id, title, count }, index) => (
            <li
              key={id || index}
              className="flex items-start justify-between gap-3 py-2.5 text-sm"
            >
              <span className="break-all">{title}</span>

              <span className="font-semibold tabular-nums">
                {count.toLocaleString()}
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

// --------------------------------------------------
// Secure External Analytics Query
// --------------------------------------------------

function useExternal(enabled = true) {
  const { id, role } = useCmsAccess();

  return useQuery({
    queryKey: externalReportingKey(id, role),
    queryFn: getExternalReporting,
    enabled: enabled && role === "super_admin",
    staleTime: 5 * 60_000,
    gcTime: 0,
    retry: false,
  });
}

// --------------------------------------------------
// Website Traffic Panel
// --------------------------------------------------

function TrafficPanel({
  expanded = false,
}: {
  expanded?: boolean;
}) {
  const { role } = useCmsAccess();
  const report = useExternal();
  const traffic = report.data?.analytics;

  if (role !== "super_admin") {
    return (
      <CmsEmpty
        title="Access restricted"
        detail="Website traffic reports require Super Admin access."
      />
    );
  }

  return (
    <div className="min-w-0 space-y-4">
      <section className={`${cmsPanel} min-w-0 space-y-4 p-5`}>
        <div>
          <h2 className="font-semibold">Website traffic</h2>

          <p className="text-xs text-muted-foreground">
            Google Analytics · Last 30 days
          </p>
        </div>

        {report.isPending ? (
          <CmsLoading />
        ) : report.error ? (
          <CmsError
            error={report.error}
            retry={() => report.refetch()}
          />
        ) : traffic?.state === "ready" ? (
          <>
            <dl className="grid grid-cols-3 gap-3">
              {[
                ["Total visitors", traffic.users],
                ["Active users", traffic.activeUsers],
                ["Page views", traffic.views],
              ].map(([label, count]) => (
                <div key={label}>
                  <dt className="text-xs text-muted-foreground">
                    {label}
                  </dt>

                  <dd className="text-xl font-bold tabular-nums">
                    {count.toLocaleString()}
                  </dd>
                </div>
              ))}
            </dl>

            {traffic.daily.length ? (
              <Chart
                data={traffic.daily}
                tracks={[
                  {
                    key: "views",
                    label: "Page views",
                    color: amber,
                  },
                ]}
              />
            ) : (
              <p className="py-5 text-sm text-muted-foreground">
                Google Analytics has no data in this date range.
              </p>
            )}
          </>
        ) : (
          <div className="flex min-h-40 flex-col justify-center gap-1 rounded-lg bg-muted/40 p-4">
            <p className="font-medium">
              {traffic?.state === "error"
                ? "Google Analytics could not load"
                : "Integration required"}
            </p>

            <p className="text-sm text-muted-foreground">
              Connect the GA4 property and service account to load
              traffic reports.
            </p>
          </div>
        )}
      </section>

      {expanded && traffic?.state === "ready" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Ranked
            heading="Traffic sources"
            data={traffic.sources}
          />

          <Ranked
            heading="Popular pages"
            data={traffic.pages}
          />
        </div>
      )}
    </div>
  );
}

// --------------------------------------------------
// CMS Dashboard Overview
// --------------------------------------------------

export function Overview() {
  const { role } = useCmsAccess();

  const metrics = useQuery({
    queryKey: [...cmsMetricsKey, role],
    queryFn: () => getCmsMetrics(role),
  });

  const history = useQuery({
    queryKey: ["cms-activity", 0],
    queryFn: () => listActivity(0),
  });

  const values = metrics.data;

  const content = values
    ? [
        ...(role === "contributor"
          ? []
          : [
              {
                name: "Articles",
                count: values.articles,
              },
              {
                name: "Jobs",
                count: values.jobs,
              },
              {
                name: "Internships",
                count: values.internships,
              },
              {
                name: "Certificates",
                count: values.certificates,
              },
            ]),
        {
          name: "Notes",
          count: values.notes,
        },
      ]
    : [];

  const cards = values
    ? [
        ...(role === "contributor"
          ? []
          : [
              {
                label: "Total jobs",
                value: values.jobs,
                icon: BriefcaseBusiness,
              },
              {
                label: "Certificates",
                value: values.certificates,
                icon: Award,
              },
            ]),
        {
          label: "Total notes",
          value: values.notes,
          icon: BookOpen,
        },
        {
          label: "Published notes",
          value: values.published,
          icon: FileText,
        },
        {
          label: "Note drafts",
          value: values.drafts,
          icon: Activity,
        },
        {
          label: "Scheduled notes",
          value: values.scheduled,
          icon: CalendarClock,
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      <CmsHeading
        title="Dashboard"
        description={
          role === "contributor"
            ? "Your drafts, published resources, and recent activity."
            : "Content, study resources, and recent activity across Uyarcha."
        }
        action={
          <Button asChild>
            <Link to="/admin/notes/new">
              <Plus size={16} className="mr-2" />
              Add note
            </Link>
          </Button>
        }
      />

      {metrics.isPending ? (
        <CmsLoading />
      ) : metrics.isError ? (
        <CmsError
          error={metrics.error}
          retry={() => metrics.refetch()}
        />
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 2xl:grid-cols-6">
            {cards.map(({ label, value, icon: Icon }) => (
              <div
                key={label}
                className={`${cmsPanel} p-4`}
              >
                <dt className="flex items-center justify-between gap-2 text-sm font-medium text-muted-foreground">
                  {label}

                  <Icon
                    size={17}
                    aria-hidden="true"
                    className="text-amber-600 dark:text-amber-400"
                  />
                </dt>

                <dd className="mt-3 text-3xl font-bold tracking-tight tabular-nums">
                  {value?.toLocaleString()}
                </dd>
              </div>
            ))}
          </dl>

          <div
            className={`grid gap-4 ${
              role === "super_admin"
                ? "xl:grid-cols-[1.2fr_1fr]"
                : ""
            }`}
          >
            {role === "super_admin" && <TrafficPanel />}

            <section className={`${cmsPanel} min-w-0 space-y-3 p-5`}>
              <h2 className="font-semibold">
                Content distribution
              </h2>

              {content.some((item) => item.count > 0) ? (
                <div
                  className="h-52"
                  role="img"
                  aria-label={content
                    .map((item) => `${item.name} ${item.count}`)
                    .join(", ")}
                >
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      layout="vertical"
                      data={content}
                      margin={{
                        top: 5,
                        left: 10,
                        right: 15,
                      }}
                    >
                      <XAxis
                        type="number"
                        allowDecimals={false}
                        axisLine={false}
                        tickLine={false}
                        fontSize={11}
                      />

                      <YAxis
                        type="category"
                        dataKey="name"
                        width={70}
                        axisLine={false}
                        tickLine={false}
                        fontSize={11}
                      />

                      <Tooltip
                        cursor={false}
                        contentStyle={tooltip}
                      />

                      <Bar
                        dataKey="count"
                        name="Records"
                        fill={amber}
                        radius={[0, 4, 4, 0]}
                        isAnimationActive={false}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p className="py-10 text-sm text-muted-foreground">
                  Content counts will appear when records are added.
                </p>
              )}
            </section>
          </div>
        </>
      )}

      <div className="grid gap-4 xl:grid-cols-[minmax(250px,.7fr)_1.3fr]">
        <section className={`${cmsPanel} space-y-3 p-5`}>
          <h2 className="font-semibold">Quick actions</h2>

          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <Link to="/admin/notes/new">
                <Plus size={15} className="mr-1" />
                Note
              </Link>
            </Button>

            {role !== "contributor" && (
              <>
                <Button asChild variant="outline">
                  <Link to="/admin/jobs?new=1">
                    <Plus size={15} className="mr-1" />
                    Job
                  </Link>
                </Button>

                <Button asChild variant="outline">
                  <Link to="/admin/articles?new=1">
                    <Plus size={15} className="mr-1" />
                    Article
                  </Link>
                </Button>
              </>
            )}
          </div>
        </section>

        <section className={`${cmsPanel} min-w-0 space-y-3 p-5`}>
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-semibold">Recent activity</h2>

            <Link
              className="inline-flex items-center gap-1 text-sm font-medium hover:underline"
              to="/admin/activity"
            >
              View activity
              <ArrowUpRight size={13} />
            </Link>
          </div>

          {history.isPending ? (
            <CmsLoading />
          ) : history.isError ? (
            <CmsError error={history.error} />
          ) : history.data.length ? (
            <ul className="divide-y divide-border">
              {history.data.slice(0, 5).map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap justify-between gap-2 py-2.5 text-sm"
                >
                  <span>
                    <span className="font-medium capitalize">
                      {item.action}
                    </span>

                    {" · "}

                    {item.label ||
                      item.entity.replace(/_/g, " ")}
                  </span>

                  <span className="text-muted-foreground">
                    {cmsDate(item.created_at)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              No CMS activity yet.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}

// --------------------------------------------------
// CMS Analytics Reporting
// --------------------------------------------------

type ReportType =
  | "traffic"
  | "popular"
  | "downloads"
  | "applies"
  | "ads";

export default function Reporting({
  report,
}: {
  report: ReportType;
}) {
  const { id, role } = useCmsAccess();

  const internal = useQuery({
    queryKey: internalReportingKey(id, role),
    queryFn: getCmsAnalytics,
    enabled:
      role === "super_admin" &&
      !["traffic", "ads"].includes(report),
    gcTime: 0,
    retry: false,
  });

  const external = useExternal(report === "ads");

  // Additional component-level authorization protection.
  if (role !== "super_admin") {
    return (
      <div className="space-y-5">
        <CmsHeading title="Access restricted" />

        <CmsEmpty
          title="Super Admin access required"
          detail="Your current CMS role cannot access analytics reports."
        />
      </div>
    );
  }

  // Website Traffic Report
  if (report === "traffic") {
    return (
      <div className="space-y-5">
        <CmsHeading title="Website traffic" />

        <TrafficPanel expanded />
      </div>
    );
  }

  // Google AdSense Report
  if (report === "ads") {
    const ads = external.data?.ads;

    return (
      <div className="space-y-5">
        <CmsHeading
          title="AdSense revenue"
          description="AdSense Management API · Last 30 days"
        />

        {external.isPending ? (
          <CmsLoading />
        ) : external.error ? (
          <CmsError
            error={external.error}
            retry={() => external.refetch()}
          />
        ) : ads?.state === "ready" ? (
          <dl className={`${cmsPanel} grid gap-3 p-5 sm:grid-cols-2`}>
            <div>
              <dt className="text-sm text-muted-foreground">
                Ad impressions
              </dt>

              <dd className="text-2xl font-bold">
                {ads.impressions.toLocaleString()}
              </dd>
            </div>

            <div>
              <dt className="text-sm text-muted-foreground">
                Estimated revenue
              </dt>

              <dd className="text-2xl font-bold">
                {ads.currency
                  ? new Intl.NumberFormat(undefined, {
                      style: "currency",
                      currency: ads.currency,
                    }).format(ads.revenue)
                  : ads.revenue.toLocaleString()}
              </dd>
            </div>
          </dl>
        ) : (
          <CmsEmpty
            title={
              ads?.state === "error"
                ? "AdSense could not load"
                : "Integration required"
            }
            detail="Connect your AdSense account and OAuth credentials to load revenue reports."
          />
        )}
      </div>
    );
  }

  // Internal Analytics Reports
  const headings = {
    popular: "Popular content",
    downloads: "Historical note downloads",
    applies: "Job apply clicks",
  };

  return (
    <div className="space-y-5">
      <CmsHeading
        title={headings[report]}
        description="Activity recorded on Uyarcha"
      />

      {internal.isPending ? (
        <CmsLoading />
      ) : internal.isError ? (
        <CmsError
          error={internal.error}
          retry={() => internal.refetch()}
        />
      ) : !internal.data ? (
        <CmsEmpty
          title="No analytics data available"
          detail="Analytics reports will appear when activity is recorded."
        />
      ) : (
        <>
          {report !== "popular" && (
            <section className={`${cmsPanel} p-5`}>
              <h2 className="mb-3 font-semibold">
                Last 30 days
              </h2>

              <Chart
                data={internal.data.timeline}
                tracks={[
                  {
                    key: report,
                    label: headings[report],
                    color: amber,
                  },
                ]}
              />
            </section>
          )}

          <div className="grid gap-4 lg:grid-cols-2">
            {report !== "applies" && (
              <Ranked
                heading="Most downloaded notes · All time"
                data={internal.data.notes}
              />
            )}

            {report === "popular" && (
              <>
                <Ranked
                  heading="Popular subjects · Last 30 days"
                  data={internal.data.subjects}
                />

                <Ranked
                  heading="Certificate clicks · Last 30 days"
                  data={internal.data.certificates}
                />
              </>
            )}

            {report === "applies" && (
              <Ranked
                heading="Most clicked jobs · Last 30 days"
                data={internal.data.jobs}
              />
            )}
          </div>
        </>
      )}
    </div>
  );
}