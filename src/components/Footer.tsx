import { memo } from 'react';
import type { AppRoute } from '../lib/routeTransition.ts';
import type { ThemeMode } from '../lib/theme.ts';
import { isPlainLeftClick, SITE_CONFIG } from '../lib/siteConfig.ts';
import { ThemeToggle } from './ThemeToggle.tsx';
import { BrandMark } from './BrandMark.tsx';

export interface FooterNavigateOptions {
  sourceEl?: HTMLElement | null;
  sectionId?: string;
}

interface FooterProps {
  onNavigate?: (
    route: Exclude<AppRoute, 'not-found'>,
    options?: FooterNavigateOptions
  ) => void;
  onOpenHowItDecides?: () => void;
  theme?: ThemeMode;
  onToggleTheme?: () => void;
}

export const Footer = memo(function Footer({
  onNavigate,
  onOpenHowItDecides,
  theme,
  onToggleTheme,
}: FooterProps) {
  const handleRouteLink = (
    event: React.MouseEvent<HTMLAnchorElement>,
    route: Exclude<AppRoute, 'not-found'>,
    sectionId?: string
  ) => {
    if (!onNavigate || !isPlainLeftClick(event)) return;
    event.preventDefault();
    onNavigate(route, { sourceEl: event.currentTarget, sectionId });
  };

  return (
    <footer className="w-full border-t border-line bg-canvas shrink-0">
      <div className="w-full max-w-[1280px] mx-auto px-5 sm:px-8 lg:px-12 py-10 sm:py-12 space-y-8">
        <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_auto] gap-8 md:gap-12 items-start">
          <div className="space-y-2.5 max-w-[440px]">
            <a
              href="/"
              onClick={(e) => handleRouteLink(e, 'tool', 'hero-intake')}
              className="inline-flex items-center gap-2.5 text-[18px] leading-[24px] font-medium tracking-[-0.02em] text-ink hover:opacity-80 transition-opacity duration-150"
            >
              <BrandMark size={24} />
              <span>{SITE_CONFIG.productName}</span>
            </a>
            <p className="text-[13px] leading-[20px] text-ink-3">
              Files are read in your browser. Only the text is sent for review, never stored on our server. Accounts are optional and stored only in this browser.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-10 sm:gap-14">
            <nav aria-label="Product" className="space-y-3">
              <p className="text-[13px] leading-[18px] font-medium text-ink-3">
                Product
              </p>
              <ul className="space-y-2 list-none p-0 m-0 text-[14px] leading-[20px]">
                <li>
                  <a
                    href="/projects"
                    onClick={(e) => handleRouteLink(e, 'projects')}
                    className="text-ink-2 hover:text-ink transition-colors duration-150"
                  >
                    My Projects
                  </a>
                </li>
                <li>
                  <a
                    href="/#how-it-works"
                    onClick={(e) => handleRouteLink(e, 'tool', 'how-it-works')}
                    className="text-ink-2 hover:text-ink transition-colors duration-150"
                  >
                    How it works
                  </a>
                </li>
                <li>
                  <a
                    href="/#meeting-to-brief"
                    onClick={(e) => handleRouteLink(e, 'tool', 'meeting-to-brief')}
                    className="text-ink-2 hover:text-ink transition-colors duration-150"
                  >
                    Meetings
                  </a>
                </li>
                <li>
                  <a
                    href="/#tutorial"
                    onClick={(e) => handleRouteLink(e, 'tool', 'tutorial')}
                    className="text-ink-2 hover:text-ink transition-colors duration-150"
                  >
                    Tutorial
                  </a>
                </li>
                <li>
                  <a
                    href="/about"
                    onClick={(e) => handleRouteLink(e, 'about')}
                    className="text-ink-2 hover:text-ink transition-colors duration-150"
                  >
                    About
                  </a>
                </li>
                <li>
                  <a
                    href="/pricing"
                    onClick={(e) => handleRouteLink(e, 'pricing')}
                    className="text-ink-2 hover:text-ink transition-colors duration-150"
                  >
                    Pricing
                  </a>
                </li>
                <li>
                  <a
                    href="/contact"
                    onClick={(e) => handleRouteLink(e, 'contact')}
                    className="text-ink-2 hover:text-ink transition-colors duration-150"
                  >
                    Contact
                  </a>
                </li>
                {onOpenHowItDecides && (
                  <li>
                    <button
                      type="button"
                      onClick={onOpenHowItDecides}
                      className="text-ink-2 hover:text-ink transition-colors duration-150 cursor-pointer"
                    >
                      How it decides
                    </button>
                  </li>
                )}
                <li>
                  <a
                    href="/organizers"
                    onClick={(e) => handleRouteLink(e, 'organizers')}
                    className="text-ink-2 hover:text-ink transition-colors duration-150"
                  >
                    For organizers
                  </a>
                </li>
              </ul>
            </nav>

            <nav aria-label="Legal" className="space-y-3">
              <p className="text-[13px] leading-[18px] font-medium text-ink-3">
                Legal
              </p>
              <ul className="space-y-2 list-none p-0 m-0 text-[14px] leading-[20px]">
                <li>
                  <a
                    href="/privacy"
                    onClick={(e) => handleRouteLink(e, 'privacy')}
                    className="text-ink-2 hover:text-ink transition-colors duration-150"
                  >
                    Privacy Policy
                  </a>
                </li>
                <li>
                  <a
                    href="/terms"
                    onClick={(e) => handleRouteLink(e, 'terms')}
                    className="text-ink-2 hover:text-ink transition-colors duration-150"
                  >
                    Terms of Service
                  </a>
                </li>
              </ul>
            </nav>
          </div>
        </div>

        <div className="pt-6 border-t border-line flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <p className="text-[13px] leading-[20px] text-ink-3">
            &copy; {new Date().getFullYear()} {SITE_CONFIG.productName} &middot; Built by {SITE_CONFIG.teamName}
          </p>
          {theme && onToggleTheme && (
            <div className="flex items-center">
              <ThemeToggle theme={theme} onToggle={onToggleTheme} />
            </div>
          )}
        </div>
      </div>
    </footer>
  );
});
