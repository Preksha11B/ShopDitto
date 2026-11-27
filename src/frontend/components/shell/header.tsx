'use client'

import * as React from 'react'
import {
  Sparkles,
  Sun,
  Moon,
  Bell,
  Search,
  Menu,
  X,
  LogOut,
  User as UserIcon,
  Settings,
  MessageSquare,
  Compass,
  Heart,
  Users,
  GraduationCap,
  CalendarDays,
  BarChart3,
  Shield,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { ScrollArea } from '@/components/ui/scroll-area'
import { useTheme } from 'next-themes'
import { useAppStore, type NotificationItem, type ViewKey } from '@/lib/store'
import { PERSONA_LABELS } from '@/lib/types'
import { relativeTime } from '@/lib/ui-utils'
import { OrbisLogo, ShopDittoMark } from './orbis-logo'
import { cn } from '@/lib/utils'

const MOBILE_NAV_ITEMS: Array<{
  key: ViewKey
  label: string
  icon: React.ComponentType<{ className?: string }>
  section: 'shop' | 'intelligence' | 'account'
}> = [
  { key: 'chat', label: 'Chat Assistant', icon: MessageSquare, section: 'shop' },
  { key: 'discover', label: 'Discover Products', icon: Compass, section: 'shop' },
  { key: 'wishlist', label: 'Wishlist & Price Alerts', icon: Heart, section: 'shop' },
  { key: 'twin', label: 'Digital Twin', icon: Users, section: 'shop' },
  { key: 'coach', label: 'Shopping Coach', icon: GraduationCap, section: 'intelligence' },
  { key: 'sales', label: 'Sales & Events', icon: CalendarDays, section: 'intelligence' },
  { key: 'insights', label: 'Spending Insights', icon: BarChart3, section: 'intelligence' },
  { key: 'profile', label: 'User Profile', icon: UserIcon, section: 'account' },
  { key: 'settings', label: 'Settings & Privacy', icon: Settings, section: 'account' },
]

export function Header() {
  const { theme, setTheme, resolvedTheme } = useTheme()
  const [mounted, setMounted] = React.useState(false)
  React.useEffect(() => setMounted(true), [])

  const user = useAppStore((s) => s.user)
  const notifications = useAppStore((s) => s.notifications)
  const unreadCount = useAppStore((s) => s.unreadCount)
  const setUnreadCount = useAppStore((s) => s.setUnreadCount)
  const setNotifications = useAppStore((s) => s.setNotifications)
  const notifOpen = useAppStore((s) => s.notifOpen)
  const setNotifOpen = useAppStore((s) => s.setNotifOpen)
  const activeView = useAppStore((s) => s.activeView)
  const setActiveView = useAppStore((s) => s.setActiveView)
  const setPendingChatInput = useAppStore((s) => s.setPendingChatInput)
  const clearSessionState = useAppStore((s) => s.clearSessionState)
  const mobileNavOpen = useAppStore((s) => s.mobileNavOpen)
  const setMobileNavOpen = useAppStore((s) => s.setMobileNavOpen)
  const [accountMenuOpen, setAccountMenuOpen] = React.useState(false)
  const [query, setQuery] = React.useState('')

  const visibleNotifications = notifications.filter((n) => !n.read)

  const persona = user?.personaCluster
    ? PERSONA_LABELS[user.personaCluster]
    : null

  const isDark = (mounted ? (resolvedTheme || theme) : 'dark') === 'dark'

  async function handleLogout() {
    try {
      await fetch('/api/auth/logout', { method: 'POST' })
    } catch {
      /* ignore network errors during sign out */
    }
    clearSessionState()
    window.location.href = '/login'
  }

  async function markAllRead() {
    try {
      await fetch('/api/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'mark_read' }),
      })
      setNotifications(
        notifications.map((n) => ({ ...n, read: true })),
      )
      setUnreadCount(0)
    } catch {
      /* noop */
    }
  }

  async function markOneRead(n: NotificationItem) {
    if (n.read) return
    try {
      await fetch('/api/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'mark_read', id: n.id }),
      })
      setNotifications(
        notifications.map((x) =>
          x.id === n.id ? { ...x, read: true } : x,
        ),
      )
      setUnreadCount(Math.max(0, unreadCount - 1))
    } catch {
      /* noop */
    }
  }

  function askOrbis() {
    const trimmed = query.trim()
    if (!trimmed) return
    setPendingChatInput(trimmed)
    setActiveView('chat')
    setQuery('')
  }

  return (
    <>
      <header className="sticky top-0 z-40 w-full border-b border-border/60 bg-background/75 backdrop-blur-xl supports-[backdrop-filter]:bg-background/55">
        {/* Subtle gradient accent line */}
        <div className="absolute bottom-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-emerald-500/30 to-transparent" />
        <div className="flex h-16 items-center gap-2.5 px-3 md:px-6">
          {/* Mobile hamburger menu button */}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-9 w-9 shrink-0 md:hidden text-muted-foreground hover:text-foreground"
            aria-label="Open navigation menu"
            onClick={() => setMobileNavOpen(true)}
          >
            <Menu className="h-5 w-5" />
          </Button>

          <div className="shopditto-brand-panel flex items-center gap-2 rounded-xl px-2.5 py-1.5 min-w-0">
            <OrbisLogo animated />
            <div className="hidden min-w-0 border-l border-border/70 pl-2.5 sm:block">
              <div className="shopditto-spectrum-text text-[10px] font-semibold leading-tight truncate">
                Shopping intelligence
              </div>
              <div className="text-[9px] text-muted-foreground leading-tight truncate">
                remembered
              </div>
            </div>
          </div>

          <form
            className="mx-auto hidden min-w-0 max-w-md flex-1 md:flex"
            onSubmit={(event) => {
              event.preventDefault()
              askOrbis()
            }}
          >
            <div className="orbis-glass flex w-full items-center gap-2 rounded-xl border px-3 py-2 text-xs text-muted-foreground transition-colors focus-within:border-teal-400/60">
              <Search className="h-3.5 w-3.5 shrink-0 text-teal-500" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    askOrbis()
                  }
                }}
                placeholder="Ask shopDitto anything..."
                aria-label="Ask shopDitto anything"
                className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground"
              />
              <button
                type="submit"
                aria-label="Send question to shopDitto"
                className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-teal-500 transition-colors hover:bg-teal-500/10"
              >
                <Sparkles className="h-3.5 w-3.5" />
              </button>
            </div>
          </form>

          <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
            {user?.hasOnboarded && persona && (
              <Badge
                variant="secondary"
                className="orbis-signal hidden md:inline-flex gap-1.5 px-2.5 py-1 text-xs"
                style={{
                  backgroundColor: `${persona.color}1a`,
                  color: persona.color,
                  borderColor: `${persona.color}33`,
                }}
              >
                <span className="text-sm leading-none">{persona.emoji}</span>
                <span className="font-medium">{persona.label}</span>
                <span className="text-[10px] opacity-70">
                  · {Math.round(user.twinConfidence || 0)}%
                </span>
              </Badge>
            )}

            {/* Notifications Popover */}
            <Popover open={notifOpen} onOpenChange={setNotifOpen}>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="relative h-9 w-9 text-muted-foreground hover:text-foreground"
                  aria-label="Notifications"
                >
                  <Bell className={`h-5 w-5 ${unreadCount > 0 ? 'animate-pulse text-foreground' : ''}`} />
                  {unreadCount > 0 && (
                    <span className="absolute -right-0.5 -top-0.5 grid min-h-[18px] min-w-[18px] place-items-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white ring-2 ring-background shadow-md">
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </Button>
              </PopoverTrigger>
              <PopoverContent
                align="end"
                sideOffset={10}
                className="w-[min(100vw-24px,420px)] max-w-[420px] overflow-hidden rounded-2xl border border-border/70 bg-popover/95 p-0 shadow-[0_18px_48px_-22px_rgba(0,0,0,0.65)] backdrop-blur-xl"
              >
                <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border/70 bg-popover/95 px-3 py-2.5 backdrop-blur-xl">
                  <div className="text-sm font-semibold text-foreground">Notifications</div>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={markAllRead}
                      className="text-[11px] font-medium text-emerald-600 transition-colors hover:text-emerald-500 dark:text-emerald-400 dark:hover:text-emerald-300"
                    >
                      Mark all read
                    </button>
                  )}
                </div>

                <ScrollArea className="max-h-[min(72vh,560px)]">
                  <div className="flex flex-col">
                    {visibleNotifications.length === 0 && (
                      <div className="px-4 py-10 text-center text-xs text-muted-foreground">
                        No unread notifications
                      </div>
                    )}

                    {visibleNotifications.map((n) => (
                      <button
                        type="button"
                        key={n.id}
                        onClick={() => markOneRead(n)}
                        className={[
                          'w-full border-b border-border/60 px-3 py-3 text-left transition-colors last:border-0',
                          !n.read ? 'bg-emerald-500/5 hover:bg-emerald-500/10' : 'hover:bg-muted/60',
                        ].join(' ')}
                      >
                        <div className="flex items-start gap-2.5">
                          {!n.read && (
                            <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-500 shadow-[0_0_0_4px_rgba(16,185,129,0.10)]" />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className={[
                              'text-sm font-medium leading-5 text-foreground',
                              n.read ? 'text-foreground/90' : 'text-foreground',
                            ].join(' ')}>
                              {n.title}
                            </div>
                            <div className="mt-1 text-[11px] leading-5 text-muted-foreground">
                              {n.message}
                            </div>
                            <div className="mt-1.5 text-[10px] font-medium uppercase tracking-[0.08em] text-muted-foreground/80">
                              {relativeTime(n.createdAt)}
                            </div>
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </ScrollArea>
              </PopoverContent>
            </Popover>

            {/* Reliable Theme Toggle with resolvedTheme */}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-9 w-9 text-muted-foreground hover:text-foreground"
              aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
              title={isDark ? "Switch to light theme" : "Switch to dark theme"}
              onClick={() => setTheme(isDark ? 'light' : 'dark')}
            >
              {mounted && isDark ? (
                <Sun className="h-5 w-5 text-amber-400 transition-transform hover:rotate-45" />
              ) : (
                <Moon className="h-5 w-5 text-indigo-400 transition-transform hover:-rotate-12" />
              )}
            </Button>

            {/* Profile Popover / Dropdown */}
            <Popover open={accountMenuOpen} onOpenChange={setAccountMenuOpen}>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant={activeView === 'profile' ? 'secondary' : 'ghost'}
                  size="sm"
                  className={`h-9 px-2 sm:px-2.5 gap-2 rounded-xl transition-all ${
                    activeView === 'profile'
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-semibold ring-1 ring-emerald-500/30'
                      : 'text-muted-foreground hover:text-foreground hover:bg-muted/60'
                  }`}
                  aria-label="User account"
                  title="Account and navigation options"
                >
                  <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-500 to-teal-600 text-[11px] font-bold text-white shadow-xs">
                    {((user?.name || 'User')[0] || 'U').toUpperCase()}
                  </div>
                  <span className="hidden sm:inline text-xs font-medium max-w-[100px] truncate">
                    {user?.name || 'Profile'}
                  </span>
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-56 p-2 rounded-xl border border-border/70 bg-popover/95 shadow-xl backdrop-blur-xl">
                <div className="px-2.5 py-2 border-b border-border/60">
                  <div className="text-xs font-semibold text-foreground truncate">{user?.name || 'User'}</div>
                  <div className="text-[11px] text-muted-foreground truncate">{user?.email || ''}</div>
                </div>
                <div className="mt-1 space-y-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveView('profile')
                      setAccountMenuOpen(false)
                    }}
                    className={cn(
                      'w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs transition-colors',
                      activeView === 'profile'
                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-medium'
                        : 'text-muted-foreground hover:text-foreground hover:bg-muted/60'
                    )}
                  >
                    <UserIcon className="h-4 w-4" /> Profile
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveView('settings')
                      setAccountMenuOpen(false)
                    }}
                    className={cn(
                      'w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs transition-colors',
                      activeView === 'settings'
                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-medium'
                        : 'text-muted-foreground hover:text-foreground hover:bg-muted/60'
                    )}
                  >
                    <Settings className="h-4 w-4" /> Settings
                  </button>
                  <div className="my-1 border-t border-border/50" />
                  <button
                    type="button"
                    onClick={() => {
                      setAccountMenuOpen(false)
                      handleLogout()
                    }}
                    className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs text-rose-500 hover:bg-rose-500/10 font-medium transition-colors"
                  >
                    <LogOut className="h-4 w-4" /> Sign out
                  </button>
                </div>
              </PopoverContent>
            </Popover>

            {/* Quick 1-Click Sign Out Button */}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-9 w-9 text-muted-foreground hover:text-rose-500 hover:bg-rose-500/10"
              aria-label="Sign out"
              title="Sign out of shopDitto"
              onClick={handleLogout}
            >
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </header>

      {/* Mobile slide-out navigation sheet */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-50 md:hidden bg-black/60 backdrop-blur-xs flex"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile Navigation"
        >
          <div
            className="fixed inset-0"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-72 max-w-[85vw] h-full bg-sidebar/95 backdrop-blur-xl border-r border-sidebar-border p-4 flex flex-col shadow-2xl animate-in slide-in-from-left duration-200">
            <div className="flex items-center justify-between pb-3 border-b border-sidebar-border">
              <div className="flex items-center gap-2">
                <OrbisLogo />
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-muted-foreground hover:text-foreground"
                aria-label="Close navigation"
                onClick={() => setMobileNavOpen(false)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>

            {user && (
              <div className="my-3 rounded-xl border border-border/60 bg-card/60 p-2.5 flex items-center gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-500 to-teal-600 text-xs font-bold text-white">
                  {((user.name || 'User')[0] || 'U').toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-foreground truncate">{user.name || 'User'}</div>
                  <div className="text-[10px] text-muted-foreground truncate">{user.email}</div>
                </div>
              </div>
            )}

            <div className="flex-1 overflow-y-auto space-y-4 py-2 scrollbar-thin">
              <div>
                <div className="px-2 pb-1 text-[10px] font-semibold uppercase text-muted-foreground">Shop</div>
                <div className="space-y-1">
                  {MOBILE_NAV_ITEMS.filter((i) => i.section === 'shop').map((item) => {
                    const Icon = item.icon
                    const active = activeView === item.key
                    return (
                      <button
                        type="button"
                        key={item.key}
                        onClick={() => {
                          setActiveView(item.key)
                          setMobileNavOpen(false)
                        }}
                        className={cn(
                          'w-full flex items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium transition-colors text-left',
                          active
                            ? 'bg-sidebar-accent text-foreground font-semibold'
                            : 'text-muted-foreground hover:text-foreground hover:bg-sidebar-accent/60'
                        )}
                      >
                        <Icon className={cn('h-4 w-4 shrink-0', active && 'text-emerald-500')} />
                        <span className="truncate">{item.label}</span>
                        {active && <ShopDittoMark className="ml-auto h-3.5 w-3.5" />}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div>
                <div className="px-2 pb-1 text-[10px] font-semibold uppercase text-muted-foreground">Intelligence</div>
                <div className="space-y-1">
                  {MOBILE_NAV_ITEMS.filter((i) => i.section === 'intelligence').map((item) => {
                    const Icon = item.icon
                    const active = activeView === item.key
                    return (
                      <button
                        type="button"
                        key={item.key}
                        onClick={() => {
                          setActiveView(item.key)
                          setMobileNavOpen(false)
                        }}
                        className={cn(
                          'w-full flex items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium transition-colors text-left',
                          active
                            ? 'bg-sidebar-accent text-foreground font-semibold'
                            : 'text-muted-foreground hover:text-foreground hover:bg-sidebar-accent/60'
                        )}
                      >
                        <Icon className={cn('h-4 w-4 shrink-0', active && 'text-emerald-500')} />
                        <span className="truncate">{item.label}</span>
                        {active && <ShopDittoMark className="ml-auto h-3.5 w-3.5" />}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div>
                <div className="px-2 pb-1 text-[10px] font-semibold uppercase text-muted-foreground">Account</div>
                <div className="space-y-1">
                  {MOBILE_NAV_ITEMS.filter((i) => i.section === 'account').map((item) => {
                    const Icon = item.icon
                    const active = activeView === item.key
                    return (
                      <button
                        type="button"
                        key={item.key}
                        onClick={() => {
                          setActiveView(item.key)
                          setMobileNavOpen(false)
                        }}
                        className={cn(
                          'w-full flex items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium transition-colors text-left',
                          active
                            ? 'bg-sidebar-accent text-foreground font-semibold'
                            : 'text-muted-foreground hover:text-foreground hover:bg-sidebar-accent/60'
                        )}
                      >
                        <Icon className={cn('h-4 w-4 shrink-0', active && 'text-emerald-500')} />
                        <span className="truncate">{item.label}</span>
                        {active && <ShopDittoMark className="ml-auto h-3.5 w-3.5" />}
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-sidebar-border mt-auto space-y-2">
              <button
                type="button"
                onClick={() => setTheme(isDark ? 'light' : 'dark')}
                className="w-full flex items-center justify-between rounded-lg px-3 py-2 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-sidebar-accent/60"
              >
                <span className="flex items-center gap-2.5">
                  {isDark ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4 text-indigo-400" />}
                  Theme
                </span>
                <span className="text-[11px] uppercase tracking-wider text-muted-foreground">
                  {isDark ? 'Dark' : 'Light'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false)
                  handleLogout()
                }}
                className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-rose-500 hover:bg-rose-500/10 transition-colors"
              >
                <LogOut className="h-4 w-4" />
                <span>Sign out</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
