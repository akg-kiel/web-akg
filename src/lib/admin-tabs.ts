export const adminTabs = [
  { section: 'groups', label: 'Gruppen', href: '/admin' },
  { section: 'news', label: 'Beiträge', href: '/admin?bereich=beitraege' },
  { section: 'people', label: 'Menschen', href: '/admin?bereich=menschen' }
] as const;

export function adminTab(url: URL) {
  const area = url.searchParams.get('bereich');
  return adminTabs.find((tab) => tab.href === '/admin?bereich=' + area) ?? adminTabs[0];
}
