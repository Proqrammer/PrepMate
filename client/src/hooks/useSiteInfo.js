import { useEffect, useState } from 'react';
import { getSiteInfo, knownSiteInfo } from '@/services/siteInfo.service';
import { FALLBACK_SITE } from '@/pages/Legal/legalMeta';

/** R3-B: Loads the installation facts (operator, data location, engine); falls back to the defaults. */
export function useSiteInfo() {
  const [site, setSite] = useState(() => knownSiteInfo() ?? FALLBACK_SITE);
  useEffect(() => {
    let active = true;
    getSiteInfo()
      .then((info) => active && setSite(info))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  return site;
}
