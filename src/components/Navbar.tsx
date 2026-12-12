import { useState, useEffect, useRef } from "react";
import { Link, NavLink, useLocation, useMatch } from "react-router-dom";
import { Menu, X, Search } from "lucide-react";
import GlobalSearchBox from "@/components/GlobalSearchBox";
import { trackAnalyticsEvent } from "@/lib/analytics";
import { normalizeSearchQuery, SEARCH_CATEGORIES, searchType, type SearchType } from "@/lib/globalSearch";
import { pageAllowsAdSense } from "@/lib/seo";

interface NavItem {
  label: string;
  to: string;
  end?: boolean;
}

const navItems: NavItem[] = [
  { label: "Home", to: "/", end: true },
  { label: "Jobs", to: "/jobs" },
  { label: "Notes", to: "/notes" },
  { label: "Certificate", to: "/certificates" },
  { label: "About", to: "/about" },
  { label: "Contact", to: "/contact" },
  { label: "Privacy Policy", to: "/privacy-policy" },
];

const Navbar = () => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [category, setCategory] = useState<SearchType>("all");
  const searchButton = useRef<HTMLButtonElement>(null);
  const location = useLocation();
  const onSearchPage = Boolean(useMatch("/search"));

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (searchOpen) searchButton.current?.focus();
        setSearchOpen(false);
        setMobileOpen(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [searchOpen]);

  useEffect(() => {
    setSearchOpen(false);
    setMobileOpen(false);
  }, [location.key]);

  function toggleSearch() {
    if (searchOpen) {
      setSearchOpen(false);
    } else {
      const params = new URLSearchParams(location.search);
      setCategory(onSearchPage ? searchType(params.get("type")) : "all");
      setSearchOpen(true);
    }
    setMobileOpen(false);
  }

  function closeSearch() {
    setSearchOpen(false);
    searchButton.current?.focus();
  }

  return (
    <header className="border-b border-border bg-card sticky top-0 z-50">
      <div className="container flex items-center justify-between h-16">
        {/* Uyarcha Brand Logo */}
        <Link
          to="/"
          reloadDocument={onSearchPage}
          className="font-display text-2xl font-bold tracking-tight text-foreground shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-sm"
          aria-label="Uyarcha Home"
        >
          Uyarcha
        </Link>

        {/* Desktop Navigation Links */}
        <nav
          className="hidden md:flex items-center gap-3.5 lg:gap-6 xl:gap-8"
          aria-label="Main Navigation"
        >
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              reloadDocument={onSearchPage || !pageAllowsAdSense(item.to)}
              end={item.end}
              className={({ isActive }) =>
                `text-sm transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-sm py-1 ${
                  isActive
                    ? "text-accent font-semibold"
                    : "font-medium text-foreground hover:text-accent"
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        {/* Right Action Icons (Search & Mobile Menu) */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            ref={searchButton}
            type="button"
            onClick={toggleSearch}
            className="p-2 rounded-md text-foreground hover:bg-secondary hover:text-accent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            aria-label={searchOpen ? "Close search bar" : "Open search bar"}
            aria-expanded={searchOpen}
            aria-controls={searchOpen ? "global-navigation-search" : undefined}
          >
            <Search className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => {
              setMobileOpen((prev) => !prev);
              setSearchOpen(false);
            }}
            className="md:hidden p-2 rounded-md text-foreground hover:bg-secondary hover:text-accent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={mobileOpen}
            aria-controls="mobile-navigation"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Desktop & Mobile Search Dropdown */}
      {searchOpen && (
        <div id="global-navigation-search" className="border-t border-border bg-background animate-fade-in">
          <div className="container py-3">
            <div className="mx-auto max-w-2xl">
              <GlobalSearchBox type={category} source="navbar" autoFocus onClose={closeSearch}
                initialQuery={onSearchPage ? normalizeSearchQuery(new URLSearchParams(location.search).get("q")) : ""}
                categories={
                  <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Search categories">
                    {SEARCH_CATEGORIES.map(({ value, label }) => (
                      <button key={value} type="button" aria-pressed={category === value}
                        className={`rounded-md px-2.5 py-1.5 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${category === value ? "bg-accent/20 text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}
                        onClick={() => {
                          if (category === value) return;
                          setCategory(value);
                          trackAnalyticsEvent("global_search_category", { search_category: value, source: "navbar" });
                        }}>
                        {label}
                      </button>
                    ))}
                  </div>
                } />
            </div>
          </div>
        </div>
      )}

      {/* Mobile Responsive Navigation Panel */}
      {mobileOpen && (
        <div
          id="mobile-navigation"
          role="navigation"
          aria-label="Mobile Navigation"
          className="md:hidden border-t border-border bg-card animate-fade-in shadow-lg"
        >
          <div className="container py-4 flex flex-col gap-1">
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                reloadDocument={onSearchPage || !pageAllowsAdSense(item.to)}
                end={item.end}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `text-base py-2.5 px-3 rounded-md transition-colors ${
                    isActive
                      ? "text-accent bg-accent/10 font-semibold"
                      : "text-foreground font-medium hover:bg-secondary hover:text-accent"
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </div>
        </div>
      )}
    </header>
  );
};

export default Navbar;
