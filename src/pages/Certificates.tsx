import { useState, useMemo } from "react";
import { Link, useLocation } from "react-router-dom";
import Layout from "@/components/Layout";
import CertificateCard from "@/components/CertificateCard";
import Seo from "@/components/Seo";
import { useCertificates } from "@/hooks/useCertificates";
import { useSearchResultAnchor } from "@/hooks/useSearchResultAnchor";
import { dedupeCertificates } from "@/lib/certificates";
import { publicPages } from "@/lib/seo";
import { DEFAULT_CERTIFICATES_LABEL, DEFAULT_CERTIFICATES_VISIBLE } from "@/lib/siteConfig";
import { useStudySettings } from "@/lib/studyApi";
import { Loader2, Award, Sparkles } from "lucide-react";
import ErrorFallback from "@/components/ErrorFallback";
import type { Certificate } from "@/types/certificate";

type CertificateFilter = "all" | "free" | "paid";

const Certificates = () => {
  const { hash } = useLocation();
  const directResult = hash.startsWith("#certificate-");
  const { data: rawCertificates = [], isLoading, error, refetch } = useCertificates(directResult);
  const { data: settings } = useStudySettings();
  const badgeLabel = settings?.certificates_badge_label?.trim() || DEFAULT_CERTIFICATES_LABEL;
  const isVisible = settings?.certificates_visible ?? DEFAULT_CERTIFICATES_VISIBLE;
  const certificates = useMemo(() => dedupeCertificates(rawCertificates), [rawCertificates]);
  const [filter, setFilter] = useState<CertificateFilter>("all");

  const filteredCertificates = useMemo(() => {
    if (filter === "all") return certificates;
    return certificates.filter((cert) => {
      const type = cert.pricing_type || "free";
      return type === filter;
    });
  }, [certificates, filter]);
  useSearchResultAnchor(directResult ? hash : "", filteredCertificates.some((item) => hash === `#certificate-${item.id}`));

  const counts = useMemo(() => {
    return {
      all: certificates.length,
      free: certificates.filter((c) => (c.pricing_type || "free") === "free").length,
      paid: certificates.filter((c) => c.pricing_type === "paid").length,
    };
  }, [certificates]);

  if (!isVisible) {
    return (
      <Layout>
        <Seo path="/certificates/" {...publicPages["/certificates/"]} noIndex />
        <div className="container py-16 md:py-24 max-w-3xl space-y-5">
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-foreground">
            Certifications section is currently unavailable
          </h1>
          <p className="text-muted-foreground leading-relaxed">
            This showcase is temporarily hidden while credentials are being updated. You can explore our technical articles, open jobs, or study resources in the meantime.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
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

  return (
    <Layout>
      <Seo path="/certificates/" {...publicPages["/certificates/"]} noIndex={false} />
      <div className="container py-12 md:py-16 animate-fade-in max-w-6xl min-h-screen">
        {/* Header */}
        <div className="flex flex-col gap-4 mb-10 max-w-2xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-accent/10 text-accent font-bold text-xs w-fit">
            <Sparkles size={13} />
            <span>{badgeLabel}</span>
          </div>
          <h1 className="font-display text-4xl sm:text-5xl font-black tracking-tight text-foreground">
            Certifications & Achievements
          </h1>
          <p className="text-base sm:text-lg text-muted-foreground font-medium leading-relaxed">
            Professional certifications and recognized milestones in continuous learning, software engineering, and technical development.
          </p>
        </div>

        {/* Filter Navigation */}
        <div className="flex items-center gap-2 mb-10 overflow-x-auto pb-2 border-b border-border/60">
          {(
            [
              { id: "all", label: "All Certificates", count: counts.all },
              { id: "free", label: "Free", count: counts.free },
              { id: "paid", label: "Paid", count: counts.paid },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-4 py-2 rounded-xl text-sm font-bold transition-all flex items-center gap-2 shrink-0 ${
                filter === tab.id
                  ? "bg-foreground text-background shadow-sm"
                  : "bg-secondary text-muted-foreground hover:text-foreground hover:bg-secondary/80"
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`text-xs px-2 py-0.5 rounded-full font-bold ${
                  filter === tab.id
                    ? "bg-background/20 text-background"
                    : "bg-background text-muted-foreground"
                }`}
              >
                {tab.count}
              </span>
            </button>
          ))}
        </div>

        {/* Content */}
        {isLoading ? (
          <div className="flex flex-col items-center justify-center py-24 text-muted-foreground gap-3">
            <Loader2 className="w-8 h-8 animate-spin text-accent" />
            <span className="text-sm font-semibold">Loading certificates...</span>
          </div>
        ) : error ? (
          <ErrorFallback message="Failed to load certificates." onRetry={refetch} />
        ) : filteredCertificates.length === 0 ? (
          <div className="py-20 px-6 text-center border border-dashed border-border rounded-2xl bg-card/50 flex flex-col items-center justify-center gap-3">
            <div className="w-12 h-12 rounded-full bg-secondary flex items-center justify-center text-muted-foreground">
              <Award size={24} />
            </div>
            <h3 className="font-display text-lg font-bold text-foreground">
              {filter === "all"
                ? "No certificates found"
                : `No ${filter} certificates available`}
            </h3>
            <p className="text-sm text-muted-foreground max-w-md">
              {filter === "all"
                ? "Check back soon for upcoming course completions and credentials."
                : `There are currently no certificates in the ${filter} tier. Switch back to "All" to browse other credentials.`}
            </p>
            {filter !== "all" && (
              <button
                type="button"
                onClick={() => setFilter("all")}
                className="mt-2 text-xs font-bold text-accent hover:underline"
              >
                View all certificates
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-8">
            {filteredCertificates.map((cert: Certificate) => (
              <CertificateCard
                id={cert.id}
                key={cert.id}
                title={cert.title}
                issuer={cert.issuer || "Unknown"}
                date={cert.issue_date || cert.created_at}
                verify_url={cert.verify_url}
                image={cert.image}
                description={cert.description}
                pricing_type={cert.pricing_type || "free"}
                price={cert.price}
                currency={cert.currency || "INR"}
              />
            ))}
          </div>
        )}
      </div>
    </Layout>
  );
};

export default Certificates;
