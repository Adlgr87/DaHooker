import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Menu, Shield, Sparkles, X } from 'lucide-react';

import { Button } from '@/components/ui/button';

const LINKS = [
  { to: '/', label: 'Home' },
  { to: '/setup', label: 'Setup' },
  { to: '/projects', label: 'Project' },
  { to: '/settings', label: 'Settings' },
  { to: '/settings?tab=llm', label: 'AI' },
];

export function AppHeader() {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const isActive = (to: string) => {
    const [path, query = ''] = to.split('?');
    if (location.pathname !== path) return false;
    if (to === '/settings') return location.search !== '?tab=llm';
    if (to === '/settings?tab=llm') return !location.search || location.search === '?tab=llm';
    return !query || location.search === `?${query}`;
  };

  return (
    <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:text-sm focus:shadow"
      >
        Skip to content
      </a>
      <div className="container flex min-h-14 items-center justify-between gap-3 py-2">
        <Link to="/" className="flex shrink-0 items-center gap-2 font-semibold">
          <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Shield className="size-4" aria-hidden="true" />
          </span>
          <span>DaHooker</span>
        </Link>

        <nav className="hidden items-center gap-1 md:flex" aria-label="Main navigation">
          {LINKS.map((link) => (
            <Button
              key={link.to}
              asChild
              size="sm"
              variant={isActive(link.to) ? 'secondary' : 'ghost'}
            >
              <Link to={link.to} aria-current={isActive(link.to) ? 'page' : undefined}>
                {link.label === 'AI' && <Sparkles className="size-4" aria-hidden="true" />}
                {link.label}
              </Link>
            </Button>
          ))}
        </nav>

        <Button
          className="md:hidden"
          variant="outline"
          size="icon"
          aria-label={open ? 'Close navigation' : 'Open navigation'}
          aria-expanded={open}
          aria-controls="mobile-navigation"
          onClick={() => setOpen((value) => !value)}
        >
          {open ? <X className="size-4" aria-hidden="true" /> : <Menu className="size-4" aria-hidden="true" />}
        </Button>
      </div>

      {open && (
        <nav
          id="mobile-navigation"
          className="border-t bg-background md:hidden"
          aria-label="Mobile navigation"
        >
          <div className="container flex flex-col gap-1 py-2">
            {LINKS.map((link) => (
              <Button
                key={link.to}
                asChild
                variant={isActive(link.to) ? 'secondary' : 'ghost'}
                className="justify-start"
                onClick={() => setOpen(false)}
              >
                <Link to={link.to} aria-current={isActive(link.to) ? 'page' : undefined}>
                  {link.label === 'AI' && <Sparkles className="size-4" aria-hidden="true" />}
                  {link.label}
                </Link>
              </Button>
            ))}
          </div>
        </nav>
      )}
    </header>
  );
}
