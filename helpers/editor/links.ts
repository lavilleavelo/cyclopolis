export type PageLink = { value: string; label: string };

export function getPageLinks(pagePath: string, markdown: string): PageLink[] {
  const links: PageLink[] = [{ value: pagePath, label: 'Page de la voie' }];

  const htmlTitleRegex = /<h[1-6]\s+id="([^"]+)"[^>]*>(.*?)<\/h[1-6]>/gm;
  for (const match of markdown.matchAll(htmlTitleRegex)) {
    links.push({ value: `${pagePath}#${match[1]}`, label: match[2]!.replace(/<\/?[^>]+(>|$)/g, '').trim() });
  }

  const titleRegex = /^(#+)\s+(.*)/gm;
  for (const match of markdown.matchAll(titleRegex)) {
    const cleanTitle = match[2]!
      .replace(/<\/?[^>]+(>|$)/g, '')
      .replace(/\//g, '')
      .replace(/[(),*']/g, '');
    const anchor = cleanTitle
      .trim()
      .toLowerCase()
      .replace(/\s+-\s+/g, '-')
      .replace(/\s+/g, '-');
    links.push({ value: `${pagePath}#${anchor}`, label: match[2]!.replace(/<\/?[^>]+(>|$)/g, '').trim() });
  }

  return links.filter((link, index) => links.findIndex((other) => other.value === link.value) === index);
}
