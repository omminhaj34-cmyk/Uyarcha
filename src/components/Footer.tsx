import { Link, useMatch } from "react-router-dom";
import { Facebook, Instagram, Youtube } from "lucide-react";
import { reopenCookieConsent } from "@/lib/cookieConsent";
import { pageAllowsAdSense } from "@/lib/seo";
import { DEFAULT_SITE_TAGLINE, FOOTER_QUICK_LINKS, SOCIAL_LINKS, type SocialLinkItem } from "@/lib/siteConfig";

const XIcon = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
  </svg>
);

const SOCIAL_ICONS: Record<SocialLinkItem["id"], React.ComponentType<{ className?: string }>> = {
  facebook: Facebook,
  x: XIcon,
  instagram: Instagram,
  youtube: Youtube,
};

const Footer = ({ tagline = DEFAULT_SITE_TAGLINE }: { tagline?: string }) => {
  const onSearchPage = Boolean(useMatch("/search/*"));
  return (
    <footer className="bg-primary text-primary-foreground mt-16">
      <div className="container py-12">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          <div className="md:col-span-1">
            <h3 className="font-display text-2xl font-bold mb-3">
              Uyarcha
            </h3>
            <p className="text-primary-foreground/70 max-w-sm text-sm leading-relaxed">
              {tagline}
            </p>
            <div className="flex gap-3 mt-5">
              {SOCIAL_LINKS.map((social) => {
                const Icon = SOCIAL_ICONS[social.id];
                return (
                  <a
                    key={social.id}
                    href={social.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-2 rounded-full bg-primary-foreground/10 hover:bg-accent hover:text-accent-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                    aria-label={social.label}
                  >
                    <Icon className="w-4 h-4" />
                  </a>
                );
              })}
            </div>
          </div>
          <div className="md:col-span-1">
            <h4 className="font-display font-semibold mb-4 text-left">Quick Links</h4>
            <div className="flex flex-col gap-2 text-sm text-primary-foreground/70">
              {FOOTER_QUICK_LINKS.map((item) => (
                <Link
                  key={item.to}
                  reloadDocument={onSearchPage || !pageAllowsAdSense(item.to)}
                  to={item.to}
                  className="hover:text-accent transition-colors text-left w-fit focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-sm"
                >
                  {item.label}
                </Link>
              ))}
              <button
                type="button"
                onClick={reopenCookieConsent}
                className="hover:text-accent transition-colors text-left w-fit text-primary-foreground/70 text-sm cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-sm"
              >
                Cookie Preferences
              </button>
            </div>
          </div>
          <div className="md:col-span-1">
            <h4 className="font-display font-semibold mb-4 text-left">Connect</h4>
            <p className="text-sm text-primary-foreground/70 leading-relaxed">
              Feel free to reach out to us for any inquiries or collaborations. We're always open to new ideas and connections.
            </p>
          </div>
        </div>
        <div className="border-t border-primary-foreground/10 mt-10 pt-6 text-center text-xs text-primary-foreground/50">
          © <span suppressHydrationWarning>{new Date().getUTCFullYear()}</span> Uyarcha. All rights reserved.
        </div>
      </div>
    </footer>
  );
};

export default Footer;
