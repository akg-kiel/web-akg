import { env } from 'cloudflare:workers';
import {
  getEditorPortraits,
  getPeopleCheck,
  getPreviewPortraits,
  getPublicPortraits
} from './server/people';
import { getGroups, getHomeContent, getNews, getServices } from './server/churchtools';

// Called only from SSR frontmatter; credentials never become component props.
function options() {
  const bindings = env as {
    CHURCHTOOLS_TOKEN?: string;
    SERVICES_APPROVED?: string;
    GROUPS_APPROVED?: string;
    APPROVED_PORTRAITS_ORIGIN?: string;
    PREVIEW_PORTRAIT_GROUP?: string;
  };
  return {
    token: bindings.CHURCHTOOLS_TOKEN,
    servicesApproved: bindings.SERVICES_APPROVED === 'true',
    groupsApproved: bindings.GROUPS_APPROVED === 'true',
    approvedPortraitsOrigin: bindings.APPROVED_PORTRAITS_ORIGIN,
    previewPortraitGroup: bindings.PREVIEW_PORTRAIT_GROUP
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

export function loadEditorPortraits(url: URL) {
  return getEditorPortraits(url, options());
}

export function loadPreviewPortraits(url: URL) {
  const config = options();
  // Even with a valid session, the website only shows eligible portraits.
  if (config.approvedPortraitsOrigin) return getPublicPortraits(url, config);
  return getPreviewPortraits(config);
}

export function loadPublicPortraits(url: URL, officeKeys?: ReadonlySet<string>) {
  return getPublicPortraits(url, { ...options(), officeKeys });
}

export function loadNews() {
  return getNews({ token: options().token });
}
