import { env } from 'cloudflare:workers';
import { getPeopleCheck, getPreviewPortraits, getPublicPortraits } from './server/people';
import { getGroups, getHomeContent, getNews, getServices } from './server/churchtools';

// Called only from SSR frontmatter; credentials never become component props.
function options() {
  const bindings = env as {
    CHURCHTOOLS_TOKEN?: string;
    SERVICES_APPROVED?: string;
    GROUPS_APPROVED?: string;
    APPROVED_PORTRAITS_ORIGIN?: string;
    PREVIEW_PORTRAIT_GRANTS?: string;
  };
  return {
    token: bindings.CHURCHTOOLS_TOKEN,
    servicesApproved: bindings.SERVICES_APPROVED === 'true',
    groupsApproved: bindings.GROUPS_APPROVED === 'true',
    approvedPortraitsOrigin: bindings.APPROVED_PORTRAITS_ORIGIN,
    previewPortraitGrants: bindings.PREVIEW_PORTRAIT_GRANTS
  };
}

export function loadHomeContent() {
  return getHomeContent(options());
}

export function loadServices() {
  return getServices(options());
}

export function loadGroups() {
  return getGroups(options());
}

export function loadPeopleCheck() {
  return getPeopleCheck(options());
}

export function loadPreviewPortraits(url: URL) {
  const config = options();
  // Where a roster has been approved, the editor works on exactly that roster.
  if (config.approvedPortraitsOrigin) return getPublicPortraits(url, config);
  return getPreviewPortraits(config);
}

export function loadPublicPortraits(url: URL) {
  return getPublicPortraits(url, options());
}

export function loadNews() {
  return getNews({ token: options().token });
}
